import { headers } from "next/headers";
import { getSiteUrl } from "@/lib/seo/site-url";

/** Origin of this request, so a phone on the LAN can load the preview image. */
export async function publicOriginFromRequest(): Promise<string> {
  const headerList = await headers();
  const host = (headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "")
    .split(",")[0]
    .trim();
  if (!host) return getSiteUrl();

  const forwarded = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const local =
    host.startsWith("localhost") ||
    host.startsWith("127.") ||
    host.startsWith("192.168.") ||
    host.startsWith("10.") ||
    host.startsWith("[::1]");
  const proto = forwarded || (local ? "http" : "https");
  return `${proto}://${host}`;
}
