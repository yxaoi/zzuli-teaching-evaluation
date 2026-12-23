(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PjCore = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const COMMENTS = Object.freeze(['无', '没有', '略']);
  const DEFAULTS = Object.freeze({ courseDelay: 5000 });
  const MAX_SCORE_ATTEMPTS = 5;
  const MIN_DELAY = 3000;
  const MIN_COOLDOWN = 65000;
  const MAX_RATE_WAITS = 3;

  function normalize(text) {
    return String(text ?? '').replace(/[\s\u00a0\u2002-\u200b]+/g, ' ').trim();
  }

  function randomIndex(length, random = Math.random) {
    return Math.min(length - 1, Math.max(0, Math.floor(random() * length)));
  }

  function makeScores(count, previous = [], random = Math.random) {
    if (!Number.isInteger(count) || count < 2 || count > 100) {
      throw new Error('至少需要两个评分项，才能保证分数不全部相同。');
    }
    let scores;
    for (let attempt = 0; attempt < 24; attempt++) {
      scores = Array.from({ length: count }, () => {
        const value = random();
        return value < 0.05 ? 8 : value < 0.40 ? 9 : 10;
      });
      if (!scores.includes(10)) scores[randomIndex(count, random)] = 10;
      if (!scores.includes(9)) {
        const choices = scores.map((_, index) => index).filter(index =>
          scores[index] !== 10 || scores.filter(score => score === 10).length > 1);
        scores[choices[randomIndex(choices.length, random)]] = 9;
      }
      if (scores.join(',') !== previous.join(',')) return scores;
    }
    // A deterministic fallback also guarantees change when randomness is mocked.
    scores = previous.length === count ? previous.slice() : scores;
    for (let index = 0; index < count; index++) {
      for (const value of [10, 9, 8]) {
        const next = scores.slice();
        next[index] = value;
        if (new Set(next).size > 1 && next.join(',') !== previous.join(',')) return next;
      }
    }
    throw new Error('无法生成不同于上次的分数。');
  }

  function pickComment(random = Math.random) {
    return COMMENTS[randomIndex(COMMENTS.length, random)];
  }

  function courseKey(course) {
    return JSON.stringify([normalize(course.name), normalize(course.teacher), normalize(course.kind)]);
  }

  function sortCourses(courses) {
    return courses.slice().sort((a, b) => a.sequence - b.sequence);
  }

  function classifyMessage(message) {
    const text = normalize(message);
    if (!text) return 'unknown';
    if (/频繁|頻繁|请求过多|请求太多|操作太快|访问过快|too\s+many\s+requests|rate[\s-]?limit|\bHTTP\s*429\b/i.test(text)) return 'rate-limit';
    if (/登录|登錄|会话|權限|权限|验证码|令牌|token|超时|网络|连接失败|未开始|已结束|不在.{0,8}时间/i.test(text)) return 'blocked';
    if (/不成功|失败|失敗|不能|不可|不得|不允许|不合法|无效|错误|不能为空|未填|必填|雷同|完全相同|全部相同|都相同|不符合|不通过|请.{0,12}(重新|调整|修改)|至少.{0,12}(种|个|项)/.test(text)) return 'retry';
    if (/((评价|评教|提交|保存|操作).{0,10}成功)|成功.{0,10}(评价|评教|提交|保存)|已经.{0,8}(评价|评教|提交)|已(提交|评价|评教)|评价完成|评教完成|感谢.{0,12}(评价|评教)/.test(text)) return 'success';
    if (/(确定|确认|是否).{0,24}(提交|保存|评价|评教)|(提交|保存|评价|评教).{0,20}(确定|确认|是否)/.test(text)) return 'confirm';
    return 'unknown';
  }

  function rateLimitDelay(message, occurrence = 1) {
    const text = normalize(message).normalize('NFKC');
    const digits = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    const number = value => {
      if (/^\d/.test(value)) return Number(value);
      if (value === '半') return 0.5;
      if (value.includes('十')) {
        const [tens, units] = value.split('十');
        return (tens ? digits[tens] : 1) * 10 + (units ? digits[units] : 0);
      }
      return digits[value];
    };
    let announced = 0;
    let combined = 0;
    let previousEnd = -1;
    for (const match of text.matchAll(/(\d+(?:\.\d+)?|[零一二两三四五六七八九十半]+)\s*(小时|分钟|分(?!数)|秒(?:钟)?|hours?|minutes?|mins?|seconds?|secs?)/gi)) {
      const multiplier = /小时|hour/i.test(match[2]) ? 3600000 : /分|minute|min/i.test(match[2]) ? 60000 : 1000;
      const duration = number(match[1]) * multiplier;
      if (Number.isFinite(duration)) {
        const gap = previousEnd < 0 ? null : text.slice(previousEnd, match.index);
        combined = gap !== null && /^\s*(?:又|and)?\s*$/i.test(gap) ? combined + duration : duration;
        previousEnd = match.index + match[0].length;
        announced = Math.max(announced, combined);
      }
    }
    // Honor the server's wait independently of the user's short course interval.
    const base = Math.max(MIN_COOLDOWN, announced + 5000);
    return Math.max(base, Math.min(300000, base * 2 ** Math.max(0, Math.min(2, occurrence - 1))));
  }

  function sanitizeOptions(options = {}) {
    const delay = Number(options.courseDelay);
    return {
      courseDelay: Number.isFinite(delay) ? Math.max(MIN_DELAY, Math.min(30000, Math.floor(delay))) : DEFAULTS.courseDelay
    };
  }

  return Object.freeze({ COMMENTS, DEFAULTS, MAX_SCORE_ATTEMPTS, MIN_DELAY, MIN_COOLDOWN, MAX_RATE_WAITS, normalize, makeScores, pickComment, courseKey, sortCourses, classifyMessage, rateLimitDelay, sanitizeOptions });
});
