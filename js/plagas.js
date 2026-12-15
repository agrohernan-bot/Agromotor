// ════════════════════════════════════════════════════════
// AGROMOTOR — js/plagas.js  v2.0
// Manejo Integrado de Plagas (MIP) · INTA · IRAC Oficial · SENASA
//
// Capacidades:
//   1. Modo Pre-siembra / Implantación ACTIVO (plagas de suelo + curasemilla + alerta Maíz tardío/Chicharrita)
//   2. Catálogo completo: Soja (6), Maíz (5 + Chicharrita), Trigo (3), Cebada (3), Girasol (3), Sorgo (4)
//   3. Evaluador rápido de Umbral de Daño Económico (UDE) con persistencia en lote.data.plagasMonitoreo
//   4. Recetas insecticidas vigentes (IRAC 28, 5, 4A+3A, 4C, 6, 18) + Radar de rotación IRAC
//   5. Clima vía proxy unificado amOpenMeteo + Heatmap 7 días Dark Executive
// ════════════════════════════════════════════════════════

(function () {
  window.AM = window.AM || {};
  window.AM.plagas = {};

  var RADIO_KM = 80;
  var sb = (typeof AM_SB !== 'undefined') ? AM_SB : null;
  var supabaseActivo = sb !== null;

  var INTA_ZONAS = [
    { nombre: 'Marcos Juárez',          lat: -32.70, lon: -62.10 },
    { nombre: 'Pergamino',              lat: -33.89, lon: -60.57 },
    { nombre: 'Paraná',                 lat: -31.75, lon: -60.48 },
    { nombre: 'Oliveros',               lat: -32.55, lon: -60.87 },
    { nombre: 'Manfredi',               lat: -31.83, lon: -63.77 },
    { nombre: 'Anguil',                 lat: -36.53, lon: -64.02 },
    { nombre: 'Bordenave',              lat: -37.84, lon: -63.01 },
    { nombre: 'Balcarce',               lat: -37.75, lon: -58.30 },
    { nombre: 'General Villegas',       lat: -35.03, lon: -63.02 },
    { nombre: 'Reconquista',            lat: -29.15, lon: -59.65 },
    { nombre: 'Corrientes',             lat: -27.47, lon: -58.83 },
    { nombre: 'Salta',                  lat: -24.78, lon: -65.42 },
    { nombre: 'Concepción del Uruguay', lat: -32.48, lon: -58.23 },
    { nombre: 'Concordia',              lat: -31.39, lon: -58.02 }
  ];

  var gState = { selectedSev: 0, simVE: false, ultimoCtx: null };

  // ═══════════════════════════════════════════════════════════════
  // UTILS
  // ═══════════════════════════════════════════════════════════════
  function today() { return new Date().toISOString().slice(0, 10); }
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371, dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function riskClass(score) {
    if (score >= 65) return 'high';
    if (score >= 35) return 'med';
    if (score > 0)   return 'low';
    return 'none';
  }
  function riskLabel(rc) {
    return { high: 'PRESIÓN ALTA', med: 'PRESIÓN MEDIA', low: 'PRESIÓN BAJA', none: 'SIN PRESIÓN' }[rc] || 'SIN DATOS';
  }
  function stageInVuln(code, arr) { return Array.isArray(arr) && arr.indexOf(code) !== -1; }

  function nearestIntaZona(lat, lon) {
    var best = INTA_ZONAS[0], bestD = Infinity;
    INTA_ZONAS.forEach(function (z) {
      var d = haversineKm(lat, lon, z.lat, z.lon);
      if (d < bestD) { bestD = d; best = z; }
    });
    return { zona: best, distKm: Math.round(bestD) };
  }

  function diasDesdeHoy(dateStr) {
    var d = new Date(dateStr + 'T12:00:00'), now = new Date();
    now.setHours(12, 0, 0, 0);
    return Math.round((now - d) / (1000 * 60 * 60 * 24));
  }

  function formatFecha(dateStr) {
    if (!dateStr || dateStr.indexOf('-') === -1) return dateStr || '—';
    var p = dateStr.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  function sevLabel(s) {
    return ['', 'Leve', 'Moderado', 'Importante', 'Severo', 'Explosión'][s] || s;
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ═══════════════════════════════════════════════════════════════
  // CONTEXTO DEL LOTE ACTIVO
  // ═══════════════════════════════════════════════════════════════
  function normCultivoAM(cultivo) {
    var s = String(cultivo || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    if (/ma.z/.test(s)) return 'maiz';
    if (s.indexOf('cebada') >= 0) return 'cebada';
    if (s.indexOf('trigo') >= 0) return 'trigo';
    if (s.indexOf('girasol') >= 0) return 'girasol';
    if (s.indexOf('sorgo') >= 0) return 'sorgo';
    if (s.indexOf('soja') >= 0) return 'soja';
    return s;
  }

  function labelCultivoAM(c) {
    return { soja: 'Soja', maiz: 'Maíz', trigo: 'Trigo', cebada: 'Cebada', girasol: 'Girasol', sorgo: 'Sorgo' }[c] || c;
  }

  function grupoCultivoAM(cultivo) {
    var c = normCultivoAM(cultivo);
    if (['trigo', 'cebada', 'colza'].indexOf(c) >= 0) return 'invierno';
    if (['soja', 'maiz', 'girasol', 'sorgo'].indexOf(c) >= 0) return 'verano';
    return '';
  }

  function loteActivoAM() {
    try {
      if (typeof window.amGetLoteActivo === 'function') return window.amGetLoteActivo();
      return (window.AM_LOTES || []).find(function (l) { return String(l.id) === String(window.AM_LOTE_ACTIVO); }) || null;
    } catch (e) { return null; }
  }

  function fechaSiembraLoteAM(lote, cultivo) {
    var d = (lote && lote.data) || {};
    var ck = d.calcKeys || {};
    var planes = d.planificacionSiembra || {};
    var grupo = grupoCultivoAM(cultivo || d.cultivo || ck['am_siembra_cultivo'] || '');
    var plan = grupo ? (planes[grupo] || {}) : {};
    if (grupo && typeof window.amGetFechaSiembraGrupo === 'function') {
      var fechaGrupo = window.amGetFechaSiembraGrupo(lote, grupo);
      if (fechaGrupo) return fechaGrupo;
    }
    return plan.fechaSiembraConf || plan.fechaSiembraPlan
      || d.fechaSiembraConf || d.fechaSiembraPlan || d.fechaSiembra || d.fecha || ck['am_siembra_fecha'] || ''
      || (planes.invierno && (planes.invierno.fechaSiembraConf || planes.invierno.fechaSiembraPlan)) || ''
      || (planes.verano && (planes.verano.fechaSiembraConf || planes.verano.fechaSiembraPlan)) || '';
  }

  function coordsLoteAM(lote) {
    var d = (lote && lote.data) || {};
    if (d.coord) {
      var p = String(d.coord).replace(/\s/g, '').split(',');
      if (p.length >= 2) return { lat: parseFloat(p[0]), lon: parseFloat(p[1]) };
    }
    if (Array.isArray(d.polygon) && d.polygon.length) {
      var sLat = 0, sLon = 0;
      d.polygon.forEach(function (p2) { sLat += parseFloat(p2.lat) || 0; sLon += parseFloat(p2.lng) || 0; });
      return { lat: sLat / d.polygon.length, lon: sLon / d.polygon.length };
    }
    if (d.geojson && d.geojson.geometry && Array.isArray(d.geojson.geometry.coordinates)) {
      var ring = d.geojson.geometry.coordinates[0] || [];
      if (ring.length) {
        var rLat = 0, rLon = 0;
        ring.forEach(function (c) { rLat += parseFloat(c[1]) || 0; rLon += parseFloat(c[0]) || 0; });
        return { lat: rLat / ring.length, lon: rLon / ring.length };
      }
    }
    return null;
  }

  function setContextoPlagas(lote, cultivo, fecha) {
    var form = document.getElementById('plagas-input-card');
    var ctx = document.getElementById('plagas-contexto-lote');
    if (form) form.style.display = 'none';
    if (!ctx) return;
    var d = (lote && lote.data) || {};
    var sueloTex = d['sg-textura'] || (d.calcKeys && d.calcKeys['am_siembra_suelo']) || d.suelo || '';
    var haVal = d.ha || d.superficie || '';
    var dias = fecha ? diasDesdeHoy(fecha) : null;
    var estadoPill = dias !== null
      ? (dias < 0 ? '<span class="plg-ctx-pill is-amber">⏳ Pre-siembra · faltan ' + Math.abs(dias) + ' d</span>'
                  : '<span class="plg-ctx-pill is-green">🌱 Día ' + dias + ' post-siembra</span>')
      : '';

    ctx.innerHTML =
      '<div class="plg-ctx-bar">' +
        '<div class="plg-ctx-pills">' +
          '<span class="plg-ctx-pill is-strong">📂 ' + escHtml(lote ? lote.nombre : 'Lote activo') + '</span>' +
          '<span class="plg-ctx-pill is-green">🌾 ' + escHtml(cultivo || '-') + '</span>' +
          '<span class="plg-ctx-pill">📅 Siembra ' + escHtml(fecha || '-') + '</span>' +
          (haVal ? '<span class="plg-ctx-pill">' + escHtml(haVal) + ' ha</span>' : '') +
          (sueloTex ? '<span class="plg-ctx-pill">' + escHtml(sueloTex) + '</span>' : '') +
          estadoPill +
        '</div>' +
        '<button type="button" class="btn btn-s btn-sm" onclick="amAnalizarPlagas()">🔄 Actualizar</button>' +
      '</div>';
  }

  window.plagasPrepararAutoLote = function () {
    var lote = loteActivoAM();
    var d = (lote && lote.data) || {};
    var ctxCamp = lote && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    var cultivo = normCultivoAM((ctxCamp && (ctxCamp.cultivo || ctxCamp.cultivoLabel)) || d.cultivo || (d.calcKeys || {})['am_siembra_cultivo'] || (document.getElementById('s-cultivo') || {}).value || 'soja');
    if (!PESTS[cultivo]) cultivo = 'soja';
    var fecha = (ctxCamp && ctxCamp.fechaSiembra) || fechaSiembraLoteAM(lote, cultivo) || (document.getElementById('s-fecha') || {}).value || '';
    var pfEl = document.getElementById('plagas-siembra');
    if (pfEl && fecha) pfEl.value = fecha;
    setContextoPlagas(lote, cultivo, fecha);
  };

  // ═══════════════════════════════════════════════════════════════
  // FENOLOGÍA (6 cultivos incluyendo Cebada y Sorgo)
  // ═══════════════════════════════════════════════════════════════
  var PHENOLOGY = {
    soja: { base: 10, icon: '🫘', stages: [
      { gdd: 0, code: 'VE', name: 'Emergencia' }, { gdd: 120, code: 'V2', name: 'V2' },
      { gdd: 280, code: 'V4', name: 'V4' }, { gdd: 450, code: 'V6', name: 'V6' },
      { gdd: 600, code: 'R1', name: 'R1 – Inicio floración' }, { gdd: 720, code: 'R2', name: 'R2 – Floración plena' },
      { gdd: 870, code: 'R3', name: 'R3 – Inicio vainas' }, { gdd: 1020, code: 'R4', name: 'R4 – Vainas llenas' },
      { gdd: 1180, code: 'R5', name: 'R5 – Inicio llenado' }, { gdd: 1380, code: 'R6', name: 'R6 – Llenado pleno' },
      { gdd: 1600, code: 'R7', name: 'R7 – Madurez fisiológica' }
    ] },
    maiz: { base: 10, icon: '🌽', stages: [
      { gdd: 0, code: 'VE', name: 'Emergencia' }, { gdd: 180, code: 'V4', name: 'V4' },
      { gdd: 380, code: 'V8', name: 'V8' }, { gdd: 620, code: 'V12', name: 'V12' },
      { gdd: 700, code: 'VT', name: 'VT – Emisión panoja' }, { gdd: 760, code: 'R1', name: 'R1 – Estigmas' },
      { gdd: 900, code: 'R2', name: 'R2 – Ampolla' }, { gdd: 1060, code: 'R3', name: 'R3 – Lechoso' },
      { gdd: 1260, code: 'R4', name: 'R4 – Pastoso' }, { gdd: 1480, code: 'R5', name: 'R5 – Dentado' },
      { gdd: 1680, code: 'R6', name: 'R6 – Madurez' }
    ] },
    trigo: { base: 0, icon: '🌾', stages: [
      { gdd: 0, code: 'Z10', name: 'Emergencia' }, { gdd: 250, code: 'Z21', name: 'Z21 – Macollaje' },
      { gdd: 500, code: 'Z30', name: 'Z30 – Encañazón' }, { gdd: 720, code: 'Z45', name: 'Z45 – Bota' },
      { gdd: 900, code: 'Z65', name: 'Z65 – Antesis' }, { gdd: 1100, code: 'Z75', name: 'Z75 – Lechoso' },
      { gdd: 1300, code: 'Z87', name: 'Z87 – Pastoso' }, { gdd: 1500, code: 'Z92', name: 'Z92 – Madurez' }
    ] },
    cebada: { base: 0, icon: '🌾', stages: [
      { gdd: 0, code: 'Z10', name: 'Emergencia' }, { gdd: 220, code: 'Z21', name: 'Z21 – Macollaje' },
      { gdd: 450, code: 'Z30', name: 'Z30 – Encañazón' }, { gdd: 650, code: 'Z45', name: 'Z45 – Bota' },
      { gdd: 820, code: 'Z65', name: 'Z65 – Antesis' }, { gdd: 1020, code: 'Z75', name: 'Z75 – Lechoso' },
      { gdd: 1220, code: 'Z87', name: 'Z87 – Pastoso' }, { gdd: 1400, code: 'Z92', name: 'Z92 – Madurez' }
    ] },
    girasol: { base: 6, icon: '🌻', stages: [
      { gdd: 0, code: 'VE', name: 'Emergencia' }, { gdd: 180, code: 'V4', name: 'V4' },
      { gdd: 380, code: 'V8', name: 'V8' }, { gdd: 580, code: 'R1', name: 'R1 – Botón floral' },
      { gdd: 740, code: 'R5', name: 'R5 – Inicio floración' }, { gdd: 900, code: 'R6', name: 'R6 – Floración plena' },
      { gdd: 1100, code: 'R8', name: 'R8 – Formación aquenios' }, { gdd: 1350, code: 'R9', name: 'R9 – Madurez' }
    ] },
    sorgo: { base: 10, icon: '🌾', stages: [
      { gdd: 0, code: 'VE', name: 'Emergencia' }, { gdd: 180, code: 'V3', name: 'V3' },
      { gdd: 360, code: 'V6', name: 'V6' }, { gdd: 560, code: 'V10', name: 'V10' },
      { gdd: 700, code: 'EMB', name: 'Embuchado' }, { gdd: 850, code: 'FL', name: 'Floración' },
      { gdd: 1050, code: 'GRL', name: 'Grano lechoso' }, { gdd: 1250, code: 'GRP', name: 'Grano pastoso' },
      { gdd: 1500, code: 'MF', name: 'Madurez fisiológica' }
    ] }
  };

  // ═══════════════════════════════════════════════════════════════
  // PLAGAS DE SUELO E IMPLANTACIÓN (MODO PRE-SIEMBRA ACTIVO)
  // ═══════════════════════════════════════════════════════════════
  var SOIL_PESTS = [
    {
      id: 'oruga_cortadora', name: 'Orugas Cortadoras', sci: 'Agrotis malefida / A. ipsilon', icon: '🐛',
      cultivos: ['maiz', 'soja', 'girasol', 'sorgo'],
      ude: { unidad: 'larvas/m²', umbral: 3, alerta: 1.5, metodo: 'Revisar rastrojo en 5 cuadros de 1×1 m (o cebos tóxicos nocturnos)' },
      receta: { producto: 'Lambda-cialotrina 25% CS + Clorantraniliprol', dosis: 0.12, unidad: 'L/ha', formSugerida: 'CS', irac: 'IRAC 3A+28', nota: 'En pre-siembra con barbecho enmalezado o emergencia nocturna (aplicar al atardecer).' },
      evalClima: function (w) {
        if (w.tmean >= 18 && w.precip < 25) return { rc: 'high', score: 75, motivo: 'T° templado-cálida (' + Math.round(w.tmean) + ' °C) y suelo aireado favorecen actividad nocturna de cortadoras en rastrojo.' };
        if (w.tmean >= 14) return { rc: 'med', score: 45, motivo: 'Condiciones moderadas: revisar debajo de rastrojos y malezas recién quemadas.' };
        return { rc: 'low', score: 20, motivo: 'Baja actividad superficial por temperatura fresca.' };
      }
    },
    {
      id: 'gusano_blanco', name: 'Gusano Blanco / Bicho Torito', sci: 'Diloboderus abderus', icon: '🪲',
      cultivos: ['maiz', 'trigo', 'cebada', 'girasol', 'soja'],
      ude: { unidad: 'larvas/m²', umbral: 5, alerta: 3, metodo: 'Cavar 5 pozos de 50×50×20 cm (multiplicar por 4 para larvas/m²)' },
      receta: { producto: 'Curasemilla Tiametoxam + Clorantraniliprol (TS)', dosis: 0.25, unidad: 'L/100 kg sem', formSugerida: 'FS', irac: 'IRAC 4A+28', nota: 'El control eficaz es preventivo mediante tratamiento profesional de semillas.' },
      evalClima: function (w) {
        if (w.precip >= 10 && w.tmean >= 15) return { rc: 'med', score: 50, motivo: 'Humedad superficial acerca las larvas a la línea de siembra (0–10 cm). Clave revisar en lotes con SD prolongada.' };
        return { rc: 'low', score: 25, motivo: 'Muestrear en lotes con historial de pastura o siembra directa continua antes de definir curasemilla.' };
      }
    },
    {
      id: 'bicho_bolita_babosa', name: 'Bicho Bolita y Babosas', sci: 'Armadillidium vulgare / Deroceras', icon: '🐌',
      cultivos: ['soja', 'girasol', 'maiz'],
      ude: { unidad: 'ind./m²', umbral: 30, alerta: 15, metodo: 'Conteo bajo bolsas húmedas o debajo del rastrojo a primera hora' },
      receta: { producto: 'Cebo molusquicida / Metaldehído 5% (GB)', dosis: 4.0, unidad: 'kg/ha', formSugerida: 'GB', irac: 'Cebo específico', nota: 'En rastrojo abundante (trigo/maíz) con lluvias en implantación.' },
      evalClima: function (w) {
        if (w.precip >= 20 || w.hrMean >= 72) return { rc: 'high', score: 72, motivo: 'Alta humedad (' + Math.round(w.hrMean) + '%) / lluvias recientes (' + Math.round(w.precip) + ' mm) disparan actividad en siembra directa.' };
        if (w.hrMean >= 58 || w.precip >= 8) return { rc: 'med', score: 42, motivo: 'Vigilar sectores con colchón grueso de rastrojo de trigo/fina.' };
        return { rc: 'low', score: 15, motivo: 'Ambiente relativamente seco: baja presión superficial actual.' };
      }
    },
    {
      id: 'chinche_rastrojo_maiz', name: 'Chinche de los Cuernos (Implantación)', sci: 'Diceraeus furcatus', icon: '🛡️',
      cultivos: ['maiz', 'sorgo'],
      ude: { unidad: 'chinches/m²', umbral: 1, alerta: 0.5, metodo: 'Revisar rastrojo de trigo/barbecho en 10 estaciones de 1 m² antes de sembrar' },
      receta: { producto: 'Tiametoxam + Lambda-cialotrina ZC', dosis: 0.20, unidad: 'L/ha', formSugerida: 'ZC', irac: 'IRAC 4A+3A', nota: 'Si el lote viene de trigo/cebada, la chinche permanece en el rastrojo y pica el maíz apenas emerge (VE–V2).' },
      evalClima: function (w) {
        if (w.tmean >= 20 && w.tmin >= 14) return { rc: 'high', score: 78, motivo: 'Noches cálidas (' + Math.round(w.tmin) + ' °C mín) + rastrojo de invierno: riesgo alto de picado en emergencia de maíz.' };
        return { rc: 'med', score: 48, motivo: 'Revisar rastrojo previo a siembra y confirmar curasemilla neonicotinoide.' };
      }
    }
  ];

  // ═══════════════════════════════════════════════════════════════
  // MODELOS DE PLAGAS POR CULTIVO (CON UDE Y RECETA IRAC VIGENTE)
  // ═══════════════════════════════════════════════════════════════
  var PESTS = {
    soja: [
      {
        id: 'chinche_cuernos', name: 'Chinche de los Cuernos', sci: 'Diceraeus furcatus', icon: '🪲',
        vuln: ['R3', 'R4', 'R5', 'R6'],
        ude: { unidad: 'chinches/m', umbral: 2, alerta: 1, metodo: 'Paño vertical (1 m lineal) en 5 estaciones · R3–R5 umbral 2 chinches/m (0,5–1 si es semilla)' },
        receta: { producto: 'Tiametoxam + Lambda-cialotrina ZC', dosis: 0.20, unidad: 'L/ha', formSugerida: 'ZC', irac: 'IRAC 4A+3A', nota: 'Mezcla con efecto de volteo + residualidad. Priorizar bordes y aplicar con buen mojado.' },
        check: function (d) { return d.tmean >= 18 && d.tmean <= 28 && d.tmin >= 12; },
        checkF: function (d) {
          if (d.tmean >= 22 && d.tmin >= 16) return 'high';
          if (d.tmean >= 18 && d.tmin >= 12) return 'med';
          return 'none';
        },
        reasons: { fav: 'T° nocturna > 12 °C favorece actividad y reproducción', unfav: 'Temperatura baja — presión reducida' },
        rec: { high: 'Monitorear bordes y centro con paño vertical. UDE R3–R5: 2 chinches/m lineal.',
               med: 'Recorrer bordes del lote especialmente desde R3–R4.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'anticarsia', name: 'Oruga de las Leguminosas', sci: 'Anticarsia gemmatalis', icon: '🐛',
        vuln: ['V6', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6'],
        ude: { unidad: 'larvas/m', umbral: 15, alerta: 8, metodo: 'Paño vertical (larvas > 1,5 cm) + % defoliación (UDE: 30% veg / 15% reprod.)' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.08, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Diamida selectiva de alta persistencia que preserva enemigos naturales.' },
        check: function (d) { return d.tmean >= 25 && d.tmin >= 18 && d.hrMean >= 60; },
        checkF: function (d) {
          if (d.tmean >= 28 && d.tmin >= 20) return 'high';
          if (d.tmean >= 25 && d.tmin >= 18) return 'med';
          return 'none';
        },
        reasons: { fav: 'Noches cálidas (> 18 °C) con temperatura media > 25 °C', unfav: 'Temperatura no favorable' },
        rec: { high: 'Evaluar defoliación y larvas >1,5 cm con paño. UDE: 15–20 larvas/m o 15% defoliación en reproductivo.',
               med: 'Observar folíolos superiores y presencia de larvas chicas.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'medidora_soja', name: 'Oruga Medidora', sci: 'Rachiplusia nu / Chrysodeixis', icon: '🐛',
        vuln: ['V4', 'V6', 'R1', 'R2', 'R3', 'R4', 'R5'],
        ude: { unidad: 'larvas/m', umbral: 12, alerta: 6, metodo: 'Paño vertical (larvas > 1,5 cm) · UDE 10–15 larvas/m + 15–20% defoliación' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.10, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'O Spinetoram (IRAC 5) / Metoxifenozide (IRAC 18) — evitar piretroides solos.' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.hrMean >= 55; },
        checkF: function (d) {
          if (d.tmean >= 23 && d.tmean <= 28 && d.hrMean >= 65) return 'high';
          if (d.tmean >= 20 && d.hrMean >= 55) return 'med';
          return 'none';
        },
        reasons: { fav: 'Temperatura templado-cálida y humedad moderada favorecen picos poblacionales', unfav: 'Condiciones menos favorables' },
        rec: { high: 'Paño vertical en tercio medio/inferior (Chrysodeixis suele esconderse abajo).',
               med: 'Revisar defoliación tipo "encaje" en folíolos.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'bolillera_soja', name: 'Oruga Bolillera', sci: 'Helicoverpa gelotopoeon', icon: '🐛',
        vuln: ['VE', 'V2', 'V4', 'R1', 'R2', 'R3', 'R4', 'R5'],
        ude: { unidad: 'larvas/m', umbral: 2, alerta: 1, metodo: 'Revisar brotes terminales en vegetativo (1 larva/m) y vainas en R3–R5 (1–2/m)' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.12, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Controlar larvas chicas antes de que perforen brotes o vainas (rotar con IRAC 5 o IRAC 6).' },
        check: function (d) { return d.tmean >= 22 && d.tmin >= 15 && d.precip < 10; },
        checkF: function (d) {
          if (d.tmean >= 25 && d.hrMean < 70 && d.precip < 5) return 'high';
          if (d.tmean >= 22 && d.tmin >= 15) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor moderado con baja lluvia favorece supervivencia larval en brotes y vainas', unfav: 'Lluvias fuertes o frío reducen presión' },
        rec: { high: 'Abrir brotes terminales y revisar vainas nuevas: daño muy alto por individuo.',
               med: 'Buscar larvas chicas en brotes apicales antes de R3.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'spodoptera_soja', name: 'Oruga Cogollera / Militar', sci: 'Spodoptera frugiperda / S. cosmioides', icon: '🐛',
        vuln: ['VE', 'V2', 'V4', 'V6'],
        ude: { unidad: '% pl. dañadas', umbral: 10, alerta: 5, metodo: 'Evaluar 5 estaciones de 10 plantas en implantación (brote/tallo)' },
        receta: { producto: 'Spinetoram 12% SC', dosis: 0.12, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 5', nota: 'O Diamida (IRAC 28) / Benzoato de emamectina (IRAC 6). Evitar piretroides solos.' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.hrMean >= 55; },
        checkF: function (d) {
          if (d.tmean >= 24 && d.hrMean >= 65) return 'high';
          if (d.tmean >= 20 && d.hrMean >= 55) return 'med';
          return 'none';
        },
        reasons: { fav: 'Temperatura cálida con humedad moderada — condición de vuelo de adultos', unfav: 'Condiciones no favorables' },
        rec: { high: 'Monitorear implantación y rastrojo. UDE: 10% de plantas con daño activo.',
               med: 'Recorrer el lote al amanecer buscando raspado fresco.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'trips_soja', name: 'Trips y Arañuela Roja', sci: 'Caliothrips phaseoli / Tetranychus', icon: '🦗',
        vuln: ['V6', 'R1', 'R2', 'R3', 'R4'],
        ude: { unidad: 'trips/folíolo', umbral: 20, alerta: 10, metodo: 'Revisar envés de folíolos del tercio medio/inferior (estrés hídrico agrava el daño)' },
        receta: { producto: 'Abamectina 1,8% EC', dosis: 0.30, unidad: 'L/ha', formSugerida: 'EC', irac: 'IRAC 6', nota: 'Aplicar con alto volumen de caldo (≥ 100 L/ha) y tensioactivo para llegar al envés.' },
        check: function (d) { return d.tmean >= 28 && d.hrMean < 60 && d.precip < 2; },
        checkF: function (d) {
          if (d.tmean >= 30 && d.hrMean < 55 && d.precip < 1) return 'high';
          if (d.tmean >= 28 && d.hrMean < 60 && d.precip < 2) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor seco sin lluvia — ambiente explosivo para trips y arañuelas', unfav: 'Lluvias o humedad alta reducen la presión' },
        rec: { high: 'Revisar envés de hojas en zonas con estrés hídrico (bordes y lomas).',
               med: 'Observar plateado/bronceado en folíolos.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      }
    ],

    maiz: [
      {
        id: 'chicharrita_maiz', name: 'Chicharrita del Maíz', sci: 'Dalbulus maidis (vector Spiroplasma)', icon: '🦟',
        vuln: ['VE', 'V4', 'V8'],
        ude: { unidad: 'chich./10 pl.', umbral: 1, alerta: 0.5, metodo: 'Inspección directa en cogollo de 50 plantas + trampas adhesivas amarillas (crítico VE–V8)' },
        receta: { producto: 'Tiametoxam + Lambda-cialotrina ZC', dosis: 0.25, unidad: 'L/ha', formSugerida: 'ZC', irac: 'IRAC 4A+3A', nota: 'En Maíz tardío: clave curasemilla sistémico + control temprano en VE–V4 y eliminación de maíz guacho.' },
        check: function (d) { return d.tmean >= 22 && d.tmin >= 16 && d.precip < 15; },
        checkF: function (d) {
          if (d.tmean >= 25 && d.tmin >= 18) return 'high';
          if (d.tmean >= 22 && d.tmin >= 16) return 'med';
          return 'none';
        },
        reasons: { fav: 'Noches cálidas (> 16 °C) y clima templado-cálido aceleran vuelo y multiplicación del vector', unfav: 'Temperaturas frescas reducen actividad de Dalbulus' },
        rec: { high: 'PRIORIDAD EN MAÍZ TARDÍO: monitorear cogollos cada 3–4 días desde VE hasta V8 y revisar trampas amarillas.',
               med: 'Vigilar bordes y confirmar presencia de adultos dentro del cogollo temprano a la mañana.', low: 'Seguimiento preventivo', none: 'Sin acción requerida' }
      },
      {
        id: 'spodoptera_maiz', name: 'Cogollero del Maíz', sci: 'Spodoptera frugiperda', icon: '🐛',
        vuln: ['VE', 'V4', 'V8', 'V12'],
        ude: { unidad: '% pl. Davis ≥3', umbral: 20, alerta: 10, metodo: 'Revisar 5 estaciones de 10 plantas (escala Davis ≥ 3 con larva viva; 10% en eventos sensibles)' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.10, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Diamida (IRAC 28) o Spinetoram (IRAC 5) / Emamectina (IRAC 6). Evitar piretroides solos por resistencia.' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.hrMean >= 60; },
        checkF: function (d) {
          if (d.tmean >= 24 && d.hrMean >= 68) return 'high';
          if (d.tmean >= 20 && d.hrMean >= 60) return 'med';
          return 'none';
        },
        reasons: { fav: 'Temperatura 20–30 °C con humedad moderada-alta — favorece vuelo y oviposición', unfav: 'Condiciones no favorables' },
        rec: { high: 'Monitorear cogollos en escala Davis. UDE: 20% plantas con daño ≥ 3 y larvas vivas (verificar evento Bt del híbrido).',
               med: 'Recorrer el lote al amanecer buscando ventanillas frescas en cogollo.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'chinche_cuernos_maiz', name: 'Chinche de los Cuernos', sci: 'Diceraeus furcatus', icon: '🛡️',
        vuln: ['VE', 'V4'],
        ude: { unidad: 'chich./10 pl.', umbral: 1, alerta: 0.5, metodo: 'Revisar base del tallo en 50 plantas desde VE hasta V4 (UDE: 1 chinche cada 10 plantas)' },
        receta: { producto: 'Tiametoxam + Lambda-cialotrina ZC', dosis: 0.20, unidad: 'L/ha', formSugerida: 'ZC', irac: 'IRAC 4A+3A', nota: 'Daño irreversible en implantación (plantas macolladas/deformadas). Controlar apenas supere 1/10 plantas.' },
        check: function (d) { return d.tmean >= 18 && d.tmin >= 12; },
        checkF: function (d) {
          if (d.tmean >= 22 && d.tmin >= 15) return 'high';
          if (d.tmean >= 18 && d.tmin >= 12) return 'med';
          return 'none';
        },
        reasons: { fav: 'Temperatura favorable para alimentación en la base del tallo en implantación', unfav: 'Temperatura baja' },
        rec: { high: 'Revisar base del tallo en VE–V4 (especialmente sobre rastrojo de trigo/cebada). UDE: 1 cada 10 plantas.',
               med: 'Buscar hojas con perforaciones simétricas al desplegarse.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'diatraea', name: 'Barrenador del Tallo', sci: 'Diatraea saccharalis', icon: '🪲',
        vuln: ['V8', 'V12', 'VT', 'R1', 'R2', 'R3'],
        ude: { unidad: '% pl. posturas', umbral: 10, alerta: 5, metodo: 'Revisar envés de hojas buscando posturas frescas (antes de que la larva ingrese al tallo)' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.12, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Aplicar solo en refugio o híbridos no-Bt antes del ingreso al tallo (una vez adentro no hay control químico eficaz).' },
        check: function (d) { return d.tmean >= 24 && d.hrMean >= 70; },
        checkF: function (d) {
          if (d.tmean >= 26 && d.hrMean >= 75) return 'high';
          if (d.tmean >= 24 && d.hrMean >= 70) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor húmedo (T° > 24 °C, HR > 70 %) — óptimo para eclosión y ciclo larval', unfav: 'Temperatura o humedad insuficiente' },
        rec: { high: 'Monitorear posturas en V8–R2 (en refugio o híbrido no-Bt). UDE: 10% de plantas con posturas/larvas.',
               med: 'Observar envés de hojas y orificios de entrada en entrenudos.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'diabrotica', name: 'Vaquita / Diabrótica', sci: 'Diabrotica speciosa', icon: '🐞',
        vuln: ['VE', 'V4', 'V8', 'R1'],
        ude: { unidad: 'adultos/pl.', umbral: 6, alerta: 3, metodo: 'Conteo de adultos en implantación (6/pl) o en estigmas durante R1 (corte de barbas)' },
        receta: { producto: 'Lambda-cialotrina 25% CS', dosis: 0.08, unidad: 'L/ha', formSugerida: 'CS', irac: 'IRAC 3A', nota: 'Solo intervenir si amenaza el stand en VE–V4 o corta estigmas en floración (R1).' },
        check: function (d) { return d.tmean >= 15 && d.tmean <= 25 && d.precip >= 3; },
        checkF: function (d) {
          if (d.tmean >= 18 && d.tmean <= 23 && d.precip >= 5) return 'high';
          if (d.tmean >= 15 && d.precip >= 3) return 'med';
          return 'none';
        },
        reasons: { fav: 'Suelo húmedo en implantación favorece larvas en raíces y adultos en follaje', unfav: 'Condiciones secas o temperatura extrema' },
        rec: { high: 'Evaluar adultos en implantación (UDE: 6/planta) o daño en estigmas en R1.',
               med: 'Observar "ventanillas" en láminas foliares.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      }
    ],

    trigo: [
      {
        id: 'pulgon_verde', name: 'Pulgón Verde / Avena', sci: 'Rhopalosiphum padi', icon: '🦟',
        vuln: ['Z10', 'Z21', 'Z30'],
        ude: { unidad: 'pulg./planta', umbral: 5, alerta: 2, metodo: 'Revisar base de vainas en 20 plantas (vector BYDV en implantación/macollaje)' },
        receta: { producto: 'Sulfoxaflor 24% SC', dosis: 0.08, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 4C', nota: 'Selectivo que preserva coccinélidos (vaquitas) y microavispas parasitoides.' },
        check: function (d) { return d.tmean >= 10 && d.tmean <= 20 && d.tmin >= 2; },
        checkF: function (d) {
          if (d.tmean >= 12 && d.tmean <= 18 && d.tmin >= 5) return 'high';
          if (d.tmean >= 10 && d.tmin >= 2) return 'med';
          return 'none';
        },
        reasons: { fav: 'T° suaves de otoño-invierno sin heladas — establecimiento de colonias', unfav: 'Heladas frecuentes o temperatura alta' },
        rec: { high: 'Monitorear vaina basal (vector BYDV). UDE: 3–5 pulgones/planta en implantación.',
               med: 'Revisar plantas basales y presencia de parasitoides (momias).', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'pulgon_amarillo', name: 'Pulgón Verde de los Cereales', sci: 'Schizaphis graminum', icon: '🟡',
        vuln: ['Z21', 'Z30', 'Z45'],
        ude: { unidad: 'pulg./macollo', umbral: 10, alerta: 5, metodo: 'Revisar láminas foliares en 20 macollos (inyecta saliva tóxica amarillenta)' },
        receta: { producto: 'Sulfoxaflor 24% SC', dosis: 0.08, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 4C', nota: 'O Pirimicarb (IRAC 1A) selectivo para no barrer enemigos naturales.' },
        check: function (d) { return d.tmean >= 15 && d.tmean <= 25 && d.hrMean < 65 && d.precip < 3; },
        checkF: function (d) {
          if (d.tmean >= 18 && d.tmean <= 24 && d.hrMean < 60 && d.precip < 1) return 'high';
          if (d.tmean >= 15 && d.hrMean < 65) return 'med';
          return 'none';
        },
        reasons: { fav: 'Condiciones secas y templadas favorecen colonias y daño tóxico', unfav: 'Lluvias o alta humedad desfavorecen colonias' },
        rec: { high: 'UDE: 10 pulgones/macollo con clorosis incipiente.',
               med: 'Monitorear láminas foliares buscando manchado amarillento.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'sitobion', name: 'Pulgón de la Espiga', sci: 'Sitobion avenae', icon: '🌿',
        vuln: ['Z65', 'Z75', 'Z87'],
        ude: { unidad: 'pulg./espiga', umbral: 5, alerta: 3, metodo: 'Conteo sobre 25 espigas al azar en Z65–Z80 (después de grano pastoso no aplicar)' },
        receta: { producto: 'Pirimicarb 50% WG', dosis: 0.15, unidad: 'kg/ha', formSugerida: 'WG', irac: 'IRAC 1A', nota: 'Afícida específico; respeta abejas y enemigos naturales.' },
        check: function (d) { return d.tmean >= 15 && d.tmean <= 25; },
        checkF: function (d) {
          if (d.tmean >= 18 && d.tmean <= 23 && d.hrMean < 70) return 'high';
          if (d.tmean >= 15 && d.tmean <= 25) return 'med';
          return 'none';
        },
        reasons: { fav: 'T° moderada en espigazón — coloniza directamente las espigas', unfav: 'Temperatura fuera de rango óptimo' },
        rec: { high: 'Monitorear espigas en Z65–Z75. UDE: 5 pulgones/espiga (solo hasta grano lechoso).',
               med: 'Revisar colonias en glumas y nivel de parasitismo.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      }
    ],

    girasol: [
      {
        id: 'helicoverpa', name: 'Oruga de los Capítulos', sci: 'Helicoverpa zea / H. gelotopoeon', icon: '🐛',
        vuln: ['R5', 'R6'],
        ude: { unidad: 'larvas/capít.', umbral: 2, alerta: 1, metodo: 'Revisar 20 capítulos buscando posturas y larvas chicas en brácteas y flores' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.10, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Baja toxicidad para abejas polinizadoras (aplicar fuera de horario de pecoreo, al atardecer).' },
        check: function (d) { return d.tmean >= 22 && d.tmin >= 17; },
        checkF: function (d) {
          if (d.tmean >= 26 && d.tmin >= 20) return 'high';
          if (d.tmean >= 22 && d.tmin >= 17) return 'med';
          return 'none';
        },
        reasons: { fav: 'Noches muy cálidas — oviposición activa en capítulos en floración', unfav: 'Temperatura nocturna baja' },
        rec: { high: 'Monitorear capítulos con conteo de larvas chicas. UDE: 2 larvas/capítulo. Proteger polinizadores.',
               med: 'Revisar brácteas buscando huevos amarillentos.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'trips_girasol', name: 'Trips del Girasol', sci: 'Frankliniella schultzei', icon: '🦗',
        vuln: ['R1', 'R5', 'R6'],
        ude: { unidad: 'trips/capít.', umbral: 50, alerta: 25, metodo: 'Golpeo suave de capítulos sobre cartulina blanca' },
        receta: { producto: 'Spinetoram 12% SC', dosis: 0.10, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 5', nota: 'Aplicar solo si supera umbral y fuera del vuelo de abejas.' },
        check: function (d) { return d.tmean >= 25 && d.hrMean < 60 && d.precip < 2; },
        checkF: function (d) {
          if (d.tmean >= 28 && d.hrMean < 55) return 'high';
          if (d.tmean >= 25 && d.hrMean < 60) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor seco durante floración — máxima presión en botón y capítulo abierto', unfav: 'Lluvias o temperatura baja' },
        rec: { high: 'UDE orientativo: > 50 trips/capítulo en R1–R5.',
               med: 'Revisar flores buscando plateado de tépalos.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'isoca_peluda_girasol', name: 'Gata Peluda Norteamericana', sci: 'Spilosoma virginica', icon: '🐛',
        vuln: ['V8', 'R1', 'R5', 'R6'],
        ude: { unidad: '% defoliación', umbral: 20, alerta: 10, metodo: 'Estimar % de área foliar comida en tercio medio y superior' },
        receta: { producto: 'Metoxifenozide 24% SC', dosis: 0.15, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 18', nota: 'IGR específico de lepidópteros, inocuo para abejas y fauna benéfica.' },
        check: function (d) { return d.tmean >= 22 && d.hrMean >= 55; },
        checkF: function (d) {
          if (d.tmean >= 25 && d.hrMean >= 65) return 'high';
          if (d.tmean >= 22 && d.hrMean >= 55) return 'med';
          return 'none';
        },
        reasons: { fav: 'Clima cálido favorece colonias defoliadoras desde R1', unfav: 'Condiciones frescas' },
        rec: { high: 'Controlar focos antes de que superen 20% de defoliación en botón/floración.',
               med: 'Revisar envés de hojas inferiores buscando colonias gregarias.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      }
    ],

    sorgo: [
      {
        id: 'pulgon_amarillo_sorgo', name: 'Pulgón Amarillo del Sorgo', sci: 'Melanaphis sorghi / M. sacchari', icon: '🟡',
        vuln: ['V3', 'V6', 'V10', 'EMB', 'FL', 'GRL'],
        ude: { unidad: 'pulg./hoja', umbral: 50, alerta: 25, metodo: '5 estaciones de 10 plantas (UDE: 50 pulgones/hoja en 20% de las plantas)' },
        receta: { producto: 'Sulfoxaflor 24% SC', dosis: 0.10, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 4C', nota: 'O Flupiradifurona (IRAC 4D). NO usar piretroides (barren enemigos naturales y producen rebrote explosivo).' },
        check: function (d) { return d.tmean >= 18 && d.tmean <= 32 && d.precip < 8; },
        checkF: function (d) {
          if (d.tmean >= 22 && d.tmean <= 28 && d.precip < 3) return 'high';
          if (d.tmean >= 18 && d.tmean <= 32 && d.precip < 8) return 'med';
          return 'none';
        },
        reasons: { fav: 'Temperatura en rango óptimo y baja lluvia reciente: revisar colonias en envés', unfav: 'Temperatura o lluvia reducen explosión poblacional' },
        rec: { high: 'Monitorear 5 puntos de 10 plantas. UDE: 50 pulgones/hoja en 20% de plantas.',
               med: 'Revisar hojas inferiores y anteúltima expandida; buscar melaza.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'cogollero_sorgo', name: 'Cogollero en Sorgo', sci: 'Spodoptera frugiperda', icon: '🐛',
        vuln: ['VE', 'V3', 'V6', 'V10'],
        ude: { unidad: '% pl. dañadas', umbral: 20, alerta: 10, metodo: 'Revisar 50 cogollos (UDE: 20% de plantas con larvas vivas en vegetativo)' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.10, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Selectivo para no disparar al pulgón amarillo del sorgo (evitar piretroides).' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 32 && d.hrMean >= 55; },
        checkF: function (d) {
          if (d.tmean >= 24 && d.tmean <= 30 && d.hrMean >= 65) return 'high';
          if (d.tmean >= 20 && d.hrMean >= 55) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor y humedad moderada favorecen vuelo, oviposición y daño en cogollo', unfav: 'Condiciones poco favorables' },
        rec: { high: 'Monitorear cogollos y raspado fresco; priorizar implantación.',
               med: 'Revisar plantas chicas al amanecer y bordes del lote.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'diatraea_sorgo', name: 'Barrenador del Tallo', sci: 'Diatraea saccharalis', icon: '🪲',
        vuln: ['V10', 'EMB', 'FL', 'GRL'],
        ude: { unidad: '% pl. posturas', umbral: 10, alerta: 5, metodo: 'Revisar posturas antes del ingreso al pedúnculo de la panoja' },
        receta: { producto: 'Clorantraniliprol 20% SC', dosis: 0.12, unidad: 'L/ha', formSugerida: 'SC', irac: 'IRAC 28', nota: 'Actuar antes de que la larva barrene el pedúnculo (evita vuelco de panojas).' },
        check: function (d) { return d.tmean >= 22 && d.hrMean >= 65; },
        checkF: function (d) {
          if (d.tmean >= 25 && d.hrMean >= 75) return 'high';
          if (d.tmean >= 22 && d.hrMean >= 65) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor húmedo durante elongación y panojamiento favorece barrenado', unfav: 'Temperatura o humedad insuficiente' },
        rec: { high: 'Monitorear tallos y panojas; buscar orificios, aserrín y quebrado.',
               med: 'Revisar plantas con entrenudos debilitados.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      },
      {
        id: 'mosquita_sorgo', name: 'Mosquita del Sorgo', sci: 'Contarinia sorghicola', icon: '🦟',
        vuln: ['FL'],
        ude: { unidad: 'mosq./panoja', umbral: 1, alerta: 0.5, metodo: 'Revisar panojas en antesis temprano a la mañana (UDE: 1 adulto/panoja en floración)' },
        receta: { producto: 'Lambda-cialotrina 25% CS', dosis: 0.08, unidad: 'L/ha', formSugerida: 'CS', irac: 'IRAC 3A', nota: 'Solo durante floración activa (antes y después no causa daño). Vigilar pulgón tras aplicar.' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.hrMean >= 55 && d.precip < 10; },
        checkF: function (d) {
          if (d.tmean >= 23 && d.tmean <= 28 && d.hrMean >= 65 && d.precip < 5) return 'high';
          if (d.tmean >= 20 && d.tmean <= 30 && d.hrMean >= 55) return 'med';
          return 'none';
        },
        reasons: { fav: 'Floración con temperatura templado-cálida favorece adultos en panoja', unfav: 'Fuera de floración o clima desfavorable' },
        rec: { high: 'Revisar panojas en floración temprano (8–10 hs); foco en siembras escalonadas.',
               med: 'Observar panojas con golpes suaves sobre bandeja clara.', low: 'Seguimiento de rutina', none: 'Sin acción requerida' }
      }
    ]
  };

  // Cebada con perfil propio (nunca cae a Soja)
  PESTS.cebada = PESTS.trigo.map(function (p) {
    return Object.assign({}, p, { id: p.id + '_cebada' });
  });

  var IRAC_RADAR = [
    { code: '28',   label: 'IRAC 28 · Diamidas',      ej: 'Clorantraniliprol, Flubendiamida',  re: /clorantraniliprol|coragen|diamida|flubendiamid/i, color: '#8EE8A8' },
    { code: '5',    label: 'IRAC 5 · Espinosinas',    ej: 'Spinetoram, Spinosad',              re: /spinetoram|spinosad|exalt|espinosina/i,           color: '#6FD7E8' },
    { code: '4A',   label: 'IRAC 4A · Neonicotin.',   ej: 'Tiametoxam, Imidacloprid, Clotian.',re: /tiametoxam|imidacloprid|clotianid|enGeo/i,        color: '#F7D888' },
    { code: '4C',   label: 'IRAC 4C/4D · Afícidas',   ej: 'Sulfoxaflor, Flupiradifurona',      re: /sulfoxaflor|flupiradifurona|transform|sivanto/i,  color: '#9FD6FF' },
    { code: '6',    label: 'IRAC 6 · Avermectinas',   ej: 'Benzoato de Emamectina, Abamectina',re: /emamectina|abamectina/i,                          color: '#B69DF8' },
    { code: '3A',   label: 'IRAC 3A · Piretroides',   ej: 'Lambda-cialotrina, Bifentrin',      re: /lambda|cialotrina|bifentrin|deltametrin|piretro/i,color: '#FFA896' },
  ];

  // ═══════════════════════════════════════════════════════════════
  // API CLIMA (PROXY UNIFICADO amOpenMeteo + FALLBACK SEGURO)
  // ═══════════════════════════════════════════════════════════════
  function fetchWithTimeout(url, ms, endpoint) {
    if (window.amOpenMeteo && typeof window.amOpenMeteo.fetchJson === 'function') {
      return window.amOpenMeteo.fetchJson(url, { endpoint: endpoint || 'forecast' });
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { signal: ctrl.signal })
      .then(function (r) { clearTimeout(timer); return r.json(); })
      .catch(function (e) { clearTimeout(timer); throw e; });
  }

  function fetchClimateArchive(lat, lon, startDate, endDate) {
    var url = 'https://archive-api.open-meteo.com/v1/archive?latitude=' + lat + '&longitude=' + lon +
      '&start_date=' + startDate + '&end_date=' + endDate +
      '&daily=temperature_2m_max,temperature_2m_min&timezone=America%2FArgentina%2FBuenos_Aires';
    return fetchWithTimeout(url, 15000, 'archive');
  }

  function fetchClimateForecast(lat, lon) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&hourly=temperature_2m,relative_humidity_2m,precipitation' +
      '&past_days=14&forecast_days=7&timezone=America%2FArgentina%2FBuenos_Aires';
    return fetchWithTimeout(url, 15000, 'forecast');
  }

  function supabaseTableEnabled(name) {
    var flags = (window.AM_CONFIG && window.AM_CONFIG.supabaseTables) || {};
    return flags[name] === true;
  }

  function fetchCommunityReports(lat, lon, cultivo) {
    if (!supabaseActivo || !sb || !supabaseTableEnabled('pest_reports')) return Promise.resolve([]);
    var since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    return sb.from('pest_reports').select('*').gte('created_at', since).eq('cultivo', cultivo).order('created_at', { ascending: false })
      .then(function (res) {
        if (res.error || !res.data) return [];
        return res.data.map(function (r) { r.distKm = Math.round(haversineKm(lat, lon, r.lat, r.lon)); return r; })
          .filter(function (r) { return r.distKm <= RADIO_KM; })
          .sort(function (a, b) { return a.distKm - b.distKm; });
      }).catch(function () { return []; });
  }

  function fetchIntaAlerts(lat, lon) {
    var zona = nearestIntaZona(lat, lon);
    if (!supabaseActivo || !sb || !supabaseTableEnabled('inta_alerts')) return Promise.resolve({ alerts: [], zona: zona });
    var since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return sb.from('inta_alerts').select('*').eq('zona', zona.zona.nombre).gte('fecha_boletin', since).order('fecha_boletin', { ascending: false })
      .then(function (res) {
        if (res.error || !res.data) return { alerts: [], zona: zona };
        return { alerts: res.data, zona: zona };
      }).catch(function () { return { alerts: [], zona: zona }; });
  }

  function submitReport(data) {
    if (!supabaseActivo || !sb) return Promise.reject(new Error('Supabase no configurado'));
    if (!supabaseTableEnabled('pest_reports')) return Promise.reject(new Error('Reportes comunitarios no habilitados'));
    return sb.from('pest_reports').insert(data).then(function (res) {
      if (res.error) throw new Error(res.error.message);
      return res;
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // PROCESAMIENTO CLIMÁTICO Y MODELO FENOLÓGICO
  // ═══════════════════════════════════════════════════════════════
  function buildDailySummaries(hourlyData) {
    var times = hourlyData.hourly.time, temps = hourlyData.hourly.temperature_2m,
        rhs = hourlyData.hourly.relative_humidity_2m, precips = hourlyData.hourly.precipitation;
    var todayStr = today(), byDay = {};
    for (var i = 0; i < times.length; i++) {
      var day = times[i].slice(0, 10);
      if (!byDay[day]) byDay[day] = { temps: [], rhs: [], precip: 0, isForecast: day > todayStr };
      byDay[day].temps.push(temps[i]);
      byDay[day].rhs.push(rhs[i]);
      byDay[day].precip += (precips[i] || 0);
    }
    return Object.keys(byDay).sort().map(function (d) {
      var e = byDay[d], tArr = e.temps, rArr = e.rhs;
      return {
        date: d,
        tmax: Math.max.apply(null, tArr), tmin: Math.min.apply(null, tArr),
        tmean: tArr.reduce(function (a, b) { return a + b; }, 0) / tArr.length,
        hrMean: rArr.reduce(function (a, b) { return a + b; }, 0) / rArr.length,
        precip: e.precip, isForecast: e.isForecast
      };
    });
  }

  function calcGDD(tmax, tmin, base) { return Math.max(0, (tmax + tmin) / 2 - base); }

  function calcCumGDD(archiveData, dailySummaries, siembraDate, cultivo) {
    var base = (PHENOLOGY[cultivo] && PHENOLOGY[cultivo].base) || 10, cum = 0;
    if (archiveData && archiveData.daily) {
      var ad = archiveData.daily;
      for (var i = 0; i < ad.time.length; i++) {
        if (ad.time[i] >= siembraDate) cum += calcGDD(ad.temperature_2m_max[i], ad.temperature_2m_min[i], base);
      }
    }
    dailySummaries.forEach(function (ds) {
      if (!ds.isForecast && ds.date >= siembraDate) cum += calcGDD(ds.tmax, ds.tmin, base);
    });
    return Math.round(cum);
  }

  function getStage(cumGDD, cultivo) {
    var phen = PHENOLOGY[cultivo] || PHENOLOGY.soja;
    var stages = phen.stages, stage = stages[0];
    for (var i = stages.length - 1; i >= 0; i--) {
      if (cumGDD >= stages[i].gdd) { stage = stages[i]; break; }
    }
    return { stage: stage, pct: Math.min(100, Math.round(cumGDD / stages[stages.length - 1].gdd * 100)) };
  }

  var PEST_SEASON = {
    chinche_cuernos: [12, 1, 2, 3],
    anticarsia: [11, 12, 1, 2],
    medidora_soja: [11, 12, 1, 2, 3],
    bolillera_soja: [10, 11, 12, 1, 2, 3],
    spodoptera_soja: [10, 11, 12, 1, 2],
    trips_soja: [11, 12, 1, 2],
    chicharrita_maiz: [10, 11, 12, 1, 2, 3],
    spodoptera_maiz: [9, 10, 11, 12, 1, 2],
    chinche_cuernos_maiz: [9, 10, 11, 12, 1],
    diatraea: [11, 12, 1, 2, 3],
    diabrotica: [10, 11, 12, 1],
    pulgon_verde: [6, 7, 8, 9],
    pulgon_amarillo: [8, 9, 10],
    sitobion: [9, 10, 11],
    pulgon_verde_cebada: [6, 7, 8, 9],
    pulgon_amarillo_cebada: [8, 9, 10],
    sitobion_cebada: [9, 10, 11],
    helicoverpa: [11, 12, 1],
    trips_girasol: [10, 11, 12],
    isoca_peluda_girasol: [11, 12, 1, 2],
    pulgon_amarillo_sorgo: [11, 12, 1, 2, 3],
    cogollero_sorgo: [10, 11, 12, 1, 2],
    diatraea_sorgo: [12, 1, 2, 3],
    mosquita_sorgo: [12, 1, 2]
  };

  function pestInSeason(pest, dateStr) {
    var months = PEST_SEASON[pest.id];
    if (!months || !months.length) return true;
    var d = dateStr ? new Date(dateStr + 'T12:00:00') : new Date();
    return months.indexOf(d.getMonth() + 1) >= 0;
  }

  function calcPestRisks(histDays, stageCode, cultivo) {
    var pests = PESTS[cultivo] || PESTS.soja;
    var recent7 = histDays.slice(-7), results = [];
    pests.forEach(function (pest) {
      var favDays = 0;
      recent7.forEach(function (d) { if (pest.check(d)) favDays++; });
      var rawScore = recent7.length ? (favDays / recent7.length) * 100 : 0;
      var inVuln = stageInVuln(stageCode, pest.vuln);
      var inSeason = pestInSeason(pest);
      var score = (inVuln && inSeason) ? rawScore : 0;
      var rc = riskClass(score);
      var reason = favDays >= 3
        ? pest.reasons.fav + ' (' + favDays + '/7 días favorables)'
        : favDays >= 1 ? pest.reasons.fav + ' (' + favDays + '/7 días — incipiente)'
        : pest.reasons.unfav;
      if (!inSeason) reason = 'Fuera de época esperada para esta plaga (vigilancia sin alarma).';
      else if (!inVuln) reason = 'Cultivo fuera de la ventana vulnerable (' + pest.vuln.join(', ') + '). Se muestra como referencia.';
      results.push({
        id: pest.id, name: pest.name, sci: pest.sci, icon: pest.icon,
        score: Math.round(score), riskClass: rc, favorableDays: favDays,
        inVuln: inVuln, inSeason: inSeason, reason: reason, vulnStages: pest.vuln,
        rec: pest.rec[rc] || pest.rec.none,
        ude: pest.ude || null,
        receta: pest.receta || null
      });
    });
    return results;
  }

  function calcForecastRisks(dailySummaries, stageCode, cultivo) {
    var pests = PESTS[cultivo] || PESTS.soja;
    var fDays = dailySummaries.filter(function (d) { return d.isForecast; }).slice(0, 7);
    var diseases = pests.map(function (pest) {
      var dayRisks = fDays.map(function (d) {
        var raw = pest.checkF(d);
        var inVuln = stageInVuln(stageCode, pest.vuln);
        var inSeason = pestInSeason(pest, d.date);
        var rc = (inVuln && inSeason) ? raw : 'none';
        return { date: d.date, rc: rc };
      });
      return { id: pest.id, name: pest.name, sci: pest.sci, dayRisks: dayRisks };
    });
    return { diseases: diseases, forecastDays: fDays };
  }

  // ═══════════════════════════════════════════════════════════════
  // MONITOREO UDE EN LOTE + ROTACIÓN IRAC
  // ═══════════════════════════════════════════════════════════════
  function leerMonitoreoLote() {
    var lote = loteActivoAM();
    var raw = (lote && lote.data && lote.data.plagasMonitoreo && typeof lote.data.plagasMonitoreo === 'object')
      ? lote.data.plagasMonitoreo : {};
    var out = {};
    Object.keys(raw).forEach(function (k) {
      var rec = raw[k];
      if (!rec) return;
      if (typeof window.amEsConteoVigente === 'function' && !window.amEsConteoVigente(rec, lote, 21)) return;
      out[k] = rec;
    });
    return out;
  }

  function buscarPlagaPorId(pestId) {
    for (var i = 0; i < SOIL_PESTS.length; i++) {
      if (SOIL_PESTS[i].id === pestId) return SOIL_PESTS[i];
    }
    var ks = Object.keys(PESTS);
    for (var j = 0; j < ks.length; j++) {
      var arr = PESTS[ks[j]];
      for (var k = 0; k < arr.length; k++) {
        if (arr[k].id === pestId) return arr[k];
      }
    }
    return null;
  }

  function evalEstadoUDE(val, ude) {
    if (val === '' || val === null || val === undefined || isNaN(Number(val))) return null;
    var n = Number(val);
    if (n < 0) return null;
    if (n === 0) return { cls: 'ok', txt: '🟢 Sin detección (0 ' + ude.unidad + ')' };
    if (n >= ude.umbral) return { cls: 'high', txt: '🔴 Supera umbral ref. INTA (' + n + ' ≥ ' + ude.umbral + ' ' + ude.unidad + ') — Evaluar control' };
    if (n >= ude.alerta) return { cls: 'med', txt: '🟡 En vigilancia (' + n + ' / umbral ref. ' + ude.umbral + ' ' + ude.unidad + ') — Revisar en 48–72 h' };
    return { cls: 'ok', txt: '🟢 Bajo umbral ref. (' + n + ' / ' + ude.umbral + ' ' + ude.unidad + ')' };
  }

  window.amPlagasGuardarConteo = function (pestId, rawVal) {
    var pest = buscarPlagaPorId(pestId);
    var lote = loteActivoAM();
    if (!pest || !pest.ude || !lote) return;
    lote.data = lote.data || {};
    lote.data.plagasMonitoreo = lote.data.plagasMonitoreo || {};
    var num = rawVal === '' ? null : parseFloat(rawVal);
    var badgeEl = document.getElementById('plg-ude-res-' + pestId);

    if (num !== null && !isNaN(num) && num < 0) {
      if (badgeEl) { badgeEl.className = 'plg-ude-verdict'; badgeEl.textContent = '⚠️ El conteo no puede ser negativo'; }
      if (typeof window.amToast === 'function') window.amToast('El conteo de plagas no puede ser negativo.', 'warn');
      return;
    }

    if (num === null || isNaN(num)) {
      delete lote.data.plagasMonitoreo[pestId];
      if (badgeEl) { badgeEl.className = 'plg-ude-verdict'; badgeEl.textContent = 'Sin conteo cargado'; }
    } else {
      var ev = evalEstadoUDE(num, pest.ude);
      var ctxC = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
      var registro = {
        plagaId: pestId,
        valor: num,
        estado: ev.cls,
        nombre: pest.name,
        unidad: pest.ude.unidad,
        umbral: pest.ude.umbral,
        tipoUmbral: 'umbral_tecnico_referencia_inta',
        cultivo: (ctxC && (ctxC.cultivo || ctxC.cultivoLabel)) || (lote.data && lote.data.cultivo) || '',
        campania: (ctxC && (ctxC.campania || ctxC.fechaSiembra)) || '',
        fecha: today(),
        ts: new Date().toISOString()
      };
      lote.data.plagasMonitoreo[pestId] = registro;
      if (!Array.isArray(lote.data.plagasHistorial)) lote.data.plagasHistorial = [];
      lote.data.plagasHistorial.push(registro);
      if (lote.data.plagasHistorial.length > 100) {
        lote.data.plagasHistorial = lote.data.plagasHistorial.slice(-100);
      }
      if (badgeEl) { badgeEl.className = 'plg-ude-verdict is-' + ev.cls; badgeEl.textContent = ev.txt; }
    }
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  };

  window.amPlagasAPulverizacion = function (pestId) {
    var pest = buscarPlagaPorId(pestId);
    if (!pest || !pest.receta) return;
    var r = pest.receta;
    if (typeof window.pulvPrepararOrdenRapida === 'function') {
      window.pulvPrepararOrdenRapida({
        tipo: 'insecticida',
        productoNombre: r.producto + ' — ' + pest.name,
        dosis: r.dosis,
        unidad: r.unidad || 'L/ha',
        formulacion: r.formSugerida || 'SC',
        sigla: r.formSugerida || 'SC',
        grupo: r.irac || ''
      });
    } else if (typeof window.switchMod === 'function') {
      window.switchMod('pulverizacion');
    }
  };

  window.amPlagasABitacora = function (pestId) {
    var pest = buscarPlagaPorId(pestId);
    if (!pest) return;
    var mon = leerMonitoreoLote()[pestId];
    var conteoTxt = mon ? (' · Conteo: ' + mon.valor + ' ' + mon.unidad + ' (UDE ' + mon.umbral + ')') : '';
    var nota = 'Monitoreo Plagas: ' + pest.name + ' (' + pest.sci + ')' + conteoTxt + (pest.receta ? ' · Referencia: ' + pest.receta.producto + ' (' + pest.receta.irac + ')' : '');
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'incidencia',
        nota: nota,
        quick: {
          estado: (mon && mon.estado === 'high') ? 'Critico' : 'Regular',
          stand: 'Sin evaluar',
          malezas: 'Sin evaluar',
          sanidad: (mon && mon.estado === 'high') ? 'Supera UDE — Aplicar' : 'Monitorear',
          agua: 'Sin evaluar',
          prioridad: (mon && mon.estado === 'high') ? 'Alta' : 'Atencion',
          origenObservacion: 'plagas'
        },
        extra: { plagaId: pest.id, monitoreo: mon || null }
      });
      if (typeof window.amToast === 'function') window.amToast('📝 Monitoreo de ' + pest.name + ' guardado en Bitácora', 'ok');
    }
  };

  window.amPlagasToggleSimVE = function () {
    gState.simVE = !gState.simVE;
    if (gState.ultimoCtx) renderPreSiembra(gState.ultimoCtx);
  };

  function detectarIracUsadosEnLote(lote) {
    var counts = {}, textos = [];
    if (typeof window.amGetAplicacionesEjecutadas === 'function') {
      window.amGetAplicacionesEjecutadas(lote).forEach(function (r) {
        if (r && r._texto) textos.push(r._texto);
      });
    } else if (lote && lote.data) {
      var sources = [];
      if (lote.data.pulverizacion && Array.isArray(lote.data.pulverizacion.aplicaciones)) {
        sources = sources.concat(lote.data.pulverizacion.aplicaciones);
      }
      if (Array.isArray(lote.data.pulvHistorial)) sources = sources.concat(lote.data.pulvHistorial);
      if (Array.isArray(lote.data.aplicaciones)) sources = sources.concat(lote.data.aplicaciones);
      sources.forEach(function (r) {
        if (!r || r.ejecutada === false) return;
        textos.push((r.producto || '') + ' ' + (r.productos || '') + ' ' + (r.obs || ''));
      });
    }
    textos.forEach(function (txt) {
      IRAC_RADAR.forEach(function (g) {
        if (g.re.test(txt)) counts[g.code] = (counts[g.code] || 0) + 1;
      });
    });
    return counts;
  }

  // ═══════════════════════════════════════════════════════════════
  // BLOQUES VISUALES COMPARTIDOS (DARK EXECUTIVE)
  // ═══════════════════════════════════════════════════════════════
  function htmlWeatherStrip(wSummary, intaNear) {
    return (
      '<div class="plg-wstrip">' +
        '<div class="plg-witem"><span class="plg-wval">' + Math.round(wSummary.tmean) + '°C</span><span class="plg-wlbl">T° Media 7d</span></div>' +
        '<div class="plg-witem"><span class="plg-wval">' + Math.round(wSummary.tmin) + '°C</span><span class="plg-wlbl">T° Mín Nocturna</span></div>' +
        '<div class="plg-witem"><span class="plg-wval">' + Math.round(wSummary.hrMean) + '%</span><span class="plg-wlbl">HR Media 7d</span></div>' +
        '<div class="plg-witem"><span class="plg-wval">' + wSummary.precip.toFixed(0) + ' mm</span><span class="plg-wlbl">Lluvia 7d</span></div>' +
        '<div class="plg-witem"><span class="plg-wval">📍 ' + intaNear.distKm + ' km</span><span class="plg-wlbl">INTA ' + escHtml(intaNear.zona.nombre) + '</span></div>' +
      '</div>'
    );
  }

  function htmlHeatmap7d(forecastData, titulo) {
    var fDays = forecastData.forecastDays || [];
    if (!fDays.length) return '';
    var dias2 = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    var html = '<div class="plg-sec-ttl">' + escHtml(titulo || '📅 Favorabilidad climática — próximos 7 días') + '</div>';
    html += '<div class="plg-fwrap"><div class="plg-fhead"><div class="plg-flbl">Plaga</div>';
    fDays.forEach(function (fd) {
      var p = fd.date.split('-');
      html += '<div class="plg-fday"><strong>' + dias2[new Date(fd.date + 'T12:00:00').getDay()] + '</strong><span>' + p[2] + '/' + p[1] + '</span></div>';
    });
    html += '</div>';
    forecastData.diseases.forEach(function (fd) {
      html += '<div class="plg-frow"><div class="plg-fpest"><strong>' + escHtml(fd.name) + '</strong><span>' + escHtml(fd.sci) + '</span></div>';
      fd.dayRisks.forEach(function (dr) {
        var dot = dr.rc === 'high' ? '▲' : dr.rc === 'med' ? '◆' : dr.rc === 'low' ? '●' : '·';
        html += '<div class="plg-fcell"><span class="plg-fdot is-' + dr.rc + '" title="' + riskLabel(dr.rc) + '">' + dot + '</span></div>';
      });
      html += '</div>';
    });
    html += '</div>';
    html += '<div class="plg-legend">' +
      '<span><i class="plg-ldot is-high"></i>Alta presión</span>' +
      '<span><i class="plg-ldot is-med"></i>Media</span>' +
      '<span><i class="plg-ldot is-low"></i>Baja</span>' +
      '<span><i class="plg-ldot is-none"></i>Sin presión</span>' +
    '</div>';
    return html;
  }

  function htmlUdeWidget(pest, monitoreoMap) {
    if (!pest.ude) return '';
    var guard = monitoreoMap[pest.id] || null;
    var valAttr = guard && guard.valor != null ? String(guard.valor) : '';
    var ev = guard ? evalEstadoUDE(guard.valor, pest.ude) : null;
    return (
      '<div class="plg-ude-box">' +
        '<div class="plg-ude-top">' +
          '<label class="plg-ude-lbl" for="plg-ude-inp-' + escHtml(pest.id) + '">🔎 Conteo a campo (' + escHtml(pest.ude.unidad) + ' · UDE ' + pest.ude.umbral + ')</label>' +
          '<input type="number" step="0.5" min="0" class="form-inp plg-ude-inp" id="plg-ude-inp-' + escHtml(pest.id) + '" value="' + escHtml(valAttr) + '" placeholder="0" oninput="amPlagasGuardarConteo(\'' + escHtml(pest.id) + '\', this.value)">' +
        '</div>' +
        '<div class="plg-ude-metodo">' + escHtml(pest.ude.metodo) + '</div>' +
        '<div class="plg-ude-verdict' + (ev ? ' is-' + ev.cls : '') + '" id="plg-ude-res-' + escHtml(pest.id) + '">' + (ev ? escHtml(ev.txt) : 'Cargá tu muestreo para evaluar UDE al instante') + '</div>' +
      '</div>'
    );
  }

  function htmlRecetaBox(pest) {
    if (!pest.receta) return '';
    var r = pest.receta;
    return (
      '<div class="plg-receta-box">' +
        '<div class="plg-receta-top">' +
          '<span>🎯 Control de referencia</span>' +
          '<span class="plg-irac-pill">' + escHtml(r.irac) + '</span>' +
        '</div>' +
        '<div class="plg-receta-main"><strong>' + escHtml(r.producto) + '</strong> · ' + r.dosis + ' ' + escHtml(r.unidad) + ' (' + escHtml(r.formSugerida) + ')</div>' +
        '<div class="plg-receta-nota">' + escHtml(r.nota) + '</div>' +
      '</div>'
    );
  }

  function htmlRadarIRAC() {
    var lote = loteActivoAM();
    var usados = detectarIracUsadosEnLote(lote);
    var html = '<div class="plg-irac-card">' +
      '<div class="plg-irac-hdr">' +
        '<div><div class="plg-irac-ttl">🔄 Radar de Rotación de Modos de Acción Insecticida (IRAC)</div>' +
        '<div class="plg-irac-sub">Alterná grupos IRAC entre aplicaciones para frenar resistencia de cogollero, bolillera, chicharrita y pulgones.</div></div>' +
      '</div><div class="plg-irac-grid">';
    IRAC_RADAR.forEach(function (g) {
      var n = usados[g.code] || 0;
      var cls = n >= 2 ? 'is-rep' : n === 1 ? 'is-use' : 'is-ok';
      var st = n >= 2 ? '🚨 Repetido (' + n + 'x)' : n === 1 ? '⚠️ Usado (1x)' : '✓ Libre';
      html += '<div class="plg-irac-item ' + cls + '" style="--icol:' + g.color + '">' +
        '<div class="plg-irac-top"><strong>' + escHtml(g.label) + '</strong><span>' + st + '</span></div>' +
        '<div class="plg-irac-ej">' + escHtml(g.ej) + '</div>' +
      '</div>';
    });
    html += '</div></div>';
    return html;
  }

  // ═══════════════════════════════════════════════════════════════
  // RENDER MODO PRE-SIEMBRA / IMPLANTACIÓN (ACTIVO, NUNCA VACÍO)
  // ═══════════════════════════════════════════════════════════════
  function renderPreSiembra(ctx) {
    gState.ultimoCtx = ctx;
    var wSummary = ctx.wSummary, intaNear = ctx.intaData.zona, cultivo = ctx.cultivo,
        siembra = ctx.siembra, dailySummaries = ctx.dailySummaries, histDays = ctx.histDays;
    var faltan = Math.max(1, Math.abs(diasDesdeHoy(siembra)));
    var mesSiembra = parseInt(siembra.split('-')[1], 10);
    var esMaizTardio = cultivo === 'maiz' && (mesSiembra >= 11 || mesSiembra <= 1);
    var monitoreoMap = leerMonitoreoLote();
    var cultLabel = labelCultivoAM(cultivo);
    var stageVE = (PHENOLOGY[cultivo] && PHENOLOGY[cultivo].stages[0].code) || 'VE';

    var html = htmlWeatherStrip(wSummary, intaNear);

    // Banner cuenta regresiva + botón simular VE
    html +=
      '<div class="plg-pre-banner">' +
        '<div class="plg-pre-left">' +
          '<div class="plg-pre-kicker">⏳ GUARDIA DE PRE-SIEMBRA E IMPLANTACIÓN · ' + escHtml(cultLabel.toUpperCase()) + '</div>' +
          '<div class="plg-pre-ttl">Faltan ' + faltan + ' día' + (faltan === 1 ? '' : 's') + ' para la siembra (' + formatFecha(siembra) + ')</div>' +
          '<div class="plg-pre-sub">Las alarmas foliares se activarán automáticamente al sembrar. Mientras tanto, monitoreá plagas de suelo y definí el curasemilla antes de entrar con la sembradora.</div>' +
        '</div>' +
        '<div class="plg-pre-actions">' +
          '<button type="button" class="btn ' + (gState.simVE ? 'btn-p' : 'btn-s') + ' btn-sm" onclick="amPlagasToggleSimVE()">' +
            (gState.simVE ? '✓ Viendo proyección en ' + stageVE : '🔮 Simular clima en ' + stageVE) +
          '</button>' +
        '</div>' +
      '</div>';

    // Alerta temprana de Maíz tardío / Chicharrita
    if (esMaizTardio) {
      html +=
        '<div class="plg-tardio-alert">' +
          '<div class="plg-tardio-ico">🦟</div>' +
          '<div>' +
            '<strong>Alerta Preventiva Maíz Tardío (' + formatFecha(siembra) + ') — Chicharrita (Dalbulus maidis)</strong>' +
            '<p>Las siembras de noviembre a enero concentran el mayor riesgo de complejo del achaparramiento (Spiroplasma). Claves pre-siembra: 1) verificar <b>curasemilla insecticida sistémico</b> (tiametoxam/clotianidina + diamida), 2) eliminar <b>maíz guacho</b> en el lote y cabeceras, 3) instalar monitoreo de cogollo desde VE hasta V8.</p>' +
          '</div>' +
        '</div>';
    }

    // Plagas de suelo e implantación filtradas al cultivo
    var sueloList = SOIL_PESTS.filter(function (sp) { return sp.cultivos.indexOf(cultivo) !== -1; });
    html += '<div class="plg-sec-ttl">🪱 Plagas de Suelo e Implantación — evaluar antes de sembrar (' + sueloList.length + ')</div>';
    html += '<div class="plg-grid">';
    sueloList.forEach(function (sp) {
      var evC = sp.evalClima(wSummary);
      html +=
        '<div class="plg-card is-' + evC.rc + '">' +
          '<div class="plg-card-top">' +
            '<div><div class="plg-name">' + sp.icon + ' ' + escHtml(sp.name) + '</div><div class="plg-sci">' + escHtml(sp.sci) + '</div></div>' +
            '<span class="plg-badge is-' + evC.rc + '">' + riskLabel(evC.rc) + '</span>' +
          '</div>' +
          '<div class="plg-bar"><div class="plg-bar-fill is-' + evC.rc + '" style="width:' + evC.score + '%"></div></div>' +
          '<div class="plg-reason">' + escHtml(evC.motivo) + '</div>' +
          htmlUdeWidget(sp, monitoreoMap) +
          htmlRecetaBox(sp) +
          '<div class="plg-card-foot">' +
            '<button type="button" class="btn btn-s btn-sm" onclick="amPlagasABitacora(\'' + escHtml(sp.id) + '\')">📝 Bitácora</button>' +
            '<button type="button" class="btn btn-p btn-sm" onclick="amPlagasAPulverizacion(\'' + escHtml(sp.id) + '\')">💦 Enviar a Caldo</button>' +
          '</div>' +
        '</div>';
    });
    html += '</div>';

    // Si activó simulación en VE, muestra la presión climática proyectada para el cultivo emergiendo
    if (gState.simVE) {
      var simRisks = calcPestRisks(histDays, stageVE, cultivo);
      var simForecast = calcForecastRisks(dailySummaries, stageVE, cultivo);
      html += '<div class="plg-sec-ttl">🔮 Simulación preventiva — Presión climática si ' + escHtml(cultLabel) + ' estuviera hoy en ' + stageVE + '</div>';
      html += renderPestGridHtml(simRisks, monitoreoMap);
      html += htmlHeatmap7d(simForecast, '📅 Pronóstico 7 días proyectado en ' + stageVE);
    } else {
      // Lista compacta de las primeras plagas a vigilar apenas emerja
      var iniciales = (PESTS[cultivo] || []).filter(function (p) { return p.vuln.indexOf(stageVE) !== -1 || p.vuln.indexOf('V4') !== -1 || p.vuln.indexOf('Z21') !== -1; });
      if (iniciales.length) {
        html += '<div class="plg-sec-ttl">👁️ Primeras plagas a vigilar apenas emerja ' + escHtml(cultLabel) + ' (' + stageVE + ')</div>';
        html += '<div class="plg-next-grid">';
        iniciales.forEach(function (p) {
          html +=
            '<div class="plg-next-card">' +
              '<div class="plg-next-top"><span>' + p.icon + ' <strong>' + escHtml(p.name) + '</strong></span><span class="plg-irac-pill">' + escHtml(p.vuln.slice(0, 3).join(' · ')) + '</span></div>' +
              '<div class="plg-next-sci">' + escHtml(p.sci) + '</div>' +
              '<div class="plg-next-rec">' + escHtml(p.rec.high || p.rec.med) + '</div>' +
            '</div>';
        });
        html += '</div>';
      }
      var prevForecast = calcForecastRisks(dailySummaries, stageVE, cultivo);
      html += htmlHeatmap7d(prevForecast, '📅 Pronóstico climático de los próximos 7 días (referencia ' + stageVE + ')');
    }

    html += htmlRadarIRAC();
    document.getElementById('plagas-content').innerHTML = html;
  }

  // ═══════════════════════════════════════════════════════════════
  // RENDER MODO CULTIVO ACTIVO (POST-SIEMBRA)
  // ═══════════════════════════════════════════════════════════════
  function renderPestGridHtml(pestRisks, monitoreoMap) {
    var html = '<div class="plg-grid">';
    pestRisks.forEach(function (pest) {
      var formSugerida = (pest.receta && pest.receta.formSugerida) || 'SC';
      html +=
        '<div class="plg-card is-' + pest.riskClass + '">' +
          '<div class="plg-card-top">' +
            '<div><div class="plg-name">' + pest.icon + ' ' + escHtml(pest.name) + '</div><div class="plg-sci">' + escHtml(pest.sci) + '</div></div>' +
            '<span class="plg-badge is-' + pest.riskClass + '">' + riskLabel(pest.riskClass) + '</span>' +
          '</div>' +
          '<div class="plg-bar"><div class="plg-bar-fill is-' + pest.riskClass + '" style="width:' + pest.score + '%"></div></div>' +
          '<div class="plg-reason">' + escHtml(pest.reason) +
            (!pest.inSeason ? '<div class="plg-feno-note">⏱ Fuera de época estacional esperada · sin alarma</div>'
              : !pest.inVuln ? '<div class="plg-feno-note">⏱ Etapa fuera de ventana vulnerable (' + escHtml(pest.vulnStages.join(', ')) + ')</div>' : '') +
          '</div>' +
          '<div class="plg-rec-line">💡 ' + escHtml(pest.rec) + '</div>' +
          htmlUdeWidget(pest, monitoreoMap) +
          htmlRecetaBox(pest) +
          '<div class="plg-card-foot" data-form="' + escHtml(formSugerida) + '">' +
            '<button type="button" class="btn btn-s btn-sm" onclick="amPlagasABitacora(\'' + escHtml(pest.id) + '\')">📝 Bitácora</button>' +
            '<button type="button" class="btn btn-p btn-sm" onclick="amPlagasAPulverizacion(\'' + escHtml(pest.id) + '\')">💦 Enviar a Caldo</button>' +
          '</div>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  function renderMain(params) {
    var stageInfo = params.stageInfo, wSummary = params.wSummary,
        pestRisks = params.pestRisks, forecastData = params.forecastData,
        communityReports = params.communityReports, intaData = params.intaData,
        cultivo = params.cultivo;

    var stage = stageInfo.stage, icon = (PHENOLOGY[cultivo] && PHENOLOGY[cultivo].icon) || '🌱';
    var countHigh = pestRisks.filter(function (d) { return d.riskClass === 'high'; }).length;
    var countMed = pestRisks.filter(function (d) { return d.riskClass === 'med'; }).length;
    var countLow = pestRisks.filter(function (d) { return d.riskClass !== 'high' && d.riskClass !== 'med'; }).length;
    var monitoreoMap = leerMonitoreoLote();

    var html = htmlWeatherStrip(wSummary, intaData.zona);

    // Fenología + Resumen ejecutivo en 2 columnas
    html +=
      '<div class="plg-top-grid">' +
        '<div class="plg-feno-card">' +
          '<div class="plg-feno-ico">' + icon + '</div>' +
          '<div class="plg-feno-info">' +
            '<div class="plg-feno-k">' + escHtml(labelCultivoAM(cultivo).toUpperCase()) + ' · ETAPA ACTUAL</div>' +
            '<div class="plg-feno-st">' + escHtml(stage.code + ' — ' + stage.name) + '</div>' +
            '<div class="plg-feno-gdd">' + stageInfo.cumGDD + ' GDD acumulados (base ' + ((PHENOLOGY[cultivo] && PHENOLOGY[cultivo].base) || 10) + ' °C) · ' + stageInfo.pct + '% ciclo</div>' +
            '<div class="plg-bar"><div class="plg-bar-fill is-ok" style="width:' + stageInfo.pct + '%"></div></div>' +
          '</div>' +
        '</div>' +
        '<div class="plg-sum-grid">' +
          '<div class="plg-sum-kpi is-high"><strong>' + countHigh + '</strong><span>Presión Alta</span></div>' +
          '<div class="plg-sum-kpi is-med"><strong>' + countMed + '</strong><span>Presión Media</span></div>' +
          '<div class="plg-sum-kpi is-ok"><strong>' + countLow + '</strong><span>Sin Presión</span></div>' +
        '</div>' +
      '</div>';

    html += '<div class="plg-sec-ttl">🐛 Favorabilidad climática (últimos 7 días) + Evaluación UDE en campo</div>';
    html += renderPestGridHtml(pestRisks, monitoreoMap);

    // Solo mostrar bloques INTA / Red comunitaria si realmente hay alertas o reportes cargados
    if (intaData.alerts && intaData.alerts.length) {
      html += '<div class="plg-sec-ttl">📡 Alertas INTA — ' + escHtml(intaData.zona.zona.nombre) + ' (' + intaData.zona.distKm + ' km)</div><div class="plg-grid">';
      intaData.alerts.forEach(function (a) {
        html += '<div class="plg-card"><div class="plg-card-top"><strong>' + escHtml(a.plaga) + '</strong><span class="plg-badge is-med">' + escHtml((a.nivel_alerta || 'info').toUpperCase()) + '</span></div>' +
          '<div class="plg-reason">' + escHtml(a.resumen) + '</div>' +
          '<div class="plg-sci">INTA ' + escHtml(a.zona) + ' · ' + formatFecha(a.fecha_boletin) + '</div></div>';
      });
      html += '</div>';
    }

    if (communityReports && communityReports.length) {
      html += '<div class="plg-sec-ttl">👥 Red comunitaria (radio ' + RADIO_KM + ' km)</div><div class="plg-grid">';
      communityReports.forEach(function (r) {
        var dias = diasDesdeHoy(r.created_at.slice(0, 10));
        html += '<div class="plg-card"><div class="plg-card-top"><strong>' + escHtml(r.plaga_nombre) + '</strong><span class="plg-badge is-med">Sev. ' + r.severidad + '/5 · ' + sevLabel(r.severidad) + '</span></div>' +
          '<div class="plg-reason">' + escHtml(r.reporter_name) + ' · hace ' + (dias === 0 ? 'hoy' : dias + ' d') + ' · 📍 ' + r.distKm + ' km' + (r.nota ? ' — "' + escHtml(r.nota) + '"' : '') + '</div></div>';
      });
      html += '</div>';
    }

    html += htmlHeatmap7d(forecastData, '📅 Favorabilidad climática — próximos 7 días (' + stage.code + ')');
    html += htmlRadarIRAC();

    document.getElementById('plagas-content').innerHTML = html;
  }

  function selectSev(s) {
    gState.selectedSev = s;
    document.querySelectorAll('.sev-btn').forEach(function (btn) {
      var bSev = parseInt(btn.dataset.sev, 10);
      btn.className = 'sev-btn' + (bSev === s ? ' active-' + s : '');
    });
  }

  function enviarReporte() {
    var nombreEl = document.getElementById('rf-nombre');
    if (!nombreEl) return;
    var nombre = nombreEl.value.trim();
    var plagaVal = (document.getElementById('rf-plaga') || {}).value || '';
    var nota = ((document.getElementById('rf-nota') || {}).value || '').trim();
    var lat = parseFloat((document.getElementById('rf-lat') || {}).value);
    var lon = parseFloat((document.getElementById('rf-lon') || {}).value);
    var cultivo = (document.getElementById('rf-cultivo') || {}).value || '';
    var sev = gState.selectedSev;
    if (!nombre || !sev || !supabaseActivo) return;
    var parts = plagaVal.split('|');
    submitReport({ lat: lat, lon: lon, cultivo: cultivo, plaga: parts[0], plaga_nombre: parts[1], severidad: sev, nota: nota || null, reporter_name: nombre }).catch(function () {});
  }

  // ═══════════════════════════════════════════════════════════════
  // MAIN ANALIZAR
  // ═══════════════════════════════════════════════════════════════
  function showLoading(msg) {
    var el = document.getElementById('plagas-content');
    if (el) el.innerHTML = '<div class="plg-loading"><span>🔬</span><p>' + escHtml(msg || 'Analizando presión de plagas...') + '</p></div>';
  }
  function showError(msg) {
    var el = document.getElementById('plagas-content');
    if (el) el.innerHTML = '<div class="plg-error">⚠️ ' + escHtml(msg) + '</div>';
  }

  window.amAnalizarPlagas = function () {
    if (typeof window.plagasPrepararAutoLote === 'function') window.plagasPrepararAutoLote();
    var loteAuto = loteActivoAM();
    var coordsAuto = coordsLoteAM(loteAuto);
    var coordRaw = (document.getElementById('s-coord') || {}).value || '';
    var lat = null, lon = null;
    if (coordsAuto && !isNaN(coordsAuto.lat) && !isNaN(coordsAuto.lon)) {
      lat = coordsAuto.lat; lon = coordsAuto.lon;
    } else if (coordRaw) {
      var parts = coordRaw.replace(/\s/g, '').split(',');
      if (parts.length >= 2) { lat = parseFloat(parts[0]); lon = parseFloat(parts[1]); }
    }

    var dAuto = (loteAuto && loteAuto.data) || {};
    var cultivoEl = document.getElementById('s-cultivo');
    var ctxAuto = loteAuto && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(loteAuto, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    var cultivo = normCultivoAM((ctxAuto && (ctxAuto.cultivo || ctxAuto.cultivoLabel)) || dAuto.cultivo || (dAuto.calcKeys || {})['am_siembra_cultivo'] || (cultivoEl ? cultivoEl.value : 'soja'));
    if (!PESTS[cultivo]) cultivo = 'soja';

    var pfEl = document.getElementById('plagas-siembra');
    var sfEl = document.getElementById('s-fecha');
    var siembra = (ctxAuto && ctxAuto.fechaSiembra) || fechaSiembraLoteAM(loteAuto, cultivo) || ((pfEl && pfEl.value) ? pfEl.value : (sfEl ? sfEl.value : ''));
    if (pfEl && !pfEl.value && siembra) pfEl.value = siembra;

    if (lat === null || isNaN(lat) || lon === null || isNaN(lon)) {
      showError('Seleccioná un lote con coordenadas válidas en el Dashboard.');
      return;
    }
    if (!siembra) {
      var formCard = document.getElementById('plagas-input-card');
      if (formCard) formCard.style.display = 'flex';
      showError('Ingresá la fecha de siembra del cultivo para activar el modelo fenológico y climático.');
      return;
    }

    var targetLoteId = loteAuto && loteAuto.id != null ? String(loteAuto.id) : null;
    var esPreSiembra = siembra > today();
    var btn = document.getElementById('btn-analizar-plagas');
    if (btn) btn.disabled = true;
    showLoading(esPreSiembra ? 'Evaluando clima y guardia de suelo pre-siembra...' : 'Consultando clima real, GDD y presión de plagas...');

    var archiveEnd = daysAgo(15);
    var needArchive = !esPreSiembra && siembra < archiveEnd;
    var archiveP = needArchive ? fetchClimateArchive(lat, lon, siembra, archiveEnd) : Promise.resolve(null);
    var forecastP = fetchClimateForecast(lat, lon);
    var communityP = esPreSiembra ? Promise.resolve([]) : fetchCommunityReports(lat, lon, cultivo);
    var intaP = fetchIntaAlerts(lat, lon);

    Promise.all([archiveP, forecastP, communityP, intaP]).then(function (results) {
      var archiveData = results[0], forecastData = results[1],
          communityReports = results[2], intaData = results[3];
      var loteActualNow = loteActivoAM();
      var sigueMismoLote = !targetLoteId || (loteActualNow && String(loteActualNow.id) === targetLoteId);

      var dailySummaries = buildDailySummaries(forecastData);
      var histDays = dailySummaries.filter(function (d) { return !d.isForecast; });
      var last7 = histDays.slice(-7);
      var wSummary = {
        tmean: last7.reduce(function (a, d) { return a + d.tmean; }, 0) / (last7.length || 1),
        tmin: last7.length ? Math.min.apply(null, last7.map(function (d) { return d.tmin; })) : 15,
        hrMean: last7.reduce(function (a, d) { return a + d.hrMean; }, 0) / (last7.length || 1),
        precip: last7.reduce(function (a, d) { return a + d.precip; }, 0)
      };

      if (esPreSiembra) {
        if (sigueMismoLote) {
          renderPreSiembra({
            wSummary: wSummary, intaData: intaData, cultivo: cultivo,
            siembra: siembra, dailySummaries: dailySummaries, histDays: histDays
          });
        }
        return;
      }

      var cumGDD = calcCumGDD(archiveData, dailySummaries, siembra, cultivo);
      var stageResult = getStage(cumGDD, cultivo);
      stageResult.cumGDD = cumGDD;

      var stageCode = stageResult.stage.code;
      var pestRisks = calcPestRisks(histDays, stageCode, cultivo);
      var forecast = calcForecastRisks(dailySummaries, stageCode, cultivo);

      try {
        var lotePl = targetLoteId
          ? (typeof window.amGetLotePorId === 'function' ? window.amGetLotePorId(targetLoteId) : loteAuto)
          : loteActivoAM();
        if (lotePl) {
          lotePl.data = lotePl.data || {};
          lotePl.data.calcKeys = lotePl.data.calcKeys || {};
          var activasPl = pestRisks.filter(function (p) { return (p.riskClass === 'high' || p.riskClass === 'med') && p.inSeason && p.inVuln; });
          lotePl.data.riesgoPlagas = {
            ts: new Date().toISOString(),
            cultivo: cultivo,
            etapa: stageCode,
            altas: activasPl.filter(function (p) { return p.riskClass === 'high'; }).map(function (p) { return { id: p.id, name: p.name, score: p.score }; }),
            medias: activasPl.filter(function (p) { return p.riskClass === 'med'; }).map(function (p) { return { id: p.id, name: p.name, score: p.score }; })
          };
          var prevAl = [];
          try { prevAl = JSON.parse(lotePl.data.calcKeys.am_alertas_activas || '[]'); } catch (_) { prevAl = []; }
          if (!Array.isArray(prevAl)) prevAl = [];
          var sinPl = prevAl.filter(function (a) { return a && a.origen !== 'plagas'; });
          activasPl.forEach(function (p) {
            sinPl.push({
              id: 'plaga_' + p.id, origen: 'plagas', categoria: 'plagas',
              nivel: p.riskClass === 'high' ? 'CRITICO' : 'ATENCION',
              titulo: 'Plaga: ' + p.name, detalle: p.reason, accion: p.rec, modulo: 'plagas'
            });
          });
          lotePl.data.calcKeys.am_alertas_activas = JSON.stringify(sinPl);
          lotePl.data.calcKeys.am_alertas_ts = new Date().toISOString();
          if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
        }
      } catch (_) {}

      if (!sigueMismoLote) return;
      renderMain({
        stageInfo: stageResult, wSummary: wSummary, pestRisks: pestRisks,
        forecastData: forecast, communityReports: communityReports,
        intaData: intaData, cultivo: cultivo, lat: lat, lon: lon
      });
    }).catch(function (err) {
      showError('Error al consultar datos climáticos: ' + (err && err.message ? err.message : 'reintentá en unos segundos'));
    }).finally(function () {
      if (btn) btn.disabled = false;
    });
  };

  // ── PANEL ESTACIONAL DE PLAGAS ────────────────────────
  var PLAGAS_ESTACIONAL = {
    soja: {
      spodoptera_soja: [10, 11, 12, 1],
      anticarsia:      [11, 12, 1, 2],
      medidora_soja:   [11, 12, 1, 2, 3],
      bolillera_soja:  [10, 11, 12, 1, 2],
      chinche_cuernos: [12, 1, 2, 3],
      trips_soja:      [11, 12, 1, 2]
    },
    maiz: {
      chicharrita_maiz:     [10, 11, 12, 1, 2, 3],
      spodoptera_maiz:      [9, 10, 11, 12, 1, 2],
      chinche_cuernos_maiz: [9, 10, 11, 12, 1],
      diatraea:             [11, 12, 1, 2, 3],
      diabrotica:           [10, 11, 12, 1]
    },
    trigo: {
      pulgon_verde:    [6, 7, 8, 9],
      pulgon_amarillo: [8, 9, 10],
      sitobion:        [9, 10, 11]
    },
    cebada: {
      pulgon_verde_cebada:    [6, 7, 8, 9],
      pulgon_amarillo_cebada: [8, 9, 10],
      sitobion_cebada:        [9, 10, 11]
    },
    girasol: {
      helicoverpa:          [11, 12, 1],
      trips_girasol:        [10, 11, 12],
      isoca_peluda_girasol: [11, 12, 1, 2]
    },
    sorgo: {
      pulgon_amarillo_sorgo: [11, 12, 1, 2, 3],
      cogollero_sorgo:       [10, 11, 12, 1, 2],
      diatraea_sorgo:        [12, 1, 2, 3],
      mosquita_sorgo:        [12, 1, 2]
    }
  };

  window.plagasRenderEstacional = function () {
    // Dispara automáticamente el análisis completo (incluyendo modo Pre-siembra activo)
    if (typeof window.amAnalizarPlagas === 'function') {
      window.amAnalizarPlagas();
    }
  };

  window.selectSev = selectSev;
  window.enviarReporte = enviarReporte;
  window.amPlagasUtils = {
    calcPestRisks: calcPestRisks,
    stageInVuln: stageInVuln,
    PESTS: PESTS,
    PHENOLOGY: PHENOLOGY,
    SOIL_PESTS: SOIL_PESTS
  };
})();
