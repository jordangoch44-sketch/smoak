import type { Trainer } from "@/types";
import { formatTrainerPriceLabel } from "@/lib/home-discovery";
import {
  listingImageUrl,
  type ListingImageWidth,
} from "@/lib/media/listing-image";
import { resolveTrainerProfessionCategory } from "@/lib/profession-category";
import { formatProviderLocation } from "@/lib/provider-location";
import {
  type ExploreMapCluster,
  getClusterHeaderInfo,
} from "@/lib/explore-map-clusters";
import { trainerProfilePath } from "@/lib/trainer-profile-path";
import { getHomepageFeaturedSpecialties } from "@/lib/specialty-display";
import { isTrainerVerified } from "@/lib/trainer-sponsorship";

export { exploreMapCardPhotos } from "@/lib/listing-card-photos";

export function escapeExploreMapHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function safeExploreMapImageSrc(
  url: string | undefined | null
): string | null {
  const value = url?.trim() ?? "";
  if (!value) return null;
  if (/^(javascript|data|vbscript):/i.test(value)) return null;
  if (/^(https?:\/\/|\/)/i.test(value)) return value;
  return null;
}

/** Drop the pending flag, then the broken image, so initials can take the pin. */
const PIN_PHOTO_ERROR =
  "var p=this.parentElement;if(p){var s=p.querySelector('.is-photo-pending');if(s)s.classList.remove('is-photo-pending');}this.remove()";

/**
 * Initials stay in the layout under a low-priority photo.
 * Map pins conceal those letters and start the photo immediately, so a
 * refresh does not flash initials while the same headshot loads again.
 */
export function buildStackedPhotoHtml(input: {
  src: string | null;
  initials: string;
  frameClass?: string;
  emptyClass: string;
  photoClass: string;
  width: ListingImageWidth;
  alt?: string;
  concealInitials?: boolean;
}): string {
  const sized = input.src ? listingImageUrl(input.src, input.width) : null;
  const conceal = Boolean(input.concealInitials && sized);
  const initialsHtml = `<span class="${input.emptyClass}${conceal ? " is-photo-pending" : ""}" aria-hidden="true">${escapeExploreMapHtml(input.initials)}</span>`;
  const photoHtml = sized
    ? `<img class="${input.photoClass}" src="${escapeExploreMapHtml(sized)}" alt="${escapeExploreMapHtml(input.alt ?? "")}" loading="${conceal ? "eager" : "lazy"}" fetchpriority="${conceal ? "high" : "low"}" decoding="${conceal ? "sync" : "async"}" onerror="${conceal ? PIN_PHOTO_ERROR : "this.remove()"}" />`
    : "";
  const inner = `${initialsHtml}${photoHtml}`;
  if (!input.frameClass) return inner;
  return `<span class="${input.frameClass}">${inner}</span>`;
}

function getTrainerInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return "SP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Single specialist popup HTML.
 */
