// One deployment setting. Restart the app after changing APP_SEASON.
export const seasonalMode = process.env.APP_SEASON || 'christmas';

export function seasonConfig(mode = seasonalMode) {
  if (!['default', 'christmas'].includes(mode))
    throw new Error('APP_SEASON must be default or christmas');
  const christmas = mode === 'christmas';
  return Object.freeze({
    mode,
    logo: christmas ? '/logo_christmas.png?v=2' : '/logo.png',
    notificationIcon: christmas ? '/icon-192_christmas.png?v=2' : '/icon-192.png',
  });
}

export function seasonalHtml(html, season) {
  return html
    .replace('data-season="default"', `data-season="${season.mode}"`)
    .replace('src="/logo.png"', `src="${season.logo}"`)
    .replace(
      '<!--ui-asset-preloads-->',
      `<link rel="preload" href="${season.logo}" as="image" fetchpriority="high" />${season.mode === 'christmas' ? '<link rel="preload" href="/Courgette-Regular.ttf" as="font" type="font/ttf" crossorigin />' : ''}`,
    );
}

export function seasonalWorker(script, season) {
  return script.replace(
    "/*season-notification-icon*/ '/icon-192.png'",
    JSON.stringify(season.notificationIcon),
  );
}
