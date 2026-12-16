const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeStorage(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, String(v)]));
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
    key(i) { return Array.from(store.keys())[i] || null; },
    get length() { return store.size; },
  };
}

function makeEl(id, extra = {}) {
  return Object.assign({
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    checked: false,
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    querySelectorAll() { return []; },
    querySelector() { return null; },
  }, extra);
}

test('cacheGuardar preserva bitacora, cliente, nutricionPlan, pulverizacion y resoluciones', () => {
  const ls = makeStorage();
  const elements = {
    's-coord': makeEl('s-coord', { value: '-32.49,-58.26' }),
    's-cultivo': makeEl('s-cultivo', { value: 'soja' }),
    's-fecha': makeEl('s-fecha', { value: '2026-10-20' }),
    's-suelo': makeEl('s-suelo', { value: 'vertisol' }),
  };
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    parseFloat,
    parseInt,
    isNaN,
    isFinite,
    setTimeout() { return 1; },
    clearTimeout() {},
    localStorage: ls,
    sessionStorage: makeStorage(),
    document: {
      getElementById(id) { return elements[id] || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {},
      dispatchEvent() {},
    },
    window: null,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cache.js'), 'utf8'), ctx);

  const lote = {
    id: 'lote-1',
    nombre: 'Lote Norte',
    data: {
      coord: '-32.49,-58.26',
      cultivo: 'soja',
      clienteId: 'cli-99',
      clienteNombre: 'Estancia San Pedro',
      bitacora: [{ id: 'b1', tipo: 'visita', nota: 'Stand parejo' }],
      nutricionPlan: { estrategia: 'productiva', urea: 120 },
      pulverizacion: { aplicaciones: [{ id: 1, producto: 'Glifosato' }] },
      ultimaResolucionSanitaria: { accion: 'monitorear', ts: '2026-12-01' },
      estadoCobertura: 'cultivo',
      calcKeys: { am_alertas_activas: '[{"id":"a1"}]' }
    }
  };
  ctx.AM_LOTES = [lote];
  ctx.AM_LOTE_ACTIVO = 'lote-1';
  ctx.amRenderSelectLotes = () => {};

  ctx.cacheGuardar();

  assert.equal(lote.data.clienteId, 'cli-99');
  assert.equal(lote.data.clienteNombre, 'Estancia San Pedro');
  assert.equal(lote.data.bitacora.length, 1);
  assert.equal(lote.data.nutricionPlan.urea, 120);
  assert.equal(lote.data.pulverizacion.aplicaciones.length, 1);
  assert.equal(lote.data.ultimaResolucionSanitaria.accion, 'monitorear');
  assert.equal(lote.data.estadoCobertura, 'cultivo');
  assert.equal(lote.data.calcKeys.am_alertas_activas, '[{"id":"a1"}]');
});

test('dashboard calidadDatos pondera telemetria remota (Sentinel-2 + hidrico) sin penalizar ausencia de visita presencial', () => {
  const ls = makeStorage();
  const hoy = new Date().toISOString();
  const lote = {
    id: 'lote-remoto',
    nombre: 'Lote Remoto',
    data: {
      cultivo: 'soja',
      fechaSiembra: '2026-10-15',
      ndviSeguimiento: { fecha: hoy, mean: 0.72 },
      seguimientoResumen: { fecha: hoy, etapa: 'R1' },
      calcKeys: {
        am_hidrico_agua_actual_mm: '145',
        am_hidrico_cap_max_mm: '200',
        am_hidrico_calculado_at: hoy,
        am_alertas_ts: hoy,
        am_alertas_activas: '[]'
      }
    }
  };

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout() { return 1; },
    clearTimeout() {},
    localStorage: ls,
    amGetLoteActivo: () => lote,
    document: {
      getElementById() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {},
      dispatchEvent() {},
    },
    addEventListener() {},
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/dashboard.js'), 'utf8'), ctx);

  const model = ctx.dopBuildModel();
  assert.equal(model.calidad.score, 100);
  assert.equal(model.calidad.nivel, 'alta');
  assert.ok(model.calidad.items.some((i) => i.key === 'satelite' && i.state === 'ok'));
});

test('malezas conecta con Pulverizacion y Bitacora en 1 clic', () => {
  const ls = makeStorage();
  let pulvPayload = null;
  let bitPayload = null;
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: ls,
    pulvPrepararOrdenRapida: (p) => { pulvPayload = p; },
    amBitacoraAgregar: (b) => { bitPayload = b; },
    amToast: () => {},
    document: {
      getElementById() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {},
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/malezas.js'), 'utf8'), ctx);

  ctx.mzEnviarAPulverizacion('ryegrass');
  assert.ok(pulvPayload, 'debe invocar pulvPrepararOrdenRapida');
  assert.equal(pulvPayload.tipo, 'herbicida');
  assert.ok(pulvPayload.productoNombre.includes('Raigrás anual'));
  assert.ok(pulvPayload.productoNombre.includes('Cletodim'));

  ctx.mzRegistrarEnBitacora('ryegrass');
  assert.ok(bitPayload, 'debe invocar amBitacoraAgregar');
  assert.equal(bitPayload.tipo, 'incidencia');
  assert.ok(bitPayload.nota.includes('Raigrás anual'));
});

test('cosecha hereda superficie, cultivo y rendimiento proyectado desde el lote activo', () => {
  const ls = makeStorage();
  const els = {
    cultivo: makeEl('cultivo', { value: 'soja' }),
    superficie: makeEl('superficie', { value: '100' }),
    rendimiento: makeEl('rendimiento', { value: '35' }),
    retenciones: makeEl('retenciones', { value: '33' }),
    'humedad-grano': makeEl('humedad-grano', { value: '14' }),
    'precio-usd': makeEl('precio-usd', { value: '0' }),
    'tipo-cambio': makeEl('tipo-cambio', { value: '0' }),
    'tarifa-cosecha': makeEl('tarifa-cosecha', { value: '9' }),
    'tarifa-modo': makeEl('tarifa-modo', { value: 'pct' }),
    gcom: makeEl('gcom', { value: '3.5' }),
    'flete-corto': makeEl('flete-corto', { value: '8' }),
    'flete-largo': makeEl('flete-largo', { value: '22' }),
    'precio-futuro': makeEl('precio-futuro', { value: '0' }),
    'tasa-ref': makeEl('tasa-ref', { value: '3.5' }),
    'sb-costo-bolsa': makeEl('sb-costo-bolsa', { value: '5.5' }),
    'sb-mo': makeEl('sb-mo', { value: '2.5' }),
    'sb-merma': makeEl('sb-merma', { value: '0.1' }),
    'sc-amort': makeEl('sc-amort', { value: '1.2' }),
    'sc-seguro': makeEl('sc-seguro', { value: '0.5' }),
    'sc-merma': makeEl('sc-merma', { value: '0.05' }),
    'ac-tarifa': makeEl('ac-tarifa', { value: '2' }),
    'ac-zar': makeEl('ac-zar', { value: '3' }),
  };
  const lote = {
    id: 'lote-maiz',
    nombre: 'El Bajo 85ha',
    data: {
      cultivo: 'maiz',
      superficie: 85.4,
      rendimientoProyectado: { p50: 94.5 }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: ls,
    sessionStorage: makeStorage(),
    amGetLoteActivo: () => lote,
    document: {
      getElementById(id) { return els[id] || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {},
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cosecha.js'), 'utf8'), ctx);

  ctx.cosPrepararAutoLote();
  assert.equal(els.cultivo.value, 'maiz');
  assert.equal(els.superficie.value, 85.4);
  assert.equal(els.rendimiento.value, 94.5);
  assert.equal(els.retenciones.value, 12);
});

test('radar de flota clasifica lotes en visita, remoto y sin novedad priorizando ahorro de viajes', () => {
  const hoy = new Date().toISOString();
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/radar-flota.js'), 'utf8'), ctx);

  const lotes = [
    {
      id: 'l-ok',
      nombre: 'Lote Sano',
      data: {
        cultivo: 'soja',
        fechaSiembra: '2026-10-15',
        ndviSeguimiento: { fecha: hoy, mean: 0.78, delta: 0.03, cvPct: 7 },
        hydricAutomation: { pct: 68, model_stress_days: 14 },
        calcKeys: { am_alertas_activas: '[]' }
      }
    },
    {
      id: 'l-remoto',
      nombre: 'Lote Nutricion',
      data: {
        cultivo: 'maiz',
        fechaSiembra: '2026-10-01',
        ndviSeguimiento: { fecha: hoy, mean: 0.71, delta: 0.01, cvPct: 9 },
        nutricionPlan: { urea: 150 },
        calcKeys: { am_alertas_activas: '[]' }
      }
    },
    {
      id: 'l-visita',
      nombre: 'Lote Caida Satelital',
      data: {
        cultivo: 'soja',
        coord: '-32.49,-58.26',
        fechaSiembra: '2026-10-10',
        ndviSeguimiento: { fecha: hoy, mean: 0.52, delta: -0.09, cvPct: 22, focos: [{ lat: -32.491, lon: -58.262 }] },
        calcKeys: { am_alertas_activas: '[]' }
      }
    }
  ];

  const fl = ctx.amRadarEvaluarFlota(lotes);
  assert.equal(fl.conteo.total, 3);
  assert.equal(fl.conteo.visita, 1);
  assert.equal(fl.conteo.remoto, 1);
  assert.equal(fl.conteo.ok, 1);
  assert.equal(fl.viajesEvitados, 2);
  assert.equal(fl.ordenados[0].loteId, 'l-visita');
  assert.equal(fl.porId['l-visita'].nivel, 'visita');
  assert.ok(fl.porId['l-visita'].mapsUrl.includes('-32.49100,-58.26200'));
  assert.equal(fl.porId['l-remoto'].nivel, 'remoto');
  assert.equal(fl.porId['l-ok'].nivel, 'ok');
});

test('api/ndvi calcula indices multiespectrales (NDMI/NDRE) y detecta focos GPS separados', () => {
  const ndviApi = require(path.join(ROOT, 'api/ndvi.js'));
  const { computeIndexValue, detectHotspots, normalizeIndexType, summarizeValues } = ndviApi._test;

  assert.equal(normalizeIndexType('NDMI'), 'ndmi');
  assert.equal(normalizeIndexType('ndwi'), 'ndmi');
  assert.equal(normalizeIndexType('NDRE'), 'ndre');
  assert.equal(normalizeIndexType('otro'), 'ndvi');

  // NDMI = (NIR - SWIR) / (NIR + SWIR)
  assert.ok(Math.abs(computeIndexValue(0.45, 0.25) - 0.285714) < 0.001);
  assert.equal(computeIndexValue(0, 0), null);

  const samples = [];
  for (let i = 0; i < 20; i++) {
    samples.push({ lat: -32.49 + i * 0.0005, lon: -58.26, ndvi: 0.78 });
  }
  // Inyectar 2 focos bien separados y 1 pixel vecino al primer foco
  samples.push({ lat: -32.4950, lon: -58.2650, ndvi: 0.31 });
  samples.push({ lat: -32.4951, lon: -58.2651, ndvi: 0.33 }); // demasiado cerca del foco 1
  samples.push({ lat: -32.4820, lon: -58.2520, ndvi: 0.42 }); // foco 2 separado

  const stats = summarizeValues(samples.map((s) => s.ndvi));
  const focos = detectHotspots(samples, stats, 'ndvi', 3);
  assert.equal(focos.length, 2);
  assert.equal(focos[0].valor, 0.31);
  assert.equal(focos[0].severidad, 'alta');
  assert.ok(focos[0].mapsUrl.includes('-32.495000,-58.265000'));
  assert.equal(focos[1].valor, 0.42);
});

test('ordenes de trabajo genera OT, link de campo decodificable, WhatsApp y registra en Bitacora', () => {
  const ls = makeStorage();
  let bitEntrada = null;
  let guardado = false;
  const lote = {
    id: 'l-ot',
    nombre: 'Lote La Loma',
    data: { cultivo: 'soja', superficie: 120, coord: '-32.49,-58.26', clienteNombre: 'Estancia Norte' }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    TextEncoder, TextDecoder, Buffer, encodeURIComponent,
    localStorage: ls,
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { guardado = true; },
    amBitacoraAgregar: (e) => { bitEntrada = e; },
    AM_PERFIL: { nombre_completo: 'Ing. Hernan Ferrari', matricula: 'MP 1234', telefono: '5493442000000' },
    location: { origin: 'https://agromotor.com.ar' },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/ordenes-trabajo.js'), 'utf8'), ctx);

  const ot = ctx.amOTCrear({
    tipo: 'pulverizacion',
    caldoLha: 70,
    tanques: 3,
    destinatarioNombre: 'Carlos Aplicador',
    destinatarioTel: '5493442111222',
    ventanaOptima: 'Mañana 06:00 a 10:30 (viento 9 km/h)',
    productos: [
      { nombre: 'Glifosato 48%', dosis: 2.5, unidad: 'L/ha', sigla: 'SL', total: '300 L', porTanque: '100 L' },
      { nombre: 'Cletodim 24%', dosis: 0.8, unidad: 'L/ha', sigla: 'EC', total: '96 L', porTanque: '32 L' }
    ]
  });

  assert.ok(ot.id.startsWith('OT-'));
  assert.equal(guardado, true);
  assert.equal(lote.data.ordenesTrabajo.length, 1);
  assert.ok(ot.fieldUrl.startsWith('https://agromotor.com.ar/campo.html#d='));
  const decoded = ctx.amOTUtils.fromBase64Url(ot.fieldUrl.split('#d=')[1]);
  assert.equal(decoded.lote, 'Lote La Loma');
  assert.equal(decoded.prods.length, 2);
  assert.equal(decoded.ing, 'Ing. Hernan Ferrari');

  const wa = ctx.amOTBuildWhatsAppText(ot, ot.fieldUrl);
  assert.ok(wa.includes('Glifosato 48%'));
  assert.ok(wa.includes('campo.html#d='));
  assert.ok(bitEntrada && bitEntrada.tipo === 'fitosanitario');

  const okEjec = ctx.amOTMarcarEjecutada(ot.id, 'Aplicado sin deriva');
  assert.equal(okEjec, true);
  assert.equal(lote.data.ordenesTrabajo[0].estado, 'ejecutada');
});

test('clientes genera resumen consolidado multi-lote por productor con hectareas y semaforo', () => {
  const ls = makeStorage({
    am_clientes_v1: JSON.stringify([{ id: 'cli-1', nombre: 'Estancia San Pedro', telefono: '5493442999888' }])
  });
  const hoy = new Date().toISOString();
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: ls,
    AM_LOTES: [
      { id: 'l1', nombre: 'Lote 1', data: { clienteId: 'cli-1', clienteNombre: 'Estancia San Pedro', cultivo: 'soja', superficie: 110, ndviSeguimiento: { fecha: hoy, mean: 0.76, ndmi: 0.25 } } },
      { id: 'l2', nombre: 'Lote 2', data: { clienteId: 'cli-1', clienteNombre: 'Estancia San Pedro', cultivo: 'maiz', superficie: 90, ndviSeguimiento: { fecha: hoy, mean: 0.51, delta: -0.08 } } },
      { id: 'l3', nombre: 'Otro Cliente', data: { clienteId: 'cli-2', clienteNombre: 'Otro', cultivo: 'trigo', superficie: 50 } }
    ],
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/radar-flota.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/clientes.js'), 'utf8'), ctx);

  const res = ctx.amClienteConstruirResumen('cli-1');
  assert.equal(res.totalLotes, 2);
  assert.equal(res.totalHa, 200);
  assert.equal(res.filas[0].ndvi, '0.76');
  assert.equal(res.filas[0].ndmi, '0.25');
  assert.equal(res.filas[1].semaforo, 'visita');
});

test('cola offline encola cambios sin senal y los sincroniza al volver online', async () => {
  const ls = makeStorage();
  let syncCalls = 0;
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout,
    localStorage: ls,
    navigator: { onLine: false },
    amSincronizarLotesRemoto: async () => { syncCalls++; },
    document: { getElementById() { return null; } },
    addEventListener() {},
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/offline-queue.js'), 'utf8'), ctx);

  ctx.amOfflineEncolar({ tipo: 'lotes_sync' });
  ctx.amOfflineEncolar({ tipo: 'lotes_sync' }); // deduplicado
  assert.equal(ctx.amOfflinePendientes().length, 1);

  const rOffline = await ctx.amOfflineProcesar();
  assert.equal(rOffline.ok, false);
  assert.equal(syncCalls, 0);

  ctx.navigator.onLine = true;
  const rOnline = await ctx.amOfflineProcesar();
  assert.equal(rOnline.ok, true);
  assert.equal(rOnline.procesados, 1);
  assert.equal(syncCalls, 1);
  assert.equal(ctx.amOfflinePendientes().length, 0);
});

test('asistente IA incluye contexto multi-lote del Radar de Flota y Sentinel-2 multiespectral', () => {
  const hoy = new Date().toISOString();
  const loteAct = {
    id: 'l-ia-1',
    nombre: 'Lote Bajo Sur',
    data: {
      cultivo: 'soja',
      coord: '-32.49,-58.26',
      ndviSeguimiento: { fecha: hoy, mean: 0.64, delta: -0.07, ndmi: 0.01, ndre: 0.28, focos: [{ lat: -32.491, lon: -58.262, valor: 0.35 }] },
      hydricAutomation: { pct: 44, model_stress_days: 6 },
      bitacora: [{ fecha: '2026-12-06', tipo: 'visita', nota: 'Aparicion de manchones en cabecera oeste' }]
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    $: () => null,
    gv: () => '',
    AM_LOTES: [loteAct, { id: 'l-ia-2', nombre: 'Lote Loma Alta', data: { cultivo: 'maiz', ndviSeguimiento: { fecha: hoy, mean: 0.81 } } }],
    amGetLoteActivo: () => loteAct,
    document: { addEventListener() {}, getElementById() { return null; } },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/radar-flota.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/asistente.js'), 'utf8'), ctx);

  const texto = ctx.iaConstruirContexto();
  assert.ok(texto.includes('TELEDETECCIÓN SENTINEL-2'));
  assert.ok(texto.includes('NDMI humedad canopeo: 0.01'));
  assert.ok(texto.includes('NDRE clorofila/N: 0.28'));
  assert.ok(texto.includes('CARTERA COMPLETA (2 lotes'));
  assert.ok(texto.includes('Lote Loma Alta'));
});

test('cultivares cvActualizar no lanza ReferenceError por scope de lote en cvRenderReTAA', () => {
  const els = {
    'cv-cultivo': makeEl('cv-cultivo', { value: 'Soja' }),
    'cv-fecha': makeEl('cv-fecha', { value: '2026-11-15' }),
    'cv-retaa-card': makeEl('cv-retaa-card'),
    'cv-retaa-dens-edit': makeEl('cv-retaa-dens-edit'),
    'cv-calc-result': makeEl('cv-calc-result'),
  };
  const lote = {
    id: 'l-cv',
    nombre: 'La Pocha',
    data: { coord: '-31.8,-58.4', cultivo: 'Soja', semillaPMS: 160, semillaPG: 92, semillaLogro: 85 }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    gv: (id) => (els[id] ? els[id].value : ''),
    $: (id) => els[id] || makeEl(id),
    parsCoord: (s) => s.split(',').map(Number),
    amGetLoteActivo: () => lote,
    amGrupoPorCultivo: () => 'verano',
    amGuardarLotesEstado: () => {},
    AM_RETAA: {
      calcular: () => ({
        subregion: { nombre: 'NEA' }, campania: '2025/26', informe: 'ReTAA',
        densidad: { valor: 65, ajustada: 68, fuente: '◉', fuenteLabel: 'Observado' },
        unidad: 'kg/ha', fertilN: 0, fertilP: 20, nota: 'OK', esFallback: false
      }),
      renderTendencia: () => {}
    },
    document: {
      activeElement: els['cv-retaa-dens-edit'], // fuerza no entrar al if(edit && activeElement !== edit)
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cultivares.js'), 'utf8'), ctx);

  assert.doesNotThrow(() => ctx.cvActualizar());
});

test('nav normaliza select de cultivo y evita heredar fecha de Fina al abrir Planificacion Gruesa', () => {
  const cvCult = makeEl('cv-cultivo', {
    value: '',
    options: [
      { value: 'Soja', textContent: 'Soja' },
      { value: 'Maíz', textContent: 'Maíz' },
      { value: 'Trigo', textContent: 'Trigo' },
      { value: 'Sorgo', textContent: 'Sorgo' },
    ]
  });
  const cvFecha = makeEl('cv-fecha', { value: '' });
  const els = {
    'cv-cultivo': cvCult,
    'cv-fecha': cvFecha,
    'mod-cultivares': makeEl('mod-cultivares', { children: [{}] }),
    'btn-volver-dash': makeEl('btn-volver-dash'),
  };
  const lote = {
    id: 'pocha',
    nombre: 'La Pocha',
    data: {
      cultivo: 'Trigo',
      fechaSiembra: '2026-06-16',
      planificacionSiembra: {
        invierno: { cultivo: 'Trigo', fechaSiembraConf: '2026-06-16' },
        verano: { cultivo: 'soja 2ª' } // sin fecha aún en Gruesa
      }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout() { return 1; }, clearTimeout() {}, scrollTo() {},
    amGetLoteActivo: () => lote,
    dlGetSeccionAbierta: () => 'plangruesa',
    amGetContextoCampania: () => ({ cultivo: 'soja 2ª', cultivoLabel: 'soja 2ª', fechaSiembra: '2026-06-16', grupo: 'verano' }),
    document: {
      scripts: [
        { src: '/js/densidad-retaa-db.js' },
        { src: '/js/densidad-retaa.js' },
        { src: '/js/cultivares.js' },
        { src: '/js/cultivares-extra.js' }
      ],
      body: makeEl('body'),
      documentElement: makeEl('html'),
      getElementById: (id) => els[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      dispatchEvent() {},
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/nav.js'), 'utf8'), ctx);

  ctx.switchMod('cultivares');
  assert.equal(cvCult.value, 'Soja');
  assert.equal(cvFecha.value, ''); // no heredó 2026-06-16 (Trigo) a Gruesa
});

test('shell unificado mantiene nueva UX al abrir modulo y dlVolverAnterior limpia modal-open y overlays', () => {
  const mkNode = (id) => {
    const cls = new Set();
    return {
      id, innerHTML: '', textContent: '', value: '', style: { overflow: 'hidden' }, dataset: {}, children: [],
      firstChild: null,
      insertBefore(node) { this.children.unshift(node); this.firstChild = node; els[node.id] = node; return node; },
      remove() { this._removed = true; },
      classList: {
        add(...a) { a.forEach((x) => cls.add(x)); },
        remove(...a) { a.forEach((x) => cls.delete(x)); },
        toggle(x, f) { if (f === undefined) { cls.has(x) ? cls.delete(x) : cls.add(x); } else if (f) cls.add(x); else cls.delete(x); },
        contains(x) { return cls.has(x); }
      }
    };
  };
  const body = mkNode('body');
  const html = mkNode('html');
  const main = mkNode('main');
  const modLotes = mkNode('mod-lotes');
  const amModal = mkNode('am-modal');
  const btnVolver = mkNode('btn-volver-dash');
  const els = { 'mod-lotes': modLotes, 'am-modal': amModal, 'btn-volver-dash': btnVolver };
  const lote = {
    id: 'pocha-1',
    nombre: 'La Pocha',
    data: { coord: '-31.8,-58.4', cultivo: 'Soja', superficie: 120, planificacionSiembra: { verano: { cultivo: 'Soja' } } }
  };

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout() { return 1; }, clearTimeout() {},
    scrollTo() {},
    AM_LOTES: [lote],
    AM_LOTE_ACTIVO: 'pocha-1',
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => {},
    switchMod: () => {},
    document: {
      body,
      documentElement: html,
      getElementById: (id) => els[id] || null,
      querySelector: (sel) => (sel === 'main' ? main : null),
      querySelectorAll: () => [],
      createElement: (tag) => mkNode(tag),
      addEventListener() {},
    },
    addEventListener() {},
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8'), ctx);

  ctx.dlInit();
  ctx.dlAbrirLote('pocha-1');
  ctx.dlAbrirSeccion('plangruesa');
  ctx.dlAbrirModulo('cultivares', 'pocha-1');

  // Debe permanecer en nueva UX con dl-en-modulo y topbar contextual
  assert.equal(body.classList.contains('dl-modo-nuevo'), true);
  assert.equal(body.classList.contains('dl-en-modulo'), true);
  assert.equal(body.classList.contains('dl-modo-clasico'), false);
  assert.ok(els['dl-mod-topbar'], 'debe crear topbar unificado #dl-mod-topbar');
  assert.ok(els['dl-mod-topbar'].innerHTML.includes('La Pocha'));
  assert.ok(els['dl-mod-topbar'].innerHTML.includes('Volver a Planificación Gruesa'));

  // Simular bloqueo por modal-open + overflow hidden antes de volver
  body.classList.add('modal-open');
  html.classList.add('modal-open');
  body.style.overflow = 'hidden';
  amModal.classList.remove('hidden');

  ctx.dlVolverAnterior();
  assert.equal(body.classList.contains('modal-open'), false);
  assert.equal(html.classList.contains('modal-open'), false);
  assert.equal(body.style.overflow, '');
  assert.equal(amModal.classList.contains('hidden'), true);
  assert.equal(body.classList.contains('dl-en-modulo'), false);
  assert.equal(modLotes.classList.contains('active'), true);
});

test('Sprint 1 contratos criticos: AM_PLANES, clientes uid, offline-queue, historial, fuentes y cosecha sin mojibake', () => {
  const loginSrc = fs.readFileSync(path.join(ROOT, 'js/login.js'), 'utf8');
  for (const mod of ['lotes', 'dashboard', 'rotacion', 'fen-plan', 'fen-seg', 'malezas', 'bitacora', 'huella-carbono', 'hist-campanas']) {
    assert.ok(loginSrc.includes(`'${mod}'`), `AM_PLANES debe incluir el módulo ${mod}`);
  }

  const appHtml = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(!appHtml.includes('id="am-vista-planes" style="display:none"'), '#am-vista-planes no debe tener inline display:none');
  assert.ok(appHtml.includes('id="am-vista-planes" class="hidden"'), '#am-vista-planes debe usar class="hidden"');

  const clientesSrc = fs.readFileSync(path.join(ROOT, 'js/clientes.js'), 'utf8');
  assert.ok(clientesSrc.includes('window.AM_SESION.id'), 'clientes.js debe aislar por AM_SESION.id');

  const offSrc = fs.readFileSync(path.join(ROOT, 'js/offline-queue.js'), 'utf8');
  assert.ok(offSrc.includes("onConflict: 'user_id,client_event_id'"), 'offline-queue debe coincidir con UNIQUE (user_id, client_event_id)');
  assert.ok(!offSrc.includes("onConflict: 'user_id,lote_id,client_event_id'"));

  const histSrc = fs.readFileSync(path.join(ROOT, 'js/historial-campanas.js'), 'utf8');
  assert.ok(!histSrc.includes('%27rendReal%27') && !histSrc.includes('%27precioQq%27'), 'historial-campanas no debe usar %27 en onchange');
  assert.ok(histSrc.includes('},false, function(d){return d.rendP50;})'), 'Rend. P50 debe evaluar mayor rendimiento como mejor');

  const healthSrc = fs.readFileSync(path.join(ROOT, 'js/fuentes-health.js'), 'utf8');
  assert.ok(healthSrc.includes("'/api/enso'") && healthSrc.includes("'/api/weather'"), 'fuentes-health debe consultar proxies propios sin bloqueo CORS');

  const cosSrc = fs.readFileSync(path.join(ROOT, 'js/cosecha.js'), 'utf8');
  assert.equal(cosSrc.includes('\uFFFD'), false, 'cosecha.js no debe contener mojibake U+FFFD');

  const hidSrc = fs.readFileSync(path.join(ROOT, 'js/hidrico.js'), 'utf8');
  assert.ok(hidSrc.includes("'/api/enso'"), 'hidrico.js debe usar proxy /api/enso');
  assert.ok(hidSrc.includes('amOfflineEncolar'), 'hidrico.js debe encolar eventos fallidos en offline-queue');
  assert.ok(!hidSrc.includes('html.match'), 'hidrico.js no debe conservar parseo HTML roto');

  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('_prefetchHydricAutomationBatch'), 'dashboard-lotes debe usar batch prefetch hídrico');
  assert.ok(dlSrc.includes('IntersectionObserver'), 'dashboard-lotes debe cargar mini-mapas lazy con IntersectionObserver');
  assert.ok(dlSrc.includes('lotesRender = lotesRender.filter'), 'filtro de cliente debe componerse sobre lotesRender del radar');
});

test('Sprint 2 power-ups: precios FOB, cultivar al lote, rinde con NDVI, IA por lote, OTs cloud, fertilizacion OT y rotacion persistente', () => {
  // 1. Precios FOB compartidos en config.js
  const cfgSrc = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
  assert.ok(cfgSrc.includes('window.amGetPreciosGrano') && cfgSrc.includes('window.amGetPrecioGranoSync'));

  // 2. Cultivar elegido guardado en lote activo
  const ls = makeStorage();
  let saved = 0;
  let bitNota = '';
  const lote = { id: 'l-cv', nombre: 'La Pocha', data: { cultivo: 'Soja', coord: '-31.5,-58.2' } };
  const cvCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: ls,
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { saved++; },
    amBitacoraAgregar: (b) => { bitNota = b.nota; },
    amToast: () => {},
    $: () => null,
    gv: () => 'Soja',
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    window: null,
  };
  cvCtx.window = cvCtx;
  vm.createContext(cvCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cultivares.js'), 'utf8'), cvCtx);
  const okCv = cvCtx.cvUsarCultivarEnLote('DM 46i20 IPRO', 'Don Mario', 'IV largo', 'IPRO', 'Soja');
  assert.equal(okCv, true);
  assert.equal(lote.data.planificacionSiembra.verano.cultivarElegido.nombre, 'DM 46i20 IPRO');
  assert.equal(saved, 1);
  assert.ok(bitNota.includes('DM 46i20 IPRO'));

  // 3. Predictor de rendimiento incorpora NDVI Sentinel-2 y expone widget compacto
  const rendLote = {
    id: 'l-ndvi',
    nombre: 'Lote Vigor',
    data: {
      cultivo: 'Soja',
      fechaSiembraReal: new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10),
      ndviSeguimiento: { mean: 0.78, delta: 0.08 }
    }
  };
  const rCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amGetLoteActivo: () => rendLote,
    amGetPrecioGranoSync: () => ({ disponible: 310, fob: 400, fuente: 'MAGyP FOB' }),
    document: { getElementById: () => null, addEventListener() {} },
    addEventListener() {},
    window: null,
  };
  rCtx.window = rCtx;
  vm.createContext(rCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/rendimiento-predictor.js'), 'utf8'), rCtx);
  const predAlto = rCtx.amRendimientoCalcular();
  assert.ok(predAlto && predAlto.ndviMean === 0.78 && predAlto.precio === 31);
  rendLote.data.ndviSeguimiento = { mean: 0.35, delta: -0.10 };
  const predBajo = rCtx.amRendimientoCalcular();
  assert.ok(predBajo.p50 < predAlto.p50, 'NDVI bajo debe reducir el P50 proyectado');
  const htmlComp = rCtx.amRendimientoRenderCompacto();
  assert.ok(htmlComp.includes('Proyección de rendimiento') && htmlComp.includes('NDVI 0.35'));

  // 4. OTs sincronizan a Supabase y renderizan panel en Hub del lote
  const upserts = [];
  const otLote = { id: 'l-ot', nombre: 'Lote Sur', data: { cultivo: 'Maíz', superficie: 95 } };
  const otCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent, btoa, atob, TextEncoder, TextDecoder, Promise,
    localStorage: makeStorage(),
    AM_SESION: { id: 'user-123', nombre: 'Ing. Ferrari' },
    AM_SB: {
      from: (tbl) => ({
        upsert: (row, opts) => { upserts.push({ tbl, row, opts }); return Promise.resolve({ error: null }); }
      })
    },
    amGetLoteActivo: () => otLote,
    amGuardarLotesEstado: () => {},
    amBitacoraAgregar: () => {},
    amToast: () => {},
    location: { origin: 'https://agromotor.com.ar' },
    document: { getElementById: () => null, addEventListener() {} },
    window: null,
  };
  otCtx.window = otCtx;
  vm.createContext(otCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/ordenes-trabajo.js'), 'utf8'), otCtx);
  const ot = otCtx.amOTCrear({ tipo: 'fertilizacion', productos: [{ nombre: 'Urea', dosis: 140, unidad: 'kg/ha' }] });
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].tbl, 'ordenes_trabajo');
  assert.equal(upserts[0].row.id, ot.id);
  const panelHtml = otCtx.amOTRenderPanelLote(otLote);
  assert.ok(panelHtml.includes(ot.id) && panelHtml.includes('Urea'));

  // 5. Contratos estáticos de asistente, nutricion, rotacion, hidrico y campo.html
  const iaSrc = fs.readFileSync(path.join(ROOT, 'js/asistente.js'), 'utf8');
  assert.ok(iaSrc.includes('am_ia_hist_v1_') && iaSrc.includes('iaLimpiarHistorial') && iaSrc.includes('Guardar en Bitácora'));

  const nutSrc = fs.readFileSync(path.join(ROOT, 'js/nutricion.js'), 'utf8');
  assert.ok(nutSrc.includes('ncEmitirOTFert') && nutSrc.includes('Emitir OT de Fertilización'));

  const rotSrc = fs.readFileSync(path.join(ROOT, 'js/rotacion.js'), 'utf8');
  assert.ok(rotSrc.includes("'Cebada'") && rotSrc.includes("'Colza'") && rotSrc.includes('loteRot.data.rotacion'));

  const campoHtml = fs.readFileSync(path.join(ROOT, 'campo.html'), 'utf8');
  assert.ok(campoHtml.includes("addEventListener('hashchange', render)"));
});

test('radar de flota prioriza telemetria hidrica viva y hydricAutomation.current_pct evitando contradicciones (125% vs 65%)', () => {
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/radar-flota.js'), 'utf8'), ctx);

  // Caso La Pocha: calcKeys viejo con 225/180 (125%), pero telemetría viva real 65%
  const laPocha = {
    id: 'pocha',
    nombre: 'La Pocha',
    _hidricoLive: { pct: 65, theta: 0.324, cc: 0.39, pmp: 0.18, saturado: false, ts: Date.now() },
    data: {
      cultivo: 'Trigo',
      calcKeys: { am_hidrico_agua_actual_mm: '225', am_hidrico_cap_max_mm: '180' }
    }
  };
  const evPocha = ctx.amRadarEvaluarLote(laPocha);
  assert.equal(evPocha.nivel, 'ok');
  assert.ok(!evPocha.motivo.includes('anegamiento'));

  // Caso La Monona: calcKeys en 0, pero hydricAutomation trae current_pct = 59
  const laMonona = {
    id: 'monona',
    nombre: 'La Monona',
    data: {
      cultivo: 'Trigo',
      hydricAutomation: { current_pct: 59, current_useful_mm: 71 },
      calcKeys: { am_hidrico_agua_actual_mm: '0', am_hidrico_cap_max_mm: '180' }
    }
  };
  const evMonona = ctx.amRadarEvaluarLote(laMonona);
  assert.equal(evMonona.nivel, 'ok');
  assert.ok(!evMonona.motivo.includes('0%'));

  // Caso saturación real por encima de CC
  const bajoSaturado = {
    id: 'bajo',
    nombre: 'El Bajo',
    _hidricoLive: { pct: 100, theta: 0.45, cc: 0.38, pmp: 0.18, saturado: true, ts: Date.now() },
    data: { cultivo: 'Soja' }
  };
  const evBajo = ctx.amRadarEvaluarLote(bajoSaturado);
  assert.equal(evBajo.nivel, 'visita');
  assert.ok(evBajo.motivo.includes('anegamiento'));
});

test('score de cultivos v2 hereda agua viva y ENSO sin pedir carga manual y calcula margenes netos realistas', () => {
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    amGetPrecioGranoSync: (c) => {
      const m = { Soja: 295, 'Maíz': 195, Girasol: 345, Sorgo: 170 };
      return { disponible: m[c] || 250, fob: 350, fuente: 'MAGyP FOB' };
    },
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 90, temporada: 'Oct-Nov-Dic', season: 'OND' }),
    document: { getElementById: () => null, addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/score-cultivares.js'), 'utf8'), ctx);

  const lote = {
    id: 'coco',
    nombre: 'El Coco',
    _hidricoLive: { pct: 55, aguaUtilMm: 70 },
    data: {
      coord: '-31.39,-58.02',
      planificacionSiembra: {
        verano: {
          cultivo: 'Soja',
          rendimientoObjetivo: 4.0,
          cultivarElegido: { nombre: 'DM 46i20 IPRO', empresa: 'Don Mario', gm: 'IV largo' }
        }
      }
    }
  };
  const html = ctx.dlRenderScoreCultivares(lote, 'verano');
  assert.ok(html.includes('55% perfil'), 'debe heredar agua viva del lote automáticamente');
  assert.ok(html.includes('El Niño'), 'debe heredar ENSO automáticamente');
  assert.ok(!html.includes('Completar Balance Hídrico'), 'no debe pedir completar Balance Hídrico si ya hay telemetría viva');
  assert.ok(html.includes('DM 46i20 IPRO'), 'CTA debe reflejar el cultivar ya elegido en el lote');
  assert.ok(html.includes('en chacra'), 'detalle económico debe descontar comercialización y flete');
  // Verificar que Soja ya no se desploma a +224 ni Maíz se infla a +1156
  assert.ok(!html.includes('+USD 1156'), 'Maíz no debe quedar inflado sin flete/comercialización');
});

test('Etapa A: modalidades dinamicas por fecha probable (Soja 2a, Maiz tardio + chicharrita, Girasol cerrada)', () => {
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    CV_ZONAS: {
      nea: {
        label: 'NEA', latMin: -32, latMax: -26,
        cultivos: {
          Soja:    { ventana: { primera:'1-oct al 30-nov', segunda:'1-dic al 15-ene', temprana:'15-sep al 30-sep', tardia:'16-ene al 28-feb' } },
          'Maíz':  { ventana: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 15-dic' } },
          Girasol: { ventana: { primera:'1-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'15-ago al 31-ago', tardia:'1-dic al 15-dic' } },
        }
      }
    },
    document: { getElementById: () => null, addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/score-cultivares.js'), 'utf8'), ctx);

  // 8 de diciembre en NEA: Maíz tardío con alerta chicharrita, Soja de 2ª sobre fina, Girasol cerrada el 22-dic
  const modMaiz = ctx.amEvaluarModalidadFecha('Maíz', 'nea', '2026-12-08', false, 'actual');
  assert.equal(modMaiz.modalidad, 'Maíz tardío');
  assert.equal(modMaiz.alertaChicharrita, true);
  assert.equal(modMaiz.cerrada, false);
  assert.ok(modMaiz.factorRend < 1 && modMaiz.factorRend >= 0.85);

  const modSoja2 = ctx.amEvaluarModalidadFecha('Soja', 'nea', '2026-12-08', true, 'actual');
  assert.equal(modSoja2.modalidad, 'Soja de 2ª');
  assert.ok(modSoja2.perdidaDiaKg >= 20);
  assert.ok(modSoja2.factorCosto < 0.95);

  const modGirCer = ctx.amEvaluarModalidadFecha('Girasol', 'nea', '2026-12-22', false, 'actual');
  assert.equal(modGirCer.cerrada, true);
  assert.equal(modGirCer.ptsFecha, 0);
});

test('Etapa B: detector de fin de ciclo, importador de mapa de rendimiento CSV/GeoJSON y cierre de campana con efecto domino', () => {
  const ls = makeStorage();
  let saved = 0;
  let bitacora = [];
  const siembraVieja = new Date(Date.now() - 175 * 86400000).toISOString().slice(0, 10);
  const lote = {
    id: 'l-trigo',
    nombre: 'Papá Estación Yeruá',
    data: {
      cultivo: 'Trigo',
      fecha: siembraVieja,
      superficie: 150,
      siembraRealizada: { invierno: { cultivo: 'Trigo', fecha: siembraVieja } },
      faseGrupos: { invierno: 'monitoreo' },
      planificacionSiembra: { invierno: { cultivo: 'Trigo', fechaSiembraPlan: siembraVieja } }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: ls,
    AM_LOTES: [lote],
    AM_SESION: { id: 'u-1' },
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { saved++; },
    amBitacoraAgregar: (e) => { bitacora.push(e); },
    amToast: () => {},
    dlRefrescar: () => {},
    document: { getElementById: () => null, addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cierre-campana.js'), 'utf8'), ctx);

  // 1. Detectar fin de ciclo (>= 90%)
  const fin = ctx.amEvaluarFinDeCiclo(lote);
  assert.ok(fin && fin.pendiente === true && fin.cultivo === 'Trigo' && fin.pctCiclo === 100);

  // 2. Importar mapa de rendimiento CSV en kg/ha (auto-detecta unidad y arma 3 ambientes)
  const csv = [
    'Lat,Lon,DryYield,Moisture',
    '-31.50,-58.20,3200,13.0',
    '-31.50,-58.21,3600,13.2',
    '-31.51,-58.20,4100,13.5',
    '-31.51,-58.21,4500,13.8',
    '-31.52,-58.20,5100,14.0',
    '-31.52,-58.21,5400,14.1'
  ].join('\n');
  const mapa = ctx.amParseMapaRendimiento(csv, 'trigo_yerua.csv');
  assert.equal(mapa.ok, true);
  assert.equal(mapa.unidadDetectada, 'kg/ha');
  assert.equal(mapa.puntosValidos, 6);
  assert.ok(mapa.promedioTha > 4.2 && mapa.promedioTha < 4.4);
  assert.ok(mapa.zonas.alta.rindeTha > mapa.zonas.baja.rindeTha);

  // 3. Cerrar campaña: archiva, calcula extracción NPK, guarda ambientación, fija antecesor y limpia ciclo viejo
  const res = ctx.amCerrarCampanaLote('l-trigo', {
    rindeTha: mapa.promedioTha,
    humedad: mapa.humedadProm,
    precioUsdTon: 210,
    mapaRinde: mapa
  });
  assert.equal(res.ok, true);
  assert.equal(lote.data.antecesor, 'Trigo');
  assert.equal(lote.data.cultivo, '');
  assert.equal(lote.data.faseGrupos.invierno, 'planificacion');
  assert.ok(lote.data.ambientesRinde && lote.data.ambientesRinde.zonas.alta.rindeTha > 4.5);
  assert.ok(lote.data.ultimaCosecha.extraccionNpk.P_kgHa > 15);
  assert.equal(saved, 1);
  assert.equal(bitacora.length, 1);
  assert.equal(ctx.amEvaluarFinDeCiclo(lote), null, 'tras cerrar no debe quedar pendiente');
});


test('v232: cierre de campana conecta Nutricion (extraccion NPK + credito N soja), Siembra Variable (mapa rinde) y Operativa de Siembra', () => {
  // 1. Nutrición: lee ultimaCosecha.extraccionNpk, calcula P2O5/MAP y crédito biológico de N por soja
  const loteNut = {
    id: 'l-nut',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      ultimaCosecha: {
        cultivo: 'Soja',
        rindeTha: 4.0,
        fechaCosecha: '2026-04-12',
        extraccionNpk: { cultivo: 'Soja', rindeTha: 4.0, N_kgHa: 240, P_kgHa: 26, K_kgHa: 76, S_kgHa: 16 }
      }
    }
  };
  const nutCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amGetLoteActivo: () => loteNut,
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    window: null,
  };
  nutCtx.window = nutCtx;
  vm.createContext(nutCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/nutricion.js'), 'utf8'), nutCtx);

  const rep = nutCtx.ncGetReposicionUltimaCosecha(loteNut);
  assert.ok(rep);
  assert.equal(rep.cultivo, 'Soja');
  assert.equal(rep.P_kgHa, 26);
  assert.equal(rep.P2O5_kgHa, Math.round(26 * 2.29));
  assert.ok(rep.MAP_kgHa > 100);
  assert.equal(rep.esLeguminosa, true);
  assert.equal(rep.creditoN_kgHa, 35);
  const bannerHtml = nutCtx.ncRenderUltimaCosechaBanner(loteNut);
  assert.ok(bannerHtml.includes('Última cosecha cerrada: Soja'));
  assert.ok(bannerHtml.includes('crédito biológico +35 kg N/ha'));
  assert.ok(bannerHtml.includes('ncAplicarReposicionCosecha()'));

  // 2. Siembra Variable: construye 3 zonas espaciales reales desde lote.data.ambientesRinde (GPS IDW + K-Means)
  const loteSv = {
    id: 'l-sv',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      ambientesRinde: {
        cultivoOrigen: 'Soja',
        fechaCosecha: '2026-04-12',
        promedioTha: 4.1,
        cvPct: 21,
        zonas: {
          alta: { pctSup: 33, rindeTha: 5.1 },
          media: { pctSup: 34, rindeTha: 4.1 },
          baja: { pctSup: 33, rindeTha: 3.1 }
        },
        muestra: [
          { lat: -31.500, lon: -58.200, rinde: 3.0 },
          { lat: -31.500, lon: -58.202, rinde: 3.2 },
          { lat: -31.502, lon: -58.200, rinde: 4.1 },
          { lat: -31.502, lon: -58.202, rinde: 4.2 },
          { lat: -31.504, lon: -58.200, rinde: 5.0 },
          { lat: -31.504, lon: -58.202, rinde: 5.3 }
        ]
      }
    }
  };
  const svCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amGetLoteActivo: () => loteSv,
    document: { getElementById: () => null, querySelector: () => null, addEventListener() {} },
    window: null,
  };
  svCtx.window = svCtx;
  vm.createContext(svCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra-variable.js'), 'utf8'), svCtx);

  const mockGrid = {
    cellDeg: 0.001,
    points: [
      [-58.200, -31.500], [-58.201, -31.500], [-58.202, -31.500],
      [-58.200, -31.502], [-58.201, -31.502], [-58.202, -31.502],
      [-58.200, -31.504], [-58.201, -31.504], [-58.202, -31.504]
    ]
  };
  const svRes = svCtx.svBuildZonasDesdeMapaRinde(loteSv, null, 3, { gridInfo: mockGrid, passes: 0 });
  assert.equal(svRes.ok, true);
  assert.equal(svRes.zonaData.fuente, 'mapa-rendimiento');
  assert.equal(svRes.zonaData.k, 3);
  assert.equal(svRes.zonaData.assignments.length, 9);
  assert.equal(new Set(svRes.zonaData.assignments).size, 3, 'debe separar en 3 ambientes reales');

  // 3. Operativa de Siembra: hereda fecha (nunca vacía), muestra modalidad Maíz tardío y no contradice ventana (100% en ventana)
  const spCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amEnsoGetOutlookCampania: () => ({ dominant: 'El Niño', fase: 'nino', label: 'El Niño' }),
    document: { getElementById: () => null, querySelector: () => null },
    window: null,
  };
  spCtx.window = spCtx;
  vm.createContext(spCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/score-cultivares.js'), 'utf8'), spCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra-planificacion.js'), 'utf8'), spCtx);

  const loteSinFecha = {
    id: 'l-sp-1',
    nombre: 'El Coco',
    data: {
      coord: '-31.39,-58.02',
      superficie: 50,
      planificacionSiembra: { verano: { cultivo: 'Soja' } }
    }
  };
  const htmlAuto = spCtx.spRender(loteSinFecha, 'verano');
  assert.ok(htmlAuto.includes('sp-widget-v2'));
  assert.ok(!htmlAuto.includes('value=""'), 'nunca debe quedar el input date vacío');
  assert.ok(htmlAuto.includes('El Niño'), 'debe heredar ENSO live desde amEnsoGetOutlookCampania');

  const loteMaizTardio = {
    id: 'l-sp-2',
    nombre: 'Lote Tardío',
    data: {
      coord: '-31.39,-58.02',
      superficie: 40,
      planificacionSiembra: { verano: { cultivo: 'Maíz', fechaSiembraPlan: '2026-12-10' } }
    }
  };
  const htmlTardio = spCtx.spRender(loteMaizTardio, 'verano');
  assert.ok(htmlTardio.includes('Maíz tardío'), 'debe mostrar pill de modalidad Maíz tardío');
  assert.ok(htmlTardio.includes('100% en ventana'), 'Maíz tardío en diciembre debe computar dentro de ventana tardía, no 0%');
});


test('Paquete 1 (v233): reconciliacion ECMWF unificada, predictor sin bug 10x, Bitacora renderLista y Fenologia cebada', () => {
  // 1. core.js: amReconcileOpenMeteoForLote reconcilia textura arenosa Open-Meteo sobre Molisol
  const lsCore = makeStorage();
  lsCore.setItem('am_om_soilcls_v1_-31.39,-58.02', JSON.stringify({
    ts: Date.now(),
    cls: { id: 1, label: 'Coarse (Arenoso)', pwp: 0.059, cap: 0.244, sat: 0.403 }
  }));
  const coreCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: lsCore,
    document: { getElementById: () => null, addEventListener() {} },
    window: null,
  };
  coreCtx.window = coreCtx;
  vm.createContext(coreCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'), coreCtx);

  const loteCoco = { id: 'coco', data: { coord: '-31.39,-58.02', 'sg-textura': 'Molisol' } };
  const rec = coreCtx.amReconcileOpenMeteoForLote({
    soil_moisture_3_to_9cm: 0.16,
    soil_moisture_9_to_27cm: 0.16,
    soil_moisture_27_to_81cm: 0.16
  }, loteCoco);
  assert.equal(rec.reconciled, true);
  assert.ok(rec.current.soil_moisture_9_to_27cm > 0.24, 'debe mapear 0.16 de píxel arenoso a ~0.25+ en Molisol');

  // 2. rendimiento-predictor.js: no multiplica qq/ha por USD/ton (bug 10x) cuando lee #ec-precio-disp
  const rCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amGetLoteActivo: () => ({ id: 'l1', data: { cultivo: 'Soja', fechaSiembraReal: new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10) } }),
    document: {
      getElementById: (id) => id === 'ec-precio-disp' ? { value: '290' } : (id === 's-cultivo' ? { value: 'Soja' } : null),
      addEventListener() {}
    },
    addEventListener() {},
    window: null,
  };
  rCtx.window = rCtx;
  vm.createContext(rCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/rendimiento-predictor.js'), 'utf8'), rCtx);
  const pred = rCtx.amRendimientoCalcular();
  assert.equal(pred.precio, 29, 'USD 290/t en #ec-precio-disp debe convertirse a USD 29/qq, nunca 290/qq');

  // 3. Bitácora: _htmlLista envuelve en #bt-lista-wrap y renderLista no destruye las entradas
  const btSrc = fs.readFileSync(path.join(ROOT, 'js/bitacora.js'), 'utf8');
  assert.ok(btSrc.includes('id="bt-lista-wrap"') && btSrc.includes("el.querySelector('#bt-lista-wrap')"));
  assert.ok(btSrc.includes('_hidricoLive'), 'Bitácora debe capturar humedad viva del lote');

  // 4. Fenología soporta cebada y persiste en lote.data.calcKeys; graficos-hidrico sin daily= duplicado
  const fenSrc = fs.readFileSync(path.join(ROOT, 'js/fenologia.js'), 'utf8');
  assert.ok(fenSrc.includes('cebada: {') && fenSrc.includes('_ltFen.data.calcKeys.am_fen_kc_hoy'));
  const ghSrc = fs.readFileSync(path.join(ROOT, 'js/graficos-hidrico.js'), 'utf8');
  assert.ok(!ghSrc.includes("+ '&daily=precipitation_probability_max&forecast_days=10'"));
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('p50: +rendProyectado.toFixed(2)'));
});


test('Paquete 2 (v234): Pulverizacion preserva mezcla/ventana real en OT, OT sincroniza aplicaciones y Radar expone pulverizacion hoy + OTs abiertas', () => {
  // 1. pulverizacion.js usa #pulv-estado-txt para ventana en OT, no limpia mezcla si no se pide reemplazar y selector caldo matchea div/button
  const pulvSrc = fs.readFileSync(path.join(ROOT, 'js/pulverizacion.js'), 'utf8');
  assert.ok(pulvSrc.includes("document.getElementById('pulv-estado-txt')"));
  assert.ok(pulvSrc.includes("opts.reemplazar === true"));
  assert.ok(!pulvSrc.includes("querySelector('button[onclick*=\"pulvTab") && pulvSrc.includes("querySelector('[onclick*=\"pulvTab"));

  // 2. malezas.js pasa formulaciones reales (WG/SL/SC) y alerta-sanitaria deriva a pulverizacion al aplicar
  const mzSrc = fs.readFileSync(path.join(ROOT, 'js/malezas.js'), 'utf8');
  assert.ok(mzSrc.includes("formulacion: 'WG'") && mzSrc.includes("sigla: 'SL'"));
  const asSrc = fs.readFileSync(path.join(ROOT, 'js/alerta-sanitaria.js'), 'utf8');
  assert.ok(asSrc.includes("decision === 'aplicar'") && asSrc.includes('pulvPrepararOrdenRapida'));

  // 3. ordenes-trabajo.js sincroniza pulverizacion emitida y ejecutada en lote.data.pulverizacion
  const loteOt = { id: 'l-p2', nombre: 'Lote Norte', data: { cultivo: 'Soja', superficie: 80 } };
  const otCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent, btoa, atob, TextEncoder, TextDecoder, Promise,
    localStorage: makeStorage(),
    amGetLoteActivo: () => loteOt,
    amGuardarLotesEstado: () => {},
    amBitacoraAgregar: () => {},
    amToast: () => {},
    location: { origin: 'https://agromotor.com.ar' },
    document: { getElementById: () => null },
    window: null,
  };
  otCtx.window = otCtx;
  vm.createContext(otCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/ordenes-trabajo.js'), 'utf8'), otCtx);
  const ot = otCtx.amOTCrear({ tipo: 'pulverizacion', productos: [{ nombre: 'Glifosato 48%', dosis: 2.5, unidad: 'L/ha' }], ventanaOptima: 'APTO · Viento 9 km/h' });
  assert.ok(loteOt.data.pulverizacion && loteOt.data.pulverizacion.ultimaAplicacion.otId === ot.id);
  otCtx.amOTMarcarEjecutada(ot.id, 'Aplicado OK');
  assert.equal(loteOt.data.pulverizacion.ultimaAplicacion.estado, 'ejecutada');

  // 4. radar-flota.js agrega OTs pendientes y pill de aptos para pulverizar hoy
  const rfCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    window: null,
  };
  rfCtx.window = rfCtx;
  vm.createContext(rfCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/radar-flota.js'), 'utf8'), rfCtx);
  const lotesFlota = [
    {
      id: 'l-a',
      nombre: 'El Coco',
      _climaPulvLive: { estado: 'apto', label: 'Apto pulverizar', vientoKmh: 9, hrPct: 62, deltaT: 5.2, temp: 22 },
      data: { cultivo: 'Soja', ordenesTrabajo: [{ id: 'OT-101', estado: 'enviada', creadaAt: new Date(Date.now() - 3 * 86400000).toISOString() }] }
    }
  ];
  const fl = rfCtx.amRadarEvaluarFlota(lotesFlota);
  assert.equal(fl.conteo.otsPendientes, 1);
  assert.equal(fl.conteo.aptosPulv, 1);
  const htmlPanel = rfCtx.amRadarRenderPanel(lotesFlota);
  assert.ok(htmlPanel.includes('Aptos pulverizar hoy') && htmlPanel.includes('OTs pendientes'));
});


test('Paquete 3 (v235): Economia hereda nutricionPlan, ultimaCosecha y FOB por cultivo sin arrastrar precios; Cosecha refresca FOB y lee ultimaCosecha', () => {
  // 1. Economía: ecBuildInputsDesdeLote hereda fertilizacion real de nutricionPlan y FOB del cultivo activo (sin arrastrar Soja al pasar a Maíz)
  const ecCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    EC_COSTOS_BASE: {
      Soja: { semilla: 90, fertil: 65, agroquim: 85, siembra: 40, cosecha: 65, otros: 25 },
      'Maíz': { semilla: 180, fertil: 140, agroquim: 90, siembra: 45, cosecha: 85, otros: 30 }
    },
    EC_COSECHA_INFO: { Soja: { mes: 'May', spreadHist: -10 }, 'Maíz': { mes: 'Abr', spreadHist: -8 } },
    EC_REND_BASE: { Soja: 3.5, 'Maíz': 9.0 },
    amGetPrecioGranoSync: (c) => c === 'Maíz' ? { disponible: 195, fob: 215 } : { disponible: 310, fob: 410 },
    $: () => null,
    gv: () => '',
    gi: () => 0,
    document: { getElementById: () => null },
    window: null,
  };
  ecCtx.window = ecCtx;
  vm.createContext(ecCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/economia.js'), 'utf8'), ecCtx);

  const loteMaiz = {
    id: 'l-mz',
    data: {
      cultivo: 'Maíz',
      superficie: 120,
      nutricionPlan: { cultivo: 'Maíz', costoTotal: 198.4 },
      ultimaCosecha: { cultivo: 'Maíz', rindeTha: 10.2, precioUsdTon: 205 }
    }
  };
  const inpMz = ecCtx.ecBuildInputsDesdeLote(loteMaiz);
  assert.equal(inpMz.cult, 'Maíz');
  assert.equal(inpMz.fertil, 198, 'debe heredar costoTotal real del plan nutricional');
  assert.equal(inpMz.fertilFuente, 'Plan Nutrición');
  assert.equal(inpMz.rend, 10.2, 'debe heredar rinde real de ultimaCosecha');
  assert.equal(inpMz.precioDisp, 205, 'debe usar precio real de ultimaCosecha o FOB de Maíz');

  const loteSoja = { id: 'l-sj', data: { cultivo: 'Soja', superficie: 80, rendimientoObjetivo: 4.1 } };
  const inpSj = ecCtx.ecBuildInputsDesdeLote(loteSoja);
  assert.equal(inpSj.cult, 'Soja');
  assert.equal(inpSj.precioDisp, 310, 'al cambiar a Soja debe tomar FOB de Soja (310), nunca el del lote anterior');

  // 2. Cosecha: heredarContextoLote lee ultimaCosecha y actualiza precio FOB + retenciones al cambiar de lote
  const cosSrc = fs.readFileSync(path.join(ROOT, 'js/cosecha.js'), 'utf8');
  assert.ok(cosSrc.includes('d.ultimaCosecha') && cosSrc.includes('amGetPrecioGranoSync') && cosSrc.includes('cosechaAnalisis'));
});


test('Paquete 4 (v236): Hub/Monitoreo v2 sin duplicar ENSO, Parte Semanal 1 clic con _hidricoLive, IA con memoria completa y NDVI instantaneo', () => {
  // 1. clientes.js: usa _hidricoLive, otsPendientes, ultimaCosecha y expone amConstruirParteLote
  const ls = makeStorage();
  const loteCli = {
    id: 'l-p4',
    nombre: 'El Coco',
    _hidricoLive: { pct: 58, aguaUtilMm: 74, capacidadUtilMm: 128 },
    _climaPulvLive: { estado: 'apto', label: 'Apto pulverizar', vientoKmh: 8, hrPct: 60, deltaT: 5.5 },
    data: {
      clienteId: 'cli-1',
      clienteNombre: 'Estancia Sur',
      cultivo: 'Soja',
      superficie: 110,
      ordenesTrabajo: [{ id: 'OT-500', estado: 'enviada' }],
      ultimaCosecha: { cultivo: 'Trigo', rindeTha: 4.3, extraccionNpk: { N_kgHa: 90, P_kgHa: 18, K_kgHa: 21, S_kgHa: 9 } },
      ambientesRinde: { cultivoOrigen: 'Trigo', promedioTha: 4.3, cvPct: 19, zonas: { alta: { pctSup: 33, rindeTha: 5.2 }, media: { pctSup: 34, rindeTha: 4.3 }, baja: { pctSup: 33, rindeTha: 3.4 } } },
      nutricionPlan: { cultivo: 'Soja', rendimiento: 4.0, costoTotal: 112, resultados: { P: { kgFert: 100, fertNombre: 'MAP' } } }
    }
  };
  const cliCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: ls,
    AM_LOTES: [loteCli],
    amGetLoteActivo: () => loteCli,
    amRadarEvaluarLote: () => ({ nivel: 'remoto', motivo: '1 OT pendiente', accion: { label: 'Confirmar OT' } }),
    document: { getElementById: () => null },
    window: null,
  };
  cliCtx.window = cliCtx;
  vm.createContext(cliCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/clientes.js'), 'utf8'), cliCtx);
  ls.setItem('am_clientes_v1_u1', JSON.stringify([{ id: 'cli-1', nombre: 'Estancia Sur', telefono: '549345000000' }]));
  cliCtx.AM_SESION = { id: 'u1' };
  const resCli = cliCtx.amClienteConstruirResumen('cli-1');
  assert.equal(resCli.filas[0].aguaPct, '58%', 'debe leer agua viva _hidricoLive en lugar de calcKeys viejos');
  assert.equal(resCli.filas[0].otsPendientes, 1);
  assert.ok(resCli.filas[0].ultimaCosecha.includes('Trigo 4.3 t/ha'));
  const parteLote = cliCtx.amConstruirParteLote('l-p4');
  assert.equal(parteLote.aguaPct, '58%');
  assert.equal(parteLote.pulv, 'Apto pulverizar');

  // 2. asistente.js: iaConstruirContexto inyecta _hidricoLive, _climaPulvLive, ultimaCosecha, ambientesRinde y nutricionPlan
  const iaCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    AM_LOTES: [loteCli],
    amGetLoteActivo: () => loteCli,
    $: () => null,
    gv: () => '',
    document: { getElementById: () => null, addEventListener() {} },
    window: null,
  };
  iaCtx.window = iaCtx;
  vm.createContext(iaCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/asistente.js'), 'utf8'), iaCtx);
  const ctxStr = vm.runInContext('iaConstruirContexto()', iaCtx);
  assert.ok(ctxStr.includes('TELEMETRÍA HÍDRICA VIVA') && ctxStr.includes('58%'));
  assert.ok(ctxStr.includes('VENTANA DE PULVERIZACIÓN ACTUAL') && ctxStr.includes('Apto pulverizar'));
  assert.ok(ctxStr.includes('ÚLTIMA COSECHA CERRADA') && ctxStr.includes('Trigo'));
  assert.ok(ctxStr.includes('AMBIENTACIÓN POR MAPA DE RENDIMIENTO') && ctxStr.includes('CV espacial: 19%'));
  assert.ok(ctxStr.includes('PLAN NUTRICIONAL ACTIVO') && ctxStr.includes('USD 112/ha'));

  // 3. Contratos de dashboard-lotes.js, mapa-ndvi.js y siembra-apis.js
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('dl-hub-kpis') && dlSrc.includes('dl-cli-report-bar') && dlSrc.includes('amParteSemanalLoteWhatsApp'));
  assert.ok(!dlSrc.includes('ENSO de campania</div>'), 'no debe duplicar el bloque crudo ENSO de campania en Monitoreo');
  const satSrc = fs.readFileSync(path.join(ROOT, 'js/mapa-ndvi.js'), 'utf8');
  assert.ok(satSrc.includes('satEmitirOTFocos') && satSrc.includes('lote.data.ndviSeguimiento'));
  const apiSrc = fs.readFileSync(path.join(ROOT, 'js/siembra-apis.js'), 'utf8');
  assert.ok(apiSrc.includes('AM_SB.auth.getSession'));
});


test('Paquete 5 (v237): Plagas sin mojibake y Maiz estacional, Rotacion por lote, Maquinaria->Operativa, Cultivares Cebada/Sorgo e Historial sin bug 10x', () => {
  // 1. Plagas: sin mojibake de sorgo, clave spodoptera_soja, normaliza tildes de Maíz y formulaciones insecticidas reales
  const plSrc = fs.readFileSync(path.join(ROOT, 'js/plagas.js'), 'utf8');
  assert.ok(!plSrc.includes('ðŸŒ¾') && !plSrc.includes('ðŸ ›'), 'no debe haber emojis mojibake en Sorgo');
  assert.ok(plSrc.includes('spodoptera_soja:'), 'PLAGAS_ESTACIONAL.soja debe coincidir con PESTS.soja');
  assert.ok(plSrc.includes("normalize('NFD')") && plSrc.includes("formSugerida"));
  const pulvSrc = fs.readFileSync(path.join(ROOT, 'js/pulverizacion.js'), 'utf8');
  assert.ok(pulvSrc.includes("Lambda-cialotrina 5%") && pulvSrc.includes("sigla: 'CS'"));

  // 2. Rotación expone rotCargarLoteActivo y nav.js la invoca al cambiar a rotacion
  const rotSrc = fs.readFileSync(path.join(ROOT, 'js/rotacion.js'), 'utf8');
  const navSrc = fs.readFileSync(path.join(ROOT, 'js/nav.js'), 'utf8');
  assert.ok(rotSrc.includes('window.rotCargarLoteActivo') && rotSrc.includes("'Cebada→Girasol'"));
  assert.ok(navSrc.includes("mod === 'rotacion'") && navSrc.includes('rotCargarLoteActivo'));

  // 3. Maquinaria persiste ancho/vel/efic/modelo y siembra-planificacion la lee
  const mqSrc = fs.readFileSync(path.join(ROOT, 'js/maquinaria.js'), 'utf8');
  const spSrc = fs.readFileSync(path.join(ROOT, 'js/siembra-planificacion.js'), 'utf8');
  assert.ok(mqSrc.includes('lote.data.maquinaria.ancho = a') && mqSrc.includes('hs > 0 ? hd / hs : 0'));
  assert.ok(spSrc.includes('var mq = lote && lote.data && lote.data.maquinaria'));

  // 4. Cultivares incluye Cebada y Sorgo con ventanas propias
  const cvCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    $: () => null,
    gv: () => 'Cebada',
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    window: null,
  };
  cvCtx.window = cvCtx;
  vm.createContext(cvCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cultivares.js'), 'utf8'), cvCtx);
  assert.ok(vm.runInContext('Array.isArray(CV_DB.Cebada) && CV_DB.Cebada.length >= 4', cvCtx));
  assert.ok(vm.runInContext('Array.isArray(CV_DB.Sorgo) && CV_DB.Sorgo.length >= 4', cvCtx));
  const ventCebEne = vm.runInContext("cvInferirTipoSiembra('Cebada', new Date(2026, 0, 15))", cvCtx);
  assert.equal(ventCebEne.enVentana, false, 'Cebada en enero debe quedar fuera de ventana');
  const ventSorNov = vm.runInContext("cvInferirTipoSiembra('Sorgo', new Date(2026, 10, 15))", cvCtx);
  assert.equal(ventSorNov.enVentana, true, 'Sorgo en noviembre debe estar en ventana');

  // 5. Historial de campañas: no multiplica 10x el precio y compara delta cols[i] vs cols[i+1]
  const hcSrc = fs.readFileSync(path.join(ROOT, 'js/historial-campanas.js'), 'utf8');
  assert.ok(hcSrc.includes('rawTon > 80 ? Math.round((rawTon / 10) * 100) / 100') && hcSrc.includes('cols[i + 1].data'));
  assert.ok(hcSrc.includes('ld.ultimaCosecha'));
});


test('Paquete 6 (v238): PDFs sanitizan emojis WinAnsi, Informe Cierre guarda decisiones, sw.js precache completo, campo.html checklist y timeouts API', () => {
  const pdfSrc = fs.readFileSync(path.join(ROOT, 'js/pdf.js'), 'utf8');
  const pdfModSrc = fs.readFileSync(path.join(ROOT, 'js/pdf-modulo.js'), 'utf8');
  assert.ok(pdfSrc.includes('_amPdfSanitize') && pdfSrc.includes('parseFloat(compV) > 2') && pdfSrc.includes('amGetLoteActivo'));
  assert.ok(pdfModSrc.includes('_amPdfSanitize'));

  const icSrc = fs.readFileSync(path.join(ROOT, 'js/informe-cierre.js'), 'utf8');
  assert.ok(icSrc.includes('decisiones      : Array.isArray(est.decisiones)') && icSrc.includes('amGetLoteActivo'));

  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(!htmlSrc.includes('P disponible y K solo existen en lab'));
  assert.ok(!htmlSrc.includes('P y K solo se calculan si cargaste un análisis de laboratorio'));
  assert.ok(htmlSrc.includes('Imágenes satelitales') && htmlSrc.includes('Evolución observada'));

  const campoSrc = fs.readFileSync(path.join(ROOT, 'campo.html'), 'utf8');
  assert.ok(campoSrc.includes('prod-chk') && campoSrc.includes('cf-copy-btn') && campoSrc.includes('buildConfirmMsg()'));

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const swAssets = [...swSrc.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  const missingOnDisk = swAssets.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  assert.deepEqual(missingOnDisk, [], 'todos los assets en sw.js deben existir en disco');
  assert.ok(swAssets.includes('js/cierre-campana.js') && swAssets.includes('js/score-cultivares.js') && swAssets.includes('js/densidad-retaa.js'));

  const ensoApi = fs.readFileSync(path.join(ROOT, 'api/enso.js'), 'utf8');
  const wxApi = fs.readFileSync(path.join(ROOT, 'api/weather.js'), 'utf8');
  assert.ok(ensoApi.includes('AbortController') && wxApi.includes('AbortController'));
});


test('Sprint A (v239): api/_guard protege CORS y rate limit en los 5 endpoints, sin bcra_token en storage y bump script valido', () => {
  const guard = require(path.join(ROOT, 'api', '_guard.js'));
  guard._resetRateLimits();
  assert.equal(guard.isAllowedOrigin('https://agromotor.com.ar'), true);
  assert.equal(guard.isAllowedOrigin('https://agromotor-preview.vercel.app'), true);
  assert.equal(guard.isAllowedOrigin('http://127.0.0.1:8787'), true);
  assert.equal(guard.isAllowedOrigin('https://evil-scraper.example'), false);

  const mockRes = () => {
    const headers = {};
    let code = 200, body = null;
    return {
      headers,
      get code() { return code; },
      get body() { return body; },
      setHeader(k, v) { headers[k] = v; },
      status(c) { code = c; return this; },
      json(b) { body = b; return this; },
      end() { return this; }
    };
  };

  // Bloquea origen no autorizado con 403
  const rBad = mockRes();
  const okBad = guard.applyApiGuard({ method: 'GET', headers: { origin: 'https://malicioso.xyz' } }, rBad, { bucket: 't1', maxPerMin: 2 });
  assert.equal(okBad, false);
  assert.equal(rBad.code, 403);

  // Aplica rate limit por IP (permite 2, bloquea 3ra con 429)
  const reqOk = { method: 'GET', headers: { origin: 'https://agromotor.com.ar', 'x-forwarded-for': '190.1.2.3' } };
  assert.equal(guard.applyApiGuard(reqOk, mockRes(), { bucket: 't2', maxPerMin: 2 }), true);
  assert.equal(guard.applyApiGuard(reqOk, mockRes(), { bucket: 't2', maxPerMin: 2 }), true);
  const rLim = mockRes();
  assert.equal(guard.applyApiGuard(reqOk, rLim, { bucket: 't2', maxPerMin: 2 }), false);
  assert.equal(rLim.code, 429);

  // Todos los 5 endpoints serverless usan applyApiGuard
  ['weather.js', 'soil.js', 'market.js', 'enso.js', 'ndvi.js'].forEach((f) => {
    const apiSrc = fs.readFileSync(path.join(ROOT, 'api', f), 'utf8');
    assert.ok(apiSrc.includes('applyApiGuard'), f + ' debe usar applyApiGuard');
  });

  // cosecha.js no lee ni guarda bcra_token en storage; login.js sin TODO vencido
  const cosSrc = fs.readFileSync(path.join(ROOT, 'js', 'cosecha.js'), 'utf8');
  assert.ok(!cosSrc.includes("localStorage.getItem('bcra_token')") && !cosSrc.includes("sessionStorage.setItem('bcra_token'"));
  const logSrc = fs.readFileSync(path.join(ROOT, 'js', 'login.js'), 'utf8');
  assert.ok(!logSrc.includes('TODO: eliminar el 1'));
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'bump-version.js')));
});


test('Sprint B (v240): Importador KML/GeoJSON multi-lote, Buscador en Mis Lotes, FAB Recorrida, GPS mapa y Touch mobile', async () => {
  // 1. lote-nuevo.js parsea KML multi-polígono con hectáreas y centroides + GeoJSON FeatureCollection
  const lnCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    TextDecoder, Uint8Array, DataView, ArrayBuffer, Promise,
    document: { getElementById: () => null, createElement: () => ({}), addEventListener() {} },
    window: null,
  };
  lnCtx.window = lnCtx;
  vm.createContext(lnCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/lote-nuevo.js'), 'utf8'), lnCtx);

  const sampleKml = `<?xml version="1.0" encoding="UTF-8"?>
  <kml xmlns="http://www.opengis.net/kml/2.2"><Document>
    <Placemark><name>El Coco Norte</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
      -58.020,-31.390,0 -58.010,-31.390,0 -58.010,-31.385,0 -58.020,-31.385,0 -58.020,-31.390,0
    </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    <Placemark><name>La Loma Sur</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
      -58.030,-31.395,0 -58.022,-31.395,0 -58.022,-31.391,0 -58.030,-31.391,0 -58.030,-31.395,0
    </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
  </Document></kml>`;
  const kmlItems = await lnCtx.amParseLotesArchivoGeo(sampleKml, 'campo_hernan.kml');
  assert.equal(kmlItems.length, 2, 'debe extraer los 2 lotes del KML');
  assert.equal(kmlItems[0].nombre, 'El Coco Norte');
  assert.ok(kmlItems[0].ha > 40 && kmlItems[0].ha < 70, 'debe calcular hectáreas geodésicas realistas');
  assert.equal(kmlItems[0].geojson.geometry.type, 'Polygon');

  const sampleGj = JSON.stringify({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { name: 'Lote GeoJSON' },
      geometry: { type: 'Polygon', coordinates: [[[-61.61,-32.76],[-61.60,-32.76],[-61.60,-32.75],[-61.61,-32.75],[-61.61,-32.76]]] }
    }]
  });
  const gjItems = await lnCtx.amParseLotesArchivoGeo(sampleGj, 'lotes.geojson');
  assert.equal(gjItems.length, 1);
  assert.equal(gjItems[0].nombre, 'Lote GeoJSON');
  assert.ok(gjItems[0].ha > 80 && gjItems[0].ha < 130);

  // 2. Buscador en dashboard-lotes.js, GPS en mapa-ndvi.js, FAB + inputmode en app.html y touch >= 44px en CSS
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('dl-search-lotes') && dlSrc.includes('_dlFiltrarTextoLive'));
  const satSrc = fs.readFileSync(path.join(ROOT, 'js/mapa-ndvi.js'), 'utf8');
  assert.ok(satSrc.includes('satToggleGPS') && satSrc.includes('watchPosition') && satSrc.includes('_pointInRing'));
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('am-fab-recorrida') && htmlSrc.includes('inputmode="decimal"'));
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/unified-ux.css'), 'utf8');
  assert.ok(cssSrc.includes('.am-fab-recorrida') && cssSrc.includes('min-height: 44px'));
});

test('Sprint C (v241): Sistema Visual Unificado Dark Executive en modulos core y graficos adaptativos', () => {
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/unified-ux.css'), 'utf8');
  // Tokens Dark Executive y escala tipográfica unificada
  assert.ok(cssSrc.includes('--am-exec-card:') && cssSrc.includes('--am-exec-ink:'));
  assert.ok(cssSrc.includes('--text-xs:') && cssSrc.includes('--text-sm:') && cssSrc.includes('--text-base:') && cssSrc.includes('--text-lg:'));
  // Cobertura unificada de los 5 módulos core
  ['#mod-nutricion', '#mod-hidrico', '#mod-economia', '#mod-pulverizacion', '#mod-suelo'].forEach((id) => {
    assert.ok(cssSrc.includes(id), `unified-ux.css debe cubrir ${id}`);
  });
  // FAB de Recorrida se oculta automáticamente en Bitácora y Asistente IA
  assert.ok(cssSrc.includes('body:has(#mod-bitacora.active) #am-fab-recorrida'));
  assert.ok(cssSrc.includes('body:has(#mod-asistente.active) #am-fab-recorrida'));

  // Tarjetas dinámicas de Nutrición tienen clases semánticas Dark Executive
  const nutSrc = fs.readFileSync(path.join(ROOT, 'js/nutricion.js'), 'utf8');
  ['nc-cosecha-chip', 'nc-suelo-cell', 'nc-suelo-val', 'nc-nut-card', 'nc-kpi-cell', 'nc-met-box'].forEach((cls) => {
    assert.ok(nutSrc.includes(cls), `nutricion.js debe incluir clase semántica ${cls}`);
  });

  // Gráficos Chart.js de Hídrico y Economía adaptan ejes y tooltips a Dark Executive
  const ghSrc = fs.readFileSync(path.join(ROOT, 'js/graficos-hidrico.js'), 'utf8');
  const geSrc = fs.readFileSync(path.join(ROOT, 'js/graficos-economia.js'), 'utf8');
  assert.ok(ghSrc.includes("classList.contains('dl-en-modulo')"), 'graficos-hidrico.js debe adaptar colores a dl-en-modulo');
  assert.ok(geSrc.includes("classList.contains('dl-en-modulo')"), 'graficos-economia.js debe adaptar colores a dl-en-modulo');
});

test('Cultivares v2 (v242): Decision Engine sin NaN, Match ENSO/Agua/Malezas, Mix GM, Cultivar Propio y Comparador 3x', () => {
  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', checked: false, style: {}, dataset: {},
        classList: {
          _s: new Set(),
          add(c) { this._s.add(c); },
          remove(c) { this._s.delete(c); },
          toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
          contains(c) { return this._s.has(c); }
        },
        addEventListener() {},
        scrollIntoView() {},
        getAttribute() { return ''; }
      };
    }
    return els[id];
  };

  const lote = {
    id: 'l-cv2',
    nombre: 'El Coco',
    _hidricoLive: { pct: 62 },
    data: {
      cultivo: 'Soja',
      superficie: 100,
      coord: '-31.39,-58.02',
      malezas: [{ nombre: 'Yuyo colorado resistente' }],
      planificacionSiembra: { verano: { rendimientoObjetivo: 4.0 } }
    }
  };
  let saved = 0;
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Set, parseFloat, parseInt, isNaN, isFinite,
    setTimeout: (fn) => fn(),
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { saved++; },
    amGrupoPorCultivo: (c) => (c === 'Trigo' || c === 'Cebada') ? 'invierno' : 'verano',
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 95, temporada: 'Oct-Nov-Dic' }),
    parsCoord: (txt) => txt.split(',').map(Number),
    amBitacoraAgregar: () => {},
    amToast: () => {},
    document: {
      getElementById: getEl,
      querySelectorAll: () => [],
      createElement: () => ({}),
      body: { classList: { contains: () => true } }
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cultivares.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cultivares-extra.js'), 'utf8'), ctx);

  // 1. Cero NaN cuando PMS está vacío
  getEl('cv-cultivo').value = 'Soja';
  getEl('cv-retaa-dens-edit').value = '78';
  getEl('cv-calc-pms').value = '';
  getEl('cv-calc-pg').value = '95';
  getEl('cv-calc-logro').value = '85';
  ctx.cvCalcularEquivalenciaSemilla();
  assert.ok(!getEl('cv-calc-result').innerHTML.includes('NaN'), 'Nunca debe mostrar NaN pl/m2');
  assert.equal(getEl('cv-calc-result').innerHTML, '—');

  // 2. Con PMS válido calcula pl/m2, semillas/m lineal y bolsas totales para 100 ha
  getEl('cv-calc-pms').value = '155';
  getEl('ds-surco').value = '0.52';
  ctx.cvCalcularEquivalenciaSemilla();
  assert.match(getEl('cv-calc-result').innerHTML, /pl\/m²/);
  assert.match(getEl('cv-calc-sem-m').textContent, /sem\/m/);
  assert.match(getEl('cv-calc-bolsas').textContent, /bolsas/);

  // 3. Match Score premia sanidad en El Niño + malezas compatibles y Spiroplasma Alta en Maíz tardío
  const matEnlist = { nombre: 'DM 56E24 CE', gm: 'V largo', tec: 'Conkesta E3', rend: 111, est: 'A', san: 5, camp: 3 };
  const matSimple = { nombre: 'NS 5959 IPRO', gm: 'V largo', tec: 'IPRO', rend: 107, est: 'B', san: 3, camp: 2 };
  const sc1 = ctx.cvCalcularMatchScore(matEnlist, { cultivo: 'Soja', gmsRecom: ['V largo'], gmsFinal: ['V largo'], enso: { fase: 'nino' }, aguaPct: 62, malezas: { tieneResistentes: true } });
  const sc2 = ctx.cvCalcularMatchScore(matSimple, { cultivo: 'Soja', gmsRecom: ['V largo'], gmsFinal: ['V largo'], enso: { fase: 'nino' }, aguaPct: 62, malezas: { tieneResistentes: true } });
  assert.ok(sc1 > sc2 + 10, 'Enlist+Sanidad 5 debe superar ampliamente en El Niño con malezas resistentes');

  // 4. Mix Multi-Cultivar y Cultivar Propio persisten en el lote
  ctx.cvUsarCultivarEnLote('DM 56E24 CE', 'Don Mario', 'V largo', 'Conkesta E3', 'Soja');
  ctx.cvAgregarAlMix('ACA 5020 STS', 'ACA', 'V corto', 'STS', 'Soja');
  assert.equal(lote.data.planificacionSiembra.verano.cultivarElegido.nombre, 'DM 56E24 CE');
  assert.equal(lote.data.planificacionSiembra.verano.cultivarMix.nombre, 'ACA 5020 STS');
  assert.equal(lote.data.planificacionSiembra.verano.mixPctPrincipal, 60);

  getEl('cv-prop-nombre').value = 'DM 49R19 Propia';
  getEl('cv-prop-empresa').value = 'Don Mario';
  getEl('cv-prop-gm').value = 'IV largo';
  getEl('cv-prop-tec').value = 'RR';
  assert.equal(ctx.cvGuardarCultivarPropio(), true);
  assert.equal(lote.data.cultivaresPropios[0].nombre, 'DM 49R19 Propia');

  // 5. Comparador soporta 3 cultivares con floración estimada por GM
  getEl('cv-fecha').value = '2026-10-20';
  ctx.cvAgregarComparador('DM 56E24 CE');
  ctx.cvAgregarComparador('ACA 5020 STS');
  ctx.cvAgregarComparador('NS 5959 IPRO');
  assert.ok(getEl('cv-comp-content').innerHTML.includes('Opción C') && getEl('cv-comp-content').innerHTML.includes('Floración est.'));

  // 6. Contratos UI Dark Executive y filtros visibles en app.html y css
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('cv-prio-chips') && htmlSrc.includes('cv-tec-chips') && htmlSrc.includes('cv-search-input'));
  assert.ok(!htmlSrc.includes('Filtros adicionales ocultos'));
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/unified-ux.css'), 'utf8');
  assert.ok(cssSrc.includes('body.dl-en-modulo #mod-cultivares') && cssSrc.includes('.cv-rank-grid'));
  assert.ok(saved >= 3);
});

