'use strict';
const scenario = new URLSearchParams(location.search).get('scenario') || 'retry';
const persistent = new URLSearchParams(location.search).get('persist') === '1';
const storageKey = `pj-fixture-${scenario}`;
const messageListeners = [];
let savedState = persistent ? JSON.parse(sessionStorage.getItem(storageKey + '-state') || 'null') : null;
window.chrome = { runtime: {
  onMessage: { addListener(listener) { messageListeners.push(listener); } },
  async sendMessage(message) {
    if (message.type === 'PJ_STATE_GET') return { state: savedState };
    if (message.type === 'PJ_STATE_SET') {
      savedState = structuredClone(message.state);
      if (persistent) sessionStorage.setItem(storageKey + '-state', JSON.stringify(savedState));
      return { ok: true };
    }
    throw new Error(`Unexpected message: ${message.type}`);
  }
} };
window.__pjSend = message => new Promise(resolve => {
  for (const listener of messageListeners) listener(message, {}, resolve);
});
window.__fixture = {
  scenario, updated: false, attempts: [], completed: [], openings: [], formLoads: [], rateEvents: [],
  records: [
    { id: 10, sequence: 10, name: '[1002]同名测试课程', teacher: '教师乙', kind: '讲解' },
    { id: 2, sequence: 2, name: '[1002]同名测试课程', teacher: '教师甲', kind: '讲解' },
    { id: 1, sequence: 1, name: '[1001]流程测试课程', teacher: '教师丙', kind: '讲解' }
  ],
  open(id) {
    this.openings.push({ id, at: Date.now() });
    this.save();
    const shell = document.createElement('div');
    shell.className = 'form-shell';
    shell.id = 'kingoDialog';
    const iframe = document.createElement('iframe');
    iframe.id = 'evaluationFrame';
    iframe.title = '提交教学评价表';
    iframe.src = `/student/wspj_tjzbpj_wjdcb_pj.jsp?id=${id}`;
    shell.append(iframe);
    document.body.append(shell);
  },
  close() { document.querySelector('.form-shell')?.remove(); },
  refresh() { document.getElementById('listFrame').contentWindow.document.getElementById('tableFrame').contentWindow.renderRows(); },
  finish(id) {
    this.completed.push(id);
    this.updated = true;
    this.close();
    this.refresh();
    this.save();
  },
  save() {
    if (persistent) sessionStorage.setItem(storageKey + '-data', JSON.stringify({ updated: this.updated, attempts: this.attempts, completed: this.completed, openings: this.openings, formLoads: this.formLoads, rateEvents: this.rateEvents }));
  },
  dialog(text, callback) {
    const dialog = document.createElement('div');
    dialog.className = 'test-dialog';
    dialog.setAttribute('role', 'alertdialog');
    const body = document.createElement('p');
    body.textContent = text;
    dialog.append(body);
    const button = document.createElement('button');
    button.textContent = '确定';
    button.onclick = () => { dialog.remove(); callback?.(); };
    dialog.append(button);
    document.body.append(dialog);
  }
};
if (scenario === 'rate_after_three') window.__fixture.records.push({ id: 3, sequence: 3, name: '[1003]第三门测试课程', teacher: '教师丁', kind: '讲解' });
if (persistent) Object.assign(window.__fixture, JSON.parse(sessionStorage.getItem(storageKey + '-data') || '{}'));
