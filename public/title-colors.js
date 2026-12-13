export const titleColors = [
  ['lavender', '薰衣草紫'],
  ['mint', '薄荷綠'],
  ['sky', '天空藍'],
  ['rose', '玫瑰粉'],
  ['peach', '蜜桃橘'],
  ['slate', '岩石灰'],
];

export const isTitleColor = (value) => titleColors.some(([color]) => color === value);
export const titleColor = (value) => (isTitleColor(value) ? value : 'lavender');