test('Nutricion v2 (v243): tablas INTA kg/t, P2O5/P exacto, descuento N del MAP, Zinc automatico, sin Drive ID y ENSO critico', async () => {
  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', style: {}, dataset: {},
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, toggle(c,f){ if(f)this._s.add(c); else this._s.delete(c); }, contains(c){return this._s.has(c);} },
        scrollIntoView() {}, focus() {}, select() {}
      };
    }
    return els[id];
  };

  const lote = {
    id: 'coco-nut',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      planificacionSiembra: { verano: { cultivo: 'Maíz', rendimientoObjetivo: 8.9 } },
      ultimaCosecha: { cultivo: 'Soja', rindeTha: 4.2, extraccionNpk: { P_kgHa: 25.2, N_kgHa: 84, S_kgHa: 16.8, K_kgHa: 76 } }
    }
  };
  let otPayload = null;
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite, Promise,
    localStorage: makeStorage(),
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => {},
    amGetPrecioGranoSync: (c) => ({ disponible: c === 'Maíz' ? 195 : 295, fuente: 'MAGyP' }),
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 90, temporada: 'Dic-Ene-Feb' }),
    amOTAbrirModal: (p) => { otPayload = p; },
    amToast: () => {},
    _sueloDatos: {
      ph: { valor: 5.6, fuente: 'soilgrids' },
      mo: { valor: 7.26, fuente: 'soilgrids' },
      da: { valor: 1.37, fuente: 'soilgrids' },
      p:  { valor: 18.0, fuente: 'db' },
      k:  { valor: 195.0, fuente: 'db' },
      zn: { valor: 1.0, fuente: 'db' },
    },
    document: { getElementById: getEl, querySelectorAll: () => [] },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/surco-guardrails.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/nutricion.js'), 'utf8'), ctx);

  // 1. Tablas reales kg/t (no 120/22/8 por hectárea)
  assert.equal(ctx.CULTIVO_DB.Maiz.ext.N.grano, 15);
  assert.equal(ctx.CULTIVO_DB.Maiz.ext.P2O5.grano, 7.5);
  assert.equal(ctx.CULTIVO_DB.Maiz.ext.S.grano, 1.5);

  // 2. Precio heredado propio del cultivo activo (Maíz = 195, NO 290 de Soja)
  getEl('nc-fuente-n').value = 'urea';
  getEl('nc-fuente-p').value = 'map';
  getEl('nc-fuente-s').value = 'yeso';
  getEl('nc-fuente-k').value = 'kcl';
  ctx.ncActualizar();
  assert.equal(Number(getEl('nc-precio-grano').value), 195);

  // 3. Ejecutar plan completo en escenario El Coco (11.1 ha, Maíz 8.9 t/ha)
  getEl('nc-rend-obj').value = '8.9';
  getEl('nc-sup').value = '11.1';
  await ctx.ncPlanCalcular();

  const res = ctx._ncPlanResultados;
  assert.ok(res && res.P && res.N && res.S && res.Zn, 'Debe calcular N, P, S y activar Zn con Zn=1.0 ppm');
  // P elemental -> MAP usa 22.7% P (52% P2O5), nunca 52% P
  assert.ok(Math.abs(res.P.kgFert - Math.round(res.P.dosisP2O5 / 0.52)) <= 2, 'MAP debe calcularse con P2O5/0.52');
  // Descuento automático del 11% N aportado por MAP
  assert.ok(res.N.notaCruzada.includes('MAP'), 'N debe descontar el aporte cruzado de N del MAP');
  // Azufre razonable (nunca 191 kg/ha de SuMag)
  assert.ok(res.S.dosisRec <= 25, 'Dosis de S en Maíz 8.9 t/ha debe ser agronómicamente realista');
  // HTML renderizado sin Drive ID, sin "0 t", sin "USD 2k" y con 1 solo bloque de seguridad
  const htmlPlan = getEl('nc-plan-resultado').innerHTML;
  assert.ok(!htmlPlan.includes('Drive:'), 'Nunca exponer ID privado de Google Drive');
  assert.ok(!htmlPlan.includes('0 t MAP'), 'Lotes chicos deben mostrar kg reales, no 0 t');
  assert.ok(htmlPlan.includes('1️⃣ A la siembra') && htmlPlan.includes('2️⃣ Refertilización'));
  // OT de fertilización funciona con resultados en formato Objeto
  ctx.ncEmitirOTFert();
  assert.ok(otPayload && otPayload.productos.length >= 3, 'ncEmitirOTFert debe abrir OT con los productos del plan');
  // Balance post-cosecha muestra N mineralizable est. (nunca sg.n*1000 = 2690 kg/ha) y P Bray post-cosecha
  ctx._sgDatos = { ph: 5.6, n: 2.69, da: 1.37, p: 18.0 };
  ctx.ncBalanceCalcular({ scroll: false });
  const htmlBal = getEl('nc-balance-resultado').innerHTML;
  assert.ok(!htmlBal.includes('2690 kg/ha'), 'No debe convertir g/kg * 1000 en kg/ha');
  assert.ok(htmlBal.includes('N mineralizable est.') && htmlBal.includes('P Bray est. post-cosecha'));

  // 4. ENSO crítico para Maíz sembrado oct 2027 no cae en Jun-Jul-Ago
  const enso = require(path.join(ROOT, 'js/enso.js'));
  const oldLs = global.localStorage;
  global.localStorage = makeStorage();
  global.localStorage.setItem('am_enso_probabilidades_v1', JSON.stringify({
    ts: Date.now(), issued: 'Sep 2026',
    rows: [
      { season:'OND', label:'Oct-Nov-Dic', year:2026, centralMonth:11, nina:0, neutro:0, nino:100, dominante:'nino', confianza:100 },
      { season:'DJF', label:'Dic-Ene-Feb', year:2027, centralMonth:1,  nina:0, neutro:0, nino:100, dominante:'nino', confianza:100 },
      { season:'MJJ', label:'May-Jun-Jul', year:2027, centralMonth:6,  nina:20, neutro:61, nino:19, dominante:'neutro', confianza:61 },
    ]
  }));
  try {
    const outEnso = enso.ensoGetOutlookCampania ? enso.ensoGetOutlookCampania('Maíz', '2027-10-08') : null;
    if (outEnso) assert.equal(outEnso.season, 'DJF', 'Período crítico de Maíz oct 2027 debe emparejar Dic-Ene-Feb, no invierno');
  } finally {
    global.localStorage = oldLs;
  }
});

