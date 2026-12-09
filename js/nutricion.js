// ════════════════════════════════════════════════════════
// AGROMOTOR — nutricion.js
// Módulo: Nutrición de Cultivo
// Fusiona: Plan de Fertilización + Dosis Óptima + Balance
// Única fuente de verdad para datos agronómicos de cultivos
// ════════════════════════════════════════════════════════

(function() {
  window.AM = window.AM || {};
  window.AM.nutricion = {};

// ════════════════════════════════════════════════════════
// CULTIVO_DB — datos unificados por cultivo (INTA Balcarce · IPNI · Echeverría & García)
// Todas las extracciones (ext) y requerimientos (req) están expresados en kg / tonelada de grano
// ════════════════════════════════════════════════════════
var FACTOR_P_A_P2O5 = 2.291;
var FACTOR_K_A_K2O  = 1.205;

var CULTIVO_DB = {
  Maiz: {
    nombre: 'Maíz', rendR: [4, 15], esFBN: false, precioRef: 195,
    req:  { N: 22, P: 4.0, K: 19, S: 3.8 },      // kg nutriente elemental / t grano
    ext:  {                                        // extracción real (kg / t grano)
      N:    { grano: 15,  rastrojo: 7   },
      P2O5: { grano: 7.5, rastrojo: 2.3 },
      K2O:  { grano: 4.8, rastrojo: 14  },
      S:    { grano: 1.5, rastrojo: 1.5 },
    },
    curvas: {                                      // Y = Yb + b·X + c·X²  (X en kg nutriente elemental/ha)
      N: { Yb: 6500, b: 32.0, c: -0.105, EFF: 0.65, rango: [0, 200] },
      P: { Yb: 6500, b: 42.0, c: -0.82,  EFF: 0.35, rango: [0, 45]  },
      S: { Yb: 6500, b: 22.0, c: -0.58,  EFF: 0.55, rango: [0, 28]  },
    },
  },
  Soja: {
    nombre: 'Soja', rendR: [1.5, 5.5], esFBN: true, precioRef: 295,
    req:  { N: 0, P: 7.0, K: 33, S: 6.5 },
    ext:  {
      N:    { grano: 60,   rastrojo: 15  },
      P2O5: { grano: 13.7, rastrojo: 2.8 },
      K2O:  { grano: 22,   rastrojo: 12  },
      S:    { grano: 4.0,  rastrojo: 2.0 },
    },
    curvas: {
      N: { Yb: 3200, b:  4.0, c: -0.04,  EFF: 0.50, rango: [0, 35] },
      P: { Yb: 3200, b: 28.0, c: -0.62,  EFF: 0.35, rango: [0, 40] },
      S: { Yb: 3200, b: 18.0, c: -0.55,  EFF: 0.55, rango: [0, 22] },
    },
  },
  Trigo: {
    nombre: 'Trigo', rendR: [2, 8], esFBN: false, precioRef: 210,
    req:  { N: 30, P: 5.0, K: 19, S: 4.5 },
    ext:  {
      N:    { grano: 21,  rastrojo: 9   },
      P2O5: { grano: 9.2, rastrojo: 2.3 },
      K2O:  { grano: 5.5, rastrojo: 14  },
      S:    { grano: 2.0, rastrojo: 2.0 },
    },
    curvas: {
      N: { Yb: 3500, b: 24.0, c: -0.09,  EFF: 0.60, rango: [0, 160] },
      P: { Yb: 3500, b: 30.0, c: -0.70,  EFF: 0.32, rango: [0, 38]  },
      S: { Yb: 3500, b: 15.0, c: -0.48,  EFF: 0.55, rango: [0, 22]  },
    },
  },
  Girasol: {
    nombre: 'Girasol', rendR: [1.5, 4.2], esFBN: false, precioRef: 345,
    req:  { N: 40, P: 7.5, K: 29, S: 5.0 },
    ext:  {
      N:    { grano: 25,   rastrojo: 15  },
      P2O5: { grano: 12.6, rastrojo: 4.6 },
      K2O:  { grano: 10,   rastrojo: 35  },
      S:    { grano: 2.2,  rastrojo: 2.5 },
    },
    curvas: {
      N: { Yb: 2200, b: 16.0, c: -0.075, EFF: 0.55, rango: [0, 110] },
      P: { Yb: 2200, b: 22.0, c: -0.58,  EFF: 0.32, rango: [0, 32]  },
      S: { Yb: 2200, b: 14.0, c: -0.45,  EFF: 0.55, rango: [0, 20]  },
    },
  },
  Sorgo: {
    nombre: 'Sorgo', rendR: [3, 10], esFBN: false, precioRef: 175,
    req:  { N: 28, P: 4.5, K: 22, S: 4.0 },
    ext:  {
      N:    { grano: 16,  rastrojo: 12  },
      P2O5: { grano: 7.8, rastrojo: 2.5 },
      K2O:  { grano: 4.8, rastrojo: 16  },
      S:    { grano: 1.6, rastrojo: 1.8 },
    },
    curvas: {
      N: { Yb: 5000, b: 25.0, c: -0.095, EFF: 0.60, rango: [0, 150] },
      P: { Yb: 5000, b: 28.0, c: -0.68,  EFF: 0.32, rango: [0, 35]  },
      S: { Yb: 5000, b: 14.0, c: -0.45,  EFF: 0.55, rango: [0, 20]  },
    },
  },
  Cebada: {
    nombre: 'Cebada', rendR: [2, 7.5], esFBN: false, precioRef: 205,
    req:  { N: 26, P: 4.5, K: 18, S: 4.0 },
    ext:  {
      N:    { grano: 19,  rastrojo: 7   },
      P2O5: { grano: 8.5, rastrojo: 2.0 },
      K2O:  { grano: 5.5, rastrojo: 13  },
      S:    { grano: 1.8, rastrojo: 1.6 },
    },
    curvas: {
      N: { Yb: 3000, b: 22.0, c: -0.085, EFF: 0.60, rango: [0, 140] },
      P: { Yb: 3000, b: 26.0, c: -0.64,  EFF: 0.32, rango: [0, 35]  },
      S: { Yb: 3000, b: 14.0, c: -0.46,  EFF: 0.55, rango: [0, 20]  },
    },
  },
  Colza: {
    nombre: 'Colza', rendR: [1.5, 4.5], esFBN: false, precioRef: 420,
    req:  { N: 55, P: 9.0, K: 42, S: 12.0 },
    ext:  {
      N:    { grano: 35,   rastrojo: 20  },
      P2O5: { grano: 18.3, rastrojo: 5.0 },
      K2O:  { grano: 11,   rastrojo: 32  },
      S:    { grano: 6.5,  rastrojo: 5.0 },
    },
    curvas: {
      N: { Yb: 2000, b: 18.0, c: -0.070, EFF: 0.55, rango: [0, 160] },
      P: { Yb: 2000, b: 24.0, c: -0.58,  EFF: 0.32, rango: [0, 35]  },
      S: { Yb: 2000, b: 22.0, c: -0.45,  EFF: 0.55, rango: [0, 35]  },
    },
  },
};

// Catálogo de fuentes fertilizantes reales en Argentina (con aportes cruzados N/P/S)
var NC_FUENTES = {
  N: {
    urea:       { id:'urea',       nombre:'Urea (46-0-0)',           fraccion:0.46, fracN:0.46, fracP:0, fracS:0,    precioRef:380 },
    uan:        { id:'uan',        nombre:'UAN (32-0-0)',            fraccion:0.32, fracN:0.32, fracP:0, fracS:0,    precioRef:310 },
    solmix:     { id:'solmix',     nombre:'SolMIX (28-0-0-5S)',      fraccion:0.28, fracN:0.28, fracP:0, fracS:0.05, precioRef:340 },
    nitrodoble: { id:'nitrodoble', nombre:'Nitrodoble (27-0-0)',     fraccion:0.27, fracN:0.27, fracP:0, fracS:0,    precioRef:330 },
  },
  P: {
    map: { id:'map', nombre:'MAP (11-52-0)',       fraccion:0.52 / FACTOR_P_A_P2O5, fracP2O5:0.52, fracN:0.11, fracS:0,    precioRef:620 },
    dap: { id:'dap', nombre:'DAP (18-46-0)',       fraccion:0.46 / FACTOR_P_A_P2O5, fracP2O5:0.46, fracN:0.18, fracS:0,    precioRef:640 },
    sps: { id:'sps', nombre:'SPS (0-20-0-12S)',    fraccion:0.20 / FACTOR_P_A_P2O5, fracP2O5:0.20, fracN:0,    fracS:0.12, precioRef:320 },
    spt: { id:'spt', nombre:'SPT (0-46-0)',        fraccion:0.46 / FACTOR_P_A_P2O5, fracP2O5:0.46, fracN:0,    fracS:0,    precioRef:560 },
  },
  S: {
    yeso:           { id:'yeso',           nombre:'Yeso agrícola (18% S)',       fraccion:0.18, fracN:0,    fracS:0.18, precioRef:120 },
    sulfato_amonio: { id:'sulfato_amonio', nombre:'Sulf. Amonio (21-0-0-24S)',   fraccion:0.24, fracN:0.21, fracS:0.24, precioRef:310 },
    sumag:          { id:'sumag',          nombre:'SuMag (22% S)',               fraccion:0.22, fracN:0,    fracS:0.22, precioRef:280 },
  },
  K: {
    kcl: { id:'kcl', nombre:'KCl (60% K₂O)', fraccion:0.60 / FACTOR_K_A_K2O, fracK2O:0.60, fracN:0, fracS:0, precioRef:480 },
  }
};

// Fertilizantes de referencia (compatibilidad global — sincronizado con fuente seleccionada)
var NC_FERTS = {
  N: Object.assign({ idPrecio: 'nc-precio-n', idFuente: 'nc-fuente-n' }, NC_FUENTES.N.urea),
  P: Object.assign({ idPrecio: 'nc-precio-p', idFuente: 'nc-fuente-p' }, NC_FUENTES.P.map),
  S: Object.assign({ idPrecio: 'nc-precio-s', idFuente: 'nc-fuente-s' }, NC_FUENTES.S.yeso),
  K: Object.assign({ idPrecio: 'nc-precio-k', idFuente: 'nc-fuente-k' }, NC_FUENTES.K.kcl),
};

function ncGetFuenteActiva(nut) {
  var sel = document.getElementById('nc-fuente-' + nut.toLowerCase());
  var id = sel ? sel.value : '';
  var cat = NC_FUENTES[nut] || {};
  var chosen = (id && cat[id]) ? cat[id] : NC_FERTS[nut];
  return Object.assign({ idPrecio: 'nc-precio-' + nut.toLowerCase() }, chosen);
}

window.ncCambiarFuente = function(nut, fuenteId) {
  var cat = NC_FUENTES[nut];
  if (!cat || !cat[fuenteId]) return;
  var f = cat[fuenteId];
  NC_FERTS[nut] = Object.assign({ idPrecio: 'nc-precio-' + nut.toLowerCase(), idFuente: 'nc-fuente-' + nut.toLowerCase() }, f);
  var pEl = document.getElementById('nc-precio-' + nut.toLowerCase());
  if (pEl && !pEl._touched) pEl.value = f.precioRef;
  if (window._ncPlanResultados && typeof window.ncPlanCalcular === 'function') {
    window.ncPlanCalcular();
  }
};

// Eficiencias de absorción
var NC_EFIC = { N: 0.65, P: 0.35, K: 0.50, S: 0.55 };

// Niveles objetivo en suelo (kg elemental/ha) para estrategia regenerativa
var NC_NIVEL_OBJ = { N: 80, P: 45, K: 220, S: 22 };

// ── ESTRATEGIAS ──────────────────────────────────────────
window._ncEstrategia = 'productiva';

var _NC_ESTR_DESC = {
  productiva:   'Aprovecha el stock del suelo y fertiliza solo el déficit rentable. Mínimo insumo para alcanzar el rendimiento objetivo.',
  equilibrada:  'Repone exactamente lo que el grano exporta (kg a kg en P y K, ajustado por eficiencia en N y S). Mantiene la fertilidad del suelo.',
  regenerativa: 'Aporta un excedente gradual para reconstruir reservas de suelo (P/MO) y estima cuántas campañas lleva alcanzar el nivel objetivo.'
};

window.ncSetEstrategia = function(s) {
  window._ncEstrategia = s;
  ['productiva', 'equilibrada', 'regenerativa'].forEach(function(k) {
    var btn = document.getElementById('nc-chip-estr-' + k);
    if (!btn) return;
    btn.classList.toggle('active', k === s);
  });
  var desc = document.getElementById('nc-estrategia-desc');
  if (desc) desc.textContent = _NC_ESTR_DESC[s] || '';
};

// ── HELPERS ──────────────────────────────────────────────
function ncGv(id) { var e = document.getElementById(id); return e ? (e.value || '') : ''; }
function ncGf(id) { return parseFloat(document.getElementById(id) && document.getElementById(id).value) || 0; }
function ncCultStr() {
  try {
    var _ltCtx = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
    if (_ltCtx && typeof window.amGetContextoCampania === 'function') {
      var _ctx = window.amGetContextoCampania(_ltCtx, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' });
      if (_ctx && (_ctx.cultivoLabel || _ctx.cultivo)) return _ctx.cultivoLabel || _ctx.cultivo;
    }
  } catch(_) {}
  // 1. Buscar en planificacionSiembra el grupo que coincide con el rendimientoObjetivo activo
  try {
    var _lt = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
    if (_lt && _lt.data) {
      var d = _lt.data;
      var rend = parseFloat(d.rendimientoObjetivo);
      var ps = d.planificacionSiembra || {};
      var gs = Object.keys(ps);
      for (var i = 0; i < gs.length; i++) {
        var g = ps[gs[i]];
        if (g && g.cultivo && g.rendimientoObjetivo && Math.abs(parseFloat(g.rendimientoObjetivo) - rend) < 0.01) {
          return g.cultivo;
        }
      }
      if (d.cultivoPlanificacion) return d.cultivoPlanificacion;
      if (d.cultivo) return d.cultivo;
    }
  } catch(_) {}
  // 2. Fallback al select del módulo Siembra
  return document.getElementById('s-cultivo') ? document.getElementById('s-cultivo').value : 'Soja';
}
function ncCultivoKey(c) {
  var raw = (c == null ? '' : String(c)).trim();
  var map = { 'Maíz':'Maiz', 'Maiz':'Maiz', 'maíz':'Maiz', 'maiz':'Maiz',
              'Soja':'Soja', 'soja':'Soja',
              'Trigo':'Trigo', 'trigo':'Trigo',
              'Girasol':'Girasol', 'girasol':'Girasol',
              'Sorgo':'Sorgo', 'sorgo':'Sorgo',
              'Cebada':'Cebada', 'cebada':'Cebada',
              'Colza':'Colza', 'colza':'Colza' };
  if (map[raw]) return map[raw];
  var norm = raw.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[_-]/g, ' ');
  if (norm.indexOf('maiz') >= 0) return 'Maiz';
  if (norm.indexOf('soja') >= 0) return 'Soja';
  if (norm.indexOf('trigo') >= 0) return 'Trigo';
  if (norm.indexOf('girasol') >= 0) return 'Girasol';
  if (norm.indexOf('sorgo') >= 0) return 'Sorgo';
  if (norm.indexOf('cebada') >= 0) return 'Cebada';
  if (norm.indexOf('colza') >= 0) return 'Colza';
  return raw;
}

function ncTieneDatos(obj) {
  if (!obj) return false;
  return Object.keys(obj).some(function(k) { return k !== 'esFallback' && obj[k] != null; });
}

// Convierte _sueloDatos a kg/ha para el plan de fertilización
function ncNum(v) {
  if (v == null || v === '') return null;
  var m = String(v).replace(',', '.').match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  var n = parseFloat(m[0]);
  return isFinite(n) ? n : null;
}

function ncSgDesdeLegacy(lote) {
  var d = lote && lote.data ? lote.data : {};
  var sg = {
    ph:      ncNum(d['sg-ph']),
    clay:    ncNum(d['sg-clay']),
    sand:    ncNum(d['sg-sand']),
    soc:     ncNum(d['sg-soc']),
    n:       ncNum(d['sg-n']),
    da:      ncNum(d['sg-da']),
    cec:     ncNum(d['sg-cec']),
    textura: d['sg-textura'] || d.suelo || null,
    lat:     ncNum(d['sg-lat']),
    lon:     ncNum(d['sg-lon']),
  };
  Object.keys(sg).forEach(function(k) {
    if (sg[k] == null || sg[k] === '') delete sg[k];
  });
  return ncTieneDatos(sg) ? sg : null;
}

function ncCoordDesdeLote(lote, sg) {
  if (sg && sg.lat != null && sg.lon != null) return { lat: sg.lat, lon: sg.lon };
  var d = lote && lote.data ? lote.data : {};
  var parts = String(d.coord || '').split(',');
  if (parts.length === 2) {
    var lat = ncNum(parts[0]);
    var lon = ncNum(parts[1]);
    if (lat != null && lon != null) return { lat: lat, lon: lon };
  }
  return null;
}

function ncPersistirSg(lote, sg) {
  if (!lote || !sg) return;
  lote.data = lote.data || {};
  lote.data.sgDatos = sg;
  try {
    localStorage.setItem('sg_full_' + lote.id, JSON.stringify({
      ts: Date.now(), lat: sg.lat, lon: sg.lon, datos: sg
    }));
  } catch(_) {}
  if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
}

function ncRestaurarSgDatos() {
  var sg = window._sgDatos || null;
  if (ncTieneDatos(sg)) return sg;

  var lote = ncLoteActivo();
  if (lote && lote.data && ncTieneDatos(lote.data.sgDatos)) {
    window._sgDatos = lote.data.sgDatos;
    return window._sgDatos;
  }

  try {
    if (lote && lote.id) {
      var raw = localStorage.getItem('sg_full_' + lote.id);
      if (raw) {
        var parsed = JSON.parse(raw);
        var datos = parsed && (parsed.datos || parsed.data);
        if (ncTieneDatos(datos)) {
          window._sgDatos = datos;
          return datos;
        }
      }
    }
  } catch(_) {}

  sg = ncSgDesdeLegacy(lote);
  if (ncTieneDatos(sg)) {
    window._sgDatos = sg;
    return sg;
  }
  return null;
}

var _ncPkzPromise = null;
async function ncHidratarPKZ() {
  var lote = ncLoteActivo();
  var sg = ncRestaurarSgDatos();
  if (!ncTieneDatos(sg)) return null;
  if (sg.p != null && sg.k != null) return sg;
  if (typeof buscarPKZ !== 'function') return sg;

  var coord = ncCoordDesdeLote(lote, sg);
  if (!coord) return sg;
  if (_ncPkzPromise) return _ncPkzPromise;

  _ncPkzPromise = buscarPKZ(coord.lat, coord.lon, sg.textura || 'Molisol')
    .then(function(pkz) {
      if (pkz) {
        if (pkz.p  != null) sg.p  = pkz.p;
        if (pkz.k  != null) sg.k  = pkz.k;
        if (pkz.zn != null) sg.zn = pkz.zn;
        sg.fuente_pkz     = pkz.fuente_pkz;
        sg.fuente_pkz_id  = pkz.fuente_pkz_id;
        sg.fuente_pkz_det = pkz.fuente_pkz_det;
      }
      sg.lat = coord.lat;
      sg.lon = coord.lon;
      window._sgDatos = sg;
      ncPersistirSg(lote, sg);
      if (typeof sueloFusionar === 'function') sueloFusionar();
      return sg;
    })
    .catch(function() { return sg; })
    .finally(function() { _ncPkzPromise = null; });

  return _ncPkzPromise;
}

function ncSueloAkg(sd) {
  // Si _sueloDatos está vacío, leer _sgDatos; si también está vacío leer localStorage
  // 'sg_full_<loteId>' (guardado por siembra-apis.js sin pasar por cacheGuardar)
  if (!ncTieneDatos(sd)) {
    var sg = ncRestaurarSgDatos() || {};
    if (!ncTieneDatos(sg)) {
      try {
        var _lt = typeof ncLoteActivo === 'function' ? ncLoteActivo() : null;
        if (_lt && _lt.id) {
          var _raw = localStorage.getItem('sg_full_' + _lt.id);
          if (_raw) {
            var _p = JSON.parse(_raw);
            var _datos = _p && (_p.datos || _p.data);
            if (ncTieneDatos(_datos)) { sg = _datos; window._sgDatos = sg; }
          }
        }
      } catch(_) {}
    }
    if (!ncTieneDatos(sg)) return {};
    var sgDa = sg.da || 1.25;
    var sgMo = sg.soc != null ? sg.soc * 1.724 / 10 : null; // SOC g/kg → MO%
    var rsg = {};
    if (sgMo != null) {
      var sgMoEff = Math.min(sgMo, 4.5);
      rsg.N = { valor: Math.round(sgMoEff * 20), fuente: sgMo > 4.5 ? 'estimado·cal' : 'estimado' };
    } else if (sg.n != null) {
      rsg.N = { valor: Math.min(95, Math.round(sg.n * sgDa * 38)), fuente: 'soilgrids' };
    }
    if (sg.p  != null) rsg.P = { valor: Math.round(sg.p  * sgDa * 2), fuente: sg.fuente_pkz_id || 'estimado' };
    if (sg.k  != null) rsg.K = { valor: Math.round(sg.k  * sgDa * 2), fuente: sg.fuente_pkz_id || 'estimado' };
    rsg.S = { valor: Math.round(8 + (sgMo != null ? sgMo * 1.5 : 0)), fuente: 'estimado' };
    return rsg;
  }
  var da  = (sd.da && sd.da.valor) ? sd.da.valor : 1.25;   // g/cm³
  var res = {};

  // N mineralizable (prioridad: lab N > MO lab > SoilGrids calibrado 0-20cm para evitar sobreestimación 0-5cm)
  if (sd.n && sd.n.fuente === 'laboratorio') {
    res.N = { valor: Math.round(sd.n.valor * da * 45), fuente: 'laboratorio' };
  } else if (sd.mo && sd.mo.valor != null) {
    var esLabMO = sd.mo.fuente === 'laboratorio';
    var moEff = esLabMO ? sd.mo.valor : Math.min(sd.mo.valor, 4.5);
    var fuenteMO = esLabMO ? 'lab·MO' : (sd.mo.valor > 4.5 ? 'estimado·cal' : 'estimado');
    res.N = { valor: Math.round(moEff * 20), fuente: fuenteMO };
  } else if (sd.n && sd.n.valor != null) {
    res.N = { valor: Math.min(95, Math.round(sd.n.valor * da * 38)), fuente: sd.n.fuente };
  }

  // P disponible (ppm Bray) → kg/ha en 0-20cm: P_ppm × DA × 0.20m × 0.1 × 10 = P × DA × 2
  if (sd.p && sd.p.valor != null)
    res.P = { valor: Math.round(sd.p.valor * da * 2), fuente: sd.p.fuente };
  // K intercambiable (ppm) → kg/ha 0-20cm
  if (sd.k && sd.k.valor != null)
    res.K = { valor: Math.round(sd.k.valor * da * 2), fuente: sd.k.fuente };
  // S estimado (mineralización + MO)
  var moVal = (sd.mo && sd.mo.valor != null) ? sd.mo.valor : null;
  res.S = { valor: Math.round(8 + (moVal ? moVal * 1.5 : 0)), fuente: 'estimado' };
  return res;
}

// Dosis óptima económica: punto donde costo kg fert = valor kg grano extra
function ncCalcOptima(curva, Pg_kg, Pf_kg) {
  var ratio = Pf_kg / (Pg_kg * curva.EFF);
  var Xopt  = (curva.b - ratio) / (-2 * curva.c);
  Xopt = Math.max(curva.rango[0], Math.min(curva.rango[1], Xopt));
  var deltaY   = Math.max(0, (curva.Yb + curva.b * Xopt + curva.c * Xopt * Xopt) - curva.Yb);
  var beneficio = deltaY * Pg_kg;
  var costo     = Xopt * Pf_kg;
  return { Xopt: Xopt, beneficio: beneficio, costo: costo, bc: costo > 0 ? beneficio / costo : 0 };
}

// ── RENDIMIENTO SUGERIDO ─────────────────────────────────
// Calcula máximo regional y recomendado según calidad del suelo
function ncSugerirRendimiento(cultKey, sd) {
  var db = CULTIVO_DB[cultKey];
  if (!db) return null;
  var rMax = db.rendR[1];
  var factor = 1.0;
  var notas = [];
  var tieneDatos = sd && Object.keys(sd).length > 0;
  if (tieneDatos) {
    if (sd.mo && sd.mo.valor != null) {
      var mo = sd.mo.valor;
      if      (mo >= 3.5) factor *= 1.00;
      else if (mo >= 2.5) { factor *= 0.90; notas.push('MO ' + mo.toFixed(1) + '%'); }
      else if (mo >= 1.5) { factor *= 0.78; notas.push('MO baja ' + mo.toFixed(1) + '%'); }
      else                { factor *= 0.62; notas.push('MO muy baja ' + mo.toFixed(1) + '%'); }
    } else {
      factor *= 0.90;
    }
    if (sd.ph && sd.ph.valor != null) {
      var ph = sd.ph.valor;
      if      (ph >= 6.0 && ph <= 7.2) factor *= 1.00;
      else if (ph >= 5.5 && ph < 6.0)  { factor *= 0.93; notas.push('pH ' + ph.toFixed(1)); }
      else if (ph < 5.5)               { factor *= 0.80; notas.push('pH ácido ' + ph.toFixed(1)); }
      else if (ph > 7.5)               { factor *= 0.88; notas.push('pH alcalino ' + ph.toFixed(1)); }
    }
    if (sd.p && sd.p.valor != null && sd.p.fuente === 'laboratorio') {
      var p = sd.p.valor;
      if      (p >= 25) factor *= 1.00;
      else if (p >= 15) factor *= 0.96;
      else if (p >= 8)  { factor *= 0.88; notas.push('P bajo ' + Math.round(p) + ' ppm'); }
      else              { factor *= 0.75; notas.push('P muy bajo ' + Math.round(p) + ' ppm'); }
    }
  }
  var rendMax = Math.round(rMax * 10) / 10;
  var rendRec = Math.round(rMax * factor * 0.80 * 10) / 10;
  rendRec = Math.max(db.rendR[0], rendRec);
  return { max: rendMax, rec: rendRec, factorSuelo: Math.round(factor * 100), notas: notas, tieneDatos: tieneDatos };
}

window.ncValidarRendimiento = function(input) {
  input._touched = true;
  var alertEl = document.getElementById('nc-rend-alerta');
  if (!alertEl) return;
  var val = parseFloat(input.value);
  if (!val) { alertEl.style.display = 'none'; return; }
  var cultKey = ncCultivoKey(ncCultStr());
  var db = CULTIVO_DB[cultKey];
  if (!db) { alertEl.style.display = 'none'; return; }
  var sug = ncSugerirRendimiento(cultKey, window._sueloDatos || {});
  var rendMax = sug ? sug.max : db.rendR[1];
  if (val > rendMax * 1.12) {
    alertEl.style.cssText = 'display:block;font-size:.68rem;margin-top:.25rem;padding:.25rem .5rem;border-radius:5px;background:rgba(201,74,42,.08);color:#C0392B;border:1px solid rgba(201,74,42,.2)';
    alertEl.textContent = '⚠️ Por encima del máximo estimado para este suelo (' + rendMax + ' t/ha). Verificá el dato antes de calcular.';
  } else if (val > db.rendR[1]) {
    alertEl.style.cssText = 'display:block;font-size:.68rem;margin-top:.25rem;padding:.25rem .5rem;border-radius:5px;background:rgba(184,122,32,.08);color:#7A5A10;border:1px solid rgba(184,122,32,.2)';
    alertEl.textContent = '💡 Valor optimista para ' + db.nombre + ' en la región (rango usual: ' + db.rendR[0] + '–' + db.rendR[1] + ' t/ha). Revisá con históricos de zona.';
  } else if (val < db.rendR[0] * 0.7) {
    alertEl.style.cssText = 'display:block;font-size:.68rem;margin-top:.25rem;padding:.25rem .5rem;border-radius:5px;background:rgba(42,90,140,.08);color:#2A5A8C;border:1px solid rgba(42,90,140,.2)';
    alertEl.textContent = '💡 Rendimiento muy bajo para ' + db.nombre + '. El plan se ajustará a este objetivo.';
  } else {
    alertEl.style.display = 'none';
  }
};

// ── TABS (eliminados: panel unificado) ───────────────────
window.ncSwitchTab = function() {};

// ── CONTEXTO LOTE Y PANEL SUELO ───────────────────────────
function ncLoteActivo() {
  if (typeof window.amGetLoteActivo === 'function') return window.amGetLoteActivo();
  return (typeof AM_LOTES !== 'undefined' && typeof AM_LOTE_ACTIVO !== 'undefined')
    ? AM_LOTES.find(function(l) { return l.id === AM_LOTE_ACTIVO; }) : null;
}

function ncEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function(ch) {
    return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch];
  });
}

