// ════════════════════════════════════════════════════════
// AGROMOTOR — cultivares-extra.js
// Comparador lado a lado · Stress test hídrico
// GDD y floración estimada · Densidad de siembra
// ════════════════════════════════════════════════════════

(function() {
  window.AM = window.AM || {};
  window.AM.cultivaresExtra = {};

let CV_COMP_SELECCIONADOS = [];

function _cvEstimarCicloDias(cultivo, gm) {
  const g = String(gm || '').toLowerCase();
  if (cultivo === 'Soja') {
    if (g.includes('ii')) return { flor: 42, mad: 108 };
    if (g.includes('iii corto')) return { flor: 46, mad: 114 };
    if (g.includes('iii')) return { flor: 50, mad: 120 };
    if (g.includes('iv corto')) return { flor: 54, mad: 126 };
    if (g.includes('iv')) return { flor: 58, mad: 133 };
    if (g.includes('v corto')) return { flor: 63, mad: 140 };
    if (g.includes('v largo') || g.includes('v ')) return { flor: 68, mad: 148 };
    if (g.includes('vi')) return { flor: 74, mad: 156 };
    return { flor: 80, mad: 165 };
  }
  if (cultivo === 'Maíz') {
    if (g.includes('precoz')) return { flor: 62, mad: 128 };
    if (g.includes('tard')) return { flor: 74, mad: 148 };
    return { flor: 68, mad: 138 };
  }
  if (cultivo === 'Trigo' || cultivo === 'Cebada') {
    if (g.includes('corto')) return { flor: 82, mad: 122 };
    if (g.includes('largo') || g.includes('ii')) return { flor: 102, mad: 146 };
    return { flor: 92, mad: 134 };
  }
  if (cultivo === 'Girasol') {
    if (g.includes('precoz')) return { flor: 64, mad: 115 };
    if (g.includes('tard')) return { flor: 76, mad: 132 };
    return { flor: 70, mad: 124 };
  }
  if (cultivo === 'Sorgo') {
    if (g.includes('corto')) return { flor: 58, mad: 108 };
    if (g.includes('largo')) return { flor: 76, mad: 134 };
    return { flor: 67, mad: 120 };
  }
  return { flor: 65, mad: 130 };
}

function _cvSumarDiasTxt(fechaStr, dias) {
  if (!fechaStr) return '—';
  const base = new Date(fechaStr + 'T12:00:00');
  if (isNaN(base.getTime())) return '—';
  const f = new Date(base.getTime() + dias * 86400000);
  return f.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
}

function cvAgregarComparador(nombre) {
  const cultivo = (typeof gv === 'function' ? gv('cv-cultivo') : (document.getElementById('cv-cultivo') && document.getElementById('cv-cultivo').value)) || 'Soja';
  const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  const propios = (lote && lote.data && Array.isArray(lote.data.cultivaresPropios)) ? lote.data.cultivaresPropios : [];
  const pool = [...(CV_DB[cultivo] || []), ...propios.map(p => Object.assign({ rend: 105, est: 'A', san: 4, camp: 1, zonas: [], nota: 'Cultivar propio' }, p))];
  const c = pool.find(x => x.nombre === nombre);
  if (!c) return;
  const idx = CV_COMP_SELECCIONADOS.findIndex(x => x.nombre === nombre);
  if (idx >= 0) {
    CV_COMP_SELECCIONADOS.splice(idx, 1);
    const btn = document.getElementById(`btn-comp-${nombre.replace(/\s/g,'_')}`);
    if (btn) { btn.classList.remove('active'); btn.textContent = '⚖️ Comparar'; }
  } else {
    if (CV_COMP_SELECCIONADOS.length >= 3) {
      const viejo = CV_COMP_SELECCIONADOS.shift();
      const bv = document.getElementById(`btn-comp-${viejo.nombre.replace(/\s/g,'_')}`);
      if (bv) { bv.classList.remove('active'); bv.textContent = '⚖️ Comparar'; }
    }
    CV_COMP_SELECCIONADOS.push(c);
    const btn = document.getElementById(`btn-comp-${nombre.replace(/\s/g,'_')}`);
    if (btn) { btn.classList.add('active'); btn.textContent = '✓ En comparador'; }
  }
  const card = document.getElementById('cv-comp-card');
  const cont = document.getElementById('cv-comp-content');
  if (!card || !cont) return;
  if (CV_COMP_SELECCIONADOS.length >= 2) {
    cvRenderComparador();
  } else if (CV_COMP_SELECCIONADOS.length === 1) {
    card.classList.remove('hidden');
    cont.innerHTML = `<div style="text-align:center;padding:1.1rem;color:rgba(237,224,196,.72);font-size:.82rem">⚖️ Seleccionaste <strong>1/3</strong> (${CV_COMP_SELECCIONADOS[0].nombre}). Tocá <strong>Comparar</strong> en 1 o 2 materiales más del ranking.</div>`;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else {
    card.classList.add('hidden');
  }
}

function cvCerrarComparador() {
  CV_COMP_SELECCIONADOS = [];
  const card = document.getElementById('cv-comp-card');
  if (card) card.classList.add('hidden');
  document.querySelectorAll('[id^="btn-comp-"]').forEach(btn => {
    btn.classList.remove('active');
    btn.textContent = '⚖️ Comparar';
  });
}

function cvRenderComparador() {
  const items = CV_COMP_SELECCIONADOS.slice(0, 3);
  if (items.length < 2) return;
  const cultivo = (document.getElementById('cv-cultivo') && document.getElementById('cv-cultivo').value) || 'Soja';
  const fechaStr = (document.getElementById('cv-fecha') && document.getElementById('cv-fecha').value) || new Date().toISOString().slice(0, 10);
  const estLabel = { 'A':'🟢 Alta', 'B':'🟡 Media', 'C':'🔴 Baja' };
  const estN = e => e === 'A' ? 3 : e === 'B' ? 2 : 1;
  const sanStars = n => '★'.repeat(n || 3) + '☆'.repeat(5 - (n || 3));

  const maxRend = Math.max(...items.map(x => x.rend || 100));
  const maxSan  = Math.max(...items.map(x => x.san || 0));
  const maxEst  = Math.max(...items.map(x => estN(x.est)));
  const maxCamp = Math.max(...items.map(x => x.camp || 0));

  const row = (label, vals, bestIdxCheck) => `<tr>
    <td style="font-weight:600;color:rgba(237,224,196,.72)">${label}</td>
    ${vals.map((v, i) => `<td style="text-align:center" class="${bestIdxCheck && bestIdxCheck(items[i]) ? 'cv-comp-best' : ''}">${v}</td>`).join('')}
  </tr>`;

  const ciclos = items.map(x => _cvEstimarCicloDias(cultivo, x.gm));
  const labelFlor = cultivo === 'Maíz' ? 'Floración est. (VT/R1)' : (cultivo === 'Trigo' || cultivo === 'Cebada') ? 'Espigazón est.' : 'Floración est. (R1)';

  // Ganador compuesto
  const puntajes = items.map(x => (x.rend || 100) + estN(x.est) * 4 + (x.san || 3) * 3 + (x.spiro === 'Alta' ? 5 : 0));
  const bestIdx = puntajes.indexOf(Math.max(...puntajes));
  const ganador = items[bestIdx];
  const minFlor = Math.min(...ciclos.map(c => c.flor));
  const maxFlor = Math.max(...ciclos.map(c => c.flor));
  const difFlor = maxFlor - minFlor;
  const notaMix = difFlor >= 6
    ? ` Además, escalonan floración <strong>${difFlor} días</strong> entre sí: buena combinación para un <strong>Mix de GMs</strong>.`
    : '';

  const headerGrads = [
    'linear-gradient(135deg,#1E5B36,#2E7D4A)',
    'linear-gradient(135deg,#1A3A6C,#2A5A8C)',
    'linear-gradient(135deg,#5A3E14,#8A6220)'
  ];

  const html = `
    <div style="display:grid;grid-template-columns:160px repeat(${items.length},1fr);gap:.5rem;margin-bottom:.75rem;align-items:stretch">
      <div style="display:flex;align-items:flex-end;font-size:.7rem;color:rgba(237,224,196,.55);padding-bottom:.3rem">Siembra ref.: ${fechaStr.split('-').reverse().join('/')}</div>
      ${items.map((x, i) => `
        <div style="background:${headerGrads[i]};border-radius:10px;padding:.7rem;text-align:center;color:#fff;border:1px solid rgba(255,255,255,.15)">
          <div style="font-size:.58rem;opacity:.78;text-transform:uppercase;letter-spacing:.1em">Opción ${String.fromCharCode(65 + i)}</div>
          <div style="font-weight:800;font-size:.86rem;margin-top:.12rem">${x.nombre}</div>
          <div style="font-size:.69rem;opacity:.82">${x.empresa} · ${x.gm}</div>
        </div>`).join('')}
    </div>
    <div style="overflow-x:auto">
      <table class="cv-comp-tbl">
        <thead><tr>
          <th style="text-align:left">Indicador</th>
          ${items.map(x => `<th style="text-align:center">${x.nombre}</th>`).join('')}
        </tr></thead>
        <tbody>
          ${row('GM / Ciclo · Tecnología', items.map(x => `<strong>${x.gm}</strong> · ${x.tec}`))}
          ${row('Rendimiento relativo', items.map(x => `${x.rend}%`), x => x.rend === maxRend)}
          ${row('Estabilidad', items.map(x => estLabel[x.est] || x.est), x => estN(x.est) === maxEst)}
          ${row('Sanidad', items.map(x => sanStars(x.san)), x => x.san === maxSan)}
          ${items.some(x => x.gc) ? row('Calidad Panadera', items.map(x => x.gc || '—'), x => x.gc === 'GC1') : ''}
          ${items.some(x => x.spiro) ? row('Tol. Chicharrita / Spiroplasma', items.map(x => x.spiro || '—'), x => x.spiro === 'Alta') : ''}
          ${row(labelFlor, ciclos.map(c => `<strong>${_cvSumarDiasTxt(fechaStr, c.flor)}</strong> <span style="opacity:.65">(${c.flor}d)</span>`))}
          ${row('Madurez fisiológica est.', ciclos.map(c => `${_cvSumarDiasTxt(fechaStr, c.mad)} <span style="opacity:.65">(${c.mad}d)</span>`))}
          ${row('Campañas de validación', items.map(x => `${x.camp} camp.`), x => x.camp === maxCamp)}
        </tbody>
      </table>
    </div>
    <div style="display:grid;grid-template-columns:repeat(${items.length},1fr);gap:.55rem;margin-top:.75rem">
      ${items.map(x => `
        <div style="background:rgba(255,255,255,.04);border:1px solid rgba(109,191,130,.2);border-radius:9px;padding:.65rem">
          <div style="font-size:.72rem;font-weight:700;color:#A8E6BB;margin-bottom:.25rem">${x.nombre}</div>
          <div style="font-size:.72rem;color:rgba(237,224,196,.72);line-height:1.4">${x.nota || '—'}</div>
        </div>`).join('')}
    </div>
    <div class="alert info" style="margin-top:.75rem"><span class="ai">⚖️</span><div class="ac">
      <strong>Veredicto:</strong> <strong>${ganador.nombre}</strong> lidera el perfil técnico general.${notaMix}
    </div></div>`;

  const card = document.getElementById('cv-comp-card');
  const cont = document.getElementById('cv-comp-content');
  if (cont) cont.innerHTML = html;
  if (card) {
    card.classList.remove('hidden');
    setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 120);
  }
}

// ════════════════════════════════════════════════════════
// STRESS TEST HÍDRICO — Percentil 20 vs Promedio
// ════════════════════════════════════════════════════════
function _bhResolverCultivoActivo() {
  var raw = '';
  try {
    var lbl = document.getElementById('bh-lbl-cult');
    if (lbl && lbl.textContent && !/calculando/i.test(lbl.textContent)) raw = lbl.textContent.trim();
    if (!raw && typeof window.amGetLoteActivo === 'function') {
      var lote = window.amGetLoteActivo();
      var ctx = lote && typeof window.amGetContextoCampania === 'function'
        ? window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
        : null;
      raw = (ctx && ctx.cultivoLabel) || (lote && lote.data && lote.data.cultivo) || '';
    }
  } catch (_) {}
  if (!raw) raw = gv('s-cultivo') || 'Soja';
  if (typeof window.bhNormalizarCultivo === 'function') {
    return window.bhNormalizarCultivo(raw);
  }
  var clean = String(raw).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var map = { soja: 'Soja', maiz: 'Maíz', trigo: 'Trigo', cebada: 'Cebada', girasol: 'Girasol', sorgo: 'Sorgo' };
  var key = map[clean] || Object.keys(map).find(function(k) { return clean.indexOf(k) >= 0; });
  var canon = key ? map[key] : 'Soja';
  var tabla = window.BH_CULTIVOS || (typeof BH_CULTIVOS !== 'undefined' ? BH_CULTIVOS : null) || {};
  return { key: canon, cfg: tabla[canon] || tabla.Soja || { etcMin: 480, etcMax: 650, etcMed: 560, ky: 0.85, mmPorTon: 155 } };
}

function bhStressTest() {
  const resolved = _bhResolverCultivoActivo();
  const cultivo = resolved.key;
  const c = resolved.cfg;
  const rendObj = gi('bh-rend-obj') || 3.5;
  const aguaPerf = gi('bh-agua-perfil') || 120;
  const precipHist = gi('bh-precip-hist') || 580;
  const etcObj = Math.max(c.etcMin, Math.min(c.etcMax, c.mmPorTon * rendObj));
  const scenarios = [
    { label: 'Extremo seco', pct: 20, factor: .65, color: '#F07152', icon: '🔴' },
    { label: 'Año seco',     pct: 35, factor: .80, color: '#E8B84B', icon: '🟡' },
    { label: 'Promedio',     pct: 50, factor: 1.0, color: '#5AB4F0', icon: '🔵' },
    { label: 'Año húmedo',   pct: 65, factor: 1.18, color: '#4EC97E', icon: '🟢' },
    { label: 'Muy húmedo',   pct: 80, factor: 1.35, color: '#38B27A', icon: '💧' },
  ];
  const rows = scenarios.map(sc => {
    const prec = Math.round(precipHist * sc.factor);
    const aguaTot = aguaPerf + prec * .75;
    const eta = Math.min(aguaTot, etcObj);
    const rend = Math.max(0, rendObj * (1 - c.ky * Math.max(0, 1 - eta / etcObj)));
    const bw = Math.min(100, (rend / rendObj) * 100).toFixed(0);
    const cob = Math.min(100, (aguaTot / etcObj * 100)).toFixed(0);
    return `<tr>
      <td><div class="bh-st-lbl">${sc.icon} ${sc.label}</div><div class="bh-st-sub">Percentil ${sc.pct}</div></td>
      <td class="bh-st-mono">${prec} mm</td>
      <td class="bh-st-mono">${cob}%</td>
      <td style="min-width:130px">
        <div style="display:flex;align-items:center;gap:.5rem">
          <div class="bh-st-track">
            <div style="height:100%;width:${bw}%;background:${sc.color};border-radius:4px"></div>
          </div>
          <span class="bh-st-val" style="color:${sc.color}">${rend.toFixed(2)}</span>
        </div>
        <div class="bh-st-sub">${(rend / rendObj * 100).toFixed(0)}% del obj.</div>
      </td>
    </tr>`;
  }).join('');

  const stressEl = $('bh-stress');
  if (!stressEl) return;
  stressEl.innerHTML = `
    <div class="bh-subpanel">
      <div class="bh-subpanel-title">🧪 Stress Test hídrico — ${cultivo} · Objetivo ${rendObj.toFixed(1)} t/ha</div>
      <div style="overflow-x:auto"><table class="bh-stress-tbl">
        <thead><tr>
          <th style="text-align:left">Escenario</th>
          <th style="text-align:center">Precip.</th>
          <th style="text-align:center">Cobertura</th>
          <th style="text-align:left">Rend. (t/ha)</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div class="bh-subpanel-foot">
        Percentiles históricos NASA POWER 30 años · FAO Ky=${c.ky} · Agua útil perfil: ${aguaPerf} mm
      </div>
    </div>`;
  stressEl.classList.remove('hidden');
  stressEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ════════════════════════════════════════════════════════
// GDD Y FECHA DE FLORACIÓN ESTIMADA
// ════════════════════════════════════════════════════════
const GDD_CULTIVOS_FL = {
  Soja:    { base: 10, gddFlor: 620, gddMad: 1650, label: 'R1 · GM IV–V (ref.)' },
  Maíz:    { base:  8, gddFlor: 780, gddMad: 1500, label: 'VT/R1 · Intermedio (ref.)' },
  Trigo:   { base:  0, gddFlor: 900, gddMad: 1500, label: 'Espigazón · Intermedio' },
  Cebada:  { base:  0, gddFlor: 820, gddMad: 1380, label: 'Espigazón · Cervecera' },
  Girasol: { base:  6, gddFlor: 680, gddMad: 1200, label: 'R5 · Intermedio' },
  Sorgo:   { base: 10, gddFlor: 720, gddMad: 1400, label: 'Floración · Granífero' },
};
// GDD mensual histórico pampa núcleo (lat -33.5°)
const GDD_MES_B10 = [360, 305, 245, 140, 70, 24, 24, 52, 105, 195, 275, 345];
const GDD_MES_B8  = [420, 360, 305, 195, 115, 55, 55, 90, 155, 255, 335, 405];
const GDD_MES_B0  = [580, 520, 460, 360, 275, 210, 205, 240, 310, 415, 495, 560];

// Ventanas de siembra típicas pampa argentina (meses 0-based)
const GDD_ESTACION = {
  Soja:    { meses: [9, 10, 11, 0, 1],    label: 'Oct–Feb' },
  Maíz:    { meses: [8, 9, 10, 11, 0, 1], label: 'Sep–Feb' },
  Trigo:   { meses: [4, 5, 6],            label: 'May–Jul' },
  Cebada:  { meses: [4, 5, 6],            label: 'May–Jul' },
  Girasol: { meses: [9, 10, 11],          label: 'Oct–Dic' },
  Sorgo:   { meses: [9, 10, 11, 0, 1],    label: 'Oct–Feb' },
};

function bhCalcularGDD() {
  const cultivo  = _bhResolverCultivoActivo().key;
  const fechaStr = gv('bh-fecha') || new Date().toISOString().split('T')[0];
  const cfg = GDD_CULTIVOS_FL[cultivo] || GDD_CULTIVOS_FL.Soja;
  const fechaSiem = new Date(fechaStr + 'T12:00:00');
  if (isNaN(fechaSiem.getTime())) return;
  const mesIni = fechaSiem.getMonth();
  const diaIni = fechaSiem.getDate();
  // Ajuste térmico latitudinal respecto a Zona Núcleo (-33.5°): más cálido al norte (Entre Ríos/NEA), más fresco al sur
  let factorLat = 1.0;
  try {
    const ctxLat = typeof window._ghdResolverContexto === 'function' ? window._ghdResolverContexto() : null;
    if (ctxLat && Number.isFinite(ctxLat.lat)) {
      factorLat = Math.max(0.84, Math.min(1.22, 1 + (ctxLat.lat - (-33.5)) * 0.032));
    }
  } catch (_) {}
  const tab = cfg.base >= 10 ? GDD_MES_B10 : cfg.base >= 8 ? GDD_MES_B8 : GDD_MES_B0;
  let gddAcum = 0, mesAct = mesIni, diasAcum = 0;
  while (gddAcum < cfg.gddFlor && diasAcum < 365) {
    const dm = new Date(fechaSiem.getFullYear(), mesAct + 1, 0).getDate();
    const diasDispMes = mesAct === mesIni ? (dm - diaIni + 1) : dm;
    const gddMes = tab[mesAct % 12] * factorLat;
    const gddDisp = gddMes * (diasDispMes / dm);
    if (gddAcum + gddDisp >= cfg.gddFlor) {
      const falta = Math.max(0, cfg.gddFlor - gddAcum);
      const diasNecesarios = Math.max(1, Math.round((falta / gddDisp) * diasDispMes));
      diasAcum += diasNecesarios;
      gddAcum = cfg.gddFlor;
      break;
    }
    gddAcum += gddDisp;
    diasAcum += diasDispMes;
    mesAct++;
  }
  const fechaFlor = new Date(fechaSiem);
  fechaFlor.setDate(fechaFlor.getDate() + diasAcum);
  const mesFlor = fechaFlor.getMonth();
  const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const riesgoCalor  = [0, 1, 11].includes(mesFlor);
  const riesgoHelada = [5, 6, 7].includes(mesFlor);
  const estacion = GDD_ESTACION[cultivo];
  const fueraEstacion = estacion && !estacion.meses.includes(mesIni);

  const gddEl = $('bh-gdd'); if (!gddEl) return;
  gddEl.innerHTML = `
    <div class="bh-subpanel">
      <div class="bh-subpanel-title">📅 Floración estimada — ${cultivo} (GDD base ${cfg.base}°C · ${cfg.label})</div>
      ${fueraEstacion ? `<div class="alert warn" style="margin-bottom:.7rem"><span class="ai">⚠️</span><div class="ac"><strong>Fecha fuera de la época de siembra típica</strong> — ${cultivo} se siembra normalmente entre ${estacion.label} en la región pampeana.</div></div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem;margin-bottom:.75rem">
        <div class="bh-gdd-card">
          <div class="bh-gdd-k">Siembra</div>
          <div class="bh-gdd-v">${fechaSiem.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}</div>
        </div>
        <div class="bh-gdd-card is-accent">
          <div class="bh-gdd-k">Floración estimada</div>
          <div class="bh-gdd-v" style="color:#E8B84B">${fechaFlor.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}</div>
          <div class="bh-gdd-s">${diasAcum} días · ${cfg.gddFlor} GDD</div>
        </div>
        <div class="bh-gdd-card">
          <div class="bh-gdd-k">Mes de floración</div>
          <div class="bh-gdd-v" style="color:#7AAEF5">${meses[mesFlor]}</div>
        </div>
      </div>
      ${riesgoCalor ? `<div class="alert danger"><span class="ai">🌡️</span><div class="ac"><strong>Riesgo de estrés térmico en floración</strong> — ${meses[mesFlor]} tiene alta frecuencia histórica de días con T°&gt;35°C. El estrés térmico en floración puede reducir fijación de granos 30–60%. Considerá anticipar la siembra.</div></div>` : ''}
      ${riesgoHelada ? `<div class="alert warn"><span class="ai">❄️</span><div class="ac"><strong>Posible exposición a heladas</strong> — floración en ${meses[mesFlor]} tiene riesgo de heladas en zonas del sur pampeano.</div></div>` : ''}
      ${!riesgoCalor && !riesgoHelada ? `<div class="alert ok"><span class="ai">✅</span><div class="ac"><strong>Ventana de floración favorable</strong> — ${meses[mesFlor]} se ubica fuera de los períodos históricos de mayor estrés térmico y heladas en la región pampeana.</div></div>` : ''}
      <div class="bh-subpanel-foot">GDD calculados con promedios NASA POWER 1991–2020 · Zona pampeana núcleo · Abrí <strong>Fenología</strong> para la curva térmica diaria de tu lote.</div>
    </div>`;
  gddEl.classList.remove('hidden');
  gddEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ── DENSIDAD DE SIEMBRA — dsRender() ─────────────────────
// Parámetros de densidad por cultivo (plantas/ha objetivo)
const DS_PARAMS = {
  Soja:    { minPl: 250000, maxPl: 380000, optPl: 300000, gmNombre: 'semi-determinate',
             pmsRef: 155, surcosPre: [0.52, 0.38, 0.70] },
  Maíz:    { minPl:  60000, maxPl:  95000, optPl:  75000, gmNombre: 'ciclo largo/medio',
             pmsRef: 320, surcosPre: [0.52, 0.70, 0.80] },
  Trigo:   { minPl: 180, maxPl: 350, optPl: 250, esPiePm2: true,
             pmsRef: 38,  surcosPre: [0.175, 0.19, 0.20, 0.23] },
  Girasol: { minPl:  40000, maxPl:  65000, optPl:  50000, gmNombre: 'std',
             pmsRef: 80,  surcosPre: [0.52, 0.70, 0.80] },
  Sorgo:   { minPl: 100000, maxPl: 200000, optPl: 150000, gmNombre: 'std',
             pmsRef: 25,  surcosPre: [0.52, 0.70] },
  Cebada:  { minPl: 200, maxPl: 350, optPl: 270, esPiePm2: true,
             pmsRef: 42,  surcosPre: [0.175, 0.19, 0.20] },
};

window.dsRender = function() {
  const resEl  = document.getElementById('ds-res');
  if (!resEl) return;

  const surco  = parseFloat(document.getElementById('ds-surco')?.value) || 0.52;
  const pms    = parseFloat(document.getElementById('ds-pms')?.value)   || 35;
  const cultivo= document.getElementById('cv-cultivo')?.value || document.getElementById('s-cultivo')?.value || 'Soja';
  const germ   = 0.92;  // germinación estándar 92%
  const vigor  = 0.95;  // emergencia/implantación

  const p = DS_PARAMS[cultivo];
  if (!p) {
    resEl.innerHTML = `<div style="text-align:center;padding:1.5rem;color:rgba(74,46,26,.4);font-size:.82rem">Cultivo no disponible para cálculo de densidad.</div>`;
    return;
  }

  let html = '';

  if (p.esPiePm2) {
    // Trigo / Cebada: plantas/m²
    const semM2 = p.optPl / (germ * vigor);
    const kgHa  = (semM2 * 10000 * pms) / 1e6;  // semM2(sem/m²) × 10000(m²/ha) × pms(g) / 1e6(g→kg)
    const semLineal = semM2 * surco;
    html = `
      <div style="background:rgba(74,140,92,.06);border-radius:10px;padding:1rem;border:1px solid rgba(74,140,92,.2)">
        <div style="font-size:.7rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--canopy);margin-bottom:.7rem">📏 ${cultivo} — Densidad recomendada</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.6rem">
          <div style="text-align:center;background:#fff;border-radius:8px;padding:.6rem .4rem;border:1px solid rgba(74,140,92,.15)">
            <div style="font-size:1.2rem;font-weight:700;color:#1b5e35">${p.optPl} pl/m²</div>
            <div style="font-size:.62rem;color:#6b7280;text-transform:uppercase">Plantas objetivo</div>
          </div>
          <div style="text-align:center;background:#fff;border-radius:8px;padding:.6rem .4rem;border:1px solid rgba(74,140,92,.15)">
            <div style="font-size:1.2rem;font-weight:700;color:#1b5e35">${semLineal.toFixed(0)} sem/m</div>
            <div style="font-size:.62rem;color:#6b7280;text-transform:uppercase">Semillas/m lineal</div>
          </div>
          <div style="text-align:center;background:rgba(200,162,85,.1);border-radius:8px;padding:.6rem .4rem;border:1px solid rgba(200,162,85,.3)">
            <div style="font-size:1.2rem;font-weight:700;color:#92400E">${kgHa.toFixed(0)} kg/ha</div>
            <div style="font-size:.62rem;color:#6b7280;text-transform:uppercase">Semilla a sembrar</div>
          </div>
        </div>
        <div style="margin-top:.6rem;font-size:.72rem;color:rgba(74,46,26,.5)">PMS ${pms}g · Surco ${surco}m · Germinación ${(germ*100).toFixed(0)}% · Implantación ${(vigor*100).toFixed(0)}%</div>
        <div style="margin-top:.4rem;font-size:.7rem;color:rgba(74,46,26,.4)">Rango recomendado: ${p.minPl}–${p.maxPl} plantas/m²</div>
        <button onclick="window.cvAplicarDensidadRecomendada(${Math.round(kgHa)}, 'kg/ha')"
                style="margin-top:.8rem;width:100%;background:linear-gradient(135deg,#1A5C2A,#2D7A3A);color:white;border:none;border-radius:8px;padding:.5rem;font-weight:600;font-size:.78rem;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.3rem;box-shadow:0 2px 4px rgba(0,0,0,.1)">
          ✓ Aplicar esta densidad (${Math.round(kgHa)} kg/ha)
        </button>
      </div>`;
  } else {
    // Maíz / Soja / Girasol / Sorgo: plantas/ha
    const semHa     = p.optPl / (germ * vigor);
    const kgHa      = (semHa * pms) / 1e6;
    const semLineal = (p.optPl * surco) / 10000;
    html = `
      <div style="background:rgba(74,140,92,.06);border-radius:10px;padding:1rem;border:1px solid rgba(74,140,92,.2)">
        <div style="font-size:.7rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--canopy);margin-bottom:.7rem">📏 ${cultivo} — Densidad recomendada</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.6rem">
          <div style="text-align:center;background:#fff;border-radius:8px;padding:.6rem .4rem;border:1px solid rgba(74,140,92,.15)">
            <div style="font-size:1.1rem;font-weight:700;color:#1b5e35">${(p.optPl/1000).toFixed(0)}k pl/ha</div>
            <div style="font-size:.62rem;color:#6b7280;text-transform:uppercase">Plantas objetivo</div>
          </div>
          <div style="text-align:center;background:#fff;border-radius:8px;padding:.6rem .4rem;border:1px solid rgba(74,140,92,.15)">
            <div style="font-size:1.1rem;font-weight:700;color:#1b5e35">${semLineal.toFixed(1)} sem/m</div>
            <div style="font-size:.62rem;color:#6b7280;text-transform:uppercase">Semillas/m lineal</div>
          </div>
          <div style="text-align:center;background:rgba(200,162,85,.1);border-radius:8px;padding:.6rem .4rem;border:1px solid rgba(200,162,85,.3)">
            <div style="font-size:1.1rem;font-weight:700;color:#92400E">${kgHa.toFixed(1)} kg/ha</div>
            <div style="font-size:.62rem;color:#6b7280;text-transform:uppercase">Semilla a sembrar</div>
          </div>
        </div>
        <div style="margin-top:.6rem;font-size:.72rem;color:rgba(74,46,26,.5)">PMS ${pms}g · Surco ${surco}m · Germinación ${(germ*100).toFixed(0)}% · Implantación ${(vigor*100).toFixed(0)}%</div>
        <div style="margin-top:.4rem;font-size:.7rem;color:rgba(74,46,26,.4)">Rango: ${(p.minPl/1000).toFixed(0)}k–${(p.maxPl/1000).toFixed(0)}k plantas/ha · ${p.gmNombre}</div>
        <button onclick="window.cvAplicarDensidadRecomendada(${(p.optPl/1000).toFixed(0)}, 'mil pl/ha')"
                style="margin-top:.8rem;width:100%;background:linear-gradient(135deg,#1A5C2A,#2D7A3A);color:white;border:none;border-radius:8px;padding:.5rem;font-weight:600;font-size:.78rem;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.3rem;box-shadow:0 2px 4px rgba(0,0,0,.1)">
          ✓ Aplicar esta densidad (${(p.optPl/1000).toFixed(0)} mil pl/ha)
        </button>
      </div>`;
  }

  resEl.innerHTML = html;
};

// Actualiza el select de surcos y el PMS de referencia cuando cambia el cultivo
window.dsActualizarCultivo = function(cultivo) {
  const p = DS_PARAMS[cultivo];
  if (!p) return;

  // ── Poblar select de surcos solo cuando cambia el cultivo ──
  const sel = document.getElementById('ds-surco-sel');
  if (sel && sel._lastCultivo !== cultivo) {
    sel._lastCultivo = cultivo;
    sel._userEdited = false;
    sel.innerHTML = '';
    (p.surcosPre || []).forEach(function(v) {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = v + ' m';
      sel.appendChild(opt);
    });
    const otro = document.createElement('option');
    otro.value = '__otro__';
    otro.textContent = 'Otro…';
    sel.appendChild(otro);
    sel.value = (p.surcosPre || [])[0] || 0.52;
    var inp = document.getElementById('ds-surco');
    if (inp) { inp._userEdited = false; inp.value = sel.value; }
    document.getElementById('ds-surco-custom') && (document.getElementById('ds-surco-custom').style.display = 'none');
  }

  // ── Auto-rellenar PMS de referencia si el usuario no lo tocó ──
  const pmsInp = document.getElementById('ds-pms');
  if (pmsInp && !pmsInp._userEdited && p.pmsRef) {
    pmsInp.value = p.pmsRef;
    // Mostrar badge de referencia
    var badge = document.getElementById('ds-pms-ref');
    if (badge) badge.textContent = '(ref. ' + p.pmsRef + ' g para ' + cultivo + ')';
  }

  dsRender();
};

window.dsSurcoChange = function(sel) {
  var inp = document.getElementById('ds-surco');
  var custom = document.getElementById('ds-surco-custom');
  if (sel) sel._userEdited = true;
  if (inp) inp._userEdited = true;
  if (sel.value === '__otro__') {
    if (custom) custom.style.display = '';
    if (inp) inp.value = '';
  } else {
    if (custom) custom.style.display = 'none';
    if (inp) inp.value = sel.value;
    if (typeof window.cvCalcularEquivalenciaSemilla === 'function') window.cvCalcularEquivalenciaSemilla();
    dsRender();
  }
};

  window.cvAplicarDensidadRecomendada = function(val, unidad) {
    const edit = document.getElementById('cv-retaa-dens-edit');
    if (!edit) return;
    // Blindaje de unidad: nunca cargar mil pl/ha (ej: 300) en un campo que espera kg/ha (Soja/Trigo/Cebada)
    const cult = (document.getElementById('cv-cultivo') && document.getElementById('cv-cultivo').value) || 'Soja';
    let finalVal = parseFloat(val);
    const ref = (window.CV_SEED_REF && window.CV_SEED_REF[cult]) || null;
    if (ref && ref.esKgHa && String(unidad || '').includes('pl')) {
      const pms = parseFloat(document.getElementById('cv-calc-pms')?.value) || ref.pms || 155;
      const pg = parseFloat(document.getElementById('cv-calc-pg')?.value) || 95;
      const logro = parseFloat(document.getElementById('cv-calc-logro')?.value) || 85;
      finalVal = Math.round((finalVal * pms * 10) / (pg * logro));
      unidad = 'kg sem/ha';
    }
    edit.value = finalVal;
    if (typeof window.cvGuardarDensidad === 'function') window.cvGuardarDensidad(finalVal);
    if (typeof window.cvCalcularEquivalenciaSemilla === 'function') window.cvCalcularEquivalenciaSemilla();
    if (typeof window.amToast === 'function') {
      window.amToast('Densidad de siembra aplicada: ' + finalVal + ' ' + unidad, 'ok');
    }
  };

  // Exposición a global
  window.cvAgregarComparador = cvAgregarComparador;
  window.cvCerrarComparador = cvCerrarComparador;
  window.cvRenderComparador = cvRenderComparador;
  window.bhStressTest = bhStressTest;
  window.bhCalcularGDD = bhCalcularGDD;

})();