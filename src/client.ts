import { PACKAGE_NAME, PACKAGE_VERSION } from "./pkg.js";

export type StatusEdition = "java" | "bedrock";

export interface CatalogBlock {
  listed: boolean;
  id: string | null;
  url: string | null;
  uptime24h: number | null;
  uptime7d: number | null;
  uptime30d: number | null;
  votesMonth: number | null;
  badge: string | null;
  banner: string | null;
}

export interface StatusBody {
  online: boolean;
  host: string;
  port: number;
  edition: StatusEdition;
  bedrockPort: number | null;
  players: { online: number; max: number } | null;
  version: { name: string | null; protocol: number | null } | null;
  motd: { raw: string; clean: string } | null;
  icon: string | null;
  latency: number | null;
  catalog: CatalogBlock;
  cachedAt: string;
  expiresAt: string;
}

export class McStatusApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds: number | null;

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfterSeconds: number | null = null
  ) {
    super(message);
    this.name = "McStatusApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface StatusClient {
  fetchStatus(edition: StatusEdition, address: string): Promise<StatusBody>;
}

export interface StatusClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_API_URL = "https://api.mc-status.com";
const DEFAULT_TIMEOUT_MS = 15_000;
const USER_AGENT = `${PACKAGE_NAME}/${PACKAGE_VERSION} (+https://www.mc-status.com/en/api-docs)`;

function validateAddressInput(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) {
    throw new McStatusApiError(
      400,
      "VALIDATION_ERROR",
      "Missing server address"
    );
  }
  if (trimmed === "." || trimmed === ".." || /[\s/\\?#]/.test(trimmed)) {
    throw new McStatusApiError(
      400,
      "VALIDATION_ERROR",
      "Invalid server address"
    );
  }
  return trimmed;
}

function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const parsed = Number.parseInt(headerValue, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * HTTP client for the public read-only MC-Status status API
 * (`GET /v1/status/{java|bedrock}/{address}`).
 */
export function createStatusClient(
  options: StatusClientOptions = {}
): StatusClient {
  const baseUrl = (
    options.baseUrl ??
    process.env.MC_STATUS_API_URL ??
    DEFAULT_API_URL
  ).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async fetchStatus(
      edition: StatusEdition,
      address: string
    ): Promise<StatusBody> {
      const trimmed = validateAddressInput(address);

      const url = `${baseUrl}/v1/status/${edition}/${encodeURIComponent(trimmed)}`;
      const signal =
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(timeoutMs)
          : undefined;

      const response = await fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": USER_AGENT
        },
        signal
      });

      if (!response.ok) {
        const retryAfterSeconds = parseRetryAfter(
          response.headers.get("retry-after")
        );
        let code = "API_ERROR";
        let message = `API responded with HTTP ${response.status}`;

        try {
          const body = (await response.json()) as {
            error?: unknown;
            code?: unknown;
          };
          if (typeof body.code === "string" && body.code) code = body.code;
          if (typeof body.error === "string" && body.error) {
            message = body.error;
          }
        } catch {
          // Non-JSON error bodies keep the HTTP fallback message.
        }

        throw new McStatusApiError(
          response.status,
          code,
          message,
          retryAfterSeconds
        );
      }

      return (await response.json()) as StatusBody;
    }
  };
}
