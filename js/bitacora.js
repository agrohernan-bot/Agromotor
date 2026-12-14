// ════════════════════════════════════════════════════════════════════
// AGROMOTOR — bitacora.js  v2.0
// Bitácora de Campo y Labores · Cuaderno de Campo Digital
// · 2 columnas Dark Executive: Carga unificada (Actividad + Recorrida)
//   + Línea de tiempo con filtros, buscador y Órdenes de Trabajo (OT)
// · Fusión sin duplicados con lote.data.bitacora (nube Supabase)
// · Clasificación inteligente de todos los módulos + foto comprimida + GPS
// · Exportación PDF Cuaderno de Campo, CSV y Parte por WhatsApp
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';

  var LS_KEY = 'am_bitacora_v2';
  var MAX_ENTRADAS = 250;

  var TIPOS_FORM = [
    { id: 'visita',         emoji: '👁️',  label: 'Visita / Recorrida',      cat: 'recorridas' },
    { id: 'fitosanitario',  emoji: '💊',  label: 'Aplicación fitosanitaria', cat: 'labores'    },
    { id: 'fertilizacion',  emoji: '🧪',  label: 'Fertilización',            cat: 'labores'    },
    { id: 'siembra_acto',   emoji: '🌱',  label: 'Siembra',                  cat: 'labores'    },
    { id: 'cosecha_acto',   emoji: '🌾',  label: 'Cosecha',                  cat: 'economia'   },
    { id: 'incidencia',     emoji: '🚨',  label: 'Incidencia (plaga/enf.)',  cat: 'sanidad'    },
    { id: 'malezas',        emoji: '🌿',  label: 'Monitoreo de malezas',     cat: 'sanidad'    },
    { id: 'suelo_analisis', emoji: '🔬',  label: 'Análisis de suelo',        cat: 'labores'    },
    { id: 'riego',          emoji: '💦',  label: 'Riego',                    cat: 'labores'    },
    { id: 'foto',           emoji: '📸',  label: 'Registro fotográfico',     cat: 'recorridas' },
    { id: 'otro',           emoji: '📝',  label: 'Nota técnica / Otro',      cat: 'recorridas' }
  ];

  // Diccionario extendido de tipos emitidos automáticamente por módulos
  var TIPO_META = {
    visita:         { emoji: '👁️',  label: 'Visita / Recorrida',       cat: 'recorridas' },
    recorrida:      { emoji: '👁️',  label: 'Recorrida de campo',       cat: 'recorridas' },
    fitosanitario:  { emoji: '💊',  label: 'Aplicación fitosanitaria', cat: 'labores'    },
    pulverizacion:  { emoji: '💊',  label: 'Pulverización',            cat: 'labores'    },
    ot:             { emoji: '📋',  label: 'Orden de Trabajo (OT)',    cat: 'labores'    },
    fertilizacion:  { emoji: '🧪',  label: 'Fertilización',            cat: 'labores'    },
    nutricion:      { emoji: '🧪',  label: 'Plan Nutricional',         cat: 'labores'    },
    siembra_acto:   { emoji: '🌱',  label: 'Acto de siembra',          cat: 'labores'    },
    siembra:        { emoji: '🌱',  label: 'Siembra',                  cat: 'labores'    },
    cultivar:       { emoji: '🧬',  label: 'Elección de Cultivar',     cat: 'labores'    },
    cosecha_acto:   { emoji: '🌾',  label: 'Cosecha',                  cat: 'economia'   },
    cosecha:        { emoji: '🌾',  label: 'Cosecha / Cierre',         cat: 'economia'   },
    economia:       { emoji: '💰',  label: 'Economía / Gastos',        cat: 'economia'   },
    carbono:        { emoji: '🌍',  label: 'Huella de Carbono',        cat: 'satelital'  },
    suelo_analisis: { emoji: '🔬',  label: 'Análisis de suelo',        cat: 'labores'    },
    riego:          { emoji: '💦',  label: 'Riego',                    cat: 'labores'    },
    hidrico:        { emoji: '💧',  label: 'Balance Hídrico',          cat: 'satelital'  },
    satelital:      { emoji: '🛰️',  label: 'Satélite Sentinel-2',      cat: 'satelital'  },
    incidencia:     { emoji: '🚨',  label: 'Incidencia sanitaria',     cat: 'sanidad'    },
    plagas:         { emoji: '🐛',  label: 'Monitoreo de Plagas',      cat: 'sanidad'    },
    enfermedad:     { emoji: '🍄',  label: 'Alerta Sanitaria',         cat: 'sanidad'    },
    sanidad:        { emoji: '🍄',  label: 'Sanidad vegetal',          cat: 'sanidad'    },
    malezas:        { emoji: '🌿',  label: 'Malezas / Barbecho',       cat: 'sanidad'    },
    foto:           { emoji: '📸',  label: 'Registro fotográfico',     cat: 'recorridas' },
    otro:           { emoji: '📝',  label: 'Nota técnica',             cat: 'recorridas' }
  };

  var CATS_FILTRO = [
    { id: 'todas',      label: 'Todas'               },
    { id: 'recorridas', label: '👁️ Recorridas'      },
    { id: 'labores',    label: '🚜 Labores y OT'     },
    { id: 'sanidad',    label: '🌿 Sanidad / Malezas' },
    { id: 'satelital',  label: '🛰️ Satelital / Agua' },
    { id: 'economia',   label: '💰 Economía / Cosecha' }
  ];

  // Estado UI de la vista
  var _btFiltroSoloLote = true;
  var _btFiltroCat = 'todas';
  var _btSearch = '';
  var _btFormTab = 'actividad'; // 'actividad' | 'recorrida'
  var _btPendingFoto = '';
  var _btPendingGps = null;

  // ── STORAGE Y FUSIÓN CON NUBE DEL LOTE ──
  function ls(k) {
    try { return localStorage.getItem(k) || ''; } catch (_) { return ''; }
  }

  function leerEntradasLS() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function guardarEntradasLS(lista) {
    try {
      var guarda = lista.length > MAX_ENTRADAS ? lista.slice(lista.length - MAX_ENTRADAS) : lista;
      localStorage.setItem(LS_KEY, JSON.stringify(guarda));
    } catch (_) {}
  }

  function loteActivoObj() {
    try {
      return (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
    } catch (_) { return null; }
  }

  // Fusiona localStorage + lote.data.bitacora (de todos los lotes cargados) sin duplicados
  function leerEntradasFusionadas() {
    var mapa = {};
    var orden = [];
    var pushUnique = function (e, fallbackLote) {
      if (!e || typeof e !== 'object') return;
      var norm = Object.assign({}, e);
      if (!norm.loteId && fallbackLote) norm.loteId = fallbackLote.id;
      if (!norm.loteNombre && fallbackLote) norm.loteNombre = fallbackLote.nombre;
      if (!norm.fecha) norm.fecha = fechaLocal(new Date());
      if (!norm.hora) norm.hora = '00:00';
      var key = norm.id ? String(norm.id) : (norm.fecha + '|' + norm.hora + '|' + String(norm.nota || '').slice(0, 48));
      if (!mapa[key]) {
        mapa[key] = norm;
        orden.push(norm);
      }
    };

    leerEntradasLS().forEach(function (e) { pushUnique(e, null); });

    var lotes = Array.isArray(window.AM_LOTES) ? window.AM_LOTES : [];
    var act = loteActivoObj();
    if (act && !lotes.some(function (l) { return l && l.id === act.id; })) lotes = lotes.concat([act]);
    lotes.forEach(function (l) {
      if (l && l.data && Array.isArray(l.data.bitacora)) {
        l.data.bitacora.forEach(function (e) { pushUnique(e, l); });
      }
    });

    orden.sort(function (a, b) {
      var ka = String(a.fecha || '') + ' ' + String(a.hora || '00:00') + ' ' + String(a.id || '');
      var kb = String(b.fecha || '') + ' ' + String(b.hora || '00:00') + ' ' + String(b.id || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    return orden;
  }

  function agregarEntrada(entrada) {
    var lista = leerEntradasLS();
    lista.push(entrada);
    guardarEntradasLS(lista);
    guardarEntradaEnLote(entrada);
  }

  function eliminarEntrada(id) {
    var sId = String(id);
    guardarEntradasLS(leerEntradasLS().filter(function (e) { return e && String(e.id) !== sId; }));
    eliminarEntradaDeLote(sId);
    renderLista();
  }

  function guardarEntradaEnLote(entrada) {
    var lote = loteActivoObj();
    if (!lote) return;
    lote.data = lote.data || {};
    var lista = Array.isArray(lote.data.bitacora) ? lote.data.bitacora.slice() : [];
    lista = lista.filter(function (e) { return e && String(e.id) !== String(entrada.id); });
    lista.push(entrada);
    lote.data.bitacora = lista.slice(-MAX_ENTRADAS);
    lote.data.ultimaRecorrida = entrada.fecha;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  }

  function eliminarEntradaDeLote(id) {
    var sId = String(id);
    var lote = loteActivoObj();
    if (!lote || !lote.data || !Array.isArray(lote.data.bitacora)) return;
    lote.data.bitacora = lote.data.bitacora.filter(function (e) { return e && String(e.id) !== sId; });
    lote.data.ultimaRecorrida = lote.data.bitacora.length ? lote.data.bitacora[lote.data.bitacora.length - 1].fecha : '';
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  }

  // ── CLASIFICACIÓN INTELIGENTE (RESCATA ENTRADAS LEGACY "OTRO") ──
  function resolverMetaEntrada(e) {
    var t = String((e && e.tipo) || 'otro').toLowerCase();
    var nota = String((e && e.nota) || '').toLowerCase();
    var tit = String((e && e.titulo) || '').toLowerCase();

    if (t === 'otro' || !TIPO_META[t]) {
      if (nota.includes('cultivar elegido') || tit.includes('cultivar')) t = 'cultivar';
      else if (nota.includes('campaña cerrada') || nota.includes('cosecha')) t = 'cosecha';
      else if (nota.includes('balance hídrico') || nota.includes('rendimiento objetivo')) t = 'hidrico';
      else if (nota.includes('sentinel') || nota.includes('ndvi') || nota.includes('satelital')) t = 'satelital';
      else if (nota.includes('presupuesto') || nota.includes('gasto') || nota.includes('margen')) t = 'economia';
      else if (nota.includes('ot-') || nota.includes('orden de trabajo')) t = 'ot';
      else if (nota.includes('pulveriz') || nota.includes('herbicida') || nota.includes('fungicida')) t = 'fitosanitario';
      else if (nota.includes('plaga') || nota.includes('chicharrita') || nota.includes('cogollero')) t = 'plagas';
      else if (nota.includes('maleza') || nota.includes('barbecho')) t = 'malezas';
      else if (nota.includes('huella') || nota.includes('co₂') || nota.includes('carbono')) t = 'carbono';
      else if (nota.includes('nutrici') || nota.includes('fertiliz')) t = 'fertilizacion';
      else if (nota.includes('siembra')) t = 'siembra';
    }
    var base = TIPO_META[t] || TIPO_META.otro;
    return {
      id: t,
      emoji: base.emoji,
      label: (e && e.titulo) ? e.titulo : base.label,
      cat: base.cat
    };
  }

  // ── CAPTURA DE CONTEXTO AUTOMÁTICO ──
  function fechaLocal(d) {
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function diasDesde(fechaISO) {
    if (!fechaISO) return null;
    try {
      var d = new Date(String(fechaISO).slice(0, 10) + 'T12:00:00');
      if (isNaN(d)) return null;
      var hoy = new Date(); hoy.setHours(12, 0, 0, 0);
      return Math.round((hoy - d) / 86400000);
    } catch (_) { return null; }
  }

  function calcHidroPct() {
    var agua = parseFloat(ls('am_hidrico_agua_actual_mm')) || 0;
    var cap = parseFloat(ls('am_hidrico_cap_max_mm')) || 0;
    if (cap <= 0) return null;
    return Math.min(100, Math.round(agua / cap * 100));
  }

  function capturarContexto() {
    var ahora = new Date();
    var loteObj = loteActivoObj();
    var loteActivo = loteObj ? loteObj.id : ((typeof window.AM_LOTE_ACTIVO !== 'undefined') ? window.AM_LOTE_ACTIVO : '');
    var loteNombre = (loteObj && loteObj.nombre) || ls('am_lote_nombre') || 'Lote Principal';

    var elTemp = document.getElementById('sv-t6') || document.getElementById('i-temp');
    var tempStr = elTemp ? elTemp.textContent.trim() : '';
    var elEt0 = document.getElementById('sv-et0') || document.getElementById('i-et0');
    var et0Str = elEt0 ? elEt0.textContent.trim() : '';
    var elViento = document.getElementById('sv-viento') || document.getElementById('i-viento');
    var vientoStr = elViento ? elViento.textContent.trim() : '';

    var alertCount = 0;
    try { alertCount = JSON.parse(ls('am_alertas_activas') || '[]').length; } catch (_) {}

    var dLote = (loteObj && loteObj.data) || {};
    var ckLote = dLote.calcKeys || {};
    var liveH = loteObj && loteObj._hidricoLive;
    var ctxCamp = (loteObj && typeof window.amGetContextoCampania === 'function') ? window.amGetContextoCampania(loteObj) : null;
    var fechaLote = (ctxCamp && ctxCamp.fechaSiembra) || dLote.fechaSiembraReal || dLote.fechaSiembra || dLote.fecha || ckLote.am_siembra_fecha || ls('am_siembra_fecha');
    var hidroPctLive = (liveH && isFinite(liveH.pct))
      ? Math.round(liveH.pct)
      : (dLote.hydricAutomation && isFinite(dLote.hydricAutomation.current_pct) ? Math.round(dLote.hydricAutomation.current_pct) : calcHidroPct());

    return {
      id:          ahora.getTime().toString() + '_' + Math.random().toString(36).slice(2, 5),
      fecha:       fechaLocal(ahora),
      hora:        ahora.toTimeString().slice(0, 5),
      loteId:      loteActivo,
      loteNombre:  loteNombre,
      cultivo:     (ctxCamp && ctxCamp.cultivoLabel) || dLote.cultivo || ckLote.am_siembra_cultivo || ls('am_siembra_cultivo') || '',
      etapa:       ckLote.am_fen_etapa_hoy || ls('am_fen_etapa_hoy') || '',
      diasSiembra: diasDesde(fechaLote),
      coord:       dLote.coord || '',
      tempC:       tempStr,
      et0:         et0Str,
      viento:      vientoStr,
      ensoFase:    ckLote.am_enso_fase || ls('am_enso_fase') || '',
      hidroPct:    hidroPctLive,
      alertas:     alertCount
    };
  }

  function _textoDiasSiembra(d) {
    if (d === null || d === undefined || !isFinite(Number(d))) return '';
    if (d < 0) return '⏳ Pre-siembra (faltan ' + Math.abs(d) + ' d)';
    if (d === 0) return '🌱 Día de siembra';
    return '📅 Día ' + d + ' post-siembra';
  }

  // ── RENDER PRINCIPAL ──
  function renderModulo() {
    var el = document.getElementById('mod-bitacora');
    if (!el) return;

    if (window.BT_QUICK_MODE) {
      window.BT_QUICK_MODE = false;
      _btFormTab = 'recorrida';
    }

    var ctx = capturarContexto();
    el.innerHTML =
      '<div class="bt-v2-shell">' +
        _htmlHeader(ctx) +
        '<div class="bt-v2-grid">' +
          '<div class="bt-col-left">' + _htmlFormCard(ctx) + '</div>' +
          '<div class="bt-col-right">' + _htmlLista() + '</div>' +
        '</div>' +
      '</div>';

    _initFormListeners();
  }

  function _htmlHeader(ctx) {
    return (
      '<div class="bt-v2-hdr">' +
        '<div>' +
          '<div class="module-title">📓 Bitácora de <em>Campo y Labores</em> <span id="mod-lote-badge-bitacora" class="am-lote-badge" style="display:none"></span></div>' +
          '<div class="module-subtitle">Cuaderno de campo digital · Recorridas, labores, Órdenes de Trabajo, GPS y trazabilidad completa</div>' +
        '</div>' +
        '<div class="bt-hdr-actions">' +
          '<button type="button" class="dc-btn-ghost" onclick="window.btExportarCSV&&window.btExportarCSV()">📥 CSV</button>' +
          '<button type="button" class="dc-btn-ghost" onclick="window.btCompartirWA&&window.btCompartirWA()">📲 Parte WA</button>' +
          '<button type="button" class="dc-btn-wa" onclick="window.btExportarPDF&&window.btExportarPDF()">📄 PDF Cuaderno</button>' +
        '</div>' +
      '</div>'
    );
  }

  function _htmlContextStrip(ctx) {
    var pills = [];
    if (ctx.loteNombre) pills.push('<span class="bt-ctx-pill is-gold">📂 ' + _esc(ctx.loteNombre) + '</span>');
    if (ctx.cultivo) pills.push('<span class="bt-ctx-pill is-green">🌾 ' + _esc(ctx.cultivo) + '</span>');
    var dTxt = _textoDiasSiembra(ctx.diasSiembra);
    if (dTxt) pills.push('<span class="bt-ctx-pill">' + dTxt + '</span>');
    else if (ctx.etapa) pills.push('<span class="bt-ctx-pill">🌱 ' + _esc(ctx.etapa) + '</span>');
    if (ctx.tempC && ctx.tempC !== '—') pills.push('<span class="bt-ctx-pill">🌡️ ' + _esc(ctx.tempC) + '</span>');
    if (ctx.hidroPct !== null) {
      var cls = ctx.hidroPct >= 55 ? 'is-green' : ctx.hidroPct >= 30 ? 'is-gold' : 'is-bad';
      pills.push('<span class="bt-ctx-pill ' + cls + '">💧 ' + ctx.hidroPct + '% perfil</span>');
    }
    if (ctx.ensoFase) pills.push('<span class="bt-ctx-pill">🌊 ' + _esc(ctx.ensoFase) + '</span>');

    return (
      '<div class="bt-auto-strip">' +
        '<div class="bt-auto-lbl">📡 Contexto auto-capturado · ' + ctx.fecha + ' ' + ctx.hora + '</div>' +
        '<div class="bt-auto-pills">' + (pills.length ? pills.join('') : '<span class="bt-ctx-pill">Sin lote activo</span>') + '</div>' +
      '</div>'
    );
  }

  function _htmlFormCard(ctx) {
    var tiposOpts = TIPOS_FORM.map(function (t) {
      return '<option value="' + t.id + '">' + t.emoji + ' ' + _esc(t.label) + '</option>';
    }).join('');

    var isAct = _btFormTab !== 'recorrida';
    var gpsTxt = _btPendingGps
      ? ('📍 GPS capturado (' + _btPendingGps.lat.toFixed(5) + ', ' + _btPendingGps.lon.toFixed(5) + ')')
      : '📍 Adjuntar mi GPS';

    var fotoPreview = _btPendingFoto
      ? '<div class="bt-foto-prev"><img src="' + _btPendingFoto + '" alt="Adjunto"><button type="button" onclick="window.btQuitarFoto&&window.btQuitarFoto()">✕ Quitar foto</button></div>'
      : '';

    return (
      '<div class="card bt-form-shell" id="bt-quick-card">' +
        '<div class="bt-mode-switch">' +
          '<button type="button" class="bt-mode-btn' + (isAct ? ' is-active' : '') + '" onclick="window.btSetFormTab(\'actividad\')">✍️ Nueva Actividad</button>' +
          '<button type="button" class="bt-mode-btn' + (!isAct ? ' is-active' : '') + '" onclick="window.btSetFormTab(\'recorrida\')">👁️ Recorrida Rápida</button>' +
        '</div>' +

        _htmlContextStrip(ctx) +

        // TAB 1: NUEVA ACTIVIDAD / LABOR
        '<div id="bt-pane-actividad" class="' + (isAct ? '' : 'hidden') + '">' +
          '<div class="bt-form-grid2">' +
            '<div class="fg"><label>Tipo de actividad</label><select id="bt-tipo">' + tiposOpts + '</select></div>' +
            '<div class="fg"><label>Fecha</label><input type="date" id="bt-fecha" value="' + ctx.fecha + '"></div>' +
          '</div>' +
          '<div class="fg">' +
            '<label>Observaciones / Productos / Dosis <span class="bt-char-hint" id="bt-nota-count">0 / 600</span></label>' +
            '<textarea id="bt-nota" maxlength="600" rows="3" placeholder="Ej: Aplicación pre-emergente con Atrazina 2 L + S-Metolacloro 1,2 L/ha, humedad buena en superficie…"></textarea>' +
          '</div>' +
          '<div class="bt-attach-row">' +
            '<label class="bt-attach-btn">📸 Foto de campo<input type="file" id="bt-foto-input" accept="image/*" capture="environment" style="display:none" onchange="window.btOnFotoChange&&window.btOnFotoChange(this)"></label>' +
            '<button type="button" id="bt-gps-btn" class="bt-attach-btn' + (_btPendingGps ? ' is-ok' : '') + '" onclick="window.btCapturarGPS&&window.btCapturarGPS()">' + gpsTxt + '</button>' +
          '</div>' +
          fotoPreview +
          '<button type="button" id="bt-guardar" class="btn btn-p bt-btn-submit" onclick="window.btGuardar()">💾 Guardar entrada en Bitácora</button>' +
        '</div>' +

        // TAB 2: RECORRIDA RÁPIDA DE CAMPO
        '<div id="bt-pane-recorrida" class="' + (!isAct ? '' : 'hidden') + '">' +
          '<div class="bt-form-grid2">' +
            _quickSelect('btq-estado',    'Estado general', ['Bueno', 'Regular', 'Comprometido']) +
            _quickSelect('btq-stand',     'Stand / Implantación', ['Uniforme', 'Manchoneado', 'Bajo']) +
            _quickSelect('btq-malezas',   'Malezas',        ['Sin novedad', 'Presencia baja', 'Presencia media/alta']) +
            _quickSelect('btq-sanidad',   'Sanidad',        ['Sin síntomas', 'Monitorear', 'Intervenir']) +
            _quickSelect('btq-agua',      'Agua visual',    ['Adecuada', 'Justa', 'Déficit visible']) +
            _quickSelect('btq-prioridad', 'Prioridad',      ['Seguimiento', 'Atención', 'Alta']) +
          '</div>' +
          '<div class="fg" style="margin-top:.65rem">' +
            '<label>Nota breve de campo</label>' +
            '<textarea id="btq-nota" maxlength="320" rows="2" placeholder="Observación puntual del recorrido…"></textarea>' +
          '</div>' +
          '<div class="bt-attach-row">' +
            '<label class="bt-attach-btn">📸 Foto rápida<input type="file" accept="image/*" capture="environment" style="display:none" onchange="window.btOnFotoChange&&window.btOnFotoChange(this)"></label>' +
            '<button type="button" class="bt-attach-btn' + (_btPendingGps ? ' is-ok' : '') + '" onclick="window.btCapturarGPS&&window.btCapturarGPS()">' + gpsTxt + '</button>' +
          '</div>' +
          fotoPreview +
          '<button type="button" id="btq-guardar" class="btn btn-p bt-btn-submit" onclick="window.btGuardarRecorridaRapida()">👁️ Guardar recorrida de campo</button>' +
        '</div>' +
      '</div>'
    );
  }

  function _quickSelect(id, label, opts) {
    return (
      '<div class="fg" style="margin:0">' +
        '<label>' + _esc(label) + '</label>' +
        '<select id="' + id + '">' +
          opts.map(function (o) { return '<option value="' + _esc(o) + '">' + _esc(o) + '</option>'; }).join('') +
        '</select>' +
      '</div>'
    );
  }

  // ── LISTA, FILTROS, KPIs Y ÓRDENES DE TRABAJO ──
  function _filtrarEntradas() {
    var loteAct = loteActivoObj();
    var todas = leerEntradasFusionadas().slice().reverse();
    var base = (_btFiltroSoloLote && loteAct)
      ? todas.filter(function (e) { return e.loteId === loteAct.id || (!e.loteId && e.loteNombre === loteAct.nombre); })
      : todas;

    var q = _btSearch.trim().toLowerCase();
    var filtradas = base.filter(function (e) {
      var meta = resolverMetaEntrada(e);
      if (_btFiltroCat !== 'todas' && meta.cat !== _btFiltroCat) return false;
      if (q) {
        var hay = (meta.label + ' ' + (e.nota || '') + ' ' + (e.loteNombre || '') + ' ' + (e.cultivo || '') + ' ' + (e.fecha || '')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return { todas: todas, base: base, filtradas: filtradas, loteAct: loteAct };
  }

  function _htmlOTsLote(loteAct) {
    if (!loteAct || !loteAct.data || !Array.isArray(loteAct.data.ordenesTrabajo) || !loteAct.data.ordenesTrabajo.length) return '';
    var ots = loteAct.data.ordenesTrabajo.slice().reverse();
    var pendientes = ots.filter(function (o) { return o && o.estado !== 'confirmada' && o.estado !== 'ejecutada'; });
    var itemsHtml = ots.slice(0, 5).map(function (o) {
      var done = o.estado === 'confirmada' || o.estado === 'ejecutada';
      var fecha = String(o.creadaAt || o.fecha || '').slice(0, 10);
      var prodTxt = Array.isArray(o.productos) && o.productos.length
        ? o.productos.map(function (p) { return (p.nombre || p.producto || '') + (p.dosis ? ' (' + p.dosis + ')' : ''); }).join(' · ')
        : (o.notas || o.tipo || 'Labor asignada');
      return (
        '<div class="bt-ot-item ' + (done ? 'is-done' : 'is-open') + '">' +
          '<div class="bt-ot-main">' +
            '<div class="bt-ot-top"><strong>' + _esc(o.id || 'OT') + ' · ' + _esc(o.tipo || 'Labor') + '</strong><span class="bt-ot-badge">' + (done ? '✓ Ejecutada' : '⏳ Pendiente') + '</span></div>' +
            '<div class="bt-ot-desc">' + _esc(prodTxt) + '</div>' +
            '<div class="bt-ot-meta">' + _esc(fecha) + (o.superficieHa ? ' · ' + o.superficieHa + ' ha' : '') + '</div>' +
          '</div>' +
          (!done
            ? '<button type="button" class="bt-ot-btn" onclick="window.btMarcarOTHecha&&window.btMarcarOTHecha(\'' + _esc(o.id) + '\')">✓ Confirmar</button>'
            : '') +
        '</div>'
      );
    }).join('');

    return (
      '<div class="card bt-ots-card">' +
        '<div class="card-title">📋 Órdenes de Trabajo del Lote <span class="bt-ot-count">' + pendientes.length + ' pendiente(s)</span></div>' +
        '<div class="bt-ot-list">' + itemsHtml + '</div>' +
      '</div>'
    );
  }

  function _htmlLista() {
    var st = _filtrarEntradas();
    var base = st.base;
    var entradas = st.filtradas;
    var loteAct = st.loteAct;

    var nRec = base.filter(function (e) { return resolverMetaEntrada(e).cat === 'recorridas'; }).length;
    var nLab = base.filter(function (e) { return resolverMetaEntrada(e).cat === 'labores'; }).length;
    var otsPend = (loteAct && loteAct.data && Array.isArray(loteAct.data.ordenesTrabajo))
      ? loteAct.data.ordenesTrabajo.filter(function (o) { return o && o.estado !== 'confirmada' && o.estado !== 'ejecutada'; }).length
      : 0;

    var kpisHtml =
      '<div class="bt-kpi4">' +
        '<div class="bt-kpi"><span>Registros</span><strong>' + base.length + '</strong></div>' +
        '<div class="bt-kpi"><span>Recorridas</span><strong>' + nRec + '</strong></div>' +
        '<div class="bt-kpi"><span>Labores / Plan</span><strong>' + nLab + '</strong></div>' +
        '<div class="bt-kpi ' + (otsPend > 0 ? 'is-warn' : 'is-ok') + '"><span>OTs Abiertas</span><strong>' + otsPend + '</strong></div>' +
      '</div>';

    var scopeBar = loteAct
      ? ('<div class="bt-scope-row">' +
          '<div class="bt-scope-btns">' +
            '<button type="button" class="bt-scope-btn' + (_btFiltroSoloLote ? ' is-active' : '') + '" onclick="window.btSetFiltroLote(true)">📂 Solo ' + _esc(loteAct.nombre || 'lote activo') + '</button>' +
            '<button type="button" class="bt-scope-btn' + (!_btFiltroSoloLote ? ' is-active' : '') + '" onclick="window.btSetFiltroLote(false)">🗂️ Todos (' + st.todas.length + ')</button>' +
          '</div>' +
          '<input type="search" id="bt-search-inp" class="bt-search-inp" value="' + _esc(_btSearch) + '" placeholder="🔍 Buscar producto, nota, cultivar…" oninput="window.btSetSearch(this.value)">' +
        '</div>')
      : '';

    var catBar =
      '<div class="bt-cat-chips">' +
        CATS_FILTRO.map(function (c) {
          return '<button type="button" class="bt-cat-chip' + (_btFiltroCat === c.id ? ' is-active' : '') + '" onclick="window.btSetCat(\'' + c.id + '\')">' + c.label + '</button>';
        }).join('') +
        '<span class="bt-count-lbl">' + entradas.length + ' reg.</span>' +
      '</div>';

    var bodyHtml = '';
    if (!entradas.length) {
      bodyHtml =
        '<div class="bt-empty">' +
          '<div style="font-size:2.2rem;margin-bottom:.45rem">📓</div>' +
          '<strong>Sin registros para este filtro</strong>' +
          '<span>Cargá tu primera recorrida o actividad desde el panel izquierdo.</span>' +
        '</div>';
    } else {
      var porFecha = {};
      entradas.forEach(function (e) {
        var f = e.fecha || 'Sin fecha';
        if (!porFecha[f]) porFecha[f] = [];
        porFecha[f].push(e);
      });
      bodyHtml = '<div class="bt-timeline">' + Object.keys(porFecha).map(function (fecha) {
        return '<div class="bt-fecha-sep">' + _esc(_labelFecha(fecha)) + '</div>' +
          porFecha[fecha].map(_htmlEntrada).join('');
      }).join('') + '</div>';
    }

    return (
      '<div id="bt-lista-wrap">' +
        kpisHtml +
        _htmlOTsLote(loteAct) +
        '<div class="card bt-list-card">' +
          scopeBar +
          catBar +
          bodyHtml +
        '</div>' +
      '</div>'
    );
  }

  function _htmlEntrada(e) {
    var meta = resolverMetaEntrada(e);
    var chips = [];
    if (e.cultivo) chips.push('🌾 ' + _esc(e.cultivo));
    var dTxt = _textoDiasSiembra(e.diasSiembra);
    if (dTxt) chips.push(dTxt);
    else if (e.etapa) chips.push('🌱 ' + _esc(e.etapa));
    if (e.tempC && e.tempC !== '—') chips.push('🌡️ ' + _esc(e.tempC));
    if (e.hidroPct !== null && e.hidroPct !== undefined) {
      var hc = e.hidroPct >= 55 ? '#7FE09E' : e.hidroPct >= 30 ? '#F5C469' : '#F29D72';
      chips.push('<span style="color:' + hc + '">💧 ' + e.hidroPct + '%</span>');
    }
    if (e.ensoFase) chips.push('🌊 ' + _esc(e.ensoFase));

    var lat = (e.gps && e.gps.lat) || (e.extra && e.extra.lat);
    var lon = (e.gps && e.gps.lon) || (e.extra && e.extra.lon);
    var gpsHtml = (isFinite(Number(lat)) && isFinite(Number(lon)))
      ? '<a class="bt-gps-link" href="https://maps.google.com/?q=' + Number(lat).toFixed(5) + ',' + Number(lon).toFixed(5) + '" target="_blank" rel="noopener">📍 GPS ' + Number(lat).toFixed(4) + ', ' + Number(lon).toFixed(4) + ' ↗</a>'
      : '';

    var fotoHtml = e.foto
      ? '<div class="bt-entry-foto"><img src="' + e.foto + '" alt="Foto campo" onclick="window.open(this.src,\'_blank\')"></div>'
      : '';

    return (
      '<div class="bt-entry cat-' + meta.cat + '">' +
        '<div class="bt-entry-hdr">' +
          '<div class="bt-entry-ico">' + meta.emoji + '</div>' +
          '<div class="bt-entry-title-wrap">' +
            '<div class="bt-entry-title">' + _esc(meta.label) + '</div>' +
            '<div class="bt-entry-sub">📂 ' + _esc(e.loteNombre || '—') + ' · ' + _esc(e.hora || '') + ' ' + gpsHtml + '</div>' +
          '</div>' +
          '<button type="button" class="bt-del-btn" onclick="window.btEliminar(\'' + _esc(e.id) + '\')" title="Eliminar entrada">✕</button>' +
        '</div>' +
        (chips.length ? '<div class="bt-entry-meta">' + chips.join(' · ') + '</div>' : '') +
        _htmlSiembraSnapshot(e) +
        (e.nota ? '<div class="bt-entry-nota">' + _esc(e.nota) + '</div>' : '') +
        fotoHtml +
      '</div>'
    );
  }

  function _htmlSiembraSnapshot(e) {
    var snap = e && (e.siembraSnapshot || e.snapshotPostSiembra);
    if (!snap) return '';
    var p = snap.postSiembra || snap;
    var chips = [];
    if (p.profundidadCm !== null && p.profundidadCm !== undefined) chips.push(['Profundidad', p.profundidadCm + ' cm']);
    if (p.humedadPercibida) chips.push(['Humedad', p.humedadPercibida]);
    if (p.calidadTapado) chips.push(['Tapado', p.calidadTapado]);
    if (p.standEsperado !== null && p.standEsperado !== undefined) chips.push(['Stand', p.standEsperado + (p.standUnidad ? ' ' + p.standUnidad : '')]);
    if (!chips.length && !p.observaciones && !p.maquinaObs) return '';
    return (
      '<div class="bt-snap-box">' +
        '<div class="bt-snap-ttl">🌱 Snapshot post-siembra</div>' +
        (chips.length ? '<div class="bt-snap-grid">' + chips.map(function (c) {
          return '<div><span>' + _esc(c[0]) + '</span><strong>' + _esc(c[1]) + '</strong></div>';
        }).join('') + '</div>' : '') +
      '</div>'
    );
  }

  function _labelFecha(fechaISO) {
    var hoy = fechaLocal(new Date());
    var ayer = fechaLocal(new Date(Date.now() - 86400000));
    if (fechaISO === hoy) return 'Hoy · ' + fechaISO;
    if (fechaISO === ayer) return 'Ayer · ' + fechaISO;
    return fechaISO;
  }

  function renderLista() {
    var el = document.getElementById('mod-bitacora');
    if (!el) return;
    var wrap = el.querySelector('#bt-lista-wrap');
    if (!wrap) { renderModulo(); return; }
    var searchHadFocus = document.activeElement && document.activeElement.id === 'bt-search-inp';
    var selPos = searchHadFocus ? document.activeElement.selectionStart : null;
    var tmp = document.createElement('div');
    tmp.innerHTML = _htmlLista();
    var newWrap = tmp.firstElementChild;
    if (newWrap && wrap.parentNode) {
      wrap.parentNode.replaceChild(newWrap, wrap);
      if (searchHadFocus) {
        var inp = document.getElementById('bt-search-inp');
        if (inp) { inp.focus(); if (selPos != null) inp.setSelectionRange(selPos, selPos); }
      }
    } else {
      renderModulo();
    }
  }

  function _initFormListeners() {
    var ta = document.getElementById('bt-nota');
    var cnt = document.getElementById('bt-nota-count');
    if (ta && cnt) {
      ta.addEventListener('input', function () {
        cnt.textContent = ta.value.length + ' / 600';
      });
    }
  }

  // ── ACCIONES DE FORMULARIO, GPS, FOTO Y OTs ──
  window.btSetFormTab = function (tab) {
    _btFormTab = tab === 'recorrida' ? 'recorrida' : 'actividad';
    renderModulo();
  };

  window.btSetFiltroLote = function (soloLote) { _btFiltroSoloLote = !!soloLote; renderLista(); };
  window.btSetCat = function (cat) { _btFiltroCat = cat || 'todas'; renderLista(); };
  window.btSetSearch = function (val) { _btSearch = String(val || ''); renderLista(); };

  window.btCapturarGPS = function () {
    if (!navigator.geolocation) {
      if (typeof window.amToast === 'function') window.amToast('Este dispositivo no soporta GPS.', 'warn');
      return;
    }
    navigator.geolocation.getCurrentPosition(function (pos) {
      _btPendingGps = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      renderModulo();
      if (typeof window.amToast === 'function') window.amToast('📍 GPS capturado para la entrada', 'ok');
    }, function () {
      if (typeof window.amToast === 'function') window.amToast('No se pudo obtener ubicación GPS.', 'warn');
    }, { enableHighAccuracy: true, timeout: 8000 });
  };

  window.btOnFotoChange = function (input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        var maxDim = 900;
        var w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        _btPendingFoto = canvas.toDataURL('image/jpeg', 0.72);
        renderModulo();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };

  window.btQuitarFoto = function () {
    _btPendingFoto = '';
    renderModulo();
  };

  window.btGuardar = function () {
    var tipoEl = document.getElementById('bt-tipo');
    var notaEl = document.getElementById('bt-nota');
    var fechaEl = document.getElementById('bt-fecha');
    if (!tipoEl) return;

    var ctx = capturarContexto();
    var entrada = Object.assign({}, ctx, {
      fecha: (fechaEl && fechaEl.value) || ctx.fecha,
      tipo: tipoEl.value,
      nota: notaEl ? notaEl.value.trim() : ''
    });
    if (_btPendingFoto) entrada.foto = _btPendingFoto;
    if (_btPendingGps) entrada.gps = _btPendingGps;

    agregarEntrada(entrada);
    _btPendingFoto = '';
    _btPendingGps = null;
    if (typeof window.amToast === 'function') window.amToast('💾 Entrada guardada en Bitácora', 'ok');
    renderModulo();
    if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
  };

  window.btGuardarRecorridaRapida = function () {
    var ctx = capturarContexto();
    var get = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var notaLibre = get('btq-nota').trim();
    var quick = {
      estado: get('btq-estado'),
      stand: get('btq-stand'),
      malezas: get('btq-malezas'),
      sanidad: get('btq-sanidad'),
      agua: get('btq-agua'),
      prioridad: get('btq-prioridad')
    };
    var resumen = [
      'Estado: ' + quick.estado,
      'Stand: ' + quick.stand,
      'Malezas: ' + quick.malezas,
      'Sanidad: ' + quick.sanidad,
      'Agua: ' + quick.agua,
      'Prioridad: ' + quick.prioridad
    ].join(' · ');
    var entrada = Object.assign({}, ctx, {
      tipo: 'visita',
      titulo: 'Recorrida rápida de campo',
      nota: notaLibre ? resumen + '. ' + notaLibre : resumen,
      quick: quick
    });
    if (_btPendingFoto) entrada.foto = _btPendingFoto;
    if (_btPendingGps) entrada.gps = _btPendingGps;

    agregarEntrada(entrada);
    _btPendingFoto = '';
    _btPendingGps = null;
    if (typeof window.amToast === 'function') window.amToast('👁️ Recorrida rápida guardada en Bitácora', 'ok');
    renderModulo();
    if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
  };

  window.btMarcarOTHecha = function (otId) {
    var lote = loteActivoObj();
    if (!lote || !lote.data || !Array.isArray(lote.data.ordenesTrabajo)) return;
    var ot = lote.data.ordenesTrabajo.find(function (o) { return o && String(o.id) === String(otId); });
    if (!ot) return;
    ot.estado = 'confirmada';
    ot.confirmadaAt = new Date().toISOString();
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    window.amBitacoraAgregar({
      tipo: 'ot',
      titulo: 'OT Confirmada · ' + ot.id,
      nota: 'Labor ejecutada y confirmada: ' + (ot.tipo || 'Orden de trabajo') + (ot.notas ? ' — ' + ot.notas : '')
    });
    renderLista();
    if (typeof window.amToast === 'function') window.amToast('✓ ' + ot.id + ' confirmada como ejecutada', 'ok');
  };

  window.btEliminar = function (id) { eliminarEntrada(id); };

  // ── EXPORTACIÓN CUADERNO DE CAMPO (PDF / CSV / WHATSAPP) ──
  window.btExportarCSV = function () {
    var entradas = _filtrarEntradas().filtradas;
    if (!entradas.length) {
      if (typeof window.amToast === 'function') window.amToast('No hay registros para exportar.', 'warn');
      return;
    }
    var cols = ['Fecha', 'Hora', 'Lote', 'Cultivo', 'Tipo', 'Agua Perfil (%)', 'Nota'];
    var rows = entradas.map(function (e) {
      var meta = resolverMetaEntrada(e);
      return [
        e.fecha || '', e.hora || '', e.loteNombre || '', e.cultivo || '',
        meta.label, e.hidroPct != null ? e.hidroPct : '',
        '"' + String(e.nota || '').replace(/"/g, '""') + '"'
      ].join(';');
    });
    var csv = '\uFEFF' + [cols.join(';')].concat(rows).join('\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'AgroMotor_Bitacora_' + fechaLocal(new Date()) + '.csv';
    a.click(); URL.revokeObjectURL(url);
  };

  window.btCompartirWA = function () {
    var st = _filtrarEntradas();
    var lote = st.loteAct;
    var top = st.filtradas.slice(0, 6);
    var lines = [
      '📓 *AgroMotor — Parte de Bitácora*',
      '📍 Lote: *' + ((lote && lote.nombre) || 'Todos los lotes') + '* (' + st.filtradas.length + ' registros)'
    ];
    top.forEach(function (e) {
      var m = resolverMetaEntrada(e);
      lines.push('• *' + (e.fecha || '') + '* [' + m.label + ']: ' + String(e.nota || 'Sin nota').slice(0, 120));
    });
    window.open('https://wa.me/?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
  };

  window.btExportarPDF = function () {
    var st = _filtrarEntradas();
    var entradas = st.filtradas;
    if (!entradas.length) {
      if (typeof window.amToast === 'function') window.amToast('No hay registros para exportar a PDF.', 'warn');
      return;
    }
    var jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor) {
      if (typeof window.amToast === 'function') window.amToast('Cargando motor PDF — probá en 2 segundos', 'warn');
      return;
    }
    var clean = function (s) {
      return String(s == null ? '' : s).replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '').replace(/[·•]/g, '-').replace(/—|–/g, '-').trim();
    };
    var lote = st.loteAct;
    var doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(12, 26, 17);
    doc.rect(0, 0, 210, 28, 'F');
    doc.setTextColor(245, 240, 230);
    doc.setFontSize(15);
    doc.text('AgroMotor - Cuaderno de Campo (Bitacora de Labores)', 14, 13);
    doc.setFontSize(9);
    doc.setTextColor(168, 224, 184);
    doc.text(clean('Lote: ' + ((lote && lote.nombre) || 'Todos') + ' | Registros: ' + entradas.length + ' | Emitido: ' + fechaLocal(new Date())), 14, 21);

    var y = 37;
    doc.setTextColor(24, 34, 26);
    entradas.slice(0, 60).forEach(function (e) {
      var meta = resolverMetaEntrada(e);
      if (y > 268) { doc.addPage(); y = 20; }
      doc.setFontSize(9.5); doc.setFont('helvetica', 'bold');
      doc.text(clean((e.fecha || '') + ' ' + (e.hora || '') + '  |  ' + meta.label + '  (' + (e.loteNombre || '') + ')'), 14, y);
      y += 5;
      doc.setFontSize(8.5); doc.setFont('helvetica', 'normal');
      var txt = clean(e.nota || 'Actividad registrada sin observaciones.');
      var lines = doc.splitTextToSize(txt, 180);
      lines.forEach(function (l) {
        if (y > 274) { doc.addPage(); y = 20; }
        doc.text(l, 16, y); y += 4.5;
      });
      y += 3;
    });
    doc.save('AgroMotor_Cuaderno_Campo_' + fechaLocal(new Date()) + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 PDF Cuaderno de Campo descargado', 'ok');
  };

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  window.bitacoraRender = renderModulo;
  window.amBitacoraResolverMeta = resolverMetaEntrada;
  window.amBitacoraAgregar = function (opts) {
    opts = opts || {};
    var ctx = capturarContexto();
    var entrada = Object.assign({}, ctx, {
      tipo: opts.tipo || 'otro',
      nota: (opts.nota || '').trim()
    });
    if (opts.titulo) entrada.titulo = String(opts.titulo).trim();
    if (opts.quick) entrada.quick = opts.quick;
    if (opts.extra && typeof opts.extra === 'object') entrada.extra = opts.extra;
    if (opts.foto) entrada.foto = opts.foto;
    if (opts.gps) entrada.gps = opts.gps;
    agregarEntrada(entrada);
    if (document.getElementById('bt-lista-wrap')) renderLista();
    if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
    return entrada;
  };

  document.addEventListener('DOMContentLoaded', function () {
    var el = document.getElementById('mod-bitacora');
    if (el && el.classList.contains('active')) renderModulo();
  });

  window.addEventListener('am:modulo-activado', function (e) {
    if (e.detail && e.detail.mod === 'bitacora') {
      renderModulo();
      if (typeof window.amActualizarBadgesLote === 'function') window.amActualizarBadgesLote();
    }
  });
})();
