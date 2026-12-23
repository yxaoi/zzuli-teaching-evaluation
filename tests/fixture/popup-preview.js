// Local preview of the real popup. No production extension API or remote submission.
'use strict';
(() => {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  let preferences = { courseDelay: 5000, maxAttempts: 8 };
  let timer = null;
  let data;
  const course = { sequence: 4, name: '[1713105]软件质量保证与测试' };
  function scene(name) {
    clearTimeout(timer);
    data = { ok: true, state: { running: false, phase: 'idle', total: 0, completed: [], current: null, detail: '', logs: [] }, scan: { listFound: true, totalCount: 6, pendingCount: 6, form: null } };
    const state = data.state;
    if (name === 'running' || name === 'cooldown') {
      Object.assign(state, { running: true, phase: name === 'running' ? 'submitting' : 'cooldown', total: 9, completed: [{}, {}, {}], current: course, nextActionAt: Date.now() + 53000, logs: [{ time: Date.now(), message: '3 门课程已完成', level: 'success' }] });
    } else if (name === 'done') {
      Object.assign(state, { phase: 'done', total: 9, completed: Array.from({ length: 9 }, () => ({})), logs: [{ time: Date.now(), message: '本轮评教已完成', level: 'success' }] });
      data.scan.pendingCount = 0;
    } else if (name === 'paused') {
      Object.assign(state, { phase: 'paused', total: 9, completed: [{}, {}, {}], current: course, detail: '登录已过期，请重新登录' });
    } else if (name === 'form') {
      data.scan.form = { scoreCount: 10, hasComment: true };
    } else if (name === 'empty') {
      data.scan = { listFound: false, totalCount: 0, pendingCount: 0, form: null };
    }
    return data;
  }
  scene(new URLSearchParams(location.search).get('state') || 'ready');
  window.__preview = { scene(name) { const next = scene(name); if (typeof render === 'function') render(next); return next; }, get preferences() { return preferences; }, calls: [] };
  window.chrome = {
    tabs: {
      async query() { return [{ id: 1 }]; },
      async sendMessage(tabId, message) {
        window.__preview.calls.push(message);
        if (message.type === 'PJ_START') scene('running');
        if (message.type === 'PJ_STOP') { data.state.running = false; data.state.phase = 'paused'; data.state.detail = '已停止'; }
        if (message.type === 'PJ_FILL') { data.state.phase = 'filled'; data.state.detail = ''; }
        return structuredClone(data);
      }
    },
    storage: { local: { async get() { return { pjPreferences: preferences }; }, async set(value) { preferences = value.pjPreferences; } } }
  };
})();
