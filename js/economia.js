// ════════════════════════════════════════════════════════
// AGROMOTOR — economia.js
// Economía de campaña · dólar vía proxy AgroMotor
// Márgenes HOY vs COSECHA · Punto de equilibrio
// Fertilización NPK · Maquinaria productividad
// ════════════════════════════════════════════════════════

(function() {
  window.AM = window.AM || {};
  window.AM.economia = {};

  let EC_DOLAR = { oficial:1080, blue:1085, mep:1090, ccl:1095, ts:null, fuente:'Referencia' };
  const EC_DOLAR_CACHE_KEY = 'am_economia_dolar_cache_v1';

function ecGuardarDolarCache() {
  try {
    localStorage.setItem(EC_DOLAR_CACHE_KEY, JSON.stringify({
      dolar: EC_DOLAR,
      ts: new Date().toISOString()
    }));
  } catch (_) {}
}

function ecLeerDolarCache() {
  try {
    const raw = localStorage.getItem(EC_DOLAR_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.dolar ? parsed : null;
  } catch (_) {
    return null;
  }
}

async function ecActualizarDolar() {
  const badge = $('ec-dolar-badge');
  if (badge) badge.textContent = '⟳ actualizando...';
  try {
    // Proxy AgroMotor para evitar problemas de CORS y normalizar fallbacks.
    const res = await Promise.race([
      fetch(((window.AM_CONFIG && window.AM_CONFIG.marketProxy) || '/api/market') + '?type=usd', { headers: { 'Accept': 'application/json' } }),
      new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),8000))
    ]);
    if (!res.ok) throw new Error('HTTP '+res.status);
    const payload = await res.json();
    if (!payload || !payload.ok || !Array.isArray(payload.data)) {
      throw new Error((payload && payload.error) || 'sin datos');
    }
    const datos = payload.data;

    // Parsear respuesta
    datos.forEach(d => {
      const c = d.casa?.toLowerCase();
      const v = d.venta ?? d.compra;
      if (!v) return;
      if (c === 'oficial')   EC_DOLAR.oficial = v;
      else if (c === 'blue') EC_DOLAR.blue    = v;
      else if (c === 'bolsa' || c === 'mep') EC_DOLAR.mep = v;
      else if (c === 'contadoconliqui' || c === 'ccl') EC_DOLAR.ccl = v;
    });
    EC_DOLAR.ts = new Date();
    EC_DOLAR.fuente = 'Actualizado via AgroMotor';
    window.EC_DOLAR = EC_DOLAR; // exponer para asistente.js y otros módulos
    ecGuardarDolarCache();

    // Mostrar panel
    ecRenderDolar();
    if (badge) badge.textContent = `Actualizado - dolar via AgroMotor - ${EC_DOLAR.ts.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}`;
    ecCalc();

  } catch(e) {
    console.warn('Dolar proxy:', e.message);
    const cache = ecLeerDolarCache();
    if (cache && cache.dolar) {
      EC_DOLAR = {
        ...EC_DOLAR,
        ...cache.dolar,
        ts: cache.dolar.ts ? new Date(cache.dolar.ts) : (cache.ts ? new Date(cache.ts) : null),
        fuente: 'Ultimo dato guardado'
      };
      window.EC_DOLAR = EC_DOLAR;
      if (badge) badge.textContent = 'Ultimo dato guardado - dolar';
      ecRenderDolar();
      ecCalc();
      return;
    }
    if (badge) badge.textContent = 'Completar/validar manualmente - usando referencia';
    ecRenderDolar();
    ecCalc();
  }
}

