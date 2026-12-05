import { pacificDate } from './session-time.js';
import { trendValues } from './stats.js';

export function defaultChartRange(today = pacificDate()) {
  return presetChartRange('14', [], today);
}

export function presetChartRange(preset, sessions = [], today = pacificDate()) {
  if (preset === 'all') {
    const dates = sessions.map((s) => s.date).sort();
    return { from: dates[0] || today, to: dates.at(-1) > today ? dates.at(-1) : today };
  }
  if (!['7', '14', '30'].includes(String(preset))) throw new Error('日期範圍選項無效。');
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (Number(preset) - 1));
  return { from: start.toISOString().slice(0, 10), to: today };
}

export function validateChartRange(range) {
  for (const value of [range.from, range.to]) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value
    )
      throw new Error('請選擇有效的起始與結束日期。');
  }
  if (range.from > range.to) throw new Error('起始日期不能晚於結束日期。');
  return range;
}

export function chartRangeData(allSessions, range) {
  validateChartRange(range);
  const indices = allSessions.flatMap((s, index) =>
    s.date >= range.from && s.date <= range.to ? [index] : [],
  );
  return {
    sessions: indices.map((index) => allSessions[index]),
    values(playerId) {
      const full = trendValues(allSessions, playerId);
      return indices.map((index) => full[index]);
    },
  };
}

export function chartRangeControls(range, preset = '14') {
  validateChartRange(range);
  return `<div class="chart-date-range" role="group" aria-label="走勢日期範圍">
    <div><label for="chart-date-from">起始日期</label><input id="chart-date-from" type="date" data-chart-date="from" value="${range.from}" required /></div>
    <div><label for="chart-date-to">結束日期</label><input id="chart-date-to" type="date" data-chart-date="to" value="${range.to}" required /></div>
    <div class="chart-range-presets" role="group" aria-label="快速日期範圍">${[
      ['7', '近7天'],
      ['14', '近14天'],
      ['30', '近30天'],
      ['all', '全部'],
    ]
      .map(
        ([key, label]) =>
          `<button type="button" data-chart-preset="${key}" aria-pressed="${key === preset}">${label}</button>`,
      )
      .join('')}</div>
    <p class="field-warning" data-chart-range-warning role="alert" hidden></p>
  </div>`;
}
