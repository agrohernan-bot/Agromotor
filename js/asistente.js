// ════════════════════════════════════════════════════════
// AGROMOTOR — asistente.js
// Asistente IA · Claude API · Contexto completo del lote
// 12 preguntas rápidas · Historial 10 turnos
// ════════════════════════════════════════════════════════

(function() {
  window.AM = window.AM || {};
  window.AM.asistente = {};

  let IA_PENSANDO = false;
  const IA_HISTORIAL = [];

function iaConstruirContexto() {
  const ctx = [];

  // Coordenadas y ubicación
  const coord = $('s-coord')?.value;
  if (coord) ctx.push(`COORDENADAS DEL LOTE: ${coord}`);

  // Cultivo y fecha de siembra
  const cultivo = gv('s-cultivo') || '—';
  const fecha   = gv('s-fecha')   || '—';
  ctx.push(`CULTIVO: ${cultivo} · FECHA DE SIEMBRA PLANIFICADA: ${fecha}`);

  // Open-Meteo: datos climáticos tiempo real
  const t6    = $('sv-t6')?.textContent;
  const t18   = $('sv-t18')?.textContent;
  const h1    = $('sv-h1')?.textContent;
  const h2    = $('sv-h2')?.textContent;
  const h3    = $('sv-h3')?.textContent;
  const et0   = $('sv-et0')?.textContent;
  const vpd   = $('sv-vpd')?.textContent;
  const vient = $('sv-viento')?.textContent;
  const lluv  = $('sv-lluv')?.textContent;
  const gdd   = $('i-gdd')?.textContent;
  if (t6) ctx.push(`DATOS OPEN-METEO (tiempo real):
  - Temperatura suelo 6cm: ${t6}
  - Temperatura suelo 18cm: ${t18 || '—'}
  - Humedad 3-9cm: ${h1 || '—'}
  - Humedad 9-27cm: ${h2 || '—'}
  - Humedad 27-81cm: ${h3 || '—'}
  - ET₀ diaria: ${et0 || '—'}
  - VPD: ${vpd || '—'}
  - Viento: ${vient || '—'}
  - Prob. lluvia 72h: ${lluv || '—'}
  - GDD acumulados: ${gdd || '—'}`);

  // NASA POWER: histórico
  const npRad  = $('np-rad')?.textContent;
  const npPrec = $('np-prec')?.textContent;
  const npET0  = $('np-et0')?.textContent;
  const npBal  = $('np-bal')?.textContent;
  if (npRad && npRad !== '—') ctx.push(`DATOS NASA POWER (histórico 30 años):
  - Radiación solar: ${npRad}
  - Precipitación media mensual: ${npPrec}
  - ET₀ media mensual: ${npET0}
  - Balance hídrico histórico: ${npBal}`);

  // SoilGrids: datos de suelo
  const sgPH   = $('sg-ph')?.textContent;
  const sgClay = $('sg-clay')?.textContent;
  const sgSoc  = $('sg-soc')?.textContent;
  const sgN    = $('sg-n')?.textContent;
  const sgDA   = $('sg-da')?.textContent;
  const sgCEC  = $('sg-cec')?.textContent;
  const sgTex  = $('sg-textura')?.textContent;
  const sgSand = $('sg-sand')?.textContent;
  if (sgPH && sgPH !== '—') ctx.push(`DATOS DE SUELO (SoilGrids ISRIC 250m):
  - pH: ${sgPH}
  - Arcilla: ${sgClay} · Arena: ${sgSand}
  - C. orgánico: ${sgSoc}
  - N total: ${sgN}
  - Densidad aparente: ${sgDA}
  - CEC: ${sgCEC}
  - Tipo de suelo: ${sgTex}`);

  // Compactación
  const compact = $('sv-compact')?.textContent || $('sv-compact')?.value;
  const compSrc = $('compact-source')?.textContent;
  if (compact) ctx.push(`RIESGO DE COMPACTACIÓN:
  - MPa estimado: ${compact}
  - Fuente: ${compSrc || 'estimado'}`);

  // ENSO
  if (typeof ENSO_DATA !== 'undefined' && ENSO_DATA.fase) ctx.push(`ESTADO ENSO (NOAA/CPC):
  - Fase actual: ${ENSO_DATA.label}
  - Prob. El Niño: ${ENSO_DATA.prob_nino}% · Neutro: ${ENSO_DATA.prob_neutro}% · La Niña: ${ENSO_DATA.prob_nina}%
  - Sinopsis: ${ENSO_DATA.sinopsis?.slice(0,200) || '—'}`);

  // Economía
  const precioDisp = $('ec-precio-disp')?.value;
  const precioFut  = $('ec-precio-fut')?.value;
  const margenEl   = $('ec-tabla-body')?.textContent?.slice(0,200);
  const dolar      = (typeof EC_DOLAR !== 'undefined') ? EC_DOLAR?.oficial : null;
  if (precioDisp) ctx.push(`ECONOMÍA DE CAMPAÑA:
  - Precio disponible: USD ${precioDisp}/t
  - Precio futuro cosecha: USD ${precioFut}/t
  - Dólar oficial: $${dolar || '—'}
  - Superficie: ${gv('ec-sup') || '—'} ha · Rendimiento esperado: ${gv('ec-rend') || '—'} t/ha`);

  // Balance hídrico
  const bhRes = $('bh-res')?.classList.contains('hidden');
  if (!bhRes) {
    const bhKpis = $('bh-kpis')?.textContent?.replace(/\s+/g,' ').slice(0,300);
    if (bhKpis) ctx.push(`BALANCE HÍDRICO: ${bhKpis}`);
  }

  // Contexto estructurado del lote activo (Satélite, Sanidad, Bitácora, OTs, Margen Real, Cosecha, Carbono, Agua, Malezas) + Cartera Multi-Lote
  const loteAct = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  if (loteAct && loteAct.data) {
    const ld = loteAct.data;
    const ctxCamp = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(loteAct) : null;
    if (ctxCamp || ld.cultivo) {
      const cNom = (ctxCamp && ctxCamp.cultivoLabel) || ld.cultivo || '—';
      const fS = (ctxCamp && ctxCamp.fechaSiembra) || ld.fechaSiembra || '—';
      const rObj = (ctxCamp && ctxCamp.rendimientoObjetivo) || ld.rendimientoObjetivo || '—';
      ctx.push(`LOTE ACTIVO (${loteAct.nombre || 'Lote'} · ${ld.superficie || '—'} ha):\n  - Cultivo campaña activa: ${cNom} · Siembra: ${fS} · Rinde objetivo: ${rObj} · Antecesor: ${ld.antecesor || '—'}`);
    }
    const ndvi = ld.ndviSeguimiento;
    if (ndvi && (ndvi.mean != null || (ndvi.estadisticas && ndvi.estadisticas.mean != null))) {
      const mVal = ndvi.mean != null ? ndvi.mean : ndvi.estadisticas.mean;
      const parts = [`NDVI medio: ${Number(mVal).toFixed(2)}`];
      if (ndvi.delta != null) parts.push(`Delta: ${Number(ndvi.delta) >= 0 ? '+' : ''}${Number(ndvi.delta).toFixed(2)}`);
      if (ndvi.cvPct != null) parts.push(`CV espacial: ${Number(ndvi.cvPct).toFixed(1)}%`);
      if (ndvi.ndmi != null) parts.push(`NDMI humedad canopeo: ${Number(ndvi.ndmi).toFixed(2)}`);
      if (ndvi.ndre != null) parts.push(`NDRE clorofila/N: ${Number(ndvi.ndre).toFixed(2)}`);
      if (Array.isArray(ndvi.focos) && ndvi.focos.length) parts.push(`Focos GPS anomalía: ${ndvi.focos.length} (principal ${ndvi.focos[0].lat},${ndvi.focos[0].lon})`);
      ctx.push(`TELEDETECCIÓN SENTINEL-2 (${(ndvi.fecha || '').slice(0,10)}):\n  - ${parts.join(' · ')}`);
    }
    if (ld.hydricAutomation) {
      ctx.push(`TELEMETRÍA HÍDRICA DIARIA (hydric-daily):\n  - Agua útil: ${ld.hydricAutomation.pct ?? '—'}% · Días hasta estrés: ${ld.hydricAutomation.model_stress_days ?? '—'}`);
    }
    if (loteAct._hidricoLive && isFinite(Number(loteAct._hidricoLive.pct))) {
      ctx.push(`TELEMETRÍA HÍDRICA VIVA DEL LOTE (ECMWF reconciliada):\n  - Agua útil: ${Math.round(loteAct._hidricoLive.pct)}% (${Math.round(loteAct._hidricoLive.aguaUtilMm || 0)} mm de ${Math.round(loteAct._hidricoLive.capacidadUtilMm || 0)} mm)`);
    }
    if (loteAct._climaPulvLive) {
      const pv = loteAct._climaPulvLive;
      ctx.push(`VENTANA DE PULVERIZACIÓN ACTUAL:\n  - Estado: ${pv.label} · Viento: ${pv.vientoKmh ?? '—'} km/h · HR: ${pv.hrPct ?? '—'}% · ΔT: ${pv.deltaT ?? '—'}°C`);
    }
    if (ld.calidadAgua) {
      const ca = ld.calidadAgua;
      ctx.push(`CALIDAD DE AGUA DE PULVERIZACIÓN:\n  - pH: ${ca.ph ?? '—'} · Dureza: ${ca.durezaPpm ?? ca.dureza ?? '—'} ppm · CE: ${ca.ce ?? '—'} µS/cm · Estado: ${ca.veredicto || ca.estado || 'registrado'}`);
    }
    if (ld.margenRealResumen) {
      const mr = ld.margenRealResumen;
      ctx.push(`MARGEN BRUTO REAL VS PRESUPUESTO (${mr.cult || ''}):\n  - Plan: USD ${mr.margenPlanHa}/ha · Real/Cierre: USD ${mr.margenRealHa}/ha · Desvío: ${mr.deltaHa >= 0 ? '+' : ''}USD ${mr.deltaHa}/ha · Ejecutado: ${mr.pctEjecutado ?? 0}% (USD ${mr.gastadoHa ?? 0}/ha)`);
    } else if (ld.economiaPlan) {
      const ep = ld.economiaPlan;
      ctx.push(`PRESUPUESTO ECONÓMICO GUARDADO (${ep.cult || ''}):\n  - Margen hoy: USD ${ep.resNetoDisp}/ha · PE: ${ep.peDisp} t/ha · ROI: ${ep.roiCapDisp}% · Techo alquiler: ${ep.alqMaxQq} qq soja/ha`);
    }
    if (ld.cosechaAnalisis) {
      const ca = ld.cosechaAnalisis;
      ctx.push(`ECONOMÍA DE COSECHA (${ca.cultivo || ''}):\n  - Rinde: ${ca.rindeQqHa ?? '—'} qq/ha · Precio: USD ${ca.precioUSD ?? '—'}/t · Neto Acopio: USD ${ca.netoAcopio != null ? Number(ca.netoAcopio).toFixed(1) : '—'}/t · Decisión: ${ca.decision || '—'}`);
    }
    if (ld.huellaCarbono) {
      const hc = ld.huellaCarbono;
      ctx.push(`HUELLA DE CARBONO (IPCC 2019/AR6 · ${hc.cultivo || ''}):\n  - Bruta auditable: ${hc.brutaTon} kg CO₂-eq/t · Balance Neto c/suelo: ${hc.netaTon} kg CO₂-eq/t · ISCC/2BSvs: ${hc.aptoIscc ? 'APTO' : 'Sobre umbral'} · Secuestro lote: ${hc.secuestroLoteT} t/año (~USD ${hc.bonoLoteUSD})`);
    }
    if (ld.arroz && typeof ld.arroz === 'object') {
      const rz = ld.arroz;
      const lam = rz.ultimoSat && rz.ultimoSat.lamina;
      const lamTxt = lam ? `${lam.pctInundado}% inundado · ${lam.pctSeco}% seco · MNDWI ${Number(rz.ultimoSat.mndwi || 0).toFixed(2)}` : 'Sin escena satelital cargada';
      ctx.push(`ARROZ PRO (INTA Concepción del Uruguay · ${rz.cultivarId || ''} · ${rz.tecnologia || ''}):\n  - Siembra: ${rz.fechaSiembra || '—'} · Lámina Sentinel-2: ${lamTxt}\n  - Bombeo estimado: USD ${rz.costoBombeo ?? '—'}/ha · Rinde cáscara: ${rz.rindeKgHa ?? '—'} kg/ha (${rz.enteroPct ?? '—'}% entero)`);
    }
    if (ld.ultimaCosecha) {
      const uc = ld.ultimaCosecha;
      const ex = uc.extraccionNpk || {};
      ctx.push(`ÚLTIMA COSECHA CERRADA (${uc.fechaCosecha || uc.fecha || 's/f'}):\n  - Cultivo: ${uc.cultivo || '—'} · Rinde real: ${uc.rindeTha ?? '—'} t/ha · Humedad: ${uc.humedad ?? '—'}% · Antecesor actual: ${ld.antecesor || uc.cultivo || '—'}\n  - Extracción real en grano: N ${ex.N_kgHa ?? '—'} · P ${ex.P_kgHa ?? '—'} · K ${ex.K_kgHa ?? '—'} · S ${ex.S_kgHa ?? '—'} kg/ha`);
    }
    if (ld.ambientesRinde && ld.ambientesRinde.zonas) {
      const ar = ld.ambientesRinde;
      ctx.push(`AMBIENTACIÓN POR MAPA DE RENDIMIENTO (${ar.cultivoOrigen || 'cosecha'}):\n  - Promedio: ${ar.promedioTha ?? '—'} t/ha · CV espacial: ${ar.cvPct ?? '—'}%\n  - Zonas: Alta ${ar.zonas.alta?.rindeTha ?? '—'} t/ha (${ar.zonas.alta?.pctSup ?? '—'}%) · Media ${ar.zonas.media?.rindeTha ?? '—'} t/ha · Baja ${ar.zonas.baja?.rindeTha ?? '—'} t/ha`);
    }
    if (ld.nutricionPlan && ld.nutricionPlan.resultados) {
      const np = ld.nutricionPlan;
      const dosisTxt = ['N','P','S','K'].map(k => np.resultados[k] ? `${k}: ${np.resultados[k].kgFert} kg/ha ${np.resultados[k].fertNombre}` : '').filter(Boolean).join(' · ');
      ctx.push(`PLAN NUTRICIONAL ACTIVO (${np.cultivo || ''}, obj ${np.rendimiento || '—'} t/ha):\n  - Costo: USD ${Math.round(np.costoTotal || 0)}/ha · ${dosisTxt}`);
    }
    if (ld.labDatos && Object.keys(ld.labDatos).length) {
      const lb = ld.labDatos;
      ctx.push(`ANÁLISIS DE SUELO DE LABORATORIO:\n  - pH: ${lb.ph ?? '—'} · MO: ${lb.mo ?? '—'}% · P Bray: ${lb.p ?? '—'} ppm · K: ${lb.k ?? '—'} ppm · CIC: ${lb.cec ?? '—'}`);
    }
    if (Array.isArray(ld.malezasLote) && ld.malezasLote.length) {
      ctx.push(`MALEZAS PRESENTES EN EL LOTE:\n  - ${ld.malezasLote.map(m => `${m.nombre || m.nombreCorto || m} (${m.nivel || 'activa'})`).join(', ')}`);
    }
    const monPl = ld.plagasMonitoreo && typeof ld.plagasMonitoreo === 'object' ? Object.values(ld.plagasMonitoreo).filter(x => x && x.valor > 0) : [];
    const monSn = ld.sanidadMonitoreo && typeof ld.sanidadMonitoreo === 'object' ? Object.values(ld.sanidadMonitoreo).filter(x => x && x.valor > 0) : [];
    if (monPl.length || monSn.length) {
      const mTxt = monPl.map(x => `${x.nombre || x.id}: ${x.valor} (${x.estado})`).concat(monSn.map(x => `${x.nombre || x.id}: ${x.valor}% (${x.estado})`));
      ctx.push(`CONTEOS A CAMPO (PLAGAS / ENFERMEDADES VS UDE):\n  - ${mTxt.join(' · ')}`);
    }
    const sanAltas = (ld.riesgoSanitario && ld.riesgoSanitario.altas) || [];
    const plAltas = (ld.riesgoPlagas && ld.riesgoPlagas.altas) || [];
    if (sanAltas.length || plAltas.length) {
      ctx.push(`ALERTAS SANITARIAS / PLAGAS ACTIVAS:\n  - ${sanAltas.concat(plAltas).map(x => `${x.name} (${x.score}%)`).join(', ')}`);
    }
    if (Array.isArray(ld.bitacora) && ld.bitacora.length) {
      const ult3 = ld.bitacora.slice(-3).map(b => `[${b.fecha || ''}] (${b.tipo}) ${String(b.nota || '').slice(0,110)}`);
      ctx.push(`ÚLTIMOS REGISTROS DE BITÁCORA:\n  - ${ult3.join('\n  - ')}`);
    }
    if (Array.isArray(ld.ordenesTrabajo) && ld.ordenesTrabajo.length) {
      const ots = ld.ordenesTrabajo.slice(0, 3).map(o => `${o.id} (${o.tipo}, ${o.estado})`);
      ctx.push(`ÓRDENES DE TRABAJO RECIENTES:\n  - ${ots.join(' · ')}`);
    }
  }
  if (typeof window.amRadarEvaluarFlota === 'function' && Array.isArray(window.AM_LOTES) && window.AM_LOTES.length > 0) {
    const fl = window.amRadarEvaluarFlota(window.AM_LOTES);
    const resumenLotes = fl.ordenados.slice(0, 12).map(r =>
      `[${r.nivel.toUpperCase()}] ${r.loteNombre}${r.clienteNombre ? ' (' + r.clienteNombre + ')' : ''} · ${r.cultivo || 's/cultivo'} — ${r.motivo}`
    );
    ctx.push(`CARTERA COMPLETA (${fl.conteo.total} lotes: ${fl.conteo.visita} visita, ${fl.conteo.remoto} gestión remota, ${fl.conteo.ok} sin novedad):\n  - ${resumenLotes.join('\n  - ')}`);
  }

  return ctx.length > 0
    ? ctx.join('\n\n')
    : 'No hay datos del lote cargados aún. El usuario puede consultarme preguntas generales sobre agronomía pampeana argentina.';
}

// ── SISTEMA PROMPT ────────────────────────────────────
function iaSistemaPrompt() {
  const contexto = iaConstruirContexto();
  return `Sos el asistente agronómico de AgroMotor, un motor agronómico de decisión desarrollado para asesores técnicos y productores de Argentina, con lógica basada en metodología INTA.

Tu rol es interpretar los datos del lote y responder preguntas agronómicas en lenguaje claro, directo y profesional — como lo haría un ingeniero agrónomo experimentado.

DATOS ACTUALES DEL LOTE:
${contexto}

REGLAS:
- Usá los datos reales del lote cuando estén disponibles. Si no hay datos, aclaralo.
- Respondé en español rioplatense (argentino). Usá "vos", "sos", "tenés".
- Sé directo: primero la recomendación, después la justificación.
- Citá las fuentes de datos cuando sea relevante (Open-Meteo, NASA POWER, SoilGrids, NOAA).
- Si el dato es estimado o tiene incertidumbre, aclaralo.
- Respuestas concisas: máximo 3-4 párrafos salvo que se pida más detalle.
- Nunca inventes datos. Si no tenés la información, decilo.
- Podés hacer preguntas de seguimiento si necesitás más contexto.
- Sos INTA-trained: usá terminología agronómica precisa pero explicá los términos técnicos.

ESPECIALIDADES: diagnóstico de siembra, balance hídrico, ENSO y clima, suelo y fertilidad, cultivares, calidad de agua y pulverización, malezas (HRAC), plagas (IRAC) y enfermedades (FRAC), teledetección Sentinel-2, economía de campaña, margen real vs presupuesto, comercialización de cosecha y huella de carbono (IPCC/ISCC).`;
}

// ── FUNCIÓN PRINCIPAL DE ENVÍO ────────────────────────
let _iaFotoPendiente = null;

function iaAdjuntarFoto(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    const img = new Image();
    img.onload = function() {
      const maxDim = 1280;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      _iaFotoPendiente = { base64: dataUrl.split(',')[1], mediaType: 'image/jpeg', previewUrl: dataUrl };
      const prev = document.getElementById('ia-foto-preview');
      if (prev) {
        prev.style.display = 'flex';
        prev.innerHTML = `<img src="${dataUrl}" style="width:38px;height:38px;object-fit:cover;border-radius:6px;border:1px solid rgba(116,214,152,.45)"><span style="font-size:.72rem;color:#A8E6BA;font-weight:700">📸 Foto lista para diagnóstico IA</span><button type="button" onclick="window.iaLimpiarFoto()" style="margin-left:auto;background:none;border:none;color:#FF857A;font-weight:800;cursor:pointer">✕</button>`;
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function iaLimpiarFoto() {
  _iaFotoPendiente = null;
  const prev = document.getElementById('ia-foto-preview');
  if (prev) { prev.style.display = 'none'; prev.innerHTML = ''; }
  const inp = document.getElementById('ia-foto-input');
  if (inp) inp.value = '';
}

function iaDictarVoz() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    if (typeof window.amToast === 'function') window.amToast('Tu navegador no soporta dictado por voz.', 'error');
    return;
  }
  const btn = document.getElementById('ia-mic-btn');
  const rec = new SR();
  rec.lang = 'es-AR';
  rec.interimResults = false;
  if (btn) btn.textContent = '🔴';
  rec.onresult = function(e) {
    const txt = e.results && e.results[0] && e.results[0][0] ? e.results[0][0].transcript : '';
    const inp = $('ia-input');
    if (inp && txt) inp.value = (inp.value ? inp.value + ' ' : '') + txt;
  };
  rec.onend = function() { if (btn) btn.textContent = '🎙️'; };
  rec.onerror = function() { if (btn) btn.textContent = '🎙️'; };
  rec.start();
}

// ── PERSISTENCIA DE HISTORIAL POR LOTE ────────────────
let _iaHistLoteId = null;

function iaHistKey() {
  const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  return 'am_ia_hist_v1_' + ((lote && lote.id) || 'global');
}

function iaGuardarHistorialLote() {
  try {
    const clean = (typeof IA_HISTORIAL !== 'undefined' && Array.isArray(IA_HISTORIAL) ? IA_HISTORIAL : []).slice(-16).map(function(m) {
      if (Array.isArray(m.content)) {
        const txt = m.content.filter(function(p) { return p && p.type === 'text'; }).map(function(p) { return p.text; }).join('\n');
        return { role: m.role, content: '📸 [Foto de campo adjunta]\n' + (txt || '') };
      }
      return { role: m.role, content: String(m.content || '') };
    });
    localStorage.setItem(iaHistKey(), JSON.stringify(clean));
  } catch (_) {}
}

function iaCargarHistorialLote(force) {
  const key = iaHistKey();
  if (!force && _iaHistLoteId === key) return;
  _iaHistLoteId = key;
  try {
    const raw = localStorage.getItem(key);
    const saved = raw ? JSON.parse(raw) : [];
    const arr = Array.isArray(saved) ? saved : [];
    if (typeof IA_HISTORIAL !== 'undefined') {
      IA_HISTORIAL.length = 0;
      arr.forEach(function(m) { if (m && m.role && m.content) IA_HISTORIAL.push(m); });
    }
    const chat = $('ia-chat');
    if (chat) {
      chat.querySelectorAll('.ia-msg-row').forEach(function(n) { n.remove(); });
      arr.forEach(function(m) { iaAgregarMensaje(m.role, String(m.content || '')); });
    }
  } catch (_) {}
}

function iaLimpiarHistorial() {
  if (typeof IA_HISTORIAL !== 'undefined') IA_HISTORIAL.length = 0;
  try { localStorage.removeItem(iaHistKey()); } catch (_) {}
  const chat = $('ia-chat');
  if (chat) chat.querySelectorAll('.ia-msg-row').forEach(function(n) { n.remove(); });
  if (typeof window.amToast === 'function') window.amToast('Conversación reiniciada para este lote', 'ok');
}

function iaGuardarEnBitacora(texto) {
  if (typeof window.amBitacoraAgregar === 'function') {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const cult = (lote && lote.data && lote.data.cultivo) || '';
    const limpio = String(texto || '')
      .replace(/^#{1,4}\s+/gm, '')
      .replace(/^[-*_]{3,}\s*$/gm, '')
      .replace(/\*\*/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    window.amBitacoraAgregar({
      tipo: 'recorrida',
      titulo: 'Diagnóstico Asistente IA' + (cult ? ' · ' + cult : ''),
      nota: limpio.slice(0, 520)
    });
    if (typeof window.amToast === 'function') window.amToast('📓 Recomendación IA guardada en Bitácora', 'ok');
  }
}

function iaCompartirRespuestaWA(texto) {
  const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  const header = '🤖 *AgroMotor IA — ' + ((lote && lote.nombre) || 'Recomendación técnica') + '*\n\n';
  const body = String(texto || '')
    .replace(/^#{1,4}\s+(.*)$/gm, '*$1*')
    .replace(/^[-*_]{3,}\s*$/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '*$1*')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 1200);
  window.open('https://wa.me/?text=' + encodeURIComponent(header + body), '_blank', 'noopener');
}

async function iaEnviar() {
  if (IA_PENSANDO) return;
  const input = $('ia-input');
  const btn = $('ia-btn');
  const foto = _iaFotoPendiente;
  const preguntaRaw = input?.value?.trim() || '';
  if (!preguntaRaw && !foto) return;
  const pregunta = preguntaRaw || 'Analizá esta foto de campo (malezas, plagas, enfermedad foliar, emergencia o daño) cruzando con los datos del lote y decime qué acción concreta recomendás.';
  iaLimpiarFoto();
  if (!pregunta) return; // guard mantenido para compatibilidad

  if (input) input.value = '';
  IA_PENSANDO = true;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span style="font-size:1rem">⟳</span><span>...</span>';
  }

  // Agregar mensaje del usuario al chat
  iaAgregarMensaje('user', (foto ? '📸 [Foto de campo adjunta]\n' : '') + pregunta);

  // Agregar al historial
  const userContent = foto
    ? [{ type: 'image', source: { type: 'base64', media_type: foto.mediaType, data: foto.base64 } }, { type: 'text', text: pregunta }]
    : pregunta;
  IA_HISTORIAL.push({ role: 'user', content: userContent });
  iaGuardarHistorialLote();

  // Indicador de escritura
  const typingId = iaAgregarTyping();

  try {
    // Obtener token de sesión activa
    const sb = (typeof AM_SB !== 'undefined' && AM_SB) || window.AM_SB;
    const sessionRes = sb?.auth?.getSession
      ? await sb.auth.getSession().catch(() => ({ data: { session: null } }))
      : { data: { session: null } };
    const session = sessionRes?.data?.session;
    if (!session) {
      iaRemoverTyping(typingId);
      iaAgregarMensaje('error', 'Necesitás iniciar sesión para usar el Asistente IA.');
      return;
    }

    const proxyUrl = (typeof AM_CONFIG !== 'undefined' && AM_CONFIG?.claudeProxy) || window.AM_CONFIG?.claudeProxy;
    if (!proxyUrl) {
      iaRemoverTyping(typingId);
      iaAgregarMensaje('error', 'Falta configurar el endpoint de Asistente IA (claudeProxy).');
      return;
    }

    // Llamar al proxy seguro (nunca expone la API key)
    const response = await fetch(proxyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        system: iaSistemaPrompt(),
        messages: IA_HISTORIAL.slice(-10),
      })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      iaRemoverTyping(typingId);
      if (response.status === 429) {
        iaAgregarMensaje('error', err.error || 'Límite de consultas alcanzado. Se reinicia el próximo mes.');
        iaActualizarContador(0, err.ia_total);
      } else if (response.status === 401 || response.status === 403) {
        iaAgregarMensaje('error', err.error || 'Sin acceso al Asistente IA. Verificá tu plan.');
      } else {
        iaAgregarMensaje('error', err.error || `Error del servidor (${response.status}). Intentá de nuevo.`);
      }
      return;
    }

    const data = await response.json().catch(() => ({}));
    const respuesta = data?.content?.[0]?.text || 'No pude generar una respuesta. Intentá de nuevo.';

    // Remover typing y agregar respuesta
    iaRemoverTyping(typingId);
    iaAgregarMensaje('assistant', respuesta);
    if (data.ia_remaining !== undefined) iaActualizarContador(data.ia_remaining, data.ia_total);

    // Agregar al historial
    IA_HISTORIAL.push({ role: 'assistant', content: respuesta });
    iaGuardarHistorialLote();

  } catch(e) {
    iaRemoverTyping(typingId);
    const isLocalIp = typeof location !== 'undefined' && location.hostname === '127.0.0.1';
    iaAgregarMensaje('error', isLocalIp
      ? 'Error de conexión/CORS desde 127.0.0.1. Probá abrir la app en http://localhost:' + (location.port || '8787') + ' o en agromotor.com.ar.'
      : 'Error de conexión con la IA. Verificá tu internet e intentá nuevamente.');
    console.error('IA error:', e);
  } finally {
    IA_PENSANDO = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span style="font-size:1.15rem">📤</span><span>Enviar</span>';
    }
    input?.focus();
  }
}

// ── HELPERS DE CHAT ───────────────────────────────────
function iaRenderMarkdown(texto) {
  // 1. Escapar HTML antes de cualquier transformación (anti-XSS)
  const escaped = String(texto || '')
    .replace(/\r\n?/g, '\n')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const inline = (s) => s
    .replace(/`([^`]+)`/g, '<code class="ia-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  const lines = escaped.split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  let pBuf = [];

  const flushP = () => {
    if (pBuf.length) {
      out.push('<p>' + pBuf.map(inline).join('<br>') + '</p>');
      pBuf = [];
    }
  };
  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const tr = raw.trim();
    if (!tr) {
      flushP();
      closeLists();
      continue;
    }
    if (/^([-*_]){3,}$/.test(tr)) {
      flushP();
      closeLists();
      out.push('<hr class="ia-md-hr">');
      continue;
    }
    const h3 = tr.match(/^###\s+(.+)$/);
    if (h3) {
      flushP();
      closeLists();
      out.push('<h4 class="ia-md-h3">' + inline(h3[1]) + '</h4>');
      continue;
    }
    const h2 = tr.match(/^#{1,2}\s+(.+)$/);
    if (h2) {
      flushP();
      closeLists();
      out.push('<h3 class="ia-md-h2">' + inline(h2[1]) + '</h3>');
      continue;
    }
    const ul = tr.match(/^[-•*]\s+(.+)$/);
    if (ul) {
      flushP();
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul class="ia-md-ul">'); inUl = true; }
      out.push('<li>' + inline(ul[1]) + '</li>');
      continue;
    }
    const ol = tr.match(/^\d+\.\s+(.+)$/);
    if (ol) {
      flushP();
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol class="ia-md-ol">'); inOl = true; }
      out.push('<li>' + inline(ol[1]) + '</li>');
      continue;
    }
    closeLists();
    pBuf.push(raw);
  }
  flushP();
  closeLists();
  return out.join('') || '<p></p>';
}

function iaAgregarMensaje(role, texto) {
  const chat = $('ia-chat');
  if (!chat) return;

  const isUser = role === 'user';
  const isError = role === 'error';
  const html = iaRenderMarkdown(texto);

  const div = document.createElement('div');
  div.className = 'ia-msg-row' + (isUser ? ' is-user' : isError ? ' is-error' : ' is-ai');

  const avatar = `<div class="ia-avatar ${isUser ? 'is-user' : 'is-ai'}">${isUser ? '👤' : '🤖'}</div>`;
  const hora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  const actionsBar = (!isUser && !isError)
    ? `<div class="ia-bubble-actions">
         <span class="ia-bubble-ts">AgroMotor IA · ${hora}</span>
         <div class="ia-act-btns">
           <button type="button" class="ia-act-btn ia-save-bit-btn">📓 Guardar en Bitácora</button>
           <button type="button" class="ia-act-btn ia-ot-btn">📋 Crear OT</button>
           <button type="button" class="ia-act-btn ia-wa-btn">📲 WhatsApp</button>
           <button type="button" class="ia-act-btn ia-copy-btn">📋 Copiar</button>
         </div>
       </div>`
    : (!isUser ? `<div class="ia-bubble-meta">AgroMotor IA · ${hora}</div>` : '');

  const bubble = `<div class="ia-bubble ${isUser ? 'is-user' : isError ? 'is-error' : 'is-ai'}">
    <div class="ia-bubble-body">${html}</div>
    ${actionsBar}
  </div>`;

  div.innerHTML = avatar + bubble;
  const saveBitBtn = div.querySelector('.ia-save-bit-btn');
  if (saveBitBtn) {
    saveBitBtn.addEventListener('click', function() {
      iaGuardarEnBitacora(texto);
      saveBitBtn.textContent = '✅ En Bitácora';
      saveBitBtn.disabled = true;
    });
  }
  const otBtn = div.querySelector('.ia-ot-btn');
  if (otBtn) {
    otBtn.addEventListener('click', function() {
      if (typeof window.amOTAbrirModal === 'function') {
        var ltOt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
        window.amOTAbrirModal({
          tipo: 'verificacion',
          loteNombre: (ltOt && ltOt.nombre) || 'Lote',
          cultivo: (ltOt && ltOt.data && ltOt.data.cultivo) || '',
          notas: String(texto || '').replace(/\*\*/g, '').slice(0, 300)
        });
      }
    });
  }
  const waBtn = div.querySelector('.ia-wa-btn');
  if (waBtn) {
    waBtn.addEventListener('click', function() { iaCompartirRespuestaWA(texto); });
  }
  const copyBtn = div.querySelector('.ia-copy-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', function() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(String(texto || '')).then(function() {
          copyBtn.textContent = '✅ Copiado';
          setTimeout(function() { copyBtn.textContent = '📋 Copiar'; }, 1500);
        }).catch(function() {});
      }
    });
  }
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function iaAgregarTyping() {
  const chat = $('ia-chat');
  const id = 'typing-' + Date.now();
  const div = document.createElement('div');
  div.className = 'ia-msg-row is-ai';
  div.id = id;
  div.innerHTML = `
    <div class="ia-avatar is-ai">🤖</div>
    <div class="ia-bubble is-ai">
      <div class="ia-typing-dots"><span></span><span></span><span></span></div>
    </div>`;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
  return id;
}

function iaRemoverTyping(id) {
  $(id)?.remove();
}

function iaPreguntar(texto) {
  const input = $('ia-input');
  if (input) { input.value = texto; iaEnviar(); }
}

// ── PREGUNTAS RÁPIDAS (panel lateral) ─────────────────
function iaRenderQuickQuestions() {
  var container = document.getElementById('ia-quick-questions');
  if (!container) return;
  var _ltQ = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  var _ldQ = (_ltQ && _ltQ.data) || {};
  var _ctxQ = (_ltQ && typeof window.amGetContextoCampania === 'function') ? window.amGetContextoCampania(_ltQ) : null;
  var _cultQ = (_ctxQ && _ctxQ.cultivoLabel) || _ldQ.cultivo || 'este cultivo';
  var _dinamicas = [];
  _dinamicas.push('¿Cuál es la acción más urgente hoy en ' + ((_ltQ && _ltQ.nombre) || 'este lote') + ' (' + _cultQ + ')?');
  if (_ldQ.margenRealResumen || _ldQ.economiaPlan) _dinamicas.push('¿Cómo viene mi Margen Real vs Presupuesto en ' + _cultQ + ' y dónde está el mayor riesgo?');
  if (_ldQ.ndviSeguimiento) _dinamicas.push('Interpretá la escena Sentinel-2 actual (NDVI/NDMI/NDRE) y los focos GPS de este lote.');
  if (_ldQ.huellaCarbono) _dinamicas.push('¿Cómo bajo más la Huella de Carbono de este lote para maximizar aptitud ISCC y bonos?');
  _dinamicas.push('¿Qué lotes de mi cartera priorizo visitar hoy según el Radar?');

  var grupos = [
    { titulo: '⚡ Prioridad del lote y flota', cls: 'is-green', preguntas: _dinamicas },
    { titulo: '🌾 Siembra y Manejo', cls: 'is-green', preguntas: [
        '¿Conviene sembrar ' + _cultQ + ' con la humedad y pronóstico actual o esperar la lluvia?',
        '¿Qué plagas de suelo, malezas y curasemilla debo priorizar antes de entrar?',
        '¿Tengo ventana de pulverización hoy y necesito corregir calidad de agua?'
    ]},
    { titulo: '💰 Economía y Comercialización', cls: 'is-gold', preguntas: [
        '¿Cuál es el punto de equilibrio real y el techo de alquiler de este lote?',
        '¿Conviene vender ' + _cultQ + ' hoy en disponible o guardar en silo bolsa?'
    ]},
    { titulo: '💧 Agua y Clima ENSO', cls: 'is-blue', preguntas: [
        '¿Cómo impacta el escenario ENSO actual en la reserva hídrica de ' + _cultQ + '?',
        '¿Qué estrategia de reposición nutricional conviene según mi suelo y antecesor?'
    ]}
  ];
  var html = '';
  grupos.forEach(function(g, idx) {
    html += '<div class="ia-q-grp-ttl"' + (idx === 0 ? ' style="margin-top:0"' : '') + '>' + g.titulo + '</div>';
    g.preguntas.forEach(function(p) {
      var pEsc = p.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
      html += '<button type="button" class="ia-q-btn ' + g.cls + '" onclick="iaPreguntar(\'' + pEsc + '\')">' + p + '</button>';
    });
  });
  container.innerHTML = html;
}

// ── ACTUALIZAR BANNER DE CONTEXTO ─────────────────────
function iaActualizarContextoBanner() {
  iaCargarHistorialLote(false);
  iaRenderQuickQuestions();
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  const data = (lote && lote.data) || {};
  const ctxCamp = (lote && typeof window.amGetContextoCampania === 'function') ? window.amGetContextoCampania(lote) : null;
  const coord = data.coord || $('s-coord')?.value;
  const cult  = (ctxCamp && ctxCamp.cultivoLabel) || data.cultivo || gv('s-cultivo');
  const banner = $('ia-contexto-banner');
  const resumen = $('ia-contexto-resumen');
  const welcome = $('ia-welcome-text');
  if (!banner || !resumen) return;

  if (lote || coord) {
    const hydPct = lote && lote._hidricoLive && isFinite(Number(lote._hidricoLive.pct)) ? Math.round(lote._hidricoLive.pct) + '%' : null;
    const ndviVal = data.ndviSeguimiento && (data.ndviSeguimiento.mean != null ? Number(data.ndviSeguimiento.mean).toFixed(2) : (data.ndviSeguimiento.estadisticas && data.ndviSeguimiento.estadisticas.mean != null ? Number(data.ndviSeguimiento.estadisticas.mean).toFixed(2) : null));
    const mr = data.margenRealResumen;
    const hc = data.huellaCarbono;
    const ensoLbl = (typeof ENSO_DATA !== 'undefined' && ENSO_DATA && ENSO_DATA.label) ? ENSO_DATA.label : null;

    resumen.innerHTML = [
      lote && lote.nombre ? `<span class="ia-ctx-pill is-gold">📂 ${lote.nombre}${data.superficie ? ' · ' + data.superficie + ' ha' : ''}</span>` : null,
      cult ? `<span class="ia-ctx-pill is-green">🌾 ${cult}</span>` : null,
      hydPct ? `<span class="ia-ctx-pill is-blue">💧 Agua ${hydPct}</span>` : null,
      ndviVal ? `<span class="ia-ctx-pill is-green">🛰️ NDVI ${ndviVal}</span>` : null,
      mr ? `<span class="ia-ctx-pill is-gold">💰 Real USD ${mr.margenRealHa}/ha</span>` : null,
      hc ? `<span class="ia-ctx-pill">🌍 ${hc.brutaTon} kg CO₂/t</span>` : null,
      ensoLbl ? `<span class="ia-ctx-pill">🌊 ${ensoLbl}</span>` : null
    ].filter(Boolean).join('');
    banner.classList.remove('hidden');
    if (welcome) {
      welcome.innerHTML = 'Hola! Soy el asistente agronómico de AgroMotor. Ya estoy conectado a la memoria completa de <strong>' + ((lote && lote.nombre) || 'tu lote') + '</strong> (' + (cult || 'campaña activa') + '): clima, balance hídrico, Sentinel-2, nutrición, sanidad, margen real y huella de carbono.<br><br>Consultame por texto, dictá por voz 🎙️ o subí una foto de campo 📸 para diagnóstico visual.';
    }
  } else {
    banner.classList.add('hidden');
    if (welcome) {
      welcome.innerHTML = 'Hola! Soy el asistente agronómico de AgroMotor. Puedo ayudarte a interpretar datos de lote o responder preguntas generales sobre siembra, suelo, clima, cultivares y economía de campaña.<br><br>Cuando selecciones un lote con coordenadas, voy a usarlo automáticamente como contexto.';
    }
  }
}

function iaActualizarContador(remaining, total) {
  var el = $('ia-counter');
  if (!el) return;
  if (remaining === -1) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  var pct = total > 0 ? remaining / total : 0;
  var color = pct > 0.4 ? '#74D698' : pct > 0.15 ? '#E5B85B' : '#FF857A';
  el.style.color = color;
  el.textContent = remaining > 0
    ? remaining + ' de ' + total + ' consultas disponibles este mes'
    : 'Límite mensual alcanzado · Se reinicia el próximo mes';
}

// ════════════════════════════════════════════════════════
// MÓDULO MAPA DISTRIBUIDORES — Leaflet + OpenStreetMap
// ════════════════════════════════════════════════════════

let MAPA_L       = null;   // instancia Leaflet
let MAPA_MARKERS = [];     // markers actuales
let MAPA_LOTE    = null;   // marker del lote
let MAPA_INIT    = false;  // ya inicializado

// Íconos Leaflet personalizados
function mapaIcono(destacado, verificado) {
  const color = destacado ? '#B87A20' : verificado ? '#2A7A4A' : '#4A8C5C';
  const size  = destacado ? 36 : 30;
  return L.divIcon({
    className: '',
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;
      background:${color};border:2px solid white;
      box-shadow:0 2px 6px rgba(0,0,0,.3);
      transform:rotate(-45deg);
      display:flex;align-items:center;justify-content:center">
      <span style="transform:rotate(45deg);font-size:${destacado?14:11}px">${destacado?'⭐':'🏪'}</span>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size/2, size],
    popupAnchor: [0, -size]
  });
}

function mapaIconoLote() {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:40px;height:40px;border-radius:50%;
      background:linear-gradient(135deg,#1A3320,#2D5A3D);
      border:3px solid white;
      box-shadow:0 2px 10px rgba(0,0,0,.4);
      display:flex;align-items:center;justify-content:center;
      font-size:18px">📍</div>`,
    iconSize: [40,40],
    iconAnchor: [20,40],
    popupAnchor: [0,-40]
  });
}

