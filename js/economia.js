// ════════════════════════════════════════════════════════════════════
// AGROMOTOR — economia.js  v2.0
// Economía Agronómica de Campaña · Argentina
// · Herencia automática de Cultivo, Siembra Variable, Calibración, Nutrición y FOB
// · Flete corto + Flete largo automático al puerto exportador más cercano (GPS + CATAC)
// · Precio Neto en Chacra (FAS tranquera) + Contratos futuros dinámicos
// · 4 modalidades de tierra + Alquiler Máximo de Indiferencia (qq soja / USD)
// · Matriz de Sensibilidad 5×5 (Rendimiento × Precio) con mapa de calor
// · Estructura visual de costos + Capital inmovilizado + ROI + Financiamiento
// · Guardado en lote + Exportación PDF Presupuesto Ejecutivo
// ════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  window.AM = window.AM || {};
  window.AM.economia = {};

  let EC_DOLAR = { oficial: 1180, blue: 1210, mep: 1195, ccl: 1215, ts: null, fuente: 'Referencia' };
  const EC_DOLAR_CACHE_KEY = 'am_economia_dolar_cache_v1';

  // Puertos exportadores principales de Argentina para flete largo automático
  const PUERTOS_AR = [
    { id: 'rosario',     nombre: 'Rosario / Up-River',   lat: -32.950, lon: -60.630 },
    { id: 'sanlorenzo',  nombre: 'San Lorenzo / Timbúes', lat: -32.730, lon: -60.730 },
    { id: 'lima',        nombre: 'Lima / Zárate',         lat: -34.090, lon: -59.020 },
    { id: 'quequen',     nombre: 'Quequén / Necochea',    lat: -38.575, lon: -58.705 },
    { id: 'bahiablanca', nombre: 'Bahía Blanca',          lat: -38.790, lon: -62.270 }
  ];

  // Referencia de precios de insumos 2026 (USD) para relaciones insumo/producto y semilla
  const PRECIOS_REF_INS = {
    ureaTon: 580,
    mapTon: 880,
    glifo100L: 550,
    gasoil100L: 125,
    bolsaMaiz: 235,
    bolsaGirasol: 195,
    bolsaSorgo: 95
  };

  let _ecLastResult = null;
  let _ecFuentes = {};

  function _ecNormCult(c) {
    return String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function _ecCanonCult(c) {
    const n = _ecNormCult(c);
    if (n === 'maiz') return 'Maíz';
    if (n === 'soja') return 'Soja';
    if (n === 'trigo') return 'Trigo';
    if (n === 'cebada') return 'Cebada';
    if (n === 'girasol') return 'Girasol';
    if (n === 'sorgo') return 'Sorgo';
    if (n === 'colza') return 'Colza';
    return c || 'Soja';
  }

  function _haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function _parsCoordEc(raw) {
    if (!raw) return null;
    const p = String(raw).replace(/\s/g, '').split(',');
    const la = parseFloat(p[0]), lo = parseFloat(p[1]);
    return (isFinite(la) && isFinite(lo)) ? { lat: la, lon: lo } : null;
  }

  function ecDetectarPuertoCercano(lote) {
    const ld = (lote && lote.data) || {};
    let pt = _parsCoordEc(ld.coord || ld.coordenadas || (lote && lote.coord));
    if (!pt && Array.isArray(lote && lote.polygon) && lote.polygon.length) {
      let sLa = 0, sLo = 0, c = 0;
      lote.polygon.forEach(p => {
        const la = parseFloat(p.lat), lo = parseFloat(p.lng != null ? p.lng : p.lon);
        if (isFinite(la) && isFinite(lo)) { sLa += la; sLo += lo; c++; }
      });
      if (c > 0) pt = { lat: sLa / c, lon: sLo / c };
    }
    if (!pt) {
      return { nombre: 'Rosario / Up-River', kmLargo: 180, kmCorto: 25, detectado: false };
    }
    let best = PUERTOS_AR[0], minKm = Infinity;
    PUERTOS_AR.forEach(p => {
      const kmRuta = _haversineKm(pt.lat, pt.lon, p.lat, p.lon) * 1.22;
      if (kmRuta < minKm) { minKm = kmRuta; best = p; }
    });
    return {
      id: best.id,
      nombre: best.nombre,
      kmLargo: Math.max(25, Math.round(minKm / 5) * 5),
      kmCorto: 25,
      detectado: true
    };
  }

  // Curva tarifaria CATAC / FADEEAC 2026 (USD/t)
  function ecCalcularFleteCatac(kmCorto, kmLargo) {
    const kc = Math.max(0, Number(kmCorto) || 0);
    const kl = Math.max(0, Number(kmLargo) || 0);
    const fCorto = kc > 0 ? (6.5 + 0.14 * kc) : 0;
    const fLargo = kl > 0 ? (5.5 + 0.072 * kl) : 0;
    return {
      fleteCortoTon: Math.round(fCorto * 10) / 10,
      fleteLargoTon: Math.round(fLargo * 10) / 10,
      totalTon: Math.round((fCorto + fLargo) * 10) / 10
    };
  }

  function ecInfoContratoDinamico(cultCanon, fechaSiembraIso) {
    const baseMap = (typeof EC_COSECHA_INFO !== 'undefined' && EC_COSECHA_INFO) || {};
    const base = baseMap[cultCanon] || baseMap[_ecNormCult(cultCanon)] || { mes: 'Mayo', prefijo: 'SOJ/MAY', spreadHist: -10 };
    const now = new Date();
    let yCosecha = now.getFullYear();
    let mesCosecha = base.mes || 'Mayo';
    let pref = base.prefijo || (base.contrato ? base.contrato.slice(0, 7) : 'GRN/MAY');

    const dtS = fechaSiembraIso ? new Date(fechaSiembraIso + 'T12:00:00') : null;
    const mS = (dtS && !isNaN(dtS)) ? (dtS.getMonth() + 1) : (now.getMonth() + 1);
    const yS = (dtS && !isNaN(dtS)) ? dtS.getFullYear() : now.getFullYear();

    if (cultCanon === 'Trigo' || cultCanon === 'Cebada' || cultCanon === 'Colza') {
      yCosecha = (mS >= 10) ? yS + 1 : yS;
    } else {
      // Gruesa: si se siembra ago-dic se cosecha el año siguiente; si se siembra ene-feb el mismo año
      yCosecha = (mS >= 7) ? yS + 1 : yS;
      // Maíz tardío / 2ª (dic–ene) cosecha en Julio
      if (cultCanon === 'Maíz' && (mS === 12 || mS === 1)) {
        mesCosecha = 'Julio';
        pref = 'MAI/JUL';
      }
    }
    const y2 = String(yCosecha).slice(-2);
    return {
      mes: mesCosecha,
      anio: yCosecha,
      contrato: pref + y2,
      spreadHist: base.spreadHist != null ? base.spreadHist : -10
    };
  }

  // ── DÓLAR EN TIEMPO REAL ─────────────────────────────────────────────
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
    } catch (_) { return null; }
  }

  async function ecActualizarDolar() {
    const badge = $('ec-dolar-badge');
    if (badge) badge.textContent = '⟳ actualizando...';
    try {
      const res = await Promise.race([
        fetch(((window.AM_CONFIG && window.AM_CONFIG.marketProxy) || '/api/market') + '?type=usd', { headers: { Accept: 'application/json' } }),
        new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 8000))
      ]);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const payload = await res.json();
      if (!payload || !payload.ok || !Array.isArray(payload.data)) throw new Error((payload && payload.error) || 'sin datos');

      payload.data.forEach(d => {
        const c = d.casa && d.casa.toLowerCase();
        const v = d.venta != null ? d.venta : d.compra;
        if (!v) return;
        if (c === 'oficial') EC_DOLAR.oficial = v;
        else if (c === 'blue') EC_DOLAR.blue = v;
        else if (c === 'bolsa' || c === 'mep') EC_DOLAR.mep = v;
        else if (c === 'contadoconliqui' || c === 'ccl') EC_DOLAR.ccl = v;
      });
      EC_DOLAR.ts = new Date();
      EC_DOLAR.fuente = 'Actualizado via AgroMotor';
      window.EC_DOLAR = EC_DOLAR;
      ecGuardarDolarCache();
      ecRenderDolar();
      if (badge) badge.textContent = 'Dólar actualizado · ' + EC_DOLAR.ts.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
      ecCalc();
    } catch (e) {
      const cache = ecLeerDolarCache();
      if (cache && cache.dolar) {
        EC_DOLAR = Object.assign({}, EC_DOLAR, cache.dolar, {
          ts: cache.dolar.ts ? new Date(cache.dolar.ts) : (cache.ts ? new Date(cache.ts) : null),
          fuente: 'Último dato guardado'
        });
        window.EC_DOLAR = EC_DOLAR;
        if (badge) badge.textContent = 'Último dólar guardado';
        ecRenderDolar();
        ecCalc();
        return;
      }
      if (badge) badge.textContent = 'Dólar referencia';
      ecRenderDolar();
      ecCalc();
    }
  }

  function ecRenderDolar() {
    const panel = $('ec-dolar-panel');
    if (!panel) return;
    const ts = EC_DOLAR.ts ? EC_DOLAR.ts.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : 'Ref.';
    const brecha = EC_DOLAR.oficial > 0 ? (((EC_DOLAR.mep / EC_DOLAR.oficial) - 1) * 100).toFixed(1) : '0.0';
    panel.innerHTML = `
      <div class="ec-fx-grid">
        <div class="ec-fx-item"><span class="ec-fx-lbl">Oficial</span><strong class="ec-fx-val ec-fx-ok">$${Math.round(EC_DOLAR.oficial).toLocaleString('es-AR')}</strong></div>
        <div class="ec-fx-item"><span class="ec-fx-lbl">MEP</span><strong class="ec-fx-val ec-fx-blue">$${Math.round(EC_DOLAR.mep).toLocaleString('es-AR')}</strong></div>
        <div class="ec-fx-item"><span class="ec-fx-lbl">CCL</span><strong class="ec-fx-val ec-fx-blue">$${Math.round(EC_DOLAR.ccl).toLocaleString('es-AR')}</strong></div>
        <div class="ec-fx-item"><span class="ec-fx-lbl">Blue</span><strong class="ec-fx-val ec-fx-amber">$${Math.round(EC_DOLAR.blue).toLocaleString('es-AR')}</strong></div>
      </div>
      <div class="ec-fx-meta">Brecha MEP/Oficial: <strong>${brecha}%</strong> · ${EC_DOLAR.fuente} (${ts})</div>`;
  }

  // ── HERENCIA TOTAL DESDE TODOS LOS MÓDULOS DEL LOTE ──────────────────
  function ecBuildInputsDesdeLote(lote) {
    const ld = (lote && lote.data) || {};
    const ctx = lote && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(lote, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    const uc = ld.ultimaCosecha || null;
    const rawCult = (ctx && ctx.cultivoLabel) || ld.cultivo || (uc && uc.cultivo) || (typeof gv === 'function' ? gv('s-cultivo') : '') || 'Soja';
    const cult = _ecCanonCult(rawCult);

    const costosDB = (typeof EC_COSTOS_BASE !== 'undefined' && EC_COSTOS_BASE) || {};
    const costos = costosDB[cult] || costosDB[_ecNormCult(cult)] || costosDB.Soja || { semilla: 78, fertil: 75, agroquim: 115, siembra: 48, pulv: 28, cosecha: 72, otros: 22, secadoTon: 2 };
    const rendDB = (typeof EC_REND_BASE !== 'undefined' && EC_REND_BASE) || {};

    const grupo = /^(trigo|cebada|colza)$/i.test(_ecNormCult(cult)) ? 'invierno' : 'verano';
    const planG = (ld.planificacionSiembra && ld.planificacionSiembra[grupo]) || {};
    const fechaSiembra = planG.fechaSiembraConf || planG.fechaSiembraPlan || ld.fechaSiembra || '';
    const info = ecInfoContratoDinamico(cult, fechaSiembra);
    const mismoCultUc = !!(uc && _ecNormCult(uc.cultivo) === _ecNormCult(cult));

    // Rendimiento: ultimaCosecha (mismo cultivo) > proyectado p50 > objetivo > base
    let rend = rendDB[cult] || rendDB[_ecNormCult(cult)] || 3.5;
    const rCandidates = [
      mismoCultUc ? parseFloat(uc.rindeTha) : NaN,
      parseFloat(ld.rendimientoProyectado && (ld.rendimientoProyectado.p50 || ld.rendimientoProyectado.rendProyectado)),
      parseFloat((ctx && ctx.rendimientoObjetivo) || planG.rendimientoObjetivo || ld.rendimientoObjetivo)
    ];
    for (let i = 0; i < rCandidates.length; i++) {
      if (isFinite(rCandidates[i]) && rCandidates[i] > 0) {
        rend = rCandidates[i] > 18 ? Math.round((rCandidates[i] / 10) * 100) / 100 : Math.round(rCandidates[i] * 100) / 100;
        break;
      }
    }

    const sup = parseFloat(ld.superficie) || 0;
    const cNorm = _ecNormCult(cult);

    // Semilla: Siembra Variable > Calibración Siembra > Referencia 2026
    let semillaReal = costos.semilla;
    let semillaFuente = 'Ref. 2026';
    const pv = ld.prescripcionVariable && _ecNormCult(ld.prescripcionVariable.cultivo) === cNorm ? ld.prescripcionVariable : null;
    if (pv && pv.totalBolsas > 0 && (pv.superficieHa > 0 || sup > 0)) {
      const pBol = cNorm === 'girasol' ? PRECIOS_REF_INS.bolsaGirasol : cNorm === 'sorgo' ? PRECIOS_REF_INS.bolsaSorgo : PRECIOS_REF_INS.bolsaMaiz;
      semillaReal = Math.round((pv.totalBolsas * pBol) / (pv.superficieHa || sup));
      semillaFuente = 'Siembra Variable';
    } else if (ld.calibracionSiembra) {
      const cal = ld.calibracionSiembra[cult] || ld.calibracionSiembra[rawCult] || null;
      if (cal && Number(cal.dens) > 0 && (cNorm === 'maiz' || cNorm === 'girasol')) {
        const pg = Math.max(0.5, (Number(cal.pg) || 90) / 100);
        const semHa = Number(cal.dens) / pg;
        const semBol = cNorm === 'girasol' ? 60000 : 80000;
        const pBol = cNorm === 'girasol' ? PRECIOS_REF_INS.bolsaGirasol : PRECIOS_REF_INS.bolsaMaiz;
        semillaReal = Math.round((semHa / semBol) * pBol);
        semillaFuente = 'Calibración Siembra';
      }
    }

    // Fertilización real heredada de Nutrición (nutricionPlan.costoTotal)
    const nutPlan = ld.nutricionPlan || null;
    const nutMismoCult = !!(nutPlan && (!nutPlan.cultivo || _ecNormCult(nutPlan.cultivo) === cNorm));
    const fertilReal = (nutMismoCult && isFinite(Number(nutPlan.costoTotal)) && Number(nutPlan.costoTotal) > 0)
      ? Math.round(Number(nutPlan.costoTotal))
      : costos.fertil;
    const fertilFuente = (nutMismoCult && nutPlan && Number(nutPlan.costoTotal) > 0) ? 'Plan Nutrición' : 'Ref. 2026';

    // Puerto más cercano y flete largo automático por GPS
    const puerto = ecDetectarPuertoCercano(lote);

    // Precio FOB disponible del cultivo activo (nunca arrastra el cultivo anterior)
    const fobSync = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cult) : null;
    const fobRef = { maiz: 195, soja: 295, trigo: 205, cebada: 200, girasol: 345, sorgo: 170, colza: 465 }[cNorm] || 290;
    const precioDisp = (mismoCultUc && isFinite(Number(uc.precioUsdTon)) && Number(uc.precioUsdTon) > 50)
      ? Math.round(Number(uc.precioUsdTon))
      : ((fobSync && fobSync.disponible > 0) ? Math.round(fobSync.disponible) : fobRef);

    // Precio de soja para arriendo en qq soja/ha
    const fobSoja = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync('Soja') : null;
    const precioSojaTon = (fobSoja && fobSoja.disponible > 100) ? Math.round(fobSoja.disponible) : 295;

    return {
      cult, costos, info, rend, sup,
      semilla: semillaReal, semillaFuente,
      fertil: fertilReal, fertilFuente,
      agroquim: costos.agroquim,
      siembra: costos.siembra,
      pulv: costos.pulv != null ? costos.pulv : 25,
      cosecha: costos.cosecha,
      otros: costos.otros,
      secadoTon: costos.secadoTon != null ? costos.secadoTon : 2,
      puerto,
      precioDisp,
      precioFut: Math.max(100, precioDisp + info.spreadHist),
      precioSojaTon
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
    window._ecPuertoActivo = inp.puerto;
    window._ecPrecioSojaTon = inp.precioSojaTon;
    _ecFuentes = {
      semilla: inp.semillaFuente,
      fertil: inp.fertilFuente,
      puerto: inp.puerto.nombre + ' (' + inp.puerto.kmLargo + ' km)'
    };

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
    setIfAuto('ec-pulv', inp.pulv);
    setIfAuto('ec-cosecha', inp.cosecha);
    setIfAuto('ec-otros', inp.otros);
    setIfAuto('ec-km', inp.puerto.kmCorto);
    setIfAuto('ec-km-largo', inp.puerto.kmLargo);
    setIfAuto('ec-secado', inp.secadoTon);
    setIfAuto('ec-rend', inp.rend);
    setIfAuto('ec-rend-fut', inp.rend);
    setIfAuto('ec-precio-disp', inp.precioDisp);
    setIfAuto('ec-precio-fut', inp.precioFut);

    if ($('ec-futuro-label')) $('ec-futuro-label').textContent = ` — ${inp.info.mes} ${inp.info.anio} (${inp.info.contrato})`;
    if ($('ec-puerto-tag')) {
      $('ec-puerto-tag').textContent = (inp.puerto.detectado ? '📍 Puerto detectado: ' : '📍 Puerto ref.: ') + inp.puerto.nombre + ' · ' + inp.puerto.kmLargo + ' km ruta';
    }
    if ($('ec-src-semilla')) $('ec-src-semilla').textContent = inp.semillaFuente;
    if ($('ec-src-fertil')) $('ec-src-fertil').textContent = inp.fertilFuente;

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

  // ── CÁLCULO ECONÓMICO INTEGRAL ───────────────────────────────────────
  function ecCalc() {
    const _ltEc = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const cult = _ecCanonCult(window._ecCultivoActivo || (_ltEc && _ltEc.data && _ltEc.data.cultivo) || gv('s-cultivo') || 'Soja');
    if ($('ec-lbl-cult')) $('ec-lbl-cult').textContent = cult;

    const sup = gi('ec-sup') || 100;
    const rendDisp = gi('ec-rend') || 3.5;
    const rendFut = gi('ec-rend-fut') || rendDisp;
    const pDisp = gi('ec-precio-disp') || 290;
    const pFut = gi('ec-precio-fut') || 280;

    const grupo = /^(trigo|cebada|colza)$/i.test(_ecNormCult(cult)) ? 'invierno' : 'verano';
    const planG = (_ltEc && _ltEc.data && _ltEc.data.planificacionSiembra && _ltEc.data.planificacionSiembra[grupo]) || {};
    const info = ecInfoContratoDinamico(cult, planG.fechaSiembraConf || planG.fechaSiembraPlan || '');

    const qqFactor = typeof ecToneladasAqq === 'function' ? ecToneladasAqq(cult) : 10;
    const pDispQQ = pDisp / qqFactor;
    const pFutQQ = pFut / qqFactor;
    if ($('ec-precio-qq')) $('ec-precio-qq').value = pDispQQ.toFixed(2);
    try {
      localStorage.setItem('am_precio_quintal', pDispQQ.toFixed(2));
      localStorage.setItem('am_precio_quintal_' + _ecNormCult(cult), pDispQQ.toFixed(2));
    } catch (_) {}

    const spread = pFut - pDisp;
    if ($('ec-spread')) {
      $('ec-spread').value = (spread >= 0 ? '+' : '') + spread.toFixed(0);
      $('ec-spread').style.color = spread >= 0 ? '#7EE09B' : '#F5D27E';
    }

    // Costos directos (USD/ha)
    const cSemilla = gi('ec-semilla');
    const cFertil = gi('ec-fertil');
    const cAgroquim = gi('ec-agroquim');
    const cSiembra = gi('ec-siembra');
    const cPulv = $('ec-pulv') ? gi('ec-pulv') : 25;
    const cCosecha = gi('ec-cosecha');
    const cOtros = gi('ec-otros');
    const cLabores = cSiembra + cPulv + cCosecha;
    const costoDir = cSemilla + cFertil + cAgroquim + cLabores + cOtros;

    // Flete corto + Flete largo (CATAC) + Secado (USD/t) + Comisión/Paritaria (%)
    const kmCorto = $('ec-km') ? gi('ec-km') : 25;
    const kmLargo = $('ec-km-largo') ? gi('ec-km-largo') : ((window._ecPuertoActivo && window._ecPuertoActivo.kmLargo) || 180);
    const fleteObj = ecCalcularFleteCatac(kmCorto, kmLargo);
    const secadoTon = gi('ec-secado'); // USD/t
    const comisionPct = (gi('ec-comision') || 2.5) / 100;

    const gasComTonDisp = fleteObj.totalTon + secadoTon + (pDisp * comisionPct);
    const gasComTonFut = fleteObj.totalTon + secadoTon + (pFut * comisionPct);
    const precioNetoChacraDisp = Math.max(10, pDisp - gasComTonDisp);
    const precioNetoChacraFut = Math.max(10, pFut - gasComTonFut);

    const gasComDisp = rendDisp * gasComTonDisp;
    const gasComFut = rendFut * gasComTonFut;

    // Costo financiero (tasa anual sobre capital de implantación: insumos + labores pre-cosecha) y Estructura
    const tasaFinAnual = $('ec-tasa-fin') ? gi('ec-tasa-fin') : 0;
    const mesesFin = $('ec-meses-fin') ? (gi('ec-meses-fin') || 6) : 6;
    const estructuraHa = $('ec-estructura') ? gi('ec-estructura') : 0;

    // Modalidades de Tierra
    const tenencia = gv('ec-tenencia') || 'propia';
    const precioSojaTon = window._ecPrecioSojaTon || 295;
    const precioSojaQQ = precioSojaTon / 10;
    let arrUSD_Disp = 0, arrUSD_Fut = 0, arrDetalle = 'Campo propio';

    if ($('ec-arriendo-box')) $('ec-arriendo-box').style.display = tenencia === 'arriendo' ? '' : 'none';
    if ($('ec-arriendo-usd-box')) $('ec-arriendo-usd-box').style.display = tenencia === 'arriendo_usd' ? '' : 'none';
    if ($('ec-aparceria-box')) $('ec-aparceria-box').style.display = tenencia === 'aparceria' ? '' : 'none';

    if (tenencia === 'arriendo') {
      const arrQQ = gi('ec-arriendo-qq') || 10;
      arrUSD_Disp = arrQQ * precioSojaQQ;
      arrUSD_Fut = arrQQ * precioSojaQQ;
      arrDetalle = arrQQ + ' qq soja/ha';
    } else if (tenencia === 'arriendo_usd') {
      const arrUsd = gi('ec-arriendo-usd') || 300;
      arrUSD_Disp = arrUsd;
      arrUSD_Fut = arrUsd;
      arrDetalle = 'USD ' + arrUsd + '/ha';
    } else if (tenencia === 'aparceria') {
      const pctAp = (gi('ec-aparceria-pct') || 35) / 100;
      arrUSD_Disp = Math.max(0, rendDisp * precioNetoChacraDisp * pctAp);
      arrUSD_Fut = Math.max(0, rendFut * precioNetoChacraFut * pctAp);
      arrDetalle = Math.round(pctAp * 100) + '% a cosecha';
    }

    // Capital inmovilizado (implantación + protección + tierra anticipada si es arriendo)
    const capitalInmov = (cSemilla + cFertil + cAgroquim + cSiembra + cPulv + cOtros) + (tenencia === 'arriendo' || tenencia === 'arriendo_usd' ? arrUSD_Disp * 0.5 : 0);
    const costoFinHa = tasaFinAnual > 0 ? capitalInmov * (tasaFinAnual / 100) * (mesesFin / 12) : 0;

    // Ingreso bruto y márgenes
    const ingBrutDisp = rendDisp * pDisp;
    const ingBrutFut = rendFut * pFut;

    const costoTotalDisp = costoDir + gasComDisp + arrUSD_Disp;
    const costoTotalFut = costoDir + gasComFut + arrUSD_Fut;

    const margenDisp = ingBrutDisp - costoTotalDisp;
    const margenFut = ingBrutFut - costoTotalFut;
    const resNetoDisp = margenDisp - costoFinHa - estructuraHa;
    const resNetoFut = margenFut - costoFinHa - estructuraHa;

    const margenQQDisp = pDispQQ > 0 ? margenDisp / pDispQQ : 0;
    const margenQQFut = pFutQQ > 0 ? margenFut / pFutQQ : 0;

    // Punto de equilibrio REAL usando precio neto en chacra (descontando flete+comisión que escalan con el rinde!)
    const costosFijosHaDisp = costoDir + (tenencia === 'aparceria' ? 0 : arrUSD_Disp) + costoFinHa + estructuraHa;
    const factorAp = tenencia === 'aparceria' ? (1 - ((gi('ec-aparceria-pct') || 35) / 100)) : 1;
    const peDisp = (precioNetoChacraDisp * factorAp) > 0 ? costosFijosHaDisp / (precioNetoChacraDisp * factorAp) : 0;
    const peFut = (precioNetoChacraFut * factorAp) > 0 ? costosFijosHaDisp / (precioNetoChacraFut * factorAp) : 0;

    const rentDisp = costoTotalDisp > 0 ? (margenDisp / costoTotalDisp * 100) : 0;
    const rentFut = costoTotalFut > 0 ? (margenFut / costoTotalFut * 100) : 0;
    const roiCapDisp = capitalInmov > 0 ? (resNetoDisp / capitalInmov * 100) : 0;

    const ingTotalDisp = resNetoDisp * sup;
    const ingTotalFut = resNetoFut * sup;

    // Techo de Alquiler (Indiferencia en qq soja/ha y USD/ha)
    const margenSinTierra = ingBrutDisp - costoDir - gasComDisp - costoFinHa - estructuraHa;
    const alqMaxUsd = Math.max(0, margenSinTierra);
    const alqMaxQq = precioSojaQQ > 0 ? alqMaxUsd / precioSojaQQ : 0;
    const alqRoi20Usd = Math.max(0, margenSinTierra - capitalInmov * 0.20);
    const alqRoi20Qq = precioSojaQQ > 0 ? alqRoi20Usd / precioSojaQQ : 0;

    _ecLastResult = {
      cult, sup, rendDisp, rendFut, pDisp, pFut,
      precioNetoChacraDisp: Math.round(precioNetoChacraDisp),
      precioNetoChacraFut: Math.round(precioNetoChacraFut),
      fleteTotalTon: fleteObj.totalTon,
      gasComTonDisp: Math.round(gasComTonDisp * 10) / 10,
      costoDir: Math.round(costoDir),
      gasComDisp: Math.round(gasComDisp),
      arrUSD_Disp: Math.round(arrUSD_Disp),
      costoFinHa: Math.round(costoFinHa),
      estructuraHa: Math.round(estructuraHa),
      capitalInmov: Math.round(capitalInmov),
      margenDisp: Math.round(margenDisp),
      margenFut: Math.round(margenFut),
      resNetoDisp: Math.round(resNetoDisp),
      resNetoFut: Math.round(resNetoFut),
      peDisp: Math.round(peDisp * 100) / 100,
      peFut: Math.round(peFut * 100) / 100,
      roiCapDisp: Math.round(roiCapDisp * 10) / 10,
      alqMaxUsd: Math.round(alqMaxUsd),
      alqMaxQq: Math.round(alqMaxQq * 10) / 10,
      alqRoi20Qq: Math.round(alqRoi20Qq * 10) / 10,
      ingTotalDisp: Math.round(ingTotalDisp),
      tenencia, arrDetalle,
      kmCorto, kmLargo,
      comPct: Math.round(comisionPct * 1000) / 10,
      secadoTon,
      rubrosPlan: {
        semilla: Math.round(cSemilla),
        fertil: Math.round(cFertil),
        agroquim: Math.round(cAgroquim),
        siembra: Math.round(cSiembra),
        pulv: Math.round(cPulv),
        cosecha: Math.round(cCosecha),
        arriendo: Math.round(arrUSD_Disp),
        otros: Math.round(cOtros + estructuraHa + costoFinHa)
      },
      puerto: (window._ecPuertoActivo && window._ecPuertoActivo.nombre) || 'Rosario / Up-River'
    };

    // ── RENDER RESULTADOS ──
    if ($('ec-flete-resumen')) {
      $('ec-flete-resumen').innerHTML =
        `Flete corto (${kmCorto} km): <strong>USD ${fleteObj.fleteCortoTon}/t</strong> + Flete largo (${kmLargo} km): <strong>USD ${fleteObj.fleteLargoTon}/t</strong> + Secado/Com.: <strong>USD ${(gasComTonDisp - fleteObj.totalTon).toFixed(1)}/t</strong> → <span style="color:#8DD8A0">Precio en tranquera: <strong>USD ${precioNetoChacraDisp.toFixed(0)}/t</strong></span>`;
    }
    if ($('ec-r-precio-disp')) $('ec-r-precio-disp').textContent = `USD ${pDisp}/t`;
    if ($('ec-r-precio-fut')) $('ec-r-precio-fut').textContent = `USD ${pFut}/t`;
    if ($('ec-r-ing-disp')) $('ec-r-ing-disp').textContent = `USD ${ingBrutDisp.toFixed(0)}/ha · Chacra USD ${precioNetoChacraDisp.toFixed(0)}/t`;
    if ($('ec-r-ing-fut')) $('ec-r-ing-fut').textContent = `USD ${ingBrutFut.toFixed(0)}/ha · Chacra USD ${precioNetoChacraFut.toFixed(0)}/t`;
    if ($('ec-r-futuro-mes')) $('ec-r-futuro-mes').textContent = `Futuro ${info.mes} ${info.anio} · ${info.contrato}`;

    // Tabla comparativa Hoy vs Cosecha
    const fmtUSD = v => v < 0 ? `<span style="color:#F59886">(${Math.abs(v).toFixed(0)})</span>` : v.toFixed(0);
    if ($('ec-tabla-body')) {
      $('ec-tabla-body').innerHTML = `
        <tr><td>Ingreso bruto (${rendDisp} t/ha)</td><td class="mn">${ingBrutDisp.toFixed(0)}</td><td class="mn">${ingBrutFut.toFixed(0)}</td></tr>
        <tr><td class="ec-sub-row">— Costos directos (insumos + labores)</td><td class="mn">(${costoDir.toFixed(0)})</td><td class="mn">(${costoDir.toFixed(0)})</td></tr>
        <tr><td class="ec-sub-row">— Comercialización y flete (USD ${gasComTonDisp.toFixed(0)}/t)</td><td class="mn">(${gasComDisp.toFixed(0)})</td><td class="mn">(${gasComFut.toFixed(0)})</td></tr>
        ${arrUSD_Disp > 0 ? `<tr><td class="ec-sub-row">— Tierra (${arrDetalle})</td><td class="mn">(${arrUSD_Disp.toFixed(0)})</td><td class="mn">(${arrUSD_Fut.toFixed(0)})</td></tr>` : ''}
        <tr class="hl"><td><strong>Margen bruto (USD/ha)</strong></td>
          <td class="mn"><strong style="color:${margenDisp >= 0 ? '#7EE09B' : '#F59886'};font-size:1rem">${fmtUSD(margenDisp)}</strong></td>
          <td class="mn"><strong style="color:${margenFut >= 0 ? '#7EE09B' : '#F59886'};font-size:1rem">${fmtUSD(margenFut)}</strong></td>
        </tr>
        ${(costoFinHa > 0 || estructuraHa > 0) ? `
          <tr><td class="ec-sub-row">— Financiero (${tasaFinAnual}%) + Estructura</td><td class="mn">(${(costoFinHa + estructuraHa).toFixed(0)})</td><td class="mn">(${(costoFinHa + estructuraHa).toFixed(0)})</td></tr>
          <tr class="hl"><td><strong>Resultado operativo neto (USD/ha)</strong></td>
            <td class="mn"><strong style="color:${resNetoDisp >= 0 ? '#7EE09B' : '#F59886'}">${fmtUSD(resNetoDisp)}</strong></td>
            <td class="mn"><strong style="color:${resNetoFut >= 0 ? '#7EE09B' : '#F59886'}">${fmtUSD(resNetoFut)}</strong></td>
          </tr>` : ''}
        <tr><td>Margen equivalente (qq/ha)</td>
          <td class="mn"><strong>${margenQQDisp.toFixed(1)} qq</strong></td>
          <td class="mn"><strong>${margenQQFut.toFixed(1)} qq</strong></td>
        </tr>
        <tr><td>ROI sobre capital inmovilizado (USD ${capitalInmov.toFixed(0)}/ha)</td>
          <td class="mn" style="color:${roiCapDisp >= 20 ? '#7EE09B' : roiCapDisp >= 0 ? '#F5D27E' : '#F59886'}"><strong>${roiCapDisp.toFixed(1)}%</strong></td>
          <td class="mn" style="color:${rentFut >= 0 ? '#EDE0C4' : '#F59886'}">${rentFut.toFixed(1)}% s/costos</td>
        </tr>
        <tr><td><strong>Resultado total del lote (${sup} ha)</strong></td>
          <td class="mn"><strong style="color:${ingTotalDisp >= 0 ? '#7EE09B' : '#F59886'}">USD ${(ingTotalDisp / 1000).toFixed(1)}k</strong></td>
          <td class="mn"><strong>USD ${(ingTotalFut / 1000).toFixed(1)}k</strong></td>
        </tr>`;
    }

    // 4 KPIs equilibrados en 1 sola fila
    const colorM = v => v >= 0 ? '' : 'danger';
    if ($('ec-kpis')) {
      $('ec-kpis').innerHTML = `
        <div class="kc ${colorM(resNetoDisp)}"><div class="kl">${(costoFinHa > 0 || estructuraHa > 0) ? 'Res. neto hoy' : 'Margen hoy'}</div><div class="kv">${resNetoDisp.toFixed(0)}</div><div class="ku">USD/ha · ROI ${roiCapDisp.toFixed(0)}%</div></div>
        <div class="kc ${colorM(resNetoFut)}"><div class="kl">A cosecha</div><div class="kv">${resNetoFut.toFixed(0)}</div><div class="ku">USD/ha · ${info.contrato}</div></div>
        <div class="kc ${rendDisp < peDisp ? 'danger' : 'neutral'}"><div class="kl">P. equilibrio</div><div class="kv">${peDisp.toFixed(2)}</div><div class="ku">t/ha reales en chacra</div></div>
        <div class="kc blue"><div class="kl">Total lote</div><div class="kv">${(ingTotalDisp / 1000).toFixed(1)}k</div><div class="ku">USD (${sup} ha)</div></div>`;
    }

    // ── Estructura visual de costos (%) ──
    if ($('ec-cost-bar')) {
      const totCostGraf = Math.max(1, costoDir + gasComDisp + arrUSD_Disp + costoFinHa + estructuraHa);
      const segs = [
        { lbl: 'Semilla', val: cSemilla, col: '#4ec97e' },
        { lbl: 'Fertiliz.', val: cFertil, col: '#4fc3f7' },
        { lbl: 'Fitosanit.', val: cAgroquim, col: '#a78bfa' },
        { lbl: 'Labores', val: cLabores + cOtros, col: '#e5b84b' },
        { lbl: 'Flete/Com.', val: gasComDisp, col: '#e07b42' },
        { lbl: 'Tierra/Fin.', val: arrUSD_Disp + costoFinHa + estructuraHa, col: '#e05a5a' }
      ].filter(s => s.val > 0);
      $('ec-cost-bar').innerHTML = `
        <div class="ec-box-title">🧩 Estructura del costo total · USD ${totCostGraf.toFixed(0)}/ha</div>
        <div class="ec-stacked-bar">
          ${segs.map(s => `<div style="width:${(s.val / totCostGraf * 100).toFixed(1)}%;background:${s.col}" title="${s.lbl}: USD ${s.val.toFixed(0)}/ha (${(s.val / totCostGraf * 100).toFixed(0)}%)"></div>`).join('')}
        </div>
        <div class="ec-stacked-leg">
          ${segs.map(s => `<span><i style="background:${s.col}"></i>${s.lbl} <strong>${(s.val / totCostGraf * 100).toFixed(0)}%</strong> <small>($${s.val.toFixed(0)})</small></span>`).join('')}
        </div>`;
    }

    // ── Techo de Alquiler / Indiferencia ──
    if ($('ec-alquiler-card')) {
      $('ec-alquiler-card').innerHTML = `
        <div class="ec-box-title">🏞️ Negociación de Tierra — Alquiler Máximo de Indiferencia</div>
        <div class="ec-alq-grid">
          <div class="ec-alq-kpi">
            <span>Techo sin perder plata (margen = 0)</span>
            <strong>${alqMaxQq.toFixed(1)} qq soja/ha</strong>
            <small>≈ USD ${alqMaxUsd.toFixed(0)}/ha (Soja USD ${precioSojaTon}/t)</small>
          </div>
          <div class="ec-alq-kpi ec-alq-safe">
            <span>Techo ganando ≥ 20% sobre capital</span>
            <strong>${alqRoi20Qq.toFixed(1)} qq soja/ha</strong>
            <small>≈ USD ${alqRoi20Usd.toFixed(0)}/ha · zona segura de negocio</small>
          </div>
        </div>`;
    }

    // ── Matriz de Sensibilidad 5×5 (Rendimiento × Precio) ──
    if ($('ec-sens-matrix')) {
      const multR = [0.70, 0.85, 1.0, 1.15, 1.30];
      const multP = [0.80, 0.90, 1.0, 1.10, 1.20];
      let mHtml = `<div class="ec-box-title">🎯 Matriz de Sensibilidad — Resultado Neto (USD/ha) · Rendimiento × Precio</div>`;
      mHtml += `<div style="overflow-x:auto"><table class="ec-sens-tbl"><thead><tr><th>Rinde \\ Precio</th>`;
      multP.forEach((mp, j) => {
        const pr = Math.round(pDisp * mp);
        mHtml += `<th${j === 2 ? ' class="is-base"' : ''}>USD ${pr}<small>${j === 2 ? 'Hoy' : ((mp - 1) * 100 > 0 ? '+' : '') + Math.round((mp - 1) * 100) + '%'}</small></th>`;
      });
      mHtml += `</tr></thead><tbody>`;
      multR.forEach((mr, i) => {
        const rn = rendDisp * mr;
        mHtml += `<tr><th${i === 2 ? ' class="is-base"' : ''}>${rn.toFixed(1)} t/ha <small>${i === 2 ? 'Obj.' : ((mr - 1) * 100 > 0 ? '+' : '') + Math.round((mr - 1) * 100) + '%'}</small></th>`;
        multP.forEach((mp, j) => {
          const pr = pDisp * mp;
          const gcT = fleteObj.totalTon + secadoTon + (pr * comisionPct);
          const pCh = Math.max(10, pr - gcT);
          let arrC = arrUSD_Disp;
          if (tenencia === 'aparceria') arrC = Math.max(0, rn * pCh * ((gi('ec-aparceria-pct') || 35) / 100));
          const mCell = Math.round((rn * pCh) - costoDir - arrC - costoFinHa - estructuraHa);
          const cls = mCell >= 350 ? 'ec-cell-hi' : mCell >= 80 ? 'ec-cell-ok' : mCell >= 0 ? 'ec-cell-warn' : 'ec-cell-bad';
          const baseCls = (i === 2 && j === 2) ? ' ec-cell-base' : '';
          mHtml += `<td class="${cls}${baseCls}">${mCell >= 0 ? '+' : ''}${mCell}</td>`;
        });
        mHtml += `</tr>`;
      });
      mHtml += `</tbody></table></div>`;
      $('ec-sens-matrix').innerHTML = mHtml;
    }

    // ── Relaciones Insumo / Producto múltiples ──
    if ($('ec-relaciones')) {
      const relUrea = PRECIOS_REF_INS.ureaTon / pDispQQ;
      const relMap = PRECIOS_REF_INS.mapTon / pDispQQ;
      const relGlif = PRECIOS_REF_INS.glifo100L / pDispQQ;
      const relGas = PRECIOS_REF_INS.gasoil100L / pDispQQ;
      $('ec-relaciones').innerHTML = `
        <div class="ec-box-title">⚖️ Relaciones Insumo / Producto (qq de ${cult} necesarios hoy)</div>
        <div class="ec-rel-grid">
          <div class="ec-rel-item"><span>1 t Urea ($${PRECIOS_REF_INS.ureaTon})</span><strong>${relUrea.toFixed(1)} qq</strong></div>
          <div class="ec-rel-item"><span>1 t MAP ($${PRECIOS_REF_INS.mapTon})</span><strong>${relMap.toFixed(1)} qq</strong></div>
          <div class="ec-rel-item"><span>100 L Glifosato ($${PRECIOS_REF_INS.glifo100L})</span><strong>${relGlif.toFixed(1)} qq</strong></div>
          <div class="ec-rel-item"><span>100 L Gasoil ($${PRECIOS_REF_INS.gasoil100L})</span><strong>${relGas.toFixed(1)} qq</strong></div>
        </div>`;
    }

    // ── Semáforo Punto de Equilibrio ──
    if ($('ec-breakeven')) {
      const peOk = rendDisp >= peDisp * 1.15;
      const peMar = rendDisp >= peDisp;
      const margenSegPct = peDisp > 0 ? ((rendDisp / peDisp - 1) * 100) : 0;
      $('ec-breakeven').innerHTML = `
        <div class="alert ${peOk ? 'ok' : peMar ? 'warn' : 'danger'}">
          <span class="ai">${peOk ? '✅' : peMar ? '⚠️' : '🚫'}</span>
          <div class="ac">
            <strong>Punto de equilibrio real: ${peDisp.toFixed(2)} t/ha</strong> (hoy · precio en chacra USD ${precioNetoChacraDisp.toFixed(0)}/t) · <strong>${peFut.toFixed(2)} t/ha</strong> a cosecha<br>
            ${peOk
              ? `Tu rendimiento objetivo (${rendDisp} t/ha) tiene un margen de seguridad de <strong>+${margenSegPct.toFixed(0)}%</strong> sobre el punto de equilibrio.`
              : peMar
                ? `Margen de seguridad ajustado (+${margenSegPct.toFixed(0)}% sobre PE). Cualquier merma hídrica o caída de precio pone en riesgo el resultado.`
                : `Con ${rendDisp} t/ha <strong>no cubrís los costos totales</strong> (faltan ${(peDisp - rendDisp).toFixed(2)} t/ha). Revisá arrendamiento, flete o paquete tecnológico.`}
          </div>
        </div>`;
    }

    if ($('ec-res-placeholder')) $('ec-res-placeholder').classList.add('hidden');
    if ($('ec-res')) $('ec-res').classList.remove('hidden');
  }

  // ── GUARDAR PRESUPUESTO EN LOTE + PDF EJECUTIVO ──────────────────────
  function ecGuardarPresupuesto() {
    if (!_ecLastResult) ecCalc();
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote || !_ecLastResult) return false;
    lote.data = lote.data || {};
    lote.data.economiaPlan = Object.assign({ ts: new Date().toISOString() }, _ecLastResult);
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'economia',
        titulo: 'Presupuesto económico · ' + _ecLastResult.cult,
        nota: 'Margen hoy USD ' + _ecLastResult.resNetoDisp + '/ha (ROI ' + _ecLastResult.roiCapDisp + '%) · PE ' + _ecLastResult.peDisp + ' t/ha · Techo alquiler ' + _ecLastResult.alqMaxQq + ' qq soja/ha'
      });
    }
    if (typeof window.amToast === 'function') {
      window.amToast('💾 Presupuesto guardado en ' + (lote.nombre || 'el lote') + ' y registrado en Bitácora', 'ok');
    }
    if (window._ecModoActivo === 'real') ecRenderReal(false);
    return true;
  }

  function ecExportarPDF() {
    if (!_ecLastResult) ecCalc();
    const r = _ecLastResult;
    if (!r) return;
    const jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor) {
      if (typeof window.amToast === 'function') window.amToast('Cargando motor PDF — probá en 2 segundos', 'warn');
      return;
    }
    const clean = s => String(s == null ? '' : s).replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '').replace(/[·•]/g, '-').replace(/—|–/g, '-').replace(/≥/g, '>=').replace(/≈/g, '~').trim();
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    doc.setFillColor(14, 34, 22);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setTextColor(245, 240, 230);
    doc.setFontSize(16);
    doc.text('AgroMotor - Presupuesto Economico de Campana', 14, 14);
    doc.setFontSize(9.5);
    doc.setTextColor(180, 224, 192);
    doc.text(clean('Lote: ' + ((lote && lote.nombre) || 'Lote') + ' | Cultivo: ' + r.cult + ' | Superficie: ' + r.sup + ' ha | Fecha: ' + new Date().toISOString().slice(0, 10)), 14, 23);

    let y = 40;
    doc.setTextColor(25, 35, 28);
    doc.setFontSize(11);
    doc.text('1. Resumen Ejecutivo (USD/ha)', 14, y);
    y += 7;
    doc.setFontSize(9.5);
    [
      'Precio Disponible Rosario: USD ' + r.pDisp + '/t  |  Precio Neto en Chacra: USD ' + r.precioNetoChacraDisp + '/t',
      'Flete total (' + r.puerto + ', ' + r.kmCorto + ' km corto + ' + r.kmLargo + ' km largo): USD ' + r.fleteTotalTon + '/t',
      'Costos Directos: USD ' + r.costoDir + '/ha  |  Comercializacion y Flete: USD ' + r.gasComDisp + '/ha',
      'Tierra (' + r.arrDetalle + '): USD ' + r.arrUSD_Disp + '/ha  |  Financiero + Estructura: USD ' + (r.costoFinHa + r.estructuraHa) + '/ha',
      'Margen Bruto Hoy: USD ' + r.margenDisp + '/ha  |  Resultado Operativo Neto: USD ' + r.resNetoDisp + '/ha',
      'Punto de Equilibrio Real: ' + r.peDisp + ' t/ha  |  ROI s/Capital Inmovilizado: ' + r.roiCapDisp + '%',
      'Resultado Total del Lote (' + r.sup + ' ha): USD ' + r.ingTotalDisp.toLocaleString('es-AR')
    ].forEach(line => { doc.text(clean(line), 14, y); y += 6; });

    y += 4;
    doc.setFontSize(11);
    doc.text('2. Negociacion de Arrendamiento (Indiferencia)', 14, y);
    y += 6.5;
    doc.setFontSize(9.5);
    doc.text(clean('Alquiler maximo sin perder plata (margen 0): ' + r.alqMaxQq + ' qq soja/ha (~USD ' + r.alqMaxUsd + '/ha)'), 14, y);
    y += 6;
    doc.text(clean('Alquiler recomendado (ganando >= 20% s/capital): ' + r.alqRoi20Qq + ' qq soja/ha'), 14, y);

    doc.setFontSize(8.5);
    doc.setTextColor(110, 120, 112);
    doc.text('Generado con AgroMotor (agromotor.com.ar) - Tarifas referencia CATAC/FADEEAC y FOB MAGyP.', 14, 286);
    doc.save('presupuesto_' + clean((lote && lote.nombre) || 'lote').replace(/\s+/g, '_') + '_' + r.cult + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 PDF Presupuesto Económico descargado', 'ok');
  }

  // ════════════════════════════════════════════════════════════════════
  // MARGEN BRUTO REAL — CONTROL DE GESTIÓN (PLAN VS EJECUTADO EN VIVO)
  // ════════════════════════════════════════════════════════════════════
  const EC_RUBROS_DEF = [
    { key: 'semilla',  label: '🌱 Semilla' },
    { key: 'fertil',   label: '🧪 Fertilizantes' },
    { key: 'agroquim', label: '🧴 Fitosanitarios' },
    { key: 'siembra',  label: '🚜 Siembra (labor)' },
    { key: 'pulv',     label: '💧 Pulverizaciones' },
    { key: 'cosecha',  label: '🌾 Cosecha (labor)' },
    { key: 'arriendo', label: '🏞️ Tierra / Arrendamiento' },
    { key: 'otros',    label: '🛡️ Seguro / Estructura / Otros' }
  ];

  let _ecSugCache = [];
  let _ecLastReal = null;

  function _ecEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _ecGetRubrosPlan(plan) {
    if (plan && plan.rubrosPlan) return Object.assign({}, plan.rubrosPlan);
    const live = _ecLastResult && _ecLastResult.rubrosPlan ? _ecLastResult.rubrosPlan : null;
    if (live) return Object.assign({}, live);
    return {
      semilla: gi('ec-semilla') || 0,
      fertil: gi('ec-fertil') || 0,
      agroquim: gi('ec-agroquim') || 0,
      siembra: gi('ec-siembra') || 0,
      pulv: gi('ec-pulv') || 0,
      cosecha: gi('ec-cosecha') || 0,
      arriendo: Math.round((plan && plan.arrUSD_Disp) || 0),
      otros: Math.round((gi('ec-otros') || 0) + ((plan && plan.estructuraHa) || 0) + ((plan && plan.costoFinHa) || 0))
    };
  }

  function _ecDetectarGastosSugeridos(lote, plan, gastosActuales) {
    const d = (lote && lote.data) || {};
    const cultNorm = _ecNormCult((plan && plan.cult) || d.cultivo || '');
    const rubros = _ecGetRubrosPlan(plan);
    const usados = new Set((gastosActuales || []).map(g => g && g.autoKey).filter(Boolean));
    const rubrosConGasto = new Set((gastosActuales || []).map(g => g && g.rubro).filter(Boolean));
    const sugs = [];

    // 1. Siembra realizada (semilla + labor)
    const grp = /^(trigo|cebada|colza)$/.test(cultNorm) ? 'invierno' : 'verano';
    const sr = d.siembraRealizada && d.siembraRealizada[grp];
    if (sr && sr.fecha) {
      if (!usados.has('auto_siembra_semilla') && !rubrosConGasto.has('semilla') && rubros.semilla > 0) {
        sugs.push({
          autoKey: 'auto_siembra_semilla',
          rubro: 'semilla',
          desc: 'Semilla implantada (' + (sr.cultivo || plan.cult) + ' · siembra ' + String(sr.fecha).slice(0, 10) + ')',
          montoHa: rubros.semilla,
          fecha: String(sr.fecha).slice(0, 10)
        });
      }
      if (!usados.has('auto_siembra_labor') && !rubrosConGasto.has('siembra') && rubros.siembra > 0) {
        sugs.push({
          autoKey: 'auto_siembra_labor',
          rubro: 'siembra',
          desc: 'Labor de siembra ejecutada (' + String(sr.fecha).slice(0, 10) + ')',
          montoHa: rubros.siembra,
          fecha: String(sr.fecha).slice(0, 10)
        });
      }
    }

    // 2. Plan Nutrición del mismo cultivo
    const np = d.nutricionPlan;
    if (np && (!np.cultivo || _ecNormCult(np.cultivo) === cultNorm) && Number(np.costoTotal) > 0) {
      if (!usados.has('auto_nutricion') && !rubrosConGasto.has('fertil')) {
        sugs.push({
          autoKey: 'auto_nutricion',
          rubro: 'fertil',
          desc: 'Fertilización plan nutricional (' + (np.cultivo || plan.cult) + ')',
          montoHa: Math.round(Number(np.costoTotal)),
          fecha: new Date().toISOString().slice(0, 10)
        });
      }
    }

    // 3. Aplicaciones de pulverización registradas en el lote
    const pulvs = Array.isArray(d.pulverizacionHistorial) ? d.pulverizacionHistorial : [];
    pulvs.slice(0, 4).forEach((p, idx) => {
      if (!p) return;
      const key = 'auto_pulv_' + (p.id || p.fecha || idx);
      if (usados.has(key)) return;
      const prodTxt = p.producto || p.productos || p.resumen || 'Aplicación registrada';
      sugs.push({
        autoKey: key,
        rubro: 'pulv',
        desc: 'Pulverización: ' + String(prodTxt).slice(0, 52),
        montoHa: 12,
        fecha: String(p.fecha || new Date().toISOString()).slice(0, 10)
      });
    });

    // 4. Cosecha real registrada del mismo cultivo
    const uc = d.ultimaCosecha;
    if (uc && _ecNormCult(uc.cultivo) === cultNorm && !usados.has('auto_cosecha') && !rubrosConGasto.has('cosecha') && rubros.cosecha > 0) {
      sugs.push({
        autoKey: 'auto_cosecha',
        rubro: 'cosecha',
        desc: 'Labor de cosecha (' + uc.cultivo + ' · ' + (uc.rindeTha || '') + ' t/ha)',
        montoHa: rubros.cosecha,
        fecha: String(uc.fecha || new Date().toISOString()).slice(0, 10)
      });
    }

    return sugs;
  }

  function ecCalcularMargenReal(lote, overrides) {
    if (!_ecLastResult) ecCalc();
    const d = (lote && lote.data) || {};
    const live = _ecLastResult || {
      cult: 'Soja', sup: 100, rendDisp: 3.5, pDisp: 295,
      fleteTotalTon: 28, comPct: 2.5, secadoTon: 2,
      gasComDisp: 120, costoDir: 350, arrUSD_Disp: 0, costoFinHa: 0, estructuraHa: 0,
      resNetoDisp: 350
    };
    const ep = d.economiaPlan;
    const cultActivoLote = (d.cultivo || (live && live.cult) || 'Soja');
    const planEsGuardado = !!(ep && _ecNormCult(ep.cult) === _ecNormCult(cultActivoLote) && Number(ep.rendDisp) > 0);
    const plan = planEsGuardado ? ep : live;
    const cultNorm = _ecNormCult(plan.cult || live.cult);
    const sup = Math.max(0.1, Number(d.superficie) || Number(plan.sup) || Number(live.sup) || 1);

    // Rinde vivo automático (Cosecha real > Proyección hídrica > Plan)
    const uc = d.ultimaCosecha;
    const ucMatch = !!(uc && _ecNormCult(uc.cultivo) === cultNorm);
    let rindeAuto = Number(plan.rendDisp) || Number(live.rendDisp) || 3.5;
    let fuenteRinde = 'Objetivo planificado';
    if (ucMatch && Number(uc.rindeTha) > 0) {
      rindeAuto = Number(uc.rindeTha);
      fuenteRinde = 'Cosecha real';
    } else if (d.rendimientoProyectado) {
      const rpRaw = parseFloat(d.rendimientoProyectado.p50 || d.rendimientoProyectado.rendProyectado || 0);
      if (isFinite(rpRaw) && rpRaw > 0) {
        rindeAuto = rpRaw > 18 ? Math.round((rpRaw / 10) * 100) / 100 : Math.round(rpRaw * 100) / 100;
        fuenteRinde = 'Proyección hídrica viva';
      }
    }

    // Precio vivo automático (Cosecha real > Disponible Rosario vigente > Plan)
    const fobSync = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(plan.cult) : null;
    let precioAuto = (ucMatch && Number(uc.precioUsdTon) > 50)
      ? Math.round(Number(uc.precioUsdTon))
      : ((fobSync && fobSync.disponible > 50) ? Math.round(fobSync.disponible) : Number(plan.pDisp) || 205);

    const rindeReal = (overrides && isFinite(overrides.rinde) && overrides.rinde > 0) ? overrides.rinde : rindeAuto;
    const precioReal = (overrides && isFinite(overrides.precio) && overrides.precio > 0) ? overrides.precio : precioAuto;
    if (overrides && overrides.manualRinde) fuenteRinde = 'Simulado manual';

    // Gastos reales del lote (filtrados por campaña/cultivo si tiene tag, o todos del lote actual)
    const todosGastos = Array.isArray(d.gastosReales) ? d.gastosReales : [];
    const gastos = todosGastos.filter(g => g && (!g.cultivo || _ecNormCult(g.cultivo) === cultNorm));

    const rubrosPlan = _ecGetRubrosPlan(plan);
    const ejecutadoPorRubro = {};
    EC_RUBROS_DEF.forEach(r => { ejecutadoPorRubro[r.key] = 0; });
    gastos.forEach(g => {
      const k = ejecutadoPorRubro[g.rubro] != null ? g.rubro : 'otros';
      const haVal = g.modo === 'total' ? (Number(g.monto) || 0) / sup : (Number(g.monto) || 0);
      ejecutadoPorRubro[k] += Math.max(0, haVal);
    });

    const filasRubro = EC_RUBROS_DEF.map(r => {
      const planHa = Math.round((Number(rubrosPlan[r.key]) || 0) * 10) / 10;
      const realHa = Math.round((ejecutadoPorRubro[r.key] || 0) * 10) / 10;
      const proyCierreHa = realHa > 0 ? realHa : planHa;
      const desvioHa = Math.round((proyCierreHa - planHa) * 10) / 10;
      const pctEjec = planHa > 0 ? Math.round((realHa / planHa) * 100) : (realHa > 0 ? 100 : 0);
      return { key: r.key, label: r.label, planHa, realHa, proyCierreHa, desvioHa, pctEjec };
    });

    const costoSinComPlan = filasRubro.reduce((s, r) => s + r.planHa, 0);
    const gastadoHoyHa = filasRubro.reduce((s, r) => s + r.realHa, 0);
    const costoSinComProy = filasRubro.reduce((s, r) => s + r.proyCierreHa, 0);
    const pctEjecTotal = costoSinComPlan > 0 ? Math.round((gastadoHoyHa / costoSinComPlan) * 100) : 0;

    // Comercialización + flete (escala con rinde y precio)
    const fleteTon = Number(plan.fleteTotalTon != null ? plan.fleteTotalTon : live.fleteTotalTon) || 0;
    const secadoTon = Number(plan.secadoTon != null ? plan.secadoTon : live.secadoTon) || 0;
    const comPct = Number(plan.comPct != null ? plan.comPct : (live.comPct != null ? live.comPct : 2.5));

    const comUnitPlan = fleteTon + secadoTon + (Number(plan.pDisp) || precioReal) * (comPct / 100);
    const comUnitReal = fleteTon + secadoTon + precioReal * (comPct / 100);
    const chacraPlan = Math.max(0, (Number(plan.pDisp) || precioReal) - comUnitPlan);
    const chacraReal = Math.max(0, precioReal - comUnitReal);

    const rindePlan = Number(plan.rendDisp) || rindeReal;
    const ingChacraPlan = rindePlan * chacraPlan;
    const ingChacraReal = rindeReal * chacraReal;

    const margenPlanHa = ingChacraPlan - costoSinComPlan;
    const margenRealHa = ingChacraReal - costoSinComProy;
    const deltaMargenHa = margenRealHa - margenPlanHa;

    // Identidad exacta del Waterfall: efectoRinde + efectoPrecio + efectoCostos === deltaMargenHa
    const efectoRinde = (rindeReal - rindePlan) * chacraPlan;
    const efectoPrecio = rindeReal * (chacraReal - chacraPlan);
    const efectoCostos = costoSinComPlan - costoSinComProy;

    return {
      cult: plan.cult || live.cult,
      sup,
      planEsGuardado,
      planTs: plan.ts || null,
      rindePlan,
      rindeReal,
      rindeAuto,
      fuenteRinde,
      precioPlan: Number(plan.pDisp) || precioReal,
      precioReal,
      precioAuto,
      chacraPlan: Math.round(chacraPlan),
      chacraReal: Math.round(chacraReal),
      costoSinComPlan: Math.round(costoSinComPlan),
      gastadoHoyHa: Math.round(gastadoHoyHa),
      costoSinComProy: Math.round(costoSinComProy),
      pctEjecTotal,
      margenPlanHa: Math.round(margenPlanHa),
      margenRealHa: Math.round(margenRealHa),
      deltaMargenHa: Math.round(deltaMargenHa),
      margenPlanTotal: Math.round(margenPlanHa * sup),
      margenRealTotal: Math.round(margenRealHa * sup),
      deltaTotal: Math.round(deltaMargenHa * sup),
      efectoRinde: Math.round(efectoRinde),
      efectoPrecio: Math.round(efectoPrecio),
      efectoCostos: Math.round(efectoCostos),
      filasRubro,
      gastos,
      sugeridos: _ecDetectarGastosSugeridos(lote, plan, gastos)
    };
  }
  window.ecCalcularMargenReal = ecCalcularMargenReal;

  function ecSetModo(modo) {
    const next = modo === 'real' ? 'real' : 'presupuesto';
    window._ecModoActivo = next;
    const vPres = $('ec-view-presupuesto');
    const vReal = $('ec-view-real');
    const tPres = $('ec-tab-presupuesto');
    const tReal = $('ec-tab-real');
    if (vPres) vPres.classList.toggle('hidden', next !== 'presupuesto');
    if (vReal) vReal.classList.toggle('hidden', next !== 'real');
    if (tPres) tPres.classList.toggle('is-active', next === 'presupuesto');
    if (tReal) tReal.classList.toggle('is-active', next === 'real');

    if ($('ec-main-title')) {
      $('ec-main-title').innerHTML = next === 'real'
        ? 'Margen Bruto <em>Real</em> <span id="mod-lote-badge-economia" class="am-lote-badge" style="display:none"></span>'
        : 'Economía de <em>Campaña</em> <span id="mod-lote-badge-economia" class="am-lote-badge" style="display:none"></span>';
    }
    if ($('ec-main-subtitle')) {
      $('ec-main-subtitle').textContent = next === 'real'
        ? 'Control de gestión en tiempo real · Presupuesto Base vs Ejecutado · Desvío por Rinde, Precio y Costos'
        : 'Margen bruto y neto · Precio en tranquera · Flete CATAC al puerto · Alquiler de indiferencia · Control Plan vs Real';
    }
    if (next === 'real') {
      if ($('ec-gasto-fecha') && !$('ec-gasto-fecha').value) {
        $('ec-gasto-fecha').value = new Date().toISOString().slice(0, 10);
      }
      ecRenderReal(false);
    }
  }
  window.ecSetModo = ecSetModo;

  function ecResetRealLive() {
    if ($('ec-real-rinde')) { delete $('ec-real-rinde').dataset.userEdited; $('ec-real-rinde').value = ''; }
    if ($('ec-real-precio')) { delete $('ec-real-precio').dataset.userEdited; $('ec-real-precio').value = ''; }
    ecRenderReal(false);
  }
  window.ecResetRealLive = ecResetRealLive;

  function ecRenderReal(fromInput) {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote) return;
    if (!_ecLastResult) ecCalc();

    const inpR = $('ec-real-rinde');
    const inpP = $('ec-real-precio');
    if (fromInput && inpR) inpR.dataset.userEdited = '1';
    if (fromInput && inpP) inpP.dataset.userEdited = '1';

    const overrides = {};
    if (inpR && inpR.dataset.userEdited === '1' && parseFloat(inpR.value) > 0) {
      overrides.rinde = parseFloat(inpR.value);
      overrides.manualRinde = true;
    }
    if (inpP && inpP.dataset.userEdited === '1' && parseFloat(inpP.value) > 0) {
      overrides.precio = parseFloat(inpP.value);
    }

    const r = ecCalcularMargenReal(lote, overrides);
    _ecLastReal = r;
    _ecSugCache = r.sugeridos || [];

    if (inpR && !inpR.dataset.userEdited) inpR.value = r.rindeReal.toFixed(2);
    if (inpP && !inpP.dataset.userEdited) inpP.value = Math.round(r.precioReal);
    if ($('ec-real-rinde-badge')) $('ec-real-rinde-badge').textContent = r.fuenteRinde;
    if ($('ec-tab-real-badge')) {
      $('ec-tab-real-badge').textContent = (r.deltaMargenHa >= 0 ? '+USD ' : 'USD ') + r.deltaMargenHa + '/ha';
    }

    // Persistir resumen compacto en lote para pill vivo de Monitoreo
    try {
      lote.data = lote.data || {};
      lote.data.margenRealResumen = {
        cult: r.cult,
        margenPlanHa: r.margenPlanHa,
        margenRealHa: r.margenRealHa,
        deltaHa: r.deltaMargenHa,
        pctEjecutado: r.pctEjecTotal,
        gastadoHa: r.gastadoHoyHa,
        rindeReal: r.rindeReal,
        fuenteRinde: r.fuenteRinde,
        ts: new Date().toISOString()
      };
    } catch (_) {}

    // 1. Banner de Línea Base
    const banner = $('ec-real-banner');
    if (banner) {
      if (r.planEsGuardado) {
        const fTxt = r.planTs ? new Date(r.planTs).toLocaleDateString('es-AR') : 'guardado';
        banner.className = 'ec-real-banner is-ok';
        banner.innerHTML =
          '<div><strong>📌 Presupuesto Base congelado (' + _ecEsc(r.cult) + ' · ' + fTxt + ')</strong>' +
          '<span>Plan: ' + r.rindePlan.toFixed(2) + ' t/ha a USD ' + r.precioPlan + '/t → Margen USD ' + r.margenPlanHa + '/ha</span></div>' +
          '<button type="button" class="dc-btn-ghost" onclick="window.ecSetModo(\'presupuesto\')">📐 Ajustar Plan</button>';
      } else {
        banner.className = 'ec-real-banner is-warn';
        banner.innerHTML =
          '<div><strong>⚠️ Todavía no congelaste tu Presupuesto Base en este lote</strong>' +
          '<span>Estamos comparando contra el cálculo actual de Planificación. Fijalo ahora para medir desvíos reales durante la campaña.</span></div>' +
          '<button type="button" class="dc-btn-wa" onclick="window.ecGuardarPresupuesto()">📌 Fijar Presupuesto Base</button>';
      }
    }

    // 2. 4 KPIs
    const kpisEl = $('ec-real-kpis');
    if (kpisEl) {
      const signD = r.deltaMargenHa >= 0 ? '+' : '';
      const clsD = r.deltaMargenHa >= 0 ? 'is-pos' : 'is-neg';
      kpisEl.innerHTML =
        `<div class="ec-rk-card">
          <div class="ec-rk-lbl">Margen Presupuestado</div>
          <div class="ec-rk-val">USD ${r.margenPlanHa.toLocaleString('es-AR')}</div>
          <div class="ec-rk-sub">por ha · Total USD ${r.margenPlanTotal.toLocaleString('es-AR')}</div>
        </div>` +
        `<div class="ec-rk-card ${r.margenRealHa >= 0 ? 'is-ok' : 'is-bad'}">
          <div class="ec-rk-lbl">Margen Real / Proy. Cierre</div>
          <div class="ec-rk-val">USD ${r.margenRealHa.toLocaleString('es-AR')}</div>
          <div class="ec-rk-sub">por ha · Total USD ${r.margenRealTotal.toLocaleString('es-AR')}</div>
        </div>` +
        `<div class="ec-rk-card ${r.deltaMargenHa >= 0 ? 'is-ok' : 'is-bad'}">
          <div class="ec-rk-lbl">Desvío Neto (Real vs Plan)</div>
          <div class="ec-rk-val ${clsD}">${signD}USD ${r.deltaMargenHa.toLocaleString('es-AR')}</div>
          <div class="ec-rk-sub">por ha · Total ${signD}USD ${r.deltaTotal.toLocaleString('es-AR')}</div>
        </div>` +
        `<div class="ec-rk-card is-gold">
          <div class="ec-rk-lbl">Avance de Inversión</div>
          <div class="ec-rk-val">${r.pctEjecTotal}%</div>
          <div class="ec-rk-sub">USD ${r.gastadoHoyHa}/ha de USD ${r.costoSinComPlan}/ha</div>
        </div>`;
    }

    // 3. Waterfall de causas raíz
    const wfEl = $('ec-real-waterfall');
    if (wfEl) {
      const maxAbs = Math.max(40, Math.abs(r.efectoRinde), Math.abs(r.efectoPrecio), Math.abs(r.efectoCostos), Math.abs(r.deltaMargenHa));
      const rowWf = (icon, lbl, det, val) => {
        const pct = Math.min(100, Math.max(6, Math.round((Math.abs(val) / maxAbs) * 100)));
        const cls = val > 0 ? 'is-pos' : val < 0 ? 'is-neg' : 'is-neu';
        return `<div class="ec-wf-row">
          <div class="ec-wf-info"><strong>${icon} ${lbl}</strong><small>${det}</small></div>
          <div class="ec-wf-bar-wrap"><div class="ec-wf-bar ${cls}" style="width:${pct}%"></div></div>
          <div class="ec-wf-val ${cls}">${val > 0 ? '+' : ''}USD ${val}/ha</div>
        </div>`;
      };
      wfEl.innerHTML =
        rowWf('🌾', 'Efecto Rinde', `${r.rindePlan.toFixed(2)} → ${r.rindeReal.toFixed(2)} t/ha (${r.fuenteRinde})`, r.efectoRinde) +
        rowWf('📈', 'Efecto Precio en Chacra', `USD ${r.chacraPlan}/t → USD ${r.chacraReal}/t`, r.efectoPrecio) +
        rowWf('💸', 'Efecto Costos Directos', `Plan USD ${r.costoSinComPlan}/ha vs Cierre USD ${r.costoSinComProy}/ha`, r.efectoCostos) +
        `<div class="ec-wf-total"><span>Desvío neto consolidado (Rinde + Precio + Costos)</span><strong class="${r.deltaMargenHa >= 0 ? 'is-pos' : 'is-neg'}">${r.deltaMargenHa >= 0 ? '+' : ''}USD ${r.deltaMargenHa}/ha (${r.deltaTotal >= 0 ? '+' : ''}USD ${r.deltaTotal.toLocaleString('es-AR')} en ${r.sup} ha)</strong></div>`;
    }

    // 4. Tabla rubro por rubro
    const tbody = $('ec-real-rubros-body');
    if (tbody) {
      tbody.innerHTML = r.filasRubro.map(f => {
        const barPct = Math.min(100, f.pctEjec);
        const barCls = f.desvioHa > f.planHa * 0.10 ? 'is-bad' : f.desvioHa > 0 ? 'is-warn' : f.realHa > 0 ? 'is-ok' : 'is-pend';
        const dTxt = f.realHa === 0 ? '<span style="opacity:.45">pend.</span>'
          : `<span class="${f.desvioHa > 0 ? 'ec-neg' : 'ec-pos'}">${f.desvioHa > 0 ? '+' : ''}${f.desvioHa.toFixed(0)}</span>`;
        return `<tr>
          <td>
            <div style="font-weight:600">${f.label}</div>
            <div class="ec-rbar-track"><div class="ec-rbar-fill ${barCls}" style="width:${barPct}%"></div></div>
          </td>
          <td class="mn">${f.planHa.toFixed(0)}</td>
          <td class="mn" style="font-weight:700;color:${f.realHa > 0 ? '#F5F0E6' : 'rgba(237,224,196,.4)'}">${f.realHa.toFixed(0)}</td>
          <td class="mn">${f.proyCierreHa.toFixed(0)}</td>
          <td class="mn">${dTxt}</td>
        </tr>`;
      }).join('') +
      `<tr class="tot">
        <td><strong>TOTAL COSTOS DIRECTOS + TIERRA</strong></td>
        <td class="mn"><strong>${r.costoSinComPlan}</strong></td>
        <td class="mn"><strong>${r.gastadoHoyHa}</strong></td>
        <td class="mn"><strong>${r.costoSinComProy}</strong></td>
        <td class="mn"><strong class="${r.efectoCostos >= 0 ? 'ec-pos' : 'ec-neg'}">${(r.costoSinComProy - r.costoSinComPlan) > 0 ? '+' : ''}${r.costoSinComProy - r.costoSinComPlan}</strong></td>
      </tr>`;
    }

    // 5. Auto-sugeridos del lote
    const sugCard = $('ec-real-sug-card');
    const sugEl = $('ec-real-sugerencias');
    if (sugEl && sugCard) {
      if (!_ecSugCache.length) {
        sugEl.innerHTML = '<div style="font-size:.76rem;color:rgba(237,224,196,.58)">✅ Sin gastos pendientes de importar desde Siembra, Nutrición, Pulverización o Cosecha.</div>';
      } else {
        sugEl.innerHTML = _ecSugCache.map((s, idx) =>
          `<div class="ec-sug-row">
            <div>
              <strong>${_ecEsc(s.desc)}</strong>
              <small>${s.fecha} · Est. USD ${s.montoHa}/ha</small>
            </div>
            <button type="button" class="ec-sug-btn" onclick="window.ecImputarSugerido&&window.ecImputarSugerido(${idx})">+ Imputar</button>
          </div>`
        ).join('');
      }
    }

    // 6. Libro de gastos cargados
    const ledEl = $('ec-real-ledger');
    if ($('ec-real-ledger-tot')) {
      $('ec-real-ledger-tot').textContent = `USD ${r.gastadoHoyHa}/ha · Total USD ${Math.round(r.gastadoHoyHa * r.sup).toLocaleString('es-AR')}`;
    }
    if (ledEl) {
      if (!r.gastos.length) {
        ledEl.innerHTML = '<div style="font-size:.76rem;color:rgba(237,224,196,.52);padding:.6rem 0">Todavía no imputaste gastos reales en este lote. Usá los sugeridos arriba o cargá tu primer comprobante.</div>';
      } else {
        const lblMap = {};
        EC_RUBROS_DEF.forEach(x => { lblMap[x.key] = x.label; });
        ledEl.innerHTML = r.gastos.map(g => {
          const usdHa = g.modo === 'total' ? (Number(g.monto) || 0) / r.sup : (Number(g.monto) || 0);
          const usdTot = usdHa * r.sup;
          return `<div class="ec-led-item">
            <div class="ec-led-main">
              <div class="ec-led-ttl">${_ecEsc(g.desc || lblMap[g.rubro] || g.rubro)}</div>
              <div class="ec-led-meta">${_ecEsc(lblMap[g.rubro] || g.rubro)} · ${_ecEsc(g.fecha || '')}</div>
            </div>
            <div class="ec-led-amt">
              <strong>USD ${usdHa.toFixed(1)}/ha</strong>
              <small>USD ${Math.round(usdTot).toLocaleString('es-AR')} tot.</small>
            </div>
            <button type="button" class="ec-led-del" onclick="window.ecEliminarGastoReal&&window.ecEliminarGastoReal('${_ecEsc(g.id)}')" title="Eliminar gasto">✕</button>
          </div>`;
        }).join('');
      }
    }
  }
  window.ecRenderReal = ecRenderReal;

  function ecAgregarGastoReal(customItem) {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote) return false;
    const cult = (_ecLastReal && _ecLastReal.cult) || (_ecLastResult && _ecLastResult.cult) || (lote.data && lote.data.cultivo) || 'Soja';
    let item;
    if (customItem) {
      item = Object.assign({
        id: 'gr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        cultivo: cult,
        modo: 'ha',
        fecha: new Date().toISOString().slice(0, 10)
      }, customItem);
    } else {
      const rubro = ($('ec-gasto-rubro') && $('ec-gasto-rubro').value) || 'otros';
      const desc = ($('ec-gasto-desc') && $('ec-gasto-desc').value.trim()) || '';
      const monto = parseFloat($('ec-gasto-monto') && $('ec-gasto-monto').value);
      const modo = ($('ec-gasto-modo') && $('ec-gasto-modo').value) || 'ha';
      const fecha = ($('ec-gasto-fecha') && $('ec-gasto-fecha').value) || new Date().toISOString().slice(0, 10);
      if (!isFinite(monto) || monto <= 0) {
        if (typeof window.amToast === 'function') window.amToast('Ingresá un monto mayor a 0 USD.', 'warn');
        return false;
      }
      item = {
        id: 'gr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        cultivo: cult,
        rubro,
        desc: desc || ('Gasto ' + rubro),
        monto,
        modo,
        fecha
      };
      if ($('ec-gasto-desc')) $('ec-gasto-desc').value = '';
      if ($('ec-gasto-monto')) $('ec-gasto-monto').value = '';
    }

    lote.data = lote.data || {};
    lote.data.gastosReales = Array.isArray(lote.data.gastosReales) ? lote.data.gastosReales : [];
    lote.data.gastosReales.unshift(item);
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'economia',
        titulo: 'Gasto real · ' + item.rubro,
        nota: item.desc + ' — USD ' + item.monto + (item.modo === 'total' ? ' total lote' : '/ha')
      });
    }
    ecRenderReal(false);
    if (typeof window.amToast === 'function') window.amToast('🧾 Gasto real imputado y guardado en el lote', 'ok');
    return true;
  }
  window.ecAgregarGastoReal = ecAgregarGastoReal;

  function ecImputarSugerido(idx) {
    const s = _ecSugCache[idx];
    if (!s) return;
    ecAgregarGastoReal({
      autoKey: s.autoKey,
      rubro: s.rubro,
      desc: s.desc,
      monto: s.montoHa,
      modo: 'ha',
      fecha: s.fecha
    });
  }
  window.ecImputarSugerido = ecImputarSugerido;

  function ecEliminarGastoReal(id) {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote || !lote.data || !Array.isArray(lote.data.gastosReales)) return;
    lote.data.gastosReales = lote.data.gastosReales.filter(g => String(g && g.id) !== String(id));
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    ecRenderReal(false);
  }
  window.ecEliminarGastoReal = ecEliminarGastoReal;

  function ecCompartirRealWA() {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const r = _ecLastReal || (lote && ecCalcularMargenReal(lote));
    if (!r) return;
    const sgn = r.deltaMargenHa >= 0 ? '+' : '';
    const txt = [
      `📊 *AgroMotor — Margen Bruto Real vs Presupuesto*`,
      `📍 Lote: *${(lote && lote.nombre) || 'Lote'}* · ${r.cult} (${r.sup} ha)`,
      `🌾 Rinde: ${r.rindePlan.toFixed(2)} plan → *${r.rindeReal.toFixed(2)} t/ha* (${r.fuenteRinde})`,
      `💰 Precio: USD ${r.precioPlan}/t plan → *USD ${r.precioReal}/t* vigente`,
      `📌 Margen Plan: USD ${r.margenPlanHa}/ha | *Real / Cierre: USD ${r.margenRealHa}/ha*`,
      `⚖️ Desvío neto: *${sgn}USD ${r.deltaMargenHa}/ha* (${sgn}USD ${r.deltaTotal.toLocaleString('es-AR')} total)`,
      `🔎 Causas: Rinde ${r.efectoRinde >= 0 ? '+' : ''}USD ${r.efectoRinde} · Precio ${r.efectoPrecio >= 0 ? '+' : ''}USD ${r.efectoPrecio} · Costos ${r.efectoCostos >= 0 ? '+' : ''}USD ${r.efectoCostos}/ha`,
      `🧾 Ejecutado al día: *${r.pctEjecTotal}%* (USD ${r.gastadoHoyHa}/ha)`
    ].join('\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  }
  window.ecCompartirRealWA = ecCompartirRealWA;

  function ecExportarPDFReal() {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const r = _ecLastReal || (lote && ecCalcularMargenReal(lote));
    if (!r) return;
    const jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor) {
      if (typeof window.amToast === 'function') window.amToast('Cargando motor PDF — probá en 2 segundos', 'warn');
      return;
    }
    const clean = s => String(s == null ? '' : s).replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '').replace(/[·•]/g, '-').replace(/—|–/g, '-').trim();
    const doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    doc.setFillColor(12, 26, 17);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setTextColor(245, 240, 230);
    doc.setFontSize(15);
    doc.text('AgroMotor - Control de Gestion (Plan vs Real)', 14, 13);
    doc.setFontSize(9.5);
    doc.setTextColor(180, 224, 192);
    doc.text(clean('Lote: ' + ((lote && lote.nombre) || 'Lote') + ' | Cultivo: ' + r.cult + ' | ' + r.sup + ' ha | ' + new Date().toISOString().slice(0, 10)), 14, 22);

    let y = 40;
    doc.setTextColor(25, 35, 28);
    doc.setFontSize(11);
    doc.text('1. Resumen Plan vs Real (USD/ha)', 14, y); y += 7;
    doc.setFontSize(9.5);
    [
      'Rinde Plan: ' + r.rindePlan.toFixed(2) + ' t/ha  |  Rinde Actual: ' + r.rindeReal.toFixed(2) + ' t/ha (' + r.fuenteRinde + ')',
      'Precio Plan: USD ' + r.precioPlan + '/t  |  Precio Vigente: USD ' + r.precioReal + '/t',
      'Margen Presupuestado: USD ' + r.margenPlanHa + '/ha (Total USD ' + r.margenPlanTotal.toLocaleString('es-AR') + ')',
      'Margen Real / Proy. Cierre: USD ' + r.margenRealHa + '/ha (Total USD ' + r.margenRealTotal.toLocaleString('es-AR') + ')',
      'Desvio Neto: ' + (r.deltaMargenHa >= 0 ? '+' : '') + 'USD ' + r.deltaMargenHa + '/ha (' + (r.deltaTotal >= 0 ? '+' : '') + 'USD ' + r.deltaTotal.toLocaleString('es-AR') + ')',
      'Descomposicion -> Rinde: ' + (r.efectoRinde >= 0 ? '+' : '') + 'USD ' + r.efectoRinde + ' | Precio: ' + (r.efectoPrecio >= 0 ? '+' : '') + 'USD ' + r.efectoPrecio + ' | Costos: ' + (r.efectoCostos >= 0 ? '+' : '') + 'USD ' + r.efectoCostos,
      'Avance de inversion ejecutada: ' + r.pctEjecTotal + '% (USD ' + r.gastadoHoyHa + '/ha de USD ' + r.costoSinComPlan + '/ha)'
    ].forEach(l => { doc.text(clean(l), 14, y); y += 6; });

    y += 4;
    doc.setFontSize(11);
    doc.text('2. Detalle por Rubro (USD/ha)', 14, y); y += 7;
    doc.setFontSize(9);
    r.filasRubro.forEach(f => {
      doc.text(clean(f.label), 14, y);
      doc.text('Plan: ' + f.planHa.toFixed(0), 82, y);
      doc.text('Ejec: ' + f.realHa.toFixed(0), 114, y);
      doc.text('Cierre: ' + f.proyCierreHa.toFixed(0), 144, y);
      doc.text('Delta: ' + (f.desvioHa > 0 ? '+' : '') + f.desvioHa.toFixed(0), 174, y);
      y += 5.5;
    });

    doc.setFontSize(8.5);
    doc.setTextColor(110, 120, 112);
    doc.text('AgroMotor (agromotor.com.ar) - Control de Gestion Agronomico Plan vs Real.', 14, 286);
    doc.save('margen_real_' + clean((lote && lote.nombre) || 'lote').replace(/\s+/g, '_') + '_' + r.cult + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 PDF Plan vs Real descargado', 'ok');
  }
  window.ecExportarPDFReal = ecExportarPDFReal;

  // Sincronización con Store Global
  if (typeof AM !== 'undefined' && AM.store) {
    AM.store.subscribe('cultivo', function (val) {
      const ecCult = document.getElementById('ec-cultivo');
      if (ecCult && ecCult.value !== val) {
        ecCult.value = val;
        ecActualizarCultivo();
      }
    });
  }

  window.ecActualizarDolar = ecActualizarDolar;
  window.ecActualizarCultivo = ecActualizarCultivo;
  window.ecCalc = ecCalc;
  window.ecDetectarPuertoCercano = ecDetectarPuertoCercano;
  window.ecCalcularFleteCatac = ecCalcularFleteCatac;
  window.ecInfoContratoDinamico = ecInfoContratoDinamico;
  window.ecGuardarPresupuesto = ecGuardarPresupuesto;
  window.ecExportarPDF = ecExportarPDF;
  window.ecGetLastResult = function () { return _ecLastResult; };
})();
