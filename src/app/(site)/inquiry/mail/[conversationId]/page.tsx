import type { Metadata } from "next";
import { InquiryDirectMailLaunch } from "@/components/inquiry/InquiryDirectMailLaunch";
import {
  loadInquiryDirectMail,
  parseInquiryDirectMailTarget,
} from "@/lib/inquiry/inquiry-direct-mail";
import { NOINDEX_FOLLOW_NONE } from "@/lib/seo/noindex";

export const metadata: Metadata = {
  title: "Email on SMOAC",
  ...NOINDEX_FOLLOW_NONE,
};

interface PageProps {
  params: Promise<{ conversationId: string }>;
  searchParams: Promise<{ to?: string }>;
}

export default async function InquiryDirectMailPage({
  params,
  searchParams,
}: PageProps) {
  const { conversationId } = await params;
  const { to } = await searchParams;
  const target = parseInquiryDirectMailTarget(to);
  const mail = target
    ? await loadInquiryDirectMail(decodeURIComponent(conversationId), target)
    : null;

  if (!mail) {
    return (
      <main className="legal-page">
        <article className="legal-page__article">
          <h1 className="legal-page__title">This link is unavailable</h1>
          <p className="legal-page__lede">
            Open the conversation in SMOAC to reply there.
          </p>
        </article>
      </main>
    );
  }

  return <InquiryDirectMailLaunch {...mail} />;
}