// Inicializar mapa Leaflet
function mapaInicializar(lat, lon) {
  if (MAPA_INIT && MAPA_L) {
    MAPA_L.setView([lat, lon], 9);
    return;
  }

  $('mp-mapa-placeholder').style.display = 'none';
  $('mp-mapa').style.display = 'block';

  MAPA_L = L.map('mp-mapa', {
    center: [lat || -33.5, lon || -61.0],
    zoom: lat ? 9 : 6,
    zoomControl: true,
    attributionControl: true
  });

  // Capa base OpenStreetMap
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18
  }).addTo(MAPA_L);

  MAPA_INIT = true;
}

function mapaCoordLoteActivo() {
  try {
    var lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
    var d = (lote && lote.data) || {};
    var coordTxt = d.coord || d.coordenadas || d.centroide || (lote && (lote.coord || lote.coordenadas)) || $('s-coord')?.value || $('suelo-coord')?.value || '';
    if (!coordTxt && Array.isArray(lote && lote.polygon) && lote.polygon.length) {
      var sum = lote.polygon.reduce(function(acc, p) {
        return { lat: acc.lat + parseFloat(p.lat), lon: acc.lon + parseFloat(p.lng || p.lon) };
      }, { lat: 0, lon: 0 });
      var n = lote.polygon.length;
      return { lat: sum.lat / n, lon: sum.lon / n, label: (lote.nombre || 'Lote activo') + ' - centroide' };
    }
    if (!coordTxt) return null;
    var parsed = (typeof parsCoord === 'function') ? parsCoord(coordTxt) : String(coordTxt).replace(/\s/g, '').split(',').map(parseFloat);
    if (!parsed || parsed.length < 2 || isNaN(parsed[0]) || isNaN(parsed[1])) return null;
    return { lat: parsed[0], lon: parsed[1], label: (lote && lote.nombre ? lote.nombre + ' - ' : '') + String(coordTxt).slice(0, 30) };
  } catch(e) {
    return null;
  }
}

