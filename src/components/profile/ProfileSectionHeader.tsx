import type { ComponentType } from "react";
import { PRICING_PACKAGES_SECTION_TITLE } from "@/lib/specialist-pricing";
import { RIGHT_FIT_SECTION_TITLE } from "@/lib/specialist-right-fit";
import {
  AboutMeHeadingIcon,
  ClientResultsHeadingIcon,
  CoachingStyleHeadingIcon,
  CredentialsHeadingIcon,
  FaqsHeadingIcon,
  LocationHeadingIcon,
  PricingHeadingIcon,
  RightFitHeadingIcon,
  SpecialtiesHeadingIcon,
  TrainingOptionsHeadingIcon,
} from "./ProfileSectionHeadingIcons";

interface ProfileSectionHeaderProps {
  title: string;
  trailing?: React.ReactNode;
}

interface GlyphProps {
  className?: string;
}

const SECTION_ICONS: Record<
  string,
  { Icon: ComponentType<GlyphProps>; tone: string }
> = {
  "About Me": { Icon: AboutMeHeadingIcon, tone: "about" },
  Specialties: { Icon: SpecialtiesHeadingIcon, tone: "specialties" },
  [RIGHT_FIT_SECTION_TITLE]: { Icon: RightFitHeadingIcon, tone: "fit" },
  "Location and travel": { Icon: LocationHeadingIcon, tone: "location" },
  Credentials: { Icon: CredentialsHeadingIcon, tone: "credentials" },
  "Coaching style": { Icon: CoachingStyleHeadingIcon, tone: "coaching" },
  "Training options": { Icon: TrainingOptionsHeadingIcon, tone: "training" },
  [PRICING_PACKAGES_SECTION_TITLE]: { Icon: PricingHeadingIcon, tone: "pricing" },
  "Client Results": { Icon: ClientResultsHeadingIcon, tone: "results" },
  FAQs: { Icon: FaqsHeadingIcon, tone: "faqs" },
};

export function ProfileSectionHeader({
  title,
  trailing,
}: ProfileSectionHeaderProps) {
  const section = SECTION_ICONS[title];
  const Icon = section?.Icon;

  return (
    <div className="profile-section-header-row">
      <div className="profile-section-header-lead">
        {Icon && section ? (
          <span
            className={`profile-section-header-icon profile-section-header-icon--${section.tone}`}
            aria-hidden
          >
            <Icon className="profile-section-header-icon__glyph" />
          </span>
        ) : null}
        <h2 className="profile-section-header">{title}</h2>
      </div>
      {trailing}
    </div>
  );
}
