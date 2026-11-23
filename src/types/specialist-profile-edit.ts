import type { Certification, Gender } from "@/types/trainer";
import type { SpecialistServiceType, TravelToClients } from "@/types/specialist-service-area";
import type { SpecialistTrainingOptionId } from "@/types/specialist-training-options";
import type { SpecialistPricingOffering } from "@/types/specialist-pricing";
import type { SpecialistFaqAnswers } from "@/lib/specialist-faqs";
import type {
  ProfileAccentId,
  ProfileAvatarFrameId,
  ProfileNameFontId,
  SpecialistProfileStyle,
} from "@/lib/specialist-profile-style";

/** DEV ONLY — specialist-editable profile fields (merged onto seed trainer) */
export interface SpecialistProfileOverrides {
  name?: string;
  title?: string;
  gender?: Gender | "";
  profession?: string;
  specialty?: string[];
  /** Up to three specialties shown on marketplace cards */
  homepageSpecialties?: string[];
  certifications?: Certification[];
  city?: string;
  state?: string;
  neighborhood?: string;
  zipCode?: string;
  serviceType?: SpecialistServiceType;
  trainingOptions?: SpecialistTrainingOptionId[];
  travelRadius?: string;
  travelToClients?: TravelToClients;
  serviceRadiusMiles?: number;
  serviceArea?: string[];
  serviceAreaDescription?: string;
  /** Optional precise work address — private; drives lat/lng when pinned */
  workAddress?: string;
  locationPrecision?: "zip" | "address";
  latitude?: number;
  longitude?: number;
  /** Optional secondary facility — public profile only; not used for maps/search */
  workAddress2?: string;
  locationPrecision2?: "zip" | "address";
  city2?: string;
  neighborhood2?: string;
  zipCode2?: string;
  latitude2?: number;
  longitude2?: number;
  pricePerSession?: number;
  pricePerSessionMin?: number;
  pricePerSessionMax?: number;
  /** Rate cards — one-on-one, membership, pack, drop-in, online, free consult. */
  pricingOfferings?: SpecialistPricingOffering[];
  /** Profile toggle — Pro / PRO+ listing perk. New specialists start Off. */
  offersFreeFirstSession?: boolean;
  bio?: string;
  photoNotes?: string;
  /** JSON map of slideshow image URL → { x, y, zoom } framing for hero cover */
  slideshowFramesJson?: string;
  /** Header / gallery videos (PRO+) — uploaded clips, one URL per line */
  videoNotes?: string;
  /** Header slideshow order, photos and videos mixed, one URL per line */
  headerMediaOrder?: string;
  /** JSON map of video URL → { posterUrl, duration, time } for pin thumbnails */
  videoPostersJson?: string;
  /** Pro / PRO+ intro clip URL — “Hi, I'm X” above the public bio */
  introVideoUrl?: string;
  /** JSON map of intro video URL → { posterUrl, duration, time } */
  introVideoPosterJson?: string;
  transformationNotes?: string;
  bookingAvailability?: string;
  profilePhotoUrl?: string;
  coverImageUrl?: string;
  /** Pro / trial — up to 3 gallery URLs pinned on the public profile (photos or PRO+ videos) */
  pinnedPhotos?: string[];
  phone?: string;
  email?: string;
  instagram?: string;
  website?: string;
  tiktok?: string;
  googleReviewsUrl?: string;
  googlePlaceId?: string;
  experienceYears?: string;
  trainingStyle?: string;
  /** “Are we the right fit?” paragraph (stored as bestClientTypes / bestFor) */
  servicesOffered?: string;
  /** Answers to the fixed public FAQ prompts. Blank answers stay off the profile. */
  faqAnswers?: SpecialistFaqAnswers;
  /** Curated look: ambience glow accent (font/ring are locked) */
  profileStyle?: SpecialistProfileStyle;
}

export type SpecialistProfileEditForm = Required<
  Pick<
    SpecialistProfileOverrides,
    | "name"
    | "title"
    | "gender"
    | "profession"
    | "specialty"
    | "homepageSpecialties"
    | "certifications"
    | "city"
    | "neighborhood"
    | "zipCode"
    | "serviceType"
    | "trainingOptions"
    | "travelRadius"
    | "travelToClients"
    | "serviceArea"
    | "workAddress"
    | "locationPrecision"
    | "workAddress2"
    | "locationPrecision2"
    | "city2"
    | "neighborhood2"
    | "zipCode2"
    | "pricePerSession"
    | "pricePerSessionMin"
    | "pricePerSessionMax"
    | "pricingOfferings"
    | "offersFreeFirstSession"
    | "bio"
    | "photoNotes"
    | "slideshowFramesJson"
    | "videoNotes"
    | "headerMediaOrder"
    | "videoPostersJson"
    | "introVideoUrl"
    | "introVideoPosterJson"
    | "transformationNotes"
    | "bookingAvailability"
    | "profilePhotoUrl"
    | "coverImageUrl"
    | "pinnedPhotos"
    | "phone"
    | "email"
    | "instagram"
    | "website"
    | "tiktok"
    | "googleReviewsUrl"
    | "googlePlaceId"
    | "experienceYears"
    | "trainingStyle"
    | "servicesOffered"
    | "faqAnswers"
  >
> & {
  profileAccent: ProfileAccentId;
  profileAvatarFrame: ProfileAvatarFrameId;
  profileNameFont: ProfileNameFontId;
  /** Set when pinning an exact address; ZIP centroid when precision is zip */
  latitude: number | null;
  longitude: number | null;
  latitude2: number | null;
  longitude2: number | null;
};
