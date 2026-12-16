// ════════════════════════════════════════════════════════
// AGROMOTOR — config.js
// Configuración central · completar credenciales antes del deploy
// Cargado antes de login.js, plagas.js y asistente.js
// ════════════════════════════════════════════════════════

window.AM_CONFIG = {
  supabase: {
    url:     'https://xsbaqlqztppdpdcjgazz.supabase.co',
    anonKey: 'sb_publishable_v37KGDs2Z4CPbF4I5RHUXA_Rlz8RrRK'
  },
  assetVersion: '310',
  claudeProxy: 'https://xsbaqlqztppdpdcjgazz.supabase.co/functions/v1/claude-proxy',
  ensoProxy: '/api/enso',
  weatherProxy: '/api/weather',
  weatherDirectFallback: true,
  soilProxy: '/api/soil',
  marketProxy: '/api/market',
  ndviProxy: '/api/ndvi'
};

// ── Cliente Supabase compartido ───────────────────────
// Usado por login.js, plagas.js y asistente.js.
// La anon key es pública por diseño: Supabase la expone en el client.
// La seguridad real viene de RLS (Row Level Security) en la DB.
window.AM_SB = supabase.createClient(
  AM_CONFIG.supabase.url,
  AM_CONFIG.supabase.anonKey,
  { auth: { persistSession: true, autoRefreshToken: true } }
);


// ── Precios de granos FOB compartidos (MAGyP vía /api/market?type=fob) ──
(function () {
  var CACHE_KEY = 'am_market_fob_cache_v1';
  var TTL_MS = 6 * 60 * 60 * 1000;
  var REF = {
    soja:    { fob: 395, ret: 33, disp: 295 },
    maiz:    { fob: 225, ret: 12, disp: 205 },
    trigo:   { fob: 235, ret: 12, disp: 210 },
    cebada:  { fob: 225, ret: 12, disp: 200 },
    girasol: { fob: 375, ret: 7,  disp: 340 },
    sorgo:   { fob: 195, ret: 12, disp: 175 },
    colza:   { fob: 500, ret: 7,  disp: 465 }
  };
  var _inFlight = null;

  function _norm(c) {
    var s = String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (s.includes('soja')) return 'soja';
    if (s.includes('maiz')) return 'maiz';
    if (s.includes('trigo')) return 'trigo';
    if (s.includes('cebada')) return 'cebada';
    if (s.includes('girasol')) return 'girasol';
    if (s.includes('sorgo')) return 'sorgo';
    if (s.includes('colza')) return 'colza';
    return 'soja';
  }

  function _leerCache() {
    try {
      var obj = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      return (obj && obj.precios) ? obj : null;
    } catch (_) { return null; }
  }

  function _parseFobList(data, fecha) {
    var out = {};
    Object.keys(REF).forEach(function (k) {
      var item = Array.isArray(data) ? data.find(function (d) {
        if (!d || !d.producto) return false;
        var p = String(d.producto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return p.includes(k);
      }) : null;
      var fobVal = item && item.precio_usd ? parseFloat(String(item.precio_usd).replace(',', '.')) : NaN;
      if (isFinite(fobVal) && fobVal > 50) {
        var dispVal = Math.round(fobVal * (1 - REF[k].ret / 100) * 0.96);
        out[k] = { fob: Math.round(fobVal), disponible: dispVal, fecha: (item && item.fecha) || fecha || null, fuente: 'MAGyP FOB' };
      } else {
        out[k] = { fob: REF[k].fob, disponible: REF[k].disp, fecha: null, fuente: 'Referencia' };
      }
    });
    return out;
  }

  window.amGetPreciosGrano = function (force) {
    var cache = _leerCache();
    if (!force && cache && (Date.now() - (cache.ts || 0)) < TTL_MS) {
      return Promise.resolve(cache.precios);
    }
    if (_inFlight) return _inFlight;
    var url = ((window.AM_CONFIG && window.AM_CONFIG.marketProxy) || '/api/market') + '?type=fob';
    _inFlight = fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (payload) {
        if (!payload || !payload.ok || !Array.isArray(payload.data)) throw new Error('sin fob');
        var precios = _parseFobList(payload.data, payload.fecha);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), fecha: payload.fecha || null, precios: precios })); } catch (_) {}
        return precios;
      })
      .catch(function () {
        if (cache && cache.precios) return cache.precios;
        return _parseFobList([], null);
      })
      .finally(function () { _inFlight = null; });
    return _inFlight;
  };

  window.amGetPrecioGranoSync = function (cultivo) {
    var k = _norm(cultivo);
    var cache = _leerCache();
    if (cache && cache.precios && cache.precios[k]) {
      if ((Date.now() - (cache.ts || 0)) >= TTL_MS && typeof fetch === 'function') {
        try { window.amGetPreciosGrano(false); } catch (_) {}
      }
      return cache.precios[k];
    }
    if (typeof fetch === 'function') {
      try { window.amGetPreciosGrano(false); } catch (_) {}
    }
    return { fob: REF[k].fob, disponible: REF[k].disp, fecha: null, fuente: 'Referencia' };
  };
})();

// ── Telemetría liviana de errores JS en cliente (O-1) ──
(function () {
  var ERR_KEY = 'am_client_errors_v1';
  var MAX_ERR = 30;
  var _sentThisSession = 0;

  function _readErrors() {
    try {
      var raw = localStorage.getItem(ERR_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function _recordError(msg, src, line) {
    try {
      var cleanMsg = String(msg || 'Error desconocido').slice(0, 220);
      if (!cleanMsg || /Script error\.?$/i.test(cleanMsg)) return;
      var arr = _readErrors();
      var modAct = (typeof document !== 'undefined' && document.querySelector && document.querySelector('.module-panel.active'))
        ? document.querySelector('.module-panel.active').id : '';
      var entry = {
        ts: new Date().toISOString(),
        ver: (window.AM_CONFIG && window.AM_CONFIG.assetVersion) || '',
        mod: modAct,
        msg: cleanMsg,
        src: String(src || '').split('/').slice(-1)[0] + (line ? (':' + line) : '')
      };
      // Deduplicar mismo error consecutivo
      if (arr.length && arr[0].msg === entry.msg && arr[0].src === entry.src) return;
      arr.unshift(entry);
      if (arr.length > MAX_ERR) arr.length = MAX_ERR;
      localStorage.setItem(ERR_KEY, JSON.stringify(arr));
      _sentThisSession++;
    } catch (_) {}
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('error', function (ev) {
      if (_sentThisSession > 15) return;
      _recordError(ev && ev.message, ev && ev.filename, ev && ev.lineno);
    });
    window.addEventListener('unhandledrejection', function (ev) {
      if (_sentThisSession > 15) return;
      var r = ev && ev.reason;
      _recordError((r && r.message) || String(r || 'Unhandled promise rejection'), 'promise', 0);
    });
  }

  window.amGetClientErrors = _readErrors;
  window.amClearClientErrors = function () {
    try { localStorage.removeItem(ERR_KEY); } catch (_) {}
  };
})();
