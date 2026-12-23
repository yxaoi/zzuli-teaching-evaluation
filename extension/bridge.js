(() => {
  'use strict';
  if (window.__pjHelperDialogBridge) return;
  Object.defineProperty(window, '__pjHelperDialogBridge', { value: true });
  const CHANNEL = 'PJ_HELPER_DIALOG_V1';
  const ORIGIN = window.origin;
  let armed = null;
  let timer = null;
  let originalAlert = window.alert;
  let originalConfirm = window.confirm;

  function send(type, message = '') {
    if (!armed) return;
    window.postMessage({ channel: CHANNEL, type, token: armed.token, message: String(message) }, ORIGIN);
  }

  function wrappedAlert(message) {
    if (!armed) return originalAlert.call(window, message);
    send('alert', message);
  }

  function wrappedConfirm(message) {
    if (!armed) return originalConfirm.call(window, message);
    if (/(提交|保存|评价|评教)/.test(String(message)) && !/(删除|清空|覆盖|重复提交|退出|注销|离开)/.test(String(message))) {
      send('confirm', message);
      return true;
    }
    send('unexpected-confirm', message);
    return false;
  }

  function restore() {
    clearTimeout(timer);
    armed = null;
    if (window.alert === wrappedAlert) window.alert = originalAlert;
    if (window.confirm === wrappedConfirm) window.confirm = originalConfirm;
  }

  window.addEventListener('message', event => {
    if ((event.source !== window && event.source !== window.top) || event.origin !== ORIGIN) return;
    const data = event.data;
    if (!data || data.channel !== CHANNEL || typeof data.token !== 'string') return;
    if (data.type === 'arm') {
      if (armed && armed.token !== data.token) return;
      if (window.alert !== wrappedAlert) originalAlert = window.alert;
      if (window.confirm !== wrappedConfirm) originalConfirm = window.confirm;
      armed = { token: data.token };
      window.alert = wrappedAlert;
      window.confirm = wrappedConfirm;
      clearTimeout(timer);
      timer = setTimeout(restore, 40000);
      send('ready');
    } else if (data.type === 'disarm' && armed?.token === data.token) {
      restore();
    }
  });
})();