function ncPlanVigente() {
  var lote = ncLoteActivo();
  if (window._ncPlanResultados) {
    return {
      resultados: window._ncPlanResultados,
      cultivo: ncCultStr(),
      rendimiento: parseFloat(ncGv('nc-rend-obj')) || null,
      superficie: parseFloat(ncGv('nc-sup')) || null,
      costoTotal: null
    };
  }
  if (lote && lote.data && lote.data.nutricionPlan) return lote.data.nutricionPlan;
  return null;
}

function ncResumenPlan(plan) {
  var res = (plan && plan.resultados) || {};
  var keys = ['N', 'P', 'S', 'K'].filter(function(k) { return res[k]; });
  var deficit = keys.filter(function(k) { return (res[k].dosisRec || 0) > 0; });
  var costo = plan && plan.costoTotal != null ? 'USD ' + Math.round(plan.costoTotal) + '/ha' : '';
  return {
    keys: keys,
    deficit: deficit,
    texto: deficit.length ? deficit.join(', ') + ' con recomendación activa' : 'Sin déficit operativo relevante',
    costo: costo
  };
}

function ncGuardarBitacora(entrada) {
  try {
    var raw = localStorage.getItem('am_bitacora_v2');
    var lista = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(lista)) lista = [];
    lista.push(entrada);
    localStorage.setItem('am_bitacora_v2', JSON.stringify(lista.slice(-200)));
  } catch(_) {}
  var lote = ncLoteActivo();
  if (lote) {
    lote.data = lote.data || {};
    var lb = Array.isArray(lote.data.bitacora) ? lote.data.bitacora.slice() : [];
    lb.push(entrada);
    lote.data.bitacora = lb.slice(-200);
    lote.data.ultimaResolucionNutricion = entrada;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  }
}

