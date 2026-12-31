import type { Metadata } from "next";
import { SpecialistJoinLandingPage } from "@/components/specialist-funnel/SpecialistJoinLandingPage";
import { loadPublicCatalogForServer } from "@/lib/profiles/fetch-approved-catalog-server";
import { buildSpecialistFunnelJoinHref } from "@/lib/specialist-funnel";
import {
  SPECIALIST_JOIN_LANDING_COPY,
  pickSpecialistJoinLiveCards,
} from "@/lib/specialist-join-landing";
import type { SpecialistFunnelSearchParams } from "@/lib/specialist-funnel";

export const metadata: Metadata = {
  title: {
    absolute: "Stop chasing clients. Let them find you. | Smoac",
  },
  description: SPECIALIST_JOIN_LANDING_COPY.lede,
};

export default async function JoinLandingPage({
  searchParams,
}: {
  searchParams: Promise<SpecialistFunnelSearchParams>;
}) {
  const params = await searchParams;
  const { trainers } = await loadPublicCatalogForServer();

  return (
    <SpecialistJoinLandingPage
      joinHref={buildSpecialistFunnelJoinHref(params)}
      liveCards={pickSpecialistJoinLiveCards(trainers)}
    />
  );
}
