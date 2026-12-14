// ════════════════════════════════════════════════════════════════════
// AGROMOTOR — huella-carbono.js  v2.0
// Balance de Carbono Agronómico · IPCC 2019 Refinement / AR6 (GWP100)
// · Herencia automática: Nutrición (N-P-S + fuente), Rinde, Labranza,
//   Pulverizaciones, Cultivo de Servicio y Flete GPS al puerto
// · Emisiones Brutas auditables (ISCC/2BSvs/RTRS) + Balance Neto c/COS
// · Simulador interactivo de mitigación + Valor potencial de bonos
// · Persistencia en lote, Bitácora, Certificado PDF y WhatsApp
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';

  // ── FACTORES DE EMISIÓN (IPCC 2019 Refinement · AR6 GWP100: N₂O=273, CH₄=27.9) ──
  var FUENTES_N = {
    urea:      { label: 'Urea granulada (46-0-0)',     fe: 10.50, nota: 'Incluye hidrólisis CO₂ (+1,59) + volatilización NH₃' },
    urea_nbpt: { label: 'Urea + Inhibidor NBPT',       fe: 9.32,  nota: 'Reduce volatilización (-48%) y N₂O directo (-15%)' },
    uan:       { label: 'UAN líquido (32-0-0)',        fe: 10.14, nota: 'Menor hidrólisis CO₂ que urea sólida' },
    solmix:    { label: 'SolMIX / Nitrodoble (N+S)',   fe: 9.68,  nota: 'Menor volatilización y mejor eficiencia N+S' },
    can:       { label: 'Nitrato de Amonio / CAN',     fe: 9.74,  nota: 'Sin emisión CO₂ por hidrólisis de urea' }
  };

  var FE_P2O5      = 1.85;  // kg CO₂-eq / kg P₂O₅ (MAP/DAP/SPT · Ecoinvent 3.9)
  var FE_S         = 0.65;  // kg CO₂-eq / kg S
  var FE_GASOIL    = 3.24;  // kg CO₂-eq / L (Well-to-Wheel: combustión 2.68 + prod. 0.56)
  var FE_AGROQUIM  = 20.5;  // kg CO₂-eq / kg IA (media herbicidas/fungicidas/insecticidas)
  var FE_SEMILLA   = 0.55;  // kg CO₂-eq / kg semilla procesada
  var FE_FLETE_TKM = 0.062; // kg CO₂-eq / t·km (camión cerealero 30 t · Scope 3)

  // Secuestro / pérdida de Carbono Orgánico del Suelo (kg CO₂-eq / ha·año · INTA/AAPRESID Pampeano)
  var COS_LABRANZA = {
    sd:    { label: 'Siembra Directa continua (>3 años)', deltaCo2Ha: -550, dieselExtra: 0  },
    red:   { label: 'Labranza reducida / vertical',       deltaCo2Ha: -150, dieselExtra: 18 },
    conv:  { label: 'Labranza convencional (disco/reja)', deltaCo2Ha: +220, dieselExtra: 38 }
  };
  var COS_SERVICIO_HA  = -650; // Cultivo de servicio / cobertura invernal (Vicia/Centeno/Avena)
  var COS_ROTACION_HA  = -250; // Rotación intensificada con ≥40% gramíneas
  var PRECIO_BONO_USD  = 20;   // Referencia mercado voluntario USD / t CO₂-eq

  var CULTIVOS_HC = {
    soja:    { nombre: 'Soja',    n: 0,   p2o5: 35, s: 10, dieselSd: 28, agrq: 2.6, semilla: 68,  rend: 3.6, resN2oTon: 112, bMin: 280, bMax: 620, isccMax: 520 },
    maiz:    { nombre: 'Maíz',    n: 115, p2o5: 48, s: 14, dieselSd: 36, agrq: 2.2, semilla: 22,  rend: 8.2, resN2oTon: 42,  bMin: 160, bMax: 420, isccMax: 320 },
    trigo:   { nombre: 'Trigo',   n: 85,  p2o5: 40, s: 12, dieselSd: 32, agrq: 1.8, semilla: 140, rend: 4.0, resN2oTon: 55,  bMin: 240, bMax: 560, isccMax: 420 },
    cebada:  { nombre: 'Cebada',  n: 75,  p2o5: 36, s: 12, dieselSd: 32, agrq: 1.7, semilla: 135, rend: 4.2, resN2oTon: 52,  bMin: 220, bMax: 520, isccMax: 410 },
    girasol: { nombre: 'Girasol', n: 45,  p2o5: 28, s: 8,  dieselSd: 30, agrq: 1.6, semilla: 6,   rend: 2.5, resN2oTon: 62,  bMin: 210, bMax: 500, isccMax: 440 },
    sorgo:   { nombre: 'Sorgo',   n: 75,  p2o5: 35, s: 10, dieselSd: 32, agrq: 1.5, semilla: 10,  rend: 6.2, resN2oTon: 45,  bMin: 140, bMax: 360, isccMax: 300 },
    colza:   { nombre: 'Colza',   n: 80,  p2o5: 40, s: 22, dieselSd: 30, agrq: 1.9, semilla: 5,   rend: 2.2, resN2oTon: 75,  bMin: 320, bMax: 680, isccMax: 580 }
  };

  var _hcCultivoActivo = 'soja';
  var _hcSupActiva = 100;
  var _hcLastRes = null;
  var _hcSimState = { sd: false, cs: false, nbpt: false, optN: false };

  function gi(id) { return document.getElementById(id); }
  function gv(id) { return parseFloat((gi(id) || {}).value) || 0; }
  function _esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function _normCultivo(c) {
    var s = String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (s.includes('maiz')) return 'maiz';
    if (s.includes('cebada')) return 'cebada';
    if (s.includes('trigo')) return 'trigo';
    if (s.includes('girasol')) return 'girasol';
    if (s.includes('sorgo')) return 'sorgo';
    if (s.includes('colza')) return 'colza';
    if (s.includes('soja')) return 'soja';
    return null;
  }
  function _loteActivo() {
    try { return typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null; }
    catch (_) { return null; }
  }

  // ── HERENCIA INTELIGENTE DESDE TODOS LOS MÓDULOS DEL LOTE ──
  function hcHeredarDesdeLote(loteObj) {
    var d = (loteObj && loteObj.data) || {};
    var ctx = (loteObj && typeof window.amGetContextoCampania === 'function')
      ? window.amGetContextoCampania(loteObj)
      : null;

    var cultRaw = (ctx && ctx.cultivoLabel) || d.cultivo || 'Soja';
    var cultKey = _normCultivo(cultRaw) || 'soja';
    var cfg = CULTIVOS_HC[cultKey] || CULTIVOS_HC.soja;
    var sup = Math.max(0.5, parseFloat(d.superficie || d.ha || 0) || 100);

    var fuentes = [];

    // 1. Nutrición (hereda dosis reales de N, P₂O₅, S y fuente nitrogenada)
    var nKg = cfg.n, p2o5Kg = cfg.p2o5, sKg = cfg.s, fuenteN = 'urea';
    var np = d.nutricionPlan;
    if (np && (!np.cultivo || _normCultivo(np.cultivo) === cultKey) && np.resultados) {
      var rN = np.resultados.N;
      var rP = np.resultados.P;
      var rS = np.resultados.S;
      if (rN && isFinite(Number(rN.dosisRec))) nKg = Math.round(Number(rN.dosisRec));
      if (rP && isFinite(Number(rP.dosisRec))) p2o5Kg = Math.round(Number(rP.dosisRec) * 2.29);
      if (rS && isFinite(Number(rS.dosisRec))) sKg = Math.round(Number(rS.dosisRec));
      var fNom = String((rN && rN.fertNombre) || '').toLowerCase();
      if (fNom.includes('uan')) fuenteN = 'uan';
      else if (fNom.includes('solmix') || fNom.includes('nitro')) fuenteN = 'solmix';
      else if (fNom.includes('can') || fNom.includes('nitrato')) fuenteN = 'can';
      else if (fNom.includes('nbpt')) fuenteN = 'urea_nbpt';
      fuentes.push('Plan Nutrición (N-P-S)');
    }

    // 2. Rendimiento (ultimaCosecha del mismo cultivo > Planificación > Proyección hídrica > default)
    var uc = d.ultimaCosecha;
    var ucMatch = !!(uc && _normCultivo(uc.cultivo) === cultKey);
    var rend = cfg.rend;
    var rendSrc = 'Ref. ' + cfg.nombre;
    if (ucMatch && Number(uc.rindeTha) > 0) {
      rend = Math.round(Number(uc.rindeTha) * 100) / 100;
      rendSrc = 'Cosecha real';
    } else {
      var grp = (cultKey === 'trigo' || cultKey === 'cebada' || cultKey === 'colza') ? 'invierno' : 'verano';
      var planG = d.planificacionSiembra && d.planificacionSiembra[grp];
      var rPlan = (planG && _normCultivo(planG.cultivo) === cultKey && parseFloat(planG.rendimientoObjetivo || 0)) || 0;
      var rObj = parseFloat((ctx && ctx.rendimientoObjetivo) || d.rendimientoObjetivo || 0);
      var rProj = (d.rendimientoProyectado && parseFloat(d.rendimientoProyectado.p50 || d.rendimientoProyectado.rendProyectado || 0)) || 0;
      var rawR = rPlan || rObj || rProj || 0;
      if (rawR > 0) {
        rend = rawR > 18 ? Math.round((rawR / 10) * 100) / 100 : Math.round(rawR * 100) / 100;
        rendSrc = (rPlan || rObj) ? 'Planificación' : 'Proyección hídrica';
      }
    }
    fuentes.push('Rinde: ' + rendSrc);

    // 3. Labranza, Cultivo de Servicio y Rotación
    var labRaw = String(d.labranza || d.sistemaLabranza || 'sd').toLowerCase();
    var labranza = labRaw.includes('conv') ? 'conv' : labRaw.includes('red') ? 'red' : 'sd';
    var antRaw = String(d.antecesor || '').toLowerCase();
    var tieneCS = !!(d.cultivoServicio || antRaw.includes('servicio') || antRaw.includes('vicia') || antRaw.includes('centeno') || antRaw.includes('avena'));
    var tieneRotGram = !!(cultKey === 'maiz' || cultKey === 'trigo' || cultKey === 'cebada' || cultKey === 'sorgo' || antRaw.includes('maiz') || antRaw.includes('trigo') || antRaw.includes('cebada'));

    // 4. Combustible & Agroquímicos (ajusta si hay pulverizaciones registradas)
    var nPulv = Array.isArray(d.pulverizacionHistorial) ? d.pulverizacionHistorial.length : 0;
    var diesel = cfg.dieselSd + (COS_LABRANZA[labranza] ? COS_LABRANZA[labranza].dieselExtra : 0) + Math.max(0, nPulv - 2) * 1.5;
    var agrq = nPulv > 0 ? Math.max(cfg.agrq, Math.round(nPulv * 0.9 * 10) / 10) : cfg.agrq;
    if (nPulv > 0) fuentes.push(nPulv + ' pulveriz.');

    // 5. Distancia a puerto / flete Scope 3
    var kmFlete = 205;
    if (d.economiaPlan && isFinite(Number(d.economiaPlan.kmLargo))) {
      kmFlete = Math.round((Number(d.economiaPlan.kmCorto) || 25) + Number(d.economiaPlan.kmLargo));
      fuentes.push('Flete GPS (' + kmFlete + ' km)');
    } else if (typeof window.ecDetectarPuertoCercano === 'function' && loteObj) {
      var pt = window.ecDetectarPuertoCercano(loteObj);
      if (pt && pt.kmLargo) {
        kmFlete = Math.round((pt.kmCorto || 25) + pt.kmLargo);
        fuentes.push('Puerto ' + pt.nombre + ' (' + kmFlete + ' km)');
      }
    }

    // Si ya se guardó una configuración previa de Huella para ESTE cultivo en el lote, respetarla
    var prev = d.huellaCarbono && d.huellaCarbono.inputs && d.huellaCarbono.cultKey === cultKey ? d.huellaCarbono.inputs : null;

    return {
      cultKey: cultKey,
      cultivoNombre: cfg.nombre,
      sup: sup,
      n: prev && prev.n != null ? prev.n : nKg,
      fuenteN: (prev && prev.fuenteN) || fuenteN,
      p2o5: prev && prev.p2o5 != null ? prev.p2o5 : p2o5Kg,
      s: prev && prev.s != null ? prev.s : sKg,
      diesel: prev && prev.diesel != null ? prev.diesel : Math.round(diesel),
      agrq: prev && prev.agrq != null ? prev.agrq : agrq,
      semilla: prev && prev.semilla != null ? prev.semilla : cfg.semilla,
      rend: prev && prev.rend != null ? prev.rend : rend,
      kmFlete: prev && prev.kmFlete != null ? prev.kmFlete : kmFlete,
      labranza: (prev && prev.labranza) || labranza,
      cultivoServicio: prev && prev.cultivoServicio != null ? !!prev.cultivoServicio : tieneCS,
      rotacionGramineas: prev && prev.rotacionGramineas != null ? !!prev.rotacionGramineas : tieneRotGram,
      fuentes: fuentes
    };
  }
  window.hcHeredarDesdeLote = hcHeredarDesdeLote;

  // ── MOTOR DE CÁLCULO IPCC 2019 / AR6 ──
  function hcCalcularModelo(inp) {
    var cultKey = inp.cultKey || 'soja';
    var cfg = CULTIVOS_HC[cultKey] || CULTIVOS_HC.soja;
    var fN = FUENTES_N[inp.fuenteN] || FUENTES_N.urea;
    var lab = COS_LABRANZA[inp.labranza] || COS_LABRANZA.sd;

    var n = Math.max(0, Number(inp.n) || 0);
    var p2o5 = Math.max(0, Number(inp.p2o5) || 0);
    var s = Math.max(0, Number(inp.s) || 0);
    var diesel = Math.max(0, Number(inp.diesel) || 0);
    var agrq = Math.max(0, Number(inp.agrq) || 0);
    var semilla = Math.max(0, Number(inp.semilla) || 0);
    var rend = Math.max(0.2, Number(inp.rend) || cfg.rend);
    var kmFlete = Math.max(0, Number(inp.kmFlete) || 0);
    var sup = Math.max(0.1, Number(inp.sup) || 100);

    // Emisiones Brutas (kg CO₂-eq / ha)
    var emN        = n * fN.fe;
    var emPS       = p2o5 * FE_P2O5 + s * FE_S;
    var emDiesel   = diesel * FE_GASOIL;
    var emAgrq     = agrq * FE_AGROQUIM;
    var emSemilla  = semilla * FE_SEMILLA;
    var emResiduos = rend * cfg.resN2oTon;
    var emFlete    = rend * kmFlete * FE_FLETE_TKM;

    var brutaHa  = emN + emPS + emDiesel + emAgrq + emSemilla + emResiduos + emFlete;
    var brutaTon = brutaHa / rend;
    var brutaQq  = brutaTon / 10;

    // Cambio en Carbono Orgánico del Suelo (COS · negativo = secuestro, positivo = pérdida)
    var cosLab = lab.deltaCo2Ha;
    var cosCS  = inp.cultivoServicio ? COS_SERVICIO_HA : 0;
    var cosRot = inp.rotacionGramineas ? COS_ROTACION_HA : 0;
    var cosTotalHa = cosLab + cosCS + cosRot;

    var netaHa  = brutaHa + cosTotalHa;
    var netaTon = netaHa / rend;
    var netaQq  = netaTon / 10;

    // Totales del lote (toneladas de CO₂-eq)
    var brutaLoteT = (brutaHa * sup) / 1000;
    var secuestroLoteT = cosTotalHa < 0 ? (Math.abs(cosTotalHa) * sup) / 1000 : 0;
    var netaLoteT = (netaHa * sup) / 1000;

    // Valor potencial de bonos (sobre secuestro anual acreditable)
    var bonoHaUSD = cosTotalHa < 0 ? (Math.abs(cosTotalHa) / 1000) * PRECIO_BONO_USD : 0;
    var bonoLoteUSD = secuestroLoteT * PRECIO_BONO_USD;

    // Benchmarks y aptitud de certificaciones
    var benchMid = (cfg.bMin + cfg.bMax) / 2;
    var vsBenchPct = benchMid > 0 ? ((brutaTon - benchMid) / benchMid) * 100 : 0;
    var aptoIscc = brutaTon <= cfg.isccMax;
    var carbonoNeutro = netaHa <= 0;

    return {
      cultKey: cultKey,
      cultivoNombre: cfg.nombre,
      sup: sup,
      rend: rend,
      emN: emN,
      emPS: emPS,
      emDiesel: emDiesel,
      emAgrq: emAgrq,
      emSemilla: emSemilla,
      emResiduos: emResiduos,
      emFlete: emFlete,
      brutaHa: brutaHa,
      brutaTon: brutaTon,
      brutaQq: brutaQq,
      cosLab: cosLab,
      cosCS: cosCS,
      cosRot: cosRot,
      cosTotalHa: cosTotalHa,
      netaHa: netaHa,
      netaTon: netaTon,
      netaQq: netaQq,
      brutaLoteT: brutaLoteT,
      secuestroLoteT: secuestroLoteT,
      netaLoteT: netaLoteT,
      bonoHaUSD: bonoHaUSD,
      bonoLoteUSD: bonoLoteUSD,
      benchMin: cfg.bMin,
      benchMax: cfg.bMax,
      benchMid: benchMid,
      vsBenchPct: vsBenchPct,
      isccMax: cfg.isccMax,
      aptoIscc: aptoIscc,
      carbonoNeutro: carbonoNeutro,
      inputs: inp
    };
  }
  window.hcCalcularModelo = hcCalcularModelo;

  function _leerInputsUI() {
    var cultSel = gi('hc-cultivo');
    var cultKey = (cultSel && cultSel.value) || _hcCultivoActivo || 'soja';
    _hcCultivoActivo = cultKey;
    return {
      cultKey: cultKey,
      sup: _hcSupActiva,
      n: gv('hc-n'),
      fuenteN: (gi('hc-fuente-n') && gi('hc-fuente-n').value) || 'urea',
      p2o5: gv('hc-p'),
      s: gv('hc-s'),
      diesel: gv('hc-diesel'),
      agrq: gv('hc-agrq'),
      semilla: gv('hc-semilla'),
      rend: gv('hc-rend') || 1,
      kmFlete: gv('hc-km-flete'),
      labranza: (gi('hc-labranza') && gi('hc-labranza').value) || 'sd',
      cultivoServicio: !!(gi('hc-cs') && gi('hc-cs').checked),
      rotacionGramineas: !!(gi('hc-rot-gram') && gi('hc-rot-gram').checked)
    };
  }

  // ── RENDER PRINCIPAL ──
  function renderModulo() {
    var el = gi('mod-huella-carbono');
    if (!el) return;

    var loteObj = _loteActivo();
    var h = hcHeredarDesdeLote(loteObj);
    _hcCultivoActivo = h.cultKey;
    _hcSupActiva = h.sup;
    _hcSimState = { sd: false, cs: false, nbpt: false, optN: false };

    var loteNom = (loteObj && loteObj.nombre) || 'Lote Principal';
    var cultOpts = Object.keys(CULTIVOS_HC).map(function (k) {
      return '<option value="' + k + '"' + (k === h.cultKey ? ' selected' : '') + '>' + _esc(CULTIVOS_HC[k].nombre) + '</option>';
    }).join('');
    var fuenteNOpts = Object.keys(FUENTES_N).map(function (k) {
      return '<option value="' + k + '"' + (k === h.fuenteN ? ' selected' : '') + '>' + _esc(FUENTES_N[k].label) + '</option>';
    }).join('');
    var labOpts = Object.keys(COS_LABRANZA).map(function (k) {
      return '<option value="' + k + '"' + (k === h.labranza ? ' selected' : '') + '>' + _esc(COS_LABRANZA[k].label) + '</option>';
    }).join('');

    var pillsSrc = h.fuentes.map(function (f) {
      return '<span class="hc-src-pill">✓ ' + _esc(f) + '</span>';
    }).join('');

    el.innerHTML =
      '<div class="hc-v2-shell">' +
        '<div class="hc-v2-hdr">' +
          '<div>' +
            '<div class="module-title">🌍 Huella de <em>Carbono</em></div>' +
            '<div class="module-subtitle">Balance Bruto auditable (IPCC 2019 / AR6) + Secuestro de Carbono en Suelo · Aptitud ISCC / RTRS</div>' +
          '</div>' +
          '<div class="hc-v2-actions">' +
            '<button type="button" class="dc-btn-ghost" onclick="window.hcExportarPDF&&window.hcExportarPDF()">📄 Certificado PDF</button>' +
            '<button type="button" class="dc-btn-ghost" onclick="window.hcCompartirWA&&window.hcCompartirWA()">📲 WhatsApp</button>' +
            '<button type="button" class="dc-btn-wa" onclick="window.hcGuardarEnLote&&window.hcGuardarEnLote(true)">💾 Guardar en Lote</button>' +
          '</div>' +
        '</div>' +

        '<div class="hc-ctx-strip">' +
          '<span class="hc-src-pill is-gold">📂 ' + _esc(loteNom) + ' · ' + (Math.round(h.sup * 10) / 10) + ' ha</span>' +
          pillsSrc +
        '</div>' +

        '<div class="hc-v2-grid">' +
          // COLUMNA IZQUIERDA: INSUMOS, MANEJO Y LOGÍSTICA
          '<div class="hc-col-left">' +
            '<div class="card">' +
              '<div class="card-title">🧪 Fertilización e Insumos (por ha)</div>' +
              '<div class="hc-form-grid">' +
                '<div class="fg"><label>Cultivo</label><select id="hc-cultivo" onchange="window.hcOnCultivoChange&&window.hcOnCultivoChange()">' + cultOpts + '</select></div>' +
                '<div class="fg"><label>Rendimiento (t/ha)</label><input type="number" inputmode="decimal" id="hc-rend" value="' + h.rend + '" min="0.5" max="22" step="0.1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>N aplicado (kg N/ha)</label><input type="number" inputmode="decimal" id="hc-n" value="' + h.n + '" min="0" step="1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>Fuente de Nitrógeno</label><select id="hc-fuente-n" onchange="hcCalcular()">' + fuenteNOpts + '</select></div>' +
                '<div class="fg"><label>P₂O₅ aplicado (kg/ha)</label><input type="number" inputmode="decimal" id="hc-p" value="' + h.p2o5 + '" min="0" step="1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>S aplicado (kg S/ha)</label><input type="number" inputmode="decimal" id="hc-s" value="' + h.s + '" min="0" step="1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>Gasoil total labores (L/ha)</label><input type="number" inputmode="decimal" id="hc-diesel" value="' + h.diesel + '" min="0" step="1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>Agroquímicos (kg IA/ha)</label><input type="number" inputmode="decimal" id="hc-agrq" value="' + h.agrq + '" min="0" step="0.1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>Semilla (kg/ha)</label><input type="number" inputmode="decimal" id="hc-semilla" value="' + h.semilla + '" min="0" step="1" oninput="hcCalcular()"></div>' +
                '<div class="fg"><label>Flete total a puerto (km)</label><input type="number" inputmode="decimal" id="hc-km-flete" value="' + h.kmFlete + '" min="0" step="10" oninput="hcCalcular()"></div>' +
              '</div>' +
            '</div>' +

            '<div class="card" style="margin-top:.9rem">' +
              '<div class="card-title">🌱 Manejo Regenerativo y Secuestro en Suelo (COS)</div>' +
              '<div class="fg">' +
                '<label>Sistema de labranza</label>' +
                '<select id="hc-labranza" onchange="window.hcOnLabranzaChange&&window.hcOnLabranzaChange()">' + labOpts + '</select>' +
              '</div>' +
              '<div class="hc-check-list">' +
                '<label class="hc-check-row"><input type="checkbox" id="hc-cs"' + (h.cultivoServicio ? ' checked' : '') + ' onchange="hcCalcular()">' +
                  '<span><strong>Cultivo de servicio / cobertura invernal</strong><small>Secuestro estimado −650 kg CO₂-eq/ha·año (Vicia / Centeno / Avena)</small></span>' +
                '</label>' +
                '<label class="hc-check-row"><input type="checkbox" id="hc-rot-gram"' + (h.rotacionGramineas ? ' checked' : '') + ' onchange="hcCalcular()">' +
                  '<span><strong>Rotación intensificada con gramíneas (≥40%)</strong><small>Aporte de carbono estable de raíces/rastrojo (−250 kg CO₂-eq/ha·año)</small></span>' +
                '</label>' +
              '</div>' +
            '</div>' +
          '</div>' +

          // COLUMNA DERECHA: RESULTADOS, CERTIFICACIONES Y SIMULADOR
          '<div class="hc-col-right" id="hc-resultado"></div>' +
        '</div>' +
      '</div>';

    hcCalcular();
  }

  function _renderResultado(r) {
    var el = gi('hc-resultado');
    if (!el) return;

    var comp = [
      { label: 'Fertilización N (' + (FUENTES_N[r.inputs.fuenteN] ? r.inputs.fuenteN.toUpperCase() : 'N') + ')', val: r.emN, color: '#E07052' },
      { label: 'Residuos de cosecha (N₂O)', val: r.emResiduos, color: '#E8B84B' },
      { label: 'Combustible (gasoil WTW)', val: r.emDiesel, color: '#5DA9E9' },
      { label: 'Flete a puerto (Scope 3)', val: r.emFlete, color: '#8C9EFF' },
      { label: 'Fertilización P y S', val: r.emPS, color: '#C8A255' },
      { label: 'Agroquímicos (IA)', val: r.emAgrq, color: '#B388EB' },
      { label: 'Semilla', val: r.emSemilla, color: '#6DBF82' }
    ].sort(function (a, b) { return b.val - a.val; });

    var benchPos = Math.max(4, Math.min(96, ((r.brutaTon - r.benchMin) / Math.max(1, r.benchMax - r.benchMin)) * 100));
    var benchCls = r.vsBenchPct <= -10 ? 'is-ok' : r.vsBenchPct <= 10 ? 'is-mid' : 'is-bad';
    var benchTxt = r.vsBenchPct <= -10 ? 'Eficiencia superior al promedio pampeano' : r.vsBenchPct <= 10 ? 'Dentro de la media pampeana' : 'Por encima del promedio — revisá N y labranza';

    // Cálculo del Simulador "¿Qué pasa si...?"
    var simInp = Object.assign({}, r.inputs);
    if (_hcSimState.sd) {
      var prevLab = COS_LABRANZA[simInp.labranza] || COS_LABRANZA.sd;
      simInp.labranza = 'sd';
      simInp.diesel = Math.max(24, simInp.diesel - prevLab.dieselExtra);
    }
    if (_hcSimState.cs) simInp.cultivoServicio = true;
    if (_hcSimState.nbpt && simInp.fuenteN === 'urea') simInp.fuenteN = 'urea_nbpt';
    if (_hcSimState.optN) simInp.n = Math.round(simInp.n * 0.85);
    var simRes = hcCalcularModelo(simInp);
    var haySim = _hcSimState.sd || _hcSimState.cs || _hcSimState.nbpt || _hcSimState.optN;
    var ahorroTon = r.netaTon - simRes.netaTon;
    var ahorroLoteT = r.netaLoteT - simRes.netaLoteT;

    // Equivalencias tangibles del lote
    var kmAuto = Math.round((Math.max(0, r.brutaLoteT) * 1000) / 0.19); // ~0.19 kg CO₂/km auto naftero
    var arboles = Math.round((Math.max(0, r.brutaLoteT) * 1000) / 22);  // ~22 kg CO₂/árbol·año

    var barsHtml = comp.map(function (c) {
      var pct = r.brutaHa > 0 ? (c.val / r.brutaHa) * 100 : 0;
      return '<div class="hc-bar-row">' +
        '<div class="hc-bar-lbl">' + _esc(c.label) + '</div>' +
        '<div class="hc-bar-track"><div class="hc-bar-fill" style="width:' + Math.max(1, Math.round(pct)) + '%;background:' + c.color + '"></div></div>' +
        '<div class="hc-bar-val">' + Math.round(c.val) + ' kg <span>(' + Math.round(pct) + '%)</span></div>' +
      '</div>';
    }).join('');

    var cosSign = r.cosTotalHa <= 0 ? '−' : '+';
    var cosCls = r.cosTotalHa < 0 ? 'is-ok' : r.cosTotalHa > 0 ? 'is-bad' : '';

    el.innerHTML =
      // 4 KPIs ejecutivos: Bruta/t, Neta/t, Total Lote, Bonos/Secuestro
      '<div class="hc-kpi4">' +
        '<div class="hc-kpi">' +
          '<div class="hc-kpi-lbl">Huella Bruta (Auditable)</div>' +
          '<div class="hc-kpi-val">' + Math.round(r.brutaTon) + ' <span>kg/t</span></div>' +
          '<div class="hc-kpi-sub">' + Math.round(r.brutaHa) + ' kg/ha · ' + r.brutaQq.toFixed(1) + ' kg/qq</div>' +
        '</div>' +
        '<div class="hc-kpi ' + (r.netaTon <= r.brutaTon * 0.75 ? 'is-ok' : 'is-gold') + '">' +
          '<div class="hc-kpi-lbl">Balance Neto (c/Suelo)</div>' +
          '<div class="hc-kpi-val">' + Math.round(r.netaTon) + ' <span>kg/t</span></div>' +
          '<div class="hc-kpi-sub">' + (r.carbonoNeutro ? '🌿 Carbono Neutro / Negativo' : Math.round(r.netaHa) + ' kg CO₂-eq/ha') + '</div>' +
        '</div>' +
        '<div class="hc-kpi">' +
          '<div class="hc-kpi-lbl">Lote Completo (' + (Math.round(r.sup * 10) / 10) + ' ha)</div>' +
          '<div class="hc-kpi-val">' + r.brutaLoteT.toFixed(1) + ' <span>t CO₂</span></div>' +
          '<div class="hc-kpi-sub">Neto: ' + r.netaLoteT.toFixed(1) + ' t CO₂-eq</div>' +
        '</div>' +
        '<div class="hc-kpi ' + (r.secuestroLoteT > 0 ? 'is-ok' : '') + '">' +
          '<div class="hc-kpi-lbl">Secuestro & Bonos</div>' +
          '<div class="hc-kpi-val">' + (r.secuestroLoteT > 0 ? 'USD ' + Math.round(r.bonoLoteUSD) : 'USD 0') + '</div>' +
          '<div class="hc-kpi-sub">' + (r.secuestroLoteT > 0 ? r.secuestroLoteT.toFixed(1) + ' t/año (~USD ' + r.bonoHaUSD.toFixed(0) + '/ha)' : 'Sin captura neta') + '</div>' +
        '</div>' +
      '</div>' +

      // Certificaciones y Benchmark INTA
      '<div class="card" style="margin-top:.85rem">' +
        '<div class="card-title">🏅 Benchmark INTA y Aptitud de Certificaciones</div>' +
        '<div class="hc-cert-row">' +
          '<div class="hc-cert-pill ' + (r.aptoIscc ? 'is-ok' : 'is-bad') + '">' +
            (r.aptoIscc ? '✅ Apto ISCC / 2BSvs / RTRS' : '⚠️ Supera umbral ISCC / 2BSvs') +
            '<small>Tu bruto: ' + Math.round(r.brutaTon) + ' vs tope ref. ' + r.isccMax + ' kg CO₂-eq/t</small>' +
          '</div>' +
          '<div class="hc-cert-pill ' + cosCls + '">' +
            (r.cosTotalHa < 0 ? '🌿 Secuestro activo en suelo' : r.cosTotalHa > 0 ? '⚠️ Pérdida de Carbono (COS)' : '➖ Carbono estable') +
            '<small>' + cosSign + Math.abs(Math.round(r.cosTotalHa)) + ' kg CO₂-eq/ha·año</small>' +
          '</div>' +
        '</div>' +
        '<div class="hc-bench-box ' + benchCls + '">' +
          '<div class="hc-bench-hdr">' +
            '<span>Benchmark ' + _esc(r.cultivoNombre) + ' Pampeano (' + r.benchMin + '–' + r.benchMax + ' kg/t)</span>' +
            '<strong>' + (r.vsBenchPct >= 0 ? '+' : '') + Math.round(r.vsBenchPct) + '% vs media (' + Math.round(r.benchMid) + ')</strong>' +
          '</div>' +
          '<div class="hc-bench-gauge"><div class="hc-bench-pin" style="left:' + benchPos + '%"></div></div>' +
          '<div class="hc-bench-note">' + benchTxt + '</div>' +
        '</div>' +
      '</div>' +

      // Desglose de Emisiones Brutas
      '<div class="card" style="margin-top:.85rem">' +
        '<div class="card-title">📊 Desglose de Emisiones Brutas (' + Math.round(r.brutaHa) + ' kg CO₂-eq/ha)</div>' +
        barsHtml +
        '<div class="hc-equiv-bar">🚗 Equivalente del lote: <strong>' + kmAuto.toLocaleString('es-AR') + ' km</strong> en auto · 🌳 <strong>' + arboles.toLocaleString('es-AR') + ' árboles</strong> adultos/año para compensar el bruto.</div>' +
      '</div>' +

      // Simulador "¿Qué pasa si...?"
      '<div class="card hc-sim-card" style="margin-top:.85rem">' +
        '<div class="card-title">⚡ Simulador de Mitigación "¿Qué pasa si…?"</div>' +
        '<div class="hc-sim-checks">' +
          '<label class="hc-sim-chip' + (_hcSimState.sd ? ' is-on' : '') + '"><input type="checkbox"' + (_hcSimState.sd ? ' checked' : '') + ' onchange="window.hcToggleSim(\'sd\',this.checked)"> Siembra Directa</label>' +
          '<label class="hc-sim-chip' + (_hcSimState.cs ? ' is-on' : '') + '"><input type="checkbox"' + (_hcSimState.cs ? ' checked' : '') + ' onchange="window.hcToggleSim(\'cs\',this.checked)"> + Cultivo de Servicio</label>' +
          '<label class="hc-sim-chip' + (_hcSimState.nbpt ? ' is-on' : '') + '"><input type="checkbox"' + (_hcSimState.nbpt ? ' checked' : '') + ' onchange="window.hcToggleSim(\'nbpt\',this.checked)"> Urea → Urea + NBPT</label>' +
          '<label class="hc-sim-chip' + (_hcSimState.optN ? ' is-on' : '') + '"><input type="checkbox"' + (_hcSimState.optN ? ' checked' : '') + ' onchange="window.hcToggleSim(\'optN\',this.checked)"> Optimizar N −15% (VRA)</label>' +
        '</div>' +
        (haySim
          ? '<div class="hc-sim-res">' +
              '<div><span>Balance Neto actual → simulado</span><strong>' + Math.round(r.netaTon) + ' → ' + Math.round(simRes.netaTon) + ' kg CO₂-eq/t</strong></div>' +
              '<div><span>Reducción lograda</span><strong style="color:#7FE09E">−' + Math.max(0, Math.round(ahorroTon)) + ' kg/t (−' + Math.max(0, ahorroLoteT).toFixed(1) + ' t en el lote)</strong></div>' +
              '<button type="button" class="hc-sim-apply" onclick="window.hcAplicarSim()">Aplicar prácticas al lote</button>' +
            '</div>'
          : '<div class="hc-sim-hint">Activá una o más prácticas para ver cuánto baja tu huella por tonelada y cuántas toneladas de CO₂-eq ahorrás en el lote.</div>') +
        '<div class="hc-foot-ref">Metodología: IPCC 2019 Refinement · AR6 GWP100 (N₂O=273, CH₄=27,9) · Ecoinvent 3.9 · INTA/AAPRESID. Huella bruta y captura en suelo (COS) reportadas por separado.</div>' +
      '</div>';
  }

  function hcCalcular() {
    var inp = _leerInputsUI();
    var res = hcCalcularModelo(inp);
    _hcLastRes = res;
    _renderResultado(res);
    // Actualizar pill en silencio para Monitoreo sin spamear Bitácora
    hcGuardarEnLote(false);
    return res;
  }

  function hcOnCultivoChange() {
    var k = (gi('hc-cultivo') && gi('hc-cultivo').value) || 'soja';
    var cfg = CULTIVOS_HC[k] || CULTIVOS_HC.soja;
    _hcCultivoActivo = k;
    var lab = (gi('hc-labranza') && gi('hc-labranza').value) || 'sd';
    if (gi('hc-n')) gi('hc-n').value = cfg.n;
    if (gi('hc-p')) gi('hc-p').value = cfg.p2o5;
    if (gi('hc-s')) gi('hc-s').value = cfg.s;
    if (gi('hc-diesel')) gi('hc-diesel').value = cfg.dieselSd + (COS_LABRANZA[lab] ? COS_LABRANZA[lab].dieselExtra : 0);
    if (gi('hc-agrq')) gi('hc-agrq').value = cfg.agrq;
    if (gi('hc-semilla')) gi('hc-semilla').value = cfg.semilla;
    if (gi('hc-rend')) gi('hc-rend').value = cfg.rend;
    hcCalcular();
  }

  function hcOnLabranzaChange() {
    var k = _hcCultivoActivo || 'soja';
    var cfg = CULTIVOS_HC[k] || CULTIVOS_HC.soja;
    var lab = (gi('hc-labranza') && gi('hc-labranza').value) || 'sd';
    if (gi('hc-diesel')) gi('hc-diesel').value = cfg.dieselSd + (COS_LABRANZA[lab] ? COS_LABRANZA[lab].dieselExtra : 0);
    hcCalcular();
  }

  function hcToggleSim(key, checked) {
    _hcSimState[key] = !!checked;
    if (_hcLastRes) _renderResultado(_hcLastRes);
  }

  function hcAplicarSim() {
    if (_hcSimState.sd && gi('hc-labranza')) {
      gi('hc-labranza').value = 'sd';
      hcOnLabranzaChange();
    }
    if (_hcSimState.cs && gi('hc-cs')) gi('hc-cs').checked = true;
    if (_hcSimState.nbpt && gi('hc-fuente-n') && gi('hc-fuente-n').value === 'urea') {
      gi('hc-fuente-n').value = 'urea_nbpt';
    }
    if (_hcSimState.optN && gi('hc-n')) {
      gi('hc-n').value = Math.round(gv('hc-n') * 0.85);
    }
    _hcSimState = { sd: false, cs: false, nbpt: false, optN: false };
    hcCalcular();
    if (typeof window.amToast === 'function') window.amToast('🌱 Prácticas de mitigación aplicadas al balance del lote', 'ok');
  }

  function hcGuardarEnLote(conBitacora) {
    var lote = _loteActivo();
    var r = _hcLastRes;
    if (!lote || !r) return false;
    lote.data = lote.data || {};
    lote.data.calcKeys = lote.data.calcKeys || {};
    lote.data.calcKeys.am_hc_ultimo_por_ton = Math.round(r.brutaTon);
    lote.data.calcKeys.am_hc_neto_por_ton = Math.round(r.netaTon);
    lote.data.huellaCarbono = {
      ts: new Date().toISOString(),
      cultKey: r.cultKey,
      cultivo: r.cultivoNombre,
      brutaHa: Math.round(r.brutaHa),
      brutaTon: Math.round(r.brutaTon),
      netaHa: Math.round(r.netaHa),
      netaTon: Math.round(r.netaTon),
      brutaLoteT: Math.round(r.brutaLoteT * 10) / 10,
      secuestroLoteT: Math.round(r.secuestroLoteT * 10) / 10,
      aptoIscc: r.aptoIscc,
      bonoLoteUSD: Math.round(r.bonoLoteUSD),
      inputs: r.inputs
    };
    if (conBitacora) {
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      if (typeof window.amBitacoraAgregar === 'function') {
        window.amBitacoraAgregar({
          tipo: 'carbono',
          titulo: 'Huella de Carbono · ' + r.cultivoNombre,
          nota: 'Bruta: ' + Math.round(r.brutaTon) + ' kg CO₂-eq/t · Balance Neto c/suelo: ' + Math.round(r.netaTon) + ' kg/t · ' + (r.aptoIscc ? 'Apto ISCC/RTRS' : 'Revisar umbral ISCC')
        });
      }
      if (typeof window.amToast === 'function') window.amToast('🌍 Balance de carbono guardado en ' + (lote.nombre || 'el lote') + ' y Bitácora', 'ok');
    }
    return true;
  }

  function hcCompartirWA() {
    var lote = _loteActivo();
    var r = _hcLastRes;
    if (!r) return;
    var txt = [
      '🌍 *AgroMotor — Balance de Huella de Carbono (IPCC 2019/AR6)*',
      '📍 Lote: *' + ((lote && lote.nombre) || 'Lote') + '* · ' + r.cultivoNombre + ' (' + (Math.round(r.sup * 10) / 10) + ' ha · ' + r.rend + ' t/ha)',
      '📊 Huella Bruta (auditable): *' + Math.round(r.brutaTon) + ' kg CO₂-eq/t* (' + Math.round(r.brutaHa) + ' kg/ha)',
      '🌿 Balance Neto (c/secuestro suelo): *' + Math.round(r.netaTon) + ' kg CO₂-eq/t*',
      '🏅 Certificación ISCC/2BSvs/RTRS: ' + (r.aptoIscc ? '✅ APTO' : '⚠️ Sobre umbral (' + r.isccMax + ' kg/t)'),
      '💰 Captura anual lote: ' + r.secuestroLoteT.toFixed(1) + ' t CO₂-eq (~USD ' + Math.round(r.bonoLoteUSD) + ' ref.)'
    ].join('\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  }

  function hcExportarPDF() {
    var lote = _loteActivo();
    var r = _hcLastRes;
    if (!r) return;
    var jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor) {
      if (typeof window.amToast === 'function') window.amToast('Cargando motor PDF — probá en 2 segundos', 'warn');
      return;
    }
    var clean = function (s) {
      return String(s == null ? '' : s).replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '').replace(/[·•]/g, '-').replace(/—|–|−/g, '-').replace(/₂/g, '2').replace(/₅/g, '5').trim();
    };
    var doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(12, 26, 17);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setTextColor(245, 240, 230);
    doc.setFontSize(15);
    doc.text('AgroMotor - Informe de Huella de Carbono (IPCC 2019 / AR6)', 14, 13);
    doc.setFontSize(9.5);
    doc.setTextColor(168, 224, 184);
    doc.text(clean('Lote: ' + ((lote && lote.nombre) || 'Lote') + ' | Cultivo: ' + r.cultivoNombre + ' | ' + r.sup + ' ha | Rinde: ' + r.rend + ' t/ha | ' + new Date().toISOString().slice(0, 10)), 14, 22);

    var y = 40;
    doc.setTextColor(24, 34, 26);
    doc.setFontSize(11);
    doc.text('1. Resumen Ejecutivo de Emisiones y Captura', 14, y); y += 7;
    doc.setFontSize(9.5);
    [
      'Huella Bruta Auditable: ' + Math.round(r.brutaTon) + ' kg CO2-eq/t  (' + Math.round(r.brutaHa) + ' kg CO2-eq/ha)',
      'Cambio de Carbono en Suelo (COS): ' + Math.round(r.cosTotalHa) + ' kg CO2-eq/ha/ano',
      'Balance Neto de Carbono: ' + Math.round(r.netaTon) + ' kg CO2-eq/t  (' + Math.round(r.netaHa) + ' kg CO2-eq/ha)',
      'Emision Total del Lote (' + r.sup + ' ha): Bruta ' + r.brutaLoteT.toFixed(1) + ' t CO2-eq | Neta ' + r.netaLoteT.toFixed(1) + ' t CO2-eq',
      'Aptitud ISCC / 2BSvs / RTRS: ' + (r.aptoIscc ? 'APTO' : 'SUPERIOR AL UMBRAL') + ' (umbral ref. ' + r.isccMax + ' kg CO2-eq/t)',
      'Potencial de bonos (ref. USD 20/t): USD ' + Math.round(r.bonoLoteUSD) + ' (' + r.secuestroLoteT.toFixed(1) + ' t CO2-eq/ano)'
    ].forEach(function (l) { doc.text(clean(l), 14, y); y += 6; });

    y += 4;
    doc.setFontSize(11);
    doc.text('2. Desglose de Emisiones Brutas (kg CO2-eq/ha)', 14, y); y += 7;
    doc.setFontSize(9.5);
    [
      'Fertilizacion N (' + r.inputs.n + ' kg N/ha): ' + Math.round(r.emN) + ' kg',
      'Residuos de cosecha (N2O biologico IPCC): ' + Math.round(r.emResiduos) + ' kg',
      'Combustible gasoil (' + r.inputs.diesel + ' L/ha WTW): ' + Math.round(r.emDiesel) + ' kg',
      'Flete a puerto (' + r.inputs.kmFlete + ' km Scope 3): ' + Math.round(r.emFlete) + ' kg',
      'Fertilizacion P2O5 + S: ' + Math.round(r.emPS) + ' kg',
      'Agroquimicos (' + r.inputs.agrq + ' kg IA/ha): ' + Math.round(r.emAgrq) + ' kg',
      'Semilla (' + r.inputs.semilla + ' kg/ha): ' + Math.round(r.emSemilla) + ' kg'
    ].forEach(function (l) { doc.text(clean(l), 14, y); y += 5.5; });

    doc.setFontSize(8);
    doc.setTextColor(100, 110, 102);
    doc.text('AgroMotor (agromotor.com.ar) - Factores IPCC 2019 Refinement / AR6 GWP100, Ecoinvent 3.9 e INTA/AAPRESID.', 14, 286);
    doc.save('huella_carbono_' + clean((lote && lote.nombre) || 'lote').replace(/\s+/g, '_') + '_' + r.cultivoNombre + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 Certificado PDF de Huella de Carbono descargado', 'ok');
  }

  window.huellaCarbonoRender = renderModulo;
  window.hcCalcular = hcCalcular;
  window.hcOnCultivoChange = hcOnCultivoChange;
  window.hcOnLabranzaChange = hcOnLabranzaChange;
  window.hcToggleSim = hcToggleSim;
  window.hcAplicarSim = hcAplicarSim;
  window.hcGuardarEnLote = hcGuardarEnLote;
  window.hcCompartirWA = hcCompartirWA;
  window.hcExportarPDF = hcExportarPDF;
})();
