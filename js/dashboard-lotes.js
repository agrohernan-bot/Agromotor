// ════════════════════════════════════════════════════════
// AGROMOTOR — dashboard-lotes.js
// Nueva UX: Grid de tarjetas de lotes + Lote Hub + Hubs de módulos
// Corre sobre la arquitectura existente sin modificarla.
// ════════════════════════════════════════════════════════

(function () {
  'use strict';

  // ── ESTADOS DE LOTE ──────────────────────────────────
  var ESTADOS = {
    vacio:        { label: 'Sin datos',       dot: 'rgba(237,224,196,.3)',  texto: '#EDE0C4' },
    planificando: { label: 'Planificando',    dot: '#7AAEF5',               texto: '#7AAEF5' },
    sembrado:     { label: 'Sembrado',        dot: '#6DBF82',               texto: '#6DBF82' },
    creciendo:    { label: 'En crecimiento',  dot: '#3A7A4A',               texto: '#6DBF82' },
    cosechando:   { label: 'Cosechando',      dot: '#C8A255',               texto: '#C8A255' },
  };

  // ── MÓDULOS COMUNES A PLANIFICACIÓN GRUESA Y FINA ─────
  // Ambas secciones tienen los mismos módulos; la diferencia
  // está en los cultivos que evalúa el score (invierno vs verano).
  var MOD_PLAN_COMUN = [
    { mod: 'cultivares',       emoji: '🌾', titulo: 'Cultivares RECSO/INTA',   desc: 'Ranking de cultivares por zona y ciclo' },
    { mod: 'suelo',            emoji: '🌍', titulo: 'Suelo P/K/Zn',           desc: 'Análisis de suelo · IDECOR · OLM · SoilGrids ISRIC' },
    { mod: 'hidrico',          emoji: '💧', titulo: 'Balance hídrico',         desc: 'ETC FAO + ENSO/NOAA + proyección de lluvias' },
    { mod: 'nutricion',        emoji: '🌿', titulo: 'Nutrición N/P/K',         desc: 'Balance nutricional — tablas Echeverría & García INTA' },
    { mod: 'siembra',          emoji: '🌱', titulo: 'Condiciones de siembra',  desc: 'Línea de humedad 0–15 cm · profundidad · calibrador' },
    { mod: 'siembra-variable', emoji: '🗺', titulo: 'Siembra variable',        desc: 'Ambientes por zona · prescripción · shapefile export' },
    { mod: 'donde-comprar',    emoji: '📍', titulo: 'Dónde comprar',           desc: 'Distribuidores e insumos cercanos al lote' },
    { mod: 'fen-plan',         emoji: '📅', titulo: 'Simular fenología',       desc: 'Predicción de estadios con corrección ENSO/NOAA' },
    { mod: 'economia',         emoji: '💰', titulo: 'Presupuesto de campaña',  desc: 'Costos de insumos, maquinaria y labores' },
    { mod: 'maquinaria',       emoji: '🚜', titulo: 'Maquinaria',              desc: 'Inventario y costos de maquinaria propia o contratada' },
    { mod: 'rotacion',         emoji: '🔄', titulo: 'Rotación',                desc: 'Planificación de rotación multiañal de cultivos' },
    { mod: 'hist-campanas',    emoji: '📊', titulo: 'Historial de campañas',   desc: 'Comparativo entre campañas anteriores del lote' },
  ];

  // ── MAPA DE SECCIONES ─────────────────────────────────
  var SECCIONES = {
    plangruesa: {
      titulo: 'Planificación Gruesa',
      emoji:  '🌽',
      desc:   'Soja · Maíz · Girasol · Sorgo — cultivos de verano',
      color:  '#2A5A8C',
      grupo:  'verano',
      modulos: MOD_PLAN_COMUN,
    },
    planfina: {
      titulo: 'Planificación Fina',
      emoji:  '🌾',
      desc:   'Trigo · Cebada · Colza — cultivos de invierno',
      color:  '#1E4D2B',
      grupo:  'invierno',
      modulos: MOD_PLAN_COMUN,
    },
    monitoreo: {
      titulo: 'Monitoreo',
      emoji:  '📡',
      desc:   'Clima · Fenología · Plagas · Enfermedades · Pulverización · Malezas · NDVI · Cosecha',
      color:  '#7B3F00',
      modulos: [
        { mod: 'siembra',          emoji: '🌱', titulo: 'Condiciones de siembra',   desc: 'Verificar aptitud de suelo y clima antes de sembrar' },
        { mod: 'fen-seg',          emoji: '🌿', titulo: 'Fenología en tiempo real', desc: 'Estadio actual · días transcurridos · % ciclo completado' },
        { mod: 'plagas',           emoji: '🐛', titulo: 'Plagas',                   desc: 'Umbrales de acción y favorabilidad climática por zona' },
        { mod: 'alerta-sanitaria', emoji: '🦠', titulo: 'Enfermedades',             desc: 'Alertas sanitarias por cultivo/región — umbrales INTA' },
        { mod: 'pulverizacion',    emoji: '💦', titulo: 'Ventanas de pulverización', desc: 'Análisis climatológico para aplicaciones fitosanitarias' },
        { mod: 'malezas',          emoji: '🌿', titulo: 'Malezas',                  desc: 'Manejo integrado de malezas resistentes' },
        { mod: 'mapa',             emoji: '🛰', titulo: 'Mapa / Imágenes satelitales', desc: 'Visualización geográfica del lote y capas satelitales' },
        { mod: 'economia',         emoji: '💰', titulo: 'Margen bruto real',         desc: 'Seguimiento del margen en tiempo real vs. presupuesto' },
        { mod: 'cosecha',          emoji: '🌾', titulo: 'Cosecha',                  desc: 'Estimación de rendimiento y logística de cosecha' },
        { mod: 'bitacora',         emoji: '📓', titulo: 'Bitácora de labores',       desc: 'Registro cronológico de todas las labores del lote' },
        { mod: 'huella-carbono',   emoji: '🌍', titulo: 'Huella de carbono',         desc: 'Cálculo de emisiones CO₂ del lote en la campaña' },
        { mod: 'arroz',            emoji: '💧', titulo: 'Arroz Pro · Lámina & Bombeo', desc: 'MNDWI Sentinel-2 real, focos secos GPS, frío R2–R4, Pyricularia y economía cáscara' },
      ]
    }
  };

  // ── ESTADO INTERNO ────────────────────────────────────
  var _loteAbierto = null;
  var _seccionAbierta = null;
  var _modContext = null;
  var _climaCache = {};
  var _hubDataCache = {};  // keyed by loteId_month
  var _hydricAutoCache = {};
  var _ensoProbSolicitado = false;
  var _mapaInstances = {};
  var _dlClienteFiltro = null;
  var _dlBuscarQuery = '';
  window._dlSetBuscar = function (q) { _dlBuscarQuery = String(q || ''); renderCards(); };

  var CULTIVOS_CAMPANA = {
    planfina: ['Trigo', 'Cebada', 'Colza'],
    plangruesa: ['Soja', 'Maíz', 'Girasol', 'Sorgo']
  };

  var VENTANAS_CAMPANA = {
    Trigo: {
      pampeana_norte: { primera:'1-jun al 30-jun', segunda:'1-jul al 20-jul', temprana:'15-may al 31-may', tardia:'21-jul al 10-ago' },
      pampeana_sur:   { primera:'1-may al 31-may', segunda:'1-jun al 30-jun', temprana:'15-abr al 30-abr', tardia:'1-jul al 20-jul' },
      semiarida:      { primera:'1-jun al 30-jun', segunda:'1-jul al 20-jul', temprana:'15-may al 31-may', tardia:'21-jul al 10-ago' },
      nea:            { primera:'15-jun al 15-jul', segunda:'16-jul al 10-ago', temprana:'1-jun al 14-jun', tardia:'11-ago al 31-ago' },
      noa:            { primera:'1-jun al 31-jul', segunda:'1-ago al 31-ago', temprana:'15-may al 31-may', tardia:'1-sep al 20-sep' }
    },
    Cebada: {
      pampeana_norte: { primera:'15-jun al 10-jul', segunda:'11-jul al 31-jul', temprana:'1-jun al 14-jun', tardia:'1-ago al 15-ago' },
      pampeana_sur:   { primera:'1-jun al 30-jun', segunda:'1-jul al 31-jul', temprana:'15-may al 31-may', tardia:'1-ago al 15-ago' },
      semiarida:      { primera:'15-jun al 10-jul', segunda:'11-jul al 31-jul', temprana:'1-jun al 14-jun', tardia:'1-ago al 15-ago' },
      nea:            { primera:'15-jun al 15-jul', segunda:'16-jul al 15-ago', temprana:'1-jun al 14-jun', tardia:'16-ago al 31-ago' },
      noa:            { primera:'15-jun al 31-jul', segunda:'1-ago al 31-ago', temprana:'1-jun al 14-jun', tardia:'1-sep al 30-sep' }
    },
    Colza: {
      pampeana_norte: { primera:'1-abr al 30-abr', segunda:'1-may al 15-may', temprana:'15-mar al 31-mar', tardia:'16-may al 15-jun' },
      pampeana_sur:   { primera:'1-mar al 30-abr', segunda:'1-may al 15-may', temprana:'15-feb al 28-feb', tardia:'16-may al 31-may' },
      semiarida:      { primera:'1-abr al 30-abr', segunda:'1-may al 15-may', temprana:'15-mar al 31-mar', tardia:'16-may al 15-jun' },
      nea: null,
      noa: null
    },
    Soja: {
      pampeana_norte: { primera:'15-oct al 30-nov', segunda:'1-dic al 15-ene', temprana:'1-oct al 14-oct', tardia:'16-ene al 28-feb' },
      pampeana_sur:   { primera:'1-nov al 30-nov', segunda:'1-dic al 31-dic', temprana:'15-oct al 31-oct', tardia:'1-ene al 31-ene' },
      semiarida:      { primera:'1-nov al 30-nov', segunda:'1-dic al 15-ene', temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
      nea:            { primera:'1-oct al 30-nov', segunda:'1-dic al 15-ene', temprana:'15-sep al 30-sep', tardia:'16-ene al 28-feb' },
      noa:            { primera:'1-oct al 15-nov', segunda:'16-nov al 31-dic', temprana:'15-sep al 30-sep', tardia:'1-ene al 31-ene' }
    },
    'Maíz': {
      pampeana_norte: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 31-dic' },
      pampeana_sur:   { primera:'1-oct al 15-nov', segunda:'16-nov al 30-nov', temprana:'15-sep al 30-sep', tardia:'1-dic al 15-dic' },
      semiarida:      { primera:'1-oct al 15-nov', segunda:'16-nov al 30-nov', temprana:'15-sep al 30-sep', tardia:'1-dic al 15-dic' },
      nea:            { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 15-dic' },
      noa:            { primera:'1-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'15-ago al 31-ago', tardia:'1-dic al 15-dic' }
    },
    Girasol: {
      pampeana_norte: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 15-dic' },
      pampeana_sur:   { primera:'1-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'15-ago al 31-ago', tardia:'1-dic al 15-dic' },
      semiarida:      { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 15-dic' },
      nea:            { primera:'1-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'15-ago al 31-ago', tardia:'1-dic al 15-dic' },
      noa:            { primera:'1-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'15-ago al 31-ago', tardia:'1-dic al 15-dic' }
    },
    Sorgo: {
      pampeana_norte: { primera:'1-nov al 15-dic', segunda:'16-dic al 15-ene', temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
      pampeana_sur:   { primera:'1-nov al 30-nov', segunda:'1-dic al 15-ene', temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
      semiarida:      { primera:'15-nov al 15-dic', segunda:'16-dic al 31-ene', temprana:'1-nov al 14-nov', tardia:'1-feb al 28-feb' },
      nea:            { primera:'1-oct al 30-nov', segunda:'1-dic al 31-ene', temprana:'15-sep al 30-sep', tardia:'1-feb al 28-feb' },
      noa:            { primera:'1-oct al 15-nov', segunda:'16-nov al 31-dic', temprana:'15-sep al 30-sep', tardia:'1-ene al 31-ene' }
    }
  };

  var MESES_CAMPANA = { ene:0, feb:1, mar:2, abr:3, may:4, jun:5, jul:6, ago:7, sep:8, oct:9, nov:10, dic:11 };

  // ── DETERMINAR ESTADO DEL LOTE ────────────────────────
  function getEstado(lote) {
    var d  = lote.data || {};
    var ck = d.calcKeys || {};
    var cultivo = d.cultivo || ck['am_siembra_cultivo'] || '';
    var fecha   = _fechaSiembraEfectiva(d, ck, cultivo);
    if (!cultivo && !fecha) return 'vacio';
    if (!fecha) return 'planificando';
    var hoy     = new Date();
    var fSiembra = new Date(fecha + 'T12:00:00');
    if (fSiembra > hoy) return 'planificando';
    var fen = (ck['am_fen_etapa_hoy'] || '').toLowerCase();
    if (!fen) return 'sembrado';
    if (/cosech|madur|granol|madurez|cosecha/.test(fen)) return 'cosechando';
    return 'creciendo';
  }

  // ── ESCAPING HTML ─────────────────────────────────────
  function esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // ── COORDENADAS DEL LOTE ─────────────────────────────
  function _normCultivoPlan(cultivo) {
    var s = String(cultivo || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch(e) {}
    if (/ma.z/.test(s)) return 'maiz';
    return s;
  }

  function _grupoPorCultivo(cultivo) {
    var c = _normCultivoPlan(cultivo);
    if (['trigo','cebada','colza'].indexOf(c) >= 0) return 'invierno';
    if (['soja','maiz','girasol','sorgo'].indexOf(c) >= 0) return 'verano';
    return '';
  }

  function _fechaSiembraEfectiva(d, ck, cultivo) {
    d = d || {};
    ck = ck || {};
    var planes = d.planificacionSiembra || {};
    var grupo = _grupoPorCultivo(cultivo || d.cultivo || ck['am_siembra_cultivo'] || '');
    var planGrupo = grupo ? (planes[grupo] || {}) : {};
    if (grupo && typeof window.amGetFechaSiembraGrupo === 'function') {
      var fechaGrupo = window.amGetFechaSiembraGrupo({ data: d }, grupo);
      if (fechaGrupo) return fechaGrupo;
    }
    var fecha = planGrupo.fechaSiembraConf || planGrupo.fechaSiembraPlan
      || d.fechaSiembraConf || d.fechaSiembraPlan || d.fechaSiembra || d.fecha || ck['am_siembra_fecha'] || ''
      || (planes.invierno && (planes.invierno.fechaSiembraConf || planes.invierno.fechaSiembraPlan)) || ''
      || (planes.verano && (planes.verano.fechaSiembraConf || planes.verano.fechaSiembraPlan)) || '';
    return (typeof window.amFechaISO === 'function') ? window.amFechaISO(fecha) : fecha;
  }

  function _coordsFromLote(lote) {
    var d = lote.data || {};
    if (Array.isArray(d.polygon) && d.polygon.length > 0) {
      var sLat = 0, sLng = 0;
      d.polygon.forEach(function(p) { sLat += p.lat; sLng += p.lng; });
      return { lat: sLat / d.polygon.length, lng: sLng / d.polygon.length };
    }
    if (d.geojson && d.geojson.geometry && Array.isArray(d.geojson.geometry.coordinates)) {
      var ring = d.geojson.geometry.coordinates[0] || [];
      if (ring.length > 0) {
        var rLat = 0, rLng = 0;
        ring.forEach(function(c) { rLat += c[1]; rLng += c[0]; });
        return { lat: rLat / ring.length, lng: rLng / ring.length };
      }
    }
    if (d.coord) {
      var parts = String(d.coord).split(',');
      if (parts.length === 2) {
        var lat = parseFloat(parts[0]), lng = parseFloat(parts[1]);
        if (!isNaN(lat) && !isNaN(lng)) return { lat: lat, lng: lng };
      }
    }
    return null;
  }

  function _normTextoLote(s) {
    s = String(s || '').toLowerCase().trim();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch(e) {}
    return s.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function _superficieLote(lote) {
    var d = lote && lote.data ? lote.data : {};
    var sup = parseFloat(d.superficie);
    if (typeof turf !== 'undefined' && d.geojson && d.geojson.geometry) {
      try {
        var areaHa = Math.round(turf.area(d.geojson) / 10000 * 10) / 10;
        if (areaHa > 0) sup = areaHa;
      } catch(_e) {}
    }
    return isNaN(sup) ? 0 : sup;
  }

  function _loteIdentidadKey(lote) {
    var d = lote && lote.data ? lote.data : {};
    var nombre = _normTextoLote(lote && lote.nombre);
    var sup = _superficieLote(lote);
    var coords = _coordsFromLote(lote);
    var coordKey = coords
      ? (Math.round(coords.lat * 1000) / 1000) + ',' + (Math.round(coords.lng * 1000) / 1000)
      : '';
    if (!nombre || (!sup && !coordKey)) return '';
    if (sup) return [nombre, Math.round(sup * 10) / 10].join('|');
    return [nombre, coordKey || _normTextoLote(d.coord || '')].join('|');
  }

  function _estadoRank(lote) {
    var estado = getEstado(lote);
    if (estado === 'creciendo' || estado === 'cosechando') return 5;
    if (estado === 'sembrado') return 4;
    if (estado === 'planificando') return 2;
    return 1;
  }

  function _loteTs(lote) {
    var d = lote && lote.data ? lote.data : {};
    return parseFloat(d.updatedAt || d.editadoAt || d.createdAt || d.ts || 0) || 0;
  }

  function _preferirLotePrincipal(a, b) {
    if (!a) return b;
    if (!b) return a;
    var ar = _estadoRank(a), br = _estadoRank(b);
    if (br !== ar) return br > ar ? b : a;
    if (String(b.id) === String(window.AM_LOTE_ACTIVO)) return b;
    if (String(a.id) === String(window.AM_LOTE_ACTIVO)) return a;
    return _loteTs(b) > _loteTs(a) ? b : a;
  }

  function _agruparLotesDuplicados(lotes) {
    var grupos = {};
    var visibles = [];
    (Array.isArray(lotes) ? lotes : []).forEach(function(lote) {
      var key = _loteIdentidadKey(lote);
      if (!key) {
        visibles.push(lote);
        return;
      }
      if (!grupos[key]) grupos[key] = { principal: lote, duplicados: [] };
      else {
        var previo = grupos[key].principal;
        var principal = _preferirLotePrincipal(previo, lote);
        if (principal === previo) grupos[key].duplicados.push(lote);
        else {
          grupos[key].principal = lote;
          grupos[key].duplicados.push(previo);
        }
      }
    });
    Object.keys(grupos).forEach(function(key) {
      var g = grupos[key];
      if (g.duplicados.length) {
        g.principal._dlDuplicados = g.duplicados.slice();
      } else if (g.principal && g.principal._dlDuplicados) {
        delete g.principal._dlDuplicados;
      }
      visibles.push(g.principal);
    });
    return visibles;
  }

  function _zonaCampana(lote) {
    var coords = _coordsFromLote(lote);
    if (!coords) return 'pampeana_norte';
    var lat = parseFloat(coords.lat);
    if (isNaN(lat)) return 'pampeana_norte';
    if (typeof window.CV_ZONAS !== 'undefined') {
      for (var z in window.CV_ZONAS) {
        if (!Object.prototype.hasOwnProperty.call(window.CV_ZONAS, z)) continue;
        var cfg = window.CV_ZONAS[z];
        if (cfg && lat >= cfg.latMin && lat <= cfg.latMax) return z;
      }
    }
    if (lat > -29) return 'noa';
    if (lat < -39) return 'pampeana_sur';
    return 'pampeana_norte';
  }

  function _parseFechaVentana(str) {
    if (!str) return null;
    var p = String(str).trim().split('-');
    var dia = parseInt(p[0], 10);
    var mes = MESES_CAMPANA[p[1] && p[1].toLowerCase()];
    return (isNaN(dia) || mes === undefined) ? null : { dia: dia, mes: mes };
  }

  function _partesVentana(str) {
    if (!str) return null;
    var p = String(str).split(' al ');
    if (p.length !== 2) return null;
    return { ini: p[0], fin: p[1] };
  }

  function _cierreCampana(secKey, zona, baseYear) {
    var cultivos = CULTIVOS_CAMPANA[secKey] || [];
    var esGruesa = secKey === 'plangruesa';
    var cierre = null;
    cultivos.forEach(function(cultivo) {
      var porZona = VENTANAS_CAMPANA[cultivo] && VENTANAS_CAMPANA[cultivo][zona];
      if (!porZona) return;
      Object.keys(porZona).forEach(function(k) {
        var partes = _partesVentana(porZona[k]);
        if (!partes) return;
        var ini = _parseFechaVentana(partes.ini);
        var fin = _parseFechaVentana(partes.fin);
        if (!ini || !fin) return;
        var finYear = baseYear;
        if (esGruesa && fin.mes <= 1) finYear += 1;
        if (!esGruesa && fin.mes < ini.mes) finYear += 1;
        var f = new Date(finYear, fin.mes, fin.dia, 23, 59, 59, 999);
        if (!cierre || f > cierre) cierre = f;
      });
    });
    return cierre;
  }

  function getCampanaPlanificacion(lote, secKey, fechaBase) {
    if (secKey !== 'planfina' && secKey !== 'plangruesa') return null;
    var hoy = fechaBase ? new Date(fechaBase) : new Date();
    if (isNaN(hoy.getTime())) hoy = new Date();
    var zona = _zonaCampana(lote);
    var year = hoy.getFullYear();

    if (secKey === 'planfina') {
      var cierreFina = _cierreCampana(secKey, zona, year);
      var campYear = cierreFina && hoy > cierreFina ? year + 1 : year;
      return {
        tipo: 'fina',
        label: String(campYear),
        clave: 'fina-' + campYear,
        zona: zona,
        cierre: cierreFina
      };
    }

    var baseYear = hoy.getMonth() <= 1 ? year - 1 : year;
    var cierreGruesa = _cierreCampana(secKey, zona, baseYear);
    if (cierreGruesa && hoy > cierreGruesa) {
      baseYear += 1;
      cierreGruesa = _cierreCampana(secKey, zona, baseYear);
    }
    return {
      tipo: 'gruesa',
      label: baseYear + '/' + (baseYear + 1),
      clave: 'gruesa-' + baseYear + '-' + (baseYear + 1),
      zona: zona,
      cierre: cierreGruesa
    };
  }

  function tituloSeccion(lote, secKey) {
    var sec = SECCIONES[secKey];
    if (!sec) return '';
    if (!lote) return sec.titulo;
    var camp = getCampanaPlanificacion(lote, secKey);
    return camp ? (sec.titulo + ' ' + camp.label) : sec.titulo;
  }

  // ── RENDER PANEL RAÍZ ─────────────────────────────────
  var _dlLastRenderKey = '';
  var _dlLastRenderHtml = '';
  var _dlRenderGen = 0;

  function renderPanel() {
    var panel = document.getElementById('mod-lotes');
    if (!panel) return;
    if (typeof window.amEnsoGetProbabilidades === 'function' && !_ensoProbSolicitado) {
      _ensoProbSolicitado = true;
      window.amEnsoGetProbabilidades(false).then(function() {
        try { renderPanel(); } catch(_) {}
      });
    }

    var nextKey = '';
    var nextHtml = '';
    if (_seccionAbierta && _loteAbierto) {
      nextKey = 'sec:' + _loteAbierto + ':' + _seccionAbierta;
      nextHtml = renderSeccion(_loteAbierto, _seccionAbierta);
    } else if (_loteAbierto) {
      nextKey = 'hub:' + _loteAbierto;
      nextHtml = renderHub(_loteAbierto);
    } else {
      nextKey = 'cards';
      nextHtml = renderCards();
    }

    // Evita pestañeos y destrucción de mini-mapas cuando varias llamadas de arranque
    // (cache local, auth, ENSO, sync) producen exactamente el mismo HTML.
    if (nextKey === _dlLastRenderKey && nextHtml === _dlLastRenderHtml && panel.innerHTML) {
      return;
    }
    _dlLastRenderKey = nextKey;
    _dlLastRenderHtml = nextHtml;
    var gen = ++_dlRenderGen;

    _destroyMiniMaps();
    panel.innerHTML = nextHtml;

    if (_seccionAbierta && _loteAbierto) {
      if (_seccionAbierta === 'monitoreo') {
        var _loteMon = _loteAbierto;
        setTimeout(function() {
          if (gen !== _dlRenderGen) return;
          _fetchHubData(_loteMon);
        }, 50);
      }
    } else if (_loteAbierto) {
      var _loteHub = _loteAbierto;
      setTimeout(function() {
        if (gen !== _dlRenderGen) return;
        _fetchLugar(_loteHub);
      }, 50);
    } else {
      var lotes = _agruparLotesDuplicados(window.AM_LOTES || []);
      setTimeout(function() {
        if (gen !== _dlRenderGen) return;
        _prefetchHydricAutomationBatch(lotes).finally(function() {
          if (gen !== _dlRenderGen) return;
          _initMiniMaps(lotes);
          _fetchClimaCards(lotes);
          _fetchSueloCards(lotes);
        });
      }, 30);
    }
    actualizarBotonVolverNuevaUX();
  }

  function actualizarBotonVolverNuevaUX() {
    var btnVolver = document.getElementById('btn-volver-dash');
    if (!btnVolver || document.body.classList.contains('dl-modo-clasico')) return;
    if (false && _seccionAbierta && _loteAbierto) { // Volver integrado en .dl-sec-header para no tapar controles flotantes
      var lote = getLote(_loteAbierto);
      var nombre = lote && lote.nombre ? lote.nombre : 'lote';
      btnVolver.classList.remove('hidden');
      btnVolver.textContent = '← Volver a ' + nombre;
      btnVolver.title = 'Volver al hub del lote';
      btnVolver.onclick = function () { window.dlAbrirLote(_loteAbierto); };
    } else {
      btnVolver.classList.add('hidden');
      btnVolver.onclick = function () {
        if (window.dlVolverAnterior) window.dlVolverAnterior();
        else if (typeof switchMod === 'function') switchMod('lotes');
      };
    }
  }

  // ══════════════════════════════════════════════════════
  // PANTALLA 1: GRID DE TARJETAS
  // ══════════════════════════════════════════════════════
  function renderCards() {
    var lotes  = window.AM_LOTES || [];
    var lotesVisibles = _agruparLotesDuplicados(lotes);
    var duplicadosOcultos = Math.max(0, lotes.length - lotesVisibles.length);
    var limite = typeof amGetLoteLimit === 'function' ? amGetLoteLimit() : 5;

    var html = '<div class="dl-page dl-page-cards">';

    // ── Cabecera ─────────────────────────────────────────
    html += '<div class="dl-page-header">';
    html +=   '<div>';
    html +=     '<h1 class="dl-page-titulo">Mis Lotes</h1>';
    // Mostrar contador solo si hay sesión activa (limite > 1 = logueado)
    var contadorTxt = (limite > 1)
      ? lotesVisibles.length + ' / ' + limite + ' lotes'
      : lotesVisibles.length + (lotesVisibles.length === 1 ? ' lote' : ' lotes');
    if (duplicadosOcultos) contadorTxt += ' - ' + duplicadosOcultos + ' similar agrupado';
    html +=     '<p class="dl-page-sub">Seleccioná un lote para trabajar · <span id="dl-counter">' + contadorTxt + '</span></p>';
    html +=   '</div>';
    html +=   '<div class="dl-header-actions">';
    var _alFl = (typeof window.amEvaluarAlertasFlota === 'function') ? window.amEvaluarAlertasFlota(lotesVisibles) : null;
    var _alN = _alFl ? (_alFl.conteo.criticas + _alFl.conteo.preventivas) : 0;
    var _alBadge = _alN > 0 ? (' <span class="am-notif-badge' + (_alFl.conteo.criticas > 0 ? ' is-crit' : '') + '">' + _alN + '</span>') : '';
    html +=     '<button id="dl-btn-alertas" class="dl-btn-clasica" onclick="window.amAbrirCentroAlertas && window.amAbrirCentroAlertas()" title="Centro de Alertas Proactivas de la flota">🔔 Alertas' + _alBadge + '</button>';
    html +=     '<button class="dl-btn-clasica" onclick="window.dlAbrirModulo(\'asistente\')" title="Abrir Asistente IA con contexto de tu flota">🤖 IA</button>';
    html +=     '<button class="dl-btn-clasica" onclick="window.dlMostrarRecuperacionLotes && window.dlMostrarRecuperacionLotes()" title="Ver historial y restaurar lotes">Recuperar</button>';
    html +=     '<button class="dl-btn-nuevo" onclick="window.dlCrearLote()">➕ Nuevo lote</button>';
    html +=     '<button class="dl-btn-clasica" onclick="window.amMostrarModalClientes && window.amMostrarModalClientes()" title="Gestionar clientes">Clientes</button>';
    html +=   '</div>';
    html += '</div>';

    var _radarEval = (typeof window.amRadarEvaluarFlota === 'function') ? window.amRadarEvaluarFlota(lotesVisibles) : null;
    if (typeof window.amRadarRenderPanel === 'function' && lotesVisibles.length > 0) {
      html += '<div id="dl-radar-panel-wrap">' + window.amRadarRenderPanel(lotesVisibles) + '</div>';
    }
    if (duplicadosOcultos) {
      html += '<div class="dlw-panel" style="border-color:rgba(200,162,85,.28);margin-bottom:.75rem">'
        + '<div class="dlw-panel-titulo">Lotes similares agrupados</div>'
        + '<div class="dlw-meta">Detecte ' + duplicadosOcultos + ' registro similar por nombre, superficie y ubicacion. No lo borre: queda resguardado y accesible desde la tarjeta principal.</div>'
        + '</div>';
    }
    if (lotesVisibles.length >= 2) {
      html += '<div class="dl-search-wrap">';
      html +=   '<span class="dl-search-ico">🔍</span>';
      html +=   '<input id="dl-search-lotes" type="search" class="dl-search-input" placeholder="Buscar lote por nombre, cultivo o cliente..." value="' + esc(_dlBuscarQuery) + '" oninput="window._dlFiltrarTextoLive(this.value)">';
      if (_dlBuscarQuery) html += '<button type="button" class="dl-search-clear" onclick="window._dlSetBuscar(\'\')">✕</button>';
      html += '</div>';
    }
    var clientesUnicos = {};
    lotesVisibles.forEach(function (l) {
      var cn = (l.data && l.data.clienteNombre) ? l.data.clienteNombre.trim() : '';
      clientesUnicos[cn] = (clientesUnicos[cn] || 0) + 1;
    });
    var nomClientes = Object.keys(clientesUnicos);
    var hayFiltros = nomClientes.length > 1 || (nomClientes.length === 1 && nomClientes[0] !== '');
    if (hayFiltros) {
      html += '<div class="dl-cliente-filtros">';
      html += '<button class="am-chip' + (_dlClienteFiltro === null ? ' am-chip-active' : '') + '" onclick="window._dlFiltrar(null)">Todos (' + lotesVisibles.length + ')</button>';
      nomClientes.slice().sort(function(a,b){ if(!a)return 1;if(!b)return -1;return a.localeCompare(b,'es'); }).forEach(function(cn) {
        var activo = _dlClienteFiltro === cn;
        html += '<button class="am-chip' + (activo ? ' am-chip-active' : '') + '" onclick="window._dlFiltrar(\'' + esc(cn).replace(/'/g,"\\'") + '\')">' + esc(cn || 'Sin cliente') + ' (' + clientesUnicos[cn] + ')</button>';
      });
      html += '</div>';
      if (_dlClienteFiltro && typeof window.amClientesListar === 'function') {
        var _cliObj = window.amClientesListar().find(function (c) { return c && c.nombre && c.nombre.trim().toLowerCase() === String(_dlClienteFiltro).trim().toLowerCase(); });
        if (_cliObj) {
          html += '<div class="dl-cli-report-bar">';
          html +=   '<span>👤 <strong>' + esc(_cliObj.nombre) + '</strong> · Parte consolidado de sus lotes</span>';
          html +=   '<div style="display:flex;gap:.4rem;flex-wrap:wrap">';
          html +=     '<button type="button" class="dl-cli-rep-btn dl-cli-rep-wa" onclick="window.amClienteEnviarResumenWhatsApp(\'' + esc(_cliObj.id) + '\')">📲 Parte WhatsApp</button>';
          html +=     '<button type="button" class="dl-cli-rep-btn" onclick="window.amClienteExportarResumenPDF(\'' + esc(_cliObj.id) + '\')">📄 PDF Ejecutivo</button>';
          html +=   '</div>';
          html += '</div>';
        }
      }
    }

    var lotesRender = lotesVisibles.slice();
    if (_dlBuscarQuery && _dlBuscarQuery.trim()) {
      var _qNorm = _dlBuscarQuery.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      lotesRender = lotesRender.filter(function (l) {
        var ld = (l && l.data) || {};
        var hay = [l.nombre, ld.cultivo, ld.clienteNombre, ld['geo-lugar']].filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return hay.indexOf(_qNorm) >= 0;
      });
    }
    var _rfFiltro = (typeof window.amRadarGetFiltro === 'function') ? window.amRadarGetFiltro() : 'todos';
    if (_radarEval && _rfFiltro && _rfFiltro !== 'todos') {
      lotesRender = lotesRender.filter(function (l) {
        var ev = _radarEval.porId[l.id];
        return ev && ev.nivel === _rfFiltro;
      });
    }
    if (_radarEval && typeof window.amRadarGetOrden === 'function' && window.amRadarGetOrden()) {
      var _rankRf = { visita: 0, remoto: 1, ok: 2 };
      lotesRender.sort(function (a, b) {
        var ea = _radarEval.porId[a.id] || { nivel: 'ok', score: 0 };
        var eb = _radarEval.porId[b.id] || { nivel: 'ok', score: 0 };
        if (_rankRf[ea.nivel] !== _rankRf[eb.nivel]) return _rankRf[ea.nivel] - _rankRf[eb.nivel];
        return (eb.score || 0) - (ea.score || 0);
      });
    }
    if (_dlClienteFiltro !== null) {
      lotesRender = lotesRender.filter(function (l) {
        return ((l.data && l.data.clienteNombre) ? l.data.clienteNombre.trim() : '') === _dlClienteFiltro;
      });
    }

    // ── Aviso de login si no hay sesión ──────────────────
    if (!window.AM_SESION) {
      html += '<div class="dl-login-aviso">';
      html += '<span>🔑 ¿Ya tenés cuenta? Tus lotes están guardados.</span>';
      html += '<button class="dl-btn-login" onclick="window.amMostrarModal && window.amMostrarModal(\'login\')">Iniciá sesión para verlos →</button>';
      html += '</div>';
    }

    // ── Grid de cards ─────────────────────────────────────
    html += '<div class="dl-grid">';

    lotesRender.forEach(function (lote) {
      html += renderCard(lote);
    });

    // Slots vacíos hasta el límite (máx 6 en pantalla)
    var slots = Math.min(limite, 6) - lotesVisibles.length;
    for (var i = 0; i < slots; i++) {
      html += '<div class="dl-card dl-card-slot" onclick="window.dlCrearLote()">';
      html +=   '<div class="dl-slot-inner"><span class="dl-slot-ico">＋</span><span class="dl-slot-txt">Nuevo lote</span></div>';
      html += '</div>';
    }

    html += '</div>'; // .dl-grid
    html += renderIntegridadLotes();
    html += '</div>'; // .dl-page

    return html;
  }

  function renderIntegridadLotes() {
    if (typeof window.amAuditarIntegridadLotes !== 'function') return '';
    var a = window.amAuditarIntegridadLotes();
    var col = a.ok ? '#6DBF82' : '#E06342';
    return '<div class="dl-sync-footer">'
      + '<span>🛡️ Respaldo: <strong>' + a.total + '</strong> lotes en este dispositivo · ' + a.reales + ' con datos · ' + a.backups + ' backups locales</span>'
      + '<span style="font-weight:800;color:' + col + '">' + (a.remoto ? '☁️ Sync remota activa' : '💾 Solo local') + '</span>'
      + '</div>';
  }

  function renderDuplicadosLote(lote) {
    var dup = lote && Array.isArray(lote._dlDuplicados) ? lote._dlDuplicados : [];
    if (!dup.length) return '';
    var label = dup.length === 1 ? '1 registro similar resguardado' : dup.length + ' registros similares resguardados';
    return '<div onclick="event.stopPropagation();window.dlMostrarDuplicadosLote&&window.dlMostrarDuplicadosLote(\'' + esc(lote.id) + '\')" '
      + 'style="margin:.55rem 0 .15rem;padding:.42rem .55rem;border-radius:8px;background:rgba(200,162,85,.12);border:1px solid rgba(200,162,85,.28);color:#E8D08A;font-size:.68rem;font-weight:800;cursor:pointer">'
      + label + ' - revisar'
      + '</div>';
  }

  function renderEnsoResumenCard(lote, cultivo, fecha) {
    if (typeof window.amEnsoGetOutlookCampania !== 'function') return '';
    // Si el cultivo ya completó su ciclo (>=95% o vencido), mostrar el ENSO vigente actual
    // en lugar de enganchar un trimestre del año siguiente (evita La Niña 2027 en Trigos 2026)
    var finCiclo = typeof window.amEvaluarFinDeCiclo === 'function' ? window.amEvaluarFinDeCiclo(lote) : null;
    var cicloCerrado = !!(finCiclo && (finCiclo.vencido || finCiclo.pctCiclo >= 95));
    var hoyIso = new Date().toISOString().slice(0, 10);
    var outlook = cicloCerrado
      ? window.amEnsoGetOutlookCampania('', hoyIso)
      : window.amEnsoGetOutlookCampania(cultivo, fecha);
    if (!outlook) {
      if (typeof window.amEnsoGetProbabilidades === 'function' && !_ensoProbSolicitado) {
        _ensoProbSolicitado = true;
        window.amEnsoGetProbabilidades(false).then(function() {
          try { renderPanel(); } catch(_) {}
        });
      }
      return '<div class="dl-kv"><span class="dl-kv-k">🌊 ENSO</span><span class="dl-kv-v">cargando proyección</span></div>';
    }
    var col = outlook.fase === 'nino' ? '#F5896B' : outlook.fase === 'nina' ? '#8AC0FF' : '#F0CF82';
    var nina = Math.max(0, Number(outlook.nina) || 0);
    var neutro = Math.max(0, Number(outlook.neutro) || 0);
    var nino = Math.max(0, Number(outlook.nino) || 0);
    var prefLbl = cicloCerrado ? '🌊 ENSO vigente · ' : '🌊 ENSO · ';
    return '<div onclick="event.stopPropagation();window.dlAbrirLote(\'' + esc(lote.id) + '\');setTimeout(function(){window.dlAbrirSeccion&&window.dlAbrirSeccion(\'monitoreo\')},30)" '
      + 'style="margin-top:.5rem;padding:.45rem .6rem;border-radius:10px;background:rgba(91,155,240,.08);border:1px solid rgba(91,155,240,.22);cursor:pointer" title="Ver evolución ENSO de la campaña">'
      + '<div style="display:flex;justify-content:space-between;gap:.45rem;align-items:center">'
      + '<span style="font-size:.66rem;color:rgba(237,224,196,.68);font-weight:700" aria-label="ENSO proximo">' + prefLbl + esc(outlook.temporada || outlook.season || 'campaña') + '</span>'
      + '<strong style="font-size:.72rem;color:' + col + '">' + esc(outlook.label) + ' ' + outlook.probabilidad + '%</strong>'
      + '</div>'
      + '<div style="display:flex;height:4px;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.08);margin-top:.32rem;gap:1px">'
      + (nina > 0 ? '<span style="width:' + nina + '%;background:#5B9BF0"></span>' : '')
      + (neutro > 0 ? '<span style="width:' + neutro + '%;background:#D8B15B"></span>' : '')
      + (nino > 0 ? '<span style="width:' + nino + '%;background:#E06342"></span>' : '')
      + '</div>'
      + '</div>';
  }

  function renderCard(lote) {
    var d        = lote.data || {};
    var ck       = d.calcKeys || {};
    var estado   = getEstado(lote);
    var eConf    = ESTADOS[estado];
    var cultivo  = d.cultivo || ck['am_siembra_cultivo'] || '';
    var fecha    = _fechaSiembraEfectiva(d, ck, cultivo);
    var fenEtapa = ck['am_fen_etapa_hoy'] || '';
    var aguaMm   = parseFloat(ck['am_hidrico_agua_actual_mm']) || 0;
    var aguaCC   = parseFloat(ck['am_hidrico_cap_max_mm']) || 0;
    var sup      = d.superficie || '';
    // Recalcular desde el GeoJSON guardado para corregir valores históricos incorrectos
    if (typeof turf !== 'undefined' && d.geojson && d.geojson.geometry) {
      try {
        var areaHa = Math.round(turf.area(d.geojson) / 10000 * 10) / 10;
        if (areaHa > 0) sup = String(areaHa);
      } catch(_e) {}
    }
    var sueloTex = d['sg-textura'] || ck['am_siembra_suelo'] || '';
    var alertas  = 0;
    try {
      alertas = (JSON.parse(ck['am_alertas_activas'] || '[]') || []).filter(function(a) {
        return !_alertaEsHidrica(a);
      }).length;
    } catch(e) {}
    var isActivo   = lote.id === window.AM_LOTE_ACTIVO;
    var hasPolygon = (Array.isArray(d.polygon) && d.polygon.length > 2) ||
                     !!(d.geojson && d.geojson.geometry);
    var coords     = _coordsFromLote(lote);

    var html = '<div class="dl-card' + (isActivo ? ' dl-card-activa' : '') + '" onclick="window.dlAbrirLote(\'' + esc(lote.id) + '\')">';

    html += '<div class="dl-card-actions" onclick="event.stopPropagation()">';
    html +=   '<button class="dl-card-action" onclick="window.dlEditarLote(\'' + esc(lote.id) + '\')" title="Editar lote">✎</button>';
    html +=   '<button class="dl-card-action dl-card-action-danger" onclick="window.dlEliminarLote(\'' + esc(lote.id) + '\')" title="Eliminar lote">🗑</button>';
    html += '</div>';

    // Thumbnail satelital — solo si hay polígono dibujado
    if (hasPolygon) {
      html += '<div class="dl-card-mapa" id="dl-mapa-' + esc(lote.id) + '"></div>';
    }

    // Cabecera de card
    html += '<div class="dl-card-head">';
    html +=   '<div class="dl-card-nombre"><span class="dl-dot" style="background:' + eConf.dot + '"></span>' + esc(lote.nombre) + '</div>';
    if (alertas > 0) html += '<div class="dl-alerta-badge">⚠ ' + alertas + '</div>';
    if (isActivo)    html += '<div class="dl-activo-chip">activo</div>';
    html += '</div>';

    // Estado
    // Estado
    html += '<div class="dl-card-estado" style="color:' + eConf.texto + '">' + eConf.label + '</div>';
    if (typeof window.amRadarEvaluarLote === 'function' && typeof window.amRadarBadgeHtml === 'function') {
      html += '<div id="dl-radar-badge-' + esc(lote.id) + '">' + window.amRadarBadgeHtml(window.amRadarEvaluarLote(lote)) + '</div>';
    }
    if (typeof window.amRenderBannerFinCiclo === 'function') {
      html += window.amRenderBannerFinCiclo(lote, 'card');
    }

    // Cuerpo de la card: datos de suelo/clima siempre que estén disponibles;
    // cultivo/fecha/fenología solo aparecen una vez planificado.
    var tieneDatos = sup || sueloTex || coords || aguaCC > 0;
    html += '<div class="dl-card-body">';
    html += kv('🌾 Cultivo', cultivo || 'Sin definir');
    if (fecha)    html += kv('📅 Siembra', fecha);
    if (fenEtapa) html += kv('🌱 Etapa',   fenEtapa);
    if (sup)      html += kv('📐 Área',    sup + ' ha');
    if (sueloTex) html += kv('🌍 Suelo',   sueloTex);
    if (coords) {
      html += '<div id="dl-hidrico-' + esc(lote.id) + '"></div>';
    } else if (aguaCC > 0) {
      var pct = Math.min(100, Math.round(aguaMm / aguaCC * 100));
      var bcolor = pct < 30 ? '#D4522A' : pct < 60 ? '#C8A255' : '#6DBF82';
      html += '<div class="dl-hidrico">';
      html +=   '<div class="dl-hidrico-top"><span>💧 Reserva proyectada</span><strong style="color:' + bcolor + '">' + pct + '%</strong></div>';
      html +=   '<div class="dl-hidrico-bar"><div class="dl-hidrico-fill" style="width:' + pct + '%;background:' + bcolor + '"></div></div>';
      html += '</div>';
    }
    if (coords) html += '<div id="dl-clima-' + esc(lote.id) + '"></div>';
    html += renderEnsoResumenCard(lote, cultivo, fecha);
    html += renderBarraCiclo(ck, fecha);
    html += renderDuplicadosLote(lote);
    if (!tieneDatos && estado === 'vacio') {
      html += '<div class="dl-card-empty">Tocá para comenzar a planificar este lote</div>';
    }
    html += '</div>';

    // Footer con flecha
    html += '<div class="dl-card-footer">Ver lote →</div>';
    html += '</div>'; // .dl-card

    return html;
  }

  function kv(k, v) {
    return '<div class="dl-kv"><span class="dl-kv-k">' + esc(k) + '</span><span class="dl-kv-v">' + esc(v) + '</span></div>';
  }

  function _alertaTexto(a) {
    return String(typeof a === 'string' ? a : (a && (a.titulo || a.msg || a.mensaje || a.texto)) || '');
  }

  function _alertaEsHidrica(a) {
    var tipo = String(a && a.tipo || '').toLowerCase();
    var codigo = String(a && a.codigo || '').toLowerCase();
    var texto = _alertaTexto(a).toLowerCase();
    return tipo === 'agua' || codigo.indexOf('agua_') === 0 ||
      /hídr|hidric|\bawc\b|agua (útil|disponible|en perfil)|perfil casi saturado/.test(texto);
  }

  function _alertaEsSanitaria(a) {
    var tipo = String(a && a.tipo || '').toLowerCase();
    var codigo = String(a && a.codigo || '').toLowerCase();
    var texto = _alertaTexto(a).toLowerCase();
    return /sanidad|enfermedad|plaga|roya|fusari|septori|tiz[oó]n|mancha|pulg[oó]n|oruga|chinche/.test(
      tipo + ' ' + codigo + ' ' + texto
    );
  }

  // ══════════════════════════════════════════════════════
  // PANTALLA 2: LOTE HUB
  // ══════════════════════════════════════════════════════
  function renderHub(loteId) {
    var lote = getLote(loteId);
    if (!lote) return '';

    var d       = lote.data || {};
    var ck      = d.calcKeys || {};
    var estado  = getEstado(lote);
    var eConf   = ESTADOS[estado];
    var cultivo = d.cultivo || ck['am_siembra_cultivo'] || '';
    var coord   = d.coord   || '';
    var sup     = d.superficie || '';
    // Recalcular desde GeoJSON para corregir valores históricos incorrectos
    if (typeof turf !== 'undefined' && d.geojson && d.geojson.geometry) {
      try {
        var areaHa = Math.round(turf.area(d.geojson) / 10000 * 10) / 10;
        if (areaHa > 0) sup = String(areaHa);
      } catch(_e) {}
    }
    d.campanasActivas = d.campanasActivas || {};
    ['plangruesa', 'planfina'].forEach(function(key) {
      var camp = getCampanaPlanificacion(lote, key);
      if (camp) d.campanasActivas[key] = camp.clave;
    });

    var html = '<div class="dl-page dl-page-hub">';

    // Breadcrumb
    html += breadcrumb([{ label: 'Mis Lotes', onclick: 'window.dlVolverCards()' }], lote.nombre);

    // Header del lote
    html += '<div class="dl-hub-header">';
    html +=   '<div class="dl-hub-nombre"><span class="dl-dot dl-dot-lg" style="background:' + eConf.dot + '"></span>' + esc(lote.nombre) + '</div>';
    html +=   '<div class="dl-hub-chips">';
    if (cultivo) html += chip('🌾 ' + cultivo, 'lg');
    html +=     chip('<span style="color:' + eConf.texto + '">' + eConf.label + '</span>', 'lg');
    if (sup)    html += chip('📐 ' + esc(sup) + ' ha', 'lg');
    // Lugar: usar caché en lote.data o placeholder para fetch async
    var lugarGuardado = d['geo-lugar'] || '';
    html +=   '<span class="dl-chip dl-chip-lugar" id="dl-hub-lugar-' + esc(loteId) + '">' +
                (lugarGuardado ? '📍 ' + esc(lugarGuardado) : '📍&hairsp;<span class="dl-lugar-cargando">···</span>') +
              '</span>';
    html +=   '</div>';

    // Acciones rápidas del lote (mostrar Cerrar campaña solo si hay cultivo sembrado activo)
    var _tieneSembradoHub = !!(
      estado === 'sembrado' || estado === 'alerta' || estado === 'cosecha' ||
      (d.siembraRealizada && ((d.siembraRealizada.verano && d.siembraRealizada.verano.fecha) || (d.siembraRealizada.invierno && d.siembraRealizada.invierno.fecha))) ||
      (d.faseGrupos && (d.faseGrupos.verano === 'monitoreo' || d.faseGrupos.verano === 'cosecha' || d.faseGrupos.invierno === 'monitoreo' || d.faseGrupos.invierno === 'cosecha'))
    );
    html +=   '<div class="dl-hub-acciones">';
    if (_tieneSembradoHub) {
      html += '<button class="dl-hub-accion dl-hub-accion-cierre" onclick="window.amAbrirModalCierreCampana&&window.amAbrirModalCierreCampana(\'' + esc(loteId) + '\')" title="Registrar cosecha y cerrar campaña">🏁 Cerrar campaña</button>';
    }
    html +=     '<button class="dl-hub-accion dl-hub-accion-wa" onclick="window.amParteSemanalLoteWhatsApp&&window.amParteSemanalLoteWhatsApp(\'' + esc(loteId) + '\')" title="Enviar parte semanal del lote por WhatsApp">📲 Parte WA</button>';
    html +=     '<button class="dl-hub-accion" onclick="window.amParteSemanalLotePDF&&window.amParteSemanalLotePDF(\'' + esc(loteId) + '\')" title="Descargar parte semanal en PDF">📄 PDF</button>';
    html +=     '<button class="dl-hub-accion" onclick="window.dlAbrirModulo(\'bitacora\',\'' + esc(loteId) + '\')" title="Registrar recorrida rápida en Bitácora">👁️ Recorrida</button>';
    html +=     '<button class="dl-hub-accion" onclick="window.dlAbrirModulo(\'asistente\',\'' + esc(loteId) + '\')" title="Consultar al Asistente IA sobre este lote">🤖 Asistente IA</button>';
    html +=     '<button class="dl-hub-accion" onclick="window.dlEditarLote(\'' + esc(loteId) + '\')" title="Editar lote">✎ Editar</button>';
    html +=     '<button class="dl-hub-accion dl-hub-accion-danger" onclick="window.dlEliminarLote(\'' + esc(loteId) + '\')" title="Eliminar lote">🗑 Eliminar</button>';
    html +=   '</div>';
    html += '</div>';

    // 3 botones grandes
    if (typeof window.amRenderBannerFinCiclo === 'function') html += window.amRenderBannerFinCiclo(lote, 'banner');
    // Ficha Viva ejecutiva del lote (KPIs consolidados + accesos directos en 1 clic)
    var _evHub = typeof window.amRadarEvaluarLote === 'function' ? window.amRadarEvaluarLote(lote) : null;
    var _ckHub = d.calcKeys || {};
    var _bhMmHub = parseFloat(_ckHub['am_hidrico_agua_actual_mm']) || 0;
    var _bhCcHub = parseFloat(_ckHub['am_hidrico_cap_max_mm']) || 0;
    var _bhRecHub = !!(_ckHub['am_hidrico_calculado_at'] && _bhCcHub > 0 && _bhMmHub >= 0);
    var _hydHub = _bhRecHub
      ? Math.max(0, Math.min(100, Math.round((_bhMmHub / _bhCcHub) * 100)))
      : ((lote._hidricoLive && isFinite(lote._hidricoLive.pct)) ? Math.round(lote._hidricoLive.pct)
        : (d.hydricAutomation && isFinite(Number(d.hydricAutomation.current_pct != null ? d.hydricAutomation.current_pct : d.hydricAutomation.pct)) ? Math.round(Number(d.hydricAutomation.current_pct != null ? d.hydricAutomation.current_pct : d.hydricAutomation.pct)) : null));
    var _hydSrcHub = _bhRecHub ? 'Balance hídrico' : (lote._hidricoLive ? 'Telemetría viva' : 'Balance diario');
    var _ndviHub = d.ndviSeguimiento && (d.ndviSeguimiento.mean != null ? Number(d.ndviSeguimiento.mean) : (d.ndviSeguimiento.estadisticas && d.ndviSeguimiento.estadisticas.mean != null ? Number(d.ndviSeguimiento.estadisticas.mean) : null));
    var _otsHub = Array.isArray(d.ordenesTrabajo) ? d.ordenesTrabajo.filter(function (o) { return o && o.estado === 'enviada'; }).length : 0;
    var _pulvHub = lote._climaPulvLive;
    html += '<div class="dl-hub-kpis">';
    if (_evHub) {
      var _evIco = _evHub.nivel === 'visita' ? '🔴' : _evHub.nivel === 'remoto' ? '🟡' : '🟢';
      var _evLbl = _evHub.nivel === 'visita' ? 'Requiere visita' : _evHub.nivel === 'remoto' ? 'Gestión remota' : 'Al día';
      html += '<button type="button" class="dl-hub-kpi is-link" onclick="window.dlAbrirSeccion(\'monitoreo\')" title="Abrir tablero de Monitoreo">'
            + '<span class="dl-hub-kpi-l">Estado Radar</span>'
            + '<strong class="dl-hub-kpi-v">' + _evIco + ' ' + _evLbl + '</strong>'
            + '<span class="dl-hub-kpi-sub">Ir a Monitoreo →</span></button>';
    }
    html += '<button type="button" class="dl-hub-kpi is-link" onclick="window.dlAbrirModulo(\'hidrico\',\'' + esc(loteId) + '\')" title="Abrir Balance Hídrico">'
          + '<span class="dl-hub-kpi-l">Agua útil</span>'
          + '<strong class="dl-hub-kpi-v">' + (_hydHub != null ? ('💧 ' + _hydHub + '% perfil') : '—') + '</strong>'
          + '<span class="dl-hub-kpi-sub">' + (_hydHub != null ? esc(_hydSrcHub) + ' →' : 'Calcular balance →') + '</span></button>';
    html += '<button type="button" class="dl-hub-kpi is-link" onclick="window.dlAbrirModulo(\'mapa\',\'' + esc(loteId) + '\')" title="Abrir Mapa Satelital Sentinel-2">'
          + '<span class="dl-hub-kpi-l">Satélite NDVI</span>'
          + '<strong class="dl-hub-kpi-v">' + (_ndviHub != null && isFinite(_ndviHub) ? ('🛰️ ' + _ndviHub.toFixed(2)) : '🛰️ Consultar NDVI') + '</strong>'
          + '<span class="dl-hub-kpi-sub">' + (_ndviHub != null && isFinite(_ndviHub) ? 'Ver mapa satelital →' : 'Traer Sentinel-2 →') + '</span></button>';
    html += '<button type="button" class="dl-hub-kpi is-link" onclick="window.dlAbrirModulo(\'pulverizacion\',\'' + esc(loteId) + '\')" title="Abrir Ventanas de Pulverización">'
          + '<span class="dl-hub-kpi-l">Pulverización hoy</span>'
          + '<strong class="dl-hub-kpi-v">' + (_pulvHub ? ((_pulvHub.estado === 'apto' ? '🟢 ' : _pulvHub.estado === 'precaucion' ? '🟡 ' : '🔴 ') + esc(_pulvHub.label)) : '💦 Ver ventana') + '</strong>'
          + '<span class="dl-hub-kpi-sub">Abrir Pulverización →</span></button>';
    html += '<button type="button" class="dl-hub-kpi is-link" onclick="window.dlAbrirModulo(\'bitacora\',\'' + esc(loteId) + '\')" title="Ver Bitácora y Órdenes de Trabajo">'
          + '<span class="dl-hub-kpi-l">OTs pendientes</span>'
          + '<strong class="dl-hub-kpi-v">' + (_otsHub > 0 ? ('⏳ ' + _otsHub + ' abierta' + (_otsHub > 1 ? 's' : '')) : '✓ Al día') + '</strong>'
          + '<span class="dl-hub-kpi-sub">Ver Bitácora / OTs →</span></button>';
    html += '</div>';

    // Pills de estado vivo para las 3 tarjetas grandes de sección
    function _hubLivePills(key) {
      var psAll = d.planificacionSiembra || {};
      var pills = [];
      if (key === 'plangruesa' || key === 'planfina') {
        var grp = key === 'plangruesa' ? 'verano' : 'invierno';
        var pg = psAll[grp] || {};
        var sr = d.siembraRealizada && d.siembraRealizada[grp];
        var cultP = (sr && sr.cultivo) || pg.cultivo || '';
        if (cultP) {
          pills.push({ txt: (sr && sr.fecha ? '✓ Sembrado: ' : '🌱 ') + cultP, tone: 'ok' });
          var cvEleg = d.cultivarElegido && d.cultivarElegido.nombre;
          if (cvEleg && (!d.cultivarElegido.cultivo || String(d.cultivarElegido.cultivo).toLowerCase() === String(cultP).toLowerCase())) {
            pills.push({ txt: cvEleg, tone: 'info' });
          }
          var objR = Number(pg.rendimientoObjetivo || (key === 'plangruesa' ? d.rendimientoObjetivo : 0)) || 0;
          if (objR > 25) objR = objR / 10; // normalizar si quedó guardado en qq/ha
          if (objR > 0) pills.push({ txt: '🎯 ' + objR.toFixed(1) + ' t/ha', tone: 'info' });
          var fchP = (sr && sr.fecha) || pg.fechaSiembraConf || pg.fechaSiembraPlan || '';
          if (fchP) {
            var pF = String(fchP).split('-');
            pills.push({ txt: '📅 ' + (pF.length === 3 ? (pF[2] + '/' + pF[1] + '/' + pF[0]) : fchP), tone: 'muted' });
          }
        } else {
          pills.push({ txt: key === 'planfina' ? 'Sin cultivo definido · Ventana May–Jul' : 'Sin cultivo elegido · Abrir Score', tone: 'muted' });
        }
      } else if (key === 'monitoreo') {
        if (_tieneSembradoHub) {
          var sVer = d.siembraRealizada && d.siembraRealizada.verano;
          var sInv = d.siembraRealizada && d.siembraRealizada.invierno;
          var sAct = (sVer && sVer.fecha) ? sVer : sInv;
          var cultMon = (sAct && sAct.cultivo) || cultivo || '';
          var finC = typeof window.amEvaluarFinDeCiclo === 'function' ? window.amEvaluarFinDeCiclo(lote) : null;
          if (finC && finC.vencido) {
            pills.push({ txt: '🌾 ' + (cultMon || finC.cultivo) + ' · ciclo completo (listo p/cosecha)', tone: 'warn' });
          } else if (cultMon) {
            pills.push({ txt: '🌿 Sembrado: ' + cultMon, tone: 'ok' });
          }
        } else {
          pills.push({ txt: '⏳ En espera de siembra', tone: 'warn' });
        }
        if (_pulvHub && _pulvHub.label) pills.push({ txt: '💦 ' + _pulvHub.label, tone: _pulvHub.estado === 'apto' ? 'ok' : 'warn' });
        if (_ndviHub != null && isFinite(_ndviHub)) pills.push({ txt: '🛰️ NDVI ' + _ndviHub.toFixed(2), tone: 'info' });
      }
      if (!pills.length) return '';
      return '<div class="dl-hub-live-pills">' + pills.map(function (p) {
        return '<span class="dl-hub-live-pill is-' + p.tone + '">' + esc(p.txt) + '</span>';
      }).join('') + '</div>';
    }

    html += '<div class="dl-hub-grid">';
    Object.keys(SECCIONES).forEach(function (key) {
      var s = SECCIONES[key];
      var titulo = tituloSeccion(lote, key);
      html += hubBtn(key, s.emoji, titulo, s.desc, s.color, _hubLivePills(key));
    });
    html += '</div>';
    if (typeof window.amOTRenderPanelLote === 'function') html += window.amOTRenderPanelLote(lote);
    if (typeof window.amRenderResumenUltimaCosecha === 'function') html += window.amRenderResumenUltimaCosecha(lote);

    html += '</div>'; // .dl-page
    return html;
  }

  function hubBtn(key, emoji, titulo, desc, color, livePillsHtml) {
    return [
      '<div class="dl-hub-btn" onclick="window.dlAbrirSeccion(\'' + key + '\')" style="--hub-color:' + color + '">',
        '<div class="dl-hub-emoji">' + emoji + '</div>',
        '<div class="dl-hub-info">',
          '<div class="dl-hub-titulo">' + titulo + '</div>',
          '<div class="dl-hub-desc">' + desc + '</div>',
          (livePillsHtml || ''),
        '</div>',
        '<div class="dl-hub-arrow">→</div>',
      '</div>'
    ].join('');
  }

  // ── WIDGET PRE-SIEMBRA (mostrado en Monitoreo cuando hay grupo en pre-siembra) ──
  function renderPreSiembraWidget(lote, loteId) {
    var d = lote.data || {};
    var faseGrupos = d.faseGrupos || {};
    var planes = d.planificacionSiembra || {};
    var html = '';
    ['verano', 'invierno'].forEach(function(grupo) {
      if (faseGrupos[grupo] !== 'pre-siembra') return;
      if (d.siembraRealizada && d.siembraRealizada[grupo] && d.siembraRealizada[grupo].fecha) return;
      var plan = planes[grupo] || {};
      var cultivo = plan.cultivo || (grupo === 'verano' ? 'Soja' : 'Trigo');
      var fechaPlan = plan.fechaSiembraConf || plan.fechaSiembraPlan || '';
      var grupLabel = grupo === 'verano' ? 'Gruesa' : 'Fina';

      var epHoy = '', epFecha = '';
      var coord = d.coord || '';
      var lat = coord ? parseFloat(String(coord).split(',')[0]) : NaN;
      if (!isNaN(lat) && typeof window.calcScoreFecha === 'function' && typeof window.detectarZona === 'function') {
        var zona = window.detectarZona(lat);
        if (zona) {
          var hoy = new Date().toISOString().split('T')[0];
          var epNow = window.calcScoreFecha(cultivo, zona, hoy);
          epHoy = epNow.pts >= 18 ? '🟢 HOY en primera época — condiciones óptimas'
                : epNow.pts >= 12 ? '🟡 HOY en segunda época — condiciones aceptables'
                : epNow.pts >= 8  ? '🟠 HOY en ventana marginal — revisar condiciones'
                : epNow.pts >= 4  ? '🔴 HOY fuera de ventana óptima'
                : '⛔ HOY fuera de época de siembra';
          if (fechaPlan) {
            var epFch = window.calcScoreFecha(cultivo, zona, fechaPlan);
            epFecha = epFch.pts >= 14 ? 'Fecha plan (' + fechaPlan + '): época óptima ✅'
                    : epFch.pts >= 8  ? 'Fecha plan (' + fechaPlan + '): ventana marginal ⚠️'
                    : 'Fecha plan (' + fechaPlan + '): fuera de época ⛔';
          }
        }
      }

      html += '<div style="background:linear-gradient(135deg,rgba(74,140,92,.24),rgba(42,90,140,.16));border:1.5px solid rgba(109,191,130,.42);border-radius:12px;padding:1rem 1.1rem;margin-bottom:1rem;box-shadow:0 10px 28px rgba(0,0,0,.14)">';
      html +=   '<div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.55rem">';
      html +=     '<span style="font-size:1.3rem">⏳</span>';
      html +=     '<div>';
      html +=       '<div style="font-weight:700;font-size:.88rem;color:#A8E6BB">Pre-siembra · ' + esc(cultivo) + ' · Plan. ' + grupLabel + '</div>';
      html +=       '<div style="font-size:.73rem;color:rgba(237,224,196,.78);margin-top:.1rem">Planificación cerrada — monitoreá condiciones para decidir cuándo sembrar</div>';
      html +=     '</div>';
      html +=   '</div>';
      if (epHoy) {
        html += '<div style="font-size:.8rem;font-weight:700;color:#DDF6E4;background:rgba(109,191,130,.18);border:1px solid rgba(109,191,130,.22);border-radius:8px;padding:.4rem .7rem;margin-bottom:.45rem">' + epHoy + '</div>';
      }
      if (epFecha) {
        html += '<div style="font-size:.75rem;color:rgba(237,224,196,.74);margin-bottom:.55rem">' + epFecha + '</div>';
      }
      html +=   '<div style="display:flex;gap:.5rem;flex-wrap:wrap">';
      html +=     '<button onclick="window.AM_SIEMBRA_GRUPO=\'' + grupo + '\';window.dlAbrirModulo(\'siembra\',\'' + esc(loteId) + '\')" style="background:#2A5A3A;color:#fff;border:none;border-radius:8px;padding:.45rem .9rem;font-size:.8rem;font-weight:600;cursor:pointer">🔍 Analizar condiciones hoy</button>';
      html +=     '<button onclick="window.dlRegistrarSiembra(\'' + esc(loteId) + '\',\'' + grupo + '\')" style="background:rgba(109,191,130,.12);color:#DDF6E4;border:1.5px solid rgba(109,191,130,.45);border-radius:8px;padding:.45rem .9rem;font-size:.8rem;font-weight:600;cursor:pointer">✓ Registrar siembra realizada</button>';
      html +=   '</div>';
      html += '</div>';
    });
    return html;
  }

  function renderEnsoPlanificacion(lote, grupo) {
    var ctx = typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(lote, { grupo: grupo || '' })
      : null;
    var cultivo = (ctx && (ctx.cultivoLabel || ctx.cultivo)) || '';
    var fecha = (ctx && ctx.fechaSiembra) || '';
    var outlook = typeof window.amEnsoGetOutlookCampania === 'function'
      ? window.amEnsoGetOutlookCampania(cultivo, fecha)
      : null;
    if (!outlook && typeof window.amEnsoGetProbabilidades === 'function' && !_ensoProbSolicitado) {
      _ensoProbSolicitado = true;
      window.amEnsoGetProbabilidades(false).then(function() {
        try { renderPanel(); } catch(_) {}
      });
    }
    if (!outlook) return '';
    var fase = outlook.fase || 'neutro';
    var faseTxt = fase === 'nino' ? 'El Niño' : fase === 'nina' ? 'La Niña' : 'Neutro';
    var nota = fase === 'nino'
      ? 'Mayor probabilidad de excesos hídricos y ventanas operativas cortas: priorizar drenaje, fungicidas preventivos y ciclos que aprovechen mayor oferta de agua.'
      : fase === 'nina'
        ? 'Mayor riesgo de déficit hídrico: ajustar objetivo de rendimiento, priorizar genética estable y cuidar la recarga del perfil.'
        : 'Escenario neutral: definir densidad, fecha y nutrición según agua útil del perfil y pronóstico de corto plazo.';
    var chartHtml = typeof window.amEnsoRenderMonthlyOutlook === 'function'
      ? window.amEnsoRenderMonthlyOutlook({ limit: 8, onlyUpcoming: true, criticalSeason: outlook.season, embedded: true })
      : '';
    return '<div class="am-enso-card">'
      + '<div class="am-enso-summary">'
      +   '<div>'
      +     '<div class="am-enso-kicker">🌊 Escenario ENSO para la campaña</div>'
      +     '<div class="am-enso-hero" style="margin-top:.35rem">'
      +       '<span class="am-enso-badge ' + fase + '">' + faseTxt + ' · ' + outlook.probabilidad + '%</span>'
      +       '<span class="am-enso-window">Período crítico' + (cultivo ? ' · ' + esc(cultivo) : '') + ' (' + esc(outlook.temporada) + ')</span>'
      +     '</div>'
      +   '</div>'
      +   '<div class="am-enso-nota">' + esc(nota) + '</div>'
      +   '<div>'
      +     '<div class="am-enso-prob-bar">'
      +       (outlook.nina > 0 ? '<span style="width:' + outlook.nina + '%;background:#5B9BF0"></span>' : '')
      +       (outlook.neutro > 0 ? '<span style="width:' + outlook.neutro + '%;background:#D8B15B"></span>' : '')
      +       (outlook.nino > 0 ? '<span style="width:' + outlook.nino + '%;background:#E06342"></span>' : '')
      +     '</div>'
      +     '<div class="am-enso-prob-meta" style="margin-top:.3rem">'
      +       '<span>La Niña ' + outlook.nina + '%</span><span>Neutro ' + outlook.neutro + '%</span><span>El Niño ' + outlook.nino + '%</span>'
      +     '</div>'
      +   '</div>'
      + '</div>'
      + chartHtml
      + '</div>';
  }

  function renderEnsoMonitoreo(lote) {
    var ctx = typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(lote)
      : null;
    var d = lote.data || {};
    var ck = d.calcKeys || {};
    var cultivo = (ctx && (ctx.cultivoLabel || ctx.cultivo)) || d.cultivo || ck['am_siembra_cultivo'] || '';
    var fecha = (ctx && ctx.fechaSiembra) || _fechaSiembraEfectiva(d, ck, cultivo);
    var outlook = typeof window.amEnsoGetOutlookCampania === 'function'
      ? window.amEnsoGetOutlookCampania(cultivo, fecha)
      : null;
    if (!outlook) {
      if (typeof window.amEnsoGetProbabilidades === 'function' && !_ensoProbSolicitado) {
        _ensoProbSolicitado = true;
        window.amEnsoGetProbabilidades(false).then(function() {
          try { renderPanel(); } catch(_) {}
        });
      }
      return '<div class="am-enso-strip" aria-label="ENSO de campania"><div class="am-enso-strip-top"><span class="am-enso-kicker">🌊 ENSO de campaña</span><span class="dlw-meta">Cargando proyección NOAA/CPC...</span></div></div>';
    }
    var fase = outlook.fase || 'neutro';
    var chartHtml = typeof window.amEnsoRenderMonthlyOutlook === 'function'
      ? window.amEnsoRenderMonthlyOutlook({ limit: 8, onlyUpcoming: true, criticalSeason: outlook.season, embedded: true })
      : '';
    return '<div class="am-enso-strip" aria-label="ENSO de campania">'
      + '<div class="am-enso-strip-top">'
      +   '<div class="am-enso-strip-left">'
      +     '<span class="am-enso-kicker">🌊 ENSO de campaña</span>'
      +     '<span class="am-enso-badge ' + fase + '" style="font-size:.76rem;padding:.18rem .58rem">' + esc(outlook.label) + ' ' + outlook.probabilidad + '%</span>'
      +     '<span class="am-enso-window">' + esc(cultivo || 'Cultivo') + ' · ' + esc(outlook.temporada) + '</span>'
      +   '</div>'
      +   '<div style="display:flex;align-items:center;gap:.6rem">'
      +     '<div class="am-enso-prob-bar" style="width:92px">'
      +       (outlook.nina > 0 ? '<span style="width:' + outlook.nina + '%;background:#5B9BF0"></span>' : '')
      +       (outlook.neutro > 0 ? '<span style="width:' + outlook.neutro + '%;background:#D8B15B"></span>' : '')
      +       (outlook.nino > 0 ? '<span style="width:' + outlook.nino + '%;background:#E06342"></span>' : '')
      +     '</div>'
      +     (chartHtml ? '<button type="button" class="am-enso-toggle" onclick="window.dlToggleEnsoMeses&&window.dlToggleEnsoMeses(this)">Ver evolución ▾</button>' : '')
      +   '</div>'
      + '</div>'
      + (chartHtml ? '<div id="dl-enso-meses" style="display:none;margin-top:.75rem;padding-top:.7rem;border-top:1px solid rgba(237,224,196,.09)">' + chartHtml + '</div>' : '')
      + '</div>';
  }

  // ══════════════════════════════════════════════════════
  // PANTALLA 3: SECCIÓN (lista de módulos)
  // ══════════════════════════════════════════════════════
  function renderSeccion(loteId, secKey) {
    var lote = getLote(loteId);
    var sec  = SECCIONES[secKey];
    if (!lote || !sec) return '';
    var titulo = tituloSeccion(lote, secKey);
    var camp = getCampanaPlanificacion(lote, secKey);
    if (camp) {
      lote.data = lote.data || {};
      lote.data.campanasActivas = lote.data.campanasActivas || {};
      lote.data.campanasActivas[secKey] = camp.clave;
    }

    var html = '<div class="dl-page dl-page-sec">';

    // Header sección (incluye textura real USDA si está disponible)
    var _dSec = lote.data || {};
    var _ckSec = _dSec.calcKeys || {};
    var _supSec = _dSec.superficie ? (Math.round(parseFloat(_dSec.superficie) * 10) / 10 + ' ha') : '';
    var _sueloBase = _dSec['sg-textura'] || _dSec.suelo || _ckSec['am_siembra_suelo'] || '';
    var _sgSec = _dSec.soilgrids || (lote.id === window.AM_LOTE_ACTIVO ? window._sgDatos : null) || null;
    var _usdaSec = '';
    if (_sgSec && typeof window.sueloClasificarUSDA === 'function') {
      var _sSand = Number(_sgSec.sand ?? _sgSec.arena);
      var _sSilt = Number(_sgSec.silt ?? _sgSec.limo);
      var _sClay = Number(_sgSec.clay ?? _sgSec.arcilla);
      if (Number.isFinite(_sSand) && Number.isFinite(_sClay)) {
        var _uRes = window.sueloClasificarUSDA(_sSand, Number.isFinite(_sSilt) ? _sSilt : Math.max(0, 100 - _sSand - _sClay), _sClay);
        _usdaSec = typeof _uRes === 'string' ? _uRes : (_uRes && _uRes.nombre ? _uRes.nombre : '');
      }
    }
    var _sueloSec = _usdaSec
      ? (_sueloBase && _sueloBase.toLowerCase() !== _usdaSec.toLowerCase() ? (_usdaSec + ' · ' + _sueloBase) : _usdaSec)
      : _sueloBase;
    html += '<div class="dl-sec-header" style="border-left-color:' + sec.color + '">';
    html +=   '<button type="button" class="dl-sec-back" onclick="window.dlAbrirLote(\'' + esc(loteId) + '\')" title="Volver al resumen del lote">← ' + esc(lote.nombre) + '</button>';
    html +=   '<span class="dl-sec-emoji">' + sec.emoji + '</span>';
    html +=   '<span class="dl-sec-titulo">' + titulo + '</span>';
    html +=   '<div class="dl-sec-meta">';
    if (_supSec) html += '<span class="dl-sec-chip">📐 ' + esc(_supSec) + '</span>';
    if (_sueloSec) html += '<span class="dl-sec-chip">🌍 ' + esc(_sueloSec) + '</span>';
    html +=   '</div>';
    html += '</div>';

    // Widgets contextuales según sección
    if (secKey === 'monitoreo') {
      if (typeof window.amRenderBannerFinCiclo === 'function') html += window.amRenderBannerFinCiclo(lote, 'banner');
      html += renderPreSiembraWidget(lote, loteId);
      html += renderFenologiaMonitoreo(lote);
      if (typeof window.amRendimientoRenderCompacto === 'function') html += window.amRendimientoRenderCompacto();
      html += renderEnsoMonitoreo(lote);
      html += renderWidgetMonitoreo(lote);
      html += renderSanidadMonitoreo(lote);
      html += renderDatosLotePanel(loteId);
    }
    if (secKey === 'planfina' || secKey === 'plangruesa') {
      html += renderEnsoPlanificacion(lote, sec.grupo || '');
      // Score de cultivos filtrado por grupo (invierno / verano)
      if (typeof window.dlRenderScoreCultivares === 'function') {
        html += window.dlRenderScoreCultivares(lote, sec.grupo || '');
      }
      // Widget de operativa de siembra (ventana, duración, análisis)
      if (typeof window.spRender === 'function') {
        html += window.spRender(lote, sec.grupo || '');
      }
    }

    // Helper estado vivo por módulo para convertir la grilla en tablero de progreso
    var _grupoSec = sec.grupo || '';
    var _planSec = (_dSec.planificacionSiembra && _grupoSec && _dSec.planificacionSiembra[_grupoSec]) || {};
    function _estadoModuloCard(modKey) {
      if (modKey === 'cultivares') {
        var cv = _planSec.cultivarElegido;
        return (cv && cv.nombre) ? { txt: '✓ ' + cv.nombre, tone: 'ok' } : null;
      }
      if (modKey === 'hidrico') {
        var rAlc = parseFloat(_ckSec['am_hidrico_rend_alcanzable']);
        var cob  = parseFloat(_ckSec['am_hidrico_cobertura_pct']);
        var mmA  = parseFloat(_ckSec['am_hidrico_agua_actual_mm']);
        if (Number.isFinite(rAlc) && rAlc > 0) {
          return { txt: '✓ ' + rAlc.toFixed(1) + ' t/ha' + (Number.isFinite(cob) ? ' · ' + Math.round(cob) + '% cob.' : ''), tone: (Number.isFinite(cob) && cob < 80) ? 'warn' : 'ok' };
        }
        if (Number.isFinite(mmA) && mmA > 0) return { txt: '💧 ' + Math.round(mmA) + ' mm en perfil', tone: 'info' };
        return null;
      }
      if (modKey === 'suelo') {
        var lab = _dSec.lab || {};
        var phV = lab.ph != null ? Number(lab.ph) : (_sgSec && _sgSec.ph != null ? Number(_sgSec.ph) : NaN);
        var partsS = [];
        if (_usdaSec) partsS.push(_usdaSec);
        if (Number.isFinite(phV)) partsS.push('pH ' + phV.toFixed(1));
        if (lab.ph != null || lab.p != null) partsS.push('🔬 Lab');
        return partsS.length ? { txt: partsS.join(' · '), tone: (Number.isFinite(phV) && phV < 5.8) ? 'warn' : 'ok' } : null;
      }
      if (modKey === 'nutricion') {
        var np = _dSec.nutricionPlan;
        if (np && (np.costoTotalHa > 0 || np.dosisN > 0 || np.dosisP > 0)) {
          return { txt: '✓ Plan N-P-S' + (np.costoTotalHa ? ' · USD ' + Math.round(np.costoTotalHa) + '/ha' : ''), tone: 'ok' };
        }
        if (_planSec.rendimientoObjetivo) return { txt: 'Objetivo ' + _planSec.rendimientoObjetivo + ' t/ha', tone: 'info' };
        return null;
      }
      if (modKey === 'fen-plan') {
        var fS = _planSec.fechaSiembraConf || _planSec.fechaSiembraPlan;
        return fS ? { txt: '📅 Siembra ' + String(fS).slice(0, 10).split('-').reverse().join('/'), tone: 'info' } : null;
      }
      if (modKey === 'economia') {
        if (secKey === 'monitoreo' && _dSec.margenRealResumen && isFinite(Number(_dSec.margenRealResumen.margenRealHa))) {
          var mr = _dSec.margenRealResumen;
          var dTxt = mr.deltaHa ? (' · Δ ' + (mr.deltaHa > 0 ? '+' : '') + mr.deltaHa) : '';
          var ejTxt = mr.pctEjecutado > 0 ? (' · ' + mr.pctEjecutado + '% ejec.') : '';
          return {
            txt: (mr.margenRealHa >= 0 ? '+USD ' : 'USD ') + Math.round(mr.margenRealHa) + '/ha' + (dTxt || ejTxt),
            tone: mr.margenRealHa >= 0 && (mr.deltaHa == null || mr.deltaHa >= -40) ? 'ok' : 'warn'
          };
        }
        if (_dSec.economiaPlan && isFinite(Number(_dSec.economiaPlan.resNetoDisp))) {
          var ep = _dSec.economiaPlan;
          return { txt: (ep.resNetoDisp >= 0 ? '+USD ' : 'USD ') + Math.round(ep.resNetoDisp) + '/ha · PE ' + ep.peDisp + ' t', tone: ep.resNetoDisp >= 0 ? 'ok' : 'warn' };
        }
        var mb = parseFloat(_ckSec['am_eco_margen_bruto']);
        if (Number.isFinite(mb)) return { txt: (mb >= 0 ? '+USD ' : 'USD ') + Math.round(mb) + '/ha', tone: mb >= 0 ? 'ok' : 'warn' };
        return secKey === 'monitoreo' ? { txt: '📊 Plan vs Real', tone: 'info' } : null;
      }
      if (modKey === 'siembra') {
        var diagS = _dSec.ultimoDiagSiembra;
        if (diagS && diagS.veredictoCorto) {
          return { txt: diagS.veredictoCorto, tone: diagS.estado === 'optimo' ? 'ok' : 'warn' };
        }
        return null;
      }
      if (modKey === 'maquinaria') {
        var mq = _dSec.maquinaria;
        if (mq && mq.haDia > 0) {
          return { txt: '✓ ' + (mq.ancho ? mq.ancho + ' m · ' : '') + mq.haDia + ' ha/día', tone: 'ok' };
        }
        return null;
      }
      if (modKey === 'siembra-variable') {
        var pvSv = _dSec.prescripcionVariable;
        if (pvSv && pvSv.zonas) {
          var benTxt = pvSv.beneficioNetoHa ? (' · +' + 'USD ' + pvSv.beneficioNetoHa + '/ha') : '';
          return { txt: '✓ ' + pvSv.zonas + ' amb. VRA' + benTxt, tone: 'ok' };
        }
        return _dSec.ambientesRinde ? { txt: '✓ Mapa de rinde cargado', tone: 'ok' } : null;
      }
      if (modKey === 'rotacion') {
        var proxRot = _dSec.planificacionSiembra && _dSec.planificacionSiembra.verano && _dSec.planificacionSiembra.verano.proximaCampana;
        var cultHoyR = (_dSec.planificacionSiembra && _dSec.planificacionSiembra.verano && _dSec.planificacionSiembra.verano.cultivo) || '';
        if (proxRot && proxRot.cultivo) {
          var seqLbl = cultHoyR ? (cultHoyR + ' → ' + proxRot.cultivo) : ('Próx: ' + proxRot.cultivo);
          return { txt: '✓ ' + seqLbl, tone: 'ok' };
        }
        return _dSec.antecesor && _dSec.antecesor !== 'no_se' ? { txt: 'Antecesor: ' + _dSec.antecesor, tone: 'info' } : null;
      }
      if (modKey === 'historial' || modKey === 'hist-campanas') {
        var nH = Array.isArray(_dSec.historialCampanas) ? _dSec.historialCampanas.length : 0;
        if (!nH) {
          try {
            var uidH = (window.AM_SESION && window.AM_SESION.id) ? window.AM_SESION.id : 'local';
            var safeH = function (v) { return String(v || 'local').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80); };
            var lsH = JSON.parse(localStorage.getItem('am_campanas_hist_' + safeH(uidH) + '_' + safeH(loteId)) || '[]');
            if (Array.isArray(lsH)) nH = lsH.length;
          } catch (_) {}
        }
        return nH > 0 ? { txt: '✓ ' + nH + (nH === 1 ? ' campaña registrada' : ' campañas registradas'), tone: 'ok' } : null;
      }
      // ── Pills vivos para tarjetas de Monitoreo ──
      var _ctxMon = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
      var _fchMon = (_ctxMon && _ctxMon.fechaSiembra) || _fechaSiembraEfectiva(_dSec, _ckSec, (_ctxMon && _ctxMon.cultivoLabel) || _dSec.cultivo || '');
      var _grpMon = (_ctxMon && _ctxMon.grupo) || _grupoPorCultivo((_ctxMon && _ctxMon.cultivoLabel) || _dSec.cultivo || '');
      var _srMon  = _grpMon && _dSec.siembraRealizada ? _dSec.siembraRealizada[_grpMon] : null;
      var _dMon   = diasDesdeIso(_fchMon);
      var _esPreMon = !(_srMon && _srMon.fecha) && (_dMon !== null && _dMon < 0);

      if (modKey === 'arroz') {
        var rz = _dSec.arroz;
        if (rz && rz.ultimoSat && rz.ultimoSat.lamina) {
          var pIn = rz.ultimoSat.lamina.pctInundado;
          return { txt: '💧 ' + pIn + '% inundado', tone: pIn >= 70 ? 'ok' : pIn >= 40 ? 'warn' : 'bad' };
        }
        return /arroz/i.test(String(_dSec.cultivo || '')) ? { txt: '💧 Cabina Arroz activa', tone: 'info' } : null;
      }
      if (modKey === 'pulverizacion') {
        var pvC = lote && lote._climaPulvLive;
        if (pvC && pvC.label) {
          var pvIco = pvC.estado === 'apto' ? '🟢 ' : pvC.estado === 'precaucion' ? '🟡 ' : '🔴 ';
          var pvVto = isFinite(pvC.vientoKmh) ? (' · ' + Math.round(pvC.vientoKmh) + ' km/h') : '';
          return { txt: pvIco + pvC.label + pvVto, tone: pvC.estado === 'apto' ? 'ok' : 'warn' };
        }
        return null;
      }
      if (modKey === 'plagas') {
        var monPl = _dSec.plagasMonitoreo && typeof _dSec.plagasMonitoreo === 'object' ? Object.values(_dSec.plagasMonitoreo) : [];
        var nUdeHigh = monPl.filter(function (x) {
          if (!x || x.estado !== 'high') return false;
          if (typeof window.amEsConteoVigente === 'function' && !window.amEsConteoVigente(x, lote, 21)) return false;
          return true;
        }).length;
        if (nUdeHigh > 0) return { txt: '🔴 ' + nUdeHigh + ' supera umbral', tone: 'bad' };
        if (_esPreMon) return { txt: '🪱 Guardia suelo / pre-siembra', tone: 'info' };
        var rPl = _dSec.riesgoPlagas && Array.isArray(_dSec.riesgoPlagas.altas) ? _dSec.riesgoPlagas.altas.length : 0;
        return rPl > 0 ? { txt: '⚠️ ' + rPl + ' alerta' + (rPl > 1 ? 's' : ''), tone: 'warn' } : { txt: '✓ Seguimiento activo', tone: 'ok' };
      }
      if (modKey === 'alerta-sanitaria') {
        var monSn = _dSec.sanidadMonitoreo && typeof _dSec.sanidadMonitoreo === 'object' ? Object.values(_dSec.sanidadMonitoreo) : [];
        var nSnHigh = monSn.filter(function (x) {
          if (!x || x.estado !== 'high') return false;
          if (typeof window.amEsConteoVigente === 'function' && !window.amEsConteoVigente(x, lote, 21)) return false;
          return true;
        }).length;
        if (nSnHigh > 0) return { txt: '🔴 ' + nSnHigh + ' supera umbral', tone: 'bad' };
        if (_esPreMon) return { txt: '🛡️ Semilla y rastrojo', tone: 'info' };
        var rSn = _dSec.riesgoSanitario && Array.isArray(_dSec.riesgoSanitario.altas) ? _dSec.riesgoSanitario.altas.length : 0;
        return rSn > 0 ? { txt: '⚠️ ' + rSn + ' alerta' + (rSn > 1 ? 's' : ''), tone: 'warn' } : { txt: '✓ Sin alerta crítica', tone: 'ok' };
      }
      if (modKey === 'malezas') {
        var malArr = Array.isArray(_dSec.malezasLote) ? _dSec.malezasLote : [];
        if (malArr.length > 0) {
          var hayAltaM = malArr.some(function (x) { return x && x.nivel === 'alta'; });
          var topNom = malArr[0] && (malArr[0].nombreCorto || malArr[0].nombre) ? String(malArr[0].nombreCorto || malArr[0].nombre).split(' ')[0] : '';
          return {
            txt: (hayAltaM ? '🔴 ' : '🌿 ') + malArr.length + ' activa' + (malArr.length === 1 ? '' : 's') + (topNom ? ' · ' + topNom : ''),
            tone: hayAltaM ? 'bad' : 'warn'
          };
        }
        if (_esPreMon) return { txt: '🌿 Revisar barbecho', tone: 'warn' };
        return null;
      }
      if (modKey === 'mapa') {
        var ndvM = _dSec.ndviSeguimiento && (_dSec.ndviSeguimiento.mean != null ? Number(_dSec.ndviSeguimiento.mean) : (_dSec.ndviSeguimiento.estadisticas && _dSec.ndviSeguimiento.estadisticas.mean != null ? Number(_dSec.ndviSeguimiento.estadisticas.mean) : null));
        if (ndvM != null && isFinite(ndvM)) return { txt: '🛰️ NDVI ' + ndvM.toFixed(2), tone: ndvM >= 0.45 ? 'ok' : 'warn' };
        return { txt: '🛰️ Traer Sentinel-2', tone: 'info' };
      }
      if (modKey === 'cosecha') {
        var finCM = typeof window.amEvaluarFinDeCiclo === 'function' ? window.amEvaluarFinDeCiclo(lote) : null;
        if (finCM && finCM.vencido) return { txt: '🌾 Listo p/cosechar', tone: 'warn' };
        var objC = Number((_dSec.planificacionSiembra && _dSec.planificacionSiembra.verano && _dSec.planificacionSiembra.verano.rendimientoObjetivo) || _dSec.rendimientoObjetivo || 0);
        if (objC > 25) objC = objC / 10;
        return objC > 0 ? { txt: 'Est. ' + objC.toFixed(1) + ' t/ha', tone: 'info' } : null;
      }
      if (modKey === 'bitacora') {
        var otsM = Array.isArray(_dSec.ordenesTrabajo) ? _dSec.ordenesTrabajo.filter(function (o) { return o && o.estado === 'enviada'; }).length : 0;
        if (otsM > 0) return { txt: '⏳ ' + otsM + ' OT abierta' + (otsM > 1 ? 's' : ''), tone: 'warn' };
        var nBit = Array.isArray(_dSec.bitacora) ? _dSec.bitacora.length : 0;
        return nBit > 0 ? { txt: '📓 ' + nBit + ' registro' + (nBit > 1 ? 's' : ''), tone: 'ok' } : null;
      }
      if (modKey === 'huella-carbono') {
        var hcObj = _dSec.huellaCarbono;
        if (hcObj && isFinite(Number(hcObj.brutaTon)) && Number(hcObj.brutaTon) > 0) {
          return {
            txt: '🌍 ' + Math.round(hcObj.brutaTon) + ' kg/t' + (hcObj.aptoIscc ? ' · ISCC ✓' : ''),
            tone: hcObj.aptoIscc ? 'ok' : 'warn'
          };
        }
        var co2M = parseFloat(_ckSec['am_hc_ultimo_por_ton']) || 0;
        return co2M > 0 ? { txt: '🌍 ' + Math.round(co2M) + ' kg CO₂/t', tone: 'ok' } : null;
      }
      return null;
    }

    // Grid de módulos (en lotes de Arroz, Arroz Pro sube primero y destacado!)
    var _esArrozSec = /arroz/i.test(String((_dSec && _dSec.cultivo) || ''));
    var modList = sec.modulos.slice();
    if (secKey === 'monitoreo' && _esArrozSec) {
      modList.sort(function (a, b) {
        if (a.mod === 'arroz') return -1;
        if (b.mod === 'arroz') return 1;
        return 0;
      });
    }
    html += '<div class="dl-modulos-grid">';
    modList.forEach(function (m) {
      if (secKey === 'monitoreo' && m.mod === 'fen-seg') return;
      var st = _estadoModuloCard(m.mod);
      var arrozHeroStyle = (m.mod === 'arroz' && _esArrozSec)
        ? ' style="border-color:rgba(72,202,228,.6);background:linear-gradient(155deg,rgba(12,40,56,.92),rgba(10,25,35,.96));box-shadow:0 6px 24px rgba(0,180,216,.16)"'
        : '';
      html += '<div class="dl-modulo-card' + (st ? ' has-status is-' + st.tone : '') + '" id="dl-mod-card-' + esc(m.mod) + '"' + arrozHeroStyle + ' onclick="window.dlAbrirModulo(\'' + m.mod + '\',\'' + esc(loteId) + '\')">';
      html +=   '<div class="dl-mod-emoji">' + m.emoji + '</div>';
      html +=   '<div class="dl-mod-cuerpo">';
      html +=     '<div class="dl-mod-titulo">' + m.titulo + '</div>';
      html +=     '<div class="dl-mod-desc">' + m.desc + '</div>';
      if (st) html += '<div class="dl-mod-status is-' + st.tone + '">' + esc(st.txt) + '</div>';
      html +=   '</div>';
      html +=   '<div class="dl-mod-arrow">→</div>';
      html += '</div>';
    });
    html += '</div>'; // .dl-modulos-grid

    // Botón "Cerrar planificación" al final de las secciones de planificación
    if (secKey === 'planfina' || secKey === 'plangruesa') {
      var grupo = sec.grupo;
      var faseActual = ((lote.data || {}).faseGrupos || {})[grupo] || 'planificacion';
      if (faseActual === 'planificacion') {
        html += '<div style="margin-top:1.5rem;padding:1.1rem 1.2rem;background:rgba(42,90,60,.06);border:1.5px solid rgba(42,90,60,.2);border-radius:12px">';
        html +=   '<div style="font-size:.78rem;color:rgba(26,42,32,.65);margin-bottom:.7rem">Cuando hayas completado la planificación, cerrala para pasar al Monitoreo de condiciones de siembra.</div>';
        html +=   '<button onclick="window.dlCerrarPlanificacion(\'' + esc(loteId) + '\',\'' + grupo + '\')" style="background:#2A5A3A;color:#fff;border:none;border-radius:9px;padding:.6rem 1.2rem;font-size:.85rem;font-weight:700;cursor:pointer;width:100%">✓ Cerrar planificación y pasar a Monitoreo</button>';
        html += '</div>';
      } else {
        html += '<div style="margin-top:1.5rem;padding:.8rem 1rem;background:rgba(74,140,92,.18);border:1px solid rgba(109,191,130,.35);border-radius:10px;font-size:.8rem;color:#DDF6E4;display:flex;align-items:center;justify-content:space-between;gap:.8rem">';
        html +=   '<span>✅ Planificación cerrada · fase: <strong style="color:#A8E6BB">' + esc(faseActual) + '</strong></span>';
        html +=   '<button onclick="window.dlAbrirSeccion(\'monitoreo\')" style="background:#2A5A3A;color:#fff;border:none;border-radius:7px;padding:.35rem .8rem;font-size:.78rem;cursor:pointer">→ Ir a Monitoreo</button>';
        html += '</div>';
      }
    }

    html += '</div>'; // .dl-page
    return html;
  }

  function renderDatosLotePanel(loteId) {
    var html = '<div class="dl-hub-datos" id="dl-hub-datos-' + esc(loteId) + '">';
    html +=   '<div class="dl-hub-datos-loading">';
    html +=     '<span class="dl-hub-datos-spinner">⟳</span> Cargando datos del lote...';
    html +=   '</div>';
    html += '</div>';
    return html;
  }

  // ══════════════════════════════════════════════════════
  // WIDGETS DE DATOS EN TIEMPO REAL
  // ══════════════════════════════════════════════════════

  // ── Panel de estado para Monitoreo ────────────────────
  var FEN_ETAPAS_MON = {
    soja: [
      { label: 'Emergencia', pct: 6, color: '#B8E6B0' },
      { label: 'Vegetativo', pct: 30, color: '#6DBF82' },
      { label: 'Floracion', pct: 17, color: '#FFB800' },
      { label: 'Llenado', pct: 22, color: '#E8860A' },
      { label: 'Madurez', pct: 25, color: '#8A4A18' }
    ],
    maiz: [
      { label: 'Emergencia', pct: 5, color: '#B8E6B0' },
      { label: 'Vegetativo', pct: 35, color: '#6DBF82' },
      { label: 'Floracion', pct: 8, color: '#FFB800' },
      { label: 'Llenado', pct: 40, color: '#E8860A' },
      { label: 'Madurez', pct: 12, color: '#8A4A18' }
    ],
    trigo: [
      { label: 'Germinacion', pct: 8, color: '#B8E6B0' },
      { label: 'Macollaje', pct: 18, color: '#6DBF82' },
      { label: 'Encaniado', pct: 18, color: '#FFDD66' },
      { label: 'Espigazon', pct: 10, color: '#FFB800' },
      { label: 'Llenado', pct: 32, color: '#E8860A' },
      { label: 'Madurez', pct: 14, color: '#8A4A18' }
    ],
    cebada: [
      { label: 'Germinacion', pct: 7, color: '#B8E6B0' },
      { label: 'Macollaje', pct: 18, color: '#6DBF82' },
      { label: 'Encaniado', pct: 20, color: '#FFDD66' },
      { label: 'Espigazon', pct: 10, color: '#FFB800' },
      { label: 'Llenado', pct: 31, color: '#E8860A' },
      { label: 'Madurez', pct: 14, color: '#8A4A18' }
    ],
    girasol: [
      { label: 'Emergencia', pct: 8, color: '#B8E6B0' },
      { label: 'Vegetativo', pct: 28, color: '#6DBF82' },
      { label: 'Boton floral', pct: 12, color: '#FFDD66' },
      { label: 'Floracion', pct: 15, color: '#FFB800' },
      { label: 'Llenado', pct: 24, color: '#E8860A' },
      { label: 'Madurez', pct: 13, color: '#8A4A18' }
    ],
    sorgo: [
      { label: 'Emergencia', pct: 6, color: '#B8E6B0' },
      { label: 'Vegetativo', pct: 28, color: '#6DBF82' },
      { label: 'Encaniado', pct: 15, color: '#FFDD66' },
      { label: 'Floracion', pct: 10, color: '#FFB800' },
      { label: 'Llenado', pct: 18, color: '#E8860A' },
      { label: 'Madurez', pct: 23, color: '#8A4A18' }
    ],
    colza: [
      { label: 'Emergencia', pct: 8, color: '#B8E6B0' },
      { label: 'Roseta', pct: 24, color: '#6DBF82' },
      { label: 'Elongacion', pct: 20, color: '#FFDD66' },
      { label: 'Floracion', pct: 18, color: '#FFB800' },
      { label: 'Llenado', pct: 18, color: '#E8860A' },
      { label: 'Madurez', pct: 12, color: '#8A4A18' }
    ]
  };

  var FEN_CICLO_DEFAULT_MON = {
    soja: 150, maiz: 150, trigo: 190, cebada: 180, girasol: 130, sorgo: 140, colza: 170
  };

  function normCultivoFen(cultivo) {
    var s = (cultivo || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch(e) {}
    if (s.indexOf('maiz') >= 0) return 'maiz';
    if (s.indexOf('trigo') >= 0) return 'trigo';
    if (s.indexOf('cebada') >= 0) return 'cebada';
    if (s.indexOf('girasol') >= 0) return 'girasol';
    if (s.indexOf('sorgo') >= 0) return 'sorgo';
    if (s.indexOf('colza') >= 0) return 'colza';
    if (s.indexOf('soja') >= 0) return 'soja';
    return '';
  }

  function diasDesdeIso(fechaISO) {
    if (!fechaISO) return null;
    var d = new Date(fechaISO + 'T12:00:00');
    if (isNaN(d.getTime())) return null;
    var hoy = new Date();
    hoy.setHours(12, 0, 0, 0);
    return Math.round((hoy - d) / 86400000);
  }

  function fmtFechaCorta(fechaISO) {
    if (!fechaISO) return '';
    var p = String(fechaISO).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] : fechaISO;
  }

  function etapaPorPct(etapas, pctHoy) {
    var acum = 0;
    for (var i = 0; i < etapas.length; i++) {
      acum += etapas[i].pct;
      if (pctHoy <= acum) return { actual: etapas[i], idx: i };
    }
    return { actual: etapas[etapas.length - 1], idx: etapas.length - 1 };
  }

  function renderFenologiaMonitoreo(lote) {
    var d  = lote.data || {};
    var ck = d.calcKeys || {};
    var ctx = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
    var cultivo = (ctx && ctx.cultivoLabel) || d.cultivo || ck['am_siembra_cultivo'] || '';
    var grupoFen = (ctx && ctx.grupo) || (typeof window.amGrupoPorCultivo === 'function' ? window.amGrupoPorCultivo(cultivo) : _grupoPorCultivo(cultivo));
    var srFen = grupoFen && d.siembraRealizada ? (d.siembraRealizada[grupoFen] || null) : null;
    var fechaSiembra = (ctx && ctx.fechaSiembra) || _fechaSiembraEfectiva(d, ck, cultivo);
    var key = normCultivoFen(cultivo);
    var etapas = key ? FEN_ETAPAS_MON[key] : null;
    var ciclo = parseFloat(ck['am_fen_duracion_ciclo']) || (key ? FEN_CICLO_DEFAULT_MON[key] : 0);
    var etapaGuardada = ck['am_fen_etapa_hoy'] || '';
    var finEtapa = ck['am_fen_fecha_etapa_fin'] || '';

    if (!cultivo || !fechaSiembra || !etapas || ciclo <= 0) {
      var falta = !cultivo ? 'cultivo' : (!fechaSiembra ? 'fecha de siembra' : 'cultivo compatible');
      return [
        '<div class="dlw-panel dlw-fen-panel dlw-fen-empty">',
          '<div class="dlw-panel-titulo">Fenologia del cultivo</div>',
          '<div class="dlw-fen-empty-title">Sin grafica fenologica activa</div>',
          '<div class="dlw-meta">Falta ' + esc(falta) + ' para ubicar el cultivo en el ciclo.</div>',
        '</div>'
      ].join('');
    }

    var diasRaw = diasDesdeIso(fechaSiembra);
    var esPreSiembra = !(srFen && srFen.fecha) && (diasRaw !== null && diasRaw < 0);
    var diasFaltan = esPreSiembra ? Math.abs(Math.round(diasRaw)) : 0;
    var dias = (diasRaw === null || diasRaw < 0) ? 0 : diasRaw;
    var pctHoy = esPreSiembra ? 0 : Math.min(100, Math.max(0, dias / ciclo * 100));
    var pctRound = Math.round(pctHoy);
    var ep = etapaPorPct(etapas, pctHoy);
    var etapaActual = esPreSiembra
      ? ('⏳ Pre-siembra · faltan ' + diasFaltan + (diasFaltan === 1 ? ' día' : ' días'))
      : (etapaGuardada || (ep.actual ? ep.actual.label : ''));
    var diasRestantes = Math.max(0, Math.round(ciclo - dias));

    var html = '<div class="dlw-panel dlw-fen-panel' + (esPreSiembra ? ' dlw-fen-presiembra' : '') + '">';
    html += '<div class="dlw-fen-head">';
    html +=   '<div>';
    html +=     '<div class="dlw-panel-titulo">' + (esPreSiembra ? 'Plan de siembra · Pre-siembra' : 'Fenologia del cultivo') + '</div>';
    html +=     '<div class="dlw-fen-stage"' + (esPreSiembra ? ' style="color:#F5D27E"' : '') + '>' + esc(etapaActual || 'Seguimiento activo') + '</div>';
    html +=   '</div>';
    html +=   '<div class="dlw-fen-actions">';
    if (esPreSiembra && grupoFen) {
      html += '<button type="button" class="dlw-fen-confirm-btn" onclick="window.dlRegistrarSiembra && window.dlRegistrarSiembra(\'' + esc(lote.id) + '\',\'' + esc(grupoFen) + '\')">🌱 Registrar siembra real</button>';
    } else {
      html += '<div class="dlw-fen-pct">' + pctRound + '%</div>';
    }
    html +=     '<button type="button" class="dlw-fen-more" onclick="window.dlAbrirFenologiaDetalle && window.dlAbrirFenologiaDetalle(\'' + esc(lote.id) + '\')">Más detalles</button>';
    html +=   '</div>';
    html += '</div>';
    html += '<div class="dlw-fen-kpis">';
    html +=   '<span>' + esc(cultivo) + '</span>';
    html +=   '<span>' + (esPreSiembra ? 'Siembra plan. ' : 'Siembra ') + esc(fmtFechaCorta(fechaSiembra)) + '</span>';
    if (esPreSiembra) {
      html += '<span>Faltan ' + diasFaltan + ' d</span>';
      html += '<span>Ciclo est. ~' + Math.round(ciclo) + ' d</span>';
    } else {
      html += '<span>Dia ' + Math.round(dias) + ' / ' + Math.round(ciclo) + '</span>';
      if (diasRestantes > 0) html += '<span>Restan ~' + diasRestantes + ' d</span>';
    }
    html += '</div>';
    html += '<div class="dlw-fen-track-wrap"><div class="dlw-fen-track">';
    etapas.forEach(function(e, idx) {
      var cls = 'dlw-fen-seg' + (idx === etapas.length - 1 ? ' dlw-fen-seg-last' : '');
      var segLabel = e.pct >= 10 ? esc(e.label) : '';
      html += '<div class="' + cls + '" style="width:' + e.pct + '%;background:' + e.color + (esPreSiembra ? ';opacity:.45' : '') + '"><span>' + segLabel + '</span></div>';
    });
    html += '<div class="dlw-fen-marker" style="left:' + pctRound + '%"><span>' + (esPreSiembra ? 'Pre' : 'Hoy') + '</span></div>';
    html += '</div></div>';
    html += '<div class="dlw-fen-foot">';
    if (esPreSiembra) html += '<span>Lote aún sin sembrar — revisá humedad en cama de siembra (0–10 cm) y barbecho antes de iniciar.</span>';
    else if (finEtapa) html += '<span>Proxima etapa estimada: ' + esc(finEtapa) + '</span>';
    else if (ep.idx < etapas.length - 1) html += '<span>Proxima etapa: ' + esc(etapas[ep.idx + 1].label) + '</span>';
    else html += '<span>Ciclo en tramo final</span>';
    html += '</div></div>';
    if (srFen && srFen.fecha && grupoFen) {
      html += '<div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.7rem">';
      html +=   '<button type="button" onclick="window.dlEditarSiembra&&window.dlEditarSiembra(\'' + esc(lote.id) + '\',\'' + grupoFen + '\')" style="background:rgba(109,191,130,.12);color:#DDF6E4;border:1px solid rgba(109,191,130,.35);border-radius:8px;padding:.4rem .75rem;font-size:.74rem;font-weight:700;cursor:pointer">Editar siembra</button>';
      html +=   '<button type="button" onclick="window.dlRevertirSiembra&&window.dlRevertirSiembra(\'' + esc(lote.id) + '\',\'' + grupoFen + '\')" style="background:rgba(201,74,42,.10);color:#F3A08D;border:1px solid rgba(201,74,42,.35);border-radius:8px;padding:.4rem .75rem;font-size:.74rem;font-weight:700;cursor:pointer">Volver a pre-siembra</button>';
      html += '</div>';
    }
    return html;
  }

  function renderWidgetMonitoreo(lote) {
    var d  = lote.data || {};
    var ck = d.calcKeys || {};
    var ctx = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;

    var fenEtapa     = ck['am_fen_etapa_hoy']       || '';
    var fenFechaFin  = ck['am_fen_fecha_etapa_fin']  || '';
    var fenDurCiclo  = parseFloat(ck['am_fen_duracion_ciclo']) || 0;
    var cultivo      = (ctx && ctx.cultivoLabel) || d.cultivo || ck['am_siembra_cultivo']   || '';
    var fechaSiembra = (ctx && ctx.fechaSiembra) || _fechaSiembraEfectiva(d, ck, cultivo);
    var aguaMm       = parseFloat(ck['am_hidrico_agua_actual_mm'])  || 0;
    var aguaCC       = parseFloat(ck['am_hidrico_cap_max_mm'])      || 0;
    var deficitAcum  = parseFloat(ck['am_hidrico_deficit_acum_mm']) || 0;
    var diasEstres   = parseFloat(ck['am_hidrico_dias_estres'])     || 0;
    var ensoFase     = ck['am_enso_fase'] || '';
    var alertas      = [];
    try { alertas = JSON.parse(ck['am_alertas_activas'] || '[]'); } catch(e) {}
    if (!Array.isArray(alertas)) alertas = [];

    var tieneCoords = !!_coordsFromLote(lote);
    var alertasVisibles = tieneCoords ? alertas.filter(function(a) { return !_alertaEsHidrica(a); }) : alertas;

    // Verificar si hay datos suficientes para mostrar el panel
    var tieneDatos = tieneCoords || (aguaCC > 0) || ensoFase || alertasVisibles.length > 0;
    if (!tieneDatos) return '';

    // Calcular % del ciclo
    var pctCiclo = 0;
    var diasTranscurridos = 0;
    if (fechaSiembra && fenDurCiclo > 0) {
      var hoy     = new Date();
      var siembra = new Date(fechaSiembra + 'T12:00:00');
      diasTranscurridos = Math.max(0, Math.round((hoy - siembra) / 86400000));
      pctCiclo = Math.min(100, Math.round(diasTranscurridos / fenDurCiclo * 100));
    }

    // Último balance guardado (se reemplaza por el estado actual cuando responde Open-Meteo)
    var pctAgua   = aguaCC > 0 ? Math.min(100, Math.round(aguaMm / aguaCC * 100)) : -1;
    var colorAgua = pctAgua < 30 ? '#D4522A' : pctAgua < 55 ? '#C8A255' : '#6DBF82';

    // ENSO
    var ensoOutlook = typeof window.amEnsoGetOutlookCampania === 'function'
      ? window.amEnsoGetOutlookCampania(cultivo, fechaSiembra)
      : null;
    if (!ensoOutlook && typeof window.amEnsoGetProbabilidades === 'function' && !_ensoProbSolicitado) {
      _ensoProbSolicitado = true;
      window.amEnsoGetProbabilidades(false).then(function() {
        try { renderPanel(); } catch(_) {}
      });
    }
    var ensoDominante = (ensoOutlook && ensoOutlook.fase) || (ensoFase || '').toLowerCase();
    var ensoColor = ensoDominante.indexOf('nino') >= 0 || ensoDominante.indexOf('niño') >= 0 ? '#C94A2A'
      : ensoDominante.indexOf('nina') >= 0 || ensoDominante.indexOf('niña') >= 0 ? '#4F7DB8'
      : '#C8A255';
    var ensoIco = ensoDominante.indexOf('nino') >= 0 || ensoDominante.indexOf('niño') >= 0 ? '🌡️'
      : ensoDominante.indexOf('nina') >= 0 || ensoDominante.indexOf('niña') >= 0 ? '🌬️'
      : '⚖️';

    var html = '<div class="dlw-panel">';

    // Título del panel
    html += '<div class="dlw-panel-titulo">📊 Estado actual del lote</div>';
    html += '<div class="dlw-grid">';

    // Fenología
    if (false && (fenEtapa || pctCiclo > 0)) {
      html += '<div class="dlw-card">';
      html +=   '<div class="dlw-card-titulo">🌱 Fenología</div>';
      if (fenEtapa) html += '<div class="dlw-valor">' + esc(fenEtapa) + '</div>';
      if (cultivo)  html += '<div class="dlw-meta">' + esc(cultivo) + (fechaSiembra ? ' · sembrado ' + fechaSiembra : '') + '</div>';
      if (pctCiclo > 0) {
        html += '<div class="dlw-barra-wrap">';
        html +=   '<div class="dlw-barra-label"><span>Ciclo</span><span style="color:#6DBF82">' + pctCiclo + '%</span></div>';
        html +=   '<div class="dlw-barra"><div class="dlw-barra-fill dlw-barra-verde" style="width:' + pctCiclo + '%"></div></div>';
        html += '</div>';
        if (diasTranscurridos > 0) html += '<div class="dlw-meta">' + diasTranscurridos + ' días desde siembra' + (fenDurCiclo > 0 ? ' / ' + fenDurCiclo + ' del ciclo' : '') + '</div>';
      }
      if (fenFechaFin) html += '<div class="dlw-meta">Próxima etapa: ' + esc(fenFechaFin) + '</div>';
      html += '</div>';
    }

    // Estado hídrico: en lotes de Arroz se evalúa LÁMINA DE INUNDACIÓN (no secano)
    var _esLoteArrozMon = /arroz/i.test(String(d.cultivo || ''));
    if (_esLoteArrozMon) {
      var rzMon = d.arroz || {};
      var lamMon = rzMon.ultimoSat && rzMon.ultimoSat.lamina;
      var pInMon = lamMon ? lamMon.pctInundado : null;
      var colArz = pInMon == null ? '#48CAE4' : pInMon >= 70 ? '#48CAE4' : pInMon >= 42 ? '#F7B955' : '#F67B7B';
      html += '<div class="dlw-card" id="dlw-hidrico-' + esc(lote.id) + '" style="border-color:rgba(72,202,228,.4)">';
      html +=   '<div class="dlw-card-titulo" style="color:#90E0EF">💧 Lámina de agua arrocera · Riego por inundación</div>';
      if (pInMon != null) {
        html += '<div class="dlw-valor" style="color:' + colArz + '">' + pInMon + '% del lote inundado</div>';
        html += '<div class="dlw-barra-wrap"><div class="dlw-barra-label"><span>MNDWI ' + Number(rzMon.ultimoSat.mndwi || 0).toFixed(2) + ' · Seco ' + lamMon.pctSeco + '%</span><span style="color:' + colArz + '">' + pInMon + '%</span></div><div class="dlw-barra"><div class="dlw-barra-fill" style="width:' + Math.min(100, pInMon) + '%;background:' + colArz + '"></div></div></div>';
        html += '<div class="dlw-meta">Escena Sentinel-2 real: ' + esc(String(rzMon.ultimoSat.fechaEscena || '').slice(0, 10)) + ' · El arroz regado no usa balance de secano.</div>';
      } else {
        html += '<div class="dlw-valor" style="color:#48CAE4">Riego por inundación</div>';
        html += '<div class="dlw-meta">El balance hídrico de secano no aplica a arrozales inundados. Analizá la lámina real con Sentinel-2 (MNDWI/NDMI) y el bombeo en Arroz Pro.</div>';
      }
      html +=   '<button type="button" onclick="window.dlAbrirModulo(\'arroz\',\'' + esc(lote.id) + '\')" style="margin-top:.75rem;width:100%;padding:.55rem .85rem;border-radius:10px;border:none;background:linear-gradient(135deg,#0086B3,#00B4D8);color:#041520;font-weight:800;font-size:.8rem;cursor:pointer;font-family:inherit">💧 Abrir Arroz Pro (Lámina MNDWI & Bombeo) →</button>';
      html += '</div>';
    } else if (tieneCoords || pctAgua >= 0) {
      html += '<div class="dlw-card" id="dlw-hidrico-' + esc(lote.id) + '">';
      html +=   '<div class="dlw-card-titulo">💧 Estado hídrico actual</div>';
      if (pctAgua >= 0) {
        html += '<div class="dlw-meta">Último balance guardado</div>';
        html += '<div class="dlw-valor" style="color:' + colorAgua + '">' + aguaMm.toFixed(0) + ' mm · ' + pctAgua + '%</div>';
      } else {
        html += '<div class="dlw-valor" style="color:#C8A255">Consultando…</div>';
      }
      if (tieneCoords) html += '<div class="dlw-meta">Actualizando con Open-Meteo y los umbrales del lote…</div>';
      if (!tieneCoords && pctAgua >= 0) {
      html +=   '<div class="dlw-barra-wrap">';
      html +=     '<div class="dlw-barra-label"><span>' + aguaMm.toFixed(0) + ' mm</span><span style="color:' + colorAgua + '">' + pctAgua + '%</span></div>';
      html +=     '<div class="dlw-barra"><div class="dlw-barra-fill" style="width:' + pctAgua + '%;background:' + colorAgua + '"></div></div>';
      html +=   '</div>';
      if (deficitAcum > 0) html += '<div class="dlw-meta">Déficit acumulado: ' + deficitAcum.toFixed(0) + ' mm</div>';
      if (diasEstres > 0)  html += '<div class="dlw-meta" style="color:#D4522A">⚠ ' + diasEstres + ' días de estrés hídrico</div>';
      }
      html += '</div>';
    }

    // Columna derecha: Clima actual en vivo + Alertas activas (sin duplicar Pulverización ni dejar espacio muerto)
    html += '<div class="dlw-card dlw-clima-card" id="dlw-clima-vivo-' + esc(lote.id) + '">';
    html += '<div class="dlw-card-titulo">📡 Clima actual · Open-Meteo</div>';
    html += '<div class="dlw-meta" id="dlw-clima-live-body-' + esc(lote.id) + '">Consultando estación virtual del lote…</div>';
    if (alertasVisibles.length > 0) {
      html += '<div class="dlw-card-titulo" style="margin-top:.85rem">⚠️ Alertas activas</div>';
      alertasVisibles.slice(0, 3).forEach(function (a) {
        var txt = typeof a === 'string' ? a : (a.mensaje || a.texto || JSON.stringify(a));
        html += '<div class="dlw-alerta-item">' + esc(txt.substring(0, 80)) + '</div>';
      });
      if (alertasVisibles.length > 3) html += '<div class="dlw-meta">' + (alertasVisibles.length - 3) + ' alertas más →</div>';
    } else {
      html += '<div class="dlw-meta" style="margin-top:.75rem;color:rgba(141,216,160,.82)">✓ Sin alertas críticas abiertas</div>';
    }
    html += '<div class="dlw-quick-links">';
    html +=   '<button type="button" class="dlw-qlink" onclick="window.dlAbrirModulo(\'hidrico\',\'' + esc(lote.id) + '\')">💧 Balance hídrico →</button>';
    html +=   '<button type="button" class="dlw-qlink" onclick="window.dlAbrirModulo(\'mapa\',\'' + esc(lote.id) + '\')">🛰️ Satélite NDVI →</button>';
    html += '</div>';
    html += '</div>';

    html += '</div>'; // .dlw-grid
    html += '</div>'; // .dlw-panel
    return html;
  }

  function _fmtFechaAutonomia(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00');
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-AR', { day:'numeric', month:'short' });
  }

  function _renderAutonomiaHidrica(outlook) {
    if (!outlook) return '';
    var dias = outlook.diasOperativos;
    var conPron = outlook.diasConPronostico;
    var valor = dias == null ? 'Más de ' + outlook.horizonte + ' días' : dias === 0 ? '0 días · umbral alcanzado' : dias + ' días';
    var hasta = outlook.fechaEstresOperativo ? ' · hasta ' + _fmtFechaAutonomia(outlook.fechaEstresOperativo) : '';
    var color = dias === 0 ? '#D4522A' : dias != null && dias <= 3 ? '#D4522A' : dias != null && dias <= 7 ? '#C8A255' : '#6DBF82';
    var html = '<div style="margin-top:.7rem;padding-top:.65rem;border-top:1px solid rgba(237,224,196,.10)">';
    html += '<div class="dlw-card-titulo">⏳ Autonomía sin estrés</div>';
    html += '<div class="dlw-valor" style="color:' + color + '">' + valor + hasta + '</div>';
    if (outlook.lluviaPuente) {
      var ll = outlook.lluviaPuente;
      var llegada = outlook.puente === 'antes'
        ? 'La recarga llegaría antes del umbral'
        : outlook.puente === 'mismo-dia'
          ? 'La recarga coincidiría con el umbral'
          : 'La recarga llegaría después del umbral';
      var cLluvia = outlook.puente === 'antes' ? '#6DBF82' : '#D4522A';
      html += '<div class="dlw-meta" style="color:' + cLluvia + '">🌧 ' +
        Math.round(ll.precipitacion) + ' mm · ' + Math.round(ll.probabilidad) + '% · ' +
        _fmtFechaAutonomia(ll.fecha) + '. ' + llegada + '.</div>';
    } else {
      html += '<div class="dlw-meta">Sin recarga ≥3 mm con probabilidad alta dentro del horizonte.</div>';
    }
    var fmtDias = function(v) {
      return v == null ? '>' + outlook.horizonte + ' d' : v === 0 ? '0 d' : v + ' d';
    };
    html += '<div class="dlw-meta">Sin recarga: ' + fmtDias(outlook.diasSinLluvia) +
      ' · balance con pronóstico: ' + fmtDias(conPron) +
      ' · control Open-Meteo: ' + fmtDias(outlook.diasModelo) + '.</div>';
    html += '<div class="dlw-meta">Confianza ' + outlook.confianza + ' · se usa el horizonte conservador.</div>';
    if (outlook.raizActualCm != null) {
      html += '<div class="dlw-meta">Raíz efectiva estimada: ' + Math.round(outlook.raizActualCm) +
        ' cm · Kc ' + Number(outlook.kcActual).toFixed(2) + '.</div>';
    }
    var irrigation = outlook.serie.filter(function(d) { return d.riegoEfectivo > 0; });
    if (irrigation.length) {
      var irrigationTotal = irrigation.reduce(function(sum, d) { return sum+d.riegoEfectivo; }, 0);
      html += '<div class="dlw-meta" style="color:#4F9DD9">💧 Riego registrado: ' +
        irrigationTotal.toFixed(1) + ' mm efectivos dentro del horizonte.</div>';
    }
    if (outlook.irrigationCarryoverMm > 0) {
      html += '<div class="dlw-meta" style="color:#4F9DD9">💧 Remanente estimado de riegos aplicados: ' +
        outlook.irrigationCarryoverMm.toFixed(1) + ' mm.</div>';
    }
    if (outlook.calibrationSamples > 0) {
      html += '<div class="dlw-meta">Calibración automática activa · ' +
        outlook.calibrationSamples + ' comparaciones históricas.</div>';
    } else {
      html += '<div class="dlw-meta">Calibración automática iniciada · aprende con cada actualización diaria.</div>';
    }
    html += '<div style="display:flex;gap:3px;margin-top:.5rem" title="Proyección diaria: verde disponible, rojo bajo umbral; azul indica lluvia probable">';
    outlook.serie.forEach(function(d) {
      var bg = d.estresPronostico ? '#D4522A' : d.riegoEfectivo > 0 ? '#55C7D9' :
        d.precipitacion >= 3 && d.probabilidad >= 50 ? '#4F9DD9' : '#6DBF82';
      html += '<span style="height:7px;flex:1;border-radius:3px;background:' + bg + ';opacity:' +
        (d.probabilidad >= 50 || d.estresPronostico ? '1' : '.55') + '"></span>';
    });
    html += '</div></div>';
    return html;
  }

  function _actualizarWidgetHidricoActual(loteId, perfil, outlook) {
    var el = document.getElementById('dlw-hidrico-' + loteId);
    if (!el || !perfil || perfil.pct == null) return;
    var loteW = getLote(loteId);
    // Nunca pisar el widget de lámina arrocera con el balance hídrico de secano
    if (loteW && loteW.data && /arroz/i.test(String(loteW.data.cultivo || ''))) return;
    var ckW = (loteW && loteW.data && loteW.data.calcKeys) || {};
    var bhMmW = parseFloat(ckW['am_hidrico_agua_actual_mm']);
    var bhCcW = parseFloat(ckW['am_hidrico_cap_max_mm']);
    var bhAtW = ckW['am_hidrico_calculado_at'] ? new Date(ckW['am_hidrico_calculado_at']).getTime() : NaN;
    var bhVigenteW = isFinite(bhAtW) && ((Date.now() - bhAtW) / 86400000) <= 7 && isFinite(bhMmW) && bhMmW >= 0 && isFinite(bhCcW) && bhCcW > 0 && bhMmW <= bhCcW * 1.15;

    var pctOm = Math.max(0, Math.min(100, Math.round(perfil.pct)));
    var pct = bhVigenteW ? Math.max(0, Math.min(100, Math.round((bhMmW / bhCcW) * 100))) : pctOm;
    var mmDisplay = bhVigenteW ? Math.round(bhMmW) : Math.round(perfil.aguaUtilMm);
    var pctCritico = Math.max(0, Math.min(100, Math.round(perfil.pctCritico)));
    var bajoPmp = !bhVigenteW && (perfil.thetaVolumetrica <= perfil.pmp || pct <= 0);
    var enEstres = !bajoPmp && pct < pctCritico;
    var color = (bajoPmp || enEstres) ? '#D4522A' : pct < 60 ? '#C8A255' : '#6DBF82';
    var confianzaHidrica = perfil.fuenteUmbrales === 'laboratorio' ? 'alta' : 'media';
    var estado = bajoPmp ? 'Posible PMP estimado'
      : enEstres ? 'Reserva baja / estrés'
      : pct < 60 ? 'Reserva moderada'
      : 'Bien hidratado';
    var margen = pct - pctCritico;

    var html = '<div class="dlw-card-titulo">💧 Estado hídrico actual · ' + (bhVigenteW ? 'Balance calibrado' : 'Open-Meteo') + '</div>';
    html += '<div class="dlw-valor" style="color:' + color + '">' + estado + '</div>';
    html += '<div class="dlw-barra-wrap">';
    html +=   '<div class="dlw-barra-label"><span>' + mmDisplay + (bhVigenteW ? (' / ' + Math.round(bhCcW) + ' mm útiles') : ' mm útiles') + '</span><span style="color:' + color + '">' + pct + '%</span></div>';
    html +=   '<div class="dlw-barra"><div class="dlw-barra-fill" style="width:' + pct + '%;background:' + color + '"></div></div>';
    html += '</div>';
    if (bhVigenteW) {
      html += '<div class="dlw-meta">Fuente unificada con Balance Hídrico y Planificación · ref. Open-Meteo 3–81 cm: ' + pctOm + '% (' + Math.round(perfil.aguaUtilMm) + ' mm).</div>';
    } else {
      html += '<div class="dlw-meta">θ ' + (perfil.thetaVolumetrica*100).toFixed(1) + '% vol · agua total modelada ' + Math.round(perfil.aguaTotalMm) + ' mm</div>';
    }
    if (bajoPmp) {
      html += '<div class="dlw-meta" style="color:#D4522A">0 mm útiles sobre el PMP estimado; no significa 0 mm de agua total.</div>';
    } else if (!bhVigenteW) {
      html += '<div class="dlw-meta">Inicio de estrés: ' + pctCritico + '% útil · ' +
        (margen >= 0 ? margen + ' puntos por encima' : Math.abs(margen) + ' puntos por debajo') + '</div>';
    }
    html += _renderAutonomiaHidrica(outlook);
    el.innerHTML = html;
  }

  // ── Panel de contexto para Planificación Fina ─────────
  function renderWidgetPlanFina(lote) {
    var d  = lote.data || {};
    var ck = d.calcKeys || {};
    var sueloTex = d['sg-textura'] || ck['am_siembra_suelo'] || '';
    var sup      = d.superficie || '';
    var nombre   = lote.nombre || 'Lote';

    var html = '<div class="dlw-panel dlw-panel-fina">';
    html += '<div class="dlw-panel-titulo">Contexto del lote</div>';
    html += '<div class="dlw-chips-row">';
    html += '<span class="dlw-chip-data">' + esc(nombre) + '</span>';
    if (sup) html += '<span class="dlw-chip-data">' + esc(sup) + ' ha</span>';
    if (sueloTex) html += '<span class="dlw-chip-data">' + esc(sueloTex) + '</span>';
    html += '</div>';
    html += '</div>';
    return html;
  }

  // ── Barra de progreso fenológico para las cards ───────
  function _sanNivelCfg(nivel) {
    return {
      alto:  { label: 'Atencion alta', cls: 'alto',  color: '#D4522A' },
      medio: { label: 'Vigilar',       cls: 'medio', color: '#C8A255' },
      bajo:  { label: 'Controlado',    cls: 'bajo',  color: '#6DBF82' },
      nd:    { label: 'Sin datos',     cls: 'nd',    color: 'rgba(237,224,196,.45)' }
    }[nivel || 'nd'] || { label: 'Sin datos', cls: 'nd', color: 'rgba(237,224,196,.45)' };
  }

  function _sanNombresPlagas(cultivo) {
    var mes = new Date().getMonth() + 1;
    var c = _normCultivoPlan(cultivo);
    var mapa = {
      soja: [{ n:'Orugas defoliadoras', m:[11,12,1,2] }, { n:'Chinches', m:[12,1,2,3] }, { n:'Trips', m:[11,12,1,2] }],
      maiz: [{ n:'Cogollero', m:[9,10,11,12,1] }, { n:'Barrenador', m:[11,12,1,2,3] }, { n:'Diabrotica', m:[10,11,12] }],
      trigo: [{ n:'Pulgon verde', m:[6,7,8,9] }, { n:'Pulgon amarillo', m:[8,9,10] }, { n:'Pulgon de la espiga', m:[9,10,11] }],
      girasol: [{ n:'Isoca bolillera', m:[11,12,1] }, { n:'Trips', m:[10,11,12] }],
      sorgo: [{ n:'Pulgones', m:[11,12,1,2] }, { n:'Cogollero', m:[10,11,12,1] }],
      cebada: [{ n:'Pulgones', m:[6,7,8,9] }, { n:'Trips', m:[9,10] }],
      colza: [{ n:'Pulgones', m:[5,6,7,8] }, { n:'Orugas', m:[7,8,9] }]
    };
    return (mapa[c] || []).filter(function(x) { return x.m.indexOf(mes) >= 0; }).map(function(x) { return x.n; });
  }

  function _sanEnfermedadesClave(cultivo) {
    var c = _normCultivoPlan(cultivo);
    return {
      soja: ['Roya asiatica', 'Mancha ojo de rana', 'Septoria'],
      maiz: ['Tizon del norte', 'Roya comun', 'Mancha gris'],
      trigo: ['Roya de la hoja', 'Septoriosis', 'Fusariosis'],
      girasol: ['Sclerotinia', 'Roya', 'Alternaria'],
      sorgo: ['Roya', 'Antracnosis'],
      cebada: ['Mancha en red', 'Roya', 'Ramularia'],
      colza: ['Phoma', 'Sclerotinia']
    }[c] || ['Complejo sanitario'];
  }

  function _sanClima(data) {
    data = data || {};
    var om = data.om || {};
    var cur = om.current || {};
    var daily = om.daily || {};
    var prob = daily.precipitation_probability_max || [];
    var mm = daily.precipitation_sum || [];
    var probMax = prob.length ? Math.max.apply(null, prob.slice(0, 3).map(function(v) { return parseFloat(v) || 0; })) : 0;
    var lluvia3 = mm.slice(0, 3).reduce(function(a, v) { return a + (parseFloat(v) || 0); }, 0);
    return { hr: parseFloat(cur.relative_humidity_2m), temp: parseFloat(cur.temperature_2m), prob3: probMax, lluvia3: lluvia3 };
  }

  function _sanEtapaCritica(cultivo, etapa) {
    var c = _normCultivoPlan(cultivo);
    var e = String(etapa || '').toLowerCase();
    if (!e) return false;
    if (c === 'trigo' || c === 'cebada') return /enca|bota|espig|antes|flora|llen/.test(e);
    if (c === 'soja') return /r1|r2|r3|r4|r5|flora|vaina|llen/.test(e);
    if (c === 'maiz' || c === 'sorgo') return /v8|v12|vt|r1|r2|panoja|estigma|flora/.test(e);
    if (c === 'girasol') return /boton|flora|r5|r6|r7/.test(e);
    return false;
  }

  function renderSanidadMonitoreo(lote, hubData) {
    var d = lote.data || {};
    var ck = d.calcKeys || {};
    var loteId = esc(lote.id);
    var ctx = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
    var cultivo = (ctx && ctx.cultivoLabel) || d.cultivo || ck['am_siembra_cultivo'] || '';
    var grupoSan = (ctx && ctx.grupo) || (typeof window.amGrupoPorCultivo === 'function' ? window.amGrupoPorCultivo(cultivo) : _grupoPorCultivo(cultivo));
    var srSan = grupoSan && d.siembraRealizada ? (d.siembraRealizada[grupoSan] || null) : null;
    var fecha = (ctx && ctx.fechaSiembra) || _fechaSiembraEfectiva(d, ck, cultivo);
    var diasSan = diasDesdeIso(fecha);
    var esPreSiemSan = !(srSan && srSan.fecha) && (diasSan !== null && diasSan < 0);
    var diasFaltanSan = esPreSiemSan ? Math.abs(Math.round(diasSan)) : 0;

    var etapa = ck['am_fen_etapa_hoy'] || '';
    var clima = _sanClima(hubData || _hubDataCache[lote.id + '_' + (new Date().getMonth() + 1)] || {});
    var plagas = _sanNombresPlagas(cultivo);
    var enfBase = _sanEnfermedadesClave(cultivo);
    var alertas = [];
    try { alertas = JSON.parse(ck['am_alertas_activas'] || '[]'); } catch(e) {}
    if (!Array.isArray(alertas)) alertas = [];
    var alertasSanidad = alertas.filter(_alertaEsSanitaria);

    var climaHumedo = (clima.hr >= 85) || (clima.prob3 >= 60) || (clima.lluvia3 >= 5);
    var climaCalido = !isNaN(clima.temp) && clima.temp >= 18;
    var critica = _sanEtapaCritica(cultivo, etapa);
    var nivelPlagas = plagas.length >= 2 && climaCalido ? 'alto' : (plagas.length ? 'medio' : 'bajo');
    var nivelEnf = alertasSanidad.length ? 'alto' : ((climaHumedo && critica) ? 'alto' : (climaHumedo || critica ? 'medio' : 'bajo'));
    if (!cultivo || !fecha) nivelPlagas = nivelEnf = 'nd';

    var pCfg = _sanNivelCfg(nivelPlagas);
    var eCfg = _sanNivelCfg(nivelEnf);
    var climaTxt = clima.prob3 || clima.lluvia3 || !isNaN(clima.hr)
      ? 'HR ' + (isNaN(clima.hr) ? '-' : Math.round(clima.hr) + '%') + ' · lluvia 3d ' + clima.lluvia3.toFixed(0) + ' mm · prob ' + Math.round(clima.prob3) + '%'
      : 'Esperando datos climáticos del lote';
    var etapaTxt = etapa ? etapa : (fecha ? 'Seguimiento fenológico activo' : 'Falta fecha de siembra');

    var _pvSan = lote && lote._climaPulvLive;
    var _pvCls = _pvSan ? (_pvSan.estado === 'no_apto' ? 'alto' : _pvSan.estado === 'precaucion' ? 'medio' : 'bajo') : (climaHumedo || climaCalido ? 'medio' : 'bajo');
    var _pvCol = _pvCls === 'alto' ? '#E07A5F' : _pvCls === 'medio' ? '#D6A84A' : '#6DBF82';
    var _pvLbl = _pvSan ? _pvSan.label : (climaHumedo || climaCalido ? 'Revisar ventana' : 'Sin alerta fuerte');
    var _pvDet = _pvSan
      ? ('Viento ' + (isFinite(_pvSan.vientoKmh) ? Math.round(_pvSan.vientoKmh) + ' km/h' : '—') + (isFinite(_pvSan.rafagasKmh) && _pvSan.rafagasKmh > 20 ? (' · Ráfagas ' + Math.round(_pvSan.rafagasKmh) + ' km/h') : '') + ' · HR ' + (isFinite(_pvSan.hrPct) ? Math.round(_pvSan.hrPct) + '%' : '—') + (isFinite(_pvSan.deltaT) ? (' · ΔT ' + _pvSan.deltaT + '°C') : ''))
      : 'Ventana climática, deriva, agua y registro del lote';

    var html = '<div class="dlw-panel dlw-san-panel" id="dl-sanidad-' + loteId + '">';
    html += '<div class="dlw-san-head">';
    html +=   '<div><div class="dlw-panel-titulo">' + (esPreSiemSan ? 'Guardia de pre-siembra y barbecho' : 'Guardia sanitaria') + '</div>'
          +   '<div class="dlw-san-sub">' + (esPreSiemSan
                ? ('Faltan ' + diasFaltanSan + ' d para sembrar ' + esc(cultivo || 'el cultivo') + ' (' + esc(fmtFechaCorta(fecha)) + '). Foco en barbecho limpio, cama de siembra y ventana de aplicación.')
                : 'Situación actual para decidir recorridas y entrar al detalle.') + '</div></div>';
    html +=   '<div class="dlw-san-weather">' + esc(climaTxt) + '</div>';
    html += '</div>';
    html += '<div class="dlw-san-grid">';

    if (esPreSiemSan) {
      // Modo Pre-siembra: 3 tarjetas operativas reales (sin Cogollero/Tizón en suelo sin sembrar)
      var diagPre = d.ultimoDiagSiembra || null;
      var camaCls = diagPre ? (diagPre.estado === 'optimo' ? 'bajo' : 'medio') : 'medio';
      var camaCol = camaCls === 'bajo' ? '#6DBF82' : '#D6A84A';
      var camaLbl = diagPre && diagPre.veredictoCorto ? diagPre.veredictoCorto : 'Verificar humedad 0–10 cm';
      var lluviaAviso = clima.lluvia3 >= 10
        ? ('Pronóstico: ' + Math.round(clima.lluvia3) + ' mm en 72 h — evaluar piso antes de entrar.')
        : 'Revisar humedad en línea de siembra y curasemillas para cortadoras/suelo.';

      html += '<div class="dlw-san-card dlw-san-medio">';
      html +=   '<div class="dlw-san-card-top"><span class="dlw-san-ico">🌿</span><div><div class="dlw-san-title">Barbecho y Malezas</div><div class="dlw-san-risk" style="color:#D6A84A">Revisar pre-siembra</div></div></div>';
      html +=   '<div class="dlw-san-body">';
      html +=     '<div class="dlw-san-focus">Control de malezas y residuales pre-emergentes</div>';
      html +=     '<div class="dlw-san-note">Llegar a la siembra de ' + esc(cultivo || 'cultivo') + ' con lote limpio y sin escapes resistentes (HRAC).</div>';
      html +=   '</div>';
      html +=   "<button type=\"button\" class=\"dlw-san-btn\" onclick=\"window.dlAbrirModulo('malezas','" + loteId + "')\">Ver malezas</button>";
      html += '</div>';

      html += '<div class="dlw-san-card dlw-san-' + camaCls + '">';
      html +=   '<div class="dlw-san-card-top"><span class="dlw-san-ico">🌱</span><div><div class="dlw-san-title">Cama de siembra</div><div class="dlw-san-risk" style="color:' + camaCol + '">' + esc(camaLbl) + '</div></div></div>';
      html +=   '<div class="dlw-san-body">';
      html +=     '<div class="dlw-san-focus">Profundidad, temperatura y curasemillas</div>';
      html +=     '<div class="dlw-san-note">' + esc(lluviaAviso) + '</div>';
      html +=   '</div>';
      html +=   "<button type=\"button\" class=\"dlw-san-btn\" onclick=\"window.dlAbrirModulo('siembra','" + loteId + "')\">Ver condiciones de siembra</button>";
      html += '</div>';

      html += '<div class="dlw-san-card dlw-san-' + _pvCls + '">';
      html +=   '<div class="dlw-san-card-top"><span class="dlw-san-ico">💦</span><div><div class="dlw-san-title">Pulverización pre-siembra</div><div class="dlw-san-risk" style="color:' + _pvCol + '">' + esc(_pvLbl) + '</div></div></div>';
      html +=   '<div class="dlw-san-body">';
      html +=     '<div class="dlw-san-focus">' + esc(_pvDet) + '</div>';
      html +=     '<div class="dlw-san-note">Semáforo unificado con el clima actual (viento, HR y ΔT) para barbecho o pre-emergentes.</div>';
      html +=   '</div>';
      html +=   "<button type=\"button\" class=\"dlw-san-btn\" onclick=\"window.dlAbrirModulo('pulverizacion','" + loteId + "')\">Ver pulverización</button>";
      html += '</div>';
    } else {
      html += '<div class="dlw-san-card dlw-san-' + pCfg.cls + '">';
      html +=   '<div class="dlw-san-card-top"><span class="dlw-san-ico">🐛</span><div><div class="dlw-san-title">Plagas</div><div class="dlw-san-risk" style="color:' + pCfg.color + '">' + pCfg.label + '</div></div></div>';
      html +=   '<div class="dlw-san-body">';
      if (plagas.length) {
        html += '<div class="dlw-san-focus">Mirar: ' + esc(plagas.slice(0, 3).join(' · ')) + '</div>';
        html += '<div class="dlw-san-note">Presión estacional para ' + esc(cultivo || 'cultivo') + '. Priorizar recorrida y umbrales del módulo.</div>';
      } else {
        html += '<div class="dlw-san-focus">Sin plaga estacional dominante este mes</div>';
        html += '<div class="dlw-san-note">Mantener monitoreo semanal y revisar bordes/lotes vecinos.</div>';
      }
      html +=   '</div>';
      html +=   "<button type=\"button\" class=\"dlw-san-btn\" onclick=\"window.dlAbrirModulo('plagas','" + loteId + "')\">Ver plagas</button>";
      html += '</div>';

      html += '<div class="dlw-san-card dlw-san-' + eCfg.cls + '">';
      html +=   '<div class="dlw-san-card-top"><span class="dlw-san-ico">🦠</span><div><div class="dlw-san-title">Enfermedades</div><div class="dlw-san-risk" style="color:' + eCfg.color + '">' + eCfg.label + '</div></div></div>';
      html +=   '<div class="dlw-san-body">';
      if (alertasSanidad.length) {
        var alertaTxt = _alertaTexto(alertasSanidad[0]);
        html += '<div class="dlw-san-focus">Alerta activa: ' + esc(String(alertaTxt).substring(0, 72)) + '</div>';
      } else {
        html += '<div class="dlw-san-focus">Mirar: ' + esc(enfBase.slice(0, 3).join(' · ')) + '</div>';
      }
      html += '<div class="dlw-san-note">' + esc(etapaTxt) + (climaHumedo ? ' · ambiente húmedo favorable.' : ' · sin señal climática fuerte.') + '</div>';
      html +=   '</div>';
      html +=   "<button type=\"button\" class=\"dlw-san-btn\" onclick=\"window.dlAbrirModulo('alerta-sanitaria','" + loteId + "')\">Ver enfermedades</button>";
      html += '</div>';

      html += '<div class="dlw-san-card dlw-san-' + _pvCls + '">';
      html +=   '<div class="dlw-san-card-top"><span class="dlw-san-ico">💦</span><div><div class="dlw-san-title">Pulverización</div><div class="dlw-san-risk" style="color:' + _pvCol + '">' + esc(_pvLbl) + '</div></div></div>';
      html +=   '<div class="dlw-san-body">';
      html +=     '<div class="dlw-san-focus">' + esc(_pvDet) + '</div>';
      html +=     '<div class="dlw-san-note">Semáforo unificado con viento, humedad relativa y ΔT actuales del lote.</div>';
      html +=   '</div>';
      html +=   "<button type=\"button\" class=\"dlw-san-btn\" onclick=\"window.dlAbrirModulo('pulverizacion','" + loteId + "')\">Ver pulverización</button>";
      html += '</div>';
    }

    html += '</div>';
    html += '<div class="dlw-san-foot">' + (esPreSiemSan
      ? 'Las alertas de plagas y enfermedades foliares (Cogollero, Tizón, etc.) se activan automáticamente al confirmar la siembra.'
      : 'Prioridad de recorrida calculada por cultivo, etapa, estacionalidad y clima del lote.') + '</div>';
    html += '</div>';
    return html;
  }

  function renderBarraCiclo(ck, fechaSiembra) {
    var fenDurCiclo = parseFloat(ck['am_fen_duracion_ciclo']) || 0;
    if (!fechaSiembra || fenDurCiclo <= 0) return '';
    var hoy = new Date();
    var siem = new Date(fechaSiembra + 'T12:00:00');
    var dias = Math.max(0, Math.round((hoy - siem) / 86400000));
    var pct  = Math.min(100, Math.round(dias / fenDurCiclo * 100));
    if (pct <= 0) return '';
    var col  = pct > 85 ? '#C8A255' : '#6DBF82';
    return [
      '<div class="dl-ciclo">',
        '<div class="dl-ciclo-label"><span>🌱 Ciclo</span><span style="color:' + col + '">' + pct + '%</span></div>',
        '<div class="dl-hidrico-bar"><div class="dl-hidrico-fill" style="width:' + pct + '%;background:' + col + '"></div></div>',
      '</div>'
    ].join('');
  }

  // ── MINI-MAPA SATELITAL (lazy via IntersectionObserver) ──
  var _mapaObserver = null;
  function _destroyMiniMaps() {
    if (_mapaObserver) {
      try { _mapaObserver.disconnect(); } catch(e) {}
      _mapaObserver = null;
    }
    Object.keys(_mapaInstances).forEach(function(id) {
      try { _mapaInstances[id].remove(); } catch(e) {}
    });
    _mapaInstances = {};
  }

  function _mountSingleMiniMap(lote, leafletCoords, el) {
    if (!el || _mapaInstances[lote.id] || typeof L === 'undefined') return;
    try {
      var map = L.map(el, {
        zoomControl: false, attributionControl: false,
        dragging: false, touchZoom: false, doubleClickZoom: false,
        scrollWheelZoom: false, keyboard: false, tap: false
      });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19, tileSize: 256
      }).addTo(map);
      var poly = L.polygon(leafletCoords, {
        color: '#6DBF82', weight: 2,
        fillColor: '#6DBF82', fillOpacity: 0.15
      }).addTo(map);
      map.fitBounds(poly.getBounds(), { padding: [6, 6] });
      map.invalidateSize();
      _mapaInstances[lote.id] = map;
    } catch(e) {}
  }

  function _initMiniMaps(lotes) {
    if (typeof L === 'undefined') return;
    var pending = [];
    lotes.forEach(function(lote) {
      var d = lote.data || {};
      var leafletCoords;
      if (Array.isArray(d.polygon) && d.polygon.length > 2) {
        leafletCoords = d.polygon.map(function(p) { return [p.lat, p.lng]; });
      } else if (d.geojson && d.geojson.geometry && Array.isArray(d.geojson.geometry.coordinates)) {
        var ring = d.geojson.geometry.coordinates[0] || [];
        if (ring.length > 2) leafletCoords = ring.map(function(c) { return [c[1], c[0]]; });
      }
      if (!leafletCoords) return;
      var el = document.getElementById('dl-mapa-' + lote.id);
      if (!el) return;
      pending.push({ lote: lote, coords: leafletCoords, el: el });
    });
    if (!pending.length) return;
    if (typeof IntersectionObserver === 'function' && pending.length > 4) {
      var byEl = new Map();
      _mapaObserver = new IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          if (!entry.isIntersecting) return;
          var item = byEl.get(entry.target);
          if (item) {
            _mountSingleMiniMap(item.lote, item.coords, item.el);
            byEl.delete(entry.target);
          }
          if (_mapaObserver) _mapaObserver.unobserve(entry.target);
        });
      }, { rootMargin: '220px 0px' });
      pending.forEach(function(item) {
        byEl.set(item.el, item);
        _mapaObserver.observe(item.el);
      });
    } else {
      pending.forEach(function(item) { _mountSingleMiniMap(item.lote, item.coords, item.el); });
    }
  }

  // ── CLIMA ASÍNCRONO EN CARDS ─────────────────────────
  function _sgParaCapa(sg, top, bottom) {
    if (typeof window.amSoilAtDepth === 'function') return window.amSoilAtDepth(sg, top, bottom);
    var hs = sg && Array.isArray(sg.horizontes) ? sg.horizontes : [];
    if (!hs.length) return sg;
    var out = {}, pesos = {};
    hs.forEach(function(h) {
      var overlap = Math.max(0, Math.min(bottom, Number(h.bottom)) - Math.max(top, Number(h.top)));
      if (!overlap) return;
      ['sand','clay','silt','soc','da'].forEach(function(k) {
        var n = Number(h[k]);
        if (!isFinite(n)) return;
        out[k] = (out[k] || 0) + n*overlap;
        pesos[k] = (pesos[k] || 0) + overlap;
      });
    });
    Object.keys(out).forEach(function(k) { out[k] /= pesos[k]; });
    return Object.keys(out).length ? out : sg;
  }

  function _soilDataForLote(lote) {
    var d = lote.data || {};
    var sg = Object.assign({}, d.sgDatos || {});
    if (sg.sand == null) sg.sand = d['sg-sand'];
    if (sg.clay == null) sg.clay = d['sg-clay'];
    if (sg.soc == null) sg.soc = d['sg-soc'];
    if (sg.da == null) sg.da = d['sg-da'];
    var lab = d.labDatos || {};
    if (lab.da != null) sg.da = lab.da;
    if (lab.cc != null) sg.cc = lab.cc;
    if (lab.pmp != null) sg.pmp = lab.pmp;
    if (lab.retencionBase) sg.retencionBase = lab.retencionBase;
    return sg;
  }

  function _soilProfileForLote(lote, cur, et0, rootDepthCm, kcOverride) {
    if (!lote || !cur || typeof window.amSoilWaterProfile !== 'function') return null;
    var d = lote.data || {};
    var sg = _soilDataForLote(lote);
    var suelo = d['sg-textura'] || (d.calcKeys || {})['am_siembra_suelo'] || '';
    var cultivo = d.cultivo || (d.calcKeys || {})['am_siembra_cultivo'] || '';
    var kc = Number(kcOverride);
    if (!isFinite(kc) || kc <= 0) kc = parseFloat((d.calcKeys || {})['am_fen_kc_hoy']) || 1;
    var layers = [
      { theta:cur.soil_moisture_3_to_9cm,  depthCm:6,  sg:_sgParaCapa(sg,3,9) },
      { theta:cur.soil_moisture_9_to_27cm, depthCm:18, sg:_sgParaCapa(sg,9,27) },
      { theta:cur.soil_moisture_27_to_81cm, depthCm:54, sg:_sgParaCapa(sg,27,81) }
    ];
    if (Number.isFinite(Number(rootDepthCm))) {
      var restante = Math.max(6, Math.min(78, Number(rootDepthCm)-3));
      layers = layers.map(function(layer) {
        if (restante <= 0) return null;
        var usa = Math.min(layer.depthCm, restante);
        restante -= usa;
        return { theta:layer.theta, depthCm:usa, sg:layer.sg };
      }).filter(Boolean);
    }
    return window.amSoilWaterProfile(layers, suelo, sg, { cultivo:cultivo, et0:et0, kc:kc });
  }

  function _diasDesdeFecha(fecha) {
    if (!fecha) return 0;
    var d = new Date(fecha + 'T12:00:00');
    var hoy = new Date(); hoy.setHours(12,0,0,0);
    return isNaN(d.getTime()) ? 0 : Math.max(0, Math.round((hoy-d)/86400000));
  }

  function _hourlySoilForDate(hourly, fecha) {
    hourly = hourly || {};
    var times = hourly.time || [];
    var idx = times.indexOf(fecha + 'T12:00');
    if (idx < 0) idx = times.findIndex(function(t) { return String(t).slice(0,10) === fecha; });
    if (idx < 0) return null;
    return {
      soil_moisture_3_to_9cm:(hourly.soil_moisture_3_to_9cm || [])[idx],
      soil_moisture_9_to_27cm:(hourly.soil_moisture_9_to_27cm || [])[idx],
      soil_moisture_27_to_81cm:(hourly.soil_moisture_27_to_81cm || [])[idx],
    };
  }

  function _prefetchHydricAutomationBatch(lotes) {
    if (!window.AM_SB || !window.AM_SESION || !window.AM_SESION.id || !Array.isArray(lotes) || !lotes.length) {
      return Promise.resolve();
    }
    var ids = lotes.map(function(l) { return String(l.id); }).filter(function(id) { return !_hydricAutoCache[id]; });
    if (!ids.length) return Promise.resolve();
    return Promise.all([
      window.AM_SB.from('hydric_calibrations')
        .select('lote_id,samples,bias_layers,mae_layers,updated_at')
        .in('lote_id', ids),
      window.AM_SB.from('hydric_latest')
        .select('lote_id,summary,updated_at')
        .in('lote_id', ids),
      window.AM_SB.from('hydric_events')
        .select('lote_id,client_event_id,event_type,event_at,amount_mm,efficiency,effective_mm,metadata')
        .in('lote_id', ids)
        .order('event_at', { ascending: false })
        .limit(Math.min(500, ids.length * 25))
    ]).then(function(rows) {
      var calBy = {}, latBy = {}, evBy = {};
      ((rows[0] && !rows[0].error && rows[0].data) || []).forEach(function(r) { calBy[String(r.lote_id)] = r; });
      ((rows[1] && !rows[1].error && rows[1].data) || []).forEach(function(r) { latBy[String(r.lote_id)] = r; });
      ((rows[2] && !rows[2].error && rows[2].data) || []).forEach(function(r) {
        var k = String(r.lote_id);
        if (!evBy[k]) evBy[k] = [];
        evBy[k].push(r);
      });
      ids.forEach(function(id) {
        var res = { calibration: calBy[id] || null, latest: latBy[id] || null, events: evBy[id] || [] };
        _hydricAutoCache[id] = res;
        try {
          if (res.latest && res.latest.summary && Array.isArray(window.AM_LOTES)) {
            var lObj = window.AM_LOTES.find(function(x) { return x && String(x.id) === id; });
            if (lObj) {
              lObj.data = lObj.data || {};
              lObj.data.hydricAutomation = Object.assign({ run_date: res.latest.updated_at }, res.latest.summary);
            }
          }
        } catch (_) {}
      });
    }).catch(function() {});
  }

  function _fetchHydricAutomation(loteId) {
    if (!window.AM_SB || !window.AM_SESION || !window.AM_SESION.id) return Promise.resolve(null);
    if (_hydricAutoCache[loteId]) return Promise.resolve(_hydricAutoCache[loteId]);
    return Promise.all([
      window.AM_SB.from('hydric_calibrations')
        .select('samples,bias_layers,mae_layers,updated_at')
        .eq('lote_id', loteId).maybeSingle(),
      window.AM_SB.from('hydric_latest')
        .select('summary,updated_at')
        .eq('lote_id', loteId).maybeSingle(),
      window.AM_SB.from('hydric_events')
        .select('client_event_id,event_type,event_at,amount_mm,efficiency,effective_mm,metadata')
        .eq('lote_id', loteId)
        .order('event_at', { ascending:false })
        .limit(100)
    ]).then(function(rows) {
      var result = {
        calibration:rows[0] && !rows[0].error ? rows[0].data : null,
        latest:rows[1] && !rows[1].error ? rows[1].data : null,
        events:rows[2] && !rows[2].error && Array.isArray(rows[2].data) ? rows[2].data : []
      };
      _hydricAutoCache[loteId] = result;
      try {
        if (result.latest && result.latest.summary && Array.isArray(window.AM_LOTES)) {
          var lObj = window.AM_LOTES.find(function (x) { return x && x.id === loteId; });
          if (lObj) {
            lObj.data = lObj.data || {};
            lObj.data.hydricAutomation = Object.assign({ run_date: result.latest.updated_at }, result.latest.summary);
          }
        }
      } catch (_) {}
      return result;
    }).catch(function() { return null; });
  }

  var _omSoilClassCache = {};
  var _omSoilClassPending = {};
  var OM_SOIL_CLS_TTL_MS = 30 * 24 * 3600 * 1000;

  function _getCachedOmSoilClass(cKey) {
    if (_omSoilClassCache[cKey]) return _omSoilClassCache[cKey];
    try {
      var raw = localStorage.getItem('am_om_soilcls_v1_' + cKey);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.cls && (Date.now() - (parsed.ts || 0)) < OM_SOIL_CLS_TTL_MS) {
          _omSoilClassCache[cKey] = parsed.cls;
          return parsed.cls;
        }
      }
    } catch (_) {}
    return null;
  }

  function _fetchOpenMeteoSoilClass(coords) {
    if (!coords || typeof window.amInferOpenMeteoSoilClass !== 'function' || !window.amOpenMeteo) {
      return Promise.resolve(null);
    }
    var cKey = coords.lat.toFixed(2) + ',' + coords.lng.toFixed(2);
    var cached = _getCachedOmSoilClass(cKey);
    if (cached) return Promise.resolve(cached);
    if (_omSoilClassPending[cKey]) return _omSoilClassPending[cKey];
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + coords.lat.toFixed(4) +
              '&longitude=' + coords.lng.toFixed(4) +
              '&hourly=soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm' +
              '&past_days=60&forecast_days=1&timezone=auto';
    _omSoilClassPending[cKey] = window.amOpenMeteo.fetchJson(url, { endpoint: 'forecast' })
      .then(function(data) {
        var cls = data && data.hourly ? window.amInferOpenMeteoSoilClass(data.hourly) : null;
        if (cls) {
          _omSoilClassCache[cKey] = cls;
          try { localStorage.setItem('am_om_soilcls_v1_' + cKey, JSON.stringify({ ts: Date.now(), cls: cls })); } catch (_) {}
        }
        return cls;
      })
      .catch(function() { return null; })
      .finally(function() { delete _omSoilClassPending[cKey]; });
    return _omSoilClassPending[cKey];
  }

  function _reconcileTextureForLote(cur, lote, omSoilClass) {
    if (!cur || !lote || typeof window.amReconcileOpenMeteoSoilMoisture !== 'function') return cur;
    var cls = omSoilClass;
    if (!cls) {
      var coords = _coordsFromLote(lote);
      if (coords) cls = _getCachedOmSoilClass(coords.lat.toFixed(2) + ',' + coords.lng.toFixed(2));
    }
    if (!cls) return cur;
    var d = lote.data || {};
    var suelo = d['sg-textura'] || (d.calcKeys || {})['am_siembra_suelo'] || '';
    var rec = window.amReconcileOpenMeteoSoilMoisture(cur, cls, suelo, _soilDataForLote(lote));
    if (rec && rec.reconciled && rec.current) {
      var out = Object.assign({}, rec.current);
      out._omReconciledClass = cls.label;
      return out;
    }
    return cur;
  }

  function _applyHydricBias(cur, hydric, lote, omSoilClass) {
    if (!cur) return cur;
    var bias = hydric && hydric.calibration && hydric.calibration.bias_layers || {};
    var out = Object.assign({}, cur);
    [
      ['soil_moisture_3_to_9cm','sm39'],
      ['soil_moisture_9_to_27cm','sm927'],
      ['soil_moisture_27_to_81cm','sm2781']
    ].forEach(function(pair) {
      var value = Number(out[pair[0]]);
      var correction = Number(bias[pair[1]]);
      if (isFinite(value) && isFinite(correction)) {
        correction = Math.max(-0.25, Math.min(0.25, correction));
        var adjusted = value + correction;
        if (adjusted >= 0 && adjusted <= 0.8) out[pair[0]] = adjusted;
      }
    });
    return _reconcileTextureForLote(out, lote, omSoilClass);
  }

  function _hydricEventsForLote(lote, hydric) {
    var local = lote && lote.data && Array.isArray(lote.data.hydricEvents) ? lote.data.hydricEvents : [];
    var remote = hydric && Array.isArray(hydric.events) ? hydric.events.map(function(e) {
      var meta = e.metadata || {};
      return {
        clientEventId:e.client_event_id,
        eventType:e.event_type,
        eventAt:e.event_at,
        amountMm:Number(e.amount_mm) || 0,
        efficiency:Number(e.efficiency) || 1,
        effectiveMm:Number(e.effective_mm),
        campaignId:meta.campaign_id || meta.campaignId || ''
      };
    }) : [];
    var map = {};
    local.concat(remote).forEach(function(e) {
      if (!e) return;
      var key = e.clientEventId || (String(e.eventAt || e.fecha || '') + '_' + e.eventType + '_' + e.amountMm);
      map[key] = e;
    });
    return Object.keys(map).map(function(k) { return map[k]; });
  }

  function _irrigationForDate(lote, fecha, hydric) {
    var events = _hydricEventsForLote(lote, hydric);
    if (!Array.isArray(events)) return { mm:0, efficiency:1 };
    var selected = events.filter(function(event) {
      return event && event.eventType === 'irrigation' &&
        String(event.eventAt || event.fecha || '').slice(0,10) === fecha;
    });
    var gross = selected.reduce(function(sum, event) { return sum+(Number(event.amountMm) || 0); }, 0);
    var effective = selected.reduce(function(sum, event) {
      return sum+(Number(event.amountMm) || 0)*(Number(event.efficiency) || 1);
    }, 0);
    return { mm:gross, efficiency:gross > 0 ? effective/gross : 1 };
  }

  function _irrigationCarryover(lote, fecha, etcDiaria, hydric) {
    var events = _hydricEventsForLote(lote, hydric);
    if (!Array.isArray(events)) return 0;
    var target = new Date(fecha + 'T12:00:00');
    if (isNaN(target.getTime())) return 0;
    return events.reduce(function(sum, event) {
      if (!event || event.eventType !== 'irrigation') return sum;
      var eventDate = String(event.eventAt || event.fecha || '').slice(0,10);
      if (!eventDate || eventDate >= fecha) return sum;
      var applied = new Date(eventDate + 'T12:00:00');
      var days = Math.max(0, Math.round((target-applied)/86400000));
      if (!isFinite(days) || days > 30) return sum;
      var effective = Number(event.effectiveMm);
      if (!isFinite(effective)) effective = (Number(event.amountMm) || 0)*(Number(event.efficiency) || 1);
      return sum+Math.max(0, effective-days*Math.max(.5, Number(etcDiaria) || 0));
    }, 0);
  }

  function _futureWeatherDays(om) {
    var hourly = om.hourly || {};
    var times = hourly.time || [];
    var now = new Date();
    var pad = function(n) { return String(n).padStart(2, '0'); };
    var desde = now.getFullYear() + '-' + pad(now.getMonth()+1) + '-' + pad(now.getDate()) +
      'T' + pad(now.getHours()) + ':00';
    var grupos = {};
    var orden = [];
    times.forEach(function(t, idx) {
      if (String(t) < desde) return;
      var fecha = String(t).slice(0,10);
      if (!grupos[fecha]) {
        grupos[fecha] = { fecha:fecha, et0:0, precipitacion:0, probabilidad:0 };
        orden.push(fecha);
      }
      var g = grupos[fecha];
      g.et0 += Math.max(0, Number((hourly.et0_fao_evapotranspiration || [])[idx]) || 0);
      g.precipitacion += Math.max(0, Number((hourly.precipitation || [])[idx]) || 0);
      g.probabilidad = Math.max(g.probabilidad,
        Math.max(0, Number((hourly.precipitation_probability || [])[idx]) || 0));
    });
    return orden.slice(0,16).map(function(fecha) { return grupos[fecha]; });
  }

  function _buildWaterOutlook(lote, om, hydric) {
    if (!lote || !om || typeof window.amSoilWaterOutlook !== 'function' ||
        typeof window.amCropWaterStage !== 'function') return null;
    var d = lote.data || {};
    var ck = d.calcKeys || {};
    var daily = om.daily || {};
    var diasMeteo = _futureWeatherDays(om);
    if (!diasMeteo.length) return null;
    var cultivo = d.cultivo || ck['am_siembra_cultivo'] || '';
    var fechaSiembra = _fechaSiembraEfectiva(d, ck, cultivo);
    var diasBase = _diasDesdeFecha(fechaSiembra);
    var ciclo = parseFloat(ck['am_fen_duracion_ciclo']) || 150;
    var etapaHoy = window.amCropWaterStage(cultivo, diasBase, ciclo);
    var et0Hoy = (daily.et0_fao_evapotranspiration || [])[0];
    if (!isFinite(Number(et0Hoy))) et0Hoy = diasMeteo[0].et0;
    var currentCalibrado = _applyHydricBias(om.current || {}, hydric, lote);
    var perfilInicial = _soilProfileForLote(lote, currentCalibrado, et0Hoy, etapaHoy.raizCm, etapaHoy.kc);
    if (!perfilInicial) return null;
    var carryoverRiego = _irrigationCarryover(lote, diasMeteo[0].fecha, Number(et0Hoy)*etapaHoy.kc, hydric);
    if (carryoverRiego > 0) {
      perfilInicial = Object.assign({}, perfilInicial);
      perfilInicial.aguaUtilMm = Math.min(perfilInicial.capacidadUtilMm,
        perfilInicial.aguaUtilMm+carryoverRiego);
      perfilInicial.pct = perfilInicial.capacidadUtilMm > 0
        ? perfilInicial.aguaUtilMm/perfilInicial.capacidadUtilMm*100 : perfilInicial.pct;
    }
    var prevRaiz = etapaHoy.raizCm;
    var dias = diasMeteo.map(function(meteo, idx) {
      var fecha = meteo.fecha;
      var etapa = window.amCropWaterStage(cultivo, diasBase+idx+1, ciclo);
      var curDia = idx === 0 ? currentCalibrado : _applyHydricBias(_hourlySoilForDate(om.hourly, fecha), hydric, lote);
      var irrigation = _irrigationForDate(lote, fecha, hydric);
      var perfilNuevo = curDia
        ? _soilProfileForLote(lote, curDia, meteo.et0, etapa.raizCm, etapa.kc)
        : null;
      var perfilRaizAnterior = curDia
        ? _soilProfileForLote(lote, curDia, meteo.et0, prevRaiz, etapa.kc)
        : null;
      var gananciaRaiz = perfilNuevo && perfilRaizAnterior
        ? Math.max(0, perfilNuevo.aguaUtilMm-perfilRaizAnterior.aguaUtilMm) : 0;
      prevRaiz = etapa.raizCm;
      return {
        fecha:fecha,
        et0:meteo.et0,
        kc:etapa.kc,
        precipitacion:meteo.precipitacion,
        probabilidad:meteo.probabilidad,
        riegoMm:irrigation.mm,
        eficienciaRiego:irrigation.efficiency,
        capacidadUtilMm:perfilNuevo ? perfilNuevo.capacidadUtilMm : null,
        gananciaRaizMm:gananciaRaiz,
        modeloPerfil:perfilNuevo,
        raizCm:etapa.raizCm,
      };
    });
    var outlook = window.amSoilWaterOutlook(perfilInicial, dias, {
      cultivo:cultivo,
      sg:_soilDataForLote(lote),
      kc:etapaHoy.kc,
      horizonte:Math.min(16, dias.length),
    });
    if (outlook) {
      outlook.raizActualCm = etapaHoy.raizCm;
      outlook.kcActual = etapaHoy.kc;
      outlook.perfilInicial = perfilInicial;
      outlook.calibrationSamples = Number(hydric && hydric.calibration && hydric.calibration.samples) || 0;
      outlook.automationUpdatedAt = hydric && hydric.latest && hydric.latest.updated_at || '';
      outlook.irrigationCarryoverMm = carryoverRiego;
    }
    return outlook;
  }

  function _renderHumedadInCard(lote, data, hydric, omSoilClass) {
    var el = document.getElementById('dl-hidrico-' + lote.id);
    if (!el) return;
    var cur = _applyHydricBias(data.current || {}, hydric, lote, omSoilClass);
    var perfil = _soilProfileForLote(lote, cur, data.et0);
    if (!perfil || perfil.pct == null) {
      el.innerHTML = '';
      return;
    }
    // Reconciliar con Balance Hídrico calibrado reciente (<=7d) para evitar contradicciones
    // entre Mis Lotes, Hub y Planificación/Balance Hídrico
    var ckCard = (lote && lote.data && lote.data.calcKeys) || {};
    var bhMmC = parseFloat(ckCard['am_hidrico_agua_actual_mm']);
    var bhCcC = parseFloat(ckCard['am_hidrico_cap_max_mm']);
    var bhAtC = ckCard['am_hidrico_calculado_at'] ? new Date(ckCard['am_hidrico_calculado_at']).getTime() : NaN;
    var bhEdadDias = isFinite(bhAtC) ? (Date.now() - bhAtC) / 86400000 : 999;
    var usarBhCalibrado = isFinite(bhAtC) && bhEdadDias <= 7 && isFinite(bhMmC) && bhMmC >= 0 && isFinite(bhCcC) && bhCcC > 0 && bhMmC <= bhCcC * 1.15;

    var pct = usarBhCalibrado
      ? Math.max(0, Math.min(100, Math.round((bhMmC / bhCcC) * 100)))
      : Math.round(perfil.pct);
    var color = pct < 30 ? '#D4522A' : pct < 60 ? '#C8A255' : '#6DBF82';
    var bajoPmp = !usarBhCalibrado && (perfil.thetaVolumetrica <= perfil.pmp || pct <= 0);
    var valorPct = bajoPmp ? 'PMP est.' : pct + '%';
    var detalleAgua = usarBhCalibrado
      ? Math.round(bhMmC) + ' / ' + Math.round(bhCcC) + ' mm útiles · Balance hídrico'
      : (bajoPmp
        ? 'θ ' + (perfil.thetaVolumetrica*100).toFixed(1) + '% vol · 0 mm utiles estimados sobre PMP (no es 0 mm totales)'
        : 'θ ' + (perfil.thetaVolumetrica*100).toFixed(1) + '% vol · ' + Math.round(perfil.aguaUtilMm) + ' mm útiles');
    var title = usarBhCalibrado
      ? ('Balance hídrico calibrado del lote: ' + Math.round(bhMmC) + ' / ' + Math.round(bhCcC) + ' mm útiles (' + pct + '%)')
      : ('Open-Meteo ' + perfil.profundidadCm + ' cm · θ ' +
        (perfil.thetaVolumetrica * 100).toFixed(1) + '% vol · PMP ' +
        (perfil.pmp * 100).toFixed(0) + '% · estrés ' +
        (perfil.critica * 100).toFixed(0) + '% · CC ' + (perfil.cc * 100).toFixed(0) + '%' + (cur && cur._omReconciledClass ? ' · normalizado desde ' + cur._omReconciledClass : ''));
    el.innerHTML = '<div class="dl-hidrico" title="' + esc(title) + '">' +
      '<div class="dl-hidrico-top"><span>💧 Agua útil actual</span><strong style="color:' + color + '">' + valorPct + '</strong></div>' +
      '<div class="dl-hidrico-bar"><div class="dl-hidrico-fill" style="width:' + pct + '%;background:' + color + '"></div></div>' +
      '<div style="font-size:.62rem;color:rgba(237,224,196,.54);margin-top:.22rem">' + detalleAgua + '</div>' +
      '</div>';
    lote._hidricoLive = {
      pct: pct,
      theta: perfil.thetaVolumetrica,
      cc: perfil.cc,
      pmp: perfil.pmp,
      aguaUtilMm: usarBhCalibrado ? Math.round(bhMmC) : Math.round(perfil.aguaUtilMm),
      capMaxMm: usarBhCalibrado ? Math.round(bhCcC) : Math.round(perfil.capacidadUtilMm || 0),
      saturado: usarBhCalibrado ? (pct >= 98) : ((perfil.cc > 0 && perfil.thetaVolumetrica >= perfil.cc * 1.08) || pct >= 98),
      fuente: usarBhCalibrado ? 'balance_hidrico' : 'open_meteo_live',
      ts: Date.now()
    };
    _syncRadarConTelemetriaViva(lote);
  }

  var _radarSyncTimer = null;
  function _syncRadarConTelemetriaViva(lote) {
    try {
      if (lote && typeof window.amRadarEvaluarLote === 'function' && typeof window.amRadarBadgeHtml === 'function') {
        var bEl = document.getElementById('dl-radar-badge-' + lote.id);
        if (bEl) bEl.innerHTML = window.amRadarBadgeHtml(window.amRadarEvaluarLote(lote));
      }
      clearTimeout(_radarSyncTimer);
      _radarSyncTimer = setTimeout(function() {
        var wrap = document.getElementById('dl-radar-panel-wrap');
        if (wrap && typeof window.amRadarRenderPanel === 'function') {
          var visibles = _agruparLotesDuplicados(window.AM_LOTES || []);
          wrap.innerHTML = window.amRadarRenderPanel(visibles);
        }
      }, 120);
    } catch (_) {}
  }

  function _fetchClimaCards(lotes) {
    lotes.forEach(function(lote) {
      var coords = _coordsFromLote(lote);
      if (!coords) return;
      var el = document.getElementById('dl-clima-' + lote.id);
      if (!el) return;
      var cKey = coords.lat.toFixed(2) + ',' + coords.lng.toFixed(2);
      if (_climaCache[cKey]) {
        lote._climaPulvLive = { estado: _climaCache[cKey].pulvEstado || 'apto', label: _climaCache[cKey].pulvLabel || '', vientoKmh: _climaCache[cKey].wind, hrPct: _climaCache[cKey].hr, deltaT: _climaCache[cKey].deltaT, temp: _climaCache[cKey].temp, probLluvia: _climaCache[cKey].prob, ts: Date.now() };
        _renderClimaInCard(el, _climaCache[cKey]);
        _renderHumedadInCard(lote, _climaCache[cKey]);
        Promise.all([_fetchHydricAutomation(lote.id), _fetchOpenMeteoSoilClass(coords)]).then(function(pair) {
          if (pair[0] || pair[1]) _renderHumedadInCard(lote, _climaCache[cKey], pair[0], pair[1]);
        });
        return;
      }
      var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + coords.lat.toFixed(4) +
                '&longitude=' + coords.lng.toFixed(4) +
                '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm' +
                '&daily=precipitation_probability_max,et0_fao_evapotranspiration' +
                '&forecast_days=1&timezone=auto';
      window.amOpenMeteo.fetchJson(url, { endpoint:'forecast' })
        .then(function(data) {
          if (!data) return;
          var temp = data.current ? data.current.temperature_2m : null;
          var prob = (data.daily && data.daily.precipitation_probability_max)
                     ? data.daily.precipitation_probability_max[0] : null;
          var et0 = data.daily && data.daily.et0_fao_evapotranspiration
            ? data.daily.et0_fao_evapotranspiration[0] : null;
          var hrNow = data.current ? data.current.relative_humidity_2m : null;
          var windNow = data.current ? data.current.wind_speed_10m : null;
          var gustNow = data.current ? data.current.wind_gusts_10m : null;
          var deltaT = null;
          if (isFinite(temp) && isFinite(hrNow)) {
            var tw = temp * Math.atan(0.151977 * Math.sqrt(hrNow + 8.313659)) + Math.atan(temp + hrNow) - Math.atan(hrNow - 1.676331) + 0.00391838 * Math.pow(hrNow, 1.5) * Math.atan(0.023101 * hrNow) - 4.686035;
            deltaT = Math.round((temp - tw) * 10) / 10;
          }
          var pulvEstado = 'apto', pulvLabel = 'Apto pulverizar';
          if ((isFinite(gustNow) && gustNow > 30) || (isFinite(windNow) && windNow > 25) || (isFinite(deltaT) && deltaT > 10) || (isFinite(hrNow) && hrNow < 40) || (isFinite(prob) && prob >= 65)) {
            pulvEstado = 'no_apto';
            pulvLabel = (isFinite(gustNow) && gustNow > 30) ? ('No apto · Ráfagas ' + Math.round(gustNow) + ' km/h')
                      : (isFinite(windNow) && windNow > 25) ? ('No apto · Viento ' + Math.round(windNow) + ' km/h')
                      : (isFinite(deltaT) && deltaT > 10) ? ('No apto · ΔT ' + deltaT + '°C')
                      : (isFinite(hrNow) && hrNow < 40) ? ('No apto · HR ' + Math.round(hrNow) + '%')
                      : 'No apto · Lluvia';
          } else if ((isFinite(gustNow) && gustNow > 20) || (isFinite(windNow) && (windNow > 15 || windNow < 3)) || (isFinite(deltaT) && (deltaT > 8 || deltaT < 2)) || (isFinite(hrNow) && hrNow < 55) || (isFinite(prob) && prob >= 40)) {
            pulvEstado = 'precaucion'; pulvLabel = 'Precaución pulverizar';
          }
          var result = { temp: temp, prob: prob, et0: et0, hr: hrNow, wind: windNow, gusts: gustNow, deltaT: deltaT, pulvEstado: pulvEstado, pulvLabel: pulvLabel, current: data.current || {} };
          _climaCache[cKey] = result;
          var el2 = document.getElementById('dl-clima-' + lote.id);
          lote._climaPulvLive = { estado: result.pulvEstado, label: result.pulvLabel, vientoKmh: result.wind, rafagasKmh: result.gusts, hrPct: result.hr, deltaT: result.deltaT, temp: result.temp, probLluvia: result.prob, ts: Date.now() };
          if (el2) _renderClimaInCard(el2, result);
          _renderHumedadInCard(lote, result);
          Promise.all([_fetchHydricAutomation(lote.id), _fetchOpenMeteoSoilClass(coords)]).then(function(pair) {
            if (pair[0] || pair[1]) _renderHumedadInCard(lote, result, pair[0], pair[1]);
          });
        })
        .catch(function() {});
    });
  }

  function _fetchSueloCards(lotes) {
    if (typeof window.sgAutoFetchLote !== 'function') return;
    lotes.forEach(function(lote) {
      var ts  = parseInt((lote.data || {})['sg-ts'] || 0, 10);
      var age = Date.now() - ts;
      if (!ts || age > 90 * 24 * 3600 * 1000) {
        window.sgAutoFetchLote(lote).then(function() {
          var coords = _coordsFromLote(lote);
          if (!coords) return;
          var cKey = coords.lat.toFixed(2) + ',' + coords.lng.toFixed(2);
          if (_climaCache[cKey]) {
            _renderHumedadInCard(lote, _climaCache[cKey]);
            Promise.all([_fetchHydricAutomation(lote.id), _fetchOpenMeteoSoilClass(coords)]).then(function(pair) {
          if (pair[0] || pair[1]) _renderHumedadInCard(lote, _climaCache[cKey], pair[0], pair[1]);
        });
          }
        }).catch(function() {});
      }
    });
  }

  // ── HUB DATA PANEL ─────────────────────────────────────
  async function _fetchHubData(loteId) {
    var el = document.getElementById('dl-hub-datos-' + loteId);
    if (!el) return;

    var lote = getLote(loteId);
    if (!lote) return;
    var coords = _coordsFromLote(lote);
    if (!coords) {
      el.innerHTML = '<div class="dl-hub-datos-nocoord">📍 Agregá coordenadas al lote para ver datos climáticos y de suelo.</div>';
      return;
    }

    var lat = coords.lat, lng = coords.lng;
    var now = new Date();
    var mes = now.getMonth() + 1;
    var cacheKey = loteId + '_' + mes;

    // Check cache (session TTL for NASA, 15min effectively via session)
    if (_hubDataCache[cacheKey]) {
      _renderHubDatos(el, _hubDataCache[cacheKey], loteId);
      return;
    }

    try {
      var [omData, nasaProps, ensoResult, hydricAuto, omSoilCls] = await Promise.all([
        window.amOpenMeteo.fetchJson('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng +
          '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,soil_temperature_0cm,' +
          'soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm' +
          '&hourly=soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm,' +
          'et0_fao_evapotranspiration,precipitation,precipitation_probability' +
          '&daily=et0_fao_evapotranspiration,precipitation_probability_max,precipitation_sum,' +
          'temperature_2m_max,temperature_2m_min,weather_code' +
          '&timezone=auto&forecast_days=16', { endpoint:'forecast' }),
        (typeof window.buscarNASAPower === 'function'
          ? window.buscarNASAPower(lat, lng, mes)
          : Promise.resolve(null)),
        (window.ENSO && typeof window.ENSO.getFaseENSO === 'function'
          ? window.ENSO.getFaseENSO().catch(function() { return null; })
          : Promise.resolve(null)),
        _fetchHydricAutomation(loteId),
        _fetchOpenMeteoSoilClass(coords)
      ]);

      var result = { om: omData, nasa: nasaProps, enso: ensoResult, hydric:hydricAuto, omSoilClass:omSoilCls };
      _hubDataCache[cacheKey] = result;
      if (!document.getElementById('dl-hub-datos-' + loteId)) return; // user navigated away
      _renderHubDatos(el, result, loteId);
    } catch(e) {
      if (el) el.innerHTML = '<div class="dl-hub-datos-error">Error cargando datos. Comprobá la conexión.</div>';
    }
  }

  function _renderHubDatos(el, data, loteId) {
    var html = '';

    // ── Open-Meteo panel ────────────────────────────────────
    var om = data.om || {};
    var cur = om.current || {};
    var day = (om.daily || {});

    var tAire  = cur.temperature_2m != null ? cur.temperature_2m.toFixed(1) + '°C' : '—';
    var hr     = cur.relative_humidity_2m != null ? Math.round(cur.relative_humidity_2m) + '%' : '—';
    var viento = cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) + ' km/h' : '—';
    var tSuelo = cur.soil_temperature_0cm != null ? cur.soil_temperature_0cm.toFixed(1) + '°C' : '—';
    var loteHum = getLote(loteId);
    var et0Numero = day.et0_fao_evapotranspiration && day.et0_fao_evapotranspiration[0];
    var curHidrico = _applyHydricBias(cur, data.hydric, loteHum, data.omSoilClass);
    var perfilHum = _soilProfileForLote(loteHum, curHidrico, et0Numero);
    var outlookHum = _buildWaterOutlook(loteHum, om, data.hydric);
    _actualizarWidgetHidricoActual(loteId, perfilHum, outlookHum);
    var humSuelo = perfilHum && perfilHum.pct != null
      ? Math.round(perfilHum.pct) + '% útil'
      : (cur.soil_moisture_3_to_9cm != null ? (cur.soil_moisture_3_to_9cm * 100).toFixed(1) + '% vol' : '—');

    var vpd = '—';
    if (cur.temperature_2m != null && cur.relative_humidity_2m != null) {
      var T = cur.temperature_2m, H = cur.relative_humidity_2m;
      var vpdVal = 0.611 * Math.exp(17.27 * T / (T + 237.3)) * (1 - H / 100);
      vpd = vpdVal.toFixed(2) + ' kPa';
    }

    var et0 = (day.et0_fao_evapotranspiration && day.et0_fao_evapotranspiration[0] != null)
      ? day.et0_fao_evapotranspiration[0].toFixed(1) + ' mm/d' : '—';
    var pLluvia = (day.precipitation_probability_max && day.precipitation_probability_max[0] != null)
      ? day.precipitation_probability_max[0] + '%' : '—';

    // Sincronizar clima actual de Pulverización con este mismo snapshot Open-Meteo (incluyendo ráfagas wind_gusts_10m)
    if (loteHum && cur.temperature_2m != null && cur.relative_humidity_2m != null && cur.wind_speed_10m != null) {
      var _tC = Number(cur.temperature_2m), _hrC = Number(cur.relative_humidity_2m), _vC = Number(cur.wind_speed_10m);
      var _gC = cur.wind_gusts_10m != null ? Number(cur.wind_gusts_10m) : NaN;
      var _dT = Math.round(((100 - _hrC) / 5) * 0.45 * 10) / 10;
      if (_tC > 0 && _hrC > 0) {
        var _tw = _tC * Math.atan(0.151977 * Math.sqrt(_hrC + 8.313659)) + Math.atan(_tC + _hrC) - Math.atan(_hrC - 1.676331) + 0.00391838 * Math.pow(_hrC, 1.5) * Math.atan(0.023101 * _hrC) - 4.686035;
        _dT = Math.max(0, Math.round((_tC - _tw) * 10) / 10);
      }
      var _estP = ((isFinite(_gC) && _gC > 30) || _vC > 25 || _dT > 10 || _hrC < 40) ? 'no_apto'
                : ((isFinite(_gC) && _gC > 20) || _vC > 15 || _vC < 3 || _dT > 8 || _dT < 2 || _hrC < 55) ? 'precaucion'
                : 'apto';
      var _lblP = _estP === 'apto'
        ? 'Apto pulverizar'
        : (_estP === 'no_apto'
          ? ((isFinite(_gC) && _gC > 30) ? ('No apto · Ráfagas ' + Math.round(_gC) + ' km/h') : 'No apto pulverizar')
          : 'Precaución pulverizar');
      loteHum._climaPulvLive = {
        estado: _estP,
        label: _lblP,
        vientoKmh: _vC,
        rafagasKmh: isFinite(_gC) ? _gC : null,
        hrPct: _hrC,
        temp: _tC,
        deltaT: _dT,
        ts: Date.now()
      };
      // Sincronizar también el pill vivo de la tarjeta "Ventanas de pulverización" en Monitoreo
      var pvCardEl = document.getElementById('dl-mod-card-pulverizacion');
      if (pvCardEl) {
        var pvIcoL = _estP === 'apto' ? '🟢 ' : _estP === 'precaucion' ? '🟡 ' : '🔴 ';
        var pvToneL = _estP === 'apto' ? 'ok' : 'warn';
        var pvBadge = pvCardEl.querySelector('.dl-mod-status');
        var pvTxtL = pvIcoL + _lblP + (isFinite(_vC) && _lblP.indexOf('km/h') < 0 ? (' · ' + Math.round(_vC) + ' km/h') : '');
        pvCardEl.classList.remove('is-ok', 'is-warn', 'is-info');
        pvCardEl.classList.add('has-status', 'is-' + pvToneL);
        if (pvBadge) {
          pvBadge.className = 'dl-mod-status is-' + pvToneL;
          pvBadge.textContent = pvTxtL;
        }
      }
    }

    // Hidratar la columna derecha de "Estado actual del lote" con clima en vivo compacto
    var climaBodyEl = document.getElementById('dlw-clima-live-body-' + loteId);
    if (climaBodyEl) {
      climaBodyEl.innerHTML =
        '<div class="dlw-clima-live-grid">' +
          '<div><span>🌡️ T° aire</span><strong>' + esc(tAire) + '</strong></div>' +
          '<div><span>💦 HR</span><strong>' + esc(hr) + '</strong></div>' +
          '<div><span>🌬️ Viento</span><strong>' + esc(viento) + '</strong></div>' +
          '<div><span>🌧️ P. lluvia</span><strong>' + esc(pLluvia) + '</strong></div>' +
          '<div><span>🌱 T° suelo</span><strong>' + esc(tSuelo) + '</strong></div>' +
          '<div><span>🌿 ET₀ / VPD</span><strong>' + esc(et0) + ' · ' + esc(vpd) + '</strong></div>' +
        '</div>';
    }

    // Construir bloques técnicos crudos en una variable separada para mostrarlos colapsados
    var rawHtml = '';
    rawHtml += '<div class="dl-hdatos-sec">';
    rawHtml +=   '<div class="dl-hdatos-titulo">📡 Open-Meteo · Tiempo real</div>';
    rawHtml +=   '<div class="dl-hdatos-grid">';
    rawHtml +=     _hdKV('🌡️', 'T° aire', tAire);
    rawHtml +=     _hdKV('💦', 'HR', hr);
    rawHtml +=     _hdKV('🌬️', 'Viento', viento);
    rawHtml +=     _hdKV('🌧️', 'P. lluvia', pLluvia);
    rawHtml +=     _hdKV('🌡', 'T° suelo', tSuelo);
    rawHtml +=     _hdKV('💧', 'Hum. suelo', humSuelo);
    rawHtml +=     _hdKV('🌿', 'ET₀', et0);
    rawHtml +=     _hdKV('🌫️', 'VPD', vpd);
    rawHtml +=   '</div>';
    rawHtml += '</div>';

    if (perfilHum && perfilHum.pct != null) {
      var fuenteH = perfilHum.fuenteUmbrales === 'laboratorio' ? 'Laboratorio'
        : perfilHum.fuenteUmbrales === 'soilgrids-ptf-horizontes' ? 'SoilGrids por horizonte + PTF'
        : perfilHum.fuenteUmbrales === 'soilgrids-ptf' ? 'SoilGrids + PTF Saxton–Rawls'
        : 'Tipo de suelo (referencia)';
      rawHtml += '<div class="dl-hdatos-sec">';
      rawHtml +=   '<div class="dl-hdatos-titulo">💧 Estado hídrico del perfil · 3–81 cm (Open-Meteo)</div>';
      rawHtml +=   '<div class="dl-hdatos-grid">';
      rawHtml +=     _hdKV('🧪', 'Humedad volumétrica', (perfilHum.thetaVolumetrica*100).toFixed(1) + '% vol');
      if (perfilHum.humedadGravimetrica != null) {
        var daEsLab = !!(loteHum && loteHum.data && loteHum.data.labDatos && loteHum.data.labDatos.da != null);
        rawHtml +=   _hdKV('⚖️', 'Humedad gravimétrica' + (daEsLab ? '' : ' estim.'), (perfilHum.humedadGravimetrica*100).toFixed(1) + '% masa');
      }
      rawHtml +=     _hdKV('💧', 'Agua total', Math.round(perfilHum.aguaTotalMm) + ' mm');
      var aguaUtilTexto = perfilHum.thetaVolumetrica <= perfilHum.pmp || perfilHum.pct <= 0
        ? '0 mm sobre PMP estimado (≤ PMP)'
        : Math.round(perfilHum.aguaUtilMm) + ' mm · ' + Math.round(perfilHum.pct) + '%';
      rawHtml +=     _hdKV('🌱', 'Agua útil sobre PMP', aguaUtilTexto);
      rawHtml +=     _hdKV('📉', 'Agotamiento', Math.round(perfilHum.agotamientoMm) + ' mm');
      rawHtml +=     _hdKV('⚠️', 'Inicio de estrés', Math.round(perfilHum.pctCritico) + '% útil · θ ' + (perfilHum.critica*100).toFixed(1) + '%');
      rawHtml +=   '</div>';
      rawHtml +=   '<div style="font-size:.66rem;color:rgba(237,224,196,.62);line-height:1.5;margin-top:.55rem">PMP ' +
        (perfilHum.pmp*100).toFixed(1) + '% vol · CC ' + (perfilHum.cc*100).toFixed(1) +
        '% vol · p FAO-56 ' + perfilHum.p.toFixed(2) + ' · ETc ' + perfilHum.etc.toFixed(1) +
        ' mm/d · Umbrales: ' + esc(fuenteH) + '. Humedad actual: modelo Open-Meteo, no sensor de lote. ' +
        (perfilHum.humedadGravimetrica != null ? 'La gravimétrica se deriva con densidad aparente ' + (daEsLab ? 'de laboratorio.' : 'estimada por SoilGrids.') : '') +
        '</div>';
      rawHtml += '</div>';
    }

    // ── NASA POWER + ENSO panel ──────────────────────────
    var nasaClaves = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    var mesNombres = ['','Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
    var nowN = new Date();
    var mesN = nowN.getMonth() + 1;
    var mKey = nasaClaves[mesN - 1];
    var mesNom = mesNombres[mesN];

    var nasa = data.nasa;
    var enso = data.enso;

    var ensoBadge = '';
    var precFactor = 1;
    if (enso) {
      var fase = enso.fase || 'neutro';
      var factorAdj = (window.ENSO && typeof window.ENSO.getFactorAjuste === 'function')
        ? window.ENSO.getFactorAjuste(fase) : 0;
      precFactor = 1 + factorAdj;
      var faseLabel = fase === 'niño' ? 'El Niño' : fase === 'niña' ? 'La Niña' : 'Neutro';
      var faseColor = fase === 'niño' ? '#D4835A' : fase === 'niña' ? '#7B8DC8' : '#6DBF82';
      var pctStr = factorAdj !== 0 ? ' · ' + (factorAdj > 0 ? '+' : '') + Math.round(factorAdj * 100) + '% prec.' : '';
      ensoBadge = '<span class="dl-hdatos-badge" style="background:' + faseColor + '22;border-color:' + faseColor + '44;color:' + faseColor + '">' + esc(mesNom) + ' · ' + faseLabel + pctStr + '</span>';

      // Persistir fase ENSO en lote.data para que el score widget la use
      // sin necesidad de que el usuario haya ejecutado el módulo ENSO
      var loteEnso = getLote(loteId);
      if (loteEnso) {
        loteEnso.data = loteEnso.data || {};
        if (!loteEnso.data['hub-enso-fase']) {
          loteEnso.data['hub-enso-fase'] = faseLabel;
          if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
        }
      }
    }

    if (nasa) {
      var nGet = function(k) { return nasa[k] ? nasa[k][mKey] : null; };
      var rad  = nGet('ALLSKY_SFC_SW_DWN');
      var tmax = nGet('T2M_MAX');
      var tmin = nGet('T2M_MIN');
      var precD = nGet('PRECTOTCORR');
      var et0N = nGet('EVPTRNS');
      var rhN  = nGet('RH2M');
      var precM  = precD  != null ? precD  * 30 * precFactor : null;
      var et0M   = et0N   != null ? et0N   * 30 : null;
      var balHid = precM  != null && et0M != null ? precM - et0M : null;
      var drd    = precM  != null ? Math.max(0, Math.min(24, Math.round(precM / 14))) : null;

      rawHtml += '<div class="dl-hdatos-sec dl-hdatos-sec-nasa">';
      rawHtml +=   '<div class="dl-hdatos-titulo"><span>🚀 NASA POWER · Histórico 30 años</span>' + ensoBadge + '</div>';
      rawHtml +=   '<div class="dl-hdatos-grid">';
      rawHtml +=     _hdKV('☀️', 'Radiación', rad != null ? rad.toFixed(1) + ' MJ/m²/d' : '—');
      rawHtml +=     _hdKV('💧', 'Prec/mes', precM != null ? precM.toFixed(0) + ' mm' : '—');
      rawHtml +=     _hdKV('🌡', 'T°máx', tmax != null ? tmax.toFixed(1) + '°C' : '—');
      rawHtml +=     _hdKV('🥶', 'T°mín', tmin != null ? tmin.toFixed(1) + '°C' : '—');
      rawHtml +=     _hdKV('🌿', 'ET₀/mes', et0M != null ? et0M.toFixed(0) + ' mm' : '—');
      rawHtml +=     _hdKV('💦', 'HR', rhN != null ? rhN.toFixed(0) + '%' : '—');
      rawHtml +=     _hdKV('📅', 'Días lluvia', drd != null ? '~' + drd + ' d' : '—');
      var balColor = balHid != null ? (balHid >= 0 ? '#6DBF82' : '#D4522A') : '';
      rawHtml +=     _hdKV('📊', 'Balance', balHid != null ? '<strong style="color:' + balColor + '">' + (balHid >= 0 ? '+' : '') + balHid.toFixed(0) + ' mm</strong>' : '—', true);
      rawHtml +=   '</div>';
      rawHtml += '</div>';
    }

    // ── SoilGrids panel ──────────────────────────────────
    var loteObj = getLote(loteId);
    var sgDatos = null;
    var sgCacheIncompleto = false;
    function _sgNum(v) {
      if (v === '' || v == null || String(v).toLowerCase() === 'nan') return null;
      var n = parseFloat(v);
      return isFinite(n) ? n : null;
    }
    function _sgSanitize(sg) {
      if (!sg) return null;
      return {
        ph:      _sgNum(sg.ph),
        clay:    _sgNum(sg.clay),
        sand:    _sgNum(sg.sand),
        soc:     _sgNum(sg.soc),
        n:       _sgNum(sg.n),
        da:      _sgNum(sg.da),
        cec:     _sgNum(sg.cec),
        textura: sg.textura || null
      };
    }
    function _sgDesdeLoteData(lote) {
      var d = lote && lote.data ? lote.data : null;
      if (!d || !d['sg-textura']) return null;
      return {
        ph:      _sgNum(d['sg-ph']),
        clay:    _sgNum(d['sg-clay']),
        sand:    _sgNum(d['sg-sand']),
        soc:     _sgNum(d['sg-soc']),
        n:       _sgNum(d['sg-n']),
        da:      _sgNum(d['sg-da']),
        cec:     _sgNum(d['sg-cec']),
        textura: d['sg-textura'] || null
      };
    }
    function _sgMerge(base, fallback) {
      base = _sgSanitize(base) || {};
      fallback = fallback || {};
      ['ph','clay','sand','soc','n','da','cec','textura'].forEach(function(k) {
        if ((base[k] === '' || base[k] == null) && fallback[k] != null && fallback[k] !== '') base[k] = fallback[k];
      });
      return base;
    }
    function _sgCompleto(sg) {
      sg = _sgSanitize(sg);
      return !!(sg && sg.clay != null && sg.sand != null && sg.soc != null && sg.n != null && sg.da != null && sg.cec != null);
    }
    try {
      var sgRaw = localStorage.getItem('sg_full_' + loteId);
      if (sgRaw) {
        var sgCache = JSON.parse(sgRaw);
        if (sgCache && sgCache.datos) sgDatos = sgCache.datos;
      }
    } catch(_e) {}

    // Fallback to lote.data fields
    if (!sgDatos && loteObj && loteObj.data && loteObj.data['sg-textura']) {
      var d = loteObj.data;
      sgDatos = {
        ph:      d['sg-ph']   !== '' && d['sg-ph']   != null ? parseFloat(d['sg-ph'])   : null,
        clay:    d['sg-clay'] !== '' && d['sg-clay'] != null ? parseFloat(d['sg-clay']) : null,
        sand:    d['sg-sand'] !== '' && d['sg-sand'] != null ? parseFloat(d['sg-sand']) : null,
        soc:     d['sg-soc']  !== '' && d['sg-soc']  != null ? parseFloat(d['sg-soc'])  : null,
        n:       d['sg-n']    !== '' && d['sg-n']    != null ? parseFloat(d['sg-n'])    : null,
        da:      d['sg-da']   !== '' && d['sg-da']   != null ? parseFloat(d['sg-da'])   : null,
        cec:     d['sg-cec']  !== '' && d['sg-cec']  != null ? parseFloat(d['sg-cec'])  : null,
        textura: d['sg-textura'] || null
      };
    }

    sgDatos = _sgMerge(sgDatos, _sgDesdeLoteData(loteObj));
    sgCacheIncompleto = !!sgDatos && !_sgCompleto(sgDatos);
    if (sgCacheIncompleto) {
      try { localStorage.removeItem('sg_full_' + loteId); } catch (_) {}
      if (loteObj && loteObj.data) {
        ['sg-textura','sg-ph','sg-clay','sg-sand','sg-soc','sg-n','sg-da','sg-cec','sg-lat','sg-lon','sg-ts'].forEach(function(k) { delete loteObj.data[k]; });
        if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
      }
      sgDatos = null;
    }

    if (sgDatos) {
      var sgTexturaUsda = sgDatos.textura || '—';
      if (typeof window.sueloClasificarUSDA === 'function' && sgDatos.sand != null && sgDatos.clay != null) {
        var limoEst = Math.max(0, 100 - sgDatos.sand - sgDatos.clay);
        var uSg = window.sueloClasificarUSDA(sgDatos.sand, limoEst, sgDatos.clay);
        var uNom = typeof uSg === 'string' ? uSg : (uSg && uSg.nombre ? uSg.nombre : '');
        if (uNom) sgTexturaUsda = uNom;
      }
      rawHtml += '<div class="dl-hdatos-sec dl-hdatos-sec-sg">';
      rawHtml +=   '<div class="dl-hdatos-titulo" style="display:flex;align-items:center;justify-content:space-between">🌍 SoilGrids ISRIC · 250 m <button onclick="dlSgRefrescar(\'' + loteId + '\')" style="background:none;border:none;font-size:.75rem;cursor:pointer;color:rgba(237,224,196,.45);padding:0 0 0 .4rem" title="Forzar nueva consulta">🔄</button></div>';
      rawHtml +=   '<div class="dl-hdatos-grid">';
      rawHtml +=     _hdKV('🧪', 'pH', sgDatos.ph != null ? (sgDatos.ph.toFixed ? sgDatos.ph.toFixed(1) : sgDatos.ph) : '—');
      rawHtml +=     _hdKV('🏺', 'Arcilla', sgDatos.clay != null ? sgDatos.clay.toFixed(0) + '%' : '—');
      rawHtml +=     _hdKV('🏖', 'Arena', sgDatos.sand != null ? sgDatos.sand.toFixed(0) + '%' : '—');
      rawHtml +=     _hdKV('🌿', 'C.org', sgDatos.soc != null ? sgDatos.soc.toFixed(1) + ' g/kg' : '—');
      rawHtml +=     _hdKV('🔬', 'N total', sgDatos.n != null ? sgDatos.n.toFixed(2) + ' g/kg' : '—');
      rawHtml +=     _hdKV('⚖️', 'DA', sgDatos.da != null ? sgDatos.da.toFixed(2) + ' g/cm³' : '—');
      rawHtml +=     _hdKV('⚡', 'CEC', sgDatos.cec != null ? sgDatos.cec.toFixed(1) + ' cmol' : '—');
      rawHtml +=     _hdKV('🗺', 'Textura USDA', sgTexturaUsda);
      rawHtml +=   '</div>';
      rawHtml += '</div>';
    } else {
      // trigger background fetch if not cached
      if (loteObj && typeof window.sgAutoFetchLote === 'function') {
        window.sgAutoFetchLote(loteObj).then(function() {
          var elNow = document.getElementById('dl-hub-datos-' + loteId);
          if (elNow) {
            var sgRaw2 = localStorage.getItem('sg_full_' + loteId);
            if (sgRaw2) {
              delete _hubDataCache[loteId + '_' + (new Date().getMonth() + 1)];
              _fetchHubData(loteId);
            }
          }
        });
        rawHtml += '<div class="dl-hdatos-sec dl-hdatos-sec-sg">';
        rawHtml +=   '<div class="dl-hdatos-titulo">🌍 SoilGrids ISRIC · 250 m</div>';
        rawHtml +=   '<div class="dl-hdatos-loading-sub">Consultando base de datos de suelos...</div>';
        rawHtml += '</div>';
      }
    }

    // ── Pronóstico 7 días (siempre visible arriba del acordeón técnico) ──
    var omF = data.om || {};
    var dF  = omF.daily || {};
    if (dF.time && dF.time.length > 0) {
      var diasNom = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
      html += '<div class="dl-hdatos-sec dl-hdatos-sec-prono">';
      html +=   '<div class="dl-hdatos-titulo">🌧️ Pronóstico 7 días · Open-Meteo</div>';
      html +=   '<div class="dl-prono-row">';
      for (var di = 0; di < Math.min(7, dF.time.length); di++) {
        var fecha   = new Date(dF.time[di] + 'T12:00:00');
        var dNom    = di === 0 ? 'Hoy' : di === 1 ? 'Mañana' : diasNom[fecha.getDay()];
        var wco     = dF.weather_code ? dF.weather_code[di] : 0;
        var wEmoji  = _wmoEmoji(wco);
        var tmax    = dF.temperature_2m_max ? dF.temperature_2m_max[di] : null;
        var tmin    = dF.temperature_2m_min ? dF.temperature_2m_min[di] : null;
        var prob    = dF.precipitation_probability_max ? dF.precipitation_probability_max[di] : null;
        var mm      = dF.precipitation_sum ? dF.precipitation_sum[di] : null;
        var probPct = prob != null ? Math.round(prob) : 0;
        var barColor = probPct >= 70 ? '#5A9FD4' : probPct >= 40 ? '#7BB8D4' : 'rgba(237,224,196,.2)';
        var textColor = probPct >= 40 ? '#9CCFE8' : 'rgba(237,224,196,.45)';

        html += '<div class="dl-prono-dia">';
        html +=   '<div class="dl-prono-nom">' + esc(dNom) + '</div>';
        html +=   '<div class="dl-prono-ico">' + wEmoji + '</div>';
        html +=   '<div class="dl-prono-temp">';
        html +=     (tmax != null ? '<span class="dl-prono-tmax">' + Math.round(tmax) + '°</span>' : '');
        html +=     (tmin != null ? '<span class="dl-prono-tmin">' + Math.round(tmin) + '°</span>' : '');
        html +=   '</div>';
        html +=   '<div class="dl-prono-bar-wrap">';
        html +=     '<div class="dl-prono-bar" style="height:' + probPct + '%;background:' + barColor + '"></div>';
        html +=   '</div>';
        html +=   '<div class="dl-prono-prob" style="color:' + textColor + '">' + (prob != null ? probPct + '%' : '—') + '</div>';
        html +=   '<div class="dl-prono-mm">' + (mm != null && mm > 0 ? mm.toFixed(1) + ' mm' : '—') + '</div>';
        html += '</div>';
      }
      html +=   '</div>';
      html += '</div>';
    }

    if (rawHtml) {
      html += '<details class="dl-hdatos-acc">'
            +   '<summary>🔬 Telemetría y datos crudos (Open-Meteo · Perfil 3–81 cm · NASA 30 años · SoilGrids)</summary>'
            +   '<div class="dl-hdatos-acc-body">' + rawHtml + '</div>'
            + '</details>';
    }

    el.innerHTML = html || '<div class="dl-hub-datos-empty">Sin datos disponibles.</div>';
    var sanEl = document.getElementById('dl-sanidad-' + loteId);
    var sanLote = getLote(loteId);
    if (sanEl && sanLote) sanEl.outerHTML = renderSanidadMonitoreo(sanLote, data);
  }

  function _wmoEmoji(code) {
    if (code === 0)                          return '☀️';
    if (code <= 2)                           return '🌤️';
    if (code === 3)                          return '☁️';
    if (code <= 48)                          return '🌫️';
    if (code <= 57)                          return '🌦️';
    if (code <= 67)                          return '🌧️';
    if (code <= 77)                          return '❄️';
    if (code <= 82)                          return '🌦️';
    if (code <= 86)                          return '🌨️';
    if (code <= 99)                          return '⛈️';
    return '🌡';
  }

  function _hdKV(ico, label, val, raw) {
    var valStr = raw ? val : esc(String(val));
    return '<div class="dl-hdatos-item">' +
      '<span class="dl-hdatos-ico">' + ico + '</span>' +
      '<div class="dl-hdatos-content">' +
        '<span class="dl-hdatos-label">' + esc(label) + '</span>' +
        '<span class="dl-hdatos-val">' + valStr + '</span>' +
      '</div>' +
      '</div>';
  }

  function _renderClimaInCard(el, data) {
    var parts = [];
    if (data.temp !== null && data.temp !== undefined) {
      parts.push('🌡️ ' + parseFloat(data.temp).toFixed(1) + '°C');
    }
    if (data.prob !== null && data.prob !== undefined) {
      var p = parseInt(data.prob, 10);
      var col = p > 60 ? '#7AAEF5' : p > 30 ? '#C8A255' : 'rgba(237,224,196,.4)';
      parts.push('<span style="color:' + col + '">🌧️ ' + p + '%</span>');
    }
    if (parts.length) {
      el.innerHTML = '<div class="dl-card-clima">' + parts.join('<span class="dl-clima-sep"> · </span>') + '</div>';
    }
  }

  // ── HELPERS DE HTML ──────────────────────────────────
  function breadcrumb(crumbs, actual) {
    var html = '<nav class="dl-breadcrumb">';
    crumbs.forEach(function (c) {
      html += '<button class="dl-bc-btn" onclick="' + c.onclick + '">' + c.label + '</button>';
      html += '<span class="dl-bc-sep">/</span>';
    });
    html += '<span class="dl-bc-actual">' + actual + '</span>';
    html += '</nav>';
    return html;
  }

  function chip(contenido, size) {
    var cls = 'dl-chip' + (size === 'lg' ? ' dl-chip-lg' : '');
    return '<span class="' + cls + '">' + contenido + '</span>';
  }

  async function _fetchLugar(loteId) {
    var lote = getLote(loteId);
    if (!lote) return;
    // Si ya está guardado, no hacer nada (renderHub ya lo mostró)
    if (lote.data && lote.data['geo-lugar']) return;
    var coords = _coordsFromLote(lote);
    if (!coords) return;
    var el = document.getElementById('dl-hub-lugar-' + loteId);
    if (!el) return;
    try {
      var res = await fetch(
        'https://nominatim.openstreetmap.org/reverse?lat=' + coords.lat +
        '&lon=' + coords.lng + '&format=json&zoom=10&accept-language=es',
        { headers: { 'Accept': 'application/json' } }
      );
      var json = await res.json();
      var addr = json.address || {};
      var loc  = addr.city || addr.town || addr.village || addr.hamlet || '';
      var dist = addr.county || addr.state_district || '';
      var lugar = loc && dist ? loc + ', ' + dist : loc || dist || addr.state || '';
      if (!lugar) return;
      lote.data['geo-lugar'] = lugar;
      if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
      var elNow = document.getElementById('dl-hub-lugar-' + loteId);
      if (elNow) elNow.innerHTML = '📍 ' + esc(lugar);
    } catch(_e) {
      var elNow = document.getElementById('dl-hub-lugar-' + loteId);
      if (elNow) elNow.style.display = 'none';
    }
  }

  function getLote(id) {
    return (window.AM_LOTES || []).find(function (l) { return l.id === id; }) || null;
  }

  function fechaLocalISO() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function _numOrNull(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    var n = parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  function _siembraDefaultProfundidad(cultivo) {
    var c = String(cultivo || '').toLowerCase();
    try { c = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch(_) {}
    if (c.indexOf('trigo') >= 0 || c.indexOf('cebada') >= 0) return '3.5';
    if (c.indexOf('colza') >= 0) return '1.5';
    if (c.indexOf('maiz') >= 0 || c.indexOf('girasol') >= 0 || c.indexOf('sorgo') >= 0) return '4.5';
    if (c.indexOf('soja') >= 0) return '3.0';
    return '';
  }

  function _siembraDefaultStand(cultivo, plan) {
    var keys = ['standEsperado','plantasObjetivo','plantasLogradas','densidadObjetivo','densidad','semillasM2'];
    for (var i = 0; i < keys.length; i++) {
      var n = _numOrNull(plan && plan[keys[i]]);
      if (n !== null) return String(n);
    }
    var c = String(cultivo || '').toLowerCase();
    try { c = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch(_) {}
    if (c.indexOf('trigo') >= 0 || c.indexOf('cebada') >= 0) return '250';
    if (c.indexOf('colza') >= 0) return '70';
    if (c.indexOf('maiz') >= 0) return '7';
    if (c.indexOf('girasol') >= 0) return '4';
    if (c.indexOf('sorgo') >= 0) return '18';
    if (c.indexOf('soja') >= 0) return '28';
    return '';
  }

  function _siembraResumenSnapshot(snapshot) {
    if (!snapshot) return '';
    var p = snapshot.postSiembra || snapshot;
    var out = [];
    if (p.profundidadCm != null) out.push('Prof. ' + p.profundidadCm + ' cm');
    if (p.humedadPercibida) out.push('Humedad ' + p.humedadPercibida);
    if (p.calidadTapado) out.push('Tapado ' + p.calidadTapado);
    if (p.standEsperado != null) out.push('Stand esperado ' + p.standEsperado + (p.standUnidad ? ' ' + p.standUnidad : ''));
    if (p.maquinaObs) out.push('Maquina: ' + p.maquinaObs);
    if (p.observaciones) out.push(p.observaciones);
    return out.join(' · ');
  }

  function _guardarBitacoraSiembra(lote, grupo, entry, snapshot) {
    if (!lote || !lote.data || !entry || !entry.fecha) return;
    var now = new Date();
    var idBase = 'siembra-' + (lote.id || 'lote') + '-' + grupo + '-' + entry.fecha;
    var nota = _siembraResumenSnapshot(snapshot) || 'Siembra realizada.';
    var bit = {
      id: idBase,
      fecha: entry.fecha,
      hora: now.toTimeString().slice(0, 5),
      loteId: lote.id || '',
      loteNombre: lote.nombre || '',
      cultivo: entry.cultivo || '',
      etapa: 'Post-siembra',
      diasSiembra: 0,
      coord: (lote.data && lote.data.coord) || '',
      tipo: 'siembra_acto',
      nota: nota,
      grupo: grupo,
      siembraSnapshot: snapshot
    };
    var listaLote = Array.isArray(lote.data.bitacora) ? lote.data.bitacora.slice() : [];
    listaLote = listaLote.filter(function(e) { return e && e.id !== bit.id; });
    listaLote.push(bit);
    lote.data.bitacora = listaLote.slice(-200);
    lote.data.ultimaRecorrida = entry.fecha;
    try {
      var raw = localStorage.getItem('am_bitacora_v2');
      var lista = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(lista)) lista = [];
      lista = lista.filter(function(e) { return e && e.id !== bit.id; });
      lista.push(bit);
      localStorage.setItem('am_bitacora_v2', JSON.stringify(lista.slice(-200)));
    } catch(_) {}
  }

  function _modalSnapshotSiembra(opts, callback) {
    opts = opts || {};
    var cultivo = opts.cultivo || '';
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(28,18,8,.58);z-index:9999;display:flex;align-items:center;justify-content:center;padding:.8rem;backdrop-filter:blur(4px)';

    var card = document.createElement('div');
    card.style.cssText = 'background:#fff;border-radius:14px;width:100%;max-width:430px;max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(28,18,8,.25);font-family:"DM Sans",sans-serif;color:#1c1208';
    card.innerHTML =
      '<form id="dl-siembra-post-form" style="padding:1rem">' +
        '<div style="font-weight:800;font-size:1rem;color:#1c1208">Registrar siembra realizada</div>' +
        '<div style="font-size:.74rem;color:#6b5b45;margin:.2rem 0 .85rem">' + esc(opts.loteNombre || '') + (cultivo ? ' · ' + esc(cultivo) : '') + '</div>' +
        _fieldDate('dlps-fecha', 'Fecha', opts.fecha || fechaLocalISO()) +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.55rem">' +
          _fieldNum('dlps-prof', 'Prof. lograda cm', opts.profundidad || '') +
          _fieldNum('dlps-stand', 'Stand esperado', opts.stand || '') +
        '</div>' +
        _fieldSelect('dlps-stand-unidad', 'Unidad stand', ['plantas/m2','plantas/m lineal','semillas/m2'], opts.standUnidad || 'plantas/m2') +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.55rem">' +
          _fieldSelect('dlps-humedad', 'Humedad percibida', ['Adecuada','Justa','Seca','Exceso'], opts.humedad || 'Adecuada') +
          _fieldSelect('dlps-tapado', 'Calidad de tapado', ['Bueno','Regular','Deficiente','Variable'], opts.tapado || 'Bueno') +
        '</div>' +
        _fieldText('dlps-maq', 'Dudas/observaciones de maquina', 'Ej: corte de rastrojo, dosificador, rueda tapadora, patinaje...', '') +
        _fieldText('dlps-obs', 'Observaciones utiles para emergencia/resiembra', 'Ej: sectores con barro, cabeceras, costras, profundidad variable...', '') +
        '<div style="display:flex;gap:.55rem;justify-content:flex-end;margin-top:.9rem;position:sticky;bottom:0;background:#fff;padding-top:.6rem">' +
          '<button type="button" id="dlps-cancel" style="border:1.5px solid #d4c9b8;background:#fff;color:#5a4a32;border-radius:8px;padding:.52rem .9rem;font-size:.82rem;cursor:pointer;font-family:inherit">Cancelar</button>' +
          '<button type="submit" style="border:none;background:#2A5A3A;color:#fff;border-radius:8px;padding:.55rem 1rem;font-size:.82rem;font-weight:800;cursor:pointer;font-family:inherit">Guardar siembra</button>' +
        '</div>' +
      '</form>';

    function close(val) {
      if (overlay.parentNode) document.body.removeChild(overlay);
      callback(val || null);
    }
    function val(id) {
      var el = document.getElementById(id);
      return el ? String(el.value || '').trim() : '';
    }
    overlay.addEventListener('click', function(e) { if (e.target === overlay) close(null); });
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    document.getElementById('dlps-cancel').addEventListener('click', function() { close(null); });
    document.getElementById('dl-siembra-post-form').addEventListener('submit', function(e) {
      e.preventDefault();
      var fecha = val('dlps-fecha');
      if (!fecha) return;
      fecha = (typeof window.amFechaISO === 'function') ? window.amFechaISO(fecha) : fecha;
      close({
        fecha: fecha,
        postSiembra: {
          version: 1,
          tipo: 'post-siembra',
          fechaCaptura: fechaLocalISO(),
          cultivo: cultivo,
          profundidadCm: _numOrNull(val('dlps-prof')),
          humedadPercibida: val('dlps-humedad'),
          calidadTapado: val('dlps-tapado'),
          maquinaObs: val('dlps-maq'),
          standEsperado: _numOrNull(val('dlps-stand')),
          standUnidad: val('dlps-stand-unidad'),
          observaciones: val('dlps-obs')
        }
      });
    });
    setTimeout(function() {
      var f = document.getElementById('dlps-fecha');
      if (f) f.focus();
    }, 40);
  }

  function _fieldDate(id, label, value) {
    return '<label style="display:flex;flex-direction:column;gap:.25rem;margin-bottom:.55rem"><span style="font-size:.64rem;font-weight:800;color:#675642;text-transform:uppercase;letter-spacing:.05em">' + label + '</span><input id="' + id + '" type="date" value="' + esc(value) + '" style="border:1.5px solid #d4c9b8;border-radius:8px;padding:.52rem .65rem;font-size:.84rem;font-family:inherit;color:#1c1208"></label>';
  }
  function _fieldNum(id, label, value) {
    return '<label style="display:flex;flex-direction:column;gap:.25rem;margin-bottom:.55rem;min-width:0"><span style="font-size:.64rem;font-weight:800;color:#675642;text-transform:uppercase;letter-spacing:.05em">' + label + '</span><input id="' + id + '" type="number" step="0.1" value="' + esc(value) + '" style="min-width:0;border:1.5px solid #d4c9b8;border-radius:8px;padding:.52rem .65rem;font-size:.84rem;font-family:inherit;color:#1c1208"></label>';
  }
  function _fieldSelect(id, label, opts, selected) {
    return '<label style="display:flex;flex-direction:column;gap:.25rem;margin-bottom:.55rem;min-width:0"><span style="font-size:.64rem;font-weight:800;color:#675642;text-transform:uppercase;letter-spacing:.05em">' + label + '</span><select id="' + id + '" style="min-width:0;border:1.5px solid #d4c9b8;border-radius:8px;padding:.52rem .55rem;font-size:.82rem;font-family:inherit;color:#1c1208;background:#fff">' + opts.map(function(o) { return '<option value="' + esc(o) + '"' + (o === selected ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
  }
  function _fieldText(id, label, ph, value) {
    return '<label style="display:flex;flex-direction:column;gap:.25rem;margin-bottom:.55rem"><span style="font-size:.64rem;font-weight:800;color:#675642;text-transform:uppercase;letter-spacing:.05em">' + label + '</span><textarea id="' + id + '" maxlength="220" rows="2" placeholder="' + esc(ph) + '" style="border:1.5px solid #d4c9b8;border-radius:8px;padding:.52rem .65rem;font-size:.82rem;font-family:inherit;color:#1c1208;resize:vertical;line-height:1.4">' + esc(value || '') + '</textarea></label>';
  }

  function refrescarDashboardLote() {
    var refreshers = [
      'dashCampanaRefresh',
      'dashOperativoRefresh',
      'dashRefreshCards',
      'dashRendimientoRefresh',
      'dashGanttRefresh',
      'amEnsoUpdateMacroCard',
      'amEnsoRenderDetailedPanel'
    ];
    refreshers.forEach(function (fn) {
      if (typeof window[fn] === 'function') {
        try { window[fn](); } catch (_e) {}
      }
    });
  }

  // ══════════════════════════════════════════════════════
  // NAVEGACIÓN PÚBLICA
  // ══════════════════════════════════════════════════════

  window.dlAbrirLote = function (loteId) {
    activarLote(loteId);
    _loteAbierto    = loteId;
    _seccionAbierta = null;
    window.AM_CAMPANIA_GRUPO_ACTIVO = '';
    renderPanel();
  };

  window.dlAbrirSeccion = function (secKey) {
    _seccionAbierta = secKey;
    var sec = SECCIONES[secKey] || {};
    if (sec.grupo) window.AM_CAMPANIA_GRUPO_ACTIVO = sec.grupo;
    renderPanel();
  };

  window.dlGetSeccionAbierta = function () { return _seccionAbierta; };

  window.dlVolverCards = function () {
    _loteAbierto    = null;
    _seccionAbierta = null;
    window.AM_CAMPANIA_GRUPO_ACTIVO = '';
    renderPanel();
  };

  window.dlAbrirModulo = function (mod, loteId) {
    activarLote(loteId);
    var secActual = SECCIONES[_seccionAbierta] || {};
    if (secActual.grupo) window.AM_CAMPANIA_GRUPO_ACTIVO = secActual.grupo;
    if (mod === 'siembra') {
      var _lt = getLote(loteId);
      if (_lt && _lt.data) {
        if (!window.AM_SIEMBRA_GRUPO) {
          var _fg = _lt.data.faseGrupos || {};
          var _enCurso = ['verano', 'invierno'].filter(function(g) {
            return (typeof amGetFaseGrupo === 'function' ? amGetFaseGrupo(_lt, g) : _fg[g]) === 'en-curso';
          });
          var _pre = ['verano', 'invierno'].filter(function(g) {
            return (typeof amGetFaseGrupo === 'function' ? amGetFaseGrupo(_lt, g) : _fg[g]) === 'pre-siembra';
          });
          if (_enCurso.length === 1) {
            window.AM_SIEMBRA_GRUPO = _enCurso[0];
          } else if (_pre.length === 1) {
            window.AM_SIEMBRA_GRUPO = _pre[0];
          } else if (_pre.length === 0 && _enCurso.length === 0) {
            var _cult = (_lt.data.cultivo || '').toLowerCase();
            window.AM_SIEMBRA_GRUPO = (_cult === 'trigo' || _cult === 'cebada' || _cult === 'colza') ? 'invierno' : 'verano';
          }
        }
        // Si el grupo está en 'en-curso', pasar info para mostrar banner "ya sembrado"
        window.AM_SIEMBRA_SEMBRADO = null;
        if (window.AM_SIEMBRA_GRUPO) {
          var _fgFinal = typeof amGetFaseGrupo === 'function'
            ? amGetFaseGrupo(_lt, window.AM_SIEMBRA_GRUPO)
            : ((_lt.data.faseGrupos || {})[window.AM_SIEMBRA_GRUPO]);
          if (_fgFinal === 'en-curso') {
            var _srFinal = (_lt.data.siembraRealizada || {})[window.AM_SIEMBRA_GRUPO] || {};
            window.AM_SIEMBRA_SEMBRADO = {
              grupo:   window.AM_SIEMBRA_GRUPO,
              fecha:   _srFinal.fecha   || '',
              cultivo: _srFinal.cultivo || (window.AM_SIEMBRA_GRUPO === 'invierno' ? 'Trigo' : 'Soja'),
              condiciones: _srFinal.condiciones || null,
            };
          }
        }
      }
    }
    _modContext = { loteId: loteId, secKey: _seccionAbierta, mod: mod, grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' };
    if (mod === 'economia') {
      window.AM_ECO_MODO_INICIAL = (_seccionAbierta === 'monitoreo') ? 'real' : 'presupuesto';
    }
    if (typeof switchMod === 'function') switchMod(mod);
    if (mod === 'pulverizacion') {
      setTimeout(function() {
        if (typeof window.pulvPrepararAutoLote === 'function') window.pulvPrepararAutoLote();
        if (typeof window.pulvRenderHistorial === 'function') window.pulvRenderHistorial();
      }, 450);
    }
  };

  window.dlAbrirFenologiaDetalle = function(loteId) {
    window.AM_FEN_AUTO_DETALLE = true;
    window.dlAbrirModulo('fen-seg', loteId);
  };

  function _limpiarOverlaysYScroll() {
    if (typeof window.amCerrarModalNavegacion === 'function') {
      try { window.amCerrarModalNavegacion(); } catch (_) {}
    }
    var amMod = document.getElementById('am-modal');
    if (amMod) { amMod.classList.add('hidden'); amMod.style.opacity = ''; amMod.style.transform = ''; }
    var hrac = document.getElementById('pulv-hrac-modal');
    if (hrac) hrac.classList.add('hidden');
    document.querySelectorAll('.am-modal-backdrop').forEach(function (el) { el.remove(); });
    document.documentElement.classList.remove('modal-open', 'am-modal-open');
    document.body.classList.remove('modal-open', 'am-modal-open');
    document.body.style.overflow = '';
  }

  function _ocultarTopbarModulo() {
    var bar = document.getElementById('dl-mod-topbar');
    if (bar) bar.classList.add('hidden');
    document.body.classList.remove('dl-en-modulo', 'dl-nav-visible');
  }

  var _MOD_LABELS = {
    cultivares: 'Cultivares (RECSO/INTA)',
    siembra: 'Siembra',
    suelo: 'Suelo',
    hidrico: 'Balance Hídrico',
    nutricion: 'Nutrición',
    rotacion: 'Rotación',
    economia: 'Economía',
    cosecha: 'Cosecha',
    maquinaria: 'Maquinaria',
    plagas: 'Plagas',
    'alerta-sanitaria': 'Enfermedades',
    pulverizacion: 'Pulverización',
    'siembra-variable': 'Siembra Variable',
    mapa: 'Mapa Satelital',
    'donde-comprar': 'Dónde Comprar',
    asistente: 'Asistente IA',
    'fen-plan': 'Fenología · Planificación',
    'fen-seg': 'Fenología · Seguimiento',
    malezas: 'Malezas',
    bitacora: 'Bitácora',
    'huella-carbono': 'Huella de Carbono',
    'hist-campanas': 'Historial de Campañas',
    dashboard: 'Centro de Decisiones'
  };

  function _renderTopbarModulo(mod) {
    var main = document.querySelector('main');
    if (!main || mod === 'lotes') { _ocultarTopbarModulo(); return; }
    var bar = document.getElementById('dl-mod-topbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'dl-mod-topbar';
      bar.className = 'dl-mod-topbar';
      main.insertBefore(bar, main.firstChild);
    }
    var ctx = _modContext || {};
    var lote = getLote(ctx.loteId) || (typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null);
    var d = (lote && lote.data) || {};
    var grupo = ctx.grupo || (ctx.secKey === 'planfina' ? 'invierno' : ctx.secKey === 'plangruesa' ? 'verano' : '');
    var planG = grupo && d.planificacionSiembra ? d.planificacionSiembra[grupo] : null;
    var cultivo = (planG && planG.cultivo) || d.cultivo || '';
    var grupoTag = grupo === 'verano' ? 'Gruesa' : grupo === 'invierno' ? 'Fina' : '';
    var tituloVolver = ctx.secKey && lote ? tituloSeccion(lote, ctx.secKey) : (lote ? lote.nombre : 'Mis Lotes');
    var modLabel = (mod === 'economia' && ctx.secKey === 'monitoreo') ? 'Margen Bruto Real' : (_MOD_LABELS[mod] || mod);
    var sup = d.superficie ? (Math.round(parseFloat(d.superficie) * 10) / 10 + ' ha') : '';

    var _MODS_CON_PDF = {
      decision:1, nutricion:1, suelo:1, hidrico:1, cosecha:1,
      plagas:1, pulverizacion:1, cultivares:1, economia:1, 'fen-seg':1
    };
    var _btnPdfHtml = _MODS_CON_PDF[mod]
      ? '<button type="button" class="dl-mtb-btn" onclick="window.amExportarPDFModulo&&window.amExportarPDFModulo()" title="Exportar PDF de este módulo">📄 PDF</button>'
      : '';
    var _btnIaHtml = mod !== 'asistente'
      ? '<button type="button" class="dl-mtb-btn" onclick="window.dlAbrirModulo(\'asistente\'' + (lote ? ',\'' + esc(lote.id) + '\'' : '') + ')" title="Abrir Asistente IA con el contexto de este lote">🤖 IA</button>'
      : '';

    bar.className = 'dl-mod-topbar';
    bar.innerHTML =
      '<div class="dl-mtb-left">' +
        '<button type="button" class="dl-mtb-back" onclick="window.dlVolverAnterior()">← Volver a ' + esc(tituloVolver) + '</button>' +
      '</div>' +
      '<div class="dl-mtb-ctx">' +
        (lote ? '<span class="dl-mtb-pill dl-mtb-lote">📂 ' + esc(lote.nombre) + '</span>' : '') +
        (cultivo ? '<span class="dl-mtb-pill">🌱 ' + esc(cultivo) + (grupoTag ? ' · ' + grupoTag : '') + '</span>' : '') +
        (sup ? '<span class="dl-mtb-pill">' + esc(sup) + '</span>' : '') +
        '<span class="dl-mtb-pill dl-mtb-mod">' + esc(modLabel) + '</span>' +
      '</div>' +
      '<div class="dl-mtb-actions">' +
        _btnIaHtml +
        _btnPdfHtml +
        '<button type="button" class="dl-mtb-btn" onclick="window.dlToggleNavClasica&&window.dlToggleNavClasica()" title="Mostrar u ocultar barra de todos los módulos">☰ Módulos</button>' +
        '<button type="button" class="dl-mtb-btn" onclick="window.dlVolverNueva&&window.dlVolverNueva()" title="Ir a Mis Lotes">🏠 Lotes</button>' +
      '</div>';
  }

  window.dlToggleNavClasica = function () {
    document.body.classList.toggle('dl-nav-visible');
  };

  window.dlVolverAnterior = function () {
    var ctx = _modContext || {};
    _limpiarOverlaysYScroll();
    _ocultarTopbarModulo();
    document.body.classList.remove('dl-modo-clasico', 'dl-en-modulo', 'dl-nav-visible');
    document.body.classList.add('dl-modo-nuevo');

    document.querySelectorAll('.module-panel').forEach(function (p) {
      p.classList.remove('active');
    });
    var lotes = document.getElementById('mod-lotes');
    if (lotes) lotes.classList.add('active');

    if (ctx.loteId && getLote(ctx.loteId)) {
      _loteAbierto = ctx.loteId;
      _seccionAbierta = ctx.secKey || null;
    } else {
      _loteAbierto = null;
      _seccionAbierta = null;
    }

    document.querySelectorAll('.nav-tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.mod === 'lotes');
    });
    var btnVolver = document.getElementById('btn-volver-dash');
    if (btnVolver) btnVolver.classList.add('hidden');
    var btnPDF = document.getElementById('btn-pdf-modulo');
    if (btnPDF) btnPDF.classList.add('hidden');
    try {
      renderPanel();
    } catch (e) {
      console.error('[AgroMotor] Error al volver al panel anterior:', e);
      _seccionAbierta = null;
      try { renderPanel(); } catch (_) {}
    }
    try { window.scrollTo(0, 0); } catch (_) {}
  };

  window.dlEditarLote = function (loteId) {
    var lote = getLote(loteId);
    if (!lote) return;
    activarLote(loteId);
    if (typeof window.dlMostrarModalNuevoLote === 'function') {
      window.dlMostrarModalNuevoLote(loteId);
    }
  };

  window.dlMostrarRecuperacionLotes = async function () {
    if (typeof window.amListarVersionesLote !== 'function') {
      if (typeof amToast === 'function') amToast('Historial remoto no disponible', 'error');
      return;
    }
    var versiones = await window.amListarVersionesLote(null, 30);
    var html = '<div class="am-modal-backdrop" id="dl-recuperacion-modal" style="position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem">'
      + '<div style="width:min(760px,96vw);max-height:86vh;overflow:auto;background:#102018;border:1px solid rgba(109,191,130,.28);border-radius:14px;padding:1rem;color:#EDE0C4;box-shadow:0 24px 80px rgba(0,0,0,.45)">'
      + '<div style="display:flex;justify-content:space-between;gap:1rem;align-items:center;margin-bottom:.8rem">'
      + '<div><div style="font-size:1rem;font-weight:900">Recuperar lotes</div><div style="font-size:.72rem;color:rgba(237,224,196,.62)">Historial remoto de versiones guardadas</div></div>'
      + '<button onclick="document.getElementById(\'dl-recuperacion-modal\').remove()" style="background:transparent;border:1px solid rgba(237,224,196,.25);color:#EDE0C4;border-radius:8px;padding:.35rem .65rem">Cerrar</button>'
      + '</div>';
    if (!versiones.length) {
      html += '<div style="font-size:.82rem;color:rgba(237,224,196,.7)">Aun no hay versiones remotas para restaurar.</div>';
    } else {
      versiones.forEach(function(v) {
        var snap = v.snapshot || {};
        var data = snap.data || {};
        html += '<div style="border-top:1px solid rgba(237,224,196,.12);padding:.7rem 0;display:flex;justify-content:space-between;gap:.75rem;align-items:center">'
          + '<div><div style="font-weight:800">' + esc(snap.nombre || v.nombre || v.lote_id) + '</div>'
          + '<div style="font-size:.7rem;color:rgba(237,224,196,.58)">' + esc(v.accion || '') + ' - ' + esc(new Date(v.created_at).toLocaleString('es-AR')) + '</div>'
          + '<div style="font-size:.72rem;color:rgba(237,224,196,.7)">' + esc(data.cultivo || 'Sin cultivo') + (data.superficie ? ' - ' + esc(data.superficie) + ' ha' : '') + '</div></div>'
          + '<button onclick="window.dlRestaurarVersionLote(\'' + esc(v.id) + '\')" style="background:#2A5A3A;border:1px solid rgba(109,191,130,.45);color:#fff;border-radius:8px;padding:.45rem .75rem;font-weight:800">Restaurar</button>'
          + '</div>';
      });
    }
    html += '</div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
  };

  window.dlRestaurarVersionLote = async function (versionId) {
    if (!confirm('Restaurar esta version del lote?')) return;
    var ok = typeof window.amRestaurarVersionLote === 'function' ? await window.amRestaurarVersionLote(versionId) : false;
    var modal = document.getElementById('dl-recuperacion-modal');
    if (modal) modal.remove();
    if (typeof amToast === 'function') amToast(ok ? 'Lote restaurado' : 'No se pudo restaurar', ok ? 'ok' : 'error');
    renderPanel();
  };

  window.dlToggleEnsoMeses = function (btn) {
    var el = document.getElementById('dl-enso-meses');
    if (!el) return;
    var abrir = el.style.display === 'none';
    el.style.display = abrir ? 'block' : 'none';
    if (btn) btn.textContent = abrir ? 'Ocultar evolución ▴' : 'Ver evolución ▾';
  };

  window.dlEliminarLote = function (loteId) {
    var lote = getLote(loteId);
    if (!lote) return;
    var esUltimo = (window.AM_LOTES || []).length <= 1;
    var pregunta = esUltimo
      ? '¿Eliminar los datos del lote "' + lote.nombre + '"? Quedará un lote vacío para empezar de nuevo.'
      : '¿Eliminar el lote "' + lote.nombre + '" y todos sus datos?';
    if (!confirm(pregunta)) return;
    if (esUltimo) {
      window.AM_LOTES = [{ id: 'default', nombre: 'Lote Principal', data: {} }];
      window.AM_LOTE_ACTIVO = 'default';
    } else {
      window.AM_LOTES = (window.AM_LOTES || []).filter(function (l) { return l.id !== loteId; });
      if (window.AM_LOTE_ACTIVO === loteId) {
        window.AM_LOTE_ACTIVO = window.AM_LOTES[0] ? window.AM_LOTES[0].id : 'default';
      }
    }
    if (_loteAbierto === loteId) {
      _loteAbierto = null;
      _seccionAbierta = null;
    }
    if (_modContext && _modContext.loteId === loteId) _modContext = null;
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof window.amEliminarLoteRemoto === 'function') {
      window.amEliminarLoteRemoto(loteId);
    }
    if (typeof cacheCargar === 'function') cacheCargar();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    if (typeof amToast === 'function') amToast('Lote "' + lote.nombre + '" eliminado', 'ok');
    renderPanel();
  };

  function activarLote(loteId) {
    if (!loteId) return;
    window.AM_LOTE_ACTIVO = loteId;
    var sel = document.getElementById('am-global-lotes');
    if (sel) sel.value = loteId;
    var selDash = document.getElementById('am-dash-lotes');
    if (selDash) selDash.value = loteId;
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof cacheCargar === 'function') cacheCargar();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    if (typeof amActualizarBadgesLote === 'function') amActualizarBadgesLote();
    if (typeof amRefrescarMapaDashboard === 'function') amRefrescarMapaDashboard();
    setTimeout(refrescarDashboardLote, 80);
  }

  // Volver a la nueva UX desde cualquier módulo
  window.dlVolverNueva = function () {
    _limpiarOverlaysYScroll();
    _ocultarTopbarModulo();
    document.body.classList.remove('dl-modo-clasico', 'dl-en-modulo', 'dl-nav-visible');
    document.body.classList.add('dl-modo-nuevo');
    // Activar mod-lotes directamente (bypass amTieneAcceso)
    document.querySelectorAll('.module-panel').forEach(function (p) {
      p.classList.remove('active');
    });
    var lotes = document.getElementById('mod-lotes');
    if (lotes) lotes.classList.add('active');
    var btnVolver = document.getElementById('btn-volver-dash');
    if (btnVolver) btnVolver.classList.add('hidden');
    var btnPDF = document.getElementById('btn-pdf-modulo');
    if (btnPDF) btnPDF.classList.add('hidden');
    document.querySelectorAll('.nav-tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.mod === 'lotes');
    });
    window.dlRefrescar();
  };

  // Refrescar el panel de lotes (útil tras crear/editar lotes)
  window.dlRefrescar = function () {
    renderPanel();
  };

  window._dlFiltrar = function (nombre) {
    _dlClienteFiltro = nombre;
    renderPanel();
  };

  // ══════════════════════════════════════════════════════
  // INICIALIZACIÓN
  // ══════════════════════════════════════════════════════
  function init() {
    // Activar modo nueva UX por defecto
    document.body.classList.add('dl-modo-nuevo');

    // Parchear switchMod para gestionar visibilidad del sidebar
    patchSwitchMod();

    // Renderizar panel inicial
    renderPanel();

    // Patch: cuando se actualicen los lotes, refrescar las tarjetas
    var _origRender = window.amRenderSelectLotes;
    if (typeof _origRender === 'function') {
      window.amRenderSelectLotes = function () {
        _origRender.apply(this, arguments);
        // Solo refrescar si estamos en la vista de cards (no en hub ni módulo)
        if (!_loteAbierto && !_seccionAbierta) {
          renderPanel();
        }
      };
    }
  }

  // Exponer init para ser llamado desde app.html
  window.dlSgRefrescar = function(loteId) {
    var loteObj = getLote(loteId);
    if (!loteObj || typeof window.sgAutoFetchLote !== 'function') return;

    try { localStorage.removeItem('sg_full_' + loteId); } catch (_) {}
    if (loteObj.data) {
      ['sg-textura','sg-ph','sg-clay','sg-sand','sg-soc','sg-n','sg-da','sg-cec','sg-lat','sg-lon','sg-ts'].forEach(function(k) {
        delete loteObj.data[k];
      });
      if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    }
    delete _hubDataCache[loteId + '_' + (new Date().getMonth() + 1)];

    var sgSec = document.querySelector('#dl-hub-datos-' + loteId + ' .dl-hdatos-sec-sg');
    if (sgSec) {
      sgSec.innerHTML = '<div class="dl-hdatos-titulo">SoilGrids ISRIC - 250 m</div>' +
        '<div class="dl-hdatos-loading-sub">Consultando base de datos de suelos...</div>';
    }

    window.sgAutoFetchLote(loteObj).then(function() {
      delete _hubDataCache[loteId + '_' + (new Date().getMonth() + 1)];
      _fetchHubData(loteId);
    }).catch(function() {
      if (typeof amToast === 'function') amToast('Error al consultar SoilGrids', 'err');
    });
  };

  window.dlCerrarPlanificacion = function(loteId, grupo) {
    var lote = getLote(loteId);
    if (!lote) return;
    lote.data = lote.data || {};
    var plan = ((lote.data || {}).planificacionSiembra || {})[grupo] || {};
    var cultivoPlan = plan.cultivo || (grupo === 'invierno' ? 'Trigo' : 'Soja');
    var fechaPlan = (typeof window.amFechaISO === 'function')
      ? window.amFechaISO(plan.fechaSiembraConf || plan.fechaSiembraPlan || lote.data.fechaSiembraConf || lote.data.fechaSiembraPlan || '')
      : (plan.fechaSiembraConf || plan.fechaSiembraPlan || lote.data.fechaSiembraConf || lote.data.fechaSiembraPlan || '');
    var rendPlan = typeof window.amNormalizarRendimientoObjetivo === 'function'
      ? window.amNormalizarRendimientoObjetivo(plan.rendimientoObjetivo || lote.data.rendimientoObjetivo, cultivoPlan)
      : (parseFloat(plan.rendimientoObjetivo || lote.data.rendimientoObjetivo) || null);
    lote.data.cultivo = cultivoPlan;
    lote.data.cultivoPlanificacion = cultivoPlan;
    if (fechaPlan) {
      lote.data.fechaSiembraPlan = fechaPlan;
      lote.data.fechaSiembra = fechaPlan;
    }
    if (rendPlan) lote.data.rendimientoObjetivo = rendPlan;
    window.AM_CAMPANIA_GRUPO_ACTIVO = grupo;
    if (typeof amSetFaseGrupo === 'function') amSetFaseGrupo(lote, grupo, 'pre-siembra');
    else {
      lote.data.faseGrupos = lote.data.faseGrupos || {};
      lote.data.faseGrupos[grupo] = 'pre-siembra';
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amToast === 'function') amToast('Planificación cerrada. Ahora monitoreá las condiciones de siembra.', 'ok');
    _loteAbierto = loteId;
    _seccionAbierta = 'monitoreo';
    renderPanel();
  };

  window.dlAplicarSnapshotSiembra = function(loteId, grupo, res) {
    var lote = getLote(loteId);
    if (!lote || !res || !res.fecha) return null;
    var plan = ((lote.data || {}).planificacionSiembra || {})[grupo] || {};
    var cultivoDef = plan.cultivo || (grupo === 'invierno' ? 'Trigo' : 'Soja');
    var fechaConf = (typeof window.amFechaISO === 'function') ? window.amFechaISO(res.fecha) : res.fecha;
    lote.data = lote.data || {};
    if (typeof amSetFaseGrupo === 'function') amSetFaseGrupo(lote, grupo, 'en-curso');
    else {
      lote.data.faseGrupos = lote.data.faseGrupos || {};
      lote.data.faseGrupos[grupo] = 'en-curso';
    }
    lote.data.siembraRealizada = lote.data.siembraRealizada || {};
    var _siembraEntry = lote.data.siembraRealizada[grupo] || {};
    _siembraEntry.fecha = fechaConf;
    _siembraEntry.cultivo = plan.cultivo || _siembraEntry.cultivo || cultivoDef;
    _siembraEntry.ts = Date.now();
    _siembraEntry.snapshotPostSiembra = {
      fecha: fechaConf,
      grupo: grupo,
      loteId: loteId,
      postSiembra: res.postSiembra || {},
      resumen: _siembraResumenSnapshot(res),
      createdAt: Date.now()
    };
    var _supLote = parseFloat((lote.data || {}).superficie);
    if (!isNaN(_supLote) && _supLote > 0) {
      _siembraEntry.hectareasTotal = _supLote;
      _siembraEntry.hectareasCompletadas = 0;
    }
    var _lr = window.AM_SIEMBRA_LAST_RESULT;
    if (_lr && _lr.loteId === loteId) {
      _siembraEntry.condiciones = {
        score:       _lr.score,
        label:       _lr.label,
        humedad:     _lr.humedad,
        vpd:         _lr.vpd,
        viento:      _lr.viento,
        diasReserva: _lr.diasReserva,
        fechaDiag:   _lr.fechaDiag,
      };
    }
    lote.data.siembraRealizada[grupo] = _siembraEntry;
    _guardarBitacoraSiembra(lote, grupo, _siembraEntry, _siembraEntry.snapshotPostSiembra);
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof window.bitacoraRender === 'function') window.bitacoraRender();
    return _siembraEntry;
  };

  window.dlRegistrarSiembra = function(loteId, grupo) {
    var lote = getLote(loteId);
    if (!lote) return;
    var plan = ((lote.data || {}).planificacionSiembra || {})[grupo] || {};
    var hoy = fechaLocalISO();
    var defFecha = plan.fechaSiembraConf || plan.fechaSiembraPlan || hoy;
    var cultivoDef = plan.cultivo || (grupo === 'invierno' ? 'Trigo' : 'Soja');
    var srPrev = (((lote.data || {}).siembraRealizada || {})[grupo]) || {};
    var snapPrev = srPrev.snapshotPostSiembra && srPrev.snapshotPostSiembra.postSiembra ? srPrev.snapshotPostSiembra.postSiembra : null;
    _modalSnapshotSiembra({
      loteNombre: lote.nombre || '',
      cultivo: cultivoDef,
      fecha: srPrev.fecha || defFecha,
      profundidad: snapPrev && snapPrev.profundidadCm != null ? snapPrev.profundidadCm : _siembraDefaultProfundidad(cultivoDef),
      stand: snapPrev && snapPrev.standEsperado != null ? snapPrev.standEsperado : _siembraDefaultStand(cultivoDef, plan),
      standUnidad: snapPrev && snapPrev.standUnidad ? snapPrev.standUnidad : 'plantas/m2',
      humedad: snapPrev && snapPrev.humedadPercibida ? snapPrev.humedadPercibida : 'Adecuada',
      tapado: snapPrev && snapPrev.calidadTapado ? snapPrev.calidadTapado : 'Bueno'
    }, function(res) {
      if (!res || !res.fecha) return;
      var fechaConf = (typeof window.amFechaISO === 'function') ? window.amFechaISO(res.fecha) : res.fecha;
      window.dlAplicarSnapshotSiembra(loteId, grupo, res);
      // Capturar snapshot del diagnóstico si fue ejecutado para este lote
      if (typeof amToast === 'function') amToast('Siembra registrada el ' + fechaConf + '. ¡A monitorear el cultivo!', 'ok');
      renderPanel();
    });
  };

  window.dlEditarSiembra = function(loteId, grupo) {
    var lote = getLote(loteId);
    if (!lote) return;
    var sr = ((lote.data || {}).siembraRealizada || {})[grupo] || {};
    var plan = ((lote.data || {}).planificacionSiembra || {})[grupo] || {};
    var defFecha = sr.fecha || plan.fechaSiembraConf || plan.fechaSiembraPlan || new Date().toISOString().split('T')[0];
    if (typeof amInputModal !== 'function') return;
    amInputModal('Editar fecha de siembra realizada', defFecha, function(fechaConf) {
      if (!fechaConf) return;
      fechaConf = (typeof window.amFechaISO === 'function') ? window.amFechaISO(fechaConf) : fechaConf;
      lote.data = lote.data || {};
      lote.data.siembraRealizada = lote.data.siembraRealizada || {};
      var entry = lote.data.siembraRealizada[grupo] || {};
      entry.fecha = fechaConf;
      entry.cultivo = entry.cultivo || plan.cultivo || (grupo === 'invierno' ? 'Trigo' : 'Soja');
      entry.editadoAt = Date.now();
      lote.data.siembraRealizada[grupo] = entry;
      if (typeof amSetFaseGrupo === 'function') amSetFaseGrupo(lote, grupo, 'en-curso');
      else {
        lote.data.faseGrupos = lote.data.faseGrupos || {};
        lote.data.faseGrupos[grupo] = 'en-curso';
      }
      if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
      if (typeof amToast === 'function') amToast('Fecha de siembra actualizada', 'ok');
      renderPanel();
    });
  };

  window.dlRevertirSiembra = function(loteId, grupo) {
    var lote = getLote(loteId);
    if (!lote) return;
    var ok = confirm('¿Volver este cultivo a pre-siembra? Se conserva la fecha registrada en historial interno, pero deja de contar como siembra realizada.');
    if (!ok) return;
    lote.data = lote.data || {};
    if (typeof amSetFaseGrupo === 'function') amSetFaseGrupo(lote, grupo, 'pre-siembra');
    else {
      lote.data.faseGrupos = lote.data.faseGrupos || {};
      lote.data.faseGrupos[grupo] = 'pre-siembra';
    }
    lote.data.siembraRealizada = lote.data.siembraRealizada || {};
    if (lote.data.siembraRealizada[grupo]) {
      lote.data.siembraRealizada[grupo].revertidaAt = Date.now();
      lote.data.siembraRealizada[grupo].fechaAnterior = lote.data.siembraRealizada[grupo].fecha || '';
      delete lote.data.siembraRealizada[grupo].fecha;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amToast === 'function') amToast('El cultivo volvió a pre-siembra', 'ok');
    _loteAbierto = loteId;
    _seccionAbierta = 'monitoreo';
    renderPanel();
  };

  window.dlInit = init;
  window.dlGetCampanaPlanificacion = getCampanaPlanificacion;
  window.dlGetLotesVisibles = function() {
    return _agruparLotesDuplicados(window.AM_LOTES || []);
  };
  window.dlMostrarDuplicadosLote = function(loteId) {
    var lote = getLote(loteId);
    var dup = lote && Array.isArray(lote._dlDuplicados) ? lote._dlDuplicados : [];
    if (!dup.length) {
      if (typeof amToast === 'function') amToast('No hay registros similares agrupados.', 'ok');
      return;
    }
    var detalle = dup.map(function(d, idx) {
      var data = d.data || {};
      var ck = data.calcKeys || {};
      var cultivo = data.cultivo || ck['am_siembra_cultivo'] || '';
      var fecha = _fechaSiembraEfectiva(data, ck, cultivo);
      return (idx + 1) + '. ' + (d.nombre || d.id) + (cultivo ? ' - ' + cultivo : '') + (fecha ? ' - ' + fecha : '');
    }).join('\n');
    alert('Registros similares resguardados para "' + (lote.nombre || lote.id) + '":\n\n' + detalle + '\n\nNo se borraron. Se ocultan del listado para evitar duplicados visuales.');
  };
  window.addEventListener('am:hydric-event', function(ev) {
    var loteId = ev && ev.detail && ev.detail.loteId;
    if (loteId && _hydricAutoCache[loteId]) delete _hydricAutoCache[loteId];
  });

  // ── PATCH switchMod: gestionar visibilidad de sidebar ──
  // Se ejecuta en init() una vez que switchMod está disponible
  function patchSwitchMod() {
    var _orig = window.switchMod;
    if (typeof _orig !== 'function' || _orig._dlPatched) return;
    var wrapped = function (mod) {
      if (mod === 'lotes') {
        window.dlVolverNueva();
        return;
      }
      _limpiarOverlaysYScroll();
      // Mantener la nueva UX unificada sin resucitar la barra clásica de 26 pestañas
      document.body.classList.remove('dl-modo-clasico', 'dl-nav-visible');
      document.body.classList.add('dl-modo-nuevo', 'dl-en-modulo');
      var res = _orig.apply(this, arguments);
      // Si amTieneAcceso bloqueó y abrió modal, ocultar topbar hasta que cierre
      var amMod = document.getElementById('am-modal');
      var bloqueado = amMod && !amMod.classList.contains('hidden');
      if (!bloqueado) {
        _renderTopbarModulo(mod);
      }
      actualizarBotonVolver(mod);
      try { window.scrollTo(0, 0); } catch (_) {}
      return res;
    };
    wrapped._dlPatched = true;
    window.switchMod = wrapped;
  }

  function actualizarBotonVolver(mod) {
    var btnVolver = document.getElementById('btn-volver-dash');
    if (!btnVolver) return;
    // Cuando el topbar unificado está visible, ocultar el botón flotante redundante
    if (document.body.classList.contains('dl-en-modulo') && document.getElementById('dl-mod-topbar')) {
      btnVolver.classList.add('hidden');
      return;
    }
    if (mod === 'dashboard' || mod === 'lotes') {
      btnVolver.classList.add('hidden');
      return;
    }
    btnVolver.classList.remove('hidden');
    var tituloVolver = _modContext && _modContext.secKey ? tituloSeccion(getLote(_modContext.loteId), _modContext.secKey) : '';
    btnVolver.textContent = tituloVolver ? '← Volver a ' + tituloVolver : '← Mis Lotes';
    btnVolver.title = _modContext && _modContext.secKey ? 'Volver al hub anterior' : 'Volver a Mis Lotes';
    btnVolver.onclick = function () { window.dlVolverAnterior(); };
  }

  window.dlRenderTopbarModulo = _renderTopbarModulo;

})();
