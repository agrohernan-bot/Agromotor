// AGROMOTOR — maquinaria.js
// Productividad · Autonomía tolvas · Jornada · ROI
// Cargar máquina propia · Crucianelli · Agrometal · Apache · Tanzi · Súper Wálter · ERCA · Monumental

(function () {
  window.AM = window.AM || {};
  window.TC = window.TC || [];
  let _maqTolvasPropias = [];
  const MAQ_LABELS = {
    mixia: 'Crucianelli Mixia 13.5 m',
    plantor: 'Crucianelli Plantor 18.9 m',
    drilor: 'Crucianelli Drilor 10 m',
    pionera: 'Crucianelli Pionera 16.38 m',
    gringa: 'Crucianelli Gringa 18.9 m',
    domina: 'Crucianelli Domina 10.5 m',
    agrometalApx: 'Agrometal APX Seed Pro 12.6 m',
    agrometalApxl: 'Agrometal APX-L 19 m',
    agrometalTxPivot: 'Agrometal TX Pivot 2 9.8 m',
    agrometalTxMega: 'Agrometal TX Mega Gen 3 20.47 m',
    agrometalAdx: 'Agrometal ADX Magna 13 m',
    agrometalMx: 'Agrometal MX Max 15 m',
    apache54000: 'Apache 54000 Max 15 m',
    apache27000: 'Apache 27000+ 21 m',
    apache99000: 'Apache 99000 12.4 m',
    tanzi9200evox: 'Tanzi 9200 Air Drill EVOX 18.4 m',
    tanziSpecial3Evox: 'Tanzi Special 3 EVOX 14 m',
    tanziSpecial4: 'Tanzi Special 4 12 m',
    tanziSpecial5: 'Tanzi Special 5 18.9 m',
    superWalterW650Imperial: 'Super Walter W650 Imperial 16 m',
    superWalterW650Autotrailer: 'Super Walter W650 Autotrailer 12 m',
    superWalterW650AirDrill: 'Super Walter W650 Air Drill 12 m',
    superWalterW4500: 'Super Walter W4500 10 m',
    ercaPfPremium: 'ERCA PF Premium 14.7 m',
    ercaLinea7g: 'ERCA Linea 7 G / Serie 6G 18 m',
    ercaLinea7f: 'ERCA Linea 7 F / Serie 6F 15.21 m',
    ercaAirDrillTi13500: 'ERCA Air Drill Ti 13.500 14 m',
    monumentalAd8300: 'Monumental AD-8300 8.3 m',
    monumentalAd12000: 'Monumental AD-12000 11.5 m',
    monumentalAd16000: 'Monumental AD-16000 16 m',
    custom: 'Promedio nacional / personalizada 7 m'
  };

  // ── Helpers ──────────────────────────────────────────────────────────────
  function maqStorageKey() {
    const uid = (typeof AM_SESION !== 'undefined' && AM_SESION && AM_SESION.id) ? AM_SESION.id : 'local';
    return 'am_maquinaria_propias_v1_' + uid;
  }
  function maqAviso(msg, tipo) {
    if (typeof amToast === 'function') amToast(msg, tipo || 'ok');
    else alert(msg);
  }
  function maqLeerPropias() {
    try {
      const raw = localStorage.getItem(maqStorageKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(m => m && m.id && m.nombre) : [];
    } catch (_) { return []; }
  }
  function maqGuardarPropiasLista(arr) {
    localStorage.setItem(maqStorageKey(), JSON.stringify(arr));
  }
  function maqRegistrarPropias(propias) {
    propias.forEach(m => {
      DB.maqs[m.id] = {
        a: +m.a || 7,
        t: (m.t || []).map(t => ({ n: t.n || 'Tolva', v: +t.v || 0 })).filter(t => t.v > 0),
        f: m.f || 'Maquina propia cargada por el usuario.'
      };
    });
  }
  function maqOption(value, label, propia) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    if (propia) opt.dataset.propia = '1';
    return opt;
  }
  function maqRenderSelector() {
    const sel = $('m-maq');
    if (!sel || !DB || !DB.maqs) return;
    const actual = sel.value || 'custom';
    const propias = maqLeerPropias();
    maqRegistrarPropias(propias);
    sel.innerHTML = '';
    Object.keys(DB.maqs).forEach(id => {
      if (id === 'custom' || id.indexOf('usr_') === 0) return;
      sel.appendChild(maqOption(id, MAQ_LABELS[id] || id, false));
    });
    propias.forEach(m => sel.appendChild(maqOption(m.id, 'Propia - ' + m.nombre, true)));
    sel.appendChild(maqOption('custom', MAQ_LABELS.custom, false));
    sel.value = DB.maqs[actual] ? actual : 'custom';
  }

  // ── Sincronizar máquinas propias al selector ──────────────────────────────
  function maqSyncPropias() {
    maqRenderSelector();
  }

  // ── Cargar máquina seleccionada ───────────────────────────────────────────
  function loadMaq() {
    maqSyncPropias();
    const m = DB.maqs[gv('m-maq')];
    if (!m) return;
    $('m-ancho').value = m.a;
    const _ltMq = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const _cultMq = (_ltMq && _ltMq.data && _ltMq.data.cultivo) || 'Soja';
    const _prodDef = (DB.dosis && DB.dosis[_cultMq]) ? _cultMq : 'Soja';
    window.TC = m.t.map(t => ({ ...t, prod: _prodDef, pct: 100, dosis: (DB.dosis && DB.dosis[_prodDef]) || 80 }));
    const ficha = $('m-ficha');
    if (ficha) {
      ficha.innerHTML = '<span class="ai">ℹ️</span><div class="ac">' + (m.f || 'Ficha técnica no disponible.') + '</div>';
    }
    renderTC();
    calcMaq();
  }

  // ── Renderizar tolvas ─────────────────────────────────────────────────────
  function renderTC() {
    if (!window.TC.length) {
      $('m-tolvas').innerHTML = '<div class="alert info"><span class="ai">ℹ️</span><div class="ac">La fuente no trae litros de tolva normalizados. Para calcular autonomía por recarga usá <strong>Cargar máquina propia</strong> e ingresá las tolvas de tu equipo.</div></div>';
      return;
    }
    $('m-tolvas').innerHTML = window.TC.map((t, i) => `
      <div class="tr"><div class="trh"><span class="trn">📦 ${t.n}</span><span class="trv">${(t.v / 1000).toFixed(1)} m³ · ${t.v.toLocaleString()} L</span></div>
      <div class="grid-3">
        <div class="fg" style="margin-bottom:0"><label>Producto</label>
          <select onchange="window.TC[${i}].prod=this.value;syncD(${i})">
            ${Object.keys(DB.dosis).map(p => '<option value="' + p + '"' + (p === t.prod ? ' selected' : '') + '>' + p + '</option>').join('')}
          </select></div>
        <div class="fg" style="margin-bottom:0"><label>Dosis (kg/ha)</label>
          <input type="number" id="md-${i}" value="${DB.dosis[t.prod] || 80}" min="0" max="500" onchange="window.TC[${i}].dosis=+this.value||0"></div>
        <div class="fg" style="margin-bottom:0"><label>% llenado</label>
          <div class="sw"><input type="range" min="10" max="100" value="100" oninput="window.TC[${i}].pct=+this.value;sv('mp-${i}',this.value+'%')"><span class="sv" id="mp-${i}">100%</span></div></div>
      </div></div>`).join('');
    window.TC.forEach((t, i) => t.dosis = DB.dosis[t.prod] || 80);
  }
  function syncD(i) {
    const e = $('md-' + i);
    if (e) { e.value = DB.dosis[window.TC[i].prod] || 80; window.TC[i].dosis = +e.value; }
  }

  // ── Calcular productividad ────────────────────────────────────────────────
  function calcMaq() {
    const a = gi('m-ancho'), v = gi('m-vel'), ef = +gv('m-efic') || 0.85;
    const hs = gi('m-hs'), tr = gi('m-rec'), pe = gi('m-precio'), mg = gi('m-margen');
    (window.TC || []).forEach((t, i) => { const e = $('md-' + i); if (e) t.dosis = +e.value || 0; });
    const cT = (a * v * ef) / 10;
    let hpc = [], ti = [];
    for (const t of TC) {
      if (t.prod === 'Vacío' || !t.dosis) { ti.push({ ...t, ha: Infinity }); continue; }
      const d = DB.prods[t.prod]; if (d == null) { ti.push({ ...t, ha: Infinity }); continue; }
      const ve = t.v * (t.pct / 100), kg = ve * d, ha = kg / t.dosis;
      hpc.push(ha); ti.push({ ...t, ha, ve, kg });
    }
    const hl = hpc.length ? Math.min(...hpc) : Infinity;
    let hd = 0, rc = 0;
    if (hl < Infinity) {
      const hpc2 = hl / cT, hr = tr / 60; let td = hs, ha = 0, r = 0;
      while (td > 0) { const tf = Math.min(hpc2, td); ha += tf * cT; td -= tf; if (td > hr) { td -= hr; r++; } else break; }
      hd = ha; rc = r;
    } else hd = cT * hs;
    const hp = rc * (tr / 60), cr = hs > 0 ? hd / hs : 0;
    try { localStorage.setItem('am_maq_hd', String(hd.toFixed(1))); } catch(_) {}
    try {
      const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      if (lote) {
        lote.data = lote.data || {};
        lote.data.maquinaria = lote.data.maquinaria || {};
        lote.data.maquinaria.haDia = parseFloat(hd.toFixed(1));
        lote.data.maquinaria.ancho = a;
        lote.data.maquinaria.vel = v;
        lote.data.maquinaria.efic = ef;
        lote.data.maquinaria.modeloId = gv('m-maq') || 'custom';
        lote.data.maquinaria.modelo = MAQ_LABELS[gv('m-maq')] || (DB.maqs && DB.maqs[gv('m-maq')] && DB.maqs[gv('m-maq')].n) || gv('m-maq') || 'Sembradora';
        lote.data.sembConfig = Object.assign({}, lote.data.sembConfig || {}, { ancho: a, vel: v, efic: ef, haDia: parseFloat(hd.toFixed(1)) });
        if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      }
    } catch(_) {}
    if ($('m-ph')) $('m-ph').classList.add('hidden');
    if ($('m-res')) $('m-res').classList.remove('hidden');
    if ($('m-kpis')) $('m-kpis').innerHTML = `
      <div class="kc"><div class="kl">Ha/jornada</div><div class="kv">${hd.toFixed(1)}</div><div class="ku">reales con recargas</div></div>
      <div class="kc neutral"><div class="kl">Cap. teórica</div><div class="kv">${cT.toFixed(2)}</div><div class="ku">ha/h</div></div>
      <div class="kc ${rc > 3 ? 'warn' : 'neutral'}"><div class="kl">Recargas</div><div class="kv">${rc}</div><div class="ku">${hp.toFixed(1)} h perdidas</div></div>`;
    const _ltTime = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const _supTime = parseFloat((_ltTime && _ltTime.data && (_ltTime.data.superficie || _ltTime.data.ha)) || 0);
    if ($('m-lote-tiempo')) {
      const gasoilHa = 6.5 + (a > 14 ? 1.2 : 0);
      if (_supTime > 0 && cr > 0) {
        const hsLote = _supTime / cr;
        const jornLote = hd > 0 ? (_supTime / hd) : 0;
        const gasoilTot = Math.round(_supTime * gasoilHa);
        $('m-lote-tiempo').innerHTML = `<div class="maq-lote-bar">
          <span>📂 <strong>${_ltTime.nombre || 'Lote activo'} (${_supTime} ha):</strong></span>
          <span>⏱️ <strong>${hsLote.toFixed(1)} h</strong> efectivas (${jornLote.toFixed(2)} jornadas)</span>
          <span>⛽ <strong>${gasoilHa.toFixed(1)} L/ha</strong> (~${gasoilTot} L totales)</span>
        </div>`;
      } else {
        $('m-lote-tiempo').innerHTML = '';
      }
    }
    if ($('m-aut')) $('m-aut').innerHTML = ti.map(t => {
      if (t.prod === 'Vacío' || !t.dosis) return '';
      const lim = t.ha === hl;
      return `<div class="maq-aut-card${lim ? ' is-lim' : ''}">
        <div class="maq-aut-head">
          <div class="maq-aut-name">📦 ${t.n} → ${t.prod}</div>
          ${lim ? '<span class="maq-lim-badge">TOLVA LIMITANTE</span>' : ''}
        </div>
        <div class="maq-aut-meta">
          <span>Vol: <b>${t.ve?.toFixed(0) || '—'} L</b></span>
          <span>Kg: <b>${t.kg?.toFixed(0) || '—'} kg</b></span>
          <span>Autonomía: <b class="maq-aut-ha">${t.ha === Infinity ? '∞' : t.ha.toFixed(1) + ' ha'}</b></span>
        </div></div>`;
    }).join('') || '<div class="bh-loading-txt">Configurá tolvas para calcular autonomía por recarga.</div>';
    $('m-jorn').innerHTML = `<table class="dt"><tbody>
      <tr><td>Horas de jornada</td><td class="mn">${hs} h</td></tr>
      <tr><td>Horas efectivas</td><td class="mn">${(hs - hp).toFixed(1)} h</td></tr>
      <tr><td>Horas en recargas</td><td class="mn">${hp.toFixed(1)} h (${rc} × ${tr} min)</td></tr>
      <tr><td>Productividad real</td><td class="mn">${cr.toFixed(2)} ha/h</td></tr>
      <tr class="hl"><td>Ha por jornada</td><td class="mn">${hd.toFixed(1)} ha</td></tr>
      </tbody></table>`;
    if (pe > 0 && mg > 0) {
      const hpb = pe / mg, jpb = Math.ceil(hpb / hd);
      $('m-roi').classList.remove('hidden');
      $('m-roi-c').innerHTML = `<div class="rg">
        <div class="kc neutral"><div class="kl">Ha para payback</div><div class="kv">${hpb.toFixed(0)}</div><div class="ku">hectáreas</div></div>
        <div class="kc neutral"><div class="kl">Jornadas payback</div><div class="kv">${jpb}</div><div class="ku">días de trabajo</div></div>
      </div>`;
    }
  }

  // ── Cargar máquina propia ─────────────────────────────────────────────────
  window.maqNuevaPropia = function () {
    _maqTolvasPropias = [{ n: 'T1 Principal', v: 4000 }, { n: 'T2 Secundaria', v: 2000 }];
    $('mc-nombre').value = '';
    $('mc-ancho').value = $('m-ancho')?.value || 7;
    $('mc-ficha').value = '';
    $('m-custom-panel').classList.remove('hidden');
    maqRenderTolvasPropias();
  };
  window.maqCancelarPropia = function () {
    $('m-custom-panel').classList.add('hidden');
  };
  window.maqAgregarTolva = function () {
    _maqTolvasPropias.push({ n: 'T' + (_maqTolvasPropias.length + 1), v: 1000 });
    maqRenderTolvasPropias();
  };
  window.maqQuitarTolva = function (i) {
    _maqTolvasPropias.splice(i, 1);
    maqRenderTolvasPropias();
  };
  function maqRenderTolvasPropias() {
    const cont = $('mc-tolvas'); if (!cont) return;
    cont.innerHTML = _maqTolvasPropias.map((t, i) => `
      <div class="grid-3 mc-tolva-row" data-i="${i}" style="align-items:end;margin-bottom:.45rem">
        <div class="fg" style="margin-bottom:0"><label>Nombre</label><input type="text" class="mc-tolva-n" value="${t.n || ''}" placeholder="T${i + 1}"></div>
        <div class="fg" style="margin-bottom:0"><label>Capacidad (L)</label><input type="number" class="mc-tolva-v" value="${t.v || 0}" min="0" step="50"></div>
        <div style="display:flex;align-items:end"><button type="button" class="btn btn-s" onclick="maqQuitarTolva(${i})">Quitar</button></div>
      </div>`).join('') || '<div class="alert info"><span class="ai">ℹ️</span><div class="ac">Agregá al menos una tolva.</div></div>';
  }
  window.maqGuardarPropia = function () {
    const nombre = ($('mc-nombre')?.value || '').trim();
    const ancho = +($('mc-ancho')?.value || 0);
    if (!nombre) { maqAviso('Poné un nombre para la máquina.', 'warn'); return; }
    if (!ancho || ancho <= 0) { maqAviso('Revisá el ancho de labor.', 'warn'); return; }
    const tolvas = Array.from(document.querySelectorAll('.mc-tolva-row')).map((row, i) => ({
      n: (row.querySelector('.mc-tolva-n')?.value || ('T' + (i + 1))).trim(),
      v: +(row.querySelector('.mc-tolva-v')?.value || 0)
    })).filter(t => t.v > 0);
    if (!tolvas.length) { maqAviso('Cargá al menos una tolva con capacidad en litros.', 'warn'); return; }
    const id = 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const ficha = ($('mc-ficha')?.value || '').trim();
    const arr = maqLeerPropias();
    arr.push({ id, nombre, a: ancho, t: tolvas, f: ficha || 'Máquina propia: ' + nombre + '. ' + tolvas.length + ' tolva' + (tolvas.length !== 1 ? 's' : '') + ', ' + tolvas.reduce((s, t) => s + t.v, 0).toLocaleString('es-AR') + ' L totales.' });
    maqGuardarPropiasLista(arr);
    maqSyncPropias();
    $('m-maq').value = id;
    $('m-custom-panel').classList.add('hidden');
    loadMaq();
    maqAviso('Máquina guardada en tu nómina.', 'ok');
  };
  window.maqEliminarPropia = function () {
    maqSyncPropias();
    const sel = $('m-maq'); if (!sel) return;
    const opt = sel.options[sel.selectedIndex];
    if (!opt || opt.dataset.propia !== '1') { maqAviso('Seleccioná primero una máquina propia para quitarla.', 'warn'); return; }
    if (!confirm('¿Quitar esta máquina de tu nómina?')) return;
    const arr = maqLeerPropias().filter(m => m.id !== sel.value);
    maqGuardarPropiasLista(arr);
    delete DB.maqs[sel.value];
    sel.value = 'mixia';
    maqSyncPropias();
    loadMaq();
    maqAviso('Máquina quitada.', 'ok');
  };

  // ── TABS MAQUINARIA v2 + CALIBRACIÓN + INTA PRECOP ────────────────────────
  const MAQ_CAL_PRESETS = {
    Maiz:    { dist: 52.5, dens: 72000,   pg: 92, pmg: 310, merma: 8  },
    Soja:    { dist: 52.5, dens: 340000,  pg: 88, pmg: 165, merma: 10 },
    Girasol: { dist: 52.5, dens: 52000,   pg: 90, pmg: 62,  merma: 10 },
    Sorgo:   { dist: 52.5, dens: 150000,  pg: 85, pmg: 28,  merma: 12 },
    Trigo:   { dist: 17.5, dens: 2800000, pg: 90, pmg: 36,  merma: 12 },
    Cebada:  { dist: 17.5, dens: 2600000, pg: 90, pmg: 44,  merma: 12 }
  };

  // Tablas oficiales INTA PRECOP: granos/m² equivalentes a 10 kg/ha + tolerancia kg/ha
  const MAQ_PRECOP = {
    Soja:    { granosPor10Kg: 6.2,  tol: 80,  precioDef: 295 },
    Maiz:    { granosPor10Kg: 3.3,  tol: 120, precioDef: 195 },
    Trigo:   { granosPor10Kg: 28.0, tol: 70,  precioDef: 210 },
    Cebada:  { granosPor10Kg: 23.0, tol: 70,  precioDef: 205 },
    Girasol: { granosPor10Kg: 16.0, tol: 50,  precioDef: 345 },
    Sorgo:   { granosPor10Kg: 36.0, tol: 80,  precioDef: 170 }
  };

  let _ultimoPrecop = null;

  function maqSwitchTab(tab) {
    ['prod', 'cal', 'precop'].forEach(function (t) {
      var p = $('maq-pane-' + t);
      if (p) p.classList.toggle('hidden', t !== tab);
    });
    document.querySelectorAll('.maq-tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-maq-tab') === tab);
    });
    if (tab === 'cal') maqCalcCalibracion();
    if (tab === 'precop') {
      var lt = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      if (lt && lt.data) {
        var sup = parseFloat(lt.data.superficie || lt.data.ha || 0);
        if (sup > 0 && $('mpre-ha')) $('mpre-ha').value = sup;
        var cultRaw = String(lt.data.cultivo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (MAQ_PRECOP[cultRaw] && $('mpre-cult')) $('mpre-cult').value = cultRaw;
      }
      maqCalcPerdidasCosecha();
    }
  }

  function maqCalPreset() {
    var k = gv('mcal-cult') || 'Maiz';
    var pr = MAQ_CAL_PRESETS[k] || MAQ_CAL_PRESETS.Maiz;
    if ($('mcal-dist'))  $('mcal-dist').value  = pr.dist;
    if ($('mcal-dens'))  $('mcal-dens').value  = pr.dens;
    if ($('mcal-pg'))    $('mcal-pg').value    = pr.pg;
    if ($('mcal-pmg'))   $('mcal-pmg').value   = pr.pmg;
    if ($('mcal-merma')) $('mcal-merma').value = pr.merma;
    maqCalcCalibracion();
  }

  function maqCalcCalibracion() {
    var distCm = parseFloat(($('mcal-dist') || {}).value) || 52.5;
    var densObj = parseFloat(($('mcal-dens') || {}).value) || 72000;
    var pg = Math.max(40, Math.min(100, parseFloat(($('mcal-pg') || {}).value) || 92));
    var pmg = Math.max(5, parseFloat(($('mcal-pmg') || {}).value) || 310);
    var merma = Math.max(0, Math.min(50, parseFloat(($('mcal-merma') || {}).value) || 8));
    var tramo = Math.max(1, parseFloat(($('mcal-tramo') || {}).value) || 10);

    var coefLogro = (pg / 100) * (1 - merma / 100);
    var semHa = coefLogro > 0 ? densObj / coefLogro : densObj;
    var metrosLinealesHa = 10000 / (distCm / 100);
    var semPorMetro = semHa / metrosLinealesHa;
    var semEnTramo = semPorMetro * tramo;
    var kgHa = (semHa * pmg) / 1000000;
    var gramosEnTramo = (semEnTramo * pmg) / 1000;
    var distEntreSemCm = semPorMetro > 0 ? (100 / semPorMetro) : 0;

    // Verificación opcional de cuerpos
    var cVals = ['mcal-c1', 'mcal-c2', 'mcal-c3']
      .map(function (id) { return parseFloat(($ (id) || {}).value); })
      .filter(function (v) { return isFinite(v) && v > 0; });
    var verifHtml = '';
    if (cVals.length > 0 && semEnTramo > 0) {
      var prom = cVals.reduce(function (a, b) { return a + b; }, 0) / cVals.length;
      var desvioPct = ((prom - semEnTramo) / semEnTramo) * 100;
      var absD = Math.abs(desvioPct);
      var cls = absD <= 5 ? '' : absD <= 10 ? ' is-warn' : ' is-bad';
      var msg = absD <= 5
        ? '✅ Calibración dentro de tolerancia (±5%): ' + prom.toFixed(1) + ' sem/' + tramo + ' m vs ' + semEnTramo.toFixed(1) + ' objetivo (' + (desvioPct >= 0 ? '+' : '') + desvioPct.toFixed(1) + '%).'
        : '⚠️ Desvío de ' + (desvioPct >= 0 ? '+' : '') + desvioPct.toFixed(1) + '% (' + prom.toFixed(1) + ' vs ' + semEnTramo.toFixed(1) + ' sem en ' + tramo + ' m). ' + (desvioPct > 0 ? 'Bajar relación de caja / revisar vacío o enrasador.' : 'Subir relación de caja / revisar placa o presión de vacío.');
      verifHtml = '<div class="maq-diag-box' + cls + '">' + msg + '</div>';
    }

    var res = {
      semHa: Math.round(semHa),
      semPorMetro: Math.round(semPorMetro * 100) / 100,
      semEnTramo: Math.round(semEnTramo * 10) / 10,
      gramosEnTramo: Math.round(gramosEnTramo * 10) / 10,
      kgHa: Math.round(kgHa * 10) / 10,
      distEntreSemCm: Math.round(distEntreSemCm * 10) / 10
    };

    var box = $('mcal-res');
    if (box) {
      box.innerHTML =
        '<div class="maq-cal-grid">' +
          '<div class="maq-cal-kpi"><div class="kl">Semillas / metro</div><div class="kv">' + res.semPorMetro.toFixed(2) + '</div><div class="ku">espaciado ~' + res.distEntreSemCm.toFixed(1) + ' cm</div></div>' +
          '<div class="maq-cal-kpi"><div class="kl">Juntar en ' + tramo + ' m</div><div class="kv">' + res.semEnTramo.toFixed(1) + ' sem</div><div class="ku">' + res.gramosEnTramo.toFixed(1) + ' g por surco</div></div>' +
          '<div class="maq-cal-kpi"><div class="kl">Dosis total</div><div class="kv">' + res.kgHa.toFixed(1) + ' kg/ha</div><div class="ku">' + res.semHa.toLocaleString('es-AR') + ' sem/ha</div></div>' +
        '</div>' +
        '<div class="maq-diag-box">📏 <strong>Regla práctica a campo:</strong> marcá <strong>' + tramo + ' metros</strong> en un surco (o girá la rueda motriz lo equivalente), recolectá la descarga de al menos 3 cuerpos y verificá <strong>' + res.semEnTramo.toFixed(1) + ' semillas (' + res.gramosEnTramo.toFixed(1) + ' g)</strong> por cuerpo con tolerancia ±5%.</div>' +
        verifHtml;
    }
    return res;
  }

  function maqCalcPerdidasCosecha() {
    var cult = gv('mpre-cult') || 'Soja';
    var ref = MAQ_PRECOP[cult] || MAQ_PRECOP.Soja;
    var precioInp = $('mpre-precio');
    var precio = parseFloat((precioInp || {}).value);
    if (!isFinite(precio) || precio <= 0) precio = ref.precioDef;
    var preG = Math.max(0, parseFloat(($('mpre-pre') || {}).value) || 0);
    var cabG = Math.max(0, parseFloat(($('mpre-cab') || {}).value) || 0);
    var colaG = Math.max(0, parseFloat(($('mpre-cola') || {}).value) || 0);
    var ha = Math.max(1, parseFloat(($('mpre-ha') || {}).value) || 50);

    var kgPre  = Math.round((preG / ref.granosPor10Kg) * 10);
    var kgCab  = Math.round((cabG / ref.granosPor10Kg) * 10);
    var kgCola = Math.round((colaG / ref.granosPor10Kg) * 10);
    var kgMaq  = kgCab + kgCola;
    var kgTot  = kgPre + kgMaq;
    var usdHa  = Math.round((kgMaq / 1000) * precio * 10) / 10;
    var usdLote = Math.round(usdHa * ha);

    var sobreTol = kgMaq > ref.tol;
    var causaCab = cult === 'Maiz'
      ? 'en <strong>cabezal maicero</strong> revisar apertura de placas espigadoras, velocidad de cadenas/rolos arrancadores, altura de puntones y velocidad de avance (<=7–8 km/h).'
      : (cult === 'Girasol'
        ? 'en <strong>cabezal girasolero</strong> revisar altura de bandejas, velocidad del molinete destroncador y avance suave.'
        : 'revisar altura de corte, velocidad de molinete (15–20% > avance), estado de cuchillas/punteras y velocidad de avance.');
    var causa = kgCab >= kgCola
      ? 'Mayor pérdida en <strong>Cabezal (' + kgCab + ' kg/ha)</strong>: ' + causaCab
      : 'Mayor pérdida en <strong>Cola / Trilla (' + kgCola + ' kg/ha)</strong>: revisar apertura de cóncavo, RPM de rotor/cilindro, viento de limpieza y apertura de zarandas.';

    _ultimoPrecop = { cult: cult, kgPre: kgPre, kgCab: kgCab, kgCola: kgCola, kgMaq: kgMaq, kgTot: kgTot, tol: ref.tol, usdHa: usdHa, usdLote: usdLote, ha: ha };

    var box = $('mpre-res');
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
        '<button type="button" class="btn btn-p btn-full" style="margin-top:.75rem" onclick="window.maqGuardarPrecopBitacora&&window.maqGuardarPrecopBitacora()">📓 Registrar control PRECOP en Bitácora</button>';
    }
    return _ultimoPrecop;
  }

  function maqGuardarPrecopBitacora() {
    if (!_ultimoPrecop) maqCalcPerdidasCosecha();
    if (!_ultimoPrecop) return;
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: 'cosecha',
        titulo: 'Control PRECOP Cosecha · ' + _ultimoPrecop.cult,
        nota: 'Pérdida máquina: ' + _ultimoPrecop.kgMaq + ' kg/ha (Cabezal ' + _ultimoPrecop.kgCab + ' + Cola ' + _ultimoPrecop.kgCola + ' · Precosecha ' + _ultimoPrecop.kgPre + ') vs Tol. ' + _ultimoPrecop.tol + ' kg/ha · Impacto USD ' + _ultimoPrecop.usdHa + '/ha.'
      });
      maqAviso('📓 Control PRECOP guardado en Bitácora del lote', 'ok');
    }
  }

  document.addEventListener('DOMContentLoaded', maqSyncPropias);

  // Exponer globalmente
  window.calcMaq = calcMaq;
  window.loadMaq = loadMaq;
  window.renderTC = renderTC;
  window.syncD = syncD;
  window.maqSwitchTab = maqSwitchTab;
  window.maqCalPreset = maqCalPreset;
  window.maqCalcCalibracion = maqCalcCalibracion;
  window.maqCalcPerdidasCosecha = maqCalcPerdidasCosecha;
  window.maqGuardarPrecopBitacora = maqGuardarPrecopBitacora;
  window.maqAplicarAPlanificacion = function () {
    calcMaq();
    try {
      const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      if (lote && lote.data && lote.data.maquinaria) {
        const g = window.AM_CAMPANIA_GRUPO_ACTIVO || 'verano';
        lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
        lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
        lote.data.planificacionSiembra[g].sembConfig = Object.assign({}, lote.data.planificacionSiembra[g].sembConfig || {}, {
          ancho: lote.data.maquinaria.ancho,
          vel: lote.data.maquinaria.vel,
          efic: lote.data.maquinaria.efic
        });
        if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      }
    } catch (_) {}
    maqAviso('Sembradora sincronizada con Operativa de Planificación', 'ok');
    if (typeof window.dlVolverAnterior === 'function') window.dlVolverAnterior();
  };
  window.maqSyncPropias = maqSyncPropias;
})();
