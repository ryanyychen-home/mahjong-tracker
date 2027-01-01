// Integer millionths of USD: point hundredths × multiplier ten-thousandths.
export const MIN_PAYMENT_MICROS = 1000000n;
export const moneyMicros = (pointUnits, multiplierUnits = 2500) =>
  BigInt(pointUnits) * BigInt(multiplierUnits);
export function formatMoney(value, showLabel = true) {
  const n = BigInt(value),
    absolute = n < 0n ? -n : n;
  const dollars = (absolute / 1000000n).toLocaleString('en-US');
  const fraction = (absolute % 1000000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/, '')
    .padEnd(2, '0');
  const label = showLabel ? (n > 0n ? '贏 ' : n < 0n ? '輸 ' : '持平 ') : '';
  return `${label}${n > 0n ? '+' : n < 0n ? '−' : ''}$${dollars}.${fraction}`;
}

export function moneyMarkup(value, showLabel = true) {
  const n = BigInt(value);
  const color = n > 0n ? 'positive' : n < 0n ? 'negative' : 'neutral';
  return `<span class="${color}">${formatMoney(n, showLabel)}</span>`;
}
