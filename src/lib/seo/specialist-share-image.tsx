import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/** Wide card. iMessage uses this as the photo above the specialist name. */
export const SPECIALIST_SHARE_IMAGE = { width: 1200, height: 480 } as const;

const WORDMARK_WIDTH = 860;
const WORDMARK_HEIGHT = Math.round(WORDMARK_WIDTH * (177 / 978));

let assetsPromise: Promise<{ wordmark: string; star: string; font: Buffer }> | null = null;

function dataUrl(bytes: Buffer): string {
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

function loadAssets(): Promise<{ wordmark: string; star: string; font: Buffer }> {
  assetsPromise ??= (async () => {
    const [wordmark, star, font] = await Promise.all([
      readFile(path.join(process.cwd(), "public/smoac-wordmark.png")),
      readFile(path.join(process.cwd(), "public/brand/smoac-loader-star.png")),
      readFile(path.join(process.cwd(), "src/lib/seo/fonts/Inter-Medium.ttf")),
    ]);
    return { wordmark: dataUrl(wordmark), star: dataUrl(star), font };
  })();
  return assetsPromise;
}

function shareCard(wordmark: string, star: string) {
  const { width, height } = SPECIALIST_SHARE_IMAGE;
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#000000",
      }}
    >
      <img alt="" src={wordmark} width={WORDMARK_WIDTH} height={WORDMARK_HEIGHT} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          marginTop: 28,
        }}
      >
        <div
          style={{
            fontSize: 36,
            lineHeight: 1,
            color: "#ffffff",
            fontFamily: "Inter",
          }}
        >
          Leave a review
        </div>
        <img
          alt=""
          src={star}
          width={42}
          height={42}
          style={{ marginLeft: 14 }}
        />
      </div>
    </div>
  );
}

/** SMOAC wordmark with “Leave a review” and a star underneath. */
export async function renderSpecialistShareImage(): Promise<Response> {
  const { width, height } = SPECIALIST_SHARE_IMAGE;
  const { wordmark, star, font } = await loadAssets();
  const rendered = new ImageResponse(shareCard(wordmark, star), {
    width,
    height,
    fonts: [{ name: "Inter", data: font, weight: 500, style: "normal" }],
  });
  const body = await rendered.arrayBuffer();
  return new Response(body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=86400",
    },
  });
}