test('Suelo v2 (v245): USDA textura real, Saxton-Rawls, 6 KPIs, triangulo SVG, Lab>Sat y diagnostico pH sin contradicciones', () => {
  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', style: {},
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);} },
        addEventListener() {}
      };
    }
    return els[id];
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      body: { classList: { add(){}, remove(){}, contains(){return true;} } },
      documentElement: { classList: { remove(){} } }
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/nav.js'), 'utf8'), ctx);

  // 1. Textura USDA real (60% arena, 22% limo, 17% arcilla -> Franco Arenoso)
  assert.equal(ctx.sueloClasificarUSDA(60, 22, 17), 'Franco Arenoso');
  assert.equal(ctx.sueloClasificarUSDA(20, 30, 50), 'Arcilloso');

  // 2. Saxton & Rawls física hídrica
  const hid = ctx.sueloEstimarHidrica(60, 17, 4.5);
  assert.ok(hid.ccPct > hid.pmpPct && hid.auMmM >= 80 && hid.auMmM <= 220 && hid.drenaje === 'Rápido');

  // 3. Render completo sobre escenario El Coco (pH 5.6, MO 7.3%, Arena 60, Limo 22, Arcilla 17, Zn 1.0)
  ctx._sueloDatos = {
    ph: { valor: 5.6, fuente: 'soilgrids' },
    mo: { valor: 7.3, fuente: 'soilgrids' },
    p:  { valor: 18.0, fuente: 'db' },
    k:  { valor: 195, fuente: 'db' },
    zn: { valor: 1.0, fuente: 'db' },
  };
  ctx.renderSueloModulo({ ph: 5.6, soc: 42.1, n: 2.69, da: 1.37, cec: 24.4, sand: 60, silt: 22, clay: 17, textura: 'Molisol', p: 18, k: 195, zn: 1.0 });

  assert.ok(getEl('suelo-kpi-grid').innerHTML.includes('Salud Edáfica') && getEl('suelo-kpi-grid').innerHTML.includes('Franco Arenoso'));
  assert.ok(getEl('suelo-textura-contenido').innerHTML.includes('<svg') && getEl('suelo-textura-contenido').innerHTML.includes('Franco Arenoso'));
  assert.ok(getEl('suelo-tabla').innerHTML.includes('suelo-tbl') && getEl('suelo-tabla').innerHTML.includes('Orden taxonómico regional: Molisol'));
  const alertasHtml = getEl('suelo-alertas').innerHTML;
  assert.ok(alertasHtml.includes('pH moderadamente ácido (5.6)') && alertasHtml.includes('CaCO₃'), 'pH 5.6 debe diagnosticarse como moderadamente ácido con encalado orientativo');
  assert.ok(!alertasHtml.includes('pH óptimo (5.6)'), 'pH 5.6 nunca debe diagnosticarse como óptimo');
  assert.ok(alertasHtml.includes('Abrir Nutrición'), 'Zn 1.0 ppm debe ofrecer acceso directo a Nutrición');

  // 4. Prioridad Laboratorio > Satélite en la tabla
  ctx._sueloDatos.ph = { valor: 6.4, fuente: 'laboratorio' };
  ctx.renderSueloModulo({ ph: 5.6, soc: 42.1, n: 2.69, da: 1.37, cec: 24.4, sand: 60, silt: 22, clay: 17, textura: 'Molisol' });
  assert.ok(getEl('suelo-tabla').innerHTML.includes('6.4') && getEl('suelo-tabla').innerHTML.includes('🔬 Lab'));

  // 5. Contratos app.html y siembra-apis.js
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('suelo-hero-bar') && htmlSrc.includes('id="lab-zn"'));
  assert.ok(htmlSrc.indexOf('id="lab-panel"') < htmlSrc.indexOf('id="suelo-resultado"'), 'Escáner IA y panel Lab deben estar arriba de los resultados');
});

