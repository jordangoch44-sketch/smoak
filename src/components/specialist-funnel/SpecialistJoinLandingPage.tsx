import Link from "next/link";
import { MetaViewContent } from "@/components/analytics/MetaViewContent";
import { JoinLandingAnalytics } from "@/components/specialist-funnel/JoinLandingAnalytics";
import { JoinLandingCta } from "@/components/specialist-funnel/JoinLandingCta";
import { JoinLandingHeroPhone } from "@/components/specialist-funnel/JoinLandingHeroPhone";
import { JoinLandingStickyCta } from "@/components/specialist-funnel/JoinLandingStickyCta";
import { JoinLiveSpecialists } from "@/components/specialist-funnel/JoinLiveSpecialists";
import { CoinIcon, PercentIcon, TagIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import {
  SPECIALIST_JOIN_LANDING_BENEFITS,
  SPECIALIST_JOIN_LANDING_COPY,
  SPECIALIST_JOIN_LANDING_FAQS,
  SPECIALIST_JOIN_LANDING_FIT,
  SPECIALIST_JOIN_LANDING_STEPS,
  type SpecialistJoinLiveCard,
} from "@/lib/specialist-join-landing";
import { SITE_ROUTES } from "@/lib/navigation";

function JoinLandingOfferIcon({
  id,
}: {
  id: (typeof SPECIALIST_JOIN_LANDING_COPY.offer)[number]["id"];
}) {
  if (id === "commission") {
    return <PercentIcon className="join-landing__offer-icon h-4 w-4" />;
  }
  if (id === "keep") {
    return <CoinIcon className="join-landing__offer-icon h-4 w-4" />;
  }
  return <TagIcon className="join-landing__offer-icon h-4 w-4" />;
}

export function SpecialistJoinLandingPage({
  joinHref,
  liveCards,
}: {
  joinHref: string;
  liveCards: SpecialistJoinLiveCard[];
}) {
  return (
    <div className="join-landing">
      <MetaViewContent contentType="landing" />
      <JoinLandingAnalytics />
      <div className="join-landing__aurora" aria-hidden />

      <header className="join-landing__top">
        <Logo href={null} markOnly priority className="join-landing__logo" />
      </header>

      <main className="join-landing__main">
        <section className="join-landing__hero" aria-labelledby="join-landing-title">
          <p className="join-landing__eyebrow">{SPECIALIST_JOIN_LANDING_COPY.eyebrow}</p>
          <h1 id="join-landing-title" className="join-landing__title">
            Stop chasing clients. Let them find{" "}
            <span className="join-landing__grad">you.</span>
          </h1>
          <p className="join-landing__subhead">{SPECIALIST_JOIN_LANDING_COPY.subhead}</p>
          <JoinLandingHeroPhone />
          <ul className="join-landing__offer">
            {SPECIALIST_JOIN_LANDING_COPY.offer.map((item) => (
              <li key={item.id}>
                <JoinLandingOfferIcon id={item.id} />
                {item.label}
              </li>
            ))}
          </ul>
          <JoinLandingCta href={joinHref} />
        </section>

        <JoinLiveSpecialists cards={liveCards} />

        <section className="join-landing__section" aria-labelledby="join-landing-steps">
          <p className="join-landing__eyebrow">How it works</p>
          <h2 id="join-landing-steps" className="join-landing__heading">
            Three steps to a public listing
          </h2>
          <ol className="join-landing__steps">
            {SPECIALIST_JOIN_LANDING_STEPS.map((step) => (
              <li key={step.n} className="join-landing__step">
                <span className="join-landing__step-n">{step.n}</span>
                <div>
                  <h3 className="join-landing__step-title">{step.title}</h3>
                  <p className="join-landing__step-body">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="join-landing__section" aria-labelledby="join-landing-benefits">
          <p className="join-landing__eyebrow">What you get</p>
          <h2 id="join-landing-benefits" className="join-landing__heading">
            A listing built for local search
          </h2>
          <ul className="join-landing__benefits">
            {SPECIALIST_JOIN_LANDING_BENEFITS.map((item) => (
              <li key={item.title} className="join-landing__benefit">
                <h3 className="join-landing__benefit-title">{item.title}</h3>
                <p className="join-landing__benefit-body">{item.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="join-landing__money" aria-labelledby="join-landing-money">
          <p className="join-landing__eyebrow">Pricing</p>
          <h2 id="join-landing-money" className="join-landing__heading">
            {SPECIALIST_JOIN_LANDING_COPY.moneyTitle}
          </h2>
          <p className="join-landing__section-lede">
            {SPECIALIST_JOIN_LANDING_COPY.moneyBody}
          </p>
        </section>

        <section className="join-landing__section" aria-labelledby="join-landing-fit">
          <p className="join-landing__eyebrow">Who it is for</p>
          <h2 id="join-landing-fit" className="join-landing__heading">
            {SPECIALIST_JOIN_LANDING_COPY.fitTitle}
          </h2>
          <ul className="join-landing__fit">
            {SPECIALIST_JOIN_LANDING_FIT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="join-landing__section" aria-labelledby="join-landing-faq">
          <p className="join-landing__eyebrow">FAQ</p>
          <h2 id="join-landing-faq" className="join-landing__heading">
            {SPECIALIST_JOIN_LANDING_COPY.faqTitle}
          </h2>
          <div className="join-landing__faq">
            {SPECIALIST_JOIN_LANDING_FAQS.map((item) => (
              <details key={item.q} className="join-landing__faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="join-landing__close" aria-labelledby="join-landing-close">
          <h2 id="join-landing-close" className="join-landing__heading">
            {SPECIALIST_JOIN_LANDING_COPY.closeTitle}
          </h2>
          <p className="join-landing__section-lede">
            {SPECIALIST_JOIN_LANDING_COPY.closeLede}
          </p>
          <JoinLandingCta href={joinHref} />
        </section>
      </main>

      <footer className="join-landing__legal">
        <Link href={SITE_ROUTES.privacy}>Privacy</Link>
        <Link href={SITE_ROUTES.terms}>Terms</Link>
        <Link href={SITE_ROUTES.contact}>Contact</Link>
      </footer>

      <JoinLandingStickyCta href={joinHref} />
    </div>
  );
}
