(function() {
/**
 * fenologia.js — AGROMOTOR v2.0
 *
 * Calcula el calendario fenológico del cultivo y los coeficientes Kc (FAO-56)
 * para cada etapa de desarrollo.
 *
 * ┌─────────────────────────────────────────────────────────┐
 * │  MODO PLANIFICACIÓN  → NASA POWER (histórico climático) │
 * │                         + ajuste ENSO de precipitación  │
 * │  MODO SEGUIMIENTO    → OpenMeteo ERA5 / forecast         │
 * └─────────────────────────────────────────────────────────┘
 *
 * Cultivos soportados: "soja", "maiz", "trigo", "girasol", "sorgo"
 *
 * Metodología:
 *   - Acumulación de GDD (Growing Degree Days) día a día desde siembra
 *   - Hitos fenológicos definidos por umbral de GDD × cultivo
 *   - Kc interpolado linealmente entre etapas (FAO-56, Tabla 12)
 *   - Temperatura base y techo por cultivo
 *   - Ajuste ENSO de precipitación solo en modo Planificación
 *
 * Uso típico:
 *   const cal = await calcularFenologia({
 *     cultivo: "soja",
 *     fechaSiembra: "2024-11-01",
 *     lat: -33.0, lon: -61.0,
 *     duracionDias: 140           // opcional; si no, hasta madurez GDD
 *   });
 *   // cal.etapas → array de etapas con { nombre, fechaInicio, Kc, gdd }
 *   // cal.kcPorDia → Float64Array, un Kc por día desde siembra
 *   // cal.lluviaPorDia → Float64Array ajustada ENSO (planificación)
 */

// ─────────────────────────────────────────────────────────────────────────────
// DEPENDENCIAS (si están en el bundle, se usan; si no, se obtienen de window)
// ─────────────────────────────────────────────────────────────────────────────

function _getModoSwitch() {
  if (typeof require !== "undefined") {
    try { return require("./modo-switch.js"); } catch (_) {}
  }
  if (typeof window !== "undefined" && window.ModoSwitch) return window.ModoSwitch;
  return { esPlanificacion: () => true, esSeguimiento: () => false };
}

function _getEnso() {
  if (typeof require !== "undefined") {
    try { return require("./enso.js"); } catch (_) {}
  }
  if (typeof window !== "undefined" && window.ENSO) return window.ENSO;
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTES
// ─────────────────────────────────────────────────────────────────────────────

const NASA_POWER_BASE = "https://power.larc.nasa.gov/api/temporal/daily/point";
const OPENMETEO_FORECAST_BASE = "https://api.open-meteo.com/v1/forecast";
const OPENMETEO_ARCHIVE_BASE  = "https://archive-api.open-meteo.com/v1/era5";

/** Días hacia atrás desde hoy para considerar "histórico" en OpenMeteo */
const OPENMETEO_ARCHIVE_LAG_DIAS = 7;

// ─────────────────────────────────────────────────────────────────────────────
// DEFINICIÓN DE CULTIVOS
// ─────────────────────────────────────────────────────────────────────────────
//
// Cada cultivo define:
//   tBase    : temperatura base GDD (°C)
//   tCeiling : temperatura techo GDD (°C) — limita el efecto de calor excesivo
//   etapas   : array de hitos fenológicos ordenados por GDD acumulado
//              { id, nombre, gdd, kcIni, kcFin, esCritica }
//              - kcIni: Kc al inicio de la etapa
//              - kcFin: Kc al final de la etapa (interpola lineal)
//              - esCritica: true si el estrés hídrico aquí es especialmente dañino
//
// Fuentes: FAO-56 (Allen et al., 1998), INTA Marcos Juárez, CIMMYT
// ─────────────────────────────────────────────────────────────────────────────

const CULTIVOS = {

  // ── SOJA ──────────────────────────────────────────────────────────────────
  // GDD base 10°C, techo 30°C (FAO-56 tabla 12 + bibliografía INTA)
  soja: {
    tBase:    10,
    tCeiling: 30,
    etapas: [
      { id: "siembra",    nombre: "Siembra",               gdd:    0, kcIni: 0.20, kcFin: 0.20, esCritica: false },
      { id: "vE",         nombre: "Emergencia (VE)",        gdd:   80, kcIni: 0.30, kcFin: 0.40, esCritica: false },
      { id: "v1v4",       nombre: "Vegetativo V1-V4",       gdd:  200, kcIni: 0.40, kcFin: 0.75, esCritica: false },
      { id: "v5R1",       nombre: "Vegetativo V5-R1",       gdd:  550, kcIni: 0.75, kcFin: 1.05, esCritica: false },
      { id: "r1",         nombre: "Floración R1",           gdd:  750, kcIni: 1.05, kcFin: 1.15, esCritica: true  },
      { id: "r3r4",       nombre: "Formación vainas R3-R4", gdd:  950, kcIni: 1.15, kcFin: 1.15, esCritica: true  },
      { id: "r5",         nombre: "Llenado de granos R5",   gdd: 1200, kcIni: 1.15, kcFin: 0.95, esCritica: true  },
      { id: "r6",         nombre: "Madurez fisiológica R6", gdd: 1450, kcIni: 0.95, kcFin: 0.70, esCritica: false },
      { id: "r7r8",       nombre: "Madurez cosecha R7-R8",  gdd: 1650, kcIni: 0.70, kcFin: 0.25, esCritica: false },
      { id: "madurez",    nombre: "Cosecha",                gdd: 1800, kcIni: 0.25, kcFin: 0.25, esCritica: false },
    ],
  },

  // ── MAÍZ ──────────────────────────────────────────────────────────────────
  // GDD base 10°C, techo 30°C
  maiz: {
    tBase:    10,
    tCeiling: 30,
    etapas: [
      { id: "siembra",    nombre: "Siembra",               gdd:    0, kcIni: 0.20, kcFin: 0.20, esCritica: false },
      { id: "vE",         nombre: "Emergencia (VE)",        gdd:   80, kcIni: 0.30, kcFin: 0.40, esCritica: false },
      { id: "v1v5",       nombre: "Vegetativo V1-V5",       gdd:  200, kcIni: 0.40, kcFin: 0.80, esCritica: false },
      { id: "v6v10",      nombre: "Vegetativo V6-V10",      gdd:  450, kcIni: 0.80, kcFin: 1.05, esCritica: false },
      { id: "vt",         nombre: "Floración (VT)",         gdd:  800, kcIni: 1.05, kcFin: 1.20, esCritica: true  },
      { id: "r1",         nombre: "Silking (R1)",           gdd:  900, kcIni: 1.20, kcFin: 1.20, esCritica: true  },
      { id: "r2r3",       nombre: "Grano lechoso (R2-R3)",  gdd: 1100, kcIni: 1.20, kcFin: 1.10, esCritica: true  },
      { id: "r4r5",       nombre: "Grano pastoso (R4-R5)",  gdd: 1350, kcIni: 1.10, kcFin: 0.70, esCritica: false },
      { id: "r6",         nombre: "Madurez fisiológica",    gdd: 1600, kcIni: 0.70, kcFin: 0.40, esCritica: false },
      { id: "madurez",    nombre: "Cosecha",                gdd: 1750, kcIni: 0.40, kcFin: 0.40, esCritica: false },
    ],
  },

  // ── TRIGO ─────────────────────────────────────────────────────────────────
  // GDD base 0°C (vernalización), techo 26°C
  trigo: {
    tBase:    0,
    tCeiling: 26,
    etapas: [
      { id: "siembra",    nombre: "Siembra",               gdd:    0, kcIni: 0.20, kcFin: 0.20, esCritica: false },
      { id: "emergencia", nombre: "Emergencia",             gdd:   80, kcIni: 0.30, kcFin: 0.40, esCritica: false },
      { id: "macollaje",  nombre: "Macollaje",              gdd:  300, kcIni: 0.40, kcFin: 0.70, esCritica: false },
      { id: "encanazon",  nombre: "Encañazón",              gdd:  600, kcIni: 0.70, kcFin: 1.05, esCritica: false },
      { id: "espigazon",  nombre: "Espigazón",              gdd:  900, kcIni: 1.05, kcFin: 1.15, esCritica: true  },
      { id: "antesis",    nombre: "Antesis (floración)",    gdd: 1000, kcIni: 1.15, kcFin: 1.15, esCritica: true  },
      { id: "llenado",    nombre: "Llenado de granos",      gdd: 1200, kcIni: 1.15, kcFin: 0.75, esCritica: true  },
      { id: "madGrano",   nombre: "Madurez de cosecha",     gdd: 1500, kcIni: 0.75, kcFin: 0.30, esCritica: false },
      { id: "madurez",    nombre: "Cosecha",                gdd: 1650, kcIni: 0.30, kcFin: 0.30, esCritica: false },
    ],
  },

  // ── CEBADA ────────────────────────────────────────────────────────────────
  // GDD base 0°C, techo 26°C (ciclo ~1500 GDD, FAO-56 / INTA Bordenave)
  cebada: {
    tBase:    0,
    tCeiling: 26,
    etapas: [
      { id: "siembra",    nombre: "Siembra",               gdd:    0, kcIni: 0.20, kcFin: 0.20, esCritica: false },
      { id: "emergencia", nombre: "Emergencia",             gdd:   75, kcIni: 0.30, kcFin: 0.40, esCritica: false },
      { id: "macollaje",  nombre: "Macollaje",              gdd:  280, kcIni: 0.40, kcFin: 0.72, esCritica: false },
      { id: "encanazon",  nombre: "Encañazón",              gdd:  540, kcIni: 0.72, kcFin: 1.05, esCritica: false },
      { id: "espigazon",  nombre: "Espigazón",              gdd:  820, kcIni: 1.05, kcFin: 1.15, esCritica: true  },
      { id: "antesis",    nombre: "Antesis",                gdd:  920, kcIni: 1.15, kcFin: 1.15, esCritica: true  },
      { id: "llenado",    nombre: "Llenado de granos",      gdd: 1120, kcIni: 1.15, kcFin: 0.72, esCritica: true  },
      { id: "madGrano",   nombre: "Madurez de cosecha",     gdd: 1380, kcIni: 0.72, kcFin: 0.30, esCritica: false },
      { id: "madurez",    nombre: "Cosecha",                gdd: 1500, kcIni: 0.30, kcFin: 0.30, esCritica: false },
    ],
  },

  // ── GIRASOL ───────────────────────────────────────────────────────────────
  // GDD base 6°C, techo 30°C
  girasol: {
    tBase:    6,
    tCeiling: 30,
    etapas: [
      { id: "siembra",    nombre: "Siembra",               gdd:    0, kcIni: 0.20, kcFin: 0.20, esCritica: false },
      { id: "emergencia", nombre: "Emergencia (V0)",        gdd:   60, kcIni: 0.30, kcFin: 0.40, esCritica: false },
      { id: "v1v4",       nombre: "Vegetativo V1-V4",       gdd:  200, kcIni: 0.40, kcFin: 0.70, esCritica: false },
      { id: "boton",      nombre: "Botón floral (R1)",      gdd:  500, kcIni: 0.70, kcFin: 1.05, esCritica: false },
      { id: "floracion",  nombre: "Floración (R5-R6)",      gdd:  700, kcIni: 1.05, kcFin: 1.15, esCritica: true  },
      { id: "llenado",    nombre: "Llenado de granos (R7)", gdd:  900, kcIni: 1.15, kcFin: 0.85, esCritica: true  },
      { id: "madFisio",   nombre: "Madurez fisiológica (R9)",gdd:1150, kcIni: 0.85, kcFin: 0.50, esCritica: false },
      { id: "madurez",    nombre: "Cosecha",                gdd: 1300, kcIni: 0.50, kcFin: 0.50, esCritica: false },
    ],
  },

  // SORGO GRANIFERO
  // GDD base 10 C, techo 34 C. Umbrales orientativos para sorgo granifero
  // templado-calido; se integran al tablero para evitar cortes de flujo en gruesa.
  sorgo: {
    tBase:    10,
    tCeiling: 34,
    etapas: [
      { id: "siembra",    nombre: "Siembra",                  gdd:    0, kcIni: 0.20, kcFin: 0.20, esCritica: false },
      { id: "emergencia", nombre: "Emergencia",                gdd:   70, kcIni: 0.30, kcFin: 0.40, esCritica: false },
      { id: "v3v5",       nombre: "Vegetativo V3-V5",          gdd:  220, kcIni: 0.40, kcFin: 0.75, esCritica: false },
      { id: "v6v10",      nombre: "Vegetativo V6-V10",         gdd:  480, kcIni: 0.75, kcFin: 1.05, esCritica: false },
      { id: "embuchado",  nombre: "Embuchado",                 gdd:  700, kcIni: 1.05, kcFin: 1.10, esCritica: true  },
      { id: "floracion",  nombre: "Floracion",                 gdd:  850, kcIni: 1.10, kcFin: 1.10, esCritica: true  },
      { id: "grano",      nombre: "Llenado de grano",          gdd: 1100, kcIni: 1.10, kcFin: 0.85, esCritica: true  },
      { id: "madFisio",   nombre: "Madurez fisiologica",       gdd: 1350, kcIni: 0.85, kcFin: 0.50, esCritica: false },
      { id: "madurez",    nombre: "Cosecha",                   gdd: 1500, kcIni: 0.50, kcFin: 0.40, esCritica: false },
    ],
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// UTILIDADES DE FECHA
// ─────────────────────────────────────────────────────────────────────────────

function _parseDate(s) {
  // Acepta "YYYY-MM-DD" o Date
  if (s instanceof Date) return new Date(s);
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function _formatNASA(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function _formatISO(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function _addDays(date, n) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

function _addYears(date, n) {
  const d = new Date(date);
  d.setUTCFullYear(d.getUTCFullYear() + n);
  return d;
}

function _dayOfYear(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 0));
  return Math.floor((date - start) / 86400000);
}

// ─────────────────────────────────────────────────────────────────────────────
// CÁLCULO DE GDD DIARIO
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GDD para un día usando el método de media-simple con techo.
 * @param {number} tmax
 * @param {number} tmin
 * @param {number} tBase
 * @param {number} tCeiling
 * @returns {number}
 */
function calcularGDD(tmax, tmin, tBase, tCeiling) {
  const tmaxAjust = Math.min(tmax, tCeiling);
  const tminAjust = Math.min(tmin, tCeiling);
  const tmean = (tmaxAjust + tminAjust) / 2;
  return Math.max(0, tmean - tBase);
}

// ─────────────────────────────────────────────────────────────────────────────
// INTERPOLACIÓN DE Kc
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Kc interpolado linealmente según GDD acumulado y la definición de etapas.
 * @param {number}   gddAcum   GDD acumulado hasta este día
 * @param {Object[]} etapas    Array de etapas del cultivo
 * @returns {number}           Kc interpolado
 */
function kcParaGDD(gddAcum, etapas) {
  // Antes de la primera etapa
  if (gddAcum <= etapas[0].gdd) return etapas[0].kcIni;

  for (let i = 1; i < etapas.length; i++) {
    const prev = etapas[i - 1];
    const curr = etapas[i];
    if (gddAcum <= curr.gdd) {
      const ratio = (gddAcum - prev.gdd) / (curr.gdd - prev.gdd);
      return prev.kcFin + ratio * (curr.kcIni - prev.kcFin);
    }
  }
  // Después de la última etapa
  return etapas[etapas.length - 1].kcFin;
}

/**
 * ID de etapa correspondiente al GDD acumulado.
 * @param {number}   gddAcum
 * @param {Object[]} etapas
 * @returns {string}
 */
function etapaParaGDD(gddAcum, etapas) {
  for (let i = etapas.length - 1; i >= 0; i--) {
    if (gddAcum >= etapas[i].gdd) return etapas[i].id;
  }
  return etapas[0].id;
}

// ─────────────────────────────────────────────────────────────────────────────
// FUENTES DE DATOS — PLANIFICACIÓN (NASA POWER)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Descarga temperatura y precipitación histórica de NASA POWER.
 * @param {number} lat
 * @param {number} lon
 * @param {Date}   fechaInicio
 * @param {Date}   fechaFin
 * @returns {Promise<{ fecha:string, tmax:number, tmin:number, precip:number }[]>}
 */
async function fetchNASAPower(lat, lon, fechaInicio, fechaFin) {
  const params = new URLSearchParams({
    parameters:  "T2M_MAX,T2M_MIN,PRECTOTCORR",
    community:   "AG",
    longitude:   String(lon),
    latitude:    String(lat),
    start:       _formatNASA(fechaInicio),
    end:         _formatNASA(fechaFin),
    format:      "JSON",
  });

  const url = `${NASA_POWER_BASE}?${params}`;
  const resp = await fetch(url, { signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });

  if (!resp.ok) {
    throw new Error(`NASA POWER HTTP ${resp.status}: ${resp.statusText}`);
  }

  const json = await resp.json();
  const tmaxRaw  = json.properties?.parameter?.T2M_MAX  ?? {};
  const tminRaw  = json.properties?.parameter?.T2M_MIN  ?? {};
  const precipRaw = json.properties?.parameter?.PRECTOTCORR ?? {};

  const dias = Object.keys(tmaxRaw).filter(k => k !== "20150101" && tmaxRaw[k] !== -999);
  return dias.map(k => ({
    fecha: `${k.slice(0,4)}-${k.slice(4,6)}-${k.slice(6,8)}`,
    tmax:  tmaxRaw[k]  === -999 ? 25 : tmaxRaw[k],
    tmin:  tminRaw[k]  === -999 ? 15 : tminRaw[k],
    precip: precipRaw[k] === -999 ?  0 : precipRaw[k],
  })).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// ─────────────────────────────────────────────────────────────────────────────
// FUENTES DE DATOS — SEGUIMIENTO (OpenMeteo)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Descarga temperatura y precipitación de OpenMeteo.
 * Usa ERA5 para fechas pasadas y forecast para fechas futuras.
 *
 * @param {number} lat
 * @param {number} lon
 * @param {Date}   fechaInicio
 * @param {Date}   fechaFin
 * @returns {Promise<{ fecha:string, tmax:number, tmin:number, precip:number }[]>}
 */
async function fetchOpenMeteo(lat, lon, fechaInicio, fechaFin) {
  const hoy       = new Date();
  const limiteArch = _addDays(hoy, -OPENMETEO_ARCHIVE_LAG_DIAS);
  const limiteForecast = _addDays(hoy, 16);

  const resultados = [];

  // Segmento histórico (ERA5)
  if (fechaInicio < limiteArch) {
    const finArch = fechaFin < limiteArch ? fechaFin : limiteArch;
    const datos = await _fetchOpenMeteoSegmento(
      OPENMETEO_ARCHIVE_BASE, lat, lon, fechaInicio, finArch
    );
    resultados.push(...datos);
  }

  // Segmento reciente / futuro (forecast)
  if (fechaFin >= limiteArch) {
    const iniForec = fechaInicio > limiteArch ? fechaInicio : limiteArch;
    const finForec = fechaFin > limiteForecast ? limiteForecast : fechaFin;
    if (iniForec > finForec) return resultados.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const datos = await _fetchOpenMeteoSegmento(
      OPENMETEO_FORECAST_BASE, lat, lon, iniForec, finForec
    );
    // Evitar duplicados por solapamiento
    const existentes = new Set(resultados.map(r => r.fecha));
    resultados.push(...datos.filter(r => !existentes.has(r.fecha)));
  }

  return resultados.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

async function _fetchOpenMeteoSegmento(baseUrl, lat, lon, fechaIni, fechaFin) {
  const paramsObj = {
    latitude:    String(lat),
    longitude:   String(lon),
    daily:       "temperature_2m_max,temperature_2m_min,precipitation_sum",
    timezone:    "America/Argentina/Buenos_Aires"
  };

  if (baseUrl === OPENMETEO_FORECAST_BASE) {
    const hoy = new Date();
    const pastDays = Math.max(0, Math.min(7, Math.ceil((hoy - fechaIni) / 86400000)));
    const futureDays = Math.max(1, Math.min(16, Math.ceil((fechaFin - hoy) / 86400000) + 1));
    if (pastDays > 0) paramsObj.past_days = String(pastDays);
    paramsObj.forecast_days = String(futureDays);
  } else {
    paramsObj.start_date = _formatISO(fechaIni);
    paramsObj.end_date = _formatISO(fechaFin);
  }

  const params = new URLSearchParams(paramsObj);

  const url = `${baseUrl}?${params}`;
  const endpoint = baseUrl === OPENMETEO_FORECAST_BASE ? "forecast"
    : baseUrl === OPENMETEO_ARCHIVE_BASE ? "era5" : "archive";
  const json = await window.amOpenMeteo.fetchJson(url, {
    endpoint,
    signal: AbortSignal.timeout(20000)
  });
  const dates  = json.daily?.time ?? [];
  const tmaxArr = json.daily?.temperature_2m_max ?? [];
  const tminArr = json.daily?.temperature_2m_min ?? [];
  const pArr    = json.daily?.precipitation_sum  ?? [];

  return dates.map((fecha, i) => ({
    fecha,
    tmax:  tmaxArr[i] ?? 25,
    tmin:  tminArr[i] ?? 15,
    precip: pArr[i]    ??  0,
  })).filter(d => d.fecha >= _formatISO(fechaIni) && d.fecha <= _formatISO(fechaFin));
}

// ─────────────────────────────────────────────────────────────────────────────
// FUNCIÓN PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Calcula el calendario fenológico completo para un cultivo.
 *
 * @param {Object}  opts
 * @param {string}  opts.cultivo         "soja"|"maiz"|"trigo"|"girasol"|"sorgo"
 * @param {string}  opts.fechaSiembra    "YYYY-MM-DD"
 * @param {number}  opts.lat             Latitud decimal (negativo = Sur)
 * @param {number}  opts.lon             Longitud decimal
 * @param {number}  [opts.duracionDias]  Máx días a calcular (default: hasta madurez GDD)
 * @param {string}  [opts.modo]          "planificacion"|"seguimiento" (default: getModo())
 * @param {string}  [opts.faseENSO]      Forzar fase ENSO ("niño"|"niña"|"neutro")
 * @param {boolean} [opts.verbose]       Si true, incluye dailyLog en resultado
 *
 * @returns {Promise<CalendarioFenologico>}
 *
 * @typedef {Object} CalendarioFenologico
 * @property {string}   cultivo
 * @property {string}   fechaSiembra
 * @property {string}   modo          "planificacion"|"seguimiento"
 * @property {string}   faseENSO      Fase ENSO aplicada
 * @property {number}   factorENSO    Factor de ajuste precipitación (p.ej. 1.18)
 * @property {number}   gddTotal      GDD acumulado hasta el último día calculado
 * @property {number}   dias          Cantidad de días calculados
 * @property {string}   fechaFin      Fecha del último día calculado (ISO)
 * @property {EtapaSummary[]} etapas  Resumen de etapas alcanzadas
 * @property {number[]} kcPorDia      Kc por día (índice 0 = día de siembra)
 * @property {number[]} gddPorDia     GDD diario (no acumulado)
 * @property {number[]} gddAcumPorDia GDD acumulado por día
 * @property {number[]} lluviaPorDia  Precipitación diaria (mm), ajustada ENSO si planif.
 * @property {number[]} tmaxPorDia    Tmax diaria (°C)
 * @property {number[]} tminPorDia    Tmin diaria (°C)
 * @property {string[]} fechasPorDia  Fechas ISO de cada día
 * @property {string[]} etapaPorDia   ID de etapa para cada día
 * @property {boolean}  llegaMadurez  true si alcanzó el GDD de cosecha
 * @property {string}   [advertencia] Advertencias (ENSO fallback, datos incompletos, etc.)
 * @property {Object}   [fuentes]     { clima: "nasa_power"|"openmeteo", enso: "noaa_cpc"|"cache"|"fallback" }
 *
 * @typedef {Object} EtapaSummary
 * @property {string}  id
 * @property {string}  nombre
 * @property {string}  fechaInicio
 * @property {number}  gddAlcanzado
 * @property {number}  diasDesideSiembra
 * @property {number}  kcMedio
 * @property {boolean} esCritica
 */
async function calcularFenologia(opts) {
  const {
    cultivo,
    fechaSiembra,
    lat,
    lon,
    duracionDias,
    verbose = false,
  } = opts;

  // ── Validar cultivo ──────────────────────────────────────────────────────
  const defCultivo = CULTIVOS[cultivo];
  if (!defCultivo) {
    throw new Error(
      `Cultivo desconocido: "${cultivo}". Usar: ${Object.keys(CULTIVOS).join(", ")}`
    );
  }

  // ── Modo activo ──────────────────────────────────────────────────────────
  const MS   = _getModoSwitch();
  const modo = opts.modo ?? (MS.esPlanificacion() ? "planificacion" : "seguimiento");
  const esPlan = modo === "planificacion";

  // ── Factor de ciclo según GM / cultivar elegido ──────────────────────────
  const factorCiclo = (typeof opts.factorCiclo === "number" && isFinite(opts.factorCiclo) && opts.factorCiclo >= 0.8 && opts.factorCiclo <= 1.25)
    ? opts.factorCiclo : 1.0;
  const etapasAjustadas = factorCiclo === 1.0
    ? defCultivo.etapas
    : defCultivo.etapas.map(e => Object.assign({}, e, { gdd: Math.round(e.gdd * factorCiclo) }));

  // ── Determinar rango de fechas ───────────────────────────────────────────
  const siembra = _parseDate(fechaSiembra);
  const gddMaxCultivo = etapasAjustadas[etapasAjustadas.length - 1].gdd;
  const diasEst = duracionDias ?? Math.ceil(gddMaxCultivo / 11) + 15;
  const fechaFin = _addDays(siembra, diasEst - 1);

  // ── Obtener datos climáticos con cascada resiliente (nunca error 503 fatal) ─
  let diasClima = [];
  let fuenteClima = "openmeteo_era5";
  let advertencias = [];

  if (esPlan) {
    const resPlanClima = await _obtenerClimaHistoricoPlanificacion(lat, lon, siembra, fechaFin);
    diasClima = resPlanClima.dias;
    fuenteClima = resPlanClima.fuente;
    if (resPlanClima.advertencia) advertencias.push(resPlanClima.advertencia);
  } else {
    try {
      diasClima = await fetchOpenMeteo(lat, lon, siembra, fechaFin);
      fuenteClima = "openmeteo";
    } catch (e) {
      diasClima = _generarClimatologiaArgentina(lat, lon, siembra, fechaFin);
      fuenteClima = "climatologia_ar";
      advertencias.push("Clima satelital temporalmente no disponible (" + (e.message || "error") + "); usando climatología regional calibrada.");
    }
  }

  if (!diasClima || diasClima.length === 0) {
    diasClima = _generarClimatologiaArgentina(lat, lon, siembra, fechaFin);
    fuenteClima = "climatologia_ar";
    advertencias.push("Usando climatología regional Argentina calibrada por latitud.");
  }

  // ── ENSO v2 (prioriza amEnsoGetOutlookCampania sincronizado con Planificación) ─
  let faseENSO   = opts.faseENSO ?? "neutro";
  let factorENSO = 1.0;
  let fuenteENSO = "manual";
  let probENSO   = null;

  if (esPlan && !opts.faseENSO) {
    let ensoResuelto = false;
    try {
      if (typeof window !== "undefined" && typeof window.amEnsoGetOutlookCampania === "function") {
        const out = window.amEnsoGetOutlookCampania(cultivo, fechaSiembra);
        if (out && out.fase) {
          faseENSO = out.fase === "nino" ? "niño" : out.fase === "nina" ? "niña" : "neutro";
          const aj = { niño: 0.18, niña: -0.18, neutro: 0.0 };
          factorENSO = 1 + (aj[faseENSO] ?? 0);
          fuenteENSO = "NOAA/CPC ENSO v2";
          probENSO = out.probabilidad || null;
          ensoResuelto = true;
        }
      }
    } catch (_) {}
    if (!ensoResuelto) {
      const ENSO = _getEnso();
      if (ENSO && typeof ENSO.getFaseENSO === "function") {
        try {
          const mesObj = siembra.getUTCMonth() + 1;
          const anioObj = siembra.getUTCFullYear();
          const resultadoENSO = await ENSO.getFaseENSO(anioObj, mesObj);
          faseENSO   = resultadoENSO.fase;
          factorENSO = 1 + resultadoENSO.factorAjuste;
          fuenteENSO = resultadoENSO.fuente;
          if (resultadoENSO.advertencia) advertencias.push(resultadoENSO.advertencia);
        } catch (_) {
          faseENSO = "neutro"; factorENSO = 1.0; fuenteENSO = "fallback";
        }
      }
    }
  } else if (esPlan && opts.faseENSO) {
    const ajustes = { niño: 0.18, niña: -0.18, neutro: 0.0 };
    factorENSO = 1 + (ajustes[opts.faseENSO] ?? 0);
    fuenteENSO = "manual";
  }

  // ── Simulación día a día ─────────────────────────────────────────────────
  const fechasPorDia    = [];
  const tmaxPorDia      = [];
  const tminPorDia      = [];
  const lluviaPorDia    = [];
  const gddPorDia       = [];
  const gddAcumPorDia   = [];
  const kcPorDia        = [];
  const etapaPorDia     = [];

  let gddAcum = 0;
  let llegaMadurez = false;

  // Mapa por fecha para lookup O(1)
  const climaMap = Object.create(null);
  for (const d of diasClima) climaMap[d.fecha] = d;

  const { tBase, tCeiling } = defCultivo;
  const etapas = etapasAjustadas;
  const gddMadurez = etapas[etapas.length - 1].gdd;

  for (let i = 0; i < diasEst; i++) {
    const fechaDia = _addDays(siembra, i);
    const isoFecha = _formatISO(fechaDia);
    const cli = climaMap[isoFecha] ?? { tmax: 25, tmin: 15, precip: 0 };

    const gddDia  = calcularGDD(cli.tmax, cli.tmin, tBase, tCeiling);
    gddAcum      += gddDia;

    const kcDia   = kcParaGDD(gddAcum, etapas);
    const etapaDia = etapaParaGDD(gddAcum, etapas);

    // Ajuste ENSO de precipitación (solo planificación)
    const precipDia = esPlan
      ? Math.max(0, cli.precip * factorENSO)
      : cli.precip;

    fechasPorDia.push(isoFecha);
    tmaxPorDia.push(cli.tmax);
    tminPorDia.push(cli.tmin);
    lluviaPorDia.push(precipDia);
    gddPorDia.push(gddDia);
    gddAcumPorDia.push(gddAcum);
    kcPorDia.push(kcDia);
    etapaPorDia.push(etapaDia);

    if (gddAcum >= gddMadurez) {
      llegaMadurez = true;
      if (!duracionDias) break;  // Cortar si no se forzó duración
    }
  }

  // ── Construir resumen de etapas ──────────────────────────────────────────
  const etapasSummary = _construirResumenEtapas(
    etapas, gddAcumPorDia, kcPorDia, fechasPorDia, etapaPorDia
  );

  // ── Análisis de riesgo climático e hídrico en Período Crítico ────────────
  const et0Base = (cultivo === "trigo" || cultivo === "cebada") ? 3.2 : (cultivo === "girasol" ? 4.8 : 4.5);
  const critIds = new Set(etapas.filter(e => e.esCritica).map(e => e.id));
  let diasCalorCritico = 0, diasHeladaCritico = 0, lluviaTotalMm = 0, lluviaCriticoMm = 0, etcTotalMm = 0;
  let inicioCritico = null, finCritico = null;
  for (let i = 0; i < fechasPorDia.length; i++) {
    const ll = lluviaPorDia[i] || 0;
    const kc = kcPorDia[i] || 0.4;
    lluviaTotalMm += ll;
    etcTotalMm += et0Base * kc;
    if (critIds.has(etapaPorDia[i])) {
      if (!inicioCritico) inicioCritico = fechasPorDia[i];
      finCritico = fechasPorDia[i];
      lluviaCriticoMm += ll;
      if (tmaxPorDia[i] >= 35) diasCalorCritico++;
      if (tminPorDia[i] <= 2)  diasHeladaCritico++;
    }
  }
  const riesgoCritico = {
    inicioCritico,
    finCritico,
    diasCalor: diasCalorCritico,
    diasHelada: diasHeladaCritico,
    lluviaTotalMm: Math.round(lluviaTotalMm),
    lluviaCriticoMm: Math.round(lluviaCriticoMm),
    etcTotalMm: Math.round(etcTotalMm),
  };

  // ── Resultado final ──────────────────────────────────────────────────────
  const resultado = {
    cultivo,
    fechaSiembra:  _formatISO(siembra),
    modo,
    faseENSO,
    probENSO,
    factorENSO,
    factorCiclo,
    cultivarNombre: opts.cultivarNombre || "",
    cultivarGm:     opts.cultivarGm || "",
    gddTotal:      gddAcum,
    dias:          fechasPorDia.length,
    fechaFin:      fechasPorDia[fechasPorDia.length - 1] ?? _formatISO(siembra),
    etapas:        etapasSummary,
    riesgoCritico,
    kcPorDia,
    gddPorDia,
    gddAcumPorDia,
    lluviaPorDia,
    tmaxPorDia,
    tminPorDia,
    fechasPorDia,
    etapaPorDia,
    llegaMadurez,
    fuentes: { clima: fuenteClima, enso: fuenteENSO },
  };

  if (advertencias.length > 0) {
    resultado.advertencia = advertencias.join(" | ");
  }

  // Guardar en localStorage para que hidrico.js lo consuma
  _persistirResultado(resultado);

  return resultado;
}

// ─────────────────────────────────────────────────────────────────────────────
// OBTENER CLIMA HISTÓRICO NASA POWER (con manejo de año cruzado)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Obtiene datos de NASA POWER histórico.
 * Si el período incluye fechas futuras (NASA POWER tiene lag ~5 días), usa el mismo
 * período del año anterior como referencia climática histórica y re-etiqueta las fechas.
 * Si el período cruza un año calendario, realiza dos llamadas.
 * @private
 */
function _generarClimatologiaArgentina(lat, lon, fechaInicio, fechaFin) {
  // Curva térmica/pluvial diaria calibrada por latitud Argentina (INTA/SMN referencia)
  const absLat = Math.max(22, Math.min(42, Math.abs(Number(lat) || 33)));
  const tMediaAnual = 24.5 - (absLat - 22) * 0.62;       // ~24.5°C NOA -> ~17.7°C Pampa Norte -> ~14.5°C Sur BA
  const amplitudEst = 5.5 + (absLat - 22) * 0.16;        // Amplitud térmica verano/invierno
  const rangoDiurno = 11.5;
  // Lluvia anual estimada (este húmedo ~1150mm, oeste semiárido ~650mm)
  const lonVal = Number(lon) || -61;
  const lluviaAnual = Math.max(480, Math.min(1350, 1220 - Math.max(0, (-lonVal - 57) * 55)));
  const out = [];
  let cur = new Date(fechaInicio.getTime());
  let idx = 0;
  while (cur <= fechaFin && idx < 366) {
    const doy = _dayOfYear(cur);
    // Máximo térmico ~15 ene (doy 15), mínimo ~16 jul (doy 197)
    const fase = ((doy - 15) / 365) * 2 * Math.PI;
    const tMed = tMediaAnual + amplitudEst * Math.cos(fase);
    const tmax = +(tMed + rangoDiurno * 0.52).toFixed(1);
    const tmin = +(tMed - rangoDiurno * 0.48).toFixed(1);
    // Distribución estacional de lluvia (mayor en primavera/verano en región pampeana/NEA)
    const pesoEst = 0.65 + 0.35 * Math.cos(fase - 0.25);
    const llDia = +((lluviaAnual / 365) * pesoEst).toFixed(2);
    out.push({ fecha: _formatISO(cur), tmax, tmin, precip: llDia });
    cur = _addDays(cur, 1);
    idx++;
  }
  return out;
}

async function _obtenerClimaHistoricoNASA(lat, lon, fechaInicio, fechaFin) {
  const anioIni = fechaInicio.getUTCFullYear();
  const anioFin = fechaFin.getUTCFullYear();
  if (anioIni === anioFin) {
    return await fetchNASAPower(lat, lon, fechaInicio, fechaFin);
  }
  const finAnioUno = _parseDate(`${anioIni}-12-31`);
  const iniAnioDos = _parseDate(`${anioFin}-01-01`);
  const [parte1, parte2] = await Promise.all([
    fetchNASAPower(lat, lon, fechaInicio, finAnioUno),
    fetchNASAPower(lat, lon, iniAnioDos,  fechaFin),
  ]);
  return [...parte1, ...parte2];
}

async function _obtenerClimaHistoricoPlanificacion(lat, lon, fechaInicio, fechaFin) {
  const LAG_DIAS = 7;
  const limiteDisponible = _addDays(new Date(), -LAG_DIAS);

  // Retroceder años completos hasta que TODO el ciclo esté en el pasado real (corrige bug 2027 -> 2026 futuro!)
  let iniReq = new Date(fechaInicio.getTime());
  let finReq = new Date(fechaFin.getTime());
  let yearShift = 0;
  while (finReq > limiteDisponible && yearShift < 5) {
    yearShift++;
    iniReq = _addYears(iniReq, -1);
    finReq = _addYears(finReq, -1);
  }

  let datos = [];
  let fuente = "openmeteo_era5";
  let advertencia = "";

  // 1. Primaria: Open-Meteo ERA5 Archive (rápido y vía proxy /api/weather)
  try {
    datos = await _fetchOpenMeteoSegmento(OPENMETEO_ARCHIVE, lat, lon, iniReq, finReq);
    if (datos && datos.length >= 15) {
      fuente = "Open-Meteo ERA5 histórico";
    } else {
      datos = [];
    }
  } catch (_) {
    datos = [];
  }

  // 2. Fallback 1: NASA POWER (8s timeout)
  if (!datos.length) {
    try {
      datos = await _obtenerClimaHistoricoNASA(lat, lon, iniReq, finReq);
      if (datos && datos.length >= 15) fuente = "NASA POWER histórico";
      else datos = [];
    } catch (_) {
      datos = [];
    }
  }

  // 3. Fallback 2 (garantizado 100%): Climatología regional Argentina calibrada por lat/lon
  if (!datos.length) {
    datos = _generarClimatologiaArgentina(lat, lon, iniReq, finReq);
    fuente = "Climatología regional AR";
    advertencia = "APIs climáticas históricas temporalmente lentas; simulación generada con climatología regional calibrada por latitud.";
  }

  // Re-etiquetar fechas al año de campaña proyectado
  if (yearShift > 0) {
    datos = datos.map(d => ({
      ...d,
      fecha: _formatISO(_addYears(_parseDate(d.fecha), yearShift)),
    }));
  }

  return { dias: datos, fuente, advertencia };
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSTRUCCIÓN DE RESUMEN DE ETAPAS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @private
 */
function _construirResumenEtapas(etapasDef, gddAcum, kcs, fechas, etapaIdsPorDia) {
  const summary = [];
  const alcanzadas = new Set();

  for (let i = 0; i < fechas.length; i++) {
    const etId = etapaIdsPorDia[i];
    if (alcanzadas.has(etId)) continue;
    alcanzadas.add(etId);

    const defEt = etapasDef.find(e => e.id === etId);
    if (!defEt) continue;

    // Calcular Kc medio de la etapa (hasta que cambie)
    let kcSum = 0, kcN = 0;
    for (let j = i; j < fechas.length && etapaIdsPorDia[j] === etId; j++) {
      kcSum += kcs[j]; kcN++;
    }

    summary.push({
      id:               defEt.id,
      nombre:           defEt.nombre,
      fechaInicio:      fechas[i],
      gddAlcanzado:     gddAcum[i],
      diasDesdeSiembra: i,
      kcMedio:          kcN > 0 ? Math.round((kcSum / kcN) * 1000) / 1000 : defEt.kcIni,
      esCritica:        defEt.esCritica,
    });
  }

  return summary;
}

// ─────────────────────────────────────────────────────────────────────────────
// HUMEDAD DE SUELO — Open-Meteo (modo Seguimiento)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Descarga datos de humedad de suelo de Open-Meteo (ERA5 / forecast).
 * Agrega los datos horarios en medias diarias.
 *
 * @param {number} lat
 * @param {number} lon
 * @param {Date}   fechaInicio
 * @param {Date}   fechaFin
 * @returns {Promise<{ fecha:string, sm_0_7:number|null, sm_7_28:number|null, sm_28_100:number|null }[]>}
 */
async function omHumedadSuelo(lat, lon, fechaInicio, fechaFin) {
  const hoy        = new Date();
  const limiteArch = _addDays(hoy, -OPENMETEO_ARCHIVE_LAG_DIAS);
  const baseUrl    = fechaFin < limiteArch ? OPENMETEO_ARCHIVE_BASE : OPENMETEO_FORECAST_BASE;

  const esArchivo = fechaFin < limiteArch;
  const variables = esArchivo
    ? "soil_moisture_0_to_7cm,soil_moisture_7_to_28cm,soil_moisture_28_to_100cm"
    : "soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm";
  const params = new URLSearchParams({
    latitude:   String(lat),
    longitude:  String(lon),
    hourly:     variables,
    timezone:   "America/Argentina/Buenos_Aires",
    start_date: _formatISO(fechaInicio),
    end_date:   _formatISO(fechaFin),
  });

  const endpoint = baseUrl === OPENMETEO_FORECAST_BASE ? "forecast"
    : baseUrl === OPENMETEO_ARCHIVE_BASE ? "era5" : "archive";
  const json = await window.amOpenMeteo.fetchJson(`${baseUrl}?${params}`, {
    endpoint,
    signal: AbortSignal.timeout(20000)
  });
  const times = json.hourly?.time ?? [];
  const sm0   = esArchivo
    ? (json.hourly?.soil_moisture_0_to_7cm ?? [])
    : (json.hourly?.soil_moisture_3_to_9cm ?? []);
  const sm1   = esArchivo
    ? (json.hourly?.soil_moisture_7_to_28cm ?? [])
    : (json.hourly?.soil_moisture_9_to_27cm ?? []);
  const sm2   = esArchivo
    ? (json.hourly?.soil_moisture_28_to_100cm ?? [])
    : (json.hourly?.soil_moisture_27_to_81cm ?? []);

  // Agregar horas → medias diarias
  const diarios = Object.create(null);
  for (let i = 0; i < times.length; i++) {
    const fecha = times[i].slice(0, 10);
    if (!diarios[fecha]) diarios[fecha] = { sm0: [], sm1: [], sm2: [] };
    if (sm0[i] != null) diarios[fecha].sm0.push(sm0[i]);
    if (sm1[i] != null) diarios[fecha].sm1.push(sm1[i]);
    if (sm2[i] != null) diarios[fecha].sm2.push(sm2[i]);
  }

  const _media = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

  return Object.entries(diarios)
    .map(([fecha, v]) => ({
      fecha,
      sm_0_7:    _media(v.sm0),
      sm_7_28:   _media(v.sm1),
      sm_28_100: _media(v.sm2),
    }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Convierte humedad volumétrica Open-Meteo (m³/m³) a mm de agua aprovechable.
 * Usa CC y PMP estimados por textura (Saxton & Rawls referencia INTA).
 *
 * @param {number} smM3M3        Humedad volumétrica (m³/m³)
 * @param {number} profundidadCm Profundidad de la capa (cm)
 * @param {string} [textura]     Textura del suelo ("franco", "arcillosa", etc.)
 * @returns {number}             mm de agua aprovechable en esa capa
 */
function omSmAAgua(smM3M3, profundidadCm, textura) {
  const TEX = {
    "arenosa":           { cc: 0.18, pmp: 0.06 },
    "franco-arenosa":    { cc: 0.24, pmp: 0.10 },
    "franca":            { cc: 0.35, pmp: 0.14 },
    "franco":            { cc: 0.35, pmp: 0.14 },
    "franco-limosa":     { cc: 0.38, pmp: 0.16 },
    "limosa":            { cc: 0.42, pmp: 0.18 },
    "franco-arcillosa":  { cc: 0.40, pmp: 0.20 },
    "arcillo-limosa":    { cc: 0.44, pmp: 0.23 },
    "arcillosa":         { cc: 0.45, pmp: 0.22 },
    "molisol":           { cc: 0.37, pmp: 0.16 },
    "vertisol":          { cc: 0.43, pmp: 0.21 },
  };

  const key = (textura || "franca")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "-");
  const t = TEX[key] || TEX["franca"];

  const smDisp = Math.max(0, Math.min(t.cc, smM3M3) - t.pmp);
  return Math.max(0, smDisp * profundidadCm * 10);  // mm
}

// ─────────────────────────────────────────────────────────────────────────────
// PERSISTENCIA EN localStorage
// ─────────────────────────────────────────────────────────────────────────────

const LS_KEY_FEN_ACTIVO   = "am_fenologia_activo";
const LS_KEY_FEN_KC_HOY   = "am_fen_kc_hoy";
const LS_KEY_FEN_ETAPA_HOY = "am_fen_etapa_hoy";
const LS_KEY_FEN_GDD_ACUM = "am_fen_gdd_acum";

/**
 * Persiste el resultado de fenología en localStorage para que hidrico.js
 * y otros módulos accedan al Kc actual sin recomputar.
 * También sincroniza el DOM del módulo hídrico si está en la página.
 * @private
 */
function _persistirResultado(res) {
  try {
    // Snapshot compacto (sin arrays diarios completos)
    const snap = {
      cultivo:       res.cultivo,
      fechaSiembra:  res.fechaSiembra,
      modo:          res.modo,
      faseENSO:      res.faseENSO,
      factorENSO:    res.factorENSO,
      gddTotal:      res.gddTotal,
      dias:          res.dias,
      fechaFin:      res.fechaFin,
      etapas:        res.etapas,
      llegaMadurez:  res.llegaMadurez,
      fuentes:       res.fuentes,
      ts:            new Date().toISOString(),
    };
    localStorage.setItem(LS_KEY_FEN_ACTIVO, JSON.stringify(snap));

    // Kc del día de hoy
    const hoyISO = _formatISO(new Date());
    const idxHoy = res.fechasPorDia.indexOf(hoyISO);
    if (idxHoy >= 0) {
      localStorage.setItem(LS_KEY_FEN_KC_HOY,    String(res.kcPorDia[idxHoy]));
      localStorage.setItem(LS_KEY_FEN_ETAPA_HOY, res.etapaPorDia[idxHoy]);
      localStorage.setItem(LS_KEY_FEN_GDD_ACUM,  String(res.gddAcumPorDia[idxHoy]));

      // Fecha fin de la etapa actual → usado por alertas.js para proximidad de cambio
      const etapaHoy = res.etapaPorDia[idxHoy];
      let fechaFinEtapa = res.fechaFin;
      for (let j = idxHoy + 1; j < res.etapaPorDia.length; j++) {
        if (res.etapaPorDia[j] !== etapaHoy) { fechaFinEtapa = res.fechasPorDia[j - 1]; break; }
      }
      localStorage.setItem("am_fen_fecha_etapa_fin", fechaFinEtapa);
    }
    // Duración total del ciclo para informe-cierre.js
    localStorage.setItem("am_fen_duracion_ciclo", String(res.dias));

    // ── Totales del ciclo para módulo hídrico ─────────────────────────────
    const precipTotal = res.lluviaPorDia.reduce((a, b) => a + b, 0);
    // Precipitación base NASA sin ajuste ENSO → va a bh-precip-hist
    // (hidrico.js aplica su propio factor ENSO sobre este valor base)
    const precipNasa = (res.modo === "planificacion" && res.factorENSO && res.factorENSO !== 1)
      ? precipTotal / res.factorENSO
      : precipTotal;

    // ETc total — Hargreaves-Samani simplificado (Ra promedio pampa ≈ 25 MJ/m²/día)
    let etcTotal = 0;
    for (let i = 0; i < res.kcPorDia.length; i++) {
      const tmax  = res.tmaxPorDia[i] ?? 25;
      const tmin  = res.tminPorDia[i] ?? 15;
      const tmean = (tmax + tmin) / 2;
      const dt    = Math.max(0, tmax - tmin);
      const et0   = Math.max(0, 0.0023 * (tmean + 17.8) * Math.sqrt(dt) * 25 * 0.408);
      etcTotal   += res.kcPorDia[i] * et0;
    }

    localStorage.setItem("am_fen_etc_total",    String(Math.round(etcTotal)));
    localStorage.setItem("am_fen_precip_total", String(Math.round(precipTotal)));
    localStorage.setItem("am_fen_precip_nasa",  String(Math.round(precipNasa)));

    // Persistir también en el lote activo (evita contaminación cruzada al cambiar de lote)
    try {
      const _ltFen = typeof window !== "undefined" && typeof window.amGetLoteActivo === "function" ? window.amGetLoteActivo() : null;
      if (_ltFen) {
        _ltFen.data = _ltFen.data || {};
        _ltFen.data.calcKeys = _ltFen.data.calcKeys || {};
        _ltFen.data.calcKeys.am_fen_duracion_ciclo = String(res.dias);
        _ltFen.data.calcKeys.am_fen_etc_total = String(Math.round(etcTotal));
        _ltFen.data.calcKeys.am_fen_precip_total = String(Math.round(precipTotal));
        _ltFen.data.calcKeys.am_fen_precip_nasa = String(Math.round(precipNasa));
        if (idxHoy >= 0) {
          _ltFen.data.calcKeys.am_fen_kc_hoy = String(res.kcPorDia[idxHoy]);
          _ltFen.data.calcKeys.am_fen_etapa_hoy = res.etapaPorDia[idxHoy];
          _ltFen.data.calcKeys.am_fen_gdd_acum = String(res.gddAcumPorDia[idxHoy]);
        }
        if (typeof window.amGuardarLotesEstado === "function") window.amGuardarLotesEstado();
      }
    } catch (_) {}

    // ── Sincronizar DOM del módulo hídrico si está activo en la página ────
    if (typeof document !== "undefined") {
      const elPrecipHist = document.getElementById("bh-precip-hist");
      if (elPrecipHist) elPrecipHist.value = Math.round(precipNasa);

      // Agua en perfil: usar barbecho si ya lo calculó; si no, calcular de s-h1/h2/h3
      const yaHayBarbecho = localStorage.getItem("am_fen_agua_perfil_fuente") === "barbecho_planificacion";
      if (!yaHayBarbecho) {
        const h1v = parseFloat((document.getElementById("s-h1") || {}).value) || 0;
        const h2v = parseFloat((document.getElementById("s-h2") || {}).value) || 0;
        const h3v = parseFloat((document.getElementById("s-h3") || {}).value) || 0;
        if (h1v > 0) {
          const suelo = (document.getElementById("s-suelo") || {}).value || "Molisol";
          const sgPerfil = Object.assign({}, window._sgDatos || {});
          const labPerfil = window._labDatos || {};
          if (labPerfil.da != null) sgPerfil.da = labPerfil.da;
          if (labPerfil.cc != null) sgPerfil.cc = labPerfil.cc;
          if (labPerfil.pmp != null) sgPerfil.pmp = labPerfil.pmp;
          if (labPerfil.retencionBase) sgPerfil.retencionBase = labPerfil.retencionBase;
          const cultivoPerfil = (document.getElementById("s-cultivo") || {}).value || "";
          const perfil = typeof window.amSoilWaterProfile === "function"
            ? window.amSoilWaterProfile([
                { theta:h1v, depthCm:6, sg:typeof window.amSoilAtDepth==="function"?window.amSoilAtDepth(sgPerfil,3,9):sgPerfil },
                { theta:h2v, depthCm:18, sg:typeof window.amSoilAtDepth==="function"?window.amSoilAtDepth(sgPerfil,9,27):sgPerfil },
                { theta:h3v, depthCm:54, sg:typeof window.amSoilAtDepth==="function"?window.amSoilAtDepth(sgPerfil,27,81):sgPerfil },
              ], suelo, sgPerfil, { cultivo:cultivoPerfil })
            : null;
          const pm = (window.DB && window.DB.suelo && window.DB.suelo[suelo])
            ? window.DB.suelo[suelo].pm : 14;
          const aguaPerfil = Math.round(perfil
            ? perfil.aguaUtilMm
            : (Math.max(0,h1v-pm)*6 + Math.max(0,h2v-pm)*18 + Math.max(0,h3v-pm)*54) / 10);
          localStorage.setItem("am_fen_agua_perfil", String(aguaPerfil));
          if (perfil) localStorage.setItem("am_lote_awc_mm", String(Math.round(perfil.capacidadUtilMm)));
          const _ltLiveFen = typeof window !== "undefined" && typeof window.amGetLoteActivo === "function" ? window.amGetLoteActivo() : null;
          const elAgua = document.getElementById("bh-agua-perfil");
          if (elAgua && !elAgua.dataset.userEdited && !(_ltLiveFen && _ltLiveFen._hidricoLive && isFinite(_ltLiveFen._hidricoLive.aguaUtilMm))) elAgua.value = aguaPerfil;
        }
      } else {
        // Barbecho ya calculó el agua; solo sincronizar al DOM si bh-agua-perfil está vacío
        const elAgua = document.getElementById("bh-agua-perfil");
        const aguaBarbecho = localStorage.getItem("am_fen_agua_perfil");
        if (elAgua && aguaBarbecho && !parseFloat(elAgua.value)) elAgua.value = aguaBarbecho;
      }

      if (typeof bhActualizar === "function") bhActualizar();
    }
  } catch (_) { /* Silencioso: contexto sin localStorage (Node/tests) */ }
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS SINCRÓNICOS (para lectura rápida desde otros módulos)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Kc del día de hoy según la última fenología calculada.
 * Lee de localStorage — no requiere async.
 * @returns {number|null}
 */
function getKcHoy() {
  try {
    const raw = localStorage.getItem(LS_KEY_FEN_KC_HOY);
    return raw != null ? parseFloat(raw) : null;
  } catch (_) { return null; }
}

/**
 * Etapa fenológica del día de hoy.
 * @returns {string|null}
 */
function getEtapaHoy() {
  try { return localStorage.getItem(LS_KEY_FEN_ETAPA_HOY) ?? null; }
  catch (_) { return null; }
}

/**
 * GDD acumulado hasta hoy.
 * @returns {number|null}
 */
function getGDDAcumHoy() {
  try {
    const raw = localStorage.getItem(LS_KEY_FEN_GDD_ACUM);
    return raw != null ? parseFloat(raw) : null;
  } catch (_) { return null; }
}

/**
 * Calendario fenológico guardado de la campaña activa.
 * @returns {Object|null}
 */
function getFenologiaActiva() {
  try {
    const raw = localStorage.getItem(LS_KEY_FEN_ACTIVO);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

/**
 * Kc para una fecha específica (interpolación por GDD).
 * Requiere el objeto CalendarioFenologico completo.
 *
 * @param {Object} calendario   Resultado de calcularFenologia()
 * @param {string} fechaISO     "YYYY-MM-DD"
 * @returns {number|null}
 */
function getKcParaFecha(calendario, fechaISO) {
  const idx = calendario.fechasPorDia.indexOf(fechaISO);
  return idx >= 0 ? calendario.kcPorDia[idx] : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// API DE CONSULTA RÁPIDA (sin fetch — solo con el snapshot persistido)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Resumen de la etapa actual para mostrar en dashboard.
 * @returns {{ cultivo, etapa, esCritica, kcHoy, gddAcum, diasDesdeSiembra }|null}
 */
function getResumenActual() {
  try {
    const cal = getFenologiaActiva();
    if (!cal) return null;

    const etapaHoy = getEtapaHoy();
    const kcHoy    = getKcHoy();
    const gddAcum  = getGDDAcumHoy();

    const etInfo = cal.etapas.find(e => e.id === etapaHoy) ?? cal.etapas[0];

    return {
      cultivo:          cal.cultivo,
      fechaSiembra:     cal.fechaSiembra,
      modo:             cal.modo,
      faseENSO:         cal.faseENSO,
      etapaId:          etInfo.id,
      etapaNombre:      etInfo.nombre,
      esCritica:        etInfo.esCritica,
      kcHoy:            kcHoy,
      gddAcum:          gddAcum,
      diasDesdeSiembra: etInfo.diasDesdeSiembra,
    };
  } catch (_) { return null; }
}

// ─────────────────────────────────────────────────────────────────────────────
// LISTA DE CULTIVOS Y ETAPAS (para UI)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @returns {string[]} Cultivos disponibles
 */
function getCultivosDisponibles() {
  return Object.keys(CULTIVOS);
}

/**
 * Definición completa de etapas para un cultivo.
 * @param {string} cultivo
 * @returns {Object[]}
 */
function getEtapasCultivo(cultivo) {
  return (CULTIVOS[cultivo]?.etapas ?? []).map(e => ({ ...e }));
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────────────────────────────

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    calcularFenologia,
    getKcHoy,
    getEtapaHoy,
    getGDDAcumHoy,
    getFenologiaActiva,
    getResumenActual,
    getKcParaFecha,
    getCultivosDisponibles,
    getEtapasCultivo,
    omHumedadSuelo,
    omSmAAgua,
    calcularGDD,
    kcParaGDD,
    etapaParaGDD,
    fetchNASAPower,
    fetchOpenMeteo,
    CULTIVOS,
  };
} else if (typeof window !== "undefined") {
  window.Fenologia = {
    calcularFenologia,
    getKcHoy,
    getEtapaHoy,
    getGDDAcumHoy,
    getFenologiaActiva,
    getResumenActual,
    getKcParaFecha,
    getCultivosDisponibles,
    getEtapasCultivo,
    omHumedadSuelo,
    omSmAAgua,
    calcularGDD,
    kcParaGDD,
    etapaParaGDD,
    CULTIVOS,
  };
}
})();