test('Fenologia v2 (v246): cero error 503 en siembras 2027, cascada ERA5->NASA->Climatologia, ENSO v2, GM y Dark Executive', async () => {
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Set, URLSearchParams, parseFloat, parseInt, isNaN, isFinite, Promise,
    localStorage: makeStorage(),
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 92, temporada: 'Dic-Ene-Feb' }),
    // Simular caída total de ERA5 y NASA POWER HTTP 503
    fetch: async () => ({ ok: false, status: 503, statusText: 'Service Unavailable', json: async () => ({}) }),
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/fenologia.js'), 'utf8'), ctx);

  // 1. Maíz sembrado en 2027-10-08 con ambas APIs caídas (503) NO falla y entrega ciclo completo + riesgo crítico
  const res = await ctx.Fenologia.calcularFenologia({
    cultivo: 'maiz',
    fechaSiembra: '2027-10-08',
    lat: -31.39,
    lon: -58.02,
    duracionDias: 155,
    modo: 'planificacion',
    factorCiclo: 1.07,
    cultivarNombre: 'P2089 VYHR',
    cultivarGm: 'Tardío'
  });
  assert.equal(res.cultivo, 'maiz');
  assert.equal(res.faseENSO, 'niño');
  assert.equal(res.probENSO, 92);
  assert.ok(res.etapas.length >= 6, 'Debe calcular todos los estadios del ciclo');
  assert.ok(res.llegaMadurez, 'Debe alcanzar madurez fisiológica con climatología calibrada');
  assert.ok(res.riesgoCritico && res.riesgoCritico.inicioCritico && res.riesgoCritico.lluviaTotalMm > 100);
  assert.equal(res.fuentes.clima, 'Climatología regional AR');

  // 2. Validar sintaxis de script Fenología en app.html y controles v2 (Simulador + Cebada + Dark Executive)
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('fpSimularFechaOffset') && htmlSrc.includes('fpAplicarFechaSimuladaAlLote'));
  assert.ok(htmlSrc.includes('<option value="cebada">Cebada</option>'));
  const mScript = htmlSrc.match(/<!-- ══ FIN MÓDULO HISTORIAL DE CAMPAÑAS[\s\S]*?<script>([\s\S]*?)<\/script>/);
  assert.ok(mScript && mScript[1], 'Debe encontrar el script inline de Fenología');
  assert.doesNotThrow(() => new vm.Script(mScript[1]), 'El script inline de Fenología en app.html debe compilar sin SyntaxError');

  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/unified-ux.css'), 'utf8');
  assert.ok(cssSrc.includes('body.dl-en-modulo :is(#mod-fen-plan, #mod-fen-seg)') && cssSrc.includes('.fen-timeline'));
});

test('Balance Hidrico v2 (v247): Maiz sin tilde NO cae a Soja, Cebada, 3 escenarios ENSO, sin g/kg duplicado, graficos con herencia y proyeccion 2027', async () => {
  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', checked: false,
        dataset: {}, style: { display: '' },
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, toggle(c,f){if(f===undefined){this._s.has(c)?this._s.delete(c):this._s.add(c);}else{f?this._s.add(c):this._s.delete(c);}}, contains(c){return this._s.has(c);} },
        getContext: () => ({}),
        scrollIntoView() {},
        addEventListener() {}
      };
    }
    return els[id];
  };
  getEl('bh-rend-obj').value = '8.9';
  getEl('bh-agua-perfil').value = '62';
  getEl('bh-cap-max').value = '180';
  getEl('bh-precip-hist').value = '527';
  getEl('bh-enso').value = 'nino';
  getEl('bh-fecha').value = '2027-10-08';

  const loteElCoco = {
    id: 'lote-coco',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maiz',
      suelo: 'Molisol',
      coord: '-31.39, -58.02',
      fechaSiembraPlan: '2027-10-08',
      planificacionSiembra: { verano: { cultivo: 'Maíz', rendimientoObjetivo: 8.9 } }
    }
  };
  let savedCount = 0;
  let ncCalls = 0, ecCalls = 0;
  const listeners = {};
  const doc = {
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    dispatchEvent(ev) { (listeners[ev.type] || []).forEach(fn => fn(ev)); },
    body: { classList: { contains: () => true } }
  };

  let chartCalls = 0;
  function MockChart(_ctx, cfg) {
    chartCalls++;
    this.cfg = cfg;
    this.destroy = () => {};
  }

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Promise,
    parseFloat, parseInt, isNaN, isFinite, setTimeout, clearTimeout,
    AbortController: globalThis.AbortController,
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    localStorage: makeStorage(),
    document: doc,
    Chart: MockChart,
    $: getEl,
    gv: (id) => (getEl(id) ? getEl(id).value : ''),
    gi: (id) => parseFloat(getEl(id) ? getEl(id).value : '') || 0,
    _sgDatos: { n: 2.69, sand: 60, silt: 22, clay: 17, soc: 42.1 },
    sueloClasificarUSDA: () => 'Franco Arenoso',
    sueloEstimarHidrica: () => ({ ccPct: 24, pmpPct: 11, auMmM: 128, drenaje: 'Rápido' }),
    amGetLoteActivo: () => loteElCoco,
    amGetContextoCampania: () => ({ cultivoLabel: 'Maiz', suelo: 'Molisol', rendimientoObjetivo: loteElCoco.data.rendimientoObjetivo || 8.9, fechaSiembra: '2027-10-08' }),
    amGuardarLotesEstado: () => { savedCount++; },
    ncActualizar: () => { ncCalls++; },
    ecCalcular: () => { ecCalls++; },
    amEnsoGetProbabilidadesSync: () => ({ issued: 'October 2026', rows: [{ season: 'DJF', year: 2027, centralMonth: 1, label: 'Dic-Ene-Feb', dominante: 'nino', confianza: 98, nino: 98, neutro: 2, nina: 0 }] }),
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 98, temporada: 'Dic-Ene-Feb', season: 'DJF', nino: 98, neutro: 2, nina: 0 }),
    amEnsoRenderMonthlyOutlook: () => '<div class="am-enso-chart-wrap">outlook-v2</div>',
    fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    addEventListener() {},
    dispatchEvent() {},
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/enso.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/hidrico.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/graficos-hidrico.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cultivares-extra.js'), 'utf8'), ctx);

  // 1. Normalización sin tilde + Cebada + coeficientes calibrados INTA/FAO-56
  assert.equal(ctx.bhNormalizarCultivo('Maiz').key, 'Maíz');
  assert.equal(ctx.bhNormalizarCultivo('Maiz').cfg.critico, 'VT-R2 (floración)');
  assert.equal(ctx.bhNormalizarCultivo('Maiz').cfg.ky, 1.25);
  assert.equal(ctx.bhNormalizarCultivo('Maiz').cfg.mmPorTon, 65);
  assert.equal(ctx.bhNormalizarCultivo('Cebada').key, 'Cebada');
  assert.equal(ctx.bhNormalizarCultivo('Cebada').cfg.critico, 'Espigazón-floración');

  // 2. Ejecutar bhActualizar() sobre El Coco con 'Maiz' (sin tilde)
  ctx.bhActualizar();
  assert.equal(getEl('bh-lbl-cult').textContent, 'Maíz');
  assert.ok(getEl('bh-lbl-suelo').textContent.includes('Franco Arenoso'), 'Debe mostrar textura USDA real');
  assert.ok(getEl('bh-balance-tabla').innerHTML.includes('VT-R2 (floración)'), 'Maiz sin tilde debe mostrar VT-R2, nunca R3-R6 de Soja');
  assert.ok(!getEl('bh-balance-tabla').innerHTML.includes('R3-R6'), 'Nunca debe caer al fallback de Soja');
  assert.ok(getEl('bh-balance-tabla').innerHTML.includes('579 mm'), 'ETc calibrada de Maíz 8.9 t/ha debe ser 579 mm (65 mm/t)');
  assert.ok(getEl('bh-balance-tabla').innerHTML.includes('80%'), 'Franco Arenoso debe usar 80% de lluvia efectiva');
  assert.ok(getEl('bh-agua-chips').innerHTML.includes('Perfil medio 65%'), 'Debe mostrar chips de recarga a siembra');

  // 3. Sin g/kg duplicado, tarjeta Alcanzable clickeable y comparador de 3 escenarios ENSO
  const rendHtml = getEl('bh-rendimiento').innerHTML;
  assert.ok(!rendHtml.includes('g/kg g/kg') && getEl('bh-n-suelo').textContent === '2.69 g/kg');
  assert.ok(rendHtml.includes('is-clickable') && rendHtml.includes('bhAdoptarRendimientoObjetivo') && rendHtml.includes('Clic para usar como objetivo'), 'La tarjeta Alcanzable debe ser un botón clickeable e intuitivo');
  assert.ok(rendHtml.includes('La Niña') && rendHtml.includes('Neutro') && rendHtml.includes('El Niño') && rendHtml.includes('bh-enso-comp-grid'));

  // 4. Edición manual de #bh-precip NO se sobreescribe en bhActualizar()
  getEl('bh-precip').value = '690';
  getEl('bh-precip').dataset.userEdited = '1';
  ctx.bhActualizar();
  assert.equal(getEl('bh-precip').value, '690', 'Lluvia manual no debe ser pisada por bhActualizar');

  // 5. Adopción 1-clic de nuevo rendimiento objetivo con cascada a lote, Planificación, Nutrición, Economía y Bitácora
  ctx.bhAdoptarRendimientoObjetivo(7.8, 'alcanzable_nino');
  assert.equal(loteElCoco.data.rendimientoObjetivo, 7.8);
  assert.equal(loteElCoco.data.planificacionSiembra.verano.rendimientoObjetivo, 7.8);
  assert.equal(String(getEl('bh-rend-obj').value), '7.8');
  assert.equal(String(getEl('nc-rend-obj').value), '7.8');
  assert.equal(String(getEl('ec-rend').value), '7.8');
  assert.ok(savedCount >= 1 && ncCalls >= 1 && ecCalls >= 1, 'Debe persistir lote y recalcular Nutrición y Economía');
  assert.ok(getEl('bh-sync-banner').innerHTML.includes('Revisar Nutrición') && getEl('bh-sync-banner').innerHTML.includes('Revisar Economía'));

  // 6. ENSO v2 + amEnsoRenderDetailedPanel nunca deja 'actualizando...' ni muestra alerta crema 'Resolvé la ubicación'
  await ctx.amEnsoRenderDetailedPanel();
  assert.ok(getEl('enso-ts').textContent && !/actualizando/i.test(getEl('enso-ts').textContent), 'enso-ts nunca debe quedar trabado en actualizando...');
  assert.ok(getEl('enso-panel').innerHTML.includes('bh-enso-v2') && !getEl('enso-panel').innerHTML.includes('Resolvé la ubicación'));

  // 7. Stress Test y GDD leen cultivo activo (Maíz) y GDD floración oct-08 en Entre Ríos da Diciembre (~70 d), no Febrero
  ctx.bhStressTest();
  assert.ok(getEl('bh-stress').innerHTML.includes('Maíz') && getEl('bh-stress').innerHTML.includes('Ky=1.25'));
  ctx.bhCalcularGDD();
  assert.ok(getEl('bh-gdd').innerHTML.includes('Maíz') && getEl('bh-gdd').innerHTML.includes('base 8°C') && getEl('bh-gdd').innerHTML.includes('Diciembre'), 'Maíz sembrado 08/10 en Entre Ríos debe florecer en Diciembre (~70 días), no Febrero');

  // 8. Gráfico diario hereda coord en formato STRING ("-31.39, -58.02") del lote activo y simula siembra futura 2027
  const ghdCtx = ctx._ghdResolverContexto();
  assert.ok(Math.abs(ghdCtx.lat - (-31.39)) < 0.01 && Math.abs(ghdCtx.lon - (-58.02)) < 0.01, 'Debe parsear lote.data.coord como string');
  await ctx.ghDiarioRender();
  assert.ok(!getEl('ghd-loading').textContent.includes('módulo Siembra') && !getEl('ghd-loading').textContent.includes('Ubicá el lote'), 'No debe pedir ubicar el lote si tiene coord string');
  assert.equal(getEl('ghd-chart').style.display, 'block');
  assert.ok(getEl('ghd-stats').innerHTML.includes('bh-ghd-stats'));
  assert.ok(chartCalls >= 1, 'Debe renderizar el gráfico diario incluso en siembras futuras con fallback climatológico');

  // 8b. Gráfico por etapa prorratea exactamente al total de precipitación efectiva y ETc del diagnóstico
  getEl('bh-precip').value = '622';
  getEl('bh-rend-obj').value = '8.5';
  const calcEt = ctx._ghCalcularEtapas();
  const sumPrecEt = calcEt.etapas.reduce((s, e) => s + e.precEfec, 0);
  const sumEtcEt  = calcEt.etapas.reduce((s, e) => s + e.etcMm, 0);
  assert.equal(sumPrecEt, Math.round(622 * 0.80), 'La suma de barras azules debe coincidir al mm con la precipitación efectiva (498 mm)');
  assert.equal(sumEtcEt, Math.round(8.5 * 65), 'La suma de barras de ETc debe coincidir al mm con el requerimiento del cultivo (553 mm)');

  // 9. Contratos app.html y CSS
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="gh-hidrico-panel" style="display:block'), 'Gráfico por etapa debe iniciar visible');
  assert.ok(htmlSrc.includes('bh-met-details') && htmlSrc.includes('id="am-fuentes-health"'), 'Salud de fuentes debe vivir en details colapsable');
  assert.ok(htmlSrc.includes('id="ghd-source-badge"') && htmlSrc.includes('id="bh-agua-chips"'));
});

test('Planificacion v2.1 (v251): chip Hidrico/Ref.zona/Techo + link BH, Sorgo pre-apertura, Zona NEA/ER, % agua unificado y tarjetas vivas', () => {
  const lote = {
    id: 'l-coco',
    nombre: 'El Coco',
    _hidricoLive: { pct: 65, aguaUtilMm: 111 },
    data: {
      coord: '-31.39, -58.02',
      superficie: 11.1,
      suelo: 'Molisol',
      'sg-textura': 'Molisol',
      soilgrids: { sand: 60, silt: 22, clay: 17, ph: 5.6 },
      antecesor: 'Soja',
      planificacionSiembra: {
        verano: {
          cultivo: 'Maíz',
          fechaSiembraPlan: '2027-10-08',
          rendimientoObjetivo: 10.2,
          cultivarElegido: { nombre: 'P2089 VYHR', empresa: 'Pioneer', gm: 'Tardío' }
        }
      },
      calcKeys: {
        am_hidrico_agua_actual_mm: '62',
        am_hidrico_cap_max_mm: '171',
        am_hidrico_rend_alcanzable: '8.5',
        am_hidrico_cobertura_pct: '100',
        am_hidrico_cultivo: 'Maíz',
        am_hidrico_calculado_at: new Date().toISOString()
      }
    }
  };

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    AM_LOTES: [lote],
    AM_LOTE_ACTIVO: 'l-coco',
    amGetLoteActivo: () => lote,
    sueloClasificarUSDA: () => 'Franco Arenoso',
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 100, temporada: 'Dic-Ene-Feb', season: 'DJF', nino: 100, neutro: 0, nina: 0 }),
    CV_ZONAS: {
      pampeana_norte: { label: 'Pampeana Norte', latMin: -34.5, latMax: -31.0 },
      nea: {
        label: 'NEA · Entre Ríos', latMin: -34.0, latMax: -25.0,
        cultivos: {
          'Maíz':  { ventana: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', tardia:'1-dic al 15-dic' } },
          Soja:    { ventana: { primera:'1-oct al 30-nov', segunda:'1-dic al 15-ene' } },
          Girasol: { ventana: { primera:'1-oct al 15-nov' } },
          Sorgo:   { ventana: { primera:'1-nov al 15-dic', segunda:'16-dic al 15-ene' } }
        }
      }
    },
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/score-cultivares.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra-planificacion.js'), 'utf8'), ctx);

  // 1. Sorgo el 08/10 (antes del 1-nov) es Pre-apertura, NO Cerrada
  const modSorgo = ctx.amEvaluarModalidadFecha('Sorgo', 'nea', '2027-10-08', false, 'actual');
  assert.equal(modSorgo.cerrada, false, 'Sorgo antes del 1-nov no debe marcarse como cerrada');
  assert.equal(modSorgo.clase, 'pre-apertura');
  assert.ok(modSorgo.badge.includes('Abre 1-nov'));

  // 2. Score renderiza chip Hídrico 8.5, Ref. zona, Techo, alerta supera techo hídrico, link a Balance Hídrico y 36% perfil unificado
  const scoreHtml = ctx.dlRenderScoreCultivares(lote, 'verano');
  assert.ok(scoreHtml.includes('💧 Hídrico 8.5 t/ha'), 'Debe mostrar chip Hídrico con valor del Balance Hídrico');
  assert.ok(scoreHtml.includes('📍 Ref. zona') && scoreHtml.includes('📈 Techo'), 'Debe usar etiquetas claras Ref. zona y Techo sin contradicción');
  assert.ok(scoreHtml.includes('supera el alcanzable hídrico (8.5 t/ha)') && scoreHtml.includes('Ajustar en Balance Hídrico'), 'Debe avisar si objetivo supera el techo hídrico y ofrecer acceso directo');
  assert.ok(scoreHtml.includes('36% perfil'), 'Debe unificar el % de perfil con el Balance Hídrico activo (62/171 = 36%)');
  assert.ok(!scoreHtml.includes('⛔ Cerrada'), 'Sorgo el 08/10 no debe aparecer como Cerrada');
  assert.ok(scoreHtml.includes('Cultivo de servicio'), 'Debe incluir chip de Cultivo de servicio en antecesores');
  // En El Niño 2027, Maíz NO es castigado con 1/15 y lidera por encima de Sorgo
  assert.ok(scoreHtml.indexOf('<span class="sc-nombre">Maíz</span>') < scoreHtml.indexOf('<span class="sc-nombre">Sorgo</span>'), 'En año El Niño con cobertura completa, Maíz debe liderar sobre Sorgo');

  // 2b. Antecesor Trigo en Gruesa activa 2ª época automáticamente y la pastilla refleja la modalidad real (sin "(1ª época)")
  const lotePostTrigo = JSON.parse(JSON.stringify(lote));
  lotePostTrigo.data.antecesor = 'Trigo';
  lotePostTrigo.data.planificacionSiembra.verano.fechaSiembraPlan = '2027-12-08';
  const score2aHtml = ctx.dlRenderScoreCultivares(lotePostTrigo, 'verano');
  assert.ok(score2aHtml.includes('Soja de 2ª') && score2aHtml.includes('Maíz de 2ª'), 'Antecesor Trigo debe activar modalidad de 2ª época automáticamente');
  assert.ok(!score2aHtml.includes('(1ª época)'), 'En 2ª época/tardía no debe aparecer el rótulo fijo (1ª época)');

  // 3. Operativa de siembra detecta NEA · Entre Ríos para -31.39, -58.02
  const spHtml = ctx.spRender(lote, 'verano');
  assert.ok(spHtml.includes('NEA · Entre Ríos'), 'Operativa de siembra debe detectar NEA · Entre Ríos por longitud+latitud');

  // 4. dashboard-lotes.js incluye textura USDA y pastillas de estado vivo en tarjetas
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('sueloClasificarUSDA') && dlSrc.includes('_estadoModuloCard') && dlSrc.includes('dl-mod-status'));
});