// Renderizar lista lateral y markers en el mapa
function mapaFiltrar() {
  const especie   = gv('mp-especie')    || '';
  const empresa   = gv('mp-empresa')    || '';
  const tipo      = gv('mp-tipo')       || '';
  const radio     = parseInt(gv('mp-radio') || '200');
  const soloDest  = $('mp-solo-dest')?.checked;
  const soloVer   = $('mp-solo-ver')?.checked;

  // Obtener coordenadas del lote si están disponibles
  let latLote = null, lonLote = null, coordTxt = '';
  const coordLote = mapaCoordLoteActivo();
  if (coordLote) {
    latLote = coordLote.lat;
    lonLote = coordLote.lon;
    coordTxt = coordLote.label;
  }

  const filtrosBase = d => {
    if (especie  && !d.especies.includes(especie))   return false;
    if (empresa  && !d.empresas.includes(empresa))   return false;
    if (tipo     && d.tipo !== tipo)                  return false;
    if (soloDest && !d.dest)                          return false;
    if (soloVer  && !d.ver)                           return false;
    return true;
  };

  // Filtrar DB
  let lista = DC_DB.filter(d => {
    if (!filtrosBase(d)) return false;
    if (latLote !== null) {
      const km = dcDistancia(latLote, lonLote, d.lat, d.lon);
      if (km > radio) return false;
      d._km = km;
    } else {
      d._km = null;
    }
    return true;
  });

  let radioAuto = false;
  if (latLote !== null && lista.length === 0) {
    lista = DC_DB.filter(filtrosBase)
      .map(d => ({ ...d, _km: dcDistancia(latLote, lonLote, d.lat, d.lon) }))
      .sort((a, b) => a._km - b._km)
      .slice(0, 5);
    radioAuto = lista.length > 0;
  }

  // Ordenar: destacados primero, luego por distancia
  lista.sort((a, b) => {
    if (a.dest && !b.dest) return -1;
    if (!a.dest && b.dest) return 1;
    if (a._km !== null && b._km !== null) return a._km - b._km;
    return (b.ver?1:0) - (a.ver?1:0);
  });

  // Inicializar mapa centrado en el lote o en la pampa
  const centerLat = latLote || -33.5;
  const centerLon = lonLote || -61.0;
  mapaInicializar(centerLat, centerLon);

  // Limpiar markers anteriores
  MAPA_MARKERS.forEach(m => m.remove());
  MAPA_MARKERS = [];
  if (MAPA_LOTE) { MAPA_LOTE.remove(); MAPA_LOTE = null; }

  // Marker del lote
  if (latLote !== null) {
    MAPA_LOTE = L.marker([latLote, lonLote], { icon: mapaIconoLote(), zIndexOffset: 1000 })
      .addTo(MAPA_L)
      .bindPopup('<strong>📍 Tu lote</strong>');
    $('mp-lote-banner').classList.remove('hidden');
    $('mp-lote-coord').textContent = coordTxt;
  }

  // Agregar markers de distribuidores
  lista.forEach(d => {
    const marker = L.marker([d.lat, d.lon], { icon: mapaIcono(d.dest, d.ver) })
      .addTo(MAPA_L)
      .bindPopup(`
        <div style="font-family:'DM Sans',sans-serif;min-width:200px">
          <div style="font-weight:700;font-size:.9rem;margin-bottom:.3rem">
            ${d.dest?'⭐ ':''}${d.nombre}
          </div>
          <div style="font-size:.75rem;color:#666;margin-bottom:.4rem">${d.tipo} · ${d.loc}, ${d.prov}</div>
          ${d._km!==null?`<div style="font-size:.8rem;font-weight:600;color:#2A7A4A;margin-bottom:.4rem">📍 ${d._km.toFixed(0)} km del lote</div>`:''}
          <div style="display:flex;flex-wrap:wrap;gap:.2rem;margin-bottom:.5rem">
            ${d.empresas.slice(0,3).map(e=>`<span style="background:#e8f4e8;color:#1A5C2A;padding:.1rem .4rem;border-radius:5px;font-size:.68rem">${e}</span>`).join('')}
          </div>
          <div style="display:flex;gap:.4rem;flex-wrap:wrap">
            ${d.wa?`<a href="https://wa.me/${d.wa}?text=Hola, vi su negocio en AgroMotor" target="_blank" style="background:#25D366;color:white;padding:.3rem .6rem;border-radius:6px;font-size:.72rem;text-decoration:none;font-weight:600">💬 WhatsApp</a>`:''}
            ${d.tel?`<a href="tel:+54${d.tel.replace(/\D/g,'').slice(-10)}" style="background:#2A7A4A;color:white;padding:.3rem .6rem;border-radius:6px;font-size:.72rem;text-decoration:none;font-weight:600">📞 Llamar</a>`:''}
          </div>
        </div>
      `, { maxWidth: 280 });

    marker.on('click', () => mapaSeleccionar(d));
    MAPA_MARKERS.push(marker);
  });

  // Ajustar vista para mostrar todos los markers
  if (MAPA_MARKERS.length > 0 && MAPA_L) {
    const group = L.featureGroup([
      ...MAPA_MARKERS,
      ...(MAPA_LOTE ? [MAPA_LOTE] : [])
    ]);
    MAPA_L.fitBounds(group.getBounds().pad(0.1));
  }

  // Actualizar lista lateral
  const radioTexto = radioAuto && lista.length
    ? ` · sin resultados en ${radio} km; mostrando los mas cercanos hasta ${Math.ceil(Math.max.apply(null, lista.map(d => d._km || 0)))} km`
    : (latLote ? ` en radio de ${radio} km` : '');
  $('mp-count').textContent = `${lista.length} distribuidor${lista.length!==1?'es':''} encontrado${lista.length!==1?'s':''}${radioTexto}`;

  $('mp-lista').innerHTML = lista.length === 0
    ? `<div class="alert info"><span class="ai">🔍</span><div class="ac">No hay distribuidores con esos filtros. Ampliá el radio o quitá algún filtro.</div></div>`
    : lista.map(d => {
        const kmStr = d._km !== null ? `<span style="font-weight:700;color:${d._km<50?'var(--ok)':d._km<100?'var(--caution)':'rgba(74,46,26,.5)'}"> · ${d._km.toFixed(0)} km</span>` : '';
        return `
        <div onclick="mapaSeleccionar(DC_DB.find(x=>x.id==='${d.id}'))"
          style="border:${d.dest?'2px solid rgba(200,162,85,.5)':'1px solid var(--border)'};
                 border-radius:10px;padding:.75rem;cursor:pointer;
                 background:${d.dest?'rgba(200,162,85,.04)':'white'};
                 transition:box-shadow .15s"
          onmouseenter="this.style.boxShadow='0 2px 12px rgba(74,46,26,.1)'"
          onmouseleave="this.style.boxShadow='none'">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div style="font-weight:700;font-size:.84rem">${d.dest?'⭐ ':''}${d.nombre}</div>
            <div style="font-size:.72rem;color:rgba(74,46,26,.5)">${d.ver?'✓':''}</div>
          </div>
          <div style="font-size:.72rem;color:rgba(74,46,26,.55);margin:.15rem 0">${d.tipo} · ${d.loc}${kmStr}</div>
          <div style="display:flex;flex-wrap:wrap;gap:.25rem;margin-top:.3rem">
            ${d.empresas.slice(0,4).map(e=>`<span style="background:rgba(74,140,92,.08);color:var(--canopy);padding:.1rem .4rem;border-radius:6px;font-size:.67rem">${e}</span>`).join('')}
          </div>
        </div>`;
      }).join('');
}

