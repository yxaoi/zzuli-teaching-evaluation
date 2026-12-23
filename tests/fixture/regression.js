'use strict';
window.__pjRegression = async function (options = {}) {
  const assertions = [];
  const assert = (condition, message) => { if (!condition) throw new Error(message); assertions.push(message); };
  const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
  const realNow = window.__clock?.realNow || (() => Date.now());
  const fixture = window.__fixture;
  const before = fixture.attempts.length;
  const started = await window.__pjSend(options.resume ? { type: 'PJ_STATUS' } : { type: 'PJ_START', options: { courseDelay: options.courseDelay ?? 5000 } });
  assert(started.ok, `start: ${started.error || 'ok'}`);
  const limit = realNow() + 22000;
  const seenDeadlines = new Set();
  const cooldowns = [];
  let status = started;
  while (status.state.running && realNow() < limit) {
    status = await window.__pjSend({ type: 'PJ_STATUS' });
    const state = status.state;
    if (['waiting', 'cooldown'].includes(state.phase) && state.nextActionAt > Date.now() && !seenDeadlines.has(state.nextActionAt)) {
      seenDeadlines.add(state.nextActionAt);
      const count = fixture.attempts.length + fixture.formLoads.length;
      if (state.phase === 'cooldown') {
        const rate = fixture.rateEvents.at(-1);
        assert(state.nextActionAt - rate.at >= 65000, 'cooldown respects server minute plus margin');
        cooldowns.push(state.nextActionAt - rate.at);
        assert(/剩余/.test(state.detail), 'countdown is visible');
        assert(top.alert.name === 'alert', 'native dialogs restored while cooling down');
      }
      if (window.__clock) {
        const remaining = state.nextActionAt - Date.now();
        window.__clock.advance(Math.max(0, remaining - 550));
        await wait(100);
        assert(fixture.attempts.length + fixture.formLoads.length === count, 'no request before scheduled deadline');
        window.__clock.advance(Math.max(0, state.nextActionAt - Date.now()) + 10);
      }
    }
    await wait(100);
  }
  status = await window.__pjSend({ type: 'PJ_STATUS' });
  assert(!status.state.running, `finished within fixture budget: ${status.state.detail}`);
  const expected = fixture.records.slice().sort((a, b) => a.sequence - b.sequence).map(record => record.id);
  if (fixture.scenario === 'rate_forever') {
    assert(status.state.phase === 'paused' && fixture.rateEvents.length === 4, 'repeated throttling stops after three cooldowns');
    assert(fixture.attempts.length === 0, 'opening-page throttles never submit a score');
    assert(status.state.nextActionAt > Date.now(), 'final server wait remains stored');
  } else if (['unknown', 'blocked', 'retry_limit'].includes(fixture.scenario)) {
    assert(status.state.phase === 'paused' && fixture.completed.length === 0, 'errors pause without advancing');
    assert(fixture.attempts.length - before === (fixture.scenario === 'retry_limit' ? PjCore.MAX_SCORE_ATTEMPTS : 1), 'bounded submission attempts');
  } else {
    assert(status.state.phase === 'done', `all courses complete: ${status.state.detail}`);
    assert(JSON.stringify(fixture.completed) === JSON.stringify(expected), 'original sequence order preserved without duplicates');
  }
  for (const attempt of fixture.attempts) {
    assert(attempt.scores.every(score => [8, 9, 10].includes(score)) && new Set(attempt.scores).size > 1, 'valid mixed scores');
    assert(['无', '没有', '略'].includes(attempt.comment), 'required comment valid');
  }
  for (let index = before + 1; index < fixture.attempts.length; index++) {
    assert(fixture.attempts[index].at - fixture.attempts[index - 1].at >= (options.courseDelay ?? 5000), 'submissions respect selected interval');
  }
  return { scenario: fixture.scenario, passed: true, phase: status.state.phase, completed: fixture.completed, submissions: fixture.attempts.length, cooldowns, assertions: assertions.length, logs: status.state.logs.map(item => item.message) };
};