test('Maquinaria v2 + Siembra v2 (v253): #mod-maquinaria restaurado, Linea de Humedad SVG vs fuerza de emergencia, Calibrador y Operativa NEA 100%', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="mod-maquinaria"') && htmlSrc.includes('id="m-maq"') && htmlSrc.includes('maqAplicarAPlanificacion'), '#mod-maquinaria debe existir en app.html');
  assert.ok(htmlSrc.includes('id="s-linea-humedad"') && htmlSrc.includes('id="s-calibrador-siembra"'), '#mod-siembra debe incluir perfil SVG y calibrador');

  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', options: [], selectedIndex: 0,
        dataset: {}, style: {},
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);} },
        appendChild(opt) { this.options.push(opt); },
        addEventListener() {}
      };
    }
    return els[id];
  };
  getEl('m-maq').value = 'mixia';
  getEl('m-ancho').value = '13.5';
  getEl('m-vel').value = '7.5';
  getEl('m-efic').value = '0.85';
  getEl('m-hs').value = '10';
  getEl('m-rec').value = '25';
  getEl('s-cultivo').value = 'Maíz';

  const lote = {
    id: 'l-coco',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      coord: '-31.39, -58.02',
      antecesor: 'Trigo',
      planificacionSiembra: { verano: { cultivo: 'Maíz', fechaSiembraPlan: '2026-12-17' } }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    document: {
      getElementById: getEl,
      createElement: () => ({ dataset: {}, value: '', textContent: '' }),
      querySelectorAll: () => [],
      addEventListener() {}
    },
    $: getEl,
    gv: (id) => (getEl(id) ? getEl(id).value : ''),
    gi: (id) => parseFloat(getEl(id) ? getEl(id).value : '') || 0,
    sv: (id, v) => { if (getEl(id)) getEl(id).textContent = v; },
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => {},
    amToast: () => {},
    sueloEstimarHidrica: () => ({ ccPct: 26, pmpPct: 11, auMmM: 150, drenaje: 'Moderado' }),
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/maquinaria.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/score-cultivares.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra-planificacion.js'), 'utf8'), ctx);

  // 1. Maquinaria calcula productividad y persiste ha/día en lote
  ctx.loadMaq();
  assert.ok(lote.data.maquinaria && lote.data.maquinaria.haDia > 40, 'Maquinaria debe calcular y persistir ha/día reales');
  assert.ok(getEl('m-kpis').innerHTML.includes('Ha/jornada'));

  // 2. Línea de Humedad vs Fuerza de Emergencia usando DB.prof
  const rOpt = ctx.siembraCalcularLineaHumedad({ cult: 'Maíz', suelo: 'Molisol', sm01: 20, sm13: 22, sm39: 24, sm927: 26, compact: 1.4 });
  assert.equal(rOpt.estado, 'optimo');
  assert.ok(rOpt.profRecCm >= 3 && rOpt.profRecCm <= 5);

  const rBuscar = ctx.siembraCalcularLineaHumedad({ cult: 'Maíz', suelo: 'Molisol', sm01: 8, sm13: 11, sm39: 20, sm927: 25, compact: 1.4 });
  assert.equal(rBuscar.estado, 'buscar_humedad', 'Maíz con superficie seca y humedad en 5-6 cm debe recomendar profundizar');
  assert.ok(rBuscar.profRecCm > 5.0 && rBuscar.profRecCm <= 7.5);

  const rEspera = ctx.siembraCalcularLineaHumedad({ cult: 'Soja', suelo: 'Molisol', sm01: 7, sm13: 9, sm39: 12, sm927: 24, compact: 1.5 });
  assert.equal(rEspera.estado, 'esperar_lluvia', 'Soja (techo epígeo 5 cm) con humedad debajo de 6 cm debe indicar esperar lluvia');
  const svgHtml = ctx.siembraRenderLineaHumedadSVG(rBuscar, 'Maíz');
  assert.ok(svgHtml.includes('<svg') && svgHtml.includes('Humedad:') && svgHtml.includes('Tope Maíz:'));

  // 3. Calibrador de Siembra lee sembradora y calcula sem/m y bolsas
  ctx.siembraRenderCalibrador();
  assert.ok(getEl('s-cal-out').innerHTML.includes('Semillas / metro') && getEl('s-cal-out').innerHTML.includes('bolsas') && getEl('s-cal-out').innerHTML.includes('ha/jornada'));

  // 4. Operativa de siembra NEA para Maíz 17/12/2026 con antecesor Trigo -> 100% en ventana (no 0%)
  const spHtml = ctx.spRender(lote, 'verano');
  assert.ok(spHtml.includes('100% en ventana'), 'Maíz tardío/2ª el 17/12 en NEA debe mostrar 100% en ventana');

  // 5. Planificación incluye Condiciones de siembra y estado vivo de Maquinaria + Siembra v3 (Maiz sin tilde revela #s-res + SVG)
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes("mod: 'siembra'") && dlSrc.includes("modKey === 'maquinaria'"));
  getEl('s-cultivo').value = 'Maiz';
  getEl('s-suelo').value = 'Molisol';
  getEl('s-fecha').value = '2026-12-17';
  getEl('s-coord').value = '-31.39, -58.02';
  getEl('s-h1').value = '22';
  getEl('s-h2').value = '25';
  getEl('s-h3').value = '28';
  getEl('s-t6').value = '20';
  getEl('s-t18').value = '19';
  getEl('s-et0').value = '4.2';
  getEl('s-vpd').value = '1.1';
  getEl('s-viento').value = '10';
  getEl('s-compact').value = '1.5';
  getEl('s-res').classList.add('hidden');
  ctx.calcSiembra();
  assert.equal(getEl('s-cultivo').value, 'Maíz', 'calcSiembra debe normalizar Maiz sin tilde a Maíz');
  assert.equal(getEl('s-res').classList.contains('hidden'), false, 'calcSiembra debe mostrar #s-res automáticamente');
  assert.ok(getEl('s-linea-humedad').innerHTML.includes('<svg'), 'calcSiembra debe renderizar el perfil SVG 0-15 cm');
  assert.ok(htmlSrc.includes('id="s-ajuste-manual"') && htmlSrc.includes('id="s-soporte-historico"'), 'Sliders manuales y tablas históricas deben ir en details colapsables');

  // 6. Siembra v3.1 (v255): sin falso "FUERA DE ÉPOCA" en Maíz 2ª/tardío dic, guardrails resumidos y humedad reconciliada en pronóstico
  assert.ok(!getEl('s-banner').innerHTML.includes('FUERA DE ÉPOCA'), 'Maíz tardío/2ª el 17/12 en NEA no debe mostrar falso cartel rojo FUERA DE ÉPOCA');
  assert.ok(getEl('s-banner').innerHTML.includes('Maíz de 2ª') && getEl('s-banner').innerHTML.includes('Modalidad activa'), 'Debe mostrar banner de modalidad activa Maíz de 2ª con alerta chicharrita');
  const siembraSrc = fs.readFileSync(path.join(ROOT, 'js/siembra.js'), 'utf8');
  assert.ok(siembraSrc.includes('summaryMode: true'), 'Guardrails de surco en Siembra deben renderizarse en summaryMode compacto');
  assert.ok(siembraSrc.includes('_siembraSm1Delta'), 'Pronóstico 16 días debe reconciliar sm39 con la humedad del lote');
});

test('Planificacion Multi-Campana + Comparador de Secuencias 2 Campanas (v256): caso Armstrong post-Trigo -> 1a 2027/28 La Nina', () => {
  const lote = {
    id: 'armstrong-1',
    nombre: 'Lote Armstrong',
    _hidricoLive: { pct: 48, aguaUtilMm: 85 },
    data: {
      coord: '-32.78, -61.60',
      antecesor: 'Trigo',
      planificacionSiembra: {
        verano: {
          cultivo: 'Maíz',
          fechaSiembraPlan: '2026-12-17',
          modoFecha: 'campana',
          proximaCampana: {
            fechaSiembraPlan: '2027-10-05',
            puenteInvierno: 'barbecho',
            ensoEscenario: 'nina',
            antecesor: 'Maíz'
          },
          secuenciaSim: {
            abierto: true,
            inviernoPuente: 'barbecho',
            ensoFuturo: 'nina',
            fechaFutura: '2027-10-05'
          }
        }
      }
    }
  };
  let saved = 0;
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    AM_LOTES: [lote],
    amGuardarLotesEstado: () => { saved++; },
    amRenderSelectLotes: () => {},
    amToast: () => {},
    amEnsoGetOutlookCampania: () => ({ fase: 'nino', label: 'El Niño', probabilidad: 90 }),
    amGetPrecioGranoSync: (c) => ({ Soja: 295, 'Maíz': 195, Girasol: 345, Sorgo: 170, Trigo: 205, Cebada: 200 }[c] ? { disponible: { Soja: 295, 'Maíz': 195, Girasol: 345, Sorgo: 170, Trigo: 205, Cebada: 200 }[c], fuente: 'MAGyP FOB' } : null),
    CV_ZONAS: {
      pampeana_norte: {
        label: 'Pampeana Norte', latMin: -35.5, latMax: -31,
        cultivos: {
          Soja:    { ventana: { primera: '15-oct al 15-nov', segunda: '20-nov al 25-dic', temprana: '1-oct al 14-oct', tardia: '26-dic al 15-ene' } },
          'Maíz':  { ventana: { primera: '15-sep al 31-oct', segunda: '1-nov al 30-nov',  temprana: '1-sep al 14-sep', tardia: '1-dic al 20-dic' } },
          Girasol: { ventana: { primera: '15-sep al 31-oct', segunda: '1-nov al 30-nov',  temprana: '1-sep al 14-sep', tardia: '1-dic al 10-dic' } },
        }
      }
    },
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/score-cultivares.js'), 'utf8'), ctx);

  // 1. Próxima campaña 2027/28 mantiene date picker editable, NO fuerza 2ª época por Trigo 2026 y simula La Niña
  const htmlProx = ctx.dlRenderScoreCultivares(lote, 'verano');
  assert.ok(htmlProx.includes('id="sc-fprob-armstrong-1"') && htmlProx.includes('value="2027-10-05"'), 'Próxima campaña debe conservar selector de fecha probable editable');
  assert.ok(!htmlProx.includes('sc-mod-segunda">2ª época'), 'Con Barbecho largo en 2027 no debe forzar 2ª época por el Trigo 2026');
  assert.ok(htmlProx.includes('La Niña (sim.)'), 'Debe reflejar el escenario ENSO simulado La Niña');
  assert.ok(htmlProx.includes('Comparador de Secuencias'), 'Debe renderizar el Comparador de Secuencias 2 Campañas');

  // 2. Guardar cultivo en Próxima campaña NO pisa el cultivo activo de 2026/27
  ctx.dlSeleccionarCultivoProx('Girasol', 'armstrong-1', 'verano');
  assert.equal(lote.data.planificacionSiembra.verano.cultivo, 'Maíz', 'Campaña actual 2026/27 debe quedar intacta');
  assert.equal(lote.data.planificacionSiembra.verano.proximaCampana.cultivo, 'Girasol', 'Próxima campaña debe guardar Girasol aislado');

  // 3. Simulador de secuencias 2 campañas: excluye Girasol hoy (cerrada 17/12), alerta Sclerotinia en Soja→Girasol y premia Maíz→Girasol
  const sim = ctx.amSimularSecuencias2Campanas({
    zona: 'pampeana_norte',
    fecha1: '2026-12-17',
    antecesor1: 'Trigo',
    esPostFina1: true,
    fase1: 'El Niño',
    pctAgua: 48,
    aguaMm: 85,
    capMax: 175,
    inviernoPuente: 'barbecho',
    enso2: 'nina',
    fecha2: '2027-10-05'
  });
  const maizGir = sim.secuencias.find(s => s.c1 === 'Maíz' && s.c2 === 'Girasol');
  const sojaGir = sim.secuencias.find(s => s.c1 === 'Soja' && s.c2 === 'Girasol');
  const girHoy  = sim.secuencias.find(s => s.c1 === 'Girasol');
  assert.equal(girHoy, undefined, 'Girasol con ventana cerrada el 17/12 no debe proponerse para 2026/27');
  assert.ok(maizGir && sojaGir, 'Debe incluir secuencias Maíz→Girasol y Soja→Girasol');
  assert.equal(maizGir.rotScore, 5, 'Maíz→Girasol debe puntuar rotación 5/5');
  assert.ok(sojaGir.rotScore <= 2.5 && sojaGir.rotNota.includes('Sclerotinia'), 'Soja→Girasol debe advertir riesgo de Sclerotinia');
  assert.ok(sojaGir.invHoy < maizGir.invHoy, 'Inversión inicial hoy de Soja 2ª debe ser menor que Maíz 2ª');

  // 4. Aplicar secuencia sincroniza ambas campañas y lote.data.rotacion
  ctx.dlAplicarSecuencia2C('Maíz', 'barbecho', 'Girasol', '2027-10-05', 'nina', 'armstrong-1', 'verano');
  assert.equal(lote.data.planificacionSiembra.verano.cultivo, 'Maíz');
  assert.equal(lote.data.planificacionSiembra.verano.proximaCampana.cultivo, 'Girasol');
  assert.deepEqual(Array.from(lote.data.rotacion.slice(0, 4)), ['Trigo', 'Maíz', 'Barbecho', 'Girasol']);
  assert.ok(saved >= 2);
});

test('Donde Comprar v2 (v257): carrito automatico del lote, cero telefonos ficticios, alta gratuita pendiente, leads y Supabase RLS', async () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(!htmlSrc.includes('/cdn-cgi/l/email-protection'), 'No debe quedar link roto /cdn-cgi/l/email-protection en app.html');
  assert.ok(htmlSrc.includes('id="dc-carrito-box"') && htmlSrc.includes('id="dc-modal-alta"') && htmlSrc.includes('value="Contratista"'));

  const sqlSrc = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261211150000_donde_comprar_directorio_y_leads.sql'), 'utf8');
  assert.ok(sqlSrc.includes('CREATE TABLE IF NOT EXISTS public.distribuidores') && sqlSrc.includes('CREATE TABLE IF NOT EXISTS public.distribuidor_leads'));
  assert.ok(sqlSrc.includes('ENABLE ROW LEVEL SECURITY') && sqlSrc.includes('app_private.is_admin()'));

  const mapaSrc = fs.readFileSync(path.join(ROOT, 'js/mapa.js'), 'utf8');
  assert.ok(!mapaSrc.includes('421100') && !mapaSrc.includes('421200'), 'DC_DB no debe contener teléfonos ficticios');

  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', checked: false,
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, toggle(){}, contains(c){return this._s.has(c);} },
        reset() {}
      };
    }
    return els[id];
  };
  getEl('dc-alta-nombre').value = 'Agronomía El Litoral';
  getEl('dc-alta-tipo').value = 'Agronomía';
  getEl('dc-alta-loc').value = 'Concordia';
  getEl('dc-alta-prov').value = 'Entre Ríos';
  getEl('dc-alta-wa').value = '345 412-3456';
  getEl('dc-alta-marcas').value = 'Don Mario, Yara';
  getEl('dc-alta-partner').checked = true;

  const inserts = [];
  const lote = {
    id: 'coco-1',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      coord: '-31.39, -58.02',
      'geo-lugar': 'Concordia, Entre Ríos',
      planificacionSiembra: {
        verano: {
          cultivo: 'Maíz',
          fechaSiembraPlan: '2026-12-17',
          cultivarElegido: { nombre: 'P2089 VYHR', empresa: 'Pioneer' }
        }
      },
      calibracionSiembra: { 'Maíz': { surco: 0.525, dens: 72000, pg: 90, pms: 320 } },
      nutricionPlan: {
        superficie: 11.1,
        resultados: {
          N: { fertNombre: 'Urea (46-0-0)', kgFert: 130, unidadProd: 'kg/ha' },
          P: { fertNombre: 'MAP (11-52-0)', kgFert: 70, unidadProd: 'kg/ha' }
        }
      },
      pulverizacion: { ultimaAplicacion: { producto: 'Atrazina 90%', dosis: 1.5, unidad: 'kg/ha' } }
    }
  };

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Promise, encodeURIComponent, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    AM_SESION: { id: 'usr-1', nombre: 'Ing. Hernán Ferrari' },
    AM_SB: {
      from: (tbl) => ({
        select: () => ({
          eq: () => ({
            limit: () => Promise.resolve({
              error: null,
              data: [{
                id: 'partner-concordia', nombre: 'Agro Concordia Partner', tipo: 'Agronomía',
                provincia: 'Entre Ríos', localidad: 'Concordia', lat: -31.39, lon: -58.02,
                whatsapp: '5493454111222', telefono: '345-411-1222', email: 'ventas@agroconcordia.com',
                rubros: ['Semillas', 'Fertilizantes'], especies: ['Maíz', 'Soja'], empresas: ['Pioneer', 'Yara'],
                servicios: ['Canje', 'Financiación'], promo_texto: 'Canje soja 0%', tier: 'partner'
              }]
            })
          })
        }),
        insert: (row) => { inserts.push({ tbl, row }); return Promise.resolve({ error: null }); }
      })
    },
    amGetLoteActivo: () => lote,
    amToast: () => {},
    document: {
      getElementById: getEl,
      querySelectorAll: (sel) => sel.includes('dc-alta-rubro') ? [{ value: 'Semillas' }, { value: 'Fertilizantes' }] : [{ value: 'Canje' }]
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/mapa.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/donde-comprar.js'), 'utf8'), ctx);

  // 1. Carrito automático hereda semilla (11 bolsas), fertilizantes y fitosanitarios
  const cart = ctx.dcConstruirCarritoLote(lote);
  assert.ok(cart.items.some(i => i.rubro === 'Semillas' && i.nombre.includes('P2089 VYHR') && i.cantidad.includes('12 bolsas') || i.cantidad.includes('11 bolsas')));
  assert.ok(cart.items.some(i => i.rubro === 'Fertilizantes' && i.nombre.includes('Urea')));
  assert.ok(cart.items.some(i => i.rubro === 'Fitosanitarios' && i.nombre.includes('Atrazina')));
  const txt = ctx.dcTextoPedido('Agro Concordia Partner');
  assert.ok(txt.includes('P2089 VYHR') && txt.includes('Urea') && txt.includes('agromotor.com.ar'));

  // 2. Catálogo carga Partner desde Supabase y trackea leads
  await ctx.dcCargarCatalogoSupabase(true);
  const cat = ctx.dcObtenerCatalogo();
  const partner = cat.find(d => d.id === 'partner-concordia');
  assert.ok(partner && partner.tier === 'partner' && partner.contactoVerificado === true);
  ctx.dcRegistrarLead(partner, 'cotizar_wa');
  assert.ok(inserts.some(i => i.tbl === 'distribuidor_leads' && i.row.accion === 'cotizar_wa' && i.row.distribuidor_id === 'partner-concordia'));

  // 3. Alta gratuita inserta en Supabase siempre como estado='pendiente' y tier='free'
  await ctx.dcEnviarAltaDistribuidor();
  const alta = inserts.find(i => i.tbl === 'distribuidores');
  assert.ok(alta, 'Debe insertar solicitud en tabla distribuidores');
  assert.equal(alta.row.estado, 'pendiente');
  assert.equal(alta.row.tier, 'free');
  assert.equal(alta.row.whatsapp, '5493454123456');
  assert.equal(alta.row.interes_partner, true);
});

test('Siembra Variable v2 (v258): relieve 30m habilitado, viabilidad VRA, herencia calibracion, 3 estrategias ROI, poligonos disueltos y sync Donde Comprar', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="sv-btn-relieve"') && htmlSrc.includes('id="sv-map-toolbar"') && htmlSrc.includes('id="sv-viabilidad-box"'));
  assert.ok(!htmlSrc.includes('id="sv-use-elev" disabled'), 'Topografía 30m ya no debe estar disabled');

  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', checked: false, disabled: false, style: {},
        className: '',
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, toggle(c, v){ if(v)this._s.add(c);else this._s.delete(c); }, contains(c){return this._s.has(c);} },
        scrollIntoView() {}
      };
    }
    return els[id];
  };
  getEl('sv-smoothing').value = '0';
  getEl('sv-w-ndvi').value = '60';
  getEl('sv-w-elev').value = '40';

  let savedCount = 0;
  let bitacoraCount = 0;
  const lote = {
    id: 'coco-vra',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 50,
      coord: '-31.39, -58.02',
      geojson: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-58.025,-31.395],[-58.015,-31.395],[-58.015,-31.385],[-58.025,-31.385],[-58.025,-31.395]]] } },
      planificacionSiembra: { verano: { cultivo: 'Maíz', rendimientoObjetivo: 8.5 } },
      calibracionSiembra: { 'Maíz': { surco: 0.525, dens: 72000, pg: 90, pms: 320 } },
      nutricionPlan: {
        superficie: 50,
        resultados: {
          N: { fertNombre: 'Urea (46-0-0)', kgFert: 140, unidadProd: 'kg/ha' },
          P: { fertNombre: 'MAP (11-52-0)', kgFert: 70, unidadProd: 'kg/ha' }
        }
      }
    }
  };

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { savedCount++; },
    amBitacoraAgregar: () => { bitacoraCount++; },
    amToast: () => {},
    turf: {
      area: () => 500000, // 50 ha
      union: (a, b) => ({ type: 'Feature', properties: Object.assign({}, a.properties), geometry: a.geometry })
    },
    document: {
      getElementById: getEl,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra-variable.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/mapa.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/donde-comprar.js'), 'utf8'), ctx);

  // 1. Semáforo de viabilidad VRA: advierte barbecho (< 0.30) y premia alta variabilidad
  const vBarb = ctx.svEvaluarViabilidadVRA({ avgNdvi: 0.22, cvPct: 16, fuente: 'ndvi' });
  assert.equal(vBarb.nivel, 'warn');
  assert.ok(vBarb.titulo.includes('barbecho'));
  const vHigh = ctx.svEvaluarViabilidadVRA({ avgNdvi: 0.68, cvPct: 17.5, desnivelM: 4.2, fuente: 'ndvi' });
  assert.equal(vHigh.nivel, 'high');

  // 2. Prescripción hereda calibracionSiembra, calcula bolsas + ROI y disuelve polígonos por zona
  const pts = [
    [-58.020, -31.390], [-58.019, -31.390], [-58.018, -31.390],
    [-58.020, -31.391], [-58.019, -31.391], [-58.018, -31.391]
  ];
  ctx.svSetZonaData({
    k: 3,
    fuente: 'ndvi+relieve',
    gridInfo: { points: pts, cellDeg: 0.001 },
    assignments: [0, 0, 1, 1, 2, 2],
    gridValues: [0.8, 0.78, 0.62, 0.60, 0.44, 0.42],
    centroids: [0.79, 0.61, 0.43]
  });
  ctx.svSetEstrategia('ofensiva');
  // Poblar inputs simulados de prescripción generada
  getEl('sv-sem-0').value = '9.4';
  getEl('sv-sem-1').value = '8.2';
  getEl('sv-sem-2').value = '7.0';
  getEl('sv-rinde-0').value = '10.2';
  getEl('sv-rinde-1').value = '8.5';
  getEl('sv-rinde-2').value = '6.6';
  getEl('sv-fer-N-0').value = '165';
  getEl('sv-fer-N-1').value = '143';
  getEl('sv-fer-N-2').value = '123';
  getEl('sv-fer-P-0').value = '70';
  getEl('sv-fer-P-1').value = '70';
  getEl('sv-fer-P-2').value = '70';
  ctx.svCalcTotales();
  assert.ok(getEl('sv-totales-presc').innerHTML.includes('bolsas (80k)'), 'Maíz debe mostrar bolsas reales 80k además de miles');
  assert.ok(getEl('sv-roi-card').innerHTML.includes('Retorno neto VRA'), 'Debe calcular impacto económico VRA vs Dosis Fija');

  // 3. Polígonos disueltos reducen 6 celdas a 3 polígonos (1 por ambiente)
  const dissolved = ctx.svConstruirPoligonosDisueltos();
  assert.equal(dissolved.length, 3, 'Debe disolver celdas contiguas en 3 polígonos limpios (1 por ambiente)');
  assert.equal(dissolved[0].properties.poligonos_disueltos, true);

  // 4. Guardar prescripción persiste en el lote y se hereda automáticamente en Dónde Comprar
  const okSave = ctx.svGuardarPrescripcionEnLote();
  assert.equal(okSave, true);
  assert.ok(lote.data.prescripcionVariable && lote.data.prescripcionVariable.totalBolsas > 40);
  assert.ok(savedCount >= 1 && bitacoraCount >= 1);
  const cart = ctx.dcConstruirCarritoLote(lote);
  assert.ok(cart.items.some(i => i.fuente === 'Siembra Variable' && i.cantidad.includes('VRA 3 amb.')), 'Dónde Comprar debe heredar bolsas exactas desde Siembra Variable');
});

