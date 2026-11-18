// A plain, serialisable picture of a PDF: what the pdf.js adapter produces and what every parser reads.
// Coordinates are PDF user space in points: origin bottom-left, y grows upwards. For text, (x, y) is the
// start of the baseline; for boxes, (x, y) is the bottom-left corner.
export function right(b) {
    return b.x + b.width;
}
export function top(b) {
    return b.y + b.height;
}
export function centreX(b) {
    return b.x + b.width / 2;
}
/** Vertical middle of a text run, using its font height above the baseline. */
export function textMidY(t) {
    return t.y + t.height / 2;
}
export function containsPoint(b, x, y, slack = 0) {
    return x >= b.x - slack && x <= right(b) + slack && y >= b.y - slack && y <= top(b) + slack;
}
export function overlapArea(a, b) {
    const w = Math.min(right(a), right(b)) - Math.max(a.x, b.x);
    const h = Math.min(top(a), top(b)) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
}
