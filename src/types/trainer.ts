import type { SpecialistServiceType, TravelToClients } from "@/types/specialist-service-area";
import type { SpecialistTrainingOptionId } from "@/types/specialist-training-options";
import type { SpecialistPricingOffering } from "@/types/specialist-pricing";
import type { SpecialistFaqAnswers } from "@/lib/specialist-faqs";
import type { SpecialistProfileStyle } from "@/lib/specialist-profile-style";

export type Gender = "male" | "female" | "non-binary";

/** Tag-style specialties shown on cards and filterable in Explore */
export type Specialty = string;

export interface Review {
  id: string;
  author: string;
  rating: number;
  text: string;
  date: string;
}

export interface Certification {
  name: string;
  issuer: string;
  year: number;
}

export interface SocialLinks {
  instagram?: string;
  twitter?: string;
  linkedin?: string;
  website?: string;
  tiktok?: string;
  /** Google Maps / Business Profile URL (Pro connect — optional). */
  googleReviewsUrl?: string;
  /** Google Places Place ID for review sync (Pro connect — optional). */
  googlePlaceId?: string;
  /** Cached Place Details rating (Pro). */
  googleRating?: number;
  /** Cached Place Details review count (Pro). */
  googleReviewCount?: number;
  /** ISO timestamp of last Places fetch. */
  googleFetchedAt?: string;
}

export interface TrainerMediaItem {
  id: string;
  type: "image" | "video";
  src: string;
  poster?: string;
  /** Trimmed clip length in seconds (videos). */
  duration?: number;
  /** Source in-point for a trimmed profile video. */
  trimStart?: number;
  /** Source out-point for a trimmed profile video. */
  trimEnd?: number;
  alt: string;
}

export interface ClientTransformationPhoto {
  id: string;
  src: string;
  alt: string;
}

/** Pro / PRO+ intro clip — “Hi, I'm X” play control above the public bio. */
export interface TrainerIntroVideo {
  src: string;
  poster?: string;
  duration?: number;
}

/** Per-platform review counts — `reviewCount` is derived from these when present */
export interface TrainerReviewSources {
  smoac?: number;
  google?: number;
  yelp?: number;
  other?: number;
}

/**
 * Marketplace provider record.
 * TODO: Rename type Trainer → Provider and route /trainers → /providers when safe.
 */