function ncRenderResolucionNutricion() {
  var box = document.getElementById('nc-resolucion-panel');
  if (!box) return;
  var plan = ncPlanVigente();
  var lote = ncLoteActivo();
  var ultima = lote && lote.data ? lote.data.ultimaResolucionNutricion : null;
  if (!plan) {
    box.innerHTML = '';
    return;
  }
  var resumen = ncResumenPlan(plan);
  var ultTxt = ultima && ultima.resolucionNutricion
    ? 'Última resolución: ' + ultima.resolucionNutricion.label + (ultima.fecha ? ' · ' + ultima.fecha : '')
    : 'Sin resolución registrada para este plan.';
  box.innerHTML = '<div class="card" style="border:1.5px solid rgba(109,191,130,.32);background:linear-gradient(155deg,rgba(19,45,29,.92),rgba(11,26,17,.96))">'
    + '<div style="display:flex;justify-content:space-between;gap:1rem;align-items:flex-start;flex-wrap:wrap">'
    + '<div><div style="font-size:.66rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#8EE8A8;margin-bottom:.2rem">Cierre operativo de nutrición</div>'
    + '<div style="font-size:.96rem;font-weight:800;color:#F4EFE4">' + ncEsc(resumen.texto) + '</div>'
    + '<div style="font-size:.73rem;color:rgba(237,224,196,.66);margin-top:.22rem">' + ncEsc(ultTxt) + (resumen.costo ? ' · ' + ncEsc(resumen.costo) : '') + '</div></div>'
    + '</div>'
    + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.5rem;margin-top:.85rem">'
    + '<button type="button" class="nc-res-btn primary" onclick="window.ncEmitirOTFert&&window.ncEmitirOTFert()">📋 Emitir OT de Fertilización</button>'
    + '<button type="button" class="nc-res-btn" onclick="window.ncRegistrarResolucion&&window.ncRegistrarResolucion(\'aplicar\')">✅ Aplicar plan</button>'
    + '<button type="button" class="nc-res-btn" onclick="window.ncSincronizarEconomia&&window.ncSincronizarEconomia()">💰 Enviar a Economía</button>'
    + '<button type="button" class="nc-res-btn" onclick="window.ncRegistrarResolucion&&window.ncRegistrarResolucion(\'ajustar\')">✏️ Ajustar dosis</button>'
    + '<button type="button" class="nc-res-btn" onclick="window.ncRegistrarResolucion&&window.ncRegistrarResolucion(\'analisis\')">🔬 Pedir análisis</button>'
    + '<button type="button" class="nc-res-btn" onclick="window.ncRegistrarResolucion&&window.ncRegistrarResolucion(\'postergar\')">⏸ Postergar</button>'
    + '</div></div>';
}

window.ncSincronizarEconomia = function() {
  var plan = ncPlanVigente();
  if (!plan || !plan.costoTotal) {
    if (typeof window.amToast === 'function') window.amToast('Calculá primero el plan para enviar el costo a Economía', 'warn');
    return;
  }
  var ecFert = document.getElementById('ec-fert');
  if (ecFert) {
    ecFert.value = Math.round(plan.costoTotal);
    ecFert._touched = false;
  }
  if (typeof window.amToast === 'function') {
    window.amToast('💰 Costo de fertilización (USD ' + Math.round(plan.costoTotal) + '/ha) sincronizado con Presupuesto / Economía', 'ok');
  }
};

window.ncEmitirOTFert = function() {
  var lote = ncLoteActivo();
  var plan = ncPlanVigente();
  var rawRes = plan && plan.resultados ? plan.resultados : null;
  var items = [];
  if (Array.isArray(rawRes)) {
    items = rawRes.map(function(r) {
      return {
        nutriente: r.nutriente || '',
        nombre: r.producto || r.fuente || r.fertNombre || 'Fertilizante',
        dosis: parseFloat(r.dosisProd || r.kgHa || r.kgFert || 0) || 0,
        unidad: r.unidad || 'kg/ha'
      };
    });
  } else if (rawRes && typeof rawRes === 'object') {
    Object.keys(rawRes).forEach(function(k) {
      if (k === '__cultivo') return;
      var r = rawRes[k];
      if (!r || typeof r !== 'object') return;
      var d = parseFloat(r.kgFert || r.dosisProd || 0) || 0;
      if (d <= 0) return;
      items.push({
        nutriente: k,
        nombre: r.fertNombre || ('Fertilizante ' + k),
        dosis: d,
        unidad: r.unidadProd || 'kg/ha'
      });
    });
  }
  if (!plan || !items.length) {
    if (typeof window.amToast === 'function') window.amToast('Calculá primero el plan nutricional con dosis activas para emitir la OT', 'warn');
    return;
  }
  var ha = parseFloat((lote && lote.data && lote.data.superficie) || plan.superficie || 0) || 0;
  var productos = items.filter(function(r) { return r.dosis > 0; }).map(function(r) {
    var dosis = Math.round(r.dosis * 10) / 10;
    var totalTxt = ha > 0 ? (Math.round(dosis * ha).toLocaleString('es-AR') + (r.unidad === 'L/ha' ? ' L' : ' kg')) : '';
    return {
      nombre: r.nombre,
      sigla: r.nutriente,
      dosis: dosis,
      unidad: r.unidad,
      total: totalTxt
    };
  });
  if (typeof window.amOTAbrirModal === 'function') {
    window.amOTAbrirModal({
      tipo: 'fertilizacion',
      cultivo: plan.cultivo || ncCultStr(),
      superficieHa: ha,
      productos: productos,
      notas: 'Plan nutricional ' + (plan.cultivo || '') + ' (objetivo ' + (plan.rendimiento || '—') + ' t/ha · costo est. USD ' + Math.round(plan.costoTotal || 0) + '/ha).'
    });
  }
};

window.ncRegistrarResolucion = function(decision) {
  var lote = ncLoteActivo();
  var plan = ncPlanVigente();
  var labels = {
    aplicar: 'Aplicar plan nutricional',
    postergar: 'Postergar decisión nutricional',
    ajustar: 'Ajustar dosis del plan',
    analisis: 'Pedir análisis de suelo/foliar'
  };
  var ahora = new Date();
  var fecha = ahora.getFullYear() + '-' + String(ahora.getMonth() + 1).padStart(2, '0') + '-' + String(ahora.getDate()).padStart(2, '0');
  var resumen = ncResumenPlan(plan);
  var entrada = {
    id: 'nc-res-' + ahora.getTime(),
    fecha: fecha,
    hora: ahora.toTimeString().slice(0,5),
    tipo: decision === 'aplicar' ? 'fertilizacion' : 'otro',
    loteId: lote ? lote.id : '',
    loteNombre: lote ? lote.nombre : 'Lote',
    cultivo: (plan && plan.cultivo) || ncCultStr(),
    etapa: localStorage.getItem('am_fen_etapa_hoy') || '',
    nota: 'Resolución nutricional: ' + (labels[decision] || decision) + '. ' + resumen.texto,
    resolucionNutricion: {
      decision: decision,
      label: labels[decision] || decision,
      nutrientes: resumen.deficit,
      planTs: plan && plan.ts ? plan.ts : null
    }
  };
  ncGuardarBitacora(entrada);
  if (decision === 'ajustar') {
    var rend = document.getElementById('nc-rend-obj');
    if (rend) {
      rend.focus();
      if (typeof rend.select === 'function') rend.select();
    }
  }
  if (typeof window.bitacoraRender === 'function') window.bitacoraRender();
  if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
  ncRenderResolucionNutricion();
  if (typeof window.amToast === 'function') window.amToast('Resolución nutricional guardada en Bitácora', 'ok');
  else alert('Resolución nutricional guardada en Bitácora');
};