test('Economia de Campana v2 (v259): Maiz sin tilde NO cae a Soja, puerto+flete CATAC por GPS, alquiler de indiferencia, matriz 5x5 y guardado', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(!htmlSrc.includes('Etapa 2: estos precios se cargarán'), 'No debe quedar cartel viejo de Etapa 2 en #mod-economia');
  assert.ok(htmlSrc.includes('id="ec-sens-matrix"') && htmlSrc.includes('id="ec-alquiler-card"') && htmlSrc.includes('id="ec-km-largo"') && htmlSrc.includes('value="aparceria"'));

  const els = {};
  const getEl = (id) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', textContent: '', innerHTML: '', dataset: {}, style: {},
        classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);} }
      };
    }
    return els[id];
  };

  let saved = 0, bitacora = 0;
  const loteConcordia = {
    id: 'coco-ec',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maiz', // sin tilde a propósito!
      superficie: 11.1,
      coord: '-31.39, -58.02',
      planificacionSiembra: { verano: { cultivo: 'Maiz', fechaSiembraPlan: '2026-12-17', rendimientoObjetivo: 8.2 } },
      nutricionPlan: { cultivo: 'Maíz', costoTotal: 215 }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    amGetLoteActivo: () => loteConcordia,
    amGuardarLotesEstado: () => { saved++; },
    amBitacoraAgregar: () => { bitacora++; },
    amToast: () => {},
    amGetPrecioGranoSync: (c) => /soja/i.test(c) ? { disponible: 295 } : { disponible: 205 },
    $: getEl,
    gv: (id) => (getEl(id) ? getEl(id).value : ''),
    gi: (id) => parseFloat(getEl(id) ? getEl(id).value : '') || 0,
    document: { getElementById: getEl },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/siembra-apis.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/economia.js'), 'utf8'), ctx);

  // 1. Maiz sin tilde hereda costos reales de Maíz (225 semilla, 215 Nutrición, NO 65 de Soja) y contrato MAI/JUL27
  const inp = ctx.ecBuildInputsDesdeLote(loteConcordia);
  assert.equal(inp.cult, 'Maíz');
  assert.ok(inp.semilla >= 200, 'Maíz sin tilde no debe caer a semilla de Soja ($65)');
  assert.equal(inp.fertil, 215);
  assert.equal(inp.info.contrato, 'MAI/JUL27', 'Maíz sembrado en dic 2026 debe proyectar contrato MAI/JUL27');
  assert.ok(inp.puerto.kmLargo >= 300 && inp.puerto.kmLargo <= 420, 'Concordia debe detectar ~350-380 km al puerto San Lorenzo/Rosario');

  // 2. Tandil detecta Quequén
  const pTandil = ctx.ecDetectarPuertoCercano({ data: { coord: '-37.32, -59.13' } });
  assert.ok(pTandil.nombre.includes('Quequén'));

  // 3. ecActualizarCultivo + ecCalc produce PE realista (~4.5-6.2 t/ha, NO 2.1 t/ha), matriz 5x5, alquiler indiferencia y guardado
  getEl('ec-tenencia').value = 'propia';
  getEl('ec-comision').value = '2.5';
  ctx.ecActualizarCultivo();
  const res = ctx.ecGetLastResult();
  assert.ok(res.peDisp >= 4.2 && res.peDisp <= 6.5, 'PE real de Maíz en Concordia debe rondar 4.2-6.5 t/ha (fue ' + res.peDisp + ')');
  assert.ok(res.precioNetoChacraDisp < res.pDisp - 30, 'Precio neto en chacra en Concordia debe descontar flete largo real (>30 USD/t)');
  assert.ok(getEl('ec-sens-matrix').innerHTML.includes('ec-sens-tbl') && getEl('ec-sens-matrix').innerHTML.includes('ec-cell-base'));
  assert.ok(getEl('ec-alquiler-card').innerHTML.includes('qq soja/ha'));
  assert.ok(getEl('ec-cost-bar').innerHTML.includes('ec-stacked-bar'));
  assert.ok(getEl('ec-relaciones').innerHTML.includes('MAP') && getEl('ec-relaciones').innerHTML.includes('Gasoil'));

  assert.equal(ctx.ecGuardarPresupuesto(), true);
  assert.ok(loteConcordia.data.economiaPlan && loteConcordia.data.economiaPlan.cult === 'Maíz');
  assert.ok(saved >= 1 && bitacora >= 1);
});

test('Rotacion de Cultivos v2 (v260): #mod-rotacion restaurado en app.html, doble cultivo, balance C/N, malezas HRAC y sync con Planificacion', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="mod-rotacion"') && htmlSrc.includes('id="rot-cult-0"') && htmlSrc.includes('rotSincronizarPlan'), '#mod-rotacion debe existir completo en app.html');

  const els = {};
  const getEl = (id) => {
    if (!els[id]) els[id] = { id, value: '', textContent: '', innerHTML: '', style: {} };
    return els[id];
  };
  let saved = 0, bitacora = 0;
  const lote = {
    id: 'coco-rot',
    nombre: 'El Coco',
    data: {
      antecesor: 'Trigo',
      cultivo: 'Maíz',
      planificacionSiembra: { verano: { cultivo: 'Maíz', proximaCampana: { cultivo: 'Girasol' } } }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, setTimeout: () => {},
    localStorage: makeStorage(),
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { saved++; },
    amBitacoraAgregar: () => { bitacora++; },
    amToast: () => {},
    document: { readyState: 'complete', getElementById: getEl, addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/rotacion.js'), 'utf8'), ctx);

  // 1. Evaluar secuencia sustentable vs monocultivo de Soja
  const evBuena = ctx.rotEvaluarSecuencia(['Trigo/Soja 2ª', 'Maíz', 'Girasol', 'Trigo/Soja 2ª', 'Sorgo']);
  const evMala  = ctx.rotEvaluarSecuencia(['Soja', 'Soja', 'Soja', 'Soja', 'Soja']);
  assert.ok(evBuena.score >= 80 && evBuena.rastrojoProm >= 7.0 && evBuena.intensifPct >= 50, 'Secuencia intensificada debe puntuar >=80 con balance C positivo');
  assert.ok(evMala.score < 50 && evMala.rastrojoProm < 4.5 && evMala.malNivel === 'Alto', 'Monocultivo de soja debe marcar bajo score, déficit C y riesgo alto de malezas');

  // 2. Preset + sincronización bidireccional con Planificación y Bitácora
  ctx.rotAplicarPreset('nea');
  ['Trigo/Soja 2ª', 'Maíz', 'Girasol', 'Trigo/Soja 2ª', 'Sorgo'].forEach((c, i) => { getEl('rot-cult-' + i).value = c; });
  ctx.rotActualizar();
  assert.equal(ctx.rotSincronizarPlan(), true);
  assert.equal(lote.data.planificacionSiembra.verano.cultivo, 'Maíz');
  assert.equal(lote.data.planificacionSiembra.verano.proximaCampana.cultivo, 'Girasol');
  assert.ok(saved >= 1 && bitacora >= 1);
});

test('Historial de Campanas v3 (v263): herencia viva del lote, sync nube+LS, carga manual, brecha, margen y sync a Rotacion', () => {
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes("modKey === 'hist-campanas'"), 'dashboard-lotes debe mostrar pill vivo para hist-campanas');

  const els = {};
  const getEl = (id) => {
    if (!els[id]) els[id] = { id, value: '', textContent: '', innerHTML: '', style: {} };
    return els[id];
  };
  let saved = 0;
  const lote = {
    id: 'coco-hc',
    nombre: 'El Coco',
    _hidricoLive: { pct: 36 },
    data: {
      cultivo: 'Maíz',
      rendimientoObjetivo: 8.2,
      planificacionSiembra: { verano: { cultivo: 'Maíz', fecha: '2026-12-17', rendimientoObjetivo: 8.2 } },
      economiaPlan: { cultivo: 'Maíz', precioDisp: 205, costoTotalHa: 640 },
      historialCampanas: [
        { id: 101, campana: '2024/25', cultivo: 'Soja', fechaSiem: '2024-11-12', rendP50: 36, rendReal: 42, precioQq: 29.5, costoHa: 510, enso: 'neutro', ts: 1731400000000 }
      ]
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, setTimeout: () => {},
    localStorage: makeStorage(),
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { saved++; },
    amToast: () => {},
    document: { getElementById: getEl, addEventListener() {} },
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/historial-campanas.js'), 'utf8'), ctx);

  // 1. Capturar hereda rendimiento objetivo (82 qq/ha), agua viva (36%), precio (20.5/qq) y costo (640)
  const cap = ctx._histCampTestAPI.capturar();
  assert.equal(cap.cultivo, 'Maíz');
  assert.equal(cap.rendP50, 82);
  assert.equal(cap.aguaPct, 36);
  assert.equal(cap.precioQq, 20.5);
  assert.equal(cap.costoHa, 640);

  // 2. Brecha y margen sobre la campaña guardada (42 real vs 36 P50 = +17%, ingreso 1239 - 510 = +729)
  const loaded = ctx._histCampTestAPI.cargar();
  assert.equal(loaded.length, 1);
  assert.equal(ctx._histCampTestAPI.brechaPct(loaded[0]), 17);
  assert.equal(ctx._histCampTestAPI.ingresoBrutoHa(loaded[0]), 1239);
  assert.equal(ctx._histCampTestAPI.margenNetoHa(loaded[0]), 729);

  // 3. Carga manual de campaña pasada persiste en lote.data.historialCampanas (nube) y renderiza tabla Dark Executive
  getEl('hc-m-camp').value = '2025/26';
  getEl('hc-m-cult').value = 'Trigo';
  getEl('hc-m-fecha').value = '2025-06-15';
  getEl('hc-m-rinde').value = '44';
  getEl('hc-m-precio').value = '21';
  getEl('hc-m-costo').value = '480';
  getEl('hc-m-enso').value = 'neutro';
  getEl('hc-m-estres').value = '2';
  getEl('hc-m-notas').value = 'Cosecha seca';
  ctx.histCampAgregarManual();
  assert.equal(lote.data.historialCampanas.length, 2);
  assert.ok(saved >= 1);
  assert.ok(getEl('mod-hist-campanas').innerHTML.includes('hc-kpi-grid') && getEl('mod-hist-campanas').innerHTML.includes('Trigo'));

  // 4. Sincronizar a Rotación toma la última campaña del historial (Trigo) como antecesor
  assert.equal(ctx.histCampSyncRotacion(), true);
  assert.equal(lote.data.antecesor, 'Trigo');
  assert.equal(lote.data.rotacion[0], 'Trigo');
});

test('Hub del Lote v2 (v265): agua reconciliada con Balance Hidrico, antecesor real sin contradiccion, KPIs clicables y pills vivos', () => {
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('_bhRecHub') && dlSrc.includes('dl-hub-kpi is-link') && dlSrc.includes('dl-hub-live-pills'), 'Hub debe reconciliar agua, hacer KPIs clicables y mostrar pills vivos');
  assert.ok(dlSrc.includes('_tieneSembradoHub'), 'Cerrar campana solo debe mostrarse si hay cultivo sembrado activo');

  const ccCtx = { console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, window: null };
  ccCtx.window = ccCtx;
  vm.createContext(ccCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cierre-campana.js'), 'utf8'), ccCtx);

  const htmlDif = ccCtx.amRenderResumenUltimaCosecha({
    id: 'l1',
    data: {
      antecesor: 'Trigo',
      ultimaCosecha: { cultivo: 'Soja', fechaCosecha: '2026-12-08', rindeTha: 4.2, rindeQqHa: 42 }
    }
  });
  assert.ok(htmlDif.includes('Antecesor activo: Trigo') && !htmlDif.includes('Antecesor: Soja'), 'Si lote.data.antecesor cambio a Trigo, no debe mostrar Antecesor: Soja');
});

test('Mis Lotes y Radar v2 (v267): ignora Oruga Cogollera en Trigo, sin falso alerta nutricion, ciclo completo y agua reconciliada', () => {
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    amEvaluarFinDeCiclo: (lote) => lote.id === 'monona-trigo' ? { cultivo: 'Trigo', pctCiclo: 100, vencido: true } : null,
    window: null,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/radar-flota.js'), 'utf8'), ctx);

  // 1. La Monona: Trigo 100% con riesgoPlagas viejo de Oruga Cogollera NO dispara alerta de visita por cogollera
  const monona = {
    id: 'monona-trigo',
    nombre: 'La Monona',
    data: {
      cultivo: 'Trigo',
      riesgoPlagas: { altas: [{ name: 'Oruga Cogollera' }] }
    }
  };
  const evMonona = ctx.amRadarEvaluarLote(monona);
  assert.notEqual(evMonona.nivel, 'visita', 'Oruga Cogollera en Trigo al 100% no debe disparar visita sanitaria');
  assert.ok(!evMonona.motivo.includes('Cogollera') && evMonona.motivo.includes('cosecha'), 'Debe priorizar cierre de cosecha');

  // 2. Trigo en curso (no vencido) tampoco debe disparar Oruga Cogollera (plaga de Maíz)
  const trigoActivo = {
    id: 'trigo-activo',
    nombre: 'Trigo Activo',
    data: {
      cultivo: 'Trigo',
      riesgoPlagas: { altas: [{ name: 'Oruga Cogollera' }], ts: Date.now() }
    }
  };
  const evTrigo = ctx.amRadarEvaluarLote(trigoActivo);
  assert.equal(evTrigo.nivel, 'ok');

  // 3. El Coco en planificación con nutricionPlan calculado NO dispara alerta falsa "sin cierre"
  const coco = {
    id: 'coco-plan',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      nutricionPlan: { cultivo: 'Maíz', nKgHa: 90 },
      calcKeys: { am_hidrico_agua_actual_mm: '62', am_hidrico_cap_max_mm: '171', am_hidrico_calculado_at: new Date().toISOString() }
    }
  };
  const evCoco = ctx.amRadarEvaluarLote(coco);
  assert.equal(evCoco.nivel, 'ok', 'Plan nutricional calculado en planificación no debe generar alerta remota');
});

test('Monitoreo Dashboard v2 (v268): modo Pre-siembra real, Guardia 3 col sin Cogollero antes de sembrar, acordeon telemetria y pills vivos', () => {
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('dlw-fen-presiembra') && dlSrc.includes('Guardia de pre-siembra y barbecho'), 'Monitoreo debe detectar Pre-siembra cuando fechaSiembra > hoy');
  assert.ok(dlSrc.includes('dl-hdatos-acc') && dlSrc.includes('Textura USDA'), 'Telemetria cruda debe ir en acordeon colapsable y mostrar Textura USDA real');
  assert.ok(dlSrc.includes("if (modKey === 'pulverizacion')") && dlSrc.includes("if (modKey === 'bitacora')"), 'Tarjetas de Monitoreo deben tener pills de estado vivo');
  assert.ok(dlSrc.includes('dlw-clima-live-body-'), 'Estado actual debe mostrar Clima actual en vivo en la columna derecha sin duplicar Pulverizacion');

  const rpSrc = fs.readFileSync(path.join(ROOT, 'js/rendimiento-predictor.js'), 'utf8');
  assert.ok(rpSrc.includes('Objetivo '), 'Proyeccion de rendimiento compacta debe mostrar objetivo del lote');
});

test('Pulverizacion v2 (v269): timeline 48h destrabado sin hidden, Delta T, rafagas unificadas y proxima ventana apta', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(!htmlSrc.includes('class="card gap-top hidden" id="pulv-ventana-card"'), '#pulv-ventana-card no debe tener clase hidden permanente');
  assert.ok(htmlSrc.includes('id="pulv-next-window"') && htmlSrc.includes('Próximas 48 hs'), 'Condiciones debe incluir banner de proxima ventana y timeline 48 hs');

  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.ok(dlSrc.includes('wind_gusts_10m') && dlSrc.includes('dl-mod-card-pulverizacion'), 'Monitoreo/Hub deben incluir wind_gusts_10m y sincronizar el pill de Pulverizacion');

  const pulvSrc = fs.readFileSync(path.join(ROOT, 'js/pulverizacion.js'), 'utf8');
  assert.ok(pulvSrc.includes('forecast_days=3') && pulvSrc.includes('Delta T (ΔT)') && pulvSrc.includes('pulvCompartirVentanaWA'), 'Pulverizacion debe evaluar 48 hs, mostrar Delta T y compartir ventana por WA');

  // Extraer y probar pulvCalcDeltaTVal + pulvEvaluarHoraVentana en sandbox limpio
  const fnStart = pulvSrc.indexOf('function pulvCalcDeltaTVal(');
  const fnEnd = pulvSrc.indexOf('window.pulvEvaluarHoraVentana = pulvEvaluarHoraVentana;') + 'window.pulvEvaluarHoraVentana = pulvEvaluarHoraVentana;'.length;
  const pCtx = { Math, Number, isFinite, window: null };
  pCtx.window = pCtx;
  vm.createContext(pCtx);
  vm.runInContext(pulvSrc.slice(fnStart, fnEnd), pCtx);

  const evOk = pCtx.pulvEvaluarHoraVentana({ viento: 10, rafagas: 14, temp: 22, hr: 65, pp: 5, ppMm: 0, hora: 10, rocio: 15 });
  assert.equal(evOk.cls, 'apto');
  assert.ok(evOk.dt >= 2 && evOk.dt <= 8, 'Delta T debe estar en rango optimo 2-8C');

  const evGust = pCtx.pulvEvaluarHoraVentana({ viento: 15, rafagas: 33.8, temp: 24.7, hr: 65, pp: 2, ppMm: 0, hora: 11, rocio: 17.6 });
  assert.equal(evGust.cls, 'no-apto', 'Rafagas 33.8 km/h deben marcar no-apto');

  const evDtAlto = pCtx.pulvEvaluarHoraVentana({ viento: 10, rafagas: 14, temp: 31, hr: 25, pp: 0, ppMm: 0, hora: 15, rocio: 8 });
  assert.equal(evDtAlto.cls, 'no-apto', 'Delta T > 10C / HR < 40% debe marcar no-apto');
});

test('Calculadora de Caldo v2 + Deriva (v271): boquilla ISO, recetas 1-clic, carga parcial, WA y buffer destrabado', () => {
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('id="pc-recetas-rapidas"') && htmlSrc.includes('id="pc-boquilla-card"') && htmlSrc.includes('id="pc-picos"'), 'Caldo debe incluir recetas rapidas, distanciamiento picos y card de boquilla ISO');
  assert.ok(!htmlSrc.includes('id="pd-buffer-res" class="hidden"'), '#pd-buffer-res no debe tener clase hidden permanente');

  const pulvSrc = fs.readFileSync(path.join(ROOT, 'js/pulverizacion.js'), 'utf8');
  assert.ok(pulvSrc.includes('pulvCargarRecetaRapida') && pulvSrc.includes('pulvCompartirCaldoWA') && pulvSrc.includes('pulvEditarDosisCaldo'), 'Pulverizacion debe incluir recetas 1-clic, edicion de dosis y orden de carga WA');

  // Probar pulvCalcBoquillaISO en sandbox limpio
  const dtStart = pulvSrc.indexOf('function pulvCalcDeltaTVal(');
  const dtEnd = pulvSrc.indexOf('function pulvEvaluarHoraVentana(', dtStart);
  const bqStart = pulvSrc.indexOf('function pulvCalcBoquillaISO(');
  const bqEnd = pulvSrc.indexOf('window.pulvCalcBoquillaISO = pulvCalcBoquillaISO;') + 'window.pulvCalcBoquillaISO = pulvCalcBoquillaISO;'.length;
  const bCtx = { Math, Number, isFinite, window: null };
  bCtx.window = bCtx;
  vm.createContext(bCtx);
  vm.runInContext(pulvSrc.slice(dtStart, dtEnd) + '\n' + pulvSrc.slice(bqStart, bqEnd), bCtx);

  const bCalmo = bCtx.pulvCalcBoquillaISO(80, 12, 50, { wind_speed_10m: 10, wind_gusts_10m: 14, temperature_2m: 22, relative_humidity_2m: 65 });
  assert.equal(bCalmo.qPico, 0.8);
  assert.equal(bCalmo.codigo, '02');
  assert.equal(bCalmo.color, 'Amarilla');
  assert.equal(bCalmo.presionBar, 3);
  assert.equal(bCalmo.antideriva, false);

  const bRafaga = bCtx.pulvCalcBoquillaISO(80, 12, 50, { wind_speed_10m: 15, wind_gusts_10m: 34, temperature_2m: 25, relative_humidity_2m: 60 });
  assert.equal(bRafaga.antideriva, true, 'Con rafagas 34 km/h debe recomendar induccion de aire antideriva');
});


test('Economia de Cosecha v2 (v282): sin contaminacion de cultivo en ultimaCosecha, Disponible vs FOB sin doble DEX, Cebada, tasa implicita real y cierre', () => {
  const ls = makeStorage();
  const els = {
    cultivo: makeEl('cultivo', { value: 'soja' }),
    superficie: makeEl('superficie', { value: '100' }),
    rendimiento: makeEl('rendimiento', { value: '35' }),
    retenciones: makeEl('retenciones', { value: '33' }),
    'cos-precio-tipo': makeEl('cos-precio-tipo', { value: 'disponible' }),
    'humedad-grano': makeEl('humedad-grano', { value: '14' }),
    'precio-usd': makeEl('precio-usd', { value: '0' }),
    'tipo-cambio': makeEl('tipo-cambio', { value: '1655' }),
    'tarifa-cosecha': makeEl('tarifa-cosecha', { value: '9' }),
    'tarifa-modo': makeEl('tarifa-modo', { value: 'pct' }),
    gcom: makeEl('gcom', { value: '3.5' }),
    'flete-corto': makeEl('flete-corto', { value: '8' }),
    'flete-largo': makeEl('flete-largo', { value: '22' }),
    'precio-futuro': makeEl('precio-futuro', { value: '235' }),
    'tasa-ref': makeEl('tasa-ref', { value: '1.9' }),
    'cos-tasa-usd': makeEl('cos-tasa-usd', { value: '7' }),
    'cos-destino-futuro': makeEl('cos-destino-futuro', { value: 'acopio' }),
    'sb-costo-bolsa': makeEl('sb-costo-bolsa', { value: '5.5' }),
    'sb-mo': makeEl('sb-mo', { value: '3.5' }),
    'sb-merma': makeEl('sb-merma', { value: '0.1' }),
    'sc-amort': makeEl('sc-amort', { value: '1.2' }),
    'sc-seguro': makeEl('sc-seguro', { value: '0.5' }),
    'sc-merma': makeEl('sc-merma', { value: '0.05' }),
    'ac-tarifa': makeEl('ac-tarifa', { value: '2' }),
    'ac-zar': makeEl('ac-zar', { value: '3' }),
    'tc-ret': makeEl('tc-ret', {}),
    'pc-ret': makeEl('pc-ret', {}),
    'kv-neto-acopio': makeEl('kv-neto-acopio', {}),
    'sem-container': makeEl('sem-container', {}),
    'dest-container': makeEl('dest-container', {}),
    'dest-grid': makeEl('dest-grid', {}),
    'bep-wrap': makeEl('bep-wrap', {}),
    'kpi-tasas': makeEl('kpi-tasas', {}),
    'tasa-comment': makeEl('tasa-comment', {}),
    'cos-logistica-wrap': makeEl('cos-logistica-wrap', {}),
    'cos-margen-wrap': makeEl('cos-margen-wrap', {})
  };
  let guardado = 0;
  const lote = {
    id: 'el-coco',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      planificacionSiembra: { verano: { cultivo: 'Maíz', rendimientoObjetivo: 80 } },
      // Cosecha anterior de Soja NO debe pisar al Maiz activo
      ultimaCosecha: { cultivo: 'Soja', rindeQqHa: 42, precioUsdTon: 295 }
    }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: ls,
    sessionStorage: makeStorage(),
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { guardado++; },
    amGetPrecioGranoSync: (c) => c === 'maiz' ? { fob: 225, disponible: 205, fuente: 'Referencia' } : { fob: 395, disponible: 295, fuente: 'Referencia' },
    document: {
      getElementById(id) { return els[id] || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}
    },
    window: null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cosecha.js'), 'utf8'), ctx);

  ctx.cosPrepararAutoLote();
  assert.equal(els.cultivo.value, 'maiz');
  assert.equal(els.rendimiento.value, 80, 'No debe heredar 42 qq/ha de Soja para Maiz');
  assert.equal(els['precio-usd'].value, 205, 'No debe heredar USD 295 de Soja para Maiz');
  assert.equal(els['tc-ret'].textContent, 'USD 0,0', 'En modo Disponible no debe descontar DEX dos veces');

  // Al cambiar a FOB, si debe descontar 12% sobre FOB Maiz (225 * 0.12 = 27)
  ctx.cosSetTipoPrecio('fob');
  assert.equal(els['precio-usd'].value, 225);
  assert.equal(els['tc-ret'].textContent, 'USD 27,0', 'En modo FOB debe descontar 12% DEX de Maiz');

  // Volver a Disponible, subir futuro a +15% (236) y validar tasa implicita USD positiva
  ctx.cosSetTipoPrecio('disponible');
  els['precio-futuro'].value = 236;
  ctx.calcDecision();
  assert.ok(els['kpi-tasas'].innerHTML.includes('Tasa implícita USD') && !els['kpi-tasas'].innerHTML.includes('-260'), 'Tasa implicita USD debe ser coherente y positiva con suba de precio');
  assert.ok(els['cos-logistica-wrap'].innerHTML.includes('Camiones') && els['cos-logistica-wrap'].innerHTML.includes('Silo-bolsas'));

  // Registrar como cosecha real persiste ultimaCosecha de Maiz
  ctx.cosRegistrarCosechaReal();
  assert.equal(guardado, 1);
  assert.equal(lote.data.ultimaCosecha.cultivo, 'Maíz');
  assert.equal(lote.data.ultimaCosecha.rindeQqHa, 80);
});


test('Margen Bruto Real v2 (v284): Plan vs Ejecutado, identidad exacta del Waterfall, proyeccion al cierre sin inflar margen y auto-sugeridos', () => {
  const ecCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    EC_COSTOS_BASE: {
      'Maíz': { semilla: 225, fertil: 120, agroquim: 110, siembra: 55, pulv: 26, cosecha: 92, otros: 28, secadoTon: 0 }
    },
    EC_COSECHA_INFO: { 'Maíz': { mes: 'Julio', prefijo: 'MAI/JUL', spreadHist: -8 } },
    EC_REND_BASE: { 'Maíz': 8.2 },
    amGetPrecioGranoSync: () => ({ disponible: 215, fob: 245 }),
    $: () => null,
    gv: () => '',
    gi: () => 0,
    document: { getElementById: () => null },
    window: null
  };
  ecCtx.window = ecCtx;
  vm.createContext(ecCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/economia.js'), 'utf8'), ecCtx);

  const lote = {
    id: 'el-coco',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      economiaPlan: {
        cult: 'Maíz',
        sup: 11.1,
        rendDisp: 8.2,
        pDisp: 205,
        fleteTotalTon: 35,
        comPct: 2.5,
        secadoTon: 0,
        rubrosPlan: { semilla: 225, fertil: 120, agroquim: 110, siembra: 55, pulv: 26, cosecha: 92, arriendo: 0, otros: 28 }
      },
      rendimientoProyectado: { p50: 7.6 },
      nutricionPlan: { cultivo: 'Maíz', costoTotal: 120 },
      pulverizacionHistorial: [{ id: 'p1', producto: 'Lambda + Clorantraniliprol', fecha: '2026-12-10' }],
      gastosReales: [
        // Sobrecosto en fitosanitarios: USD 145/ha vs 110 plan (+35 USD/ha)
        { id: 'g1', cultivo: 'Maíz', rubro: 'agroquim', desc: 'Extra cogollero', monto: 145, modo: 'ha', fecha: '2026-12-11' }
      ]
    }
  };

  const res = ecCtx.ecCalcularMargenReal(lote);
  assert.equal(res.planEsGuardado, true);
  assert.equal(res.rindeReal, 7.6, 'Debe heredar proyeccion hidrica viva 7.6 t/ha');
  assert.equal(res.precioReal, 215, 'Debe tomar precio disponible vigente 215 USD/t');
  assert.equal(res.gastadoHoyHa, 145, 'Debe sumar solo lo realmente ejecutado hoy');
  assert.equal(res.costoSinComProy, res.costoSinComPlan + 35, 'Rubros sin ejecutar mantienen plan y sobrecosto +35 impacta proyeccion al cierre');
  assert.equal(res.efectoCostos, -35);
  assert.ok(res.efectoRinde < 0, 'Menor rinde (7.6 vs 8.2) genera efecto rinde negativo');
  assert.ok(res.efectoPrecio > 0, 'Mayor precio (215 vs 205) genera efecto precio positivo');
  // Identidad exacta del waterfall (tolerancia ±2 por redondeo individual)
  assert.ok(Math.abs((res.efectoRinde + res.efectoPrecio + res.efectoCostos) - res.deltaMargenHa) <= 2, 'Waterfall debe cerrar con deltaMargenHa');
  assert.ok(res.sugeridos.length >= 2, 'Debe detectar gastos pendientes de Nutricion y Pulverizacion');

  // Validar ruteo automatico Monitoreo -> modo real
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  const navSrc = fs.readFileSync(path.join(ROOT, 'js/nav.js'), 'utf8');
  assert.ok(dlSrc.includes("AM_ECO_MODO_INICIAL") && navSrc.includes("window.ecSetModo"));
});