export interface Trainer {
  id: string;
  /**
   * Public marketplace path (`/trainers/{slug}`). Internal `id` stays the
   * data key for saves, inquiries, and reviews.
   */
  slug?: string;
  name: string;
  /**
   * Personal first name (from onboarding full name / profiles.first_name).
   * Optional so seed/demo rows stay unchanged.
   */
  specialistFirstName?: string;
  /**
   * Personal name for marketplace search (first + last).
   * Listing name stays `name`. Not shown on cards.
   */
  specialistPersonName?: string;
  /** Main profession category on cards — one of MAIN_PROFESSION_CATEGORIES */
  profession: string;
  /** Short positioning line on profile */
  title: string;
  /** Display string, e.g. “Mira Mesa, San Diego” — keep in sync with city/neighborhood */
  location: string;
  /** Primary city — aligns with MARKETPLACE_CITIES / provider onboarding */
  city: string;
  /** US state abbreviation — from primary ZIP lookup */
  state?: string;
  /** Primary neighborhood or area within city */
  neighborhood: string;
  /** Additional neighborhoods/areas served (onboarding: multi-select) */
  serviceArea: string[];
  /** Extra ZIP codes served — from join application */
  serviceAreaZipCodes?: string[];
  /** Optional free-text service area from join application */
  serviceAreaDescription?: string;
  /** Primary practice ZIP — used for proximity sorting */
  zipCode: string;
  latitude: number;
  longitude: number;
  /**
   * Work / facility address from onboarding. Shown on the Details tab
   * when the specialist opted into a precise pin (`locationPrecision: address`).
   */
  workAddress?: string;
  /**
   * Optional explicit gym id. When set, map pins group on this id.
   * Different ids stay separate even at the same street address.
   * Without it, specialists who saved the same confirmed street address
   * still share one gym pin.
   */
  gymLocationId?: string;
  /** zip = ZIP centroid (default for existing profiles); address = pinned street */
  locationPrecision?: "zip" | "address";
  /** Optional secondary facility — shown on the public profile only.
   * Maps, Explore distance, and search stay on the primary pin. */
  workAddress2?: string;
  locationPrecision2?: "zip" | "address";
  city2?: string;
  neighborhood2?: string;
  zipCode2?: string;
  latitude2?: number;
  longitude2?: number;
  /** Yes / no / n/a — whether the specialist travels to the client */
  travelToClients?: TravelToClients;
  /** When true, user ZIP within serviceRadiusMiles can match in Explore */
  willingToTravel?: boolean;
  /** How far the specialist typically travels for sessions */
  serviceRadiusMiles?: number;
  /** Stored travel radius option value (e.g. "15", "50+") */
  travelRadius?: string;
  /** In-person, virtual, or both — drives matching */
  serviceType?: SpecialistServiceType;
  /** One-on-one / semi-private / class / online / hybrid — public “Training options” */
  trainingOptions?: SpecialistTrainingOptionId[];
  /** Paid placement — stays above organic results when sorting by user ZIP */
  sponsored?: boolean;
  /**
   * Paid category spotlight — prioritized in Explore when browsing matching
   * profession / specialty.
   */
  categorySpotlight?: boolean;
  /** High-trust badge — organic tie-breaker near equal distance */
  verified?: boolean;
  specialty: string[];
  /**
   * Up to three specialties featured on marketplace cards.
   * When empty/absent, cards use the first specialties from `specialty`.
   */
  homepageSpecialties?: string[];
  gender: Gender | "";
  /**
   * High end of the advertised 1:1 session range (USD). Also the legacy
   * single listing rate and `specialist_profiles.price_per_session`.
   */
  pricePerSession: number;
  /** Low end of the advertised 1:1 session range (USD). */
  pricePerSessionMin?: number;
  /** High end of the advertised 1:1 session range (USD). */
  pricePerSessionMax?: number;
  /** Specialist-authored packages on the Details tab (Pricing & Packages). */
  pricingOfferings?: SpecialistPricingOffering[];
  /**
   * Opt into the marketplace “Free 1st session” rail.
   * New specialists start Off; unset on older listings still reads as On.
   * Public placement still requires Pro / PRO+.
   */
  offersFreeFirstSession?: boolean;
  rating: number;
  /** Sum of `reviewSources` when set; otherwise legacy total */
  reviewCount: number;
  reviewSources?: TrainerReviewSources;
  /** Hero slideshow URLs — falls back to `heroImage` when empty */
  galleryImages: string[];
  /** Per-image hero framing — full photos stay intact for gallery view */
  gallerySlideshowFrames?: Record<
    string,
    { x: number; y: number; zoom: number }
  >;
  /**
   * Legacy stored pins. The public profile shows the gallery strip
   * in slideshow order and does not read this field.
   */
  pinnedPhotos?: string[];
  image: string;
  heroImage: string;
  /**
   * Pro / PRO+ intro clip. Marketplace hides it on Free; stored value stays
   * in specialist_profiles until the specialist restores a paid plan.
   */
  introVideo?: TrainerIntroVideo;
  bio: string;
  /**
   * Answered public FAQs. Unanswered prompts are omitted.
   * The edit form keeps the full ten-question map in profile overrides.
   */
  faqAnswers?: SpecialistFaqAnswers;
  /** “Are we the right fit?” copy — one paragraph, or legacy client-type pills */
  bestFor: string[];
  coachingStyle: string[];
  whyClientsChoose: string[];
  /** Optional — marketplace / application rows may omit curated result chips */
  resultsSnapshot?: string[] | null;
  sessionExperience: string[];
  gallery: TrainerMediaItem[];
  clientTransformations: ClientTransformationPhoto[];
  featured: boolean;
  /** Admin placement — city/leaderboard emphasis */
  topRanked?: boolean;
  /** Listing entitlement mirror (also on user_roles.is_premium) */
  isPremium?: boolean;
  /**
   * Highest paid membership. Stripe/DB key for PRO+ is `platinum`.
   * Independent of Boost placement flags.
   */
  membershipPlan?: "free" | "premium" | "platinum";
  /** Curated profile personalization (ambience glow accent) */
  profileStyle?: SpecialistProfileStyle;
  certifications: Certification[];
  reviews: Review[];
  social: SocialLinks;
  /**
   * Public profiles only. True when a private inbox exists that is not the
   * support address. The address itself is never sent to the browser.
   */
  acceptsInquiries?: boolean;
}
