(() => {
  'use strict';
  const courseName = value => String(value || '').replace(/^\s*\[[^\]]+\]\s*/, '').trim();

  function describe(state = {}, scan = {}) {
    const completed = state.completed?.length || 0;
    const total = state.total || scan.pendingCount || 0;
    const percent = total ? Math.min(100, Math.round(completed / total * 100)) : 0;
    const course = state.current ? `${state.current.sequence} · ${courseName(state.current.name)}` : '';
    const remaining = Math.max(0, Math.ceil(((state.nextActionAt || 0) - Date.now()) / 1000));
    const time = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
    let title = '待连接';
    let tone = 'neutral';
    let current = course || '打开教务评教页面';
    let detail = '';
    if (state.running) {
      title = '进行中'; tone = 'active';
      current = course || '正在准备课程';
      if (state.phase === 'cooldown') { title = '冷却中'; tone = 'warning'; detail = `访问频繁 · ${time} 后继续`; }
      else if (state.phase === 'waiting') { title = '等待中'; detail = `${time} 后继续`; }
      else if (state.phase === 'stopping') { title = '停止中'; detail = state.pendingSubmission ? '当前提交仍需确认' : ''; }
      else if (state.phase === 'submitting') detail = '正在提交';
    } else if (state.phase === 'paused') {
      title = '已暂停'; tone = state.pendingSubmission ? 'warning' : 'error';
      detail = state.detail || '点击开始继续';
      current = course || (scan.pendingCount ? `${scan.pendingCount} 门课程待评` : '任务已暂停');
    } else if (state.phase === 'done') {
      title = '已完成'; tone = 'done'; current = '本轮评教已完成';
    } else if (state.phase === 'filled') {
      title = '已填写'; tone = 'ready'; current = '当前评价已填写，尚未提交';
    } else if (scan.rateLimited) {
      title = '访问频繁'; tone = 'warning'; current = scan.pendingCount ? `${scan.pendingCount} 门课程待评` : '等待网站恢复'; detail = '开始后自动等待冷却';
    } else if (scan.pendingCount) {
      title = '已就绪'; tone = 'ready'; current = `${scan.pendingCount} 门课程待评`;
    } else if (scan.form) {
      title = '可填写'; tone = 'ready'; current = '当前评价表已打开';
    } else if (scan.listFound) {
      title = '已完成'; tone = 'done'; current = '暂无待评课程';
    }
    return { title, tone, current, detail, completed, total, percent };
  }

  globalThis.PjPresentation = Object.freeze({ describe });
})();
