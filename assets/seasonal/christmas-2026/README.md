# Christmas 2026 branding

Seasonal files keep the original stem and add `_christmas` before the extension: `public/logo_christmas.png`, `public/favicon-16_christmas.png`, `public/favicon-32_christmas.png`, `public/favicon-64_christmas.png`, `public/favicon_christmas.ico`, and `public/apple-touch-icon-v2_christmas.png`. PWA files use `icon-192_christmas.png`, `icon-512_christmas.png`, and corresponding `icon-maskable-*_christmas.png` names.

Every seasonal icon is exported from the same approved opaque, thin-flush-base Christmas master. Header, favicon PNGs, ICO and standard PWA icons use the original logo/favicon alpha silhouettes for exactly matching rounded corners. The thin blue tile base sits flush to its lower edge with no cream stripe underneath. The ICO stores the 16/32/64 PNGs, including their rounded alpha. Both Apple touch icons are regenerated as opaque 180px PNGs with the blue base flush to the bottom because iOS supplies its own shape. Both maskable icons use the same corrected artwork centered on matching cream padding at 192 and 512 pixels. Versioned URLs request these corrected exports. Generation prompts are saved alongside this file; the full-resolution opaque master is retained in `source/logo_christmas.png`.

The original public icon files remain at their original paths. `originals/` also preserves copies of the standard icons, original HTML, manifest and push service worker from before this change. The original light/dark mahjong background SVGs and pre-Christmas background CSS are also saved there. No player data or secrets are included.

The Christmas decorations sit above the background tint at low opacity so the card snow remains the main seasonal accent. The Christmas background is a static SVG overlay on the existing mahjong pattern. It has separate light/dark palettes, and intercepts no input. A separate fixed layer above the background but behind all cards, text and controls adds small white snow dots drifting down in a seamless, continuous 15-second CSS loop across large, irregularly scattered tiles. It does not reset on SPA navigation, requires no JavaScript timer, intercepts no input, and remains still when reduced motion is requested. The introduction heading wears a small Santa hat; the former “THE MAHJONG JOURNAL” eyebrow has been removed. Session cards also have soft accumulated snowdrifts gathered along their bottom edge, and the seasonal in-app logo has rounded corners. These are cosmetic overlays with no layout height or pointer interaction. All seasonal background, snowfall, card snow and corner styling is enabled only by `data-season="christmas"` on the HTML element.

## Restore after Christmas

Keep any unrelated changes made since these backups. Restore only the following branding references, using `originals/` as the reference:

1. In `public/index.html`, remove `data-season="christmas"`, restore the original favicon and Apple-touch-icon links, and change the header logo back to `/logo.png`.
2. In `public/manifest.webmanifest`, restore the original `icons` array. Keep the manifest URL, app ID, start URL and other app metadata unchanged.
3. In `public/sw.js`, restore the notification icon to `/apple-touch-icon-v2.png`.
4. Run `npm run format:check` and `npm test`, then deploy normally.

The unused seasonal assets can stay; removing the HTML season attribute disables the Christmas background without altering normal appearance settings. Existing iOS Home Screen entries may require removal and re-adding to change their cached icon; Android PWA icon updates are browser-managed.

To revert only the background while keeping the Christmas icons, remove `data-season="christmas"` from `public/index.html`. Both the standard and Christmas backgrounds share the same mahjong tile SVGs. Their tile opacity has been increased modestly (light: 0.34 → 0.42; dark: 0.30 → 0.38), while the palette, page tint and card surfaces stay unchanged. Removing the seasonal flag keeps this updated standard background. To restore the earlier tile visibility too, copy the two mahjong SVGs from `originals/` back into `public/`; `originals/background-original.css` documents the earlier baseline rules.

## Per-device icon choice

Personal settings now offers original (default) and Christmas installation artwork. `app-icon.js` stores an independent choice for each player on this device (every player defaults to original artwork) and updates the Apple touch icon, favicons and manifest link. `/manifest.webmanifest` uses original artwork; `/manifest_christmas.webmanifest` uses seasonal artwork with the same app identity and start URL. Existing installations need to be removed and re-added to reliably pick up the chosen icon. The seasonal in-page header and decorations remain independent of this choice. `/install` provides the installation tutorial.

The top edge also has a static, sparse holly garland with red berries and small warm lights (`public/christmas-lights.svg`), with a soft glow and a fine green wire. It scrolls with the page, intercepts no input, and is disabled with the same seasonal attribute. Seasonal header padding leaves room for the bulbs above the main controls.

A small snowman with a blue scarf (`public/christmas-snowman.svg`) sits in a small snow pile beside the welcome tagline. It is positioned absolutely relative to the tagline, reserves no layout space, and scrolls away with the welcome section. It is smaller on phones and cannot intercept clicks. It uses the same seasonal flag as the other decorations.
