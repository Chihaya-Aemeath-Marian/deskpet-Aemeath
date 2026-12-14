// All coordinates are Electron DIP, including negative origins on secondary displays.
function anchoredBounds(old, requestedWidth, requestedHeight, work) {
  const w = Math.max(210, Math.round(requestedWidth));
  const h = Math.max(310, Math.round(requestedHeight));
  const fit = Math.min(1, work.width / w, work.height / h);
  const width = Math.max(1, Math.floor(w * fit + 1e-6));
  const height = Math.max(1, Math.floor(h * fit + 1e-6));
  // Round the anchor, not the delta, to avoid cumulative drift on odd widths.
  const cx = old.x + Math.floor(old.width / 2);
  const bottom = old.y + old.height;
  const x = Math.max(work.x, Math.min(cx - Math.floor(width / 2), work.x + work.width - width));
  const y = Math.max(work.y, Math.min(bottom - height, work.y + work.height - height));
  return {x, y, width, height};
}

module.exports = {anchoredBounds};
