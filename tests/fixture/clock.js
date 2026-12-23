// Manual clock exists only on the local fixture. Production extension timing is unchanged.
(() => {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  if (new URLSearchParams(location.search).get('clock') !== 'manual') return;
  const NativeDate = Date;
  const persistent = new URLSearchParams(location.search).get('persist') === '1';
  const key = `pj-clock-${new URLSearchParams(location.search).get('scenario')}`;
  let offset = persistent ? Number(sessionStorage.getItem(key) || 0) : 0;
  class FixtureDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [NativeDate.now() + offset])); }
    static now() { return NativeDate.now() + offset; }
  }
  window.Date = FixtureDate;
  window.__clock = {
    advance(milliseconds) {
      if (!Number.isFinite(milliseconds) || milliseconds < 0) throw new Error('Clock must advance forwards.');
      offset += milliseconds;
      if (persistent) sessionStorage.setItem(key, String(offset));
    },
    realNow: () => NativeDate.now()
  };
})();
