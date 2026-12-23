(() => {
  'use strict';
  if (window.top !== window || globalThis.__pjHelperController) return;
  globalThis.__pjHelperController = true;
  const Core = globalThis.PjCore;
  const CHANNEL = 'PJ_HELPER_DIALOG_V1';
  const MESSAGE_SELECTOR = '[role=alert], [role=alertdialog], .layui-layer-content, .messager-body, .l-dialog-content, .bootbox-body, .modal-body, .alert, #msg, #message';
  const DIALOG_SELECTOR = '[role=dialog], [role=alertdialog], .layui-layer, .messager-window, .window, .l-dialog, .modal, .bootbox';
  let state = idleState();
  let stopRequested = false;
  let panel = null;
  let saveQueue = Promise.resolve();
  let commandLocked = false;

  function idleState() {
    return { running: false, phase: 'idle', detail: '', total: 0, completed: [], confirmedKeys: [], current: null, attempt: 0, logs: [], round: '', pendingSubmission: null, nextActionAt: 0, waitKind: '', waitLabel: '', rateLimitCount: 0, rateLimitKey: '', rateRecoveryPending: false };
  }

  class StopError extends Error {
    constructor() { super('用户已停止后续操作。'); this.name = 'StopError'; }
  }

  class RateLimitError extends Error {
    constructor(rate) { super(rate.message); this.name = 'RateLimitError'; this.rate = rate; }
  }

  function checkStop() { if (stopRequested) throw new StopError(); }
  const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

  async function pause(milliseconds) {
    const until = Date.now() + milliseconds;
    while (Date.now() < until) {
      checkStop();
      await delay(Math.min(100, until - Date.now()));
    }
    checkStop();
  }

  function displayDetail() {
    if (state.running && ['waiting', 'cooldown'].includes(state.phase) && state.nextActionAt > Date.now()) {
      return `${state.waitLabel}，剩余 ${Math.ceil((state.nextActionAt - Date.now()) / 1000)} 秒。`;
    }
    return state.detail;
  }

  function snapshotState() {
    return { ...JSON.parse(JSON.stringify(state)), detail: displayDetail() };
  }

  async function waitForScheduledAction() {
    checkStop();
    if (state.nextActionAt <= Date.now()) return;
    await transition({ phase: state.waitKind || 'waiting', detail: state.waitLabel || '等待下一次操作' });
    let previousSeconds = -1;
    while (state.nextActionAt > Date.now()) {
      checkStop();
      const seconds = Math.ceil((state.nextActionAt - Date.now()) / 1000);
      if (seconds !== previousSeconds) { renderPanel(); previousSeconds = seconds; }
      await pause(Math.min(250, state.nextActionAt - Date.now()));
    }
    await transition({ nextActionAt: 0, waitKind: '', waitLabel: '' });
  }

  function intervalPatch(options, label) {
    return { nextActionAt: Math.max(state.nextActionAt, Date.now() + options.courseDelay), waitKind: 'waiting', waitLabel: label };
  }

  async function coolDown(rate, course) {
    const count = (state.rateLimitKey === course.key ? state.rateLimitCount : 0) + 1;
    const milliseconds = Core.rateLimitDelay(rate.message, count);
    await transition({
      phase: 'cooldown', pendingSubmission: null, rateLimitCount: count, rateLimitKey: course.key, rateRecoveryPending: true,
      nextActionAt: Math.max(state.nextActionAt, Date.now() + milliseconds), waitKind: 'cooldown',
      waitLabel: `序号 ${course.sequence} 访问频繁，冷却后继续`, detail: `序号 ${course.sequence} 访问频繁，正在等待网站冷却。`
    }, `序号 ${course.sequence} 第 ${count} 次遇到访问频繁：${rate.message}；至少等待 ${Math.ceil(milliseconds / 1000)} 秒。`, 'warning');
    if (count > Core.MAX_RATE_WAITS) throw new Error('多次冷却后仍被网站限流，已暂停。请稍后再试，当前冷却时间已保留。');
    await waitForScheduledAction();
  }

  function documents() {
    const result = [];
    const visit = (doc, depth) => {
      if (!doc || depth > 12 || result.length > 60 || result.includes(doc)) return;
      result.push(doc);
      for (const frame of doc.querySelectorAll('iframe, frame')) {
        try { if (frame.contentDocument) visit(frame.contentDocument, depth + 1); } catch { /* Frames from other sites are outside this adapter. */ }
      }
    };
    visit(document, 0);
    return result;
  }

  function visible(element) {
    if (!element?.isConnected || element.hidden || !element.getClientRects().length) return false;
    const win = element.ownerDocument.defaultView;
    const style = win.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    try {
      const frame = win.frameElement;
      if (frame && !visible(frame)) return false;
    } catch { return false; }
    return true;
  }

  function buttonText(element) { return Core.normalize(element.value || element.textContent); }

  function readRound(docs) {
    for (const doc of docs) {
      const select = doc.getElementById('selPJLC');
      if (select) return `${select.value}|${Core.normalize(select.selectedOptions?.[0]?.textContent)}`;
    }
    return 'current-round';
  }

  function readList(docs = documents()) {
    const lists = [];
    for (const doc of docs) {
      const table = doc.getElementById('keywords');
      if (!table || !visible(table)) continue;
      // The portal also has a service-rating link named 评价. Only course table rows qualify.
      if (!table.querySelector('[id$="_kc"], #head_kc')) continue;
      const rows = [];
      for (const row of table.querySelectorAll('tr[id]')) {
        if (!/^tr\d+$/.test(row.id) || !visible(row)) continue;
        const courseCell = row.querySelector(`[id="${row.id}_kc"]`);
        const teacherCell = row.querySelector(`[id="${row.id}_js"]`);
        const kindCell = row.querySelector(`[id="${row.id}_pjlb"]`);
        const operation = row.querySelector(`[id="${row.id}_wjdc"]`);
        if (!courseCell || !teacherCell || !operation) continue;
        const sequence = Number(Core.normalize(row.cells?.[0]?.textContent));
        if (!Number.isInteger(sequence) || sequence < 1) continue;
        const text = Core.normalize(operation.textContent);
        const completed = /(已提交|已评价|已评教|评价完成|评教完成|已完成)/.test(text);
        const link = [...operation.querySelectorAll('a, button, input[type=button]')].find(element =>
          /^(评价|评教|开始评价|开始评教)$/.test(buttonText(element)) && visible(element) && !element.disabled);
        const course = { sequence, name: Core.normalize(courseCell.textContent), teacher: Core.normalize(teacherCell.textContent), kind: Core.normalize(kindCell?.textContent), completed, pending: Boolean(link) && !completed };
        course.key = Core.courseKey(course);
        rows.push({ ...course, link });
      }
      const onlyPending = docs.some(item => Boolean(item.getElementById('xwtj')?.checked));
      lists.push({ doc, table, rows: Core.sortCourses(rows), onlyPending, round: readRound(docs) });
    }
    if (lists.length > 1) throw new Error('发现多个课程列表，请只保留一个「提交教学评价表」页面。');
    return lists[0] || null;
  }

  function readForms(docs = documents()) {
    const forms = [];
    for (const doc of docs) {
      const table = doc.getElementById('zbtable');
      const submit = doc.getElementById('butSave');
      if (!table || !submit || !visible(table)) continue;
      const scores = [...table.querySelectorAll('input[id^=sel_scorecj]')].filter(visible).sort((a, b) =>
        Number(a.id.replace('sel_scorecj', '')) - Number(b.id.replace('sel_scorecj', '')));
      if (!scores.length) continue;
      const comment = doc.getElementById('area0');
      const text = Core.normalize(doc.body?.innerText || '');
      const caption = text.split('第一部分')[0];
      forms.push({ doc, table, submit, scores, comment, caption });
    }
    return forms;
  }

  function sameForm(form, course) {
    const compact = value => Core.normalize(value).replace(/ /g, '');
    const caption = compact(form.caption);
    return caption.includes(compact(course.name)) && caption.includes(compact(course.teacher)) && (!course.kind || caption.includes(compact(course.kind)));
  }

  function plainCourse(course) {
    return { sequence: course.sequence, name: course.name, teacher: course.teacher, kind: course.kind, key: course.key };
  }

  function scan() {
    const docs = documents();
    const list = readList(docs);
    const forms = readForms(docs);
    const known = list?.round === state.round ? new Set(state.confirmedKeys) : new Set();
    return {
      listFound: Boolean(list),
      totalCount: list?.rows.length || 0,
      pendingCount: list?.rows.filter(course => course.pending && !known.has(course.key)).length || 0,
      form: forms.length === 1 ? { scoreCount: forms[0].scores.length, hasComment: Boolean(forms[0].comment) } : null,
      formCount: forms.length,
      rateLimited: Boolean(readRateLimit(docs))
    };
  }

  function persist() {
    const snapshot = JSON.parse(JSON.stringify(state));
    const save = saveQueue.catch(() => {}).then(async () => {
      const result = await chrome.runtime.sendMessage({ type: 'PJ_STATE_SET', state: snapshot });
      if (result?.error) throw new Error(result.error);
    });
    saveQueue = save;
    return save;
  }

  function log(message, level = 'info') {
    state.logs.push({ time: Date.now(), message, level });
    state.logs = state.logs.slice(-100);
  }

  async function transition(patch, message, level) {
    Object.assign(state, patch);
    if (message) log(message, level);
    renderPanel();
    await persist();
  }

  function renderPanel() {
    if (state.phase === 'idle' && !panel) return;
    if (!panel) {
      const host = document.createElement('div');
      host.id = 'pj-helper-panel';
      host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483646;';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>
        :host{all:initial}[hidden]{display:none!important}*{box-sizing:border-box}
        .box{font:13px/1.6 "Microsoft YaHei",sans-serif;width:282px;padding:16px 17px;border:1px solid #dfe6f2;border-radius:16px;background:#fff;color:#1d2c46;box-shadow:0 8px 32px #1a35551c}
        .top,.meta{display:flex;align-items:center;justify-content:space-between;gap:10px}.school{display:block;color:#7e8da4;font-size:11px;letter-spacing:.7px;margin-bottom:2px}strong{font-size:16px;letter-spacing:1px;font-weight:650}
        .meta{margin:12px 0 7px}.status{font-size:11px;border-radius:20px;background:#edf2ff;color:#3b66bc;padding:2px 7px}.count{font-size:12px;color:#667b99;font-variant-numeric:tabular-nums}
        .box[data-tone=done] .status,.box[data-tone=ready] .status{background:#eaf7f1;color:#248364}.box[data-tone=warning] .status{background:#fff4e6;color:#a36a22}.box[data-tone=error] .status{background:#fff0ed;color:#b75a43}
        progress{display:block;width:100%;height:4px;border:0;border-radius:5px;overflow:hidden;appearance:none}progress::-webkit-progress-bar{background:#edf1f7}progress::-webkit-progress-value{background:#4372d4;border-radius:5px}.box[data-tone=done] progress::-webkit-progress-value{background:#329b78}
        .course{margin-top:9px;color:#667b99;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.detail{margin-top:8px;padding-top:8px;border-top:1px solid #edf1f7;color:#7e8da4;font-size:12px;overflow-wrap:anywhere}.box[data-tone=warning] .detail{color:#97632b}.box[data-tone=error] .detail{color:#a25242}
        button{font:12px "Microsoft YaHei",sans-serif;padding:6px 11px;border:1px solid #e0e7f0;border-radius:8px;background:#f7f9fc;color:#607896;cursor:pointer}button:hover{background:#edf3ff}button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid #4377d6;outline-offset:3px}
      </style><section class="box" aria-label="教学评教进度" aria-live="polite"><div class="top"><div><span class="school">郑州轻工业大学</span><strong>教学评教</strong></div><button type="button">停止</button></div><div class="meta"><span class="status"></span><span class="count"></span></div><progress max="1" value="0" aria-label="已完成课程"></progress><div class="course"></div><div class="detail" hidden></div></section>`;
      shadow.querySelector('button').addEventListener('click', requestStop);
      (document.body || document.documentElement).append(host);
      panel = { host, shadow };
    }
    const view = PjPresentation.describe(state);
    panel.shadow.querySelector('.box').dataset.tone = view.tone;
    panel.shadow.querySelector('.status').textContent = view.title;
    panel.shadow.querySelector('.count').textContent = `${view.completed} / ${view.total} 门`;
    panel.shadow.querySelector('.course').textContent = view.current;
    panel.shadow.querySelector('.course').title = view.current;
    panel.shadow.querySelector('.detail').textContent = view.detail;
    panel.shadow.querySelector('.detail').hidden = !view.detail;
    panel.shadow.querySelector('progress').max = Math.max(1, view.total);
    panel.shadow.querySelector('progress').value = view.completed;
    panel.shadow.querySelector('button').hidden = !state.running;
    panel.shadow.querySelector('button').disabled = state.phase === 'stopping';
  }

  function requestStop() {
    if (!state.running) return;
    stopRequested = true;
    state.phase = 'stopping';
    state.detail = state.pendingSubmission ? '已停止后续操作；已发出的提交仍可能完成，请核对当前课程状态。' : '正在停止，不再处理下一门课程。';
    renderPanel();
    persist().catch(() => {});
  }

  function setValue(element, value) {
    const win = element.ownerDocument.defaultView;
    const prototype = element.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (!setter) throw new Error('意见或评分控件不是支持的输入框。');
    setter.call(element, String(value));
    element.dispatchEvent(new win.Event('input', { bubbles: true }));
    element.dispatchEvent(new win.Event('change', { bubbles: true }));
    element.dispatchEvent(new win.Event('blur', { bubbles: true }));
  }

  function fillForm(form, previous = []) {
    if (!form.comment || !visible(form.comment) || form.comment.disabled || form.comment.readOnly) throw new Error('没有找到可填写的必填意见框 #area0，已停止。');
    for (const input of form.scores) {
      if (input.disabled || input.readOnly || !/^sel_scorecj\d+$/.test(input.id)) throw new Error('评分输入框不可编辑或结构已变化，已停止。');
      const maximum = input.getAttribute('max');
      const declared = input.closest('td')?.textContent.match(/最高分值为\s*[（(]\s*(\d+(?:\.\d+)?)/);
      if ((maximum !== null && Number(maximum) !== 10) || (declared && Number(declared[1]) !== 10)) throw new Error('该评分项并非 10 分制，已停止以便检查。');
    }
    const scores = Core.makeScores(form.scores.length, previous);
    const comment = Core.pickComment();
    form.scores.forEach((input, index) => setValue(input, scores[index]));
    setValue(form.comment, comment);
    if (form.scores.some((input, index) => Number(input.value) !== scores[index]) || form.comment.value !== comment) throw new Error('页面没有保留填写结果，已停止。');
    return { scores, comment };
  }

  async function findForm(course, timeout = 15000, replacedDocument = null) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      checkStop();
      const rate = readRateLimit(documents(), replacedDocument);
      if (rate) throw new RateLimitError(rate);
      const forms = readForms();
      if (forms.length > 1) throw new Error('同时出现多个评价表，无法确认当前课程。');
      if (forms.length === 1) {
        if (!sameForm(forms[0], course)) throw new Error(`打开的评价表与序号 ${course.sequence} 不一致，请关闭其他评价表后重试。`);
        return forms[0];
      }
      await pause(150);
    }
    throw new Error('等待评价表超时，请检查页面是否已加载或登录是否有效。');
  }

  async function openCourse(course, options, recovery = null) {
    while (true) {
      checkStop();
      await waitForScheduledAction();
      try {
        if (!recovery && state.rateRecoveryPending && state.rateLimitKey === course.key) recovery = readRateLimit();
        if (state.rateRecoveryPending) {
          checkStop();
          state.rateRecoveryPending = false;
          await persist();
        }
        if (recovery) {
          const replacedDocument = await recoverRatePage(recovery, course);
          recovery = null;
          if (replacedDocument) return await findForm(course, 15000, replacedDocument);
          const restoredForms = readForms();
          if (restoredForms.length === 1 && sameForm(restoredForms[0], course)) return restoredForms[0];
        }
        const rate = readRateLimit();
        if (rate) throw new RateLimitError(rate);
        const existing = readForms();
        if (existing.length) return await findForm(course, 500);
        const list = readList();
        const matches = list?.rows.filter(item => item.key === course.key) || [];
        if (list && list.round !== state.round) throw new Error('评价轮次已变化，已停止。');
        if (matches.length !== 1 || !matches[0].pending || !matches[0].link) throw new Error(`序号 ${course.sequence} 的待评入口已变化，请刷新课程列表。`);
        await transition({ phase: 'opening', detail: `正在打开序号 ${course.sequence}：${course.name}` });
        checkStop();
        matches[0].link.click();
        return await findForm(course);
      } catch (error) {
        if (!(error instanceof RateLimitError)) throw error;
        await coolDown(error.rate, course);
        recovery = error.rate;
      }
    }
  }

  function messagesIn(docs) {
    const results = [];
    for (const doc of docs) {
      for (const element of doc.querySelectorAll(MESSAGE_SELECTOR)) {
        if (!visible(element)) continue;
        const text = Core.normalize(element.textContent);
        if (text && text.length <= 500) results.push({ element, text });
      }
    }
    return results;
  }

  function readRateLimit(docs = documents(), ignoredDocument = null, watcher = null) {
    for (const item of messagesIn(docs)) {
      if (item.element.ownerDocument === ignoredDocument) continue;
      if (watcher && watcher.baseline.get(item.element) === item.text && !watcher.changed.has(item.element)) continue;
      if (Core.classifyMessage(item.text) === 'rate-limit') {
        return { message: item.text, doc: item.element.ownerDocument, element: item.element, kind: 'message' };
      }
    }
    for (const doc of docs) {
      if (doc === ignoredDocument || !doc.body || !visible(doc.body) || doc.querySelector('#keywords, #zbtable, #selPJLC')) continue;
      if (doc === document && Core.classifyMessage(doc.title) !== 'rate-limit') continue;
      const text = Core.normalize(doc.body.innerText);
      if (text.length > 1500) continue;
      if (Core.classifyMessage(text) === 'rate-limit' || Core.classifyMessage(doc.title) === 'rate-limit') {
        return { message: text || doc.title, doc, kind: 'page' };
      }
    }
    return null;
  }

  async function recoverRatePage(rate, course) {
    checkStop();
    const forms = readForms();
    if (forms.length === 1 && sameForm(forms[0], course)) {
      if (rate.element) dismissMessages([{ element: rate.element, text: rate.message }]);
      return null;
    }
    if (!rate.doc || !documents().includes(rate.doc) || !visible(rate.doc.body)) return null;
    const frame = rate.doc.defaultView.frameElement;
    if (frame) {
      const source = frame.getAttribute('src');
      if (source) {
        const url = new URL(source, frame.ownerDocument.baseURI);
        // The error redirects to /frame/errors/406.jsp. The iframe still retains
        // the original evaluation-form GET URL. Never reload the error URL or replay a POST.
        if (url.origin === location.origin && /\/student\/wspj_tjzbpj_wjdcb_pj\.jsp$/.test(url.pathname)) {
          await transition({ phase: 'opening', detail: `冷却结束，重新打开序号 ${course.sequence} 的评价表。` });
          checkStop();
          frame.src = url.href;
          return rate.doc;
        }
      }
      const container = frame.closest('#kingoDialog, [role=dialog], .layui-layer, .l-dialog, .window, .modal');
      const close = container && [...container.querySelectorAll('button, a, span, i')].find(element => {
        const label = Core.normalize(element.getAttribute('title') || element.getAttribute('aria-label') || element.textContent);
        return /^(关闭|关闭窗口|close|×)$/i.test(label) && visible(element) && !element.disabled;
      });
      if (close) {
        close.click();
        const until = Date.now() + 2000;
        while (Date.now() < until) {
          if (!documents().includes(rate.doc) || !visible(frame)) return null;
          await pause(100);
        }
      }
    }
    throw new Error('冷却已结束，请关闭当前访问频繁的窗口，再点击开始，继续剩余课程。');
  }

  function dialogButton(message, pattern) {
    const dialog = message.element.closest(DIALOG_SELECTOR);
    if (!dialog || dialog.querySelector('#zbtable')) return null;
    return [...dialog.querySelectorAll('button, a, input[type=button], input[type=submit]')].find(button => pattern.test(buttonText(button)) && visible(button) && !button.disabled);
  }

  function dismissMessages(messages) {
    for (const message of messages) {
      const button = dialogButton(message, /^(确定|确认|关闭|好|知道了|OK|Ok)$/);
      if (button) button.click();
    }
  }

  async function watchSubmission(form, token) {
    const watched = new Map();
    const alerts = [];
    const changed = new WeakSet();
    const baseline = new Map(messagesIn(documents()).map(item => [item.element, item.text]));
    const addDocuments = () => {
      for (const doc of documents()) {
        if (watched.has(doc)) continue;
        const win = doc.defaultView;
        const record = { doc, win, ready: false };
        record.listener = event => {
          if (event.source !== win || event.origin !== win.origin) return;
          const data = event.data;
          if (!data || data.channel !== CHANNEL || data.token !== token) return;
          if (data.type === 'ready') record.ready = true;
          else if (['alert', 'confirm', 'unexpected-confirm'].includes(data.type)) alerts.push(data);
        };
        win.addEventListener('message', record.listener);
        record.observer = new win.MutationObserver(records => {
          for (const mutation of records) {
            const target = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
            const message = target?.closest(MESSAGE_SELECTOR);
            if (message) changed.add(message);
            for (const node of mutation.addedNodes) {
              if (node.nodeType !== 1) continue;
              if (node.matches(MESSAGE_SELECTOR)) changed.add(node);
              for (const item of node.querySelectorAll(MESSAGE_SELECTOR)) changed.add(item);
            }
          }
        });
        if (doc.documentElement) record.observer.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
        watched.set(doc, record);
        win.postMessage({ channel: CHANNEL, type: 'arm', token }, win.origin);
      }
    };
    const cleanup = () => {
      for (const record of watched.values()) {
        try {
          record.win.postMessage({ channel: CHANNEL, type: 'disarm', token }, record.win.origin);
          record.win.removeEventListener('message', record.listener);
          record.observer.disconnect();
        } catch { /* A removed frame no longer needs its temporary dialog handler. */ }
      }
    };
    addDocuments();
    try {
      const deadline = Date.now() + 1800;
      while (Date.now() < deadline) {
        checkStop();
        if (watched.get(document)?.ready && watched.get(form.doc)?.ready) {
          return { alerts, changed, baseline, watched, addDocuments, cleanup };
        }
        await pause(40);
      }
      throw new Error('提交提示监听尚未就绪。安装或更新插件后，请刷新整个教务页面再开始。');
    } catch (error) { cleanup(); throw error; }
  }

  async function waitForResult(course, watcher, timeout = 30000) {
    const until = Date.now() + timeout;
    const handledConfirm = new WeakSet();
    let stableCompletionSince = null;
    while (Date.now() < until) {
      checkStop();
      watcher.addDocuments();
      for (const event of watcher.alerts.splice(0)) {
        if (event.type === 'confirm') continue;
        if (event.type === 'unexpected-confirm') return { type: 'blocked', message: `页面要求另行确认：${event.message}` };
        const type = Core.classifyMessage(event.message);
        if (type === 'rate-limit') return { type, message: event.message, rate: { message: event.message, kind: 'alert' } };
        if (['success', 'retry', 'blocked'].includes(type)) return { type, message: event.message };
        return { type: 'unknown', message: `页面提示：${event.message}` };
      }
      const docs = documents();
      const rate = readRateLimit(docs, null, watcher);
      if (rate) return { type: 'rate-limit', message: rate.message, rate };
      const messages = messagesIn(docs).filter(item => watcher.baseline.get(item.element) !== item.text || watcher.changed.has(item.element));
      for (const message of messages) {
        const type = Core.classifyMessage(message.text);
        if (type === 'confirm' && !handledConfirm.has(message.element)) {
          const button = dialogButton(message, /^(确定|确认|提交|是|OK)$/);
          if (button) { handledConfirm.add(message.element); button.click(); }
        } else if (['success', 'retry', 'blocked'].includes(type)) {
          dismissMessages([message]);
          return { type, message: message.text };
        }
      }
      const list = readList(docs);
      const row = list?.rows.find(item => item.key === course.key);
      const formOpen = readForms(docs).some(item => sameForm(item, course));
      const completion = row?.completed || (list && list.onlyPending && !row && !formOpen);
      if (completion) {
        if (stableCompletionSince === null) stableCompletionSince = Date.now();
        if (Date.now() - stableCompletionSince >= 650) return { type: 'success', message: '课程列表已确认该课程完成提交。' };
      } else stableCompletionSince = null;
      await pause(130);
    }
    return { type: 'unknown', message: '30 秒内未确认提交结果。请核对课程状态，避免重复提交。' };
  }

  async function submitCourse(course, form, options) {
    let previous = [];
    let attempt = 1;
    while (attempt <= Core.MAX_SCORE_ATTEMPTS) {
      checkStop();
      await waitForScheduledAction();
      if (!sameForm(form, course)) throw new Error('当前评价表与待提交课程不一致，已停止。');
      const filled = fillForm(form, previous);
      previous = filled.scores;
      await transition({ phase: 'filling', attempt, detail: `序号 ${course.sequence}：已填 ${filled.scores.length} 项评分，准备第 ${attempt} 次提交。` }, `${course.sequence}. ${course.name}｜第 ${attempt} 次：${filled.scores.join('、')}；意见：${filled.comment}`);
      if (form.submit.disabled || !visible(form.submit)) throw new Error('提交按钮不可用，已停止。');
      const token = `pj-${Date.now()}-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`;
      const watcher = await watchSubmission(form, token);
      let submitted = false;
      let result;
      try {
        await transition({ phase: 'submitting', detail: `序号 ${course.sequence}：等待第 ${attempt} 次提交结果…`, pendingSubmission: { ...course, at: Date.now(), attempt }, ...intervalPatch(options, '等待下一次操作') });
        checkStop();
        submitted = true;
        form.submit.click();
        result = await waitForResult(course, watcher);
        if (result.type === 'success') {
          await transition({ pendingSubmission: null, ...intervalPatch(options, '稍后打开下一门课程') }, `序号 ${course.sequence} 提交成功：${Core.normalize(result.message)}`, 'success');
          return;
        }
        if (!['retry', 'rate-limit'].includes(result.type)) throw new Error(`${result.message} 已暂停在序号 ${course.sequence}。`);
      } finally {
        watcher.cleanup();
        if (!submitted) state.pendingSubmission = null;
      }
      if (result.type === 'rate-limit') {
        // Restore native dialogs before a long cooldown; never leave them patched while waiting.
        await coolDown(result.rate, course);
        form = await openCourse(course, options, result.rate);
      } else {
        await transition({ pendingSubmission: null, phase: 'retrying', detail: `序号 ${course.sequence} 提交失败，稍后调整分数重试。`, ...intervalPatch(options, `序号 ${course.sequence} 评分失败，稍后换分重试`) }, `序号 ${course.sequence} 第 ${attempt} 次未通过：${Core.normalize(result.message)}`, 'error');
        if (attempt === Core.MAX_SCORE_ATTEMPTS) throw new Error(`序号 ${course.sequence} 连续评分失败，已暂停。请查看运行记录。`);
        attempt++;
        form = await openCourse(course, options);
      }
    }
  }

  async function closeCompletedForm(course) {
    await pause(300);
    const form = readForms().find(item => sameForm(item, course));
    if (!form) return;
    const button = [...form.doc.querySelectorAll('button, input[type=button], a')].find(element =>
      element !== form.submit && /^(关闭|返回)$/.test(buttonText(element)) && visible(element));
    if (!button) throw new Error('提交已成功，但评价表没有自动关闭。请关闭当前评价表后继续。');
    button.click();
    const until = Date.now() + 5000;
    while (Date.now() < until) {
      checkStop();
      if (!readForms().some(item => sameForm(item, course))) return;
      await pause(150);
    }
    throw new Error('提交已成功，但评价表仍未关闭。请关闭当前评价表后继续。');
  }

  async function execute(plan, options) {
    try {
      for (const course of plan) {
        checkStop();
        await waitForScheduledAction();
        if (state.rateLimitKey !== course.key) { state.rateLimitCount = 0; state.rateLimitKey = course.key; }
        await transition({ current: course, attempt: 0, phase: 'opening', detail: `正在打开序号 ${course.sequence}：${course.name}` });
        const currentList = readList();
        if (currentList && currentList.round !== state.round) throw new Error('评价轮次已变化，已停止。');
        const row = currentList?.rows.find(item => item.key === course.key);
        if (row?.completed) {
          state.completed.push(course);
          state.confirmedKeys.push(course.key);
          await transition({}, `序号 ${course.sequence} 已提交，跳过。`, 'success');
          continue;
        }
        const form = await openCourse(course, options);
        await submitCourse(course, form, options);
        state.completed.push(course);
        if (!state.confirmedKeys.includes(course.key)) state.confirmedKeys.push(course.key);
        await transition({ phase: 'advancing', detail: `序号 ${course.sequence} 已完成，准备下一门。` });
        await closeCompletedForm(course);
      }
      await transition({ running: false, phase: 'done', current: null, detail: `本轮 ${state.completed.length} 门课程已全部完成。` }, `本轮完成，共 ${state.completed.length} 门课程。`, 'success');
    } catch (error) {
      state.running = false;
      state.phase = 'paused';
      state.detail = error instanceof StopError
        ? (state.pendingSubmission ? '已停止；当前提交结果尚未确认，请先核对课程列表。' : `已停止，完成 ${state.completed.length} / ${state.total} 门。`)
        : error.message;
      log(state.detail, error instanceof StopError ? 'info' : 'error');
      renderPanel();
      await persist().catch(() => {});
    }
  }

  async function reconcilePending(list) {
    const pending = state.pendingSubmission;
    if (!pending) return;
    const row = list.rows.find(item => item.key === pending.key);
    const formOpen = readForms().some(form => sameForm(form, pending));
    const refreshedAfterSubmission = list.doc.defaultView.performance.timeOrigin > pending.at;
    if (row?.completed || (!row && list.onlyPending && !formOpen)) {
      if (!state.confirmedKeys.includes(pending.key)) state.confirmedKeys.push(pending.key);
      state.pendingSubmission = null;
      log(`已核对上次提交：序号 ${pending.sequence} 已完成。`, 'success');
    } else if (row?.pending && refreshedAfterSubmission) {
      state.pendingSubmission = null;
      log(`刷新后的列表确认序号 ${pending.sequence} 仍待评，可以重新尝试。`);
    } else {
      throw new Error('上次提交结果未确认。请刷新整个教务页面，重新进入课程列表并核对，再点击开始。');
    }
  }

  async function start(options) {
    if (state.running) throw new Error('任务已在运行。');
    const list = readList();
    if (!list) throw new Error('没有找到 KINGOSOFT 课程列表，请进入「提交教学评价表」。');
    if (state.round && list.round !== state.round && state.pendingSubmission) throw new Error('上次提交结果未确认，请先返回原评价轮次核对。');
    await reconcilePending(list);
    const confirmed = list.round === state.round ? state.confirmedKeys.slice() : [];
    const plan = list.rows.filter(course => course.pending && !confirmed.includes(course.key)).map(plainCourse);
    if (!plan.length) throw new Error('当前列表没有待评课程。');
    if (new Set(plan.map(course => course.key)).size !== plan.length) throw new Error('发现课程、教师和类别完全相同的重复记录，请核对列表。');
    const forms = readForms();
    if (forms.length > 1 || (forms[0] && !sameForm(forms[0], plan[0]))) throw new Error('请先关闭当前评价表，再从列表中最小的待评序号开始。');
    stopRequested = false;
    const timing = { nextActionAt: state.nextActionAt, waitKind: state.waitKind, waitLabel: state.waitLabel, rateLimitCount: state.rateLimitCount, rateLimitKey: state.rateLimitKey, rateRecoveryPending: state.rateRecoveryPending };
    state = { ...idleState(), ...timing, running: true, phase: 'preparing', total: plan.length, round: list.round, confirmedKeys: confirmed, detail: `已按序号安排 ${plan.length} 门待评课程。` };
    const selectedOptions = Core.sanitizeOptions(options);
    await transition({}, `开始按序号处理：${plan.map(course => course.sequence).join(' → ')}；课程及评分重试间隔 ${selectedOptions.courseDelay / 1000} 秒。`);
    void execute(plan, selectedOptions);
  }

  async function fillOnly() {
    if (state.running) throw new Error('正在运行，请先停止。');
    const forms = readForms();
    if (forms.length !== 1) throw new Error('请打开一门课程的评价表。');
    const result = fillForm(forms[0]);
    await transition({ phase: 'filled', detail: `已填写 ${result.scores.length} 项评分和意见「${result.comment}」，尚未提交。` }, `仅填写：${result.scores.join('、')}；意见：${result.comment}。`);
  }

  const initialized = (async () => {
    try {
      const saved = await chrome.runtime.sendMessage({ type: 'PJ_STATE_GET' });
      if (saved?.state) {
        state = { ...idleState(), ...saved.state };
        if (state.running) {
          state.running = false;
          state.phase = 'paused';
          state.detail = state.pendingSubmission ? '页面已刷新，上一笔提交结果需要核对。请检查课程列表后继续。' : state.nextActionAt > Date.now() ? '页面已刷新，任务已暂停；冷却时间已保留，再次开始会等待后继续。' : '页面已刷新，任务已暂停。可以从剩余待评课程继续。';
          log(state.detail);
        }
        renderPanel();
      }
    } catch { /* A newly installed extension starts with an empty tab session. */ }
  })();

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!['PJ_STATUS', 'PJ_START', 'PJ_STOP', 'PJ_FILL'].includes(message?.type)) return false;
    const exclusive = ['PJ_START', 'PJ_FILL'].includes(message.type);
    if (exclusive && commandLocked) { respond({ ok: false, error: '正在处理上一条操作，请稍候。' }); return false; }
    if (exclusive) commandLocked = true;
    (async () => {
      try {
        await initialized;
        if (message.type === 'PJ_START') await start(message.options);
        else if (message.type === 'PJ_STOP') requestStop();
        else if (message.type === 'PJ_FILL') await fillOnly();
        return { ok: true, state: snapshotState(), scan: scan() };
      } finally { if (exclusive) commandLocked = false; }
    })().then(respond, error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
