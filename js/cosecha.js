// ════════════════════════════════════════════════════════
// AGROMOTOR — js/cosecha.js (Economía de Cosecha v2)
// Comercialización real · Disponible vs FOB · Secado,
// logística, margen neto y decisión financiera USD/ARS
// ════════════════════════════════════════════════════════
(function () {
  window.AM = window.AM || {};
  window.AM.cosecha = {};

  const S = {
    cultivo: 'soja',
    superficie: 100,
    rendimiento: 35,
    humedadGrano: 14,
    precioTipo: 'disponible', // 'disponible' | 'fob'
    precioUSD: 0,
    tipoCambio: 0,
    tarifaCosecha: 9,
    tarifaModo: 'pct',
    gcom: 3.5,
    retenciones: 0,
    fleteCorto: 8,
    fleteLargo: 22,
    mesesAlmacenar: 3,
    precioFuturo: 0,
    tasaRef: 1.9,      // % mensual ARS (Plazo Fijo BCRA)
    tasaUsdAnual: 7.0, // % TNA costo oportunidad USD
    destinoFuturo: 'acopio',
    sbCostoBolsa: 5.5,
    sbMO: 3.5,
    sbMerma: 0.10,
    scAmort: 1.2,
    scSeguro: 0.5,
    scMerma: 0.05,
    acTarifa: 2.0,
    acZar: 3.0,
    bcraToken: '',
    fobData: null,
    liveFobByCult: {},
    usdData: null,
    pfData: null,
    badlarData: null
  };

  // Datos comerciales por cultivo (Cámara Arbitral Argentina)
  const CULTIVOS = {
    soja:    { humedadBase: 13, retDef: 33, nombre: 'Soja',    emoji: '🟡', secadoPt: 2.3, rindeDef: 35, costoPreRef: 305 },
    maiz:    { humedadBase: 14, retDef: 12, nombre: 'Maíz',    emoji: '🟠', secadoPt: 2.1, rindeDef: 80, costoPreRef: 485 },
    trigo:   { humedadBase: 14, retDef: 12, nombre: 'Trigo',   emoji: '🟤', secadoPt: 2.2, rindeDef: 40, costoPreRef: 315 },
    cebada:  { humedadBase: 12, retDef: 12, nombre: 'Cebada',  emoji: '🌾', secadoPt: 2.2, rindeDef: 42, costoPreRef: 305 },
    girasol: { humedadBase: 11, retDef: 7,  nombre: 'Girasol', emoji: '🌻', secadoPt: 2.6, rindeDef: 24, costoPreRef: 270 },
    sorgo:   { humedadBase: 14, retDef: 12, nombre: 'Sorgo',   emoji: '🔴', secadoPt: 2.1, rindeDef: 60, costoPreRef: 295 }
  };

  // ── HELPERS ──
  const $  = id => document.getElementById(id);
  const sv = (id, val) => { const el = $(id); if (el) el.textContent = val; };
  const fmt = (n, dec = 0) => (isNaN(n) || !isFinite(n)) ? '—' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const fmtCompactARS = (n) => {
    if (isNaN(n) || !isFinite(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e9) return '$ ' + fmt(n / 1e9, 2) + ' B';
    if (abs >= 1e6) return '$ ' + fmt(n / 1e6, 2) + ' M';
    return '$ ' + fmt(n, 0);
  };
  const normText = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function normCultKey(raw) {
    const s = normText(raw);
    if (s.includes('maiz')) return 'maiz';
    if (s.includes('cebada')) return 'cebada';
    if (s.includes('trigo')) return 'trigo';
    if (s.includes('girasol')) return 'girasol';
    if (s.includes('sorgo')) return 'sorgo';
    if (s.includes('soja')) return 'soja';
    return null;
  }

  function getCult() {
    return CULTIVOS[S.cultivo] || CULTIVOS.soja;
  }

  function tarModo() {
    const el = $('tarifa-modo');
    return el ? el.value : (S.tarifaModo || 'pct');
  }

  const COS_CACHE_PREFIX = 'am_cosecha_api_cache_';

  function cacheSet(name, data) {
    try {
      localStorage.setItem(COS_CACHE_PREFIX + name, JSON.stringify({
        data,
        ts: new Date().toISOString()
      }));
    } catch (_) {}
  }

  function cacheGet(name) {
    try {
      const raw = localStorage.getItem(COS_CACHE_PREFIX + name);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.data != null ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function cacheFecha(cache) {
    if (!cache || !cache.ts) return 'fecha guardada';
    return new Date(cache.ts).toLocaleDateString('es-AR');
  }

  function getRefPreciosCultivo(cultKey) {
    const c = CULTIVOS[cultKey] || CULTIVOS.soja;
    const liveFob = S.liveFobByCult[cultKey];
    if (liveFob && liveFob.fob > 50) {
      const disp = Math.round(liveFob.fob * (1 - c.retDef / 100) * 0.96);
      return { fob: Math.round(liveFob.fob), disponible: disp, fecha: liveFob.fecha || 'hoy', fuente: 'MAGyP FOB' };
    }
    const sync = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cultKey) : null;
    if (sync && (sync.disponible || sync.fob)) {
      return {
        fob: Math.round(sync.fob || (sync.disponible / ((1 - c.retDef / 100) * 0.96))),
        disponible: Math.round(sync.disponible || (sync.fob * (1 - c.retDef / 100) * 0.96)),
        fecha: sync.fecha || null,
        fuente: sync.fuente || 'Referencia'
      };
    }
    const fallback = {
      soja: { fob: 395, disponible: 295 },
      maiz: { fob: 225, disponible: 205 },
      trigo: { fob: 235, disponible: 210 },
      cebada: { fob: 225, disponible: 200 },
      girasol: { fob: 375, disponible: 340 },
      sorgo: { fob: 195, disponible: 175 }
    }[cultKey] || { fob: 395, disponible: 295 };
    return { fob: fallback.fob, disponible: fallback.disponible, fecha: null, fuente: 'Referencia' };
  }

  function updatePrecioTipoUI() {
    const tipo = ($('cos-precio-tipo') && $('cos-precio-tipo').value) || S.precioTipo || 'disponible';
    S.precioTipo = tipo;
    const c = getCult();
    document.querySelectorAll('#cos-precio-tipo-wrap .cos-seg-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.tipo === tipo);
    });
    if ($('lbl-mercado')) {
      $('lbl-mercado').textContent = c.nombre + ' — ' + (tipo === 'fob' ? 'FOB Puertos USD/ton' : 'Disponible / Pizarra USD/ton');
    }
    const retEl = $('retenciones');
    const noteEl = $('cos-ret-mode-note');
    if (retEl) {
      if (tipo === 'disponible') {
        retEl.value = c.retDef;
        retEl.disabled = true;
        sv('sv-ret', c.retDef + '% (pizarra)');
        if (noteEl) {
          noteEl.className = 'cos-ret-note is-disp';
          noteEl.innerHTML = '✅ <strong>Precio Disponible / Pizarra activo:</strong> las retenciones (' + c.retDef + '% en ' + c.nombre + ') ya están descontadas en la cotización local. En el cálculo neto se aplican <strong>0%</strong> (sin doble descuento).';
        }
      } else {
        retEl.disabled = false;
        if (!Number(retEl.value)) retEl.value = c.retDef;
        sv('sv-ret', retEl.value + '%');
        if (noteEl) {
          noteEl.className = 'cos-ret-note is-fob';
          noteEl.innerHTML = '🚢 <strong>Precio FOB Puertos activo:</strong> se descuentan <strong>' + retEl.value + '%</strong> de DEX para obtener el FAS teórico.';
        }
      }
    }
  }

  function setTipoPrecio(tipo, keepPrice) {
    const next = tipo === 'fob' ? 'fob' : 'disponible';
    const prev = S.precioTipo;
    S.precioTipo = next;
    if ($('cos-precio-tipo')) $('cos-precio-tipo').value = next;
    const c = getCult();
    const retEl = $('retenciones');
    if (retEl) {
      retEl.value = c.retDef;
    }
    if (!keepPrice && prev !== next) {
      const ref = getRefPreciosCultivo(S.cultivo);
      const val = next === 'fob' ? ref.fob : ref.disponible;
      if ($('precio-usd') && val > 0) {
        $('precio-usd').value = val;
        S.precioUSD = val;
      }
      updatePrecioSourceBadge(ref, next);
    }
    updatePrecioTipoUI();
    calcLive();
  }

  function updatePrecioSourceBadge(ref, tipo) {
    if (!$('precio-source')) return;
    const modoLbl = tipo === 'fob' ? 'FOB Puertos' : 'Disponible / Pizarra';
    if (ref.fuente === 'MAGyP FOB') {
      $('precio-source').innerHTML = cosFuenteHtml('ok', modoLbl + ' (MAGyP)', ref.fecha || 'hoy');
    } else if (ref.fuente === 'cache') {
      $('precio-source').innerHTML = cosFuenteHtml('cache', modoLbl, ref.fecha || 'guardado');
    } else {
      $('precio-source').innerHTML = cosFuenteHtml('estimado', modoLbl + ' ref. Rosario', 'editable según tu corredor');
    }
  }

  function readState() {
    if ($('cultivo')) S.cultivo = $('cultivo').value || 'soja';
    if ($('superficie')) S.superficie = +$('superficie').value || 0;
    if ($('rendimiento')) S.rendimiento = +$('rendimiento').value || 0;
    if ($('humedad-grano')) S.humedadGrano = +$('humedad-grano').value || getCult().humedadBase;
    if ($('cos-precio-tipo')) S.precioTipo = $('cos-precio-tipo').value || 'disponible';
    if ($('precio-usd')) S.precioUSD = +$('precio-usd').value || 0;
    if ($('tipo-cambio')) S.tipoCambio = +$('tipo-cambio').value || 0;
    if ($('tarifa-cosecha')) S.tarifaCosecha = +$('tarifa-cosecha').value || 0;
    if ($('tarifa-modo')) S.tarifaModo = $('tarifa-modo').value || 'pct';
    if ($('gcom')) S.gcom = +$('gcom').value || 0;
    if ($('retenciones')) S.retenciones = S.precioTipo === 'disponible' ? 0 : (+$('retenciones').value || 0);
    if ($('flete-corto')) S.fleteCorto = +$('flete-corto').value || 0;
    if ($('flete-largo')) S.fleteLargo = +$('flete-largo').value || 0;
    S.mesesAlmacenar = S._meses || 3;
    if ($('precio-futuro')) S.precioFuturo = +$('precio-futuro').value || 0;
    if ($('tasa-ref')) S.tasaRef = +$('tasa-ref').value || 1.9;
    if ($('cos-tasa-usd')) S.tasaUsdAnual = +$('cos-tasa-usd').value || 0;
    if ($('cos-destino-futuro')) S.destinoFuturo = $('cos-destino-futuro').value || 'acopio';
    if ($('sb-costo-bolsa')) S.sbCostoBolsa = +$('sb-costo-bolsa').value || 0;
    if ($('sb-mo')) S.sbMO = +$('sb-mo').value || 0;
    if ($('sb-merma')) S.sbMerma = +$('sb-merma').value || 0;
    if ($('sc-amort')) S.scAmort = +$('sc-amort').value || 0;
    if ($('sc-seguro')) S.scSeguro = +$('sc-seguro').value || 0;
    if ($('sc-merma')) S.scMerma = +$('sc-merma').value || 0;
    if ($('ac-tarifa')) S.acTarifa = +$('ac-tarifa').value || 0;
    if ($('ac-zar')) S.acZar = +$('ac-zar').value || 0;
  }

  // ── CÁLCULOS CENTRALES ──
  function calcProduccion() {
    const c = getCult();
    const hb = c.humedadBase;
    const hg = S.humedadGrano;
    const exceso = Math.max(0, hg - hb);
    // Fórmula Cámara Arbitral: merma por humedad + 0.25% manipuleo si seca
    const mermaSecado = exceso > 0 ? exceso / (100 - hb) : 0;
    const manipuleo = exceso > 0 ? 0.0025 : 0;
    const mermaFactor = mermaSecado + manipuleo;
    const toneladasBrutas = S.superficie * S.rendimiento / 10;
    const toneladasComerciales = toneladasBrutas * (1 - mermaFactor);
    const toneladasMerma = Math.max(0, toneladasBrutas - toneladasComerciales);
    const costSecado = exceso > 0 ? (exceso * c.secadoPt + 1.8) : 0; // USD/ton (secado + zaranda)
    return { toneladasBrutas, toneladasComerciales, toneladasMerma, mermaFactor, costSecado, exceso };
  }

  function calcCostosCosecha(precioUSD) {
    let costCosecha = 0;
    if (S.tarifaModo === 'pct') costCosecha = precioUSD * S.tarifaCosecha / 100;
    else if (S.tarifaModo === 'usd-qq') costCosecha = S.tarifaCosecha * 10;
    else costCosecha = S.rendimiento > 0 ? S.tarifaCosecha / (S.rendimiento / 10) : 0;
    const costGcom = precioUSD * S.gcom / 100;
    const retPct = S.precioTipo === 'fob' ? S.retenciones : 0;
    const costRet = precioUSD * retPct / 100;
    return { costCosecha, costGcom, costRet };
  }

  function calcNeto(precioUSD, destino, cosechaFijaUSD) {
    const { costSecado } = calcProduccion();
    const { costCosecha, costGcom, costRet } = calcCostosCosecha(precioUSD);
    const cosFinal = (cosechaFijaUSD != null) ? cosechaFijaUSD : costCosecha;
    const flete = destino === 'puerto' ? S.fleteLargo : S.fleteCorto;
    const neto = precioUSD - cosFinal - flete - costGcom - costRet - costSecado;
    return { neto, costCosecha: cosFinal, flete, costGcom, costRet, costSecado };
  }

  function calcAlmacCosto(opcion, mesesOverride, baseNetoHoy) {
    const m = mesesOverride != null ? mesesOverride : S.mesesAlmacenar;
    const pRef = S.precioFuturo || S.precioUSD;
    const netoBase = baseNetoHoy != null ? baseNetoHoy : Math.max(0, calcNeto(S.precioUSD, S.destinoFuturo).neto);
    const costoFinUSD = netoBase * (S.tasaUsdAnual / 100) * (m / 12);

    if (opcion === 'sb') {
      const costoFijo = S.sbCostoBolsa + S.sbMO;
      const mermaPct = S.sbMerma * m;
      const costoMerma = pRef * mermaPct / 100;
      const fisico = costoFijo + costoMerma;
      return { costoFijo, costoMerma, mermaPct, costoFinUSD, fisico, total: fisico + costoFinUSD };
    }
    if (opcion === 'sc') {
      const costoFijo = (S.scAmort + S.scSeguro) * m;
      const mermaPct = S.scMerma * m;
      const costoMerma = pRef * mermaPct / 100;
      const fisico = costoFijo + costoMerma;
      return { costoFijo, costoMerma, mermaPct, costoFinUSD, fisico, total: fisico + costoFinUSD };
    }
    if (opcion === 'ac') {
      const costoFijo = S.acTarifa * m + S.acZar;
      return { costoFijo, costoMerma: 0, mermaPct: 0, costoFinUSD, fisico: costoFijo, total: costoFijo + costoFinUSD };
    }
    return { costoFijo: 0, costoMerma: 0, mermaPct: 0, costoFinUSD: 0, fisico: 0, total: 0 };
  }

  function calcBreakEvenPrecio(opcion, dest, meses) {
    const pHoy = S.precioUSD;
    const netoHoyObj = calcNeto(pHoy, dest);
    const netoHoy = netoHoyObj.neto;
    const cosFija = netoHoyObj.costCosecha;
    const alm = calcAlmacCosto(opcion, meses, netoHoy);
    const retPct = S.precioTipo === 'fob' ? S.retenciones : 0;
    const kVar = (S.gcom + retPct + (alm.mermaPct || 0)) / 100;
    const flete = dest === 'puerto' ? S.fleteLargo : S.fleteCorto;
    const { costSecado } = calcProduccion();
    const costosFijosTot = cosFija + flete + costSecado + alm.costoFijo + alm.costoFinUSD;
    const denom = Math.max(0.15, 1 - kVar);
    return (netoHoy + costosFijosTot) / denom;
  }

  function leerCostoPreCosechaLote() {
    const c = getCult();
    try {
      const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      const d = (lote && lote.data) || {};
      const ep = d.economiaPlan;
      if (ep && normCultKey(ep.cult) === S.cultivo && Number(ep.costoDir) > 50) {
        // Excluir cosecha estimada del costo directo de economía para no duplicar con este módulo
        const cosEst = Number(ep.cosechaHa || 75);
        const preHa = Math.max(120, Number(ep.costoDir) - cosEst) + Number(ep.estructuraHa || 0) + Number(ep.arrUSD_Disp || 0);
        return { costoHa: Math.round(preHa), fuente: 'Presupuesto del lote' + (Number(ep.arrUSD_Disp) > 0 ? ' (c/arrend.)' : '') };
      }
      const nut = d.nutricionPlan;
      if (nut && normCultKey(nut.cultivo) === S.cultivo && Number(nut.costoTotal) > 0) {
        const baseSinFert = Math.max(150, c.costoPreRef - 110);
        return { costoHa: Math.round(baseSinFert + Number(nut.costoTotal)), fuente: 'Plan Nutrición + ref. implantación' };
      }
    } catch (_) {}
    return { costoHa: c.costoPreRef, fuente: 'Ref. costos directos ' + c.nombre };
  }

  // ── CALCULAR EN TIEMPO REAL ──
  function calcLive() {
    readState();
    updatePrecioTipoUI();

    const { toneladasBrutas, toneladasComerciales, toneladasMerma, mermaFactor, costSecado } = calcProduccion();
    const p = S.precioUSD;
    const tc = S.tipoCambio || 1;

    // KPIs lote
    sv('kv-ton', fmt(toneladasComerciales, 1));
    sv('kv-qq', fmt(toneladasComerciales * 10, 0));

    if (p > 0) {
      const brutousd = toneladasComerciales * p;
      sv('kv-bruto-usd', 'USD ' + fmt(brutousd, 0));
      const arsEl = $('kv-bruto-ars');
      if (arsEl) {
        arsEl.textContent = S.tipoCambio > 0 ? fmtCompactARS(brutousd * tc) : '—';
        arsEl.title = S.tipoCambio > 0 ? ('$ ' + fmt(brutousd * tc, 0)) : '';
      }
    } else {
      sv('kv-bruto-usd', '—');
      sv('kv-bruto-ars', '—');
    }

    // Logística de cosecha (camiones 30 t y silo-bolsas 60 m ≈ 200 t)
    const logWrap = $('cos-logistica-wrap');
    if (logWrap) {
      const camionesExact = toneladasBrutas / 30;
      const camionesEnteros = Math.ceil(camionesExact);
      const bolsasExact = toneladasBrutas / 200;
      const metrosBolsa = Math.round(bolsasExact * 60);
      logWrap.innerHTML =
        '<div class="cos-log-item">' +
          '<span class="cos-log-lbl">🚛 Camiones (30 t)</span>' +
          '<strong>' + (toneladasBrutas > 0 ? camionesEnteros + ' eq.' : '—') + '</strong>' +
          '<small>' + (toneladasBrutas > 0 ? fmt(camionesExact, 1) + ' viajes' : 'sin carga') + '</small>' +
        '</div>' +
        '<div class="cos-log-item">' +
          '<span class="cos-log-lbl">🟡 Silo-bolsas (60 m)</span>' +
          '<strong>' + (toneladasBrutas > 0 ? (bolsasExact < 1 ? fmt(bolsasExact, 2) + ' bolsa' : fmt(bolsasExact, 1) + ' bolsas') : '—') + '</strong>' +
          '<small>' + (toneladasBrutas > 0 ? '≈ ' + metrosBolsa + ' m lineales' : '—') + '</small>' +
        '</div>' +
        '<div class="cos-log-item">' +
          '<span class="cos-log-lbl">💧 Merma humedad</span>' +
          '<strong style="color:' + (toneladasMerma > 0 ? '#F29D72' : '#7FE09E') + '">' + fmt(toneladasMerma, 1) + ' t</strong>' +
          '<small>' + (toneladasMerma > 0 ? fmt(mermaFactor * 100, 1) + '% sobre bruto' : 'en base comercial') + '</small>' +
        '</div>';
    }

    const hb = getCult().humedadBase;
    if ($('secado-info')) {
      if (S.humedadGrano > hb) {
        $('secado-info').classList.remove('hidden');
        sv('kv-merma', fmt(mermaFactor * 100, 1) + '%');
        sv('kv-secado-costo', 'USD ' + fmt(costSecado, 1));
      } else {
        $('secado-info').classList.add('hidden');
      }
    }

    if (!p) return;

    // Costos
    const { costCosecha, costGcom, costRet } = calcCostosCosecha(p);
    const totalPuerto = costCosecha + S.fleteLargo + costGcom + costRet + costSecado;
    const totalAcopio = costCosecha + S.fleteCorto + costGcom + costRet + costSecado;

    const setCosto = (id1, id2, val) => {
      sv(id1, 'USD ' + fmt(val, 1));
      sv(id2, fmt(val / p * 100, 1) + '%');
    };
    setCosto('tc-cosecha', 'pc-cosecha', costCosecha);
    setCosto('tc-flete-a', 'pc-flete-a', S.fleteCorto);
    setCosto('tc-flete-p', 'pc-flete-p', S.fleteLargo);
    setCosto('tc-gcom',    'pc-gcom',    costGcom);
    setCosto('tc-ret',     'pc-ret',     costRet);
    setCosto('tc-secado',  'pc-secado',  costSecado);
    setCosto('tc-total',   'pc-total',   totalPuerto);

    const netoAcopio = p - totalAcopio;
    const netoPuerto = p - totalPuerto;
    sv('kv-neto-acopio', 'USD ' + fmt(netoAcopio, 1));
    sv('kv-neto-puerto', 'USD ' + fmt(netoPuerto, 1));

    const netoStrip = $('cos-total-lote-neto');
    if (netoStrip) {
      const mejorNeto = Math.max(netoAcopio, netoPuerto);
      const mejorDest = netoAcopio >= netoPuerto ? 'Acopio' : 'Puerto';
      const totalNetoUSD = mejorNeto * toneladasComerciales;
      netoStrip.innerHTML =
        '<div><span>Ingreso neto total del lote (' + mejorDest + ')</span><strong>USD ' + fmt(totalNetoUSD, 0) + '</strong></div>' +
        '<div><span>Equivalente en pesos</span><strong>' + (S.tipoCambio > 0 ? fmtCompactARS(totalNetoUSD * tc) : '—') + '</strong></div>';
    }

    // Cruce con costos pre-cosecha del lote (Margen Bruto Final & Rinde de Indiferencia)
    const margenWrap = $('cos-margen-wrap');
    if (margenWrap && S.superficie > 0) {
      const pre = leerCostoPreCosechaLote();
      const netoRef = Math.max(netoAcopio, netoPuerto);
      const ingNetoHa = (netoRef * toneladasComerciales) / S.superficie;
      const margenHa = ingNetoHa - pre.costoHa;
      const margenTotal = margenHa * S.superficie;
      const rindeIndifQq = netoRef > 0 ? (pre.costoHa / (netoRef / 10)) : 0;
      const ok = margenHa >= 0;
      margenWrap.innerHTML =
        '<div class="cos-margen-box ' + (ok ? 'is-ok' : 'is-warn') + '">' +
          '<div class="cos-margen-hdr">' +
            '<span>💼 Resultado Estimado del Lote (Post-Cosecha)</span>' +
            '<small>' + pre.fuente + '</small>' +
          '</div>' +
          '<div class="cos-margen-grid">' +
            '<div><span>Ingreso neto cosecha</span><strong>USD ' + fmt(ingNetoHa, 0) + '/ha</strong></div>' +
            '<div><span>Costo pre-cosecha</span><strong>USD ' + fmt(pre.costoHa, 0) + '/ha</strong></div>' +
            '<div><span>Margen final</span><strong class="' + (ok ? 'is-pos' : 'is-neg') + '">' + (margenHa >= 0 ? '+' : '') + 'USD ' + fmt(margenHa, 0) + '/ha</strong><small>' + (margenTotal >= 0 ? '+' : '') + 'USD ' + fmt(margenTotal, 0) + ' total</small></div>' +
            '<div><span>Rinde indiferencia</span><strong>' + fmt(rindeIndifQq, 1) + ' qq/ha</strong><small>vs ' + fmt(S.rendimiento, 1) + ' qq/ha</small></div>' +
          '</div>' +
        '</div>';
    }

    // Almacenamiento resumen
    calcAlmacResumen(netoAcopio, netoPuerto);

    // Si el panel decisión está visible, mantenerlo actualizado
    if ($('panel-decision') && $('panel-decision').classList.contains('active')) {
      calcDecision();
    }
  }

  function calcAlmacResumen(netoAcopio, netoPuerto) {
    const wrap = $('almac-resumen');
    if (!wrap) return;
    const m = S.mesesAlmacenar;
    const dest = S.destinoFuturo;
    const netoBase = dest === 'puerto' ? netoPuerto : netoAcopio;
    const opciones = [
      { id: 'sb', icon: '🟡', label: 'Silo bolsa propio', ...calcAlmacCosto('sb', m, netoBase) },
      { id: 'sc', icon: '🏭', label: 'Silo chapa propio', ...calcAlmacCosto('sc', m, netoBase) },
      { id: 'ac', icon: '🏢', label: 'Acopio local',      ...calcAlmacCosto('ac', m, netoBase) }
    ];
    let html = '';
    opciones.forEach(o => {
      html += `
        <div class="cos-almac-row">
          <div>
            <div class="cos-almac-name">${o.icon} ${o.label}</div>
            <div class="cos-almac-det">Físico + merma: USD ${fmt(o.fisico, 1)}/t · Carry USD (${fmt(S.tasaUsdAnual, 1)}%): USD ${fmt(o.costoFinUSD, 1)}/t</div>
          </div>
          <div style="text-align:right">
            <div class="cos-almac-tot">USD ${fmt(o.total, 1)}/t</div>
            <div class="cos-almac-sub">en ${m} ${m > 1 ? 'meses' : 'mes'}</div>
          </div>
        </div>`;
    });
    const bepSB = calcBreakEvenPrecio('sb', dest, m);
    const subaNec = S.precioUSD > 0 ? ((bepSB - S.precioUSD) / S.precioUSD * 100) : 0;
    wrap.innerHTML = html +
      `<div class="cos-almac-foot">Para empatar venta hoy guardando en silo bolsa ${m} ${m > 1 ? 'meses' : 'mes'}, el grano necesita subir a <strong>USD ${fmt(bepSB, 1)}/t</strong> (${subaNec >= 0 ? '+' : ''}${fmt(subaNec, 1)}%).</div>`;
  }

  function calcDecision() {
    readState();
    const sem = $('sem-container');
    if (!sem) return;
    if (!S.precioUSD || !S.tipoCambio) {
      sem.innerHTML = `<div class="warn-box"><div>⚠️</div><div>Completá precio y tipo de cambio en el Panel 1 para activar el motor de decisión.</div></div>`;
      if ($('dest-container')) $('dest-container').classList.add('hidden');
      return;
    }

    const p = S.precioUSD;
    const pf = S.precioFuturo || p;
    const m = S.mesesAlmacenar;
    const destFut = S.destinoFuturo;
    const destFutLbl = destFut === 'puerto' ? 'Puerto' : 'Acopio';

    const hoyPuertoObj = calcNeto(p, 'puerto');
    const hoyAcopioObj = calcNeto(p, 'acopio');
    const netoHoyPuerto = hoyPuertoObj.neto;
    const netoHoyAcopio = hoyAcopioObj.neto;
    const netoHoyRefObj = destFut === 'puerto' ? hoyPuertoObj : hoyAcopioObj;
    const netoHoyRef = netoHoyRefObj.neto;
    const cosFijaHoy = netoHoyRefObj.costCosecha;

    const calcNetoFuturo = (opcion) => {
      const costos = calcAlmacCosto(opcion, m, netoHoyRef);
      const ventaObj = calcNeto(pf, destFut, cosFijaHoy);
      return {
        netoConFin: ventaObj.neto - costos.total,
        netoSinFin: ventaObj.neto - costos.fisico,
        costos,
        ventaObj
      };
    };

    const futSB = calcNetoFuturo('sb');
    const futSC = calcNetoFuturo('sc');
    const futAC = calcNetoFuturo('ac');
    const pLbl = S.precioTipo === 'fob' ? 'Precio FOB' : 'Precio disponible';

    const opciones = [
      {
        id: 'hoy-puerto', label: 'Vender hoy → Puerto',
        icon: '🚢', neto: netoHoyPuerto,
        desglose: [{ l: pLbl, v: p }, { l: 'Cosecha + Com. + Flete', v: -(p - netoHoyPuerto) }]
      },
      {
        id: 'hoy-acopio', label: 'Vender hoy → Acopio',
        icon: '🏢', neto: netoHoyAcopio,
        desglose: [{ l: pLbl, v: p }, { l: 'Cosecha + Com. + Flete', v: -(p - netoHoyAcopio) }]
      },
      {
        id: 'sb-futuro', label: `Silo bolsa (${m} m.) → ${destFutLbl}`,
        icon: '🟡', neto: futSB.netoConFin,
        desglose: [
          { l: 'Precio esperado', v: pf },
          { l: 'Bolsa + merma', v: -futSB.costos.fisico },
          { l: 'Carry financiero USD', v: -futSB.costos.costoFinUSD },
          { l: 'Cosecha + venta', v: -(pf - futSB.ventaObj.neto) }
        ]
      },
      {
        id: 'sc-futuro', label: `Silo chapa (${m} m.) → ${destFutLbl}`,
        icon: '🏭', neto: futSC.netoConFin,
        desglose: [
          { l: 'Precio esperado', v: pf },
          { l: 'Amort. + seg. + merma', v: -futSC.costos.fisico },
          { l: 'Carry financiero USD', v: -futSC.costos.costoFinUSD },
          { l: 'Cosecha + venta', v: -(pf - futSC.ventaObj.neto) }
        ]
      },
      {
        id: 'ac-futuro', label: `Acopio (${m} m.) → ${destFutLbl}`,
        icon: '🏢', neto: futAC.netoConFin,
        desglose: [
          { l: 'Precio esperado', v: pf },
          { l: 'Almacenaje + zaranda', v: -futAC.costos.fisico },
          { l: 'Carry financiero USD', v: -futAC.costos.costoFinUSD },
          { l: 'Cosecha + venta', v: -(pf - futAC.ventaObj.neto) }
        ]
      }
    ];

    opciones.sort((a, b) => b.neto - a.neto);

    const ganador = opciones[0];
    const esAlmacenamiento = !ganador.id.startsWith('hoy-');
    const mejorHoy = Math.max(netoHoyPuerto, netoHoyAcopio);
    const mejorAlmac = Math.max(futSB.netoConFin, futSC.netoConFin, futAC.netoConFin);
    const ventajaVsOtroGrupo = esAlmacenamiento ? (ganador.neto - mejorHoy) : (ganador.neto - mejorAlmac);
    const { toneladasComerciales } = calcProduccion();
    const impactoLoteUSD = ventajaVsOtroGrupo * toneladasComerciales;

    let semClass, semEmoji, semTitulo, semSub;
    if (esAlmacenamiento && ventajaVsOtroGrupo > 4) {
      semClass = 'verde'; semEmoji = '🟢';
      semTitulo = 'ALMACENAR CONVIENE';
      semSub = `<strong>${ganador.label}</strong> supera a la mejor venta hoy por <strong>+USD ${fmt(ventajaVsOtroGrupo, 1)}/ton</strong> (+USD ${fmt(impactoLoteUSD, 0)} en el lote), incluso descontando ${fmt(S.tasaUsdAnual, 1)}% TNA de costo financiero en USD.`;
    } else if (Math.abs(ventajaVsOtroGrupo) <= 4) {
      semClass = 'amarillo'; semEmoji = '🟡';
      semTitulo = 'DECISIÓN AJUSTADA';
      semSub = `La brecha entre <strong>${ganador.label}</strong> y la alternativa inmediata es menor a <strong>USD ${fmt(Math.abs(ventajaVsOtroGrupo), 1)}/ton</strong>. Mandan liquidez, cobertura cambiaria y riesgo de calidad.`;
    } else {
      semClass = 'rojo'; semEmoji = '🔴';
      semTitulo = 'VENDER HOY CONVIENE MÁS';
      semSub = `Con el precio futuro proyectado (USD ${fmt(pf, 0)}/t), <strong>${ganador.label}</strong> supera en <strong>USD ${fmt(ventajaVsOtroGrupo, 1)}/ton</strong> (+USD ${fmt(impactoLoteUSD, 0)} en el lote) a almacenar. El pase esperado no paga almacenaje + carry.`;
    }

    sem.innerHTML = `
      <div class="sem-wrap ${semClass}">
        <span class="sem-emoji">${semEmoji}</span>
        <div class="sem-title">${semTitulo}</div>
        <div class="sem-sub">${semSub}</div>
        <div class="sem-kpi-line">
          ${ganador.label} → <strong>USD ${fmt(ganador.neto, 1)}/ton</strong> · ARS ${fmt(ganador.neto * S.tipoCambio, 0)}/ton
        </div>
      </div>`;

    // Tarjetas destinos
    let destHTML = '';
    opciones.forEach((op, i) => {
      const cls = i === 0 ? 'winner' : i === opciones.length - 1 ? 'last' : 'mid';
      const badgeCls = i === 0 ? 'badge-winner' : i === opciones.length - 1 ? 'badge-last' : 'badge-mid';
      const badgeTxt = i === 0 ? '✓ MEJOR OPCIÓN' : i === opciones.length - 1 ? '↓ MENOR RETORNO' : `#${i + 1}`;
      const desgloseHTML = op.desglose.map(d =>
        `<div class="dest-row"><span class="dest-row-l">${d.l}</span><span class="dest-row-v ${d.v < 0 ? 'neg' : 'pos'}">${d.v >= 0 ? '' : '-'}USD ${fmt(Math.abs(d.v), 1)}</span></div>`
      ).join('');
      destHTML += `
        <div class="dest-card ${cls}">
          <div class="dest-badge ${badgeCls}">${badgeTxt}</div>
          <div class="dest-icon">${op.icon}</div>
          <div class="dest-name">${op.label}</div>
          <div class="dest-price-usd">USD ${fmt(op.neto, 1)}</div>
          <div class="dest-price-ars">ARS ${fmt(op.neto * S.tipoCambio, 0)}/ton</div>
          <div class="dest-rows">${desgloseHTML}</div>
        </div>`;
    });
    if ($('dest-grid')) $('dest-grid').innerHTML = destHTML;

    // Break-even exacto (incluyendo físico + merma + carry financiero USD)
    const optsBep = [
      { l: '🟡 Silo bolsa', bep: calcBreakEvenPrecio('sb', destFut, m) },
      { l: '🏭 Silo chapa', bep: calcBreakEvenPrecio('sc', destFut, m) },
      { l: '🏢 Acopio local', bep: calcBreakEvenPrecio('ac', destFut, m) }
    ];
    let bepHTML = `
      <div class="cos-bep-lead">
        Precio actual: <strong>USD ${fmt(p, 1)}/ton</strong> · Destino: <strong>${destFutLbl}</strong> (${m} ${m > 1 ? 'meses' : 'mes'}). Precio futuro mínimo para empatar venta hoy:
      </div>`;
    optsBep.forEach(o => {
      const diff = o.bep - p;
      const diffPct = p > 0 ? (diff / p * 100) : 0;
      const pctBar = Math.max(12, Math.min(100, (diffPct / 20) * 100));
      const color = diffPct <= 5 ? '#6DBF82' : diffPct <= 11 ? '#E8B84B' : '#E07052';
      bepHTML += `
        <div style="margin-bottom:.95rem">
          <div class="cos-bep-row">
            <span>${o.l}</span>
            <span class="cos-mono" style="color:${color}">USD ${fmt(o.bep, 1)}/t (${diff >= 0 ? '+' : ''}${fmt(diffPct, 1)}%)</span>
          </div>
          <div class="bep-bar-outer">
            <div class="bep-bar-fill" style="width:${pctBar}%;background:${color}">
              <span class="bep-bar-label">${diff >= 0 ? '+USD ' + fmt(diff, 1) : 'logrado'}</span>
            </div>
          </div>
        </div>`;
    });
    if ($('bep-wrap')) $('bep-wrap').innerHTML = bepHTML;

    // Tasas implícitas reales (USD y ARS con devaluación)
    const tasaImpUsdAnual = (netoHoyRef > 0 && m > 0)
      ? ((futSB.netoSinFin - netoHoyRef) / netoHoyRef) * (12 / m) * 100
      : null;
    const devalMensual = (+($('deval-mensual')?.value || 2)) / 100;
    const factorArs = (netoHoyRef > 0 && futSB.netoSinFin > 0)
      ? (futSB.netoSinFin / netoHoyRef) * Math.pow(1 + devalMensual, m)
      : null;
    const tasaImpArsAnual = (factorArs && m > 0) ? ((factorArs - 1) * (12 / m) * 100) : null;
    const pfAnual = S.pfData || (S.tasaRef * 12);
    const difUsd = tasaImpUsdAnual != null ? (tasaImpUsdAnual - S.tasaUsdAnual) : null;
    const difArs = tasaImpArsAnual != null ? (tasaImpArsAnual - pfAnual) : null;

    if ($('kpi-tasas')) {
      $('kpi-tasas').innerHTML = `
        <div class="kc ${difUsd != null && difUsd > 0 ? 'ok-card' : 'warn-card'}">
          <div class="kl">Tasa implícita USD</div>
          <div class="kv">${tasaImpUsdAnual != null ? (tasaImpUsdAnual >= 0 ? '+' : '') + fmt(tasaImpUsdAnual, 1) + '%' : 'N/D'}</div>
          <div class="ku">TNA en dólares (vs ${fmt(S.tasaUsdAnual, 1)}%)</div>
        </div>
        <div class="kc ${difArs != null && difArs > 0 ? 'ok-card' : 'warn-card'}">
          <div class="kl">Tasa implícita ARS</div>
          <div class="kv">${tasaImpArsAnual != null ? (tasaImpArsAnual >= 0 ? '+' : '') + fmt(tasaImpArsAnual, 1) + '%' : 'N/D'}</div>
          <div class="ku">con deval. ${fmt(devalMensual * 100, 1)}%/m</div>
        </div>
        <div class="kc gold-card">
          <div class="kl">Plazo Fijo BCRA</div>
          <div class="kv">${fmt(pfAnual, 1)}%</div>
          <div class="ku">TNA referencia ARS</div>
        </div>`;
    }

    if ($('tasa-comment')) {
      if (pf <= p) {
        $('tasa-comment').innerHTML = `ℹ️ Cargaste un precio futuro igual o menor al actual (USD ${fmt(pf, 0)}/t). En ese escenario el retorno en USD es negativo (${fmt(tasaImpUsdAnual, 1)}% TNA); solo tendría sentido guardar por cobertura cambiaria en pesos (${fmt(tasaImpArsAnual, 1)}% vs PF ${fmt(pfAnual, 1)}%) o si esperás un pase estacional mayor.`;
      } else if (difUsd > 0) {
        $('tasa-comment').innerHTML = `✅ <strong>Retorno superior al costo de capital:</strong> embolsar genera <strong>${fmt(tasaImpUsdAnual, 1)}% TNA en USD</strong> (+${fmt(difUsd, 1)} p.p. sobre tu tasa USD) y <strong>${fmt(tasaImpArsAnual, 1)}% TNA en ARS</strong> vs Plazo Fijo (${fmt(pfAnual, 1)}%).`;
      } else {
        $('tasa-comment').innerHTML = `⚠️ <strong>Rendimiento insuficiente en USD:</strong> la tasa implícita (${fmt(tasaImpUsdAnual, 1)}% TNA) queda <strong>${fmt(Math.abs(difUsd), 1)} p.p. debajo</strong> del costo financiero en dólares (${fmt(S.tasaUsdAnual, 1)}%). En pesos rinde ${fmt(tasaImpArsAnual, 1)}% vs PF ${fmt(pfAnual, 1)}%.`;
      }
    }

    if ($('dest-container')) $('dest-container').classList.remove('hidden');
  }

  // ── TABS ──
  function showTab(id) {
    document.querySelectorAll('#mod-cosecha .mod-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === id));
    document.querySelectorAll('#mod-cosecha .mod-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + id));
  }

  // ── MESES PILLS ──
  function buildMonthPills() {
    const wrap = $('month-pills');
    if (!wrap) return;
    wrap.innerHTML = '';
    [1, 2, 3, 4, 5, 6, 8, 10, 12].forEach(m => {
      const el = document.createElement('div');
      el.className = 'month-pill' + (m === 3 ? ' sel' : '');
      el.textContent = m === 1 ? '1 mes' : m + ' meses';
      el.onclick = () => {
        document.querySelectorAll('#month-pills .month-pill').forEach(p => p.classList.remove('sel'));
        el.classList.add('sel');
        S._meses = m;
        sv('sv-meses', m + (m === 1 ? ' mes' : ' meses'));
        calcLive();
      };
      wrap.appendChild(el);
    });
    S._meses = 3;
  }

  function setPrecioFuturoPct(pct) {
    readState();
    if (!S.precioUSD) return;
    const val = Math.round(S.precioUSD * (1 + pct / 100));
    if ($('precio-futuro')) $('precio-futuro').value = val;
    calcLive();
  }

  function autoTarifaFlete(tipo) {
    if (tipo === 'corto' && $('dist-acopio') && $('flete-corto')) {
      const km = +$('dist-acopio').value || 0;
      $('flete-corto').value = Math.max(0, Math.round((2.5 + km * 0.21) * 2) / 2);
    } else if (tipo === 'largo' && $('dist-puerto') && $('flete-largo')) {
      const km = +$('dist-puerto').value || 0;
      $('flete-largo').value = Math.max(0, Math.round((4.5 + km * 0.095) * 2) / 2);
    }
  }

  // ── CULTIVO CHANGE ──
  function onCultivoChange() {
    readState();
    const c = getCult();
    if ($('humedad-grano')) {
      $('humedad-grano').value = c.humedadBase;
      sv('sv-humedad', c.humedadBase + '%');
    }
    if ($('retenciones')) {
      $('retenciones').value = c.retDef;
    }
    updatePrecioTipoUI();
    const ref = getRefPreciosCultivo(S.cultivo);
    const val = S.precioTipo === 'fob' ? ref.fob : ref.disponible;
    if ($('precio-usd') && val > 0) {
      $('precio-usd').value = val;
      S.precioUSD = val;
    }
    if ($('precio-futuro') && val > 0) {
      $('precio-futuro').value = Math.round(val * 1.08);
    }
    updatePrecioSourceBadge(ref, S.precioTipo);
    calcSecado();
    fetchPrecioGrano();
    calcLive();
  }

  function onTarifaChange() {
    const modo = tarModo();
    const lbl = $('tarifa-lbl');
    const ref = $('tarifa-referencia');
    const sl = $('tarifa-cosecha');
    if (!sl) return;
    if (modo === 'pct') {
      if (lbl) lbl.textContent = 'Tarifa cosecha (%)';
      sl.max = 15; sl.step = 0.5; sl.value = 9;
      if (ref) ref.textContent = 'Referencia CAFMA/FACMA: 8-11% para cereales/oleaginosas';
      sv('sv-tarifa', '9%');
    } else if (modo === 'usd-qq') {
      if (lbl) lbl.textContent = 'Tarifa cosecha (USD/qq)';
      sl.max = 5; sl.step = 0.1; sl.value = 2.5;
      if (ref) ref.textContent = 'Referencia: USD 2-3/qq en zona pampeana';
      sv('sv-tarifa', '2.5 USD/qq');
    } else {
      if (lbl) lbl.textContent = 'Tarifa cosecha (USD/ha)';
      sl.max = 120; sl.step = 2; sl.value = 75;
      if (ref) ref.textContent = 'Referencia: USD 65-95/ha contrato fijo';
      sv('sv-tarifa', '75 USD/ha');
    }
    calcLive();
  }

  function calcSecado() {
    const c = getCult();
    const hb = c.humedadBase;
    const hg = +($('humedad-grano')?.value || hb);
    const info = $('humedad-info');
    if (!info) return;
    if (hg > hb) {
      const pts = (hg - hb).toFixed(1);
      const mermaPct = (((hg - hb) / (100 - hb)) * 100 + 0.25).toFixed(1);
      const costoEst = ((hg - hb) * c.secadoPt + 1.8).toFixed(1);
      info.innerHTML = `<span style="color:#F29D72">⚠️ <strong>+${pts} pts</strong> sobre base (${hb}%): merma <strong>${mermaPct}%</strong> + secado/zaranda <strong>USD ${costoEst}/t</strong>.</span>`;
    } else if (hg < hb - 1) {
      info.innerHTML = `<span style="color:#7FE09E">✅ Humedad seca (${hg}%). Sin descuento por secado (atento a quebrado en trilla).</span>`;
    } else {
      info.innerHTML = `<span style="color:#7FE09E">✅ En base comercial estándar (${hb}%). Sin descuento por humedad.</span>`;
    }
  }

  // ── APIs ──
  async function loadAllAPIs() {
    await Promise.allSettled([
      fetchPrecioGrano(false),
      fetchTipoCambio(),
      fetchTasasBCRA()
    ]);
  }

  function marketProxyUrl(type) {
    const base = (window.AM_CONFIG && window.AM_CONFIG.marketProxy) || '/api/market';
    return base + '?type=' + encodeURIComponent(type);
  }

  async function fetchMarketJson(type, timeoutMs) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(marketProxyUrl(type), {
        signal: ctrl.signal,
        headers: { 'Accept': 'application/json' }
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      return await resp.json();
    } finally {
      clearTimeout(tid);
    }
  }

  function cosFuenteHtml(tipo, titulo, detalle) {
    const label = {
      ok: 'Actualizado',
      cache: 'Último guardado',
      manual: 'Manual',
      estimado: 'Referencia'
    }[tipo] || 'Fuente';
    const cls = 'am-source-note am-source-' + tipo;
    return '<span class="' + cls + '"><strong>' + label + ':</strong> ' + titulo + (detalle ? ' · ' + detalle : '') + '</span>';
  }

  function aplicarPrecioGranoFallback(cultivo, motivo) {
    const c = CULTIVOS[cultivo] || CULTIVOS.soja;
    const cache = cacheGet('fob_' + cultivo);
    if (cache && cache.data && cache.data.precio) {
      const fobVal = Number(cache.data.precio);
      S.liveFobByCult[cultivo] = { fob: fobVal, fecha: cacheFecha(cache) };
      const dispVal = Math.round(fobVal * (1 - c.retDef / 100) * 0.96);
      const val = S.precioTipo === 'fob' ? Math.round(fobVal) : dispVal;
      if ($('precio-usd')) $('precio-usd').value = val;
      if ($('precio-futuro') && !+$('precio-futuro').value) $('precio-futuro').value = Math.round(val * 1.08);
      setDot('dot-fob', 'ok');
      sv('val-fob', `${c.nombre}: USD ${fmt(val, 0)} (guardado)`);
      if ($('precio-source')) $('precio-source').innerHTML = cosFuenteHtml('cache', (S.precioTipo === 'fob' ? 'FOB ' : 'Disp. ') + c.nombre, 'Guardado ' + cacheFecha(cache));
      calcLive();
      return true;
    }
    const ref = getRefPreciosCultivo(cultivo);
    const val = S.precioTipo === 'fob' ? ref.fob : ref.disponible;
    if ($('precio-usd') && val > 0) $('precio-usd').value = val;
    if ($('precio-futuro') && val > 0 && !+$('precio-futuro').value) $('precio-futuro').value = Math.round(val * 1.08);
    setDot('dot-fob', 'ref');
    sv('val-fob', `${c.nombre}: USD ${fmt(val, 0)} (ref. Rosario)`);
    updatePrecioSourceBadge(ref, S.precioTipo);
    calcLive();
    return false;
  }

  async function fetchPrecioGranoProxy(cultivo) {
    let payload;
    try {
      payload = await fetchMarketJson('fob', 7500);
    } catch (_) {
      return false;
    }
    const data = payload && payload.ok && Array.isArray(payload.data) ? payload.data : null;
    if (!data) {
      aplicarPrecioGranoFallback(cultivo, (payload && payload.error) || 'MAGyP sin respuesta');
      return true;
    }
    S.fobData = data;
    const c = CULTIVOS[cultivo] || CULTIVOS.soja;
    const item = data.find(d => d.producto && normText(d.producto).includes(normText(c.nombre)));
    if (item && item.precio_usd) {
      const fobVal = parseFloat(String(item.precio_usd).replace(',', '.'));
      if (isFinite(fobVal) && fobVal > 40) {
        S.liveFobByCult[cultivo] = { fob: fobVal, fecha: item.fecha || payload.fecha || 'hoy' };
        cacheSet('fob_' + cultivo, { precio: fobVal, nombre: c.nombre, fecha: item.fecha || payload.fecha || null });
        const dispVal = Math.round(fobVal * (1 - c.retDef / 100) * 0.96);
        const val = S.precioTipo === 'fob' ? Math.round(fobVal) : dispVal;
        if ($('precio-usd')) $('precio-usd').value = val;
        if ($('precio-futuro') && !+$('precio-futuro').value) $('precio-futuro').value = Math.round(val * 1.08);
        setDot('dot-fob', 'ok');
        sv('val-fob', `${c.nombre}: USD ${fmt(val, 0)} (${S.precioTipo === 'fob' ? 'FOB' : 'FAS'})`);
        updatePrecioSourceBadge({ fuente: 'MAGyP FOB', fecha: item.fecha || payload.fecha || 'hoy' }, S.precioTipo);
        calcLive();
        return true;
      }
    }
    aplicarPrecioGranoFallback(cultivo, 'Sin cotización hoy para ' + c.nombre);
    return true;
  }

  async function fetchPrecioGrano(forceManual) {
    const cultivo = ($('cultivo') && $('cultivo').value) || S.cultivo || 'soja';
    setDot('dot-fob', 'loading');
    sv('val-fob', 'actualizando…');
    try {
      if (await fetchPrecioGranoProxy(cultivo)) return;
      aplicarPrecioGranoFallback(cultivo, 'Sin conexión MAGyP');
    } catch (_) {
      aplicarPrecioGranoFallback(cultivo, 'Sin conexión MAGyP');
    }
  }

  function aplicarTipoCambioCache(motivo) {
    const cache = cacheGet('usd_oficial');
    if (cache && cache.data && cache.data.tc) {
      if ($('tipo-cambio')) $('tipo-cambio').value = cache.data.tc;
      S.usdData = cache.data.tc;
      setDot('dot-usd', 'ok');
      sv('val-usd', '$ ' + fmt(cache.data.tc, 0) + ' guardado');
      if ($('tc-source')) $('tc-source').innerHTML = cosFuenteHtml('cache', 'USD oficial', cacheFecha(cache));
      calcLive();
      return true;
    }
    setDot('dot-usd', 'error');
    sv('val-usd', 'manual');
    if ($('tc-source')) $('tc-source').innerHTML = cosFuenteHtml('manual', 'USD oficial', motivo);
    return false;
  }

  async function fetchTipoCambioProxy() {
    let payload;
    try {
      payload = await fetchMarketJson('usd', 8000);
    } catch (_) {
      return false;
    }
    if (!payload || !payload.ok || !Array.isArray(payload.data)) {
      aplicarTipoCambioCache((payload && payload.error) || 'DolarAPI no disponible');
      return true;
    }
    const d = payload.data.find(x => String(x.casa || '').toLowerCase() === 'oficial') || payload.data[0] || {};
    const tc = d.venta ?? d.compra;
    if (!tc) {
      aplicarTipoCambioCache('Sin valor oficial');
      return true;
    }
    if ($('tipo-cambio')) $('tipo-cambio').value = tc;
    if ($('tc-source')) $('tc-source').innerHTML = cosFuenteHtml('ok', 'USD oficial (DolarAPI)', d.fechaActualizacion ? new Date(d.fechaActualizacion).toLocaleDateString('es-AR') : 'hoy');
    setDot('dot-usd', 'ok');
    sv('val-usd', '$ ' + fmt(tc, 0));
    S.usdData = tc;
    cacheSet('usd_oficial', { tc, fechaActualizacion: d.fechaActualizacion || null });
    calcLive();
    return true;
  }

  async function fetchTipoCambio() {
    setDot('dot-usd', 'loading');
    try {
      if (await fetchTipoCambioProxy()) return;
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 7000);
      const resp = await fetch('https://dolarapi.com/v1/dolares/oficial', { signal: ctrl.signal });
      clearTimeout(tid);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const d = await resp.json();
      const tc = d.venta ?? d.compra;
      if (!tc) throw new Error('sin valor');
      if ($('tipo-cambio')) $('tipo-cambio').value = tc;
      if ($('tc-source')) $('tc-source').innerHTML = cosFuenteHtml('ok', 'USD oficial', d.fechaActualizacion ? new Date(d.fechaActualizacion).toLocaleDateString('es-AR') : 'hoy');
      setDot('dot-usd', 'ok');
      sv('val-usd', '$ ' + fmt(tc, 0));
      S.usdData = tc;
      cacheSet('usd_oficial', { tc, fechaActualizacion: d.fechaActualizacion || null });
      calcLive();
    } catch (_) {
      aplicarTipoCambioCache('Ingresar TC manual');
    }
  }

  function aplicarBadlarCache() {
    const cache = cacheGet('badlar');
    if (cache && cache.data && cache.data.badlar) {
      S.badlarData = cache.data.badlar;
      sv('val-badlar', fmt(cache.data.badlar, 1) + '% TNA');
      setDot('dot-badlar', 'ok');
      return true;
    }
    setDot('dot-badlar', 'error');
    sv('val-badlar', 'sin dato');
    return false;
  }

  function aplicarPlazoFijoCache(motivo) {
    const cache = cacheGet('plazo_fijo');
    if (cache && cache.data && cache.data.pfVal) {
      S.pfData = cache.data.pfVal;
      sv('val-pf', fmt(cache.data.pfVal, 1) + '% TNA');
      setDot('dot-pf', 'ok');
      if ($('tasa-ref')) $('tasa-ref').value = (cache.data.pfVal / 12).toFixed(1);
      if ($('tasa-source')) $('tasa-source').innerHTML = cosFuenteHtml('cache', 'Plazo fijo 30d', cacheFecha(cache));
      return true;
    }
    setDot('dot-pf', 'error');
    sv('val-pf', 'sin dato');
    if ($('tasa-source')) $('tasa-source').innerHTML = cosFuenteHtml('manual', 'Tasa referencia ARS', motivo);
    return false;
  }

  async function fetchTasasBCRA() {
    let payload;
    try {
      payload = await fetchMarketJson('tasas', 11000);
    } catch (_) {
      aplicarBadlarCache();
      aplicarPlazoFijoCache('Sin respuesta BCRA');
      return;
    }
    if (payload && Number.isFinite(Number(payload.badlar))) {
      const badlar = Number(payload.badlar);
      S.badlarData = badlar;
      cacheSet('badlar', { badlar });
      sv('val-badlar', fmt(badlar, 1) + '% TNA');
      setDot('dot-badlar', 'ok');
    } else {
      aplicarBadlarCache();
    }
    if (payload && Number.isFinite(Number(payload.pfVal))) {
      const pfVal = Number(payload.pfVal);
      S.pfData = pfVal;
      cacheSet('plazo_fijo', { pfVal, pfFecha: payload.pfFecha || '' });
      sv('val-pf', fmt(pfVal, 1) + '% TNA');
      setDot('dot-pf', 'ok');
      if ($('tasa-ref')) $('tasa-ref').value = (pfVal / 12).toFixed(1);
      if ($('tasa-source')) $('tasa-source').innerHTML = cosFuenteHtml('ok', 'Plazo fijo 30d (BCRA/datos.gob.ar)', payload.pfFecha || 'vigente');
    } else {
      aplicarPlazoFijoCache('Sin dato vigente');
    }
    calcLive();
  }

  function setDot(id, state) {
    const el = $(id);
    if (el) el.className = 'api-dot ' + state;
  }

  function saveBcraToken() {
    // Mantenido por retrocompatibilidad; las tasas se obtienen automáticamente vía /api/market
    fetchTasasBCRA();
  }

  function usarTasaBCRA() {
    if (S.pfData) {
      if ($('tasa-ref')) $('tasa-ref').value = (S.pfData / 12).toFixed(1);
      if ($('tasa-source')) $('tasa-source').innerHTML = cosFuenteHtml('ok', 'Tasa BCRA plazo fijo', fmt(S.pfData, 1) + '% TNA');
      calcLive();
    } else {
      fetchTasasBCRA();
    }
  }

  // ── REGISTRAR COMO COSECHA REAL & WHATSAPP ──
  function registrarCosechaReal() {
    readState();
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote) {
      if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote activo primero.', 'warn');
      return;
    }
    const c = getCult();
    const { toneladasComerciales } = calcProduccion();
    const netoAcopio = calcNeto(S.precioUSD, 'acopio').neto;
    const netoPuerto = calcNeto(S.precioUSD, 'puerto').neto;
    const mejorNeto = Math.max(netoAcopio, netoPuerto);
    const fechaHoy = new Date().toISOString().slice(0, 10);

    lote.data = lote.data || {};
    lote.data.ultimaCosecha = {
      cultivo: c.nombre,
      rindeQqHa: Math.round(S.rendimiento * 10) / 10,
      rindeTha: Math.round((S.rendimiento / 10) * 100) / 100,
      humedad: S.humedadGrano,
      precioUsdTon: Math.round(S.precioUSD),
      precioTipo: S.precioTipo,
      netoUsdTon: Math.round(mejorNeto * 10) / 10,
      toneladas: Math.round(toneladasComerciales * 10) / 10,
      superficie: S.superficie,
      fecha: fechaHoy,
      fuente: 'Economía de Cosecha'
    };
    lote.data.cosechaAnalisis = {
      fecha: new Date().toLocaleDateString('es-AR'),
      cultivo: c.nombre,
      rindeQqHa: S.rendimiento,
      toneladas: toneladasComerciales,
      precioUSD: S.precioUSD,
      precioTipo: S.precioTipo,
      netoPuerto,
      netoAcopio,
      netoSB: calcNeto(S.precioFuturo || S.precioUSD, S.destinoFuturo).neto - calcAlmacCosto('sb').total,
      decision: 'Registrado como cosecha real'
    };
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'cosecha',
        nota: `Cosecha ${c.nombre}: ${fmt(S.rendimiento, 1)} qq/ha (${fmt(toneladasComerciales, 1)} t comerciales · hum. ${S.humedadGrano}%). Precio ${S.precioTipo === 'fob' ? 'FOB' : 'Disp.'} USD ${fmt(S.precioUSD, 0)}/t → Neto USD ${fmt(mejorNeto, 1)}/t.`
      });
    }
    if (typeof window.amToast === 'function') {
      window.amToast(`🏁 Cosecha real de ${c.nombre} (${fmt(S.rendimiento, 1)} qq/ha) guardada en ${lote.nombre} y Bitácora.`, 'ok');
    }
  }

  function compartirWA() {
    readState();
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const c = getCult();
    const { toneladasComerciales, toneladasBrutas } = calcProduccion();
    const netoAc = calcNeto(S.precioUSD, 'acopio').neto;
    const netoPu = calcNeto(S.precioUSD, 'puerto').neto;
    const bepSB = calcBreakEvenPrecio('sb', S.destinoFuturo, S.mesesAlmacenar);
    const camiones = Math.ceil(toneladasBrutas / 30);
    const txt = [
      `🌾 *AgroMotor — Economía de Cosecha*`,
      `📍 Lote: *${(lote && lote.nombre) || 'Lote'}* · ${c.nombre} (${fmt(S.superficie, 1)} ha)`,
      `📊 Rinde: ${fmt(S.rendimiento, 1)} qq/ha · ${fmt(toneladasComerciales, 1)} t secas (${camiones} camiones)`,
      `💰 Precio ${S.precioTipo === 'fob' ? 'FOB' : 'Disponible'}: USD ${fmt(S.precioUSD, 0)}/t (TC $${fmt(S.tipoCambio, 0)})`,
      `✅ Neto hoy Acopio: *USD ${fmt(netoAc, 1)}/t* | Puerto: *USD ${fmt(netoPu, 1)}/t*`,
      `📦 Silo bolsa ${S.mesesAlmacenar}m: Break-even *USD ${fmt(bepSB, 1)}/t* (c/carry ${fmt(S.tasaUsdAnual, 1)}% USD)`
    ].join('\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  }

  // ── IA ANÁLISIS ──
  async function runIA() {
    readState();
    const iaBody = $('ia-body');
    if (!iaBody) return;
    iaBody.innerHTML = '<div class="ia-loading"><div class="ia-spinner"></div> Generando análisis comercial…</div>';

    const c = getCult();
    const { toneladasComerciales } = calcProduccion();
    const netoHoyPuerto = calcNeto(S.precioUSD, 'puerto').neto;
    const netoHoyAcopio = calcNeto(S.precioUSD, 'acopio').neto;
    const costoSB = calcAlmacCosto('sb').total;
    const costoSC = calcAlmacCosto('sc').total;
    const costoAC = calcAlmacCosto('ac').total;

    const prompt = `Sos un asesor agrícola experto en comercialización de granos en Argentina.

Situación del lote:
- Cultivo: ${c.nombre}
- Producción: ${fmt(toneladasComerciales, 1)} toneladas (${S.superficie} ha × ${S.rendimiento} qq/ha)
- Precio ${S.precioTipo === 'fob' ? 'FOB Puertos' : 'Disponible / Pizarra Rosario'}: USD ${fmt(S.precioUSD, 0)}/ton
- Retenciones aplicadas: ${S.retenciones}% (${S.precioTipo === 'disponible' ? 'ya descontadas en precio disponible' : 'sobre FOB'})
- Tipo de cambio oficial: $${fmt(S.tipoCambio, 0)}/USD
- Humedad grano: ${S.humedadGrano}% (base ${c.humedadBase}%)

Resultado neto en tranquera hoy:
- Vender HOY a Acopio: USD ${fmt(netoHoyAcopio, 1)}/ton
- Vender HOY a Puerto: USD ${fmt(netoHoyPuerto, 1)}/ton
- Expectativa de precio en ${S.mesesAlmacenar} meses: USD ${fmt(S.precioFuturo || S.precioUSD, 0)}/ton
- Costo de almacenaje + carry financiero USD (${S.tasaUsdAnual}% TNA): Silo bolsa USD ${fmt(costoSB, 1)}/t · Silo chapa USD ${fmt(costoSC, 1)}/t · Acopio USD ${fmt(costoAC, 1)}/t
- Plazo Fijo BCRA: ${fmt(S.pfData || S.tasaRef * 12, 1)}% TNA

Elaborá un análisis conciso (3-4 párrafos, español rioplatense, directo y sin markdown) que evalúe: conveniencia de vender hoy vs embolsar, riesgo precio/tipo de cambio/calidad y recomendación concreta.`;

    try {
      const { data: { session } } = await AM_SB.auth.getSession();
      if (!session) {
        iaBody.innerHTML = '<span style="color:#F29D72">Necesitás iniciar sesión para usar el análisis IA.</span>';
        return;
      }
      const response = await fetch(AM_CONFIG.claudeProxy, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-5',
          max_tokens: 900,
          messages: [{ role: 'user', content: prompt }]
        })
      });
      const data = await response.json();
      const texto = data.content?.map(b => b.text || '').join('') || 'Sin respuesta';
      iaBody.innerHTML = texto.split('\n').filter(l => l.trim()).map(l => `<p style="margin-bottom:.7rem">${l}</p>`).join('');
    } catch (_) {
      iaBody.innerHTML = '<span style="color:#F29D72">Error al consultar el motor IA. Verificá la conexión.</span>';
    }
  }

  // ── EXPORT PDF (AgroMotor) ──
  function exportPDF() {
    if (!window.jspdf) { alert('jsPDF no disponible'); return; }
    readState();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const c = getCult();
    const { toneladasComerciales, toneladasBrutas } = calcProduccion();
    const netoHoyPuerto = calcNeto(S.precioUSD, 'puerto').neto;
    const netoHoyAcopio = calcNeto(S.precioUSD, 'acopio').neto;
    const bepSB = calcBreakEvenPrecio('sb', S.destinoFuturo, S.mesesAlmacenar);

    let y = 18;
    doc.setFillColor(12, 26, 17);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setTextColor(232, 184, 75);
    doc.setFontSize(16); doc.setFont('helvetica', 'bold');
    doc.text('AgroMotor — Informe de Economía de Cosecha', 14, 13);
    doc.setFontSize(9); doc.setFont('helvetica', 'normal');
    doc.setTextColor(220, 206, 175);
    doc.text(`Lote: ${(lote && lote.nombre) || 'Activo'} · Generado: ${new Date().toLocaleDateString('es-AR')}`, 14, 21);
    y = 38;

    doc.setTextColor(24, 24, 24);
    doc.setFontSize(12); doc.setFont('helvetica', 'bold');
    doc.text('Datos del Lote y Logística', 14, y); y += 7;

    doc.setFontSize(10); doc.setFont('helvetica', 'normal');
    [
      [`Cultivo: ${c.nombre}`, `Superficie: ${fmt(S.superficie, 1)} ha`],
      [`Rendimiento: ${fmt(S.rendimiento, 1)} qq/ha`, `Producción comercial: ${fmt(toneladasComerciales, 1)} t (${Math.ceil(toneladasBrutas / 30)} camiones)`],
      [`Precio ${S.precioTipo === 'fob' ? 'FOB' : 'Disponible'}: USD ${fmt(S.precioUSD, 0)}/t`, `Tipo de cambio: $${fmt(S.tipoCambio, 0)}/USD`],
      [`Humedad grano: ${S.humedadGrano}% (base ${c.humedadBase}%)`, `Retenciones aplicadas: ${S.retenciones}%`]
    ].forEach(([a, b]) => {
      doc.text(a, 14, y); doc.text(b, 108, y); y += 6;
    });

    y += 4;
    doc.setFontSize(12); doc.setFont('helvetica', 'bold');
    doc.text('Resultados Comerciales y Almacenamiento', 14, y); y += 7;

    doc.setFontSize(10); doc.setFont('helvetica', 'normal');
    [
      ['Vender hoy → Acopio', `USD ${fmt(netoHoyAcopio, 1)}/t`, `ARS ${fmt(netoHoyAcopio * S.tipoCambio, 0)}/t`],
      ['Vender hoy → Puerto', `USD ${fmt(netoHoyPuerto, 1)}/t`, `ARS ${fmt(netoHoyPuerto * S.tipoCambio, 0)}/t`],
      [`Silo bolsa (${S.mesesAlmacenar} m.)`, `Costo + carry: USD ${fmt(calcAlmacCosto('sb').total, 1)}/t`, `Break-even: USD ${fmt(bepSB, 1)}/t`],
      [`Acopio local (${S.mesesAlmacenar} m.)`, `Costo + carry: USD ${fmt(calcAlmacCosto('ac').total, 1)}/t`, '']
    ].forEach(([a, b, col3]) => {
      doc.text(a, 14, y); doc.text(b, 76, y); if (col3) doc.text(col3, 142, y); y += 6;
    });

    y += 4;
    const iaText = $('ia-body')?.textContent || '';
    if (iaText && iaText.length > 30 && !iaText.includes('Presioná')) {
      doc.setFontSize(12); doc.setFont('helvetica', 'bold');
      doc.text('Análisis Comercial IA', 14, y); y += 7;
      doc.setFontSize(9); doc.setFont('helvetica', 'normal');
      const lines = doc.splitTextToSize(iaText.substring(0, 1600), 182);
      lines.forEach(l => { if (y > 270) { doc.addPage(); y = 20; } doc.text(l, 14, y); y += 5; });
    }

    doc.setFillColor(12, 26, 17);
    doc.rect(0, 282, 210, 15, 'F');
    doc.setTextColor(200, 162, 85); doc.setFontSize(7.5);
    doc.text('AgroMotor · Economía de Cosecha · Datos: MAGyP, DolarAPI, BCRA', 14, 290);

    doc.save(`AgroMotor_Cosecha_${c.nombre}_${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}.pdf`);
  }

  // ════════════════════════════════════════════════════════
  // PANEL 5 — ESCENARIOS DE PRECIO Y DEVALUACIÓN
  // ════════════════════════════════════════════════════════
  function buildEscenarioMesesPills() {
    const wrap = $('esc-meses-wrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    [1, 2, 3, 4, 6, 8, 12].forEach(m => {
      const el = document.createElement('div');
      el.className = 'month-pill' + ([2, 4, 6].includes(m) ? ' sel' : '');
      el.dataset.m = m;
      el.textContent = m + (m === 1 ? ' mes' : ' m.');
      el.onclick = () => { el.classList.toggle('sel'); buildEscenarios(); };
      wrap.appendChild(el);
    });
  }

  function buildEscenarios() {
    readState();
    const wrap = $('esc-table-wrap');
    if (!wrap) return;
    if (!S.precioUSD || !S.tipoCambio) {
      wrap.innerHTML = `<div class="warn-box"><div>⚠️</div><div>Completá precio y tipo de cambio en el Panel 1 primero.</div></div>`;
      return;
    }

    const rangoMin = +($('esc-rango-min')?.value || -20);
    const rangoMax = +($('esc-rango-max')?.value || 30);
    const paso = Math.max(2, +($('esc-pasos')?.value || 10));
    const destino = $('esc-destino')?.value || 'sb';
    const destVenta = S.destinoFuturo;

    const varPcts = [];
    for (let v = rangoMin; v <= rangoMax; v += paso) varPcts.push(Math.round(v));
    if (!varPcts.includes(0)) varPcts.push(0);
    varPcts.sort((a, b) => a - b);

    const mesesSel = [...document.querySelectorAll('#esc-meses-wrap .month-pill.sel')]
      .map(el => +el.dataset.m).sort((a, b) => a - b);
    if (!mesesSel.length) {
      wrap.innerHTML = `<div class="warn-box"><div>ℹ️</div><div>Seleccioná al menos un mes para generar la matriz.</div></div>`;
      return;
    }

    const p = S.precioUSD;
    const hoyObj = calcNeto(p, destVenta);
    const netoHoy = hoyObj.neto;
    const cosFijaHoy = hoyObj.costCosecha;

    const calcNetoEsc = (precioCol, meses, opt) => {
      if (opt === 'hoy-puerto') return calcNeto(precioCol, 'puerto').neto;
      const alm = calcAlmacCosto(opt, meses, netoHoy);
      return calcNeto(precioCol, destVenta, cosFijaHoy).neto - alm.total;
    };

    let html = `<div class="esc-wrap"><table class="esc-tbl"><thead><tr><th class="col-mes">Período</th>`;
    varPcts.forEach(v => {
      const precioCol = p * (1 + v / 100);
      html += `<th class="col-precio ${v === 0 ? 'is-hoy-hdr' : ''}">${v === 0 ? 'Hoy<br>' : v > 0 ? '+' : ''}${v}%<br><span style="font-weight:400;font-size:.62rem">USD ${fmt(precioCol, 0)}</span></th>`;
    });
    html += `</tr></thead><tbody>`;

    html += `<tr class="esc-ref-row"><td class="td-mes">⚡ Vender HOY (${destVenta === 'puerto' ? 'Puerto' : 'Acopio'})</td>`;
    varPcts.forEach(v => {
      const precioCol = p * (1 + v / 100);
      const neto = calcNeto(precioCol, destVenta).neto;
      html += `<td class="${v === 0 ? 'esc-cell-hoy' : ''}">USD ${fmt(neto, 1)}<br><span style="font-size:.64rem;opacity:.75">${fmtCompactARS(neto * S.tipoCambio)}</span></td>`;
    });
    html += '</tr>';

    mesesSel.forEach(m => {
      html += `<tr><td class="td-mes">📦 ${m} ${m === 1 ? 'mes' : 'meses'}</td>`;
      varPcts.forEach(v => {
        const precioCol = p * (1 + v / 100);
        const netoAlmac = calcNetoEsc(precioCol, m, destino);
        const diff = netoAlmac - netoHoy;
        const umbral = Math.abs(netoHoy) * 0.03;
        let cls = diff > umbral ? 'esc-cell-win' : diff >= -umbral ? 'esc-cell-mid' : 'esc-cell-lose';
        if (v === 0) cls = 'esc-cell-hoy';
        html += `<td class="${cls}">USD ${fmt(netoAlmac, 1)}<br><span style="font-size:.64rem;opacity:.85">${diff >= 0 ? '+' : ''}${fmt(diff, 1)}</span></td>`;
      });
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    const destNombre = { sb: 'Silo bolsa', sc: 'Silo chapa', ac: 'Acopio local', 'hoy-puerto': 'Venta hoy a Puerto' }[destino] || destino;
    wrap.innerHTML =
      `<div class="cos-esc-sub">Base: <strong>USD ${fmt(p, 0)}/t</strong> · Alternativa: <strong>${destNombre}</strong> (con carry USD ${fmt(S.tasaUsdAnual, 1)}% TNA) · Diferencial en USD/t vs venta hoy.</div>` + html;

    buildDevalTable();
  }

  function buildDevalTable() {
    const devalMensual = +($('deval-mensual')?.value || 2) / 100;
    const devalMeses = +($('deval-meses')?.value || 4);
    const wrap = $('deval-table-wrap');
    if (!wrap || !S.precioUSD || !S.tipoCambio) return;

    const p = S.precioUSD;
    const tc = S.tipoCambio;
    const mesesRow = [1, 2, 3, 4, 6, 8, 12].filter(m => m <= devalMeses + 2).slice(0, 6);
    const dest = S.destinoFuturo;
    const hoyObj = calcNeto(p, dest);
    const netoHoyUSD = hoyObj.neto;
    const cosFijaHoy = hoyObj.costCosecha;

    let html = `<div class="esc-wrap"><table class="esc-tbl"><thead><tr><th class="col-mes">Mes</th><th class="col-precio">TC est.</th><th class="col-precio">Hoy (ARS/t)</th>`;
    [-10, -5, 0, 5, 10, 15].forEach(v => {
      html += `<th class="col-precio ${v === 0 ? 'is-hoy-hdr' : ''}">${v === 0 ? 'Precio hoy' : (v > 0 ? '+' : '') + v + '%'}</th>`;
    });
    html += '</tr></thead><tbody>';

    mesesRow.forEach(m => {
      const tcFuturo = tc * Math.pow(1 + devalMensual, m);
      const netoHoyARS = netoHoyUSD * tc;
      html += `<tr><td class="td-mes">${m} ${m === 1 ? 'mes' : 'meses'}</td>`;
      html += `<td class="cos-mono" style="font-weight:600">$${fmt(tcFuturo, 0)}</td>`;
      html += `<td class="cos-mono" style="opacity:.68">$${fmt(netoHoyARS, 0)}</td>`;
      [-10, -5, 0, 5, 10, 15].forEach(v => {
        const precioFut = p * (1 + v / 100);
        const alm = calcAlmacCosto('sb', m, netoHoyUSD);
        const netoFutUSD = calcNeto(precioFut, dest, cosFijaHoy).neto - alm.fisico;
        const netoFutARS = netoFutUSD * tcFuturo;
        const diff = netoFutARS - netoHoyARS;
        const cls = diff > netoHoyARS * 0.03 ? 'esc-cell-win' : diff < -netoHoyARS * 0.03 ? 'esc-cell-lose' : 'esc-cell-mid';
        html += `<td class="${v === 0 ? 'esc-cell-hoy' : cls}">$${fmt(netoFutARS, 0)}<br><span style="font-size:.62rem;opacity:.82">${diff >= 0 ? '+' : ''}$${fmt(diff, 0)}</span></td>`;
      });
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    wrap.innerHTML = html;
  }

  // ════════════════════════════════════════════════════════
  // PANEL 6 — HISTORIAL DE LOTES
  // ════════════════════════════════════════════════════════
  function cargarHistorial() {
    try { return JSON.parse(localStorage.getItem('cosecha_historial') || '[]'); }
    catch (_) { return []; }
  }
  function guardarHistorialLS(arr) {
    try { localStorage.setItem('cosecha_historial', JSON.stringify(arr)); } catch (_) {}
  }

  function guardarLote() {
    readState();
    if (!S.precioUSD || !S.tipoCambio) {
      alert('Completá precio y tipo de cambio antes de guardar.');
      return;
    }
    const loteActivo = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const defName = (loteActivo && loteActivo.nombre) ? `${loteActivo.nombre} — ${getCult().nombre}` : '';
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-box">
        <div class="modal-title">💾 Guardar análisis en historial</div>
        <div class="modal-sub">Identificá este lote o escenario en el historial de campaña.</div>
        <div class="fg">
          <label class="fl">Nombre del lote / análisis</label>
          <input type="text" id="modal-nombre" value="${defName.replace(/"/g, '&quot;')}" placeholder="Ej: El Coco — Maíz 26/27" style="font-size:.95rem" autofocus>
        </div>
        <div class="modal-btns">
          <button type="button" class="btn btn-s" onclick="this.closest('.modal-overlay').remove()">Cancelar</button>
          <button type="button" class="btn btn-gold" onclick="confirmarGuardarLote(this)">💾 Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    setTimeout(() => { const inp = overlay.querySelector('#modal-nombre'); if (inp) { inp.focus(); inp.select(); } }, 80);
    overlay.querySelector('#modal-nombre').addEventListener('keydown', e => {
      if (e.key === 'Enter') overlay.querySelector('.btn-gold').click();
    });
  }

  function confirmarGuardarLote(btn) {
    const nombre = document.querySelector('#modal-nombre')?.value.trim() || 'Lote sin nombre';
    if (btn && btn.closest('.modal-overlay')) btn.closest('.modal-overlay').remove();

    readState();
    const { toneladasComerciales } = calcProduccion();
    const netoHoyPuerto = calcNeto(S.precioUSD, 'puerto').neto;
    const netoHoyAcopio = calcNeto(S.precioUSD, 'acopio').neto;
    const pf = S.precioFuturo || S.precioUSD;
    const costoSB = calcAlmacCosto('sb').total;
    const netoSB = calcNeto(pf, S.destinoFuturo).neto - costoSB;
    const mejor = Math.max(netoHoyPuerto, netoHoyAcopio, netoSB);
    let decision = 'amarillo', decisionLabel = 'Sin calcular';
    if (mejor === netoHoyPuerto) { decision = 'rojo'; decisionLabel = 'Vender hoy → Puerto'; }
    else if (mejor === netoHoyAcopio) { decision = 'rojo'; decisionLabel = 'Vender hoy → Acopio'; }
    else { decision = 'verde'; decisionLabel = `Almacenar ${S._meses || 3} meses`; }

    const lote = {
      id: Date.now(),
      nombre,
      fecha: new Date().toLocaleDateString('es-AR'),
      cultivo: S.cultivo,
      cultivoNombre: getCult().nombre,
      superficie: S.superficie,
      rendimiento: S.rendimiento,
      toneladas: toneladasComerciales,
      precioUSD: S.precioUSD,
      precioTipo: S.precioTipo,
      tipoCambio: S.tipoCambio,
      netoHoyPuerto,
      netoHoyAcopio,
      costoSB,
      netoSB,
      meses: S._meses || 3,
      decision,
      decisionLabel
    };

    const historial = cargarHistorial();
    historial.unshift(lote);
    guardarHistorialLS(historial);
    try {
      const ltCos = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      if (ltCos) {
        ltCos.data = ltCos.data || {};
        ltCos.data.cosechaAnalisis = {
          fecha: lote.fecha,
          cultivo: lote.cultivoNombre,
          rindeQqHa: lote.rendimiento,
          toneladas: lote.toneladas,
          precioUSD: lote.precioUSD,
          netoPuerto: lote.netoHoyPuerto,
          netoAcopio: lote.netoHoyAcopio,
          netoSB: lote.netoSB,
          decision: lote.decisionLabel
        };
        if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      }
    } catch (_) {}
    renderHistorial();
    showTab('historial');
  }

  function renderHistorial() {
    const historial = cargarHistorial();
    const container = $('historial-container');
    const resumenCard = $('resumen-campaña-card');
    if (!container) return;

    if (!historial.length) {
      container.innerHTML = `<div class="ph-state" style="padding:3rem 1rem"><span class="ph-icon">📋</span><p>Todavía no guardaste ningún análisis.<br>Completá una simulación y presioná <strong>"💾 Guardar en Historial"</strong> en el panel Decisión.</p></div>`;
      if (resumenCard) resumenCard.style.display = 'none';
      return;
    }

    let html = '';
    historial.forEach(l => {
      const emoji = (CULTIVOS[l.cultivo] && CULTIVOS[l.cultivo].emoji) || '🌾';
      html += `
        <div class="hist-lote">
          <button type="button" class="hist-delete" onclick="eliminarLote(${l.id})" title="Eliminar">✕</button>
          <div class="hist-lote-header">
            <div>
              <div class="hist-lote-nombre">${l.nombre}</div>
              <div class="hist-lote-fecha">${l.fecha}</div>
            </div>
            <div class="hist-decision-badge hist-${l.decision}">${l.decisionLabel}</div>
          </div>
          <div class="hist-lote-chips">
            <span class="chip chip-gold">${emoji} ${l.cultivoNombre}</span>
            <span class="chip chip-blue">${fmt(l.superficie, 1)} ha</span>
            <span class="chip chip-ok">${fmt(l.rendimiento, 1)} qq/ha</span>
          </div>
          <div class="hist-lote-datos">
            <div class="hist-dato"><div class="hist-dato-l">Toneladas</div><div class="hist-dato-v">${fmt(l.toneladas, 1)} t</div></div>
            <div class="hist-dato"><div class="hist-dato-l">Precio ${l.precioTipo === 'fob' ? 'FOB' : 'Disp.'}</div><div class="hist-dato-v">USD ${fmt(l.precioUSD, 0)}</div></div>
            <div class="hist-dato"><div class="hist-dato-l">Neto → Acopio</div><div class="hist-dato-v">USD ${fmt(l.netoHoyAcopio, 1)}</div></div>
            <div class="hist-dato"><div class="hist-dato-l">Neto → Puerto</div><div class="hist-dato-v">USD ${fmt(l.netoHoyPuerto, 1)}</div></div>
            <div class="hist-dato"><div class="hist-dato-l">Neto s/bolsa</div><div class="hist-dato-v">USD ${fmt(l.netoSB, 1)}</div></div>
            <div class="hist-dato"><div class="hist-dato-l">TC Oficial</div><div class="hist-dato-v">$${fmt(l.tipoCambio, 0)}</div></div>
          </div>
        </div>`;
    });
    container.innerHTML = html;

    if (resumenCard && $('kpi-campaña')) {
      resumenCard.style.display = 'block';
      const totTon = historial.reduce((s, l) => s + (l.toneladas || 0), 0);
      const totHa = historial.reduce((s, l) => s + (l.superficie || 0), 0);
      const totUSD = historial.reduce((s, l) => s + (Math.max(l.netoHoyAcopio || 0, l.netoHoyPuerto || 0)) * (l.toneladas || 0), 0);
      const promNeto = totTon > 0 ? totUSD / totTon : 0;
      const nVerdes = historial.filter(l => l.decision === 'verde').length;
      $('kpi-campaña').innerHTML = `
        <div class="kc gold-card"><div class="kl">Análisis</div><div class="kv">${historial.length}</div><div class="ku">registros</div></div>
        <div class="kc gold-card"><div class="kl">Superficie</div><div class="kv">${fmt(totHa, 1)}</div><div class="ku">hectáreas</div></div>
        <div class="kc gold-card"><div class="kl">Producción</div><div class="kv">${fmt(totTon, 0)}</div><div class="ku">toneladas</div></div>
        <div class="kc ok-card"><div class="kl">Neto total</div><div class="kv">USD ${fmt(totUSD / 1000, 1)}K</div><div class="ku">estimado</div></div>
        <div class="kc ok-card"><div class="kl">Neto prom.</div><div class="kv">USD ${fmt(promNeto, 1)}</div><div class="ku">por tonelada</div></div>
        <div class="kc ${nVerdes > 0 ? 'ok-card' : 'warn-card'}"><div class="kl">Conviene guardar</div><div class="kv">${nVerdes}</div><div class="ku">de ${historial.length}</div></div>`;
    }
  }

  function eliminarLote(id) {
    if (!confirm('¿Eliminar este registro del historial?')) return;
    guardarHistorialLS(cargarHistorial().filter(l => l.id !== id));
    renderHistorial();
  }

  function limpiarHistorial() {
    if (!confirm('¿Borrar todo el historial de cosecha? Esta acción no se puede deshacer.')) return;
    localStorage.removeItem('cosecha_historial');
    renderHistorial();
  }

  function exportHistorialCSV() {
    const historial = cargarHistorial();
    if (!historial.length) { alert('No hay registros guardados.'); return; }
    const cols = ['Nombre', 'Fecha', 'Cultivo', 'Superficie (ha)', 'Rendimiento (qq/ha)', 'Toneladas', 'Precio USD', 'TC Oficial', 'Neto Puerto (USD/ton)', 'Neto Acopio (USD/ton)', 'Neto Silo Bolsa (USD/ton)', 'Decisión'];
    const rows = historial.map(l => [
      l.nombre, l.fecha, l.cultivoNombre, l.superficie, l.rendimiento,
      fmt(l.toneladas, 1), l.precioUSD, l.tipoCambio,
      fmt(l.netoHoyPuerto, 1), fmt(l.netoHoyAcopio, 1), fmt(l.netoSB, 1), l.decisionLabel
    ].join(';'));
    const csv = '\uFEFF' + [cols.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'AgroMotor_Cosecha_Historial.csv';
    a.click(); URL.revokeObjectURL(url);
  }

  // ── HERENCIA INTELIGENTE DEL LOTE (SIN CONTAMINACIÓN CRUZADA) ──
  function heredarContextoLote() {
    try {
      const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      if (!lote) return;
      const d = lote.data || {};
      const uc = d.ultimaCosecha || null;
      const ctx = typeof window.amGetContextoCampania === 'function' ? window.amGetContextoCampania(lote) : null;
      const cultRaw = (ctx && ctx.cultivo) || d.cultivo || (uc && uc.cultivo) || '';
      const cultKey = normCultKey(cultRaw) || 'soja';

      // Verificar si ultimaCosecha corresponde AL MISMO cultivo activo (evita heredar Soja 42 qq/ha en Maíz)
      const ucKey = uc ? normCultKey(uc.cultivo) : null;
      const ucMismoCultivo = !!(uc && ucKey && ucKey === cultKey);

      const cambioCult = !!(($('cultivo') && $('cultivo').value !== cultKey) || window._cosLastLoteId !== lote.id);
      window._cosLastLoteId = lote.id;

      if ($('cultivo')) $('cultivo').value = cultKey;
      S.cultivo = cultKey;
      const c = CULTIVOS[cultKey] || CULTIVOS.soja;

      // Humedad base del cultivo activo (o humedad de ultimaCosecha si coincide)
      const humInicial = (ucMismoCultivo && isFinite(Number(uc.humedad)) && Number(uc.humedad) > 5)
        ? Number(uc.humedad)
        : c.humedadBase;
      if ($('humedad-grano')) {
        $('humedad-grano').value = humInicial;
        sv('sv-humedad', humInicial + '%');
      }
      S.humedadGrano = humInicial;

      // Superficie real del lote
      const sup = parseFloat(d.superficie || d.ha || d.supEc || 0);
      if (sup > 0 && $('superficie')) {
        $('superficie').value = Math.round(sup * 10) / 10;
        S.superficie = sup;
      }

      // Rendimiento: solo usar ultimaCosecha si es del mismo cultivo; si no, Planificación / Proyección
      let rendQq = 0;
      let rindeFuente = '';
      if (ucMismoCultivo) {
        const rUc = parseFloat(uc.rindeQqHa) || (parseFloat(uc.rindeTha) * 10) || 0;
        if (rUc > 0) { rendQq = rUc; rindeFuente = 'Cosecha real registrada (' + c.nombre + ')'; }
      }
      if (!rendQq) {
        const plan = d.planificacionSiembra || {};
        const planG = (cultKey === 'trigo' || cultKey === 'cebada') ? plan.invierno : plan.verano;
        const rPlan = (planG && normCultKey(planG.cultivo) === cultKey && parseFloat(planG.rendimientoObjetivo || 0)) || 0;
        const rCtx = parseFloat((ctx && ctx.rendimientoObjetivo) || 0);
        const rObj = parseFloat(d.rendimientoObjetivo || 0);
        const rProj = d.rendimientoProyectado && parseFloat(d.rendimientoProyectado.p50 || d.rendimientoProyectado.qq || d.rendimientoProyectado.rendProyectado || 0);
        const raw = rPlan || rCtx || rObj || rProj || c.rindeDef;
        rendQq = raw < 20 ? raw * 10 : raw;
        rindeFuente = (rPlan || rCtx || rObj) ? 'Objetivo de Planificación' : rProj ? 'Proyección hídrica del lote' : 'Referencia ' + c.nombre;
      }
      if (rendQq > 0 && $('rendimiento')) {
        $('rendimiento').value = Math.round(rendQq * 10) / 10;
        S.rendimiento = rendQq;
      }
      if ($('cos-rinde-source')) {
        $('cos-rinde-source').textContent = 'Fuente: ' + rindeFuente;
      }

      // Precio: solo heredar ultimaCosecha si coincide cultivo; si no, amGetPrecioGranoSync del cultivo activo
      if (cambioCult || !+$('precio-usd')?.value) {
        const pUc = (ucMismoCultivo && Number(uc.precioUsdTon) > 50) ? Number(uc.precioUsdTon) : 0;
        const ref = getRefPreciosCultivo(cultKey);
        const pAuto = pUc || (S.precioTipo === 'fob' ? ref.fob : ref.disponible);
        if (pAuto > 0 && $('precio-usd')) {
          $('precio-usd').value = Math.round(pAuto);
          S.precioUSD = Math.round(pAuto);
        }
        if ($('precio-futuro') && pAuto > 0) {
          $('precio-futuro').value = Math.round(pAuto * 1.08);
          S.precioFuturo = Math.round(pAuto * 1.08);
        }
        updatePrecioSourceBadge(ref, S.precioTipo);
        if (window._cosInitDone && typeof fetchPrecioGrano === 'function') {
          Promise.resolve(fetchPrecioGrano()).catch(function () {});
        }
      }

      // Fletes desde Presupuesto/Economía si están guardados
      if (d.economiaPlan) {
        if (Number(d.economiaPlan.kmCorto) >= 0 && $('dist-acopio')) {
          $('dist-acopio').value = d.economiaPlan.kmCorto;
          sv('sv-dacopio', d.economiaPlan.kmCorto + ' km');
        }
        if (Number(d.economiaPlan.kmLargo) > 0 && $('dist-puerto')) {
          $('dist-puerto').value = d.economiaPlan.kmLargo;
          sv('sv-dpuerto', d.economiaPlan.kmLargo + ' km');
        }
      }

      // Contexto visible en cabecera
      const ctxEl = $('cos-lote-context');
      if (ctxEl) {
        const pills = [
          `<span class="cos-ctx-pill is-gold">📍 ${lote.nombre || 'Lote'}</span>`,
          `<span class="cos-ctx-pill is-green">${c.emoji} ${c.nombre}</span>`,
          `<span class="cos-ctx-pill">${fmt(S.superficie, 1)} ha</span>`,
          `<span class="cos-ctx-pill">${fmt(S.rendimiento, 1)} qq/ha · ${rindeFuente}</span>`
        ];
        ctxEl.innerHTML = pills.join('');
      }

      updatePrecioTipoUI();
      calcSecado();
    } catch (_) {}
  }

  function init() {
    const hoy = new Date();
    if ($('badge-date')) $('badge-date').textContent = '📅 ' + hoy.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    buildMonthPills();
    buildEscenarioMesesPills();
    heredarContextoLote();
    calcSecado();
    calcLive();
    loadAllAPIs();
    renderHistorial();
    setTimeout(calcLive, 900);
  }

  // ── PÉRDIDAS DE COSECHA (INTA PRECOP — Tab 7 en Monitoreo/Cosecha) ──
  const COS_PRECOP_REF = {
    Soja:    { granosPor10Kg: 6.2,  tol: 80,  precioDef: 295 },
    Maiz:    { granosPor10Kg: 3.3,  tol: 120, precioDef: 195 },
    Trigo:   { granosPor10Kg: 28.0, tol: 70,  precioDef: 210 },
    Cebada:  { granosPor10Kg: 23.0, tol: 70,  precioDef: 205 },
    Girasol: { granosPor10Kg: 16.0, tol: 50,  precioDef: 345 },
    Sorgo:   { granosPor10Kg: 36.0, tol: 80,  precioDef: 170 }
  };
  let _cosUltimoPrecop = null;

  function cosSyncPrecop() {
    readState();
    const cultMap = { soja: 'Soja', maiz: 'Maiz', trigo: 'Trigo', cebada: 'Cebada', girasol: 'Girasol', sorgo: 'Sorgo' };
    const ck = cultMap[String(S.cultivo || '').toLowerCase()] || 'Soja';
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const haReal = S.superficie || parseFloat((lote && lote.data && (lote.data.superficie || lote.data.ha)) || 0);
    if ($('mpre-cult')) $('mpre-cult').value = ck;
    if ($('mpre-precio') && S.precioUSD > 0) $('mpre-precio').value = Math.round(S.precioUSD);
    if ($('mpre-ha') && haReal > 0) $('mpre-ha').value = haReal;
    return cosCalcPerdidas();
  }

  function cosCalcPerdidas() {
    const cult = ($('mpre-cult') && $('mpre-cult').value) || 'Soja';
    const ref = COS_PRECOP_REF[cult] || COS_PRECOP_REF.Soja;
    const precioRaw = parseFloat(($('mpre-precio') || {}).value);
    const precio = (isFinite(precioRaw) && precioRaw > 0) ? precioRaw : ref.precioDef;
    const preG  = Math.max(0, parseFloat(($('mpre-pre') || {}).value) || 0);
    const cabG  = Math.max(0, parseFloat(($('mpre-cab') || {}).value) || 0);
    const colaG = Math.max(0, parseFloat(($('mpre-cola') || {}).value) || 0);
    const ha    = Math.max(1, parseFloat(($('mpre-ha') || {}).value) || 50);

    const kgPre  = Math.round((preG / ref.granosPor10Kg) * 10);
    const kgCab  = Math.round((cabG / ref.granosPor10Kg) * 10);
    const kgCola = Math.round((colaG / ref.granosPor10Kg) * 10);
    const kgMaq  = kgCab + kgCola;
    const kgTot  = kgPre + kgMaq;
    const usdHa  = Math.round((kgMaq / 1000) * precio * 10) / 10;
    const usdLote = Math.round(usdHa * ha);

    const sobreTol = kgMaq > ref.tol;
    let causaCabezal = 'revisar altura de corte, velocidad de molinete (15–20% > avance), estado de cuchillas/punteras y velocidad de avance.';
    if (cult === 'Maiz') {
      causaCabezal = 'en <strong>cabezal maicero</strong> revisar apertura de placas espigadoras, velocidad de cadenas/rolos arrancadores, altura de puntones y no exceder 7–8 km/h.';
    } else if (cult === 'Girasol') {
      causaCabezal = 'en <strong>cabezal girasolero</strong> revisar altura de bandejas, velocidad del molinete destroncador y avance suave para evitar desgrane.';
    }
    const causa = kgCab >= kgCola
      ? 'Mayor pérdida en <strong>Cabezal (' + kgCab + ' kg/ha)</strong>: ' + causaCabezal
      : 'Mayor pérdida en <strong>Cola / Trilla (' + kgCola + ' kg/ha)</strong>: revisar apertura de cóncavo, RPM de rotor/cilindro, viento de limpieza y apertura de zarandas.';

    _cosUltimoPrecop = { cult, kgPre, kgCab, kgCola, kgMaq, kgTot, tol: ref.tol, usdHa, usdLote, ha };

    const box = $('mpre-res');
    if (box) {
      box.innerHTML =
        '<div class="maq-cal-grid">' +
          '<div class="maq-cal-kpi"><div class="kl">Pérdida Máquina</div><div class="kv" style="color:' + (sobreTol ? '#F69C7B' : '#7BE0A0') + '">' + kgMaq + ' kg/ha</div><div class="ku">Tol. INTA: ' + ref.tol + ' kg/ha</div></div>' +
          '<div class="maq-cal-kpi"><div class="kl">Cabezal / Cola</div><div class="kv">' + kgCab + ' / ' + kgCola + '</div><div class="ku">Precosecha: ' + kgPre + ' kg/ha</div></div>' +
          '<div class="maq-cal-kpi"><div class="kl">Impacto económico</div><div class="kv">USD ' + usdHa.toFixed(1) + '/ha</div><div class="ku">USD ' + usdLote.toLocaleString('es-AR') + ' en ' + ha + ' ha</div></div>' +
        '</div>' +
        '<div class="maq-diag-box ' + (sobreTol ? 'is-bad' : '') + '">' +
          (sobreTol
            ? '🔴 <strong>FUERA DE TOLERANCIA (+' + (kgMaq - ref.tol) + ' kg/ha sobre INTA PRECOP):</strong> frenar y regular cosechadora. ' + causa
            : '🟢 <strong>DENTRO DE TOLERANCIA INTA PRECOP (' + kgMaq + ' ≤ ' + ref.tol + ' kg/ha):</strong> pérdida aceptable. ' + causa) +
        '</div>' +
        '<button type="button" class="btn btn-p btn-full" style="margin-top:.85rem" onclick="window.cosGuardarPrecopBitacora&&window.cosGuardarPrecopBitacora()">📓 Registrar control PRECOP en Bitácora</button>';
    }
    return _cosUltimoPrecop;
  }

  function cosGuardarPrecopBitacora() {
    if (!_cosUltimoPrecop) cosCalcPerdidas();
    if (!_cosUltimoPrecop) return;
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'cosecha',
        titulo: 'Control PRECOP Cosecha · ' + _cosUltimoPrecop.cult,
        nota: 'Pérdida máquina: ' + _cosUltimoPrecop.kgMaq + ' kg/ha (Cabezal ' + _cosUltimoPrecop.kgCab + ' + Cola ' + _cosUltimoPrecop.kgCola + ' · Precosecha ' + _cosUltimoPrecop.kgPre + ') vs Tol. ' + _cosUltimoPrecop.tol + ' kg/ha · Impacto USD ' + _cosUltimoPrecop.usdHa + '/ha.'
      });
      if (typeof window.amToast === 'function') window.amToast('📓 Control PRECOP guardado en Bitácora del lote', 'ok');
    }
  }

  window.cosInit = function () {
    if (window._cosInitDone) { heredarContextoLote(); calcLive(); return; }
    window._cosInitDone = true;
    init();
  };

  // Exposición controlada con prefijos + retrocompatibilidad HTML
  window.tarModo = tarModo;
  window.calcLive = calcLive;
  window.calcDecision = calcDecision;
  window.cosShowTab = showTab;
  window.cosSyncPrecop = cosSyncPrecop;
  window.cosCalcPerdidas = cosCalcPerdidas;
  window.cosGuardarPrecopBitacora = cosGuardarPrecopBitacora;
  window.cosSetTipoPrecio = setTipoPrecio;
  window.cosSetPrecioFuturoPct = setPrecioFuturoPct;
  window.cosAutoTarifaFlete = autoTarifaFlete;
  window.cosLoadAllAPIs = loadAllAPIs;
  window.cosRegistrarCosechaReal = registrarCosechaReal;
  window.cosCompartirWA = compartirWA;
  window.onCultivoChange = onCultivoChange;
  window.onTarifaChange = onTarifaChange;
  window.calcSecado = calcSecado;
  window.cosFetchPrecioGrano = fetchPrecioGrano;
  window.cosFetchTipoCambio = fetchTipoCambio;
  window.cosFetchTasasBCRA = fetchTasasBCRA;
  window.cosUsarTasaBCRA = usarTasaBCRA;
  window.saveBcraToken = saveBcraToken;
  window.runIA = runIA;
  window.cosExportPDF = exportPDF;
  window.cosPrepararAutoLote = function () { heredarContextoLote(); calcLive(); };
  window.buildEscenarios = buildEscenarios;
  window.buildDevalTable = buildDevalTable;
  window.guardarLote = guardarLote;
  window.eliminarLote = eliminarLote;
  window.cosLimpiarHistorial = limpiarHistorial;
  window.exportHistorialCSV = exportHistorialCSV;
  window.confirmarGuardarLote = confirmarGuardarLote;
})();
