// ════════════════════════════════════════════════════════
// AGROMOTOR — graficos-hidrico.js  v1.0
// Gráfico de Balance Hídrico por Etapa Fenológica
//
// Renderiza un gráfico Chart.js mixto (barras + líneas):
//   · Precipitación efectiva por etapa   (barras azules)
//   · ETc del cultivo por etapa          (barras ámbar)
//   · Agua en perfil al inicio de etapa  (línea azul rellena)
//   · Capacidad de campo (CC)            (línea verde punteada)
//   · Punto de marchitamiento            (línea roja punteada)
//
// Datos: recalcula desde localStorage usando los mismos
//         coeficientes que hidrico.js (sin importarlo).
// ════════════════════════════════════════════════════════

(function () {
  'use strict';

  // ── TABLAS SIMPLIFICADAS (espejo de hidrico.js) ───────
  var CULTIVOS = {
    Soja:    { kc:[0.40,0.75,1.15,0.75,0.50],
               periodos:['Vegetativo','Floración','Llenado','Madurez'],
               dias:[35,25,45,30] },
    Maíz:    { kc:[0.30,0.70,1.20,1.00,0.60],
               periodos:['Vegetativo','Pre-floración','Floración','Llenado','Madurez'],
               dias:[35,20,20,35,20] },
    Trigo:   { kc:[0.70,0.90,1.15,0.90,0.30],
               periodos:['Implantación','Macollaje','Encañazón','Grano lechoso','Madurez'],
               dias:[20,30,35,25,20] },
    Girasol: { kc:[0.35,0.70,1.15,0.85,0.50],
               periodos:['Vegetativo','Pre-floración','Floración','Llenado','Madurez'],
               dias:[25,25,30,30,20] },
    Sorgo:   { kc:[0.35,0.70,1.10,0.90,0.55],
               periodos:['Vegetativo','Pre-floración','Floración','Llenado','Madurez'],
               dias:[30,20,20,35,20] },
    Cebada:  { kc:[0.65,0.90,1.15,0.85,0.28],
               periodos:['Implantación','Macollaje','Encañazón','Grano lechoso','Madurez'],
               dias:[18,28,32,22,18] },
  };

  // Precipitación base mensual pampeana núcleo (mm/mes · ene-dic)
  var PRECIP_MES = [55,65,75,60,40,20,15,25,40,55,65,60];

  // Factor ajuste ENSO (porcentual sobre precipitación)
  var ENSO_ADJ = { nino:1.18, neutro:1.00, nina:0.82 };

  var ET0_DIA    = 4.5;   // ET₀ media histórica pampeana (mm/día)
  // capMax y aguaHoy son agua útil (por encima de PMP): PMP = 0 mm útiles.
  // El 50% marca el umbral genérico de estrés reversible (FAO-56, p=0,5).
  var WILTING_F  = 0;
  var CRITICAL_F = 0.50;

  function fraccionCritica(cultivo, et0, kc) {
    if (typeof window.amSoilWaterDepletion !== 'function') return CRITICAL_F;
    var sg = Object.assign({}, window._sgDatos || {});
    var lab = window._labDatos || {};
    if (lab.da != null) sg.da = lab.da;
    var dep = window.amSoilWaterDepletion(cultivo, et0, kc, sg);
    return 1 - dep.p;
  }

  // ── ESTADO ────────────────────────────────────────────
  var _chart = null;

  // ── UTILIDADES ───────────────────────────────────────
  function ls(k) {
    try { return localStorage.getItem(k) || ''; } catch(e) { return ''; }
  }

  function _sinAcentos(str) {
    return String(str || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function normalizaCultivo(nombre) {
    var n = _sinAcentos(nombre);
    var keys = Object.keys(CULTIVOS);
    for (var i = 0; i < keys.length; i++) {
      if (_sinAcentos(keys[i]) === n) return CULTIVOS[keys[i]];
    }
    for (var j = 0; j < keys.length; j++) {
      if (n && n.indexOf(_sinAcentos(keys[j])) !== -1) return CULTIVOS[keys[j]];
    }
    return CULTIVOS.Soja;
  }

  function _ghdResolverContexto() {
    var lote = null;
    var ctxCamp = null;
    try {
      if (typeof window.amGetLoteActivo === 'function') lote = window.amGetLoteActivo();
      if (lote && typeof window.amGetContextoCampania === 'function') {
        ctxCamp = window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' });
      }
    } catch (_) {}
    var d = (lote && lote.data) || {};

    // Coordenadas: string "-31.4,-58.1" | array | objeto | polígono | DOM #s-coord | localStorage legado
    var lat = NaN, lon = NaN;
    function _parseCoordVal(val) {
      if (!val) return;
      if (typeof val === 'string' && val.indexOf(',') !== -1) {
        var parts = val.replace(/[^0-9.,-]/g, '').split(',');
        var a = parseFloat(parts[0]), b = parseFloat(parts[1]);
        if (Number.isFinite(a) && Number.isFinite(b)) { lat = a; lon = b; }
      } else if (Array.isArray(val) && val.length >= 2) {
        var a2 = parseFloat(val[0]), b2 = parseFloat(val[1]);
        if (Number.isFinite(a2) && Number.isFinite(b2)) { lat = a2; lon = b2; }
      } else if (typeof val === 'object') {
        var a3 = parseFloat(val.lat ?? val.latitude);
        var b3 = parseFloat(val.lon ?? val.lng ?? val.longitude);
        if (Number.isFinite(a3) && Number.isFinite(b3)) { lat = a3; lon = b3; }
      }
    }
    _parseCoordVal(d.coord);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) _parseCoordVal(d.coordenadas || d.centroide);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      lat = parseFloat(d.lat);
      lon = parseFloat(d.lon ?? d.lng);
    }
    // Fallback al centroide del polígono (Leaflet [[lat,lon],...] o GeoJSON)
    if ((!Number.isFinite(lat) || !Number.isFinite(lon)) && Array.isArray(d.polygon) && d.polygon.length >= 3) {
      var sLat = 0, sLon = 0, cnt = 0;
      for (var pi = 0; pi < d.polygon.length; pi++) {
        var pt = d.polygon[pi];
        var pLat = Array.isArray(pt) ? parseFloat(pt[0]) : parseFloat(pt && pt.lat);
        var pLon = Array.isArray(pt) ? parseFloat(pt[1]) : parseFloat(pt && (pt.lng ?? pt.lon));
        if (Number.isFinite(pLat) && Number.isFinite(pLon)) { sLat += pLat; sLon += pLon; cnt++; }
      }
      if (cnt > 0) { lat = sLat / cnt; lon = sLon / cnt; }
    }
    if ((!Number.isFinite(lat) || !Number.isFinite(lon)) && typeof document !== 'undefined') {
      var sCoordEl = document.getElementById('s-coord');
      if (sCoordEl && sCoordEl.value) _parseCoordVal(sCoordEl.value);
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      lat = parseFloat(ls('am_siembra_lat'));
      lon = parseFloat(ls('am_siembra_lon'));
    }

    // Cultivo: DOM activo > contexto campaña > lote > legado
    var lblCultEl = typeof document !== 'undefined' ? document.getElementById('bh-lbl-cult') : null;
    var cultDom = lblCultEl && lblCultEl.textContent && !/calculando/i.test(lblCultEl.textContent)
      ? lblCultEl.textContent.trim() : '';
    var cultNombre = cultDom
      || (ctxCamp && ctxCamp.cultivoLabel)
      || d.cultivo
      || ls('am_siembra_cultivo')
      || ls('s-cultivo-val')
      || 'Soja';

    // Fecha de siembra: input #bh-fecha > contexto campaña > lote > legado
    var fechaEl = typeof document !== 'undefined' ? document.getElementById('bh-fecha') : null;
    var fechaSiembra = (fechaEl && fechaEl.value)
      || (ctxCamp && ctxCamp.fechaSiembra)
      || d.fechaSiembraConf
      || d.fechaSiembraPlan
      || d.fechaSiembra
      || d.fecha
      || ls('am_siembra_fecha')
      || '';
    if (fechaSiembra) fechaSiembra = String(fechaSiembra).slice(0, 10);

    // Capacidad y agua inicial: DOM > localStorage > defaults
    var capEl = typeof document !== 'undefined' ? document.getElementById('bh-cap-max') : null;
    var capMax = parseFloat(capEl && capEl.value) || parseFloat(ls('am_hidrico_cap_max_mm')) || 180;
    var aguaEl = typeof document !== 'undefined' ? document.getElementById('bh-agua-perfil') : null;
    var aguaIni = parseFloat(aguaEl && aguaEl.value);
    if (!Number.isFinite(aguaIni) || aguaIni < 0) {
      aguaIni = parseFloat(ls('am_hidrico_agua_actual_mm'));
    }
    if (!Number.isFinite(aguaIni) || aguaIni < 0) {
      aguaIni = parseFloat(ls('am_fen_agua_perfil')) || 120;
    }

    var ensoEl = typeof document !== 'undefined' ? document.getElementById('bh-enso') : null;
    var ensoFase = (ensoEl && ensoEl.value) || ls('am_enso_fase') || 'neutro';

    return {
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      fechaSiembra: fechaSiembra,
      cultNombre: cultNombre,
      capMax: capMax,
      aguaIni: aguaIni,
      ensoFase: ensoFase,
      loteId: lote ? String(lote.id || '') : ''
    };
  }
  window._ghdResolverContexto = _ghdResolverContexto;

  function _ghdCoefPrecipEfec() {
    var sg = window._sgDatos || {};
    var sand = Number(sg.sand ?? sg.arena);
    var clay = Number(sg.clay ?? sg.arcilla);
    if (Number.isFinite(sand) && sand >= 55) return 0.80;
    if (Number.isFinite(clay) && clay >= 40) return 0.72;
    var lblSuelo = typeof document !== 'undefined' && document.getElementById('bh-lbl-suelo')
      ? document.getElementById('bh-lbl-suelo').textContent : '';
    if (/arenoso/i.test(lblSuelo)) return 0.80;
    if (/vertisol|arcill/i.test(lblSuelo)) return 0.72;
    return 0.77;
  }

  // Etiquetas discretas sobre las líneas punteadas (CC verde y Umbral estrés amarillo)
  function _ghdBuildRefLabelPlugin(capMax, stressVal, darkExec) {
    return {
      id: 'amRefLineLabels',
      afterDatasetsDraw: function(chart) {
        var area = chart.chartArea;
        var yScale = chart.scales && chart.scales.y;
        if (!area || !yScale) return;
        var ctx = chart.ctx;
        ctx.save();
        ctx.font = "700 10px 'DM Sans', sans-serif";
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        var padX = area.right - 6;

        // Etiqueta CC (verde)
        var yCC = yScale.getPixelForValue(capMax);
        if (yCC >= area.top + 8 && yCC <= area.bottom - 4) {
          var txtCC = 'CC · ' + Math.round(capMax) + ' mm';
          var wCC = ctx.measureText(txtCC).width + 10;
          ctx.fillStyle = darkExec ? 'rgba(11,25,17,.84)' : 'rgba(255,255,255,.88)';
          ctx.fillRect(padX - wCC + 4, yCC - 15, wCC, 13);
          ctx.fillStyle = darkExec ? '#6EE09A' : '#2A7A4A';
          ctx.fillText(txtCC, padX, yCC - 3);
        }

        // Etiqueta Umbral estrés (amarillo)
        if (Number.isFinite(stressVal) && stressVal > 0) {
          var ySt = yScale.getPixelForValue(stressVal);
          if (ySt >= area.top + 18 && ySt <= area.bottom - 4 && Math.abs(ySt - yCC) > 18) {
            var txtSt = 'Umbral estrés · ' + Math.round(stressVal) + ' mm';
            var wSt = ctx.measureText(txtSt).width + 10;
            ctx.fillStyle = darkExec ? 'rgba(11,25,17,.84)' : 'rgba(255,255,255,.88)';
            ctx.fillRect(padX - wSt + 4, ySt - 15, wSt, 13);
            ctx.fillStyle = darkExec ? '#F2CC6B' : '#B87A20';
            ctx.fillText(txtSt, padX, ySt - 3);
          }
        }
        ctx.restore();
      }
    };
  }

  // ── CÁLCULO POR ETAPAS (prorrateado al diagnóstico activo del lote) ──
  function calcularEtapas() {
    var ctx         = _ghdResolverContexto();
    var cultNombre  = ctx.cultNombre;
    var cult        = normalizaCultivo(cultNombre);
    var capMax      = ctx.capMax;
    var aguaIni     = ctx.aguaIni;
    var ensoFase    = ctx.ensoFase;
    var ensoAdj     = ENSO_ADJ[ensoFase] || 1.0;
    var coefEfec    = _ghdCoefPrecipEfec();

    var wiltingMm = Math.round(capMax * WILTING_F);
    var criticalMm = Math.round(capMax * fraccionCritica(cultNombre, 5, 1));

    // Mes de inicio de siembra (0=ene … 11=dic)
    var fechaSiembra = ctx.fechaSiembra;
    var mesInicio = 9; // octubre por defecto (campaña de verano)
    if (fechaSiembra) {
      var dt = new Date(fechaSiembra + 'T12:00:00');
      if (!isNaN(dt)) mesInicio = dt.getMonth();
    }

    var nEtapas  = Math.min(cult.periodos.length, cult.dias.length, cult.kc.length);
    var pesosPrec = [];
    var pesosEtc  = [];
    var sumPrecPeso = 0;
    var sumEtcPeso  = 0;
    var diaAcum = 0;

    for (var p = 0; p < nEtapas; p++) {
      var diasP = cult.dias[p];
      var kcP   = cult.kc[p];
      var etcBaseP = kcP * ET0_DIA * diasP;
      pesosEtc.push(etcBaseP);
      sumEtcPeso += etcBaseP;

      var precBaseP = 0;
      for (var d = 0; d < diasP; d++) {
        var mes = (mesInicio + Math.floor((diaAcum + d) / 30)) % 12;
        precBaseP += PRECIP_MES[mes] / 30;
      }
      pesosPrec.push(precBaseP);
      sumPrecPeso += precBaseP;
      diaAcum += diasP;
    }

    // Prorrateo exacto al total del diagnóstico (#bh-precip y ETc del cultivo objetivo)
    var precipEl = typeof document !== 'undefined' ? document.getElementById('bh-precip') : null;
    var precipCicloDom = parseFloat(precipEl && precipEl.value);
    var totalPrecEfecObj = (Number.isFinite(precipCicloDom) && precipCicloDom > 0)
      ? (precipCicloDom * coefEfec)
      : (sumPrecPeso * ensoAdj * coefEfec);

    var totalEtcObj = sumEtcPeso;
    var rendEl = typeof document !== 'undefined' ? document.getElementById('bh-rend-obj') : null;
    var rendObj = parseFloat(rendEl && rendEl.value);
    if (Number.isFinite(rendObj) && rendObj > 0 && typeof window.bhNormalizarCultivo === 'function') {
      var cNorm = window.bhNormalizarCultivo(cultNombre);
      if (cNorm && cNorm.cfg) {
        totalEtcObj = Math.max(cNorm.cfg.etcMin, Math.min(cNorm.cfg.etcMax, cNorm.cfg.mmPorTon * rendObj));
      }
    }

    var etapas   = [];
    var aguaHoy  = aguaIni;
    var precAcum = 0;
    var etcAcum  = 0;
    var totalPrecRound = Math.round(totalPrecEfecObj);
    var totalEtcRound  = Math.round(totalEtcObj);

    for (var i = 0; i < nEtapas; i++) {
      var isLast = (i === nEtapas - 1);
      var etcMm = isLast
        ? Math.max(0, totalEtcRound - etcAcum)
        : Math.round((pesosEtc[i] / (sumEtcPeso || 1)) * totalEtcObj);
      var precEfec = isLast
        ? Math.max(0, totalPrecRound - precAcum)
        : Math.round((pesosPrec[i] / (sumPrecPeso || 1)) * totalPrecEfecObj);
      etcAcum += etcMm;
      precAcum += precEfec;

      var aguaInicio = Math.round(aguaHoy);
      aguaHoy = Math.max(0, Math.min(capMax, aguaHoy + precEfec - etcMm));

      etapas.push({
        label:      cult.periodos[i],
        dias:       cult.dias[i],
        precEfec:   precEfec,
        etcMm:      etcMm,
        aguaInicio: aguaInicio,
        aguaFin:    Math.round(aguaHoy),
      });
    }

    return { etapas, capMax, wiltingMm, criticalMm, cultNombre };
  }
  window._ghCalcularEtapas = calcularEtapas;

  // ── RENDER DEL GRÁFICO ────────────────────────────────
  window.ghGraficoRender = window.bhGraficoRender = function () {
    var canvas = document.getElementById('gh-hidrico-chart');
    if (!canvas) return;
    // Ocultar mensaje "sin datos"
    var noData = document.getElementById('gh-no-data');
    if (noData) noData.style.display = 'none';
    canvas.style.display = '';
    if (typeof Chart === 'undefined') {
      console.warn('graficos-hidrico: Chart.js no disponible');
      return;
    }

    var calc    = calcularEtapas();
    var etapas  = calc.etapas;
    var capMax  = calc.capMax;
    var wilt    = calc.wiltingMm;
    var critical = calc.criticalMm;

    var labels   = etapas.map(function(e) { return e.label; });
    var precData = etapas.map(function(e) { return e.precEfec; });
    var etcData  = etapas.map(function(e) { return e.etcMm;   });
    var aguaData = etapas.map(function(e) { return e.aguaInicio; });
    var ccLine   = labels.map(function() { return capMax; });
    var wiltLine = labels.map(function() { return wilt; });
    var criticalLine = labels.map(function() { return critical; });

    // Destruir gráfico previo si existe
    if (_chart) { _chart.destroy(); _chart = null; }

    var ctx = canvas.getContext('2d');
    var _darkExec = typeof document !== 'undefined' && document.body && document.body.classList.contains('dl-en-modulo');
    _chart = new Chart(ctx, {
      data: {
        labels: labels,
        datasets: [
          // Barras detrás
          {
            type:            'bar',
            label:           'Precipitación efectiva (mm)',
            data:            precData,
            backgroundColor: _darkExec ? 'rgba(90,180,240,.34)' : 'rgba(74,138,196,.30)',
            borderColor:     _darkExec ? 'rgba(122,200,255,.80)' : 'rgba(74,138,196,.65)',
            borderWidth:     1,
            borderRadius:    4,
            order:           4,
          },
          {
            type:            'bar',
            label:           'ETc cultivo (mm)',
            data:            etcData,
            backgroundColor: _darkExec ? 'rgba(232,184,75,.28)' : 'rgba(184,122,32,.22)',
            borderColor:     _darkExec ? 'rgba(232,184,75,.78)' : 'rgba(184,122,32,.60)',
            borderWidth:     1,
            borderRadius:    4,
            order:           5,
          },
          // Líneas encima
          {
            type:            'line',
            label:           'Agua en perfil (mm)',
            data:            aguaData,
            borderColor:     _darkExec ? '#5AB4F0' : '#2A5A8C',
            backgroundColor: _darkExec ? 'rgba(90,180,240,.14)' : 'rgba(42,90,140,.09)',
            borderWidth:     2.5,
            pointRadius:     5,
            pointHoverRadius:7,
            pointBackgroundColor: _darkExec ? '#5AB4F0' : '#2A5A8C',
            fill:            true,
            tension:         0.35,
            order:           1,
          },
          {
            type:            'line',
            label:           '┄ Capacidad de campo (CC)',
            data:            ccLine,
            borderColor:     _darkExec ? 'rgba(78,201,126,.85)' : 'rgba(42,122,74,.75)',
            backgroundColor: 'transparent',
            borderWidth:     1.8,
            borderDash:      [7,4],
            pointRadius:     0,
            fill:            false,
            tension:         0,
            order:           2,
          },
          {
            type:            'line',
            label:           '┄ Umbral estrés hídrico',
            data:            criticalLine,
            borderColor:     _darkExec ? 'rgba(232,184,75,.85)' : 'rgba(184,122,32,.70)',
            backgroundColor: 'transparent',
            borderWidth:     1.8,
            borderDash:      [4,3],
            pointRadius:     0,
            fill:            false,
            tension:         0,
            order:           3,
          },
          {
            type:            'line',
            label:           '┄ Marchitez (PMP)',
            data:            wiltLine,
            borderColor:     _darkExec ? 'rgba(240,113,82,.78)' : 'rgba(212,82,42,.65)',
            backgroundColor: 'transparent',
            borderWidth:     1.8,
            borderDash:      [4,3],
            pointRadius:     0,
            fill:            false,
            tension:         0,
            order:           3,
          },
        ],
      },
      options: {
        responsive:          true,
        maintainAspectRatio: false,
        interaction: { mode:'index', intersect:false },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              font:           { family:"'DM Sans',sans-serif", size:11 },
              color:          _darkExec ? '#EDE0C4' : 'rgba(28,18,8,.72)',
              padding:        14,
              usePointStyle:  true,
              pointStyleWidth:10,
            },
          },
          tooltip: {
            backgroundColor: _darkExec ? 'rgba(11,25,17,.96)' : 'rgba(252,249,242,.97)',
            borderColor:     _darkExec ? 'rgba(109,191,130,.32)' : 'rgba(60,34,16,.12)',
            borderWidth:     1,
            titleColor:      _darkExec ? '#F4EFE4' : 'rgba(28,18,8,.8)',
            bodyColor:       _darkExec ? 'rgba(237,224,196,.85)' : 'rgba(28,18,8,.65)',
            titleFont:       { family:"'DM Serif Display',serif", size:12 },
            bodyFont:        { family:"'DM Sans',sans-serif", size:11 },
            padding:         10,
            callbacks: {
              label: function(ctx) {
                return ' ' + ctx.dataset.label + ': ' + ctx.parsed.y + ' mm';
              },
            },
          },
        },
        scales: {
          x: {
            grid:  { color: _darkExec ? 'rgba(109,191,130,.10)' : 'rgba(60,34,16,.05)' },
            ticks: { font:{ family:"'DM Sans',sans-serif", size:11 }, color: _darkExec ? 'rgba(237,224,196,.72)' : 'rgba(28,18,8,.55)' },
          },
          y: {
            beginAtZero: true,
            suggestedMax: capMax * 1.15,
            grid:  { color: _darkExec ? 'rgba(109,191,130,.12)' : 'rgba(60,34,16,.06)' },
            ticks: {
              font:     { family:"'DM Sans',sans-serif", size:11 },
              color:    _darkExec ? 'rgba(237,224,196,.72)' : 'rgba(28,18,8,.55)',
              callback: function(v) { return v + ' mm'; },
            },
            title: {
              display:true,
              text:   'Agua (mm)',
              font:   { family:"'DM Sans',sans-serif", size:10 },
              color:  _darkExec ? 'rgba(237,224,196,.62)' : 'rgba(28,18,8,.4)',
            },
          },
        },
      },
      plugins: [_ghdBuildRefLabelPlugin(capMax, critical, _darkExec)],
    });
  };

  // ── TOGGLE PANEL ─────────────────────────────────────
  window.ghTogglePanel = function () {
    var panel = document.getElementById('gh-hidrico-panel');
    var btn   = document.getElementById('gh-toggle-btn');
    if (!panel) return;
    var visible = panel.style.display !== 'none';
    if (visible) {
      panel.style.display = 'none';
      if (btn) btn.textContent = 'Mostrar gráfico';
    } else {
      panel.style.display = 'block';
      if (btn) btn.textContent = 'Ocultar gráfico';
      setTimeout(window.ghGraficoRender, 60);
    }
  };

  // ── EXPORTAR PNG ──────────────────────────────────────
  window.ghExportar = function () {
    var canvas = document.getElementById('gh-hidrico-chart');
    if (!canvas) return;
    var tmp = document.createElement('canvas');
    tmp.width  = canvas.width;
    tmp.height = canvas.height;
    var ctx = tmp.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(canvas, 0, 0);
    var a = document.createElement('a');
    a.download = 'balance-hidrico.png';
    a.href = tmp.toDataURL('image/png');
    a.click();
  };

  // ── LEGADO (compat) ───────────────────────────────────
  window.bhGraficoMostrar = function () {
    var panel = document.getElementById('gh-hidrico-panel');
    if (panel) { panel.style.display = 'block'; setTimeout(window.ghGraficoRender, 60); }
  };
  window.bhGraficoOcultar = function () {
    var panel = document.getElementById('gh-hidrico-panel');
    if (panel) panel.style.display = 'none';
  };

  // (listeners unificados al pie del módulo)

  // Auto-render cuando el módulo hídrico se activa
  // Botón refrescar del gráfico diario
  window._ghdRefrescar = function() {
    _ghdCacheInvalidar();
    window.ghDiarioRender();
  };

  // (listener de modulo-activado unificado al pie)

  // ══════════════════════════════════════════════════════
  // GRÁFICO 2 — EVOLUCIÓN DIARIA DEL AGUA EN PERFIL
  // ERA5 (histórico real) + Pronóstico Open-Meteo (7 días)
  // 100% automático — sin inputs adicionales
  // ══════════════════════════════════════════════════════

  var _chartDiario  = null;
  var _ghdCargando  = false;

  // Kc para un día dado desde la fecha de siembra
  function _ghdKc(cult, diaDesde) {
    var acum = 0;
    for (var i = 0; i < cult.dias.length; i++) {
      acum += cult.dias[i];
      if (diaDesde < acum) return cult.kc[i];
    }
    return cult.kc[cult.kc.length - 1];
  }

  // Etapa fenológica para un día desde siembra
  function _ghdEtapa(cult, diaDesde) {
    var acum = 0;
    for (var i = 0; i < cult.dias.length; i++) {
      acum += cult.dias[i];
      if (diaDesde < acum) return cult.periodos[i];
    }
    return cult.periodos[cult.periodos.length - 1];
  }

  function _ghdFmt(date) {
    return date.toISOString().split('T')[0];
  }

  var ET0_MES_PAMPA = [5.8, 5.1, 3.9, 2.7, 1.8, 1.4, 1.5, 2.2, 3.2, 4.3, 5.2, 5.9];

  function _ghdShiftDateStr(fechaStr, deltaYears) {
    var d = new Date(fechaStr + 'T12:00:00');
    d.setFullYear(d.getFullYear() + deltaYears);
    return _ghdFmt(d);
  }

  function _ghdGenerarClimatologia(fechaStr, cult, ensoFase) {
    var siembra = new Date(fechaStr + 'T12:00:00');
    var diasCiclo = cult.dias.reduce(function(s, n) { return s + n; }, 0) || 130;
    var ensoAdj = ENSO_ADJ[ensoFase] || 1.0;
    var dias = [];
    for (var i = 0; i < diasCiclo; i++) {
      var cur = new Date(siembra);
      cur.setDate(cur.getDate() + i);
      var m = cur.getMonth();
      var lluviaMes = PRECIP_MES[m] * ensoAdj;
      // Simular eventos de lluvia cada ~7 días para ver dinámica realista de recarga/consumo
      var precip = (i % 7 === 3) ? Math.round((lluviaMes / 4.2) * 10) / 10 : 0;
      dias.push({
        fecha: _ghdFmt(cur),
        precip: precip,
        et0: ET0_MES_PAMPA[m] || 4.0,
        esPronos: false,
        probLluvia: null
      });
    }
    return { dias: dias, modo: 'climatologia', anioRef: null, anioFinRef: null };
  }

  function _ghdCacheKey(ctx) {
    var c = ctx || _ghdResolverContexto();
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon) || !c.fechaSiembra) return 'ghd_v3_none';
    return 'ghd_v3_' + c.lat.toFixed(2) + '_' + c.lon.toFixed(2) + '_' + c.fechaSiembra + '_' + _sinAcentos(c.cultNombre);
  }

  function _ghdCacheInvalidar() {
    try { localStorage.removeItem(_ghdCacheKey()); } catch(e) {}
  }

  async function _ghdFetchDatos(ctx, cult) {
    var lat = ctx.lat;
    var lon = ctx.lon;
    var fecha = ctx.fechaSiembra;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !fecha) return null;

    var cKey = _ghdCacheKey(ctx);
    try {
      var cached = JSON.parse(localStorage.getItem(cKey) || 'null');
      if (cached && cached.data && (Date.now() - cached.ts) < 3 * 3600 * 1000) return cached.data;
    } catch(e) {}

    var siembra = new Date(fecha + 'T12:00:00');
    var hoy     = new Date();
    var ayer    = new Date(hoy); ayer.setDate(ayer.getDate() - 2);
    var diasCiclo = cult.dias.reduce(function(s, n) { return s + n; }, 0) || 130;

    var params = 'daily=precipitation_sum,et0_fao_evapotranspiration&timezone=America%2FArgentina%2FBuenos_Aires';
    var base   = '&latitude=' + lat + '&longitude=' + lon;

    // ── MODO A: Siembra futura (Planificación) → simular ciclo completo con ERA5 histórico desplazado
    if (siembra > ayer) {
      var startReq = new Date(siembra);
      var endReq   = new Date(siembra);
      endReq.setDate(endReq.getDate() + diasCiclo);
      var yearShift = 0;
      while (endReq > ayer && yearShift < 5) {
        yearShift++;
        startReq.setFullYear(startReq.getFullYear() - 1);
        endReq.setFullYear(endReq.getFullYear() - 1);
      }
      var urlArchFut = 'https://archive-api.open-meteo.com/v1/archive?' + params + base
                     + '&start_date=' + _ghdFmt(startReq) + '&end_date=' + _ghdFmt(endReq);
      var ctrlF = new AbortController();
      var timerF = setTimeout(function() { ctrlF.abort(); }, 15000);
      try {
        var archF = (window.amOpenMeteo && typeof window.amOpenMeteo.fetchJson === 'function')
          ? await window.amOpenMeteo.fetchJson(urlArchFut, { endpoint:'archive', signal:ctrlF.signal })
          : await fetch(urlArchFut, { signal:ctrlF.signal }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
        clearTimeout(timerF);
        var fDates = (archF.daily && archF.daily.time) || [];
        var fPrec  = (archF.daily && archF.daily.precipitation_sum) || [];
        var fEt0   = (archF.daily && archF.daily.et0_fao_evapotranspiration) || [];
        if (!fDates.length) throw new Error('ERA5 vacío');
        var diasF = [];
        for (var k = 0; k < fDates.length; k++) {
          diasF.push({
            fecha: _ghdShiftDateStr(fDates[k], yearShift),
            precip: fPrec[k] || 0,
            et0: fEt0[k] || 4.0,
            esPronos: false,
            probLluvia: null
          });
        }
        var resF = { dias: diasF, modo: 'proyeccion-era5', anioRef: startReq.getFullYear(), anioFinRef: endReq.getFullYear() };
        try { localStorage.setItem(cKey, JSON.stringify({ ts: Date.now(), data: resF })); } catch(e) {}
        return resF;
      } catch(_) {
        clearTimeout(timerF);
        return _ghdGenerarClimatologia(fecha, cult, ctx.ensoFase);
      }
    }

    // ── MODO B: Cultivo ya sembrado → ERA5 real + pronóstico 10 días
    var urlArch = 'https://archive-api.open-meteo.com/v1/archive?' + params + base
                + '&start_date=' + _ghdFmt(siembra) + '&end_date=' + _ghdFmt(ayer);
    var paramsFore = 'daily=precipitation_sum,et0_fao_evapotranspiration,precipitation_probability_max&timezone=America%2FArgentina%2FBuenos_Aires';
    var urlFore = 'https://api.open-meteo.com/v1/forecast?' + paramsFore + base + '&forecast_days=10';

    var ctrl  = new AbortController();
    var timer = setTimeout(function() { ctrl.abort(); }, 15000);

    try {
      var fetchFn = (window.amOpenMeteo && typeof window.amOpenMeteo.fetchJson === 'function')
        ? function(u, ep) { return window.amOpenMeteo.fetchJson(u, { endpoint: ep, signal: ctrl.signal }); }
        : function(u) { return fetch(u, { signal: ctrl.signal }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); };
      var results = await Promise.all([
        fetchFn(urlArch, 'archive'),
        fetchFn(urlFore, 'forecast'),
      ]);
      clearTimeout(timer);
      var arch = results[0], fore = results[1];

      var dias = [];
      var archDates = (arch.daily && arch.daily.time)  || [];
      var archPrec  = (arch.daily && arch.daily.precipitation_sum)           || [];
      var archEt0   = (arch.daily && arch.daily.et0_fao_evapotranspiration)  || [];

      for (var i = 0; i < archDates.length; i++) {
        dias.push({ fecha: archDates[i], precip: archPrec[i] || 0, et0: archEt0[i] || 3.5, esPronos: false, probLluvia: null });
      }

      var existentes  = new Set(archDates);
      var foreDates   = (fore.daily && fore.daily.time)  || [];
      var forePrec    = (fore.daily && fore.daily.precipitation_sum)           || [];
      var foreEt0     = (fore.daily && fore.daily.et0_fao_evapotranspiration)  || [];
      var foreProb    = (fore.daily && fore.daily.precipitation_probability_max) || [];

      for (var j = 0; j < foreDates.length; j++) {
        if (!existentes.has(foreDates[j])) {
          dias.push({ fecha: foreDates[j], precip: forePrec[j] || 0, et0: foreEt0[j] || 3.5, esPronos: true, probLluvia: foreProb[j] || 0 });
        }
      }
      dias.sort(function(a, b) { return a.fecha.localeCompare(b.fecha); });
      if (!dias.length) return _ghdGenerarClimatologia(fecha, cult, ctx.ensoFase);

      var resReal = { dias: dias, modo: 'real-era5', anioRef: null, anioFinRef: null };
      try { localStorage.setItem(cKey, JSON.stringify({ ts: Date.now(), data: resReal })); } catch(e) {}
      return resReal;
    } catch(e) {
      clearTimeout(timer);
      return _ghdGenerarClimatologia(fecha, cult, ctx.ensoFase);
    }
  }

  window.ghDiarioRender = async function() {
    var loadEl  = document.getElementById('ghd-loading');
    var errEl   = document.getElementById('ghd-error');
    var canvas  = document.getElementById('ghd-chart');
    var statsEl = document.getElementById('ghd-stats');
    var badgeEl = document.getElementById('ghd-source-badge');
    if (!canvas) return;
    if (_ghdCargando) return;
    _ghdCargando = true;

    if (loadEl)  { loadEl.style.display = 'flex'; loadEl.textContent = '⟳ Cargando evolución diaria ERA5…'; }
    if (errEl)   errEl.style.display = 'none';
    canvas.style.display = 'none';
    if (statsEl) statsEl.innerHTML = '';

    try {
      var ctx         = _ghdResolverContexto();
      var cultNombre  = ctx.cultNombre;
      var cult        = normalizaCultivo(cultNombre);
      var capMax      = ctx.capMax;
      var aguaIni     = ctx.aguaIni;
      var wiltMm      = 0;
      var fechaSiembra = ctx.fechaSiembra;

      if (!Number.isFinite(ctx.lat) || !Number.isFinite(ctx.lon) || !fechaSiembra) {
        if (loadEl) {
          loadEl.textContent = !fechaSiembra
            ? 'Ingresá una fecha de siembra arriba para simular la curva diaria de agua en el perfil.'
            : 'Ubicá el lote en el mapa para cargar la evolución diaria ERA5.';
        }
        _ghdCargando = false; return;
      }

      var fetched = await _ghdFetchDatos(ctx, cult);
      var dias = fetched && fetched.dias ? fetched.dias : [];
      if (!dias.length) {
        if (loadEl) loadEl.textContent = 'Sin datos disponibles para este período.';
        _ghdCargando = false; return;
      }

      var modo = fetched.modo || 'real-era5';
      if (badgeEl) {
        if (modo === 'proyeccion-era5') {
          var yrTag = fetched.anioRef === fetched.anioFinRef
            ? String(fetched.anioRef)
            : (String(fetched.anioRef) + '/' + String(fetched.anioFinRef).slice(-2));
          badgeEl.textContent = 'ERA5 · proyección ref. ' + yrTag;
        } else if (modo === 'climatologia') {
          badgeEl.textContent = 'Climatología de referencia';
        } else {
          badgeEl.textContent = 'ERA5 · real + 10d pronóstico';
        }
      }

      if (loadEl) loadEl.style.display = 'none';
      canvas.style.display = 'block';

      var siembraDate = new Date(fechaSiembra + 'T12:00:00');
      var labels = [], awcReal = [], awcPronos = [], precData = [], probData = [], criticalData = [];
      var awc = aguaIni, stressDias = 0, totalPrecip = 0, diasReal = 0, awcMin = aguaIni;

      var coefEfecD = _ghdCoefPrecipEfec();
      var hayPronos = false;
      for (var i = 0; i < dias.length; i++) {
        var d        = dias[i];
        if (d.esPronos) hayPronos = true;
        var diaN     = Math.round((new Date(d.fecha + 'T12:00:00') - siembraDate) / 86400000);
        var kc       = _ghdKc(cult, diaN);
        var etc      = (d.et0 || 3.5) * kc;
        var pEfec    = (d.precip || 0) * coefEfecD;
        var criticalDia = Math.round(capMax * fraccionCritica(cultNombre, d.et0 || 3.5, kc) * 10) / 10;
        awc = Math.min(capMax, Math.max(0, awc + pEfec - etc));

        var val = Math.round(awc * 10) / 10;
        if (val < awcMin) awcMin = val;
        labels.push(d.fecha.slice(5).replace('-', '/'));  // MM/DD
        awcReal.push(d.esPronos   ? null : val);
        awcPronos.push(d.esPronos ? val  : null);
        precData.push(Math.round((d.precip || 0) * 10) / 10);
        probData.push(d.esPronos ? (d.probLluvia || 0) : null);
        criticalData.push(criticalDia);

        if (!d.esPronos) {
          diasReal++;
          totalPrecip += (d.precip || 0);
          if (awc < criticalDia) stressDias++;
        }
      }

      // ── Stats strip (Dark Executive) ─────────────────────
      var stressPct  = diasReal > 0 ? Math.round(stressDias / diasReal * 100) : 0;
      var stressColor = stressPct > 25 ? '#F07152' : stressPct > 10 ? '#E8B84B' : '#4EC97E';
      var lblLluvia = modo === 'real-era5' ? 'Lluvia real acumulada' : 'Lluvia ciclo (ref.)';
      var lblDias   = modo === 'real-era5' ? 'Días desde siembra' : 'Ciclo simulado';
      if (statsEl) {
        statsEl.innerHTML =
          '<div class="bh-ghd-stats">'
          + '<span>🌧️ ' + lblLluvia + ': <strong>' + Math.round(totalPrecip) + ' mm</strong></span>'
          + '<span>📅 ' + lblDias + ': <strong>' + diasReal + ' d</strong></span>'
          + '<span>💧 Mín. en perfil: <strong>' + Math.round(awcMin) + ' mm</strong></span>'
          + '<span style="color:' + stressColor + '">⚠️ Días bajo estrés: <strong>' + stressDias + ' (' + stressPct + '%)</strong></span>'
          + '</div>';
      }

      // ── Chart ─────────────────────────────────────────────
      if (_chartDiario) { _chartDiario.destroy(); _chartDiario = null; }
      if (typeof Chart === 'undefined') { _ghdCargando = false; return; }
      var ctxCanvas = canvas.getContext('2d');
      var _darkExecD = typeof document !== 'undefined' && document.body && document.body.classList.contains('dl-en-modulo');
      _chartDiario = new Chart(ctxCanvas, {
        data: {
          labels: labels,
          datasets: [
            {
              type: 'bar', label: 'Precipitación (mm)',
              data: precData,
              backgroundColor: _darkExecD ? 'rgba(90,180,240,.34)' : 'rgba(74,138,196,.25)',
              borderColor: _darkExecD ? 'rgba(122,200,255,.70)' : 'rgba(74,138,196,.45)',
              borderWidth: 1, borderRadius: 2, yAxisID: 'yP', order: 6,
            },
            {
              type: 'line', label: modo === 'real-era5' ? 'Agua en perfil (mm)' : 'Agua proyectada en perfil (mm)',
              data: awcReal,
              borderColor: _darkExecD ? '#5AB4F0' : '#2A5A8C',
              backgroundColor: _darkExecD ? 'rgba(90,180,240,.14)' : 'rgba(42,90,140,.09)',
              borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4,
              fill: true, tension: 0.3, spanGaps: false, order: 1,
            },
            {
              type: 'line', label: 'Pronóstico (mm)',
              data: awcPronos,
              borderColor: _darkExecD ? '#9CD6FA' : '#2A5A8C',
              backgroundColor: _darkExecD ? 'rgba(90,180,240,.06)' : 'rgba(42,90,140,.04)',
              borderWidth: 2, borderDash: [6, 4], pointRadius: 0,
              fill: true, tension: 0.3, spanGaps: false, order: 2,
            },
            {
              type: 'line', label: '┄ Capacidad de campo (CC)',
              data: labels.map(function() { return capMax; }),
              borderColor: _darkExecD ? 'rgba(78,201,126,.85)' : 'rgba(42,122,74,.65)', borderWidth: 1.8,
              borderDash: [8, 4], pointRadius: 0, fill: false, order: 3,
            },
            {
              type: 'line', label: '┄ Umbral estrés hídrico',
              data: criticalData,
              borderColor: _darkExecD ? 'rgba(232,184,75,.85)' : 'rgba(184,122,32,.65)', borderWidth: 1.8,
              borderDash: [4, 3], pointRadius: 0, fill: false, order: 4,
            },
            {
              type: 'line', label: '┄ Marchitez (PMP)',
              data: labels.map(function() { return wiltMm; }),
              borderColor: _darkExecD ? 'rgba(240,113,82,.76)' : 'rgba(201,74,42,.55)', borderWidth: 1.5,
              borderDash: [2, 2], pointRadius: 0, fill: false, order: 5,
            },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              position: 'top',
              labels: {
                font: { family: "'DM Sans',sans-serif", size: 10 }, color: _darkExecD ? '#EDE0C4' : 'rgba(28,18,8,.72)', padding: 10,
                usePointStyle: true, pointStyleWidth: 8,
                filter: function(item) {
                  if (!hayPronos && item.text === 'Pronóstico (mm)') return false;
                  return true;
                },
              },
            },
            tooltip: {
              backgroundColor: _darkExecD ? 'rgba(11,25,17,.96)' : 'rgba(252,249,242,.97)',
              borderColor: _darkExecD ? 'rgba(109,191,130,.32)' : 'rgba(60,34,16,.12)', borderWidth: 1,
              titleColor: _darkExecD ? '#F4EFE4' : 'rgba(28,18,8,.8)', bodyColor: _darkExecD ? 'rgba(237,224,196,.85)' : 'rgba(28,18,8,.65)',
              titleFont: { family: "'DM Serif Display',serif", size: 11 },
              bodyFont:  { family: "'DM Sans',sans-serif", size: 11 },
              padding: 9,
              callbacks: {
                title: function(items) {
                  if (!items.length) return '';
                  var idx    = items[0].dataIndex;
                  var d      = dias[idx];
                  if (!d) return items[0].label;
                  var diaN   = Math.round((new Date(d.fecha + 'T12:00:00') - siembraDate) / 86400000);
                  var etapa  = _ghdEtapa(cult, diaN);
                  return d.fecha + (d.esPronos ? ' · pronóstico' : '') + ' · ' + etapa;
                },
                label: function(ctx) {
                  var v = ctx.parsed.y;
                  if (v === null || v === undefined) return null;
                  if (ctx.dataset.label.includes('Precipitación')) return ' 🌧 Precip.: ' + v + ' mm';
                  if (ctx.dataset.label.includes('Agua') || ctx.dataset.label.includes('Pronóstico'))
                    return ' 💧 Agua útil: ' + v + ' mm  (CC ' + capMax +
                      ' · estrés ' + Math.round(criticalData[ctx.dataIndex]) + ' · PMP ' + wiltMm + ')';
                  return null;
                },
              },
            },
          },
          scales: {
            x: {
              grid: { color: _darkExecD ? 'rgba(109,191,130,.08)' : 'rgba(60,34,16,.04)' },
              ticks: {
                font: { family: "'DM Sans',sans-serif", size: 9 },
                color: _darkExecD ? 'rgba(237,224,196,.68)' : 'rgba(28,18,8,.4)', maxTicksLimit: 16, maxRotation: 0,
              },
            },
            y: {
              position: 'left', beginAtZero: true, suggestedMax: capMax * 1.12,
              grid: { color: _darkExecD ? 'rgba(109,191,130,.10)' : 'rgba(60,34,16,.05)' },
              ticks: {
                font: { family: "'DM Sans',sans-serif", size: 10 },
                color: _darkExecD ? 'rgba(237,224,196,.72)' : 'rgba(28,18,8,.5)',
                callback: function(v) { return v + ' mm'; },
              },
            },
            yP: {
              position: 'right', beginAtZero: true, grid: { display: false },
              ticks: {
                font: { family: "'DM Sans',sans-serif", size: 9 },
                color: _darkExecD ? 'rgba(122,186,238,.82)' : 'rgba(74,138,196,.55)',
                callback: function(v) { return v + ' mm'; },
              },
            },
          },
        },
        plugins: [_ghdBuildRefLabelPlugin(capMax, criticalData.length ? criticalData[criticalData.length - 1] : 0, _darkExecD)],
      });

    } catch(e) {
      if (loadEl) loadEl.style.display = 'none';
      if (errEl)  { errEl.style.display = 'block'; errEl.textContent = 'No se pudieron cargar datos: ' + e.message; }
    }
    _ghdCargando = false;
  };

  // Reactualizar si el balance hídrico se recalculó
  window.addEventListener('storage', function (e) {
    if (e.key !== 'am_hidrico_ultimo') return;
    var panel = document.getElementById('gh-hidrico-panel');
    if (panel && panel.style.display !== 'none') {
      setTimeout(window.ghGraficoRender, 120);
    }
    _ghdCacheInvalidar();
    setTimeout(window.ghDiarioRender, 300);
  });

  document.addEventListener('am:hidrico-actualizado', function () {
    var panel = document.getElementById('gh-hidrico-panel');
    if (panel && panel.style.display !== 'none') {
      setTimeout(window.ghGraficoRender, 120);
    }
    setTimeout(window.ghDiarioRender, 300);
  });

  document.addEventListener('am:modulo-activado', function (e) {
    if (e.detail && e.detail.mod === 'hidrico') {
      var panel = document.getElementById('gh-hidrico-panel');
      if (panel && panel.style.display !== 'none') {
        setTimeout(window.ghGraficoRender, 180);
      }
      setTimeout(window.ghDiarioRender, 320);
    }
  });

})();
