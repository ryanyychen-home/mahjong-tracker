// Keep small, local SVG decorations in the stylesheet's first paint. Source SVG
// files stay editable; larger images and external URLs retain normal loading.
export function inlineStyleImages(css, readAsset, maxBytes = 16 * 1024) {
  const embedded = new Map();
  return css.replace(/url\((['"]?)(\/[a-zA-Z0-9_-]+\.svg)\1\)/g, (original, quote, path) => {
    if (!embedded.has(path)) {
      let replacement = original;
      try {
        const bytes = readAsset(path);
        if (bytes.length <= maxBytes)
          replacement = `url("data:image/svg+xml,${encodeURIComponent(bytes.toString('utf8'))}")`;
      } catch {
        // A missing optional decoration must not prevent the stylesheet loading.
      }
      embedded.set(path, replacement);
    }
    return embedded.get(path);
  });
}
