'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../extension/core.js');

function seeded(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000; };
}

test('每张表都在 8–10 分之间、不全部相同，整体偏向高分', () => {
  const random = seeded(42);
  const all = [];
  for (let index = 0; index < 3000; index++) {
    const scores = Core.makeScores(10, [], random);
    assert.equal(scores.length, 10);
    assert.ok(scores.every(value => [8, 9, 10].includes(value)));
    assert.ok(scores.includes(9) && scores.includes(10));
    all.push(...scores);
  }
  assert.ok(all.filter(value => value >= 9).length / all.length > .93);
  assert.ok(all.reduce((sum, value) => sum + value, 0) / all.length > 9.45);
  assert.ok(all.includes(8));
});

test('失败重试一定改变上一组分数，包括随机源固定的情况', () => {
  for (const value of [0, .2, .7, .999999]) {
    const random = () => value;
    let previous = Core.makeScores(10, [], random);
    for (let index = 0; index < 8; index++) {
      const next = Core.makeScores(10, previous, random);
      assert.notDeepEqual(next, previous);
      assert.ok(new Set(next).size > 1);
      assert.ok(next.every(score => score >= 8 && score <= 10));
      previous = next;
    }
  }
});

test('两个评分项仍能不同分；一个评分项拒绝自动提交', () => {
  assert.deepEqual(new Set(Core.makeScores(2, [], () => .99)), new Set([9, 10]));
  assert.throws(() => Core.makeScores(1), /至少需要两个评分项/);
});

test('序号按数值排序，同课程不同教师保留各自记录', () => {
  const courses = [{ sequence: 10, name: '同一课程', teacher: '甲', kind: '讲解' }, { sequence: 2, name: '同一课程', teacher: '乙', kind: '讲解' }, { sequence: 1, name: '另一课程', teacher: '丙', kind: '讲解' }];
  assert.deepEqual(Core.sortCourses(courses).map(course => course.sequence), [1, 2, 10]);
  assert.notEqual(Core.courseKey(courses[0]), Core.courseKey(courses[1]));
});

test('意见严格来自指定的三个选项', () => {
  assert.equal(Core.pickComment(() => 0), '无');
  assert.equal(Core.pickComment(() => .5), '没有');
  assert.equal(Core.pickComment(() => .999999), '略');
});

test('明确失败与登录问题不会误判为成功', () => {
  for (const message of ['提交不成功，请重新评分', '打分失败', '各项分数不能完全相同', '意见与建议不能为空']) assert.equal(Core.classifyMessage(message), 'retry', message);
  for (const message of ['登录已过期', '网络超时', '没有操作权限']) assert.equal(Core.classifyMessage(message), 'blocked', message);
  for (const message of ['评价成功，谢谢您的参与！', '提交成功', '已提交']) assert.equal(Core.classifyMessage(message), 'success', message);
  assert.equal(Core.classifyMessage('是否确认提交评价？'), 'confirm');
  assert.equal(Core.classifyMessage('请求已受理'), 'unknown');
});

test('课程间隔有明确边界，旧版尝试次数配置不再生效', () => {
  assert.deepEqual(Core.sanitizeOptions({ maxAttempts: 99, courseDelay: -10 }), { courseDelay: 3000 });
  assert.deepEqual(Core.sanitizeOptions(), Core.DEFAULTS);
  assert.equal(Core.DEFAULTS.courseDelay, 5000);
  for (const value of [3000, 5000, 8000]) assert.equal(Core.sanitizeOptions({ courseDelay: value }).courseDelay, value);
  assert.equal(Core.sanitizeOptions({ courseDelay: 999999 }).courseDelay, 30000);
});

test('截图中的限流提示优先识别为冷却，不当成评分失败或加载超时', () => {
  for (const message of ['您的账号访问太频繁，请1分钟后再试！', '错误:请求太过频繁', '提交失败，操作频繁，请稍后重试', 'HTTP 429 Too Many Requests', '请求过多，请30秒后再试']) {
    assert.equal(Core.classifyMessage(message), 'rate-limit', message);
  }
});

test('短课程间隔不会缩短服务器指定的限流冷却', () => {
  assert.equal(Core.rateLimitDelay('您的账号访问太频繁，请1分钟后再试！'), 65000);
  assert.equal(Core.rateLimitDelay('操作频繁，请１分钟后再试'), 65000);
  assert.equal(Core.rateLimitDelay('访问频繁，请一分钟后再试'), 65000);
  assert.equal(Core.rateLimitDelay('访问频繁，请两分钟后再试'), 125000);
  assert.equal(Core.rateLimitDelay('请求过多，请120秒后重试'), 125000);
  assert.equal(Core.rateLimitDelay('操作频繁，请1分30秒后重试'), 95000);
  assert.equal(Core.rateLimitDelay('Too many requests; retry in 2 minutes'), 125000);
  assert.equal(Core.rateLimitDelay('操作频繁，请十分钟后再试'), 605000);
  assert.equal(Core.rateLimitDelay('访问频繁，请1小时后再试'), 3605000);
  assert.equal(Core.rateLimitDelay('请求过多，请稍后再试'), 65000);
});

test('连续限流逐步延长等待且保留服务器要求的下限', () => {
  assert.equal(Core.rateLimitDelay('请1分钟后再试', 1), 65000);
  assert.equal(Core.rateLimitDelay('请1分钟后再试', 2), 130000);
  assert.equal(Core.rateLimitDelay('请1分钟后再试', 3), 260000);
  assert.equal(Core.MAX_RATE_WAITS, 3);
  assert.ok(Core.rateLimitDelay('请十分钟后再试', 3) >= 600000);
});
