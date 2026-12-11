import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  createStatusClient,
  McStatusApiError,
  type StatusBody,
  type StatusClient,
  type StatusEdition
} from "./client.js";
import {
  BANNER_COLORS,
  BANNER_VARIANTS,
  buildEmbedSnippets,
  extractSlugFromCatalogUrl,
  SITE_URL,
  SUPPORTED_LOCALES,
  type BannerColor,
  type BannerVariant,
  type SupportedLocale
} from "./embeds.js";
import {
  escapeMarkdownInline,
  formatComparisonMarkdown,
  formatEmbedMarkdown,
  formatSingleStatusMarkdown,
  formatStatusPayload,
  type ComparisonEntry
} from "./format.js";
import { PACKAGE_NAME, PACKAGE_VERSION } from "./pkg.js";

const TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
} as const;

const COMPARE_CONCURRENCY = 4;

export interface McStatusMcpServerDeps {
  client?: StatusClient;
}

function errorMessage(error: unknown): string {
  if (error instanceof McStatusApiError) {
    const retryNote =
      error.retryAfterSeconds !== null
        ? ` Retry after ${error.retryAfterSeconds}s.`
        : "";
    return `[${error.code}] HTTP ${error.status}: ${error.message}.${retryNote}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function toolError(error: unknown) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: errorMessage(error) }]
  };
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      const item = items[current];
      if (item !== undefined) {
        results[current] = await worker(item);
      }
    }
  };

  const count = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

function sortComparisonEntries(entries: ComparisonEntry[]): ComparisonEntry[] {
  return [...entries].sort((a, b) => {
    const aOnline = a.status?.online ? 1 : 0;
    const bOnline = b.status?.online ? 1 : 0;
    if (aOnline !== bOnline) return bOnline - aOnline;
    const aPlayers = a.status?.players?.online ?? -1;
    const bPlayers = b.status?.players?.online ?? -1;
    return bPlayers - aPlayers;
  });
}

export function createMcStatusMcpServer(
  deps: McStatusMcpServerDeps = {}
): McpServer {
  const client = deps.client ?? createStatusClient();

  const server = new McpServer({
    name: PACKAGE_NAME,
    version: PACKAGE_VERSION
  });

  server.registerTool(
    "check_minecraft_server",
    {
      title: "Check Minecraft Server Status",
      description:
        "Check live status, player counts, version, MOTD, latency, Bedrock join port, and MC-Status catalog uptime/votes for any public Minecraft Java or Bedrock server (no API key required).",
      inputSchema: {
        address: z
          .string()
          .min(1)
          .max(260)
          .describe(
            "Minecraft server host, IPv4, or bracketed IPv6 with optional :port (e.g. 'mc.hypixel.net' or 'play.example.com:25566')."
          ),
        edition: z
          .enum(["java", "bedrock", "both"])
          .default("java")
          .describe(
            "Minecraft edition to query ('java', 'bedrock', or 'both' to check Java and Bedrock concurrently)."
          ),
        includeIcon: z
          .boolean()
          .default(false)
          .describe(
            "Include the base64 PNG server favicon in the JSON payload when true; omitted by default to save context tokens."
          )
      },
      annotations: TOOL_ANNOTATIONS
    },
    async ({ address, edition, includeIcon }) => {
      if (edition === "both") {
        const editions: StatusEdition[] = ["java", "bedrock"];
        const settled = await Promise.allSettled(
          editions.map((ed) => client.fetchStatus(ed, address))
        );

        const sections: string[] = [];
        const data: Record<string, unknown> = {};
        let succeeded = 0;

        editions.forEach((ed, idx) => {
          const outcome = settled[idx];
          if (outcome?.status === "fulfilled") {
            succeeded += 1;
            sections.push(
              formatSingleStatusMarkdown(outcome.value, includeIcon)
            );
            data[ed] = formatStatusPayload(outcome.value, includeIcon);
          } else {
            const msg =
              outcome?.status === "rejected"
                ? errorMessage(outcome.reason)
                : "Unknown error";
            sections.push(
              `**${escapeMarkdownInline(address)} (${ed})** — ERROR: ${escapeMarkdownInline(msg)}`
            );
            data[ed] = { error: msg };
          }
        });

        if (succeeded === 0) {
          return {
            isError: true,
            content: [{ type: "text", text: sections.join("\n\n") }]
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `${sections.join("\n\n")}\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``
            }
          ]
        };
      }

      try {
        const body = await client.fetchStatus(edition, address);
        const markdown = formatSingleStatusMarkdown(body, includeIcon);
        const payload = formatStatusPayload(body, includeIcon);
        return {
          content: [
            {
              type: "text",
              text: `${markdown}\n\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``
            }
          ]
        };
      } catch (error) {
        return toolError(error);
      }
    }
  );

  server.registerTool(
    "compare_minecraft_servers",
    {
      title: "Compare Minecraft Servers",
      description:
        "Check and compare up to 10 Minecraft servers side-by-side, sorted with online servers and highest player counts first.",
      inputSchema: {
        addresses: z
          .array(z.string().min(1).max(260))
          .min(1)
          .max(10)
          .describe("List of 1 to 10 server addresses to check."),
        edition: z
          .enum(["java", "bedrock"])
          .default("java")
          .describe("Minecraft edition to query for all addresses.")
      },
      annotations: TOOL_ANNOTATIONS
    },
    async ({ addresses, edition }) => {
      const entries = await mapWithConcurrency(
        addresses,
        COMPARE_CONCURRENCY,
        async (addr): Promise<ComparisonEntry> => {
          try {
            const status = await client.fetchStatus(edition, addr);
            return { address: addr, status };
          } catch (error) {
            return { address: addr, error: errorMessage(error) };
          }
        }
      );

      const sorted = sortComparisonEntries(entries);
      const allFailed = sorted.every((entry) => Boolean(entry.error));
      const table = formatComparisonMarkdown(sorted);
      const summary = sorted.map((entry) =>
        entry.status
          ? formatStatusPayload(entry.status, false)
          : { address: entry.address, error: entry.error }
      );

      return {
        isError: allFailed,
        content: [
          {
            type: "text",
            text: `${table}\n\n\`\`\`json\n${JSON.stringify(summary, null, 2)}\n\`\`\``
          }
        ]
      };
    }
  );

  server.registerTool(
    "get_minecraft_server_embed",
    {
      title: "Get Minecraft Server Status Badge & Banner",
      description:
        "Generate live Markdown README badges, HTML/BBCode banners, and vote links for a Minecraft server listed on MC-Status.com.",
      inputSchema: {
        address: z
          .string()
          .min(1)
          .max(260)
          .describe("Minecraft server host or IP address."),
        edition: z
          .enum(["java", "bedrock"])
          .default("java")
          .describe("Minecraft edition."),
        variant: z
          .enum(
            Object.keys(BANNER_VARIANTS) as [BannerVariant, ...BannerVariant[]]
          )
          .default("wide")
          .describe(
            "Banner shape: wide (468x60), compact (234x60), bar (400x26), vote (200x36), mini (88x31), listed (170x50), or monitored (170x50)."
          ),
        color: z
          .enum(Object.keys(BANNER_COLORS) as [BannerColor, ...BannerColor[]])
          .default("green")
          .describe(
            "Banner accent color: green, blue, amber, purple, or slate."
          ),
        caption: z
          .string()
          .max(40)
          .optional()
          .describe("Optional custom label (shown on bar and vote variants)."),
        locale: z
          .enum(
            SUPPORTED_LOCALES as unknown as [
              SupportedLocale,
              ...SupportedLocale[]
            ]
          )
          .default("en")
          .describe("MC-Status page locale for generated links."),
        serverName: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe(
            "Optional server display name for image alt text (defaults to catalog slug or host)."
          )
      },
      annotations: TOOL_ANNOTATIONS
    },
    async ({
      address,
      edition,
      variant,
      color,
      caption,
      locale,
      serverName
    }) => {
      let body: StatusBody;
      try {
        body = await client.fetchStatus(edition, address);
      } catch (error) {
        return toolError(error);
      }

      if (!body.catalog.listed || !body.catalog.id) {
        const listUrl = `${SITE_URL}/${locale}/servers`;
        const widgetsUrl = `${SITE_URL}/${locale}/widgets`;
        const liveMarkdown = formatSingleStatusMarkdown(body, false);
        const text = [
          `${liveMarkdown}`,
          "",
          `This server is **not yet listed** in the public MC-Status catalog, so it does not have a catalog banner ID yet.`,
          `- Add the server for free at ${listUrl}`,
          `- Once listed, customize live banners and badges at ${widgetsUrl}`
        ].join("\n");

        return {
          content: [{ type: "text", text }]
        };
      }

      const identifier = extractSlugFromCatalogUrl(
        body.catalog.url,
        body.catalog.id
      );
      const fallbackName =
        identifier !== body.catalog.id ? identifier : body.host;
      const embeds = buildEmbedSnippets({
        serverId: body.catalog.id,
        identifier,
        serverName: serverName ?? fallbackName,
        locale,
        variant,
        color,
        caption
      });

      const markdown = formatEmbedMarkdown(body, embeds);
      return {
        content: [
          {
            type: "text",
            text: `${markdown}\n\n\`\`\`json\n${JSON.stringify(embeds, null, 2)}\n\`\`\``
          }
        ]
      };
    }
  );

  return server;
}