window.ncActualizar = function() {
  ncRestaurarSgDatos();
  // Si _sueloDatos está vacío pero _sgDatos tiene datos (restaurado del caché), re-fusionar
  var _sd0 = window._sueloDatos || {};
  if (!ncTieneDatos(_sd0) && ncTieneDatos(window._sgDatos)) {
    if (typeof window.sueloFusionar === 'function') window.sueloFusionar();
  }
  ncHidratarPKZ().then(function() {
    if (typeof sueloFusionar === 'function') sueloFusionar();
    ncRenderSueloPanel();
  });

  var cultivo = ncCultStr();
  var lote = ncLoteActivo();
  var sd = window._sueloDatos || {};
  var tieneLab = Object.values(sd).some(function(v) { return v && v.fuente === 'laboratorio'; });
  var tieneSG  = Object.values(sd).some(function(v) { return v && v.fuente === 'soilgrids'; });

  var lblCult   = document.getElementById('nc-lbl-cultivo');
  var lblLote   = document.getElementById('nc-lbl-lote');
  var lblFuente = document.getElementById('nc-lbl-fuente-badge');
  if (lblCult)   lblCult.textContent = cultivo;
  if (lblLote)   lblLote.textContent = lote ? lote.nombre : 'Sin lote activo';
  if (lblFuente) {
    var sg2 = window._sgDatos || {};
    var pkzId2 = sg2.fuente_pkz_id || '';
    var pkzSfx = pkzId2 === 'openlandmap' ? ' + 🌍 OLM' : pkzId2.includes('idecor') ? ' + 📍 IDECOR' : pkzId2 === 'db-prov' ? ' + 📍 Prov.' : pkzId2 === 'db' ? ' + 📚 DB' : '';
    var fTxt, fSty;
    if      (tieneLab && tieneSG) { fTxt = '🔬 Lab + 🛰️ SoilGrids' + pkzSfx; fSty = 'background:rgba(74,140,92,.12);color:#1b5e35;border:1px solid rgba(74,140,92,.25)'; }
    else if (tieneLab)            { fTxt = '🔬 Lab activo' + pkzSfx;            fSty = 'background:rgba(74,140,92,.12);color:#1b5e35;border:1px solid rgba(74,140,92,.25)'; }
    else if (tieneSG)             { fTxt = '🛰️ SoilGrids' + pkzSfx;             fSty = 'background:rgba(122,174,245,.1);color:#2A5A8C;border:1px solid rgba(42,90,140,.25)'; }
    else                          { fTxt = 'Sin datos de suelo';                  fSty = 'background:rgba(74,46,26,.07);color:rgba(74,46,26,.4);border:1px solid rgba(74,46,26,.12)'; }
    lblFuente.textContent = fTxt;
    lblFuente.style.cssText = 'font-size:.68rem;padding:.12rem .6rem;border-radius:6px;font-weight:700;' + fSty;
  }

  ncRenderSueloPanel();
  ncRenderResolucionNutricion();

  // Auto-completar desde módulos ya cargados (primera vez)
  var ncRend    = document.getElementById('nc-rend-obj');
  var ncPrecio  = document.getElementById('nc-precio-grano');
  var ncSup     = document.getElementById('nc-sup');
  var bhRend    = document.getElementById('bh-rend-obj');
  var ecPrecio  = document.getElementById('ec-precio-disp');
  var ctxNut = lote && typeof window.amGetContextoCampania === 'function'
    ? window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
    : null;

  // Superficie desde el lote activo
  if (lote && lote.data) {
    var supLote = parseFloat(lote.data.superficie) || 0;
    if (supLote > 0) {
      if (ncSup && !ncSup._touched) {
        ncSup.value = supLote;
        var supBadge = document.getElementById('nc-sup-badge');
        if (supBadge) { supBadge.textContent = '← lote'; supBadge.style.display = 'inline'; }
      }
    }
  }

  var cultKeyAct = ncCultivoKey(cultivo);
  if (ncRend && ncRend._cultivo && ncRend._cultivo !== cultKeyAct) ncRend._touched = false;
  if (ncRend) ncRend._cultivo = cultKeyAct;
  if (ctxNut && ctxNut.rendimientoObjetivo && ncRend && !ncRend._touched) ncRend.value = ctxNut.rendimientoObjetivo;
  else if (bhRend && bhRend.value && ncRend && !ncRend._touched) ncRend.value = bhRend.value;

  // Precio del grano propio del cultivo activo (nunca arrastrar precio de Soja a Maíz!)
  if (ncPrecio) {
    if (ncPrecio._cultivo && ncPrecio._cultivo !== cultKeyAct) ncPrecio._touched = false;
    ncPrecio._cultivo = cultKeyAct;
    if (!ncPrecio._touched) {
      var pCrop = null, pSrc = '';
      if (typeof window.amGetPrecioGranoSync === 'function') {
        var pgObj = window.amGetPrecioGranoSync(cultivo);
        if (pgObj && pgObj.disponible > 0) { pCrop = Math.round(pgObj.disponible); pSrc = pgObj.fuente || 'ref.'; }
      }
      if (!pCrop) {
        var dbC = CULTIVO_DB[cultKeyAct];
        pCrop = (dbC && dbC.precioRef) ? dbC.precioRef : 250;
        pSrc = 'ref. ' + cultivo;
      }
      ncPrecio.value = pCrop;
      var pBadge = document.getElementById('nc-precio-badge');
      if (pBadge) pBadge.textContent = '← ' + cultivo + (pSrc ? ' (' + pSrc + ')' : '');
    }
  }

  // Chip ENSO vivo en encabezado de Nutrición
  var ensoBadge = document.getElementById('nc-lbl-enso-badge');
  if (ensoBadge && typeof window.amEnsoGetOutlookCampania === 'function') {
    var fechaRef = (ctxNut && ctxNut.fechaSiembra) || (lote && lote.data && lote.data.fechaSiembra) || '';
    var ensoOut = window.amEnsoGetOutlookCampania(cultivo, fechaRef);
    if (ensoOut && ensoOut.fase) {
      ensoBadge.style.display = '';
      var eCol = ensoOut.fase === 'nino' ? 'background:rgba(224,108,66,.18);color:#FBC2AD;border:1px solid rgba(224,108,66,.4)'
        : ensoOut.fase === 'nina' ? 'background:rgba(74,138,196,.18);color:#B6DCFC;border:1px solid rgba(122,186,238,.4)'
        : 'background:rgba(109,191,130,.15);color:#A8E6BB;border:1px solid rgba(109,191,130,.35)';
      ensoBadge.style.cssText = 'font-size:.68rem;padding:.14rem .6rem;border-radius:999px;font-weight:700;' + eCol;
      ensoBadge.textContent = (ensoOut.fase === 'nino' ? '🌧️ ' : ensoOut.fase === 'nina' ? '☀️ ' : '⚖️ ') + (ensoOut.label || ensoOut.fase) + (ensoOut.probabilidad ? ' ' + ensoOut.probabilidad + '%' : '');
    } else {
      ensoBadge.style.display = 'none';
    }
  }

  // Rendimiento objetivo desde panel de planificación — prioridad máxima, ejecuta último
  if (!ctxNut && lote && lote.data && lote.data.rendimientoObjetivo && ncRend && !ncRend._touched) {
    ncRend.value = lote.data.rendimientoObjetivo;
  }
};

// ── EXTRACCIÓN REAL DE ÚLTIMA COSECHA (desde cierre-campana.js) ──
window.ncGetReposicionUltimaCosecha = function(lote) {
  var lt = lote || (typeof ncLoteActivo === 'function' ? ncLoteActivo() : (typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null));
  var uc = lt && lt.data && lt.data.ultimaCosecha;
  if (!uc || !uc.extraccionNpk) return null;
  var ext = uc.extraccionNpk;
  var cultivo = uc.cultivo || ext.cultivo || 'Cultivo anterior';
  var rindeTha = Number(uc.rindeTha || ext.rindeTha || 0);
  var P_kgHa = Number(ext.P_kgHa || 0);
  var P2O5_kgHa = Math.round(P_kgHa * 2.29);
  var MAP_kgHa = Math.round(P2O5_kgHa / 0.52);
  var esLeguminosa = /soja|arveja|lenteja|garbanzo|vicia|alfalfa/i.test(String(cultivo));
  var creditoN_kgHa = /soja/i.test(String(cultivo)) ? 35 : (esLeguminosa ? 25 : 0);
  return {
    cultivo: cultivo,
    rindeTha: rindeTha,
    fechaCosecha: uc.fechaCosecha || '',
    N_kgHa: Number(ext.N_kgHa || 0),
    P_kgHa: P_kgHa,
    P2O5_kgHa: P2O5_kgHa,
    MAP_kgHa: MAP_kgHa,
    K_kgHa: Number(ext.K_kgHa || 0),
    S_kgHa: Number(ext.S_kgHa || 0),
    esLeguminosa: esLeguminosa,
    creditoN_kgHa: creditoN_kgHa,
    tieneMapa: !!(uc.mapaRinde && uc.mapaRinde.puntosValidos)
  };
};

window.ncRenderUltimaCosechaBanner = function(lote) {
  var rep = window.ncGetReposicionUltimaCosecha(lote);
  if (!rep) return '';
  var esc = function(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); };
  var fechaTxt = rep.fechaCosecha ? ' · ' + rep.fechaCosecha.split('-').reverse().join('/') : '';
  var activeCls = window._ncReposicionCosechaActiva ? 'background:rgba(42,90,140,.16);border-color:rgba(42,90,140,.5);color:#1A5A8C;' : 'background:#1b5e35;border-color:#1b5e35;color:#fff;';
  var btnTxt = window._ncReposicionCosechaActiva ? '✓ Reposición aplicada (Equilibrada)' : '⚖️ Aplicar criterio de reposición';
  var html = '<div class="nc-cosecha-rep" style="margin-top:.65rem;padding:.75rem .9rem;border-radius:10px;background:rgba(27,94,53,.06);border:1px solid rgba(27,94,53,.22);border-left:3px solid #1b5e35">';
  html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;margin-bottom:.4rem">';
  html += '<div style="font-size:.76rem;font-weight:700;color:#1b5e35">🏁 Última cosecha cerrada: ' + esc(rep.cultivo) + (rep.rindeTha ? ' (' + rep.rindeTha.toFixed(1) + ' t/ha)' : '') + fechaTxt + '</div>';
  html += '<button type="button" onclick="window.ncAplicarReposicionCosecha()" style="font-size:.7rem;font-weight:700;padding:.3rem .65rem;border-radius:7px;border:1px solid;cursor:pointer;' + activeCls + '">' + btnTxt + '</button>';
  html += '</div>';
  html += '<div style="display:flex;flex-wrap:wrap;gap:.35rem;font-size:.71rem;color:#2c3e2c">';
  html += '<span class="nc-cosecha-chip" style="background:#fff;border:1px solid rgba(27,94,53,.18);border-radius:6px;padding:.18rem .45rem">⚗️ Extrajo <strong>P: ' + rep.P_kgHa + ' kg/ha</strong> (' + rep.P2O5_kgHa + ' P₂O₅ ≈ ' + rep.MAP_kgHa + ' kg MAP)</span>';
  html += '<span class="nc-cosecha-chip" style="background:#fff;border:1px solid rgba(27,94,53,.18);border-radius:6px;padding:.18rem .45rem">🌿 <strong>N: ' + rep.N_kgHa + ' kg/ha</strong></span>';
  html += '<span class="nc-cosecha-chip" style="background:#fff;border:1px solid rgba(27,94,53,.18);border-radius:6px;padding:.18rem .45rem">🟡 <strong>S: ' + rep.S_kgHa + ' kg/ha</strong></span>';
  html += '<span class="nc-cosecha-chip" style="background:#fff;border:1px solid rgba(27,94,53,.18);border-radius:6px;padding:.18rem .45rem">🧲 <strong>K: ' + rep.K_kgHa + ' kg/ha</strong></span>';
  if (rep.esLeguminosa && rep.creditoN_kgHa > 0) {
    html += '<span style="background:rgba(74,140,92,.14);border:1px solid rgba(74,140,92,.3);color:#1b5e35;border-radius:6px;padding:.18rem .45rem;font-weight:600">🌱 Antecesor ' + esc(rep.cultivo) + ': crédito biológico +' + rep.creditoN_kgHa + ' kg N/ha</span>';
  }
  html += '</div></div>';
  return html;
};

window.ncAplicarReposicionCosecha = function() {
  var rep = window.ncGetReposicionUltimaCosecha();
  if (!rep) return;
  window._ncReposicionCosechaActiva = true;
  if (typeof window.ncSetEstrategia === 'function') window.ncSetEstrategia('equilibrada');
  else window._ncEstrategia = 'equilibrada';
  ncRenderSueloPanel();
  if (typeof window.ncPlanCalcular === 'function') window.ncPlanCalcular();
  if (typeof window.amToast === 'function') {
    window.amToast('⚖️ Criterio de reposición activado según cosecha de ' + rep.cultivo + ' (' + rep.P2O5_kgHa + ' kg P₂O₅/ha extraídos)', 'ok');
  }
};