export function buildExploreMapSinglePopupHtml(trainer: Trainer): string {
  const profession =
    resolveTrainerProfessionCategory(trainer) ||
    trainer.profession ||
    "Specialist";
  const price = formatTrainerPriceLabel(trainer);
  const address =
    formatProviderLocation(trainer) || trainer.location?.trim() || "";
  const href = trainerProfilePath(trainer);
  const photoHtml = buildStackedPhotoHtml({
    src: safeExploreMapImageSrc(trainer.image),
    initials: getTrainerInitials(trainer.name),
    frameClass: "explore-map-popup__photo-stack",
    emptyClass: "explore-map-popup__photo explore-map-popup__photo--empty",
    photoClass: "explore-map-popup__photo explore-map-popup__photo--overlay",
    width: 128,
    alt: trainer.name,
  });
  const facts = [price, address].filter(Boolean).join(" · ");
  const chevronIcon =
    `<svg class="explore-map-popup__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  return `<div class="explore-map-popup">
          <div class="explore-map-popup__body">
            ${photoHtml}
            <div class="explore-map-popup__copy">
              <div class="explore-map-popup__name-row">
                <p class="explore-map-popup__name">${escapeExploreMapHtml(trainer.name)}</p>
                ${isTrainerVerified(trainer) ? `<span class="explore-map-popup__verified-badge" title="SMOAC Pro" aria-label="SMOAC Pro"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5L9.5 17L19 7"/></svg></span>` : ""}
              </div>
              <p class="explore-map-popup__meta">${escapeExploreMapHtml(profession)}</p>
              ${
                facts
                  ? `<p class="explore-map-popup__facts">${escapeExploreMapHtml(facts)}</p>`
                  : ""
              }
            </div>
          </div>
          <a class="explore-map-popup__link" href="${href}" data-trainer-id="${escapeExploreMapHtml(trainer.id)}"><span>View profile</span>${chevronIcon}</a>
        </div>`;
}

/**
 * Option B Multi-trainer cluster popup HTML with horizontal swipeable mini-card carousel.
 */
export function buildExploreMapClusterPopupHtml(cluster: ExploreMapCluster): string {
  const { trainers, count } = cluster;
  const headerInfo = getClusterHeaderInfo(cluster);
  const headerTitle = headerInfo.title;
  const subTitle = headerInfo.subtitle;

  const cardsHtml = trainers
    .map((trainer, index) => {
      const profession =
        resolveTrainerProfessionCategory(trainer) ||
        trainer.profession ||
        "Specialist";
      const price = formatTrainerPriceLabel(trainer);
      const href = trainerProfilePath(trainer);
      const photoHtml = buildStackedPhotoHtml({
        src: safeExploreMapImageSrc(trainer.image),
        initials: getTrainerInitials(trainer.name),
        emptyClass:
          "explore-map-cluster-card__photo explore-map-cluster-card__photo--empty",
        photoClass:
          "explore-map-cluster-card__photo explore-map-cluster-card__photo--overlay",
        width: 96,
        alt: trainer.name,
      });
      const specialtiesPreview =
        getHomepageFeaturedSpecialties(trainer).join(" · ") || "";

      return `<div class="explore-map-cluster-card" data-index="${index}">
        <div class="explore-map-cluster-card__header">
          <div class="explore-map-cluster-card__photo-wrap">
            ${photoHtml}
            ${isTrainerVerified(trainer) ? `<span class="explore-map-cluster-card__verified-badge" title="SMOAC Pro" aria-label="SMOAC Pro"><svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5L9.5 17L19 7"/></svg></span>` : ""}
          </div>
          <div class="explore-map-cluster-card__header-text">
            <h4 class="explore-map-cluster-card__name">${escapeExploreMapHtml(trainer.name)}</h4>
            <p class="explore-map-cluster-card__profession">${escapeExploreMapHtml(profession)}</p>
            <div class="explore-map-cluster-card__tags">
              ${price ? `<span class="explore-map-cluster-card__price">${escapeExploreMapHtml(price)}</span>` : ""}
              ${trainer.rating ? `<span class="explore-map-cluster-card__rating">★ ${trainer.rating.toFixed(1)}</span>` : ""}
            </div>
          </div>
        </div>
        ${specialtiesPreview ? `<p class="explore-map-cluster-card__specialties">${escapeExploreMapHtml(specialtiesPreview)}</p>` : ""}
        <a class="explore-map-cluster-card__link explore-map-popup__link" href="${href}" data-trainer-id="${escapeExploreMapHtml(trainer.id)}">
          <span>View Profile</span>
          <svg class="explore-map-popup__chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </a>
      </div>`;
    })
    .join("");

  return `<div class="explore-map-cluster-popup">
    <div class="explore-map-cluster-popup__header">
      <div class="explore-map-cluster-popup__hub-badge">
        <span class="explore-map-cluster-popup__pulse-dot" aria-hidden="true"></span>
        <span class="explore-map-cluster-popup__hub-title">Multi-Specialist Hub</span>
        <span class="explore-map-cluster-popup__count-pill">${count}</span>
      </div>
      <div class="explore-map-cluster-popup__location-copy">
        <h3 class="explore-map-cluster-popup__title">${escapeExploreMapHtml(headerTitle)}</h3>
        <p class="explore-map-cluster-popup__subtitle">${escapeExploreMapHtml(subTitle)}</p>
      </div>
    </div>
    <div class="explore-map-cluster-popup__carousel-shell">
      <div class="explore-map-cluster-popup__carousel" tabindex="0" role="region" aria-label="Specialists at this location">
        ${cardsHtml}
      </div>
    </div>
    <div class="explore-map-cluster-popup__footer">
      <span class="explore-map-cluster-popup__hint">
        <svg class="explore-map-cluster-popup__hint-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12h14M12 5l7 7-7 7"/>
        </svg>
        Swipe horizontally to compare all ${count} specialists
      </span>
    </div>
  </div>`;
}

/**
 * Universal popup HTML builder:
 * Handles single Trainer, an array of Trainers, or an ExploreMapCluster.
 */
export function buildExploreMapPopupHtml(
  target: Trainer | Trainer[] | ExploreMapCluster
): string {
  if (Array.isArray(target)) {
    if (target.length === 0) return "";
    if (target.length === 1) return buildExploreMapSinglePopupHtml(target[0]);
    // Synthesize cluster
    const cluster: ExploreMapCluster = {
      id: `cluster-synth-${target[0].id}`,
      kind: "specialist",
      latitude: target[0].latitude,
      longitude: target[0].longitude,
      trainers: target,
      primaryTrainer: target[0],
      secondaryTrainer: target[1],
      count: target.length,
      isMulti: true,
      locationLabel: formatProviderLocation(target[0]) || target[0].location || "Location",
    };
    return buildExploreMapClusterPopupHtml(cluster);
  }

  if ("isMulti" in target) {
    if (!target.isMulti) {
      return buildExploreMapSinglePopupHtml(target.primaryTrainer);
    }
    return buildExploreMapClusterPopupHtml(target);
  }

  return buildExploreMapSinglePopupHtml(target);
}
