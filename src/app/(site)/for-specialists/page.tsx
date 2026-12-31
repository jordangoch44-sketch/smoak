import type { Metadata } from "next";
import { SpecialistFunnelPage } from "@/components/specialist-funnel/SpecialistFunnelPage";
import { loadPublicCatalogForServer } from "@/lib/profiles/fetch-approved-catalog-server";
import { NOINDEX_FOLLOW_NONE } from "@/lib/seo/noindex";
import {
  SPECIALIST_FUNNEL_COPY,
  buildSpecialistFunnelJoinHref,
  pickSpecialistFunnelProof,
  type SpecialistFunnelSearchParams,
} from "@/lib/specialist-funnel";

export const metadata: Metadata = {
  title: "List your practice",
  description: SPECIALIST_FUNNEL_COPY.lede,
  ...NOINDEX_FOLLOW_NONE,
};

export default async function ForSpecialistsPage({
  searchParams,
}: {
  searchParams: Promise<SpecialistFunnelSearchParams>;
}) {
  const params = await searchParams;
  const { trainers } = await loadPublicCatalogForServer();

  return (
    <SpecialistFunnelPage
      joinHref={buildSpecialistFunnelJoinHref(params)}
      proof={pickSpecialistFunnelProof(trainers)}
    />
  );
}
