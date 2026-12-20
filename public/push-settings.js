import { notificationPreferencesMarkup } from './notification-options.js';
import { pendingControl, confirmControl } from './interaction-feedback.js';

export async function mountPushSettings(container, { api, playerId, toast }) {
  const note = container.querySelector('[data-push-status]');
  const toggle = container.querySelector('[data-push-toggle]');
  const test = container.querySelector('[data-push-test]');
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  try {
    const settings = await api('notifications');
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
          confirmControl(input.closest('label'));
          toast('通知設定已儲存。');
        } catch (error) {
          input.checked = !categoryEnabled;
          toast(error.message);
        } finally {
          finishPending();
        }
      };
    }
    if (!supported) {
      note.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent)
        ? '請先加入主畫面，再從主畫面開啟以啟用通知。'
        : '此瀏覽器不支援推播通知。';
      return;
    }
    if (!settings.available) {
      note.textContent = '推播尚未設定。';
      return;
    }
    function render() {
      note.textContent = enabled ? '在這支裝置接收已開啟的通知。' : '啟用後可在這支裝置接收通知。';
      toggle.setAttribute('aria-checked', String(enabled));
      toggle.hidden = false;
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
