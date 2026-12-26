# New Year 2027 presentation

Preview with `APP_SEASON=newyear`. Production explicitly sets `APP_SEASON=christmas`, and the application fallback remains `christmas`; no calendar switch or user-facing seasonal toggle is added. Activate only when the developer decides to switch on January 1. This is the New Year 2027 presentation, independent of the system date.

The theme shares the winter snowfall, card snowbanks, mahjong background, loading behavior, and seasonal greeting controller with Christmas. It adds varied purple, blue and orange fireworks and midnight clocks in the backdrop, a hanging star garland, a blue-scarfed snowman wearing a party hat and holding a sparkler. The greeting reads “Happy New Year!” in bold Courgette with champagne and pearl lettering, with a popping champagne bottle ornament that fades with it. A persistent native SVG 2027 ornament uses dense golden spark trails and two unequal firework bursts behind the digits. The greeting retains the 3.5-second display, 1.1× pulse, 420ms handoff, and temporarily inert profile link. Reduced motion disables animation.

`public/newyear-*.svg` are editable vector assets; small SVGs are embedded in served CSS with the shared asset loader. No layout space is added for decorations. Light and dark palettes are both supported. New Year mode uses the approved champagne bottle and ice-bucket artwork for its header, push icon and themed installation choice. The picker offers only 預設 and 新年 in New Year mode, and 預設 and 聖誕 in Christmas mode. Preferences are stored as default/theme per player on each device; legacy seasonal choices migrate to theme. Existing home-screen installations still require deleting and re-adding to change their icon.

Use `APP_SEASON=christmas` or unset the variable to return to Christmas. Use `APP_SEASON=default` to disable seasonal decorations. No database changes or restores are required.

## Classic Champagne accents

Fireworks mix purple, blue and orange trails; background bursts vary in color, placement and rotation. The remaining palette applies only to New Year artwork and lettering: champagne `#AD8847`, pale gold `#D1B77F` / `#E5C98F`, and ivory/pearl `#FFF5DC` / `#F5EBDD`. Light-mode greeting text uses deeper bronze `#92703B` and warm charcoal `#494139` to remain readable against the existing mint background. The blue scarf and white snow remain part of the shared winter artwork. App canvas, surfaces, navigation, buttons, borders, and semantic win/loss colors keep their existing light/dark values. The palette sample pages are design artifacts only, not app templates.

The backdrop shares its repeat grid with the mahjong tiles, placing two inward-set clocks, two static fireworks, and two opening confetti balls in the gaps. Each ball has smooth shell halves and only three strands. Ten staggered falling confetti strands accompany roughly 14% fewer snowflakes. Round bursts launch once per second after the greeting show. A brighter twelve-burst show accompanies the 3.5-second greeting within the homepage introduction above the first session card, then returns to the quieter ambient level. Background layers dim during page scrolling. Firework bounds follow the first card while scrolling and disappear outside the lobby. All ambient effects stay behind UI, intercept no input, and are disabled with reduced motion.

## Icon pack

Approved master: `source/logo_newyear.png`, with the slender champagne bottles forming the U above the inset silver bucket. Icon asset revision: `v=2`. Run `node scripts/build-newyear-icons.js` to rebuild the 12 icon files and `manifest_newyear.webmanifest`. Each output uses its corresponding default icon as the size, opacity, contour and blue-base template. Maskable variants retain the default cream safe-area padding; Apple touch icons remain fully opaque. All seasonal icon filenames use the original basename plus `_newyear`.

Rebuild the layered 2027 ornament with `node scripts/build-newyear-greeting.js`. Its three SVG layers stay within the shared CSS embedding limit; no raster decoration is loaded.
