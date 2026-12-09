/**
 * enso.js — AGROMOTOR v2.0
 *
 * Consulta la fase ENSO (El Niño / La Niña / Neutro) desde la base de datos Supabase
 * (tabla oni_cache, actualizada mensualmente) y calcula el factor de ajuste de precipitación.
 *
 * También provee integración con AgroENSO (Monzon et al. 2026) para renderizar desvíos históricos
 * de rendimiento por departamento y cultivo.
 */

(function () {

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTES
// ─────────────────────────────────────────────────────────────────────────────

const ONI_URL_TXT  = "https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt";
const ENSO_PROB_URL = "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/";
const LS_CACHE_KEY = "am_enso_cache_v2";
const LS_PROB_CACHE_KEY = "am_enso_probabilidades_v1";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;   // 7 días
const PROB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const ONI_UMBRAL_NINYO = 0.5;
const ONI_UMBRAL_NINA  = -0.5;

const AJUSTE_NINYO  =  0.18;   // +18%
const AJUSTE_NEUTRO =  0.00;
const AJUSTE_NINA   = -0.18;   // -18%

const PERIODOS_ONI = ["DJF","JFM","FMA","MAM","AMJ","MJJ","JJA","JAS","ASO","SON","OND","NDJ"];
const ENSO_MONTHS = { Jan:1, Feb:2, Mar:3, Apr:4, May:5, Jun:6, Jul:7, Aug:8, Sep:9, Oct:10, Nov:11, Dec:12 };
const ENSO_MONTHS_ES = { Jan:"Ene", Feb:"Feb", Mar:"Mar", Apr:"Abr", May:"May", Jun:"Jun", Jul:"Jul", Aug:"Ago", Sep:"Sep", Oct:"Oct", Nov:"Nov", Dec:"Dic" };

// ─────────────────────────────────────────────────────────────────────────────
// TRADUCTOR DE FASE
// ─────────────────────────────────────────────────────────────────────────────

function mapDbFaseToLocal(dbFase) {
  if (dbFase === 'ElNino') return 'niño';
  if (dbFase === 'LaNina') return 'niña';
  return 'neutro';
}

function mapCropToDb(cultivo, fechaSiembraStr) {
  if (!cultivo) return '';
  const clean = cultivo.trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // Quitar acentos
  
  if (clean === 'soja' || clean === 'soja1' || clean === 'soja 1ra' || clean === 'soja_1ra') {
    if (fechaSiembraStr) {
      const parts = fechaSiembraStr.split('-');
      if (parts.length >= 2) {
        const mes = parseInt(parts[1], 10);
        if (mes === 12 || mes === 1 || mes === 2) {
          return 'Soja2';
        }
      }
    }
    return 'Soja1';
  }
  if (clean === 'soja2' || clean === 'soja 2da' || clean === 'soja_2da') return 'Soja2';
  if (clean === 'maiz') return 'Maiz';
  if (clean === 'trigo') return 'Trigo';
  if (clean === 'girasol') return 'Girasol';
  if (clean === 'cebada') return 'Cebada';
  return ''; // Sorgo, Colza, etc.
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ensoDominante(row) {
  if (!row) return 'neutro';
  var max = Math.max(row.nino || 0, row.neutro || 0, row.nina || 0);
  if ((row.nino || 0) === max) return 'nino';
  if ((row.nina || 0) === max) return 'nina';
  return 'neutro';
}

function ensoLabelFase(fase) {
  return fase === 'nino' ? 'El Nino' : fase === 'nina' ? 'La Nina' : 'Neutro';
}

function parseIssuedDate(texto) {
  var m = String(texto || '').match(/Issued\s+([A-Za-z]+)\s+(\d{4})/i);
  if (!m) return { month: (new Date()).getMonth() + 1, year: (new Date()).getFullYear(), label: '' };
  var month = ENSO_MONTHS[m[1].slice(0,3)] || ((new Date()).getMonth() + 1);
  return { month: month, year: parseInt(m[2], 10), label: m[1] + ' ' + m[2] };
}

function parseENSOProbabilities(html) {
  var issued = parseIssuedDate(html);
  var rows = [];
  var tableRe = /<tr[^>]*>\s*<th[^>]*scope=["']row["'][^>]*>\s*<abbr[^>]*>\s*([A-Z]{3})\s*<span[^>]*>\s*([A-Za-z]{3})\s+([A-Za-z]{3})\s+([A-Za-z]{3})[\s\S]*?<\/abbr>\s*<\/th>\s*<td[^>]*>\s*(\d{1,3})\s*<\/td>\s*<td[^>]*>\s*(\d{1,3})\s*<\/td>\s*<td[^>]*>\s*(\d{1,3})\s*<\/td>\s*<\/tr>/gi;
  var tableMatch;
  while ((tableMatch = tableRe.exec(String(html || ''))) !== null) {
    var centralTableMonth = ENSO_MONTHS[tableMatch[3]] || 1;
    var tableYear = rows.length ? rows[rows.length - 1].year : issued.year;
    if (rows.length && centralTableMonth < rows[rows.length - 1].centralMonth) tableYear = rows[rows.length - 1].year + 1;
    else if (!rows.length && centralTableMonth < issued.month - 1) tableYear = issued.year + 1;
    var tableRow = {
      season: tableMatch[1],
      months: [tableMatch[2], tableMatch[3], tableMatch[4]],
      label: [ENSO_MONTHS_ES[tableMatch[2]] || tableMatch[2], ENSO_MONTHS_ES[tableMatch[3]] || tableMatch[3], ENSO_MONTHS_ES[tableMatch[4]] || tableMatch[4]].join('-'),
      centralMonth: centralTableMonth,
      year: tableYear,
      nina: parseInt(tableMatch[5], 10),
      neutro: parseInt(tableMatch[6], 10),
      nino: parseInt(tableMatch[7], 10),
      fuente: 'NOAA/CPC RONI'
    };
    tableRow.dominante = ensoDominante(tableRow);
    tableRow.confianza = Math.max(tableRow.nina, tableRow.neutro, tableRow.nino);
    rows.push(tableRow);
    if (rows.length >= 9) break;
  }
  if (rows.length) return { issued: issued.label || '', ts: Date.now(), rows: rows, fuente: 'NOAA/CPC ENSO Probabilities' };

  var re = /\b([A-Z]{3})\s+([A-Z][a-z]{2})\s+([A-Z][a-z]{2})\s+([A-Z][a-z]{2})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\b/g;
  var match;
  while ((match = re.exec(String(html || ''))) !== null) {
    var centralMonth = ENSO_MONTHS[match[3]] || 1;
    var year = rows.length ? rows[rows.length - 1].year : issued.year;
    if (rows.length && centralMonth < rows[rows.length - 1].centralMonth) year = rows[rows.length - 1].year + 1;
    else if (!rows.length && centralMonth < issued.month - 1) year = issued.year + 1;
    var row = {
      season: match[1],
      months: [match[2], match[3], match[4]],
      label: [ENSO_MONTHS_ES[match[2]] || match[2], ENSO_MONTHS_ES[match[3]] || match[3], ENSO_MONTHS_ES[match[4]] || match[4]].join('-'),
      centralMonth: centralMonth,
      year: year,
      nina: parseInt(match[5], 10),
      neutro: parseInt(match[6], 10),
      nino: parseInt(match[7], 10),
      fuente: 'NOAA/CPC RONI'
    };
    row.dominante = ensoDominante(row);
    row.confianza = Math.max(row.nina, row.neutro, row.nino);
    rows.push(row);
    if (rows.length >= 9) break;
  }
  return { issued: issued.label || '', ts: Date.now(), rows: rows, fuente: 'NOAA/CPC ENSO Probabilities' };
}

function leerProbCache(strictTtl) {
  try {
    var raw = localStorage.getItem(LS_PROB_CACHE_KEY);
    if (!raw) return null;
    var obj = JSON.parse(raw);
    if (!obj || !Array.isArray(obj.rows) || !obj.rows.length) return null;
    if (strictTtl && Date.now() - (obj.ts || 0) > PROB_CACHE_TTL_MS) return null;
    return obj;
  } catch (_) { return null; }
}

function escribirProbCache(obj) {
  if (!obj || !Array.isArray(obj.rows) || !obj.rows.length) return;
  try { localStorage.setItem(LS_PROB_CACHE_KEY, JSON.stringify(obj)); } catch (_) {}
}

function getENSOProbabilidadesSync() {
  return leerProbCache(false);
}

async function getENSOProbabilidades(force) {
  if (!force) {
    var cached = leerProbCache(true);
    if (cached) return cached;
  }
  try {
    var html = '';
    var proxyUrl = (typeof window !== 'undefined' && window.AM_CONFIG && window.AM_CONFIG.ensoProxy)
      ? window.AM_CONFIG.ensoProxy + '?type=probabilities'
      : '';
    if (proxyUrl) {
      var proxyResp = await fetch(proxyUrl, { cache: "no-store" });
      if (!proxyResp.ok) throw new Error('ENSO probabilities proxy HTTP ' + proxyResp.status);
      var payload = await proxyResp.json();
      html = payload && payload.html ? payload.html : '';
      if (!html) throw new Error('ENSO probabilities proxy sin HTML');
    } else {
      var resp = await fetch(ENSO_PROB_URL, { cache: "no-store" });
      if (!resp.ok) throw new Error('NOAA ENSO probabilities HTTP ' + resp.status);
      html = await resp.text();
    }
    var parsed = parseENSOProbabilities(html);
    if (!parsed.rows.length) throw new Error('NOAA ENSO probabilities sin tabla parseable');
    escribirProbCache(parsed);
    return parsed;
  } catch (e) {
    var fallback = getENSOProbabilidadesSync();
    if (fallback) {
      fallback.advertencia = 'Usando ultimo pronostico ENSO cacheado: ' + e.message;
      return fallback;
    }
    return { issued:'', ts:Date.now(), rows:[], fuente:'NOAA/CPC ENSO Probabilities', advertencia:e.message };
  }
}

function monthDiff(row, target) {
  return Math.abs((row.year - target.getFullYear()) * 12 + (row.centralMonth - (target.getMonth() + 1)));
}

function ensoSeleccionarTemporada(fechaIso, offsetMeses) {
  var prob = getENSOProbabilidadesSync();
  if (!prob || !Array.isArray(prob.rows) || !prob.rows.length) return null;
  var base = fechaIso ? new Date(fechaIso + 'T12:00:00') : new Date();
  if (isNaN(base.getTime())) base = new Date();
  base.setMonth(base.getMonth() + (offsetMeses || 0));
  var rows = prob.rows.slice().sort(function(a,b) { return monthDiff(a, base) - monthDiff(b, base); });
  var best = rows[0] || prob.rows[0];
  // Si la fecha objetivo cae fuera del horizonte NOAA (> 2 meses), emparejar por mes calendario del período crítico
  if (best && monthDiff(best, base) > 2) {
    var targetMonth = base.getMonth() + 1;
    var calDist = function(m) {
      var d = Math.abs(m - targetMonth);
      return Math.min(d, 12 - d);
    };
    var byCal = prob.rows.slice().sort(function(a, b) {
      return calDist(a.centralMonth || 1) - calDist(b.centralMonth || 1);
    });
    if (byCal[0] && calDist(byCal[0].centralMonth || 1) <= 1) return byCal[0];
  }
  return best;
}

function ensoPeriodoCriticoOffset(cultivo) {
  var c = String(cultivo || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (c.indexOf('maiz') >= 0) return 3;
  if (c.indexOf('soja') >= 0) return 4;
  if (c.indexOf('sorgo') >= 0) return 3;
  if (c.indexOf('girasol') >= 0) return 3;
  if (c.indexOf('trigo') >= 0 || c.indexOf('cebada') >= 0) return 4;
  return 3;
}

function ensoGetOutlookCampania(cultivo, fechaSiembra) {
  var actual = ensoSeleccionarTemporada('', 0);
  var critica = ensoSeleccionarTemporada(fechaSiembra, ensoPeriodoCriticoOffset(cultivo));
  var row = critica || actual;
  if (!row) return null;
  return {
    actual: actual,
    critica: critica,
    fase: row.dominante,
    label: ensoLabelFase(row.dominante),
    probabilidad: row.confianza,
    temporada: row.label,
    season: row.season,
    nino: row.nino,
    neutro: row.neutro,
    nina: row.nina
  };
}

function renderENSOTimeline(options) {
  options = options || {};
  var prob = getENSOProbabilidadesSync();
  if (!prob || !Array.isArray(prob.rows) || !prob.rows.length) return '';
  var colors = { nino:'#C94A2A', neutro:'#2A5A8C', nina:'#4F7DB8' };
  var rows = prob.rows.slice(0, options.limit || 9);
  var bars = rows.map(function(r) {
    var col = colors[r.dominante] || colors.neutro;
    return '<div title="' + escapeHtml(r.label + ': Nino ' + r.nino + '% · Neutro ' + r.neutro + '% · Nina ' + r.nina + '%') + '" style="min-width:72px;flex:1">'
      + '<div style="font-size:.62rem;color:rgba(74,46,26,.55);margin-bottom:.22rem">' + escapeHtml(r.season) + '</div>'
      + '<div style="height:54px;border-radius:7px;background:rgba(74,46,26,.06);display:flex;align-items:flex-end;overflow:hidden;border:1px solid rgba(74,46,26,.08)">'
      + '<div style="width:100%;height:' + Math.max(6, r.confianza) + '%;background:' + col + ';opacity:.88"></div>'
      + '</div>'
      + '<div style="font-size:.66rem;font-weight:800;color:' + col + ';margin-top:.25rem">' + r.confianza + '%</div>'
      + '<div style="font-size:.6rem;color:rgba(74,46,26,.5)">' + escapeHtml(r.label) + '</div>'
      + '</div>';
  }).join('');
  return '<div style="margin-top:.75rem">'
    + '<div style="display:flex;justify-content:space-between;gap:.7rem;align-items:center;margin-bottom:.45rem">'
    + '<div style="font-size:.72rem;font-weight:800;color:rgba(74,46,26,.65)">Pronostico ENSO por trimestre movil</div>'
    + '<div style="font-size:.62rem;color:rgba(74,46,26,.45)">' + escapeHtml(prob.issued || 'NOAA/CPC') + '</div>'
    + '</div>'
    + '<div style="display:flex;gap:.38rem;overflow-x:auto;padding-bottom:.2rem">' + bars + '</div>'
    + '<div style="font-size:.62rem;color:rgba(74,46,26,.45);line-height:1.35;margin-top:.45rem">Fuente NOAA/CPC RONI · 9 temporadas moviles · actualiza el segundo jueves de cada mes.</div>'
    + '</div>';
}

function renderENSOMonthlyOutlook(options) {
  options = options || {};
  var prob = getENSOProbabilidadesSync();
  if (!prob || !Array.isArray(prob.rows) || !prob.rows.length) return '';
  var colors = { nino:'#E06342', neutro:'#D8B15B', nina:'#5B9BF0' };
  var allRows = prob.rows.slice();
  if (options.onlyUpcoming) {
    var now = new Date();
    var curYm = now.getFullYear() * 12 + now.getMonth(); // mes actual (0-index)
    var upcoming = allRows.filter(function(r) {
      if (!r || !r.year || !r.centralMonth) return true;
      return (r.year * 12 + (r.centralMonth - 1)) >= (curYm - 1);
    });
    if (upcoming.length >= 3) allRows = upcoming;
  }
  var rows = allRows.slice(0, options.limit || 9);
  var critSeason = String(options.criticalSeason || '').toUpperCase();

  var colsHtml = rows.map(function(r, idx) {
    var fase = r.dominante || 'neutro';
    var col = colors[fase] || colors.neutro;
    var nina = Math.max(0, Math.min(100, Number(r.nina) || 0));
    var neutro = Math.max(0, Math.min(100, Number(r.neutro) || 0));
    var nino = Math.max(0, Math.min(100, Number(r.nino) || 0));
    var total = nina + neutro + nino || 100;
    var pNina = (nina / total * 100).toFixed(1);
    var pNeutro = (neutro / total * 100).toFixed(1);
    var pNino = (nino / total * 100).toFixed(1);
    var esCritico = critSeason && String(r.season || '').toUpperCase() === critSeason;
    var shortLbl = String(r.label || r.season || '').replace(/-/g, '·');
    var prevYear = idx > 0 ? rows[idx - 1].year : null;
    var crossYear = r.season === 'NDJ'
      ? (String(r.year).slice(-2) + '/' + String(r.year + 1).slice(-2))
      : r.season === 'DJF'
        ? (String(r.year - 1).slice(-2) + '/' + String(r.year).slice(-2))
        : ("'" + String(r.year || '').slice(-2));
    var showYr = idx === 0 || r.year !== prevYear;
    var tooltip = (r.label || r.season) + ' ' + r.year + ' — ' + ensoLabelFase(fase) + ' ' + r.confianza + '% (Niña ' + nina + '% · Neutro ' + neutro + '% · Niño ' + nino + '%)';

    return '<div class="am-enso-col' + (esCritico ? ' is-crit' : '') + '" title="' + escapeHtml(tooltip) + '">'
      + (esCritico ? '<div class="am-enso-crit-tag">★ Crítico</div>' : '<div class="am-enso-crit-spacer"></div>')
      + '<div class="am-enso-pct" style="color:' + col + '">' + r.confianza + '%</div>'
      + '<div class="am-enso-bar-track">'
        + (nina > 0 ? '<div class="am-enso-seg am-enso-seg-nina" style="height:' + pNina + '%"></div>' : '')
        + (neutro > 0 ? '<div class="am-enso-seg am-enso-seg-neutro" style="height:' + pNeutro + '%"></div>' : '')
        + (nino > 0 ? '<div class="am-enso-seg am-enso-seg-nino" style="height:' + pNino + '%"></div>' : '')
      + '</div>'
      + '<div class="am-enso-lbl">' + escapeHtml(shortLbl) + '</div>'
      + '<div class="am-enso-yr">' + (showYr ? escapeHtml(crossYear) : '&nbsp;') + '</div>'
      + '</div>';
  }).join('');

  var legend = '<div class="am-enso-legend">'
    + '<span><i class="am-enso-dot" style="background:#E06342"></i>El Niño</span>'
    + '<span><i class="am-enso-dot" style="background:#D8B15B"></i>Neutro</span>'
    + '<span><i class="am-enso-dot" style="background:#5B9BF0"></i>La Niña</span>'
    + '<span class="am-enso-src">NOAA/CPC · ' + escapeHtml(prob.issued || 'trimestres móviles') + '</span>'
    + '</div>';

  var inner = '<div class="am-enso-chart-wrap" aria-label="ENSO proximos meses">'
    + '<div class="am-enso-chart-head">'
    +   '<span class="am-enso-chart-title">Evolución probabilística por trimestre</span>'
    +   legend
    + '</div>'
    + '<div class="am-enso-cols">' + colsHtml + '</div>'
    + '</div>';

  if (options.embedded) return inner;
  return '<div class="am-enso-standalone">' + inner + '</div>';
}

function faseDbToLabel(faseDb) {
  if (faseDb === 'ElNino') return 'El Nino';
  if (faseDb === 'LaNina') return 'La Nina';
  return 'Neutro';
}

function faseLocalToDb(fase) {
  if (fase === 'nino') return 'ElNino';
  if (fase === 'nina') return 'LaNina';
  return 'Neutral';
}

function getCropCriticalWindow(cultivo) {
  const clean = String(cultivo || '').toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (clean.includes('maiz')) return 'VT-R2';
  if (clean.includes('soja')) return 'R3-R6';
  if (clean.includes('trigo') || clean.includes('cebada')) return 'floracion y llenado';
  if (clean.includes('girasol')) return 'R4-R6';
  return 'periodo critico';
}

function buildGenericAdvisory(infoText) {
  const d = window.ENSO_DATA || { fase:'neutro', label:'Neutro' };
  const status = infoText ? 'AgroENSO departamental pendiente' : 'ENSO general activo';
  const faseTxt = d.label || 'Neutro';
  const faseNote = d.fase === 'nina'
    ? 'Priorizar lectura de reserva util y riesgo de deficit en floracion.'
    : d.fase === 'nino'
      ? 'Vigilar excesos, anegamiento y ventanas operativas luego de lluvias.'
      : 'Usar la reserva del perfil y el pronostico corto como senal principal.';

  return {
    status,
    tone: infoText ? 'warn' : 'neutral',
    title: `Lectura climatica: ${faseTxt}`,
    summary: infoText || faseNote,
    dashboardText: `${status}. ${faseNote}`,
    bullets: [
      'Interpretacion regional, no reemplaza el balance hidrico del lote.',
      faseNote,
      'Completar ubicacion y cultivo permite activar la lectura historica por departamento.'
    ]
  };
}

function buildDetailedAdvisory(activeLote, impactosOrdenados, currentFaseDb, cultivo) {
  const current = impactosOrdenados.find(i => i.fase_enso === currentFaseDb) || impactosOrdenados[0];
  const dev = current ? parseFloat(current.rend_vs_promedio_pct) : 0;
  const devStr = (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%';
  const faseTxt = faseDbToLabel(currentFaseDb);
  const critico = getCropCriticalWindow(cultivo);
  const depto = activeLote?.data?.depto_nombre || 'la zona';
  const significativo = !!current?.significativo;

  let tone = 'neutral';
  let summary = `En ${depto}, ${cultivo} se comporto cerca del promedio historico bajo fase ${faseTxt} (${devStr}).`;
  let manejo = `Mantener el rendimiento objetivo atado a reserva util, pronostico corto y avance del cultivo.`;
  let hidrico = `Monitorear especialmente ${critico}, donde el cultivo expresa mejor el impacto hidrico.`;

  if (dev <= -10) {
    tone = 'risk';
    summary = `Senal de riesgo: en ${depto}, ${cultivo} rindio ${devStr} frente al promedio bajo fase ${faseTxt}.`;
    manejo = 'Bajar agresividad del rendimiento objetivo si el perfil no esta cargado; priorizar ambientes con mejor reserva.';
    hidrico = `Seguir de cerca deficit y dias de estres en ${critico}.`;
  } else if (dev <= -5) {
    tone = 'warn';
    summary = `Senal moderadamente penalizante: ${cultivo} muestra ${devStr} historico bajo fase ${faseTxt} en ${depto}.`;
    manejo = 'Ajustar expectativas por ambiente y evitar decisiones que dependan de lluvias oportunas.';
    hidrico = `Revisar cobertura hidrica antes de atravesar ${critico}.`;
  } else if (dev >= 10) {
    tone = 'opportunity';
    summary = `Senal favorable: ${cultivo} rindio ${devStr} frente al promedio bajo fase ${faseTxt} en ${depto}.`;
    manejo = 'Si el perfil acompana, sostener planteos de mayor potencial y revisar nutricion para no limitar respuesta.';
    hidrico = `Aprovechar la mejor oferta hidrica sin descuidar excesos o perdidas operativas.`;
  } else if (dev >= 5) {
    tone = 'opportunity';
    summary = `Senal levemente favorable: ${cultivo} muestra ${devStr} historico bajo fase ${faseTxt} en ${depto}.`;
    manejo = 'Mantener objetivo, pero validarlo con agua util y pronostico de corto plazo.';
    hidrico = `Cuidar ventanas de labor y seguimiento en ${critico}.`;
  }

  const sigNote = significativo
    ? 'El efecto aparece como estadisticamente significativo en la base AgroENSO.'
    : 'La senal historica no figura como estadisticamente significativa; usarla como contexto.';

  return {
    status: 'AgroENSO departamental activo',
    tone,
    title: `Lectura agronomica para ${cultivo}`,
    summary,
    dashboardText: `${faseTxt}: ${cultivo} ${devStr} historico en ${depto}. ${manejo}`,
    bullets: [hidrico, manejo, sigNote]
  };
}

function renderAdvisoryBox(advisory) {
  const toneCfg = {
    risk:        { color:'#C62828', bg:'rgba(201,74,42,.08)', border:'rgba(201,74,42,.25)' },
    warn:        { color:'#B87A20', bg:'rgba(184,122,32,.08)', border:'rgba(184,122,32,.25)' },
    opportunity: { color:'#1565C0', bg:'rgba(21,101,192,.08)', border:'rgba(21,101,192,.25)' },
    neutral:     { color:'#2A5A8C', bg:'rgba(42,90,140,.08)', border:'rgba(42,90,140,.25)' }
  };
  const cfg = toneCfg[advisory?.tone] || toneCfg.neutral;
  const bullets = (advisory?.bullets || []).map(b => `
    <div style="display:flex;gap:.45rem;align-items:flex-start">
      <span style="color:${cfg.color};font-weight:700">-</span>
      <span>${escapeHtml(b)}</span>
    </div>
  `).join('');

  return `
    <div style="margin-top:.8rem;padding:.75rem;border-radius:8px;border:1px solid ${cfg.border};background:${cfg.bg}">
      <div style="display:flex;justify-content:space-between;gap:.6rem;align-items:center;margin-bottom:.45rem">
        <div style="font-size:.78rem;font-weight:800;color:${cfg.color}">${escapeHtml(advisory?.title || 'Lectura agronomica')}</div>
        <div style="font-size:.62rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${cfg.color};white-space:nowrap">${escapeHtml(advisory?.status || 'ENSO')}</div>
      </div>
      <div style="font-size:.75rem;line-height:1.45;color:rgba(74,46,26,.78);margin-bottom:.5rem">${escapeHtml(advisory?.summary || '')}</div>
      <div style="display:flex;flex-direction:column;gap:.28rem;font-size:.72rem;line-height:1.35;color:rgba(74,46,26,.66)">
        ${bullets}
      </div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// PARSING DEL ARCHIVO ONI
// ─────────────────────────────────────────────────────────────────────────────

function parsearONI(texto) {
  const lineas  = texto.split("\n");
  const datos   = [];

  for (const linea of lineas) {
    const partes = linea.trim().split(/\s+/);
    if (partes.length < 4) continue;

    const [seas, yr] = partes;
    const anom = partes.length >= 5 ? partes[4] : partes[3];
    const anio   = parseInt(yr,   10);
    const anomF  = parseFloat(anom);

    if (!PERIODOS_ONI.includes(seas) || isNaN(anio) || isNaN(anomF)) continue;

    datos.push({ periodo: seas, anio, anom: anomF });
  }

  return datos;
}

function periodoAFecha(periodo, anio) {
  const mesIdx     = PERIODOS_ONI.indexOf(periodo);
  const mesCentral = ((mesIdx + 1) % 12) || 12;
  return new Date(anio, mesCentral - 1, 1);
}

// ─────────────────────────────────────────────────────────────────────────────
// FETCH NOAA CPC
// ─────────────────────────────────────────────────────────────────────────────

async function fetchONI() {
  const proxyUrl = window.AM_CONFIG?.ensoProxy;
  if (proxyUrl) {
    const proxyResp = await fetch(proxyUrl, { cache: "no-store" });
    if (proxyResp.ok) {
      const proxyJson = await proxyResp.json();
      if (Array.isArray(proxyJson.datos) && proxyJson.datos.length > 0) {
        return proxyJson.datos;
      }
      throw new Error("ENSO proxy sin registros ONI");
    }
  }

  const resp = await fetch(ONI_URL_TXT, { cache: "no-store" });
  if (!resp.ok) throw new Error(`NOAA CPC error ${resp.status}`);
  const texto = await resp.text();
  return parsearONI(texto);
}

// ─────────────────────────────────────────────────────────────────────────────
// CACHE LOCAL
// ─────────────────────────────────────────────────────────────────────────────

function leerCache() {
  try {
    const raw = localStorage.getItem(LS_CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (Date.now() - obj.ts > CACHE_TTL_MS) return null;
    if (!Array.isArray(obj.datos) || obj.datos.length === 0) return null;
    return obj;
  } catch (_) { return null; }
}

function escribirCache(datos) {
  if (!Array.isArray(datos) || datos.length === 0) return;
  try {
    localStorage.setItem(LS_CACHE_KEY, JSON.stringify({
      ts:    Date.now(),
      datos,
    }));
  } catch (_) {}
}

function limpiarCache() {
  try {
    localStorage.removeItem(LS_CACHE_KEY);
    localStorage.removeItem("am_enso_cache");
  } catch (_) {}
}

function clasificarFase(anom) {
  if (anom >= ONI_UMBRAL_NINYO) return "niño";
  if (anom <= ONI_UMBRAL_NINA)  return "niña";
  return "neutro";
}

function getFactorAjuste(fase) {
  switch (fase) {
    case "niño":   return AJUSTE_NINYO;
    case "niña":   return AJUSTE_NINA;
    default:       return AJUSTE_NEUTRO;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// API PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────

async function getFaseENSO(anio, mes) {
  // 1. Intentar consultar oni_cache desde Supabase en tiempo real
  if (typeof window !== "undefined" && window.AM_SB) {
    try {
      const { data, error } = await window.AM_SB.from('oni_cache').select('*').eq('id', 1).single();
      if (!error && data) {
        const localFase = mapDbFaseToLocal(data.fase_actual);
        return {
          fase:             localFase,
          oni:              parseFloat(data.oni_valor),
          periodo:          data.trimestre || '???',
          anio:             new Date(data.actualizado_en).getFullYear(),
          factorAjuste:     getFactorAjuste(localFase),
          fuente:           "supabase_db",
          datosDisponibles: true
        };
      }
    } catch (dbErr) {
      console.warn("[ENSO] Error cargando desde oni_cache DB, intentando NOAA...", dbErr);
    }
  }

  // 2. Fallback a NOAA CPC
  const ahora = new Date();
  const anioObj = anio ?? ahora.getFullYear();
  const mesObj  = mes  ?? (ahora.getMonth() + 1);

  let datos;
  let fuente = "noaa_cpc";
  const cache = leerCache();

  if (cache) {
    datos  = cache.datos;
    fuente = "cache";
  } else {
    try {
      datos = await fetchONI();
      if (!Array.isArray(datos) || datos.length === 0) throw new Error("NOAA CPC sin registros ONI parseables");
      escribirCache(datos);
    } catch (e) {
      return _fallbackENSO(anioObj, mesObj, e.message);
    }
  }

  const objetivo = new Date(anioObj, mesObj - 1, 15);
  const candidatos = datos.filter((d) => d.anio >= anioObj - 1 && d.anio <= anioObj + 1);

  if (!candidatos.length) {
    return _fallbackENSO(anioObj, mesObj, "Sin datos ONI para el año solicitado");
  }

  const conFecha = candidatos.map((d) => ({
    ...d,
    fecha: periodoAFecha(d.periodo, d.anio),
  }));
  conFecha.sort((a, b) => Math.abs(a.fecha - objetivo) - Math.abs(b.fecha - objetivo));

  const mejor = conFecha[0];
  const diffMeses = Math.abs(
    (mejor.fecha.getFullYear() - objetivo.getFullYear()) * 12 +
    (mejor.fecha.getMonth()   - objetivo.getMonth())
  );

  const advertencia = diffMeses > 3
    ? `Dato ONI del período ${mejor.periodo} ${mejor.anio} (${diffMeses} meses de diferencia). Usar con precaución.`
    : undefined;

  const fase = clasificarFase(mejor.anom);

  return {
    fase,
    oni:             mejor.anom,
    periodo:         mejor.periodo,
    anio:            mejor.anio,
    factorAjuste:    getFactorAjuste(fase),
    fuente,
    datosDisponibles: true,
    ...(advertencia ? { advertencia } : {}),
  };
}

function _fallbackENSO(anio, mes, motivo) {
  return {
    fase:             "neutro",
    oni:              NaN,
    periodo:          "???",
    anio,
    factorAjuste:     AJUSTE_NEUTRO,
    fuente:           "fallback",
    datosDisponibles: false,
    advertencia:      `ENSO no disponible temporalmente. Se calculó con fase neutra, sin ajuste de lluvia.`,
  };
}

function ajustarPrecipitacion(precipOriginal, fase) {
  const factor = 1 + getFactorAjuste(fase);
  const precipAjustada = precipOriginal.map((p) => +Math.max(0, p * factor).toFixed(1));
  return { precipAjustada, factor, fase };
}

function ajustarPrecipValor(precip, fase) {
  const factor = 1 + getFactorAjuste(fase);
  return +Math.max(0, precip * factor).toFixed(1);
}

async function getHistorialENSO(anioInicio, anioFin, mes = 10) {
  const cache = leerCache();
  let datos;

  if (cache) {
    datos = cache.datos;
  } else {
    try {
      datos = await fetchONI();
      if (!Array.isArray(datos) || datos.length === 0) throw new Error("NOAA CPC sin registros ONI parseables");
      escribirCache(datos);
    } catch (_) {
      const historial = [];
      for (let a = anioInicio; a <= anioFin; a++) {
        historial.push({ anio: a, fase: "neutro", oni: NaN });
      }
      return historial;
    }
  }

  const historial = [];
  for (let a = anioInicio; a <= anioFin; a++) {
    const objetivo = new Date(a, mes - 1, 15);
    const conFecha = datos
      .filter((d) => d.anio >= a - 1 && d.anio <= a)
      .map((d) => ({ ...d, fecha: periodoAFecha(d.periodo, d.anio) }));

    conFecha.sort((x, y) => Math.abs(x.fecha - objetivo) - Math.abs(y.fecha - objetivo));

    const mejor = conFecha[0];
    if (mejor) {
      historial.push({ anio: a, fase: clasificarFase(mejor.anom), oni: mejor.anom });
    } else {
      historial.push({ anio: a, fase: "neutro", oni: NaN });
    }
  }

  return historial;
}

function renderizarBadgeENSO(resultado) {
  const el = document.getElementById("enso-badge");
  if (!el) return;

  const colores = {
    "niño":   { bg: "#2A7A4A", icono: "🌊", label: "El Niño" },
    "niña":   { bg: "#C94A2A", icono: "💧", label: "La Niña" },
    "neutro": { bg: "#2A5A8C", icono: "➖", label: "Neutro" },
  };

  const cfg   = colores[resultado.fase] || colores.neutro;
  const ajPct = (resultado.factorAjuste >= 0 ? "+" : "") + (resultado.factorAjuste * 100).toFixed(0) + "%";
  const oniStr = isNaN(resultado.oni) ? "N/D" : resultado.oni.toFixed(2) + "°C";
  const fuenteStr = resultado.fuente === "fallback"
    ? " ⚠️ sin conexión"
    : ` · ${resultado.periodo} ${resultado.anio}`;

  el.innerHTML = `
    <div class="enso-badge"
         style="display:inline-flex;align-items:center;gap:6px;
                background:${cfg.bg};color:#fff;padding:4px 10px;
                border-radius:12px;font-size:12px;font-weight:700;"
         title="ONI: ${oniStr}${fuenteStr}">
      <span>${cfg.icono}</span>
      <span>${cfg.label}</span>
      <span style="opacity:0.85;font-weight:400">${ajPct} lluvia</span>
    </div>
    ${resultado.advertencia
      ? `<div class="enso-advertencia" style="font-size:11px;color:#B05B1A;margin-top:2px;">
           ⚠️ ${resultado.advertencia}
         </div>`
      : ""}
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// INTEGRACIÓN DE DATA DE RENDIMIENTOS (AgroENSO)
// ─────────────────────────────────────────────────────────────────────────────

async function amEnsoGetImpacto(provinciaId, deptoId, cultivo, fechaSiembraStr) {
  if (typeof window === "undefined" || !window.AM_SB) return null;
  const cultDb = mapCropToDb(cultivo, fechaSiembraStr);
  if (!cultDb) return null;

  const { data, error } = await window.AM_SB.from('enso_rendimiento')
    .select('fase_enso, rend_promedio_kgha, rend_general_kgha, rend_vs_promedio_pct, significativo, n_campanas')
    .eq('provincia_id', provinciaId)
    .eq('depto_id', deptoId)
    .eq('cultivo', cultDb);

  if (error) {
    console.error('[ENSO] Error consultando enso_rendimiento:', error);
    return null;
  }
  return data;
}

function renderStandardProbabilities(container, infoText) {
  const d = window.ENSO_DATA || { fase:'neutro', label:'Neutro', prob_nino:15, prob_neutro:55, prob_nina:30, sinopsis:'Cargando...', ts:null };
  const colors = { nino:'#2A7A4A', neutro:'#2A5A8C', nina:'#C94A2A' };
  const icons  = { nino:'🌧️', neutro:'⚖️', nina:'☀️' };
  const col    = colors[d.fase] || colors.neutro;
  const advisory = buildGenericAdvisory(infoText);
  window.AM_ENSO_ADVISORY = advisory;

  const barra = (label, pct, color) => `
    <div style="margin-bottom:.5rem">
      <div style="display:flex;justify-content:space-between;font-size:.72rem;margin-bottom:.2rem">
        <span>${label}</span><span style="font-weight:700">${pct}%</span>
      </div>
      <div style="height:8px;background:rgba(74,46,26,.08);border-radius:4px">
        <div style="height:100%;width:${pct}%;background:${color};border-radius:4px;transition:width .5s"></div>
      </div>
    </div>`;

  let html = `
    <div style="display:flex;align-items:center;gap:.8rem;padding:.8rem;background:${col}18;border-radius:10px;border:1px solid ${col}44;margin-bottom:.8rem">
      <div style="font-size:2rem">${icons[d.fase]}</div>
      <div>
        <div style="font-size:1rem;font-weight:700;color:${col}">${icons[d.fase]} ${d.label}</div>
        <div style="font-size:.73rem;color:rgba(74,46,26,.55);margin-top:.2rem">Estado actual del ENSO · Fuente: NOAA/CPC</div>
      </div>
    </div>
    ${barra('🌧️ El Niño', d.prob_nino, '#2A7A4A')}
    ${barra('⚖️ Neutro', d.prob_neutro, '#2A5A8C')}
    ${barra('☀️ La Niña', d.prob_nina, '#C94A2A')}
  `;

  if (infoText) {
    html += `
      <div style="margin-top:.6rem;font-size:.74rem;color:#b05b1a;background:#fef7e0;padding:.5rem;border-radius:6px;line-height:1.3">
        💡 ${infoText}
      </div>
    `;
  } else {
    html += `
      <div style="margin-top:.7rem;font-size:.75rem;color:rgba(74,46,26,.6);font-style:italic;line-height:1.5">
        ${d.sinopsis.slice(0,250)}${d.sinopsis.length>250?'...':''}
      </div>
    `;
  }

  html += renderAdvisoryBox(advisory);
  html += renderENSOTimeline({ limit: 9 });
  container.innerHTML = html;
  if (typeof amEnsoUpdateMacroCard === 'function') {
    amEnsoUpdateMacroCard();
  }
}

async function amEnsoRenderDetailedPanel() {
  const container = document.getElementById('enso-panel');
  if (!container) return;

  const activeLote = (typeof window !== "undefined" && typeof window.amGetLoteActivo === 'function')
    ? window.amGetLoteActivo()
    : null;

  // Render inmediato ENSO v2 para no bloquear ni mostrar alerta crema
  if (typeof window.renderENSO === 'function') {
    window.renderENSO();
  }

  if (!activeLote || !activeLote.data) {
    if (typeof window.renderENSO !== 'function') renderStandardProbabilities(container);
    return;
  }

  let provId = parseInt(activeLote.data.provincia_id, 10);
  let deptoId = parseInt(activeLote.data.depto_id, 10);
  const cultivo = activeLote.data.cultivo || 'Soja';
  const fechaSiembra = activeLote.data.fechaSiembraConf || activeLote.data.fechaSiembraPlan || activeLote.data.fechaSiembra || '';

  // ── Auto-geolocalización silenciosa en background usando coordenadas (string, array u objeto) ──
  if ((isNaN(provId) || isNaN(deptoId)) && activeLote.data.coord && !activeLote._ensoGeoIntentado) {
    activeLote._ensoGeoIntentado = true;
    let coordsParsed = null;
    if (typeof window.parsCoord === 'function') {
      coordsParsed = window.parsCoord(activeLote.data.coord);
    } else if (typeof activeLote.data.coord === 'string' && activeLote.data.coord.includes(',')) {
      const parts = activeLote.data.coord.split(',').map(s => parseFloat(s.trim()));
      if (Number.isFinite(parts[0]) && Number.isFinite(parts[1])) coordsParsed = parts;
    } else if (Array.isArray(activeLote.data.coord) && activeLote.data.coord.length >= 2) {
      coordsParsed = [parseFloat(activeLote.data.coord[0]), parseFloat(activeLote.data.coord[1])];
    }
    if (coordsParsed && Number.isFinite(coordsParsed[0]) && Number.isFinite(coordsParsed[1])) {
      const [lat, lon] = coordsParsed;
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`, {
          headers: { 'User-Agent': 'AgroMotor/2.0' }
        });
        const d = await r.json();
        const a = d.address || {};
        const prov = a.state || '';
        const stripAcc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const cleanState = prov.replace(/Provincia de/i, '').replace(/Provincia/i, '').trim();
        const cleanCounty = (a.county || a.state_district || a.city || a.town || a.village || '')
          .replace(/Departamento/i, '')
          .replace(/Partido de/i, '')
          .replace(/Partido/i, '')
          .replace(/Comuna de/i, '')
          .replace(/Comuna/i, '')
          .trim();

        if (cleanState && cleanCounty && typeof window.AM_SB !== 'undefined') {
          let match = null;
          for (const [st, co] of [[cleanState, cleanCounty], [stripAcc(cleanState), stripAcc(cleanCounty)]]) {
            const { data, error } = await window.AM_SB.from('enso_rendimiento')
              .select('provincia_id, depto_id, provincia_nombre, depto_nombre')
              .ilike('provincia_nombre', '%' + st + '%')
              .ilike('depto_nombre', '%' + co + '%')
              .limit(1);
            if (!error && data && data.length > 0) { match = data[0]; break; }
          }

          if (match) {
            activeLote.data.provincia_id = match.provincia_id;
            activeLote.data.depto_id = match.depto_id;
            activeLote.data.provincia_nombre = match.provincia_nombre;
            activeLote.data.depto_nombre = match.depto_nombre;

            provId = match.provincia_id;
            deptoId = match.depto_id;

            if (typeof window.amGuardarLotesEstado === 'function') {
              window.amGuardarLotesEstado();
            }
            if (typeof window.renderENSO === 'function') {
              window.renderENSO();
            }
            if (typeof amEnsoUpdateMacroCard === 'function') {
              amEnsoUpdateMacroCard();
            }
          }
        }
      } catch (err) {
        console.warn('[ENSO Auto-Geocoding] Error:', err);
      }
    }
  }

  // Si está activo ENSO v2 (hidrico.js), no sobreescribir con el panel viejo
  if (typeof window.renderENSO === 'function') {
    window.renderENSO();
    return;
  }

  if (isNaN(provId) || isNaN(deptoId)) {
    const msg = activeLote.data.coord ? '' : 'Ubicá el lote en el mapa para activar lecturas geolocalizadas.';
    renderStandardProbabilities(container, msg);
    return;
  }

  const cultDb = mapCropToDb(cultivo, fechaSiembra);
  if (!cultDb) {
    renderStandardProbabilities(container, `AgroENSO no cuenta con datos de rendimiento para el cultivo de ${cultivo}.`);
    return;
  }

  container.innerHTML = '<div style="text-align:center;padding:1.5rem;color:rgba(74,46,26,.35);font-size:.85rem">⟳ Cargando desvíos de AgroENSO...</div>';
  
  let impactos = null;
  try {
    impactos = await amEnsoGetImpacto(provId, deptoId, cultivo, fechaSiembra);
  } catch (err) {
    console.warn('[ENSO] Error fetching impact data:', err);
  }

  if (!impactos || impactos.length === 0) {
    renderStandardProbabilities(container, `No se encontraron datos históricos de AgroENSO para la combinación de zona y el cultivo ${cultivo}.`);
    return;
  }

  const order = ['ElNino', 'Neutral', 'LaNina'];
  const sorted = order.map(fase => impactos.find(i => i.fase_enso === fase)).filter(Boolean);

  const currentFaseDb = faseLocalToDb(window.ENSO_DATA?.fase);
  const deptoNombre = activeLote.data.depto_nombre || 'zona';
  const provNombre = activeLote.data.provincia_nombre || '';
  const advisory = buildDetailedAdvisory(activeLote, sorted, currentFaseDb, cultivo);
  window.AM_ENSO_ADVISORY = advisory;

  let html = `
    <div style="font-size: .83rem; font-weight: 600; color: var(--earth); margin-bottom: .6rem; text-align: center">
      Tendencia Histórica para ${cultivo} en ${deptoNombre}${provNombre ? ', ' + provNombre : ''}
    </div>
    <div style="display:flex; flex-direction:column; gap:.6rem; margin-bottom:.8rem">
  `;

  sorted.forEach(imp => {
    const dev = parseFloat(imp.rend_vs_promedio_pct);
    const isCurrent = imp.fase_enso === currentFaseDb;
    const isSig = imp.significativo;
    const label = imp.fase_enso === 'ElNino' ? '🌧️ El Niño' : imp.fase_enso === 'LaNina' ? '☀️ La Niña' : '⚖️ Neutro';
    
    let barColor = '#757575';
    if (dev > 5) barColor = '#1565C0';
    else if (dev < -5) barColor = '#C62828';

    const devStr = (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%';
    const maxVisualDev = 30;
    const pctWidth = Math.min(100, Math.max(5, (Math.abs(dev) / maxVisualDev) * 100));

    const currentStyle = isCurrent 
      ? `border: 2px solid var(--amber); box-shadow: 0 0 8px rgba(232,184,75,.4); background: var(--white); font-weight: 700;` 
      : `border: 1px solid rgba(60,34,16,.08); background: rgba(255,255,255,.4);`;

    html += `
      <div style="padding: .6rem; border-radius: 8px; ${currentStyle} transition: all 0.3s">
        <div style="display:flex; justify-content:space-between; font-size:.78rem; margin-bottom:.3rem">
          <span>
            ${isCurrent ? '<b>👉 ' : ''}${label}${isCurrent ? '</b>' : ''}
            ${isSig ? '<span style="color:var(--amber); font-weight:bold" title="Efecto estadísticamente significativo (Wilcoxon p < 0.05)">★</span>' : ''}
          </span>
          <span style="font-weight:700; color: ${barColor}">${devStr}</span>
        </div>
        <div style="height: 10px; background: rgba(74,46,26,.05); border-radius: 5px; position: relative; overflow: hidden">
          <div style="height: 100%; width: ${pctWidth}%; background: ${barColor}; border-radius: 5px; margin-left: ${dev < 0 ? 'auto' : '0'}; transition: width 0.6s"></div>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:.67rem; color:rgba(74,46,26,.5); margin-top:.2rem">
          <span>Promedio: ${Math.round(imp.rend_promedio_kgha)} kg/ha</span>
          <span>Campañas: ${imp.n_campanas || 0}</span>
        </div>
      </div>
    `;
  });

  html += renderAdvisoryBox(advisory);

  html += `
    </div>
    <div style="font-size: .68rem; color: rgba(74,46,26,.5); line-height: 1.4; text-align: center; font-style: italic; border-top: 1px dashed rgba(60,34,16,.1); padding-top: .5rem">
      Fuente: <b>AgroENSO</b> (Monzon et al. 2026). Desvíos ajustados por tecnología.<br>
      * La estrella (★) indica un efecto estadísticamente significativo.
    </div>
  `;

  container.innerHTML = html;
  if (typeof amEnsoUpdateMacroCard === 'function') {
    amEnsoUpdateMacroCard();
  }
}

function amEnsoUpdateMacroCard() {
  const card = document.getElementById('dash-enso-info');
  const badge = document.getElementById('dash-enso-badge');
  const text = document.getElementById('dash-enso-text');
  if (!card || !badge || !text) return;

  const d = window.ENSO_DATA;
  if (!d || !d.fase) {
    card.classList.add('hidden');
    return;
  }

  card.classList.remove('hidden');

  const colors = { nino:'#2A7A4A', neutro:'#2A5A8C', nina:'#C94A2A' };
  const icons  = { nino:'🌧️', neutro:'⚖️', nina:'☀️' };
  const col    = colors[d.fase] || colors.neutro;

  badge.style.background = col;
  badge.textContent = `${icons[d.fase]} ${d.label}`;
  
  const oniStr = d.oni_valor != null && !isNaN(d.oni_valor) ? `${d.oni_valor.toFixed(2)} °C` : 'N/D';
  const advisory = window.AM_ENSO_ADVISORY || buildGenericAdvisory();
  text.innerHTML = `
    <div>Anomalía ONI: <b>${oniStr}</b> (${d.trimestre || '—'}). <b>${escapeHtml(advisory.status)}</b></div>
    <div style="margin-top:.18rem;line-height:1.35;color:#4b5563">${escapeHtml(advisory.dashboardText || advisory.summary || '')}</div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORTS
// ─────────────────────────────────────────────────────────────────────────────

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    getFaseENSO,
    getHistorialENSO,
    ajustarPrecipitacion,
    ajustarPrecipValor,
    getFactorAjuste,
    limpiarCache,
    renderizarBadgeENSO,
    getENSOProbabilidades,
    getENSOProbabilidadesSync,
    parseENSOProbabilities,
    ensoGetOutlookCampania,
    renderENSOTimeline,
    renderENSOMonthlyOutlook,
    AJUSTE_NINYO,
    AJUSTE_NEUTRO,
    AJUSTE_NINA,
    ONI_UMBRAL_NINYO,
    ONI_UMBRAL_NINA,
    mapCropToDb,
    mapDbFaseToLocal,
    _buildDetailedAdvisory: buildDetailedAdvisory,
    _faseLocalToDb: faseLocalToDb,
    _parsearONI:     parsearONI,
    _parseENSOProbabilities: parseENSOProbabilities,
    _clasificarFase: clasificarFase,
    _periodoAFecha:  periodoAFecha,
  };
} else if (typeof window !== "undefined") {
  window.ENSO = {
    getFaseENSO,
    getHistorialENSO,
    ajustarPrecipitacion,
    ajustarPrecipValor,
    getFactorAjuste,
    limpiarCache,
    renderizarBadgeENSO,
    getENSOProbabilidades,
    getENSOProbabilidadesSync,
    parseENSOProbabilities,
    ensoGetOutlookCampania,
    renderENSOTimeline,
    renderENSOMonthlyOutlook,
    AJUSTE_NINYO,
    AJUSTE_NEUTRO,
    AJUSTE_NINA,
  };
  window.amEnsoGetImpacto = amEnsoGetImpacto;
  window.amEnsoRenderDetailedPanel = amEnsoRenderDetailedPanel;
  window.amEnsoUpdateMacroCard = amEnsoUpdateMacroCard;
  window.amEnsoGetProbabilidades = getENSOProbabilidades;
  window.amEnsoGetProbabilidadesSync = getENSOProbabilidadesSync;
  window.amEnsoGetOutlookCampania = ensoGetOutlookCampania;
  window.amEnsoRenderTimeline = renderENSOTimeline;
  window.amEnsoRenderMonthlyOutlook = renderENSOMonthlyOutlook;
}

})();
