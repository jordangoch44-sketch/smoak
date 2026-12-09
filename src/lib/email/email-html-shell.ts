/**
 * Shared SMOAC transactional email chrome — dark graphite, silver type,
 * SMOAC Color spectrum accents. Table-based for email client compatibility.
 */
import { BRAND_NAME, SMOAC_COLOR } from "@/lib/brand";
import { SUPPORT_EMAIL, supportMailto } from "@/lib/site-contact";

const COLORS = {
  /** Navy charcoal — same family as the weekly recap canvas. */
  page: "#070b16",
  card: "#10141f",
  cardBorder: "#2a3144",
  hairline: "#2a3144",
  title: "#f5f5f7",
  body: "#c7c7cc",
  muted: "#8e8e93",
  accent: SMOAC_COLOR.violet,
  accentSoft: "#c4b5fd",
  ctaText: "#ffffff",
  quoteBg: "#14182a",
  panelBg: "#14182a",
} as const;

const FONT_SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

/** Inline spectrum — matches --smoac-color (warm → cool). */
const SMOAC_SPECTRUM = `linear-gradient(105deg,${SMOAC_COLOR.warm} 0%,${SMOAC_COLOR.rose} 28%,${SMOAC_COLOR.violet} 52%,${SMOAC_COLOR.indigo} 78%,${SMOAC_COLOR.cool} 100%)`;

export interface EmailCta {
  label: string;
  href: string;
}

export interface EmailDetailRow {
  label: string;
  value: string;
  /** Optional circular photo shown to the left of `value` (https URLs only). */
  imageUrl?: string;
}

