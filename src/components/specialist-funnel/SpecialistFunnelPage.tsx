import Link from "next/link";
import { MetaViewContent } from "@/components/analytics/MetaViewContent";
import { Logo } from "@/components/ui/Logo";
import { TrainerThumbnail } from "@/components/ui/TrainerThumbnail";
import {
  SPECIALIST_FUNNEL_BENEFITS,
  SPECIALIST_FUNNEL_COPY,
  SPECIALIST_FUNNEL_FAQS,
  SPECIALIST_FUNNEL_FIT,
  SPECIALIST_FUNNEL_STEPS,
  type SpecialistFunnelProof,
} from "@/lib/specialist-funnel";
import { SITE_ROUTES } from "@/lib/navigation";

interface SpecialistFunnelPageProps {
  joinHref: string;
  proof: SpecialistFunnelProof[];
}

function FunnelCta({
  href,
  className,
}: {
  href: string;
  className?: string;
}) {
  return (
    <Link href={href} className={className ?? "specialist-funnel__cta"}>
      {SPECIALIST_FUNNEL_COPY.cta}
    </Link>
  );
}

export function SpecialistFunnelPage({
  joinHref,
  proof,
}: SpecialistFunnelPageProps) {
  return (
    <div className="specialist-funnel">
      <MetaViewContent contentType="landing" />
      <div className="specialist-funnel__backdrop" aria-hidden />

      <header className="specialist-funnel__top">
        <Logo
          href={null}
          markOnly
          priority
          className="specialist-funnel__logo"
        />
        <FunnelCta href={joinHref} className="specialist-funnel__cta specialist-funnel__cta--compact" />
      </header>

      <main className="specialist-funnel__main">
        <section className="specialist-funnel__hero" aria-labelledby="specialist-funnel-title">
          <p className="specialist-funnel__eyebrow">{SPECIALIST_FUNNEL_COPY.eyebrow}</p>
          <h1 id="specialist-funnel-title" className="specialist-funnel__title">
            {SPECIALIST_FUNNEL_COPY.title}
          </h1>
          <p className="specialist-funnel__lede">{SPECIALIST_FUNNEL_COPY.lede}</p>
          <FunnelCta href={joinHref} />
          <p className="specialist-funnel__hint">{SPECIALIST_FUNNEL_COPY.ctaHint}</p>
        </section>

        <section className="specialist-funnel__section" aria-labelledby="specialist-funnel-proof">
          <h2 id="specialist-funnel-proof" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.proofTitle}
          </h2>
          <p className="specialist-funnel__section-lede">
            {SPECIALIST_FUNNEL_COPY.proofLede}
          </p>
          {proof.length > 0 ? (
            <ul className="specialist-funnel__proof">
              {proof.map((item) => (
                <li key={item.id} className="specialist-funnel__proof-card">
                  <div className="specialist-funnel__proof-photo">
                    <TrainerThumbnail
                      src={item.image}
                      name={item.name}
                      size="card"
                    />
                  </div>
                  <div className="specialist-funnel__proof-copy">
                    <p className="specialist-funnel__proof-name">{item.name}</p>
                    <p className="specialist-funnel__proof-meta">
                      {item.profession}
                      {item.location ? ` · ${item.location}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="specialist-funnel__proof-fallback">
              <p className="specialist-funnel__proof-name">Your listing</p>
              <p className="specialist-funnel__proof-meta">
                Photos, specialties, pricing, and a client inquiry button.
              </p>
            </div>
          )}
        </section>

        <section className="specialist-funnel__section" aria-labelledby="specialist-funnel-steps">
          <h2 id="specialist-funnel-steps" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.stepsTitle}
          </h2>
          <ol className="specialist-funnel__steps">
            {SPECIALIST_FUNNEL_STEPS.map((step) => (
              <li key={step.n} className="specialist-funnel__step">
                <span className="specialist-funnel__step-n">{step.n}</span>
                <div>
                  <h3 className="specialist-funnel__step-title">{step.title}</h3>
                  <p className="specialist-funnel__step-body">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="specialist-funnel__section" aria-labelledby="specialist-funnel-benefits">
          <h2 id="specialist-funnel-benefits" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.benefitsTitle}
          </h2>
          <ul className="specialist-funnel__benefits">
            {SPECIALIST_FUNNEL_BENEFITS.map((item) => (
              <li key={item.title} className="specialist-funnel__benefit">
                <h3 className="specialist-funnel__benefit-title">{item.title}</h3>
                <p className="specialist-funnel__benefit-body">{item.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="specialist-funnel__money" aria-labelledby="specialist-funnel-money">
          <h2 id="specialist-funnel-money" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.moneyTitle}
          </h2>
          <p className="specialist-funnel__section-lede">
            {SPECIALIST_FUNNEL_COPY.moneyBody}
          </p>
        </section>

        <section className="specialist-funnel__section" aria-labelledby="specialist-funnel-fit">
          <h2 id="specialist-funnel-fit" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.fitTitle}
          </h2>
          <ul className="specialist-funnel__fit">
            {SPECIALIST_FUNNEL_FIT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="specialist-funnel__section" aria-labelledby="specialist-funnel-faq">
          <h2 id="specialist-funnel-faq" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.faqTitle}
          </h2>
          <div className="specialist-funnel__faq">
            {SPECIALIST_FUNNEL_FAQS.map((item) => (
              <details key={item.q} className="specialist-funnel__faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="specialist-funnel__close" aria-labelledby="specialist-funnel-close">
          <h2 id="specialist-funnel-close" className="specialist-funnel__heading">
            {SPECIALIST_FUNNEL_COPY.closeTitle}
          </h2>
          <p className="specialist-funnel__section-lede">
            {SPECIALIST_FUNNEL_COPY.closeLede}
          </p>
          <FunnelCta href={joinHref} />
        </section>
      </main>

      <footer className="specialist-funnel__legal">
        <Link href={SITE_ROUTES.privacy}>Privacy</Link>
        <Link href={SITE_ROUTES.terms}>Terms</Link>
        <Link href={SITE_ROUTES.contact}>Contact</Link>
      </footer>

      <div className="specialist-funnel__sticky">
        <FunnelCta href={joinHref} />
      </div>
    </div>
  );
}
