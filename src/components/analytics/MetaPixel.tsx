"use client";

import Script from "next/script";
import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  captureAttribution,
  getMetaPixelId,
  trackPageView,
} from "@/lib/analytics/meta";

function MetaPixelTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";

  useEffect(() => {
    captureAttribution(search ? `?${search}` : "");
  }, [pathname, search]);

  useEffect(() => {
    if (!pathname) return;
    trackPageView(pathname);
  }, [pathname]);

  return null;
}

/**
 * Loads the Meta base pixel once and records PageView + attribution.
 * Renders nothing when NEXT_PUBLIC_META_PIXEL_ID is unset.
 */
export function MetaPixel() {
  const pixelId = getMetaPixelId();

  return (
    <>
      {pixelId ? (
        <Script id="meta-pixel-base" strategy="afterInteractive">
          {`
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${pixelId}');
          `}
        </Script>
      ) : null}
      <Suspense fallback={null}>
        <MetaPixelTracker />
      </Suspense>
    </>
  );
}
