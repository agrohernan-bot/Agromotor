// ════════════════════════════════════════════════════════
// AGROMOTOR — js/alerta-sanitaria.js  v2.0
// Alerta Sanitaria y Manejo de Enfermedades · INTA · FRAC Oficial
//
// Capacidades:
//   1. 27 patógenos reales en 6 cultivos (Soja, Maíz, Trigo, Cebada, Girasol, Sorgo)
//   2. Modo Pre-siembra activo: Damping-off/curasemilla + Inóculo por Antecesor + Simulación ventana crítica
//   3. Corrección por mojadura foliar (días desde lluvia + horas HR > 75/80/90%)
//   4. Evaluador rápido de Umbral de Incidencia / Severidad a campo (lote.data.sanidadMonitoreo)
//   5. Recetas fungicidas vigentes con grupos FRAC + Radar de rotación FRAC + proxy amOpenMeteo
// ════════════════════════════════════════════════════════

(function () {
  'use strict';

  var asState = { simCrit: false, ultimoPreCtx: null };

  function asEl(id) { return document.getElementById('as-' + id); }
  function escAS(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ── FENOLOGÍA (6 cultivos incluyendo Cebada y Sorgo) ──
  var PHENOLOGY = {
    soja: {
      base: 10, icon: '🫘', critStage: 'R3',
      stages: [
        { gdd: 0,    code: 'VE', name: 'Emergencia' },
        { gdd: 120,  code: 'V2', name: 'V2 – 2 nudos' },
        { gdd: 280,  code: 'V4', name: 'V4 – 4 nudos' },
        { gdd: 450,  code: 'V6', name: 'V6 – 6 nudos' },
        { gdd: 600,  code: 'R1', name: 'R1 – Inicio floración' },
        { gdd: 720,  code: 'R2', name: 'R2 – Floración plena' },
        { gdd: 870,  code: 'R3', name: 'R3 – Inicio vainas' },
        { gdd: 1020, code: 'R4', name: 'R4 – Vainas llenas' },
        { gdd: 1180, code: 'R5', name: 'R5 – Inicio llenado' },
        { gdd: 1380, code: 'R6', name: 'R6 – Llenado pleno' },
        { gdd: 1600, code: 'R7', name: 'R7 – Madurez fisiológica' }
      ]
    },
    maiz: {
      base: 10, icon: '🌽', critStage: 'VT',
      stages: [
        { gdd: 0,    code: 'VE',  name: 'Emergencia' },
        { gdd: 180,  code: 'V4',  name: 'V4' },
        { gdd: 380,  code: 'V8',  name: 'V8' },
        { gdd: 620,  code: 'V12', name: 'V12' },
        { gdd: 700,  code: 'VT',  name: 'VT – Emisión panoja' },
        { gdd: 760,  code: 'R1',  name: 'R1 – Estigmas (silking)' },
        { gdd: 900,  code: 'R2',  name: 'R2 – Ampolla' },
        { gdd: 1060, code: 'R3',  name: 'R3 – Lechoso' },
        { gdd: 1260, code: 'R4',  name: 'R4 – Pastoso' },
        { gdd: 1480, code: 'R5',  name: 'R5 – Dentado' },
        { gdd: 1680, code: 'R6',  name: 'R6 – Madurez fisiológica' }
      ]
    },
    trigo: {
      base: 0, icon: '🌾', critStage: 'Z65',
      stages: [
        { gdd: 0,    code: 'Z10', name: 'Z10 – Emergencia' },
        { gdd: 250,  code: 'Z21', name: 'Z21 – Macollaje' },
        { gdd: 500,  code: 'Z30', name: 'Z30 – Encañazón' },
        { gdd: 720,  code: 'Z45', name: 'Z45 – Bota' },
        { gdd: 900,  code: 'Z65', name: 'Z65 – Antesis (floración)' },
        { gdd: 1100, code: 'Z75', name: 'Z75 – Grano lechoso' },
        { gdd: 1300, code: 'Z87', name: 'Z87 – Grano pastoso' },
        { gdd: 1500, code: 'Z92', name: 'Z92 – Madurez fisiológica' }
      ]
    },
    cebada: {
      base: 0, icon: '🌾', critStage: 'Z45',
      stages: [
        { gdd: 0,    code: 'Z10', name: 'Z10 – Emergencia' },
        { gdd: 220,  code: 'Z21', name: 'Z21 – Macollaje' },
        { gdd: 450,  code: 'Z30', name: 'Z30 – Encañazón' },
        { gdd: 650,  code: 'Z45', name: 'Z45 – Bota / Espigazón' },
        { gdd: 820,  code: 'Z65', name: 'Z65 – Antesis' },
        { gdd: 1020, code: 'Z75', name: 'Z75 – Grano lechoso' },
        { gdd: 1220, code: 'Z87', name: 'Z87 – Grano pastoso' },
        { gdd: 1400, code: 'Z92', name: 'Z92 – Madurez fisiológica' }
      ]
    },
    girasol: {
      base: 6, icon: '🌻', critStage: 'R5',
      stages: [
        { gdd: 0,    code: 'VE', name: 'Emergencia' },
        { gdd: 180,  code: 'V4', name: 'V4' },
        { gdd: 380,  code: 'V8', name: 'V8' },
        { gdd: 580,  code: 'R1', name: 'R1 – Botón floral visible' },
        { gdd: 740,  code: 'R5', name: 'R5 – Inicio floración' },
        { gdd: 900,  code: 'R6', name: 'R6 – Floración plena' },
        { gdd: 1100, code: 'R8', name: 'R8 – Formación aquenios' },
        { gdd: 1350, code: 'R9', name: 'R9 – Madurez fisiológica' }
      ]
    },
    sorgo: {
      base: 10, icon: '🌾', critStage: 'FL',
      stages: [
        { gdd: 0,    code: 'VE',  name: 'Emergencia' },
        { gdd: 180,  code: 'V3',  name: 'V3' },
        { gdd: 360,  code: 'V6',  name: 'V6' },
        { gdd: 560,  code: 'V10', name: 'V10' },
        { gdd: 700,  code: 'EMB', name: 'Embuchado' },
        { gdd: 850,  code: 'FL',  name: 'Floración' },
        { gdd: 1050, code: 'GRL', name: 'Grano lechoso' },
        { gdd: 1250, code: 'GRP', name: 'Grano pastoso' },
        { gdd: 1500, code: 'MF',  name: 'Madurez fisiológica' }
      ]
    }
  };

  // ── 27 PATÓGENOS REALES (CON UMBRALES INTA Y RECETAS FRAC) ──
  var DISEASES = {
    soja: [
      {
        id: 'roya', name: 'Roya Asiática', sci: 'Phakopsora pachyrhizi', icon: '🍂',
        vuln: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'],
        ude: { unidad: '% fol. c/púst.', umbral: 5, alerta: 1, metodo: 'Lupa 20× en envés de folíolos del tercio inferior (UDE: detección temprana / 5% incidencia)' },
        receta: { producto: 'Protioconazol + Trifloxistrobin + Bixafen (Triple)', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11+7', nota: 'Mezcla triple + multisitio (Mancozeb) ante presión alta; nunca aplicar triazol solo.' },
        check: function (d) { return d.tmean >= 15 && d.tmean <= 28 && d.hoursHR75 >= 6; },
        checkForecast: function (d) {
          if (d.tmean >= 22 && d.tmean <= 28 && d.hoursHR75 >= 8) return 'high';
          if (d.tmean >= 15 && d.tmean <= 28 && d.hoursHR75 >= 4) return 'med';
          return 'none';
        },
        reasons: { fav: 'T° 15–28 °C con HR > 75 % por ≥ 6 h/día', unfav: 'Sin horas suficientes de humedad foliar' },
        rec: { high: 'Aplicar fungicida preventivo/curativo temprano de inmediato — ventana reproductiva crítica.',
               med: 'Monitorear tercio inferior con lupa cada 3–4 días.', low: 'Seguimiento semanal', none: 'Condiciones desfavorables para el patógeno' }
      },
      {
        id: 'cercospora', name: 'Mancha Ojo de Rana', sci: 'Cercospora sojina', icon: '🟤',
        vuln: ['R3', 'R4', 'R5', 'R6', 'R7'],
        ude: { unidad: '% incidencia', umbral: 20, alerta: 10, metodo: 'Porcentaje de folíolos con lesiones en tercio medio/superior en R3–R5' },
        receta: { producto: 'Protioconazol + Trifloxistrobin + Fluxapiroxad', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11+7', nota: 'Evitar estrobilurinas solas (resistencia Qol reportada en Cercospora).' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 22 && d.tmean <= 30 && d.hoursHR80 >= 10) return 'high';
          if (d.tmean >= 20 && d.tmean <= 30 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'T° 20–30 °C con HR > 80 % por ≥ 8 h/día', unfav: 'Humedad insuficiente o temperatura fuera de rango' },
        rec: { high: 'Condiciones óptimas para infección en R3–R5. Evaluar mezcla triple si hay variedad susceptible.',
               med: 'Monitorear lesiones circulares con centro gris y halo violáceo.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'tizon_hoja', name: 'EFC — Mancha Marrón / Tizón', sci: 'Septoria glycines / Cercospora kikuchii', icon: '🟡',
        vuln: ['V6', 'R1', 'R2', 'R3', 'R4', 'R5'],
        ude: { unidad: '% altura afectada', umbral: 25, alerta: 15, metodo: 'Avance vertical desde hojas basales hacia el tercio medio en R3–R5 (UDE: >25% altura)' },
        receta: { producto: 'Azoxistrobina + Ciproconazol + Benzovindiflupir', dosis: 0.35, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3+7', nota: 'En R3–R5.5 con lluvias acumuladas ≥ 100 mm; excelente retorno económico en siembra directa.' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.precip >= 2; },
        checkForecast: function (d) {
          if (d.tmean >= 22 && d.precip >= 5 && d.hoursHR80 >= 8) return 'high';
          if (d.tmean >= 20 && d.precip >= 2) return 'med';
          return 'none';
        },
        reasons: { fav: 'Lluvias frecuentes (salpicado) con temperatura cálida', unfav: 'Sin precipitaciones relevantes' },
        rec: { high: 'Alta presión de Enfermedades de Fin de Ciclo (EFC) — clave en R3–R5.',
               med: 'Medir avance vertical de manchas basales luego de cada lluvia.', low: 'Seguimiento de rutina', none: 'Sin riesgo activo' }
      },
      {
        id: 'muerte_subita', name: 'Síndrome de Muerte Súbita', sci: 'Fusarium virguliforme', icon: '⚫',
        vuln: ['VE', 'V2', 'V4', 'V6'],
        ude: { unidad: '% pl. c/síntomas', umbral: 10, alerta: 3, metodo: 'Evaluar focos en bajos/cabeceras compactadas (clorosis intervenal en R3–R5 tras infección en VE–V4)' },
        receta: { producto: 'Curasemilla Fluopyram / Pydiflumetofen (TS)', dosis: 0.15, unidad: 'L/100 kg sem', formSugerida: 'FS', frac: 'FRAC 7 (TS)', nota: 'Sin control foliar curativo: se maneja con genética tolerante, descompactación y curasemilla SDHI específico.' },
        check: function (d) { return d.tmean >= 12 && d.tmean <= 20 && d.precip >= 5; },
        checkForecast: function (d) {
          if (d.tmean >= 14 && d.tmean <= 18 && d.precip >= 8) return 'high';
          if (d.tmean >= 12 && d.tmean <= 20 && d.precip >= 3) return 'med';
          return 'none';
        },
        reasons: { fav: 'Suelo frío y húmedo en implantación — ventana de infección radicular', unfav: 'Temperatura o humedad fuera de rango radicular' },
        rec: { high: 'Alto riesgo de infección radicular: registrar lote para próxima campaña (genética + curasemilla SDHI).',
               med: 'Observar sectores con compactación o anegamiento temporal.', low: 'Sin acción foliar', none: 'Sin riesgo activo' }
      },
      {
        id: 'sclerotinia_soja', name: 'Podredumbre Húmeda (Sclerotinia)', sci: 'Sclerotinia sclerotiorum', icon: '⚪',
        vuln: ['R1', 'R2', 'R3', 'R4'],
        ude: { unidad: '% pl. afectadas', umbral: 5, alerta: 1, metodo: 'Revisar base de tallos y axilas en canopeo cerrado buscando micelio algodonoso blanco' },
        receta: { producto: 'Boscalid / Picoxistrobin + Ciproconazol', dosis: 0.50, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 7 / 11+3', nota: 'Solo preventivo en R1–R2 antes de que cierre el surco; buscar buena penetración al tercio inferior.' },
        check: function (d) { return d.tmean >= 12 && d.tmean <= 22 && d.hoursHR80 >= 10 && d.precip >= 2; },
        checkForecast: function (d) {
          if (d.tmean >= 14 && d.tmean <= 20 && d.hoursHR80 >= 12 && d.precip >= 4) return 'high';
          if (d.tmean >= 12 && d.tmean <= 22 && d.hoursHR80 >= 8) return 'med';
          return 'none';
        },
        reasons: { fav: 'Floración fresca y muy húmeda (T° 12–22 °C) con canopeo cerrado', unfav: 'Calor o ambiente seco frenan apotecios' },
        rec: { high: 'Ambiente predisponente en floración: vigilar lotes con historial de Sclerotinia o girasol previo.',
               med: 'Revisar tallos inferiores y suelo buscando apotecios.', low: 'Sin acción', none: 'Sin riesgo activo' }
      }
    ],

    maiz: [
      {
        id: 'tizon_norte', name: 'Tizón del Norte', sci: 'Exserohilum turcicum', icon: '🍃',
        vuln: ['V8', 'V12', 'VT', 'R1', 'R2'],
        ude: { unidad: '% pl. hoja espiga', umbral: 50, alerta: 25, metodo: 'Revisar hoja de la espiga y -1/+1 en 50 plantas (UDE INTA: 1 lesión/planta en 50% de plantas en VT–R1)' },
        receta: { producto: 'Protioconazol + Trifloxistrobin + Fluxapiroxad', dosis: 0.45, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11+7', nota: 'Ventana óptima V10–R1 en híbridos susceptibles o Maíz tardío sobre rastrojo de maíz.' },
        check: function (d) { return d.tmean >= 18 && d.tmean <= 27 && d.hoursHR90 >= 6; },
        checkForecast: function (d) {
          if (d.tmean >= 20 && d.tmean <= 27 && d.hoursHR90 >= 10) return 'high';
          if (d.tmean >= 18 && d.tmean <= 27 && d.hoursHR90 >= 5) return 'med';
          return 'none';
        },
        reasons: { fav: 'T° 18–27 °C con mojadura foliar / HR > 90 % ≥ 6 h/día', unfav: 'Mojadura foliar insuficiente' },
        rec: { high: 'Ventana V8–R2 crítica: monitorear lesiones ahusadas ("cigarro") en hojas medias y evaluar triple mezcla.',
               med: 'Recorrer hojas debajo de la espiga buscando lesiones grisáceas alargadas.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'roya_comun', name: 'Roya Común', sci: 'Puccinia sorghi', icon: '🟠',
        vuln: ['V8', 'V12', 'VT', 'R1', 'R2', 'R3'],
        ude: { unidad: '% sev. hoja espiga', umbral: 5, alerta: 2, metodo: 'Estimar % de superficie con pústulas en hoja de la espiga (UDE: 5% severidad antes de R2)' },
        receta: { producto: 'Azoxistrobina + Ciproconazol SC', dosis: 0.35, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3', nota: 'Mezcla doble triazol + estrobilurina (si coincide con Tizón, subir a mezcla triple con carboxamida).' },
        check: function (d) { return d.tmean >= 16 && d.tmean <= 23 && d.hoursHR90 >= 12; },
        checkForecast: function (d) {
          if (d.tmean >= 16 && d.tmean <= 23 && d.hoursHR90 >= 14) return 'high';
          if (d.tmean >= 16 && d.tmean <= 25 && d.hoursHR90 >= 8) return 'med';
          return 'none';
        },
        reasons: { fav: 'Noches frescas y húmedas (T° 16–23 °C, HR > 90 % ≥ 12 h)', unfav: 'Temperatura alta o baja humedad nocturna' },
        rec: { high: 'Aplicar fungicida si supera 5% de severidad en híbridos susceptibles antes de R2.',
               med: 'Monitorear pústulas marrón-rojizas en ambas caras de la hoja.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'roya_polisora', name: 'Roya Polisora (Maíz Tardío)', sci: 'Puccinia polysora', icon: '🔥',
        vuln: ['V12', 'VT', 'R1', 'R2', 'R3'],
        ude: { unidad: '% sev. hoja espiga', umbral: 3, alerta: 1, metodo: 'Pústulas pequeñas naranja brillante en cara SUPERIOR de la hoja (progreso muy explosivo en calor)' },
        receta: { producto: 'Protioconazol + Trifloxistrobin + Bixafen (Triple)', dosis: 0.45, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11+7', nota: 'En Maíz tardío con noches cálidas (>24 °C) su avance es mucho más rápido que Roya común.' },
        check: function (d) { return d.tmean >= 24 && d.tmean <= 32 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 25 && d.tmean <= 31 && d.hoursHR80 >= 10) return 'high';
          if (d.tmean >= 23 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor húmedo (T° 24–32 °C + rocío) — condición explosiva para Roya Polisora', unfav: 'Temperatura fresca frena P. polysora' },
        rec: { high: 'PRIORIDAD EN MAÍZ TARDÍO: revisar cara superior de hojas medias en VT–R2 y actuar temprano.',
               med: 'Vigilar pústulas pequeñas anaranjadas solo en haz foliar.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'mancha_gris', name: 'Mancha Gris', sci: 'Cercospora zeae-maydis', icon: '⚪',
        vuln: ['R1', 'R2', 'R3', 'R4'],
        ude: { unidad: '% pl. c/lesiones', umbral: 50, alerta: 25, metodo: 'Lesiones rectangulares delimitadas por nervaduras en hojas medias (alto riesgo en maíz sobre maíz)' },
        receta: { producto: 'Azoxistrobina + Benzovindiflupir + Difenoconazol', dosis: 0.45, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+7+3', nota: 'Clave en monocultivo de maíz o siembra directa sobre rastrojo de maíz.' },
        check: function (d) { return d.tmean >= 22 && d.tmean <= 30 && d.hoursHR90 >= 12; },
        checkForecast: function (d) {
          if (d.tmean >= 24 && d.hoursHR90 >= 14) return 'high';
          if (d.tmean >= 22 && d.hoursHR90 >= 10) return 'med';
          return 'none';
        },
        reasons: { fav: 'Días cálidos con noches muy húmedas y rocío prolongado', unfav: 'Condiciones no favorables' },
        rec: { high: 'Evaluar fungicida en lotes con antecesor maíz y lesiones subiendo a la hoja de la espiga.',
               med: 'Observar manchas rectangulares paralelas a las nervaduras.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'podredumbre_tallo', name: 'Podredumbre de Tallo y Raíz', sci: 'Fusarium graminearum / Diplodia / Colletotrichum', icon: '🪵',
        vuln: ['R3', 'R4', 'R5', 'R6'],
        ude: { unidad: '% tallos huecos', umbral: 15, alerta: 8, metodo: 'Prueba de pellizco/empuje en 50 tallos en R5 (UDE >15% → anticipar cosecha para evitar vuelco)' },
        receta: { producto: 'Manejo cultural: anticipar cosecha + curasemilla próx. campaña', dosis: 0, unidad: 'L/ha', formSugerida: 'FS', frac: 'Manejo integrado', nota: 'Sin control fungicida en R5. Se previene con balance K/N, densidad adecuada y sanidad foliar en R1–R2.' },
        check: function (d) { return d.tmean >= 22 && (d.precip >= 10 || d.hrMean >= 75); },
        checkForecast: function (d) {
          if (d.tmean >= 24 && d.precip >= 15) return 'high';
          if (d.tmean >= 22 && d.hrMean >= 72) return 'med';
          return 'none';
        },
        reasons: { fav: 'Estrés en llenado + humedad en base del tallo predisponen vuelco', unfav: 'Condiciones normales de llenado' },
        rec: { high: 'Hacer prueba de pellizco en entrenudos basales; si supera 15%, priorizar orden de cosecha.',
               med: 'Observar senescencia anticipada o estrías oscuras en la caña.', low: 'Seguimiento en R5', none: 'Sin riesgo activo' }
      }
    ],

    trigo: [
      {
        id: 'fusarium', name: 'Fusariosis de la Espiga (FET)', sci: 'Fusarium graminearum', icon: '🌾',
        vuln: ['Z65', 'Z75'],
        ude: { unidad: '% espigas flor.', umbral: 50, alerta: 20, metodo: 'Decisión PREVENTIVA en Z65 (inicio antesis) ante pronóstico de lluvia/HR >80% en 48–72 h' },
        receta: { producto: 'Protioconazol + Tebuconazol SC', dosis: 0.60, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3', nota: 'Aplicar SOLO en Z65 con doble abanico dirigido a la espiga. Evitar estrobilurinas solas (pueden elevar toxina DON).' },
        check: function (d) { return d.tmean >= 15 && d.tmean <= 30 && (d.precip >= 2 || d.hoursHR90 >= 8); },
        checkForecast: function (d) {
          if (d.tmean >= 20 && d.tmean <= 28 && (d.precip >= 5 || d.hoursHR90 >= 10)) return 'high';
          if (d.tmean >= 15 && (d.precip >= 2 || d.hoursHR90 >= 6)) return 'med';
          return 'none';
        },
        reasons: { fav: 'Lluvia/humedad durante antesis — ventana única de infección (72 h)', unfav: 'Sin lluvias durante floración' },
        rec: { high: 'URGENTE: aplicar triazol específico en Z65 con boquillas inclinadas a la espiga.',
               med: 'Preparar equipo ante pronóstico de lluvia en floración.', low: 'Sin acción', none: 'Condiciones secas favorables' }
      },
      {
        id: 'roya_amarilla', name: 'Roya Amarilla / Estriada', sci: 'Puccinia striiformis', icon: '⚡',
        vuln: ['Z21', 'Z30', 'Z45', 'Z65'],
        ude: { unidad: '% incidencia foliar', umbral: 10, alerta: 5, metodo: 'Pústulas amarillo limón alineadas en estrías sobre hojas (UDE: 10% incidencia desde Z30)' },
        receta: { producto: 'Protioconazol + Trifloxistrobin + Bixafen', dosis: 0.45, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11+7', nota: 'Avance extremadamente rápido con días frescos (10–18 °C); no demorar aplicación.' },
        check: function (d) { return d.tmean >= 8 && d.tmean <= 20 && d.hoursHR80 >= 6; },
        checkForecast: function (d) {
          if (d.tmean >= 10 && d.tmean <= 18 && d.hoursHR80 >= 8) return 'high';
          if (d.tmean >= 8 && d.tmean <= 20 && d.hoursHR80 >= 5) return 'med';
          return 'none';
        },
        reasons: { fav: 'Temperatura fresca (10–18 °C) + rocío nocturno — óptimo para Roya Amarilla', unfav: 'Calor (>22 °C) frena la esporulación' },
        rec: { high: 'Revisar focos amarillos en el lote de inmediato: puede comprometer >40% del rendimiento.',
               med: 'Buscar estrías amarillo limón en hojas medias y bandera.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'roya_hoja', name: 'Roya de la Hoja / Anaranjada', sci: 'Puccinia triticina', icon: '🟫',
        vuln: ['Z30', 'Z45', 'Z65', 'Z75'],
        ude: { unidad: '% incidencia foliar', umbral: 20, alerta: 10, metodo: 'Porcentaje de hojas con pústulas anaranjadas dispersas (UDE: 15–20% en Z32–Z45)' },
        receta: { producto: 'Azoxistrobina + Ciproconazol / Epoxiconazol', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3', nota: 'Mezcla doble o triple protegiendo hoja bandera (HB y HB-1).' },
        check: function (d) { return d.tmean >= 14 && d.tmean <= 28 && d.hoursHR90 >= 4; },
        checkForecast: function (d) {
          if (d.tmean >= 15 && d.tmean <= 25 && d.hoursHR90 >= 8) return 'high';
          if (d.tmean >= 14 && d.tmean <= 28 && d.hoursHR90 >= 4) return 'med';
          return 'none';
        },
        reasons: { fav: 'Rocío frecuente con temperatura templada (15–25 °C)', unfav: 'Baja humedad foliar' },
        rec: { high: 'Proteger hoja bandera antes de Z65 con mezcla FRAC 11+3.',
               med: 'Monitorear pústulas anaranjadas en hojas superiores.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'mancha_amarilla', name: 'Mancha Amarilla', sci: 'Drechslera tritici-repentis', icon: '🟨',
        vuln: ['Z21', 'Z30', 'Z45', 'Z65'],
        ude: { unidad: '% incidencia foliar', umbral: 30, alerta: 15, metodo: 'Lesiones lenticulares con centro oscuro y halo amarillo (crítico en trigo sobre trigo)' },
        receta: { producto: 'Protioconazol + Fluxapiroxad + Pyraclostrobin', dosis: 0.45, unidad: 'L/ha', formSugerida: 'EC', frac: 'FRAC 3+7+11', nota: 'En monocultivo de trigo usar mezcla triple con SDHI (mayor persistencia).' },
        check: function (d) { return d.tmean >= 12 && d.tmean <= 26 && d.hoursHR80 >= 8 && d.precip >= 1; },
        checkForecast: function (d) {
          if (d.tmean >= 15 && d.tmean <= 24 && d.hoursHR80 >= 10 && d.precip >= 2) return 'high';
          if (d.tmean >= 12 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'Mojadura prolongada + salpicado desde rastrojo de trigo', unfav: 'Ambiente seco limita el ascenso' },
        rec: { high: 'Evaluar mezcla triple si la incidencia supera 30% en encañazón/hoja bandera.',
               med: 'Revisar hojas inferiores en lotes con rastrojo de trigo.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'septoriosis', name: 'Septoriosis', sci: 'Zymoseptoria tritici', icon: '🟤',
        vuln: ['Z30', 'Z45', 'Z65'],
        ude: { unidad: '% incidencia foliar', umbral: 30, alerta: 15, metodo: 'Lesiones necróticas con picnidios negros (puntos) en hojas medias' },
        receta: { producto: 'Protioconazol + Bixafen + Trifloxistrobin', dosis: 0.50, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+7+11', nota: 'Período de latencia de 15–20 días: actuar antes de que alcance hoja bandera.' },
        check: function (d) { return d.tmean >= 10 && d.tmean <= 25 && d.precip >= 0.5 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 12 && d.tmean <= 22 && d.precip >= 2 && d.hoursHR80 >= 10) return 'high';
          if (d.tmean >= 10 && d.precip >= 0.5 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'Lluvia con alta humedad foliar y T° moderada', unfav: 'Condiciones poco favorables' },
        rec: { high: 'Aplicar fungicida antes de que llegue a HB-1 / HB.',
               med: 'Buscar picnidios negros en lesiones alargadas.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'oidio', name: 'Oídio', sci: 'Blumeria graminis', icon: '⬜',
        vuln: ['Z21', 'Z30', 'Z45'],
        ude: { unidad: '% incidencia', umbral: 25, alerta: 12, metodo: 'Polvillo blanco algodonoso en vainas y hojas basales (alto riesgo con exceso de N)' },
        receta: { producto: 'Protioconazol + Spiroxamina / Azoxistrobina', dosis: 0.40, unidad: 'L/ha', formSugerida: 'EC', frac: 'FRAC 3+5/11', nota: 'No requiere lluvia para infectar; prospera en canopeo denso y sombreado.' },
        check: function (d) { return d.tmean >= 10 && d.tmean <= 25 && d.hrMean >= 70 && d.precip < 5; },
        checkForecast: function (d) {
          if (d.tmean >= 15 && d.tmean <= 22 && d.hrMean >= 75 && d.precip < 2) return 'high';
          if (d.tmean >= 10 && d.tmean <= 25 && d.hrMean >= 70 && d.precip < 5) return 'med';
          return 'none';
        },
        reasons: { fav: 'Humedad ambiental alta sin lluvias fuertes — no requiere agua libre', unfav: 'Lluvias fuertes lavan conidios o baja HR' },
        rec: { high: 'Vigilar canopeo denso (alta dosis de N); controlar si sube a hojas superiores.',
               med: 'Revisar base de macollos buscando micelio blanco.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      }
    ],

    cebada: [
      {
        id: 'mancha_red', name: 'Mancha en Red', sci: 'Pyrenophora teres', icon: '🕸️',
        vuln: ['Z21', 'Z30', 'Z45', 'Z65'],
        ude: { unidad: '% incidencia foliar', umbral: 20, alerta: 10, metodo: 'Enfermedad #1 de cebada en Argentina · UDE: 20% incidencia foliar en Z31–Z39' },
        receta: { producto: 'Protioconazol + Fluxapiroxad + Pyraclostrobin', dosis: 0.50, unidad: 'L/ha', formSugerida: 'EC', frac: 'FRAC 3+7+11', nota: 'Mezcla triple con carboxamida indispensable para proteger calidad cervecera (calibre).' },
        check: function (d) { return d.tmean >= 12 && d.tmean <= 25 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 14 && d.tmean <= 22 && d.hoursHR80 >= 10 && d.precip >= 1) return 'high';
          if (d.tmean >= 12 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'Humedad foliar prolongada y T° templada favorecen manchas reticuladas', unfav: 'Baja humedad foliar' },
        rec: { high: 'Prioridad en cebada cervecera: aplicar mezcla triple en Z32–Z45 para cuidar calibre y peso hectolítrico.',
               med: 'Buscar reticulado marrón oscuro con halo clorótico en hojas basales.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'escaldadura', name: 'Escaldadura de la Cebada', sci: 'Rhynchosporium commune', icon: '💧',
        vuln: ['Z21', 'Z30', 'Z45'],
        ude: { unidad: '% incidencia foliar', umbral: 20, alerta: 10, metodo: 'Manchas verde-azuladas acuosas que viran a gris con borde marrón oscuro' },
        receta: { producto: 'Protioconazol + Trifloxistrobin + Bixafen', dosis: 0.45, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11+7', nota: 'Protioconazol es el triazol de referencia contra Rhynchosporium.' },
        check: function (d) { return d.tmean >= 8 && d.tmean <= 18 && d.precip >= 1 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 10 && d.tmean <= 16 && d.precip >= 3 && d.hoursHR80 >= 10) return 'high';
          if (d.tmean >= 8 && d.tmean <= 18 && d.precip >= 1) return 'med';
          return 'none';
        },
        reasons: { fav: 'Clima fresco y lluvioso (10–18 °C) dispara infecciones por salpicado', unfav: 'Clima cálido o seco' },
        rec: { high: 'Aplicar mezcla con protioconazol antes de que alcance hojas superiores.',
               med: 'Revisar vainas y axilas foliares tras lluvias frescas.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'ramularia', name: 'Salpicado Necrótico (Ramularia)', sci: 'Ramularia collo-cygni', icon: '🔸',
        vuln: ['Z45', 'Z65', 'Z75'],
        ude: { unidad: '% hojas c/manchas', umbral: 15, alerta: 5, metodo: 'Pequeñas manchas rectangulares ("pimienta") en hoja bandera tras estrés radiativo/lluvias' },
        receta: { producto: 'Fluxapiroxad + Protioconazol + Clorotalonil/Mancozeb', dosis: 0.50, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 7+3+M', nota: 'Sumar multisitio (M) por alta resistencia a estrobilurinas y pérdida de sensibilidad a SDHI.' },
        check: function (d) { return d.tmean >= 14 && d.tmean <= 24 && d.hoursHR80 >= 10; },
        checkForecast: function (d) {
          if (d.tmean >= 16 && d.hoursHR80 >= 12) return 'high';
          if (d.tmean >= 14 && d.hoursHR80 >= 8) return 'med';
          return 'none';
        },
        reasons: { fav: 'Alta humedad en espigazón seguida de alta radiación dispara síntomas de Ramularia', unfav: 'Baja humedad' },
        rec: { high: 'Aplicación PREVENTIVA en Z45–Z55 (una vez que aparecen síntomas en HB el daño ya está hecho).',
               med: 'Vigilar manchas rectangulares oscuras que atraviesan ambas caras de la hoja.', low: 'Seguimiento en Z45', none: 'Sin riesgo activo' }
      },
      {
        id: 'roya_cebada', name: 'Roya de la Hoja de Cebada', sci: 'Puccinia hordei', icon: '🟠',
        vuln: ['Z30', 'Z45', 'Z65', 'Z75'],
        ude: { unidad: '% incidencia foliar', umbral: 20, alerta: 10, metodo: 'Pústulas pequeñas pardo-anaranjadas en láminas superiores' },
        receta: { producto: 'Azoxistrobina + Ciproconazol / Protioconazol', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3', nota: 'Control conjunto en la pasada de Z39–Z45.' },
        check: function (d) { return d.tmean >= 15 && d.tmean <= 25 && d.hoursHR90 >= 6; },
        checkForecast: function (d) {
          if (d.tmean >= 16 && d.tmean <= 24 && d.hoursHR90 >= 8) return 'high';
          if (d.tmean >= 15 && d.hoursHR90 >= 5) return 'med';
          return 'none';
        },
        reasons: { fav: 'Rocío nocturno con temperaturas templadas', unfav: 'Humedad foliar baja' },
        rec: { high: 'Proteger hoja bandera con mezcla doble/triple.',
               med: 'Revisar hojas superiores en Z39–Z45.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      }
    ],

    girasol: [
      {
        id: 'sclerotinia', name: 'Podredumbre del Capítulo (Sclerotinia)', sci: 'Sclerotinia sclerotiorum', icon: '🌻',
        vuln: ['R5', 'R6'],
        ude: { unidad: '% capít. húmedos', umbral: 5, alerta: 1, metodo: 'Enfermedad clave en R5 (floración) ante lluvias/niebla; el control es estrictamente preventivo' },
        receta: { producto: 'Boscalid + Pyraclostrobin / Procimidone', dosis: 0.50, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 7+11 / 2', nota: 'Aplicar al inicio de floración (R5.1) dirigido al capítulo, fuera del horario de abejas.' },
        check: function (d) { return d.tmean >= 10 && d.tmean <= 25 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 12 && d.tmean <= 22 && d.hoursHR80 >= 12 && d.precip >= 2) return 'high';
          if (d.tmean >= 10 && d.tmean <= 25 && d.hoursHR80 >= 8) return 'med';
          return 'none';
        },
        reasons: { fav: 'Alta humedad durante floración — infección vía pétalos caídos en capítulo', unfav: 'Condiciones secas durante floración' },
        rec: { high: 'Aplicar preventivo en R5.1 — única ventana eficaz antes de infección interna.',
               med: 'Monitorear marchitamiento y lesiones acuosas en el dorso del capítulo.', low: 'Sin acción', none: 'Condiciones desfavorables' }
      },
      {
        id: 'mildiu', name: 'Mildiu del Girasol', sci: 'Plasmopara halstedii', icon: '🟢',
        vuln: ['VE', 'V4'],
        ude: { unidad: '% pl. enanas', umbral: 5, alerta: 1, metodo: 'Plántulas enanas con clorosis nervial y micelio blanco en envés tras lluvias en implantación' },
        receta: { producto: 'Curasemilla Metalaxil-M / Oxatiapiprolin (TS)', dosis: 0.20, unidad: 'L/100 kg sem', formSugerida: 'FS', frac: 'FRAC 4 / 49 (TS)', nota: 'Sin control foliar curativo: se maneja con genética resistente y curasemilla oomiceticida.' },
        check: function (d) { return d.tmean >= 10 && d.tmean <= 20 && d.precip >= 3; },
        checkForecast: function (d) {
          if (d.tmean >= 12 && d.tmean <= 18 && d.precip >= 6) return 'high';
          if (d.tmean >= 10 && d.tmean <= 20 && d.precip >= 3) return 'med';
          return 'none';
        },
        reasons: { fav: 'Lluvias con temperatura fresca en emergencia favorecen zoosporas en suelo', unfav: 'Sin lluvias o temperatura alta' },
        rec: { high: 'Verificar curasemilla oomiceticida y registrar focos para rotación futura.',
               med: 'Observar plántulas con hojas pálidas y envés blanquecino.', low: 'Sin acción foliar', none: 'Sin riesgo activo' }
      },
      {
        id: 'roya_negra', name: 'Roya Negra del Girasol', sci: 'Puccinia helianthi', icon: '⚫',
        vuln: ['R1', 'R5', 'R6', 'R8'],
        ude: { unidad: '% severidad foliar', umbral: 5, alerta: 2, metodo: 'Pústulas marrón-oscuras pulverulentas en hojas medias/superiores (UDE: 3–5% en R5)' },
        receta: { producto: 'Azoxistrobina + Ciproconazol / Tebuconazol', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3', nota: 'Proteger área foliar superior durante floración e inicio de llenado.' },
        check: function (d) { return d.tmean >= 18 && d.tmean <= 28 && d.hoursHR80 >= 6; },
        checkForecast: function (d) {
          if (d.tmean >= 20 && d.tmean <= 27 && d.hoursHR80 >= 8) return 'high';
          if (d.tmean >= 18 && d.hoursHR80 >= 5) return 'med';
          return 'none';
        },
        reasons: { fav: 'Rocío nocturno con T° templado-cálida favorece ciclos rápidos de roya', unfav: 'Baja humedad foliar' },
        rec: { high: 'Evaluar mezcla FRAC 11+3 si la severidad avanza en hojas superiores en R1–R5.',
               med: 'Revisar hojas medias buscando pústulas oscuras.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      }
    ],

    sorgo: [
      {
        id: 'antracnosis_sorgo', name: 'Antracnosis del Sorgo', sci: 'Colletotrichum sublineolum', icon: '🍂',
        vuln: ['V6', 'V10', 'EMB', 'FL', 'GRL'],
        ude: { unidad: '% incidencia foliar', umbral: 20, alerta: 10, metodo: 'Manchas pajizas/rojizas con acérvulos oscuros en hojas y pedúnculo' },
        receta: { producto: 'Azoxistrobina + Ciproconazol SC', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3', nota: 'Clave en híbridos susceptibles en zonas cálidas húmedas (NEA/Litoral).' },
        check: function (d) { return d.tmean >= 22 && d.tmean <= 32 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 24 && d.tmean <= 30 && d.hoursHR80 >= 10 && d.precip >= 1) return 'high';
          if (d.tmean >= 22 && d.tmean <= 32 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'Calor húmedo y lluvia/rocío favorecen infección foliar y de panoja', unfav: 'Sin humedad foliar suficiente' },
        rec: { high: 'Priorizar monitoreo de hojas, vainas y pedúnculo; evaluar fungicida en ventana crítica.',
               med: 'Monitorear manchas rojizas o pajizas con margen oscuro.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'mancha_gris_sorgo', name: 'Mancha Gris del Sorgo', sci: 'Cercospora sorghi', icon: '⚪',
        vuln: ['EMB', 'FL', 'GRL', 'GRP'],
        ude: { unidad: '% incidencia foliar', umbral: 25, alerta: 12, metodo: 'Lesiones rectangulares alargadas entre nervaduras en hojas medias' },
        receta: { producto: 'Protioconazol + Trifloxistrobin SC', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3+11', nota: 'Evaluar antes del llenado si amenaza hoja bandera.' },
        check: function (d) { return d.tmean >= 20 && d.tmean <= 30 && d.hoursHR80 >= 8; },
        checkForecast: function (d) {
          if (d.tmean >= 22 && d.tmean <= 30 && d.hoursHR80 >= 10 && d.precip >= 1) return 'high';
          if (d.tmean >= 20 && d.tmean <= 30 && d.hoursHR80 >= 6) return 'med';
          return 'none';
        },
        reasons: { fav: 'Condiciones cálidas y húmedas favorecen esporulación', unfav: 'Baja humedad foliar' },
        rec: { high: 'Revisar hojas medias y superiores; considerar control antes de llenado.',
               med: 'Monitorear lesiones rectangulares entre nervaduras.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'tizon_sorgo', name: 'Tizón Foliar del Sorgo', sci: 'Exserohilum turcicum', icon: '🍃',
        vuln: ['V10', 'EMB', 'FL'],
        ude: { unidad: '% pl. c/lesiones', umbral: 30, alerta: 15, metodo: 'Lesiones grandes ahusadas con bordes púrpuras antes de panojamiento' },
        receta: { producto: 'Azoxistrobina + Ciproconazol SC', dosis: 0.40, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 11+3', nota: 'Mayor impacto económico si aparece antes de embuchado/floración.' },
        check: function (d) { return d.tmean >= 18 && d.tmean <= 28 && d.hoursHR90 >= 6; },
        checkForecast: function (d) {
          if (d.tmean >= 20 && d.tmean <= 27 && d.hoursHR90 >= 10) return 'high';
          if (d.tmean >= 18 && d.tmean <= 28 && d.hoursHR90 >= 5) return 'med';
          return 'none';
        },
        reasons: { fav: 'Mojado foliar prolongado con temperatura moderada', unfav: 'Humedad insuficiente' },
        rec: { high: 'Monitorear lesiones alargadas antes de inflorescencia.',
               med: 'Recorrer hojas medias tras rocíos o lluvias.', low: 'Seguimiento semanal', none: 'Sin riesgo activo' }
      },
      {
        id: 'ergot_sorgo', name: 'Ergot del Sorgo', sci: 'Claviceps africana', icon: '🍯',
        vuln: ['FL'],
        ude: { unidad: '% panojas c/miel.', umbral: 5, alerta: 1, metodo: 'Exudado azucarado ("mielecilla") en floretes durante floración fresca' },
        receta: { producto: 'Tebuconazol / Protioconazol en floración (semilleros)', dosis: 0.50, unidad: 'L/ha', formSugerida: 'SC', frac: 'FRAC 3', nota: 'En cultivos comerciales se maneja evitando floraciones frías/desparejas.' },
        check: function (d) { return d.tmin >= 8 && d.tmin <= 14 && d.hrMean >= 75; },
        checkForecast: function (d) {
          if (d.tmin >= 10 && d.tmin <= 13 && d.hrMean >= 80 && d.precip >= 1) return 'high';
          if (d.tmin >= 8 && d.tmin <= 14 && d.hrMean >= 75) return 'med';
          return 'none';
        },
        reasons: { fav: 'Noches frescas en floración (8–14 °C) + alta humedad predisponen infección', unfav: 'Fuera de floración o noches cálidas' },
        rec: { high: 'Revisar panojas buscando mielecilla en floración despareja.',
               med: 'Monitorear durante antesis luego de lluvias frescas.', low: 'Sin acción', none: 'Sin riesgo activo' }
      }
    ]
  };

  var MOJADURA_DEPENDENT = [
    'roya', 'cercospora', 'tizon_hoja', 'sclerotinia_soja',
    'tizon_norte', 'roya_comun', 'roya_polisora', 'mancha_gris',
    'fusarium', 'roya_hoja', 'roya_amarilla', 'mancha_amarilla', 'septoriosis',
    'mancha_red', 'escaldadura', 'ramularia', 'roya_cebada',
    'sclerotinia', 'roya_negra',
    'antracnosis_sorgo', 'mancha_gris_sorgo', 'tizon_sorgo', 'ergot_sorgo'
  ];

  var FRAC_RADAR = [
    { code: '3',  label: 'FRAC 3 · Triazoles (DMI)',    ej: 'Protioconazol, Tebuconazol, Ciproconazol', re: /protioconazol|tebuconazol|ciproconazol|epoxiconazol|difenoconazol|triazol/i, color: '#8EE8A8' },
    { code: '11', label: 'FRAC 11 · Estrobilur. (QoI)', ej: 'Azoxistrobina, Trifloxistrobin, Pyraclost.', re: /azoxistrob|trifloxistrob|pyraclostrob|picoxistrob|estrobilur/i, color: '#6FD7E8' },
    { code: '7',  label: 'FRAC 7 · Carboxamidas (SDHI)',ej: 'Fluxapiroxad, Bixafen, Benzovindiflupir',   re: /fluxapiroxad|bixafen|benzovindiflupir|boscalid|fluopyram|sdhi|carboxamida/i, color: '#F7D888' },
    { code: 'M',  label: 'FRAC M · Multisitio',         ej: 'Mancozeb, Clorotalonil (anti-resistencia)', re: /mancozeb|clorotalonil|captan|multisitio/i, color: '#9FD6FF' },
    { code: 'TS', label: 'FRAC 4/12 · Curasemillas',    ej: 'Metalaxil-M, Fludioxonil, Carbendazim',     re: /metalaxil|fludioxonil|curasemilla|oxatiapiprolin/i, color: '#B69DF8' }
  ];

  // ── UTILIDADES ────────────────────────────────────────
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
  function riskClass(s) { return s >= 65 ? 'high' : s >= 35 ? 'med' : s > 0 ? 'low' : 'none'; }
  function riskLabel(rc) { return { high: 'RIESGO ALTO', med: 'RIESGO MEDIO', low: 'RIESGO BAJO', none: 'SIN RIESGO' }[rc] || 'SIN DATOS'; }
  function stageInVuln(code, arr) { return Array.isArray(arr) && arr.indexOf(code) !== -1; }
  function formatFecha(dateStr) {
    if (!dateStr || dateStr.indexOf('-') === -1) return dateStr || '—';
    var p = dateStr.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function diasDesdeHoy(dateStr) {
    var d = new Date(dateStr + 'T12:00:00'), now = new Date();
    now.setHours(12, 0, 0, 0);
    return Math.round((now - d) / (1000 * 60 * 60 * 24));
  }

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

  function obtenerAntecesorLote(lote) {
    var d = (lote && lote.data) || {};
    if (d.antecesor) return String(d.antecesor);
    if (d.ultimaCosecha && d.ultimaCosecha.cultivo) return String(d.ultimaCosecha.cultivo);
    var p = d.planificacionSiembra && (d.planificacionSiembra.verano || d.planificacionSiembra.invierno);
    if (p && p.antecesor) return String(p.antecesor);
    return '';
  }

  function setContextoAS(lote, cultivo, fecha) {
    var form = document.getElementById('as-input-card');
    var ctx = document.getElementById('as-contexto-lote');
    if (form) form.style.display = 'none';
    if (!ctx) return;
    var d = (lote && lote.data) || {};
    var sueloTex = d['sg-textura'] || (d.calcKeys && d.calcKeys['am_siembra_suelo']) || d.suelo || '';
    var haVal = d.ha || d.superficie || '';
    var ant = obtenerAntecesorLote(lote);
    var dias = fecha ? diasDesdeHoy(fecha) : null;
    var estadoPill = dias !== null
      ? (dias < 0 ? '<span class="as-ctx-pill is-amber">⏳ Pre-siembra · faltan ' + Math.abs(dias) + ' d</span>'
                  : '<span class="as-ctx-pill is-green">🌱 Día ' + dias + ' post-siembra</span>')
      : '';

    ctx.innerHTML =
      '<div class="as-ctx-bar">' +
        '<div class="as-ctx-pills">' +
          '<span class="as-ctx-pill is-strong">📂 ' + escAS(lote ? lote.nombre : 'Lote activo') + '</span>' +
          '<span class="as-ctx-pill is-green is-cult">🌾 ' + escAS(cultivo || '-') + '</span>' +
          '<span class="as-ctx-pill">📅 Siembra ' + escAS(fecha || '-') + '</span>' +
          (haVal ? '<span class="as-ctx-pill">' + escAS(haVal) + ' ha</span>' : '') +
          (sueloTex ? '<span class="as-ctx-pill">' + escAS(sueloTex) + '</span>' : '') +
          (ant ? '<span class="as-ctx-pill">🔄 Antecesor: ' + escAS(ant) + '</span>' : '') +
          estadoPill +
        '</div>' +
        '<button type="button" class="btn btn-s btn-sm" onclick="asAnalizar()">🔄 Actualizar</button>' +
      '</div>' +
      renderRecorridaSanitaria(lote);
  }

  // ── BITÁCORA Y RESOLUCIÓN SANITARIA (CONTRATOS PRESERVADOS) ──
  function leerBitacoraAS(lote) {
    try {
      var loteId = lote && lote.id ? String(lote.id) : '';
      var raw = localStorage.getItem('am_bitacora_v2');
      var global = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(global)) global = [];
      var delLote = lote && lote.data && Array.isArray(lote.data.bitacora) ? lote.data.bitacora : [];
      var map = {};
      global.concat(delLote).forEach(function (e) {
        if (!e) return;
        if (loteId && e.loteId && String(e.loteId) !== loteId) return;
        map[e.id || ((e.fecha || '') + '_' + (e.hora || '') + '_' + (e.tipo || ''))] = e;
      });
      return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
        return String(b.fecha || '').localeCompare(String(a.fecha || '')) || String(b.hora || '').localeCompare(String(a.hora || ''));
      });
    } catch (_) { return []; }
  }

  function lecturaSanitariaAS(lote) {
    var bit = leerBitacoraAS(lote);
    for (var i = 0; i < bit.length; i++) {
      var q = bit[i] && bit[i].quick;
      if (q && q.sanidad && q.sanidad !== 'Sin sintomas' && q.sanidad !== 'Sin síntomas') return { entrada: bit[i], quick: q };
    }
    return bit.length && bit[0].quick ? { entrada: bit[0], quick: bit[0].quick } : null;
  }

  function renderRecorridaSanitaria(lote) {
    var lectura = lecturaSanitariaAS(lote);
    if (!lectura) return '';
    var q = lectura.quick;
    var alta = q.sanidad === 'Intervenir/consultar' || String(q.sanidad || '').indexOf('Supera') >= 0;
    var media = q.sanidad === 'Monitorear';
    var cls = alta ? 'is-high' : media ? 'is-med' : 'is-low';
    var recomendacion = alta
      ? 'Priorizar inspección y contrastar incidencia real con pronóstico sanitario antes de aplicar.'
      : media
        ? 'Programar nueva lectura en 3–5 días y contrastar con mojadura foliar.'
        : 'Mantener seguimiento semanal de rutina.';
    return (
      '<div class="as-field-card ' + cls + '">' +
        '<div class="as-field-head">' +
          '<div><div class="as-field-kicker">📋 Última recorrida sanitaria en Bitácora</div><div class="as-field-title">' + escAS(q.sanidad || 'Sin lectura sanitaria') + '</div></div>' +
          '<span class="as-ctx-pill">' + escAS(lectura.entrada.fecha || '') + '</span>' +
        '</div>' +
        '<div class="as-field-grid">' +
          '<span>Estado: <strong>' + escAS(q.estado || '-') + '</strong></span>' +
          '<span>Stand: <strong>' + escAS(q.stand || '-') + '</strong></span>' +
          '<span>Malezas: <strong>' + escAS(q.malezas || '-') + '</strong></span>' +
          '<span>Agua: <strong>' + escAS(q.agua || '-') + '</strong></span>' +
        '</div>' +
        '<div class="as-field-rec">' + escAS(recomendacion) + '</div>' +
        '<div class="as-field-actions">' +
          '<button type="button" class="btn btn-s btn-sm" onclick="window.asRegistrarResolucion&&window.asRegistrarResolucion(\'sin_intervenir\')">No intervenir</button>' +
          '<button type="button" class="btn btn-s btn-sm" onclick="window.asRegistrarResolucion&&window.asRegistrarResolucion(\'monitorear\')">Monitorear en 3–5 días</button>' +
          '<button type="button" class="btn btn-p btn-sm" onclick="window.asRegistrarResolucion&&window.asRegistrarResolucion(\'aplicar\')">💦 Aplicar / derivar receta</button>' +
          '<button type="button" class="btn btn-s btn-sm" onclick="window.asRegistrarResolucion&&window.asRegistrarResolucion(\'consulta\')">Enviar muestra</button>' +
        '</div>' +
      '</div>'
    );
  }

  function guardarBitacoraAS(entrada) {
    try {
      var raw = localStorage.getItem('am_bitacora_v2');
      var lista = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(lista)) lista = [];
      lista.push(entrada);
      localStorage.setItem('am_bitacora_v2', JSON.stringify(lista.slice(-200)));
    } catch (_) {}
    var lote = loteActivoAM();
    if (lote) {
      lote.data = lote.data || {};
      var lb = Array.isArray(lote.data.bitacora) ? lote.data.bitacora.slice() : [];
      lb.push(entrada);
      lote.data.bitacora = lb.slice(-200);
      lote.data.ultimaResolucionSanitaria = entrada;
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    }
  }

  window.asRegistrarResolucion = function (decision) {
    var lote = loteActivoAM();
    var lectura = lecturaSanitariaAS(lote);
    var labels = {
      sin_intervenir: 'No intervenir por ahora',
      monitorear: 'Monitorear en 3–5 días',
      aplicar: 'Aplicar/derivar receta',
      consulta: 'Consultar asesor o enviar muestra'
    };
    var ahora = new Date();
    var fecha = ahora.getFullYear() + '-' + String(ahora.getMonth() + 1).padStart(2, '0') + '-' + String(ahora.getDate()).padStart(2, '0');
    var d = (lote && lote.data) || {};
    var entrada = {
      id: 'as-res-' + ahora.getTime(),
      fecha: fecha,
      hora: ahora.toTimeString().slice(0, 5),
      tipo: 'incidencia',
      loteId: lote ? lote.id : '',
      loteNombre: lote ? lote.nombre : 'Lote',
      cultivo: normCultivoAM(d.cultivo || ''),
      etapa: localStorage.getItem('am_fen_etapa_hoy') || '',
      nota: 'Resolución sanitaria: ' + (labels[decision] || decision) + (lectura ? '. Recorrida previa: ' + lectura.quick.sanidad : ''),
      resolucionSanitaria: {
        decision: decision,
        label: labels[decision] || decision,
        lectura: lectura ? lectura.quick : null
      }
    };
    guardarBitacoraAS(entrada);
    if (typeof window.bitacoraRender === 'function') window.bitacoraRender();
    if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
    if (typeof window.amToast === 'function') window.amToast('Resolución sanitaria guardada en Bitácora', 'ok');
    if (decision === 'aplicar' && typeof window.pulvPrepararOrdenRapida === 'function') {
      var _topEnf = (d.riesgoSanitario && Array.isArray(d.riesgoSanitario.altas) && d.riesgoSanitario.altas[0]) ? d.riesgoSanitario.altas[0].name : '';
      window.pulvPrepararOrdenRapida({
        tipo: 'fungicida',
        productoNombre: _topEnf ? ('Protioconazol + Trifloxistrobin + Bixafen — ' + _topEnf) : 'Protioconazol + Trifloxistrobin + Bixafen',
        dosis: 0.40,
        unidad: 'L/ha',
        formulacion: 'SC',
        sigla: 'SC'
      });
    }
    if (typeof window.asPrepararAutoLote === 'function') window.asPrepararAutoLote();
  };

  window.asPrepararAutoLote = function () {
    var lote = loteActivoAM();
    var d = (lote && lote.data) || {};
    var ck = d.calcKeys || {};
    var ctxCamp = lote && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    var cultivo = normCultivoAM((ctxCamp && (ctxCamp.cultivo || ctxCamp.cultivoLabel)) || d.cultivo || ck['am_siembra_cultivo'] || (document.getElementById('s-cultivo') || {}).value || 'soja');
    if (!DISEASES[cultivo]) cultivo = 'soja';
    var coords = coordsLoteAM(lote);
    var fecha = (ctxCamp && ctxCamp.fechaSiembra) || fechaSiembraLoteAM(lote, cultivo) || (document.getElementById('s-fecha') || {}).value || '';
    if (coords) {
      if (asEl('lat')) asEl('lat').value = coords.lat.toFixed(5);
      if (asEl('lon')) asEl('lon').value = coords.lon.toFixed(5);
    }
    if (asEl('cultivo')) asEl('cultivo').value = cultivo;
    if (asEl('siembra') && fecha) asEl('siembra').value = fecha;
    setContextoAS(lote, cultivo, fecha);
  };

  // ── APIs CLIMA (PROXY UNIFICADO amOpenMeteo) ──────────
  function fetchJsonAS(url, endpoint) {
    if (window.amOpenMeteo && typeof window.amOpenMeteo.fetchJson === 'function') {
      return window.amOpenMeteo.fetchJson(url, { endpoint: endpoint || 'forecast' });
    }
    return fetch(url).then(function (r) { return r.json(); });
  }
  function fetchArchive(lat, lon, start, end) {
    var url = 'https://archive-api.open-meteo.com/v1/archive?latitude=' + lat + '&longitude=' + lon +
      '&start_date=' + start + '&end_date=' + end +
      '&daily=temperature_2m_max,temperature_2m_min&timezone=America%2FArgentina%2FBuenos_Aires';
    return fetchJsonAS(url, 'archive');
  }
  function fetchForecast(lat, lon) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&hourly=temperature_2m,relative_humidity_2m,precipitation,dew_point_2m' +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_max' +
      '&past_days=14&forecast_days=7&timezone=America%2FArgentina%2FBuenos_Aires';
    return fetchJsonAS(url, 'forecast');
  }

  // ── PROCESAMIENTO CLIMÁTICO Y MODELO SANITARIO ────────
  function buildDailySummaries(hourly) {
    var times = hourly.hourly.time, temps = hourly.hourly.temperature_2m,
        rhs = hourly.hourly.relative_humidity_2m, precips = hourly.hourly.precipitation;
    var today = todayStr(), byDay = {};
    for (var i = 0; i < times.length; i++) {
      var day = times[i].slice(0, 10);
      if (!byDay[day]) byDay[day] = { temps: [], rhs: [], precip: 0, isForecast: day > today };
      byDay[day].temps.push(temps[i]);
      byDay[day].rhs.push(rhs[i]);
      byDay[day].precip += (precips[i] || 0);
    }
    return Object.keys(byDay).sort().map(function (d) {
      var e = byDay[d], tArr = e.temps, rArr = e.rhs;
      var tmean = tArr.reduce(function (a, b) { return a + b; }, 0) / tArr.length;
      var hrMean = rArr.reduce(function (a, b) { return a + b; }, 0) / rArr.length;
      return {
        date: d, isForecast: e.isForecast,
        tmax: Math.max.apply(null, tArr), tmin: Math.min.apply(null, tArr),
        tmean: tmean, hrMean: hrMean, hrMax: Math.max.apply(null, rArr),
        hoursHR75: rArr.filter(function (v) { return v > 75; }).length,
        hoursHR80: rArr.filter(function (v) { return v > 80; }).length,
        hoursHR90: rArr.filter(function (v) { return v > 90; }).length,
        precip: e.precip
      };
    });
  }

  function calcGDD(tmax, tmin, base) { return Math.max(0, ((tmax + tmin) / 2) - base); }

  function calcCumGDD(archiveData, summaries, siembra, cultivo) {
    var base = (PHENOLOGY[cultivo] && PHENOLOGY[cultivo].base) || 10, cum = 0;
    if (archiveData && archiveData.daily) {
      var d = archiveData.daily;
      for (var i = 0; i < d.time.length; i++) {
        if (d.time[i] >= siembra) cum += calcGDD(d.temperature_2m_max[i], d.temperature_2m_min[i], base);
      }
    }
    summaries.forEach(function (s) { if (!s.isForecast && s.date >= siembra) cum += calcGDD(s.tmax, s.tmin, base); });
    return Math.round(cum);
  }

  function getStage(cumGDD, cultivo) {
    var phen = PHENOLOGY[cultivo] || PHENOLOGY.soja;
    var stages = phen.stages, stage = stages[0];
    for (var i = stages.length - 1; i >= 0; i--) { if (cumGDD >= stages[i].gdd) { stage = stages[i]; break; } }
    var maxGDD = stages[stages.length - 1].gdd;
    return { stage: stage, pct: Math.min(100, Math.round((cumGDD / maxGDD) * 100)), maxGDD: maxGDD };
  }

  function daysSinceRain(histDays, threshold) {
    threshold = threshold || 1.0;
    var today = todayStr();
    var sorted = histDays.slice().sort(function (a, b) { return a.date > b.date ? 1 : -1; });
    for (var i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i].precip >= threshold) {
        var diff = (new Date(today + 'T12:00:00') - new Date(sorted[i].date + 'T12:00:00')) / (1000 * 60 * 60 * 24);
        return Math.round(diff);
      }
    }
    return null;
  }

  function mojMult(dsr) {
    if (dsr === null) return 0.8;
    if (dsr <= 1) return 1.35;
    if (dsr <= 3) return 1.15;
    if (dsr <= 7) return 1.0;
    if (dsr <= 14) return 0.85;
    return 0.75;
  }

  var DISEASE_SEASON = {
    roya: [12, 1, 2, 3], cercospora: [1, 2, 3, 4], muerte_subita: [10, 11, 12, 1], tizon_hoja: [12, 1, 2, 3], sclerotinia_soja: [12, 1, 2],
    tizon_norte: [11, 12, 1, 2, 3], roya_comun: [11, 12, 1, 2], roya_polisora: [12, 1, 2, 3], mancha_gris: [12, 1, 2, 3], podredumbre_tallo: [1, 2, 3, 4],
    fusarium: [9, 10, 11], roya_hoja: [7, 8, 9, 10, 11], roya_amarilla: [7, 8, 9, 10], mancha_amarilla: [6, 7, 8, 9, 10], septoriosis: [6, 7, 8, 9, 10], oidio: [6, 7, 8, 9],
    mancha_red: [7, 8, 9, 10, 11], escaldadura: [7, 8, 9, 10], ramularia: [9, 10, 11], roya_cebada: [8, 9, 10, 11],
    sclerotinia: [11, 12, 1], mildiu: [9, 10, 11, 12], roya_negra: [11, 12, 1, 2],
    antracnosis_sorgo: [11, 12, 1, 2, 3], mancha_gris_sorgo: [12, 1, 2, 3], tizon_sorgo: [11, 12, 1, 2], ergot_sorgo: [12, 1, 2]
  };

  function diseaseInSeason(dis, dateStr) {
    var months = DISEASE_SEASON[dis.id];
    if (!months || !months.length) return true;
    var d = dateStr ? new Date(dateStr + 'T12:00:00') : new Date();
    return months.indexOf(d.getMonth() + 1) >= 0;
  }

  function calcDiseaseRisks(histDays, stageCode, cultivo) {
    var diseases = DISEASES[cultivo] || DISEASES.soja, recent7 = histDays.slice(-7);
    var dsr = daysSinceRain(histDays, 1.0);
    return diseases.map(function (dis) {
      var favDays = recent7.filter(function (d) { return dis.check(d); }).length;
      var raw = recent7.length ? (favDays / recent7.length) * 100 : 0;
      var usesMoj = MOJADURA_DEPENDENT.indexOf(dis.id) !== -1;
      if (usesMoj) raw = Math.min(100, raw * mojMult(dsr));
      var inVuln = stageInVuln(stageCode, dis.vuln);
      var inSeason = diseaseInSeason(dis);
      var score = (inVuln && inSeason) ? raw : 0;
      var rc = riskClass(score);
      var reason = favDays >= 3 ? dis.reasons.fav + ' (' + favDays + '/7 días favorables)'
        : favDays >= 1 ? dis.reasons.fav + ' (' + favDays + '/7 días — leve)' : dis.reasons.unfav;
      if (!inSeason) reason = 'Fuera de época sanitaria esperada para este patógeno (referencia sin alarma).';
      else if (!inVuln) reason = 'Cultivo fuera de la ventana vulnerable (' + dis.vuln.join(', ') + ').';
      return {
        id: dis.id, name: dis.name, sci: dis.sci, icon: dis.icon,
        score: Math.round(score), riskClass: rc, favorableDays: favDays,
        inVuln: inVuln, inSeason: inSeason, usesMojadura: usesMoj,
        reason: reason, rec: dis.rec[rc] || dis.rec.none, vulnStages: dis.vuln,
        ude: dis.ude || null, receta: dis.receta || null
      };
    });
  }

  function calcForecastRisks(allDays, stageCode, cultivo) {
    var diseases = DISEASES[cultivo] || DISEASES.soja;
    var fDays = allDays.filter(function (d) { return d.isForecast; }).slice(0, 7);
    var rows = diseases.map(function (dis) {
      return {
        id: dis.id, name: dis.name, sci: dis.sci,
        dayRisks: fDays.map(function (fd) {
          var raw = dis.checkForecast(fd);
          var inVuln = stageInVuln(stageCode, dis.vuln);
          var inSeason = diseaseInSeason(dis, fd.date);
          var rc = (inVuln && inSeason) ? raw : 'none';
          return { date: fd.date, rc: rc };
        })
      };
    });
    return { diseases: rows, forecastDays: fDays };
  }

  // ── MONITOREO DE SEVERIDAD / INCIDENCIA A CAMPO + ROTACIÓN FRAC ──
  function leerMonitoreoSanidad() {
    var lote = loteActivoAM();
    var raw = (lote && lote.data && lote.data.sanidadMonitoreo && typeof lote.data.sanidadMonitoreo === 'object')
      ? lote.data.sanidadMonitoreo : {};
    var out = {};
    Object.keys(raw).forEach(function (k) {
      var rec = raw[k];
      if (!rec) return;
      if (typeof window.amEsConteoVigente === 'function' && !window.amEsConteoVigente(rec, lote, 21)) return;
      out[k] = rec;
    });
    return out;
  }

  function buscarEnfermedadPorId(disId) {
    var ks = Object.keys(DISEASES);
    for (var i = 0; i < ks.length; i++) {
      var arr = DISEASES[ks[i]];
      for (var j = 0; j < arr.length; j++) {
        if (arr[j].id === disId) return arr[j];
      }
    }
    return null;
  }

  function evalEstadoUmbralAS(val, ude) {
    if (val === '' || val === null || val === undefined || isNaN(Number(val))) return null;
    var n = Number(val);
    if (n < 0) return null;
    if (n === 0) return { cls: 'ok', txt: '🟢 Sin síntomas detectados (0 ' + ude.unidad + ')' };
    if (n >= ude.umbral) return { cls: 'high', txt: '🔴 Supera umbral ref. INTA (' + n + ' ≥ ' + ude.umbral + ' ' + ude.unidad + ') — Evaluar fungicida' };
    if (n >= ude.alerta) return { cls: 'med', txt: '🟡 En vigilancia (' + n + ' / umbral ref. ' + ude.umbral + ' ' + ude.unidad + ') — Reevaluar en 4–5 d' };
    return { cls: 'ok', txt: '🟢 Bajo umbral ref. (' + n + ' / ' + ude.umbral + ' ' + ude.unidad + ')' };
  }

  window.amSanidadGuardarConteo = function (disId, rawVal) {
    var dis = buscarEnfermedadPorId(disId);
    var lote = loteActivoAM();
    if (!dis || !dis.ude || !lote) return;
    lote.data = lote.data || {};
    lote.data.sanidadMonitoreo = lote.data.sanidadMonitoreo || {};
    var num = rawVal === '' ? null : parseFloat(rawVal);
    var badgeEl = document.getElementById('as-ude-res-' + disId);
    if (num !== null && !isNaN(num) && num < 0) {
      if (badgeEl) { badgeEl.className = 'as-ude-verdict'; badgeEl.textContent = '⚠️ El valor no puede ser negativo'; }
      if (typeof window.amToast === 'function') window.amToast('La lectura sanitaria no puede ser negativa.', 'warn');
      return;
    }
    if (num === null || isNaN(num)) {
      delete lote.data.sanidadMonitoreo[disId];
      if (badgeEl) { badgeEl.className = 'as-ude-verdict'; badgeEl.textContent = 'Cargá incidencia/severidad para evaluar umbral'; }
    } else {
      var ev = evalEstadoUmbralAS(num, dis.ude);
      var ctxC = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
      var registro = {
        enfermedadId: disId,
        valor: num,
        estado: ev.cls,
        nombre: dis.name,
        unidad: dis.ude.unidad,
        umbral: dis.ude.umbral,
        tipoUmbral: 'umbral_tecnico_referencia_inta',
        cultivo: (ctxC && (ctxC.cultivo || ctxC.cultivoLabel)) || (lote.data && lote.data.cultivo) || '',
        campania: (ctxC && (ctxC.campania || ctxC.fechaSiembra)) || '',
        fecha: todayStr(),
        ts: new Date().toISOString()
      };
      lote.data.sanidadMonitoreo[disId] = registro;
      if (!Array.isArray(lote.data.sanidadHistorial)) lote.data.sanidadHistorial = [];
      lote.data.sanidadHistorial.push(registro);
      if (lote.data.sanidadHistorial.length > 100) {
        lote.data.sanidadHistorial = lote.data.sanidadHistorial.slice(-100);
      }
      if (badgeEl) { badgeEl.className = 'as-ude-verdict is-' + ev.cls; badgeEl.textContent = ev.txt; }
    }
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  };

  window.amSanidadAPulverizacion = function (disId) {
    var dis = buscarEnfermedadPorId(disId);
    if (!dis || !dis.receta || !(dis.receta.dosis > 0)) {
      if (typeof window.amToast === 'function') window.amToast('Esta enfermedad se maneja preventivamente (curasemilla/manejo), sin foliar curativo', 'info');
      return;
    }
    var r = dis.receta;
    if (typeof window.pulvPrepararOrdenRapida === 'function') {
      window.pulvPrepararOrdenRapida({
        tipo: 'fungicida',
        productoNombre: r.producto + ' — ' + dis.name,
        dosis: r.dosis,
        unidad: r.unidad || 'L/ha',
        formulacion: r.formSugerida || 'SC',
        sigla: r.formSugerida || 'SC',
        grupo: r.frac || ''
      });
    } else if (typeof window.switchMod === 'function') {
      window.switchMod('pulverizacion');
    }
  };

  window.amSanidadABitacora = function (disId) {
    var dis = buscarEnfermedadPorId(disId);
    if (!dis) return;
    var mon = leerMonitoreoSanidad()[disId];
    var lectTxt = mon ? (' · Lectura: ' + mon.valor + ' ' + mon.unidad + ' (umbral ' + mon.umbral + ')') : '';
    var nota = 'Monitoreo Sanitario: ' + dis.name + ' (' + dis.sci + ')' + lectTxt + (dis.receta ? ' · Referencia: ' + dis.receta.producto + ' (' + dis.receta.frac + ')' : '');
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'incidencia',
        nota: nota,
        quick: {
          estado: (mon && mon.estado === 'high') ? 'Critico' : 'Regular',
          stand: 'Sin evaluar',
          malezas: 'Sin evaluar',
          sanidad: (mon && mon.estado === 'high') ? 'Intervenir/consultar' : 'Monitorear',
          agua: 'Sin evaluar',
          prioridad: (mon && mon.estado === 'high') ? 'Alta' : 'Atencion',
          origenObservacion: 'alerta-sanitaria'
        },
        extra: { enfermedadId: dis.id, monitoreo: mon || null }
      });
      if (typeof window.amToast === 'function') window.amToast('📝 Lectura sanitaria de ' + dis.name + ' guardada en Bitácora', 'ok');
    }
  };

  window.asToggleSimCritica = function () {
    asState.simCrit = !asState.simCrit;
    if (asState.ultimoPreCtx) renderPreSiembraAS(asState.ultimoPreCtx);
  };

  function detectarFracUsados(lote) {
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
      FRAC_RADAR.forEach(function (g) {
        if (g.re.test(txt)) counts[g.code] = (counts[g.code] || 0) + 1;
      });
    });
    return counts;
  }

  // ── BLOQUES VISUALES DARK EXECUTIVE ───────────────────
  var CONTENT_ID = 'as-main-content';
  function setContent(html) { var el = document.getElementById(CONTENT_ID); if (el) el.innerHTML = html; }
  function showLoading(msg) {
    setContent('<div class="as-loading"><span>🔬</span><p>' + escAS(msg || 'Analizando condiciones sanitarias...') + '</p></div>');
  }
  function showError(msg) {
    setContent('<div class="as-error-box">⚠️ ' + escAS(msg) + '</div>');
  }

  function htmlWeatherStripAS(wSummary, dsr) {
    var rainLabel = dsr === null ? '>14 d' : dsr === 0 ? 'Hoy' : dsr + ' d';
    var multVal = mojMult(dsr);
    var mojTxt = multVal >= 1.15 ? 'Mojadura +' + Math.round((multVal - 1) * 100) + '%' : multVal <= 0.85 ? 'Seco ' + Math.round((multVal - 1) * 100) + '%' : 'Base';
    return (
      '<div class="as-wstrip">' +
        '<div class="as-witem"><span class="as-wval">' + Math.round(wSummary.tmean) + '°C</span><span class="as-wlbl">T° Media 7d</span></div>' +
        '<div class="as-witem"><span class="as-wval">' + Math.round(wSummary.tmax) + '°C</span><span class="as-wlbl">T° Máx 7d</span></div>' +
        '<div class="as-witem"><span class="as-wval">' + Math.round(wSummary.hrMean) + '%</span><span class="as-wlbl">HR Media 7d</span></div>' +
        '<div class="as-witem"><span class="as-wval">' + wSummary.precip.toFixed(0) + ' mm</span><span class="as-wlbl">Lluvia 7d</span></div>' +
        '<div class="as-witem"><span class="as-wval">💧 ' + rainLabel + '</span><span class="as-wlbl">' + mojTxt + '</span></div>' +
      '</div>'
    );
  }

  function htmlDiseaseGridAS(risks, multVal, monitoreoMap) {
    var html = '<div class="as-grid">';
    risks.forEach(function (dis) {
      var guard = monitoreoMap[dis.id] || null;
      var valAttr = guard && guard.valor != null ? String(guard.valor) : '';
      var ev = (guard && dis.ude) ? evalEstadoUmbralAS(guard.valor, dis.ude) : null;

      html +=
        '<div class="as-card is-' + dis.riskClass + '">' +
          '<div class="as-card-top">' +
            '<div><div class="as-name">' + dis.icon + ' ' + escAS(dis.name) + '</div><div class="as-sci">' + escAS(dis.sci) + '</div></div>' +
            '<span class="as-badge is-' + dis.riskClass + '">' + riskLabel(dis.riskClass) + '</span>' +
          '</div>' +
          '<div class="as-bar"><div class="as-bar-fill is-' + dis.riskClass + '" style="width:' + dis.score + '%"></div></div>' +
          '<div class="as-reason">' + escAS(dis.reason) +
            (dis.usesMojadura && multVal !== 1.0
              ? '<div class="as-moj-note">' + (multVal > 1.0 ? '💧 Factor mojadura foliar +' + Math.round((multVal - 1) * 100) + '%' : '💧 Canopeo seco (' + Math.round((multVal - 1) * 100) + '%)') + '</div>'
              : '') +
            (!dis.inSeason ? '<div class="as-feno-note">⏱ Fuera de época sanitaria esperada · sin alarma</div>'
              : !dis.inVuln ? '<div class="as-feno-note">⏱ Etapa fuera de ventana vulnerable (' + escAS(dis.vulnStages.join(', ')) + ')</div>' : '') +
          '</div>' +
          '<div class="as-rec-line">💡 ' + escAS(dis.rec) + '</div>' +
          (dis.ude ? (
            '<div class="as-ude-box">' +
              '<div class="as-ude-top">' +
                '<label class="as-ude-lbl" for="as-ude-inp-' + escAS(dis.id) + '">🔎 Lectura a campo (' + escAS(dis.ude.unidad) + ' · umbral ' + dis.ude.umbral + ')</label>' +
                '<input type="number" step="1" min="0" class="form-inp as-ude-inp" id="as-ude-inp-' + escAS(dis.id) + '" value="' + escAS(valAttr) + '" placeholder="0" oninput="amSanidadGuardarConteo(\'' + escAS(dis.id) + '\', this.value)">' +
              '</div>' +
              '<div class="as-ude-metodo">' + escAS(dis.ude.metodo) + '</div>' +
              '<div class="as-ude-verdict' + (ev ? ' is-' + ev.cls : '') + '" id="as-ude-res-' + escAS(dis.id) + '">' + (ev ? escAS(ev.txt) : 'Cargá incidencia/severidad para evaluar umbral') + '</div>' +
            '</div>'
          ) : '') +
          (dis.receta ? (
            '<div class="as-receta-box">' +
              '<div class="as-receta-top"><span>🎯 Estrategia de control</span><span class="as-frac-pill">' + escAS(dis.receta.frac) + '</span></div>' +
              '<div class="as-receta-main"><strong>' + escAS(dis.receta.producto) + '</strong>' + (dis.receta.dosis > 0 ? ' · ' + dis.receta.dosis + ' ' + escAS(dis.receta.unidad) + ' (' + escAS(dis.receta.formSugerida) + ')' : '') + '</div>' +
              '<div class="as-receta-nota">' + escAS(dis.receta.nota) + '</div>' +
            '</div>'
          ) : '') +
          '<div class="as-card-foot">' +
            '<button type="button" class="btn btn-s btn-sm" onclick="amSanidadABitacora(\'' + escAS(dis.id) + '\')">📝 Bitácora</button>' +
            (dis.receta && dis.receta.dosis > 0
              ? '<button type="button" class="btn btn-p btn-sm" onclick="amSanidadAPulverizacion(\'' + escAS(dis.id) + '\')">💦 Enviar a Caldo</button>'
              : '') +
          '</div>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  function htmlHeatmapAS(forecast, titulo) {
    var fDays = forecast.forecastDays || [];
    if (!fDays.length) return '';
    var dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    var html = '<div class="as-sec-ttl">' + escAS(titulo || '📅 Pronóstico sanitario — próximos 7 días') + '</div>';
    html += '<div class="as-fwrap"><div class="as-fhead"><div class="as-flbl">Enfermedad</div>';
    fDays.forEach(function (fd) {
      var p = fd.date.split('-');
      html += '<div class="as-fday"><strong>' + dias[new Date(fd.date + 'T12:00:00').getDay()] + '</strong><span>' + p[2] + '/' + p[1] + '</span></div>';
    });
    html += '</div>';
    forecast.diseases.forEach(function (fd2) {
      html += '<div class="as-frow"><div class="as-fdis"><strong>' + escAS(fd2.name) + '</strong><span>' + escAS(fd2.sci) + '</span></div>';
      fd2.dayRisks.forEach(function (dr) {
        var dot = dr.rc === 'high' ? '▲' : dr.rc === 'med' ? '◆' : dr.rc === 'low' ? '●' : '·';
        html += '<div class="as-fcell"><span class="as-fdot is-' + dr.rc + '" title="' + riskLabel(dr.rc) + '">' + dot + '</span></div>';
      });
      html += '</div>';
    });
    html += '</div>';
    html += '<div class="as-legend">' +
      '<span><i class="as-ldot is-high"></i>Alto</span>' +
      '<span><i class="as-ldot is-med"></i>Medio</span>' +
      '<span><i class="as-ldot is-low"></i>Bajo</span>' +
      '<span><i class="as-ldot is-none"></i>Sin riesgo</span>' +
    '</div>';
    return html;
  }

  function htmlRadarFRAC() {
    var lote = loteActivoAM();
    var usados = detectarFracUsados(lote);
    var html = '<div class="as-frac-card">' +
      '<div class="as-frac-ttl">🔄 Radar de Rotación de Modos de Acción Fungicida (FRAC)</div>' +
      '<div class="as-frac-sub">Combiná y rotá grupos FRAC (Triazol + Estrobilurina + Carboxamida + Multisitio) para frenar pérdida de sensibilidad.</div>' +
      '<div class="as-frac-grid">';
    FRAC_RADAR.forEach(function (g) {
      var n = usados[g.code] || 0;
      var cls = n >= 2 ? 'is-rep' : n === 1 ? 'is-use' : 'is-ok';
      var st = n >= 2 ? '🚨 Repetido (' + n + 'x)' : n === 1 ? '⚠️ Usado (1x)' : '✓ Libre';
      html += '<div class="as-frac-item ' + cls + '" style="--fcol:' + g.color + '">' +
        '<div class="as-frac-top"><strong>' + escAS(g.label) + '</strong><span>' + st + '</span></div>' +
        '<div class="as-frac-ej">' + escAS(g.ej) + '</div>' +
      '</div>';
    });
    html += '</div></div>';
    return html;
  }

  // ── RENDER MODO PRE-SIEMBRA / SEMILLA Y RASTROJO (ACTIVO) ──
  function evaluarInoculoAntecesor(antecesor, cultivo) {
    var ant = normCultivoAM(antecesor);
    if (!ant) {
      return {
        rc: 'low', score: 30,
        titulo: 'Antecesor sin definir en el lote',
        detalle: 'Cargá el cultivo antecesor en Planificación o Historial para calcular el riesgo de inóculo en rastrojo (enfermedades necrotróficas).'
      };
    }
    if (ant === cultivo) {
      var ej = cultivo === 'maiz' ? 'Tizón del Norte, Mancha Gris y Fusarium de tallo'
        : cultivo === 'soja' ? 'EFC (Septoria/Cercospora), Ojo de Rana y Muerte Súbita'
        : cultivo === 'trigo' ? 'Mancha Amarilla, Septoriosis y Fusariosis de Espiga'
        : cultivo === 'cebada' ? 'Mancha en Red y Escaldadura'
        : 'patógenos específicos de rastrojo';
      return {
        rc: 'high', score: 85,
        titulo: 'Monocultivo (' + labelCultivoAM(ant) + ' → ' + labelCultivoAM(cultivo) + ') — Inóculo ALTO',
        detalle: 'El rastrojo conserva inóculo directo de ' + ej + '. Exige curasemilla completo, híbrido/variedad de alta sanidad y monitoreo temprano.'
      };
    }
    if ((ant === 'trigo' || ant === 'cebada') && cultivo === 'maiz') {
      return {
        rc: 'med', score: 55,
        titulo: 'Puente Fusarium (' + labelCultivoAM(ant) + ' → Maíz)',
        detalle: 'Trigo/Cebada y Maíz comparten Fusarium graminearum (podredumbre de tallo/espiga). Usar curasemilla fungicida completo y vigilar pudrición de tallo en llenado.'
      };
    }
    if (ant === 'girasol' && cultivo === 'soja') {
      return {
        rc: 'med', score: 60,
        titulo: 'Riesgo Sclerotinia (Girasol → Soja)',
        detalle: 'Girasol deja esclerocios viables en suelo que pueden infectar Soja en floración húmeda (R1–R3). Evaluar arquitectura abierta y fungicida preventivo si llueve en R1.'
      };
    }
    return {
      rc: 'low', score: 22,
      titulo: 'Rotación favorable (' + labelCultivoAM(ant) + ' → ' + labelCultivoAM(cultivo) + ')',
      detalle: 'La alternancia entre gramínea y latifoliada corta el ciclo de los principales patógenos necrotróficos de rastrojo.'
    };
  }

  function renderPreSiembraAS(ctx) {
    asState.ultimoPreCtx = ctx;
    var wSummary = ctx.wSummary, dsr = ctx.dsr, cultivo = ctx.cultivo,
        siembra = ctx.siembra, summaries = ctx.summaries, histDays = ctx.histDays, lote = ctx.lote;
    var faltan = Math.max(1, Math.abs(diasDesdeHoy(siembra)));
    var cultLabel = labelCultivoAM(cultivo);
    var critStage = (PHENOLOGY[cultivo] && PHENOLOGY[cultivo].critStage) || 'R1';
    var mesSiembra = parseInt(siembra.split('-')[1], 10);
    var ant = obtenerAntecesorLote(lote);
    var inoc = evaluarInoculoAntecesor(ant, cultivo);
    var monitoreoMap = leerMonitoreoSanidad();

    // Evaluación climática de Damping-off (hongos de suelo en implantación)
    var dampRc = (wSummary.precip >= 20 || wSummary.hrMean >= 72) ? 'high' : (wSummary.precip >= 8 || wSummary.tmean < 16) ? 'med' : 'low';
    var dampScore = dampRc === 'high' ? 78 : dampRc === 'med' ? 50 : 24;
    var dampTxt = dampRc === 'high'
      ? 'Lluvias recientes (' + Math.round(wSummary.precip) + ' mm) y alta humedad (' + Math.round(wSummary.hrMean) + '%) elevan la presión de Pythium, Fusarium y Rhizoctonia en cama de siembra.'
      : dampRc === 'med'
        ? 'Humedad/temperatura moderadas: verificar vigor de semilla y asegurar cobertura uniforme de curasemilla fungicida.'
        : 'Cama de siembra con baja presión fúngica actual; mantener tratamiento estándar de semilla.';

    var html = htmlWeatherStripAS(wSummary, dsr);

    // Banner pre-siembra + toggle simulación ventana crítica
    html +=
      '<div class="as-pre-banner">' +
        '<div class="as-pre-left">' +
          '<div class="as-pre-kicker">⏳ GUARDIA SANITARIA PRE-SIEMBRA · ' + escAS(cultLabel.toUpperCase()) + '</div>' +
          '<div class="as-pre-ttl">Faltan ' + faltan + ' día' + (faltan === 1 ? '' : 's') + ' para la siembra (' + formatFecha(siembra) + ')</div>' +
          '<div class="as-pre-sub">Las alarmas foliares automáticas se activan desde la siembra. En esta etapa mandan la sanidad de semilla (curasemilla), el inóculo de rastrojo y la planificación genética.</div>' +
        '</div>' +
        '<button type="button" class="btn ' + (asState.simCrit ? 'btn-p' : 'btn-s') + ' btn-sm" onclick="asToggleSimCritica()">' +
          (asState.simCrit ? '✓ Simulando etapa ' + critStage : '🔮 Simular clima en ' + critStage) +
        '</button>' +
      '</div>';

    // 3 tarjetas activas de Guardia Pre-siembra (Semilla + Rastrojo + Campaña)
    html += '<div class="as-sec-ttl">🛡️ Guardia de Semilla, Suelo y Rastrojo (Pre-siembra)</div>';
    html += '<div class="as-guard-grid">';

    // Card 1: Damping-off y curasemilla
    html +=
      '<div class="as-card is-' + dampRc + '">' +
        '<div class="as-card-top"><div><div class="as-name">🌱 Damping-off / Hongos de Suelo</div><div class="as-sci">Pythium · Fusarium · Rhizoctonia</div></div><span class="as-badge is-' + dampRc + '">' + riskLabel(dampRc) + '</span></div>' +
        '<div class="as-bar"><div class="as-bar-fill is-' + dampRc + '" style="width:' + dampScore + '%"></div></div>' +
        '<div class="as-reason">' + escAS(dampTxt) + '</div>' +
        '<div class="as-receta-box">' +
          '<div class="as-receta-top"><span>🎯 Curasemilla recomendado</span><span class="as-frac-pill">FRAC 4+12+7</span></div>' +
          '<div class="as-receta-main"><strong>Metalaxil-M + Fludioxonil + Sedaxane/Carboxamida</strong></div>' +
          '<div class="as-receta-nota">Protege emergencia contra oomicetes (Pythium) y hongos verdaderos (Fusarium/Rhizoctonia).</div>' +
        '</div>' +
      '</div>';

    // Card 2: Inóculo por antecesor
    html +=
      '<div class="as-card is-' + inoc.rc + '">' +
        '<div class="as-card-top"><div><div class="as-name">🔄 Inóculo en Rastrojo</div><div class="as-sci">' + escAS(inoc.titulo) + '</div></div><span class="as-badge is-' + inoc.rc + '">' + riskLabel(inoc.rc) + '</span></div>' +
        '<div class="as-bar"><div class="as-bar-fill is-' + inoc.rc + '" style="width:' + inoc.score + '%"></div></div>' +
        '<div class="as-reason">' + escAS(inoc.detalle) + '</div>' +
        '<div class="as-rec-line">💡 Los patógenos necrotróficos sobreviven en el rastrojo superficial: la rotación y el perfil sanitario del cultivar definen más del 50% del riesgo inicial.</div>' +
      '</div>';

    // Card 3: Alerta preventiva de campaña (ej. Maíz tardío)
    var esMaizTardio = cultivo === 'maiz' && (mesSiembra >= 11 || mesSiembra <= 1);
    var campRc = esMaizTardio ? 'high' : 'med';
    var campTtl = esMaizTardio ? 'Perfil Sanitario Maíz Tardío' : 'Enfermedades Clave del Ciclo (' + cultLabel + ')';
    var campTxt = esMaizTardio
      ? 'Siembras de noviembre a enero concentran la mayor presión de Tizón del Norte (E. turcicum), Roya Polisora (P. polysora) y Complejo del Achaparramiento (Spiroplasma vía Chicharrita). Prever monitoreo fuerte desde V8–VT y fungicida triple si el híbrido es susceptible.'
      : 'Las enfermedades principales a vigilar en este ciclo son: ' + (DISEASES[cultivo] || []).slice(0, 3).map(function (x) { return x.name; }).join(', ') + '. Verificá el perfil sanitario del cultivar elegido.';
    html +=
      '<div class="as-card is-' + campRc + '">' +
        '<div class="as-card-top"><div><div class="as-name">📅 ' + escAS(campTtl) + '</div><div class="as-sci">Planificación sanitaria ' + formatFecha(siembra) + '</div></div><span class="as-badge is-' + campRc + '">' + (esMaizTardio ? 'VIGILANCIA ALTA' : 'PREVENTIVO') + '</span></div>' +
        '<div class="as-reason">' + escAS(campTxt) + '</div>' +
        '<div class="as-rec-line">💡 Usá el botón "Simular clima en ' + critStage + '" arriba para ver cómo respondería cada patógeno con el pronóstico actual de 7 días.</div>' +
      '</div>';

    html += '</div>';

    // Si activó simulación en etapa crítica, renderiza tarjetas + heatmap en critStage
    if (asState.simCrit) {
      var simRisks = calcDiseaseRisks(histDays, critStage, cultivo);
      var simForecast = calcForecastRisks(summaries, critStage, cultivo);
      html += '<div class="as-sec-ttl">🔮 Simulación climática preventiva — ' + escAS(cultLabel) + ' en etapa ' + critStage + '</div>';
      html += htmlDiseaseGridAS(simRisks, mojMult(dsr), monitoreoMap);
      html += htmlHeatmapAS(simForecast, '📅 Pronóstico 7 días simulado en ' + critStage);
    } else {
      var refForecast = calcForecastRisks(summaries, critStage, cultivo);
      html += htmlHeatmapAS(refForecast, '📅 Pronóstico climático sanitario — próximos 7 días (referencia etapa ' + critStage + ')');
    }

    html += htmlRadarFRAC();
    setContent(html);
  }

  // ── RENDER MODO CULTIVO ACTIVO (POST-SIEMBRA) ─────────
  function renderMain(stageInfo, wSummary, risks, dsr, forecast, cultivo) {
    var stage = stageInfo.stage, icon = (PHENOLOGY[cultivo] && PHENOLOGY[cultivo].icon) || '🌱';
    var multVal = mojMult(dsr);
    var countHigh = risks.filter(function (d) { return d.riskClass === 'high'; }).length;
    var countMed = risks.filter(function (d) { return d.riskClass === 'med'; }).length;
    var countLow = risks.filter(function (d) { return d.riskClass === 'low' || d.riskClass === 'none'; }).length;
    var monitoreoMap = leerMonitoreoSanidad();

    var html = htmlWeatherStripAS(wSummary, dsr);

    html +=
      '<div class="as-top-grid">' +
        '<div class="as-feno-card">' +
          '<div class="as-feno-ico">' + icon + '</div>' +
          '<div class="as-feno-info">' +
            '<div class="as-feno-k">' + escAS(labelCultivoAM(cultivo).toUpperCase()) + ' · ETAPA ACTUAL</div>' +
            '<div class="as-feno-st">' + escAS(stage.code + ' — ' + stage.name) + '</div>' +
            '<div class="as-feno-gdd">' + stageInfo.cumGDD + ' GDD acumulados (base ' + ((PHENOLOGY[cultivo] && PHENOLOGY[cultivo].base) || 10) + ' °C) · ' + stageInfo.pct + '% ciclo</div>' +
            '<div class="as-bar"><div class="as-bar-fill is-ok" style="width:' + stageInfo.pct + '%"></div></div>' +
          '</div>' +
        '</div>' +
        '<div class="as-sum-grid">' +
          '<div class="as-sum-kpi is-high"><strong>' + countHigh + '</strong><span>Riesgo Alto</span></div>' +
          '<div class="as-sum-kpi is-med"><strong>' + countMed + '</strong><span>Riesgo Medio</span></div>' +
          '<div class="as-sum-kpi is-ok"><strong>' + countLow + '</strong><span>Sin Riesgo</span></div>' +
        '</div>' +
      '</div>';

    html += '<div class="as-sec-ttl">🍄 Evaluación Fitopatológica (últimos 7 días) + Umbral de Campo</div>';
    html += htmlDiseaseGridAS(risks, multVal, monitoreoMap);
    html += htmlHeatmapAS(forecast, '📅 Pronóstico sanitario — próximos 7 días (' + stage.code + ')');
    html += htmlRadarFRAC();

    setContent(html);
  }

  // ── ANALIZAR ──────────────────────────────────────────
  function analizar() {
    if (typeof window.asPrepararAutoLote === 'function') window.asPrepararAutoLote();
    var lat = parseFloat((asEl('lat') || {}).value);
    var lon = parseFloat((asEl('lon') || {}).value);
    var cultivo = normCultivoAM((asEl('cultivo') || {}).value || 'soja');
    if (!DISEASES[cultivo]) cultivo = 'soja';
    var siembra = (asEl('siembra') || {}).value;

    if (isNaN(lat) || isNaN(lon)) { showError('Seleccioná un lote con coordenadas válidas en el Dashboard.'); return; }
    if (!siembra) {
      var formCard = document.getElementById('as-input-card');
      if (formCard) formCard.style.display = 'flex';
      showError('Ingresá la fecha de siembra del cultivo.');
      return;
    }

    var loteInicial = loteActivoAM();
    var targetLoteId = loteInicial && loteInicial.id != null ? String(loteInicial.id) : null;
    var esPreSiembra = siembra > todayStr();
    var btn = asEl('btn-analizar');
    if (btn) btn.disabled = true;
    showLoading(esPreSiembra ? 'Evaluando mojadura, damping-off e inóculo pre-siembra...' : 'Consultando clima real, mojadura foliar y riesgo sanitario...');

    var archiveEnd = daysAgo(15);
    var needArchive = !esPreSiembra && siembra < archiveEnd;
    var archiveP = needArchive ? fetchArchive(lat, lon, siembra, archiveEnd) : Promise.resolve(null);

    Promise.all([archiveP, fetchForecast(lat, lon)])
      .then(function (res) {
        var archiveData = res[0], forecastData = res[1];
        var loteActualNow = loteActivoAM();
        var sigueMismoLote = !targetLoteId || (loteActualNow && String(loteActualNow.id) === targetLoteId);
        var loteTarget = targetLoteId
          ? (typeof window.amGetLotePorId === 'function' ? window.amGetLotePorId(targetLoteId) : loteInicial)
          : loteActualNow;

        var summaries = buildDailySummaries(forecastData);
        var histDays = summaries.filter(function (d) { return !d.isForecast; });
        var last7 = histDays.slice(-7);
        var wSummary = {
          tmean: last7.reduce(function (a, d) { return a + d.tmean; }, 0) / (last7.length || 1),
          tmax: last7.length ? Math.max.apply(null, last7.map(function (d) { return d.tmax; })) : 25,
          hrMean: last7.reduce(function (a, d) { return a + d.hrMean; }, 0) / (last7.length || 1),
          precip: last7.reduce(function (a, d) { return a + d.precip; }, 0)
        };
        var dsr = daysSinceRain(histDays, 1.0);

        if (esPreSiembra) {
          if (sigueMismoLote) {
            renderPreSiembraAS({
              wSummary: wSummary, dsr: dsr, cultivo: cultivo, siembra: siembra,
              summaries: summaries, histDays: histDays, lote: loteTarget
            });
          }
          return;
        }

        var cumGDD = calcCumGDD(archiveData, summaries, siembra, cultivo);
        var stageResult = getStage(cumGDD, cultivo);
        stageResult.cumGDD = cumGDD;
        var risks = calcDiseaseRisks(histDays, stageResult.stage.code, cultivo);
        var forecast = calcForecastRisks(summaries, stageResult.stage.code, cultivo);

        try {
          var loteAs = loteTarget;
          if (loteAs) {
            loteAs.data = loteAs.data || {};
            loteAs.data.calcKeys = loteAs.data.calcKeys || {};
            var activasAs = risks.filter(function (d) { return (d.riskClass === 'high' || d.riskClass === 'med') && d.inSeason && d.inVuln; });
            loteAs.data.riesgoSanitario = {
              ts: new Date().toISOString(),
              cultivo: cultivo,
              etapa: stageResult.stage.code,
              altas: activasAs.filter(function (d) { return d.riskClass === 'high'; }).map(function (d) { return { id: d.id, name: d.name, score: d.score }; }),
              medias: activasAs.filter(function (d) { return d.riskClass === 'med'; }).map(function (d) { return { id: d.id, name: d.name, score: d.score }; })
            };
            var prevAl = [];
            try { prevAl = JSON.parse(loteAs.data.calcKeys.am_alertas_activas || '[]'); } catch (_) { prevAl = []; }
            if (!Array.isArray(prevAl)) prevAl = [];
            var sinAs = prevAl.filter(function (a) { return a && a.origen !== 'alerta-sanitaria'; });
            activasAs.forEach(function (d) {
              sinAs.push({
                id: 'enf_' + d.id, origen: 'alerta-sanitaria', categoria: 'sanidad',
                nivel: d.riskClass === 'high' ? 'CRITICO' : 'ATENCION',
                titulo: 'Sanidad: ' + d.name, detalle: d.reason, accion: d.rec, modulo: 'alerta-sanitaria'
              });
            });
            loteAs.data.calcKeys.am_alertas_activas = JSON.stringify(sinAs);
            loteAs.data.calcKeys.am_alertas_ts = new Date().toISOString();
            if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
          }
        } catch (_) {}

        if (!sigueMismoLote) return;
        renderMain(stageResult, wSummary, risks, dsr, forecast, cultivo);
      })
      .catch(function (err) {
        showError('Error al consultar datos climáticos: ' + (err && err.message ? err.message : 'reintentá en unos segundos'));
      })
      .finally(function () {
        if (btn) btn.disabled = false;
      });
  }

  // ── INIT (llamado desde nav.js al activar el módulo) ──
  window.asInit = function () {
    var coord = (document.getElementById('s-coord') || {}).value || '';
    if (coord) {
      var parts = coord.split(',').map(function (p) { return parseFloat(p.trim()); });
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        var latEl = asEl('lat'), lonEl = asEl('lon');
        if (latEl) latEl.value = parts[0].toFixed(4);
        if (lonEl) lonEl.value = parts[1].toFixed(4);
      }
    }
    var cultEl = asEl('cultivo');
    if (cultEl) {
      var cultMotor = (document.getElementById('s-cultivo') || {}).value || '';
      var mapped = normCultivoAM(cultMotor);
      if (DISEASES[mapped]) cultEl.value = mapped;
    }
    var fechaEl = asEl('siembra');
    if (fechaEl) {
      var fMotor = (document.getElementById('s-fecha') || {}).value || '';
      if (fMotor) fechaEl.value = fMotor;
    }
    if (typeof window.asPrepararAutoLote === 'function') window.asPrepararAutoLote();
  };

  window.asAnalizar = analizar;
  window.asUtils = {
    calcDiseaseRisks: calcDiseaseRisks,
    stageInVuln: stageInVuln,
    DISEASES: DISEASES,
    PHENOLOGY: PHENOLOGY
  };
})();
