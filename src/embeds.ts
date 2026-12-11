export const SITE_URL = "https://www.mc-status.com";

export const SUPPORTED_LOCALES = [
  "en",
  "de",
  "es",
  "fr",
  "id",
  "ja",
  "pt",
  "ru",
  "vi",
  "zh"
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const BANNER_VARIANTS = {
  wide: { width: 468, height: 60 },
  compact: { width: 234, height: 60 },
  bar: { width: 400, height: 26 },
  vote: { width: 200, height: 36 },
  mini: { width: 88, height: 31 },
  listed: { width: 170, height: 50 },
  monitored: { width: 170, height: 50 }
} as const;

export type BannerVariant = keyof typeof BANNER_VARIANTS;

export const BANNER_COLORS = {
  green: "green",
  blue: "blue",
  amber: "amber",
  purple: "purple",
  slate: "slate"
} as const;

export type BannerColor = keyof typeof BANNER_COLORS;

export const MAX_BANNER_LABEL = 40;
export const DEFAULT_VARIANT: BannerVariant = "wide";
export const DEFAULT_COLOR: BannerColor = "green";

const BUTTON_VARIANTS: ReadonlySet<BannerVariant> = new Set([
  "vote",
  "mini",
  "listed",
  "monitored"
]);

const XML_ILLEGAL = new RegExp(
  // eslint-disable-next-line no-control-regex
  "[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\uFFFE\\uFFFF]",
  "g"
);
const SURROGATE = /[\uD800-\uDFFF]/g;
const SECTION_CODES = /§[0-9a-fk-or]/gi;

/** Strips XML-illegal codepoints, lone surrogates and Minecraft `§` codes. */
export function sanitizeEmbedText(value: string): string {
  return value
    .replace(XML_ILLEGAL, "")
    .replace(SURROGATE, (match, offset: number, whole: string) => {
      const code = match.charCodeAt(0);
      if (code <= 0xdbff) {
        const next = whole.charCodeAt(offset + 1);
        return next >= 0xdc00 && next <= 0xdfff ? match : "";
      }
      const prev = whole.charCodeAt(offset - 1);
      return prev >= 0xd800 && prev <= 0xdbff ? match : "";
    })
    .replace(SECTION_CODES, "")
    .trim();
}

export function normalizeCaption(value: string): string {
  return sanitizeEmbedText(value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_BANNER_LABEL)
    .trim();
}

function normalizeName(value: string): string {
  return sanitizeEmbedText(value).replace(/\s+/g, " ").trim();
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeMarkdownText(value: string): string {
  return value.replace(/([[\]\\<>`])/g, "\\$1");
}

function opensVote(variant: BannerVariant): boolean {
  return variant === "vote" || variant === "mini";
}

function isDefaultStyle(variant: BannerVariant, color: BannerColor): boolean {
  return variant === DEFAULT_VARIANT && color === DEFAULT_COLOR;
}

export function extractSlugFromCatalogUrl(
  catalogUrl: string | null,
  fallbackId: string
): string {
  if (!catalogUrl) return fallbackId;
  try {
    const parsed = new URL(catalogUrl);
    const prefix = "/servers/";
    if (parsed.pathname.startsWith(prefix)) {
      const rawSlug = parsed.pathname.slice(prefix.length).split("/")[0];
      if (rawSlug) return decodeURIComponent(rawSlug);
    }
  } catch {
    // Fall back to the immutable listing ID.
  }
  return fallbackId;
}

export interface EmbedSnippetsInput {
  serverId: string;
  identifier: string;
  serverName: string;
  locale?: SupportedLocale;
  variant?: BannerVariant;
  color?: BannerColor;
  caption?: string;
}

export interface EmbedSnippetsResult {
  pageUrl: string;
  voteUrl: string;
  badgeUrl: string;
  bannerUrl: string;
  width: number;
  height: number;
  markdownBadge: string;
  htmlBanner: string;
  bbcodeBanner: string;
}

function imageAlt(serverName: string, variant: BannerVariant): string {
  const name = normalizeName(serverName);
  switch (variant) {
    case "vote":
    case "mini":
      return `Vote for ${name} on mc-status.com`;
    case "listed":
      return `${name} on mc-status.com`;
    case "monitored":
      return `${name} — monitored by mc-status.com`;
    default:
      return `${name} — Minecraft server status`;
  }
}

/**
 * Generates embed URLs and safe HTML, BBCode, and Markdown snippets for
 * MC-Status catalog banners and badges.
 */
export function buildEmbedSnippets({
  serverId,
  identifier,
  serverName,
  locale = "en",
  variant = DEFAULT_VARIANT,
  color = DEFAULT_COLOR,
  caption = ""
}: EmbedSnippetsInput): EmbedSnippetsResult {
  const encodedId = encodeURIComponent(serverId);
  const encodedIdentifier = encodeURIComponent(identifier);
  const cleanedCaption = normalizeCaption(caption);
  const styleSlug = `${variant}-${color}`;

  const badgeUrl = `${SITE_URL}/badge/server/${encodedId}`;
  const bannerBase = `${SITE_URL}/banner/server/${encodedId}`;
  const bannerUrl = cleanedCaption
    ? `${bannerBase}/${styleSlug}/${encodeURIComponent(cleanedCaption)}`
    : isDefaultStyle(variant, color)
      ? bannerBase
      : `${bannerBase}/${styleSlug}`;

  const pageRef = BUTTON_VARIANTS.has(variant) ? "button" : "banner";
  const pageBase = `${SITE_URL}/${locale}/servers/${encodedIdentifier}`;
  const pageUrl = `${pageBase}?ref=${pageRef}${opensVote(variant) ? "&vote" : ""}`;
  const badgePageUrl = `${pageBase}?ref=badge`;
  const voteUrl = `${pageBase}?vote`;

  const { width, height } = BANNER_VARIANTS[variant];
  const alt = escapeHtmlAttribute(imageAlt(serverName, variant));

  const htmlBanner = `<a href="${escapeHtmlAttribute(pageUrl)}" target="_blank" rel="noopener">\n  <img src="${escapeHtmlAttribute(bannerUrl)}" alt="${alt}" width="${width}" height="${height}">\n</a>`;
  const bbcodeBanner = `[url=${pageUrl}][img]${bannerUrl}[/img][/url]`;
  const markdownBadge = `[![${escapeMarkdownText(`${normalizeName(serverName)} status`)}](${badgeUrl})](${badgePageUrl})`;

  return {
    pageUrl,
    voteUrl,
    badgeUrl,
    bannerUrl,
    width,
    height,
    markdownBadge,
    htmlBanner,
    bbcodeBanner
  };
}