function ecRenderDolar() {
  const panel = $('ec-dolar-panel');
  if (!panel) return;
  const ts = EC_DOLAR.ts
    ? EC_DOLAR.ts.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})
    : 'Referencia';
  const fuente = EC_DOLAR.fuente || 'Actualizado via AgroMotor';
  const fuenteLower = fuente.toLowerCase();
  const fuenteTipo = fuenteLower.includes('guardado') ? 'cache' : (fuenteLower.includes('referencia') ? 'manual' : 'ok');
  const fuenteLabel = fuenteTipo === 'cache'
    ? 'Ultimo dato guardado'
    : (fuenteTipo === 'manual' ? 'Completar/validar manualmente' : 'Actualizado');
  const fuenteDetalle = fuenteTipo === 'manual'
    ? 'dolar de referencia'
    : 'dolar via AgroMotor';

  panel.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem;margin-bottom:.5rem">
      <div style="background:rgba(74,140,92,.08);border-radius:8px;padding:.6rem .8rem;text-align:center">
        <div style="font-size:.62rem;color:rgba(74,46,26,.5);font-weight:600;text-transform:uppercase;letter-spacing:.08em">Oficial</div>
        <div style="font-size:1.2rem;font-weight:700;color:var(--canopy)">$${EC_DOLAR.oficial.toLocaleString('es-AR')}</div>
      </div>
      <div style="background:rgba(74,46,26,.06);border-radius:8px;padding:.6rem .8rem;text-align:center">
        <div style="font-size:.62rem;color:rgba(74,46,26,.5);font-weight:600;text-transform:uppercase;letter-spacing:.08em">Blue</div>
        <div style="font-size:1.2rem;font-weight:700;color:var(--warn)">$${EC_DOLAR.blue.toLocaleString('es-AR')}</div>
      </div>
      <div style="background:rgba(42,90,140,.06);border-radius:8px;padding:.6rem .8rem;text-align:center">
        <div style="font-size:.62rem;color:rgba(74,46,26,.5);font-weight:600;text-transform:uppercase;letter-spacing:.08em">MEP</div>
        <div style="font-size:1.2rem;font-weight:700;color:#2A5A8C">$${EC_DOLAR.mep.toLocaleString('es-AR')}</div>
      </div>
      <div style="background:rgba(42,90,140,.04);border-radius:8px;padding:.6rem .8rem;text-align:center">
        <div style="font-size:.62rem;color:rgba(74,46,26,.5);font-weight:600;text-transform:uppercase;letter-spacing:.08em">CCL</div>
        <div style="font-size:1.2rem;font-weight:700;color:#2A5A8C">$${EC_DOLAR.ccl.toLocaleString('es-AR')}</div>
      </div>
    </div>
    <div style="font-size:.68rem;text-align:center">
      <span class="am-source-note am-source-${fuenteTipo}"><strong>${fuenteLabel}:</strong> ${fuenteDetalle} - ${ts}</span>
    </div>`;
}


function _ecNormCult(c) {
  return String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function ecBuildInputsDesdeLote(lote) {
  const ld = (lote && lote.data) || {};
  const ctx = lote && typeof window.amGetContextoCampania === 'function'
    ? window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
    : null;
  const uc = ld.ultimaCosecha || null;
  const cult = (ctx && ctx.cultivoLabel) || ld.cultivo || (uc && uc.cultivo) || (typeof gv === 'function' ? gv('s-cultivo') : '') || 'Soja';
  const costos = EC_COSTOS_BASE[cult] || EC_COSTOS_BASE.Soja;
  const info   = EC_COSECHA_INFO[cult] || EC_COSECHA_INFO.Soja;
  const mismoCultUc = !!(uc && _ecNormCult(uc.cultivo) === _ecNormCult(cult));

  // Rendimiento: ultimaCosecha (mismo cultivo) > proyectado p50 > objetivo > base
  let rend = EC_REND_BASE[cult] || 3.2;
  const rCandidates = [
    mismoCultUc ? parseFloat(uc.rindeTha) : NaN,
    parseFloat(ld.rendimientoProyectado && (ld.rendimientoProyectado.p50 || ld.rendimientoProyectado.rendProyectado)),
    parseFloat((ctx && ctx.rendimientoObjetivo) || ld.rendimientoObjetivo)
  ];
  for (let i = 0; i < rCandidates.length; i++) {
    if (isFinite(rCandidates[i]) && rCandidates[i] > 0) {
      rend = rCandidates[i] > 18 ? Math.round((rCandidates[i] / 10) * 100) / 100 : Math.round(rCandidates[i] * 100) / 100;
      break;
    }
  }

  // Fertilización real heredada de Nutrición (nutricionPlan.costoTotal)
  const nutPlan = ld.nutricionPlan || null;
  const nutMismoCult = !!(nutPlan && (!nutPlan.cultivo || _ecNormCult(nutPlan.cultivo) === _ecNormCult(cult)));
  const fertilReal = (nutMismoCult && isFinite(Number(nutPlan.costoTotal)) && Number(nutPlan.costoTotal) > 0)
    ? Math.round(Number(nutPlan.costoTotal))
    : costos.fertil;

  // Precio FOB disponible del cultivo activo (nunca arrastra el cultivo anterior)
  const fobSync = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cult) : null;
  const precioDisp = (mismoCultUc && isFinite(Number(uc.precioUsdTon)) && Number(uc.precioUsdTon) > 50)
    ? Math.round(Number(uc.precioUsdTon))
    : ((fobSync && fobSync.disponible > 0) ? Math.round(fobSync.disponible) : 290);

  return {
    cult, costos, info, rend,
    sup: parseFloat(ld.superficie) || 0,
    semilla: costos.semilla,
    fertil: fertilReal,
    fertilFuente: (nutMismoCult && nutPlan && Number(nutPlan.costoTotal) > 0) ? 'Plan Nutrición' : 'Referencia',
    agroquim: costos.agroquim,
    siembra: costos.siembra,
    cosecha: costos.cosecha,
    otros: costos.otros,
    precioDisp,
    precioFut: Math.max(100, precioDisp + info.spreadHist)
  };
}
window.ecBuildInputsDesdeLote = ecBuildInputsDesdeLote;

function ecActualizarCultivo() {
  const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  const inp = ecBuildInputsDesdeLote(lote);
  const cult = inp.cult;
  const loteKey = (lote ? lote.id : 'default') + '|' + _ecNormCult(cult);
  const cambioContexto = window._ecContextoActual !== loteKey;
  window._ecContextoActual = loteKey;
  window._ecCultivoActivo = cult;
  if ($('ec-lbl-cult')) $('ec-lbl-cult').textContent = cult;
  if (inp.sup > 0 && $('ec-sup') && (cambioContexto || !$('ec-sup').dataset.userEdited)) {
    $('ec-sup').value = Math.round(inp.sup * 10) / 10;
  }

  const setIfAuto = (id, val) => {
    const el = $(id);
    if (!el) return;
    if (cambioContexto) delete el.dataset.userEdited;
    if (cambioContexto || !el.dataset.userEdited) el.value = val;
  };
  setIfAuto('ec-semilla', inp.semilla);
  setIfAuto('ec-fertil', inp.fertil);
  setIfAuto('ec-agroquim', inp.agroquim);
  setIfAuto('ec-siembra', inp.siembra);
  setIfAuto('ec-cosecha', inp.cosecha);
  setIfAuto('ec-otros', inp.otros);
  setIfAuto('ec-rend', inp.rend);
  setIfAuto('ec-rend-fut', inp.rend);
  setIfAuto('ec-precio-disp', inp.precioDisp);
  setIfAuto('ec-precio-fut', inp.precioFut);

  if ($('ec-futuro-label')) $('ec-futuro-label').textContent = ` — ${inp.info.mes} ${new Date().getFullYear()}`;

  if (typeof window.amGetPreciosGrano === 'function') {
    window.amGetPreciosGrano(false).then(() => {
      if (window._ecContextoActual !== loteKey) return;
      const fresh = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cult) : null;
      if (fresh && fresh.disponible > 0 && $('ec-precio-disp') && !$('ec-precio-disp').dataset.userEdited) {
        $('ec-precio-disp').value = fresh.disponible;
        if ($('ec-precio-fut')) $('ec-precio-fut').value = Math.max(100, fresh.disponible + inp.info.spreadHist);
        ecCalc();
      }
    }).catch(() => {});
  }

  ecCalc();
}

function ecCalc() {
  const _ltEc = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  const cult = window._ecCultivoActivo || (_ltEc && _ltEc.data && _ltEc.data.cultivo) || gv('s-cultivo') || 'Soja';
  if ($('ec-lbl-cult')) $('ec-lbl-cult').textContent = cult;
  const sup      = gi('ec-sup')     || 100;
  const rendDisp = gi('ec-rend')    || 3.2;
  const rendFut  = gi('ec-rend-fut')|| 3.2;
  const pDisp    = gi('ec-precio-disp') || 290;  // USD/t disponible
  const pFut     = gi('ec-precio-fut')  || 280;  // USD/t futuro
  const info     = EC_COSECHA_INFO[cult] || EC_COSECHA_INFO.Soja;

  // Precio en USD/qq
  const qqFactor  = ecToneladasAqq(cult);
  const pDispQQ   = pDisp / qqFactor;
  const pFutQQ    = pFut  / qqFactor;
  if ($('ec-precio-qq')) $('ec-precio-qq').value = pDispQQ.toFixed(2);
  try { localStorage.setItem('am_precio_quintal', pDispQQ.toFixed(2)); localStorage.setItem('am_precio_quintal_' + _ecNormCult(cult), pDispQQ.toFixed(2)); } catch (_) {}
  const spread = pFut - pDisp;
  if ($('ec-spread')) {
    $('ec-spread').value = (spread >= 0 ? '+' : '') + spread.toFixed(0);
    $('ec-spread').style.color = spread >= 0 ? 'var(--ok)' : 'var(--warn)';
  }

  // Costos directos
  const costoDir = gi('ec-semilla') + gi('ec-fertil') + gi('ec-agroquim') +
                   gi('ec-siembra') + gi('ec-cosecha') + gi('ec-otros');

  // Flete (USD/t * rendimiento * km/100)
  const km       = gi('ec-km')        || 30;
  const flTar    = gi('ec-flete-tar') || 8.5;
  const fleteDisp = rendDisp * (flTar * km / 100);
  const fleteFut  = rendFut  * (flTar * km / 100);

  // Comisión sobre ingreso bruto
  const comision  = gi('ec-comision') / 100;
  const secado    = gi('ec-secado');

  // Arrendamiento
  const tenencia = gv('ec-tenencia') || 'propia';
  let arrUSD_Disp = 0, arrUSD_Fut = 0;
  if (tenencia === 'arriendo') {
    const arrQQ     = gi('ec-arriendo-qq') || 10;
    arrUSD_Disp     = arrQQ * pDispQQ;
    arrUSD_Fut      = arrQQ * pFutQQ;
  }
  $('ec-arriendo-box').style.display = tenencia === 'arriendo' ? '' : 'none';

  // INGRESO BRUTO (USD/ha)
  const ingBrutDisp = rendDisp * pDisp;
  const ingBrutFut  = rendFut  * pFut;

  // Gastos de comercialización
  const gasComDisp = ingBrutDisp * comision + fleteDisp + secado;
  const gasComFut  = ingBrutFut  * comision + fleteFut  + secado;

  // COSTO TOTAL
  const costoTotalDisp = costoDir + gasComDisp + arrUSD_Disp;
  const costoTotalFut  = costoDir + gasComFut  + arrUSD_Fut;

  // MARGEN BRUTO (USD/ha)
  const margenDisp = ingBrutDisp - costoTotalDisp;
  const margenFut  = ingBrutFut  - costoTotalFut;

  // MARGEN EN QQ/ha (a precio disponible)
  const margenQQDisp = margenDisp / pDispQQ;
  const margenQQFut  = margenFut  / pFutQQ;

  // Punto de equilibrio (t/ha necesarias para cubrir costos)
  const peDisp = costoTotalDisp / pDisp;
  const peFut  = costoTotalFut  / pFut;

  // Rentabilidad sobre costos
  const rentDisp = margenDisp / costoTotalDisp * 100;
  const rentFut  = margenFut  / costoTotalFut  * 100;

  // Ingreso total lote
  const ingTotalDisp = margenDisp * sup;
  const ingTotalFut  = margenFut  * sup;

  // ── Render resultados ──
  $('ec-r-precio-disp').textContent = `USD ${pDisp}/t`;
  $('ec-r-precio-fut').textContent  = `USD ${pFut}/t`;
  $('ec-r-ing-disp').textContent    = `USD ${ingBrutDisp.toFixed(0)}/ha`;
  $('ec-r-ing-fut').textContent     = `USD ${ingBrutFut.toFixed(0)}/ha`;
  $('ec-r-futuro-mes').textContent  = `Futuro ${info.mes} · ${info.contrato}`;

  // Tabla comparativa
  const fmtUSD = v => v < 0 ? `<span style="color:var(--warn)">(${Math.abs(v).toFixed(0)})</span>` : v.toFixed(0);
  $('ec-tabla-body').innerHTML = `
    <tr><td>Ingreso bruto</td><td class="mn">${ingBrutDisp.toFixed(0)}</td><td class="mn">${ingBrutFut.toFixed(0)}</td></tr>
    <tr><td style="padding-left:1.2rem;color:rgba(74,46,26,.6)">— Costos directos</td><td class="mn">(${costoDir.toFixed(0)})</td><td class="mn">(${costoDir.toFixed(0)})</td></tr>
    <tr><td style="padding-left:1.2rem;color:rgba(74,46,26,.6)">— Comercialización</td><td class="mn">(${gasComDisp.toFixed(0)})</td><td class="mn">(${gasComFut.toFixed(0)})</td></tr>
    ${tenencia==='arriendo'?`<tr><td style="padding-left:1.2rem;color:rgba(74,46,26,.6)">— Arrendamiento</td><td class="mn">(${arrUSD_Disp.toFixed(0)})</td><td class="mn">(${arrUSD_Fut.toFixed(0)})</td></tr>`:''}
    <tr class="hl"><td><strong>Margen bruto (USD/ha)</strong></td>
      <td class="mn"><strong style="color:${margenDisp>=0?'var(--ok)':'var(--warn)'};font-size:1rem">${fmtUSD(margenDisp)}</strong></td>
      <td class="mn"><strong style="color:${margenFut>=0?'var(--ok)':'var(--warn)'};font-size:1rem">${fmtUSD(margenFut)}</strong></td>
    </tr>
    <tr><td><strong>Margen (qq/ha)</strong></td>
      <td class="mn"><strong>${margenQQDisp.toFixed(1)} qq</strong></td>
      <td class="mn"><strong>${margenQQFut.toFixed(1)} qq</strong></td>
    </tr>
    <tr><td>Rentabilidad sobre costos</td>
      <td class="mn" style="color:${rentDisp>=0?'var(--ok)':'var(--warn)'}">${rentDisp.toFixed(1)}%</td>
      <td class="mn" style="color:${rentFut>=0?'var(--ok)':'var(--warn)'}">${rentFut.toFixed(1)}%</td>
    </tr>
    <tr><td>Ingreso neto total (${sup} ha)</td>
      <td class="mn" style="font-weight:600">USD ${(ingTotalDisp/1000).toFixed(1)}k</td>
      <td class="mn" style="font-weight:600">USD ${(ingTotalFut/1000).toFixed(1)}k</td>
    </tr>`;

  // KPIs principales
  const colorM = v => v >= 0 ? '' : 'warn';
  $('ec-kpis').innerHTML = `
    <div class="kc ${colorM(margenDisp)}">
      <div class="kl">Margen hoy</div>
      <div class="kv">${margenDisp.toFixed(0)}</div>
      <div class="ku">USD/ha</div>
    </div>
    <div class="kc ${colorM(margenFut)}">
      <div class="kl">Margen cosecha</div>
      <div class="kv">${margenFut.toFixed(0)}</div>
      <div class="ku">USD/ha</div>
    </div>
    <div class="kc neutral">
      <div class="kl">P. equilibrio</div>
      <div class="kv">${peDisp.toFixed(2)}</div>
      <div class="ku">t/ha · hoy</div>
    </div>
    <div class="kc neutral">
      <div class="kl">Margen lote</div>
      <div class="kv">${(ingTotalDisp/1000).toFixed(1)}k</div>
      <div class="ku">USD total (${sup} ha)</div>
    </div>`;

  // Relación insumo/producto (qq de grano para pagar 1 t de urea)
  const precioUrea = 520; // USD/t urea · referencia campaña 2025/26
  const relUreaDisp = precioUrea / (pDisp / 10); // qq de cultivo por t de urea
  const relUreaFut  = precioUrea / (pFut  / 10);
  $('ec-relaciones').innerHTML = `
    <div style="background:rgba(74,46,26,.04);border-radius:8px;padding:.75rem;border:1px solid var(--border)">
      <div style="font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--earth);margin-bottom:.5rem">
        ⚖️ Relación insumo/producto — Urea (ref. USD ${precioUrea}/t)
      </div>
      <div style="display:flex;gap:1.5rem;font-size:.82rem;flex-wrap:wrap">
        <span>Precio hoy: <strong>${relUreaDisp.toFixed(1)} qq ${cult}/t Urea</strong> ${relUreaDisp>25?'⚠️ desfavorable':relUreaDisp<18?'✅ muy favorable':'✅ normal'}</span>
        <span>A cosecha: <strong>${relUreaFut.toFixed(1)} qq ${cult}/t Urea</strong> ${relUreaFut>25?'⚠️ desfavorable':relUreaFut<18?'✅ muy favorable':'✅ normal'}</span>
      </div>
    </div>`;

  // Punto de equilibrio semáforo
  const peOk = rendDisp >= peDisp * 1.1;
  const peMar = rendDisp >= peDisp;
  $('ec-breakeven').innerHTML = `
    <div class="alert ${peOk?'ok':peMar?'warn':'danger'}">
      <span class="ai">${peOk?'✅':peMar?'⚠️':'🚫'}</span>
      <div class="ac">
        <strong>Punto de equilibrio: ${peDisp.toFixed(2)} t/ha</strong>
        (precio disponible) · ${peFut.toFixed(2)} t/ha a cosecha<br>
        ${peOk?`Tu rendimiento esperado de ${rendDisp} t/ha está <strong>${((rendDisp/peDisp-1)*100).toFixed(0)}% por encima</strong> del punto de equilibrio — margen positivo asegurado.`
              :peMar?`Tu rendimiento esperado apenas supera el punto de equilibrio. Margen ajustado — monitorear condiciones del lote.`
                    :`Con rendimiento de ${rendDisp} t/ha, el lote <strong>no cubre los costos</strong> a precio disponible. Revisar insumos o escenario de precios.`}
      </div>
    </div>`;

  $('ec-res-placeholder').classList.add('hidden');
  $('ec-res').classList.remove('hidden');
}

// ── Sincronización con Store Global ──
// ── Sincronización con Store Global ──
if (typeof AM !== 'undefined' && AM.store) {
  AM.store.subscribe('cultivo', function(val) {
    const ecCult = document.getElementById('ec-cultivo');
    if (ecCult && ecCult.value !== val) {
      ecCult.value = val;
      if (typeof ecActualizarCultivo === 'function') ecActualizarCultivo();
    }
  });

  const ecCult = document.getElementById('ec-cultivo');
  if (ecCult) {
    ecCult.addEventListener('change', function() {
      AM.store.update({ cultivo: this.value });
    });
  }
}

  // Exposición a global por retrocompatibilidad HTML
  window.ecActualizarDolar = ecActualizarDolar;
  window.ecActualizarCultivo = ecActualizarCultivo;
  window.ecCalc = ecCalc;

})();