function ncRenderSueloPanel() {
  var panel = document.getElementById('nc-suelo-panel');
  if (!panel) return;
  var sd    = window._sueloDatos || {};
  var hasDatos = ncTieneDatos(sd);

  if (!hasDatos) {
    panel.innerHTML = '<div style="text-align:center;padding:2.2rem 1rem;color:rgba(74,46,26,.35)">'
      + '<div style="font-size:2.8rem;margin-bottom:.6rem">🌱</div>'
      + '<div style="font-size:.8rem">Sin datos de suelo<br>Analizá el lote en el módulo Suelo o cargá un análisis de laboratorio</div></div>';
    var _ucBannerEmpty = window.ncRenderUltimaCosechaBanner(); if (_ucBannerEmpty) panel.innerHTML += _ucBannerEmpty;
    var aviso = document.getElementById('nc-suelo-aviso-p');
    if (aviso) aviso.style.display = 'none';
    return;
  }

  var labels = { ph:'pH', mo:'MO (%)', soc:'SOC g/kg', n:'N total g/kg', da:'DA g/cm³',
                 cec:'CEC cmol/kg', clay:'Arcilla %', textura:'Textura',
                 p:'P disp. ppm', k:'K int. ppm', zn:'Zn disp. ppm' };
  var mostrar = ['ph', 'mo', 'n', 'cec', 'da', 'p', 'k', 'zn', 'textura'];
  var html = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:.32rem">';
  var tienePLab = sd.p && sd.p.valor != null;
  var tieneKLab = sd.k && sd.k.valor != null;

  mostrar.forEach(function(k) {
    var v = sd[k];
    if (!v) return;
    var esLab  = v.fuente === 'laboratorio';
    var esOLM  = v.fuente === 'openlandmap' || v.fuente === 'idecor+olm';
    var esIDEC = v.fuente === 'idecor';
    var esDBP  = v.fuente === 'db-prov';
    var esDB   = v.fuente === 'db';
    var srcIco = esLab ? ' 🔬' : esOLM ? ' 🌍' : esIDEC ? ' 📍' : esDBP ? ' 📍' : esDB ? ' 📚' : '';
    var color = esLab ? '#1b5e35' : esOLM ? '#2A6E3A' : esIDEC ? '#1A5A8C' : esDBP ? '#5A7A3A' : esDB ? '#7a5c3a' : '#2A5A8C';
    var bg    = esLab ? 'rgba(74,140,92,.07)' : esOLM ? 'rgba(42,110,58,.05)' : esIDEC ? 'rgba(26,90,140,.05)' : esDB ? 'rgba(122,92,58,.05)' : 'rgba(42,90,140,.04)';
    var bdr   = esLab ? 'rgba(74,140,92,.22)' : esOLM ? 'rgba(42,110,58,.18)' : esIDEC ? 'rgba(26,90,140,.18)' : esDB ? 'rgba(122,92,58,.14)' : 'rgba(42,90,140,.12)';
    var val   = typeof v.valor === 'number'
      ? (v.valor < 10 ? v.valor.toFixed(2) : v.valor.toFixed(1)) : v.valor;
    if (k === 'mo' && !esLab && typeof v.valor === 'number' && v.valor > 4.5) {
      val = v.valor.toFixed(1) + '% <span style="font-size:.66rem;color:#E8C56E;font-weight:600">(cal. 4.5%)</span>';
    }
    html += '<div class="nc-suelo-cell" style="background:' + bg + ';border:1px solid ' + bdr + ';border-radius:8px;padding:.45rem .6rem">'
          + '<div style="font-size:.63rem;color:' + color + ';font-weight:700;white-space:nowrap;overflow:hidden;margin-bottom:.1rem">' + (labels[k] || k) + srcIco + '</div>'
          + '<div class="nc-suelo-val" style="font-size:.9rem;font-weight:700;color:#1A2A1A;font-family:\'DM Mono\',monospace">' + val + '</div>'
          + '</div>';
  });
  html += '</div>';
  html += window.ncRenderUltimaCosechaBanner();
  panel.innerHTML = html;

  // Mostrar aviso solo cuando P y K no provienen de laboratorio
  var tienePReal = sd.p && sd.p.valor != null && sd.p.fuente === 'laboratorio';
  var tieneKReal = sd.k && sd.k.valor != null && sd.k.fuente === 'laboratorio';
  var aviso = document.getElementById('nc-suelo-aviso-p');
  if (aviso) aviso.style.display = (!tienePReal || !tieneKReal) ? '' : 'none';
}

// ════════════════════════════════════════════════════════
// TAB A — PLAN DE FERTILIZACIÓN INTEGRADO
// ════════════════════════════════════════════════════════
window.ncPlanCalcular = async function() {
  var cultStr = ncCultStr();
  var cultKey = ncCultivoKey(cultStr);

  if (window._ncPlanResultados && window._ncPlanResultados.__cultivo &&
      window._ncPlanResultados.__cultivo !== cultKey) {
    window._ncPlanResultados = null;
    var _ncRend = document.getElementById('nc-rend-obj');
    if (_ncRend) _ncRend._touched = false;
  }

  var db = CULTIVO_DB[cultKey];
  if (!db) { alert('Cultivo no encontrado: ' + cultStr + '\nVerificá el cultivo seleccionado.'); return; }

  var rendObj = ncGf('nc-rend-obj') || ((db.rendR[0] + db.rendR[1]) / 2);
  var precioG = ncGf('nc-precio-grano') || db.precioRef || 220;
  var sup     = ncGf('nc-sup') || 100;
  var Pg_kg   = precioG / 1000;

  var fuentes = {
    N: ncGetFuenteActiva('N'),
    P: ncGetFuenteActiva('P'),
    S: ncGetFuenteActiva('S'),
    K: ncGetFuenteActiva('K'),
  };
  var precios = {};
  ['N', 'P', 'S', 'K'].forEach(function(n) {
    precios[n] = ncGf(fuentes[n].idPrecio) || fuentes[n].precioRef;
  });

  ncRestaurarSgDatos();
  await ncHidratarPKZ();
  if (!ncTieneDatos(window._sueloDatos) && ncTieneDatos(window._sgDatos) && typeof sueloFusionar === 'function') sueloFusionar();
  var sd         = window._sueloDatos || {};
  var sueloKg    = ncSueloAkg(sd);
  var mo         = sd.mo && sd.mo.valor != null ? sd.mo.valor : null;
  var moEff      = mo != null ? (sd.mo.fuente === 'laboratorio' ? mo : Math.min(mo, 4.5)) : null;
  var tienePLab  = !!(sueloKg.P && sueloKg.P.fuente === 'laboratorio');
  var tieneKLab  = !!(sueloKg.K && sueloKg.K.fuente === 'laboratorio');
  var fuenteP    = sueloKg.P ? (sueloKg.P.fuente || null) : (sd.p ? (sd.p.fuente || null) : null);
  var estrategia = window._ncEstrategia || 'productiva';
  var repCosecha = typeof window.ncGetReposicionUltimaCosecha === 'function' ? window.ncGetReposicionUltimaCosecha() : null;
  var creditoN_Antecesor = (!db.esFBN && repCosecha && repCosecha.creditoN_kgHa > 0) ? repCosecha.creditoN_kgHa : 0;

  // Orden agronómico real: P → S → N → K → Zn (para descontar aportes cruzados de N del MAP/Sulf. Amonio y S del SPS!)
  var nutOrder = ['P', 'S', 'N'];
  if (sueloKg.K) nutOrder.push('K');

  var resultados = {};
  var costoTotal = 0;
  var nAportadoCruzado = 0;
  var nCruzadoDetalle = [];
  var sAportadoPorP = 0;

  nutOrder.forEach(function(nut) {
    var fert = fuentes[nut];
    if (!fert) return;

    var disponible = sueloKg[nut] ? sueloKg[nut].valor : null;
    var fuenteDisp = sueloKg[nut] ? sueloKg[nut].fuente : null;
    var efic = NC_EFIC[nut];

    // Extracción real con el grano en kg nutriente ELEMENTAL / ha (consistente con reqBase y disponible)
    var extGrano = 0;
    if      (nut === 'N') extGrano = db.ext.N    ? db.ext.N.grano * rendObj : 0;
    else if (nut === 'P') extGrano = db.ext.P2O5 ? (db.ext.P2O5.grano / FACTOR_P_A_P2O5) * rendObj : 0;
    else if (nut === 'K') extGrano = db.ext.K2O  ? (db.ext.K2O.grano / FACTOR_K_A_K2O) * rendObj : 0;
    else if (nut === 'S') extGrano = db.ext.S    ? db.ext.S.grano * rendObj : 0;

    // Aportes naturales (mineralización calibrada + crédito biológico antecesor)
    var aporteNat = 0;
    if (nut === 'N') aporteNat = (moEff != null ? moEff * 20 : 40) + creditoN_Antecesor;
    if (nut === 'S') aporteNat = 8;

    // Requerimiento total del cultivo en kg nutriente ELEMENTAL / ha
    var reqBase = (db.req[nut] || 0) * rendObj;
    // Disponible efectivo incluye crédito biológico de antecesor en N y aportes cruzados previos
    var dispEfectivo = disponible != null ? disponible : null;
    if (nut === 'N' && dispEfectivo != null && creditoN_Antecesor > 0) dispEfectivo += creditoN_Antecesor;

    var deficit = dispEfectivo != null ? Math.max(0, reqBase - dispEfectivo) : reqBase;
    if (nut === 'S' && sAportadoPorP > 0) deficit = Math.max(0, deficit - sAportadoPorP);

    // Dosis óptima económica INTA (curvas cuadráticas en kg nutriente elemental/ha)
    var dosisCurva = null, bcOpt = null;
    if (nut !== 'K' && db.curvas && db.curvas[nut]) {
      var Pf_kg = precios[nut] / 1000 / fert.fraccion;
      var opt   = ncCalcOptima(db.curvas[nut], Pg_kg, Pf_kg);
      dosisCurva = Math.round(opt.Xopt);
      bcOpt      = opt.bc;
    }

    var dosisRec = 0, suploExtra = null, campRecupera = null, notaCruzada = '';

    if (estrategia === 'productiva') {
      if (nut === 'K') {
        dosisRec = deficit;
      } else if (dosisCurva !== null) {
        if (db.esFBN && nut === 'N') {
          dosisRec = Math.min(deficit * 0.4, dosisCurva * 0.4, 20);
        } else if (nut === 'P') {
          // Si P de suelo está por debajo del umbral crítico (~20 ppm ≈ 50 kg/ha), ponderar déficit + curva óptima
          var pPpm = sd.p && sd.p.valor != null ? sd.p.valor : null;
          if (!tienePLab && pPpm == null) {
            dosisRec = dosisCurva;
          } else if (pPpm != null && pPpm >= 25) {
            dosisRec = Math.min(dosisCurva * 0.5, extGrano * 0.6); // solo arrancador en suelos ricos
          } else {
            var pondP = tienePLab ? 0.5 : 0.35;
            dosisRec = Math.max(extGrano * 0.5, pondP * deficit + (1 - pondP) * dosisCurva);
          }
        } else if (nut === 'S') {
          // Respetar rentabilidad: nunca recomendar dosis masiva si B/C < 1.0
          if (dosisCurva === 0 && (bcOpt == null || bcOpt < 1.0)) {
            dosisRec = deficit > 10 ? Math.min(12, Math.round(deficit * 0.5)) : 0;
          } else {
            dosisRec = Math.min(Math.max(dosisCurva, Math.min(deficit, 18)), 25);
          }
          if (sAportadoPorP > 0) {
            dosisRec = Math.max(0, dosisRec - sAportadoPorP);
            notaCruzada = 'Descontados −' + sAportadoPorP + ' kg S/ha aportados por ' + fuentes.P.nombre;
          }
        } else {
          // N en gramíneas/oleaginosas no FBN
          var pondN = dispEfectivo != null ? 0.55 : 0.35;
          dosisRec = pondN * deficit + (1 - pondN) * dosisCurva;
          dosisRec = Math.max(deficit * 0.75, Math.min(dosisCurva * 1.25, dosisRec));
        }
      } else {
        dosisRec = deficit;
      }
    } else if (estrategia === 'equilibrada') {
      if (db.esFBN && nut === 'N') {
        dosisRec = Math.min(15, deficit * 0.3);
      } else if (nut === 'P') {
        var pisoP_elem = (window._ncReposicionCosechaActiva && repCosecha && repCosecha.P_kgHa > 0)
          ? Math.max(extGrano, repCosecha.P_kgHa)
          : extGrano;
        dosisRec = Math.max(deficit, pisoP_elem);
      } else if (nut === 'K') {
        dosisRec = Math.max(deficit, extGrano);
      } else if (nut === 'S') {
        dosisRec = Math.max(0, extGrano / efic - sAportadoPorP);
        if (sAportadoPorP > 0) notaCruzada = 'Descontados −' + sAportadoPorP + ' kg S/ha aportados por ' + fuentes.P.nombre;
      } else {
        // N reposición ajustada por eficiencia y crédito antecesor
        var neceso = Math.max(0, reqBase - (dispEfectivo != null ? dispEfectivo : aporteNat));
        dosisRec = Math.max(extGrano, neceso);
      }
    } else if (estrategia === 'regenerativa') {
      var factorRegen = 1.25;
      if (moEff != null) {
        if      (moEff < 1.8) factorRegen = 1.45;
        else if (moEff < 2.8) factorRegen = 1.30;
        else if (moEff < 3.8) factorRegen = 1.18;
        else                  factorRegen = 1.10;
      }
      var baseEquil;
      if (db.esFBN && nut === 'N') {
        baseEquil = Math.min(15, deficit * 0.3);
      } else if (nut === 'P') {
        baseEquil = Math.max(deficit, extGrano);
      } else if (nut === 'K') {
        baseEquil = Math.max(deficit, extGrano);
      } else if (nut === 'S') {
        baseEquil = Math.max(0, extGrano / efic - sAportadoPorP);
      } else {
        baseEquil = Math.max(extGrano, Math.max(0, reqBase - (dispEfectivo != null ? dispEfectivo : aporteNat)));
      }
      suploExtra = Math.round(baseEquil * (factorRegen - 1));
      dosisRec   = baseEquil + suploExtra;
      if (disponible != null && NC_NIVEL_OBJ[nut]) {
        var sueloDef = Math.max(0, NC_NIVEL_OBJ[nut] - disponible);
        if (sueloDef > 0 && suploExtra > 0) {
          var deposAnual = (nut === 'P' || nut === 'K') ? suploExtra : Math.round(suploExtra * (1 - efic));
          if (deposAnual > 0) {
            campRecupera = Math.ceil(sueloDef / deposAnual);
            if (campRecupera > 25) campRecupera = null;
          }
        }
      }
    }

    // Descontar en N el aporte cruzado de MAP/DAP/Sulfato de Amonio
    if (nut === 'N' && nAportadoCruzado > 0 && dosisRec > 0) {
      dosisRec = Math.max(0, dosisRec - nAportadoCruzado);
      notaCruzada = 'Descontados −' + nAportadoCruzado + ' kg N/ha aportados por ' + nCruzadoDetalle.join(' + ');
    }

    dosisRec = Math.max(0, Math.round(dosisRec || 0));
    var kgFert = dosisRec > 0 ? Math.round(dosisRec / fert.fraccion) : 0;
    var costo  = (kgFert / 1000) * precios[nut];
    costoTotal += costo;

    // Registrar aportes cruzados reales hacia los nutrientes siguientes
    if (nut === 'P' && kgFert > 0) {
      if (fert.fracN > 0) {
        var nP = Math.round(kgFert * fert.fracN);
        if (nP > 0) { nAportadoCruzado += nP; nCruzadoDetalle.push(fert.nombre.split(' ')[0] + ' (' + nP + ' kg N)'); }
      }
      if (fert.fracS > 0) sAportadoPorP += Math.round(kgFert * fert.fracS);
    }
    if (nut === 'S' && kgFert > 0 && fert.fracN > 0) {
      var nS = Math.round(kgFert * fert.fracN);
      if (nS > 0) { nAportadoCruzado += nS; nCruzadoDetalle.push(fert.nombre.split(' ')[0] + ' (' + nS + ' kg N)'); }
    }

    resultados[nut] = {
      disponible: dispEfectivo != null ? Math.round(dispEfectivo) : null,
      fuenteDisp: fuenteDisp,
      reqBase: Math.round(reqBase),
      extGrano: Math.round(extGrano),
      aporteNat: Math.round(aporteNat),
      deficit: Math.round(deficit),
      dosisCurva: dosisCurva,
      bcOpt: bcOpt,
      dosisRec: dosisRec,
      dosisP2O5: nut === 'P' ? Math.round(dosisRec * FACTOR_P_A_P2O5) : null,
      kgFert: kgFert,
      unidadProd: 'kg/ha',
      costo: costo,
      fertNombre: fert.nombre,
      notaCruzada: notaCruzada,
      suploExtra: suploExtra,
      campRecupera: campRecupera,
    };
  });

  // Evaluación automática de Zinc (Zn DTPA umbral crítico <= 1.2 ppm en Maíz / Trigo / Soja / Sorgo / Cebada)
  var znVal = sd.zn && sd.zn.valor != null ? parseFloat(sd.zn.valor) : null;
  if (znVal != null && isFinite(znVal) && znVal <= 1.2 && ['Maiz','Trigo','Soja','Sorgo','Cebada'].indexOf(cultKey) >= 0) {
    var esCritZn = znVal <= 1.0;
    var dosisZnProd = esCritZn ? 2.0 : 1.2; // L/ha de Quelato / Óxido Zn líquido (o mezcla arrancador)
    var costoZn = esCritZn ? 14 : 9;
    costoTotal += costoZn;
    resultados.Zn = {
      disponible: znVal,
      fuenteDisp: sd.zn.fuente || 'estimado',
      reqBase: 1.2,
      extGrano: 0.4,
      aporteNat: 0,
      deficit: +(Math.max(0, 1.2 - znVal)).toFixed(2),
      dosisCurva: null,
      bcOpt: cultKey === 'Maiz' ? 4.2 : 2.6,
      dosisRec: esCritZn ? 0.8 : 0.5,
      kgFert: dosisZnProd,
      unidadProd: 'L/ha',
      costo: costoZn,
      fertNombre: 'Zinc Quelatado / Óxido (foliar o semilla)',
      notaCruzada: 'Umbral crítico DTPA ≤ 1.0–1.2 ppm en ' + cultStr + ' (respuesta esperada 5–8% en Maíz)',
    };
  }

  // Reordenar claves para mostrar N, P, S, K, Zn prolijamente
  var ordenado = {};
  ['N', 'P', 'S', 'K', 'Zn'].forEach(function(k) { if (resultados[k]) ordenado[k] = resultados[k]; });
  ordenado.__cultivo = cultKey;
  window._ncPlanResultados = ordenado;

  ncRenderPlan(ordenado, {
    cultStr: cultStr, cultKey: cultKey, rendObj: rendObj, precioG: precioG, sup: sup,
    costoTotal: costoTotal, esFBN: db.esFBN, tienePLab: tienePLab, tieneKLab: tieneKLab,
    fuenteP: fuenteP, estrategia: estrategia, repCosecha: repCosecha,
    creditoN_Antecesor: creditoN_Antecesor, reposicionActiva: !!window._ncReposicionCosechaActiva,
    moCruda: mo, moCalibrada: mo != null && sd.mo && sd.mo.fuente !== 'laboratorio' && mo > 4.5
  });
};

