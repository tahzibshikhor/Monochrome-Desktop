const { ipcRenderer } = require('electron');

(function () {
  const notify = function (fn, arg) {
    try {
      ipcRenderer.send('mono:challenge-msg', fn + ':' + (arg == null ? '' : String(arg)));
    } catch {}
  };
  const wrap = function (ts) {
    if (!ts || ts.__mono || typeof ts.render !== 'function') return ts;
    const render = ts.render;
    ts.render = function (el, opts) {
      const o = Object.assign({}, opts || {});
      const cb = o.callback;
      const bi = o['before-interactive-callback'];
      const ai = o['after-interactive-callback'];
      const ec = o['error-callback'];
      o.callback = function (t) {
        notify('token', t);
        if (cb) return cb(t);
      };
      o['before-interactive-callback'] = function () {
        notify('state', 'interactive');
        if (bi) return bi();
      };
      o['after-interactive-callback'] = function () {
        notify('state', 'idle');
        if (ai) return ai();
      };
      o['error-callback'] = function (c) {
        notify('error', c);
        if (ec) return ec(c);
      };
      return render.call(this, el, o);
    };
    ts.__mono = true;
    return ts;
  };
  let onload;
  try {
    Object.defineProperty(window, 'onTurnstile', {
      configurable: true,
      get: function () {
        return onload;
      },
      set: function (fn) {
        onload = function () {
          wrap(window.turnstile);
          return fn.apply(this, arguments);
        };
      },
    });
  } catch {}
})();
