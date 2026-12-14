// AgroMotor — Centro Satelital Multiespectral v2 (Sentinel-2 L2A real y trazable)
// Extiende mapa.js sin generar valores estimados ni sintéticos.
(function () {
  'use strict';

  var baseInit = window.mapaSatelitalInit;
  var ndviOverlay = null;
  var hotspotLayer = null;
  var hotspotMarkers = [];
  var bitacoraLayer = null;
  var bitacoraPinsVisible = false;
  var measureLayer = null;
  var measureMode = false;
  var measurePoints = [];
  var mapClickBound = false;
  var chart = null;
  var lastResult = null;
  var productActive = 'ndvi';
  var indexActive = 'ndvi';
  var overlayOpacity = 0.82;
  var _gpsWatchId = null;
  var _gpsLayer = null;

  function internals() { return window.satMapaInterno || {}; }
  function getLote() {
    if (typeof window.amGetLoteActivo === 'function') return window.amGetLoteActivo();
    return typeof internals().getLote === 'function' ? internals().getLote() : null;
  }
  function getPolygon(lote) {
    return typeof internals().getPolygon === 'function' ? internals().getPolygon(lote) : null;
  }
  function getGeoJSON(lote) {
    return typeof internals().getGeoJSON === 'function' ? internals().getGeoJSON(lote) : null;
  }
  function getMap() {
    return typeof internals().getMap === 'function' ? internals().getMap() : null;
  }
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(value) {
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  function fmt(value, digits) {
    var n = num(value);
    return n == null ? '—' : n.toFixed(digits == null ? 1 : digits);
  }
  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }
  function shortDate(value) {
    if (!value) return '—';
    var raw = String(value);
    var date = new Date(raw.length === 10 ? raw + 'T12:00:00' : raw);
    return isNaN(date.getTime()) ? raw : date.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: '2-digit' });
  }
  function daysOld(value) {
    var date = new Date(value);
    return isNaN(date.getTime()) ? null : Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  }
  function lotHa(lote) {
    var d = (lote && lote.data) || {};
    var h = parseFloat(d.ha || d.superficie || 0);
    return isFinite(h) && h > 0 ? h : 0;
  }

  function groupFor(lote) {
    var data = (lote && lote.data) || {};
    if (typeof window.amGrupoPorCultivo === 'function') {
      var central = window.amGrupoPorCultivo(data.cultivo || data.cultivoActivo || '');
      if (central) return central;
    }
    var phases = data.faseGrupos || {};
    var active = ['verano', 'invierno'].filter(function (group) {
      var raw = phases[group];
      return String((raw && raw.fase) || raw || '') === 'en-curso';
    });
    return active.length === 1 ? active[0] : 'verano';
  }

  function agronomicContext(lote) {
    var data = (lote && lote.data) || {};
    var group = groupFor(lote);
    var planted = (data.siembraRealizada || {})[group] || {};
    var plan = (data.planificacionSiembra || {})[group] || {};
    var phaseRaw = (data.faseGrupos || {})[group];
    var phase = String((phaseRaw && phaseRaw.fase) || phaseRaw || '');
    var date = typeof window.amGetFechaSiembraGrupo === 'function'
      ? window.amGetFechaSiembraGrupo(lote, group)
      : (planted.fecha || plan.fechaSiembraConf || plan.fechaSiembraPlan || data.fechaSiembra || '');
    var crop = planted.cultivo || data.cultivo || data.cultivoActivo || plan.cultivo || '';
    var explicit = String(data.estadoCobertura || '').toLowerCase();
    var hoy = todayIso();
    var faltanDias = null;
    if (date && date > hoy) {
      var dF = new Date(date + 'T12:00:00');
      var dH = new Date(hoy + 'T12:00:00');
      if (!isNaN(dF.getTime())) faltanDias = Math.max(1, Math.round((dF - dH) / 86400000));
    }

    var state = explicit;
    if (!state) {
      if (date && date > hoy) {
        state = 'barbecho';
      } else if (phase === 'en-curso' || planted.fecha || (date && date <= hoy && crop)) {
        state = 'cultivo';
      } else if (phase === 'pre-siembra' || data.ultimaCosecha) {
        state = 'barbecho';
      } else {
        state = 'sin-definir';
      }
    }
    return { group: group, phase: phase, date: date, crop: crop, state: state, faltanDias: faltanDias };
  }

  // ── LEYENDA CROMÁTICA DINÁMICA ────────────────────────
  var LEGEND_CONFIG = {
    ndvi: {
      title: 'Escala NDVI (Vigor / Biomasa verde)',
      grad: 'linear-gradient(90deg, #8B4A2B 0%, #D9822B 20%, #E8C547 40%, #98D46A 62%, #3FA35C 82%, #136B3A 100%)',
      ticks: ['0.10 Suelo', '0.30 Rastrojo', '0.50 Medio', '0.70 Alto', '0.90 Pleno']
    },
    ndmi: {
      title: 'Escala NDMI (Humedad foliar · SWIR)',
      grad: 'linear-gradient(90deg, #B8422B 0%, #E69A42 24%, #F2D684 46%, #7CC6D6 68%, #3195CE 84%, #125CA8 100%)',
      ticks: ['-0.20 Seco', '0.00 Estrés', '0.15 Mod.', '0.30 Óptimo', '0.45 Alto']
    },
    ndre: {
      title: 'Escala NDRE (Clorofila / Nitrógeno · Red-Edge)',
      grad: 'linear-gradient(90deg, #B65A32 0%, #F5D676 32%, #A9D976 58%, #43AA6A 80%, #0F764C 100%)',
      ticks: ['0.10 Bajo N', '0.22 Medio', '0.35 Bueno', '0.50+ Óptimo']
    }
  };

  function renderLegend() {
    var cfg = LEGEND_CONFIG[indexActive] || LEGEND_CONFIG.ndvi;
    var ttl = document.getElementById('sat-legend-title');
    var grad = document.getElementById('sat-legend-grad');
    var ticks = document.getElementById('sat-legend-ticks');
    if (ttl) ttl.textContent = cfg.title;
    if (grad) grad.style.background = cfg.grad;
    if (ticks) ticks.innerHTML = cfg.ticks.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    document.querySelectorAll('#sat-tb-indices [data-sat-idx]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-sat-idx') === indexActive);
    });
    var idxPill = document.getElementById('mapa-sat-idx-pill');
    if (idxPill) idxPill.textContent = indexActive.toUpperCase();
  }

  function renderAgronomicContext(lote) {
    var element = document.getElementById('mapa-sat-contexto-agro');
    if (!element || !lote) return;
    var context = agronomicContext(lote);
    var label = context.state === 'cultivo' ? '🌱 Cultivo implantado'
      : context.state === 'barbecho'
        ? (context.faltanDias ? '⏳ Barbecho / Pre-siembra (' + context.faltanDias + ' d)' : '⏳ Barbecho / Rastrojo')
      : context.state === 'cobertura' ? '🌿 Cultivo de cobertura'
      : 'Estado sin definir';

    var detail = context.state === 'cultivo'
      ? ((context.crop || 'Cultivo activo') + (context.date ? ' · sembrado ' + shortDate(context.date) : ' · sin fecha de siembra'))
      : context.state === 'barbecho'
        ? (context.faltanDias && context.crop
            ? 'Planificado ' + context.crop + ' para ' + shortDate(context.date) + ' · NDVI alto (>0.35) indica malezas o verde vivo previo a siembra.'
            : 'El NDVI se interpreta como vegetación espontánea/malezas o cobertura viva.')
        : context.state === 'cobertura'
          ? 'El índice refleja biomasa del cultivo de servicio / cobertura vegetal.'
          : 'Seleccioná la cobertura para calibrar la lectura agronómica del índice.';

    var needsPlantingData = context.state === 'cultivo' && (!context.crop || !context.date);
    element.innerHTML =
      '<div class="sat-agro-top">' +
        '<div class="sat-agro-info">' +
          '<div class="sat-agro-ttl">' + esc(label) + '</div>' +
          '<div class="sat-agro-sub">' + esc(detail) + '</div>' +
        '</div>' +
        '<div class="sat-agro-ctrl">' +
          '<select onchange="satGuardarEstadoCobertura(this.value)" class="form-inp sat-agro-sel" aria-label="Estado de cobertura del lote">' +
            '<option value="barbecho"' + (context.state === 'barbecho' ? ' selected' : '') + '>Barbecho / Pre-siembra</option>' +
            '<option value="cultivo"' + (context.state === 'cultivo' ? ' selected' : '') + '>Cultivo implantado</option>' +
            '<option value="cobertura"' + (context.state === 'cobertura' ? ' selected' : '') + '>Cultivo de cobertura</option>' +
            '<option value="sin-definir"' + (context.state === 'sin-definir' ? ' selected' : '') + '>Sin definir</option>' +
          '</select>' +
          (needsPlantingData ? '<button type="button" onclick="satAbrirCargaContexto()" class="btn btn-s btn-sm">Completar siembra</button>' : '') +
        '</div>' +
      '</div>';
    renderLegend();
  }

  function saveCoverState(state) {
    var lote = getLote();
    if (!lote) return;
    lote.data = lote.data || {};
    if (state === 'sin-definir') delete lote.data.estadoCobertura;
    else lote.data.estadoCobertura = state;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    renderAgronomicContext(lote);
    if (lastResult) renderAnalysis(lastResult);
  }

  function openPlanting() {
    var lote = getLote();
    if (!lote) return;
    var group = groupFor(lote);
    window.AM_SIEMBRA_GRUPO = group;
    if (typeof window.dlAbrirModulo === 'function') window.dlAbrirModulo('siembra', lote.id);
    else if (typeof window.dlRegistrarSiembra === 'function') window.dlRegistrarSiembra(lote.id, group);
    else if (typeof window.switchMod === 'function') window.switchMod('siembra');
  }

  function openLotEditor() {
    var lote = getLote();
    if (!lote) return;
    if (typeof window.dlEditarLote === 'function') window.dlEditarLote(lote.id);
    else if (typeof window.switchMod === 'function') window.switchMod('lotes');
  }

  function clearOverlay() {
    var map = getMap();
    if (map && ndviOverlay) map.removeLayer(ndviOverlay);
    if (map && hotspotLayer) map.removeLayer(hotspotLayer);
    ndviOverlay = null;
    hotspotLayer = null;
    hotspotMarkers = [];
    if (typeof internals().clearLegacyAnalysis === 'function') internals().clearLegacyAnalysis();
  }

  function drawHotspots(focos, lote) {
    var map = getMap();
    if (!map || typeof L === 'undefined') return;
    if (hotspotLayer) { map.removeLayer(hotspotLayer); hotspotLayer = null; }
    hotspotMarkers = [];
    if (!Array.isArray(focos) || !focos.length) return;
    hotspotLayer = L.layerGroup();
    focos.forEach(function (f, idx) {
      if (!isFinite(Number(f.lat)) || !isFinite(Number(f.lon))) return;
      var color = f.severidad === 'alta' ? '#EF5350' : '#F5B041';
      var marker = L.circleMarker([f.lat, f.lon], {
        radius: 8, color: '#ffffff', weight: 2.2, fillColor: color, fillOpacity: 0.94
      });
      var waTxt = 'Hola! Detecté un foco de anomalía (' + String(f.indice || indexActive).toUpperCase() + ' ' + f.valor + ', desvío ' + f.desviacion + ') en "' + ((lote && lote.nombre) || 'Lote') + '". Punto GPS: ' + (f.mapsUrl || ('https://maps.google.com/?q=' + f.lat + ',' + f.lon)) + ' · ¿Podés mandar 2 fotos de ahí?';
      marker.bindPopup(
        '<div class="sat-popup">' +
          '<div class="sat-pop-ttl">📍 Foco #' + (idx + 1) + ' (' + esc(String(f.indice || indexActive).toUpperCase()) + ')</div>' +
          '<div class="sat-pop-row">Valor observado: <strong>' + esc(f.valor) + '</strong> · desvío <strong>' + esc(f.desviacion) + '</strong></div>' +
          '<div class="sat-pop-coords">' + Number(f.lat).toFixed(5) + ', ' + Number(f.lon).toFixed(5) + '</div>' +
          '<div class="sat-pop-btns">' +
            '<a href="https://wa.me/?text=' + encodeURIComponent(waTxt) + '" target="_blank" rel="noopener" class="sat-pop-btn is-wa">📲 Mandar WA</a>' +
            '<button type="button" class="sat-pop-btn" onclick="window.satGuardarPinBitacora(' + Number(f.lat) + ',' + Number(f.lon) + ',\'Foco #' + (idx + 1) + ' ' + esc(String(f.indice || indexActive).toUpperCase()) + ' ' + esc(f.valor) + '\')">📝 Bitácora</button>' +
          '</div>' +
        '</div>'
      );
      marker.addTo(hotspotLayer);
      hotspotMarkers.push({ marker: marker, foco: f });
    });
    hotspotLayer.addTo(map);
  }

  function drawOverlay(image, bbox) {
    clearOverlay();
    var map = getMap();
    if (!map || !image || !Array.isArray(bbox) || bbox.length !== 4 || typeof L === 'undefined') return;
    ndviOverlay = L.imageOverlay(image, [[bbox[1], bbox[0]], [bbox[3], bbox[2]]], { opacity: overlayOpacity, interactive: false });
    if (productActive === 'ndvi') ndviOverlay.addTo(map);
  }

  function showProduct(product) {
    productActive = product;
    var map = getMap();
    if (map && ndviOverlay) {
      if (product === 'ndvi') ndviOverlay.addTo(map);
      else map.removeLayer(ndviOverlay);
    }
    document.querySelectorAll('[data-sat-product]').forEach(function (button) {
      var active = button.getAttribute('data-sat-product') === product;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.classList.toggle('sat-layer-active', active);
    });
  }

  // ── ZONIFICACIÓN REAL EN HECTÁREAS Y CUARTILES ────────
  function renderZonas(stats, samples, lote) {
    var el = document.getElementById('mapa-sat-zonas');
    if (!el) return;
    var ha = lotHa(lote);
    var p25 = num(stats.p25), med = num(stats.median), p75 = num(stats.p75), mn = num(stats.min), mx = num(stats.max);

    var html = '';
    if (Array.isArray(samples) && samples.length >= 12) {
      var vals = samples.map(function (s) {
        if (indexActive === 'ndmi' && num(s.ndmi) != null) return num(s.ndmi);
        if (indexActive === 'ndre' && num(s.ndre) != null) return num(s.ndre);
        return num(s.ndvi);
      }).filter(function (v) { return v != null; });

      if (vals.length >= 12) {
        var sorted = vals.slice().sort(function (a, b) { return a - b; });
        var cut1 = p25 != null ? p25 : sorted[Math.floor(sorted.length * 0.30)];
        var cut2 = p75 != null ? p75 : sorted[Math.floor(sorted.length * 0.70)];
        var nBaja = 0, nMed = 0, nAlta = 0;
        vals.forEach(function (v) {
          if (v < cut1) nBaja++;
          else if (v <= cut2) nMed++;
          else nAlta++;
        });
        var pctB = Math.round((nBaja / vals.length) * 100);
        var pctA = Math.round((nAlta / vals.length) * 100);
        var pctM = Math.max(0, 100 - pctB - pctA);
        var haB = ha ? (ha * pctB / 100).toFixed(1).replace('.', ',') + ' ha' : pctB + '%';
        var haM = ha ? (ha * pctM / 100).toFixed(1).replace('.', ',') + ' ha' : pctM + '%';
        var haA = ha ? (ha * pctA / 100).toFixed(1).replace('.', ',') + ' ha' : pctA + '%';

        html +=
          '<div class="sat-zonas-hdr"><span>Distribución real de ambientes (' + vals.length + ' píxeles observados)</span></div>' +
          '<div class="sat-zonas-bar">' +
            '<div class="sat-zb is-baja" style="width:' + pctB + '%"></div>' +
            '<div class="sat-zb is-media" style="width:' + pctM + '%"></div>' +
            '<div class="sat-zb is-alta" style="width:' + pctA + '%"></div>' +
          '</div>' +
          '<div class="sat-zonas-legend">' +
            '<div class="sat-zl is-baja"><span>🔴 Baja (&lt;' + fmt(cut1, 2) + ')</span><strong>' + haB + ' (' + pctB + '%)</strong></div>' +
            '<div class="sat-zl is-media"><span>🟡 Media</span><strong>' + haM + ' (' + pctM + '%)</strong></div>' +
            '<div class="sat-zl is-alta"><span>🟢 Alta (&gt;' + fmt(cut2, 2) + ')</span><strong>' + haA + ' (' + pctA + '%)</strong></div>' +
          '</div>';
      }
    }

    if (mn != null || p25 != null || med != null || p75 != null || mx != null) {
      html +=
        '<div class="sat-quartiles">' +
          '<span>Mín <strong>' + fmt(mn, 2) + '</strong></span>' +
          '<span>P25 <strong>' + fmt(p25, 2) + '</strong></span>' +
          '<span>Mediana <strong>' + fmt(med, 2) + '</strong></span>' +
          '<span>P75 <strong>' + fmt(p75, 2) + '</strong></span>' +
          '<span>Máx <strong>' + fmt(mx, 2) + '</strong></span>' +
        '</div>';
    }
    el.innerHTML = html;
  }

  function kpi(label, value, note, tone) {
    return '<div class="sat-kpi is-' + (tone || 'neutral') + '">' +
      '<div class="sat-kpi-label">' + esc(label) + '</div>' +
      '<div class="sat-kpi-value">' + esc(value) + '</div>' +
      '<div class="sat-kpi-note">' + esc(note) + '</div>' +
    '</div>';
  }

  function alertCard(type, title, text, action) {
    var tone = type === 'alta' ? 'high' : type === 'media' ? 'med' : 'ok';
    return '<div class="sat-alert is-' + tone + '">' +
      '<div class="sat-alert-ttl">' + esc(title) + '</div>' +
      '<div class="sat-alert-txt">' + esc(text) + '</div>' +
      (action || '') +
    '</div>';
  }

  function renderAnalysis(result) {
    var kpis = document.getElementById('mapa-sat-kpis');
    var alerts = document.getElementById('mapa-sat-alertas');
    var focosBox = document.getElementById('mapa-sat-focos');
    var accionesBox = document.getElementById('mapa-sat-acciones');
    var source = document.getElementById('mapa-sat-fuente');
    var scenePill = document.getElementById('mapa-sat-escena-pill');

    var stats = result.estadisticas || {};
    var scene = result.escena || {};
    var lote = result.lote || getLote();
    var context = agronomicContext(lote);
    var age = daysOld(scene.fecha);
    var coverage = num(scene.coberturaPct);
    var clouds = num(scene.nubesPct);
    var mean = num(stats.mean);
    var cv = num(stats.cvPct);
    var delta = num(stats.delta);
    var ndmiVal = num(stats.ndmi);
    var ndreVal = num(stats.ndre);
    var idxLabel = (result.indice || indexActive || 'ndvi').toUpperCase();
    var focos = Array.isArray(result.focos) ? result.focos : [];
    var messages = [];

    if (scenePill) {
      scenePill.textContent = (scene.satelite || 'Sentinel-2') + ' · ' + shortDate(scene.fecha);
    }

    if (result.esCache) messages.push({ type: 'media', title: 'Última escena válida guardada', text: 'Mostrando la última observación satelital trazable guardada del lote. Tocá "Actualizar Sentinel-2" para buscar una pasada más nueva.' });
    if (age != null && age > 20) messages.push({ type: 'media', title: 'Escena de hace ' + age + ' días', text: 'Puede haber nubosidad reciente sobre la zona; se conserva la última observación válida.' });
    if (coverage != null && coverage < 75) messages.push({ type: 'media', title: 'Cobertura útil limitada (' + coverage.toFixed(0) + '%)', text: 'Nubes o sombras excluyeron parte del polígono.' });

    if (context.state === 'barbecho') {
      if (mean != null && mean >= 0.35) {
        messages.push({
          type: 'media',
          title: '🌿 Vegetación activa en barbecho (NDVI ' + mean.toFixed(2) + ')',
          text: (context.faltanDias && context.crop
            ? 'Faltan ' + context.faltanDias + ' días para sembrar ' + context.crop + ': el lote presenta verde vivo compatible con malezas o escape de barbecho. Revisar antes de entrar con la sembradora.'
            : 'El índice indica cobertura verde relevante en barbecho (malezas activas o cobertura viva).')
        });
      } else {
        messages.push({
          type: 'ok',
          title: '✅ Barbecho limpio (NDVI ' + fmt(mean, 2) + ')',
          text: 'Baja actividad fotosintética en superficie, consistente con rastrojo limpio previo a siembra.'
        });
      }
    } else if (context.state === 'cobertura') {
      messages.push({ type: 'ok', title: '🌿 Cultivo de cobertura activo', text: 'El vigor observado refleja biomasa de la cobertura vegetal (no cultivo de renta).' });
    } else if (context.state === 'cultivo') {
      if (delta != null && delta < -0.06) {
        messages.push({ type: 'alta', title: '📉 Descenso brusco de vigor (' + delta.toFixed(2) + ')', text: 'Caída relevante respecto a la pasada anterior en ' + (context.crop || 'el cultivo') + '. Revisar estrés hídrico, plagas o sanidad.' });
      } else {
        messages.push({ type: 'ok', title: '🌱 Seguimiento activo — ' + (context.crop || 'Cultivo'), text: 'Lectura contrastada para ' + (context.crop || 'cultivo implantado') + (context.date ? ' sembrado el ' + shortDate(context.date) : '') + '.' });
      }
    } else {
      messages.push({ type: 'media', title: 'Definir cobertura del lote', text: 'Indicá si el lote está en barbecho, cultivo o cobertura para interpretar correctamente el índice observado.' });
    }

    if (ndmiVal != null && ndmiVal <= 0.02 && context.state === 'cultivo') {
      messages.unshift({ type: 'alta', title: '💧 Estrés hídrico foliar (NDMI ' + ndmiVal.toFixed(2) + ')', text: 'La banda SWIR muestra déficit de agua en el canopeo. Contrastar en Balance Hídrico.' });
    }
    if (cv != null && cv >= 15) {
      messages.push({ type: 'media', title: '🗺️ Alta variabilidad intra-lote (CV ' + cv.toFixed(1) + '%)', text: 'El lote muestra ambientes bien diferenciados: buen candidato para prescripción variable de semilla o fertilizante.' });
    }

    // 6 KPIs reales
    var meanTone = context.state === 'barbecho'
      ? (mean != null && mean >= 0.35 ? 'med' : 'ok')
      : (mean != null && mean >= 0.65 ? 'ok' : mean != null && mean >= 0.42 ? 'med' : 'high');

    if (kpis) {
      kpis.innerHTML =
        kpi(idxLabel + ' medio', fmt(mean, 2), context.state === 'barbecho' ? 'verde en barbecho' : 'observado real', meanTone) +
        kpi('NDMI Agua', ndmiVal != null ? fmt(ndmiVal, 2) : '—', ndmiVal == null ? 'tocá NDMI arriba' : ndmiVal <= 0.02 ? 'estrés foliar' : ndmiVal >= 0.20 ? 'buen estado' : 'humedad media', ndmiVal == null ? 'neutral' : ndmiVal <= 0.02 ? 'high' : ndmiVal >= 0.20 ? 'ok' : 'med') +
        kpi('NDRE Nitrógeno', ndreVal != null ? fmt(ndreVal, 2) : '—', ndreVal == null ? 'tocá NDRE arriba' : ndreVal >= 0.35 ? 'buen N foliar' : 'vigilar N', ndreVal == null ? 'neutral' : ndreVal >= 0.35 ? 'ok' : 'med') +
        kpi('Heterogeneidad', cv == null ? '—' : cv.toFixed(1) + '%', cv != null && cv >= 15 ? 'ambientes marcados' : 'CV espacial real', cv != null && cv > 20 ? 'high' : cv != null && cv >= 14 ? 'med' : 'ok') +
        kpi('Cambio Δ', delta == null ? '—' : (delta >= 0 ? '+' : '') + delta.toFixed(2), 'vs. escena previa', delta != null && delta < -0.06 ? 'high' : delta != null && delta > 0.04 ? 'ok' : 'neutral') +
        kpi('Cobertura útil', coverage == null ? '—' : coverage.toFixed(0) + '%', clouds != null ? 'nubes ' + clouds.toFixed(1) + '%' : (scene.calidad || 'Sentinel-2'), coverage != null && coverage < 75 ? 'med' : 'ok');
    }

    renderZonas(stats, result.muestras, lote);

    if (alerts) {
      alerts.innerHTML = messages.map(function (m) {
        return alertCard(m.type, m.title, m.text, m.actionHtml || '');
      }).join('');
    }

    // Lista interactiva de Focos GPS
    if (focosBox) {
      if (focos.length > 0) {
        var f0 = focos[0];
        var waPin = 'Hola! Detecté ' + focos.length + ' foco(s) satelitales (' + idxLabel + ' ' + f0.valor + ') en "' + ((lote && lote.nombre) || 'Lote') + '". Punto principal: ' + (f0.mapsUrl || ('https://maps.google.com/?q=' + f0.lat + ',' + f0.lon));
        focosBox.innerHTML =
          '<div class="sat-focos-hdr">' +
            '<span>📍 ' + focos.length + ' foco(s) GPS de anomalía detectados</span>' +
            '<div class="sat-focos-hdr-btns">' +
              '<button type="button" class="btn btn-p btn-sm" onclick="window.satEmitirOTFocos&&window.satEmitirOTFocos()">📋 Emitir OT GPS</button>' +
              '<a href="https://wa.me/?text=' + encodeURIComponent(waPin) + '" target="_blank" rel="noopener" class="btn btn-s btn-sm" style="text-decoration:none">📲 WA</a>' +
            '</div>' +
          '</div>' +
          focos.map(function (f, i) {
            return '<div class="sat-foco-row">' +
              '<div class="sat-foco-info">' +
                '<strong>Foco #' + (i + 1) + ' · ' + esc(String(f.indice || idxLabel).toUpperCase()) + ' ' + esc(f.valor) + '</strong>' +
                '<span>Desvío ' + esc(f.desviacion) + ' · ' + Number(f.lat).toFixed(5) + ', ' + Number(f.lon).toFixed(5) + '</span>' +
              '</div>' +
              '<button type="button" class="btn btn-s btn-sm" onclick="window.satVolarAFoco(' + i + ')">🎯 Ver</button>' +
            '</div>';
          }).join('');
      } else {
        focosBox.innerHTML = '';
      }
    }

    // Puentes accionables hacia otros módulos
    if (accionesBox) {
      var bridges = [];
      if (context.state === 'barbecho' && mean != null && mean >= 0.35) {
        bridges.push('<button type="button" class="btn btn-p btn-sm" onclick="window.switchMod&&window.switchMod(\'malezas\')">🌿 Revisar Malezas / Barbecho</button>');
        bridges.push('<button type="button" class="btn btn-s btn-sm" onclick="window.switchMod&&window.switchMod(\'pulverizacion\')">💦 Ventana Pulverización</button>');
      }
      if (cv != null && cv >= 10) {
        bridges.push('<button type="button" class="btn btn-s btn-sm" onclick="window.switchMod&&window.switchMod(\'siembra-variable\')">🌱 Llevar a Siembra Variable</button>');
      }
      if (ndmiVal != null && ndmiVal <= 0.08) {
        bridges.push('<button type="button" class="btn btn-s btn-sm" onclick="window.switchMod&&window.switchMod(\'hidrico\')">💧 Balance Hídrico</button>');
      }
      if (ndreVal != null && ndreVal < 0.35 && context.state === 'cultivo') {
        bridges.push('<button type="button" class="btn btn-s btn-sm" onclick="window.switchMod&&window.switchMod(\'nutricion\')">🧪 Ajustar N en Nutrición</button>');
      }
      bridges.push('<button type="button" class="btn btn-s btn-sm" onclick="window.satRegistrarEscenaBitacora&&window.satRegistrarEscenaBitacora()">📝 Guardar escena en Bitácora</button>');
      accionesBox.innerHTML = bridges.join('');
    }

    if (source) {
      source.textContent = (result.producto || 'NDVI observado') + ' · ' + (result.proveedor || 'Sentinel-2') +
        ' · ' + (scene.satelite || 'S2') + ' · escena ' + shortDate(scene.fecha) +
        (clouds != null ? ' · nubes ' + clouds.toFixed(1) + '%' : '') +
        (result.esCache ? ' · caché local' : '');
    }

    renderComparator(result.historial || [], stats, scene, result.proveedor);
    renderChart(result.historial || []);
  }

  function renderComparator(history, stats, scene, proveedor) {
    var el = document.getElementById('mapa-sat-comparador');
    if (!el) return;
    var valid = (history || []).filter(function (h) { return h && num(h.mean) != null; });
    if (valid.length < 2) { el.innerHTML = ''; return; }
    var last = valid[valid.length - 1];
    var prev = valid[valid.length - 2];
    var maxItem = valid.reduce(function (best, cur) { return num(cur.mean) > num(best.mean) ? cur : best; }, valid[0]);
    var diff = num(last.mean) - num(prev.mean);
    var lastDay = shortDate(last.fecha);
    var sceneDay = scene && scene.fecha ? shortDate(scene.fecha) : '';
    var diverge = !!(sceneDay && lastDay && sceneDay !== lastDay);
    var note = diverge
      ? '<div style="grid-column:1/-1;font-size:.66rem;color:rgba(237,224,196,.68);line-height:1.35;padding:.25rem .35rem;border-top:1px solid rgba(109,191,130,.12)">' +
          'ℹ️ Serie histórica consolidada hasta <strong>' + esc(lastDay) + '</strong> (Agromonitoring/Sentinel-2) · Mapa multiespectral activo: <strong>' + esc(sceneDay) + '</strong> (' + esc(proveedor || 'Sentinel-2 L2A') + ').' +
        '</div>'
      : '';
    el.innerHTML =
      '<div class="sat-comp-item"><span>Última serie (' + lastDay + ')</span><strong>' + fmt(last.mean, 2) + '</strong></div>' +
      '<div class="sat-comp-item"><span>Previa (' + shortDate(prev.fecha) + ')</span><strong>' + fmt(prev.mean, 2) + '</strong></div>' +
      '<div class="sat-comp-item"><span>Máximo (' + shortDate(maxItem.fecha) + ')</span><strong>' + fmt(maxItem.mean, 2) + '</strong></div>' +
      '<div class="sat-comp-item ' + (diff < -0.05 ? 'is-bad' : diff > 0.04 ? 'is-ok' : '') + '"><span>Variación</span><strong>' + (diff >= 0 ? '+' : '') + diff.toFixed(2) + '</strong></div>' +
      note;
  }

  function renderChart(history) {
    var canvas = document.getElementById('mapa-sat-chart');
    if (!canvas || typeof Chart === 'undefined') return;
    if (chart) chart.destroy();
    var labels = (history || []).map(function (item) { return shortDate(item.fecha); });
    var values = (history || []).map(function (item) { return num(item.mean); });
    var colorLine = indexActive === 'ndmi' ? '#63B3ED' : indexActive === 'ndre' ? '#F5C469' : '#6DBF82';
    var colorFill = indexActive === 'ndmi' ? 'rgba(99,179,237,.16)' : indexActive === 'ndre' ? 'rgba(245,196,105,.16)' : 'rgba(109,191,130,.18)';
    chart = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: (indexActive || 'ndvi').toUpperCase(),
          data: values,
          borderColor: colorLine,
          backgroundColor: colorFill,
          borderWidth: 2.4,
          pointRadius: 3.5,
          pointBackgroundColor: '#F5F0E6',
          pointBorderColor: colorLine,
          tension: 0.25,
          fill: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(6, 17, 11, 0.94)',
            titleColor: '#F5F0E6',
            bodyColor: '#8EE8A8',
            borderColor: 'rgba(109, 191, 130, 0.4)',
            borderWidth: 1,
            callbacks: {
              afterLabel: function (ctx) {
                var item = history[ctx.dataIndex];
                if (!item) return '';
                var parts = [];
                if (num(item.nubesPct) != null) parts.push('Nubes: ' + num(item.nubesPct).toFixed(1) + '%');
                if (num(item.coberturaPct) != null) parts.push('Cobertura: ' + num(item.coberturaPct).toFixed(0) + '%');
                return parts.join(' · ');
              }
            }
          }
        },
        scales: {
          x: {
            ticks: { color: 'rgba(237,224,196,.68)', font: { size: 10 }, maxTicksLimit: 5, maxRotation: 0 },
            grid: { display: false }
          },
          y: {
            min: indexActive === 'ndmi' ? -0.4 : 0,
            max: 1,
            ticks: { color: 'rgba(237,224,196,.68)', font: { size: 10 }, stepSize: 0.2 },
            grid: { color: 'rgba(237,224,196,.09)' }
          }
        }
      }
    });
  }

  function renderEmpty(reason, lote) {
    var kpis = document.getElementById('mapa-sat-kpis');
    var alerts = document.getElementById('mapa-sat-alertas');
    var source = document.getElementById('mapa-sat-fuente');
    var zonas = document.getElementById('mapa-sat-zonas');
    var focos = document.getElementById('mapa-sat-focos');
    if (kpis) kpis.innerHTML =
      kpi('NDVI medio', '—', 'sin escena válida', 'neutral') +
      kpi('NDMI Agua', '—', 'sin datos', 'neutral') +
      kpi('NDRE Nitrógeno', '—', 'sin datos', 'neutral') +
      kpi('Heterogeneidad', '—', 'sin datos', 'neutral') +
      kpi('Cambio Δ', '—', 'sin datos', 'neutral') +
      kpi('Cobertura útil', '—', 'sin datos', 'neutral');
    if (zonas) zonas.innerHTML = '';
    if (focos) focos.innerHTML = '';
    if (alerts) alerts.innerHTML = alertCard('media', reason.title, reason.text, reason.action || '');
    if (source) source.textContent = 'Sin escena válida · Esri se muestra únicamente como mapa de referencia.';
    if (chart) { chart.destroy(); chart = null; }

    var saved = lote && lote.data && lote.data.ndviSeguimiento;
    if (saved && saved.escena && saved.estadisticas) {
      lastResult = Object.assign({}, saved, { lote: lote, esCache: true });
      renderAnalysis(lastResult);
    }
  }

  // ── INSPECTOR DE PÍXEL REAL + HERRAMIENTA MEDIR ───────
  function calcPolygonAreaHa(pts) {
    if (!pts || pts.length < 3) return 0;
    var avgLat = pts.reduce(function (s, p) { return s + p.lat; }, 0) / pts.length;
    var mLat = 111320;
    var mLon = 111320 * Math.cos(avgLat * Math.PI / 180);
    var area = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i].lng * mLon, yi = pts[i].lat * mLat;
      var xj = pts[j].lng * mLon, yj = pts[j].lat * mLat;
      area += (xj + xi) * (yj - yi);
    }
    return Math.abs(area * 0.5) / 10000;
  }

  function redrawMeasurement() {
    var map = getMap();
    var txtEl = document.getElementById('sat-medir-txt');
    if (!map || typeof L === 'undefined') return;
    if (measureLayer) { map.removeLayer(measureLayer); measureLayer = null; }
    if (!measurePoints.length) {
      if (txtEl) txtEl.textContent = 'Hacé clic en el mapa para marcar puntos y medir distancia (m) / área (ha)';
      return;
    }
    measureLayer = L.featureGroup();
    measurePoints.forEach(function (pt, idx) {
      L.circleMarker(pt, { radius: 5, color: '#fff', weight: 2, fillColor: '#7EE09B', fillOpacity: 1 }).addTo(measureLayer);
    });
    var totalDist = 0;
    for (var i = 1; i < measurePoints.length; i++) {
      totalDist += measurePoints[i - 1].distanceTo(measurePoints[i]);
    }
    if (measurePoints.length >= 3) {
      L.polygon(measurePoints, { color: '#7EE09B', weight: 2.2, fillColor: '#6DBF82', fillOpacity: 0.22, dashArray: '5,4' }).addTo(measureLayer);
    } else if (measurePoints.length === 2) {
      L.polyline(measurePoints, { color: '#7EE09B', weight: 2.5, dashArray: '5,4' }).addTo(measureLayer);
    }
    measureLayer.addTo(map);
    if (txtEl) {
      var ha = calcPolygonAreaHa(measurePoints);
      var distTxt = totalDist >= 1000 ? (totalDist / 1000).toFixed(2) + ' km' : Math.round(totalDist) + ' m';
      txtEl.innerHTML = '📏 <strong>Distancia:</strong> ' + distTxt + (measurePoints.length >= 3 ? ' · <strong>Área:</strong> ' + ha.toFixed(2).replace('.', ',') + ' ha' : ' (marcá 3+ puntos para medir ha)');
    }
  }

  function inspectPixelAt(latlng) {
    var map = getMap();
    var lote = getLote();
    if (!map || !lote || typeof L === 'undefined') return;
    var gj = getGeoJSON(lote);
    if (!gj || !gj.geometry || gj.geometry.type !== 'Polygon' || !gj.geometry.coordinates[0]) return;
    if (!_pointInRing(latlng.lng, latlng.lat, gj.geometry.coordinates[0])) return;

    var samples = lastResult && Array.isArray(lastResult.muestras) ? lastResult.muestras : [];
    var stats = (lastResult && lastResult.estadisticas) || {};
    var bodyHtml = '';
    var labelPin = 'Punto inspeccionado';

    if (samples.length) {
      var best = null, bestDist = Infinity;
      samples.forEach(function (s) {
        if (!isFinite(s.lat) || !isFinite(s.lon)) return;
        var d = latlng.distanceTo(L.latLng(s.lat, s.lon));
        if (d < bestDist) { bestDist = d; best = s; }
      });
      if (best) {
        var ndviV = num(best.ndvi);
        var ndmiV = num(best.ndmi);
        var ndreV = num(best.ndre);
        var p25 = num(stats.p25), p75 = num(stats.p75);
        var zona = (ndviV != null && p25 != null && p75 != null)
          ? (ndviV < p25 ? '🔴 Zona Baja' : ndviV > p75 ? '🟢 Zona Alta' : '🟡 Zona Media')
          : 'Píxel observado';
        labelPin = zona + ' · NDVI ' + fmt(ndviV, 2) + (ndmiV != null ? ' · NDMI ' + fmt(ndmiV, 2) : '') + (ndreV != null ? ' · NDRE ' + fmt(ndreV, 2) : '');
        bodyHtml =
          '<div class="sat-pop-ttl">🔍 Inspector de Píxel Real</div>' +
          '<div class="sat-pop-zone">' + esc(zona) + '</div>' +
          '<div class="sat-pop-metrics">' +
            '<span>NDVI <strong>' + fmt(ndviV, 2) + '</strong></span>' +
            (ndmiV != null ? '<span>NDMI <strong>' + fmt(ndmiV, 2) + '</strong></span>' : '') +
            (ndreV != null ? '<span>NDRE <strong>' + fmt(ndreV, 2) + '</strong></span>' : '') +
          '</div>';
      }
    }
    if (!bodyHtml) {
      bodyHtml =
        '<div class="sat-pop-ttl">📍 Punto dentro de ' + esc(lote.nombre || 'el lote') + '</div>' +
        '<div class="sat-pop-row">Actualizá Sentinel-2 para inspeccionar el valor de píxel exacto.</div>';
    }

    var waTxt = 'Punto en lote "' + (lote.nombre || 'Lote') + '" (' + labelPin + '): https://maps.google.com/?q=' + latlng.lat.toFixed(5) + ',' + latlng.lng.toFixed(5);
    L.popup({ className: 'sat-dark-popup' })
      .setLatLng(latlng)
      .setContent(
        '<div class="sat-popup">' +
          bodyHtml +
          '<div class="sat-pop-coords">' + latlng.lat.toFixed(5) + ', ' + latlng.lng.toFixed(5) + '</div>' +
          '<div class="sat-pop-btns">' +
            '<button type="button" class="sat-pop-btn" onclick="window.satGuardarPinBitacora(' + latlng.lat.toFixed(6) + ',' + latlng.lng.toFixed(6) + ',\'' + esc(labelPin) + '\')">📝 Anotar en Bitácora</button>' +
            '<a href="https://wa.me/?text=' + encodeURIComponent(waTxt) + '" target="_blank" rel="noopener" class="sat-pop-btn is-wa">📲 WA</a>' +
          '</div>' +
        '</div>'
      ).openOn(map);
  }

  function bindMapInteractions() {
    var map = getMap();
    if (!map || mapClickBound) return;
    mapClickBound = true;
    map.on('click', function (ev) {
      if (measureMode) {
        measurePoints.push(ev.latlng);
        redrawMeasurement();
      } else {
        inspectPixelAt(ev.latlng);
      }
    });
  }

  // ── CONSULTA REAL SENTINEL-2 (/api/ndvi) ──────────────
  async function analyze() {
    var button = document.getElementById('mapa-sat-btn-analizar');
    if (button) { button.disabled = true; button.textContent = '⏳ Buscando escena Sentinel-2...'; }
    try {
      if (typeof baseInit === 'function') baseInit();
      bindMapInteractions();
      var lote = getLote();
      var polygon = getPolygon(lote);
      var geojson = getGeoJSON(lote);
      renderAgronomicContext(lote);
      if (!lote) {
        renderEmpty({ title: 'Sin lote activo', text: 'Seleccioná un lote para consultar imágenes satelitales.' }, null);
        return;
      }
      if (!polygon || polygon.length < 3 || !geojson) {
        renderEmpty({
          title: 'Falta el polígono del lote',
          text: 'Un centroide no alcanza para medir NDVI. Dibujá o editá el perímetro en Mis Lotes.',
          action: '<button type="button" onclick="satAbrirEditarLote()" class="btn btn-s btn-sm" style="margin-top:.5rem">Editar lote</button>'
        }, lote);
        return;
      }

      var response = await fetch('/api/ndvi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: geojson, indice: indexActive, preferMultispectral: true })
      });
      var payload = await response.json().catch(function () { return { ok: false }; });
      if (!response.ok || !payload.ok) {
        var providers = Array.isArray(payload.intentos) ? payload.intentos.map(function (item) { return item.proveedor; }).join(' y ') : 'los proveedores';
        renderEmpty({ title: 'NDVI temporalmente no disponible', text: 'No se obtuvo una escena real con calidad suficiente desde ' + providers + '. No se generó ningún valor estimado.' }, lote);
        return;
      }

      payload.lote = lote;
      var savedHistory = lote.data && lote.data.ndviSeguimiento && Array.isArray(lote.data.ndviSeguimiento.historial)
        ? lote.data.ndviSeguimiento.historial : [];
      var byDate = {};
      savedHistory.concat(payload.historial || []).forEach(function (item) {
        if (item && item.fecha && num(item.mean) != null) byDate[String(item.fecha).slice(0, 10)] = item;
      });
      payload.historial = Object.keys(byDate).sort().slice(-18).map(function (key) { return byDate[key]; });
      lastResult = payload;
      drawOverlay(payload.imagenNdvi, payload.bbox);
      drawHotspots(payload.focos || [], lote);
      renderAnalysis(payload);
      lote.data = lote.data || {};
      lote.data.ndviSeguimiento = {
        producto: payload.producto || 'NDVI observado',
        indice: payload.indice || indexActive,
        proveedor: payload.proveedor,
        fecha: (payload.escena && payload.escena.fecha) || new Date().toISOString(),
        mean: payload.estadisticas && payload.estadisticas.mean,
        delta: payload.estadisticas && payload.estadisticas.delta,
        cvPct: payload.estadisticas && payload.estadisticas.cvPct,
        ndmi: payload.estadisticas && payload.estadisticas.ndmi,
        ndre: payload.estadisticas && payload.estadisticas.ndre,
        focos: Array.isArray(payload.focos) ? payload.focos : [],
        escena: payload.escena,
        estadisticas: payload.estadisticas,
        historial: payload.historial,
        actualizadoEn: new Date().toISOString()
      };
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    } catch (error) {
      renderEmpty({ title: 'Servicio NDVI no disponible', text: 'No fue posible consultar los proveedores satelitales. No se generó ningún valor estimado.' }, getLote());
    } finally {
      if (button) { button.disabled = false; button.textContent = '🛰️ Actualizar Sentinel-2'; }
    }
  }

  function init() {
    if (typeof baseInit === 'function') baseInit();
    bindMapInteractions();
    var lote = getLote();
    renderAgronomicContext(lote);
    var saved = lote && lote.data && lote.data.ndviSeguimiento;
    if (saved && saved.escena && saved.estadisticas) {
      lastResult = Object.assign({}, saved, { lote: lote, esCache: true });
      if (Array.isArray(saved.focos) && saved.focos.length) drawHotspots(saved.focos, lote);
      renderAnalysis(lastResult);
    }
  }

  // ── HERRAMIENTAS EXPORTADAS (prefijo sat*) ────────────
  window.satEmitirOTFocos = function () {
    if (!lastResult || !Array.isArray(lastResult.focos) || !lastResult.focos.length) return;
    if (typeof window.amOTAbrirModal !== 'function') return;
    var lote = lastResult.lote || getLote();
    var idxLbl = (lastResult.indice || indexActive || 'ndvi').toUpperCase();
    window.amOTAbrirModal({
      tipo: 'verificacion',
      loteNombre: (lote && lote.nombre) || 'Lote',
      cultivo: (lote && lote.data && lote.data.cultivo) || '',
      superficieHa: (lote && lote.data && (lote.data.ha || lote.data.superficie)) || '',
      focosGps: lastResult.focos,
      notas: 'Verificar ' + lastResult.focos.length + ' foco(s) satelitales (' + idxLbl + ') detectados en escena ' + shortDate(lastResult.escena && lastResult.escena.fecha)
    });
  };

  window.satVolarAFoco = function (idx) {
    var item = hotspotMarkers[idx];
    var map = getMap();
    if (!item || !map) return;
    map.setView([item.foco.lat, item.foco.lon], Math.max(map.getZoom(), 16), { animate: true });
    item.marker.openPopup();
  };

  window.satSetOpacidad = function (val) {
    var pct = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
    overlayOpacity = pct / 100;
    var lbl = document.getElementById('sat-opacity-val');
    if (lbl) lbl.textContent = pct + '%';
    if (ndviOverlay && typeof ndviOverlay.setOpacity === 'function') ndviOverlay.setOpacity(overlayOpacity);
  };

  window.satToggleMedir = function () {
    measureMode = !measureMode;
    var btn = document.getElementById('sat-btn-medir');
    var bar = document.getElementById('sat-medir-bar');
    if (btn) btn.classList.toggle('is-active', measureMode);
    if (bar) bar.style.display = measureMode ? 'flex' : 'none';
    if (!measureMode) window.satLimpiarMedicion();
    else redrawMeasurement();
  };

  window.satLimpiarMedicion = function () {
    measurePoints = [];
    redrawMeasurement();
  };

  window.satToggleFullscreen = function () {
    var shell = document.getElementById('mapa-sat-shell');
    var btn = document.getElementById('sat-btn-full');
    if (!shell) return;
    var isFull = shell.classList.toggle('is-fullscreen');
    if (btn) btn.textContent = isFull ? '✕' : '⛶';
    var map = getMap();
    if (map) setTimeout(function () { map.invalidateSize(); }, 180);
  };

  window.satToggleBitacoraPins = function () {
    var map = getMap();
    var btn = document.getElementById('sat-btn-bitpins');
    bitacoraPinsVisible = !bitacoraPinsVisible;
    if (btn) btn.classList.toggle('is-active', bitacoraPinsVisible);
    if (!map || typeof L === 'undefined') return;
    if (bitacoraLayer) { map.removeLayer(bitacoraLayer); bitacoraLayer = null; }
    if (!bitacoraPinsVisible) return;

    var lote = getLote();
    var entradas = (lote && lote.data && Array.isArray(lote.data.bitacora)) ? lote.data.bitacora : [];
    bitacoraLayer = L.layerGroup();
    var count = 0;
    entradas.forEach(function (e) {
      var lat = e && (e.lat || (e.extra && e.extra.lat));
      var lon = e && (e.lon || (e.extra && e.extra.lon));
      if (isFinite(Number(lat)) && isFinite(Number(lon))) {
        L.circleMarker([Number(lat), Number(lon)], {
          radius: 7, color: '#ffffff', weight: 2, fillColor: '#63B3ED', fillOpacity: 0.92
        }).bindPopup(
          '<div class="sat-popup"><div class="sat-pop-ttl">📌 Bitácora · ' + esc(e.fecha || '') + '</div><div class="sat-pop-row">' + esc(e.nota || e.tipo || '') + '</div></div>'
        ).addTo(bitacoraLayer);
        count++;
      }
    });
    bitacoraLayer.addTo(map);
    if (typeof window.amToast === 'function') {
      window.amToast(count > 0 ? '📌 ' + count + ' pin(es) de Bitácora visibles en el mapa' : 'Sin recorridas con GPS todavía — tocá cualquier punto del lote para anotar uno', 'info');
    }
  };

  window.satGuardarPinBitacora = function (lat, lon, detalle) {
    if (typeof window.amBitacoraAgregar !== 'function') return;
    window.amBitacoraAgregar({
      tipo: 'recorrida',
      nota: 'Pin Satelital: ' + (detalle || 'Punto marcado') + ' (GPS ' + Number(lat).toFixed(5) + ', ' + Number(lon).toFixed(5) + ')',
      extra: { lat: Number(lat), lon: Number(lon), origen: 'satelital' }
    });
    if (typeof window.amToast === 'function') window.amToast('📝 Punto satelital guardado en Bitácora', 'ok');
  };

  window.satRegistrarEscenaBitacora = function () {
    if (!lastResult || typeof window.amBitacoraAgregar !== 'function') return;
    var st = lastResult.estadisticas || {};
    var sc = lastResult.escena || {};
    var nota = 'Escena Sentinel-2 (' + shortDate(sc.fecha) + '): NDVI ' + fmt(st.mean, 2) +
      (num(st.ndmi) != null ? ' · NDMI ' + fmt(st.ndmi, 2) : '') +
      (num(st.ndre) != null ? ' · NDRE ' + fmt(st.ndre, 2) : '') +
      (num(st.cvPct) != null ? ' · CV ' + fmt(st.cvPct, 1) + '%' : '');
    window.amBitacoraAgregar({
      tipo: 'seguimiento',
      nota: nota,
      extra: { origen: 'satelital', escena: sc, estadisticas: st }
    });
    if (typeof window.amToast === 'function') window.amToast('📝 Escena satelital registrada en Bitácora', 'ok');
  };

  window.satExportarGeoJSON = function () {
    var lote = getLote();
    var gj = getGeoJSON(lote);
    if (!gj) {
      if (typeof window.amToast === 'function') window.amToast('Este lote no tiene polígono cargado para exportar', 'warn');
      return;
    }
    var out = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {
          nombre: (lote && lote.nombre) || 'Lote',
          superficie_ha: lotHa(lote),
          cultivo: (lote && lote.data && lote.data.cultivo) || '',
          exportadoPor: 'AgroMotor'
        },
        geometry: gj.geometry || gj
      }]
    };
    var blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/geo+json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'AgroMotor_' + String((lote && lote.nombre) || 'lote').replace(/[^a-z0-9]+/gi, '_') + '.geojson';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };

  window.satExportarCSV = function () {
    var hist = (lastResult && Array.isArray(lastResult.historial)) ? lastResult.historial : [];
    if (!hist.length) {
      if (typeof window.amToast === 'function') window.amToast('Actualizá Sentinel-2 primero para exportar el historial', 'warn');
      return;
    }
    var lote = getLote();
    var rows = ['fecha,indice,valor_medio,nubes_pct,cobertura_pct,satelite'];
    hist.forEach(function (h) {
      rows.push([h.fecha || '', (indexActive || 'ndvi').toUpperCase(), num(h.mean) != null ? num(h.mean).toFixed(4) : '', num(h.nubesPct) != null ? num(h.nubesPct).toFixed(1) : '', num(h.coberturaPct) != null ? num(h.coberturaPct).toFixed(0) : '', h.satelite || 'Sentinel-2'].join(','));
    });
    var blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'AgroMotor_Satelital_' + String((lote && lote.nombre) || 'lote').replace(/[^a-z0-9]+/gi, '_') + '.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };

  function _pointInRing(lon, lat, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      var intersect = ((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  window.satToggleGPS = function () {
    var btn = document.getElementById('sat-gps-btn');
    var st = document.getElementById('sat-gps-status');
    var map = getMap();
    if (_gpsWatchId != null) {
      try { navigator.geolocation.clearWatch(_gpsWatchId); } catch (_) {}
      _gpsWatchId = null;
      if (_gpsLayer && map) { try { map.removeLayer(_gpsLayer); } catch (_) {} _gpsLayer = null; }
      if (btn) { btn.textContent = '📍 Mi GPS'; btn.classList.remove('is-active'); }
      if (st) st.style.display = 'none';
      return;
    }
    if (!navigator.geolocation) {
      if (st) { st.style.display = 'block'; st.className = 'sat-gps-pill is-warn'; st.textContent = 'GPS no disponible en este navegador.'; }
      return;
    }
    if (btn) btn.textContent = '⏳ GPS...';
    _gpsWatchId = navigator.geolocation.watchPosition(function (pos) {
      var lat = pos.coords.latitude, lon = pos.coords.longitude, acc = Math.round(pos.coords.accuracy || 15);
      var m = getMap();
      if (m && typeof L !== 'undefined') {
        if (_gpsLayer) { try { m.removeLayer(_gpsLayer); } catch (_) {} }
        _gpsLayer = L.featureGroup([
          L.circle([lat, lon], { radius: Math.max(10, acc), color: '#63B3ED', fillColor: '#3B82F6', fillOpacity: 0.16, weight: 1.5 }),
          L.circleMarker([lat, lon], { radius: 7, color: '#ffffff', weight: 2.5, fillColor: '#3B82F6', fillOpacity: 1 }).bindTooltip('Tu ubicación GPS (±' + acc + 'm)')
        ]).addTo(m);
      }
      var lote = getLote();
      var gj = getGeoJSON(lote);
      var dentro = false;
      if (gj && gj.geometry && gj.geometry.type === 'Polygon' && gj.geometry.coordinates[0]) {
        dentro = _pointInRing(lon, lat, gj.geometry.coordinates[0]);
      }
      if (btn) { btn.textContent = '📍 GPS activo'; btn.classList.add('is-active'); }
      if (st) {
        st.style.display = 'block';
        st.className = 'sat-gps-pill ' + (dentro ? 'is-ok' : 'is-warn');
        st.innerHTML = dentro
          ? '✅ Dentro del perímetro de ' + esc((lote && lote.nombre) || 'este lote') + ' (±' + acc + ' m)'
          : '⚠️ Fuera del perímetro · GPS ' + lat.toFixed(5) + ', ' + lon.toFixed(5) + ' (±' + acc + ' m)';
      }
    }, function () {
      if (st) { st.style.display = 'block'; st.className = 'sat-gps-pill is-warn'; st.textContent = 'No se pudo obtener ubicación GPS (verificá permisos).'; }
      _gpsWatchId = null;
      if (btn) { btn.textContent = '📍 Mi GPS'; btn.classList.remove('is-active'); }
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 });
  };

  window.satCambiarIndice = function (indice) {
    indexActive = (indice === 'ndmi' || indice === 'ndre') ? indice : 'ndvi';
    renderLegend();
    renderAgronomicContext(getLote());
    analyze();
  };

  window.mapaSatelitalInit = init;
  window.mapaSatAnalizar = analyze;
  window.satGuardarEstadoCobertura = saveCoverState;
  window.satAbrirCargaContexto = openPlanting;
  window.satAbrirEditarLote = openLotEditor;
  window.satMostrarProducto = showProduct;
})();
