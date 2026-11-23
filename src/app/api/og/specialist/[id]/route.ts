import { renderSpecialistShareImage } from "@/lib/seo/specialist-share-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return renderSpecialistShareImage();
}
