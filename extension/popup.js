'use strict';

const byId = id => document.getElementById(id);
let tabId = null;
let connected = false;
let busy = false;

async function request(type, extra = {}) {
  if (tabId === null) throw new Error('没有找到当前标签页。');
  const response = await chrome.tabs.sendMessage(tabId, { type, ...extra }, { frameId: 0 });
  if (!response?.ok) throw new Error(response?.error || '页面没有响应，请刷新教务页面后重试。');
  return response;
}

function render(data) {
  const state = data.state;
  const scan = data.scan;
  const view = PjPresentation.describe(state, scan);
  connected = true;
  byId('status-card').dataset.tone = view.tone;
  byId('status-title').textContent = view.title;
  byId('status-detail').textContent = view.detail;
  byId('status-detail').hidden = !view.detail;
  byId('progress').max = Math.max(1, view.total);
  byId('progress').value = view.completed;
  byId('completed-count').textContent = view.completed;
  byId('total-count').textContent = view.total;
  byId('progress-percent').textContent = `${view.percent}%`;
  byId('course-current').textContent = view.current;
  byId('course-current').title = view.current;
  byId('start').hidden = state.running;
  byId('stop').hidden = !state.running;
  byId('start-label').textContent = state.phase === 'paused' ? '继续评教' : '开始评教';
  byId('start').setAttribute('aria-label', state.phase === 'paused' ? '继续评教并提交' : '开始评教并提交');
  byId('start').disabled = busy || state.running || !scan.listFound || !scan.pendingCount;
  byId('fill').disabled = busy || state.running || !scan.form;
  byId('stop').disabled = !state.running || state.phase === 'stopping';
  byId('course-delay').disabled = state.running;
  const logs = state.logs || [];
  byId('log-count').textContent = logs.length;
  byId('empty-log').hidden = logs.length > 0;
  byId('logs').replaceChildren(...logs.slice().reverse().map(log => {
    const item = document.createElement('li');
    item.className = log.level;
    const time = document.createElement('time');
    time.textContent = new Date(log.time).toLocaleTimeString('zh-CN', { hour12: false });
    item.append(time, document.createTextNode(log.message));
    return item;
  }));
}

function showError(error) {
  byId('status-title').textContent = '未连接';
  byId('status-detail').textContent = error.message.includes('Receiving end') || error.message.includes('Could not establish')
    ? '刷新教务页面后重试' : error.message;
  byId('status-detail').hidden = false;
  byId('status-card').dataset.tone = 'error';
  byId('start').disabled = true;
  byId('fill').disabled = true;
}

async function refresh() {
  if (busy) return;
  try { render(await request('PJ_STATUS')); } catch (error) { connected = false; showError(error); }
}

async function action(type, extra) {
  busy = true;
  byId('start').disabled = true;
  byId('fill').disabled = true;
  try {
    const response = await request(type, extra);
    busy = false;
    render(response);
  } catch (error) { busy = false; showError(error); }
}

byId('refresh').addEventListener('click', refresh);
byId('start').addEventListener('click', async () => {
  const courseDelay = Number(document.querySelector('input[name=courseDelay]:checked').value);
  await action('PJ_START', { options: { courseDelay } });
});
byId('course-delay').addEventListener('change', () => {
  const courseDelay = Number(document.querySelector('input[name=courseDelay]:checked').value);
  chrome.storage.local.set({ pjPreferences: { courseDelay } }).catch(showError);
});
byId('fill').addEventListener('click', () => action('PJ_FILL'));
byId('stop').addEventListener('click', () => action('PJ_STOP'));

(async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id ?? null;
    const stored = await chrome.storage.local.get('pjPreferences');
    const courseDelay = [3000, 5000, 8000].includes(stored.pjPreferences?.courseDelay) ? stored.pjPreferences.courseDelay : 5000;
    document.querySelector(`input[name=courseDelay][value="${courseDelay}"]`).checked = true;
    await chrome.storage.local.set({ pjPreferences: { courseDelay } });
    await refresh();
    setInterval(() => { if (connected && !busy) refresh(); }, 1000);
  } catch (error) { showError(error); }
})();