function ncFmtTotalProd(dosisHa, sup, unidad) {
  var total = dosisHa * sup;
  if (unidad === 'L/ha') return Math.round(total).toLocaleString('es-AR') + ' L';
  if (total < 1000) return Math.round(total).toLocaleString('es-AR') + ' kg (' + (total / 1000).toFixed(2) + ' t)';
  return (total / 1000).toFixed(1) + ' t (' + Math.round(total).toLocaleString('es-AR') + ' kg)';
}

function ncFmtCostoCampania(costoHa, sup) {
  var tot = Math.round(costoHa * sup);
  if (tot < 10000) return 'USD ' + tot.toLocaleString('es-AR');
  return 'USD ' + (tot / 1000).toFixed(1) + 'k';
}

// ── RENDER PLAN ──────────────────────────────────────────
function ncRenderPlan(res, ctx) {
  var surcoEval = null;
  try {
    if (window.AM && window.AM.surcoGuardrails) {
      surcoEval = window.AM.surcoGuardrails.evaluateNutritionPlan({ resultados: res }, { modulo: 'nutricion' });
    }
  } catch(_) {}
  try {
    var lotePlan = ncLoteActivo();
    if (lotePlan) {
      lotePlan.data = lotePlan.data || {};
      lotePlan.data.nutricionPlan = {
        ts: Date.now(),
        cultivo: ctx.cultStr,
        rendimiento: ctx.rendObj,
        superficie: ctx.sup,
        costoTotal: ctx.costoTotal,
        resultados: res,
        surcoGuardrails: surcoEval
      };
      if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    }
  } catch(_) {}

  var ph  = document.getElementById('nc-plan-placeholder');
  var out = document.getElementById('nc-plan-resultado');
  if (!out) return;
  if (ph) ph.style.display = 'none';
  out.style.display = '';

  var nutColor = { N:'#7EE09B', P:'#E8C56E', S:'#F2C96B', K:'#7ABAEE', Zn:'#C39DF5' };
  var nutEmoji = { N:'🌿', P:'⚗️', S:'🟡', K:'🧲', Zn:'⚡' };
  var estrInfo = {
    productiva:   { ico: '🎯', lbl: 'PRODUCTIVA',   color: '#E8B84B' },
    equilibrada:  { ico: '⚖️', lbl: 'EQUILIBRADA',  color: '#7ABAEE' },
    regenerativa: { ico: '🌱', lbl: 'REGENERATIVA', color: '#6DBF82' },
  };
  var ei = estrInfo[ctx.estrategia] || estrInfo.productiva;

  // Encabezado ejecutivo con totales precisos (sin redondear a USD 2k en lotes chicos)
  var html = '<div style="background:linear-gradient(135deg,#0E2016,#1A3A25);border-radius:14px;padding:1.1rem 1.4rem;margin-bottom:1rem;border:1px solid rgba(109,191,130,.28)">';
  html += '<div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-bottom:.7rem">';
  html += '<div style="font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:rgba(237,224,196,.82)">';
  html += '📋 PLAN · ' + ctx.cultStr.toUpperCase() + ' · ' + ctx.rendObj + ' t/ha · USD ' + Math.round(ctx.precioG) + '/t grano</div>';
  html += '<span style="font-size:.64rem;font-weight:700;padding:.15rem .55rem;border-radius:20px;background:rgba(255,255,255,.1);color:' + ei.color + ';letter-spacing:.06em">' + ei.ico + ' ' + ei.lbl + '</span>';
  html += '</div>';
  html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.65rem">';
  html += '<div style="text-align:center;background:rgba(255,255,255,.08);padding:.72rem;border-radius:10px"><div style="font-size:1.35rem;font-weight:800;color:#7EE09B;font-family:\'DM Mono\',monospace">USD ' + Math.round(ctx.costoTotal) + '/ha</div><div style="font-size:.62rem;color:rgba(237,224,196,.68);text-transform:uppercase;margin-top:.15rem">Costo total fertilización</div></div>';
  html += '<div style="text-align:center;background:rgba(255,255,255,.08);padding:.72rem;border-radius:10px"><div style="font-size:1.35rem;font-weight:800;color:#E8C56E;font-family:\'DM Mono\',monospace">' + ncFmtCostoCampania(ctx.costoTotal, ctx.sup) + '</div><div style="font-size:.62rem;color:rgba(237,224,196,.68);text-transform:uppercase;margin-top:.15rem">Inversión lote (' + ctx.sup + ' ha)</div></div>';
  var eqGranoKg = ctx.precioG > 0 ? Math.round((ctx.costoTotal / ctx.precioG) * 1000) : 0;
  html += '<div style="text-align:center;background:rgba(255,255,255,.08);padding:.72rem;border-radius:10px"><div style="font-size:1.35rem;font-weight:800;color:#9ED0F8;font-family:\'DM Mono\',monospace">' + eqGranoKg + ' kg/ha</div><div style="font-size:.62rem;color:rgba(237,224,196,.68);text-transform:uppercase;margin-top:.15rem">Equivalente en grano</div></div>';
  html += '</div></div>';

  if (ctx.repCosecha && (ctx.reposicionActiva || ctx.creditoN_Antecesor > 0)) {
    var _repPartes = [];
    if (ctx.reposicionActiva && ctx.repCosecha.P2O5_kgHa > 0) _repPartes.push('reposición mínima de P <strong>' + ctx.repCosecha.P_kgHa + ' kg P/ha (' + ctx.repCosecha.P2O5_kgHa + ' kg P₂O₅)</strong> según cosecha de ' + ctx.repCosecha.cultivo);
    if (ctx.creditoN_Antecesor > 0) _repPartes.push('crédito biológico de <strong>+' + ctx.creditoN_Antecesor + ' kg N/ha</strong> por antecesor ' + ctx.repCosecha.cultivo);
    html += '<div class="alert info" style="margin-bottom:.75rem"><span class="ai">🏁</span><div class="ac"><strong>Integración con última cosecha:</strong> Se incorporó ' + _repPartes.join(' y ') + '.</div></div>';
  }
  if (ctx.moCalibrada) {
    html += '<div class="alert info" style="margin-bottom:.75rem"><span class="ai">🧪</span><div class="ac"><strong>Calibración MO SoilGrids:</strong> El satélite estima MO ' + ctx.moCruda.toFixed(1) + '% en superficie (0–5 cm); se acotó a 4.5% (90 kg N/ha) para no subestimar la necesidad de N en 0–20 cm.</div></div>';
  }
  if (ctx.esFBN) {
    html += '<div class="alert info" style="margin-bottom:.75rem"><span class="ai">💡</span><div class="ac"><strong>Soja — Fijación Biológica de N (FBN):</strong> Con buena inoculación de <em>Bradyrhizobium</em> cubre ~70–80% del N; la dosis indicada es solo arranque si corresponde.</div></div>';
  }

  // Plan Operativo de Momento y Forma de Aplicación (ENSO-aware)
  var pasoSiembra = [];
  var pasoRef = [];
  if (res.P && res.P.kgFert > 0) pasoSiembra.push('<strong>' + res.P.fertNombre + ':</strong> ' + res.P.kgFert + ' kg/ha');
  if (res.S && res.S.kgFert > 0) pasoSiembra.push('<strong>' + res.S.fertNombre + ':</strong> ' + res.S.kgFert + ' kg/ha');
  if (res.K && res.K.kgFert > 0) pasoSiembra.push('<strong>' + res.K.fertNombre + ':</strong> ' + res.K.kgFert + ' kg/ha');
  if (res.Zn && res.Zn.kgFert > 0) pasoSiembra.push('<strong>Zinc:</strong> ' + res.Zn.kgFert + ' L/ha (tratamiento semilla o foliar V3–V4)');
  if (res.N && res.N.kgFert > 0) pasoRef.push('<strong>' + res.N.fertNombre + ':</strong> ' + res.N.kgFert + ' kg/ha');

  if (pasoSiembra.length || pasoRef.length) {
    var ensoOut = typeof window.amEnsoGetOutlookCampania === 'function' ? window.amEnsoGetOutlookCampania(ctx.cultStr, '') : null;
    var tipEnsoN = (ensoOut && ensoOut.fase === 'nino')
      ? '🌧️ En escenario <strong>El Niño</strong> conviene fraccionar el N (o aplicarlo en V5–V6) para minimizar pérdidas por lavado.'
      : (ensoOut && ensoOut.fase === 'nina')
        ? '☀️ En escenario <strong>La Niña</strong> asegurar incorporación temprana de N antes de lluvias previstas para evitar volatilización.'
        : 'Aplicar incorporado o pre-lluvia (10–20 mm) para maximizar eficiencia de uso de N.';
    var momentoN = ctx.cultKey === 'Trigo' || ctx.cultKey === 'Cebada' ? 'Macollaje (Z2.2–Z3.0)' : 'Refertilización V4–V6';
    html += '<div class="nc-momentos-grid">';
    html += '<div class="nc-momento-card"><div class="nc-momento-step">1️⃣ A la siembra · Banda lateral (5 cm al costado)</div>'
      + '<div style="font-size:.78rem;color:#F4EFE4;line-height:1.5">' + (pasoSiembra.length ? pasoSiembra.join('<br>') : 'Sin fertilización de arranque requerida.') + '</div></div>';
    html += '<div class="nc-momento-card"><div class="nc-momento-step">2️⃣ ' + momentoN + ' · Voleo / Incorporado</div>'
      + '<div style="font-size:.78rem;color:#F4EFE4;line-height:1.5">' + (pasoRef.length ? pasoRef.join('<br>') + '<div style="font-size:.71rem;color:rgba(237,224,196,.68);margin-top:.35rem">' + tipEnsoN + '</div>' : 'Sin refertilización nitrogenada requerida.') + '</div></div>';
    html += '</div>';
  }

  // Un solo aviso compacto de seguridad en siembra (reemplaza los 9 carteles amarillos repetitivos!)
  if (surcoEval && surcoEval.alerts && surcoEval.alerts.length && window.AM && window.AM.surcoGuardrails) {
    html += window.AM.surcoGuardrails.renderAlerts(surcoEval.alerts, { compact: true, summaryMode: true });
  }

  // Tarjetas por nutriente (N, P, S, K, Zn)
  html += '<div style="display:flex;flex-direction:column;gap:.7rem">';
  ['N', 'P', 'S', 'K', 'Zn'].forEach(function(nut) {
    if (!res[nut]) return;
    var r = res[nut];
    var color = nutColor[nut] || '#E8C56E';
    var emoji = nutEmoji[nut] || '🔹';
    var rentable = r.bcOpt != null && r.bcOpt >= 1.2;
    var bc = r.bcOpt != null ? r.bcOpt.toFixed(1) + ':1' : '—';
    var uProd = r.unidadProd || 'kg/ha';
    var fuenteBadge = r.fuenteDisp === 'laboratorio' ? ' 🔬' : (r.fuenteDisp ? ' 🌍' : '');

    html += '<div class="nc-nut-card" style="background:#fff;border-radius:12px;padding:.92rem 1.05rem;border:1.5px solid rgba(109,191,130,.28)">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap;margin-bottom:.65rem">';
    html += '<div style="font-weight:800;font-size:.93rem;color:' + color + '">' + emoji + ' ' + nut + ' — ' + r.fertNombre + '</div>';
    if (r.dosisRec === 0 && r.kgFert === 0) {
      html += '<span style="font-size:.7rem;font-weight:700;background:rgba(74,140,92,.18);color:#8EE8A8;padding:.18rem .58rem;border-radius:20px">✅ Sin déficit</span>';
    } else if (r.bcOpt != null) {
      html += '<span style="font-size:.7rem;font-weight:700;background:' + (rentable ? 'rgba(74,140,92,.2)' : 'rgba(212,82,42,.2)') + ';color:' + (rentable ? '#8EE8A8' : '#F6A08C') + ';padding:.18rem .58rem;border-radius:20px">' + (rentable ? '✅ Rentable' : '⚠️ Margen ajustado') + '</span>';
    }
    html += '</div>';

    var recValTxt = nut === 'P'
      ? (r.dosisRec + ' kg P (' + r.dosisP2O5 + ' P₂O₅)')
      : nut === 'Zn'
        ? (r.dosisRec + ' kg Zn/ha')
        : (r.dosisRec + ' kg/ha');

    var kpis = nut === 'Zn'
      ? [
          { lbl:'Zn suelo DTPA', val: r.disponible + ' ppm' + fuenteBadge, clr:'#F5D27E' },
          { lbl:'Umbral crítico', val: '1.0–1.2 ppm' },
          { lbl:'Recomendación', val: recValTxt, clr: color, bold: true },
          { lbl:'Producto', val: r.kgFert + ' ' + uProd, bold: true },
          { lbl:'Relación B/C est.', val: bc, clr:'#8EE8A8' },
          { lbl:'Costo estimado', val: 'USD ' + Math.round(r.costo) + '/ha' }
        ]
      : [
          { lbl:'Disponible suelo', val: r.disponible != null ? r.disponible + ' kg/ha' + fuenteBadge : '—' },
          { lbl: ctx.estrategia === 'productiva' ? 'Requerimiento' : 'Extracción grano', val: (ctx.estrategia === 'productiva' ? r.reqBase : r.extGrano) + ' kg/ha' },
          { lbl:'Déficit real', val: r.deficit + ' kg/ha', clr: r.deficit > 0 ? '#F58B7A' : '#8EE8A8' },
          { lbl:'Óptima INTA', val: r.dosisCurva != null ? r.dosisCurva + ' kg/ha' : '—' },
          { lbl:'Recomendación', val: recValTxt, clr: color, bold: true },
          { lbl:'Producto', val: r.kgFert + ' ' + uProd, bold: true },
          { lbl:'Relación B/C', val: bc, clr: r.bcOpt != null && r.bcOpt >= 1.2 ? '#8EE8A8' : r.bcOpt != null && r.bcOpt < 1 ? '#F58B7A' : '#E8C56E' },
          { lbl:'Costo', val: 'USD ' + Math.round(r.costo) + '/ha' }
        ];

    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:.42rem;margin-bottom:.5rem">';
    kpis.forEach(function(kpi) {
      html += '<div class="nc-kpi-cell" style="background:#f9f7f2;border-radius:8px;padding:.45rem .6rem;border:1px solid rgba(74,46,26,.09)">';
      html += '<div class="nc-kpi-lbl" style="font-size:.61rem;text-transform:uppercase;letter-spacing:.04em;color:rgba(74,46,26,.52);margin-bottom:.12rem">' + kpi.lbl + '</div>';
      html += '<div class="nc-kpi-val" style="font-size:.84rem;font-weight:' + (kpi.bold ? '800' : '600') + ';color:' + (kpi.clr || '#F4EFE4') + ';font-family:\'DM Mono\',monospace">' + kpi.val + '</div>';
      html += '</div>';
    });
    html += '</div>';

    if (r.notaCruzada) {
      html += '<div style="font-size:.71rem;color:#9CF2B5;padding:.34rem .6rem;background:rgba(42,122,74,.14);border:1px solid rgba(109,191,130,.3);border-radius:7px;margin-bottom:.42rem">✓ ' + r.notaCruzada + '</div>';
    }
    if (ctx.estrategia === 'regenerativa' && r.suploExtra != null) {
      var recupTxt = r.campRecupera
        ? 'Con este excedente el suelo alcanza el nivel objetivo en ≈ <strong>' + r.campRecupera + ' campañas</strong>'
        : 'El suelo ya está próximo al nivel objetivo';
      html += '<div style="font-size:.7rem;color:#9CF2B5;padding:.34rem .6rem;background:rgba(42,122,74,.12);border:1px solid rgba(109,191,130,.25);border-radius:7px;margin-bottom:.42rem">🌱 ' + recupTxt + '</div>';
    }
    if (r.kgFert > 0 && ctx.sup > 0) {
      html += '<div class="nc-nut-foot" style="font-size:.73rem;color:rgba(237,224,196,.72);border-top:1px solid rgba(237,224,196,.1);padding-top:.4rem">';
      html += 'Lote (' + ctx.sup + ' ha): <strong>' + ncFmtTotalProd(r.kgFert, ctx.sup, uProd) + '</strong> de ' + r.fertNombre.split(' ')[0] + ' · <strong>USD ' + Math.round(r.costo * ctx.sup).toLocaleString('es-AR') + '</strong>';
      html += '</div>';
    }
    html += '</div>';
  });
  html += '</div>';

  out.innerHTML = html;
  if (typeof out.scrollIntoView === 'function') { try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch(_) {} }
  ncRenderResolucionNutricion();
  if (typeof window.ncBalanceCalcular === 'function') window.ncBalanceCalcular({ scroll: false });
}

