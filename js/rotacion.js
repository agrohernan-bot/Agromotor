// ════════════════════════════════════════════════════════════════════
// AGROMOTOR — rotacion.js  v2.0
// Planificador de Rotación Multiañal (5 campañas · Dark Executive)
// · Incluye doble cultivo (Trigo/Soja 2ª, Cebada/Soja 2ª) y Cultivo de Servicio
// · Balance de Nitrógeno (INTA/AACREA), Balance de Carbono/Rastrojo (t MS/ha)
// · Índice de Intensificación Verde (%) y Riesgo de Malezas Resistentes / HRAC
// · 4 Plantillas regionales + Herencia y sincronización bidireccional con Planificación
// · Gráfico dual N/Carbono + Exportación PDF y PNG
// ════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  // ── DATOS AGRONÓMICOS DE CULTIVOS (INTA / AACREA Argentina) ─────────
  // nFij/nExt/nRes: kg N/ha · rastrojoTms: t MS/ha de residuo aportado · diasVerdes: días/año con raíces vivas
  var CULTIVOS = {
    'Soja':          { color:'#e5b84b', emoji:'🌱', grupo:'leguminosa',          tipo:'dicot',    nFij:135, nExt:185, nRes:10, rastrojoTms:3.8,  diasVerdes:140 },
    'Maíz':          { color:'#4ec97e', emoji:'🌽', grupo:'cereal_verano',       tipo:'graminea', nFij:0,   nExt:145, nRes:35, rastrojoTms:11.5, diasVerdes:150 },
    'Trigo/Soja 2ª': { color:'#4fc3f7', emoji:'🌾', grupo:'doble_cultivo',       tipo:'mixto',    nFij:95,  nExt:215, nRes:35, rastrojoTms:9.5,  diasVerdes:270 },
    'Cebada/Soja 2ª':{ color:'#64b5f6', emoji:'🌾', grupo:'doble_cultivo',       tipo:'mixto',    nFij:95,  nExt:205, nRes:32, rastrojoTms:9.2,  diasVerdes:265 },
    'Trigo':         { color:'#c8a255', emoji:'🌾', grupo:'cereal_invierno',     tipo:'graminea', nFij:0,   nExt:110, nRes:25, rastrojoTms:6.2,  diasVerdes:145 },
    'Cebada':        { color:'#b89448', emoji:'🌾', grupo:'cereal_invierno',     tipo:'graminea', nFij:0,   nExt:105, nRes:22, rastrojoTms:6.0,  diasVerdes:135 },
    'Colza':         { color:'#f2d06b', emoji:'🟡', grupo:'oleaginosa_invierno', tipo:'dicot',    nFij:0,   nExt:115, nRes:18, rastrojoTms:5.4,  diasVerdes:165 },
    'Girasol':       { color:'#ffd54f', emoji:'🌻', grupo:'oleaginosa',          tipo:'dicot',    nFij:0,   nExt:95,  nRes:10, rastrojoTms:4.4,  diasVerdes:135 },
    'Sorgo':         { color:'#e07042', emoji:'🌾', grupo:'cereal_verano',       tipo:'graminea', nFij:0,   nExt:95,  nRes:38, rastrojoTms:10.5, diasVerdes:140 },
    'Servicio':      { color:'#26a69a', emoji:'🌿', grupo:'servicio',            tipo:'mixto',    nFij:75,  nExt:0,   nRes:20, rastrojoTms:6.0,  diasVerdes:175 },
    'Barbecho':      { color:'#78909c', emoji:'🟫', grupo:'barbecho',            tipo:'barbecho', nFij:0,   nExt:0,   nRes:0,  rastrojoTms:0.4,  diasVerdes:0   },
  };

  // Matriz de compatibilidad INTA/AACREA (1-5) para (predecesor → sucesor)
  var COMPAT = {
    'Soja→Soja':                { score:1, riesgo:'alto',  nota:'Monocultivo de soja: alto riesgo de quiste SCN, Phytophthora y pérdida de carbono.' },
    'Soja→Maíz':                { score:5, riesgo:'bajo',  nota:'Excelente: Maíz aprovecha el N residual de soja y aporta alto volumen de rastrojo.' },
    'Soja→Trigo/Soja 2ª':       { score:4, riesgo:'bajo',  nota:'Muy buena intensificación; vigilar presencia de latifoliadas y balance de P.' },
    'Soja→Cebada/Soja 2ª':      { score:4, riesgo:'bajo',  nota:'Muy buena: cebada libera el lote temprano para la soja de 2ª.' },
    'Soja→Trigo':               { score:4, riesgo:'bajo',  nota:'Muy buena secuencia clásica pampeana.' },
    'Soja→Cebada':              { score:4, riesgo:'bajo',  nota:'Muy buena: aprovecha N residual y deja ventana temprana.' },
    'Soja→Colza':               { score:3, riesgo:'medio', nota:'Aceptable: ambas son hospedantes de Sclerotinia; monitorear lotes húmedos.' },
    'Soja→Girasol':             { score:2, riesgo:'medio', nota:'Dos dicotiledóneas seguidas: riesgo de Sclerotinia y presión de latifoliadas.' },
    'Soja→Sorgo':               { score:4, riesgo:'bajo',  nota:'Muy buena: leguminosa → gramínea rústica que corta enfermedades de soja.' },
    'Soja→Servicio':            { score:5, riesgo:'bajo',  nota:'Excelente: cubre suelo desnudo post-soja y frena malezas invernales.' },
    'Soja→Barbecho':            { score:3, riesgo:'medio', nota:'Válido para recarga hídrica, pero con bajo rastrojo aumenta erosión y malezas.' },

    'Maíz→Soja':                { score:5, riesgo:'bajo',  nota:'Excelente: secuencia clásica pampeana de alta sanidad y estabilidad.' },
    'Maíz→Maíz':                { score:2, riesgo:'alto',  nota:'Riesgo de chicharrita (Spiroplasma), tizón y exceso de rastrojo en siembra.' },
    'Maíz→Trigo/Soja 2ª':       { score:4, riesgo:'bajo',  nota:'Muy buena intensificación; cuidar manejo de rastrojo de maíz y N inicial.' },
    'Maíz→Cebada/Soja 2ª':      { score:4, riesgo:'bajo',  nota:'Buena intensificación; vigilar volumen de rastrojo de maíz.' },
    'Maíz→Trigo':               { score:3, riesgo:'medio', nota:'Aceptable: alto rastrojo puede inmovilizar N y elevar riesgo de Fusarium.' },
    'Maíz→Cebada':              { score:3, riesgo:'medio', nota:'Aceptable: vigilar rastrojo y N disponible al macollaje.' },
    'Maíz→Colza':               { score:4, riesgo:'bajo',  nota:'Muy buena: corta ciclo de gramíneas y mejora porosidad.' },
    'Maíz→Girasol':             { score:5, riesgo:'bajo',  nota:'Excelente: gramínea → oleaginosa, corta Sclerotinia y diversifica raíces.' },
    'Maíz→Sorgo':               { score:2, riesgo:'alto',  nota:'Dos gramíneas de verano seguidas: alta presión de malezas gramíneas.' },
    'Maíz→Servicio':            { score:5, riesgo:'bajo',  nota:'Excelente: vicia fija N y acelera ciclado de rastrojo de maíz.' },
    'Maíz→Barbecho':            { score:4, riesgo:'bajo',  nota:'Buena cobertura de rastrojo durante el barbecho para recarga hídrica.' },

    'Trigo/Soja 2ª→Maíz':       { score:5, riesgo:'bajo',  nota:'Excelente rotación intensificada: máxima salud de suelo y balance C.' },
    'Trigo/Soja 2ª→Girasol':    { score:3, riesgo:'medio', nota:'Aceptable, pero la soja de 2ª precede a otra dicotiledónea (vigilar Sclerotinia).' },
    'Trigo/Soja 2ª→Sorgo':      { score:5, riesgo:'bajo',  nota:'Excelente: suma gramínea de verano tolerante a déficit hídrico.' },
    'Trigo/Soja 2ª→Soja':       { score:2, riesgo:'alto',  nota:'Soja sobre soja de 2ª: evitar dos leguminosas estivales seguidas.' },
    'Trigo/Soja 2ª→Trigo/Soja 2ª': { score:2, riesgo:'alto', nota:'Repetir doble cultivo consecutivo acumula enfermedades foliares y extrae mucho P.' },
    'Trigo/Soja 2ª→Servicio':   { score:5, riesgo:'bajo',  nota:'Excelente puente regenerativo antes de Maíz o Girasol.' },

    'Cebada/Soja 2ª→Maíz':      { score:5, riesgo:'bajo',  nota:'Excelente: alta captura de carbono y sanidad.' },
    'Cebada/Soja 2ª→Sorgo':     { score:5, riesgo:'bajo',  nota:'Muy buena diversificación hacia gramínea estival.' },
    'Cebada/Soja 2ª→Soja':      { score:2, riesgo:'alto',  nota:'Evitar soja consecutiva tras soja de 2ª.' },
    'Cebada/Soja 2ª→Girasol':   { score:3, riesgo:'medio', nota:'Cuidar Sclerotinia tras soja de 2ª.' },

    'Trigo→Soja':               { score:5, riesgo:'bajo',  nota:'Excelente: gramínea de invierno → leguminosa de verano.' },
    'Trigo→Maíz':               { score:4, riesgo:'bajo',  nota:'Muy buena: diversificación de épocas y excelente cobertura de rastrojo.' },
    'Trigo→Trigo':              { score:1, riesgo:'alto',  nota:'Muy alto riesgo de Fusarium, manchas foliares y roya. Evitar.' },
    'Trigo→Cebada':             { score:2, riesgo:'alto',  nota:'Dos cereales de invierno seguidos: alta presión de manchas foliares.' },
    'Trigo→Girasol':            { score:4, riesgo:'bajo',  nota:'Muy buena: gramínea → oleaginosa.' },
    'Trigo→Sorgo':              { score:4, riesgo:'bajo',  nota:'Buena: alterna invierno/verano con alta cobertura.' },
    'Trigo→Colza':              { score:4, riesgo:'bajo',  nota:'Muy buena: diversifica familia dentro de cultivos invernales.' },
    'Trigo→Servicio':           { score:4, riesgo:'bajo',  nota:'Buena alternativa regenerativa.' },
    'Trigo→Barbecho':           { score:4, riesgo:'bajo',  nota:'Válido para recarga hídrica hacia gruesa de 1ª.' },

    'Cebada→Soja':              { score:5, riesgo:'bajo',  nota:'Excelente doble cultivo por cosecha temprana.' },
    'Cebada→Maíz':              { score:4, riesgo:'bajo',  nota:'Muy buena diversificación invierno/verano.' },
    'Cebada→Cebada':            { score:1, riesgo:'alto',  nota:'Evitar: fuerte acumulación de mancha en red y escaldadura.' },
    'Cebada→Trigo':             { score:2, riesgo:'alto',  nota:'Dos cereales de invierno seguidos: evitar.' },
    'Cebada→Girasol':           { score:4, riesgo:'bajo',  nota:'Buena rotación gramínea → oleaginosa.' },
    'Cebada→Sorgo':             { score:4, riesgo:'bajo',  nota:'Buena cobertura y sanidad.' },
    'Cebada→Colza':             { score:4, riesgo:'bajo',  nota:'Buena rotación de familias invernales.' },

    'Girasol→Maíz':             { score:5, riesgo:'bajo',  nota:'Excelente: oleaginosa → gramínea de alto aporte de rastrojo.' },
    'Girasol→Trigo/Soja 2ª':    { score:4, riesgo:'bajo',  nota:'Muy buena: trigo corta el puente de Sclerotinia.' },
    'Girasol→Trigo':            { score:4, riesgo:'bajo',  nota:'Buena: trigo corta ciclo de Sclerotinia.' },
    'Girasol→Sorgo':            { score:4, riesgo:'bajo',  nota:'Buena diversificación hacia gramínea rústica.' },
    'Girasol→Soja':             { score:2, riesgo:'medio', nota:'Riesgo de Sclerotinia cruzada (dos dicotiledóneas seguidas).' },
    'Girasol→Girasol':          { score:1, riesgo:'alto',  nota:'Prohibido: acumulación severa de Sclerotinia y Phoma (esperar 3–4 años).' },

    'Sorgo→Soja':               { score:4, riesgo:'bajo',  nota:'Muy buena: leguminosa corta ciclo sanitario del sorgo.' },
    'Sorgo→Girasol':            { score:4, riesgo:'bajo',  nota:'Buena: gramínea → oleaginosa.' },
    'Sorgo→Trigo/Soja 2ª':      { score:4, riesgo:'bajo',  nota:'Buena intensificación; vigilar N inicial por rastrojo C/N alto.' },
    'Sorgo→Maíz':               { score:2, riesgo:'alto',  nota:'Dos gramíneas de verano seguidas: presión de malezas gramíneas.' },
    'Sorgo→Sorgo':              { score:2, riesgo:'alto',  nota:'Evitar repetición: alelopatía y sanidad.' },

    'Colza→Maíz':               { score:5, riesgo:'bajo',  nota:'Excelente: raíz pivotante de colza mejora estructura para Maíz.' },
    'Colza→Trigo':              { score:5, riesgo:'bajo',  nota:'Excelente corte sanitario para cereales de invierno.' },
    'Colza→Sorgo':              { score:5, riesgo:'bajo',  nota:'Excelente corte sanitario y aprovechamiento de N.' },
    'Colza→Soja':               { score:3, riesgo:'medio', nota:'Aceptable: vigilar Sclerotinia.' },
    'Colza→Girasol':            { score:2, riesgo:'alto',  nota:'Ambas oleaginosas susceptibles a Sclerotinia.' },
    'Colza→Colza':              { score:1, riesgo:'alto',  nota:'Prohibido repetir: Phoma y Sclerotinia.' },

    'Servicio→Maíz':            { score:5, riesgo:'bajo',  nota:'Excelente: aporte de N biológico (vicia) + supresión de malezas.' },
    'Servicio→Girasol':         { score:5, riesgo:'bajo',  nota:'Muy buena: cobertura viva y corte de malezas.' },
    'Servicio→Soja':            { score:4, riesgo:'bajo',  nota:'Muy buena: centeno/avena aportan cobertura que frena Yuyo colorado.' },
    'Servicio→Sorgo':           { score:5, riesgo:'bajo',  nota:'Excelente inicio limpio de malezas.' },

    'Barbecho→Maíz':            { score:4, riesgo:'bajo',  nota:'Recarga hídrica favorable para Maíz de 1ª.' },
    'Barbecho→Girasol':         { score:4, riesgo:'bajo',  nota:'Recarga hídrica favorable para Girasol de 1ª.' },
    'Barbecho→Soja':            { score:4, riesgo:'bajo',  nota:'Buena recarga hídrica.' },
    'Barbecho→Sorgo':           { score:4, riesgo:'bajo',  nota:'Buena estabilidad.' },
    'Barbecho→Barbecho':        { score:1, riesgo:'alto',  nota:'Dos años sin cultivo: erosión, pérdida de carbono y lucro cesante.' },
  };

  var PRESETS = {
    nucleo:       ['Trigo/Soja 2ª', 'Maíz', 'Soja', 'Trigo/Soja 2ª', 'Maíz'],
    nea:          ['Trigo/Soja 2ª', 'Maíz', 'Girasol', 'Trigo/Soja 2ª', 'Sorgo'],
    nina:         ['Trigo', 'Girasol', 'Sorgo', 'Soja', 'Trigo/Soja 2ª'],
    regenerativa: ['Servicio', 'Maíz', 'Trigo/Soja 2ª', 'Servicio', 'Girasol']
  };

  var _chart = null;
  var _secuencia = [];
  var _lastEval = null;

  function gi(id) { return document.getElementById(id); }
  function gv(id) { var e = gi(id); return e ? (e.value || '').trim() : ''; }

  function _normCultivo(raw) {
    if (!raw) return null;
    if (CULTIVOS[raw]) return raw;
    var n = String(raw).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    var found = Object.keys(CULTIVOS).find(function (c) {
      return c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === n;
    });
    return found || null;
  }

  function _campLabels() {
    var now = new Date();
    var y = now.getFullYear();
    var m = now.getMonth() + 1;
    var yAct = m <= 5 ? y - 1 : y;
    var s2 = function (yr) { return String(yr).slice(-2); };
    // Slot 0 = Antecesor (campaña pasada), Slot 1 = Actual, Slot 2 = Próxima, Slot 3 = +2, Slot 4 = +3
    return [yAct - 1, yAct, yAct + 1, yAct + 2, yAct + 3].map(function (yr) {
      return yr + '/' + s2(yr + 1);
    });
  }

  function cultOpts(selId, selected) {
    var el = gi(selId);
    if (!el) return;
    el.innerHTML = Object.keys(CULTIVOS).map(function (c) {
      var d = CULTIVOS[c];
      return '<option value="' + c + '"' + (c === selected ? ' selected' : '') + '>' + d.emoji + ' ' + c + '</option>';
    }).join('');
  }

  function _secuenciaDesdeLote(lote) {
    var d = (lote && lote.data) || {};
    var ps = d.planificacionSiembra || {};
    var pVer = ps.verano || {};
    var pInv = ps.invierno || {};
    var prox = pVer.proximaCampana || {};

    var ant = _normCultivo(d.antecesor) || (pInv.cultivo ? _normCultivo(pInv.cultivo) : null) || 'Trigo';
    var cAct = _normCultivo(pVer.cultivo || d.cultivo) || 'Maíz';
    var cProx = _normCultivo(prox.cultivo) || (cAct === 'Maíz' ? 'Soja' : cAct === 'Soja' ? 'Maíz' : 'Girasol');
    var c3 = cProx === 'Soja' ? 'Trigo/Soja 2ª' : (cProx === 'Girasol' ? 'Maíz' : 'Trigo/Soja 2ª');
    var c4 = c3 === 'Trigo/Soja 2ª' ? 'Maíz' : 'Soja';
    return [ant, cAct, cProx, c3, c4];
  }

  function inicializar(forzarDesdeLote) {
    var lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    var guardada = !forzarDesdeLote && lote && lote.data && Array.isArray(lote.data.rotacion) && lote.data.rotacion.length === 5
      ? lote.data.rotacion.map(_normCultivo).filter(Boolean)
      : null;

    // Detectar secuencia placeholder heredada del módulo viejo (5 Sojas sin edición manual)
    // cuando el lote tiene otro cultivo activo o antecesor real cargado en Planificación
    var esPlaceholderViejo = false;
    if (guardada && guardada.length === 5 && lote && lote.data && !lote.data.rotacionManual) {
      var todasSoja = guardada.every(function (c) { return c === 'Soja'; });
      var cultLote = _normCultivo((lote.data.planificacionSiembra && lote.data.planificacionSiembra.verano && lote.data.planificacionSiembra.verano.cultivo) || lote.data.cultivo);
      var antLote = _normCultivo(lote.data.antecesor);
      if (todasSoja && ((cultLote && cultLote !== 'Soja') || (antLote && antLote !== 'Soja'))) {
        esPlaceholderViejo = true;
      }
    }

    var usandoGuardada = !!(guardada && guardada.length === 5 && !esPlaceholderViejo);
    if (usandoGuardada) {
      _secuencia = guardada.slice();
    } else {
      _secuencia = _secuenciaDesdeLote(lote);
    }

    for (var i = 0; i < 5; i++) cultOpts('rot-cult-' + i, _secuencia[i]);
    var labels = _campLabels();
    for (var j = 0; j < 5; j++) {
      var lbl = gi('rot-anio-lbl-' + j);
      if (lbl) lbl.textContent = labels[j];
    }
    var note = gi('rot-lote-sync-note');
    if (note && lote) {
      note.textContent = 'Lote activo: ' + (lote.nombre || 'Lote') + (usandoGuardada ? ' · secuencia guardada' : ' · armada desde tu planificación');
    }
  }

  // ── CÁLCULOS AGRONÓMICOS ──────────────────────────────
  function calcularMetricas(secuencia) {
    var nAcum = 0;
    var nData = [];
    var totRastrojo = 0;
    var totDiasVerdes = 0;
    var cntGram = 0, cntDicot = 0, cntMixto = 0;

    secuencia.forEach(function (nombre) {
      var d = CULTIVOS[nombre] || CULTIVOS['Soja'];
      var nBalance = d.nFij + d.nRes - d.nExt;
      nAcum += nBalance;
      totRastrojo += d.rastrojoTms;
      totDiasVerdes += d.diasVerdes;
      if (d.tipo === 'graminea') cntGram++;
      else if (d.tipo === 'dicot') cntDicot++;
      else if (d.tipo === 'mixto') cntMixto++;
      nData.push({ nombre: nombre, nBalance: nBalance, nAcum: nAcum, rastrojo: d.rastrojoTms, diasVerdes: d.diasVerdes });
    });

    var compatData = [];
    var sumCompat = 0, nCompat = 0;
    for (var i = 0; i < secuencia.length; i++) {
      var actual = secuencia[i];
      var anterior = i > 0 ? secuencia[i - 1] : null;
      var key = anterior ? (anterior + '→' + actual) : null;
      var compat = key ? (COMPAT[key] || { score: 3, riesgo: 'medio', nota: 'Secuencia intermedia — vigilar malezas y fertilidad.' }) : null;
      if (compat) { sumCompat += compat.score; nCompat++; }
      compatData.push({ cultivo: actual, anterior: anterior, compat: compat });
    }

    var uniq = {};
    secuencia.forEach(function (c) { uniq[c] = true; });
    var diversidad = Object.keys(uniq).length;

    var rastrojoProm = totRastrojo / Math.max(1, secuencia.length);
    var intensifPct = Math.min(100, Math.round((totDiasVerdes / (secuencia.length * 365)) * 100));

    // Score compuesto 0–100: 60% compatibilidad sanitaria + 25% carbono/rastrojo + 15% diversidad
    var scoreCompat = nCompat > 0 ? (sumCompat / nCompat) * 20 : 60;
    var scoreCarb = Math.min(100, Math.round((rastrojoProm / 7.5) * 100));
    var scoreDiv = Math.min(100, diversidad * 25);
    var score = Math.round(scoreCompat * 0.60 + scoreCarb * 0.25 + scoreDiv * 0.15);

    // Riesgo de malezas resistentes (balance gramíneas vs dicotiledóneas)
    var totalCult = cntGram + cntDicot + cntMixto;
    var ratioGram = totalCult > 0 ? Math.round(((cntGram + cntMixto * 0.5) / totalCult) * 100) : 0;
    var malNivel = 'Bajo', malTone = 'ok', malNota = 'Buen equilibrio gramíneas/dicotiledóneas (' + ratioGram + '% gramíneas) para rotar modos de acción HRAC.';
    if (ratioGram < 30 || ratioGram > 75 || diversidad <= 2) {
      malNivel = 'Alto'; malTone = 'err';
      malNota = ratioGram < 30
        ? 'Predominio fuerte de dicotiledóneas (' + (100 - ratioGram) + '%): alta presión de Yuyo colorado / Rama negra.'
        : 'Predominio de gramíneas (' + ratioGram + '%): riesgo de Eleusine, Echinochloa y Lolium resistentes.';
    } else if (ratioGram < 40 || ratioGram > 65) {
      malNivel = 'Moderado'; malTone = 'warn';
      malNota = 'Desbalance moderado (' + ratioGram + '% gramíneas): alternar preemergentes y modos HRAC.';
    }

    return {
      nData: nData,
      compatData: compatData,
      score: score,
      diversidad: diversidad,
      rastrojoProm: Math.round(rastrojoProm * 10) / 10,
      intensifPct: intensifPct,
      ratioGram: ratioGram,
      malNivel: malNivel,
      malTone: malTone,
      malNota: malNota
    };
  }

  // ── RENDER KPIs, TABLA, DIAGNÓSTICO Y GRÁFICO DARK EXECUTIVE ────────
  function renderKPIs(ev) {
    var colScore = ev.score >= 80 ? '#7EE09B' : ev.score >= 60 ? '#F5D27E' : '#F59886';
    if (gi('rot-score-val')) { gi('rot-score-val').textContent = ev.score + '/100'; gi('rot-score-val').style.color = colScore; }
    if (gi('rot-score-bar')) { gi('rot-score-bar').style.width = ev.score + '%'; gi('rot-score-bar').style.background = colScore; }
    if (gi('rot-score-lbl')) {
      gi('rot-score-lbl').textContent = ev.score >= 80 ? 'Excelente' : ev.score >= 60 ? 'Aceptable' : 'Mejorar';
      gi('rot-score-lbl').style.color = colScore;
    }

    var colC = ev.rastrojoProm >= 6.5 ? '#7EE09B' : ev.rastrojoProm >= 5.0 ? '#F5D27E' : '#F59886';
    if (gi('rot-c-val')) { gi('rot-c-val').textContent = ev.rastrojoProm.toFixed(1) + ' t MS/ha'; gi('rot-c-val').style.color = colC; }
    if (gi('rot-c-sub')) {
      gi('rot-c-sub').textContent = ev.rastrojoProm >= 6.5
        ? 'Balance positivo de Carbono / MO (meta ≥ 6.5 t MS)'
        : (ev.rastrojoProm >= 5.0 ? 'Equilibrio justo — sumar gramíneas o servicio' : 'Déficit de rastrojo — riesgo de pérdida de MO y erosión');
    }

    var colInt = ev.intensifPct >= 55 ? '#7EE09B' : ev.intensifPct >= 40 ? '#F5D27E' : '#F59886';
    if (gi('rot-int-val')) { gi('rot-int-val').textContent = ev.intensifPct + '% verde'; gi('rot-int-val').style.color = colInt; }
    if (gi('rot-int-sub')) {
      gi('rot-int-sub').textContent = ev.diversidad + ' especies/secuencias distintas · ' + Math.round(ev.intensifPct * 3.65) + ' días verdes/año';
    }

    var colMal = ev.malTone === 'ok' ? '#7EE09B' : ev.malTone === 'warn' ? '#F5D27E' : '#F59886';
    if (gi('rot-mal-val')) { gi('rot-mal-val').textContent = ev.malNivel; gi('rot-mal-val').style.color = colMal; }
    if (gi('rot-mal-sub')) { gi('rot-mal-sub').textContent = ev.ratioGram + '% gramíneas · ' + (100 - ev.ratioGram) + '% dicotiledóneas'; }

    // Resumen compacto debajo del gráfico para balancear columnas
    var sumBox = gi('rot-chart-summary');
    if (sumBox && ev.nData && ev.nData.length) {
      var nFinal = ev.nData[ev.nData.length - 1].nAcum;
      var cTotal = ev.nData.reduce(function (s, d) { return s + d.rastrojo; }, 0);
      var metaGap = Math.round((ev.rastrojoProm - 6.5) * 10) / 10;
      sumBox.innerHTML =
        '<div class="rot-sum-pill"><span>Balance N (5 camp.)</span><strong style="color:' + (nFinal >= 0 ? '#7EE09B' : '#F59886') + '">' + (nFinal >= 0 ? '+' : '') + nFinal + ' kg/ha</strong></div>' +
        '<div class="rot-sum-pill"><span>Rastrojo total (5 años)</span><strong style="color:' + colC + '">' + cTotal.toFixed(1) + ' t MS/ha</strong></div>' +
        '<div class="rot-sum-pill"><span>vs. Meta MO (6.5 t/año)</span><strong style="color:' + (metaGap >= 0 ? '#7EE09B' : '#F5D27E') + '">' + (metaGap >= 0 ? '+' : '') + metaGap.toFixed(1) + ' t/año</strong></div>';
    }
  }

  function renderTabla(secuencia, ev) {
    var cont = gi('rot-tabla');
    if (!cont) return;
    var labels = _campLabels();
    var scoreCol = function (s) { return s >= 4 ? '#7EE09B' : s === 3 ? '#F5D27E' : '#F59886'; };

    var html = '<table class="dt rot-tbl"><thead><tr>' +
      '<th>Campaña</th><th>Cultivo / Secuencia</th><th>Antecesor</th>' +
      '<th style="text-align:center">Compatibilidad</th><th style="text-align:center">Riesgo</th>' +
      '<th class="mn">Rastrojo (t MS)</th><th class="mn">Balance N</th><th class="mn">N acum.</th>' +
      '</tr></thead><tbody>';

    secuencia.forEach(function (nombre, i) {
      var nd = ev.nData[i], cd = ev.compatData[i], d = CULTIVOS[nombre] || {};
      var scV = cd.compat ? cd.compat.score : null;
      var rgV = cd.compat ? cd.compat.riesgo : '—';
      var starsHtml = scV
        ? ('<span style="color:' + scoreCol(scV) + '">' + '★'.repeat(scV) + '</span>' +
           '<span class="rot-star-off">' + '★'.repeat(5 - scV) + '</span>' +
           '<span class="rot-compat-num" style="color:' + scoreCol(scV) + '">' + scV + '/5</span>')
        : '<span style="opacity:.5">—</span>';
      var riskHtml = rgV === '—'
        ? '<span style="opacity:.5">—</span>'
        : '<span class="rot-risk-pill rot-risk-' + rgV + '">' + rgV.charAt(0).toUpperCase() + rgV.slice(1) + '</span>';

      html += '<tr' + (i === 1 ? ' class="hl"' : '') + '>' +
        '<td><strong>' + labels[i] + '</strong>' + (i === 1 ? ' <small style="color:#8DD8A0;font-weight:700">(Actual)</small>' : '') + '</td>' +
        '<td><span style="display:inline-flex;align-items:center;gap:.45rem"><span style="width:9px;height:9px;border-radius:50%;flex-shrink:0;background:' + (d.color || '#888') + '"></span><strong>' + nombre + '</strong></span></td>' +
        '<td style="opacity:.75">' + (cd.anterior || '—') + '</td>' +
        '<td style="text-align:center;font-weight:800;white-space:nowrap">' + starsHtml + '</td>' +
        '<td style="text-align:center">' + riskHtml + '</td>' +
        '<td class="mn" style="color:' + (nd.rastrojo >= 6 ? '#7EE09B' : '#F5D27E') + '">' + nd.rastrojo.toFixed(1) + ' t</td>' +
        '<td class="mn" style="color:' + (nd.nBalance >= 0 ? '#7EE09B' : '#F59886') + '">' + (nd.nBalance >= 0 ? '+' : '') + nd.nBalance + ' kg</td>' +
        '<td class="mn" style="font-weight:800;color:' + (nd.nAcum >= 0 ? '#7EE09B' : '#EDE0C4') + '">' + (nd.nAcum >= 0 ? '+' : '') + nd.nAcum + ' kg</td>' +
      '</tr>';
    });
    html += '</tbody></table>';
    cont.innerHTML = html;
  }

  function renderObservaciones(secuencia, ev) {
    var cont = gi('rot-obs');
    if (!cont) return;
    var labels = _campLabels();
    var obs = [];

    if (ev.score >= 80) obs.push({ nivel: 'ok', texto: 'Rotación <strong>excelente (' + ev.score + '/100)</strong> — alta sustentabilidad, buen balance de carbono y bajo riesgo sanitario.' });
    else if (ev.score >= 60) obs.push({ nivel: 'warn', texto: 'Rotación <strong>aceptable (' + ev.score + '/100)</strong> — revisá los pases con menor puntuación abajo.' });
    else obs.push({ nivel: 'err', texto: 'Rotación <strong>riesgosa (' + ev.score + '/100)</strong> — alto riesgo sanitario o déficit severo de carbono.' });

    obs.push({ nivel: ev.malTone, texto: '<strong>Malezas / HRAC:</strong> ' + ev.malNota });

    if (ev.rastrojoProm < 5.2) {
      obs.push({ nivel: 'warn', texto: '<strong>Balance de Carbono negativo (' + ev.rastrojoProm.toFixed(1) + ' t MS/ha·año):</strong> incorporar Maíz, Sorgo, Trigo/Soja 2ª o Cultivo de Servicio para superar 6.5 t MS/ha.' });
    } else if (ev.rastrojoProm >= 6.5) {
      obs.push({ nivel: 'ok', texto: '<strong>Balance de Carbono positivo (' + ev.rastrojoProm.toFixed(1) + ' t MS/ha·año):</strong> cobertura suficiente para sostener o incrementar materia orgánica en siembra directa.' });
    }

    // Agrupar alertas sanitarias consecutivas idénticas (evita repetir 4 veces el mismo cartel)
    var grupos = [];
    ev.compatData.forEach(function (cd, i) {
      if (cd.compat && cd.compat.score <= 2) {
        var par = cd.anterior + ' → ' + cd.cultivo;
        var last = grupos[grupos.length - 1];
        if (last && last.par === par && last.lastIdx === i - 1) {
          last.endLbl = labels[i];
          last.count++;
          last.lastIdx = i;
        } else {
          grupos.push({ par: par, startLbl: labels[i], endLbl: labels[i], count: 1, lastIdx: i, nota: cd.compat.nota });
        }
      }
    });
    grupos.forEach(function (g) {
      var rango = g.count > 1 ? (g.startLbl + ' a ' + g.endLbl + ' (' + g.count + ' pases · ' + g.par + ')') : (g.startLbl + ' (' + g.par + ')');
      obs.push({ nivel: 'err', texto: '<strong>' + rango + ':</strong> ' + g.nota });
    });

    var ico = { ok: '✅', warn: '⚠️', err: '🚫' };
    cont.innerHTML = obs.map(function (o) {
      return '<div class="rot-obs-item rot-obs-' + o.nivel + '"><span>' + ico[o.nivel] + '</span><span>' + o.texto + '</span></div>';
    }).join('');
  }

  function renderGrafico(secuencia, ev) {
    var canvas = gi('rot-chart');
    if (!canvas || typeof Chart === 'undefined') return;
    if (_chart) { _chart.destroy(); _chart = null; }
    var labels = _campLabels().map(function (yr, i) { return yr + ' · ' + secuencia[i]; });

    _chart = new Chart(canvas.getContext('2d'), {
      data: {
        labels: labels,
        datasets: [
          {
            type: 'bar',
            label: 'Rastrojo aportado (t MS/ha)',
            data: ev.nData.map(function (d) { return d.rastrojo; }),
            backgroundColor: 'rgba(109, 191, 130, 0.45)',
            borderColor: '#6DBF82',
            borderWidth: 1.5,
            borderRadius: 6,
            yAxisID: 'yC',
            order: 2
          },
          {
            type: 'line',
            label: 'Balance N por campaña (kg/ha)',
            data: ev.nData.map(function (d) { return d.nBalance; }),
            borderColor: '#4fc3f7',
            backgroundColor: 'rgba(79, 195, 247, 0.12)',
            borderWidth: 2.5,
            pointRadius: 5,
            pointBackgroundColor: '#4fc3f7',
            tension: 0.3,
            yAxisID: 'yN',
            order: 1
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
          x: {
            grid: { color: 'rgba(237,224,196,.06)' },
            ticks: { color: 'rgba(237,224,196,.78)', font: { size: 10 } }
          },
          yC: {
            position: 'left',
            beginAtZero: true,
            grid: { color: 'rgba(237,224,196,.08)' },
            ticks: { color: '#8DD8A0', font: { size: 10 }, callback: function (v) { return v + ' t'; } }
          },
          yN: {
            position: 'right',
            grid: { drawOnChartArea: false },
            ticks: { color: '#9CD6FA', font: { size: 10 }, callback: function (v) { return (v >= 0 ? '+' : '') + v + ' N'; } }
          }
        }
      }
    });
  }

  // ── ACCIONES GLOBALES ─────────────────────────────────
  window.rotActualizar = function (esCambioUsuario) {
    _secuencia = [];
    for (var i = 0; i < 5; i++) _secuencia.push(gv('rot-cult-' + i) || 'Soja');

    if (esCambioUsuario !== false) {
      try {
        var loteRot = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
        if (loteRot) {
          loteRot.data = loteRot.data || {};
          var prevRot = Array.isArray(loteRot.data.rotacion) ? loteRot.data.rotacion.join('|') : '';
          if (prevRot !== _secuencia.join('|') || !loteRot.data.rotacionManual) {
            loteRot.data.rotacion = _secuencia.slice();
            loteRot.data.rotacionManual = true;
            if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
          }
        }
      } catch (_) {}
    }

    _lastEval = calcularMetricas(_secuencia);
    renderKPIs(_lastEval);
    renderTabla(_secuencia, _lastEval);
    renderObservaciones(_secuencia, _lastEval);
    setTimeout(function () { renderGrafico(_secuencia, _lastEval); }, 60);
    return _lastEval;
  };

  window.rotAplicarPreset = function (key) {
    var seq = PRESETS[key];
    if (!seq) return;
    _secuencia = seq.slice();
    for (var i = 0; i < 5; i++) cultOpts('rot-cult-' + i, _secuencia[i]);
    window.rotActualizar(true);
    if (typeof window.amToast === 'function') window.amToast('Plantilla de rotación aplicada', 'ok');
  };

  window.rotImportarDesdeLote = function () {
    inicializar(true);
    window.rotActualizar(true);
    if (typeof window.amToast === 'function') window.amToast('Secuencia actualizada desde la planificación del lote', 'ok');
  };

  window.rotSincronizarPlan = function () {
    var lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote || !_secuencia.length) return false;
    lote.data = lote.data || {};
    lote.data.rotacion = _secuencia.slice();
    lote.data.rotacionManual = true;

    // Antecesor = Slot 0; Campaña actual = Slot 1; Próxima campaña = Slot 2
    var mapGruesa = function (c) {
      if (c === 'Trigo/Soja 2ª' || c === 'Cebada/Soja 2ª') return 'Soja';
      return ['Soja', 'Maíz', 'Girasol', 'Sorgo'].indexOf(c) >= 0 ? c : '';
    };
    var ant0 = _secuencia[0] === 'Trigo/Soja 2ª' ? 'Soja' : (_secuencia[0] === 'Cebada/Soja 2ª' ? 'Soja' : _secuencia[0]);
    if (ant0 && ant0 !== 'Barbecho') lote.data.antecesor = ant0;

    lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
    lote.data.planificacionSiembra.verano = lote.data.planificacionSiembra.verano || {};
    var g1 = mapGruesa(_secuencia[1]);
    if (g1) lote.data.planificacionSiembra.verano.cultivo = g1;
    var g2 = mapGruesa(_secuencia[2]);
    if (g2) {
      lote.data.planificacionSiembra.verano.proximaCampana = lote.data.planificacionSiembra.verano.proximaCampana || {};
      lote.data.planificacionSiembra.verano.proximaCampana.cultivo = g2;
      if (_secuencia[2] === 'Trigo/Soja 2ª') lote.data.planificacionSiembra.verano.proximaCampana.puenteInvierno = 'Trigo';
      else if (_secuencia[2] === 'Cebada/Soja 2ª') lote.data.planificacionSiembra.verano.proximaCampana.puenteInvierno = 'Cebada';
    }
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'rotacion',
        titulo: 'Plan de Rotación 5 campañas guardado',
        nota: _secuencia.join(' → ') + (_lastEval ? (' · Score ' + _lastEval.score + '/100 · ' + _lastEval.rastrojoProm + ' t MS/ha') : '')
      });
    }
    if (typeof window.amToast === 'function') window.amToast('💾 Rotación sincronizada con Planificación y Bitácora', 'ok');
    return true;
  };

  window.rotExportar = function () {
    var canvas = gi('rot-chart');
    if (!canvas) return;
    var tmp = document.createElement('canvas');
    tmp.width = canvas.width; tmp.height = canvas.height;
    var ctx = tmp.getContext('2d');
    ctx.fillStyle = '#0f2318';
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(canvas, 0, 0);
    var a = document.createElement('a');
    a.download = 'rotacion-cultivos.png';
    a.href = tmp.toDataURL('image/png');
    a.click();
  };

  window.rotExportarPDF = function () {
    if (!_lastEval) window.rotActualizar();
    var jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor || !_lastEval) return;
    var clean = function (s) { return String(s || '').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '').replace(/ª/g, 'a').replace(/→/g, '->').trim(); };
    var lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    var labels = _campLabels();
    var doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(14, 34, 22);
    doc.rect(0, 0, 210, 28, 'F');
    doc.setTextColor(245, 240, 230);
    doc.setFontSize(15);
    doc.text('AgroMotor - Plan de Rotacion Multianal (5 Campanas)', 14, 13);
    doc.setFontSize(9.5);
    doc.setTextColor(180, 224, 192);
    doc.text(clean('Lote: ' + ((lote && lote.nombre) || 'Lote activo') + ' | Score: ' + _lastEval.score + '/100 | Rastrojo: ' + _lastEval.rastrojoProm + ' t MS/ha | Intensif: ' + _lastEval.intensifPct + '%'), 14, 22);

    var y = 38;
    doc.setTextColor(25, 35, 28);
    doc.setFontSize(10);
    _secuencia.forEach(function (c, i) {
      var nd = _lastEval.nData[i], cd = _lastEval.compatData[i];
      doc.text(clean(labels[i] + '  |  ' + c + '  |  Rastrojo: ' + nd.rastrojo + ' t MS  |  Bal N: ' + nd.nBalance + ' kg  |  Compat: ' + (cd.compat ? cd.compat.score + '/5' : '-')), 14, y);
      y += 7;
    });
    y += 5;
    doc.setFontSize(9.5);
    doc.text(clean('Riesgo Malezas / HRAC: ' + _lastEval.malNivel + ' - ' + _lastEval.malNota), 14, y);
    doc.save('rotacion_' + clean((lote && lote.nombre) || 'lote').replace(/\s+/g, '_') + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 PDF de Rotación descargado', 'ok');
  };

  window.rotCargarLoteActivo = function () {
    inicializar(false);
    window.rotActualizar(false);
  };

  window.rotEvaluarSecuencia = calcularMetricas;

  function init() {
    setTimeout(function () {
      if (gi('rot-cult-0')) {
        inicializar(false);
        window.rotActualizar(false);
      }
    }, 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
