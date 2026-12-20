# Christmas 2026 branding

Seasonal files keep the original stem and add `_christmas` before the extension: `public/logo_christmas.png`, `public/favicon-16_christmas.png`, `public/favicon-32_christmas.png`, `public/favicon-64_christmas.png`, `public/favicon_christmas.ico`, and `public/apple-touch-icon-v2_christmas.png`. PWA files use `icon-192_christmas.png`, `icon-512_christmas.png`, and corresponding `icon-maskable-*_christmas.png` names.

Every seasonal icon is exported from the same approved opaque, thin-flush-base Christmas master. Header, favicon PNGs, ICO and standard PWA icons use the original logo/favicon alpha silhouettes for exactly matching rounded corners. The thin blue tile base sits flush to its lower edge with no cream stripe underneath. The ICO stores the 16/32/64 PNGs, including their rounded alpha. Both Apple touch icons are regenerated as opaque 180px PNGs with the blue base flush to the bottom because iOS supplies its own shape. Both maskable icons use the same corrected artwork centered on matching cream padding at 192 and 512 pixels. Versioned URLs request these corrected exports. Generation prompts are saved alongside this file; the full-resolution opaque master is retained in `source/logo_christmas.png`.

The original public icon files remain at their original paths. `originals/` also preserves copies of the standard icons, original HTML, manifest and push service worker from before this change. The original light/dark mahjong background SVGs and pre-Christmas background CSS are also saved there. No player data or secrets are included.

The Christmas decorations sit above the background tint at low opacity so the card snow remains the main seasonal accent. The Christmas background is a static SVG overlay on the existing mahjong pattern. It has separate light/dark palettes, and intercepts no input. A separate fixed layer above the background but behind all cards, text and controls adds small white snow dots drifting down in a seamless, continuous 15-second CSS loop across large, irregularly scattered tiles. It does not reset on SPA navigation, requires no JavaScript timer, intercepts no input, and remains still when reduced motion is requested. The introduction heading wears a small Santa hat; the former “THE MAHJONG JOURNAL” eyebrow has been removed. Session cards also have soft accumulated snowdrifts gathered along their bottom edge, and the seasonal in-app logo has rounded corners. These are cosmetic overlays with no layout height or pointer interaction. All seasonal background, snowfall, card snow and corner styling is enabled only by `data-season="christmas"` on the HTML element.

## Switch seasonal mode

`APP_SEASON` is the single deployment setting: `default` or `christmas`. Christmas remains the default when the variable is unset. Set `APP_SEASON=default` and restart/redeploy to turn the seasonal presentation off. Set `APP_SEASON=christmas` to restore it. Invalid values fail at startup rather than silently selecting a theme.

`src/season.js` defines the setting and branding assets. The server renders the season attribute and header logo before first paint and serves the matching push-notification icon in the service worker. The mode is included in the frontend asset version so open clients pick up a changed mode through the existing update flow. No production data is changed.

The Tailwind `christmas:` variant and existing seasonal selectors use the same `data-season` attribute. Default mode disables the holiday background, snowfall, snowbanks, garland, hat, snowman, and welcome greeting. Light/dark appearance remains independent, giving four supported combinations.

All original and Christmas assets remain available. Do not restore old HTML, JavaScript, manifests, or service workers to switch seasons: those backups predate later functional improvements. The files under `originals/` are historical references only.

Existing installed Home Screen icons remain managed by the operating system; changing the seasonal mode cannot rewrite an already installed icon. Push artwork updates when the browser updates the service worker.

## Per-device icon choice

Personal settings now offers original (default) and Christmas installation artwork. `app-icon.js` stores an independent choice for each player on this device (every player defaults to original artwork) and updates the Apple touch icon, favicons and manifest link. `/manifest.webmanifest` uses original artwork; `/manifest_christmas.webmanifest` uses seasonal artwork with the same app identity and start URL. Existing installations need to be removed and re-added to reliably pick up the chosen icon. The seasonal in-page header and decorations remain independent of this choice. The picker is available in Christmas mode; Default mode uses original installation artwork and hides the seasonal choice without deleting saved Christmas preferences. `/install` provides the installation tutorial.

The top edge also has a static, sparse holly garland with red berries and small warm lights (`public/christmas-lights.svg`), with a soft glow and a fine green wire. It scrolls with the page, intercepts no input, and is disabled with the same seasonal attribute. Seasonal header padding leaves room for the bulbs above the main controls.

A small snowman with a blue scarf (`public/christmas-snowman.svg`) sits in a small snow pile beside the welcome tagline. It is positioned absolutely relative to the tagline, reserves no layout space, and scrolls away with the welcome section. It is smaller on phones and cannot intercept clicks. It uses the same seasonal flag as the other decorations.
