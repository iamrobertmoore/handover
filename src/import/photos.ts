// Finding photos on a page: each drawn image, or each link with no image under it, is a photo slot. A
// slot takes the nearest caption beneath it (or inside its link box) and the link that covers it.

import { centreX, containsPoint, overlapArea, right, textMidY, top, type Box, type PageImage, type PageModel, type TextRun } from './model';
import type { ReportPhoto, ReportRoom } from './types';

export interface PhotoSlot {
  page: number;
  box: Box;
  image?: PageImage;
  url?: string;
  caption?: TextRun;
}

/** How far below a photo (in points) its caption may sit. */
const CAPTION_GAP = 30;

export function isWebLink(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function captionScore(box: Box, caption: TextRun): number | null {
  const cx = centreX(caption);
  const startsInside = caption.x >= box.x - 4 && caption.x <= right(box);
  if (!(cx >= box.x && cx <= right(box)) && !startsInside) return null;
  const mid = textMidY(caption);
  if (containsPoint(box, cx, mid)) return 0;
  const below = box.y - top(caption);
  if (mid < box.y && below > -caption.height && below <= CAPTION_GAP) return Math.max(below, 0) + 1;
  return null;
}

function nearestCaption(box: Box, captions: TextRun[], used: Set<TextRun>): TextRun | undefined {
  let best: TextRun | undefined;
  let bestScore = Infinity;
  for (const c of captions) {
    if (used.has(c)) continue;
    const score = captionScore(box, c);
    if (score !== null && score < bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/** Links that cover most of an image belong to it; others stand alone as link-only photos. */
export function photoSlots(page: PageModel, captions: TextRun[]): PhotoSlot[] {
  const links = page.links.filter((l) => isWebLink(l.url));
  const usedLinks = new Set<number>();
  const slots: PhotoSlot[] = page.images.map((image) => {
    const index = links.findIndex((l, i) => !usedLinks.has(i) && overlapArea(l, image) >= 0.5 * image.width * image.height);
    if (index >= 0) usedLinks.add(index);
    return { page: page.number, box: image, image, url: index >= 0 ? links[index].url : undefined };
  });
  links.forEach((link, i) => {
    if (!usedLinks.has(i)) slots.push({ page: page.number, box: link, url: link.url });
  });
  // Caption the slots in reading order so a caption goes to the photo directly above it.
  const ordered = [...slots].sort((a, b) => top(b.box) - top(a.box) || a.box.x - b.box.x);
  const used = new Set<TextRun>();
  for (const slot of ordered) {
    const caption = nearestCaption(slot.box, captions, used);
    if (caption) {
      slot.caption = caption;
      used.add(caption);
    }
  }
  // A bare link with no image and no caption is an ordinary hyperlink, not a photo.
  return ordered.filter((slot) => slot.image || slot.caption);
}

export function toPhoto(slot: PhotoSlot, ref: string | null, index: number): ReportPhoto {
  const photo: ReportPhoto = { id: `p${slot.page}-${index}`, ref, page: slot.page };
  if (slot.image?.bytes) {
    photo.bytes = slot.image.bytes;
    photo.mimeType = slot.image.mimeType;
  }
  if (slot.url) photo.url = slot.url;
  return photo;
}

/** The room a ref belongs to is its first segment: "10.11" and "10" both belong to room "10". */
export function roomRefOf(ref: string): string {
  return ref.split('.')[0];
}

/** Puts each photo in the room its ref names; anything else goes to `unplaced`. */
export function placePhotos(photos: ReportPhoto[], rooms: ReportRoom[], unplaced: ReportPhoto[]): void {
  const byRef = new Map(rooms.map((r) => [r.ref, r]));
  for (const photo of photos) {
    const room = photo.ref === null ? undefined : byRef.get(roomRefOf(photo.ref));
    if (room) room.photos.push(photo);
    else unplaced.push(photo);
  }
}

/** Every image on every page as an unplaced photo, skipping repeats of the same PDF object (logos). */
export function allImagesUnplaced(pages: PageModel[]): ReportPhoto[] {
  const seen = new Set<string>();
  const out: ReportPhoto[] = [];
  for (const page of pages) {
    page.images.forEach((image, i) => {
      if (image.objectRef) {
        if (seen.has(image.objectRef)) return;
        seen.add(image.objectRef);
      }
      out.push(toPhoto({ page: page.number, box: image, image }, null, i));
    });
  }
  return out;
}
