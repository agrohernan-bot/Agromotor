// ════════════════════════════════════════════════════════
// AGROMOTOR — siembra-variable.js
// Módulo de Siembra y Fertilización Variable
// Integrado en la arquitectura multi-archivo de AgroMotor
// ════════════════════════════════════════════════════════
(function () {
  'use strict';

  // ── Estado interno (no contamina el scope global) ───
  var svMap, svDrawnItems, svNdviLayer, svZonaLayer, svYieldLayer, svNdviChart;
  var svLoteGeoJSON = null, svEscenaActual = null;
  var svLastGridValues = null, svLastGridInfo = null, svLastElevValues = null;
  var svZonaData = null, svNumZonas = 3;
  var svPlanSemilla = null, svPlanFertilizantes = [];
  var svYieldPuntos = null, svCsvHeaders = [], svCsvRows = [];
  var svIniciado = false;
  var svLoteBloqueado = false;
  var svSubParcelaActiva = false;
  var _dibujarParcela = false;

  var ZONE_COLORS = ['#1a6b3c', '#f59e0b', '#e05a3a', '#7c3aed'];
  var ZONE_NAMES  = ['Ambiente A', 'Ambiente B', 'Ambiente C', 'Ambiente D'];

  // Helper: getElementById con prefijo sv-
  function el(id) { return document.getElementById('sv-' + id); }

  function _cerrarRing(coords) {
    if (!Array.isArray(coords) || coords.length < 3) return null;
    var ring = coords.map(function (c) {
      if (Array.isArray(c)) return [Number(c[0]), Number(c[1])];
      return [Number(c.lng != null ? c.lng : c.lon), Number(c.lat)];
    }).filter(function (c) {
      return isFinite(c[0]) && isFinite(c[1]);
    });
    if (ring.length < 3) return null;
    var first = ring[0], last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
    return ring;
  }

  function _normalizarFeaturePoligono(raw) {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (_) { return null; }
    }
    if (raw.type === 'FeatureCollection' && raw.features && raw.features.length) raw = raw.features[0];
    if (raw.type === 'Feature' && raw.geometry) raw = raw.geometry;
    if (raw.type === 'Polygon' && Array.isArray(raw.coordinates)) {
      var ring = _cerrarRing(raw.coordinates[0]);
      return ring ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } : null;
    }
    if (raw.type === 'MultiPolygon' && Array.isArray(raw.coordinates)) {
      return { type: 'Feature', properties: {}, geometry: raw };
    }
    if (Array.isArray(raw)) {
      var ringArr = _cerrarRing(raw);
      return ringArr ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ringArr] } } : null;
    }
    return null;
  }

  function _geoJSONDesdeData(d) {
    if (!d) return null;
    return _normalizarFeaturePoligono(d.geojson) || _normalizarFeaturePoligono(d.polygon);
  }

  function _loteTienePoligono(lote) {
    return !!(lote && lote.data && _geoJSONDesdeData(lote.data));
  }

  // ── GEOFENCE ────────────────────────────────────────
  function _parsLoteCoord() {
    // Preferir lote.data (nueva UX) → fallback a #s-coord (dashboard clásico)
    var lote = _loteActivo();
    if (lote && lote.data) {
      var d = lote.data;
      // Desde centroide del polígono guardado
      var geoNorm = _geoJSONDesdeData(d);
      if (geoNorm && geoNorm.geometry && geoNorm.geometry.type === 'Polygon') {
        var ring = geoNorm.geometry.coordinates[0] || [];
        if (ring.length > 0) {
          var sLat = 0, sLon = 0;
          ring.forEach(function(c) { sLat += c[1]; sLon += c[0]; });
          return { lat: sLat / ring.length, lon: sLon / ring.length };
        }
      }
      if (Array.isArray(d.polygon) && d.polygon.length > 0) {
        var sLat = 0, sLon = 0;
        d.polygon.forEach(function(p) { sLat += parseFloat(p.lat); sLon += parseFloat(p.lng); });
        return { lat: sLat / d.polygon.length, lon: sLon / d.polygon.length };
      }
      if (d.coord) {
        var p = d.coord.split(',');
        if (p.length >= 2) {
          var lat = parseFloat(p[0].trim()), lon = parseFloat(p[1].trim());
          if (!isNaN(lat) && !isNaN(lon)) return { lat: lat, lon: lon };
        }
      }
    }
    // Fallback: input clásico del dashboard
    var raw = (document.getElementById('s-coord') || {}).value || '';
    if (!raw.trim()) return null;
    var p = raw.split(',');
    if (p.length < 2) return null;
    var lat = parseFloat(p[0].trim()), lon = parseFloat(p[1].trim());
    return (isNaN(lat) || isNaN(lon)) ? null : { lat: lat, lon: lon };
  }

  function _dentroGeofence(latlng) {
    if (typeof turf === 'undefined') return false;
    var geo = _geoJSONLoteActivo();
    if (!geo) return false;
    return turf.booleanPointInPolygon(turf.point([latlng.lng, latlng.lat]), geo, { ignoreBoundary: false });
  }

  function _mostrarErrorGeoFence() {
    var hint = el('draw-hint');
    hint.style.display = 'block';
    hint.style.color = '#e05a3a';
    hint.innerHTML = 'La parcela debe quedar dentro del polígono del lote activo.';
    setTimeout(function () {
      hint.style.color = '';
      hint.innerHTML = '<strong>Clic</strong> para agregar vértices · <strong>Doble clic</strong> para confirmar · <strong>Esc</strong> para cancelar';
    }, 3000);
  }

  function _mostrarOverlayLote() {
    var overlay = el('lote-overlay');
    if (overlay) overlay.style.display = 'flex';
    var btnUsar = el('btn-usar-lote');
    var btnParcela = el('btn-parcela');
    if (btnUsar) btnUsar.style.display = 'none';
    if (btnParcela) btnParcela.style.display = 'none';
    // Deshabilitar importar GeoJSON
    var fileBtn = document.querySelector('#mod-siembra-variable input[type="file"]');
    if (fileBtn) fileBtn.disabled = true;
    var analizar = el('btn-analizar');
    if (analizar) analizar.disabled = true;
  }

  function _ocultarOverlayLote() {
    var overlay = el('lote-overlay');
    if (overlay) overlay.style.display = 'none';
    var fileBtn = document.querySelector('#mod-siembra-variable input[type="file"]');
    if (fileBtn) fileBtn.disabled = false;
  }

  function _loteActivo() {
    if (typeof window.amGetLoteActivo === 'function') {
      var lote = window.amGetLoteActivo();
      if (lote && _loteTienePoligono(lote)) return lote;
    }
    var lotes = window.AM_LOTES || [];
    var activo = lotes.find(function (l) { return String(l.id) === String(window.AM_LOTE_ACTIVO); }) || null;
    return activo || lotes.find(_loteTienePoligono) || null;
  }

  function _geoJSONLoteActivo() {
    var lote = _loteActivo();
    return lote && lote.data ? _geoJSONDesdeData(lote.data) : null;
  }

  function _featurePoligonoDesdeCoordsLatLng(coords) {
    var ring = coords.map(function (c) { return [c[1], c[0]]; });
    if (ring.length && (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])) {
      ring.push(ring[0]);
    }
    return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
  }

  function _featurePoligonoDesdeLatLngs(latlngs) {
    return _featurePoligonoDesdeCoordsLatLng(latlngs.map(function (p) { return [p.lat, p.lng]; }));
  }

  function _poligonoDentroLoteExacto(feature) {
    var loteGeo = _geoJSONLoteActivo();
    if (!loteGeo || !feature || !feature.geometry || typeof turf === 'undefined') return false;
    try {
      if (typeof turf.booleanWithin === 'function' || typeof turf.booleanContains === 'function') {
        var within = typeof turf.booleanWithin === 'function' ? turf.booleanWithin(feature, loteGeo) : false;
        var contains = typeof turf.booleanContains === 'function' ? turf.booleanContains(loteGeo, feature) : false;
        return within || contains;
      }
      var ring = feature.geometry.type === 'Polygon'
        ? feature.geometry.coordinates[0]
        : (feature.geometry.coordinates[0] && feature.geometry.coordinates[0][0]);
      if (!ring || ring.length < 4) return false;
      for (var i = 0; i < ring.length; i++) {
        if (!turf.booleanPointInPolygon(turf.point(ring[i]), loteGeo, { ignoreBoundary: false })) return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function _aplicarLoteActivo() {
    if (!svMap || typeof L === 'undefined') return false;
    var geo = _geoJSONLoteActivo();
    if (!geo) {
      svLoteBloqueado = false;
      _actualizarBloqueoLote(false);
      _mostrarOverlayLote();
      if (svLoteGeoJSON) limpiarLote();
      return false;
    }
    var layer = L.geoJSON(geo, {
      style: { color: '#1b5e35', weight: 3, fillColor: '#1b5e35', fillOpacity: .10 }
    });
    svSubParcelaActiva = false;
    setLote(layer);
    svLoteBloqueado = true;
    _actualizarBloqueoLote(true);
    svRenderBannerMapaRindeLote();
    return true;
  }

  function _actualizarBloqueoLote(bloqueado) {
    var btnUsar = el('btn-usar-lote');
    var btnParcela = el('btn-parcela');
    var limpiar = document.querySelector('#mod-siembra-variable .sv-btn-danger');
    var fileBtn = document.querySelector('#mod-siembra-variable input[type="file"]');
    var empty = el('lote-empty');
    if (btnUsar) btnUsar.style.display = bloqueado ? 'block' : 'none';
    if (btnParcela) {
      btnParcela.style.display = bloqueado ? 'block' : 'none';
      btnParcela.disabled = !bloqueado;
      if (!_d) btnParcela.textContent = '✏️ Dibujar parcela dentro del lote';
    }
    if (limpiar) limpiar.disabled = !bloqueado || (bloqueado && !svSubParcelaActiva);
    if (fileBtn) fileBtn.disabled = !bloqueado;
    if (bloqueado) _ocultarOverlayLote();
    else _mostrarOverlayLote();
    if (empty && bloqueado) empty.innerHTML = svSubParcelaActiva
      ? 'Parcela personalizada dentro del lote activo.'
      : 'Perímetro del lote activo aplicado.';
  }

  // ── INIT (llamado desde nav.js al activar el módulo) ─
  window.svInit = function () {
    var loteCoord = _parsLoteCoord();
    var loteGeo = _geoJSONLoteActivo();

    if (svIniciado) {
      // Esperar a que el mapa tenga sus dimensiones reales antes de fitBounds
      setTimeout(function () {
        if (svMap) svMap.invalidateSize();
        if (!loteGeo) { _actualizarBloqueoLote(false); }
        else { _ocultarOverlayLote(); if (svMap && loteCoord) svMap.setView([loteCoord.lat, loteCoord.lon], 14); setTimeout(function () { _aplicarLoteActivo(); }, 60); }
      }, 120);
      return;
    }
    svIniciado = true;

    // Bloquear si no hay lote activo delimitado con poligono.
    if (!loteGeo) { _actualizarBloqueoLote(false); }

    // La fuente satelital se consulta a través del backend compartido.
    if (el('api-status')) {
      el('api-status').innerHTML = '<span class="sv-dot" style="background:#9ca3af"></span> Esperando análisis del lote';
    }

    // Centrar mapa en lote activo (o fallback a pampa húmeda)
    var initLat = loteCoord ? loteCoord.lat : -33.45;
    var initLon = loteCoord ? loteCoord.lon : -62.9;
    var initZoom = loteCoord ? 14 : 13;
    svMap = L.map('sv-map', { zoomControl: true }).setView([initLat, initLon], initZoom);
    var sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: '© Esri', maxZoom: 19 });
    var osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      { attribution: '© OSM', maxZoom: 19 });
    sat.addTo(svMap);
    L.control.layers({ 'Satélite': sat, 'Callejero': osm }).addTo(svMap);
    svDrawnItems = new L.FeatureGroup().addTo(svMap);
    // Esperar render inicial del mapa antes de fitBounds
    setTimeout(function () { _aplicarLoteActivo(); }, 200);
  };

  // ── DIBUJO NATIVO ──────────────────────────────────
  var _d = false, _pts = [], _mks = [], _pl = null, _pv = null;

  function dibujarParcela() {
    if (!svLoteBloqueado) return;
    _iniciarDibujo(true);
  }

  function _iniciarDibujo(esParcela) {
    if (_d) { cancelarDibujo(); return; }
    _dibujarParcela = !!esParcela;
    _d = true; _pts = [];
    svMap.getContainer().style.cursor = 'crosshair';
    svMap.doubleClickZoom.disable();
    svMap.on('click', _ck); svMap.on('dblclick', _dk); svMap.on('mousemove', _mv);
    document.addEventListener('keydown', _es);
    el('draw-hint').style.display = 'block';
    var btn = el('btn-parcela');
    if (btn) {
      btn.textContent = 'Cancelar dibujo';
      btn.style.background = '#92400e';
    }
  }
  function _ck(e) {
    if (!_dentroGeofence(e.latlng)) { _mostrarErrorGeoFence(); return; }
    _pts.push(e.latlng);
    _mks.push(L.circleMarker(e.latlng, { radius: 5, fillColor: '#1b5e35', fillOpacity: 1, color: '#fff', weight: 2 }).addTo(svMap));
    if (_pl) svMap.removeLayer(_pl);
    if (_pts.length > 1) _pl = L.polyline(_pts, { color: '#1b5e35', weight: 2, dashArray: '6 4' }).addTo(svMap);
  }
  function _mv(e) {
    if (!_d || !_pts.length) return;
    if (_pv) svMap.removeLayer(_pv);
    _pv = L.polyline(_pts.concat([e.latlng]), { color: '#1b5e35', weight: 1.5, opacity: .5, dashArray: '4 4' }).addTo(svMap);
  }
  function _dk() {
    if (_pts.length > 0) _pts.pop();
    if (_mks.length > 0) { svMap.removeLayer(_mks.pop()); }
    if (_pts.length < 3) { cancelarDibujo(); return; }
    var feature = _featurePoligonoDesdeLatLngs(_pts);
    if (_dibujarParcela && !_poligonoDentroLoteExacto(feature)) {
      _mostrarErrorGeoFence();
      return;
    }
    var layer = L.polygon(_pts, { color: '#1b5e35', weight: 2, fillColor: '#1b5e35', fillOpacity: .08 });
    if (_dibujarParcela) svSubParcelaActiva = true;
    _reset(); setLote(layer);
    _actualizarBloqueoLote(svLoteBloqueado);
  }
  function _es(e) { if (e.key === 'Escape') cancelarDibujo(); }
  function _reset() {
    _d = false; svMap.getContainer().style.cursor = '';
    svMap.doubleClickZoom.enable();
    svMap.off('click', _ck); svMap.off('dblclick', _dk); svMap.off('mousemove', _mv);
    document.removeEventListener('keydown', _es);
    _mks.forEach(function (m) { svMap.removeLayer(m); }); _mks = []; _pts = [];
    if (_pl) { svMap.removeLayer(_pl); _pl = null; }
    if (_pv) { svMap.removeLayer(_pv); _pv = null; }
    _dibujarParcela = false;
  }
  function cancelarDibujo() {
    _reset();
    el('draw-hint').style.display = 'none';
    var btn = el('btn-parcela');
    if (btn) {
      btn.textContent = '✏️ Dibujar parcela dentro del lote';
      btn.style.background = '';
    }
  }

  // ── LOTE ───────────────────────────────────────────
  function setLote(layer) {
    cancelarDibujo();
    svDrawnItems.clearLayers(); svDrawnItems.addLayer(layer);
    svLoteGeoJSON = _normalizarFeaturePoligono(layer.toGeoJSON()) || layer.toGeoJSON();
    var ha = (turf.area(svLoteGeoJSON) / 10000).toFixed(1);
    var line = turf.polygonToLine(svLoteGeoJSON);
    var peri = (turf.length(line, { units: 'kilometers' }) * 1000).toFixed(0);
    var c = turf.centroid(svLoteGeoJSON).geometry.coordinates;
    el('lote-empty').style.display = 'none';
    el('lote-info').style.display = 'flex';
    el('l-area').textContent = ha + ' ha';
    el('l-peri').textContent = peri + ' m';
    el('l-cent').textContent = c[1].toFixed(4) + '°, ' + c[0].toFixed(4) + '°';
    el('btn-analizar').disabled = false;
    svMap.fitBounds(layer.getBounds().pad(0.04));
  }
  function limpiarLote() {
    if (svSubParcelaActiva && svLoteBloqueado) {
      svSubParcelaActiva = false;
      _aplicarLoteActivo();
      return;
    }
    if (svLoteBloqueado) return;
    svDrawnItems.clearLayers(); svLoteGeoJSON = null;
    [svNdviLayer, svZonaLayer, svYieldLayer].forEach(function (l) { if (l) svMap.removeLayer(l); });
    svNdviLayer = svZonaLayer = svYieldLayer = null;
    ['lote-info', 'ndvi-result', 'zona-result', 'chart-panel', 'legend', 'panel-prescripcion', 'panel-exportar'].forEach(function (id) {
      var e = el(id); if (e) e.style.display = 'none';
      if (id === 'legend' && e) e.classList.remove('show');
    });
    el('lote-empty').style.display = 'block';
    el('btn-analizar').disabled = true;
    el('btn-zonificar').disabled = true;
    svLastGridValues = svLastGridInfo = svLastElevValues = null;
    if (svNdviChart) { svNdviChart.destroy(); svNdviChart = null; }
  }

  function usarLoteCompleto() {
    svSubParcelaActiva = false;
    _aplicarLoteActivo();
  }

  function importarGeoJSON(ev) {
    var file = ev.target.files[0]; if (!file) return;
    var r = new FileReader();
    r.onload = function (e) {
      try {
        var data = JSON.parse(e.target.result);
        var feat = data.type === 'FeatureCollection' ? data.features[0] : data.type === 'Feature' ? data : { type: 'Feature', geometry: data, properties: {} };
        if (!feat) { alert('GeoJSON sin polígono'); return; }
        var coords = feat.geometry.type === 'Polygon'
          ? feat.geometry.coordinates[0].map(function (c) { return [c[1], c[0]]; })
          : feat.geometry.coordinates[0][0].map(function (c) { return [c[1], c[0]]; });
        // La subparcela importada debe quedar contenida por el lote activo.
        var importFeature = _featurePoligonoDesdeCoordsLatLng(coords);
        var loteGeo = _geoJSONLoteActivo();
        if (!loteGeo) {
          alert('Primero crea y selecciona un lote delimitado desde Mis Lotes.');
          ev.target.value = '';
          return;
        }
        if (loteGeo && !_poligonoDentroLoteExacto(importFeature)) {
          alert('El GeoJSON importado debe quedar dentro del poligono del lote activo.');
          ev.target.value = '';
          return;
        }
        if (loteGeo) svSubParcelaActiva = true;
        setLote(L.polygon(coords, { color: '#1b5e35', weight: 2, fillOpacity: .08 }));
        _actualizarBloqueoLote(svLoteBloqueado);
      } catch (err) { alert('Error: ' + err.message); }
    };
    r.readAsText(file);
  }

  // ── API AGROMONITORING ────────────────────────────
  function conectarAPI() {
    // Compatibilidad con enlaces antiguos: las credenciales se gestionan
    // exclusivamente en el servidor y nunca se solicitan al usuario.
    var st = el('api-status');
    if (st) st.innerHTML = '<span class="sv-dot sv-dot-ok"></span> Fuente satelital administrada por AgroMotor';
  }

  // ── CSV RENDIMIENTOS ──────────────────────────────
  function importarCSV(ev) {
    var file = ev.target.files[0]; if (!file) return;
    var r = new FileReader();
    r.onload = function (e) {
      var lines = e.target.result.split('\n').filter(function (l) { return l.trim(); });
      if (lines.length < 2) { alert('CSV vacío'); return; }
      var sep = lines[0].indexOf(';') > -1 ? ';' : ',';
      svCsvHeaders = lines[0].split(sep).map(function (h) { return h.trim().replace(/"/g, ''); });
      svCsvRows = lines.slice(1).map(function (l) {
        return l.split(sep).map(function (v) { return v.trim().replace(/"/g, ''); });
      }).filter(function (r) { return r.length === svCsvHeaders.length; });
      poblarSelectoresCSV();
    };
    r.readAsText(file);
  }
  function poblarSelectoresCSV() {
    var opts = svCsvHeaders.map(function (h, i) { return '<option value="' + i + '">' + h + '</option>'; }).join('');
    ['col-lat', 'col-lng', 'col-rend'].forEach(function (id) { el(id).innerHTML = opts; });
    var auto = { 'col-lat': ['lat', 'latitud', 'latitude', 'y'], 'col-lng': ['lon', 'lng', 'longitude', 'longitud', 'x'], 'col-rend': ['yield', 'rend', 'dry', 'tn', 'ton', 'kg', 'bu'] };
    Object.keys(auto).forEach(function (sid) {
      auto[sid].forEach(function (kw) {
        for (var i = 0; i < svCsvHeaders.length; i++) {
          if (svCsvHeaders[i].toLowerCase().indexOf(kw) > -1) { el(sid).value = i; return; }
        }
      });
    });
    el('csv-ok').style.display = 'block';
    el('csv-ok').innerHTML = '<span class="sv-csv-tag">📊 ' + svCsvRows.length.toLocaleString('es') + ' filas cargadas</span>';
    el('csv-cols').style.display = 'flex';
  }
  function confirmarCSV() {
    var iLat = +el('col-lat').value, iLng = +el('col-lng').value, iR = +el('col-rend').value;
    var pts = []; var err = 0;
    svCsvRows.forEach(function (row) {
      var la = parseFloat(row[iLat]), lo = parseFloat(row[iLng]), v = parseFloat(row[iR]);
      if (!isNaN(la) && !isNaN(lo) && !isNaN(v)) pts.push({ lat: la, lng: lo, val: v }); else err++;
    });
    if (!pts.length) { alert('Sin filas válidas'); return; }
    svYieldPuntos = pts;
    el('csv-cols').style.display = 'none';
    el('yield-status').style.display = 'block';
    el('yield-status').innerHTML = '✓ ' + pts.length.toLocaleString('es') + ' puntos de rendimiento cargados' + (err ? ' (' + err + ' omitidas)' : '');
    mostrarYieldMapa(pts);
  }
  function mostrarYieldMapa(pts) {
    if (svYieldLayer) svMap.removeLayer(svYieldLayer);
    var vals = pts.map(function (p) { return p.val; });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    svYieldLayer = L.featureGroup();
    pts.forEach(function (p) {
      var t = (p.val - mn) / (mx - mn || 1);
      L.circleMarker([p.lat, p.lng], { radius: 3, fillColor: t > .66 ? '#1a9641' : t > .33 ? '#fee08b' : '#d73027', fillOpacity: .7, color: 'transparent', weight: 0 })
       .bindTooltip('Rend: ' + p.val.toFixed(1), { sticky: true }).addTo(svYieldLayer);
    });
    svYieldLayer.addTo(svMap);
  }

  // ── MAPA DE RENDIMIENTO HEREDADO DEL CIERRE DE CAMPAÑA ──
  function svBuildZonasDesdeMapaRinde(lote, geo, k, opts) {
    var lt = lote || _loteActivo();
    var amb = lt && lt.data && lt.data.ambientesRinde;
    if (!amb || !Array.isArray(amb.muestra) || !amb.muestra.length) {
      return { ok: false, error: 'El lote no tiene muestras espaciales de mapa de rendimiento' };
    }
    var pts = amb.muestra.map(function (p) {
      return { lat: Number(p.lat), lng: Number(p.lon != null ? p.lon : p.lng), val: Number(p.rinde) };
    }).filter(function (p) {
      return isFinite(p.lat) && isFinite(p.lng) && isFinite(p.val) && p.val > 0;
    });
    if (pts.length < 3) {
      return { ok: false, error: 'El mapa de rendimiento no tiene suficientes puntos GPS válidos (mínimo 3)' };
    }
    var gridInfo = (opts && opts.gridInfo) || (geo ? buildGrid(geo) : null);
    if (!gridInfo || !Array.isArray(gridInfo.points) || !gridInfo.points.length) {
      return { ok: false, error: 'No se pudo construir la grilla espacial del lote' };
    }
    var numZonas = Math.max(2, Math.min(4, Number(k) || 3));
    var gridValues = gridInfo.points.map(function (p) { return idw(p[0], p[1], pts, 2); });
    var composite = normalize(gridValues);
    var result = kmeans1D(composite, numZonas);
    var passes = (opts && opts.passes != null) ? Number(opts.passes) : (el('smoothing') ? (+el('smoothing').value || 0) : 2);
    var smoothed = passes > 0 ? majorityFilter(result.assignments, gridInfo, passes) : result.assignments;
    return {
      ok: true,
      amb: amb,
      pts: pts,
      zonaData: {
        assignments: smoothed,
        centroids: result.centroids,
        k: numZonas,
        gridInfo: gridInfo,
        gridValues: gridValues,
        composite: composite,
        fuente: 'mapa-rendimiento',
        unidad: 't/ha',
        cultivoOrigen: amb.cultivoOrigen || ''
      }
    };
  }

  function svRenderBannerMapaRindeLote() {
    var box = el('lote-rinde-banner');
    if (!box) return;
    var lote = _loteActivo();
    var amb = lote && lote.data && lote.data.ambientesRinde;
    if (!amb || !amb.zonas) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }
    var ptsGps = Array.isArray(amb.muestra) ? amb.muestra.filter(function (p) {
      return isFinite(Number(p.lat)) && isFinite(Number(p.lon != null ? p.lon : p.lng)) && isFinite(Number(p.rinde));
    }) : [];
    var esc = function (s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); };
    var zA = amb.zonas.alta || {}, zM = amb.zonas.media || {}, zB = amb.zonas.baja || {};
    var html = '<div style="background:rgba(27,94,53,.09);border:1px solid rgba(27,94,53,.28);border-left:3px solid #1b5e35;border-radius:8px;padding:.55rem .65rem;font-size:.74rem;line-height:1.45;color:#1f2937">';
    html += '<div style="font-weight:700;color:#1b5e35;margin-bottom:2px">🗺️ Mapa de rinde guardado · ' + esc(amb.cultivoOrigen || 'Cosecha') + '</div>';
    html += '<div style="color:#4b5563;font-size:.7rem;margin-bottom:5px">Prom. <strong>' + (amb.promedioTha || 0) + ' t/ha</strong> · CV <strong>' + (amb.cvPct || 0) + '%</strong><br>' +
      'Alta ' + (zA.rindeTha || 0) + ' t (' + (zA.pctSup || 0) + '%) · Media ' + (zM.rindeTha || 0) + ' t · Baja ' + (zB.rindeTha || 0) + ' t</div>';
    if (ptsGps.length >= 3) {
      html += '<button type="button" class="sv-btn sv-btn-primary sv-btn-full" onclick="svCargarDesdeMapaRinde()">⚡ Ambientar desde Mapa de Rinde (' + ptsGps.length + ' pts GPS)</button>';
    } else {
      html += '<div style="font-size:.69rem;color:#92400e">Sin coordenadas GPS en el archivo guardado. Subí un CSV georreferenciado o usá Sentinel-2 NDVI.</div>';
    }
    html += '</div>';
    box.innerHTML = html;
    box.style.display = 'block';
  }

  function svCargarDesdeMapaRinde() {
    if (!svLoteGeoJSON) { alert('Seleccioná un lote delimitado para generar los ambientes.'); return; }
    var lote = _loteActivo();
    var res = svBuildZonasDesdeMapaRinde(lote, svLoteGeoJSON, svNumZonas || 3);
    if (!res.ok) { alert(res.error || 'No se pudo ambientar desde el mapa de rendimiento'); return; }
    svYieldPuntos = res.pts;
    svZonaData = res.zonaData;
    svEscenaActual = {
      proveedor: 'Mapa de rendimiento (' + (res.amb.cultivoOrigen || 'Cosecha') + ')',
      escena: { fecha: res.amb.fechaCosecha || res.amb.generadoAt || '', satelite: 'Monitor de cosecha' }
    };
    if (svNdviLayer) { svMap.removeLayer(svNdviLayer); svNdviLayer = null; }
    if (svZonaLayer) { svMap.removeLayer(svZonaLayer); svZonaLayer = null; }
    mostrarYieldMapa(res.pts);
    svZonaLayer = dibujarZonas(svZonaData);
    svZonaLayer.addTo(svMap);
    actualizarLeyendaZonas(svZonaData.k, svZonaData.centroids, svZonaData);
    statsZonas(svZonaData);
    if (el('yield-status')) {
      el('yield-status').style.display = 'block';
      el('yield-status').innerHTML = '✓ Ambientado desde mapa de rendimiento (' + res.pts.length + ' puntos GPS · ' + (res.amb.cultivoOrigen || 'Cosecha') + ')';
    }
    if (el('api-status')) {
      el('api-status').innerHTML = '<span class="sv-dot sv-dot-ok"></span> Mapa de rendimiento · ' + (res.amb.cultivoOrigen || 'Cosecha') + ' · CV ' + (res.amb.cvPct || 0) + '%';
    }
    if (el('panel-prescripcion')) el('panel-prescripcion').style.display = 'block';
    if (el('panel-exportar')) el('panel-exportar').style.display = 'block';
    renderPrescrip(svZonaData);
    try {
      if (lote) {
        lote.data = lote.data || {};
        lote.data.siembraVariableResumen = {
          ts: new Date().toISOString(),
          zonas: svZonaData.k,
          useElev: false,
          fuente: 'mapa-rendimiento',
          escenaFecha: res.amb.fechaCosecha || '',
          proveedor: 'Mapa de rendimiento (' + (res.amb.cultivoOrigen || 'Cosecha') + ')'
        };
        if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      }
    } catch (_) {}
    if (typeof window.amToast === 'function') {
      window.amToast('🗺️ Ambientes generados desde el mapa de rendimiento (' + svZonaData.k + ' zonas)', 'ok');
    }
    setTimeout(function () { if (el('panel-prescripcion')) el('panel-prescripcion').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 180);
  }

  // ── IDW ───────────────────────────────────────────
  function idw(lng, lat, pts, p) {
    p = p || 2; var ws = 0, tw = 0;
    var near = pts.slice().sort(function (a, b) { return dist2(a, lng, lat) - dist2(b, lng, lat); }).slice(0, 12);
    near.forEach(function (pt) {
      var d = dist2(pt, lng, lat);
      if (d < 1e-8) { ws = pt.val; tw = 1; return; }
      var w = 1 / Math.pow(d, p); ws += w * pt.val; tw += w;
    });
    return tw > 0 ? ws / tw : 0;
  }
  function dist2(pt, lng, lat) { return Math.sqrt(Math.pow(pt.lng - lng, 2) + Math.pow(pt.lat - lat, 2)); }

  // ── ELEVACIÓN SRTM ────────────────────────────────
  function toggleElevUI() {
    var on = el('use-elev').checked;
    el('elev-config').style.display = on ? 'flex' : 'none';
  }
  function syncWeights() {
    var nv = +el('w-ndvi').value;
    el('w-ndvi-v').textContent = nv + '%';
    el('w-elev-v').textContent = (100 - nv) + '%';
    el('w-elev').value = 100 - nv;
  }
  function syncWeights2() {
    var ev = +el('w-elev').value;
    el('w-elev-v').textContent = ev + '%';
    el('w-ndvi-v').textContent = (100 - ev) + '%';
    el('w-ndvi').value = 100 - ev;
  }
  async function fetchElevaciones(pts) {
    var elev = new Array(pts.length).fill(null), batch = 100;
    for (var i = 0; i < pts.length; i += batch) {
      var slice = pts.slice(i, i + batch);
      var locs = slice.map(function (p) { return p[1] + ',' + p[0]; }).join('|');
      try {
        var res = await fetch('https://api.opentopodata.org/v1/srtm30m?locations=' + locs);
        var data = await res.json();
        if (data.results) data.results.forEach(function (r, j) { elev[i + j] = r.elevation; });
      } catch (e) {}
      if (i + batch < pts.length) await new Promise(function (rs) { setTimeout(rs, 350); });
    }
    return elev;
  }

  // ── ANÁLISIS NDVI ─────────────────────────────────
  async function analizarNDVI() {
    if (!svLoteGeoJSON) return;
    var btn = el('btn-analizar');
    btn.disabled = true; btn.textContent = '⏳ Buscando escena real...';
    if (svNdviLayer) { svMap.removeLayer(svNdviLayer); svNdviLayer = null; }
    if (svZonaLayer) { svMap.removeLayer(svZonaLayer); svZonaLayer = null; }
    var useElev = !!(el('use-elev') && el('use-elev').checked);
    var gridInfo = buildGrid(svLoteGeoJSON);
    var historial, gridValues, fuente, payload;
    el('btn-zonificar').disabled = true;
    el('panel-prescripcion').style.display = 'none';
    el('panel-exportar').style.display = 'none';
    svZonaData = null;
    if (el('api-status')) el('api-status').innerHTML = '<span class="sv-dot" style="background:#9ca3af"></span> Consultando Sentinel-2 L2A...';

    try {
      var response = await fetch((typeof AM_CONFIG !== 'undefined' && AM_CONFIG.ndviProxy) || '/api/ndvi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geojson: svLoteGeoJSON, includeSpatial: true })
      });
      payload = await response.json().catch(function () { return { ok: false }; });
      if (!response.ok || !payload.ok || !Array.isArray(payload.muestras) || payload.muestras.length < 12) {
        throw new Error(payload.error || payload.mensaje || 'No hay una escena espacial con calidad suficiente');
      }
      var muestras = payload.muestras.map(function (p) {
        return { lng: Number(p.lon), lat: Number(p.lat), val: Number(p.ndvi) };
      }).filter(function (p) {
        return isFinite(p.lng) && isFinite(p.lat) && isFinite(p.val);
      });
      if (muestras.length < 12) throw new Error('La escena no contiene suficientes píxeles válidos');
      gridValues = gridInfo.points.map(function (p) { return idw(p[0], p[1], muestras, 2); });
      historial = (payload.historial || []).map(function (h) {
        return { fecha: h.fecha, valor: Number(h.mean) };
      }).filter(function (h) { return h.fecha && isFinite(h.valor); });
      fuente = (payload.proveedor || 'Proveedor satelital') + ' · ' +
        ((payload.escena && payload.escena.satelite) || 'Sentinel-2 L2A');
      svEscenaActual = payload;
    } catch (e) {
      svLastGridValues = svLastGridInfo = svLastElevValues = null;
      svEscenaActual = null;
      el('ndvi-result').style.display = 'flex';
      el('r-avg').textContent = '—';
      el('r-max').textContent = '—';
      el('r-min').textContent = '—';
      el('r-cv').textContent = 'No calculable';
      el('r-src').textContent = 'Sin escena real apta';
      if (el('api-status')) {
        el('api-status').innerHTML = '<span class="sv-dot sv-dot-err"></span> ' + (e.message || 'NDVI no disponible');
      }
      if (el('demo-badge')) {
        el('demo-badge').style.display = 'block';
        el('demo-badge').textContent = 'SIN ESCENA REAL · PRESCRIPCIÓN BLOQUEADA';
      }
      btn.disabled = false;
      btn.textContent = '🔄 Reintentar escena real';
      return;
    }

    svLastElevValues = null;
    if (useElev) {
      btn.textContent = '⛰ Obteniendo SRTM...';
      var elevs = await fetchElevaciones(gridInfo.points);
      if (elevs.some(function (v) { return v !== null; })) svLastElevValues = elevs;
    }

    svLastGridValues = gridValues; svLastGridInfo = gridInfo;
    svNdviLayer = dibujarGrillaNDVI(gridInfo, gridValues);
    svNdviLayer.addTo(svMap);
    actualizarLeyendaNDVI();

    var sum = 0, mx = -Infinity, mn = Infinity;
    gridValues.forEach(function (v) { sum += v; if (v > mx) mx = v; if (v < mn) mn = v; });
    var avg = sum / gridValues.length;
    var std = Math.sqrt(gridValues.reduce(function (s, v) { return s + (v - avg) * (v - avg); }, 0) / gridValues.length);
    var cv = (std / avg * 100).toFixed(1);

    el('r-avg').textContent = avg.toFixed(3);
    el('r-avg').className = 'sv-sval ' + (avg > .65 ? 'sv-ndvi-hi' : avg > .45 ? 'sv-ndvi-md' : 'sv-ndvi-lo');
    el('r-max').textContent = mx.toFixed(3);
    el('r-min').textContent = mn.toFixed(3);
    el('r-cv').textContent = cv + '% · ' + (cv > 15 ? '⚠ alta' : '✓ normal');
    el('r-src').textContent = fuente + (svLastElevValues ? ' + SRTM' : '');
    if (el('api-status')) {
      var scene = payload.escena || {};
      var fecha = scene.fecha ? new Date(scene.fecha).toLocaleDateString('es-AR') : 'sin fecha';
      var cobertura = isFinite(Number(scene.coberturaPct)) ? ' · cobertura ' + Number(scene.coberturaPct).toFixed(0) + '%' : '';
      var nubes = isFinite(Number(scene.nubesPct)) ? ' · nubes ' + Number(scene.nubesPct).toFixed(1) + '%' : '';
      el('api-status').innerHTML = '<span class="sv-dot sv-dot-ok"></span> ' + fuente + ' · ' + fecha + cobertura + nubes;
    }
    if (el('demo-badge')) el('demo-badge').style.display = 'none';
    if (el('chart-tag')) el('chart-tag').textContent = 'OBSERVADO · ' + ((payload.escena && payload.escena.calidad) || 'calidad verificada');
    el('ndvi-result').style.display = 'flex';
    el('btn-zonificar').disabled = false;
    renderChart(historial);
    btn.disabled = false; btn.textContent = '🔄 Re-analizar';
  }

  // ── GRILLA ────────────────────────────────────────
  function buildGrid(geo) {
    var area = turf.area(geo);
    var cellM = Math.max(18, Math.sqrt(area / 1000));
    var cd = cellM / 111000, bbox = turf.bbox(geo), pts = [];
    for (var lat = bbox[1] + cd / 2; lat < bbox[3]; lat += cd) {
      for (var lng = bbox[0] + cd / 2; lng < bbox[2]; lng += cd) {
        if (turf.booleanPointInPolygon(turf.point([lng, lat]), geo)) pts.push([lng, lat]);
      }
    }
    return { points: pts, cellDeg: cd };
  }
  function buildGridIndex(gi) {
    var cd = gi.cellDeg, idx = {};
    gi.points.forEach(function (p, i) { idx[Math.round(p[1] / cd) + '|' + Math.round(p[0] / cd)] = i; });
    return { idx: idx, cd: cd };
  }
  function vecinos(i, gi, gidx) {
    var p = gi.points[i], cd = gidx.cd, res = [];
    [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]].forEach(function (o) {
      var k = (Math.round(p[1] / cd) + o[0]) + '|' + (Math.round(p[0] / cd) + o[1]);
      if (gidx.idx[k] !== undefined) res.push(gidx.idx[k]);
    });
    return res;
  }
  function dibujarGrillaNDVI(gi, vals) {
    var layer = L.featureGroup(), cd = gi.cellDeg;
    gi.points.forEach(function (p, i) {
      var v = vals[i] !== undefined ? vals[i] : .5;
      L.rectangle([[p[1] - cd / 2, p[0] - cd / 2], [p[1] + cd / 2, p[0] + cd / 2]],
        { fillColor: ndviColor(v), fillOpacity: .74, color: 'transparent', weight: 0 })
       .bindTooltip('NDVI: ' + v.toFixed(3), { sticky: true }).addTo(layer);
    });
    return layer;
  }

  // ── K-MEANS 1D ────────────────────────────────────
  function kmeans1D(vals, k) {
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var centroids = [];
    for (var i = 0; i < k; i++) centroids.push(mn + (mx - mn) * (i + .5) / k);
    var asgn = new Array(vals.length).fill(0);
    for (var iter = 0; iter < 100; iter++) {
      var changed = false;
      for (var i = 0; i < vals.length; i++) {
        var best = 0, bd = Infinity;
        for (var j = 0; j < k; j++) { var d = Math.abs(vals[i] - centroids[j]); if (d < bd) { bd = d; best = j; } }
        if (asgn[i] !== best) { asgn[i] = best; changed = true; }
      }
      if (!changed) break;
      var sums = new Array(k).fill(0), cnts = new Array(k).fill(0);
      for (var i = 0; i < vals.length; i++) { sums[asgn[i]] += vals[i]; cnts[asgn[i]]++; }
      for (var j = 0; j < k; j++) { if (cnts[j] > 0) centroids[j] = sums[j] / cnts[j]; }
    }
    var order = centroids.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return b.c - a.c; });
    var rm = {}; order.forEach(function (o, r) { rm[o.i] = r; });
    return { assignments: asgn.map(function (a) { return rm[a]; }), centroids: order.map(function (o) { return o.c; }) };
  }

  // ── SUAVIZADO ─────────────────────────────────────
  function majorityFilter(asgn, gi, passes) {
    var gidx = buildGridIndex(gi), res = asgn.slice();
    for (var p = 0; p < passes; p++) {
      var next = res.slice();
      for (var i = 0; i < gi.points.length; i++) {
        var nb = vecinos(i, gi, gidx); if (!nb.length) continue;
        var cnt = {};
        nb.forEach(function (n) { var z = res[n]; cnt[z] = (cnt[z] || 0) + 1; });
        var mc = 0, bz = res[i];
        Object.keys(cnt).forEach(function (z) { if (cnt[z] > mc) { mc = cnt[z]; bz = +z; } });
        next[i] = bz;
      }
      res = next;
    }
    return res;
  }

  // ── ZONIFICACIÓN ──────────────────────────────────
  function selZonas(k) {
    svNumZonas = k;
    [2, 3, 4].forEach(function (n) { el('z' + n).classList.toggle('active', n === k); });
  }
  function zonificar() {
    if (!svLastGridValues || !svLastGridInfo) return;
    var wN = +el('w-ndvi').value || 60;
    var wE = 100 - wN;
    var useElev = !!(el('use-elev') && el('use-elev').checked && Array.isArray(svLastElevValues) && svLastElevValues.some(function (v) { return v !== null && isFinite(v); }));
    var normN = normalize(svLastGridValues);
    var normE = useElev ? normalize(svLastElevValues.map(function (v) { return v === null ? 0 : v; })) : null;
    var normY = null;
    if (svYieldPuntos) {
      var yv = svLastGridInfo.points.map(function (p) { return idw(p[0], p[1], svYieldPuntos, 2); });
      normY = normalize(yv);
    }
    var composite = normN.map(function (n, i) {
      var score = 0, tot = 0;
      score += n * (wN / 100); tot += wN / 100;
      if (normE) { score += (1 - normE[i]) * (wE / 100); tot += wE / 100; }
      if (normY) { score += normY[i] * .25; tot += .25; }
      return score / tot;
    });
    var result = kmeans1D(composite, svNumZonas);
    var passes = +el('smoothing').value || 0;
    var smoothed = passes > 0 ? majorityFilter(result.assignments, svLastGridInfo, passes) : result.assignments;
    svZonaData = { assignments: smoothed, centroids: result.centroids, k: svNumZonas, gridInfo: svLastGridInfo, gridValues: svLastGridValues, composite: composite };
    if (svNdviLayer) svMap.removeLayer(svNdviLayer);
    if (svZonaLayer) svMap.removeLayer(svZonaLayer);
    svZonaLayer = dibujarZonas(svZonaData); svZonaLayer.addTo(svMap);
    actualizarLeyendaZonas(svNumZonas, result.centroids);
    statsZonas(svZonaData);
    el('panel-prescripcion').style.display = 'block';
    el('panel-exportar').style.display = 'block';
    renderPrescrip(svZonaData);
    try {
      var loteSv = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
      if (loteSv) {
        loteSv.data = loteSv.data || {};
        loteSv.data.siembraVariableResumen = {
          ts: new Date().toISOString(),
          zonas: svNumZonas,
          useElev: useElev,
          escenaFecha: (svEscenaActual && svEscenaActual.escena && svEscenaActual.escena.fecha) || '',
          proveedor: (svEscenaActual && svEscenaActual.proveedor) || 'Sentinel-2 L2A'
        };
        if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      }
    } catch (_) {}
    setTimeout(function () { el('panel-prescripcion').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 200);
  }
  function dibujarZonas(zd) {
    var layer = L.featureGroup(), cd = zd.gridInfo.cellDeg;
    zd.gridInfo.points.forEach(function (p, i) {
      var z = zd.assignments[i];
      L.rectangle([[p[1] - cd / 2, p[0] - cd / 2], [p[1] + cd / 2, p[0] + cd / 2]],
        { fillColor: ZONE_COLORS[z], fillOpacity: .74, color: 'transparent', weight: 0 })
       .bindTooltip(ZONE_NAMES[z] + (zd.fuente === 'mapa-rendimiento' ? (' · Rinde ' + zd.gridValues[i].toFixed(2) + ' t/ha') : (' · NDVI ' + zd.gridValues[i].toFixed(3))), { sticky: true }).addTo(layer);
    });
    return layer;
  }
  function actualizarLeyendaNDVI() {
    el('legend').innerHTML = '<div class="sv-legend-title">Índice NDVI</div>' +
      ['#1a9641', '#91cf60', '#d9ef8b', '#fee08b', '#fc8d59', '#d73027'].map(function (c, i) {
        var labels = ['Alto · >0.75', 'Bueno · 0.65–0.75', 'Moderado · 0.55–0.65', 'Bajo · 0.45–0.55', 'Muy bajo · 0.30–0.45', 'Crítico · <0.30'];
        return '<div class="sv-li"><span class="sv-li-sq" style="background:' + c + '"></span>' + labels[i] + '</div>';
      }).join('');
    el('legend').classList.add('show');
    el('legend').style.display = '';
    setTimeout(function () { if (svMap) svMap.invalidateSize(); }, 50);
  }
  function actualizarLeyendaZonas(k, centroids, zd) {
    var _legTitle = (zd && zd.fuente === 'mapa-rendimiento') ? 'Zonas por Mapa de Rinde' : 'Zonas de manejo';
    el('legend').innerHTML = '<div class="sv-legend-title">' + _legTitle + '</div>' +
      Array.from({ length: k }, function (_, i) {
        return '<div class="sv-li"><span class="sv-li-sq" style="background:' + ZONE_COLORS[i] + '"></span>' + ZONE_NAMES[i] + ' · score ' + centroids[i].toFixed(3) + '</div>';
      }).join('');
    el('legend').classList.add('show');
    el('legend').style.display = '';
    setTimeout(function () { if (svMap) svMap.invalidateSize(); }, 50);
  }
  function statsZonas(zd) {
    var tot = zd.gridInfo.points.length, area = turf.area(svLoteGeoJSON) / 10000;
    var cnt = new Array(zd.k).fill(0);
    zd.assignments.forEach(function (a) { cnt[a]++; });
    el('zona-result').innerHTML = Array.from({ length: zd.k }, function (_, i) {
      return '<div class="sv-srow"><span><span class="sv-amb-chip" style="background:' + ZONE_COLORS[i] + '"></span>' + ZONE_NAMES[i] + '</span>' +
        '<span class="sv-sval">' + (cnt[i] / tot * area).toFixed(1) + ' ha · ' + (cnt[i] / tot * 100).toFixed(0) + '%</span></div>';
    }).join('');
    el('zona-result').style.display = 'flex';
    el('zona-result').style.flexDirection = 'column';
  }

  // ── PRESCRIPCIÓN ──────────────────────────────────
  // ── Densidad observada ReTAA (referencia regional) ──────
  function svMapCultivoReTAA(cultivo) {
    var s = String(cultivo || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (s.indexOf('maiz') >= 0) return 'maiz';
    if (s.indexOf('soja') >= 0) return 'soja';
    if (s.indexOf('girasol') >= 0) return 'girasol';
    if (s.indexOf('trigo') >= 0) return 'trigo';
    if (s.indexOf('cebada') >= 0) return 'cebada';
    if (s.indexOf('sorgo') >= 0) return 'sorgo';
    return null;
  }

  // Densidad relevada ReTAA para la subregión del lote. Devuelve el
  // resultado + semM2Base (conversión a sem/m² solo cuando es limpia y
  // en rango: maíz/girasol). null si no aplica.
  function svGetReTAA() {
    if (typeof window.AM_RETAA === 'undefined' || !svLoteGeoJSON || typeof turf === 'undefined') return null;
    var lote = _loteActivo(); if (!lote) return null;
    var data = lote.data || {};
    var key = svMapCultivoReTAA(data.cultivo); if (!key) return null;
    var c;
    try { c = turf.centroid(svLoteGeoJSON).geometry.coordinates; } catch (e) { return null; }
    var grupo = svGrupoCultivo(data.cultivo);
    var plan = data.planificacionSiembra && data.planificacionSiembra[grupo];
    var fecha = plan && (plan.fechaSiembraConf || plan.fechaSiembraPlan) || data.fechaSiembra || '';
    var r = window.AM_RETAA.calcular({ lat: c[1], lon: c[0], cultivo: key, fechaSiembra: fecha, ambiente: 'm', hidrico: 'n' });
    if (!r) return null;
    r.semM2Base = null; r.cultivoKey = key;
    if (r.unidad === 'mil pl/ha' && (key === 'maiz' || key === 'girasol')) {
      var logro = key === 'maiz' ? 0.92 : 0.88;
      var v = r.densidad.ajustada / logro / 10; // mil pl/ha → sem/m²
      if (v >= 2 && v <= 15) r.semM2Base = v;
    }
    return r;
  }
  function svGrupoCultivo(cultivo) {
    if (typeof window.amGrupoPorCultivo === 'function') return window.amGrupoPorCultivo(cultivo);
    var key = svMapCultivoReTAA(cultivo);
    return key === 'trigo' || key === 'cebada' ? 'invierno' : 'verano';
  }

  function svGetActiveCropAndGroup(lote) {
    if (!lote || !lote.data) return { cultivo: 'Soja', grupo: 'verano' };
    
    // 1. Intentar obtener el contexto activo del plan
    if (typeof window.amGetContextoPlanificacion === 'function') {
      var ctx = window.amGetContextoPlanificacion();
      if (ctx && ctx.lote && ctx.lote.id === lote.id && ctx.cultivo) {
        return { cultivo: ctx.cultivo, grupo: ctx.grupo };
      }
    }
    
    // 2. Fallback: deducir a partir del plan de verano o invierno guardado
    var data = lote.data;
    if (data.planificacionSiembra) {
      var verano = data.planificacionSiembra.verano || {};
      var invierno = data.planificacionSiembra.invierno || {};
      if (verano.cultivo && verano.cultivo.trim().toLowerCase() !== 'ninguno') {
        return { cultivo: verano.cultivo, grupo: 'verano' };
      }
      if (invierno.cultivo && invierno.cultivo.trim().toLowerCase() !== 'ninguno') {
        return { cultivo: invierno.cultivo, grupo: 'invierno' };
      }
    }
    
    // 3. Fallback al cultivo base del lote
    var baseCultivo = data.cultivo || 'Soja';
    var baseGrupo = svGrupoCultivo(baseCultivo);
    return { cultivo: baseCultivo, grupo: baseGrupo };
  }

  function svDensidadPlanificada(lote) {
    if (!lote || !lote.data) return null;
    var info = svGetActiveCropAndGroup(lote);
    var key = svMapCultivoReTAA(info.cultivo);
    var esKgHa = key === 'trigo' || key === 'cebada' || key === 'soja';
    var plan = lote.data.planificacionSiembra && lote.data.planificacionSiembra[info.grupo];
    var objetivo = plan && Number(plan.densidadConf);
    if (!isFinite(objetivo) || objetivo <= 0) return null;
    if (esKgHa) return { base: objetivo, unidad: 'kg/ha', fuente: 'Siembra · densidad aprobada', grupo: info.grupo };
    var pg = Math.max(.01, Number(lote.data.semillaPG || 92) / 100);
    var logro = Math.max(.01, Number(lote.data.semillaLogro || (key === 'girasol' ? 88 : 92)) / 100);
    return {
      base: objetivo / 10 / pg / logro,
      unidad: 'sem/m²',
      fuente: 'Siembra · ' + objetivo.toFixed(1) + ' mil pl/ha · PG ' + Math.round(pg * 100) + '% · logro ' + Math.round(logro * 100) + '%',
      grupo: info.grupo
    };
  }

  function svPlanNutricion(lote) {
    var plan = lote && lote.data && lote.data.nutricionPlan;
    var resultados = plan && plan.resultados;
    if (!resultados) return [];
    return ['N', 'P', 'S', 'K'].map(function (nut) {
      var r = resultados[nut], base = r && Number(r.kgFert);
      if (!r || !isFinite(base) || base <= 0) return null;
      return {
        nutriente: nut,
        producto: r.fertNombre || nut,
        base: base,
        dosisNutriente: Number(r.dosisRec) || 0,
        amplitud: nut === 'N' ? .10 : 0
      };
    }).filter(Boolean);
  }

  function svPesosZonas(zd) {
    var counts = new Array(zd.k).fill(0);
    zd.assignments.forEach(function (z) { counts[z] += 1; });
    return counts;
  }

  // Redistribuye sin alterar la compra total teórica. La zona A recibe el
  // mayor factor y la compensación ponderada mantiene la media del lote.
  function svDistribuirConservando(base, zd, amplitud, paso) {
    var weights = svPesosZonas(zd);
    var raw = Array.from({ length: zd.k }, function (_, i) {
      var rank = zd.k > 1 ? 1 - (2 * i / (zd.k - 1)) : 0;
      return base * (1 + amplitud * rank);
    });
    var totalW = weights.reduce(function (s, v) { return s + v; }, 0) || 1;
    var rawAvg = raw.reduce(function (s, v, i) { return s + v * weights[i]; }, 0) / totalW;
    var correction = rawAvg ? base / rawAvg : 1;
    var out = raw.map(function (v) { return Math.max(0, Math.round((v * correction) / paso) * paso); });
    var target = base * totalW;
    var current = out.reduce(function (s, v, i) { return s + v * weights[i]; }, 0);
    var pivot = weights.indexOf(Math.max.apply(null, weights));
    if (pivot >= 0 && weights[pivot] > 0) {
      out[pivot] = Math.max(0, Math.round((out[pivot] + (target - current) / weights[pivot]) / paso) * paso);
    }
    return out;
  }

  function svReTAABanner(r) {
    if (!r) return '';
    var colMap = { '◉': ['#1b5e35', 'rgba(27,94,53,.10)'], '◎': ['#1f6f9c', 'rgba(41,128,185,.10)'], '◈': ['#8a6200', 'rgba(212,168,71,.15)'] };
    var col = colMap[r.densidad.fuente] || colMap['◎'];
    var conv = r.semM2Base ? ' · ≈ ' + r.semM2Base.toFixed(1) + ' sem/m² como referencia' : '';
    return '<div style="background:' + col[1] + ';border:1px solid ' + col[0] + '33;border-left:3px solid ' + col[0] +
      ';border-radius:8px;padding:.55rem .7rem;margin-bottom:.7rem;font-size:.78rem;color:#374151;line-height:1.5">' +
      '<strong style="color:' + col[0] + '">📊 Referencia regional ReTAA · ' + r.subregion.nombre + '</strong><br>' +
      r.densidad.valor + ' ' + r.unidad + ' <span style="color:' + col[0] + ';font-weight:700">' + r.densidad.fuente + '</span> (' + r.campania + ')' + conv +
      '</div>';
  }

  function renderPrescrip(zd) {
    var tot = zd.gridInfo.points.length, area = turf.area(svLoteGeoJSON) / 10000;
    var cnt = new Array(zd.k).fill(0); zd.assignments.forEach(function (a) { cnt[a]++; });
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cultivo = info.cultivo;
    var cKey = svMapCultivoReTAA(cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');
    svPlanSemilla = svDensidadPlanificada(lote);
    svPlanFertilizantes = svPlanNutricion(lote);
    var retaa = svGetReTAA();
    var ampSem = ({ maiz:.12, girasol:.10, sorgo:.10, trigo:.08, cebada:.08 })[cKey] || 0;
    var ds = svPlanSemilla ? svDistribuirConservando(svPlanSemilla.base, zd, ampSem, .1) : [];
    var fertDosis = {};
    svPlanFertilizantes.forEach(function (f) {
      fertDosis[f.nutriente] = svDistribuirConservando(f.base, zd, f.amplitud, .1);
    });

    var sources = '';
    if (svPlanSemilla) {
      sources += '<div class="sv-plan-source"><strong>Semilla base:</strong> ' + svPlanSemilla.base.toFixed(esFino ? 0 : 2) + ' ' + svPlanSemilla.unidad +
        '<br><span>' + svPlanSemilla.fuente + '</span></div>';
    } else {
      sources += '<div class="sv-plan-source sv-plan-missing"><strong>Falta la densidad aprobada.</strong><br>Definila en Cultivares / Siembra para calcular semillas y compras.' +
        '<button class="sv-btn sv-btn-sec sv-btn-full" style="margin-top:6px" onclick="svAbrirSiembra()">Definir densidad</button></div>';
    }
    if (svPlanFertilizantes.length) {
      sources += '<div class="sv-plan-source"><strong>Fertilización base:</strong> ' +
        svPlanFertilizantes.map(function (f) { return f.producto + ' ' + f.base + ' kg/ha (' + f.nutriente + ')'; }).join(' · ') +
        '<br><span>N se redistribuye conservando el total; P, S y K permanecen uniformes sin una capa edáfica específica.</span></div>';
    } else {
      sources += '<div class="sv-plan-source sv-plan-missing"><strong>Falta el plan nutricional.</strong><br>La prescripción no inventará una dosis de fertilizante.' +
        '<button class="sv-btn sv-btn-sec sv-btn-full" style="margin-top:6px" onclick="svAbrirNutricion()">Ir a Nutrición</button></div>';
    }

    var html = sources + svReTAABanner(retaa) +
      '<div style="overflow-x:auto"><table class="sv-presc-table"><thead><tr><th>Amb.</th><th>ha</th>' +
      '<th>Semilla<br><small style="font-weight:400;color:#9ca3af">' + (svPlanSemilla ? svPlanSemilla.unidad : 'sin base') + '</small></th>' +
      svPlanFertilizantes.map(function (f) {
        return '<th>' + f.nutriente + '<br><small style="font-weight:400;color:#9ca3af" title="' + f.producto + '">' + f.producto.split(' ')[0] + ' kg/ha</small></th>';
      }).join('') + '</tr></thead><tbody>';
    for (var i = 0; i < zd.k; i++) {
      var ha = (cnt[i] / tot * area).toFixed(1);
      html += '<tr><td><span class="sv-amb-chip" style="background:' + ZONE_COLORS[i] + '"></span><strong>' + String.fromCharCode(65 + i) + '</strong></td>' +
        '<td>' + ha + '</td>' +
        '<td>' + (svPlanSemilla
          ? '<input class="sv-presc-input" id="sv-sem-' + i + '" type="number" min="0" step=".1" value="' + ds[i] + '" oninput="svCalcTotales()"/>'
          : '—') + '</td>' +
        svPlanFertilizantes.map(function (f) {
          return '<td><input class="sv-presc-input" id="sv-fer-' + f.nutriente + '-' + i + '" type="number" min="0" max="1000" step=".1" value="' + fertDosis[f.nutriente][i] + '" oninput="svCalcTotales()"/></td>';
        }).join('') + '</tr>';
    }
    html += '</tbody></table></div><div id="sv-totales-presc"></div>';
    el('pb-prescripcion').innerHTML = html;
    el('panel-exportar').style.display = (svPlanSemilla || svPlanFertilizantes.length) ? 'block' : 'none';
    calcTotales();
  }
  function calcTotales() {
    if (!svZonaData) return;
    var tot = svZonaData.gridInfo.points.length, area = turf.area(svLoteGeoJSON) / 10000;
    var cnt = new Array(svZonaData.k).fill(0); svZonaData.assignments.forEach(function (a) { cnt[a]++; });
    
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cultivo = info.cultivo;
    var cKey = svMapCultivoReTAA(cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');

    var fertTotals = {}, ts = 0;
    svPlanFertilizantes.forEach(function (f) { fertTotals[f.nutriente] = 0; });
    for (var i = 0; i < svZonaData.k; i++) {
      var ha = cnt[i] / tot * area;
      var semVal = (+(document.getElementById('sv-sem-' + i) || { value: 0 }).value || 0);
      if (esFino) {
        ts += ha * semVal; // En kg directamente
      } else {
        ts += ha * semVal * 10000; // En sem/m2 → sem/ha
      }
      svPlanFertilizantes.forEach(function (f) {
        fertTotals[f.nutriente] += ha * (+(document.getElementById('sv-fer-' + f.nutriente + '-' + i) || { value: 0 }).value || 0);
      });
    }
    var tp = el('totales-presc');
    if (tp) {
      var semLabel = esFino ? Math.round(ts).toLocaleString('es') + ' kg' : Math.round(ts / 1000).toLocaleString('es') + ' miles';
      if (!esFino && svPlanSemilla) {
        var pms = Number(lote && lote.data && lote.data.semillaPMS);
        if (isFinite(pms) && pms > 0) semLabel += ' · ≈ ' + Math.round(ts * pms / 1000000).toLocaleString('es') + ' kg';
      }
      tp.innerHTML =
        '<div style="border-top:1px solid var(--sv-bdr);margin-top:6px;padding-top:6px;display:flex;flex-direction:column;gap:0">' +
        svPlanFertilizantes.map(function (f) {
          return '<div class="sv-srow"><span>' + f.producto + ' (' + f.nutriente + ')</span><span class="sv-sval">' + Math.round(fertTotals[f.nutriente]).toLocaleString('es') + ' kg</span></div>';
        }).join('') +
        '<div class="sv-srow"><span>Total semillas</span><span class="sv-sval">' + (svPlanSemilla || ts > 0 ? semLabel : 'Falta definir') + '</span></div></div>';
    }
  }

  // ── EXPORTACIÓN ───────────────────────────────────
  function _features() {
    var cd = svZonaData.gridInfo.cellDeg;
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cultivo = info.cultivo;
    var cKey = svMapCultivoReTAA(cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');

    return svZonaData.gridInfo.points.map(function (p, i) {
      var z = svZonaData.assignments[i];
      var semVal = +(document.getElementById('sv-sem-' + z) || { value: 0 }).value || 0;
      
      var prop = {
        ambiente: ZONE_NAMES[z],
        ndvi: +svZonaData.gridValues[i].toFixed(3),
        ndvi_proveedor: svEscenaActual && svEscenaActual.proveedor || '',
        ndvi_fecha: svEscenaActual && svEscenaActual.escena && svEscenaActual.escena.fecha || ''
      };
      svPlanFertilizantes.forEach(function (f) {
        prop['fert_' + f.nutriente + '_producto'] = f.producto;
        prop['fert_' + f.nutriente + '_kg_ha'] = +(document.getElementById('sv-fer-' + f.nutriente + '-' + z) || { value: 0 }).value || 0;
      });
      
      if (esFino) {
        prop.dosis_semilla_kg_ha = semVal;
      } else {
        prop.dosis_semilla_sem_m2 = semVal;
      }

      return {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[[p[0] - cd / 2, p[1] - cd / 2], [p[0] + cd / 2, p[1] - cd / 2], [p[0] + cd / 2, p[1] + cd / 2], [p[0] - cd / 2, p[1] + cd / 2], [p[0] - cd / 2, p[1] - cd / 2]]] },
        properties: prop
      };
    });
  }
  function exportarGeoJSON() {
    if (!svZonaData) return;
    dl(JSON.stringify({ type: 'FeatureCollection', features: _features() }, null, 2), 'prescripcion_' + hoy() + '.geojson', 'application/json');
  }
  function exportarCSVPresc() {
    if (!svZonaData) return;
    var tot = svZonaData.gridInfo.points.length, area = turf.area(svLoteGeoJSON) / 10000;
    var cnt = new Array(svZonaData.k).fill(0); svZonaData.assignments.forEach(function (a) { cnt[a]++; });
    
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cultivo = info.cultivo;
    var cKey = svMapCultivoReTAA(cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');
    
    var semCol = esFino ? 'Dosis_semilla_kg_ha' : 'Dosis_semilla_sem_m2';
    var fertCols = svPlanFertilizantes.map(function (f) { return 'Dosis_' + f.nutriente + '_' + f.producto.replace(/[^a-z0-9]+/gi, '_') + '_kg_ha'; });
    var lines = [['Ambiente','Superficie_ha','NDVI_promedio','Score_compuesto',semCol].concat(fertCols).join(',')];
    
    for (var i = 0; i < svZonaData.k; i++) {
      var ha = (cnt[i] / tot * area).toFixed(2);
      var ndviProm = svZonaData.gridValues.filter(function (_, j) { return svZonaData.assignments[j] === i; })
        .reduce(function (s, v, _, a) { return s + v / a.length; }, 0).toFixed(3);
      var row = [ZONE_NAMES[i], ha, ndviProm, svZonaData.centroids[i].toFixed(3),
        (document.getElementById('sv-sem-' + i) || { value: '' }).value];
      svPlanFertilizantes.forEach(function (f) {
        row.push((document.getElementById('sv-fer-' + f.nutriente + '-' + i) || { value: '' }).value);
      });
      lines.push(row.join(','));
    }
    dl(lines.join('\n'), 'prescripcion_' + hoy() + '.csv', 'text/csv');
  }
  function exportarCSVMonitor() {
    if (!svZonaData) return;
    
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cultivo = info.cultivo;
    var cKey = svMapCultivoReTAA(cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');
    var pms = (lote && lote.data.semillaPMS) || 0;
    var pmsRef = pms > 0 ? pms : (cKey === 'soja' ? 160 : 38);

    var fertHeaders = svPlanFertilizantes.map(function (f) { return 'Fert_' + f.nutriente + '_kg_ha'; });
    var lines = [['Latitude','Longitude','Seed_Rate_m2','Seed_Rate_ha'].concat(fertHeaders).concat(['Zone_Name']).join(',')];
    svZonaData.gridInfo.points.forEach(function (p, i) {
      var z = svZonaData.assignments[i];
      var inputVal = +(document.getElementById('sv-sem-' + z) || { value: 0 }).value || 0;
      
      var seedM2 = 0;
      var seedHa = 0;
      
      if (esFino) {
        seedHa = inputVal; // kg/ha para maquinaria de fina
        // Estimación de semillas/m2 sembradas en base a PMS
        seedM2 = Math.round(inputVal * 100 / pmsRef * 10) / 10;
      } else {
        seedM2 = inputVal; // sem/m2
        seedHa = Math.round(seedM2 * 10000); // sem/ha para maíz
      }
      
      var row = [p[1].toFixed(6), p[0].toFixed(6), seedM2, seedHa];
      svPlanFertilizantes.forEach(function (f) {
        row.push(+(document.getElementById('sv-fer-' + f.nutriente + '-' + z) || { value: 0 }).value || 0);
      });
      row.push(ZONE_NAMES[z]);
      lines.push(row.join(','));
    });
    dl(lines.join('\n'), 'prescripcion_monitor_' + hoy() + '.csv', 'text/csv');
  }
  function generarISOXML() {
    if (!svZonaData || !svZonaData.gridInfo || !svZonaData.gridInfo.points.length) return '';
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cultivo = info.cultivo || 'Cultivo';
    var cKey = svMapCultivoReTAA(cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');
    var pts = svZonaData.gridInfo.points;
    var cd = svZonaData.gridInfo.cellDeg || 0.0002;
    var minLat = Infinity, minLon = Infinity, maxLat = -Infinity, maxLon = -Infinity;
    pts.forEach(function (p) {
      if (p[1] < minLat) minLat = p[1];
      if (p[1] > maxLat) maxLat = p[1];
      if (p[0] < minLon) minLon = p[0];
      if (p[0] > maxLon) maxLon = p[0];
    });
    var cols = Math.max(1, Math.round((maxLon - minLon) / cd) + 1);
    var rows = Math.max(1, Math.round((maxLat - minLat) / cd) + 1);
    var areaM2 = svLoteGeoJSON && typeof turf !== 'undefined' ? Math.round(turf.area(svLoteGeoJSON)) : 0;
    var escXml = function (s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };

    var tznXml = '';
    for (var z = 0; z < svZonaData.k; z++) {
      var semVal = +(document.getElementById('sv-sem-' + z) || { value: 0 }).value || 0;
      // ISO 11783-10 DDI 0006 (mg/m2 -> kg/ha * 100) o 000B (seeds/m2 * 10000)
      var semDdi = esFino ? '0006' : '000B';
      var semIsoVal = esFino ? Math.round(semVal * 100) : Math.round(semVal * 10000);
      tznXml += '      <TZN A="' + (z + 1) + '" B="' + escXml(ZONE_NAMES[z] || ('Zona ' + (z + 1))) + '">\n';
      tznXml += '        <PDV A="' + semDdi + '" B="' + semIsoVal + '" C="PDT1"/>\n';
      svPlanFertilizantes.forEach(function (f, fi) {
        var fVal = +(document.getElementById('sv-fer-' + f.nutriente + '-' + z) || { value: 0 }).value || 0;
        tznXml += '        <PDV A="0006" B="' + Math.round(fVal * 100) + '" C="PDT' + (fi + 2) + '"/>\n';
      });
      tznXml += '      </TZN>\n';
    }

    var pdtXml = '  <PDT A="PDT1" B="Semilla ' + escXml(cultivo) + '"/>\n';
    svPlanFertilizantes.forEach(function (f, fi) {
      pdtXml += '  <PDT A="PDT' + (fi + 2) + '" B="' + escXml(f.producto || f.nutriente) + '"/>\n';
    });

    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<ISO11783_TaskFile VersionMajor="4" VersionMinor="2" ManagementSoftwareManufacturer="AgroMotor" ManagementSoftwareVersion="2.0" DataTransferOrigin="1">\n' +
      pdtXml +
      '  <PFD A="PFD1" C="' + escXml((lote && lote.nombre) || 'Lote AgroMotor') + '" D="' + areaM2 + '"/>\n' +
      '  <TSK A="TSK1" B="Prescripcion ' + escXml(cultivo) + ' ' + hoy() + '" E="PFD1" G="1">\n' +
      '    <GRD A="' + minLat.toFixed(7) + '" B="' + minLon.toFixed(7) + '" C="' + cd.toFixed(7) + '" D="' + cd.toFixed(7) + '" E="' + cols + '" F="' + rows + '" G="GRD00001" I="1"/>\n' +
      tznXml +
      '  </TSK>\n' +
      '</ISO11783_TaskFile>\n';
  }
  function exportarISOXML() {
    var xml = generarISOXML();
    if (!xml) return;
    dl(xml, 'TASKDATA_' + hoy() + '.XML', 'application/xml');
  }
  function emitirOTVariable() {
    if (!svZonaData || typeof window.amOTAbrirModal !== 'function') return;
    var lote = _loteActivo();
    var info = svGetActiveCropAndGroup(lote);
    var cKey = svMapCultivoReTAA(info.cultivo);
    var esFino = (cKey === 'trigo' || cKey === 'cebada' || cKey === 'soja');
    var area = svLoteGeoJSON && typeof turf !== 'undefined' ? (turf.area(svLoteGeoJSON) / 10000) : 0;
    var prods = [];
    for (var z = 0; z < svZonaData.k; z++) {
      var semVal = +(document.getElementById('sv-sem-' + z) || { value: 0 }).value || 0;
      prods.push({
        nombre: 'Semilla ' + (info.cultivo || '') + ' (' + (ZONE_NAMES[z] || ('Zona ' + (z + 1))) + ')',
        dosis: semVal,
        unidad: esFino ? 'kg/ha' : 'sem/m²',
        sigla: 'VRA'
      });
    }
    window.amOTAbrirModal({
      tipo: 'siembra-variable',
      loteNombre: (lote && lote.nombre) || 'Lote',
      cultivo: info.cultivo || '',
      superficieHa: area ? Math.round(area * 10) / 10 : '',
      productos: prods,
      notas: 'Prescripción variable (' + svZonaData.k + ' ambientes). Adjuntar TASKDATA.XML / Shapefile en monitor.'
    });
  }
  function exportarShapefile() {
    if (!svZonaData) return;
    var geojson = { type: 'FeatureCollection', features: _features() };
    try {
      if (typeof shpwrite === 'undefined') throw new Error('no disponible');
      shpwrite.download(geojson, { outputType: 'blob', compression: 'DEFLATE', types: { polygon: 'prescripcion' } });
    } catch (e) {
      alert('Shapefile no disponible en este navegador (' + e.message + '). Exportando GeoJSON.\nPodés convertirlo en mapshaper.org o QGIS.');
      exportarGeoJSON();
    }
  }

  // ── CHART ─────────────────────────────────────────
  function renderChart(hist) {
    el('chart-panel').style.display = 'block';
    setTimeout(function () { svMap.invalidateSize(); }, 50);
    if (svNdviChart) svNdviChart.destroy();
    svNdviChart = new Chart(el('ndvi-chart').getContext('2d'), {
      type: 'line',
      data: { labels: hist.map(function (h) { return h.fecha; }), datasets: [{ label: 'NDVI', data: hist.map(function (h) { return +h.valor.toFixed(3); }), borderColor: '#1b5e35', backgroundColor: 'rgba(27,94,53,.07)', borderWidth: 1.5, pointRadius: 2, pointBackgroundColor: '#1b5e35', tension: .38, fill: true }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return ' NDVI ' + c.parsed.y.toFixed(3); } } } }, scales: { x: { ticks: { font: { size: 9 }, maxRotation: 0, maxTicksLimit: 16 }, grid: { display: false } }, y: { min: 0, max: 1, ticks: { font: { size: 9 }, stepSize: .2 }, grid: { color: '#f3f4f6' } } } }
    });
  }

  // ── UTILS ─────────────────────────────────────────
  function ndviColor(v) { return v > .75 ? '#1a9641' : v > .65 ? '#91cf60' : v > .55 ? '#d9ef8b' : v > .45 ? '#fee08b' : v > .30 ? '#fc8d59' : '#d73027'; }
  function normalize(arr) {
    var vld = arr.filter(function (v) { return v !== null && !isNaN(v); });
    var mn = Math.min.apply(null, vld), mx = Math.max.apply(null, vld), rng = mx - mn;
    return arr.map(function (v) { return (v === null || isNaN(v)) ? .5 : (rng > 0 ? (v - mn) / rng : .5); });
  }
  function dl(content, name, type) {
    var b = new Blob([content], { type: type }); var u = URL.createObjectURL(b);
    var a = document.createElement('a'); a.href = u; a.download = name; a.click(); URL.revokeObjectURL(u);
  }
  function hoy() { return new Date().toISOString().slice(0, 10); }
  function svTogglePanel(h) {
    var b = h.nextElementSibling, arr = h.querySelector('.sv-arr');
    var open = b.style.display !== 'none';
    b.style.display = open ? 'none' : 'flex';
    if (arr) arr.style.transform = open ? 'rotate(-90deg)' : '';
  }

  function abrirModuloPlan(modulo) {
    if (typeof window.switchMod === 'function') window.switchMod(modulo);
  }

  // ── Exponer funciones al scope global (onclick) ──
  window.svUsarLoteCompleto = function () { usarLoteCompleto(); };
  window.svDibujarParcela  = function () { dibujarParcela(); };
  window.svLimpiarLote     = function () { limpiarLote(); };
  window.svImportarGeoJSON = function (ev) { importarGeoJSON(ev); };
  window.svConectarAPI     = function () { conectarAPI(); };
  window.svAbrirSiembra    = function () { abrirModuloPlan('cultivares'); };
  window.svAbrirNutricion  = function () { abrirModuloPlan('nutricion'); };
  window.svImportarCSV     = function (ev) { importarCSV(ev); };
  window.svConfirmarCSV    = function () { confirmarCSV(); };
  window.svToggleElevUI    = function () { toggleElevUI(); };
  window.svSyncWeights     = function () { syncWeights(); };
  window.svSyncWeights2    = function () { syncWeights2(); };
  window.svAnalizarNDVI    = function () { analizarNDVI(); };
  window.svSelZonas        = function (k) { selZonas(k); };
  window.svZonificar       = function () { zonificar(); };
  window.svCalcTotales     = function () { calcTotales(); };
  window.svExportarGeoJSON  = function () { exportarGeoJSON(); };
  window.svExportarCSVPresc = function () { exportarCSVPresc(); };
  window.svExportarCSVMonitor = function () { exportarCSVMonitor(); };
  window.svExportarShapefile= function () { exportarShapefile(); };
  window.svExportarISOXML  = function () { exportarISOXML(); };
  window.svGenerarISOXML   = function () { return generarISOXML(); };
  window.svEmitirOT        = function () { emitirOTVariable(); };
  window.svTogglePanel     = function (h) { svTogglePanel(h); };
  
  // Getter y Setter de svZonaData para testing
  window.svCargarDesdeMapaRinde = function () { svCargarDesdeMapaRinde(); };
  window.svBuildZonasDesdeMapaRinde = function (lote, geo, k, opts) { return svBuildZonasDesdeMapaRinde(lote, geo, k, opts); };
  window.svRenderBannerMapaRindeLote = function () { svRenderBannerMapaRindeLote(); };
  window.svGetZonaData     = function () { return svZonaData; };
  window.svSetZonaData     = function (val) { svZonaData = val; };

})();
