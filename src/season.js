// One deployment setting. Restart the app after changing APP_SEASON.
export const seasonalMode = process.env.APP_SEASON || 'christmas';

export function seasonConfig(mode = seasonalMode) {
  if (!['default', 'christmas', 'newyear'].includes(mode))
    throw new Error('APP_SEASON must be default, christmas or newyear');
  const suffix =
    mode === 'christmas' ? '_christmas.png?v=2' : mode === 'newyear' ? '_newyear.png?v=2' : '.png';
  return Object.freeze({
    mode,
    logo: `/logo${suffix}`,
    notificationIcon: `/icon-192${suffix}`,
  });
}

export function seasonalHtml(html, season) {
  return html
    .replace('data-season="default"', `data-season="${season.mode}"`)
    .replace('src="/logo.png"', `src="${season.logo}"`)
    .replace(
      '<!--ui-asset-preloads-->',
      `<link rel="preload" href="${season.logo}" as="image" fetchpriority="high" />${season.mode !== 'default' ? '<link rel="preload" href="/Courgette-Regular.ttf" as="font" type="font/ttf" crossorigin />' : ''}`,
    );
}

export function seasonalWorker(script, season) {
  return script.replace(
    "/*season-notification-icon*/ '/icon-192.png'",
    JSON.stringify(season.notificationIcon),
  );
}