// Seleccionar distribuidor — resalta en mapa y muestra detalle
function mapaSeleccionar(d) {
  if (!d) return;

  // Centrar mapa en el distribuidor
  if (MAPA_L) MAPA_L.setView([d.lat, d.lon], 12);

  // Abrir popup del marker correspondiente
  const marker = MAPA_MARKERS.find(m => {
    const ll = m.getLatLng();
    return Math.abs(ll.lat - d.lat) < 0.001 && Math.abs(ll.lng - d.lon) < 0.001;
  });
  if (marker) marker.openPopup();

  // Panel de detalle
  const kmStr = d._km !== null ? `<span style="color:${d._km<50?'var(--ok)':d._km<100?'var(--caution)':'var(--ink)'}"> · ${d._km.toFixed(0)} km del lote</span>` : '';

  $('mp-seleccionado').innerHTML = `
    <div style="border:2px solid var(--canopy);border-radius:12px;padding:1rem;background:rgba(74,140,92,.04)">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:.6rem">
        <div>
          <div style="font-weight:700;font-size:.95rem">${d.dest?'⭐ ':''}${d.nombre}</div>
          <div style="font-size:.75rem;color:rgba(74,46,26,.55)">${d.tipo} · ${d.loc}, ${d.prov}${kmStr}</div>
        </div>
        ${d.ver?'<span style="background:rgba(42,122,74,.1);color:var(--ok);font-size:.68rem;padding:.2rem .5rem;border-radius:6px;font-weight:600">✓ Verificado</span>':''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:.3rem;margin-bottom:.7rem">
        ${d.empresas.map(e=>`<span style="background:rgba(74,140,92,.1);color:var(--canopy);padding:.2rem .5rem;border-radius:8px;font-size:.73rem;font-weight:500">${e}</span>`).join('')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:.4rem">
        ${d.wa    ? `<a href="https://wa.me/${d.wa}?text=Hola, vi su negocio en AgroMotor y me gustaría consultar disponibilidad de semillas" target="_blank" style="display:inline-flex;align-items:center;gap:.3rem;background:#25D366;color:white;padding:.4rem .8rem;border-radius:8px;font-size:.75rem;font-weight:600;text-decoration:none">💬 WhatsApp</a>` : ''}
        ${d.tel   ? `<a href="tel:+54${d.tel.replace(/\D/g,'').slice(-10)}" style="display:inline-flex;align-items:center;gap:.3rem;background:var(--canopy);color:white;padding:.4rem .8rem;border-radius:8px;font-size:.75rem;font-weight:600;text-decoration:none">📞 ${d.tel}</a>` : ''}
        ${d.email ? `<a href="mailto:${d.email}" style="display:inline-flex;align-items:center;gap:.3rem;background:rgba(42,90,140,.9);color:white;padding:.4rem .8rem;border-radius:8px;font-size:.75rem;font-weight:600;text-decoration:none">✉️ Email</a>` : ''}
        ${d.web   ? `<a href="https://${d.web}" target="_blank" style="display:inline-flex;align-items:center;gap:.3rem;background:rgba(74,46,26,.08);color:var(--earth);padding:.4rem .8rem;border-radius:8px;font-size:.75rem;font-weight:600;text-decoration:none;border:1px solid var(--border)">🌐 ${d.web}</a>` : ''}
      </div>
    </div>`;

  $('mp-seleccionado').classList.remove('hidden');
}

// ── NAV ──
// ── INIT preguntas rápidas al cargar ──
document.addEventListener('DOMContentLoaded', function() {
  if (typeof iaRenderQuickQuestions === 'function') iaRenderQuickQuestions();
});

  // Exposición a global
  window.iaEnviar = iaEnviar;
  window.iaConstruirContexto = iaConstruirContexto;
  window.iaAdjuntarFoto = iaAdjuntarFoto;
  window.iaLimpiarFoto = iaLimpiarFoto;
  window.iaDictarVoz = iaDictarVoz;
  window.iaGuardarEnBitacora = iaGuardarEnBitacora;
  window.iaCompartirRespuestaWA = iaCompartirRespuestaWA;
  window.iaLimpiarHistorial = iaLimpiarHistorial;
  window.iaCargarHistorialLote = iaCargarHistorialLote;
  window.iaPreguntar = iaPreguntar;
  window.iaRenderQuickQuestions = iaRenderQuickQuestions;
  window.iaActualizarContextoBanner = iaActualizarContextoBanner;
  
  window.mapaInicializar = mapaInicializar;
  window.mapaFiltrar = mapaFiltrar;
  window.mapaSeleccionar = mapaSeleccionar;

})();

