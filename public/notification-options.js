export const notificationGroups = [
  ['公告', [['announcements', '管理員公告', '管理員選擇發送推播時', true]]],
  [
    '牌局',
    [
      ['added', '被加入牌局', '管理員將你加入牌局時', true],
      ['results', '我的成績異動', '其他人新增、修改或刪除你的成績時', true],
      ['sessions', '我的牌局結算', '你參加的牌局結算或重新開放時', true],
      ['allSessions', '所有牌局結算', '也通知未參加的牌局，不含成績或金額', false],
    ],
  ],
  [
    '款項',
    [
      ['payments', '我的付款紀錄', '與你有關的付款被記錄或撤銷時', true],
      ['reminders', '有人催款', '收款人手動提醒你結清款項時', true],
    ],
  ],
  ['排行榜', [['ranking', '我的排名變動', '結算後，僅通知累積輸贏總排名的變動', false]]],
];
export const notificationDefaults = Object.fromEntries(
  notificationGroups.flatMap(([, options]) => options.map(([key, , , enabled]) => [key, enabled])),
);
export function notificationPreferencesMarkup(
  categories = notificationDefaults,
  { disabled = false } = {},
) {
  return `${notificationGroups.map(([label, options]) => `<fieldset class="notification-group" ${disabled ? 'disabled' : ''}><legend>${label}</legend>${options.map(([key, title, description]) => `<label class="notification-option"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" role="switch" class="notification-switch" data-notification-category="${key}" ${categories[key] ? 'checked' : ''} aria-label="${title}" /></label>`).join('')}</fieldset>`).join('')}`;
}
