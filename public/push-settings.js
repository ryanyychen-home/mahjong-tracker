export async function mountPushSettings(container, { api, playerId }) {
  const note = container.querySelector('[data-push-status]');
  const toggle = container.querySelector('[data-push-toggle]');
  const test = container.querySelector('[data-push-test]');
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    note.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent)
      ? '請先加入主畫面，再從主畫面開啟以啟用通知。'
      : '此瀏覽器不支援推播通知。';
    return;
  }
  try {
    const settings = await api('notifications');
    if (!container.isConnected) return;
    if (!settings.available) {
      note.textContent = '推播尚未設定。';
      return;
    }
    let enabled = settings.deviceEnabled;
    function render() {
      note.textContent = enabled
        ? '在這支裝置接收牌局、成績與付款通知。'
        : '啟用後可在這支裝置接收通知。';
      toggle.textContent = enabled ? '關閉' : '啟用';
      toggle.hidden = false;
      test.hidden = !enabled;
    }
    render();
    toggle.onclick = async () => {
      toggle.disabled = true;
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
        toggle.disabled = false;
      }
    };
    test.onclick = async () => {
      test.disabled = true;
      try {
        await api('notifications/test', { playerId });
        note.textContent = '測試通知已排入傳送。';
      } catch (error) {
        note.textContent = error.message;
      } finally {
        test.disabled = false;
      }
    };
  } catch {
    note.textContent = '目前無法讀取通知設定。';
  }
}