test('Huella de Carbono v2 (v285): herencia real de Nutricion/Rinde/Flete, IPCC 2019 Urea vs NBPT, Bruto vs Neto c/COS y aptitud ISCC', () => {
  const hcCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    document: { getElementById: () => null },
    window: null
  };
  hcCtx.window = hcCtx;
  vm.createContext(hcCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/huella-carbono.js'), 'utf8'), hcCtx);

  const lote = {
    id: 'el-coco',
    nombre: 'El Coco',
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      planificacionSiembra: { verano: { cultivo: 'Maíz', rendimientoObjetivo: 8.2 } },
      nutricionPlan: {
        cultivo: 'Maíz',
        resultados: {
          N: { dosisRec: 95, fertNombre: 'Urea granulada' },
          P: { dosisRec: 20, fertNombre: 'MAP' },
          S: { dosisRec: 12, fertNombre: 'Yeso' }
        }
      },
      economiaPlan: { kmCorto: 25, kmLargo: 200 },
      antecesor: 'Cultivo de servicio (Vicia)'
    }
  };

  const h = hcCtx.hcHeredarDesdeLote(lote);
  assert.equal(h.cultKey, 'maiz');
  assert.equal(h.n, 95, 'Debe heredar dosis real de N del Plan Nutricion');
  assert.equal(h.p2o5, Math.round(20 * 2.29), 'Debe convertir P elemental a P2O5');
  assert.equal(h.rend, 8.2, 'Debe heredar rinde real de Planificacion (no 8.5 default)');
  assert.equal(h.kmFlete, 225, 'Debe heredar km total de flete Scope 3');
  assert.equal(h.cultivoServicio, true, 'Debe detectar cultivo de servicio del antecesor');

  const resUrea = hcCtx.hcCalcularModelo(h);
  const resNbpt = hcCtx.hcCalcularModelo(Object.assign({}, h, { fuenteN: 'urea_nbpt' }));
  assert.ok(resNbpt.brutaTon < resUrea.brutaTon, 'Urea + NBPT debe emitir menos CO2-eq/t que Urea comun');
  assert.ok(resUrea.netaTon < resUrea.brutaTon, 'Balance Neto con SD + Cultivo de Servicio debe ser menor que Huella Bruta');
  assert.equal(resUrea.aptoIscc, true, 'Maiz eficiente en SD debe resultar apto ISCC/2BSvs');
  assert.ok(resUrea.bonoLoteUSD > 0 && resUrea.secuestroLoteT > 0, 'Debe calcular secuestro total del lote y potencial de bonos');
});


test('Bitacora de Campo v2 (v287): clasificacion inteligente sin caer en Otro, preserva titulo, fusiona nube y confirma OTs', () => {
  const ls = makeStorage();
  let guardados = 0;
  const lote = {
    id: 'el-coco',
    nombre: 'El Coco',
    _hidricoLive: { pct: 48 },
    data: {
      cultivo: 'Maíz',
      bitacora: [
        { id: 'cloud-1', fecha: '2026-12-09', hora: '10:15', tipo: 'otro', nota: 'Cultivar elegido (Gruesa): P2089 VYHR' }
      ],
      ordenesTrabajo: [
        { id: 'OT-701', tipo: 'Pulverización', estado: 'enviada', notas: 'Barbecho pre-siembra' }
      ]
    }
  };
  const btCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: ls,
    AM_LOTES: [lote],
    amGetLoteActivo: () => lote,
    amGuardarLotesEstado: () => { guardados++; },
    document: {
      getElementById: () => null,
      addEventListener: () => {}
    },
    addEventListener: () => {},
    window: null
  };
  btCtx.window = btCtx;
  vm.createContext(btCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/bitacora.js'), 'utf8'), btCtx);

  // Clasificacion inteligente de entradas legacy "otro"
  const mCult = btCtx.amBitacoraResolverMeta({ tipo: 'otro', nota: 'Cultivar elegido (Gruesa): P2089' });
  assert.equal(mCult.id, 'cultivar');
  assert.equal(mCult.label, 'Elección de Cultivar');
  const mHid = btCtx.amBitacoraResolverMeta({ tipo: 'otro', nota: 'Rendimiento objetivo ajustado desde Balance Hídrico' });
  assert.equal(mHid.id, 'hidrico');
  const mCie = btCtx.amBitacoraResolverMeta({ tipo: 'otro', nota: 'Campaña cerrada (Soja · cosecha)' });
  assert.equal(mCie.id, 'cosecha');

  // Preserva titulo y captura humedad viva _hidricoLive
  const nueva = btCtx.amBitacoraAgregar({ tipo: 'economia', titulo: 'Gasto real · agroquim', nota: 'Extra cogollero USD 35/ha' });
  assert.equal(nueva.titulo, 'Gasto real · agroquim');
  assert.equal(nueva.hidroPct, 48);
  assert.ok(lote.data.bitacora.some((x) => x.titulo === 'Gasto real · agroquim'));

  // Confirmar OT desde Bitacora actualiza estado y registra confirmacion
  btCtx.btMarcarOTHecha('OT-701');
  assert.equal(lote.data.ordenesTrabajo[0].estado, 'confirmada');
  assert.ok(lote.data.bitacora.some((x) => x.tipo === 'ot' && String(x.titulo).includes('OT-701')));
  assert.ok(guardados >= 2);
});


test('Asistente IA v2 (v288): inyecta memoria completa v2 (Margen Real, Carbono, Calidad Agua, Malezas, Cosecha) y layout Dark Executive responsive', () => {
  let bitPayload = null;
  const loteFull = {
    id: 'el-coco',
    nombre: 'El Coco',
    _hidricoLive: { pct: 46, aguaUtilMm: 62, capacidadUtilMm: 135 },
    data: {
      cultivo: 'Maíz',
      superficie: 11.1,
      margenRealResumen: { cult: 'Maíz', margenPlanHa: 577, margenRealHa: 540, deltaHa: -37, pctEjecutado: 38, gastadoHa: 240 },
      huellaCarbono: { cultivo: 'Maíz', brutaTon: 207, netaTon: 110, aptoIscc: true, secuestroLoteT: 8.9, bonoLoteUSD: 178 },
      calidadAgua: { ph: 7.4, durezaPpm: 280, ce: 920, veredicto: 'Requiere secuestrante + acidificante' },
      cosechaAnalisis: { cultivo: 'Maíz', rindeQqHa: 82, precioUSD: 205, netoAcopio: 171.4, decision: 'Silo chapa 3m' },
      malezasLote: [{ nombre: 'Rama negra', nivel: 'alta' }],
      plagasMonitoreo: { cogollero: { id: 'cogollero', nombre: 'Cogollero', valor: 18, estado: 'high' } }
    }
  };
  const iaCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: makeStorage(),
    amGetLoteActivo: () => loteFull,
    amBitacoraAgregar: (p) => { bitPayload = p; },
    $: () => null,
    gv: () => '',
    document: { getElementById: () => null, addEventListener: () => {} },
    window: null
  };
  iaCtx.window = iaCtx;
  vm.createContext(iaCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/asistente.js'), 'utf8'), iaCtx);

  const texto = iaCtx.iaConstruirContexto();
  assert.ok(texto.includes('MARGEN BRUTO REAL VS PRESUPUESTO') && texto.includes('USD 540/ha'));
  assert.ok(texto.includes('HUELLA DE CARBONO') && texto.includes('207 kg CO₂-eq/t'));
  assert.ok(texto.includes('CALIDAD DE AGUA DE PULVERIZACIÓN') && texto.includes('280 ppm'));
  assert.ok(texto.includes('ECONOMÍA DE COSECHA') && texto.includes('171.4'));
  assert.ok(texto.includes('MALEZAS PRESENTES EN EL LOTE') && texto.includes('Rama negra'));
  assert.ok(texto.includes('CONTEOS A CAMPO') && texto.includes('Cogollero'));

  iaCtx.iaGuardarEnBitacora('Aplicar en ventana de mañana 07:00 hs.');
  assert.ok(bitPayload && bitPayload.tipo === 'recorrida' && bitPayload.titulo.includes('Diagnóstico Asistente IA'));

  const htmlSrc = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(htmlSrc.includes('class="ia-v2-grid"') && !htmlSrc.includes('grid-template-columns:1fr 320px'));
});


test('Fase 2 Clientes v2 (v289): auto-reconstruccion desde lotes en nube, KPIs de margen y carbono en resumen multi-lote', () => {
  const ls = makeStorage();
  const loteCli = {
    id: 'l-cloud',
    nombre: 'El Coco',
    _hidricoLive: { pct: 46 },
    data: {
      clienteId: 'cli-nube-1',
      clienteNombre: 'Estancia El Roble',
      cultivo: 'Maíz',
      superficie: 50,
      margenRealResumen: { margenRealHa: 540, deltaHa: -30 },
      huellaCarbono: { brutaTon: 207, aptoIscc: true },
      malezasLote: [{ nombre: 'Rama negra' }],
      ordenesTrabajo: [{ id: 'OT-9', estado: 'enviada' }]
    }
  };
  const cCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: ls,
    AM_LOTES: [loteCli],
    AM_SESION: { id: 'u-mobile' },
    amRadarEvaluarLote: () => ({ nivel: 'remoto', motivo: '1 OT pendiente', accion: { label: 'Confirmar' } }),
    document: { getElementById: () => null },
    window: null
  };
  cCtx.window = cCtx;
  vm.createContext(cCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/clientes.js'), 'utf8'), cCtx);

  // Sin clientes en localStorage del celular, reconstruye automaticamente desde AM_LOTES
  const clientes = cCtx.amClientesCargar();
  assert.equal(clientes.length, 1);
  assert.equal(clientes[0].nombre, 'Estancia El Roble');

  const res = cCtx.amClienteConstruirResumen('cli-nube-1');
  assert.equal(res.totalHa, 50);
  assert.equal(res.margenTotalUsd, 27000, 'Debe consolidar Margen Total USD de la cartera (50 ha x 540)');
  assert.equal(res.totalOtsPendientes, 1);
  assert.equal(res.filas[0].huellaTon, 207);
  assert.equal(res.filas[0].aptoIscc, true);
  assert.equal(res.filas[0].malezasN, 1);
});

test('Fase 3 Campo Movil + BPA + Offline-First (v289): campo.html incluye horario y condiciones BPA, offline banner y 16px iOS guard', () => {
  const campoHtml = fs.readFileSync(path.join(ROOT, 'campo.html'), 'utf8');
  assert.ok(campoHtml.includes('id="cf-hora-ini"') && campoHtml.includes('id="cf-hora-fin"'), 'campo.html debe incluir hora inicio y fin');
  assert.ok(campoHtml.includes('id="cf-viento"') && campoHtml.includes('id="cf-temp"') && campoHtml.includes('id="cf-hr"'), 'campo.html debe registrar viento, temperatura y HR para BPA');
  assert.ok(campoHtml.includes('Condiciones BPA:'), 'Confirmacion WA/offline debe incluir linea de condiciones BPA');

  const offSrc = fs.readFileSync(path.join(ROOT, 'js/offline-queue.js'), 'utf8');
  assert.ok(offSrc.includes('am-offline-banner') && offSrc.includes('Modo sin señal'));

  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/unified-ux.css'), 'utf8');
  assert.ok(cssSrc.includes('font-size: 16px !important') && cssSrc.includes('.am-offline-banner'));
});

test('Asistente IA (v290): iaEnviar ejecuta flujo completo sin ReferenceError (IA_PENSANDO/IA_HISTORIAL) y actualiza contador', async () => {
  const ls = makeStorage();
  const chatChildren = [];
  const makeEl = (id, init = {}) => {
    const el = Object.assign({
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      disabled: false,
      style: {},
      className: '',
      classList: { contains: () => false, add() {}, remove() {} },
      focus() {},
      remove() {
        const idx = chatChildren.indexOf(el);
        if (idx >= 0) chatChildren.splice(idx, 1);
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      appendChild(child) { chatChildren.push(child); return child; }
    }, init);
    return el;
  };
  const els = {
    'ia-input': makeEl('ia-input', { value: '¿Cuál es la acción más urgente hoy en El Coco?' }),
    'ia-btn': makeEl('ia-btn'),
    'ia-chat': makeEl('ia-chat'),
    'ia-counter': makeEl('ia-counter')
  };
  let fetchCalled = null;
  const iaCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent, Promise, setTimeout,
    localStorage: ls,
    location: { hostname: 'agromotor.com.ar', port: '' },
    $: (id) => els[id] || chatChildren.find(c => c.id === id) || null,
    gv: () => '',
    AM_CONFIG: { claudeProxy: 'https://example.supabase.co/functions/v1/claude-proxy' },
    AM_SB: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok-test-123' } } }) } },
    amGetLoteActivo: () => ({ id: 'l-ia', nombre: 'El Coco', data: { cultivo: 'Maíz', superficie: 11.1 } }),
    fetch: async (url, opts) => {
      fetchCalled = { url, opts, body: JSON.parse(opts.body) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          content: [{ text: '## Acción urgente\n---\n### 🔴 Prioridad 1\n- Priorizá monitorear cogollero y ventana de pulverización mañana.' }],
          ia_remaining: 29,
          ia_total: 30
        })
      };
    },
    document: {
      getElementById: (id) => els[id] || null,
      createElement: () => makeEl('dyn-' + Math.random()),
      addEventListener() {}
    },
    window: null
  };
  iaCtx.window = iaCtx;
  vm.createContext(iaCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/asistente.js'), 'utf8'), iaCtx);

  await iaCtx.iaEnviar();

  assert.ok(fetchCalled, 'iaEnviar debe invocar el claudeProxy');
  assert.equal(fetchCalled.opts.headers.Authorization, 'Bearer tok-test-123');
  assert.equal(fetchCalled.body.messages.length, 1);
  assert.ok(fetchCalled.body.system.includes('El Coco'));
  assert.equal(els['ia-input'].value, '', 'debe limpiar el input al enviar');
  assert.equal(els['ia-btn'].disabled, false, 'debe rehabilitar el botón al terminar');
  assert.equal(els['ia-counter'].textContent, '29 de 30 consultas disponibles este mes');
  assert.equal(chatChildren.length, 2, 'debe dejar 2 burbujas (usuario + asistente) sin el typing');
  assert.ok(chatChildren[1].innerHTML.includes('Priorizá monitorear cogollero'));
  assert.ok(chatChildren[1].innerHTML.includes('<h3 class="ia-md-h2">Acción urgente</h3>'));
  assert.ok(chatChildren[1].innerHTML.includes('<hr class="ia-md-hr">'));
  assert.ok(chatChildren[1].innerHTML.includes('<h4 class="ia-md-h3">🔴 Prioridad 1</h4>'));
  assert.ok(chatChildren[1].innerHTML.includes('<ul class="ia-md-ul"><li>'));
  assert.ok(!chatChildren[1].innerHTML.includes('## Acción'));

  // Verificar que un segundo envío también funciona (IA_PENSANDO reseteado a false)
  els['ia-input'].value = 'Segunda consulta de seguimiento';
  await iaCtx.iaEnviar();
  assert.equal(fetchCalled.body.messages.length, 3, 'debe arrastrar historial previo (user + assistant + nuevo user)');
});

test('Clientes v2.1 (v291): WA abre chat normalizado a 549 aunque el cliente tenga 0 lotes y amToast sube por encima del modal', () => {
  const ls = makeStorage();
  let openedUrl = '';
  const cCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: ls,
    AM_LOTES: [],
    AM_SESION: { id: 'u-cli' },
    open: (url) => { openedUrl = url; },
    document: { getElementById: () => null },
    window: null
  };
  cCtx.window = cCtx;
  vm.createContext(cCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/clientes.js'), 'utf8'), cCtx);

  cCtx.AM_CLIENTES = [{ id: 'cli-jt', nombre: 'Jorge Tomassi', empresa: 'Los Tordos', telefono: '3454023644' }];
  cCtx.amClientesGuardar();
  cCtx.amClienteEnviarResumenWhatsApp('cli-jt');
  assert.ok(openedUrl.startsWith('https://wa.me/5493454023644?text='), 'Debe normalizar 10 digitos AR a 549 y abrir WhatsApp aunque tenga 0 lotes');
  assert.ok(decodeURIComponent(openedUrl).includes('Jorge Tomassi'));

  const loginSrc = fs.readFileSync(path.join(ROOT, 'js/login.js'), 'utf8');
  assert.ok(loginSrc.includes('z-index:20000'), 'amToast debe renderizar sobre modales');
});

test('Informe Integral PDF v2 (v294): recolecta memoria completa v2 y genera A4 WinAnsi limpio con todas las secciones', async () => {
  const texts = [];
  let savedFile = '';
  class MockJsPDF {
    constructor() { this._pages = 1; this.internal = { getNumberOfPages: () => this._pages }; }
    setFillColor() {}
    setDrawColor() {}
    setLineWidth() {}
    setTextColor() {}
    setFontSize() {}
    setFont() {}
    rect() {}
    roundedRect() {}
    line() {}
    addPage() { this._pages++; }
    setPage() {}
    splitTextToSize(s) { return [String(s)]; }
    text(t) { texts.push(Array.isArray(t) ? t.join(' ') : String(t)); }
    save(fn) { savedFile = fn; }
  }
  const loteFull = {
    id: 'l-pdf-v2',
    nombre: 'El Coco',
    _hidricoLive: { pct: 36, aguaUtilMm: 62, capacidadUtilMm: 171 },
    _climaPulvLive: { label: 'Aplicar con precaucion', vientoKmh: 11, hrPct: 60, deltaT: 5.2 },
    data: {
      clienteNombre: 'Lorenzetti',
      superficie: 11.1,
      coord: '-31.309,-58.073',
      cultivo: 'Maíz',
      fechaSiembra: '2026-12-17',
      rendimientoObjetivo: 8.2,
      antecesor: 'Soja',
      ndviSeguimiento: { fecha: '2026-11-28', mean: 0.54, delta: -0.13, cvPct: 20.5, ndmi: 0.24, ndre: 0.31, focos: [{ lat: -31.309, lon: -58.073, ndvi: 0.33 }] },
      labDatos: { ph: 6.4, mo: 3.1, p: 18, k: 240, cec: 21 },
      nutricionPlan: { cultivo: 'Maíz', rendimiento: 8.2, costoTotal: 195, resultados: { N: { kgFert: 180, fertNombre: 'Urea' } } },
      malezasLote: [{ nombre: 'Rama negra', nivel: 'alta' }],
      plagasMonitoreo: { cogollero: { nombre: 'Cogollero', valor: 22, estado: 'UDE superado' } },
      calidadAgua: { ph: 7.9, durezaPpm: 280, ce: 950, veredicto: 'Corregir pH y dureza' },
      margenRealResumen: { margenPlanHa: 577, margenRealHa: 540, deltaHa: -37, pctEjecutado: 64, gastadoHa: 310 },
      cosechaAnalisis: { rindeQqHa: 82, precioUSD: 205, netoAcopio: 171.4, decision: 'Almacenar en silo chapa' },
      huellaCarbono: { brutaTon: 207, brutaHa: 1700, netaTon: 110, aptoIscc: true, secuestroLoteT: 8.8, bonoLoteUSD: 178 },
      bitacora: [{ fecha: '2026-12-14', titulo: 'Recorrida', nota: 'Verificado foco norte sin daño severo.' }],
      ordenesTrabajo: [{ id: 'OT-101', tipo: 'pulverizacion', estado: 'enviada', productos: [{ nombre: 'Atrazina', dosis: 1.5, unidad: 'kg/ha' }] }]
    }
  };
  const pdfCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    AM_SESION: { nombre: 'Hernán Ferrari', rol: 'agronomo', matricula: '1234', cpia: 'CIER', email: 'ing@agro.com' },
    ENSO_DATA: { label: 'El Niño', prob_nino: 85, prob_neutro: 12, prob_nina: 3 },
    amGetLoteActivo: () => loteFull,
    amRadarEvaluarLote: () => ({ nivel: 'visita', motivo: 'Foco NDVI -0.13' }),
    amToast: () => {},
    jspdf: { jsPDF: MockJsPDF },
    document: { getElementById: () => null },
    window: null
  };
  pdfCtx.window = pdfCtx;
  vm.createContext(pdfCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pdf.js'), 'utf8'), pdfCtx);

  await pdfCtx.generarPDF();
  const full = texts.join('\n');
  assert.ok(savedFile.startsWith('AgroMotor_Informe_El_Coco_'), 'Debe guardar PDF con slug del lote');
  assert.ok(full.includes('INFORME AGRONOMICO INTEGRAL DEL LOTE'));
  assert.ok(full.includes('NDVI 0.54') && full.includes('NDMI humedad canopeo: 0.24') && full.includes('Focos GPS'));
  assert.ok(full.includes('Margen Real vs Plan') && full.includes('USD 540/ha'));
  assert.ok(full.includes('207 kg CO2-eq/t') && full.includes('ISCC APTO'));
  assert.ok(full.includes('Rama negra') && full.includes('Cogollero') && full.includes('Corregir pH y dureza'));
  assert.ok(full.includes('OT-101') && full.includes('Atrazina'));
  assert.ok(full.includes('Ing. Agr. Hernán Ferrari'));
  assert.ok(!/[\uD800-\uDFFF]/.test(full), 'No deben escapar emojis surrogate al PDF WinAnsi');
});

test('Landing v2, Onboarding v2, Admin v2 y mp-webhook idempotente (v296)', () => {
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(idx.includes('Sentinel-2') && idx.includes('Huella de Carbono') && idx.includes('Offline-First') && idx.includes('cebada'));

  const onb = fs.readFileSync(path.join(ROOT, 'js/onboarding.js'), 'utf8');
  assert.ok(onb.includes('#mod-lotes') && onb.includes('AgroMotor v2') && onb.includes('amOnbStart'));

  const adm = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  assert.ok(adm.includes('ia_calls_this_month') && adm.includes('MRR estimado') && adm.includes('Unit Economics Mensual'));

  const wh = fs.readFileSync(path.join(ROOT, 'supabase/functions/mp-webhook/index.ts'), 'utf8');
  assert.ok(wh.includes('yaAprobadoAntes') && wh.includes('authorized_payments') && wh.includes('amount_usd: usdRef'));
});

test('Maquinaria v2 (Calibracion + INTA PRECOP) y Matriz de Decision v2 (6 cultivos + precios reales) (v297)', () => {
  // 1. Maquinaria v2: Calibración sembradora + Pérdidas cosecha INTA PRECOP
  const mEls = {
    'mcal-dist': { value: '52.5' },
    'mcal-dens': { value: '72000' },
    'mcal-pg': { value: '92' },
    'mcal-pmg': { value: '310' },
    'mcal-merma': { value: '8' },
    'mcal-tramo': { value: '10' },
    'mcal-res': { innerHTML: '' },
    'mpre-cult': { value: 'Soja' },
    'mpre-precio': { value: '300' },
    'mpre-pre': { value: '6' },
    'mpre-cab': { value: '45' },
    'mpre-cola': { value: '20' },
    'mpre-ha': { value: '50' },
    'mpre-res': { innerHTML: '' }
  };
  let bitReg = null;
  const mqCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    DB: { maqs: { custom: { a: 7, t: [] } }, dosis: { Soja: 80 }, prods: { Soja: 0.72 } },
    $: (id) => mEls[id] || null,
    gv: (id) => (mEls[id] && mEls[id].value) || '',
    gi: (id) => parseFloat((mEls[id] && mEls[id].value) || '0') || 0,
    amBitacoraAgregar: (p) => { bitReg = p; },
    amToast: () => {},
    document: { addEventListener() {}, querySelectorAll: () => [] },
    window: null
  };
  mqCtx.window = mqCtx;
  vm.createContext(mqCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/maquinaria.js'), 'utf8'), mqCtx);

  const cal = mqCtx.maqCalcCalibracion();
  assert.ok(cal.semPorMetro > 4.2 && cal.semPorMetro < 4.7, 'Maiz 72k pl/ha a 52.5cm con PG 92% y 8% merma debe dar ~4.46 sem/m');
  assert.ok(cal.gramosEnTramo > 12 && cal.gramosEnTramo < 16, '10m de Maiz (~44.6 sem) con PMG 310g debe juntar ~13.8g');

  const pre = mqCtx.maqCalcPerdidasCosecha();
  assert.ok(pre.kgMaq > 80, '45+20 granos/m2 de Soja (~105 kg/ha) debe superar tolerancia INTA 80 kg/ha');
  assert.ok(pre.usdHa > 25 && pre.usdLote > 1200, 'Debe cuantificar perdida economica en USD/ha y lote');
  assert.ok(mEls['mpre-res'].innerHTML.includes('FUERA DE TOLERANCIA'));
  mqCtx.maqGuardarPrecopBitacora();
  assert.ok(bitReg && bitReg.tipo === 'cosecha' && bitReg.titulo.includes('PRECOP'));

  // 2. Matriz de Decisión v2: 6 cultivos (incluye Cebada), precios reales sin doble DEX y hereda lote activo
  const dEls = {
    'dec-cult-anterior': { value: '' },
    'dec-enso-sim': { value: 'nino' },
    'dec-peso-eco': { value: '50' },
    'dec-peso-lbl': { textContent: '' },
    'dec-lote-context': { innerHTML: '' },
    'dec-resultado': { innerHTML: '', classList: { remove() {}, add() {} } },
    'dec-placeholder': { classList: { remove() {}, add() {} } }
  };
  const dCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    amGetLoteActivo: () => ({ id: 'l-dec', nombre: 'El Coco', _hidricoLive: { aguaUtilMm: 130 }, data: { superficie: 40, antecesor: 'Soja', labDatos: { ph: 6.4, mo: 3.0 } } }),
    amGetPrecioGranoSync: (c) => ({ disponible: ({ Soja: 295, 'Maíz': 195, Trigo: 210, Cebada: 205, Girasol: 345, Sorgo: 170 })[c] || 200, fuente: 'Rosario' }),
    document: { getElementById: (id) => dEls[id] || null },
    window: null
  };
  dCtx.window = dCtx;
  vm.createContext(dCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/decision.js'), 'utf8'), dCtx);

  const rank = dCtx.decAnalizar();
  assert.equal(rank.length, 6, 'Matriz v2 debe evaluar los 6 cultivos incluyendo Cebada');
  assert.ok(rank.some(r => r.key === 'Cebada'), 'Debe incluir Cebada');
  assert.equal(dEls['dec-cult-anterior'].value, 'Soja', 'Debe heredar antecesor Soja del lote activo');
  const maiz = rank.find(r => r.key === 'Maiz');
  assert.equal(maiz.precioDisp, 195, 'Debe usar precio real de Maiz sin derivarlo de Soja');
  assert.ok(maiz.margenBruto > 600, 'Maiz en El Nino con precio real y sin doble DEX debe mostrar margen realista');
});