// ════════════════════════════════════════════════════════
// BALANCE POST-COSECHA (integrado en panel único)
// ════════════════════════════════════════════════════════
window.ncBalanceCalcular = function(opts) {
  opts = opts || {};
  var cultStr  = ncCultStr();
  var cultKey  = ncCultivoKey(cultStr);
  var db       = CULTIVO_DB[cultKey];
  if (!db) return;

  var rend     = parseFloat(ncGv('nc-rend-obj')) || 4.5;
  var sup      = parseFloat(ncGv('nc-sup'))       || 100;
  var rastrojo = ncGv('nc-bn-rastrojo') || 'campo';

  var pr   = window._ncPlanResultados || {};
  var fN = ncGetFuenteActiva('N');
  var fP = ncGetFuenteActiva('P');
  var fS = ncGetFuenteActiva('S');
  var fK = ncGetFuenteActiva('K');
  var fertN = pr.N ? (pr.N.kgFert || 0) : 0;
  var fertP = pr.P ? (pr.P.kgFert || 0) : 0;
  var fertS = pr.S ? (pr.S.kgFert || 0) : 0;
  var fertK = pr.K ? (pr.K.kgFert || 0) : 0;

  var infoEl = document.getElementById('nc-balance-plan-info');
  if (infoEl) {
    var partes = ['📐 Rend. objetivo: <strong>' + rend + ' t/ha</strong>'];
    if (fertN > 0) partes.push('🌿 ' + fN.nombre.split(' ')[0] + ': <strong>' + Math.round(fertN) + ' kg/ha</strong>');
    if (fertP > 0) partes.push('⚗️ ' + fP.nombre.split(' ')[0] + ': <strong>' + Math.round(fertP) + ' kg/ha</strong>');
    if (fertS > 0) partes.push('🟡 ' + fS.nombre.split(' ')[0] + ': <strong>' + Math.round(fertS) + ' kg/ha</strong>');
    if (fertK > 0) partes.push('🧲 ' + fK.nombre.split(' ')[0] + ': <strong>' + Math.round(fertK) + ' kg/ha</strong>');
    infoEl.innerHTML = 'Datos del plan: ' + partes.join(' · ');
    infoEl.style.display = partes.length ? '' : 'none';
  }

  var sd = window._sueloDatos || {};
  var mo = null;
  if      (sd.mo && sd.mo.valor != null) mo = sd.mo.fuente === 'laboratorio' ? sd.mo.valor : Math.min(sd.mo.valor, 4.5);
  else if (window._sgDatos && window._sgDatos.soc) mo = Math.min(window._sgDatos.soc * 1.724 / 10, 4.5);

  var repCos = typeof window.ncGetReposicionUltimaCosecha === 'function' ? window.ncGetReposicionUltimaCosecha() : null;
  var credN = (!db.esFBN && repCos && repCos.creditoN_kgHa > 0) ? repCos.creditoN_kgHa : 0;

  var rastrojoQueda = rastrojo === 'campo';
  var ext = db.ext;
  var balance = {};
  var nutList = ['N', 'P2O5', 'K2O', 'S'];

  nutList.forEach(function(nut) {
    var datos = ext[nut];
    if (!datos) return;
    var extrGrano    = datos.grano * rend;
    var extrRastrojo = rastrojoQueda ? 0 : datos.rastrojo * rend;
    var extrTotal    = extrGrano + extrRastrojo;
    var aporteFert   = 0;
    if (nut === 'N')    aporteFert = (fertN * (fN.fracN || fN.fraccion) + fertP * (fP.fracN || 0) + fertS * (fS.fracN || 0)) * 0.65;
    if (nut === 'P2O5') aporteFert = fertP * (fP.fracP2O5 || 0.52);
    if (nut === 'K2O')  aporteFert = fertK * (fK.fracK2O || 0.60);
    if (nut === 'S')    aporteFert = (fertS * (fS.fracS || fS.fraccion) + fertP * (fP.fracS || 0) + fertN * (fN.fracS || 0)) * 0.70;
    var aporteNat    = 0;
    if (nut === 'N') aporteNat = db.esFBN ? extrGrano * 0.70 : ((mo ? mo * 20 : 40) + credN);
    if (nut === 'S') aporteNat = 8;
    var balNeto = aporteFert + aporteNat - extrTotal;

    balance[nut] = {
      extrGrano:    Math.round(extrGrano),
      extrRastrojo: Math.round(extrRastrojo),
      extrTotal:    Math.round(extrTotal),
      aporteFert:   Math.round(aporteFert),
      aporteNat:    Math.round(aporteNat),
      balNeto:      Math.round(balNeto),
      balLote:      Math.round(balNeto * sup),
    };
  });

  // Recomendaciones usando las fuentes activas elegidas y sus precios actuales
  var recs = [];
  var BN_F = {
    N:    { nombre: fN.nombre, riq: fN.fracN || fN.fraccion, precioRef: ncGf(fN.idPrecio) || fN.precioRef },
    P2O5: { nombre: fP.nombre, riq: fP.fracP2O5 || 0.52,     precioRef: ncGf(fP.idPrecio) || fP.precioRef },
    K2O:  { nombre: fK.nombre, riq: fK.fracK2O || 0.60,      precioRef: ncGf(fK.idPrecio) || fK.precioRef },
    S:    { nombre: fS.nombre, riq: fS.fracS || fS.fraccion, precioRef: ncGf(fS.idPrecio) || fS.precioRef },
  };
  function pushRec(nut, urgencia, titulo, texto, defVal, fert) {
    var rec = { nut:nut, urgencia:urgencia, titulo:titulo, texto:texto, dosis:Math.round(defVal || 0) };
    if (fert && defVal > 0 && fert.riq > 0) {
      rec.cant    = Math.round(defVal / fert.riq);
      rec.costo   = Math.round(rec.cant * fert.precioRef / 1000);
      rec.fertNom = fert.nombre;
    }
    recs.push(rec);
  }

  var defN = balance.N ? -balance.N.balNeto : 0;
  if      (defN > 60)                         pushRec('N','alta', 'Déficit de Nitrógeno significativo', 'Extracción: ' + (balance.N ? balance.N.extrTotal : '?') + ' kg N/ha. Para la próxima campaña: ' + Math.round(defN * 0.8) + '–' + Math.round(defN * 1.2) + ' kg N/ha.', defN, BN_F.N);
  else if (defN > 20)                         pushRec('N','media','Nitrógeno levemente negativo',        'Déficit moderado de ' + Math.round(defN) + ' kg N/ha. Monitorear MO a mediano plazo.', defN, BN_F.N);
  else if (balance.N && balance.N.balNeto > 0) pushRec('N','ok',   'Balance N positivo',                 'Superávit de +' + balance.N.balNeto + ' kg N/ha en el balance de campaña.', 0, null);

  var defP = balance.P2O5 ? -balance.P2O5.balNeto : 0;
  if      (defP > 15)                                  pushRec('P','alta','Déficit de Fósforo — reposición necesaria','Extracción: ' + (balance.P2O5 ? balance.P2O5.extrTotal : '?') + ' kg P₂O₅/ha. Para la próxima: ' + Math.round(defP * 0.9) + '–' + Math.round(defP * 1.1) + ' kg P₂O₅/ha.', defP, BN_F.P2O5);
  else if (balance.P2O5 && balance.P2O5.balNeto >= 0)  pushRec('P','ok', 'Fósforo repuesto correctamente',           'La fertilización compensó la extracción de P₂O₅. Continuar con mantenimiento.', 0, null);

  var defS = balance.S ? -balance.S.balNeto : 0;
  if (defS > 5) pushRec('S','media','Déficit de Azufre','Déficit de ' + Math.round(defS) + ' kg S/ha en el balance. Considerar fuente azufrada en la próxima campaña.', defS, BN_F.S);

  if (cultStr === 'Girasol' && balance.K2O && -balance.K2O.balNeto > 50) {
    pushRec('K','alta','Girasol: alta extracción de Potasio','Extracción total: ' + balance.K2O.extrTotal + ' kg K₂O/ha. En suelos con K < 150 ppm, considerar reposición.', -balance.K2O.balNeto, BN_F.K2O);
  }
  if (mo !== null && mo < 2.5 && balance.N && balance.N.balNeto < 0) {
    pushRec('MO','media','MO baja + déficit N: ciclo negativo','MO ' + mo.toFixed(1) + '% y balance N negativo. Priorizar retención de rastrojo y cultivos de cobertura.', 0, null);
  }

  ncRenderBalance(balance, recs, { cultStr: cultStr, rend: rend, sup: sup, rastrojoQueda: rastrojoQueda, mo: mo, scroll: opts.scroll !== false });
};

