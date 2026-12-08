// ════════════════════════════════════════════════════════
// AGROMOTOR — hidrico.js
// Balance hídrico FAO-56 · ENSO/NOAA
// Rendimiento alcanzable · Riego suplementario
// Stress Test percentil 20-80 · GDD y floración
// ════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════
// MÓDULO BALANCE HÍDRICO Y ESCENARIO CLIMÁTICO
// ════════════════════════════════════════════════════════
(function() {
  window.AM = window.AM || {};
  window.AM.hidrico = {};

  // Base de requerimientos hídricos por cultivo (FAO-56 + datos INTA)
  // ETc total del ciclo (mm), Kc promedio, coeficiente respuesta Ky (FAO)
  const BH_CULTIVOS = {
    Soja:    { etcMin:480, etcMax:650, etcMed:560, ky:0.85, kc:[0.4,0.75,1.15,0.75,0.5],
               periodos:['Vegetativo','Floración','Llenado granos','Madurez','Total'],
               dias:[35,25,45,30,135], critico:'R3-R6 (llenado de granos)',
               mmPorTon:155, nPorTon:3.0, pPorTon:0.75 },
    Maíz:    { etcMin:500, etcMax:800, etcMed:640, ky:1.25, kc:[0.3,0.7,1.2,1.0,0.6],
               periodos:['Vegetativo','Pre-floración','Floración','Llenado','Madurez'],
               dias:[35,20,20,35,20], critico:'VT-R2 (floración)',
               mmPorTon:85, nPorTon:22, pPorTon:3.5 },
    Trigo:   { etcMin:380, etcMax:560, etcMed:450, ky:1.15, kc:[0.7,0.9,1.15,0.9,0.3],
               periodos:['Implantación','Macollaje','Encañazón','Grano lechoso','Madurez'],
               dias:[20,30,35,25,20], critico:'Floración-llenado',
               mmPorTon:120, nPorTon:28, pPorTon:5.0 },
    Girasol: { etcMin:600, etcMax:900, etcMed:700, ky:0.95, kc:[0.35,0.7,1.15,0.85,0.5],
               periodos:['Vegetativo','Pre-floración','Floración','Llenado','Madurez'],
               dias:[25,25,30,30,20], critico:'Floración (R4-R6)',
               mmPorTon:320, nPorTon:18, pPorTon:3.0 },
    Sorgo:   { etcMin:380, etcMax:700, etcMed:520, ky:0.90, kc:[0.35,0.7,1.10,0.9,0.55],
               periodos:['Vegetativo','Pre-floración','Floración','Llenado','Madurez'],
               dias:[30,20,20,35,20], critico:'Floración-llenado',
               mmPorTon:100, nPorTon:20, pPorTon:3.5 },
  };

  function bhEl(id) {
    return document.getElementById(id);
  }

  function bhEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function(ch) {
      return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch];
    });
  }

  function bhLoteActivo() {
    try {
      return typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    } catch(_) {
      return null;
    }
  }

  function bhLeerBitacora(lote) {
    try {
      var loteId = lote && lote.id ? String(lote.id) : '';
      var raw = localStorage.getItem('am_bitacora_v2');
      var global = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(global)) global = [];
      var delLote = lote && lote.data && Array.isArray(lote.data.bitacora) ? lote.data.bitacora : [];
      var map = {};
      global.concat(delLote).forEach(function(e) {
        if (!e) return;
        if (loteId && e.loteId && String(e.loteId) !== loteId) return;
        map[e.id || ((e.fecha || '') + '_' + (e.hora || '') + '_' + (e.tipo || ''))] = e;
      });
      return Object.keys(map).map(function(k) { return map[k]; }).sort(function(a,b) {
        return String(b.fecha || '').localeCompare(String(a.fecha || '')) || String(b.hora || '').localeCompare(String(a.hora || ''));
      });
    } catch(_) {
      return [];
    }
  }

  function bhLecturaHidrica(lote) {
    var bit = bhLeerBitacora(lote);
    for (var i = 0; i < bit.length; i++) {
      var q = bit[i] && bit[i].quick;
      if (q && q.agua && q.agua !== 'Adecuada') return { entrada: bit[i], quick: q };
    }
    return bit.length && bit[0].quick ? { entrada: bit[0], quick: bit[0].quick } : null;
  }

  function bhRenderContextoRecorrida() {
    var box = bhEl('bh-contexto-recorrida');
    if (!box) return;
    var lote = bhLoteActivo();
    var lectura = bhLecturaHidrica(lote);
    if (!lectura) {
      box.innerHTML = '';
      return;
    }
    var q = lectura.quick;
    var agua = q.agua || 'Sin lectura';
    var alta = agua === 'Deficit visible';
    var media = agua === 'Justa';
    var border = alta ? '#C94A2A' : media ? '#B87A20' : '#2A7A4A';
    var bg = alta ? 'rgba(201,74,42,.08)' : media ? 'rgba(184,122,32,.09)' : 'rgba(42,122,74,.08)';
    var rec = alta
      ? 'Recalcular balance y validar agua util antes de fertilizar o aplicar.'
      : media
        ? 'Seguir perfil y programar nueva recorrida si no hay reposicion.'
        : 'Mantener seguimiento semanal.';
    box.innerHTML = ''
      + '<div class="card" style="margin:1rem 0;border:1.5px solid ' + border + ';background:' + bg + '">'
      + '<div style="display:flex;justify-content:space-between;gap:1rem;align-items:flex-start;margin-bottom:.75rem">'
      + '<div><div style="font-size:.68rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:rgba(74,46,26,.55)">Ultima recorrida hidrica</div>'
      + '<div style="font-size:1.25rem;font-weight:800;color:' + border + ';margin-top:.15rem">' + bhEsc(agua) + '</div></div>'
      + '<span style="font-size:.75rem;color:rgba(74,46,26,.55);white-space:nowrap">' + bhEsc(lectura.entrada.fecha || '') + '</span></div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:.45rem .8rem;font-size:.8rem;color:rgba(31,23,18,.72)">'
      + '<span>Estado: <strong>' + bhEsc(q.estado || '-') + '</strong></span>'
      + '<span>Stand: <strong>' + bhEsc(q.stand || '-') + '</strong></span>'
      + '<span>Sanidad: <strong>' + bhEsc(q.sanidad || '-') + '</strong></span>'
      + '<span>Malezas: <strong>' + bhEsc(q.malezas || '-') + '</strong></span>'
      + '</div>'
      + '<div style="margin-top:.8rem;font-size:.84rem;line-height:1.45;color:rgba(31,23,18,.82)">' + bhEsc(rec) + '</div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.5rem;margin-top:.9rem">'
      + '<button type="button" class="btn" style="padding:.55rem .7rem" onclick="window.bhRegistrarResolucion&&window.bhRegistrarResolucion(\'recalcular\')">Recalcular balance</button>'
      + '<button type="button" class="btn" style="padding:.55rem .7rem" onclick="window.bhRegistrarResolucion&&window.bhRegistrarResolucion(\'recorrida\')">Programar recorrida</button>'
      + '<button type="button" class="btn" style="padding:.55rem .7rem" onclick="window.bhRegistrarResolucion&&window.bhRegistrarResolucion(\'ajustar_agua\')">Ajustar agua util</button>'
      + '<button type="button" class="btn" style="padding:.55rem .7rem" onclick="window.bhRegistrarResolucion&&window.bhRegistrarResolucion(\'riego\')">Derivar a riego</button>'
      + '</div></div>';
  }

  function bhGuardarBitacora(entrada) {
    try {
      var raw = localStorage.getItem('am_bitacora_v2');
      var lista = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(lista)) lista = [];
      lista.push(entrada);
      localStorage.setItem('am_bitacora_v2', JSON.stringify(lista.slice(-200)));
    } catch(_) {}
    var lote = bhLoteActivo();
    if (lote) {
      lote.data = lote.data || {};
      var lb = Array.isArray(lote.data.bitacora) ? lote.data.bitacora.slice() : [];
      lb.push(entrada);
      lote.data.bitacora = lb.slice(-200);
      lote.data.ultimaResolucionHidrica = entrada;
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    }
  }

  // Ajuste ENSO para precipitaciones pampa argentina
  // Fuente: análisis histórico INTA/ORA sobre 1970-2020
  // Zona núcleo pampeana. Ajuste en % vs. media histórica
  const BH_ENSO_AJUSTE = {
    nino:  { var:+18, label:'El Niño', color:'#2A7A4A',
             desc:'Las precipitaciones suelen superar el promedio histórico en un 15-20% en la región pampeana. Mayor riesgo de excesos hídricos en etapas vegetativas. Buen año para rendimientos de soja y maíz.' },
    neutro:{ var:0,   label:'Neutro',  color:'#2A5A8C',
             desc:'Precipitaciones cercanas al promedio histórico. Alta variabilidad interanual. Las decisiones deben basarse principalmente en el pronóstico de corto plazo y la reserva de agua en el perfil.' },
    nina:  { var:-18, label:'La Niña', color:'#C94A2A',
             desc:'Las precipitaciones suelen estar un 15-20% por debajo del promedio. Lluvias con mayor variabilidad espacial entre lotes. Mayor riesgo de déficit hídrico en floración y llenado de granos.' },
  };

  // Precipitación base por mes para la región pampeana núcleo (mm/mes · promedio histórico)
  // Se ajusta con NASA POWER si está disponible
  const BH_PRECIP_BASE = {
    Soja:    [55,65,75,60,40,20,15,25,40,55,65,60], // oct-sep
    Maíz:    [55,65,75,60,40,20,15,25,40,55,65,60],
    Trigo:   [45,55,60,55,40,30,25,30,45,55,60,55],
    Girasol: [55,65,75,60,40,20,15,25,40,55,65,60],
    Sorgo:   [55,65,75,60,40,20,15,25,40,55,65,60],
  };

  // ── CONSULTA ENSO (NOAA) ──────────────────────────────
  window.ENSO_DATA = { fase:'neutro', label:'Neutro', prob_nino:15, prob_neutro:55, prob_nina:30, sinopsis:'', ts:null };

  async function consultarENSO() {
    const panel = $('enso-panel');
    const ts    = $('enso-ts');
    if (panel) panel.innerHTML = '<div style="text-align:center;padding:1rem;font-size:.82rem;color:rgba(74,46,26,.5)">⟳ Consultando base de datos ENSO...</div>';
    if (ts) ts.textContent = 'actualizando...';

    let fase = 'neutro';
    let oniValor = 0.0;
    let trimestreStr = 'MAM 2026';
    let sinopsis = 'Sinopsis desde base de datos de AgroENSO.';
    let probNino = 20, probNeutro = 55, probNina = 25;
    let cargadoDeDb = false;
    let probCpc = null;

    if (typeof window.amEnsoGetProbabilidades === 'function') {
      try {
        probCpc = await window.amEnsoGetProbabilidades(false);
        var rowCpc = probCpc && Array.isArray(probCpc.rows) ? probCpc.rows[0] : null;
        if (rowCpc) {
          fase = rowCpc.dominante || fase;
          probNino = rowCpc.nino;
          probNeutro = rowCpc.neutro;
          probNina = rowCpc.nina;
          trimestreStr = rowCpc.season + ' ' + rowCpc.year;
          sinopsis = 'Pronostico probabilistico NOAA/CPC: ' + rowCpc.label + ' con ' +
            Math.max(rowCpc.nino, rowCpc.neutro, rowCpc.nina) + '% de ' +
            (rowCpc.dominante === 'nino' ? 'El Nino' : rowCpc.dominante === 'nina' ? 'La Nina' : 'Neutral') + '.';
          cargadoDeDb = true;
        }
      } catch(e) {
        console.warn('[ENSO] Probabilidades NOAA/CPC no disponibles:', e.message);
      }
    }

    // 1. Intentar consultar oni_cache desde Supabase en tiempo real
    if (!cargadoDeDb && typeof window.AM_SB !== 'undefined') {
      try {
        const { data, error } = await window.AM_SB.from('oni_cache').select('*').eq('id', 1).single();
        if (!error && data) {
          fase = data.fase_actual === 'ElNino' ? 'nino' : data.fase_actual === 'LaNina' ? 'nina' : 'neutro';
          oniValor = parseFloat(data.oni_valor);
          trimestreStr = data.trimestre || '???';
          
          if (fase === 'nino') {
            probNino = 90; probNeutro = 10; probNina = 0;
            sinopsis = `Fase actual de El Niño activa con anomalía ONI de ${oniValor.toFixed(2)} °C en el trimestre ${trimestreStr}.`;
          } else if (fase === 'nina') {
            probNino = 0; probNeutro = 10; probNina = 90;
            sinopsis = `Fase actual de La Niña activa con anomalía ONI de ${oniValor.toFixed(2)} °C en el trimestre ${trimestreStr}.`;
          } else {
            probNino = 15; probNeutro = 70; probNina = 15;
            sinopsis = `Fase actual Neutral con anomalía ONI de ${oniValor.toFixed(2)} °C en el trimestre ${trimestreStr}.`;
          }
          cargadoDeDb = true;
        }
      } catch (dbErr) {
        console.warn('[ENSO] Error cargando desde oni_cache DB:', dbErr);
      }
    }

    // 2. Si no se cargó de DB, intentar el fallback tradicional NOAA
    if (!cargadoDeDb) {
      try {
        // NOAA CPC ENSO en español — parseable
        const res = await Promise.race([
          fetch((window.AM_CONFIG && window.AM_CONFIG.ensoProxy) || '/api/enso'),
          new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),10000))
        ]);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const ensoJson = await res.json();
        const ultimoOni = Array.isArray(ensoJson && ensoJson.datos) && ensoJson.datos.length ? ensoJson.datos[ensoJson.datos.length - 1] : null;
        const anomProxy = ultimoOni ? Number(ultimoOni.anom) : 0;
        const trimProxy = ultimoOni ? `${ultimoOni.periodo} ${ultimoOni.anio}` : 'último trimestre';
        if (anomProxy >= 0.5) {
          fase = 'nino'; probNino = 80; probNeutro = 15; probNina = 5;
          sinopsis = `El Niño activo según NOAA/CPC (ONI ${anomProxy.toFixed(2)} °C, ${trimProxy}).`;
        } else if (anomProxy <= -0.5) {
          fase = 'nina'; probNina = 80; probNeutro = 15; probNino = 5;
          sinopsis = `La Niña activa según NOAA/CPC (ONI ${anomProxy.toFixed(2)} °C, ${trimProxy}).`;
        } else {
          fase = 'neutro'; probNeutro = 70; probNino = 15; probNina = 15;
          sinopsis = `Condición ENSO Neutral según NOAA/CPC (ONI ${anomProxy.toFixed(2)} °C, ${trimProxy}).`;
        }
      } catch(e) {
        window.ENSO_DATA = {
          fase:'neutro', label:'Neutro',
          sinopsis:'Transición de La Niña a ENSO-neutral esperada. El Niño probable para la campaña 2026/27 con 62% de probabilidad (NOAA, marzo 2026).',
          prob_neutro:55, prob_nina:20, prob_nino:25,
          ts: null
        };
        console.warn('ENSO fetch falló — usando datos de referencia:', e.message);
      }
    }

    if (cargadoDeDb || !window.ENSO_DATA || window.ENSO_DATA.ts) {
      window.ENSO_DATA = {
        fase, sinopsis,
        prob_neutro: probNeutro, prob_nina: probNina, prob_nino: probNino,
        label: fase==='nino'?'El Niño':fase==='nina'?'La Niña':'Neutro',
        ts: new Date(),
        oni_valor: oniValor,
        trimestre: trimestreStr,
        probabilidades: probCpc && probCpc.rows ? probCpc.rows : null,
        probabilidadesFuente: probCpc && probCpc.fuente,
        probabilidadesIssued: probCpc && probCpc.issued
      };
    }

    // Publicar fase y factor para alertas.js e informe-cierre.js
    try {
      const _factorMap = { nino: 0.18, neutro: 0, nina: -0.18 };
      localStorage.setItem('am_enso_fase',   window.ENSO_DATA.fase);
      localStorage.setItem('am_enso_factor', String(_factorMap[window.ENSO_DATA.fase] ?? 0));

      if (typeof AM_LOTES !== 'undefined' && typeof AM_LOTE_ACTIVO !== 'undefined') {
        var loteEnsoHid = AM_LOTES.find(function(l) { return l.id === AM_LOTE_ACTIVO; });
        if (loteEnsoHid) {
          loteEnsoHid.data = loteEnsoHid.data || {};
          loteEnsoHid.data.calcKeys = loteEnsoHid.data.calcKeys || {};
          loteEnsoHid.data.calcKeys['am_enso_fase'] = window.ENSO_DATA.fase;
          loteEnsoHid.data['hub-enso-fase'] = window.ENSO_DATA.label;
          if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
        }
      }
    } catch (_) {}

    renderENSO();
    const sel = $('bh-enso');
    if (sel) sel.value = window.ENSO_DATA.fase;
    bhActualizar();
  }

  function renderENSO() {
    if (typeof window.amEnsoRenderDetailedPanel === 'function') {
      window.amEnsoRenderDetailedPanel();
    } else {
      const d = window.ENSO_DATA;
      const colors = { nino:'#2A7A4A', neutro:'#2A5A8C', nina:'#C94A2A' };
      const icons  = { nino:'🌧️', neutro:'⚖️', nina:'☀️' };
      const col    = colors[d.fase] || colors.neutro;
      const ts     = d.ts ? d.ts.toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : 'Referencia NOAA mar-2026';
      if ($('enso-ts')) $('enso-ts').textContent = ts;

      const barra = (label, pct, color) => `
        <div style="margin-bottom:.5rem">
          <div style="display:flex;justify-content:space-between;font-size:.72rem;margin-bottom:.2rem">
            <span>${label}</span><span style="font-weight:700">${pct}%</span>
          </div>
          <div style="height:8px;background:rgba(74,46,26,.08);border-radius:4px">
            <div style="height:100%;width:${pct}%;background:${color};border-radius:4px;transition:width .5s"></div>
          </div>
        </div>`;

      if ($('enso-panel')) $('enso-panel').innerHTML = `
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
        <div style="margin-top:.7rem;font-size:.75rem;color:rgba(74,46,26,.6);font-style:italic;line-height:1.5">
          ${d.sinopsis.slice(0,250)}${d.sinopsis.length>250?'...':''}
        </div>
        ${typeof window.amEnsoRenderTimeline === 'function' ? window.amEnsoRenderTimeline({ limit: 9 }) : ''}`;
    }

    if (typeof window.amEnsoUpdateMacroCard === 'function') {
      window.amEnsoUpdateMacroCard();
    }
  }

  function bhToggleRiego() {
    const checked = $('bh-riego-check')?.checked;
    $('bh-riego-panel').classList.toggle('hidden', !checked);
    if (checked && bhEl('bh-riego-fecha') && !bhEl('bh-riego-fecha').value) {
      bhEl('bh-riego-fecha').value = bhFechaLocal();
    }
    bhActualizar();
  }

  function bhFechaLocal(fecha) {
    var d = fecha || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function bhEventosRiegoCiclo(lote) {
    var d = (lote && lote.data) || {};
    var eventos = Array.isArray(d.hydricEvents) ? d.hydricEvents : [];
    var ck = d.calcKeys || {};
    var campanaId = String(ck.am_campana_activa_id || ck.am_campana_id || '');
    var siembra = String(d.fechaSiembraConf || d.fechaSiembraPlan || d.fechaSiembra || d.fecha || '').slice(0, 10);
    return eventos.filter(function(e) {
      if (!e || e.eventType !== 'irrigation') return false;
      if (campanaId && e.campaignId) return String(e.campaignId) === campanaId;
      return !siembra || String(e.eventAt || '').slice(0, 10) >= siembra;
    });
  }

  function bhRiegoAplicadoCiclo(lote) {
    return bhEventosRiegoCiclo(lote).reduce(function(total, e) {
      var bruto = Number(e.amountMm) || 0;
      var eficiencia = Number(e.efficiency);
      if (!Number.isFinite(eficiencia) || eficiencia <= 0 || eficiencia > 1) eficiencia = 1;
      return total + bruto * eficiencia;
    }, 0);
  }

  function bhRenderRiegoAplicado(lote) {
    var status = bhEl('bh-riego-aplicado-status');
    if (!status) return;
    var eventos = bhEventosRiegoCiclo(lote);
    var efectivo = bhRiegoAplicadoCiclo(lote);
    status.textContent = eventos.length
      ? eventos.length + (eventos.length === 1 ? ' aplicación' : ' aplicaciones') + ' · ' + efectivo.toFixed(1) + ' mm efectivos incorporados al ciclo'
      : 'Sin aplicaciones registradas en este ciclo.';
  }

  function bhActualizarEnsoSelector() {
    const fase  = gv('bh-enso') || 'neutro';
    const info  = BH_ENSO_AJUSTE[fase];
    const precipHist = gi('bh-precip-hist') || 580;
    const precipAjust = Math.round(precipHist * (1 + info.var/100));
    if ($('bh-precip'))    $('bh-precip').value    = precipAjust;
    if ($('bh-enso-var'))  $('bh-enso-var').value  = (info.var >= 0 ? '+' : '') + info.var + '%';
    if ($('bh-enso-var'))  $('bh-enso-var').style.color = info.color;
    if ($('bh-enso-info')) $('bh-enso-info').innerHTML =
      `<span style="color:${info.color};font-weight:600">${info.label}:</span> ${info.desc}`;
  }

  function bhActualizar() {
    bhActualizarEnsoSelector();
    bhRenderContextoRecorrida();

    const loteActivo = bhLoteActivo();
    const ctxCamp = loteActivo && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(loteActivo, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    const cult      = (ctxCamp && ctxCamp.cultivoLabel) || gv('s-cultivo') || 'Soja';
    if ($('bh-lbl-cult')) $('bh-lbl-cult').textContent = cult;
    const suelo     = (ctxCamp && ctxCamp.suelo) || gv('s-suelo') || 'Molisol';
    if ($('bh-lbl-suelo')) $('bh-lbl-suelo').textContent = suelo;
    const rendEl    = $('bh-rend-obj');
    const rendObj   = (rendEl && rendEl._touched && gi('bh-rend-obj')) || (ctxCamp && ctxCamp.rendimientoObjetivo) || gi('bh-rend-obj') || 3.5;
    // Auto-hidratar agua inicial y capacidad desde telemetría calibrada viva (_hidricoLive / hydricAutomation)
    const hydLive = loteActivo && loteActivo._hidricoLive;
    const hydAuto = loteActivo && loteActivo.data && loteActivo.data.hydricAutomation;
    const aguaEl  = $('bh-agua-perfil');
    const capEl   = $('bh-cap-max');
    if (aguaEl && !aguaEl.dataset.userEdited) {
      const mmLive = hydLive ? Number(hydLive.aguaUtilMm) : NaN;
      const mmAuto = hydAuto ? Number(hydAuto.current_useful_mm ?? hydAuto.agua_util_mm ?? hydAuto.agua_mm ?? hydAuto.awc_mm) : NaN;
      if (Number.isFinite(mmLive) && mmLive >= 0) aguaEl.value = Math.round(mmLive);
      else if (Number.isFinite(mmAuto) && mmAuto >= 0) aguaEl.value = Math.round(mmAuto);
    }
    if (capEl && !capEl.dataset.userEdited) {
      const capLive = hydLive ? Number(hydLive.capacidadUtilMm) : NaN;
      const capAuto = hydAuto ? Number(hydAuto.capacidad_mm ?? hydAuto.cap_max_mm ?? hydAuto.awc_cap_mm) : NaN;
      if (Number.isFinite(capLive) && capLive > 40) capEl.value = Math.round(capLive);
      else if (Number.isFinite(capAuto) && capAuto > 40) capEl.value = Math.round(capAuto);
    }
    const aguaPerf  = gi('bh-agua-perfil') || 120;
    const capMax    = gi('bh-cap-max') || 180;
    const precipCiclo = gi('bh-precip') || 550;
    const precipHist  = gi('bh-precip-hist') || 580;
    const conRiego  = $('bh-riego-check')?.checked || false;
    const rendRiego = gi('bh-rend-riego') || 5.0;
    const eficRiego = gi('bh-efic-riego') / 100 || 0.85;
    const m3Disp    = gi('bh-m3-disp') || 2000;
    const ensoFase  = gv('bh-enso') || 'neutro';
    const riegoAplicadoEfectivo = bhRiegoAplicadoCiclo(loteActivo);
    bhRenderRiegoAplicado(loteActivo);

    const c = BH_CULTIVOS[cult] || BH_CULTIVOS.Soja;

    // ── 1. AGUA TOTAL DISPONIBLE ──────────────────────────
    // Agua inicial perfil + precipitación esperada del ciclo
    // Se descuenta escorrentía y percolación (coef. 0.75 para precipitación efectiva)
    const precipEfec   = precipCiclo * 0.75;   // precipitación efectiva (75% llega al perfil)
    const aguaTotalDisp = aguaPerf + precipEfec + riegoAplicadoEfectivo;

    // ── 2. REQUERIMIENTO HÍDRICO DEL CULTIVO ─────────────
    // ETc = ET₀ histórica × Kc promedio × días ciclo
    // Usamos etcMed como referencia base, ajustado por rendimiento objetivo
    // Relación lineal: más rendimiento = más consumo de agua
    const etcBase = c.etcMed;
    const mmPorTon = c.mmPorTon;
    const etcObjetivo = mmPorTon * rendObj;     // mm totales para el rendimiento objetivo
    const etcUsar = Math.max(c.etcMin, Math.min(c.etcMax, etcObjetivo));

    // ── 3. RENDIMIENTO ALCANZABLE (secano) ───────────────
    // Función FAO Ky: (1 - Ya/Ym) = Ky × (1 - ETa/ETm)
    // Despejando: Ya = Ym × (1 - Ky × (1 - ETa/ETm))
    // Donde ETa = min(aguaTotalDisp, ETm), ETm = etcUsar
    const etaSecano = Math.min(aguaTotalDisp, etcUsar);
    const deficitFrac = Math.max(0, 1 - etaSecano/etcUsar);
    const rendAlcanzable = Math.max(0, rendObj * (1 - c.ky * deficitFrac));

    // ── 4. DÉFICIT HÍDRICO ────────────────────────────────
    const deficit = Math.max(0, etcUsar - aguaTotalDisp);
    const superavit = Math.max(0, aguaTotalDisp - etcUsar);
    const coberturaPorc = Math.min(100, (aguaTotalDisp / etcUsar) * 100);

    // ── 5. RIEGO SUPLEMENTARIO ────────────────────────────
    let mmRiegoNecesario = 0, mmRiegoDisp = 0, rendConRiego = rendAlcanzable;
    let volumenRiegoM3 = 0;
    if (conRiego) {
      // ETc para el rendimiento con riego
      const etcConRiego = mmPorTon * rendRiego;
      const aguaNecesaria = Math.max(0, etcConRiego - aguaTotalDisp);
      mmRiegoNecesario = aguaNecesaria / eficRiego;  // mm brutos a aplicar
      volumenRiegoM3   = mmRiegoNecesario * 10;       // 1 mm = 10 m³/ha
      mmRiegoDisp      = Math.min(mmRiegoNecesario, m3Disp / 10);

      // Rendimiento alcanzable con el agua de riego disponible
      const etaTotalRiego = Math.min(etcConRiego, aguaTotalDisp + mmRiegoDisp * eficRiego);
      const defRiego = Math.max(0, 1 - etaTotalRiego/etcConRiego);
      rendConRiego = Math.max(0, rendRiego * (1 - c.ky * defRiego));
    }

    // ── 6. FERTILIZACIÓN AJUSTADA ─────────────────────────
    // Requiem de N y P proporcional al rendimiento alcanzable
    const rendFinal = conRiego ? rendConRiego : rendAlcanzable;
    const nNecesario = (c.nPorTon * rendFinal).toFixed(0);
    const pNecesario = (c.pPorTon * rendFinal).toFixed(1);
    // Conversión a fertilizante comercial (Urea 46%N, MAP 11%N-52%P)
    const ureaKg  = Math.round((c.nPorTon * rendFinal) / 0.46);
    const mapKg   = Math.round((c.pPorTon * rendFinal * 2.29) / 0.52); // P→P₂O₅

    // ── RENDER ────────────────────────────────────────────

    // Gauge de cobertura hídrica
    const gaugeColor = coberturaPorc >= 90 ? 'var(--ok)' : coberturaPorc >= 70 ? 'var(--caution)' : 'var(--warn)';
    $('bh-gauge').innerHTML = `
      <div style="margin-bottom:.8rem">
        <div style="display:flex;justify-content:space-between;font-size:.75rem;margin-bottom:.3rem">
          <span style="font-weight:600">Cobertura hídrica del ciclo</span>
          <span style="font-weight:700;color:${gaugeColor}">${coberturaPorc.toFixed(0)}%</span>
        </div>
        <div style="height:16px;background:rgba(74,46,26,.08);border-radius:8px;overflow:hidden">
          <div style="height:100%;width:${Math.min(100,coberturaPorc)}%;background:${gaugeColor};border-radius:8px;transition:width .6s;display:flex;align-items:center;justify-content:flex-end;padding-right:6px">
            <span style="font-size:.65rem;color:white;font-weight:700">${coberturaPorc.toFixed(0)}%</span>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:.68rem;color:rgba(74,46,26,.45);margin-top:.2rem">
          <span>Agua disponible: ${aguaTotalDisp.toFixed(0)} mm</span>
          <span>Requerimiento: ${etcUsar.toFixed(0)} mm</span>
        </div>
      </div>`;

    // KPIs
    const ensoInfo = BH_ENSO_AJUSTE[ensoFase];
    $('bh-kpis').innerHTML = `
      <div class="kc neutral">
        <div class="kl">Agua perfil inicial</div>
        <div class="kv">${aguaPerf}</div>
        <div class="ku">mm útiles</div>
      </div>
      <div class="kc neutral">
        <div class="kl">Precip. efectiva</div>
        <div class="kv">${precipEfec.toFixed(0)}</div>
        <div class="ku">mm ciclo (${ensoInfo.label})</div>
      </div>
      <div class="kc neutral">
        <div class="kl">ETc ${cult}</div>
        <div class="kv">${etcUsar.toFixed(0)}</div>
        <div class="ku">mm requeridos</div>
      </div>
      ${riegoAplicadoEfectivo > 0 ? `<div class="kc neutral">
        <div class="kl">Riego aplicado</div>
        <div class="kv">${riegoAplicadoEfectivo.toFixed(0)}</div>
        <div class="ku">mm efectivos</div>
      </div>` : ''}
      <div class="kc ${deficit>80?'warn':deficit>40?'neutral':''}">
        <div class="kl">${deficit>0?'Déficit hídrico':'Superávit'}</div>
        <div class="kv">${deficit>0?deficit.toFixed(0):superavit.toFixed(0)}</div>
        <div class="ku">mm ${deficit>0?'faltantes':'excedentes'}</div>
      </div>`;

    // Balance: desglose de agua
    $('bh-balance-tabla').innerHTML = `
      <div style="font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--earth);margin-bottom:.5rem">Balance hídrico del ciclo</div>
      <table class="dt">
        <tbody>
          <tr><td>Agua útil en perfil (inicio)</td><td class="mn">+ ${aguaPerf} mm</td></tr>
          <tr><td>Precipitación esperada (${ensoInfo.label})</td><td class="mn">+ ${precipCiclo} mm</td></tr>
          <tr><td>Precipitación efectiva (75%)</td><td class="mn">+ ${precipEfec.toFixed(0)} mm</td></tr>
          ${riegoAplicadoEfectivo > 0 ? `<tr><td>Riego aplicado (efectivo)</td><td class="mn">+ ${riegoAplicadoEfectivo.toFixed(1)} mm</td></tr>` : ''}
          <tr class="hl"><td><strong>Agua total disponible</strong></td><td class="mn"><strong>${aguaTotalDisp.toFixed(0)} mm</strong></td></tr>
          <tr><td>Requerimiento ETc ${cult}</td><td class="mn">− ${etcUsar.toFixed(0)} mm</td></tr>
          <tr class="${deficit>0?'warn-row':'ok-row'}" style="background:${deficit>0?'rgba(201,74,42,.06)':'rgba(42,122,74,.06)'}">
            <td><strong>${deficit>0?'Déficit hídrico':'Superávit hídrico'}</strong></td>
            <td class="mn" style="color:${deficit>0?'var(--warn)':'var(--ok)'};font-weight:700">
              ${deficit>0?'− '+deficit.toFixed(0)+' mm':'+ '+superavit.toFixed(0)+' mm'}
            </td>
          </tr>
          <tr><td>Momento crítico del cultivo</td><td class="mn">${c.critico}</td></tr>
        </tbody>
      </table>`;

    // Rendimiento alcanzable
    const rendDelta = rendAlcanzable - rendObj;
    $('bh-rendimiento').innerHTML = `
      <div style="font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--earth);margin-bottom:.5rem">Rendimiento alcanzable (secano)</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.8rem;margin-bottom:.6rem">
        <div style="background:rgba(74,46,26,.05);border-radius:10px;padding:.9rem;text-align:center">
          <div style="font-size:.7rem;color:rgba(74,46,26,.5);margin-bottom:.3rem">Objetivo</div>
          <div style="font-size:1.8rem;font-weight:700;font-family:'DM Serif Display',serif;color:var(--earth)">${rendObj.toFixed(1)}</div>
          <div style="font-size:.72rem;color:rgba(74,46,26,.5)">t/ha</div>
        </div>
        <div style="background:${rendAlcanzable>=rendObj*0.95?'rgba(42,122,74,.08)':rendAlcanzable>=rendObj*0.8?'rgba(184,122,32,.08)':'rgba(201,74,42,.08)'};border-radius:10px;padding:.9rem;text-align:center;border:2px solid ${rendAlcanzable>=rendObj*0.95?'var(--ok)':rendAlcanzable>=rendObj*0.8?'var(--caution)':'var(--warn)'}">
          <div style="font-size:.7rem;color:rgba(74,46,26,.5);margin-bottom:.3rem">Alcanzable (${ensoInfo.label})</div>
          <div style="font-size:1.8rem;font-weight:700;font-family:'DM Serif Display',serif;color:${rendAlcanzable>=rendObj*0.95?'var(--ok)':rendAlcanzable>=rendObj*0.8?'var(--caution)':'var(--warn)'}">${rendAlcanzable.toFixed(2)}</div>
          <div style="font-size:.72rem;color:rgba(74,46,26,.5)">t/ha · ${(rendAlcanzable/rendObj*100).toFixed(0)}% del objetivo</div>
        </div>
      </div>
      <div class="alert ${rendAlcanzable>=rendObj*0.95?'ok':rendAlcanzable>=rendObj*0.8?'warn':'danger'}">
        <span class="ai">${rendAlcanzable>=rendObj*0.95?'✅':rendAlcanzable>=rendObj*0.8?'⚠️':'🚫'}</span>
        <div class="ac">
          <div style="font-size:.78rem;line-height:1.45">${rendAlcanzable>=rendObj*0.95 ? `<strong>Oferta hídrica suficiente para el objetivo</strong> (${rendAlcanzable.toFixed(2)} t/ha proyectado vs ${rendObj.toFixed(1)} t/ha objetivo bajo ${ensoInfo.label}).` : rendAlcanzable>=rendObj*0.8 ? `<strong>Brecha hídrica moderada (${Math.round(Math.abs(rendDelta)*1000).toLocaleString('es-AR')} kg/ha)</strong> · Déficit estimado ${Math.round(deficit)} mm bajo ${ensoInfo.label}. Evaluar ajuste de densidad o nutrición.` : `<strong>Riesgo hídrico alto (${Math.round(Math.abs(rendDelta)*1000).toLocaleString('es-AR')} kg/ha de merma potencial)</strong> · Déficit estimado ${Math.round(deficit)} mm bajo ${ensoInfo.label}. Priorizar fecha/ciclo defensivo o riego suplementario.`}</div>
        </div>
      </div>
      <div style="font-size:.72rem;color:rgba(74,46,26,.45);margin-top:.6rem">
        ⚠️ Valores de referencia · Ajustar según análisis de suelo del lote y disponibilidad actual del perfil (SoilGrids N total: <span id="bh-n-suelo">—</span> g/kg)
      </div>`;

  // Actualizar N del suelo si está disponible
  const nSuelo = window._sgDatos?.n;
  if (nSuelo && $('bh-n-suelo')) $('bh-n-suelo').textContent = nSuelo.toFixed(2)+' g/kg';

  // Si hay modulo de economia, actualizar el rendimiento
  if ($('ec-rend') && !conRiego) {
    // Sugerencia no obligatoria
  }

  $('bh-placeholder').classList.add('hidden');
  $('bh-res').classList.remove('hidden');

  // ── Publicar estado para alertas.js e informe-cierre.js ──────────────────
  try {
    const cicloTotal = c.periodos[c.periodos.length - 1] === 'Total'
      ? c.dias[c.dias.length - 1]
      : c.dias.reduce((s, d) => s + d, 0);
    const aguaFinalMm = Math.max(0, aguaTotalDisp - etcUsar);
    const diasEst     = deficit > 0 ? Math.round((deficit / etcUsar) * cicloTotal) : 0;
    const hidricoObj  = {
      aguaActualMm: aguaPerf,
      aguaFinalMm,
      deficitAcum:   Math.round(deficit),
      diasEstres:    diasEst,
      diasEtCritica: diasEst,
      etcTotal:      Math.round(etcUsar),
      lluviaTotal:   precipCiclo,
      riegoAplicadoMm: Math.round(riegoAplicadoEfectivo * 10) / 10,
      etapas:        [],
    };
    const hidricoCalculadoAt = new Date().toISOString();
    localStorage.setItem("am_hidrico_agua_actual_mm",  String(Math.round(aguaPerf)));
    localStorage.setItem("am_hidrico_agua_final_proyectada_mm", String(Math.round(aguaFinalMm)));
    localStorage.setItem("am_hidrico_cap_max_mm",      String(capMax));
    localStorage.setItem("am_hidrico_deficit_acum_mm", String(Math.round(deficit)));
    localStorage.setItem("am_hidrico_dias_estres",     String(diasEst));
    localStorage.setItem("am_hidrico_dias_et_crit",    String(diasEst));
    localStorage.setItem("am_hidrico_etc_total",       String(Math.round(etcUsar)));
    localStorage.setItem("am_hidrico_riego_aplicado_mm", String(Math.round(riegoAplicadoEfectivo * 10) / 10));
    localStorage.setItem("am_hidrico_ultimo",          JSON.stringify(hidricoObj));
    localStorage.setItem("am_hidrico_calculado_at",   hidricoCalculadoAt);
    localStorage.setItem("am_enso_fase",               ensoFase);

    // Sincronizar resultado con el lote activo en memoria (score lo lee de calcKeys)
    if (typeof window.amGetLoteActivo === 'function') {
      var loteHid = window.amGetLoteActivo();
      if (loteHid) {
        loteHid.data = loteHid.data || {};
        loteHid.data.calcKeys = loteHid.data.calcKeys || {};
        loteHid.data.calcKeys['am_hidrico_agua_actual_mm']  = String(Math.round(aguaPerf));
        loteHid.data.calcKeys['am_hidrico_agua_final_proyectada_mm'] = String(Math.round(aguaFinalMm));
        loteHid.data.calcKeys['am_hidrico_cap_max_mm']      = String(capMax);
        loteHid.data.calcKeys['am_hidrico_deficit_acum_mm'] = String(Math.round(deficit));
        loteHid.data.calcKeys['am_hidrico_dias_estres']     = String(diasEst);
        loteHid.data.calcKeys['am_hidrico_riego_aplicado_mm'] = String(Math.round(riegoAplicadoEfectivo * 10) / 10);
        loteHid.data.calcKeys['am_hidrico_calculado_at'] = hidricoCalculadoAt;
        loteHid.data.calcKeys['am_enso_fase']               = ensoFase;
        if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();

        // Feedback visual: mostrar indicador de guardado
        const statusEl = document.getElementById('bh-score-status');
        if (statusEl) {
          statusEl.style.display = 'block';
          clearTimeout(statusEl._hideTimer);
          statusEl._hideTimer = setTimeout(() => { statusEl.style.display = 'none'; }, 4000);
        }
      }
    }
  } catch (_) {}
}

  // Exposición a global por retrocompatibilidad HTML
  async function bhRegistrarRiegoAplicado() {
    var lote = bhLoteActivo();
    if (!lote) {
      if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote antes de registrar el riego', 'warn');
      return;
    }
    var amountMm = Number(bhEl('bh-riego-aplicado-mm') && bhEl('bh-riego-aplicado-mm').value);
    var efficiency = (Number(bhEl('bh-efic-riego') && bhEl('bh-efic-riego').value) || 85) / 100;
    var date = String((bhEl('bh-riego-fecha') && bhEl('bh-riego-fecha').value) || bhFechaLocal());
    if (!Number.isFinite(amountMm) || amountMm <= 0 || amountMm > 500) {
      if (typeof window.amToast === 'function') window.amToast('Ingresá una lámina de riego válida', 'warn');
      return;
    }
    if (date > bhFechaLocal()) {
      if (typeof window.amToast === 'function') window.amToast('El riego aplicado no puede tener una fecha futura', 'warn');
      return;
    }
    efficiency = Math.max(0.01, Math.min(1, efficiency));

    var now = new Date();
    var d = lote.data || (lote.data = {});
    var ck = d.calcKeys || {};
    var campaignId = String(ck.am_campana_activa_id || ck.am_campana_id || '');
    var event = {
      clientEventId: 'hydric-' + String(lote.id) + '-' + now.getTime(),
      eventType: 'irrigation',
      eventAt: date + 'T12:00:00-03:00',
      amountMm: Math.round(amountMm * 100) / 100,
      efficiency: Math.round(efficiency * 10000) / 10000,
      source: 'hydric-module',
      campaignId: campaignId
    };
    var events = Array.isArray(d.hydricEvents) ? d.hydricEvents.slice() : [];
    events.push(event);
    d.hydricEvents = events.slice(-100);
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();

    var effectiveMm = event.amountMm * event.efficiency;
    bhGuardarBitacora({
      id: 'bh-riego-' + now.getTime(),
      fecha: date,
      hora: now.toTimeString().slice(0, 5),
      tipo: 'riego',
      loteId: lote.id,
      loteNombre: lote.nombre || 'Lote',
      cultivo: d.cultivo || gv('s-cultivo') || '',
      etapa: localStorage.getItem('am_fen_etapa_hoy') || '',
      nota: 'Riego aplicado: ' + event.amountMm.toFixed(1) + ' mm brutos · ' + effectiveMm.toFixed(1) + ' mm efectivos',
      resolucionHidrica: { decision: 'riego_aplicado', event: event }
    });

    var remoteSaved = false;
    var hydricRowPayload = (window.AM_SESION && window.AM_SESION.id) ? {
      user_id: window.AM_SESION.id,
      lote_id: String(lote.id),
      client_event_id: event.clientEventId,
      event_type: event.eventType,
      event_at: event.eventAt,
      amount_mm: event.amountMm,
      efficiency: event.efficiency,
      source: event.source,
      metadata: { campaign_id: campaignId }
    } : null;
    try {
      var session = window.AM_SESION;
      if (window.AM_SB && session && session.id && hydricRowPayload) {
        var result = await window.AM_SB.from('hydric_events').upsert(hydricRowPayload, { onConflict: 'user_id,client_event_id' });
        if (result.error) throw result.error;
        remoteSaved = true;
      }
    } catch (error) {
      if (hydricRowPayload && typeof window.amOfflineEncolar === 'function') {
        window.amOfflineEncolar({ tipo: 'hydric_event', payload: hydricRowPayload });
      }
      console.warn('[AgroMotor] El riego quedó guardado en el lote; sincronización hídrica encolada para reintento.', error);
    }

    if (bhEl('bh-riego-aplicado-mm')) bhEl('bh-riego-aplicado-mm').value = '';
    bhActualizar();
    if (typeof window.bitacoraRender === 'function') window.bitacoraRender();
    if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
    window.dispatchEvent(new CustomEvent('am:hydric-event', { detail: { loteId: lote.id, event: event } }));
    var message = 'Riego incorporado: ' + effectiveMm.toFixed(1) + ' mm efectivos';
    if (!remoteSaved && window.AM_SESION) message += ' · sincronización pendiente';
    if (typeof window.amToast === 'function') window.amToast(message, 'ok');
  }

  window.consultarENSO = consultarENSO;
  window.renderENSO = renderENSO;
  window.bhToggleRiego = bhToggleRiego;
  window.bhActualizarEnsoSelector = bhActualizarEnsoSelector;
  window.bhActualizar = bhActualizar;
  window.bhRegistrarRiegoAplicado = bhRegistrarRiegoAplicado;
  window.bhRenderContextoRecorrida = bhRenderContextoRecorrida;
  window.bhRegistrarResolucion = function(decision) {
    var lote = bhLoteActivo();
    var lectura = bhLecturaHidrica(lote);
    var labels = {
      recalcular: 'Recalcular balance hídrico',
      recorrida: 'Programar nueva recorrida',
      ajustar_agua: 'Ajustar agua útil manual',
      riego: 'Derivar a riego / decisión de manejo'
    };
    var ahora = new Date();
    var fecha = ahora.getFullYear() + '-' + String(ahora.getMonth() + 1).padStart(2, '0') + '-' + String(ahora.getDate()).padStart(2, '0');
    var d = (lote && lote.data) || {};
    var entrada = {
      id: 'bh-res-' + ahora.getTime(),
      fecha: fecha,
      hora: ahora.toTimeString().slice(0,5),
      tipo: decision === 'riego' ? 'riego' : 'visita',
      loteId: lote ? lote.id : '',
      loteNombre: lote ? lote.nombre : 'Lote',
      cultivo: d.cultivo || gv('s-cultivo') || '',
      etapa: localStorage.getItem('am_fen_etapa_hoy') || '',
      nota: 'Resolución hídrica: ' + (labels[decision] || decision) + (lectura ? '. Recorrida previa: ' + lectura.quick.agua : ''),
      resolucionHidrica: {
        decision: decision,
        label: labels[decision] || decision,
        lectura: lectura ? lectura.quick : null
      }
    };
    bhGuardarBitacora(entrada);

    if (decision === 'riego') {
      var chk = bhEl('bh-riego-check');
      var panel = bhEl('bh-riego-panel');
      if (chk) chk.checked = true;
      if (panel) panel.classList.remove('hidden');
      bhActualizar();
    } else if (decision === 'ajustar_agua') {
      var agua = bhEl('bh-agua-perfil');
      if (agua) {
        agua.focus();
        if (typeof agua.select === 'function') agua.select();
      }
    } else if (decision === 'recalcular') {
      bhActualizar();
    }

    if (typeof window.bitacoraRender === 'function') window.bitacoraRender();
    if (typeof window.dashOperativoRefresh === 'function') window.dashOperativoRefresh();
    bhRenderContextoRecorrida();
    if (typeof window.amToast === 'function') window.amToast('Resolución hídrica guardada en Bitácora', 'ok');
    else alert('Resolución hídrica guardada en Bitácora');
  };

  setTimeout(bhRenderContextoRecorrida, 0);

})();