test('PRECOP en Cosecha Tab 7 (maicero), CSP en vercel.json, api/_guard JWT/Referer y telemetria errores (v298)', () => {
  // 1. PRECOP movido a Tab 7 de Cosecha + consejo especifico de cabezal maicero
  const appHtml = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  assert.ok(appHtml.includes('id="panel-precop"') && appHtml.includes("cosShowTab('precop')"), 'PRECOP debe vivir como Tab 7 de Cosecha');
  assert.ok(!appHtml.includes('id="maq-pane-precop"'), 'Maquinaria ya no debe duplicar el panel PRECOP');

  const cosSrc = fs.readFileSync(path.join(ROOT, 'js/cosecha.js'), 'utf8');
  assert.ok(cosSrc.includes('cabezal maicero') && cosSrc.includes('placas espigadoras') && cosSrc.includes('window.cosSyncPrecop = cosSyncPrecop'));

  // 2. CSP en vercel.json y favicon SVG
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const globalHdrs = vercelCfg.headers[0].headers;
  const csp = globalHdrs.find(h => h.key === 'Content-Security-Policy');
  assert.ok(csp && csp.value.includes("object-src 'none'") && csp.value.includes('xsbaqlqztppdpdcjgazz.supabase.co'), 'vercel.json debe incluir CSP completa');
  assert.ok(fs.existsSync(path.join(ROOT, 'favicon.svg')), 'favicon.svg debe existir');

  // 3. api/_guard Referer + JWT user_id + requireAuth estricto
  const guard = require(path.join(ROOT, 'api/_guard.js'));
  guard._resetRateLimits();
  let lastStatus = 200;
  let lastBody = null;
  const mkRes = () => ({
    setHeader() {},
    status(c) { lastStatus = c; return { json(b) { lastBody = b; }, end() {} }; }
  });
  const okBadRef = guard.applyApiGuard({ method: 'GET', headers: { referer: 'https://evil-scraper.example/p' } }, mkRes(), { bucket: 't1' });
  assert.equal(okBadRef, false);
  assert.equal(lastStatus, 403);

  const okStrictNoJwt = guard.applyApiGuard({ method: 'GET', headers: { origin: 'https://agromotor.com.ar' } }, mkRes(), { bucket: 't2', requireAuth: true });
  assert.equal(okStrictNoJwt, false);
  assert.equal(lastStatus, 401);

  const fakePayload = Buffer.from(JSON.stringify({ sub: 'usr-abc', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  const fakeJwt = 'hdr.' + fakePayload + '.sig';
  const okStrictWithJwt = guard.applyApiGuard({ method: 'GET', headers: { origin: 'https://agromotor.com.ar', authorization: 'Bearer ' + fakeJwt } }, mkRes(), { bucket: 't3', requireAuth: true });
  assert.equal(okStrictWithJwt, true);

  // 4. Telemetría errores en config.js y visor en admin.html
  const cfgSrc = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
  assert.ok(cfgSrc.includes('am_client_errors_v1') && cfgSrc.includes('window.amGetClientErrors'));
  const admSrc = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  assert.ok(admSrc.includes('renderClientErrorsCard') && admSrc.includes('favicon.svg'));
});

test('Centro de Alertas Proactivas v2 + Legal v2 + sw.js precache completo (v300)', () => {
  const ls = makeStorage();
  let waOpened = '';
  const nCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    encodeURIComponent,
    localStorage: ls,
    open: (u) => { waOpened = u; },
    document: { getElementById: () => null, addEventListener() {} },
    window: null
  };
  nCtx.window = nCtx;
  vm.createContext(nCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/notificaciones.js'), 'utf8'), nCtx);

  const flota = [
    {
      id: 'l-a', nombre: 'El Coco',
      _hidricoLive: { pct: 18, saturado: false },
      _climaPulvLive: { estado: 'optimo', label: 'Óptimo' },
      data: {
        cultivo: 'Maíz',
        ndviSeguimiento: { fecha: '2026-12-12', mean: 0.54, delta: -0.14, focos: [{ lat: -31.3, lon: -58.0 }] },
        plagasMonitoreo: { cog: { nombre: 'Cogollero', valor: 25, estado: 'UDE superado' } },
        malezasLote: [{ nombre: 'Rama negra' }],
        margenRealResumen: { margenPlanHa: 580, margenRealHa: 430, deltaHa: -150 },
        ordenesTrabajo: [{ id: 'OT-55', estado: 'enviada', creadaEn: new Date(Date.now() - 72 * 3600000).toISOString() }]
      }
    }
  ];
  nCtx.AM_LOTES = flota;
  const ev = nCtx.amEvaluarAlertasFlota(flota);
  assert.ok(ev.conteo.criticas >= 4, 'Debe detectar alertas criticas de Sentinel-2, agua <20%, plaga UDE y desvio margen');
  assert.ok(ev.conteo.preventivas >= 1, 'Debe detectar OT pendiente >48h');
  assert.ok(ev.conteo.oportunidades >= 1, 'Debe detectar oportunidad de ventana optima de pulverizacion');
  assert.equal(ev.alertas[0].nivel, 'critica', 'Debe ordenar criticas primero');

  nCtx.amCompartirParteAlertasWA();
  assert.ok(waOpened.startsWith('https://wa.me/?text=') && decodeURIComponent(waOpened).includes('PARTE DIARIO DE ALERTAS'));

  // Verificar precache sw.js completo contra todos los js/css cargados por app.html
  const appHtml = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const refs = [...appHtml.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)/g)].map(m => m[1]);
  const missing = [...new Set(refs)].filter(r => !swSrc.includes('./' + r));
  assert.deepEqual(missing, [], 'Todos los JS/CSS de app.html deben estar precacheados en sw.js');

  // Legal v2 actualizado
  const term = fs.readFileSync(path.join(ROOT, 'terminos.html'), 'utf8');
  const priv = fs.readFileSync(path.join(ROOT, 'privacidad.html'), 'utf8');
  assert.ok(term.includes('Huella de Carbono') && term.includes('campo.html') && term.includes('favicon.svg'));
  assert.ok(priv.includes('Offline-First') && priv.includes('favicon.svg'));
});


test('Blindaje Agronomico P0.1 + P0.2 + P0.3: bloqueo SENASA, Bitacora sin inventos y fuente unica de aplicaciones', () => {
  // P0.1: Catalogo depurado de prohibidos SENASA (Clorpirifos, Metamidofos) + guard activo
  const pulvSrc = fs.readFileSync(path.join(ROOT, 'js/pulverizacion.js'), 'utf8');
  assert.doesNotMatch(pulvSrc, /nombre:\s*['"]Clorpirifos/i, 'Clorpirifos no debe figurar como producto seleccionable');
  assert.doesNotMatch(pulvSrc, /nombre:\s*['"]Metamidofos/i, 'Metamidofos no debe figurar como producto seleccionable');
  assert.match(pulvSrc, /AM_PROHIBIDOS_SENASA/);
  assert.match(pulvSrc, /pulvValidarProductoSenasa/);

  // Ejecutar validador SENASA y bloqueo en pulvPrepararOrdenRapida
  let toastMsg = '';
  let switchCalled = false;
  const stub2d = new Proxy({}, { get: (_, prop) => prop === 'measureText' ? () => ({ width: 10 }) : (prop === 'createLinearGradient' || prop === 'createRadialGradient') ? () => ({ addColorStop(){} }) : () => {} });
  const stubEl = () => ({ className: '', textContent: '', innerHTML: '', value: '', width: 300, height: 150, style: {}, options: [], classList: { add(){}, remove(){}, toggle(){}, contains(){ return false; } }, addEventListener(){}, appendChild(){}, querySelectorAll(){ return []; }, getContext: () => stub2d });
  const pulvCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    localStorage: makeStorage(),
    navigator: {},
    document: { getElementById: () => stubEl(), querySelector: () => stubEl(), querySelectorAll: () => [], addEventListener: () => {}, createElement: () => stubEl() },
    addEventListener: () => {},
    amToast: (m) => { toastMsg = m; },
    switchMod: () => { switchCalled = true; },
    amGetLoteActivo: () => null,
    window: null
  };
  pulvCtx.window = pulvCtx;
  vm.createContext(pulvCtx);
  vm.runInContext(pulvSrc, pulvCtx);

  assert.equal(pulvCtx.pulvValidarProductoSenasa('Clorpirifos 48%').bloqueado, true);
  assert.equal(pulvCtx.pulvValidarProductoSenasa('Metamidofós 60%').bloqueado, true);
  assert.equal(pulvCtx.pulvValidarProductoSenasa('Endosulfán 35%').bloqueado, true);
  assert.equal(pulvCtx.pulvValidarProductoSenasa('Clorantraniliprol 20% SC').bloqueado, false);
  pulvCtx.pulvPrepararOrdenRapida({ tipo: 'insecticida', productoNombre: 'Clorpirifos 48%', dosis: 1.0 });
  assert.equal(switchCalled, false, 'pulvPrepararOrdenRapida debe bloquear principios activos prohibidos por SENASA');
  assert.match(toastMsg, /SENASA|Bloqueado/i);

  // P0.2: Bitacora desde Plagas, Malezas y Enfermedades no inventa 'Bueno' ni 'Adecuada' ni 'Controladas'
  const bitLogs = [];
  const loteTest = {
    id: 'l-blindaje', nombre: 'Lote Blindaje',
    data: {
      cultivo: 'soja',
      plagasMonitoreo: { bolillera_soja: { valor: 3, estado: 'high', nombre: 'Oruga Bolillera', unidad: 'larvas/m', umbral: 2, fecha: '2026-12-15', cultivo: 'soja' } },
      sanidadMonitoreo: { roya: { valor: 8, estado: 'high', nombre: 'Roya Asiática', unidad: '%', umbral: 5, fecha: '2026-12-15', cultivo: 'soja' } },
      malezasPresentes: { ryegrass: { nivel: 'alta', tamano: 'pasada', fecha: '2026-12-15' } }
    }
  };
  const sharedCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    localStorage: makeStorage(),
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    addEventListener: () => {},
    amGetLoteActivo: () => loteTest,
    amGuardarLotesEstado: () => {},
    amToast: () => {},
    amBitacoraAgregar: (entry) => { bitLogs.push(entry); },
    window: null
  };
  sharedCtx.window = sharedCtx;
  vm.createContext(sharedCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/plagas.js'), 'utf8'), sharedCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/alerta-sanitaria.js'), 'utf8'), sharedCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/malezas.js'), 'utf8'), sharedCtx);

  sharedCtx.amPlagasABitacora('bolillera_soja');
  sharedCtx.amSanidadABitacora('roya');
  sharedCtx.mzGuardarRelevamientoBitacora();
  assert.equal(bitLogs.length, 3, 'Los 3 modulos sanitarios deben registrar en Bitacora');
  assert.equal(bitLogs[0].quick.stand, 'Sin evaluar');
  assert.equal(bitLogs[0].quick.agua, 'Sin evaluar');
  assert.equal(bitLogs[0].quick.malezas, 'Sin evaluar');
  assert.equal(bitLogs[1].quick.stand, 'Sin evaluar');
  assert.equal(bitLogs[1].quick.agua, 'Sin evaluar');
  assert.equal(bitLogs[1].quick.malezas, 'Sin evaluar');
  assert.equal(bitLogs[2].quick.stand, 'Sin evaluar');
  assert.equal(bitLogs[2].quick.agua, 'Sin evaluar');
  assert.equal(bitLogs[2].quick.sanidad, 'Sin evaluar');

  // P0.3: Fuente unica amGetAplicacionesEjecutadas lee pulverizacion.aplicaciones y excluye borradores/ultimaOrden
  const cacheCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    localStorage: makeStorage(),
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: { appendChild: () => {} } },
    addEventListener: () => {},
    window: null
  };
  cacheCtx.window = cacheCtx;
  vm.createContext(cacheCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cache.js'), 'utf8'), cacheCtx);

  const loteApps = {
    id: 'l-apps', nombre: 'El Coco',
    data: {
      pulverizacion: {
        aplicaciones: [
          { id: 'ap-1', fecha: '2026-12-10', producto: 'Cletodim 24% + Atrazina 50%' },
          { id: 'ap-draft', fecha: '2026-12-14', producto: 'Dicamba 48%', estado: 'borrador' }
        ],
        ultimaOrden: { producto: 'Glifosato 48% (borrador no ejecutado)' }
      }
    }
  };
  const ejecutadas = cacheCtx.amGetAplicacionesEjecutadas(loteApps);
  assert.equal(ejecutadas.length, 1, 'Solo debe devolver aplicaciones ejecutadas, excluyendo borradores y ultimaOrden');
  assert.match(ejecutadas[0]._texto, /Cletodim 24%/);
  assert.doesNotMatch(ejecutadas[0]._texto, /Dicamba|Glifosato/);
});

test('Blindaje Agronomico P0.4 + P0.5 + P1.2: sin contaminacion entre lotes, vigencia por campania/historial y ruteo de alertas', async () => {
  // Cargar helpers canonicos de cache.js
  const loteA = {
    id: 'lote-A', nombre: 'Lote A',
    data: {
      cultivo: 'soja',
      calcKeys: {
        am_alertas_activas: JSON.stringify([{ id: 'plaga_cog', origen: 'plagas', categoria: 'plagas', modulo: 'plagas', titulo: 'Plaga: Cogollero' }])
      }
    }
  };
  const loteB = { id: 'lote-B', nombre: 'Lote B', data: { cultivo: 'trigo', calcKeys: {} } };
  let activo = loteA;

  const store = makeStorage();
  store.setItem('am_siembra_cultivo', 'soja');
  store.setItem('am_siembra_lat', '-31.39');
  store.setItem('am_siembra_lon', '-58.02');
  store.setItem('am_hidrico_awc', '200');
  store.setItem('am_hidrico_agua', '30');

  let resolveForecast;
  const forecastPromise = new Promise((res) => { resolveForecast = res; });

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Promise, URLSearchParams, parseFloat, parseInt, isNaN, isFinite,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    localStorage: store,
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: { appendChild: () => {} } },
    addEventListener: () => {},
    AM_LOTES: [loteA, loteB],
    amGetLoteActivo: () => activo,
    amGuardarLotesEstado: () => {},
    amOpenMeteo: () => forecastPromise,
    fetch: () => forecastPromise.then((d) => ({ ok: true, json: async () => d })),
    amToast: () => {},
    window: null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cache.js'), 'utf8'), ctx);
  ctx.AM_LOTES = [loteA, loteB];
  ctx.amGetLoteActivo = () => activo;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/alertas.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/plagas.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/alerta-sanitaria.js'), 'utf8'), ctx);

  // P0.4: Iniciar evaluarAlertas en Lote A, cambiar rapido a Lote B antes de que termine el fetch
  const evalP = ctx.Alertas.evaluarAlertas({
    incluirForecast: true,
    estadoHidrico: { awcMm: 200, aguaFinalMm: 30, deficitAcum: 65, diasEstres: 6, diasEtCritica: 2 }
  });
  activo = loteB;
  resolveForecast({ daily: { time: ['2026-12-16'], temperature_2m_max: [38], temperature_2m_min: [20], precipitation_sum: [0] } });
  await evalP;

  assert.equal(loteB.data.calcKeys.am_alertas_activas, undefined, 'Lote B no debe recibir alertas calculadas para Lote A');
  const alertasA = JSON.parse(loteA.data.calcKeys.am_alertas_activas || '[]');
  assert.ok(alertasA.some((a) => a.origen === 'plagas'), 'evaluarAlertas debe preservar alertas de plagas en Lote A');
  assert.ok(alertasA.some((a) => a.origen === 'motor-general'), 'Lote A debe recibir sus alertas generales');

  // P0.5: Conteo negativo rechazado, historial acumulado y vigencia por cultivo/antiguedad
  activo = loteA;
  ctx.amPlagasGuardarConteo('bolillera_soja', '-3');
  assert.equal(loteA.data.plagasMonitoreo && loteA.data.plagasMonitoreo.bolillera_soja, undefined, 'Conteo negativo debe ser rechazado');

  ctx.amPlagasGuardarConteo('bolillera_soja', '1');
  ctx.amPlagasGuardarConteo('bolillera_soja', '4');
  assert.equal(loteA.data.plagasMonitoreo.bolillera_soja.valor, 4);
  assert.equal(loteA.data.plagasMonitoreo.bolillera_soja.tipoUmbral, 'umbral_tecnico_referencia_inta');
  assert.equal(loteA.data.plagasHistorial.length, 2, 'plagasHistorial debe conservar evolucion temporal');

  // Vigencia: vence tras >21 dias o al cambiar cultivo a trigo
  assert.equal(ctx.amEsConteoVigente(loteA.data.plagasMonitoreo.bolillera_soja, loteA, 21), true);
  assert.equal(ctx.amEsConteoVigente({ valor: 5, estado: 'high', cultivo: 'soja', fecha: '2026-10-01' }, loteA, 21), false, 'Conteo de hace >21 dias debe vencer');
  assert.equal(ctx.amEsConteoVigente({ valor: 5, estado: 'high', cultivo: 'trigo', fecha: new Date().toISOString().slice(0, 10) }, loteA, 21), false, 'Conteo de trigo no aplica a campania activa de soja');

  // P1.2: Dashboard rutea alertas por categoria/origen (no manda alertas termicas a Enfermedades)
  const dashSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard.js'), 'utf8');
  assert.match(dashSrc, /Revisar alertas térmicas \/ fenológicas/);
  assert.match(dashSrc, /Revisar alertas de plagas/);
  assert.match(dashSrc, /Revisar alertas de enfermedades/);
  assert.doesNotMatch(dashSrc, /if \(alerts\.length > 0\) actions\.push\(\{ p:'alta', mod:'alerta-sanitaria'/);
});


test('Arranque sin pestaneos y Onboarding v2.1 (v305): anti-FOUC, SW controllerchange seguro, renderPanel idempotente y CTA primer lote', () => {
  const appHtml = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  const onbSrc = fs.readFileSync(path.join(ROOT, 'js/onboarding.js'), 'utf8');

  assert.match(appHtml, /<body class="dl-modo-nuevo">/);
  assert.match(appHtml, /id="am-promo-banner" style="display:none;/);
  assert.match(appHtml, /const _amHadController = !!navigator\.serviceWorker\.controller/);
  assert.match(appHtml, /if \(!_amHadController \|\| _amReloading\) return;/);

  assert.match(dlSrc, /_dlLastRenderKey/);
  assert.match(dlSrc, /_dlLastRenderHtml/);
  assert.match(dlSrc, /_dlRenderGen/);

  assert.match(onbSrc, /chips:\s*\[/);
  assert.match(onbSrc, /amOnbCrearPrimerLote/);
  assert.match(onbSrc, /Cargar mi primer lote/);
  assert.match(onbSrc, /window\.dlCrearLote/);

  // Verificar en VM real: usuario nuevo (solo Lote Principal) ve el boton 'Cargar mi primer lote'
  // en el paso 4 centrado y al tocarlo abre window.dlCrearLote()
  const appended = [];
  const mkNode = () => ({
    id: '', innerHTML: '', style: {},
    classList: { add(){}, remove(){}, contains(){ return false; } },
    addEventListener(){}, remove(){},
    getBoundingClientRect(){ return { top: 0, bottom: 0, left: 0, right: 0, width: 420, height: 260 }; }
  });
  let dlCrearCalled = false;
  const onbCtx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean,
    setTimeout: (fn) => { fn(); return 0; }, clearTimeout: () => {}, setInterval: () => 0,
    localStorage: makeStorage(),
    innerWidth: 1280, innerHeight: 800,
    AM_SESION: { nombre: 'Juan Perez' },
    AM_LOTES: [{ id: 'default', nombre: 'Lote Principal', data: {} }],
    dlCrearLote: () => { dlCrearCalled = true; },
    document: {
      createElement: () => { const n = mkNode(); appended.push(n); return n; },
      querySelector: () => null,
      getElementById: () => null,
      body: { appendChild: () => {} },
      addEventListener: () => {}
    },
    window: null
  };
  onbCtx.window = onbCtx;
  vm.createContext(onbCtx);
  vm.runInContext(onbSrc, onbCtx);
  onbCtx.amOnbStart();
  onbCtx.amOnbNext(); onbCtx.amOnbNext(); onbCtx.amOnbNext(); onbCtx.amOnbNext(); // paso 4 (index 4)
  const tooltipEl = appended.find(n => n.id === 'am-onboarding-tooltip');
  assert.ok(tooltipEl && tooltipEl.innerHTML.includes('Cargar mi primer lote'), 'Usuario sin lotes reales debe ver CTA Cargar mi primer lote en paso 4');
  assert.ok(parseFloat(tooltipEl.style.top) >= 40, 'Paso 4 debe quedar centrado en viewport y nunca recortado arriba');
  onbCtx.amOnbCrearPrimerLote();
  assert.equal(dlCrearCalled, true, 'amOnbCrearPrimerLote debe abrir el modal completo dlCrearLote()');
});


test('Vertical Arroz Pro (v307): Counce, Pyricularia real, Bombeo L/s/ha, Economia cascara + entero y Bitacora sin inventos', () => {
  const arrozSrc = fs.readFileSync(path.join(ROOT, 'js/arroz.js'), 'utf8');
  assert.doesNotMatch(arrozSrc, /seededRandom|Math\.random/, 'Arroz Pro no debe usar datos satelitales sinteticos aleatorios');

  const bitLogs = [];
  const rootEl = { innerHTML: '' };
  const loteArroz = {
    id: 'l-arroz-ss',
    nombre: 'Chacra San Salvador',
    data: { cultivo: 'Arroz', superficie: 80, coord: '-31.624, -58.505' }
  };
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, parseFloat, parseInt, isNaN, isFinite,
    setTimeout: () => 0, clearTimeout: () => {},
    localStorage: makeStorage(),
    document: { getElementById: (id) => (id === 'arroz-root' ? rootEl : null), querySelectorAll: () => [], addEventListener: () => {} },
    amGetLoteActivo: () => loteArroz,
    amGetLotePorId: (id) => (id === 'l-arroz-ss' ? loteArroz : null),
    amGuardarLotesEstado: () => {},
    amBitacoraAgregar: (e) => { bitLogs.push(e); },
    amToast: () => {},
    window: null
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(arrozSrc, ctx);

  // 1. Fenologia Counce en etapa reproductiva critica
  const fenFlo = ctx.arrozEvaluarFenologia('2026-09-20', 1240);
  assert.equal(fenFlo.etapa.code, 'R4–R5');
  assert.equal(fenFlo.etapa.riesgoFrio, true);

  // 2. Pyricularia alto riesgo con clima humedo y calido en ventana vulnerable
  const diasHum = Array.from({ length: 7 }, () => ({ tmean: 24, hr: 88 }));
  const pyriAlto = ctx.arrozEvaluarPyricularia(diasHum, 'R4–R5');
  assert.equal(pyriAlto.nivel, 'alto');
  assert.ok(pyriAlto.score >= 80);

  // 3. Calculadora de bombeo con caudal especifico INTA
  const b = ctx.arrozCalcBombeoData({ superficieHa: 80, caudalLs: 160, eficienciaPct: 82, sueloTipo: 'vertisol', fuenteEnergia: 'gasoil', consumoLh: 22, precioGasoilUsd: 1.15, diasRiegoCampana: 95, fechaSiembra: '2026-10-15' }, { et0Dia: 6.0, lluvia7d: 7, gddAcum: 850 });
  assert.equal(b.caudalEspecifico, 2.0);
  assert.ok(b.horasDia > 0 && b.costoHaCampana > 0);
  assert.match(b.alertaCaudal, /adecuado/i);

  // 4. Economia arroz cascara con bonificacion por % grano entero (>58% base)
  const ec = ctx.arrozCalcEconomiaData({ superficieHa: 80, rindeKgHa: 8500, precioCascaraUsdT: 265, enteroPct: 62, baseEnteroPct: 58, costoLabores: 210, costoSemilla: 145, costoFert: 260, costoFito: 185, costoBombeo: 290, costoSecadoFlete: 230, costoAlquiler: 280 });
  assert.ok(ec.precioEfectivoT > 265, 'Mayor % de grano entero debe bonificar precio efectivo');
  assert.ok(ec.margenHa > 0 && ec.peKgHa > 0);

  // 5. Renderiza UI y registra en Bitacora sin inventar campos no evaluados
  ctx.arrozInit();
  assert.ok(rootEl.innerHTML.includes('Lámina Satelital') && rootEl.innerHTML.includes('Bombeo'));
  ctx.arrozRegistrarBitacora('sanidad', 'pyricularia');
  assert.equal(bitLogs.length, 1);
  assert.equal(bitLogs[0].quick.stand, 'Sin evaluar');
  assert.equal(bitLogs[0].quick.agua, 'Sin evaluar');
  assert.equal(bitLogs[0].quick.malezas, 'Sin evaluar');
});

test('Integracion Arroz Pro + MNDWI real en api/ndvi.js + Plan Equipos y Empresas (v307)', () => {
  const ndviApi = fs.readFileSync(path.join(ROOT, 'api/ndvi.js'), 'utf8');
  const appHtml = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const navSrc = fs.readFileSync(path.join(ROOT, 'js/nav.js'), 'utf8');
  const lnvSrc = fs.readFileSync(path.join(ROOT, 'js/lote-nuevo.js'), 'utf8');
  const iaSrc = fs.readFileSync(path.join(ROOT, 'js/asistente.js'), 'utf8');
  const pdfSrc = fs.readFileSync(path.join(ROOT, 'js/pdf.js'), 'utf8');

  assert.match(ndviApi, /function mndwiRgb/);
  assert.match(ndviApi, /pctInundado/);
  assert.match(ndviApi, /pctAguaLibre/);
  assert.match(ndviApi, /pctSeco/);
  assert.match(appHtml, /id="mod-arroz"/);
  assert.match(appHtml, /js\/arroz\.js/);
  assert.match(appHtml, /Equipos y Empresas/);
  assert.match(indexHtml, /Equipos y Empresas/);
  assert.match(indexHtml, /Arroz Pro/);
  assert.match(swSrc, /\.\/js\/arroz\.js/);
  assert.match(navSrc, /window\.arrozInit/);
  assert.match(lnvSrc, /value="Arroz"/);
  assert.match(iaSrc, /ARROZ PRO/);
  assert.match(pdfSrc, /VERTICAL ARROZ PRO/);

  const loginSrc = fs.readFileSync(path.join(ROOT, 'js/login.js'), 'utf8');
  const dlSrc = fs.readFileSync(path.join(ROOT, 'js/dashboard-lotes.js'), 'utf8');
  assert.match(loginSrc, /'arroz'/, 'arroz debe estar habilitado en AM_PLANES');
  assert.match(loginSrc, /AM_SESION\.rol === 'admin'\) return true/);
  assert.match(dlSrc, /Lámina de agua arrocera · Riego por inundación/);
  assert.match(dlSrc, /if \(a\.mod === 'arroz'\) return -1/);
});