// ── RENDER BALANCE ───────────────────────────────────────
function ncRenderBalance(balance, recs, ctx) {
  var ph  = document.getElementById('nc-balance-placeholder');
  var out = document.getElementById('nc-balance-resultado');
  if (!out) return;
  if (ph) { ph.classList.add('hidden'); }
  out.classList.remove('hidden');

  var nutLabels = { N:'Nitrógeno (N)', P2O5:'Fósforo (P₂O₅)', K2O:'Potasio (K₂O)', S:'Azufre (S)' };
  var nutColors = { N:'#6DBF82', P2O5:'#E8B84B', K2O:'#7ABAEE', S:'#C8A255' };

  var html = '<div style="background:linear-gradient(135deg,#0E2016,#1A3A25);border-radius:16px;padding:1.2rem 1.4rem;margin-bottom:1.2rem;border:1px solid rgba(109,191,130,.2)">';
  html += '<div style="font-size:.65rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:rgba(237,224,196,.8);margin-bottom:.8rem">⚖️ BALANCE POST-COSECHA — ' + ctx.cultStr.toUpperCase() + ' · ' + ctx.rend + ' t/ha · ' + ctx.sup + ' ha · Rastrojo: ' + (ctx.rastrojoQueda ? 'en campo' : 'extraído') + '</div>';
  html += '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse">';
  html += '<thead><tr>';
  ['Nutriente','Extr. grano','Extr. rastrojo','Aporte ferti.','Aporte natural','Balance neto','Balance lote'].forEach(function(th) {
    html += '<th style="padding:.45rem .6rem;font-size:.62rem;text-transform:uppercase;letter-spacing:.06em;color:rgba(237,224,196,.65);text-align:center;white-space:nowrap">' + th + '</th>';
  });
  html += '</tr></thead><tbody>';

  Object.keys(balance).forEach(function(nut) {
    var b    = balance[nut];
    var clr  = nutColors[nut] || '#fff';
    var bClr = b.balNeto >= 0 ? '#6DBF82' : b.balNeto > -30 ? '#E8B84B' : '#D4522A';
    var td   = function(v, c, fam) {
      return '<td style="padding:.52rem .6rem;text-align:center;font-family:' + (fam || '\'DM Mono\',monospace') + ';font-size:.82rem;color:' + (c || 'rgba(237,224,196,.88)') + '">' + v + '</td>';
    };
    html += '<tr style="border-bottom:1px solid rgba(237,224,196,.06)">';
    html += '<td style="padding:.52rem .7rem;font-weight:600;color:' + clr + ';white-space:nowrap;font-size:.8rem">' + (nutLabels[nut]||nut) + '</td>';
    html += td('-' + b.extrGrano + ' kg/ha');
    html += td('-' + b.extrRastrojo + ' kg/ha', 'rgba(237,224,196,.62)');
    html += td('+' + b.aporteFert + ' kg/ha', '#6DBF82');
    html += td('+' + b.aporteNat + ' kg/ha', 'rgba(237,224,196,.62)');
    html += td((b.balNeto >= 0 ? '+' : '') + b.balNeto + ' kg/ha', bClr);
    html += td((b.balLote >= 0 ? '+' : '') + b.balLote + ' kg', 'rgba(237,224,196,.58)');
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  html += '<div style="font-size:.67rem;color:rgba(237,224,196,.55);margin-top:.5rem">Rastrojo ' + (ctx.rastrojoQueda ? 'retenido — nutrientes reciclados gradualmente' : 'extraído — extracción total incluida') + '</div>';
  html += '</div>';

  html += '<div style="font-size:.7rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#C8A255;margin-bottom:.6rem">💊 Recomendaciones próxima campaña</div>';
  if (recs.length === 0) {
    html += '<div class="alert ok"><span class="ai">✅</span><div class="ac"><strong>Balance equilibrado</strong> — La fertilización repuso adecuadamente los nutrientes. El suelo quedó en buenas condiciones.</div></div>';
  } else {
    recs.forEach(function(r) {
      var cls = { alta:'danger', media:'warn', ok:'ok' }[r.urgencia] || 'info';
      var ico = r.urgencia === 'alta' ? '🔴' : r.urgencia === 'media' ? '🟡' : '✅';
      html += '<div class="alert ' + cls + '" style="margin-bottom:.6rem"><span class="ai">' + ico + '</span><div class="ac"><strong>' + r.titulo + '</strong><br>' + r.texto;
      if (r.cant > 0 && r.fertNom) {
        html += '<div class="nc-rec-pill" style="margin-top:.5rem;padding:.45rem .65rem;background:#fff;border:1px solid rgba(0,0,0,.08);border-radius:7px;font-size:.76rem">';
        html += '📦 ' + r.fertNom + ' · <strong>' + r.cant + ' kg/ha</strong> · USD ' + r.costo + '/ha estimado';
        html += '</div>';
      }
      html += '</div></div>';
    });
  }

  // Estado estimado del suelo post-cosecha (unidades agronómicas reales 0–20 cm)
  var sdPost = window._sueloDatos || {};
  var sg = window._sgDatos || {};
  var phPost = (sdPost.ph && sdPost.ph.valor != null) ? sdPost.ph.valor : (sg.ph != null ? sg.ph : null);
  var daPost = (sdPost.da && sdPost.da.valor != null) ? sdPost.da.valor : (sg.da || 1.30);
  if (phPost != null || ctx.mo != null || sg.n != null) {
    var mo_val = ctx.mo != null ? ctx.mo.toFixed(1) + '%' : '—';
    var nMinKg = ctx.mo != null ? Math.round(ctx.mo * 20) : (sg.n != null ? Math.min(95, Math.round(sg.n * daPost * 38)) : null);
    var nTotPct = (sdPost.n && sdPost.n.valor != null) ? (sdPost.n.valor / 10).toFixed(2) + '%' : (sg.n != null ? (sg.n / 10).toFixed(2) + '%' : '');
    var nBalTxt = balance.N ? (balance.N.balNeto >= 0 ? 'Balance +' + balance.N.balNeto + ' kg/ha' : 'Déficit ' + Math.abs(balance.N.balNeto) + ' kg/ha') : '—';
    var nSubTxt = (nTotPct ? 'N total ' + nTotPct + ' · ' : '') + nBalTxt;

    var pInitPpm = (sdPost.p && sdPost.p.valor != null) ? sdPost.p.valor : (sg.p != null ? sg.p : null);
    var pPostItem = null;
    if (pInitPpm != null && balance.P2O5) {
      // Regla agronómica Pampa: ~7 kg P2O5/ha neto cambian ~1 ppm P Bray (o exacto: balP_elem / (da * 2))
      var deltaPpm = (balance.P2O5.balNeto / FACTOR_P_A_P2O5) / (daPost * 2);
      var pPost = Math.max(1, pInitPpm + deltaPpm);
      pPostItem = {
        label: 'P Bray est. post-cosecha',
        valor: pPost.toFixed(1) + ' ppm',
        nota: 'Partió de ' + pInitPpm.toFixed(1) + ' ppm (' + (deltaPpm >= 0 ? '+' : '') + deltaPpm.toFixed(1) + ' ppm)'
      };
    }

    var itemsSuelo = [
      { label:'pH actual', valor: phPost != null ? phPost.toFixed(1) : '—', nota:'Sin cambio relevante en 1 campaña' },
      { label:'MO calibrada (0–20 cm)', valor: mo_val, nota: balance.N && balance.N.balNeto < -50 ? '⚠️ tendencia en descenso' : 'estable' },
      { label:'N mineralizable est.', valor: nMinKg != null ? ('~' + nMinKg + ' kg/ha') : '—', nota: nSubTxt },
    ];
    if (pPostItem) itemsSuelo.push(pPostItem);

    html += '<div class="card gap-top"><div class="card-title">🌍 Estado estimado del suelo post-cosecha</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.6rem;margin-top:.5rem">';
    itemsSuelo.forEach(function(item) {
      html += '<div class="nc-bal-item" style="background:#fbf6ec;border-radius:10px;padding:.72rem;border:1px solid var(--border)">';
      html += '<div style="font-size:.6rem;text-transform:uppercase;letter-spacing:.08em;color:rgba(74,46,26,.4);margin-bottom:.2rem">' + item.label + '</div>';
      html += '<div style="font-size:1.08rem;font-weight:700;color:var(--earth);font-family:\'DM Mono\',monospace">' + item.valor + '</div>';
      html += '<div style="font-size:.67rem;color:rgba(74,46,26,.38);margin-top:.18rem">' + item.nota + '</div>';
      html += '</div>';
    });
    html += '</div></div>';
  }

  html += '<div class="nc-met-box" style="margin-top:.8rem;font-size:.7rem;color:#6b5b45;padding:.6rem .9rem;background:#fbf8f1;border:1px solid rgba(74,46,26,.12);border-radius:8px;line-height:1.5">📊 Tablas de extracción: INTA Balcarce · IPNI · Echeverría & García · Balance de masa: N (65% efic.), P₂O₅ y K₂O (100% masa en suelo), S (70% efic.).</div>';

  out.innerHTML = html;
  if (ctx.scroll && typeof out.scrollIntoView === 'function') {
    try { out.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch(_) {}
  }
}

  // Exposición global
  window.CULTIVO_DB         = CULTIVO_DB;
  window.NC_FERTS           = NC_FERTS;
  window.ncActualizar       = ncActualizar;
  window.ncRenderSueloPanel = ncRenderSueloPanel;
  window.ncHidratarPKZ      = ncHidratarPKZ;
  window.NC_FUENTES         = NC_FUENTES;
  window.ncGetFuenteActiva  = ncGetFuenteActiva;

})();
