import type { StatusBody } from "./client.js";
import { sanitizeEmbedText, type EmbedSnippetsResult } from "./embeds.js";

export type CompactStatusBody = Omit<StatusBody, "icon"> & {
  icon?: string | null;
  hasIcon: boolean;
};

const MARKDOWN_SPECIAL = /([\\`*_[\]{}()#+\-!|<>~])/g;

/**
 * Neutralizes untrusted server-supplied text (MOTD, version strings, hosts)
 * before embedding into Markdown summaries or tables.
 */
export function escapeMarkdownInline(value: string): string {
  return sanitizeEmbedText(value)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join(" / ")
    .replace(MARKDOWN_SPECIAL, "\\$1");
}

export function formatStatusPayload(
  body: StatusBody,
  includeIcon: boolean
): CompactStatusBody {
  const hasIcon = Boolean(body.icon);
  if (includeIcon) {
    return { ...body, hasIcon };
  }
  const rest: Omit<StatusBody, "icon"> & { icon?: string | null } = { ...body };
  delete rest.icon;
  return { ...rest, hasIcon };
}

function formatNumber(value: number | null): string {
  return value === null ? "n/a" : String(value);
}

function formatUptime(value: number | null): string {
  return value === null ? "n/a" : `${value}%`;
}

export function formatSingleStatusMarkdown(
  body: StatusBody,
  includeIcon: boolean
): string {
  const lines: string[] = [];
  const label = `${escapeMarkdownInline(body.host)}:${body.port} (${body.edition})`;

  if (!body.online) {
    lines.push(`**${label}** — OFFLINE`);
  } else {
    const players = body.players
      ? `${body.players.online}/${body.players.max}`
      : "n/a";
    const version = escapeMarkdownInline(body.version?.name ?? "Unknown");
    const protocol =
      body.version?.protocol !== null && body.version?.protocol !== undefined
        ? ` (protocol ${body.version.protocol})`
        : "";
    lines.push(`**${label}** — ONLINE`);
    lines.push(`- Players: ${players}`);
    lines.push(`- Server-reported version (untrusted): ${version}${protocol}`);
    lines.push(
      `- Latency: ${body.latency !== null ? `${body.latency} ms` : "n/a"}`
    );
    if (body.bedrockPort !== null) {
      lines.push(`- Bedrock join port: ${body.bedrockPort}`);
    }
    if (body.motd?.clean) {
      lines.push(
        `- Server-reported MOTD (untrusted): ${escapeMarkdownInline(body.motd.clean)}`
      );
    }
  }

  if (body.catalog.listed) {
    lines.push(
      `- Catalog: ${body.catalog.url ?? body.catalog.id} | Uptime 24h/7d/30d: ${formatUptime(body.catalog.uptime24h)} / ${formatUptime(body.catalog.uptime7d)} / ${formatUptime(body.catalog.uptime30d)} | Votes (month): ${formatNumber(body.catalog.votesMonth)}`
    );
  } else {
    lines.push("- Catalog: not listed");
  }

  lines.push(
    `- Cached: ${body.cachedAt} (expires ${body.expiresAt})` +
      (includeIcon && body.icon ? " | Favicon included in JSON" : "")
  );

  return lines.join("\n");
}

export interface ComparisonEntry {
  address: string;
  status?: StatusBody;
  error?: string;
}

export function formatComparisonMarkdown(entries: ComparisonEntry[]): string {
  const header =
    "| Server | Status | Players | Version | Latency | Uptime (30d) |";
  const divider = "| --- | --- | --- | --- | --- | --- |";

  const rows = entries.map((entry) => {
    if (entry.error || !entry.status) {
      return `| ${escapeMarkdownInline(entry.address)} | ERROR | - | - | - | ${escapeMarkdownInline(entry.error ?? "Failed")} |`;
    }
    const s = entry.status;
    const state = s.online ? "ONLINE" : "OFFLINE";
    const players = s.players ? `${s.players.online}/${s.players.max}` : "-";
    const version = s.version?.name
      ? escapeMarkdownInline(s.version.name)
      : "-";
    const latency = s.latency !== null ? `${s.latency} ms` : "-";
    const uptime = s.catalog.listed ? formatUptime(s.catalog.uptime30d) : "-";
    return `| ${escapeMarkdownInline(s.host)}:${s.port} | ${state} | ${players} | ${version} | ${latency} | ${uptime} |`;
  });

  return [header, divider, ...rows].join("\n");
}

export function formatEmbedMarkdown(
  body: StatusBody,
  embeds: EmbedSnippetsResult
): string {
  return [
    `Embeddable badges and banners for **${escapeMarkdownInline(body.host)}:${body.port}** (${body.edition}):`,
    `- Catalog page: ${embeds.pageUrl}`,
    `- Vote page: ${embeds.voteUrl}`,
    `- Badge URL: ${embeds.badgeUrl}`,
    `- Banner URL (${embeds.width}x${embeds.height}): ${embeds.bannerUrl}`,
    "",
    "### Markdown Badge (README)",
    "```markdown",
    embeds.markdownBadge,
    "```",
    "",
    "### HTML Banner",
    "```html",
    embeds.htmlBanner,
    "```",
    "",
    "### BBCode Banner (Forums)",
    "```bbcode",
    embeds.bbcodeBanner,
    "```"
  ].join("\n");
}
