import { escapeHtml as esc } from './ui.js';

export function installGuide({ back = '/sessions', installed = false, season = 'default' } = {}) {
  const screenshot = (name, alt, width, height, targets = []) =>
    `<figure class="install-screenshot"><div><img src="/install/${name}.webp" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async" />${targets.map((target) => `<span class="install-screenshot-target install-target-${target}" aria-hidden="true"></span>`).join('')}</div></figure>`;
  const share =
    '<svg class="install-share-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 15.5V2.5m-4 4 4-4 4 4M7.5 8.5H5a1 1 0 0 0-1 1V21a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9.5a1 1 0 0 0-1-1h-2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const iconLabel = season === 'newyear' ? '新年' : '聖誕';
  const steps = [
    ['用 Safari 開啟本站', '如果從 LINE 等 App 開啟，請先選「在 Safari 中開啟」。'],
    [
      '先選擇桌面圖示',
      `到「個人設定」的「App 桌面圖示」，選「預設」或「${iconLabel}」，再回來繼續。安裝時會使用你選擇的圖示；之後變更需刪除原圖示並重新加入。`,
      screenshot(
        season === 'newyear' ? 'app-icon-picker_newyear' : 'app-icon-picker',
        `個人設定中的 App 桌面圖示：可選預設或${iconLabel}。`,
        338,
        78,
      ) +
        '<button type="button" class="install-icon-action" data-install-settings>選擇桌面圖示</button>',
    ],
    [
      '點網址左邊的選單圖示',
      '在 Safari 網址列的左側點一下，開啟網頁選單。',
      screenshot('safari-page-menu', 'Safari 網址列：點左側的網頁選單圖示。', 700, 175, ['menu']),
    ],
    [
      `選擇「分享」${share}`,
      '在剛開啟的選單中，點方框向上箭頭的「分享」（Share）。',
      screenshot('safari-share', 'Safari 網頁選單中的 Share（分享）選項。', 680, 145, ['share']),
    ],
    [
      '選擇「加入主畫面」',
      '在分享選單往下滑，選「加入主畫面」（Add to Home Screen）。若沒看到，點「編輯動作」加入此選項。',
      screenshot(
        'safari-add-home',
        '分享選單中的 Add to Home Screen（加入主畫面）選項。',
        900,
        129,
        ['home'],
      ),
    ],
    [
      '確認加入',
      '保持「作為網頁 App 開啟」（Open as Web App）開啟，再點右上角「加入」（Add）。',
      screenshot(
        'safari-confirm',
        '加入主畫面確認畫面：保持 Open as Web App 開啟，再點右上方 Add。',
        900,
        738,
        ['confirm', 'toggle'],
      ),
    ],
    [
      '從主畫面圖示重新開啟',
      '選擇你的玩家，在「個人設定」開啟推播通知，並在系統提示中選「允許」。',
    ],
  ];
  return `<article class="install-guide">
    <a href="${esc(back)}" class="back-button" data-install-back aria-label="返回" title="返回">←</a>
    <h1>加入主畫面</h1>
    <p class="subtle">iPhone Safari 教學 · 一點就上桌，關閉網頁也能收到通知。</p>
    ${installed ? '<p class="install-status">✓ 你已從安裝的 App 開啟。</p>' : ''}
    <section class="install-platform card" aria-label="iPhone Safari 安裝步驟">
      <ol class="install-steps">${steps
        .filter((_, index) => ['christmas', 'newyear'].includes(season) || index !== 1)
        .map(
          ([title, text, image = '']) =>
            `<li><div><strong>${title}</strong><p>${text}</p>${image}</div></li>`,
        )
        .join('')}</ol>
      <p class="install-tip">iPhone 推播需要 iOS 16.4 以上，並從主畫面開啟 App 後啟用。</p>
    </section>
    <section class="install-finish">
      <h2>裝好了？試試通知</h2>
      <p class="subtle">從新圖示開啟後，到「個人設定」開啟通知，再按「測試」。</p>
      <button type="button" class="primary" data-install-settings>開啟個人設定</button>
      <details class="push-help"><summary>沒有收到通知？</summary><p>確認 iPhone 的通知權限已允許，並檢查專注模式或勿擾設定。請從主畫面圖示開啟，再啟用通知。</p></details>
    </section>
    <p class="install-sources subtle">選單位置可能因 iOS 版本而異。<a href="https://support.apple.com/guide/iphone/iphea86e5236/ios" target="_blank" rel="noopener noreferrer">Apple 說明</a></p>
  </article>`;
}
