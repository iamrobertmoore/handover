// InventoryBase photo links point at the online gallery (".../gallery#attachment-1234"), not at the
// photo. The gallery page lists every photo as <div id="attachment-1234" data-url="https://.../photo.jpg">, and the
// file name in that URL is random, so the anchor can only be resolved by reading the gallery page.
const ANCHOR = /#attachment-(\d+)\b/;
export function attachmentId(url) {
    return url.match(ANCHOR)?.[1] ?? null;
}
/** Attachment id to full-size photo URL, read from a saved InventoryBase gallery page. */
export function parseGalleryHtml(html) {
    const map = new Map();
    for (const tag of html.matchAll(/<div\b[^>]*>/g)) {
        const id = tag[0].match(/\bid\s*=\s*"attachment-(\d+)"/)?.[1];
        const url = tag[0].match(/\bdata-url\s*=\s*"([^"]+)"/)?.[1];
        if (id && url && /^https:\/\//.test(url))
            map.set(id, url.replace(/&amp;/g, '&'));
    }
    return map;
}
function resolvePhoto(photo, gallery) {
    const id = photo.url ? attachmentId(photo.url) : null;
    const direct = id ? gallery.get(id) : undefined;
    if (!direct)
        return false;
    photo.url = direct;
    return true;
}
/** Swaps gallery anchors for direct photo URLs. Returns how many photos were resolved. */
export function applyGallery(report, gallery) {
    const photos = [...report.rooms.flatMap((r) => r.photos), ...report.unplaced];
    return photos.filter((p) => resolvePhoto(p, gallery)).length;
}
