// ════════════════════════════════════════════════════════════════════════
// AGROMOTOR — historial-campanas.js  v3.0 (Dark Executive)
// Historial y comparador de campañas año a año · Integrado con el lote
//
// v3.0: + Sincronización bidireccional lote.data.historialCampanas (nube) + localStorage
//       + Carga manual de campañas pasadas (onboarding histórico en 30 seg)
//       + Filtro por cultivo + 4 KPIs ejecutivos + Brecha Real vs. Estimado
//       + Gráficos duales Chart.js (Rendimiento Real vs P50 + Ingreso/Margen USD/ha)
//       + Costos y Margen Neto USD/ha + Sincronización a Rotación
//       + Exportación CSV y PDF ejecutivo WinAnsi
// ════════════════════════════════════════════════════════════════════════

(function () {
'use strict';

var LS_KEY   = 'am_campanas_hist';
var MAX_CAMP = 15;

var _filtroCultivo = 'TODOS';
var _formAbierto   = false;
var _chartRend     = null;
var _chartEcon     = null;

var CULTIVOS_LIST = ['Soja', 'Maíz', 'Trigo', 'Cebada', 'Girasol', 'Sorgo', 'Colza', 'Trigo/Soja 2ª', 'Cebada/Soja 2ª'];

var ENSO_LABEL = {
  nina: 'La Niña', niña: 'La Niña',
  nino: 'El Niño', niño: 'El Niño',
  neutro: 'Neutro', neutral: 'Neutro'
};
var ENSO_EMOJI = {
  nina: '❄️', niña: '❄️',
  nino: '🌧️', niño: '🌧️',
  neutro: '➖', neutral: '➖'
};
var ENSO_TONE = {
  nina: 'nina', niña: 'nina',
  nino: 'nino', niño: 'nino',
  neutro: 'neutro', neutral: 'neutro'
};

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function _ls(k)  { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } }
function _lsN(k) { return parseFloat(_ls(k)) || 0; }
function _lsI(k) { return parseInt(_ls(k), 10) || 0; }
function _lsJ(k) { try { return JSON.parse(_ls(k) || 'null'); } catch (_) { return null; } }
function _gv(id) { var el = document.getElementById(id); return el ? el.value : ''; }

function _esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function _safeKeyPart(v) {
  return String(v || 'local').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

function _normEnso(e) {
  return String(e || 'neutro').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function _normCultivo(c) {
  if (!c) return '';
  var s = String(c).trim();
  var n = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (n === 'maiz') return 'Maíz';
  if (n === 'soja') return 'Soja';
  if (n === 'trigo') return 'Trigo';
  if (n === 'cebada') return 'Cebada';
  if (n === 'girasol') return 'Girasol';
  if (n === 'sorgo' || n.indexOf('sorgo') === 0) return 'Sorgo';
  if (n === 'colza') return 'Colza';
  return s;
}

function _campLabelFromFecha(fechaStr, tsFallback) {
  var d = null;
  if (fechaStr) {
    d = new Date(fechaStr + (fechaStr.length === 10 ? 'T12:00:00' : ''));
  }
  if (!d || isNaN(d)) d = tsFallback ? new Date(tsFallback) : new Date();
  var y = d.getFullYear();
  var m = d.getMonth() + 1;
  var yIni = m <= 5 ? y - 1 : y;
  return yIni + '/' + String(yIni + 1).slice(-2);
}

function fmtDate(s) {
  if (!s) return '—';
  var d = new Date(s + (s.length === 10 ? 'T12:00:00' : ''));
  return isNaN(d) ? s : d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtTs(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: '2-digit' });
}

function dash() { return '<span class="hc-dash">—</span>'; }

function storageKey() {
  var uid = (window.AM_SESION && window.AM_SESION.id) ? window.AM_SESION.id : 'local';
  var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var loteId = (lt && lt.id) || window.AM_LOTE_ACTIVO || (window.AM && AM.store && AM.store.getState().loteId) || 'default';
  return LS_KEY + '_' + _safeKeyPart(uid) + '_' + _safeKeyPart(loteId);
}

function migrarLegacySiHaceFalta(key) {
  try {
    if (key === LS_KEY || localStorage.getItem(key) || !localStorage.getItem(LS_KEY)) return;
    localStorage.setItem(key, localStorage.getItem(LS_KEY));
  } catch (_) {}
}

// ─────────────────────────────────────────────────────────────────────────────
// NORMALIZACIÓN Y SINCRONIZACIÓN (NUBE + LOCALSTORAGE)
// ─────────────────────────────────────────────────────────────────────────────

function _normalizarEntrada(raw, loteNombre) {
  if (!raw || typeof raw !== 'object') return null;
  var cultivo = _normCultivo(raw.cultivo || '');
  var fechaSiem = raw.fechaSiem || raw.fechaSiembra || '';
  var rendReal = Number(raw.rendReal);
  if (!isFinite(rendReal) || rendReal <= 0) {
    if (Number(raw.rindeQqHa) > 0) rendReal = Number(raw.rindeQqHa);
    else if (Number(raw.rindeTha) > 0) rendReal = Math.round(Number(raw.rindeTha) * 100) / 10;
    else rendReal = 0;
  }
  var rendP50 = Number(raw.rendP50) || 0;
  var precioQq = Number(raw.precioQq) || 0;
  var costoHa = Number(raw.costoHa) || 0;
  var ts = Number(raw.ts) || (raw.fechaCosecha ? new Date(raw.fechaCosecha + 'T12:00:00').getTime() : 0) || (fechaSiem ? new Date(fechaSiem + 'T12:00:00').getTime() : 0) || Date.now();
  var campana = raw.campana || _campLabelFromFecha(fechaSiem, ts);
  return {
    id:           raw.id || (ts + Math.floor(Math.random() * 1000)),
    campana:      campana,
    lote:         raw.lote || loteNombre || 'Lote',
    cultivo:      cultivo,
    fechaSiem:    fechaSiem,
    fechaCosecha: raw.fechaCosecha || '',
    enso:         raw.enso || 'neutro',
    etapa:        raw.etapa || (rendReal > 0 ? 'Cosechado' : ''),
    pctCiclo:     Number(raw.pctCiclo) || (rendReal > 0 ? 100 : 0),
    diasEstres:   Number(raw.diasEstres) || 0,
    aguaPct:      Number(raw.aguaPct) || 0,
    rendP50:      Math.round(rendP50 * 10) / 10,
    rendReal:     Math.round(rendReal * 10) / 10,
    precioQq:     Math.round(precioQq * 100) / 100,
    costoHa:      Math.round(costoHa),
    co2PorTon:    Number(raw.co2PorTon) || 0,
    nKgHa:        Math.round(Number(raw.nKgHa) || 0),
    numAlertas:   Number(raw.numAlertas) || 0,
    notas:        raw.notas || '',
    origen:       raw.origen || 'snapshot',
    ts:           ts
  };
}

function _dedupClave(h) {
  return String(h.campana || '') + '|' + String(h.cultivo || '').toLowerCase() + '|' + String(h.fechaSiem || '');
}

function cargar() {
  var key = storageKey();
  migrarLegacySiHaceFalta(key);
  var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var loteNombre = (lt && lt.nombre) || 'Lote';

  var lsArr = [];
  try { lsArr = JSON.parse(_ls(key) || '[]'); } catch (_) { lsArr = []; }
  if (!Array.isArray(lsArr)) lsArr = [];

  var cloudArr = (lt && lt.data && Array.isArray(lt.data.historialCampanas)) ? lt.data.historialCampanas : [];

  var seen = {};
  var merged = [];

  // Prioridad: cloud (lote.data.historialCampanas) + localStorage sin duplicar
  cloudArr.concat(lsArr).forEach(function (item) {
    var norm = _normalizarEntrada(item, loteNombre);
    if (!norm) return;
    var kId = 'id:' + norm.id;
    var kSem = 'sem:' + _dedupClave(norm);
    if (seen[kId] || (norm.cultivo && norm.fechaSiem && seen[kSem])) return;
    seen[kId] = true;
    if (norm.cultivo && norm.fechaSiem) seen[kSem] = true;
    merged.push(norm);
  });

  // Orden cronológico inverso (más reciente primero)
  merged.sort(function (a, b) {
    var da = a.fechaSiem ? new Date(a.fechaSiem + 'T12:00:00').getTime() : a.ts;
    var db = b.fechaSiem ? new Date(b.fechaSiem + 'T12:00:00').getTime() : b.ts;
    return (db || 0) - (da || 0);
  });

  return merged.slice(0, MAX_CAMP);
}

function persistir(arr) {
  var clean = (Array.isArray(arr) ? arr : []).slice(0, MAX_CAMP);
  try { localStorage.setItem(storageKey(), JSON.stringify(clean)); } catch (_) {}
  try {
    var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (lt) {
      lt.data = lt.data || {};
      lt.data.historialCampanas = clean.slice();
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    }
  } catch (_) {}
}

// ─────────────────────────────────────────────────────────────────────────────
// CAPTURA DE ESTADO ACTUAL DEL LOTE (HERENCIA REAL)
// ─────────────────────────────────────────────────────────────────────────────

function capturar() {
  var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var ld = (lt && lt.data) || {};
  var ck = ld.calcKeys || {};
  var uc = ld.ultimaCosecha || null;
  var ps = ld.planificacionSiembra || {};
  var grupo = (typeof window.amGetGrupoActivo === 'function' ? window.amGetGrupoActivo(lt) : null) || 'verano';
  var planGrp = ps[grupo] || ps.verano || {};
  var siemGrp = (ld.siembraRealizada && ld.siembraRealizada[grupo]) || {};

  var cultivo   = _normCultivo(siemGrp.cultivo || planGrp.cultivo || ld.cultivo || (uc && uc.cultivo) || ck.am_siembra_cultivo || _ls('am_siembra_cultivo') || _gv('s-cultivo') || '');
  var fechaSiem = siemGrp.fecha || planGrp.fecha || ld.fechaSiembraReal || ld.fecha || (uc && uc.fechaSiembra) || ck.am_siembra_fecha || _ls('am_siembra_fecha') || _gv('s-fecha') || '';
  var lote      = (lt && lt.nombre) || _ls('am_lote_nombre') || 'Lote principal';
  var enso      = (ld.hydricAutomation && ld.hydricAutomation.enso) || ld['hub-enso-fase'] || ck.am_enso_fase || _ls('am_enso_fase') || 'neutro';
  var etapa     = ck.am_fen_etapa_hoy || _ls('am_fen_etapa_hoy') || '';
  var pctCiclo  = _lsN('am_fen_pct_ciclo');

  var diasEstres = (ld.hydricAutomation && isFinite(Number(ld.hydricAutomation.model_stress_days)))
    ? Number(ld.hydricAutomation.model_stress_days)
    : _lsI('am_hidrico_dias_estres');

  var bhAguaMm   = parseFloat(ck['am_hidrico_agua_actual_mm']) || 0;
  var bhCapMax   = parseFloat(ck['am_hidrico_cap_max_mm']) || 0;
  var bhRecPct   = (ck['am_hidrico_calculado_at'] && bhCapMax > 0 && bhAguaMm >= 0)
    ? Math.max(0, Math.min(100, Math.round((bhAguaMm / bhCapMax) * 100)))
    : null;
  var hydLivePct = (lt && lt._hidricoLive && isFinite(Number(lt._hidricoLive.pct))) ? Math.round(Number(lt._hidricoLive.pct)) : null;
  var hydBalPct  = (ld.hidricoBalance && isFinite(Number(ld.hidricoBalance.aguaActualPct))) ? Math.round(Number(ld.hidricoBalance.aguaActualPct)) : null;
  var hydAutoPct = (ld.hydricAutomation && isFinite(Number(ld.hydricAutomation.current_pct != null ? ld.hydricAutomation.current_pct : ld.hydricAutomation.pct)))
    ? Math.round(Number(ld.hydricAutomation.current_pct != null ? ld.hydricAutomation.current_pct : ld.hydricAutomation.pct))
    : null;
  var aguaMm     = _lsN('am_hidrico_agua_actual_mm');
  var capMax     = _lsN('am_hidrico_cap_max_mm');
  var aguaPct    = bhRecPct != null ? bhRecPct : (hydBalPct != null ? hydBalPct : (hydLivePct != null ? hydLivePct : (hydAutoPct != null ? hydAutoPct : (capMax > 0 ? Math.round(aguaMm / capMax * 100) : 0))));

  // Rendimiento estimado P50 en qq/ha: priorizar objetivo del lote / economía / balance hídrico / proyección
  var rendP50 = 0;
  var objTha = Number(planGrp.rendimientoObjetivo || ld.rendimientoObjetivo || (ld.economiaPlan && ld.economiaPlan.rend) || (ld.hidricoBalance && ld.hidricoBalance.rendAlcanzableTha) || 0);
  if (objTha > 0 && objTha < 30) {
    rendP50 = Math.round(objTha * 10 * 10) / 10;
  } else {
    rendP50 = (ld.rendimientoProyectado && Number(ld.rendimientoProyectado.qq || ld.rendimientoProyectado.rendProyectadoQq)) || _lsN('am_rend_pred_p50') || 0;
  }

  var rendReal = (uc && uc.cultivo && _normCultivo(uc.cultivo) === cultivo && Number(uc.rindeQqHa || (uc.rindeTha * 10)))
    ? Math.round(Number(uc.rindeQqHa || (uc.rindeTha * 10)) * 10) / 10
    : 0;

  var co2PorTon = _lsN('am_hc_ultimo_por_ton');
  var nKgHa     = (ld.nutricionPlan && ld.nutricionPlan.resultados && ld.nutricionPlan.resultados.N && Number(ld.nutricionPlan.resultados.N.dosisRec))
    || (ld.nutricionPlan && Number(ld.nutricionPlan.nKgHa))
    || _lsN('nc_n_kg');
  var alertas   = _lsJ('am_alertas_activas');
  var numAlertas = Array.isArray(alertas) ? alertas.length : 0;

  // Precio en USD/qq (evita bug 10x cuando fallback viene en USD/tonelada)
  var precioQq = 0;
  if (ld.economiaPlan && Number(ld.economiaPlan.precioDisp) > 0 && _normCultivo(ld.economiaPlan.cultivo) === cultivo) {
    precioQq = Math.round((Number(ld.economiaPlan.precioDisp) / 10) * 100) / 100;
  }
  if (!precioQq && typeof window.amGetPrecioGranoSync === 'function' && cultivo) {
    var fobSync = window.amGetPrecioGranoSync(cultivo);
    if (fobSync && fobSync.disponible > 0) precioQq = Math.round((fobSync.disponible / 10) * 100) / 100;
  }
  if (!precioQq) {
    var rawQq = _lsN('am_precio_quintal');
    if (rawQq > 0 && rawQq < 120) precioQq = rawQq;
    else {
      var rawTon = parseFloat(_ls('am_ec_precio_disp') || '') || 0;
      if (rawTon > 0) precioQq = rawTon > 80 ? Math.round((rawTon / 10) * 100) / 100 : rawTon;
    }
  }

  var costoHa = (ld.economiaPlan && Number(ld.economiaPlan.costoTotalHa) > 0 && _normCultivo(ld.economiaPlan.cultivo) === cultivo)
    ? Math.round(Number(ld.economiaPlan.costoTotalHa))
    : 0;

  return {
    id:         Date.now(),
    campana:    _campLabelFromFecha(fechaSiem, Date.now()),
    lote:       lote,
    cultivo:    cultivo,
    fechaSiem:  fechaSiem,
    enso:       enso,
    etapa:      etapa,
    pctCiclo:   pctCiclo,
    diasEstres: diasEstres,
    aguaPct:    aguaPct,
    rendP50:    Math.round(rendP50 * 10) / 10,
    rendReal:   rendReal,
    precioQq:   precioQq,
    costoHa:    costoHa,
    co2PorTon:  co2PorTon,
    nKgHa:      Math.round(nKgHa),
    numAlertas: numAlertas,
    notas:      '',
    origen:     'snapshot',
    ts:         Date.now()
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// OPERACIONES CRUD
// ─────────────────────────────────────────────────────────────────────────────

function guardarSnapshot() {
  var c = capturar();
  var hist = cargar();
  hist = hist.filter(function (h) {
    return !(h.campana === c.campana && h.cultivo === c.cultivo && h.fechaSiem === c.fechaSiem);
  });
  hist.unshift(c);
  persistir(hist);
  return c;
}

function eliminar(id) {
  persistir(cargar().filter(function (c) { return String(c.id) !== String(id); }));
}

function editarCampo(id, campo, valor) {
  var hist = cargar();
  hist = hist.map(function (h) {
    if (String(h.id) === String(id)) {
      if (campo === 'notas' || campo === 'campana' || campo === 'enso') h[campo] = String(valor || '');
      else h[campo] = Math.max(0, parseFloat(valor) || 0);
      if (campo === 'rendReal' && h.rendReal > 0 && !h.pctCiclo) h.pctCiclo = 100;
    }
    return h;
  });
  persistir(hist);
  render();
  renderDashCard();
}

// ─────────────────────────────────────────────────────────────────────────────
// CÁLCULOS DE MÉTRICAS Y DELTAS
// ─────────────────────────────────────────────────────────────────────────────

function rendEfectivo(d) { return (d && d.rendReal > 0) ? d.rendReal : ((d && d.rendP50) || 0); }

function ingresoBrutoHa(d) {
  var r = rendEfectivo(d);
  var p = (d && d.precioQq) || 0;
  return (r > 0 && p > 0) ? Math.round(r * p) : 0;
}

function margenNetoHa(d) {
  var ing = ingresoBrutoHa(d);
  var cos = (d && d.costoHa) || 0;
  return (ing > 0 && cos > 0) ? (ing - cos) : null;
}

function brechaPct(d) {
  if (!d || !(d.rendReal > 0) || !(d.rendP50 > 0)) return null;
  return Math.round(((d.rendReal - d.rendP50) / d.rendP50) * 100);
}

function deltaBadge(valActual, valPrev, lowerIsBetter) {
  if (!valActual || !valPrev) return '';
  var pct = Math.round((valActual - valPrev) / valPrev * 100);
  if (Math.abs(pct) < 2) return '';
  var mejor = lowerIsBetter ? pct < 0 : pct > 0;
  var cls = mejor ? 'hc-delta-ok' : 'hc-delta-bad';
  var arrow = pct > 0 ? '↑' : '↓';
  return ' <span class="hc-delta ' + cls + '">' + arrow + Math.abs(pct) + '%</span>';
}

function _renderEnsoPill(ensoRaw) {
  var k = _normEnso(ensoRaw);
  var tone = ENSO_TONE[k] || 'neutro';
  var lbl = ENSO_LABEL[k] || ensoRaw || 'Neutro';
  var ico = ENSO_EMOJI[k] || '➖';
  return '<span class="hc-enso-pill is-' + tone + '">' + ico + ' ' + _esc(lbl) + '</span>';
}

// ─────────────────────────────────────────────────────────────────────────────
// RENDER PRINCIPAL DARK EXECUTIVE
// ─────────────────────────────────────────────────────────────────────────────

function render() {
  var el = document.getElementById('mod-hist-campanas');
  if (!el) return;

  var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var actual = capturar();
  var histAll = cargar();

  // Cultivos disponibles para filtro
  var cultSet = {};
  if (actual.cultivo) cultSet[actual.cultivo] = true;
  histAll.forEach(function (h) { if (h.cultivo) cultSet[h.cultivo] = true; });
  var cultFiltros = Object.keys(cultSet);

  if (_filtroCultivo !== 'TODOS' && !cultSet[_filtroCultivo]) _filtroCultivo = 'TODOS';

  var hist = _filtroCultivo === 'TODOS'
    ? histAll
    : histAll.filter(function (h) { return h.cultivo === _filtroCultivo; });

  var mostrarActual = _filtroCultivo === 'TODOS' || actual.cultivo === _filtroCultivo;
  var cols = (mostrarActual ? [{ tipo: 'actual', data: actual }] : []).concat(
    hist.slice(0, 6).map(function (h) { return { tipo: 'guardada', data: h }; })
  );

  // ── 1. HEADER + ACCIONES ──
  var headerHTML =
    '<div class="hc-header">' +
      '<div>' +
        '<div class="module-title">📊 Historial de <em>Campañas</em> <span class="hc-badge-sub">Memoria del lote</span></div>' +
        '<div class="module-subtitle">' +
          'Lote <strong>' + _esc((lt && lt.nombre) || actual.lote) + '</strong> · Compará rendimiento real vs. estimado, margen USD/ha, agua y fase ENSO campaña a campaña.' +
        '</div>' +
      '</div>' +
      '<div class="hc-header-actions">' +
        '<button type="button" id="hc-btn-guardar" class="dc-btn-wa" onclick="window.histCampGuardar()">💾 Guardar campaña actual</button>' +
        '<button type="button" class="hc-btn-accent" onclick="window.histCampToggleForm()">' + (_formAbierto ? '✕ Cerrar carga' : '➕ Cargar campaña pasada') + '</button>' +
        '<button type="button" class="dc-btn-ghost" onclick="window.histCampSyncRotacion()" title="Llevar tus campañas cerradas a Rotación">🔄 Enviar a Rotación</button>' +
        '<button type="button" class="dc-btn-ghost" onclick="window.histCampExportCSV()">📥 CSV</button>' +
        '<button type="button" class="dc-btn-ghost" onclick="window.histCampExportPDF()">📄 PDF</button>' +
      '</div>' +
    '</div>';

  // ── 2. FORMULARIO INLINE PARA CARGAR CAMPAÑAS PASADAS ──
  var formHTML = '';
  if (_formAbierto) {
    var yrDef = new Date().getFullYear() - 1;
    var campSug = (yrDef - 1) + '/' + String(yrDef).slice(-2);
    var optsCult = CULTIVOS_LIST.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('');
    formHTML =
      '<div class="hc-manual-card">' +
        '<div class="hc-manual-head">' +
          '<strong>➕ Registrar campaña histórica del lote</strong>' +
          '<span>Cargá tus cosechas pasadas para construir la serie real del lote, mejorar benchmarks y alimentar Rotación.</span>' +
        '</div>' +
        '<div class="hc-manual-grid">' +
          '<div class="hc-field"><label>Campaña</label><input id="hc-m-camp" type="text" value="' + campSug + '" placeholder="ej. 2024/25"></div>' +
          '<div class="hc-field"><label>Cultivo</label><select id="hc-m-cult">' + optsCult + '</select></div>' +
          '<div class="hc-field"><label>Fecha siembra</label><input id="hc-m-fecha" type="date" value="' + (yrDef - 1) + '-10-20"></div>' +
          '<div class="hc-field"><label>Rend. real (qq/ha)</label><input id="hc-m-rinde" type="number" min="0" step="0.5" placeholder="ej. 38"></div>' +
          '<div class="hc-field"><label>Precio venta (USD/qq)</label><input id="hc-m-precio" type="number" min="0" step="0.5" placeholder="ej. 29.5"></div>' +
          '<div class="hc-field"><label>Costo total (USD/ha)</label><input id="hc-m-costo" type="number" min="0" step="5" placeholder="ej. 520"></div>' +
          '<div class="hc-field"><label>Fase ENSO</label><select id="hc-m-enso"><option value="neutro">Neutro</option><option value="nino">El Niño</option><option value="nina">La Niña</option></select></div>' +
          '<div class="hc-field"><label>Días estrés hídrico</label><input id="hc-m-estres" type="number" min="0" step="1" placeholder="ej. 4"></div>' +
        '</div>' +
        '<div class="hc-manual-foot">' +
          '<input id="hc-m-notas" class="hc-manual-nota" type="text" placeholder="Notas opcionales: híbrido/variedad, granizo, helada, lote arrendado...">' +
          '<button type="button" class="dc-btn-wa" onclick="window.histCampAgregarManual()">✅ Guardar en historial</button>' +
        '</div>' +
      '</div>';
  }

  // ── 3. BARRA DE FILTROS POR CULTIVO ──
  var filtroHTML = '';
  if (cultFiltros.length > 1) {
    filtroHTML =
      '<div class="hc-filter-bar">' +
        '<span class="hc-filter-lbl">Filtrar cultivo:</span>' +
        '<button type="button" class="hc-chip' + (_filtroCultivo === 'TODOS' ? ' is-active' : '') + '" onclick="window.histCampFiltrar(\'TODOS\')">Todos (' + histAll.length + ')</button>' +
        cultFiltros.map(function (c) {
          var cnt = histAll.filter(function (h) { return h.cultivo === c; }).length;
          return '<button type="button" class="hc-chip' + (_filtroCultivo === c ? ' is-active' : '') + '" onclick="window.histCampFiltrar(\'' + _esc(c).replace(/'/g, '\\\'') + '\')">' + _esc(c) + ' (' + cnt + ')</button>';
        }).join('') +
      '</div>';
  }

  // ── 4. 4 KPIs EJECUTIVOS ──
  var kpiBase = hist.length > 0 ? hist : [actual];
  var rends = kpiBase.map(rendEfectivo).filter(function (v) { return v > 0; });
  var avgRend = rends.length ? Math.round((rends.reduce(function (a, b) { return a + b; }, 0) / rends.length) * 10) / 10 : 0;
  var maxRend = rends.length ? Math.max.apply(null, rends) : 0;
  var bestItem = kpiBase.find(function (h) { return rendEfectivo(h) === maxRend; });

  var ings = kpiBase.map(ingresoBrutoHa).filter(function (v) { return v > 0; });
  var avgIng = ings.length ? Math.round(ings.reduce(function (a, b) { return a + b; }, 0) / ings.length) : 0;
  var margenes = kpiBase.map(margenNetoHa).filter(function (v) { return v !== null; });
  var avgMarg = margenes.length ? Math.round(margenes.reduce(function (a, b) { return a + b; }, 0) / margenes.length) : null;

  var brechas = kpiBase.map(brechaPct).filter(function (v) { return v !== null; });
  var avgBrecha = brechas.length ? Math.round(brechas.reduce(function (a, b) { return a + b; }, 0) / brechas.length) : null;

  var nEfics = kpiBase.filter(function (h) { return rendEfectivo(h) > 0 && h.nKgHa > 0; }).map(function (h) { return h.nKgHa / rendEfectivo(h); });
  var avgNEfic = nEfics.length ? Math.round((nEfics.reduce(function (a, b) { return a + b; }, 0) / nEfics.length) * 10) / 10 : null;
  var estresArr = kpiBase.map(function (h) { return Number(h.diasEstres) || 0; });
  var avgEstres = estresArr.length ? Math.round((estresArr.reduce(function (a, b) { return a + b; }, 0) / estresArr.length) * 10) / 10 : 0;

  var kpiHTML =
    '<div class="hc-kpi-grid">' +
      '<div class="hc-kpi-card">' +
        '<div class="hc-kpi-lbl">Rendimiento promedio</div>' +
        '<div class="hc-kpi-val" style="color:#7EE09B">' + (avgRend > 0 ? (avgRend + ' <small>qq/ha</small>') : '—') + '</div>' +
        '<div class="hc-kpi-sub">' + (maxRend > 0 ? ('Récord: ' + maxRend + ' qq/ha' + (bestItem ? (' · ' + _esc(bestItem.cultivo) + ' ' + _esc(bestItem.campana || '')) : '')) : 'Guardá o cargá una campaña') + '</div>' +
      '</div>' +
      '<div class="hc-kpi-card">' +
        '<div class="hc-kpi-lbl">' + (avgMarg !== null ? 'Margen neto promedio' : 'Ingreso bruto promedio') + '</div>' +
        '<div class="hc-kpi-val" style="color:#F5D27E">' + (avgMarg !== null ? ('USD ' + avgMarg.toLocaleString('es-AR') + ' <small>/ha</small>') : (avgIng > 0 ? ('USD ' + avgIng.toLocaleString('es-AR') + ' <small>/ha</small>') : '—')) + '</div>' +
        '<div class="hc-kpi-sub">' + (avgMarg !== null ? ('Ingreso bruto medio: USD ' + avgIng.toLocaleString('es-AR') + '/ha') : 'Cargá costo/ha para ver margen neto') + '</div>' +
      '</div>' +
      '<div class="hc-kpi-card">' +
        '<div class="hc-kpi-lbl">Real vs. Estimado (Brecha)</div>' +
        '<div class="hc-kpi-val" style="color:' + (avgBrecha === null ? '#A8DBFC' : avgBrecha >= -5 ? '#7EE09B' : '#F59886') + '">' + (avgBrecha !== null ? ((avgBrecha >= 0 ? '+' : '') + avgBrecha + '%') : (hist.length + ' <small>guardadas</small>')) + '</div>' +
        '<div class="hc-kpi-sub">' + (avgBrecha !== null ? ('Sobre ' + brechas.length + ' campaña' + (brechas.length !== 1 ? 's' : '') + ' con P50 + cosecha real') : 'Al cargar rinde real se mide precisión') + '</div>' +
      '</div>' +
      '<div class="hc-kpi-card">' +
        '<div class="hc-kpi-lbl">' + (avgNEfic !== null ? 'Eficiencia de Nitrógeno' : 'Estrés hídrico medio') + '</div>' +
        '<div class="hc-kpi-val" style="color:' + (avgEstres >= 10 ? '#F59886' : '#A8DBFC') + '">' + (avgNEfic !== null ? (avgNEfic + ' <small>kg N/qq</small>') : (avgEstres + ' <small>días</small>')) + '</div>' +
        '<div class="hc-kpi-sub">' + (avgNEfic !== null ? ('Estrés hídrico medio: ' + avgEstres + ' días') : 'Promedio de días en déficit por campaña') + '</div>' +
      '</div>' +
    '</div>';

  // ── 5. GRÁFICOS DUALES (EVOLUCIÓN RENDIMIENTO + ECONOMÍA) ──
  var chartsHTML =
    '<div class="hc-charts-grid">' +
      '<div class="card hc-chart-card">' +
        '<div class="card-title">📈 Evolución de Rendimiento (Real vs. Estimado qq/ha)</div>' +
        '<div class="hc-chart-wrap"><canvas id="hc-chart-rend"></canvas></div>' +
      '</div>' +
      '<div class="card hc-chart-card">' +
        '<div class="card-title">💵 Evolución Económica por Campaña (USD/ha)</div>' +
        '<div class="hc-chart-wrap"><canvas id="hc-chart-econ"></canvas></div>' +
      '</div>' +
    '</div>';

  // ── 6. TABLA COMPARATIVA AÑO A AÑO ──
  var thCols = cols.map(function (col) {
    if (col.tipo === 'actual') {
      return '<th class="hc-th-actual">▶ Campaña actual<small>' + _esc(col.data.campana || '') + '</small></th>';
    }
    var h = col.data;
    var lbl = _esc(h.cultivo || 'Lote') + ' · ' + _esc(h.campana || fmtTs(h.ts));
    return '<th class="hc-th-hist">' +
      '<div class="hc-th-flex"><span>' + lbl + '</span>' +
      '<button type="button" class="hc-del-btn" onclick="window.histCampEliminar(' + JSON.stringify(h.id) + ')" title="Eliminar campaña">✕</button>' +
      '</div>' +
      (h.origen === 'manual' ? '<small>Carga histórica</small>' : '<small>' + _esc(fmtTs(h.ts)) + '</small>') +
    '</th>';
  }).join('');

  function rowCells(fn, lowerIsBetter, numFn) {
    return cols.map(function (col, i) {
      var cls = col.tipo === 'actual' ? ' class="hc-td-actual"' : '';
      var val = numFn ? numFn(col.data) : null;
      var prevVal = (i + 1 < cols.length && numFn) ? numFn(cols[i + 1].data) : null;
      var delta = (val && prevVal) ? deltaBadge(val, prevVal, lowerIsBetter) : '';
      return '<td' + cls + '>' + fn(col.data) + delta + '</td>';
    }).join('');
  }

  var FILAS = [
    {
      label: 'Cultivo',
      cells: rowCells(function (d) { return d.cultivo ? '<strong>' + _esc(d.cultivo) + '</strong>' : dash(); })
    },
    {
      label: 'Siembra',
      cells: rowCells(function (d) { return _esc(fmtDate(d.fechaSiem)); })
    },
    {
      label: 'Avance ciclo',
      cells: rowCells(function (d) {
        if (!d.pctCiclo) return dash();
        var col = d.pctCiclo >= 80 ? '#7EE09B' : d.pctCiclo >= 40 ? '#F5D27E' : '#94A89B';
        var etq = d.etapa ? ' <span class="hc-muted">· ' + _esc(d.etapa) + '</span>' : '';
        return '<strong style="color:' + col + '">' + d.pctCiclo + '%</strong>' + etq;
      }, false, function (d) { return d.pctCiclo; })
    },
    {
      label: 'Rend. estimado',
      cells: rowCells(function (d) {
        if (!d.rendP50) return dash();
        return '<strong>' + d.rendP50 + '</strong> <span class="hc-unit">qq/ha</span>';
      },false, function(d){return d.rendP50;})
    },
    {
      label: 'Rend. real',
      cells: cols.map(function (col, i) {
        var cls = col.tipo === 'actual' ? ' class="hc-td-actual"' : '';
        var d = col.data;
        if (col.tipo === 'actual') {
          return '<td' + cls + '>' + (d.rendReal > 0 ? ('<strong style="color:#7EE09B">' + d.rendReal + '</strong> <span class="hc-unit">qq/ha</span>') : '<em class="hc-muted">se registra al cosechar</em>') + '</td>';
        }
        var prevRend = (i + 1 < cols.length) ? rendEfectivo(cols[i + 1].data) : null;
        var delta = (d.rendReal > 0 && prevRend > 0) ? deltaBadge(d.rendReal, prevRend, false) : '';
        return '<td' + cls + '>' +
          '<div class="hc-inp-wrap">' +
          '<input type="number" class="hc-cell-inp" min="0" step="0.5" placeholder="qq/ha" value="' + (d.rendReal || '') + '"' +
          ' onchange="window.histCampEditar(' + JSON.stringify(d.id) + ',\'rendReal\',this.value)">' +
          '<span class="hc-unit">qq</span>' + delta +
          '</div></td>';
      }).join('')
    },
    {
      label: 'Brecha (Real vs Est.)',
      cells: rowCells(function (d) {
        var b = brechaPct(d);
        if (b === null) return dash();
        var col = b >= 0 ? '#7EE09B' : b >= -10 ? '#F5D27E' : '#F59886';
        return '<strong style="color:' + col + '">' + (b >= 0 ? '+' : '') + b + '%</strong>';
      })
    },
    {
      label: 'Precio grano',
      cells: cols.map(function (col) {
        var cls = col.tipo === 'actual' ? ' class="hc-td-actual"' : '';
        var d = col.data;
        if (col.tipo === 'actual') {
          return '<td' + cls + '>' + (d.precioQq > 0 ? ('<strong>USD ' + d.precioQq + '</strong> <span class="hc-unit">/qq</span>') : dash()) + '</td>';
        }
        return '<td' + cls + '>' +
          '<div class="hc-inp-wrap">' +
          '<input type="number" class="hc-cell-inp" min="0" step="0.5" placeholder="USD" value="' + (d.precioQq || '') + '"' +
          ' onchange="window.histCampEditar(' + JSON.stringify(d.id) + ',\'precioQq\',this.value)">' +
          '<span class="hc-unit">/qq</span>' +
          '</div></td>';
      }).join('')
    },
    {
      label: 'Ingreso bruto',
      cells: rowCells(function (d) {
        var ing = ingresoBrutoHa(d);
        if (!ing) return dash();
        return '<strong style="color:#7EE09B">USD ' + ing.toLocaleString('es-AR') + '</strong> <span class="hc-unit">/ha</span>';
      }, false, ingresoBrutoHa)
    },
    {
      label: 'Costo total',
      cells: cols.map(function (col) {
        var cls = col.tipo === 'actual' ? ' class="hc-td-actual"' : '';
        var d = col.data;
        if (col.tipo === 'actual') {
          return '<td' + cls + '>' + (d.costoHa > 0 ? ('USD ' + d.costoHa.toLocaleString('es-AR') + ' <span class="hc-unit">/ha</span>') : dash()) + '</td>';
        }
        return '<td' + cls + '>' +
          '<div class="hc-inp-wrap">' +
          '<input type="number" class="hc-cell-inp" min="0" step="5" placeholder="USD" value="' + (d.costoHa || '') + '"' +
          ' onchange="window.histCampEditar(' + JSON.stringify(d.id) + ',\'costoHa\',this.value)">' +
          '<span class="hc-unit">/ha</span>' +
          '</div></td>';
      }).join('')
    },
    {
      label: 'Margen neto',
      cells: rowCells(function (d) {
        var m = margenNetoHa(d);
        if (m === null) return dash();
        var col = m >= 0 ? '#7EE09B' : '#F59886';
        return '<strong style="color:' + col + '">' + (m >= 0 ? '+' : '') + 'USD ' + m.toLocaleString('es-AR') + '</strong> <span class="hc-unit">/ha</span>';
      }, false, function (d) { var m = margenNetoHa(d); return m !== null ? m : 0; })
    },
    {
      label: 'Agua perfil',
      cells: rowCells(function (d) {
        if (!d.aguaPct) return dash();
        var col = d.aguaPct >= 60 ? '#7EE09B' : d.aguaPct >= 35 ? '#F5D27E' : '#F59886';
        return '<strong style="color:' + col + '">' + d.aguaPct + '%</strong>';
      }, false, function (d) { return d.aguaPct || 0; })
    },
    {
      label: 'Días estrés híd.',
      cells: rowCells(function (d) {
        if (!d.diasEstres) return '<span class="hc-ok-txt">✅ Sin estrés</span>';
        var col = d.diasEstres >= 15 ? '#F59886' : d.diasEstres >= 7 ? '#F5D27E' : '#A8DBFC';
        return '<strong style="color:' + col + '">' + d.diasEstres + ' d</strong>';
      }, true, function (d) { return d.diasEstres || 0; })
    },
    {
      label: 'ENSO',
      cells: rowCells(function (d) { return _renderEnsoPill(d.enso); })
    },
    {
      label: 'N aplicado',
      cells: rowCells(function (d) {
        if (!d.nKgHa) return dash();
        return '<strong>' + d.nKgHa + '</strong> <span class="hc-unit">kg N/ha</span>';
      }, true, function (d) { return d.nKgHa || 0; })
    },
    {
      label: 'Huella CO₂',
      cells: rowCells(function (d) {
        if (!d.co2PorTon) return dash();
        return '<strong>' + d.co2PorTon + '</strong> <span class="hc-unit">kg CO₂/t</span>';
      }, true, function (d) { return d.co2PorTon || 0; })
    },
    {
      label: 'Alertas',
      cells: rowCells(function (d) {
        if (!d.numAlertas) return '<span class="hc-ok-txt">✅ Sin alertas</span>';
        return '<strong style="color:#F59886">🚨 ' + d.numAlertas + '</strong>';
      }, true, function (d) { return d.numAlertas || 0; })
    }
  ];

  var tablaBodyHTML;
  if (hist.length === 0) {
    tablaBodyHTML =
      '<div class="hc-empty">' +
        '<div class="hc-empty-ico">📊</div>' +
        '<strong>Todavía no hay campañas guardadas para este lote' + (_filtroCultivo !== 'TODOS' ? (' en ' + _esc(_filtroCultivo)) : '') + '.</strong>' +
        '<p>Hacé clic en <em>Guardar campaña actual</em> para tomar una foto de tu campaña activa, o en <em>Cargar campaña pasada</em> para ingresar cosechas anteriores (ej. 2024/25, 2023/24).</p>' +
      '</div>';
  } else {
    var filasTR = FILAS.map(function (f) {
      return '<tr><td class="hc-td-metric">' + f.label + '</td>' + f.cells + '</tr>';
    }).join('');
    tablaBodyHTML =
      '<div class="hc-tbl-wrap">' +
        '<table class="dt hc-tbl">' +
          '<thead><tr><th class="hc-th-metric">Indicador</th>' + thCols + '</tr></thead>' +
          '<tbody>' + filasTR + '</tbody>' +
        '</table>' +
      '</div>';
  }

  var tablaCardHTML =
    '<div class="card hc-table-card">' +
      '<div class="card-title">📋 Matriz comparativa campaña a campaña <span class="hc-tbl-hint">' + hist.length + ' guardada' + (hist.length !== 1 ? 's' : '') + ' · podés editar Rend. real, Precio y Costo directo en la tabla</span></div>' +
      tablaBodyHTML +
    '</div>';

  el.innerHTML = headerHTML + formHTML + filtroHTML + kpiHTML + chartsHTML + tablaCardHTML;

  setTimeout(function () {
    renderCharts(cols);
  }, 50);
}

// ─────────────────────────────────────────────────────────────────────────────
// GRÁFICOS CHART.JS DARK EXECUTIVE
// ─────────────────────────────────────────────────────────────────────────────

function renderCharts(cols) {
  if (typeof Chart === 'undefined') return;
  if (_chartRend) { _chartRend.destroy(); _chartRend = null; }
  if (_chartEcon) { _chartEcon.destroy(); _chartEcon = null; }

  // Orden cronológico izquierda -> derecha
  var serie = cols.slice().reverse();
  if (!serie.length) return;

  var labels = serie.map(function (c) {
    var d = c.data;
    return (d.campana || 'Actual') + ' · ' + (d.cultivo || '?') + (c.tipo === 'actual' ? ' (Act.)' : '');
  });

  var cRend = document.getElementById('hc-chart-rend');
  if (cRend) {
    _chartRend = new Chart(cRend.getContext('2d'), {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Rend. Real (qq/ha)',
            data: serie.map(function (c) { return c.data.rendReal > 0 ? c.data.rendReal : null; }),
            backgroundColor: 'rgba(109, 191, 130, 0.72)',
            borderColor: '#7EE09B',
            borderWidth: 1.5,
            borderRadius: 6
          },
          {
            label: 'Estimado / Objetivo (qq/ha)',
            data: serie.map(function (c) { return c.data.rendP50 > 0 ? c.data.rendP50 : null; }),
            backgroundColor: 'rgba(79, 195, 247, 0.34)',
            borderColor: '#7CC8FA',
            borderWidth: 1.5,
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#EDE0C4', font: { family: "'DM Sans',sans-serif", size: 11 }, usePointStyle: true } }
        },
        scales: {
          x: { grid: { color: 'rgba(237,224,196,.06)' }, ticks: { color: 'rgba(237,224,196,.78)', font: { size: 10 } } },
          y: { beginAtZero: true, grid: { color: 'rgba(237,224,196,.08)' }, ticks: { color: '#8DD8A0', font: { size: 10 }, callback: function (v) { return v + ' qq'; } } }
        }
      }
    });
  }

  var cEcon = document.getElementById('hc-chart-econ');
  if (cEcon) {
    var hasMargen = serie.some(function (c) { return margenNetoHa(c.data) !== null; });
    var datasets = [
      {
        type: 'bar',
        label: 'Ingreso Bruto (USD/ha)',
        data: serie.map(function (c) { return ingresoBrutoHa(c.data) || null; }),
        backgroundColor: 'rgba(232, 184, 75, 0.45)',
        borderColor: '#F5D27E',
        borderWidth: 1.5,
        borderRadius: 6
      }
    ];
    if (hasMargen) {
      datasets.push({
        type: 'bar',
        label: 'Margen Neto (USD/ha)',
        data: serie.map(function (c) { return margenNetoHa(c.data); }),
        backgroundColor: 'rgba(78, 201, 126, 0.65)',
        borderColor: '#7EE09B',
        borderWidth: 1.5,
        borderRadius: 6
      });
    }
    _chartEcon = new Chart(cEcon.getContext('2d'), {
      data: { labels: labels, datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#EDE0C4', font: { family: "'DM Sans',sans-serif", size: 11 }, usePointStyle: true } }
        },
        scales: {
          x: { grid: { color: 'rgba(237,224,196,.06)' }, ticks: { color: 'rgba(237,224,196,.78)', font: { size: 10 } } },
          y: { beginAtZero: true, grid: { color: 'rgba(237,224,196,.08)' }, ticks: { color: '#F5D27E', font: { size: 10 }, callback: function (v) { return 'USD ' + v; } } }
        }
      }
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MINI-CARD EN DASHBOARD
// ─────────────────────────────────────────────────────────────────────────────

function renderDashCard() {
  var el = document.getElementById('dash-hist-campanas-card');
  if (!el) return;
  var hist = cargar();
  var n = hist.length;
  var txt = n === 0
    ? 'Sin campañas guardadas aún'
    : n + ' campaña' + (n !== 1 ? 's' : '') + ' · última: ' + (hist[0].campana || fmtTs((hist[0] || {}).ts));
  el.innerHTML = '<div style="font-size:.72rem;opacity:.65;margin-top:.2rem">' + txt + '</div>';
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORTS GLOBALES (PREFIJO histCamp*)
// ─────────────────────────────────────────────────────────────────────────────

window.histCampGuardar = function () {
  var snap = guardarSnapshot();
  render();
  renderDashCard();
  if (typeof window.amToast === 'function') {
    window.amToast('💾 Campaña ' + (snap.cultivo || '') + ' (' + snap.campana + ') guardada en el historial', 'ok');
  }
  var btn = document.getElementById('hc-btn-guardar');
  if (btn) {
    var orig = btn.innerHTML;
    btn.innerHTML = '✅ Guardado';
    btn.disabled = true;
    setTimeout(function () { btn.innerHTML = orig; btn.disabled = false; }, 1600);
  }
};

window.histCampToggleForm = function () {
  _formAbierto = !_formAbierto;
  render();
};

window.histCampAgregarManual = function () {
  var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var campana = _gv('hc-m-camp').trim();
  var cultivo = _normCultivo(_gv('hc-m-cult'));
  var fecha   = _gv('hc-m-fecha');
  var rinde   = parseFloat(_gv('hc-m-rinde')) || 0;
  var precio  = parseFloat(_gv('hc-m-precio')) || 0;
  var costo   = parseFloat(_gv('hc-m-costo')) || 0;
  var enso    = _gv('hc-m-enso') || 'neutro';
  var estres  = parseInt(_gv('hc-m-estres'), 10) || 0;
  var notas   = _gv('hc-m-notas').trim();

  if (!cultivo) {
    if (typeof window.amToast === 'function') window.amToast('Elegí un cultivo para cargar la campaña', 'warn');
    return;
  }

  var entry = _normalizarEntrada({
    id: Date.now(),
    campana: campana || _campLabelFromFecha(fecha, Date.now()),
    lote: (lt && lt.nombre) || 'Lote',
    cultivo: cultivo,
    fechaSiem: fecha,
    enso: enso,
    etapa: rinde > 0 ? 'Cosechado' : 'Cerrada',
    pctCiclo: 100,
    diasEstres: estres,
    rendReal: rinde,
    precioQq: precio,
    costoHa: costo,
    notas: notas,
    origen: 'manual',
    ts: fecha ? new Date(fecha + 'T12:00:00').getTime() : Date.now()
  }, (lt && lt.nombre) || 'Lote');

  var hist = cargar();
  hist.unshift(entry);
  persistir(hist);
  _formAbierto = false;
  render();
  renderDashCard();
  if (typeof window.amToast === 'function') {
    window.amToast('✅ Campaña histórica ' + entry.campana + ' (' + entry.cultivo + ') agregada', 'ok');
  }
};

window.histCampFiltrar = function (cult) {
  _filtroCultivo = cult || 'TODOS';
  render();
};

window.histCampEliminar = function (id) {
  eliminar(id);
  render();
  renderDashCard();
  if (typeof window.amToast === 'function') window.amToast('Campaña eliminada del historial', 'info');
};

window.histCampEditar = function (id, campo, valor) {
  editarCampo(id, campo, valor);
};

window.histCampSyncRotacion = function () {
  var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var hist = cargar();
  if (!lt || !hist.length) {
    if (typeof window.amToast === 'function') window.amToast('Cargá al menos 1 campaña en el historial antes de sincronizar con Rotación', 'warn');
    return false;
  }
  var ultimo = hist[0];
  lt.data = lt.data || {};
  if (ultimo && ultimo.cultivo) {
    var ant = ultimo.cultivo === 'Trigo/Soja 2ª' || ultimo.cultivo === 'Cebada/Soja 2ª' ? 'Soja' : ultimo.cultivo;
    lt.data.antecesor = ant;
    var act = capturar().cultivo || 'Maíz';
    var prox = (lt.data.planificacionSiembra && lt.data.planificacionSiembra.verano && lt.data.planificacionSiembra.verano.proximaCampana && lt.data.planificacionSiembra.verano.proximaCampana.cultivo) || (act === 'Maíz' ? 'Soja' : 'Maíz');
    lt.data.rotacion = [ultimo.cultivo, act, prox, prox === 'Soja' ? 'Trigo/Soja 2ª' : 'Maíz', 'Maíz'];
    lt.data.rotacionManual = true;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amToast === 'function') window.amToast('🔄 Antecesor (' + ultimo.cultivo + ') y rotación actualizados desde el historial', 'ok');
    return true;
  }
  return false;
};

window.histCampExportCSV = function () {
  var hist = cargar();
  var actual = capturar();
  var rows = [actual].concat(hist);
  var sep = ';';
  var header = ['Campana', 'Lote', 'Cultivo', 'Fecha_Siembra', 'Rend_Est_qq', 'Rend_Real_qq', 'Precio_USD_qq', 'Ingreso_USD_ha', 'Costo_USD_ha', 'Margen_USD_ha', 'Agua_Perfil_pct', 'Dias_Estres', 'ENSO', 'N_kg_ha', 'Notas'];
  var lines = [header.join(sep)].concat(rows.map(function (d) {
    var ing = ingresoBrutoHa(d);
    var marg = margenNetoHa(d);
    return [
      d.campana || '', d.lote || '', d.cultivo || '', d.fechaSiem || '',
      d.rendP50 || '', d.rendReal || '', d.precioQq || '', ing || '', d.costoHa || '',
      marg !== null ? marg : '', d.aguaPct || '', d.diasEstres || 0, d.enso || '', d.nKgHa || '',
      String(d.notas || '').replace(/[;\r\n]/g, ' ')
    ].join(sep);
  }));
  var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'historial_campanas_' + _safeKeyPart(actual.lote) + '.csv';
  a.click();
  if (typeof window.amToast === 'function') window.amToast('📥 CSV de historial descargado', 'ok');
};

window.histCampExportPDF = function () {
  var jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
  if (!jsPDFCtor) return;
  var clean = function (s) { return String(s || '').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '').replace(/ª/g, 'a').trim(); };
  var actual = capturar();
  var hist = cargar();
  var rows = [actual].concat(hist);
  var doc = new jsPDFCtor({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(14, 34, 22);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(245, 240, 230);
  doc.setFontSize(15);
  doc.text('AgroMotor - Historial Comparativo de Campanas', 14, 12);
  doc.setFontSize(9.5);
  doc.setTextColor(180, 224, 192);
  doc.text(clean('Lote: ' + actual.lote + ' | Registros: ' + rows.length + ' | Generado: ' + new Date().toLocaleDateString('es-AR')), 14, 20);

  var y = 36;
  doc.setFontSize(9);
  doc.setTextColor(20, 40, 28);
  doc.text('Campana     Cultivo         Siembra      Est.(qq)  Real(qq)  Precio/qq  Ingreso/ha  Costo/ha  Margen/ha  ENSO', 14, y);
  y += 3;
  doc.setDrawColor(160, 180, 165);
  doc.line(14, y, 283, y);
  y += 6;

  rows.slice(0, 14).forEach(function (d, idx) {
    var ing = ingresoBrutoHa(d);
    var marg = margenNetoHa(d);
    var line = [
      (d.campana || 'Actual').padEnd(11),
      clean(d.cultivo || '-').slice(0, 14).padEnd(15),
      (d.fechaSiem || '-').slice(0, 10).padEnd(12),
      String(d.rendP50 || '-').padEnd(9),
      String(d.rendReal || '-').padEnd(9),
      String(d.precioQq ? ('USD ' + d.precioQq) : '-').padEnd(10),
      String(ing ? ('USD ' + ing) : '-').padEnd(11),
      String(d.costoHa ? ('USD ' + d.costoHa) : '-').padEnd(9),
      String(marg !== null ? ('USD ' + marg) : '-').padEnd(10),
      clean(ENSO_LABEL[_normEnso(d.enso)] || 'Neutro') + (idx === 0 ? ' [Act]' : '')
    ].join(' ');
    doc.text(line, 14, y);
    y += 7;
  });

  doc.save('historial_campanas_' + _safeKeyPart(actual.lote) + '.pdf');
  if (typeof window.amToast === 'function') window.amToast('📄 PDF de Historial descargado', 'ok');
};

window.histCampanasRender = function () {
  render();
  renderDashCard();
};

// Helpers expuestos para tests de contrato
window._histCampTestAPI = {
  capturar: capturar,
  cargar: cargar,
  normalizarEntrada: _normalizarEntrada,
  brechaPct: brechaPct,
  ingresoBrutoHa: ingresoBrutoHa,
  margenNetoHa: margenNetoHa
};

// ─────────────────────────────────────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', function () {
  setTimeout(renderDashCard, 600);
});

})(); // fin historial-campanas.js  v3.0
