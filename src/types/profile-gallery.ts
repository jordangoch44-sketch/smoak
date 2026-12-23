/** Normalized gallery item for profile hero + fullscreen viewer */
export interface ProfileGalleryMedia {
  id: string;
  type: "image" | "video";
  url: string;
  thumbnail?: string;
  duration?: number;
  trimStart?: number;
  trimEnd?: number;
  alt?: string;
}
