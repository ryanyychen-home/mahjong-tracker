// Integer millionths of USD: point hundredths × multiplier ten-thousandths.
export const moneyMicros = (pointUnits, multiplierUnits = 2500) =>
  BigInt(pointUnits) * BigInt(multiplierUnits);
export function formatMoney(value) {
  const n = BigInt(value),
    absolute = n < 0n ? -n : n;
  const dollars = (absolute / 1000000n).toLocaleString('en-US');
  const fraction = (absolute % 1000000n)
    .toString()
    .padStart(6, '0')
    .replace(/0+$/, '')
    .padEnd(2, '0');
  return `${n > 0n ? '贏 +' : n < 0n ? '輸 −' : '持平 '}$${dollars}.${fraction}`;
}

export function moneyMarkup(value) {
  const n = BigInt(value);
  const color = n > 0n ? 'positive' : n < 0n ? 'negative' : 'neutral';
  return `<span class="${color}">${formatMoney(n)}</span>`;
}