const EMAIL_PUBLIC_ORIGIN = "https://smoac.com";

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".local")
  ) {
    return true;
  }
  if (host.startsWith("192.168.") || host.startsWith("10.")) return true;
  const match = /^172\.(\d+)\./.exec(host);
  if (match) {
    const second = Number(match[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function originIfPublicHttps(value: string | undefined): string | null {
  const raw = value?.trim().replace(/\/$/, "") ?? "";
  if (!raw) return null;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    if (url.protocol !== "https:") return null;
    if (isPrivateOrLocalHostname(url.hostname)) return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

/**
 * Public https origin for email links. Never localhost / LAN — those URLs
 * break in Apple Mail Privacy Protection (fetched from Apple's servers).
 */
export function emailSiteOrigin(): string {
  const fromEnv = originIfPublicHttps(process.env.NEXT_PUBLIC_SITE_URL);
  if (fromEnv) return fromEnv;
  const fromVercel = originIfPublicHttps(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
  );
  if (fromVercel) return fromVercel;
  return EMAIL_PUBLIC_ORIGIN;
}

export function emailAbsoluteUrl(pathOrUrl: string): string {
  const raw = pathOrUrl.trim();
  if (!raw) return emailSiteOrigin();
  if (/^mailto:/i.test(raw)) return raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" && !isPrivateOrLocalHostname(url.hostname)) {
        return raw;
      }
      return `${emailSiteOrigin()}${url.pathname}${url.search}${url.hash}`;
    } catch {
      /* fall through */
    }
  }
  const origin = emailSiteOrigin();
  return `${origin}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

/** Hosted brand / icon files — always the public site, never the request host. */
export function emailPublicAssetUrl(path: string): string {
  const raw = path.trim();
  if (/^https:\/\//i.test(raw)) return emailAbsoluteUrl(raw);
  const origin = emailSiteOrigin();
  return `${origin}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

export function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Turn plain paragraphs into escaped HTML blocks. */
export function renderEmailParagraphs(paragraphs: string[]): string {
  return paragraphs
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p class="email-copy" style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${COLORS.body};">${escapeEmailHtml(p).replace(/\n/g, "<br/>")}</p>`
    )
    .join("");
}

function emailSafeImageUrl(value: string | undefined): string {
  const raw = value?.trim() ?? "";
  if (!raw || raw.toLowerCase().startsWith("data:")) return "";
  const absolute = /^https?:\/\//i.test(raw) ? raw : emailAbsoluteUrl(raw);
  try {
    const url = new URL(absolute);
    if (url.protocol !== "https:" || isPrivateOrLocalHostname(url.hostname)) {
      return "";
    }
    return absolute;
  } catch {
    return "";
  }
}

function renderEmailDetailValue(row: EmailDetailRow): string {
  const value = escapeEmailHtml(row.value).replace(/\n/g, "<br/>");
  const name = `<span style="font-size:15px;line-height:1.5;color:${COLORS.title};">${value}</span>`;
  const imageUrl = emailSafeImageUrl(row.imageUrl);
  if (!imageUrl) return name;

  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
  <tr>
    <td style="padding:0 10px 0 0;vertical-align:middle;">
      <img src="${escapeEmailHtml(imageUrl)}" width="40" height="40" alt="" style="display:block;border:0;border-radius:20px;width:40px;height:40px;object-fit:cover;"/>
    </td>
    <td style="vertical-align:middle;">${name}</td>
  </tr>
</table>`;
}

export function renderEmailDetailRows(rows: EmailDetailRow[]): string {
  const filtered = rows.filter((row) => row.value.trim());
  if (filtered.length === 0) return "";

  const cells = filtered
    .map((row, index) => {
      const label = escapeEmailHtml(row.label);
      const border =
        index === filtered.length - 1
          ? "none"
          : `1px solid ${COLORS.hairline}`;
      const align = row.imageUrl ? "middle" : "top";
      return `<tr>
  <td style="padding:12px 0;border-bottom:${border};vertical-align:${align};width:34%;">
    <span style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:${COLORS.muted};">${label}</span>
  </td>
  <td style="padding:12px 0 12px 16px;border-bottom:${border};vertical-align:${align};">
    ${renderEmailDetailValue(row)}
  </td>
</tr>`;
    })
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-collapse:collapse;border-radius:12px;background:${COLORS.panelBg};">
  <tr>
    <td style="padding:4px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${cells}</table>
    </td>
  </tr>
</table>`;
}

export function renderEmailQuote(label: string, body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse;">
  <tr>
    <td style="padding:2px;border-radius:14px;background:${SMOAC_SPECTRUM};">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td style="padding:14px 16px;border-radius:12px;background:${COLORS.quoteBg};">
            <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:${COLORS.muted};">${escapeEmailHtml(label)}</p>
            <p style="margin:0;font-size:15px;line-height:1.6;color:${COLORS.body};">${escapeEmailHtml(trimmed).replace(/\n/g, "<br/>")}</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

export interface EmailBioLinkBubbleOptions {
  title?: string;
  description?: string;
  profileUrl: string;
  viewPageLabel?: string;
  eyebrow?: string;
}

export function renderEmailBioLinkBubble(
  options: EmailBioLinkBubbleOptions
): string {
  const profileUrl = emailAbsoluteUrl(options.profileUrl);
  const safeUrl = escapeEmailHtml(profileUrl);
  const title = escapeEmailHtml(
    options.title ?? "Add your link to your Instagram bio"
  );
  const description = escapeEmailHtml(
    options.description ??
      "Your personal landing page is live. Share this link on your Instagram bio, TikTok, or website so clients can view your verified credentials and book you directly:"
  );
  const viewPageLabel = escapeEmailHtml(
    options.viewPageLabel ?? "View Your Live Page"
  );
  const eyebrow = escapeEmailHtml(
    options.eyebrow ?? "Instagram & Bio Link"
  );
  const displayUrl = escapeEmailHtml(
    profileUrl.replace(/^https?:\/\//i, "")
  );
  const igIcon = emailPublicAssetUrl("/email/icon-instagram.png");
  const tiktokIcon = emailPublicAssetUrl("/email/icon-tiktok.png");
  const webIcon = emailPublicAssetUrl("/email/icon-website.png");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 22px;border-collapse:collapse;">
  <tr>
    <td style="padding:1.5px;border-radius:16px;background:${SMOAC_SPECTRUM};box-shadow:0 10px 30px rgba(0,0,0,0.35);">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <tr>
          <td style="padding:20px 20px 18px;border-radius:14.5px;background:#101014;">
            <p style="margin:0 0 8px;font-family:${FONT_SANS};font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${COLORS.accentSoft};">${eyebrow}</p>
            <h3 style="margin:0 0 8px;font-family:${FONT_SANS};font-size:16px;font-weight:600;line-height:1.35;letter-spacing:-0.01em;color:${COLORS.title};">${title}</h3>
            <p style="margin:0 0 14px;font-family:${FONT_SANS};font-size:14px;line-height:1.55;color:${COLORS.body};">${description}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto 12px;border-collapse:collapse;">
              <tr>
                <td style="padding:0 7px;" align="center">
                  <img src="${escapeEmailHtml(igIcon)}" width="32" height="32" alt="Instagram" style="display:block;border:0;width:32px;height:32px;"/>
                </td>
                <td style="padding:0 7px;" align="center">
                  <img src="${escapeEmailHtml(tiktokIcon)}" width="32" height="32" alt="TikTok" style="display:block;border:0;width:32px;height:32px;"/>
                </td>
                <td style="padding:0 7px;" align="center">
                  <img src="${escapeEmailHtml(webIcon)}" width="32" height="32" alt="Website" style="display:block;border:0;width:32px;height:32px;"/>
                </td>
              </tr>
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;">
              <tr>
                <td style="padding:12px 14px;background:#050507;border:1px solid #2d2d38;border-radius:10px;word-break:break-all;">
                  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,Monaco,Courier,monospace,${FONT_SANS};font-size:13px;font-weight:600;line-height:1.45;color:${COLORS.accentSoft};text-decoration:none;display:block;word-break:break-all;">${displayUrl}</a>
                </td>
              </tr>
            </table>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0;border-collapse:collapse;">
              <tr>
                <td style="border-radius:999px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.2);">
                  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:9px 20px;font-family:${FONT_SANS};font-size:13px;font-weight:600;letter-spacing:0.01em;color:${COLORS.ctaText};text-decoration:none;">${viewPageLabel} &rarr;</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

export function renderEmailCta(cta: EmailCta): string {
  const href = escapeEmailHtml(emailAbsoluteUrl(cta.href));
  const label = escapeEmailHtml(cta.label);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px 0 8px;border-collapse:collapse;">
  <tr>
    <td class="email-cta" bgcolor="${COLORS.accent}" style="border-radius:999px;background-color:${COLORS.accent};background-image:${SMOAC_SPECTRUM};">
      <a href="${href}" style="display:inline-block;padding:14px 28px;font-family:${FONT_SANS};font-size:14px;font-weight:600;letter-spacing:0.01em;color:${COLORS.ctaText};text-decoration:none;">${label}</a>
    </td>
  </tr>
</table>`;
}

/** Second choice under the main button. Filled blue pill, same shape as the SMOAC action. */
export function renderEmailOutlineCta(cta: EmailCta): string {
  const href = escapeEmailHtml(emailAbsoluteUrl(cta.href));
  const label = escapeEmailHtml(cta.label);
  const blue =
    "linear-gradient(165deg,#7dd3fc 0%,#0ea5e9 52%,#6366f1 100%)";
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border-collapse:collapse;">
  <tr>
    <td class="email-cta-blue" bgcolor="#0ea5e9" style="border-radius:999px;background-color:#0ea5e9;background-image:${blue};">
      <a href="${href}" style="display:inline-block;padding:14px 28px;font-family:${FONT_SANS};font-size:14px;font-weight:600;letter-spacing:0.01em;color:#ffffff;text-decoration:none;">${label}</a>
    </td>
  </tr>
</table>`;
}

export function renderEmailTextLink(label: string, href: string): string {
  const safeHref = escapeEmailHtml(emailAbsoluteUrl(href));
  const safeLabel = escapeEmailHtml(label);
  return `<p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:${COLORS.muted};">
  <a href="${safeHref}" style="color:${COLORS.accentSoft};text-decoration:underline;">${safeLabel}</a>
</p>`;
}

export interface WrapTransactionalEmailOptions {
  /** Inbox preview text */
  preheader?: string;
  eyebrow?: string;
  title: string;
  /**
   * Trusted heading markup. When set, replaces the escaped `title` heading.
   * Do not pass user-authored HTML.
   */
  titleHtml?: string;
  bodyHtml: string;
  /** Inner column width in pixels. Defaults to 560. */
  maxWidth?: number;
  cta?: EmailCta;
  /** Outline button under `cta`, with an “or” between them. */
  secondaryCta?: EmailCta;
  secondaryLink?: EmailCta;
  footerNote?: string;
  unsubscribeHref?: string;
}

/**
 * iPhone Mail inverts an already-dark email to white when color-scheme is
 * `dark` and the navy is only a CSS background. `light only` plus bgcolor
 * keeps the authored navy charcoal in both appearances.
 */
export function emailDarkModeLock(): string {
  return `<meta name="color-scheme" content="light only"/>
  <meta name="supported-color-schemes" content="light only"/>
  <style>
    :root { color-scheme: light only; supported-color-schemes: light only; }
    body.email-canvas, table.email-canvas, td.email-canvas { background-color:${COLORS.page} !important; }
    td.email-card { background-color:${COLORS.card} !important; }
    td.email-rim { background-color:${COLORS.accent} !important; background-image:${SMOAC_SPECTRUM} !important; }
    td.email-cta { background-color:${COLORS.accent} !important; background-image:${SMOAC_SPECTRUM} !important; }
    td.email-cta a { color:${COLORS.ctaText} !important; }
    td.email-cta-blue { background-color:#0ea5e9 !important; background-image:linear-gradient(165deg,#7dd3fc 0%,#0ea5e9 52%,#6366f1 100%) !important; }
    td.email-cta-blue a { color:#ffffff !important; }
    @media (prefers-color-scheme: dark) {
      body.email-canvas, table.email-canvas, td.email-canvas { background-color:${COLORS.page} !important; }
      td.email-card { background-color:${COLORS.card} !important; }
      td.email-rim { background-color:${COLORS.accent} !important; background-image:${SMOAC_SPECTRUM} !important; }
      td.email-cta { background-color:${COLORS.accent} !important; background-image:${SMOAC_SPECTRUM} !important; }
      td.email-cta a { color:${COLORS.ctaText} !important; }
      td.email-cta-blue { background-color:#0ea5e9 !important; background-image:linear-gradient(165deg,#7dd3fc 0%,#0ea5e9 52%,#6366f1 100%) !important; }
      td.email-cta-blue a { color:#ffffff !important; }
      .email-title { color:${COLORS.title} !important; }
      p.email-copy { color:${COLORS.body} !important; }
      .email-eyebrow { color:${COLORS.accentSoft} !important; }
      .email-muted { color:${COLORS.muted} !important; }
      .email-link { color:${COLORS.accentSoft} !important; }
    }
  </style>`;
}

/**
 * Full HTML document for transactional mail — brand-first dark shell.
 */
export function wrapTransactionalEmailHtml(
  options: WrapTransactionalEmailOptions
): string {
  const origin = emailSiteOrigin();
  const logoUrl = emailPublicAssetUrl("/smoac-mark.png");
  const wordmarkUrl = emailPublicAssetUrl("/smoac-wordmark.png");
  const preheader = escapeEmailHtml(options.preheader ?? options.title);
  const eyebrow = options.eyebrow
    ? escapeEmailHtml(options.eyebrow)
    : BRAND_NAME;
  const title = escapeEmailHtml(options.title);
  const footerNote = escapeEmailHtml(
    options.footerNote ??
      "Luxury wellness marketplace · Find specialists near you."
  );
  const year = new Date().getFullYear();
  const maxWidth =
    options.maxWidth && options.maxWidth >= 480 && options.maxWidth <= 640
      ? Math.round(options.maxWidth)
      : 560;

  const heading = options.titleHtml
    ? options.titleHtml
    : `<h1 class="email-title" style="margin:0 0 18px;font-family:${FONT_SANS};font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:${COLORS.title};">${title}</h1>`;

  const ctaHtml = options.cta ? renderEmailCta(options.cta) : "";
  const secondaryCtaHtml = options.secondaryCta
    ? `${
        options.cta
          ? `<p style="margin:2px 0 10px;font-family:${FONT_SANS};font-size:11px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:${COLORS.muted};">or</p>`
          : ""
      }${renderEmailOutlineCta(options.secondaryCta)}`
    : "";
  const secondaryHtml = options.secondaryLink
    ? renderEmailTextLink(
        options.secondaryLink.label,
        options.secondaryLink.href
      )
    : "";
  const unsubscribeHtml = options.unsubscribeHref
    ? `<p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted};">
  <a href="${escapeEmailHtml(emailAbsoluteUrl(options.unsubscribeHref))}" style="color:${COLORS.accentSoft};text-decoration:underline;">Unsubscribe</a>
</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  ${emailDarkModeLock()}
  <title>${title}</title>
</head>
<body class="email-canvas" bgcolor="${COLORS.page}" style="margin:0;padding:0;background-color:${COLORS.page};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
  <table class="email-canvas" role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${COLORS.page}" style="background-color:${COLORS.page};border-collapse:collapse;">
    <tr>
      <td class="email-canvas" align="center" bgcolor="${COLORS.page}" style="padding:32px 16px;background-color:${COLORS.page};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:${maxWidth}px;border-collapse:collapse;">
          <tr>
            <td align="center" style="padding:0 0 24px;">
              <a href="${escapeEmailHtml(origin)}" style="text-decoration:none;">
                <img src="${escapeEmailHtml(logoUrl)}" width="40" height="40" alt="" style="display:block;margin:0 auto 12px;border:0;border-radius:11px;"/>
                <img src="${escapeEmailHtml(wordmarkUrl)}" width="148" height="27" alt="${BRAND_NAME}" style="display:block;margin:0 auto;border:0;height:27px;width:auto;max-width:160px;"/>
              </a>
            </td>
          </tr>
          <tr>
            <td class="email-rim" bgcolor="${COLORS.accent}" style="padding:2px;border-radius:18px;background-color:${COLORS.accent};background-image:${SMOAC_SPECTRUM};box-shadow:0 18px 48px rgba(0,0,0,0.45);">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                <tr>
                  <td class="email-card" bgcolor="${COLORS.card}" style="padding:28px 28px 24px;border-radius:16px;background-color:${COLORS.card};">
                    <p class="email-eyebrow" style="margin:0 0 10px;font-family:${FONT_SANS};font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.accentSoft};">${eyebrow}</p>
                    ${heading}
                    <div class="email-copy" style="font-family:${FONT_SANS};">
                      ${options.bodyHtml}
                      ${ctaHtml}
                      ${secondaryCtaHtml}
                      ${secondaryHtml}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-muted" align="center" style="padding:22px 12px 0;font-family:${FONT_SANS};">
              <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:${COLORS.muted};">${footerNote}</p>
              ${unsubscribeHtml}
              <p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted};">
                Questions?
                <a class="email-link" href="${escapeEmailHtml(supportMailto())}" style="color:${COLORS.accentSoft};text-decoration:underline;">${escapeEmailHtml(SUPPORT_EMAIL)}</a>
              </p>
              <p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted};">
                <a class="email-link" href="${escapeEmailHtml(origin)}" style="color:${COLORS.accentSoft};text-decoration:none;">${escapeEmailHtml(origin.replace(/^https?:\/\//, ""))}</a>
                · © ${year} ${BRAND_NAME}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
