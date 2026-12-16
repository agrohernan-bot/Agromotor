// ═════════════════════════════════════════════════════════════════════════════
// AGROMOTOR — js/arroz.js  v1.0
// Vertical Arroz Pro · INTA Concepción del Uruguay · Fundación Proarroz
//
// Capacidades reales (cero simulaciones sintéticas):
//   1. Lámina de Agua Satelital REAL (Sentinel-2 L2A MNDWI B03/B11 + NDMI)
//      con % inundado, focos secos GPS (Google Maps + aviso WA al aguador)
//   2. Fenología Arroz Escala Counce (V1–V8 / R0–R9) con GDD real Open-Meteo
//      y Alerta Crítica de Frío en Floración (<15 °C en R2–R4)
//   3. Calculadora de Bombeo y Energía Arrocera (L/s/ha, horas bomba, gasoil/kWh)
//   4. Sanidad, Malezas y Cultivares Arroz Argentina (Pyricularia, Gorgojo,
//      Chinche, Capín/Arroz Colorado CL/PV, Gurí INTA CL, Memby Porá, IRGA 424)
//   5. Economía Arroz Cáscara + Factor Calidad Molinera (% grano entero)
// ═════════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  var ARROZ_TAB = 'lamina';
  var _arrozMap = null;
  var _arrozOverlay = null;
  var _arrozPolyLayer = null;
  var _arrozFocosLayer = null;
  var _arrozChart = null;
  var _arrozLastSat = null;
  var _arrozLastClima = null;
  var _arrozFetching = false;

  // ── ETAPAS FENOLÓGICAS ARROZ (Escala Counce · INTA Concepción del Uruguay) ──
  var ARROZ_ETAPAS = [
    { id: 'pre',   code: 'S0–V2', name: 'Siembra / Emergencia',       minDds: 0,   maxDds: 15,  gddMin: 0,    gddMax: 180,  kc: 0.95, laminaObj: 'Suelo húmedo / baños', laminaMin: 0, laminaMax: 2,  critica: false, riesgoFrio: false },
    { id: 'veg',   code: 'V3–V4', name: 'Vegetativo temprano (Inicio riego)', minDds: 15,  maxDds: 30,  gddMin: 180,  gddMax: 370,  kc: 1.05, laminaObj: '5–8 cm (inundación)',  laminaMin: 5, laminaMax: 8,  critica: false, riesgoFrio: false },
    { id: 'mac',   code: 'V5–V8', name: 'Macollaje activo',           minDds: 30,  maxDds: 55,  gddMin: 370,  gddMax: 720,  kc: 1.15, laminaObj: '7–10 cm',              laminaMin: 7, laminaMax: 10, critica: false, riesgoFrio: false },
    { id: 'dif',   code: 'R0–R1', name: 'Diferenciación de panoja',   minDds: 55,  maxDds: 72,  gddMin: 720,  gddMax: 980,  kc: 1.22, laminaObj: '7–10 cm',              laminaMin: 7, laminaMax: 10, critica: true,  riesgoFrio: true  },
    { id: 'emb',   code: 'R2–R3', name: 'Embuche / Panojamiento',     minDds: 72,  maxDds: 86,  gddMin: 980,  gddMax: 1180, kc: 1.25, laminaObj: '8–10 cm (crítica)',    laminaMin: 8, laminaMax: 10, critica: true,  riesgoFrio: true  },
    { id: 'flo',   code: 'R4–R5', name: 'Floración / Antesis',        minDds: 86,  maxDds: 102, gddMin: 1180, gddMax: 1380, kc: 1.25, laminaObj: '8–10 cm (crítica)',    laminaMin: 8, laminaMax: 10, critica: true,  riesgoFrio: true  },
    { id: 'llen',  code: 'R6–R8', name: 'Llenado de grano',           minDds: 102, maxDds: 122, gddMin: 1380, gddMax: 1620, kc: 1.10, laminaObj: '3–5 cm',               laminaMin: 3, laminaMax: 5,  critica: false, riesgoFrio: false },
    { id: 'mad',   code: 'R9',    name: 'Maduración / Secado cosecha', minDds: 122, maxDds: 165, gddMin: 1620, gddMax: 2100, kc: 0.75, laminaObj: 'Drenaje / 0 cm',       laminaMin: 0, laminaMax: 0,  critica: false, riesgoFrio: false },
  ];

  // ── CATÁLOGO CULTIVARES ARROZ ARGENTINA (INTA / Fundación Proarroz) ──
  var ARROZ_CULTIVARES = [
    { id: 'guri_cl',      nombre: 'Gurí INTA CL',       tipo: 'Largo Fino',     tec: 'Clearfield (CL)', cicloDds: 132, potKgHa: 9200, pyri: 'Moderada',      frio: 'Buena',      entPct: 60, nota: 'Referente en Entre Ríos y Corrientes. Excelente calidad culinaria y rendimiento estable.' },
    { id: 'memby_pora',   nombre: 'Memby Porá INTA CL', tipo: 'Largo Fino',     tec: 'Clearfield (CL)', cicloDds: 128, potKgHa: 9600, pyri: 'Muy buena',     frio: 'Muy buena',  entPct: 61, nota: 'Alto techo productivo y gran sanidad a Pyricularia. Muy adoptado en NEA/Litoral.' },
    { id: 'puita_cl',     nombre: 'Puitá INTA CL',      tipo: 'Largo Fino',     tec: 'Clearfield (CL)', cicloDds: 125, potKgHa: 8600, pyri: 'Moderada',      frio: 'Media',      entPct: 59, nota: 'Ciclo intermedio-corto, ideal para fechas más tardías o lotes con presión de arroz colorado.' },
    { id: 'irga_424',     nombre: 'IRGA 424 RI',        tipo: 'Largo Fino',     tec: 'Clearfield (RI)', cicloDds: 134, potKgHa: 9800, pyri: 'Buena',         frio: 'Buena',      entPct: 58, nota: 'Altísimo potencial productivo; exige buena fertilización nitrogenada en diferenciación.' },
    { id: 'yerua_pa',     nombre: 'Yeruá PA',           tipo: 'Largo Ancho',    tec: 'Convencional',    cicloDds: 136, potKgHa: 8900, pyri: 'Buena',         frio: 'Buena',      entPct: 57, nota: 'Tipo doble carolina / largo ancho con bonificación comercial en molinos.' },
    { id: 'provisia_pv',  nombre: 'Híbrido / Línea PV', tipo: 'Largo Fino',     tec: 'Provisia (PV)',   cicloDds: 130, potKgHa: 9500, pyri: 'Buena',         frio: 'Buena',      entPct: 60, nota: 'Herramienta clave para rotar tecnología en lotes con arroz colorado resistente a IMI (CL).' },
    { id: 'camba_inta',   nombre: 'Cambá INTA',         tipo: 'Largo Fino',     tec: 'Convencional',    cicloDds: 135, potKgHa: 8800, pyri: 'Moderada-alta', frio: 'Media',      entPct: 59, nota: 'Convencional clásico de muy buena caña y calidad industrial.' },
  ];

  // ── SANIDAD ARROZ (INTA / Proarroz — sin activos prohibidos SENASA) ──
  var ARROZ_ENFERMEDADES = [
    {
      id: 'pyricularia', nombre: 'Pyricularia (Quemado del arroz)', sci: 'Magnaporthe oryzae',
      etapasVuln: ['V5–V8', 'R0–R1', 'R2–R3', 'R4–R5'],
      tMin: 20, tMax: 28, hrMin: 82,
      umbral: 'Detección en hoja bandera o >5% incidencia en R2–R4 (preventivo en panoja)',
      receta: { producto: 'Triciclazol 75% WP + Azoxistrobin 25% SC', dosis: 0.40, unidad: 'kg/ha', frac: 'FRAC 16.1 + 11', form: 'WP' },
      nota: 'Evitar excesos de N y caídas de lámina en R2–R4 (el estrés hídrico dispara Pyricularia en cuello).'
    },
    {
      id: 'mancha_marron', nombre: 'Mancha marrón', sci: 'Bipolaris oryzae',
      etapasVuln: ['V5–V8', 'R0–R1', 'R2–R3', 'R4–R5', 'R6–R8'],
      tMin: 22, tMax: 32, hrMin: 75,
      umbral: '>15% severidad en hojas superiores (asociada a déficit nutricional K/Si o estrés)',
      receta: { producto: 'Azoxistrobin + Difenoconazol (SC)', dosis: 0.40, unidad: 'L/ha', frac: 'FRAC 11 + 3', form: 'SC' },
      nota: 'Suele indicar suelo pobre en K/silicio o estrés por baja lámina. Corregir manejo nutricional.'
    },
    {
      id: 'podredumbre_tallo', nombre: 'Podredumbre del tallo', sci: 'Nakataea oryzae / Sclerotium',
      etapasVuln: ['R0–R1', 'R2–R3', 'R4–R5', 'R6–R8'],
      tMin: 23, tMax: 32, hrMin: 78,
      umbral: '>10% tallos con lesiones en línea de flotación (riesgo vuelco)',
      receta: { producto: 'Azoxistrobin + Tebuconazol (SC)', dosis: 0.50, unidad: 'L/ha', frac: 'FRAC 11 + 3', form: 'SC' },
      nota: 'Asociada a densidad alta, exceso de N y baja disponibilidad de K. Evitar sobredosis nitrogenada.'
    },
    {
      id: 'manchado_grano', nombre: 'Manchado de grano', sci: 'Complejo Bipolaris / Curvularia / Fusarium',
      etapasVuln: ['R4–R5', 'R6–R8'],
      tMin: 22, tMax: 31, hrMin: 80,
      umbral: 'Lluvias persistentes en antesis + presencia de chinche (penaliza % grano entero)',
      receta: { producto: 'Trifloxistrobin + Protioconazol (SC)', dosis: 0.45, unidad: 'L/ha', frac: 'FRAC 11 + 3', form: 'SC' },
      nota: 'Impacta directo en la calidad molinera (% entero y granos manchados). Integrar control de chinche.'
    }
  ];

  var ARROZ_PLAGAS = [
    { id: 'gorgojo_acuatico', nombre: 'Gorgojo acuático del arroz', sci: 'Oryzophagus oryzae', etapa: 'V3–V8 (post-inundación)', umbral: '≥ 5 larvas/muestra raíz o daño foliar adulto severo', manejo: 'Curasemilla específico (Clorantraniliprol / Tiametoxam) o control al ingreso de agua según monitoreo.' },
    { id: 'chinche_arroz',    nombre: 'Chinche del arroz',          sci: 'Oebalus poecilus',   etapa: 'R4–R8 (grano lechoso/pastoso)', umbral: '≥ 1–2 chinches / 10 golpes de red (afecta % grano entero y picado)', manejo: 'Monitoreo con red entomológica al amanecer. Control con piretroide/neonicotinoide vigente si supera umbral.' },
    { id: 'oruga_militar',    nombre: 'Oruga militar tardía',       sci: 'Spodoptera frugiperda', etapa: 'V1–V5 (pre-inundación)', umbral: '≥ 15% plantas cortadas o defoliación >20% antes del ingreso de agua', manejo: 'Adelantar el ingreso de lámina de agua cuando sea viable, o diamida (Clorantraniliprol, IRAC 28).' },
  ];

  var ARROZ_PERCOLACION = {
    vertisol: 1.5,
    alfisol: 2.5,
    molisol: 3.5,
    franco_arenoso: 6.0
  };

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function _loteActivo() {
    if (typeof window.amGetLoteActivo === 'function') return window.amGetLoteActivo();
    return null;
  }

  function _lotePorId(id) {
    if (typeof window.amGetLotePorId === 'function') return window.amGetLotePorId(id);
    return _loteActivo();
  }

  function _parseCoord(lote) {
    var d = (lote && lote.data) || {};
    var raw = d.coord || (lote && lote.coord) || '';
    if (typeof raw === 'string' && raw.indexOf(',') >= 0) {
      var p = raw.split(',').map(function (v) { return parseFloat(v.trim()); });
      if (p.length >= 2 && isFinite(p[0]) && isFinite(p[1])) return { lat: p[0], lon: p[1] };
    }
    if (raw && typeof raw === 'object' && isFinite(Number(raw.lat)) && isFinite(Number(raw.lon || raw.lng))) {
      return { lat: Number(raw.lat), lon: Number(raw.lon || raw.lng) };
    }
    // Fallback centroide del polígono
    var gj = _extractGeometry(lote);
    if (gj && gj.coordinates && gj.coordinates[0] && gj.coordinates[0].length) {
      var ring = gj.coordinates[0];
      var sLat = 0, sLon = 0;
      for (var i = 0; i < ring.length; i++) { sLon += ring[i][0]; sLat += ring[i][1]; }
      return { lat: sLat / ring.length, lon: sLon / ring.length };
    }
    return { lat: -31.624, lon: -58.505 }; // Referencia San Salvador, Entre Ríos
  }

  function _extractGeometry(lote) {
    var d = (lote && lote.data) || {};
    if (d.geojson) {
      try {
        var g = typeof d.geojson === 'string' ? JSON.parse(d.geojson) : d.geojson;
        if (g.type === 'Feature' && g.geometry) return g.geometry;
        if (g.type === 'FeatureCollection' && g.features && g.features[0]) return g.features[0].geometry;
        if (g.type === 'Polygon' || g.type === 'MultiPolygon') return g;
      } catch (_) {}
    }
    if (Array.isArray(d.polygon) && d.polygon.length >= 3) {
      var ring = d.polygon.map(function (p) { return [Number(p.lng != null ? p.lng : p.lon), Number(p.lat)]; });
      var first = ring[0], last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
      return { type: 'Polygon', coordinates: [ring] };
    }
    return null;
  }

  function _bboxPolygonFromPoint(lat, lon) {
    // Cuadrado de ~400m x 400m centrado en lat/lon cuando aún no hay polígono dibujado
    var dLat = 0.0018;
    var dLon = 0.0021;
    return {
      type: 'Polygon',
      coordinates: [[
        [lon - dLon, lat - dLat],
        [lon + dLon, lat - dLat],
        [lon + dLon, lat + dLat],
        [lon - dLon, lat + dLat],
        [lon - dLon, lat - dLat]
      ]]
    };
  }

  function _todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function _defaultSiembraArroz() {
    var d = new Date();
    d.setDate(d.getDate() - 52);
    return d.toISOString().slice(0, 10);
  }

  function _getArrozState(lote) {
    var d = (lote && lote.data) || {};
    var prev = (d.arroz && typeof d.arroz === 'object') ? d.arroz : {};
    var ctx = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
    var sup = parseFloat(d.superficie || d.sup || (lote && lote.superficie) || 50) || 50;
    var fecha = prev.fechaSiembra || (ctx && ctx.fechaSiembra) || d.fechaSiembra || _defaultSiembraArroz();
    return Object.assign({
      fechaSiembra: fecha,
      cultivarId: 'guri_cl',
      tecnologia: 'Clearfield (CL)',
      sueloTipo: 'vertisol',
      superficieHa: sup,
      caudalLs: Math.round(sup * 2.0),
      eficienciaPct: 82,
      fuenteEnergia: 'gasoil',
      consumoLh: 18,
      precioGasoilUsd: 1.15,
      potenciaKw: 75,
      precioKwhUsd: 0.14,
      diasRiegoCampana: 95,
      // Economía cáscara
      rindeKgHa: 8200,
      precioCascaraUsdT: 265,
      enteroPct: 60,
      baseEnteroPct: 58,
      costoLabores: 210,
      costoSemilla: 145,
      costoFert: 260,
      costoFito: 185,
      costoBombeo: 290,
      costoSecadoFlete: 230,
      costoAlquiler: 280,
      ultimoSat: null,
      ultimoClima: null
    }, prev, { superficieHa: prev.superficieHa || sup });
  }

  function _saveArrozState(lote, patch) {
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.arroz = Object.assign(_getArrozState(lote), patch || {});
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  }

  // ── FENOLOGÍA ARROZ (DDS + GDD base 10°C techo 32°C) ──
  function arrozEvaluarFenologia(fechaSiembra, gddAcum) {
    var dds = 0;
    if (fechaSiembra) {
      var t0 = Date.parse(String(fechaSiembra).slice(0, 10) + 'T00:00:00');
      if (isFinite(t0)) dds = Math.floor((Date.now() - t0) / 86400000);
    }
    if (dds < 0) {
      return {
        preSiembra: true,
        dds: dds,
        gdd: 0,
        etapa: ARROZ_ETAPAS[0],
        avancePct: 0
      };
    }
    var etapa = null;
    if (typeof gddAcum === 'number' && isFinite(gddAcum) && gddAcum > 0) {
      etapa = ARROZ_ETAPAS.find(function (e) { return gddAcum >= e.gddMin && gddAcum < e.gddMax; }) || ARROZ_ETAPAS[ARROZ_ETAPAS.length - 1];
    } else {
      etapa = ARROZ_ETAPAS.find(function (e) { return dds >= e.minDds && dds < e.maxDds; }) || ARROZ_ETAPAS[ARROZ_ETAPAS.length - 1];
    }
    var avancePct = Math.max(0, Math.min(100, Math.round((dds / 135) * 100)));
    return {
      preSiembra: false,
      dds: dds,
      gdd: typeof gddAcum === 'number' && isFinite(gddAcum) ? Math.round(gddAcum) : Math.round(dds * 13.5),
      etapa: etapa,
      avancePct: avancePct
    };
  }

  // ── EVALUADOR CLIMÁTICO REAL DE PYRICULARIA Y ENFERMEDADES ARROZ ──
  function arrozEvaluarPyricularia(climaDias, etapaCode) {
    var dias = Array.isArray(climaDias) ? climaDias : [];
    var enVentana = ['V5–V8', 'R0–R1', 'R2–R3', 'R4–R5'].indexOf(etapaCode) >= 0;
    var diasFavorables = 0;
    var tProm = 0, hrProm = 0;
    dias.forEach(function (d) {
      var tm = Number(d.tmean || 0);
      var hr = Number(d.hr || 0);
      tProm += tm; hrProm += hr;
      if (tm >= 19 && tm <= 29 && hr >= 80) diasFavorables++;
    });
    if (dias.length) { tProm /= dias.length; hrProm /= dias.length; }
    var score = 0;
    if (enVentana) {
      score = Math.min(100, Math.round((diasFavorables / Math.max(1, dias.length)) * 85 + (hrProm >= 82 ? 15 : 0)));
    } else {
      score = Math.min(35, Math.round((diasFavorables / Math.max(1, dias.length)) * 35));
    }
    var nivel = score >= 65 ? 'alto' : score >= 35 ? 'medio' : 'bajo';
    return {
      score: score,
      nivel: nivel,
      enVentana: enVentana,
      diasFavorables: diasFavorables,
      tProm: Number(tProm.toFixed(1)),
      hrProm: Math.round(hrProm)
    };
  }

  // ── CALCULADORA DE BOMBEO Y ENERGÍA ARROCERA ──
  function arrozCalcBombeoData(st, climaResumen) {
    var sup = Math.max(1, Number(st.superficieHa) || 50);
    var fen = arrozEvaluarFenologia(st.fechaSiembra, climaResumen && climaResumen.gddAcum);
    var et0Dia = climaResumen && isFinite(climaResumen.et0Dia) ? climaResumen.et0Dia : 5.5;
    var lluviaDia = climaResumen && isFinite(climaResumen.lluvia7d) ? (climaResumen.lluvia7d / 7) : 1.2;
    var perc = ARROZ_PERCOLACION[st.sueloTipo] != null ? ARROZ_PERCOLACION[st.sueloTipo] : 2.5;
    var kc = (fen.etapa && fen.etapa.kc) ? fen.etapa.kc : 1.15;
    var etCultivo = et0Dia * kc;
    var ef = Math.max(0.45, Math.min(1, (Number(st.eficienciaPct) || 82) / 100));
    var demandaNetaMmDia = Math.max(0, (etCultivo + perc - lluviaDia * 0.8));
    var demandaBrutaMmDia = demandaNetaMmDia / ef;
    var m3Dia = demandaBrutaMmDia * 10 * sup; // 1 mm = 10 m³/ha
    var caudalLs = Math.max(10, Number(st.caudalLs) || sup * 2);
    var caudalEspecifico = caudalLs / sup; // L/s/ha (óptimo INTA >= 1.8-2.0)
    var m3Hora = caudalLs * 3.6;
    var horasDia = m3Hora > 0 ? (m3Dia / m3Hora) : 0;
    var costoHora = st.fuenteEnergia === 'electrica'
      ? (Number(st.potenciaKw) || 75) * (Number(st.precioKwhUsd) || 0.14)
      : (Number(st.consumoLh) || 18) * (Number(st.precioGasoilUsd) || 1.15);
    var costoDiaUsd = horasDia * costoHora;
    var costoHaDia = costoDiaUsd / sup;
    var diasRiego = Math.max(30, Math.min(130, Number(st.diasRiegoCampana) || 95));
    var costoHaCampana = costoHaDia * diasRiego;
    var alertaCaudal = caudalEspecifico < 1.5
      ? '⚠️ Caudal específico bajo (' + caudalEspecifico.toFixed(2) + ' L/s/ha < 1,8 ref. INTA): riesgo de atraso en llenado de taipas.'
      : caudalEspecifico < 1.8
        ? '🟡 Caudal ajustado (' + caudalEspecifico.toFixed(2) + ' L/s/ha): vigilar días de alta ET₀.'
        : '🟢 Caudal adecuado (' + caudalEspecifico.toFixed(2) + ' L/s/ha ≥ 1,8 ref. INTA).';
    return {
      et0Dia: Number(et0Dia.toFixed(1)),
      etCultivo: Number(etCultivo.toFixed(1)),
      lluviaDia: Number(lluviaDia.toFixed(1)),
      percolacion: perc,
      demandaNetaMmDia: Number(demandaNetaMmDia.toFixed(1)),
      demandaBrutaMmDia: Number(demandaBrutaMmDia.toFixed(1)),
      m3Dia: Math.round(m3Dia),
      caudalEspecifico: Number(caudalEspecifico.toFixed(2)),
      horasDia: Number(horasDia.toFixed(1)),
      costoHora: Number(costoHora.toFixed(2)),
      costoDiaUsd: Math.round(costoDiaUsd),
      costoHaCampana: Math.round(costoHaCampana),
      alertaCaudal: alertaCaudal
    };
  }

  // ── ECONOMÍA ARROZ CÁSCARA + CALIDAD MOLINERA (% GRANO ENTERO) ──
  function arrozCalcEconomiaData(st) {
    var sup = Math.max(1, Number(st.superficieHa) || 50);
    var rindeKg = Math.max(0, Number(st.rindeKgHa) || 8200);
    var precioBaseT = Math.max(0, Number(st.precioCascaraUsdT) || 265);
    var entero = Math.max(30, Math.min(72, Number(st.enteroPct) || 60));
    var baseEntero = Math.max(40, Math.min(68, Number(st.baseEnteroPct) || 58));
    // Ajuste industrial comercial típico: +/- 1.2% del precio por cada punto porcentual de grano entero vs base molino
    var deltaEntero = entero - baseEntero;
    var factorCalidad = 1 + (deltaEntero * 0.012);
    var precioEfectivoT = precioBaseT * factorCalidad;
    var ingresoBrutoHa = (rindeKg / 1000) * precioEfectivoT;

    var cLab = Number(st.costoLabores) || 0;
    var cSem = Number(st.costoSemilla) || 0;
    var cFert = Number(st.costoFert) || 0;
    var cFito = Number(st.costoFito) || 0;
    var cBomb = Number(st.costoBombeo) || 0;
    var cSec = Number(st.costoSecadoFlete) || 0;
    var cAlq = Number(st.costoAlquiler) || 0;
    var costoTotalHa = cLab + cSem + cFert + cFito + cBomb + cSec + cAlq;
    var margenHa = ingresoBrutoHa - costoTotalHa;
    var margenTotal = margenHa * sup;
    var peKgHa = precioEfectivoT > 0 ? Math.round((costoTotalHa / precioEfectivoT) * 1000) : 0;
    var roiPct = costoTotalHa > 0 ? Number(((margenHa / costoTotalHa) * 100).toFixed(1)) : 0;

    return {
      sup: sup,
      rindeKg: rindeKg,
      precioBaseT: precioBaseT,
      precioEfectivoT: Number(precioEfectivoT.toFixed(1)),
      deltaEntero: deltaEntero,
      factorCalidadPct: Number(((factorCalidad - 1) * 100).toFixed(1)),
      ingresoBrutoHa: Math.round(ingresoBrutoHa),
      costoTotalHa: Math.round(costoTotalHa),
      margenHa: Math.round(margenHa),
      margenTotal: Math.round(margenTotal),
      peKgHa: peKgHa,
      roiPct: roiPct,
      pctBombeoSobreCosto: costoTotalHa > 0 ? Math.round((cBomb / costoTotalHa) * 100) : 0
    };
  }

  // ── SEMÁFORO REAL DE LÁMINA (SIN DATOS INVENTADOS) ──
  function _evaluarSemaforoLamina(sat, fen) {
    if (!sat || !sat.lamina) {
      return {
        cls: 'is-pend', icon: '🛰️', titulo: 'SIN ESCENA CARGADA',
        desc: 'Tocá "Analizar Lámina Satelital Real" para leer MNDWI y NDMI de Sentinel-2 L2A sobre el polígono del lote.'
      };
    }
    var pct = Number(sat.lamina.pctInundado || 0);
    var etapa = fen.etapa || ARROZ_ETAPAS[0];
    if (etapa.id === 'mad') {
      return pct <= 35
        ? { cls: 'is-ok', icon: '🌾', titulo: 'SECADO EN CURSO', desc: 'Cobertura hídrica baja (' + pct + '%), compatible con drenaje pre-cosecha.' }
        : { cls: 'is-warn', icon: '💧', titulo: 'LÁMINA RESIDUAL', desc: 'Persiste ' + pct + '% de lote con humedad/agua libre. Verificar drenaje de taipas para piso de cosecha.' };
    }
    if (etapa.id === 'pre') {
      return { cls: 'is-ok', icon: '🌱', titulo: 'IMPLANTACIÓN', desc: 'Etapa de emergencia (' + pct + '% con señal hídrica). Mantener suelo húmedo sin anegamiento prolongado.' };
    }
    if (pct >= 72) {
      return { cls: 'is-ok', icon: '💧', titulo: 'LÁMINA PRESENTE', desc: pct + '% del lote con cobertura hídrica/saturación satelital real. Condición acorde a ' + etapa.code + '.' };
    }
    if (pct >= 42) {
      return { cls: 'is-warn', icon: '⚠️', titulo: 'LÁMINA PARCIAL', desc: 'Solo ' + pct + '% del lote muestra cobertura hídrica. Revisar los focos secos GPS y taipas altas.' };
    }
    return {
      cls: 'is-bad', icon: '🚨', titulo: etapa.critica ? 'DÉFICIT CRÍTICO' : 'LÁMINA BAJA',
      desc: 'Solo ' + pct + '% con señal de agua en ' + etapa.name + ' (objetivo ' + etapa.laminaObj + '). Verificar bombeo y pérdidas en taipas de inmediato.'
    };
  }

  // ── FETCH REAL: SENTINEL-2 MNDWI + OPEN-METEO CLIMA ──
  async function arrozAnalizar() {
    if (_arrozFetching) return;
    var lote = _loteActivo();
    if (!lote) {
      if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote primero.', 'warn');
      return;
    }
    var targetLoteId = String(lote.id);
    _arrozFetching = true;

    // Leer inputs actuales del header si existen
    var fInput = document.getElementById('arz-fecha-siembra');
    var cInput = document.getElementById('arz-cultivar');
    var patchInit = {};
    if (fInput && fInput.value) patchInit.fechaSiembra = fInput.value;
    if (cInput && cInput.value) {
      patchInit.cultivarId = cInput.value;
      var cvSel = ARROZ_CULTIVARES.find(function (c) { return c.id === cInput.value; });
      if (cvSel) patchInit.tecnologia = cvSel.tec;
    }
    if (Object.keys(patchInit).length) _saveArrozState(lote, patchInit);

    var st = _getArrozState(lote);
    var coord = _parseCoord(lote);
    var realGeom = _extractGeometry(lote);
    var geom = realGeom || _bboxPolygonFromPoint(coord.lat, coord.lon);
    var geomEsAprox = !realGeom;

    var statusEl = document.getElementById('arz-status-bar');
    if (statusEl) statusEl.innerHTML = '⟳ Consultando Sentinel-2 L2A real (MNDWI B03/B11 + NDMI) y clima Open-Meteo…';

    var satPromise = fetch('/api/ndvi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ geometry: geom, indice: 'mndwi' })
    }).then(function (r) { return r.json(); }).catch(function (e) { return { ok: false, error: e.message }; });

    var climaPromise = (async function () {
      try {
        var params = {
          latitude: coord.lat.toFixed(4),
          longitude: coord.lon.toFixed(4),
          daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration,relative_humidity_2m_mean',
          past_days: 14,
          forecast_days: 7,
          timezone: 'auto'
        };
        var data = typeof window.amOpenMeteo === 'function'
          ? await window.amOpenMeteo('forecast', params)
          : await fetch('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams(params).toString()).then(function (r) { return r.json(); });
        var dl = data && data.daily;
        if (!dl || !Array.isArray(dl.time)) return null;
        var hoy = _todayISO();
        var pasados = [], futuros = [];
        for (var i = 0; i < dl.time.length; i++) {
          var tmax = Number(dl.temperature_2m_max[i]);
          var tmin = Number(dl.temperature_2m_min[i]);
          var tmean = (tmax + tmin) / 2;
          var item = {
            fecha: dl.time[i],
            tmax: tmax,
            tmin: tmin,
            tmean: tmean,
            lluvia: Number(dl.precipitation_sum[i] || 0),
            et0: Number(dl.et0_fao_evapotranspiration[i] || 5),
            hr: Number((dl.relative_humidity_2m_mean && dl.relative_humidity_2m_mean[i]) || 75)
          };
          if (dl.time[i] <= hoy) pasados.push(item);
          else futuros.push(item);
        }
        var ult7 = pasados.slice(-7);
        var prox7 = futuros.slice(0, 7);
        var tminProx7 = prox7.length ? Math.min.apply(null, prox7.map(function (x) { return x.tmin; })) : 18;
        var diaMinFrio = prox7.find(function (x) { return x.tmin === tminProx7; });
        var et0Dia = prox7.length ? (prox7.reduce(function (a, x) { return a + x.et0; }, 0) / prox7.length) : 5.5;
        var lluvia7d = prox7.reduce(function (a, x) { return a + x.lluvia; }, 0);
        // GDD estimado desde siembra usando tasa media térmica observada (base 10°C, techo 32°C)
        var gddDiaProm = ult7.length
          ? ult7.reduce(function (a, x) { return a + Math.max(0, (Math.min(32, x.tmax) + Math.max(10, x.tmin)) / 2 - 10); }, 0) / ult7.length
          : 13.5;
        var ddsAct = Math.max(0, Math.floor((Date.now() - Date.parse(st.fechaSiembra + 'T00:00:00')) / 86400000));
        return {
          ts: new Date().toISOString(),
          pasados: ult7,
          futuros: prox7,
          tminProx7: Number(tminProx7.toFixed(1)),
          fechaMinFrio: diaMinFrio ? diaMinFrio.fecha : null,
          et0Dia: Number(et0Dia.toFixed(1)),
          lluvia7d: Number(lluvia7d.toFixed(1)),
          gddAcum: Math.round(ddsAct * gddDiaProm)
        };
      } catch (_) {
        return null;
      }
    })();

    var res = await Promise.all([satPromise, climaPromise]);
    _arrozFetching = false;

    var satData = res[0] && res[0].ok ? Object.assign({}, res[0], { geomEsAprox: geomEsAprox }) : null;
    var climaData = res[1];

    // Escribir siempre sobre el targetLoteId original (cero contaminación cruzada entre lotes!)
    var loteTarget = _lotePorId(targetLoteId);
    if (loteTarget) {
      var patch = {};
      if (satData) {
        patch.ultimoSat = {
          ts: new Date().toISOString(),
          fechaEscena: satData.escena && satData.escena.fecha,
          proveedor: satData.proveedor,
          mndwi: satData.estadisticas && satData.estadisticas.mndwi,
          ndmi: satData.estadisticas && satData.estadisticas.ndmi,
          ndvi: satData.estadisticas && satData.estadisticas.mean,
          lamina: satData.lamina,
          focos: satData.focos || [],
          historial: satData.historial || [],
          geomEsAprox: geomEsAprox
        };
      }
      if (climaData) patch.ultimoClima = climaData;
      _saveArrozState(loteTarget, patch);
    }

    var loteNow = _loteActivo();
    if (!loteNow || String(loteNow.id) !== targetLoteId) return;

    _arrozLastSat = satData;
    _arrozLastClima = climaData;
    arrozRender();

    if (!satData && typeof window.amToast === 'function') {
      window.amToast('Clima actualizado. Sentinel-2 sin escena despejada reciente: ' + ((res[0] && res[0].error) || 'reintentá'), 'warn');
    }
  }

  // ── RENDER PRINCIPAL ──
  function arrozRender() {
    var root = document.getElementById('arroz-root');
    if (!root) return;
    var lote = _loteActivo();
    if (!lote) {
      root.innerHTML = '<div class="card" style="text-align:center;padding:2rem">Seleccioná o creá un lote para activar <strong>AgroMotor Arroz Pro</strong>.</div>';
      return;
    }

    var st = _getArrozState(lote);
    var sat = _arrozLastSat || (st.ultimoSat ? {
      ok: true,
      proveedor: st.ultimoSat.proveedor || 'Sentinel-2 L2A',
      escena: { fecha: st.ultimoSat.fechaEscena },
      estadisticas: { mndwi: st.ultimoSat.mndwi, ndmi: st.ultimoSat.ndmi, mean: st.ultimoSat.ndvi },
      lamina: st.ultimoSat.lamina,
      focos: st.ultimoSat.focos || [],
      historial: st.ultimoSat.historial || [],
      geomEsAprox: !!st.ultimoSat.geomEsAprox
    } : null);
    var clima = _arrozLastClima || st.ultimoClima || null;
    var fen = arrozEvaluarFenologia(st.fechaSiembra, clima && clima.gddAcum);
    var bombeo = arrozCalcBombeoData(st, clima);
    var econ = arrozCalcEconomiaData(st);
    var pyri = arrozEvaluarPyricularia(clima && clima.pasados, fen.etapa.code);
    var sem = _evaluarSemaforoLamina(sat, fen);
    var alertaFrio = !!(clima && clima.tminProx7 < 15 && fen.etapa.riesgoFrio);

    var cvOpts = ARROZ_CULTIVARES.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === st.cultivarId ? ' selected' : '') + '>' + _esc(c.nombre) + ' · ' + _esc(c.tec) + '</option>';
    }).join('');

    var tabs = [
      { id: 'lamina',   label: '🛰️ Lámina Satelital' },
      { id: 'fenologia',label: '🌾 Fenología & Frío' + (alertaFrio ? ' 🔴' : '') },
      { id: 'bombeo',   label: '⛽ Bombeo & Energía' },
      { id: 'sanidad',  label: '🍄 Sanidad & Cultivares' },
      { id: 'economia', label: '💰 Economía Cáscara' }
    ];

    var html = '';
    // Barra de contexto arrocero
    html += '<div class="card" style="border:1px solid rgba(56,198,228,.35);background:linear-gradient(155deg,#0C2332,#0B1A24);margin-bottom:1rem">' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.75rem;align-items:end">' +
        '<div class="fg" style="margin:0"><label style="color:#90E0EF">Lote arrocero</label>' +
          '<div style="font-weight:700;color:#F5F0E6;padding:.45rem 0">' + _esc(lote.nombre) + ' · ' + Number(st.superficieHa).toFixed(1) + ' ha</div></div>' +
        '<div class="fg" style="margin:0"><label style="color:#90E0EF">Fecha de siembra</label>' +
          '<input type="date" id="arz-fecha-siembra" value="' + _esc(st.fechaSiembra) + '" onchange="arrozActualizarParam(\'fechaSiembra\',this.value)"></div>' +
        '<div class="fg" style="margin:0"><label style="color:#90E0EF">Cultivar (INTA / Proarroz)</label>' +
          '<select id="arz-cultivar" onchange="arrozCambiarCultivar(this.value)">' + cvOpts + '</select></div>' +
        '<div class="fg" style="margin:0"><label style="color:#90E0EF">Suelo (percolación)</label>' +
          '<select id="arz-suelo" onchange="arrozActualizarParam(\'sueloTipo\',this.value)">' +
            '<option value="vertisol"' + (st.sueloTipo === 'vertisol' ? ' selected' : '') + '>Vertisol / Peludert (1,5 mm/d)</option>' +
            '<option value="alfisol"' + (st.sueloTipo === 'alfisol' ? ' selected' : '') + '>Alfisol / Plano (2,5 mm/d)</option>' +
            '<option value="molisol"' + (st.sueloTipo === 'molisol' ? ' selected' : '') + '>Molisol (3,5 mm/d)</option>' +
            '<option value="franco_arenoso"' + (st.sueloTipo === 'franco_arenoso' ? ' selected' : '') + '>Franco-arenoso (6,0 mm/d)</option>' +
          '</select></div>' +
        '<div style="display:flex;gap:.45rem">' +
          '<button type="button" class="btn btn-p btn-full" style="background:linear-gradient(135deg,#0086B3,#00B4D8);color:#041520;font-weight:800" onclick="arrozAnalizar()">🛰️ Analizar Satélite + Clima</button>' +
        '</div>' +
      '</div>' +
      '<div id="arz-status-bar" style="margin-top:.65rem;font-size:.74rem;color:#90CAD8;display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem">' +
        '<span>Etapa actual: <strong style="color:#F7D888">' + _esc(fen.etapa.code + ' · ' + fen.etapa.name) + '</strong> (' + fen.dds + ' DDS · ' + fen.gdd + ' GDD) · Lámina objetivo INTA: <strong style="color:#48CAE4">' + _esc(fen.etapa.laminaObj) + '</strong></span>' +
        '<span>' + (sat && sat.escena && sat.escena.fecha ? ('Última escena Sentinel-2: ' + String(sat.escena.fecha).slice(0, 10)) : 'Sin escena satelital cargada aún') + '</span>' +
      '</div>' +
    '</div>';

    // Tabs internos
    html += '<div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-bottom:1rem">' +
      tabs.map(function (t) {
        var act = t.id === ARROZ_TAB;
        return '<button type="button" onclick="arrozSetTab(\'' + t.id + '\')" style="padding:.52rem .95rem;border-radius:10px;font-family:inherit;font-size:.8rem;font-weight:700;cursor:pointer;border:1px solid ' + (act ? '#48CAE4' : 'rgba(144,224,239,.22)') + ';background:' + (act ? 'rgba(0,180,216,.2)' : 'rgba(12,35,50,.75)') + ';color:' + (act ? '#E8F9FF' : 'rgba(220,242,248,.75)') + '">' + t.label + '</button>';
      }).join('') +
    '</div>';

    if (ARROZ_TAB === 'lamina') html += _renderTabLamina(lote, st, sat, fen, sem);
    else if (ARROZ_TAB === 'fenologia') html += _renderTabFenologia(st, fen, clima, alertaFrio);
    else if (ARROZ_TAB === 'bombeo') html += _renderTabBombeo(st, bombeo, clima);
    else if (ARROZ_TAB === 'sanidad') html += _renderTabSanidad(st, fen, pyri);
    else if (ARROZ_TAB === 'economia') html += _renderTabEconomia(st, econ, bombeo);

    root.innerHTML = html;

    if (ARROZ_TAB === 'lamina') {
      setTimeout(function () {
        _initArrozMap(lote, sat);
        _initArrozChart(sat);
      }, 40);
    }
  }

  function _renderTabLamina(lote, st, sat, fen, sem) {
    var lam = sat && sat.lamina;
    var pctIn = lam ? lam.pctInundado : null;
    var pctAgua = lam ? lam.pctAguaLibre : null;
    var pctSeco = lam ? lam.pctSeco : null;
    var mndwi = sat && sat.estadisticas && sat.estadisticas.mndwi != null ? Number(sat.estadisticas.mndwi).toFixed(3) : '—';
    var ndmi = sat && sat.estadisticas && sat.estadisticas.ndmi != null ? Number(sat.estadisticas.ndmi).toFixed(3) : '—';
    var focos = (sat && Array.isArray(sat.focos)) ? sat.focos : [];
    var semColor = sem.cls === 'is-ok' ? '#48CAE4' : sem.cls === 'is-warn' ? '#F7B955' : sem.cls === 'is-bad' ? '#F67B7B' : '#90CAD8';

    var focosHtml = focos.length
      ? focos.map(function (f, i) {
          return '<div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;padding:.55rem .7rem;border-radius:9px;background:rgba(246,123,123,.09);border:1px solid rgba(246,123,123,.3);margin-bottom:.45rem">' +
            '<div style="font-size:.77rem"><strong style="color:#FFB4A8">Foco seco #' + (i + 1) + '</strong> · MNDWI ' + Number(f.valor).toFixed(2) + '<div style="font-size:.69rem;color:rgba(237,224,196,.68)">GPS: ' + f.lat + ', ' + f.lon + '</div></div>' +
            '<div style="display:flex;gap:.35rem">' +
              '<a href="' + _esc(f.mapsUrl) + '" target="_blank" rel="noopener" style="padding:.3rem .6rem;border-radius:7px;background:rgba(72,202,228,.16);color:#90E0EF;font-size:.7rem;font-weight:700;text-decoration:none">📍 Maps</a>' +
              '<button type="button" onclick="arrozEnviarFocoWA(' + i + ')" style="padding:.3rem .6rem;border-radius:7px;border:none;background:#1E874B;color:#fff;font-size:.7rem;font-weight:700;cursor:pointer">📲 Aguador</button>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div style="font-size:.78rem;color:rgba(220,242,248,.65)">' + (sat ? '✅ No se detectaron manchones secos críticos dentro del polígono.' : 'Ejecutá el análisis satelital para localizar focos secos o taipas sin agua.') + '</div>';

    var notaCanopeo = fen.dds >= 55
      ? '<div style="margin-top:.7rem;padding:.6rem .75rem;border-radius:9px;background:rgba(72,202,228,.1);border:1px solid rgba(72,202,228,.28);font-size:.73rem;color:#C8F0FA">ℹ️ <strong>Criterio técnico de canopeo cerrado (≥55 DDS):</strong> al cerrarse el cultivo, el óptico MNDWI atenúa su señal de agua libre; por eso combinamos <strong>MNDWI + NDMI</strong> (humedad de canopeo/sustrato) y comparamos contra la lámina objetivo INTA (' + _esc(fen.etapa.laminaObj) + '). El satélite detecta cobertura hídrica y sectores secos, no profundidad exacta en cm.</div>'
      : '';

    var avisoGeom = (sat && sat.geomEsAprox)
      ? '<div style="margin-bottom:.75rem;padding:.55rem .8rem;border-radius:9px;background:rgba(232,184,75,.12);border:1px solid rgba(232,184,75,.35);font-size:.74rem;color:#F7DF9F">📐 Este lote no tiene polígono dibujado: se analizó una ventana de referencia 400×400 m alrededor de la coordenada. Dibujá el polígono exacto en <strong>Mis Lotes</strong> para recortar las taipas reales.</div>'
      : '';

    var calHtml = ARROZ_ETAPAS.map(function (e) {
      var act = e.id === fen.etapa.id;
      return '<div style="display:flex;align-items:center;gap:.6rem;padding:.45rem .6rem;border-radius:8px;margin-bottom:.25rem;background:' + (act ? 'rgba(72,202,228,.16)' : 'rgba(255,255,255,.02)') + ';border:1px solid ' + (act ? 'rgba(72,202,228,.5)' : 'transparent') + ';font-size:.77rem">' +
        '<span style="font-family:\'DM Mono\',monospace;color:#90E0EF;min-width:52px">' + _esc(e.code) + '</span>' +
        '<span style="flex:1;color:' + (act ? '#fff' : 'rgba(237,224,196,.78)') + ';font-weight:' + (act ? '700' : '500') + '">' + _esc(e.name) + '</span>' +
        '<span style="font-size:.7rem;padding:.14rem .55rem;border-radius:99px;background:' + (e.critica ? 'rgba(246,123,123,.2)' : 'rgba(72,202,228,.15)') + ';color:' + (e.critica ? '#FFB4A8' : '#90E0EF') + ';font-weight:700">' + _esc(e.laminaObj) + '</span>' +
      '</div>';
    }).join('');

    return avisoGeom +
      '<div class="grid-2" style="align-items:start">' +
        '<div class="card" style="border-color:rgba(72,202,228,.3)">' +
          '<div style="display:flex;align-items:center;gap:.85rem;margin-bottom:.9rem">' +
            '<div style="width:62px;height:62px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.8rem;background:rgba(0,180,216,.14);border:2px solid ' + semColor + ';flex-shrink:0">' + sem.icon + '</div>' +
            '<div><div style="font-size:.66rem;text-transform:uppercase;letter-spacing:.1em;color:#90CAD8">Estado satelital de lámina</div>' +
            '<div style="font-size:1.25rem;font-weight:800;color:' + semColor + '">' + _esc(sem.titulo) + '</div>' +
            '<div style="font-size:.76rem;color:rgba(245,240,230,.82);margin-top:.15rem">' + _esc(sem.desc) + '</div></div>' +
          '</div>' +
          '<div class="rg" style="grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:.55rem">' +
            '<div class="kpi"><div class="kpi-l">% Inundado</div><div class="kpi-v" style="color:#48CAE4">' + (pctIn != null ? pctIn + '%' : '—') + '</div><div class="kpi-s">Agua libre: ' + (pctAgua != null ? pctAgua + '%' : '—') + '</div></div>' +
            '<div class="kpi"><div class="kpi-l">% Seco</div><div class="kpi-v" style="color:' + (pctSeco > 20 ? '#F67B7B' : '#7BE0A0') + '">' + (pctSeco != null ? pctSeco + '%' : '—') + '</div><div class="kpi-s">Sin lámina</div></div>' +
            '<div class="kpi"><div class="kpi-l">MNDWI</div><div class="kpi-v" style="color:#90E0EF">' + mndwi + '</div><div class="kpi-s">B03/B11 real</div></div>' +
            '<div class="kpi"><div class="kpi-l">NDMI</div><div class="kpi-v" style="color:#8FF0B0">' + ndmi + '</div><div class="kpi-s">Canopeo/agua</div></div>' +
          '</div>' +
          notaCanopeo +
          '<div style="margin-top:.9rem"><div class="sl" style="margin-top:0">🎯 Focos secos detectados (GPS para aguador)</div>' + focosHtml + '</div>' +
          '<div style="margin-top:.75rem;display:flex;gap:.5rem;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-p" onclick="arrozRegistrarBitacora(\'lamina\')">📝 Guardar estado en Bitácora</button>' +
          '</div>' +
        '</div>' +

        '<div class="card" style="border-color:rgba(72,202,228,.3)">' +
          '<div class="card-title" style="display:flex;justify-content:space-between;align-items:center"><span>🗺️ Mapa Satelital de Lámina (MNDWI Sentinel-2)</span><span style="font-size:.68rem;color:#90E0EF">Azul = agua · Rojo = seco</span></div>' +
          '<div id="arz-map" style="height:295px;border-radius:12px;overflow:hidden;border:1px solid rgba(72,202,228,.25);background:#081620"></div>' +
          '<div style="margin-top:.9rem"><div class="sl" style="margin-top:0">📈 Evolución satelital real (MNDWI / NDMI)</div><div style="height:155px;position:relative"><canvas id="arz-chart"></canvas></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="card gap-top"><div class="card-title">📅 Calendario de Lámina Objetivo por Etapa (Escala Counce · INTA Concepción del Uruguay)</div>' + calHtml + '</div>';
  }

  function _renderTabFenologia(st, fen, clima, alertaFrio) {
    var prox = (clima && Array.isArray(clima.futuros)) ? clima.futuros : [];
    var frioBanner = alertaFrio
      ? '<div style="padding:.85rem 1rem;border-radius:12px;background:rgba(246,123,123,.16);border:1.5px solid rgba(246,123,123,.6);margin-bottom:1rem">' +
          '<div style="font-weight:800;color:#FFB4A8;font-size:.92rem">🚨 ALERTA CRÍTICA DE FRÍO EN ETAPA REPRODUCTIVA (' + _esc(fen.etapa.code) + ')</div>' +
          '<div style="font-size:.8rem;color:#F5F0E6;margin-top:.3rem">Pronóstico Open-Meteo detecta <strong>Tmin ' + clima.tminProx7 + ' °C</strong> el ' + _esc(clima.fechaMinFrio || 'próximos días') + ' (&lt;15 °C provoca esterilidad de espiguillas y vaneado).<br><strong>Acción INTA inmediata:</strong> elevar lámina de agua a <strong>10–12 cm</strong> 48 h antes del frente frío para amortiguación térmica nocturna de la panoja.</div>' +
        '</div>'
      : '<div style="padding:.75rem 1rem;border-radius:12px;background:rgba(109,191,130,.12);border:1px solid rgba(109,191,130,.35);margin-bottom:1rem;font-size:.8rem;color:#C9F2D4">✅ Sin riesgo inmediato de frío crítico (&lt;15 °C) en etapa reproductiva para los próximos 7 días' + (clima ? ' (Tmin pronosticada: <strong>' + clima.tminProx7 + ' °C</strong>).' : ' — tocá "Analizar Satélite + Clima" para cargar pronóstico.') + '</div>';

    var tablaProx = prox.length
      ? '<table style="width:100%;border-collapse:collapse;font-size:.78rem"><thead><tr style="color:#90E0EF;text-align:left;border-bottom:1px solid rgba(255,255,255,.1)"><th style="padding:.4rem">Fecha</th><th>Tmin</th><th>Tmax</th><th>Lluvia</th><th>ET₀</th><th>HR</th><th>Riesgo Frío</th></tr></thead><tbody>' +
          prox.map(function (d) {
            var rf = d.tmin < 15 ? '<span style="color:#F67B7B;font-weight:700">🔴 &lt;15 °C</span>' : d.tmin < 17 ? '<span style="color:#F7D888">🟡 Borde</span>' : '<span style="color:#7BE0A0">🟢 OK</span>';
            return '<tr style="border-top:1px solid rgba(255,255,255,.06)"><td style="padding:.4rem">' + _esc(d.fecha) + '</td><td>' + d.tmin.toFixed(1) + ' °C</td><td>' + d.tmax.toFixed(1) + ' °C</td><td>' + d.lluvia.toFixed(1) + ' mm</td><td>' + d.et0.toFixed(1) + ' mm</td><td>' + Math.round(d.hr) + '%</td><td>' + rf + '</td></tr>';
          }).join('') +
        '</tbody></table>'
      : '<div style="font-size:.8rem;color:rgba(237,224,196,.65)">Tocá <strong>🛰️ Analizar Satélite + Clima</strong> para ver el pronóstico térmico 7 días real de Open-Meteo.</div>';

    return frioBanner +
      '<div class="grid-2" style="align-items:start">' +
        '<div class="card">' +
          '<div class="card-title">🌾 Progreso Fenológico (Escala Counce)</div>' +
          '<div class="rg" style="grid-template-columns:repeat(3,1fr);gap:.55rem;margin-bottom:.9rem">' +
            '<div class="kpi"><div class="kpi-l">Etapa</div><div class="kpi-v" style="color:#F7D888">' + _esc(fen.etapa.code) + '</div><div class="kpi-s">' + _esc(fen.etapa.name) + '</div></div>' +
            '<div class="kpi"><div class="kpi-l">DDS / GDD</div><div class="kpi-v" style="color:#48CAE4">' + fen.dds + ' d</div><div class="kpi-s">' + fen.gdd + ' °Cd (base 10°C)</div></div>' +
            '<div class="kpi"><div class="kpi-l">Avance ciclo</div><div class="kpi-v" style="color:#7BE0A0">' + fen.avancePct + '%</div><div class="kpi-s">Kc actual: ' + fen.etapa.kc + '</div></div>' +
          '</div>' +
          '<div style="height:10px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin-bottom:.75rem"><div style="height:100%;width:' + fen.avancePct + '%;background:linear-gradient(90deg,#00B4D8,#7BE0A0)"></div></div>' +
          '<div style="font-size:.77rem;color:rgba(237,224,196,.82);line-height:1.55">• <strong>R0 (Diferenciación):</strong> momento clave para la 2ª refertilización nitrogenada (urea antes de inundar o sobre lámina según manejo).<br>• <strong>R2–R4 (Embuche a Antesis):</strong> máxima sensibilidad al frío nocturno (&lt;15 °C) y a caídas de lámina.<br>• <strong>R8–R9:</strong> cortar bombeo 12–15 días antes de cosecha (22–24% humedad grano) para evitar quebrado industrial.</div>' +
        '</div>' +
        '<div class="card"><div class="card-title">🌡️ Pronóstico Térmico y Evapotranspiración — Próximos 7 días (Open-Meteo real)</div>' + tablaProx + '</div>' +
      '</div>';
  }

  function _renderTabBombeo(st, b, clima) {
    return '<div class="grid-2" style="align-items:start">' +
      '<div class="card">' +
        '<div class="card-title">⛽ Parámetros de Bombeo y Energía</div>' +
        '<div class="grid-2">' +
          '<div class="fg"><label>Superficie regada (ha)</label><input type="number" step="0.5" value="' + st.superficieHa + '" onchange="arrozActualizarParam(\'superficieHa\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Caudal total bomba (L/s)</label><input type="number" step="5" value="' + st.caudalLs + '" onchange="arrozActualizarParam(\'caudalLs\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Eficiencia conducción (%)</label><input type="number" step="1" min="50" max="98" value="' + st.eficienciaPct + '" onchange="arrozActualizarParam(\'eficienciaPct\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Días de riego / campaña</label><input type="number" step="1" value="' + st.diasRiegoCampana + '" onchange="arrozActualizarParam(\'diasRiegoCampana\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Fuente de energía</label><select onchange="arrozActualizarParam(\'fuenteEnergia\',this.value)"><option value="gasoil"' + (st.fuenteEnergia === 'gasoil' ? ' selected' : '') + '>Gasoil (Motor diésel)</option><option value="electrica"' + (st.fuenteEnergia === 'electrica' ? ' selected' : '') + '>Eléctrica (Bomba kW)</option></select></div>' +
          (st.fuenteEnergia === 'electrica'
            ? '<div class="fg"><label>Potencia bomba (kW)</label><input type="number" step="1" value="' + st.potenciaKw + '" onchange="arrozActualizarParam(\'potenciaKw\',parseFloat(this.value))"></div><div class="fg"><label>Tarifa eléctrica (USD/kWh)</label><input type="number" step="0.01" value="' + st.precioKwhUsd + '" onchange="arrozActualizarParam(\'precioKwhUsd\',parseFloat(this.value))"></div>'
            : '<div class="fg"><label>Consumo gasoil (L/hora)</label><input type="number" step="0.5" value="' + st.consumoLh + '" onchange="arrozActualizarParam(\'consumoLh\',parseFloat(this.value))"></div><div class="fg"><label>Precio gasoil (USD/L)</label><input type="number" step="0.05" value="' + st.precioGasoilUsd + '" onchange="arrozActualizarParam(\'precioGasoilUsd\',parseFloat(this.value))"></div>') +
        '</div>' +
        '<button type="button" class="btn btn-p btn-full" style="margin-top:.5rem" onclick="arrozAplicarBombeoAEconomia(' + b.costoHaCampana + ')">↙ Llevar costo de bombeo (USD ' + b.costoHaCampana + '/ha) a Economía</button>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title">📊 Balance Diario de Bombeo ' + (clima ? '(ET₀ y lluvia reales Open-Meteo)' : '(valores ref. verano)') + '</div>' +
        '<div class="rg" style="grid-template-columns:repeat(2,1fr);gap:.6rem;margin-bottom:.85rem">' +
          '<div class="kpi"><div class="kpi-l">Demanda bruta</div><div class="kpi-v" style="color:#48CAE4">' + b.demandaBrutaMmDia + ' mm/d</div><div class="kpi-s">' + b.m3Dia.toLocaleString('es-AR') + ' m³/día totales</div></div>' +
          '<div class="kpi"><div class="kpi-l">Horas de bomba</div><div class="kpi-v" style="color:#F7D888">' + b.horasDia + ' h/día</div><div class="kpi-s">Caudal esp.: ' + b.caudalEspecifico + ' L/s/ha</div></div>' +
          '<div class="kpi"><div class="kpi-l">Costo diario energía</div><div class="kpi-v" style="color:#FFB4A8">USD ' + b.costoDiaUsd + '/d</div><div class="kpi-s">USD ' + b.costoHora + '/hora bomba</div></div>' +
          '<div class="kpi"><div class="kpi-l">Proyección campaña</div><div class="kpi-v" style="color:#7BE0A0">USD ' + b.costoHaCampana + '/ha</div><div class="kpi-s">' + st.diasRiegoCampana + ' días de riego</div></div>' +
        '</div>' +
        '<div style="padding:.65rem .8rem;border-radius:9px;background:rgba(255,255,255,.04);border:1px solid rgba(72,202,228,.25);font-size:.77rem;line-height:1.55">' +
          '<div>' + _esc(b.alertaCaudal) + '</div>' +
          '<div style="margin-top:.35rem;color:rgba(237,224,196,.72)">ETc (' + b.etCultivo + ' mm/d) + Percolación (' + b.percolacion + ' mm/d) − Lluvia efectiva (' + (b.lluviaDia * 0.8).toFixed(1) + ' mm/d) = <strong>' + b.demandaNetaMmDia + ' mm/d netos</strong>.</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function _renderTabSanidad(st, fen, pyri) {
    var pyriCol = pyri.nivel === 'alto' ? '#F67B7B' : pyri.nivel === 'medio' ? '#F7D888' : '#7BE0A0';
    var enfHtml = ARROZ_ENFERMEDADES.map(function (e) {
      var vuln = e.etapasVuln.indexOf(fen.etapa.code) >= 0;
      var esPyri = e.id === 'pyricularia';
      var badge = esPyri
        ? '<span style="padding:.15rem .55rem;border-radius:99px;font-size:.69rem;font-weight:800;background:rgba(255,255,255,.08);color:' + pyriCol + '">Riesgo ' + pyri.nivel.toUpperCase() + ' (' + pyri.score + '/100)</span>'
        : '<span style="padding:.15rem .55rem;border-radius:99px;font-size:.69rem;font-weight:700;background:' + (vuln ? 'rgba(232,184,75,.18)' : 'rgba(255,255,255,.06)') + ';color:' + (vuln ? '#F7D888' : 'rgba(237,224,196,.55)') + '">' + (vuln ? '⚠️ Etapa vulnerable' : 'Fuera ventana crítica') + '</span>';
      return '<div style="padding:.7rem .8rem;border-radius:10px;background:rgba(255,255,255,.03);border:1px solid rgba(109,191,130,.22);margin-bottom:.55rem">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap"><strong>' + _esc(e.nombre) + ' <em style="font-weight:400;opacity:.7;font-size:.74rem">(' + _esc(e.sci) + ')</em></strong>' + badge + '</div>' +
        '<div style="font-size:.74rem;color:rgba(237,224,196,.78);margin-top:.3rem"><strong>Umbral ref. INTA:</strong> ' + _esc(e.umbral) + '<br><strong>Referencia química:</strong> ' + _esc(e.receta.producto) + ' (' + _esc(e.receta.frac) + ') · ' + _esc(e.nota) + '</div>' +
        '<div style="display:flex;gap:.45rem;margin-top:.5rem;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-s" style="font-size:.72rem;padding:.32rem .65rem" onclick="arrozEnviarSanidadPulv(\'' + e.id + '\')">🧪 Enviar a Pulverización</button>' +
          '<button type="button" class="btn btn-s" style="font-size:.72rem;padding:.32rem .65rem" onclick="arrozRegistrarBitacora(\'sanidad\',\'' + e.id + '\')">📝 A Bitácora</button>' +
        '</div>' +
      '</div>';
    }).join('');

    var plgHtml = ARROZ_PLAGAS.map(function (p) {
      return '<div style="padding:.6rem .75rem;border-radius:9px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);margin-bottom:.45rem;font-size:.75rem">' +
        '<strong>' + _esc(p.nombre) + '</strong> <em style="opacity:.68">(' + _esc(p.sci) + ')</em> · <span style="color:#90E0EF">' + _esc(p.etapa) + '</span>' +
        '<div style="color:rgba(237,224,196,.78);margin-top:.2rem"><strong>Umbral:</strong> ' + _esc(p.umbral) + ' · ' + _esc(p.manejo) + '</div>' +
      '</div>';
    }).join('');

    var cvRows = ARROZ_CULTIVARES.map(function (c) {
      var sel = c.id === st.cultivarId;
      return '<tr style="border-top:1px solid rgba(255,255,255,.07);background:' + (sel ? 'rgba(72,202,228,.12)' : 'transparent') + '">' +
        '<td style="padding:.45rem"><strong>' + _esc(c.nombre) + '</strong>' + (sel ? ' ✓' : '') + '</td>' +
        '<td>' + _esc(c.tec) + '</td><td>' + c.cicloDds + ' d</td><td>' + c.potKgHa.toLocaleString('es-AR') + ' kg</td><td>' + _esc(c.pyri) + '</td><td>' + c.entPct + '%</td>' +
      '</tr>';
    }).join('');

    return '<div class="grid-2" style="align-items:start">' +
      '<div class="card"><div class="card-title">🍄 Enfermedades Arroz (INTA / Proarroz · Modelo Pyricularia real)</div>' + enfHtml + '</div>' +
      '<div>' +
        '<div class="card" style="margin-bottom:1rem"><div class="card-title">🐛 Plagas y Malezas Clave (Tecnología: ' + _esc(st.tecnologia) + ')</div>' + plgHtml +
          '<div style="margin-top:.6rem;padding:.6rem .75rem;border-radius:9px;background:rgba(232,184,75,.1);border:1px solid rgba(232,184,75,.3);font-size:.74rem;color:#F7DF9F"><strong>🌿 Malezas críticas:</strong> Capín (<em>Echinochloa</em>) y Arroz colorado. Rotar tecnología <strong>Clearfield (IMI) ↔ Provisia (ACCasa)</strong> y usar preemergentes (Clomazone / Pendimetalín) antes del ingreso de agua para evitar resistencia.</div>' +
        '</div>' +
        '<div class="card"><div class="card-title">🌾 Catálogo Cultivares Arroz Argentina</div>' +
          '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.74rem"><thead><tr style="color:#90E0EF;text-align:left"><th>Cultivar</th><th>Tec.</th><th>Ciclo</th><th>Potencial</th><th>Pyric.</th><th>Entero</th></tr></thead><tbody>' + cvRows + '</tbody></table></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function _renderTabEconomia(st, e, bombeo) {
    var colM = e.margenHa >= 0 ? '#7BE0A0' : '#F67B7B';
    return '<div class="grid-2" style="align-items:start">' +
      '<div class="card">' +
        '<div class="card-title">💰 Parámetros de Arroz Cáscara y Calidad Molinera</div>' +
        '<div class="grid-2">' +
          '<div class="fg"><label>Rendimiento cáscara (kg/ha)</label><input type="number" step="100" value="' + st.rindeKgHa + '" onchange="arrozActualizarParam(\'rindeKgHa\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Precio base cáscara (USD/t)</label><input type="number" step="5" value="' + st.precioCascaraUsdT + '" onchange="arrozActualizarParam(\'precioCascaraUsdT\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>% Grano entero obtenido</label><input type="number" step="1" min="40" max="70" value="' + st.enteroPct + '" onchange="arrozActualizarParam(\'enteroPct\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Base molino (% entero)</label><input type="number" step="1" min="45" max="65" value="' + st.baseEnteroPct + '" onchange="arrozActualizarParam(\'baseEnteroPct\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Labores + Taipas (USD/ha)</label><input type="number" step="10" value="' + st.costoLabores + '" onchange="arrozActualizarParam(\'costoLabores\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Semilla / Tecno (USD/ha)</label><input type="number" step="10" value="' + st.costoSemilla + '" onchange="arrozActualizarParam(\'costoSemilla\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Fertilización NPK (USD/ha)</label><input type="number" step="10" value="' + st.costoFert + '" onchange="arrozActualizarParam(\'costoFert\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Fitosanitarios (USD/ha)</label><input type="number" step="10" value="' + st.costoFito + '" onchange="arrozActualizarParam(\'costoFito\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Bombeo / Energía (USD/ha)</label><input type="number" step="10" value="' + st.costoBombeo + '" onchange="arrozActualizarParam(\'costoBombeo\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Secado + Flete (USD/ha)</label><input type="number" step="10" value="' + st.costoSecadoFlete + '" onchange="arrozActualizarParam(\'costoSecadoFlete\',parseFloat(this.value))"></div>' +
          '<div class="fg"><label>Alquiler / Tierra (USD/ha)</label><input type="number" step="10" value="' + st.costoAlquiler + '" onchange="arrozActualizarParam(\'costoAlquiler\',parseFloat(this.value))"></div>' +
        '</div>' +
        '<div style="font-size:.72rem;color:#90CAD8;margin-top:.35rem">Tip: Tu calculadora de Bombeo estima <strong>USD ' + bombeo.costoHaCampana + '/ha</strong>.</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title">📈 Resultado Económico del Lote Arrocero (' + e.sup.toFixed(1) + ' ha)</div>' +
        '<div class="rg" style="grid-template-columns:repeat(2,1fr);gap:.6rem;margin-bottom:.9rem">' +
          '<div class="kpi"><div class="kpi-l">Ingreso Bruto</div><div class="kpi-v" style="color:#48CAE4">USD ' + e.ingresoBrutoHa.toLocaleString('es-AR') + '/ha</div><div class="kpi-s">Precio efect.: USD ' + e.precioEfectivoT + '/t (' + (e.factorCalidadPct >= 0 ? '+' : '') + e.factorCalidadPct + '% cal.)</div></div>' +
          '<div class="kpi"><div class="kpi-l">Costo Total</div><div class="kpi-v" style="color:#F7D888">USD ' + e.costoTotalHa.toLocaleString('es-AR') + '/ha</div><div class="kpi-s">Bombeo = ' + e.pctBombeoSobreCosto + '% del costo</div></div>' +
          '<div class="kpi"><div class="kpi-l">Margen Neto / ha</div><div class="kpi-v" style="color:' + colM + '">USD ' + e.margenHa.toLocaleString('es-AR') + '/ha</div><div class="kpi-s">ROI: ' + e.roiPct + '%</div></div>' +
          '<div class="kpi"><div class="kpi-l">Margen Total Lote</div><div class="kpi-v" style="color:' + colM + '">USD ' + e.margenTotal.toLocaleString('es-AR') + '</div><div class="kpi-s">Pto. equilibrio: ' + e.peKgHa.toLocaleString('es-AR') + ' kg/ha</div></div>' +
        '</div>' +
        '<button type="button" class="btn btn-p btn-full" onclick="arrozRegistrarBitacora(\'economia\')">📝 Registrar presupuesto arrocero en Bitácora</button>' +
      '</div>' +
    '</div>';
  }

  // ── MAPA LEAFLET + GRÁFICO REAL MNDWI/NDMI ──
  function _initArrozMap(lote, sat) {
    var el = document.getElementById('arz-map');
    if (!el || typeof window.L === 'undefined') return;
    if (_arrozMap) { try { _arrozMap.remove(); } catch (_) {} _arrozMap = null; }

    var coord = _parseCoord(lote);
    _arrozMap = window.L.map(el, { zoomControl: true }).setView([coord.lat, coord.lon], 14);
    window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 18, attribution: 'Esri Satellite'
    }).addTo(_arrozMap);

    var geom = _extractGeometry(lote) || _bboxPolygonFromPoint(coord.lat, coord.lon);
    if (geom) {
      _arrozPolyLayer = window.L.geoJSON(geom, {
        style: { color: '#48CAE4', weight: 2, fillOpacity: 0.08 }
      }).addTo(_arrozMap);
      try { _arrozMap.fitBounds(_arrozPolyLayer.getBounds(), { padding: [20, 20] }); } catch (_) {}
    }

    if (sat && sat.imagenNdvi && Array.isArray(sat.bbox) && sat.bbox.length === 4) {
      var bounds = [[sat.bbox[1], sat.bbox[0]], [sat.bbox[3], sat.bbox[2]]];
      _arrozOverlay = window.L.imageOverlay(sat.imagenNdvi, bounds, { opacity: 0.82 }).addTo(_arrozMap);
    }

    if (sat && Array.isArray(sat.focos) && sat.focos.length) {
      _arrozFocosLayer = window.L.layerGroup().addTo(_arrozMap);
      sat.focos.forEach(function (f, i) {
        window.L.circleMarker([f.lat, f.lon], {
          radius: 7, color: '#fff', weight: 2, fillColor: '#F64E4E', fillOpacity: 0.92
        }).bindPopup('<strong>Foco seco #' + (i + 1) + '</strong><br>MNDWI: ' + Number(f.valor).toFixed(2)).addTo(_arrozFocosLayer);
      });
    }
  }

  function _initArrozChart(sat) {
    var canvas = document.getElementById('arz-chart');
    if (!canvas || typeof window.Chart === 'undefined') return;
    if (_arrozChart) { try { _arrozChart.destroy(); } catch (_) {} _arrozChart = null; }
    var hist = (sat && Array.isArray(sat.historial)) ? sat.historial.filter(function (h) { return h && (h.mndwi != null || h.ndmi != null); }) : [];
    if (!hist.length) return;
    var labels = hist.map(function (h) { return String(h.fecha || '').slice(5, 10); });
    _arrozChart = new window.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          { label: 'MNDWI (lámina)', data: hist.map(function (h) { return h.mndwi; }), borderColor: '#48CAE4', backgroundColor: 'rgba(72,202,228,.14)', fill: true, tension: 0.3 },
          { label: 'NDMI (humedad)', data: hist.map(function (h) { return h.ndmi; }), borderColor: '#7BE0A0', borderDash: [4, 3], fill: false, tension: 0.3 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#D6EEF5', font: { size: 10 } } } },
        scales: {
          x: { ticks: { color: '#90CAD8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,.05)' } },
          y: { min: -0.4, max: 0.8, ticks: { color: '#90CAD8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,.07)' } }
        }
      }
    });
  }

  // ── ACCIONES PÚBLICAS (CON PREFIJO arroz*) ──
  window.arrozSetTab = function (tab) {
    ARROZ_TAB = tab || 'lamina';
    arrozRender();
  };

  window.arrozActualizarParam = function (campo, valor) {
    var lote = _loteActivo();
    if (!lote) return;
    var patch = {};
    patch[campo] = valor;
    _saveArrozState(lote, patch);
    arrozRender();
  };

  window.arrozCambiarCultivar = function (cvId) {
    var lote = _loteActivo();
    if (!lote) return;
    var cv = ARROZ_CULTIVARES.find(function (c) { return c.id === cvId; });
    var patch = { cultivarId: cvId };
    if (cv) {
      patch.tecnologia = cv.tec;
      patch.enteroPct = cv.entPct;
    }
    _saveArrozState(lote, patch);
    arrozRender();
  };

  window.arrozAplicarBombeoAEconomia = function (costoHa) {
    var lote = _loteActivo();
    if (!lote) return;
    _saveArrozState(lote, { costoBombeo: Math.round(Number(costoHa) || 0) });
    ARROZ_TAB = 'economia';
    arrozRender();
    if (typeof window.amToast === 'function') window.amToast('✅ Costo de bombeo (USD ' + Math.round(costoHa) + '/ha) aplicado a Economía Arroz', 'ok');
  };

  window.arrozEnviarFocoWA = function (idx) {
    var lote = _loteActivo();
    var st = lote ? _getArrozState(lote) : null;
    var focos = (_arrozLastSat && _arrozLastSat.focos) || (st && st.ultimoSat && st.ultimoSat.focos) || [];
    var f = focos[idx];
    if (!f) return;
    var msg = '💧 AVISO DE RIEGO ARROZ · AgroMotor\n' +
      'Lote: ' + (lote ? lote.nombre : 'Arroz') + '\n' +
      'Foco seco #' + (idx + 1) + ' detectado por Sentinel-2 (MNDWI ' + Number(f.valor).toFixed(2) + ').\n' +
      'Revisar taipas / nivel de lámina en este punto:\n' + f.mapsUrl;
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  };

  window.arrozEnviarSanidadPulv = function (enfId) {
    var enf = ARROZ_ENFERMEDADES.find(function (e) { return e.id === enfId; });
    if (!enf || !enf.receta) return;
    if (typeof window.pulvPrepararOrdenRapida === 'function') {
      window.pulvPrepararOrdenRapida({
        tipo: 'fungicida',
        productoNombre: enf.receta.producto + ' — ' + enf.nombre,
        dosis: enf.receta.dosis,
        unidad: enf.receta.unidad,
        formulacion: enf.receta.form,
        sigla: enf.receta.form,
        grupo: enf.receta.frac
      });
    } else if (typeof window.switchMod === 'function') {
      window.switchMod('pulverizacion');
    }
  };

  window.arrozRegistrarBitacora = function (tipoReg, enfId) {
    var lote = _loteActivo();
    if (!lote || typeof window.amBitacoraAgregar !== 'function') return;
    var st = _getArrozState(lote);
    var fen = arrozEvaluarFenologia(st.fechaSiembra, st.ultimoClima && st.ultimoClima.gddAcum);
    var nota = '';
    var quick = { estado: 'Regular', stand: 'Sin evaluar', malezas: 'Sin evaluar', sanidad: 'Sin evaluar', agua: 'Sin evaluar', prioridad: 'Atencion', origenObservacion: 'arroz' };
    if (tipoReg === 'lamina') {
      var lam = st.ultimoSat && st.ultimoSat.lamina;
      nota = 'Arroz Pro · Lámina Satelital (' + fen.etapa.code + ', ' + fen.dds + ' DDS): ' + (lam ? (lam.pctInundado + '% inundado · ' + lam.pctSeco + '% seco · MNDWI ' + Number(st.ultimoSat.mndwi || 0).toFixed(2)) : 'Control manual de lámina') + ' · Objetivo INTA: ' + fen.etapa.laminaObj;
      quick.agua = (lam && lam.pctInundado < 50) ? 'Déficit visible' : 'Adecuada';
      quick.estado = (lam && lam.pctInundado < 50) ? 'Critico' : 'Bueno';
    } else if (tipoReg === 'sanidad') {
      var enf = ARROZ_ENFERMEDADES.find(function (x) { return x.id === enfId; });
      nota = 'Arroz Pro · Sanidad (' + fen.etapa.code + '): ' + (enf ? (enf.nombre + ' · Ref: ' + enf.receta.producto) : 'Seguimiento sanitario');
      quick.sanidad = 'Monitorear';
    } else {
      var ec = arrozCalcEconomiaData(st);
      nota = 'Arroz Pro · Economía Cáscara: ' + ec.rindeKg + ' kg/ha (' + st.enteroPct + '% entero) · Ingreso USD ' + ec.ingresoBrutoHa + '/ha · Costo USD ' + ec.costoTotalHa + '/ha (Bombeo USD ' + st.costoBombeo + '/ha) · Margen USD ' + ec.margenHa + '/ha.';
      quick.estado = ec.margenHa >= 0 ? 'Bueno' : 'Critico';
    }
    window.amBitacoraAgregar({ tipo: tipoReg === 'sanidad' ? 'incidencia' : 'recorrida', nota: nota, quick: quick });
    if (typeof window.amToast === 'function') window.amToast('📝 Registro de Arroz Pro guardado en Bitácora', 'ok');
  };

  window.arrozInit = function () {
    _arrozLastSat = null;
    _arrozLastClima = null;
    arrozRender();
  };
  window.arrozAnalizar = arrozAnalizar;
  window.arrozRender = arrozRender;
  window.arrozEvaluarFenologia = arrozEvaluarFenologia;
  window.arrozEvaluarPyricularia = arrozEvaluarPyricularia;
  window.arrozCalcBombeoData = arrozCalcBombeoData;
  window.arrozCalcEconomiaData = arrozCalcEconomiaData;
  window.ARROZ_CULTIVARES = ARROZ_CULTIVARES;
})();
