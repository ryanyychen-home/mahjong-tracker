import { notificationPreferencesMarkup } from './notification-options.js';
import { pendingControl, confirmControl, enableCollapsible } from './interaction-feedback.js';

export function pushSettingsMarkup(settings) {
  return `<section class="profile-settings-card notification-settings" id="push-settings">
    <div class="push-settings-heading">
      <button type="button" class="notification-disclosure" data-push-disclosure aria-expanded="false" aria-controls="notification-options"><strong>推播通知</strong><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 4 6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="notification-switch" role="switch" aria-label="此裝置推播通知" aria-checked="${Boolean(settings?.available && settings?.deviceEnabled)}" data-push-toggle disabled></button>
    </div>
    <p class="muted" data-push-status role="status">讀取通知設定…</p>
    <div id="notification-options" data-push-details hidden><div class="notification-options-inner">
      <button type="button" class="push-test-button" data-push-test aria-label="測試通知" title="測試通知" hidden>測試</button>
      <p class="install-help-link"><a href="/install" data-install-help>加入主畫面教學 →</a></p>
      <div data-push-preferences></div>
      <details class="push-help"><summary>為什麼我收不到通知？</summary><p>請確認此裝置、通知項目及瀏覽器權限均已開啟。iPhone／iPad 請先將本站加入主畫面，再從主畫面開啟。切換玩家後需重新啟用此裝置的通知。</p></details>
    </div></div>
  </section>`;
}

export async function mountPushSettings(
  container,
  { api, playerId, playerName = '你', toast, settings: initialSettings },
) {
  const disclosure = container.querySelector('[data-push-disclosure]');
  const details = container.querySelector('[data-push-details]');
  if (disclosure && details) enableCollapsible(disclosure, details);
  const note = container.querySelector('[data-push-status]');
  const toggle = container.querySelector('[data-push-toggle]');
  const test = container.querySelector('[data-push-test]');
  toggle.hidden = false;
  toggle.disabled = true;
  const installed = Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true,
  );
  const mobileBrowser =
    !installed &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '') ||
      navigator.userAgentData?.mobile === true ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const installationNote = '加入主畫面以啟用通知。';
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  try {
    const settings = initialSettings ?? (await api('notifications'));
    if (!container.isConnected) return;
    const preferences = container.querySelector('[data-push-preferences]');
    let enabled = Boolean(supported && settings.available && settings.deviceEnabled);
    if (preferences) {
      preferences.innerHTML = notificationPreferencesMarkup(settings.categories, {
        disabled: !enabled,
      });
      preferences.onchange = async (event) => {
        const input = event.target;
        if (!enabled || !input.dataset.notificationCategory) return;
        const categoryEnabled = input.checked;
        const finishPending = pendingControl(input);
        try {
          await api('notifications/preferences', {
            playerId,
            category: input.dataset.notificationCategory,
            enabled: categoryEnabled,
          });
        } catch (error) {
          input.checked = !categoryEnabled;
          toast(error.message);
        } finally {
          finishPending();
        }
      };
    }
    if (!supported) {
      note.textContent = mobileBrowser ? installationNote : '此瀏覽器不支援推播通知。';
      return;
    }
    if (!settings.available) {
      note.textContent = mobileBrowser ? installationNote : `${playerName}未開啟推播`;
      return;
    }
    function render() {
      note.textContent = enabled ? '在這支裝置接收已開啟的通知。' : '啟用後可在這支裝置接收通知。';
      toggle.setAttribute('aria-checked', String(enabled));
      toggle.hidden = false;
      toggle.disabled = false;
      test.hidden = !enabled;
      for (const group of preferences?.querySelectorAll('fieldset') || [])
        group.disabled = !enabled;
    }
    render();
    toggle.onclick = async () => {
      if (toggle.disabled) return;
      const finishPending = pendingControl(toggle);
      try {
        if (enabled) {
          await api('notifications/unsubscribe', { playerId });
          enabled = false;
        } else {
          // Permission must be requested directly from this user gesture.
          const permission = await Notification.requestPermission();
          if (permission !== 'granted') throw new Error('請在瀏覽器設定中允許通知。');
          const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
          await navigator.serviceWorker.ready;
          let subscription = await registration.pushManager.getSubscription();
          if (subscription && subscription.options.applicationServerKey) {
            const key = btoa(
              String.fromCharCode(...new Uint8Array(subscription.options.applicationServerKey)),
            )
              .replace(/\+/g, '-')
              .replace(/\//g, '_')
              .replace(/=+$/, '');
            if (key !== settings.publicKey) {
              await subscription.unsubscribe();
              subscription = null;
            }
          }
          subscription ||= await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: settings.publicKey,
          });
          await api('notifications/subscribe', { playerId, subscription: subscription.toJSON() });
          enabled = true;
        }
        render();
      } catch (error) {
        note.textContent = error.message;
      } finally {
        finishPending();
      }
    };
    test.onclick = async () => {
      if (test.disabled) return;
      const finishPending = pendingControl(test);
      try {
        await api('notifications/test', { playerId });
        toast('測試通知已排入傳送。');
        confirmControl(test);
      } catch (error) {
        toast(error.message);
      } finally {
        finishPending();
      }
    };
  } catch {
    note.textContent = '目前無法讀取通知設定。';
  }
}
