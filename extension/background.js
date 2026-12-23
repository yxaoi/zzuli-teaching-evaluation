'use strict';

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.tab || !['PJ_STATE_GET', 'PJ_STATE_SET'].includes(message?.type)) return false;
  const key = `pj-tab-${sender.tab.id}`;
  (async () => {
    if (message.type === 'PJ_STATE_GET') {
      const stored = await chrome.storage.session.get(key);
      return { state: stored[key] ?? null };
    }
    if (!message.state || typeof message.state !== 'object') throw new Error('状态格式错误');
    await chrome.storage.session.set({ [key]: message.state });
    return { ok: true };
  })().then(respond, error => respond({ error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove(`pj-tab-${tabId}`).catch(() => {});
});
