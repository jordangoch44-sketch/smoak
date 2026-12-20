import Image from "next/image";
import Link from "next/link";
import { MARKETPLACE_CITIES } from "@/data/locations";
import { JsonLd } from "@/components/seo/JsonLd";
import { SeoLandingExperience } from "@/components/seo/SeoLandingExperience";
import { rankingHeroSkyline } from "@/lib/ranking-hero";
import {
  buildExploreHrefForLanding,
  landingPlaceChoices,
  marketplaceCityHubPath,
  marketplaceProfessionLandingPath,
} from "@/lib/seo/marketplace-landing";
import {
  landingSearchPhrase,
  MARKETPLACE_PROFESSION_LANDINGS,
  type MarketplaceProfessionLanding,
} from "@/lib/seo/marketplace-slugs";
import type { Trainer } from "@/types/trainer";
import { MetaViewContent } from "@/components/analytics/MetaViewContent";

interface MarketplaceLandingShellProps {
  city: string;
  profession?: MarketplaceProfessionLanding;
  trainers: Trainer[];
  /** Based elsewhere; list this place as a travel area. */
  travelingTrainers: Trainer[];
  jsonLd: Record<string, unknown>[];
}

export function MarketplaceLandingShell({
  city,
  profession,
  trainers,
  travelingTrainers,
  jsonLd,
}: MarketplaceLandingShellProps) {
  const exploreHref = buildExploreHrefForLanding(city, profession);
  const cityHubHref = marketplaceCityHubPath(city);
  const skyline = rankingHeroSkyline(city);
  const titleLead = profession
    ? profession.searchHeading
    : "Health & fitness specialists";
  const subjectPhrase = profession
    ? landingSearchPhrase(profession.searchHeading)
    : "specialists";
  const placeChoices = landingPlaceChoices(city).map((place) => ({
    label: place,
    value: place,
    href: profession
      ? marketplaceProfessionLandingPath(place, profession)
      : marketplaceCityHubPath(place),
  }));
  const professionChoices = [
    {
      label: "All specialists",
      value: "",
      href: cityHubHref,
    },
    ...MARKETPLACE_PROFESSION_LANDINGS.map((entry) => ({
      label: entry.searchHeading,
      value: entry.searchHeading,
      href: marketplaceProfessionLandingPath(city, entry),
    })),
  ];

  const hero = (
    <>
      <div className="seo-landing__skyline" aria-hidden>
        <Image
          src={skyline.src}
          alt=""
          fill
          priority
          sizes="100vw"
          className="seo-landing__skyline-img"
        />
      </div>
      <div className="seo-landing__hero-fade" aria-hidden />

      <div className="seo-landing__hero-copy">
        <nav className="seo-landing__breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden>/</span>
          {profession ? (
            <>
              <Link href={cityHubHref}>{city}</Link>
              <span aria-hidden>/</span>
              <span aria-current="page">{profession.searchHeading}</span>
            </>
          ) : (
            <span aria-current="page">{city}</span>
          )}
        </nav>

        <p className="seo-landing__eyebrow">SMOAC · Health and fitness search</p>
        <h1 className="seo-landing__title">
          <span className="seo-landing__title-line">{titleLead}</span>
          <span className="seo-landing__title-line">
            in <span className="seo-landing__title-place">{city}</span>
          </span>
        </h1>
        <p className="seo-landing__lede">
          <span>
            Verified {subjectPhrase} in {city}.
          </span>
          <span>Specialties, reviews, and rates.</span>
        </p>
      </div>
    </>
  );

  const after = (
    <>
      {profession ? (
        <section className="seo-landing__section" aria-labelledby="seo-faq">
          <h2 id="seo-faq" className="seo-landing__section-title">
            Common questions
          </h2>
          <dl className="seo-landing__faq">
            <div>
              <dt>
                How do I find a {profession.searchSingular} in {city}?
              </dt>
              <dd>
                Browse verified profiles on this page, then open a specialist to see
                specialties, session rates, and client reviews. Use the filters to
                switch neighborhood or profession, or narrow by specialty, gender,
                and price.
              </dd>
            </div>
            <div>
              <dt>Are these {subjectPhrase} independent?</dt>
              <dd>
                Yes. Specialists on SMOAC are independent professionals — not employees of
                SMOAC. You contact them directly through their profile.
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      <section className="seo-landing__section" aria-labelledby="seo-other-cities">
        <h2 id="seo-other-cities" className="seo-landing__section-title">
          {profession ? "Same profession, other cities" : "Other SMOAC markets"}
        </h2>
        <ul className="seo-landing__chip-list">
          {MARKETPLACE_CITIES.filter((entry) => entry !== city)
            .slice(0, 6)
            .map((otherCity) => (
              <li key={otherCity}>
                <Link
                  href={
                    profession
                      ? marketplaceProfessionLandingPath(otherCity, profession)
                      : marketplaceCityHubPath(otherCity)
                  }
                  className="seo-landing__chip seo-landing__chip--muted"
                >
                  {profession
                    ? `${profession.searchHeading} in ${otherCity}`
                    : otherCity}
                </Link>
              </li>
            ))}
        </ul>
      </section>
    </>
  );

  return (
    <div className="seo-landing">
      <MetaViewContent contentType="landing" city={city} />
      {jsonLd.map((data, index) => (
        <JsonLd key={index} data={data} />
      ))}
      <SeoLandingExperience
        hero={hero}
        after={after}
        city={city}
        profession={profession}
        trainers={trainers}
        travelingTrainers={travelingTrainers}
        placeChoices={placeChoices}
        professionChoices={professionChoices}
        subjectPhrase={subjectPhrase}
        exploreHref={exploreHref}
      />
    </div>
  );
}
