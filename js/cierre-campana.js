// ═══════════════════════════════════════════════════════════════
// AGROMOTOR — cierre-campana.js
// Detector automático de fin de ciclo + Cierre de Campaña en 30s
// + Importador de Mapa de Rendimiento (CSV / GeoJSON) → Ambientación
// + Reposición de nutrientes por extracción real + Antecesor automático
// ═══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  var DURACION_CICLO = {
    trigo: 155,
    cebada: 140,
    colza: 165,
    soja: 140,
    maiz: 155,
    girasol: 135,
    sorgo: 140
  };

  // Extracción de nutrientes en grano cosechado (kg elemento / t grano · INTA/IPNI)
  var EXTRACCION_KG_T = {
    soja:    { N: 55, Nsuelo: 20, P: 6.0, K: 18.0, S: 4.0 },
    maiz:    { N: 15, Nsuelo: 15, P: 3.0, K: 4.0,  S: 1.5 },
    trigo:   { N: 22, Nsuelo: 22, P: 4.0, K: 4.5,  S: 2.0 },
    cebada:  { N: 19, Nsuelo: 19, P: 3.8, K: 4.5,  S: 1.8 },
    girasol: { N: 24, Nsuelo: 24, P: 5.0, K: 6.0,  S: 2.5 },
    sorgo:   { N: 16, Nsuelo: 16, P: 3.2, K: 4.0,  S: 1.6 },
    colza:   { N: 35, Nsuelo: 35, P: 7.5, K: 8.5,  S: 6.5 }
  };

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _normCultKey(c) {
    var s = String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (s.includes('trigo'))   return 'trigo';
    if (s.includes('cebada'))  return 'cebada';
    if (s.includes('colza') || s.includes('canola')) return 'colza';
    if (s.includes('soja'))    return 'soja';
    if (s.includes('maiz'))    return 'maiz';
    if (s.includes('girasol')) return 'girasol';
    if (s.includes('sorgo'))   return 'sorgo';
    return '';
  }

  function _cultivoLabel(key) {
    return {
      trigo: 'Trigo', cebada: 'Cebada', colza: 'Colza',
      soja: 'Soja', maiz: 'Maíz', girasol: 'Girasol', sorgo: 'Sorgo'
    }[key] || key || '';
  }

  function _grupoDeCultivo(key) {
    return (key === 'trigo' || key === 'cebada' || key === 'colza') ? 'invierno' : 'verano';
  }

  function _diasDesde(iso) {
    if (!iso) return null;
    var t = Date.parse(String(iso).slice(0, 10) + 'T12:00:00');
    if (!isFinite(t)) return null;
    return Math.floor((Date.now() - t) / 86400000);
  }

  function _getLote(loteId) {
    var lista = Array.isArray(window.AM_LOTES) ? window.AM_LOTES : [];
    if (loteId) {
      var found = lista.find(function (l) { return l && String(l.id) === String(loteId); });
      if (found) return found;
    }
    return typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  }

  // ── 1. DETECTOR AUTOMÁTICO DE FIN DE CICLO ─────────────────
  function evaluarFinDeCiclo(lote) {
    if (!lote || !lote.data) return null;
    var d = lote.data;
    var hoyIso = new Date().toISOString().slice(0, 10);
    if (d.cierrePostergadoHasta && String(d.cierrePostergadoHasta) > hoyIso) return null;

    var candidatos = [];
    var sr = d.siembraRealizada || {};
    var fg = d.faseGrupos || {};
    ['invierno', 'verano'].forEach(function (g) {
      if (sr[g] && sr[g].fecha && (fg[g] === 'monitoreo' || !fg[g])) {
        var cNom = sr[g].cultivo || (d.planificacionSiembra && d.planificacionSiembra[g] && d.planificacionSiembra[g].cultivo) || '';
        if (cNom) candidatos.push({ grupo: g, cultivo: cNom, fecha: sr[g].fecha });
      }
    });
    // Fallback a cultivo/fecha legacy sembrado en el lote
    if (!candidatos.length && d.cultivo && (d.fecha || d.fechaSiembra || d.fechaSiembraReal)) {
      var fLeg = d.fechaSiembraReal || d.fechaSiembra || d.fecha;
      var kLeg = _normCultKey(d.cultivo);
      if (kLeg && fLeg) candidatos.push({ grupo: _grupoDeCultivo(kLeg), cultivo: d.cultivo, fecha: fLeg });
    }

    var mejor = null;
    candidatos.forEach(function (c) {
      var key = _normCultKey(c.cultivo);
      if (!key) return;
      var dias = _diasDesde(c.fecha);
      if (dias == null || dias < 95) return;
      var dur = (d.calcKeys && parseInt(d.calcKeys.am_fen_duracion_ciclo, 10)) || DURACION_CICLO[key] || 150;
      var pct = Math.min(100, Math.round((dias / dur) * 100));
      if (pct >= 90) {
        if (!mejor || dias > mejor.dias) {
          mejor = {
            pendiente: true,
            cultivoKey: key,
            cultivo: _cultivoLabel(key),
            grupo: c.grupo,
            fechaSiembra: c.fecha,
            dias: dias,
            duracion: dur,
            pctCiclo: pct,
            vencido: dias >= dur
          };
        }
      }
    });
    return mejor;
  }

  // ── 2. EXTRACCIÓN REAL DE NUTRIENTES EN GRANO ──────────────
  function calcularExtraccionGrano(cultivo, rindeTha) {
    var key = _normCultKey(cultivo);
    var r = parseFloat(rindeTha);
    if (!key || !isFinite(r) || r <= 0) return null;
    var coef = EXTRACCION_KG_T[key] || EXTRACCION_KG_T.soja;
    return {
      cultivo: _cultivoLabel(key),
      rindeTha: Math.round(r * 100) / 100,
      N_kgHa: Math.round(r * coef.Nsuelo),
      P_kgHa: Math.round(r * coef.P * 10) / 10,
      K_kgHa: Math.round(r * coef.K),
      S_kgHa: Math.round(r * coef.S * 10) / 10
    };
  }

  // ── 3. IMPORTADOR DE MAPA DE RENDIMIENTO (CSV / GeoJSON) ───
  function parseMapaRendimiento(texto, nombreArchivo) {
    var raw = String(texto || '').trim();
    if (!raw) return { ok: false, error: 'Archivo vacío' };

    var puntos = [];
    var humedades = [];

    function _numLocal(v) {
      if (v == null || v === '') return NaN;
      return parseFloat(String(v).replace(',', '.').trim());
    }

    if (raw.charAt(0) === '{' || /\.geo?json$/i.test(String(nombreArchivo || ''))) {
      // GeoJSON
      try {
        var gj = JSON.parse(raw);
        var feats = Array.isArray(gj.features) ? gj.features : [];
        feats.forEach(function (f) {
          var props = (f && f.properties) || {};
          var keys = Object.keys(props);
          var yKey = keys.find(function (k) {
            return /^(rinde|rendimiento|yield|dry_?yield|vryieldvol|yld_?mass|mass_?dry|kg_?ha|t_?ha|tn_?ha|qq_?ha)/i.test(k);
          }) || keys.find(function (k) { return /yield|rinde|rend/i.test(k); });
          if (!yKey) return;
          var val = _numLocal(props[yKey]);
          if (!isFinite(val) || val <= 0) return;

          var hKey = keys.find(function (k) { return /moist|humed/i.test(k); });
          var hum = hKey ? _numLocal(props[hKey]) : NaN;
          if (isFinite(hum) && hum > 4 && hum < 45) humedades.push(hum);

          var lat = null, lon = null;
          if (f.geometry && f.geometry.type === 'Point' && Array.isArray(f.geometry.coordinates)) {
            lon = Number(f.geometry.coordinates[0]);
            lat = Number(f.geometry.coordinates[1]);
          } else if (f.geometry && f.geometry.type === 'Polygon' && Array.isArray(f.geometry.coordinates) && Array.isArray(f.geometry.coordinates[0]) && f.geometry.coordinates[0].length) {
            var ring = f.geometry.coordinates[0];
            lon = Number(ring[0][0]);
            lat = Number(ring[0][1]);
          }
          puntos.push({ lat: lat, lon: lon, rawY: val });
        });
      } catch (e) {
        return { ok: false, error: 'GeoJSON inválido: ' + e.message };
      }
    } else {
      // CSV / TSV / punto y coma
      var lines = raw.split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
      if (lines.length < 2) return { ok: false, error: 'El CSV debe tener cabecera y filas de datos' };
      var headLine = lines[0];
      var sep = (headLine.split(';').length > headLine.split(',').length) ? ';' : (headLine.split('\t').length > headLine.split(',').length ? '\t' : ',');
      var headers = headLine.split(sep).map(function (h) { return h.replace(/^"|"$/g, '').trim(); });

      var idxY = headers.findIndex(function (h) { return /^(rinde|rendimiento|yield|dry_?yield|vryieldvol|yld_?mass|kg_?ha|t_?ha|tn_?ha|qq_?ha)/i.test(h); });
      if (idxY < 0) idxY = headers.findIndex(function (h) { return /yield|rinde|rend/i.test(h); });
      if (idxY < 0) return { ok: false, error: 'No encontré columna de rendimiento (ej: Rinde, Yield, DryYield, kg_ha)' };

      var idxLat = headers.findIndex(function (h) { return /^(lat|latitude|latitud|y)$/i.test(h); });
      var idxLon = headers.findIndex(function (h) { return /^(lon|lng|long|longitude|longitud|x)$/i.test(h); });
      var idxHum = headers.findIndex(function (h) { return /moist|humed/i.test(h); });

      for (var i = 1; i < lines.length; i++) {
        var cols = lines[i].split(sep);
        if (cols.length <= idxY) continue;
        var val = _numLocal(cols[idxY].replace(/^"|"$/g, ''));
        if (!isFinite(val) || val <= 0) continue;
        var lat = idxLat >= 0 ? _numLocal((cols[idxLat] || '').replace(/^"|"$/g, '')) : null;
        var lon = idxLon >= 0 ? _numLocal((cols[idxLon] || '').replace(/^"|"$/g, '')) : null;
        if (idxHum >= 0) {
          var hum = _numLocal((cols[idxHum] || '').replace(/^"|"$/g, ''));
          if (isFinite(hum) && hum > 4 && hum < 45) humedades.push(hum);
        }
        puntos.push({ lat: isFinite(lat) ? lat : null, lon: isFinite(lon) ? lon : null, rawY: val });
      }
    }

    if (!puntos.length) return { ok: false, error: 'No se encontraron valores numéricos de rendimiento válidos' };

    // Auto-detectar unidad (kg/ha, qq/ha o t/ha) usando la mediana
    var rawSorted = puntos.map(function (p) { return p.rawY; }).sort(function (a, b) { return a - b; });
    var medRaw = rawSorted[Math.floor(rawSorted.length / 2)];
    var divisor = 1;
    var unidadDetectada = 't/ha';
    if (medRaw > 250) { divisor = 1000; unidadDetectada = 'kg/ha'; }
    else if (medRaw > 18) { divisor = 10; unidadDetectada = 'qq/ha'; }

    var validos = puntos.map(function (p) {
      return { lat: p.lat, lon: p.lon, rinde: p.rawY / divisor };
    }).filter(function (p) { return p.rinde > 0.15 && p.rinde <= 25; });

    if (!validos.length) return { ok: false, error: 'Los valores de rendimiento quedaron fuera de rango físico (0.15–25 t/ha)' };

    var vals = validos.map(function (p) { return p.rinde; }).sort(function (a, b) { return a - b; });
    var n = vals.length;
    var suma = vals.reduce(function (a, b) { return a + b; }, 0);
    var prom = suma / n;
    var varianza = vals.reduce(function (a, v) { return a + Math.pow(v - prom, 2); }, 0) / n;
    var desv = Math.sqrt(varianza);
    var cvPct = prom > 0 ? Math.round((desv / prom) * 100) : 0;

    var p20 = vals[Math.floor(n * 0.20)];
    var p33 = vals[Math.floor(n * 0.33)];
    var p50 = vals[Math.floor(n * 0.50)];
    var p67 = vals[Math.floor(n * 0.67)];
    var p80 = vals[Math.floor(n * 0.80)];

    // Ambientación en 3 zonas de productividad (Alta / Media / Baja)
    var zAlta = [], zMedia = [], zBaja = [];
    validos.forEach(function (p) {
      if (p.rinde >= p67) { p.zona = 'alta'; zAlta.push(p.rinde); }
      else if (p.rinde >= p33) { p.zona = 'media'; zMedia.push(p.rinde); }
      else { p.zona = 'baja'; zBaja.push(p.rinde); }
    });
    var avg = function (arr) { return arr.length ? Math.round((arr.reduce(function (a, b) { return a + b; }, 0) / arr.length) * 100) / 100 : 0; };

    // Muestreo compacto (máx 120 puntos) para persistir sin inflar localStorage ni Supabase
    var step = Math.max(1, Math.floor(n / 120));
    var muestra = [];
    for (var k = 0; k < n && muestra.length < 120; k += step) {
      var pt = validos[k];
      if (pt.lat != null && pt.lon != null) {
        muestra.push({ lat: Math.round(pt.lat * 100000) / 100000, lon: Math.round(pt.lon * 100000) / 100000, rinde: Math.round(pt.rinde * 100) / 100, zona: pt.zona });
      }
    }

    var humProm = humedades.length
      ? Math.round((humedades.reduce(function (a, b) { return a + b; }, 0) / humedades.length) * 10) / 10
      : null;

    return {
      ok: true,
      archivo: String(nombreArchivo || 'mapa-rinde'),
      unidadDetectada: unidadDetectada,
      puntosValidos: n,
      promedioTha: Math.round(prom * 100) / 100,
      promedioQqHa: Math.round(prom * 100) / 10,
      desvioTha: Math.round(desv * 100) / 100,
      cvPct: cvPct,
      p20Tha: Math.round(p20 * 100) / 100,
      p50Tha: Math.round(p50 * 100) / 100,
      p80Tha: Math.round(p80 * 100) / 100,
      humedadProm: humProm,
      zonas: {
        alta:  { pctSup: Math.round((zAlta.length / n) * 100),  rindeTha: avg(zAlta)  },
        media: { pctSup: Math.round((zMedia.length / n) * 100), rindeTha: avg(zMedia) },
        baja:  { pctSup: Math.round((zBaja.length / n) * 100),  rindeTha: avg(zBaja)  }
      },
      muestra: muestra,
      generadoAt: new Date().toISOString()
    };
  }

  // ── 4. EFECTO DOMINÓ: CERRAR CAMPAÑA DEL LOTE ──────────────
  function cerrarCampanaLote(loteId, datos) {
    var lote = _getLote(loteId);
    if (!lote) return { ok: false, error: 'Lote no encontrado' };
    datos = datos || {};
    var d = lote.data || (lote.data = {});
    var fin = evaluarFinDeCiclo(lote);
    var cultivo = datos.cultivo || (fin && fin.cultivo) || d.cultivo || 'Cultivo';
    var cultKey = _normCultKey(cultivo);
    var cultLabel = _cultivoLabel(cultKey) || cultivo;
    var grupo = datos.grupo || (fin && fin.grupo) || _grupoDeCultivo(cultKey);
    var fechaCosecha = datos.fechaCosecha || new Date().toISOString().slice(0, 10);
    var fechaSiembra = datos.fechaSiembra || (fin && fin.fechaSiembra) || d.fechaSiembraReal || d.fecha || '';
    var rindeTha = parseFloat(datos.rindeTha);
    if (!isFinite(rindeTha) || rindeTha <= 0) rindeTha = 0;
    var rindeQq = Math.round(rindeTha * 100) / 10;
    var humedad = parseFloat(datos.humedad);
    var precioUsdTon = parseFloat(datos.precioUsdTon) || 0;
    var precioQq = precioUsdTon > 0 ? Math.round((precioUsdTon / 10) * 100) / 100 : 0;
    var extraccion = rindeTha > 0 ? calcularExtraccionGrano(cultLabel, rindeTha) : null;
    var mapaRinde = datos.mapaRinde && datos.mapaRinde.ok ? datos.mapaRinde : null;

    // 1) Registrar última cosecha e historial en el lote
    var registro = {
      id: 'cos_' + Date.now(),
      cultivo: cultLabel,
      grupo: grupo,
      fechaSiembra: fechaSiembra,
      fechaCosecha: fechaCosecha,
      rindeTha: rindeTha,
      rindeQqHa: rindeQq,
      humedad: isFinite(humedad) ? humedad : null,
      precioUsdTon: precioUsdTon || null,
      extraccionNpk: extraccion,
      mapaRinde: mapaRinde ? {
        archivo: mapaRinde.archivo,
        puntosValidos: mapaRinde.puntosValidos,
        cvPct: mapaRinde.cvPct,
        zonas: mapaRinde.zonas
      } : null,
      notas: String(datos.notas || '').trim(),
      cerradaAt: new Date().toISOString()
    };
    d.ultimaCosecha = registro;
    var hist = Array.isArray(d.historialCosechas) ? d.historialCosechas.slice() : [];
    hist.unshift(registro);
    d.historialCosechas = hist.slice(0, 15);

    // 2) Guardar ambientación real si vino mapa de rendimiento (alimenta Siembra Variable)
    if (mapaRinde) {
      d.ambientesRinde = {
        cultivoOrigen: cultLabel,
        fechaCosecha: fechaCosecha,
        promedioTha: mapaRinde.promedioTha,
        cvPct: mapaRinde.cvPct,
        zonas: mapaRinde.zonas,
        muestra: mapaRinde.muestra,
        generadoAt: mapaRinde.generadoAt
      };
    }

    // 3) Fijar automáticamente el cultivo cosechado como ANTECESOR de la campaña entrante
    d.antecesor = cultLabel;
    if (Array.isArray(d.rotacion) && d.rotacion.length) {
      if (d.rotacion[0] !== cultLabel) {
        d.rotacion = [cultLabel].concat(d.rotacion.slice(0, 4));
      }
    }

    // 4) Archivar en historial-campanas.js (localStorage compatible)
    try {
      var uid = (window.AM_SESION && window.AM_SESION.id) ? window.AM_SESION.id : 'local';
      var safe = function (v) { return String(v || 'local').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80); };
      var lsKey = 'am_campanas_hist_' + safe(uid) + '_' + safe(lote.id);
      var arr = [];
      try { arr = JSON.parse(localStorage.getItem(lsKey) || '[]'); } catch (_) {}
      if (!Array.isArray(arr)) arr = [];
      var rendP50 = parseFloat((d.rendimientoProyectado && d.rendimientoProyectado.p50) || localStorage.getItem('am_rend_pred_p50') || 0) || 0;
      arr.unshift({
        id: Date.now(),
        lote: lote.nombre || 'Lote',
        cultivo: cultLabel,
        fechaSiem: fechaSiembra,
        fechaCosecha: fechaCosecha,
        enso: (d.calcKeys && d.calcKeys.am_enso_fase) || d['hub-enso-fase'] || 'neutro',
        etapa: 'Cosechado',
        pctCiclo: 100,
        diasEstres: parseInt((d.calcKeys && d.calcKeys.am_hidrico_dias_estres) || 0, 10) || 0,
        aguaPct: (lote._hidricoLive && lote._hidricoLive.pct) || 0,
        rendP50: rendP50,
        rendReal: rindeQq,
        precioQq: precioQq,
        ts: Date.now()
      });
      localStorage.setItem(lsKey, JSON.stringify(arr.slice(0, 10)));
    } catch (_) {}

    // 5) Liberar el ciclo cerrado para que no quede como "cultivo fantasma"
    d.faseGrupos = d.faseGrupos || {};
    d.faseGrupos[grupo] = 'planificacion';
    if (d.siembraRealizada && d.siembraRealizada[grupo]) {
      delete d.siembraRealizada[grupo];
    }
    if (d.planificacionSiembra && d.planificacionSiembra[grupo]) {
      d.planificacionSiembra[grupo] = {};
    }
    // Si no queda otro grupo sembrado activo, limpiar cultivo/fecha legacy para dejar el lote en barbecho listo
    var otroGrupo = grupo === 'invierno' ? 'verano' : 'invierno';
    var otroActivo = d.siembraRealizada && d.siembraRealizada[otroGrupo] && d.siembraRealizada[otroGrupo].fecha;
    if (otroActivo) {
      d.cultivo = d.siembraRealizada[otroGrupo].cultivo || '';
      d.fecha = d.siembraRealizada[otroGrupo].fecha || '';
      d.fechaSiembra = d.fecha;
      d.fechaSiembraReal = d.fecha;
    } else {
      d.cultivo = '';
      d.fecha = '';
      d.fechaSiembra = '';
      d.fechaSiembraReal = '';
      if (d.calcKeys) {
        delete d.calcKeys.am_siembra_cultivo;
        delete d.calcKeys.am_siembra_fecha;
        delete d.calcKeys.am_fen_pct_ciclo;
        delete d.calcKeys.am_fen_etapa_hoy;
      }
    }
    delete d.cierrePostergadoHasta;

    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();

    // 6) Registrar en Bitácora
    if (typeof window.amBitacoraAgregar === 'function') {
      var notaBit = '🏁 Campaña cerrada (' + cultLabel + ' · cosecha ' + fechaCosecha + ')'
        + (rindeTha > 0 ? ' · Rinde real: ' + rindeTha.toFixed(2) + ' t/ha (' + rindeQq + ' qq/ha)' : '')
        + (extraccion ? ' · Extracción P: ' + extraccion.P_kgHa + ' kg/ha, N: ' + extraccion.N_kgHa + ' kg/ha' : '')
        + (mapaRinde ? ' · Mapa de rinde importado (CV ' + mapaRinde.cvPct + '%, 3 ambientes)' : '')
        + ' · Antecesor fijado automáticamente.';
      window.amBitacoraAgregar({
        tipo: 'cosecha',
        loteId: lote.id,
        loteNombre: lote.nombre || 'Lote',
        cultivo: cultLabel,
        nota: notaBit
      });
    }

    if (typeof window.amToast === 'function') {
      window.amToast('✅ ' + cultLabel + ' cerrado en ' + (lote.nombre || 'lote') + ' · Antecesor actualizado', 'ok');
    }
    if (typeof window.dlRefrescar === 'function') window.dlRefrescar();
    if (typeof window.histCampRender === 'function') { try { window.histCampRender(); } catch (_) {} }
    return { ok: true, registro: registro };
  }

  function postergarCierre(loteId, dias) {
    var lote = _getLote(loteId);
    if (!lote) return;
    lote.data = lote.data || {};
    var dt = new Date();
    dt.setDate(dt.getDate() + (parseInt(dias, 10) || 15));
    lote.data.cierrePostergadoHasta = dt.toISOString().slice(0, 10);
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amToast === 'function') window.amToast('Aviso postergado ' + (dias || 15) + ' días', 'ok');
    if (typeof window.dlRefrescar === 'function') window.dlRefrescar();
  }

  // ── 5. MODAL DE CIERRE EN 30 SEGUNDOS + DRAG&DROP MAPA ─────
  var _mapaPendiente = null;

  function abrirModalCierre(loteId) {
    var lote = _getLote(loteId);
    if (!lote) return;
    _mapaPendiente = null;
    var old = document.getElementById('am-cierre-modal');
    if (old) old.remove();

    var fin = evaluarFinDeCiclo(lote);
    var d = lote.data || {};
    var cultivo = (fin && fin.cultivo) || d.cultivo || 'Cultivo';
    var hoyIso = new Date().toISOString().slice(0, 10);
    var fob = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cultivo) : null;
    var precioDef = fob && fob.disponible ? fob.disponible : '';

    var html = '<div id="am-cierre-modal" onclick="if(event.target===this)this.remove()" style="position:fixed;inset:0;z-index:2147483100;background:rgba(8,16,11,.82);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:1rem;overflow-y:auto">'
      + '<div style="width:min(560px,96vw);max-height:92vh;overflow-y:auto;background:#102218;border:1px solid rgba(109,191,130,.35);border-radius:16px;padding:1.25rem 1.35rem;color:#F5F0E6;box-shadow:0 24px 80px rgba(0,0,0,.5)">'
      +   '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.75rem;margin-bottom:1rem">'
      +     '<div>'
      +       '<div style="font-size:.66rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#F0CF82">🏁 Cierre de campaña · ' + _esc(lote.nombre) + '</div>'
      +       '<div style="font-family:\'DM Serif Display\',serif;font-size:1.35rem;margin-top:.15rem">Registrar cosecha de ' + _esc(cultivo) + '</div>'
      +       '<div style="font-size:.74rem;color:rgba(237,224,196,.68);margin-top:.15rem">Archiva el historial, fija <strong>' + _esc(cultivo) + '</strong> como antecesor y calcula reposición de nutrientes.</div>'
      +     '</div>'
      +     '<button type="button" onclick="document.getElementById(\'am-cierre-modal\').remove()" style="background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);color:#F5F0E6;width:32px;height:32px;border-radius:50%;cursor:pointer;font-weight:800">✕</button>'
      +   '</div>'
      // Importador de mapa de rendimiento
      +   '<div class="am-cierre-drop" onclick="document.getElementById(\'am-cierre-file\').click()" style="margin-bottom:.95rem">'
      +     '<input type="file" id="am-cierre-file" accept=".csv,.txt,.geojson,.json" style="display:none" onchange="window.amCierreProcesarArchivo(this)">'
      +     '<div style="font-size:.82rem;font-weight:800;color:#A8E6BB">🗺️ Subir Mapa de Rendimiento (opcional · CSV / GeoJSON)</div>'
      +     '<div style="font-size:.7rem;color:rgba(237,224,196,.62);margin-top:.2rem">Monitores John Deere, Case, Claas, AgLeader · Auto-calcula rinde real, CV% y 3 ambientes para Siembra Variable</div>'
      +     '<div id="am-cierre-mapa-res" style="margin-top:.45rem;font-size:.73rem"></div>'
      +   '</div>'
      // Campos principales
      +   '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin-bottom:.75rem">'
      +     '<div><label style="display:block;font-size:.7rem;color:rgba(237,224,196,.72);margin-bottom:.22rem">Fecha de cosecha</label>'
      +       '<input id="am-cierre-fecha" type="date" value="' + hoyIso + '" style="width:100%;padding:.48rem .6rem;border-radius:8px;background:#0b1911;color:#F5F0E6;border:1px solid rgba(109,191,130,.32);color-scheme:dark"></div>'
      +     '<div><label style="display:block;font-size:.7rem;color:rgba(237,224,196,.72);margin-bottom:.22rem">Rendimiento real (t/ha)</label>'
      +       '<input id="am-cierre-rinde" type="number" step="0.1" min="0" max="25" placeholder="Ej: 4.2" oninput="window.amCierreActualizarNpk(\'' + _esc(cultivo) + '\')" style="width:100%;padding:.48rem .6rem;border-radius:8px;background:#0b1911;color:#F5F0E6;border:1px solid rgba(109,191,130,.32)"></div>'
      +     '<div><label style="display:block;font-size:.7rem;color:rgba(237,224,196,.72);margin-bottom:.22rem">Humedad grano (% · opc.)</label>'
      +       '<input id="am-cierre-hum" type="number" step="0.5" min="5" max="40" placeholder="Ej: 13.5" style="width:100%;padding:.48rem .6rem;border-radius:8px;background:#0b1911;color:#F5F0E6;border:1px solid rgba(109,191,130,.32)"></div>'
      +     '<div><label style="display:block;font-size:.7rem;color:rgba(237,224,196,.72);margin-bottom:.22rem">Precio venta (USD/t · opc.)</label>'
      +       '<input id="am-cierre-precio" type="number" step="1" min="0" value="' + _esc(precioDef) + '" placeholder="USD/t" style="width:100%;padding:.48rem .6rem;border-radius:8px;background:#0b1911;color:#F5F0E6;border:1px solid rgba(109,191,130,.32)"></div>'
      +   '</div>'
      +   '<div id="am-cierre-npk-preview" style="display:none;margin-bottom:.75rem;padding:.55rem .75rem;border-radius:10px;background:rgba(109,191,130,.1);border:1px solid rgba(109,191,130,.28);font-size:.73rem;color:#DDF6E4"></div>'
      +   '<div style="margin-bottom:.95rem"><label style="display:block;font-size:.7rem;color:rgba(237,224,196,.72);margin-bottom:.22rem">Notas de cierre (malezas, rastrojo, piso, calidad)</label>'
      +     '<input id="am-cierre-notas" type="text" placeholder="Ej: Buen rastrojo parejo, algo de rama negra en cabecera norte" style="width:100%;padding:.48rem .6rem;border-radius:8px;background:#0b1911;color:#F5F0E6;border:1px solid rgba(109,191,130,.32)"></div>'
      +   '<div style="display:flex;justify-content:flex-end;gap:.55rem;flex-wrap:wrap">'
      +     '<button type="button" class="dl-cierre-btn-sec" onclick="document.getElementById(\'am-cierre-modal\').remove()">Cancelar</button>'
      +     '<button type="button" class="dl-cierre-btn" onclick="window.amCierreConfirmarUI(\'' + _esc(lote.id) + '\',\'' + _esc(cultivo) + '\',\'' + _esc((fin && fin.grupo) || '') + '\')">✅ Confirmar cosecha y cerrar campaña</button>'
      +   '</div>'
      + '</div></div>';

    document.body.insertAdjacentHTML('beforeend', html);
  }

  window.amCierreActualizarNpk = function (cultivo) {
    var r = parseFloat((document.getElementById('am-cierre-rinde') || {}).value);
    var box = document.getElementById('am-cierre-npk-preview');
    if (!box) return;
    var ext = calcularExtraccionGrano(cultivo, r);
    if (!ext) { box.style.display = 'none'; return; }
    box.style.display = 'block';
    box.innerHTML = '⚗️ <strong>Extracción estimada en grano (' + ext.rindeTha + ' t/ha):</strong> '
      + 'N <strong>' + ext.N_kgHa + ' kg</strong> · P <strong>' + ext.P_kgHa + ' kg</strong> · K <strong>' + ext.K_kgHa + ' kg</strong> · S <strong>' + ext.S_kgHa + ' kg/ha</strong> (se guarda para reposición en Nutrición).';
  };

  window.amCierreProcesarArchivo = function (inputEl) {
    var file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    var resEl = document.getElementById('am-cierre-mapa-res');
    if (resEl) resEl.innerHTML = '⏳ Analizando mapa de rendimiento...';
    var reader = new FileReader();
    reader.onload = function (ev) {
      var parsed = parseMapaRendimiento(ev.target.result, file.name);
      if (!parsed.ok) {
        _mapaPendiente = null;
        if (resEl) resEl.innerHTML = '<span style="color:#F5896B">⚠️ ' + _esc(parsed.error) + '</span>';
        return;
      }
      _mapaPendiente = parsed;
      var rInp = document.getElementById('am-cierre-rinde');
      if (rInp) { rInp.value = parsed.promedioTha; rInp.dispatchEvent(new Event('input')); }
      var hInp = document.getElementById('am-cierre-hum');
      if (hInp && parsed.humedadProm && !hInp.value) hInp.value = parsed.humedadProm;
      if (resEl) {
        resEl.innerHTML = '<span style="color:#8DD8A0">✅ <strong>' + _esc(parsed.archivo) + '</strong> (' + parsed.puntosValidos + ' pts · ' + parsed.unidadDetectada + ')</span><br>'
          + 'Promedio <strong>' + parsed.promedioTha + ' t/ha</strong> · CV <strong>' + parsed.cvPct + '%</strong> · '
          + 'Ambientes: Alta ' + parsed.zonas.alta.rindeTha + ' t (' + parsed.zonas.alta.pctSup + '%) · Media ' + parsed.zonas.media.rindeTha + ' t · Baja ' + parsed.zonas.baja.rindeTha + ' t';
      }
    };
    reader.readAsText(file);
  };

  window.amCierreConfirmarUI = function (loteId, cultivo, grupo) {
    var res = cerrarCampanaLote(loteId, {
      cultivo: cultivo,
      grupo: grupo || undefined,
      fechaCosecha: (document.getElementById('am-cierre-fecha') || {}).value,
      rindeTha: (document.getElementById('am-cierre-rinde') || {}).value,
      humedad: (document.getElementById('am-cierre-hum') || {}).value,
      precioUsdTon: (document.getElementById('am-cierre-precio') || {}).value,
      notas: (document.getElementById('am-cierre-notas') || {}).value,
      mapaRinde: _mapaPendiente
    });
    if (res && res.ok) {
      _mapaPendiente = null;
      var m = document.getElementById('am-cierre-modal');
      if (m) m.remove();
    }
  };

  // ── 6. RENDER DE BANNERS (Mis Lotes, Hub, Monitoreo) ───────
  function renderBannerFinCiclo(lote, modo) {
    var fin = evaluarFinDeCiclo(lote);
    if (!fin) return '';
    var lId = _esc(lote.id);
    if (modo === 'card') {
      return '<div class="dl-cierre-banner-card" onclick="event.stopPropagation();window.amAbrirModalCierreCampana(\'' + lId + '\')" title="Registrar cosecha y cerrar ciclo">'
        + '<span>🌾 <strong>' + _esc(fin.cultivo) + '</strong> ' + fin.pctCiclo + '% (' + fin.dias + ' d) · ¿Ya cosechaste?</span>'
        + '<strong style="color:#8DD8A0;white-space:nowrap">Cerrar →</strong>'
        + '</div>';
    }
    return '<div class="dl-cierre-banner">'
      + '<div>'
      +   '<div style="font-size:.86rem;font-weight:800;color:#F4D694">🌾 ' + _esc(fin.cultivo) + ' ' + (fin.vencido ? 'completó su ciclo' : 'está llegando a cosecha') + ' (' + fin.pctCiclo + '% · ' + fin.dias + ' días desde ' + _esc(fin.fechaSiembra) + ')</div>'
      +   '<div style="font-size:.74rem;color:rgba(237,224,196,.75);margin-top:.15rem">Registrá el rinde real o subí el mapa de cosechadora para actualizar el antecesor, la ambientación y la reposición de nutrientes.</div>'
      + '</div>'
      + '<div style="display:flex;gap:.45rem;flex-wrap:wrap">'
      +   '<button type="button" class="dl-cierre-btn" onclick="window.amAbrirModalCierreCampana(\'' + lId + '\')">✅ Registrar cosecha y cerrar</button>'
      +   '<button type="button" class="dl-cierre-btn-sec" onclick="window.amPostergarCierreCampana(\'' + lId + '\',15)">⏳ Sigue en pie (+15 d)</button>'
      + '</div>'
      + '</div>';
  }

  function renderResumenUltimaCosecha(lote) {
    var uc = lote && lote.data && lote.data.ultimaCosecha;
    if (!uc) return '';
    var amb = lote.data.ambientesRinde;
    var antRaw = lote.data.antecesor;
    var antActivo = (antRaw && antRaw !== 'no_se' && antRaw !== 'ninguno') ? antRaw : uc.cultivo;
    var difiereAnt = antActivo && uc.cultivo && String(antActivo).toLowerCase() !== String(uc.cultivo).toLowerCase();
    var pillTxt = difiereAnt ? ('Antecesor activo: ' + _esc(antActivo)) : ('Antecesor: ' + _esc(antActivo));
    var pillStyle = difiereAnt
      ? 'font-size:.7rem;font-weight:700;color:#9CD6FA;background:rgba(79,195,247,.14);border:1px solid rgba(79,195,247,.35);padding:.22rem .65rem;border-radius:999px'
      : 'font-size:.7rem;font-weight:700;color:#8DD8A0;background:rgba(109,191,130,.14);border:1px solid rgba(109,191,130,.3);padding:.22rem .65rem;border-radius:999px';
    return '<div class="dlw-panel" style="margin-top:.9rem;border-color:rgba(109,191,130,.24)">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap">'
      +   '<div>'
      +     '<div class="dlw-panel-titulo" style="margin:0">🏁 Última cosecha cerrada · ' + _esc(uc.cultivo) + ' (' + _esc(uc.fechaCosecha || '') + ')</div>'
      +     '<div class="dlw-meta" style="margin-top:.22rem">'
      +       (uc.rindeTha ? 'Rinde real: <strong style="color:#8DD8A0">' + uc.rindeTha + ' t/ha</strong> (' + uc.rindeQqHa + ' qq/ha)' : 'Cerrada sin rinde cargado')
      +       (uc.extraccionNpk ? ' · Extracción grano: P <strong>' + uc.extraccionNpk.P_kgHa + ' kg/ha</strong> · N ' + uc.extraccionNpk.N_kgHa + ' kg/ha' : '')
      +       (amb ? ' · 🗺️ Ambientación 3 zonas lista (CV ' + amb.cvPct + '%)' : '')
      +     '</div>'
      +   '</div>'
      +   '<span style="' + pillStyle + '">' + pillTxt + '</span>'
      + '</div></div>';
  }

  window.amEvaluarFinDeCiclo = evaluarFinDeCiclo;
  window.amCalcularExtraccionGrano = calcularExtraccionGrano;
  window.amParseMapaRendimiento = parseMapaRendimiento;
  window.amCerrarCampanaLote = cerrarCampanaLote;
  window.amPostergarCierreCampana = postergarCierre;
  window.amAbrirModalCierreCampana = abrirModalCierre;
  window.amRenderBannerFinCiclo = renderBannerFinCiclo;
  window.amRenderResumenUltimaCosecha = renderResumenUltimaCosecha;
})();
