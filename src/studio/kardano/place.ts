/** Where a photo goes so that its subject stays inside the space kept for pictures. */
export type Box = { x: number; y: number; w: number; h: number };
export type Photo = {
  src: string;
  width: number;
  height: number;
  /** The part of the photo that text must never cover, as fractions: [left, top, right, bottom]. */
  subject: [number, number, number, number];
  /** Average colors of the photo's top and bottom edges, to blend it into the background. */
  top: string;
  bottom: string;
  /** The photo has a plain background in one color (or none), so it can float anywhere on it. */
  plain?: boolean;
};
export type Placed = { photo: Box; subject: Box };

/**
 * The photo always spans the full width. It is enlarged (up to 25%) while its subject still fits
 * `zone`; a subject too tall for the zone starts at the top of it and runs off the bottom.
 * A photo on a plain background has no visible edges, so its subject is simply fitted in the zone.
 */
export function placePhoto(photo: Pick<Photo, "width" | "height" | "subject" | "plain">, zone: Box, canvas: { w: number; h: number }): Placed {
  const [left, top, right, bottom] = photo.subject;
  const cover = canvas.w / photo.width;
  const fit = Math.min(zone.w / ((right - left) * photo.width), zone.h / ((bottom - top) * photo.height));
  const scale = photo.plain ? fit : Math.min(cover * 1.25, Math.max(cover, fit));
  const w = photo.width * scale;
  const h = photo.height * scale;
  const subject = { w: (right - left) * w, h: (bottom - top) * h };

  const centered = canvas.w / 2 - (left * w + subject.w / 2);
  const x = photo.plain ? centered : Math.min(0, Math.max(canvas.w - w, centered));

  const highest = zone.y - top * h;
  const lowest = zone.y + zone.h - bottom * h;
  // Centered in the zone, then lowered if that is needed to reach the bottom of the canvas.
  const y = lowest <= highest ? highest : Math.min(lowest, Math.max((highest + lowest) / 2, photo.plain ? highest : canvas.h - h));
  return { photo: { x, y, w, h }, subject: { x: x + left * w, y: y + top * h, ...subject } };
}
