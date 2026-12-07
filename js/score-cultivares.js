// ════════════════════════════════════════════════════════
// AGROMOTOR — score-cultivares.js
// Score 0-100 por cultivo en 5 criterios (100 pts):
//   25 pts → Fecha de siembra vs ventana RECSO/INTA
//   20 pts → Balance hídrico del lote
//   15 pts → Fase ENSO/NOAA
//   25 pts → Zona agroecológica (latitud)
//   15 pts → Rotación (cultivo antecesor)
// Cultivos filtrados por grupo:
//   invierno → Trigo, Cebada, Colza (Planificación Fina)
//   verano   → Soja, Maíz, Girasol, Sorgo (Planificación Gruesa)
// Métricas económicas adicionales:
//   Rendimiento estimado (t/ha), Margen bruto (USD/ha),
//   Relación insumos/producto (qq)
// ════════════════════════════════════════════════════════

(function () {
  'use strict';

  // ── Cultivos por grupo ────────────────────────────────
  var CULTIVOS_INVIERNO = [
    { key: 'Trigo',  emoji: '🌾', label: 'Trigo',  grupo: 'invierno' },
    { key: 'Cebada', emoji: '🌾', label: 'Cebada', grupo: 'invierno' },
    { key: 'Colza',  emoji: '🟡', label: 'Colza',  grupo: 'invierno' },
  ];
  var CULTIVOS_VERANO = [
    { key: 'Soja',    emoji: '🌱', label: 'Soja',    grupo: 'verano' },
    { key: 'Maíz',    emoji: '🌽', label: 'Maíz',    grupo: 'verano' },
    { key: 'Girasol', emoji: '🌻', label: 'Girasol', grupo: 'verano' },
    { key: 'Sorgo',   emoji: '🌾', label: 'Sorgo',   grupo: 'verano' },
  ];

  // ── Datos económicos y agronómicos por cultivo ────────
  // rendBase/Opt: t/ha según agua disponible
  // costoBase: USD/ha campaña referencia 24/25
  // retencion: % export Argentina
  // aguaMin/Opt: mm necesarios para score mínimo/máximo
  // penRot: penalización por monocultivo (pts sobre 15)
  // precioRef: USD/t mercado local referencia
  // ensoNino/Nina: % ajuste rendimiento por fase ENSO
  var ECON = {
    Trigo:   { rendBase:3.5, rendOpt:5.5,  costoBase:450, retencion:12, aguaMin:250, aguaOpt:400, penRot:5,  precioRef:215, ensoNino:+5,  ensoNina:-8  },
    Cebada:  { rendBase:3.0, rendOpt:5.0,  costoBase:420, retencion:12, aguaMin:220, aguaOpt:380, penRot:5,  precioRef:210, ensoNino:-5,  ensoNina:+3  },
    Colza:   { rendBase:1.5, rendOpt:2.8,  costoBase:550, retencion:7,  aguaMin:300, aguaOpt:450, penRot:5,  precioRef:470, ensoNino:+8,  ensoNina:0   },
    Soja:    { rendBase:3.2, rendOpt:4.5,  costoBase:580, retencion:33, aguaMin:300, aguaOpt:500, penRot:15, precioRef:300, ensoNino:+10, ensoNina:-15 },
    Maíz:    { rendBase:8.0, rendOpt:12.0, costoBase:850, retencion:12, aguaMin:400, aguaOpt:600, penRot:8,  precioRef:215, ensoNino:+15, ensoNina:-20 },
    Girasol: { rendBase:2.2, rendOpt:3.5,  costoBase:480, retencion:7,  aguaMin:300, aguaOpt:500, penRot:10, precioRef:330, ensoNino:+8,  ensoNina:-12 },
    Sorgo:   { rendBase:6.0, rendOpt:9.0,  costoBase:420, retencion:12, aguaMin:200, aguaOpt:400, penRot:5,  precioRef:175, ensoNino:+8,  ensoNina:-10 },
  };

  // ── Ventanas de siembra ────────────────────────────────
  var VENTANAS_EXTRA = {
    pampeana_norte: {
      Cebada: { primera:'15-jun al 10-jul', segunda:'11-jul al 31-jul', temprana:'1-jun al 14-jun', tardia:'1-ago al 15-ago' },
      Colza:  { primera:'1-abr al 30-abr',  segunda:'1-may al 15-may',  temprana:'15-mar al 31-mar', tardia:'1-jun al 15-jun' },
      Sorgo:  { primera:'1-nov al 15-dic',  segunda:'16-dic al 15-ene', temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
    },
    pampeana_sur: {
      Cebada: { primera:'1-jun al 30-jun', segunda:'1-jul al 31-jul', temprana:'15-may al 31-may', tardia:'1-ago al 15-ago' },
      Colza:  { primera:'1-mar al 30-abr', segunda:'1-may al 15-may', temprana:'15-feb al 28-feb', tardia:'16-may al 31-may' },
      Sorgo:  { primera:'1-nov al 30-nov', segunda:'1-dic al 15-ene', temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
    },
    semiarida: {
      Cebada: { primera:'1-jun al 30-jun', segunda:'1-jul al 31-jul', temprana:'15-may al 31-may', tardia:'1-ago al 15-ago' },
      Colza:  { primera:'1-abr al 30-abr', segunda:'1-may al 15-may', temprana:'15-mar al 31-mar', tardia:'1-jun al 15-jun' },
      Sorgo:  { primera:'15-nov al 15-dic', segunda:'16-dic al 31-ene', temprana:'1-nov al 14-nov', tardia:'1-feb al 28-feb' },
    },
    nea: {
      Cebada: { primera:'15-jun al 15-jul', segunda:'16-jul al 15-ago', temprana:'1-jun al 14-jun', tardia:'16-ago al 31-ago' },
      Colza:  null,
      Sorgo:  { primera:'1-oct al 30-nov', segunda:'1-dic al 31-ene', temprana:'15-sep al 30-sep', tardia:'1-feb al 28-feb' },
    },
    noa: {
      Cebada: { primera:'15-jun al 31-jul', segunda:'1-ago al 31-ago', temprana:'1-jun al 14-jun', tardia:'1-sep al 30-sep' },
      Colza:  null,
      Sorgo:  { primera:'1-oct al 15-nov', segunda:'16-nov al 31-dic', temprana:'15-sep al 30-sep', tardia:'1-ene al 31-ene' },
    },
  };

  // ── Tolerancia hídrica ────────────────────────────────
  var TOL_HIDRICA = {
    Trigo:   { opt: 50, min: 28 },
    Cebada:  { opt: 45, min: 25 },
    Colza:   { opt: 60, min: 38 },
    Soja:    { opt: 60, min: 40 },
    Maíz:    { opt: 65, min: 45 },
    Girasol: { opt: 55, min: 30 },
    Sorgo:   { opt: 40, min: 15 },
  };

  // ── Respuesta ENSO ────────────────────────────────────
  var ENSO_RESP = {
    Trigo:   { nino: -1, nina: +1 },
    Cebada:  { nino: -1, nina: +1 },
    Colza:   { nino: +1, nina:  0 },
    Soja:    { nino: +1, nina: -1 },
    Maíz:    { nino: +1, nina: -1 },
    Girasol: { nino:  0, nina:  0 },
    Sorgo:   { nino:  0, nina: +1 },
  };

  // ── Cultivos por zona ─────────────────────────────────
  var CULTIVOS_POR_ZONA = {
    pampeana_norte: ['Soja','Maíz','Trigo','Girasol','Cebada','Sorgo'],
    pampeana_sur:   ['Trigo','Cebada','Soja','Girasol','Maíz','Colza'],
    semiarida:      ['Trigo','Cebada','Soja','Sorgo','Girasol','Maíz'],
    nea:            ['Soja','Maíz','Sorgo','Trigo','Girasol'],
    noa:            ['Soja','Maíz','Sorgo','Trigo','Cebada'],
  };

  // ── Antecesores disponibles ───────────────────────────
  var ANTECESORES = [
    { key: 'ninguno', label: 'Ninguno' },
    { key: 'no_se',   label: 'No sé' },
    { key: 'Soja',    label: '🌱 Soja' },
    { key: 'Maíz',    label: '🌽 Maíz' },
    { key: 'Trigo',   label: '🌾 Trigo' },
    { key: 'Cebada',  label: '🌾 Cebada' },
    { key: 'Girasol', label: '🌻 Girasol' },
    { key: 'Sorgo',   label: '🌾 Sorgo' },
    { key: 'Colza',   label: '🟡 Colza' },
  ];

  // ══════════════════════════════════════════════════════
  // MOTOR DE SCORING (100 pts en 5 criterios)
  // ══════════════════════════════════════════════════════

  var MESES = { ene:0, feb:1, mar:2, abr:3, may:4, jun:5, jul:6, ago:7, sep:8, oct:9, nov:10, dic:11 };

  function parsearFecha(str) {
    var p = str.trim().split('-');
    var dia = parseInt(p[0]);
    var mes = MESES[p[1] && p[1].toLowerCase()];
    return (isNaN(dia) || mes === undefined) ? null : { dia:dia, mes:mes };
  }

  function parsearVentana(v) {
    var p = v.split(' al ');
    var ini = parsearFecha(p[0]);
    var fin = parsearFecha(p[1]);
    return (ini && fin) ? { ini:ini, fin:fin } : null;
  }

  function enVentana(mes, dia, v) {
    var sN = v.ini.mes*100 + v.ini.dia;
    var eN = v.fin.mes*100 + v.fin.dia;
    var dN = mes*100 + dia;
    return sN <= eN ? (dN >= sN && dN <= eN) : (dN >= sN || dN <= eN);
  }

  function detectarZona(lat) {
    if (!lat) return null;
    var latN = parseFloat(lat);
    if (isNaN(latN)) return null;
    var CV = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    if (!CV) return null;
    var orden = ['pampeana_norte','pampeana_sur','semiarida','nea','noa'];
    for (var i = 0; i < orden.length; i++) {
      var k = orden[i];
      if (CV[k] && latN >= CV[k].latMin && latN <= CV[k].latMax) return k;
    }
    if (latN > -29) return 'noa';
    if (latN < -39) return 'pampeana_sur';
    return 'pampeana_norte';
  }

  // ── 1. Fecha (25 pts) ─────────────────────────────────
  // ── 1. Fecha (20 pts max) ─────────────────────────────
  function calcScoreFecha(cultivo, zona, fechaStr, tieneFina) {
    if (!fechaStr) return { pts:10, label:'Sin fecha de siembra definida' };
    var fecha = new Date(fechaStr + 'T12:00:00');
    var mes = fecha.getMonth();
    var dia = fecha.getDate();
    var CV = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    var ventanas = (CV && CV[zona] && CV[zona].cultivos && CV[zona].cultivos[cultivo])
      ? CV[zona].cultivos[cultivo].ventana
      : (VENTANAS_EXTRA[zona] && VENTANAS_EXTRA[zona][cultivo]);
    if (!ventanas) return { pts:8, label:'Sin datos de ventana para esta zona' };

    if (tieneFina) {
      // Con fina activa, las épocas tempranas/primera no son viables por cosecha de fina
      var vSegunda = ventanas.segunda ? parsearVentana(ventanas.segunda) : null;
      var vTardia = ventanas.tardia ? parsearVentana(ventanas.tardia) : null;
      var vPrimera = ventanas.primera ? parsearVentana(ventanas.primera) : null;
      var vTemprana = ventanas.temprana ? parsearVentana(ventanas.temprana) : null;

      if (vSegunda && enVentana(mes, dia, vSegunda)) {
        return { pts:20, label: 'Ventana de 2ª época ideal (post-cosecha) ✓' };
      }
      if (vTardia && enVentana(mes, dia, vTardia)) {
        return { pts:12, label: 'Ventana de 2ª tardía — menor potencial' };
      }
      if ((vPrimera && enVentana(mes, dia, vPrimera)) || (vTemprana && enVentana(mes, dia, vTemprana))) {
        return { pts:0, label: 'Conflicto: fecha muy temprana (fina en marcha) ✗' };
      }
    } else {
      // Sin fina (barbecho), comportamiento normal
      var orden = ['primera','segunda','temprana','tardia'];
      var ptsMap = { primera:20, segunda:14, temprana:10, tardia:5 };
      var lblMap = {
        primera:  'Ventana óptima ✓',
        segunda:  'Segunda época — aceptable',
        temprana: 'Siembra temprana — riesgo leve',
        tardia:   'Siembra tardía — menor potencial',
      };
      for (var i = 0; i < orden.length; i++) {
        var tipo = orden[i];
        if (!ventanas[tipo]) continue;
        var v = parsearVentana(ventanas[tipo]);
        if (v && enVentana(mes, dia, v)) return { pts:ptsMap[tipo], label:lblMap[tipo] };
      }
    }
    return { pts:0, label:'Fuera de ventana de siembra ✗' };
  }

  // ── 2. Agua (15 pts max) ──────────────────────────────
  function calcScoreHidrico(cultivo, pctAgua) {
    if (pctAgua < 0) return { pts:8, label:'Sin datos — completá el Balance Hídrico para obtener este criterio (usa valor neutro 8/15 hasta entonces)' };
    var t = TOL_HIDRICA[cultivo] || { opt:55, min:35 };
    if (pctAgua >= t.opt) return { pts:15, label:'Agua disponible óptima ✓' };
    if (pctAgua >= t.min) {
      var pts = Math.round(6 + (pctAgua - t.min) / (t.opt - t.min) * 8);
      return { pts:pts, label:'Agua disponible moderada' };
    }
    return { pts:1, label:'Agua insuficiente — riesgo alto ✗' };
  }

  // ── 3. ENSO (10 pts max) ──────────────────────────────
  function calcScoreENSO(cultivo, fase) {
    if (!fase) return { pts:6, label:'Sin datos ENSO — abrí el Hub del lote para cargarlos automáticamente' };
    var r = ENSO_RESP[cultivo] || { nino:0, nina:0 };
    var esNino = /niño|nino/i.test(fase);
    var esNina = /niña|nina/i.test(fase);
    if (esNino) return r.nino > 0 ? { pts:10, label:'El Niño — favorable ✓' }
                     : r.nino < 0 ? { pts:2,  label:'El Niño — mayor riesgo ✗' }
                                  : { pts:6,  label:'El Niño — impacto neutro' };
    if (esNina) return r.nina > 0 ? { pts:10, label:'La Niña — favorable ✓' }
                     : r.nina < 0 ? { pts:2,  label:'La Niña — mayor riesgo ✗' }
                                  : { pts:6,  label:'La Niña — impacto neutro' };
    return { pts:6, label:'ENSO neutro — sin ajuste' };
  }

  // ── 4. Zona (15 pts max) ──────────────────────────────
  function calcScoreZona(cultivo, zona) {
    if (!zona) return { pts:8, label:'Sin coordenadas del lote' };
    var lista = CULTIVOS_POR_ZONA[zona] || [];
    var idx   = lista.indexOf(cultivo);
    var CV    = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    var zLbl  = (CV && CV[zona]) ? CV[zona].label : zona;
    if (idx < 0)  return { pts:3,  label:'No recomendado en ' + zLbl };
    if (idx === 0) return { pts:15, label:zLbl + ' — cultivo principal ✓' };
    if (idx <= 2)  return { pts:12, label:zLbl + ' — muy recomendado ✓' };
    return               { pts:8, label:zLbl + ' — posible con manejo' };
  }

  // ── 5. Rotación (10 pts max) ──────────────────────────
  function calcScoreRotacion(cultivo, antecesor) {
    if (!antecesor || antecesor === 'no_se') return { pts:5, label:'Antecesor desconocido' };
    if (antecesor === 'ninguno') return { pts:10, label:'Primer cultivo en el lote — sin restricción ✓' };
    if (antecesor === cultivo) {
      var pen = (ECON[cultivo] && ECON[cultivo].penRot) || 8;
      var pts = Math.max(0, 10 - Math.round(pen * 10 / 15));
      var riesgo = pen >= 12 ? 'alto' : pen >= 7 ? 'moderado' : 'leve';
      return { pts:pts, label:cultivo + ' sobre ' + antecesor + ' — monocultivo, riesgo ' + riesgo + ' ✗' };
    }
    return { pts:10, label:'Rotación correcta: ' + cultivo + ' después de ' + antecesor + ' ✓' };
  }

  // ── 6. Economía / Rentabilidad (30 pts max) ───────────
  function calcScoreEconomia(rentabilidad) {
    if (rentabilidad <= 0) return { pts:0, label:'Rentabilidad negativa o nula ✗' };
    var pts = Math.min(30, Math.round((rentabilidad / 50) * 30));
    return { pts:pts, label:'Rentabilidad proyectada: ' + rentabilidad.toFixed(1) + '%' + (rentabilidad >= 50 ? ' (Excelente ✓)' : '') };
  }

  // ── Cálculo de métricas económicas ───────────────────
  function calcEconomia(cultivo, aguaMm, fase) {
    var e = ECON[cultivo];
    if (!e) return null;
    var factorAgua = aguaMm > 0 ? Math.min(1.1, aguaMm / e.aguaOpt) : 0.65;
    var ensoAdj = 0;
    if (fase) {
      if (/niño|nino/i.test(fase)) ensoAdj = e.ensoNino;
      else if (/niña|nina/i.test(fase)) ensoAdj = e.ensoNina;
    }
    var factorEnso = 1 + ensoAdj / 100;
    var rendEstim = (e.rendBase + (e.rendOpt - e.rendBase) * factorAgua) * factorEnso;
    rendEstim = Math.max(e.rendBase * 0.4, Math.round(rendEstim * 10) / 10);
    var _liveFob = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cultivo) : null;
    var _pRef = (_liveFob && _liveFob.fuente === 'MAGyP FOB' && _liveFob.fob > 50) ? _liveFob.fob : e.precioRef;
    var precioNeto = (_liveFob && _liveFob.fuente === 'MAGyP FOB' && _liveFob.disponible > 50) ? _liveFob.disponible : (_pRef * (1 - e.retencion / 100));
    var ingreso    = rendEstim * precioNeto;
    var margen     = Math.round(ingreso - e.costoBase);
    var relacion   = precioNeto > 0 ? (e.costoBase / precioNeto).toFixed(1) : '—';
    return {
      rendEstim:  rendEstim,
      margen:     margen,
      relacion:   relacion,
      precio:     _pRef,
      retencion:  e.retencion,
      costoBase:  e.costoBase,
    };
  }

  // ── Score total ────────────────────────────────────────
  function calcularScore(cultivo, params, tieneFina) {
    var sFechaReal = calcScoreFecha(cultivo, params.zona, params.fechaStr, tieneFina);
    var sHidro  = calcScoreHidrico(cultivo, params.pctAgua);
    var sEnso   = calcScoreENSO(cultivo,    params.fase);
    var sZona   = calcScoreZona(cultivo,    params.zona);
    var sRot    = calcScoreRotacion(cultivo, params.antecesor);
    
    var eco     = calcEconomia(cultivo, params.aguaMm, params.fase);
    var rent    = (eco && eco.costoBase > 0) ? (eco.margen / eco.costoBase * 100) : 0;
    var sEco    = calcScoreEconomia(rent);

    // Para el ranking principal asumimos ventana de siembra óptima (20 pts)
    var totalRanking = 20 + sHidro.pts + sEnso.pts + sZona.pts + sRot.pts + sEco.pts;

    return {
      total:     totalRanking,
      totalReal: sFechaReal.pts + sHidro.pts + sEnso.pts + sZona.pts + sRot.pts + sEco.pts,
      fecha:     sFechaReal,
      hidro:     sHidro,
      enso:      sEnso,
      zona:      sZona,
      rot:       sRot,
      eco:       eco,
      ecoScore:  sEco,
      rent:      rent,
    };
  }

  // ══════════════════════════════════════════════════════
  // RENDER DEL WIDGET
  // ══════════════════════════════════════════════════════

  // grupo: 'invierno' → Trigo/Cebada/Colza
  //        'verano'   → Soja/Maíz/Girasol/Sorgo
  //        ''         → todos
  window.dlRenderScoreCultivares = function (lote, grupo) {
    var d  = lote.data || {};
    var ck = d.calcKeys || {};

    var coord      = d.coord   || '';
    var planGrupo  = leerPlanGrupo(d, grupo);
    var fechaStr   = planGrupo.fechaSiembraConf || planGrupo.fechaSiembraPlan || d.fecha || '';
    var cultivoAct = planGrupo.cultivo || '';
    var aguaMm     = parseFloat(ck['am_hidrico_agua_actual_mm'])   || 0;
    var aguaCC     = parseFloat(ck['am_hidrico_cap_max_mm'])       || 0;
    // ENSO: prioridad calcKeys (módulo ENSO), luego dato guardado desde hub
    var fase       = ck['am_enso_fase'] || d['hub-enso-fase']      || '';
    var antecesor  = d.antecesor || '';

    var lat     = coord ? coord.split(',')[0] : null;
    var zona    = detectarZona(lat);
    var CV      = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    var pctAgua = aguaCC > 0 ? Math.min(100, Math.round(aguaMm / aguaCC * 100)) : -1;

    // Seleccionar cultivos según grupo (finos / gruesos)
    var listaCultivos = grupo === 'invierno' ? CULTIVOS_INVIERNO
                      : grupo === 'verano'   ? CULTIVOS_VERANO
                      : CULTIVOS_INVIERNO.concat(CULTIVOS_VERANO);

    var grupoLabel = grupo === 'invierno' ? 'Trigo · Cebada · Colza'
                   : grupo === 'verano'   ? 'Soja · Maíz · Girasol · Sorgo'
                   : 'Todos los cultivos';

    var tieneFina = false;
    var cultivoFina = '';
    if (grupo === 'verano' && d.planificacionSiembra && d.planificacionSiembra.invierno) {
      var planFina = d.planificacionSiembra.invierno;
      if (planFina.cultivo && planFina.cultivo.trim().toLowerCase() !== 'ninguno') {
        tieneFina = true;
        cultivoFina = planFina.cultivo;
      }
    }
    var antecesorElegido = tieneFina ? cultivoFina : antecesor;

    var params = { zona:zona, fechaStr:fechaStr, pctAgua:pctAgua, aguaMm:aguaMm, fase:fase, antecesor:antecesorElegido };

    // Normalizar fase ENSO a etiqueta legible para chips
    var faseLabel = !fase ? ''
                  : /niño|nino/i.test(fase) ? 'El Niño'
                  : /niña|nina/i.test(fase) ? 'La Niña'
                  : 'Neutro';

    var scored = listaCultivos.map(function (c) {
      return Object.assign({}, c, { score: calcularScore(c.key, params, tieneFina) });
    });
    scored.sort(function (a, b) { return b.score.total - a.score.total; });

    // ── HTML ───────────────────────────────────────────
    var html = '<div class="sc-widget">';

    // Header
    html += '<div class="sc-header">';
    html +=   '<div class="sc-titulo">🏆 Score de cultivos <span class="sc-subtitulo">' + grupoLabel + '</span></div>';
    html += '</div>';

    // Selector antecesor / Indicador antecesor fijo
    if (tieneFina) {
      html += '<div class="sc-antecesor" style="background:rgba(79,195,247,.06);border:1px solid rgba(79,195,247,.15);border-radius:8px;padding:.6rem .8rem">';
      html +=   '<span class="sc-ant-label" style="margin-bottom:0;color:#4fc3f7;display:block">🌱 Antecesor fijado por fina activa: <strong>' + esc(cultivoFina) + '</strong></span>';
      html +=   '<div style="font-size:.72rem;color:rgba(237,224,196,.6);margin-top:.2rem">Planificando cultivos de 2ª época (post-cosecha) para la campaña gruesa.</div>';
      html += '</div>';
    } else {
      html += '<div class="sc-antecesor">';
      html +=   '<span class="sc-ant-label">Cultivo antecesor</span>';
      html +=   '<div class="sc-ant-opciones">';
      ANTECESORES.forEach(function (a) {
        var isActivo = antecesorElegido ? (antecesorElegido === a.key) : (a.key === 'no_se');
        html += '<button class="sc-ant-btn' + (isActivo ? ' sc-ant-btn-activo' : '') + '"';
        html +=   ' onclick="window.dlSetAntecesor(\'' + a.key + '\',\'' + esc(lote.id) + '\')">';
        html +=   a.label + '</button>';
      });
      html +=   '</div>';
      html += '</div>';
    }

    // Banner de datos pendientes (solo cuando falta agua o ENSO)
    var sinAgua = pctAgua < 0;
    var sinENSO = !fase;
    if (sinAgua || sinENSO) {
      html += '<div class="sc-pendiente">';
      html +=   '<div class="sc-pendiente-titulo">⚠ Datos incompletos · score calculado con valores por defecto</div>';
      if (sinAgua) {
        html += '<button class="sc-pendiente-btn" onclick="window.dlAbrirModulo(\'hidrico\',\'' + esc(lote.id) + '\')">';
        html +=   '💧 Completar Balance Hídrico';
        html +=   '<span class="sc-pendiente-pts">criterio agua +10 pts posibles</span>';
        html += '</button>';
      }
      if (sinENSO) {
        html += '<button class="sc-pendiente-btn" onclick="window.dlAbrirModulo(\'hidrico\',\'' + esc(lote.id) + '\')">';
        html +=   '🌡️ Cargar ENSO';
        html +=   '<span class="sc-pendiente-pts">se carga solo al abrir Hídrico</span>';
        html += '</button>';
      }
      html += '</div>';
    }

    // Tabla — columnas: Cultivo | Score | Rend. | Margen | Acción
    // Los sub-scores (fecha/agua/ENSO/zona/rot) van en el panel ℹ
    html += '<div class="sc-tabla">';
    html += '<div class="sc-tabla-head">';
    html +=   '<span>Cultivo</span>';
    html +=   '<span class="sc-col-score">Score</span>';
    html +=   '<span class="sc-col-rend">Rend.</span>';
    html +=   '<span class="sc-col-margen">Margen</span>';
    html +=   '<span></span>';
    html += '</div>';

    scored.forEach(function (c, idx) {
      var s = c.score;
      var esActivo = c.key === cultivoAct;
      var color = s.total >= 85 ? '#6DBF82'
                : s.total >= 65 ? '#C8A255'
                : s.total >= 45 ? '#E8A040'
                : '#D4522A';
      var margenColor = s.eco && s.eco.margen > 200 ? '#6DBF82'
                      : s.eco && s.eco.margen > 0   ? '#C8A255'
                      : '#D4522A';
      var infoId = 'sci-' + c.key + '_' + esc(lote.id);

      // Obtener la ventana ideal
      var ventanaIdeal = obtenerVentanaIdeal(c.key, zona, tieneFina);
      var etiquetaVentana = ventanaIdeal ? '📅 Ideal: ' + ventanaIdeal : '';

      html += '<div class="sc-row-wrap">';

      html += '<div class="sc-row' + (esActivo ? ' sc-row-activa' : '') + (idx === 0 ? ' sc-row-top' : '') + '">';

      // Cultivo
      html += '<div class="sc-cultivo">';
      html +=   '<div style="display:flex;align-items:center;gap:.3rem">';
      html +=     '<span class="sc-emoji">' + c.emoji + '</span>';
      html +=     '<span class="sc-nombre">' + c.label + '</span>';
      html +=     '<button class="sc-info-btn" onclick="window.dlToggleScoreInfo(\'' + infoId + '\')">ℹ</button>';
      if (esActivo) html += '<span class="sc-activo-badge">activo</span>';
      if (idx === 0 && !esActivo) html += '<span class="sc-top-badge">mejor opción</span>';
      html +=   '</div>';
      if (etiquetaVentana) {
        html +=   '<div style="font-size:.7rem;color:rgba(237,224,196,.6);margin-top:.15rem;padding-left:1.5rem">' + esc(etiquetaVentana) + (tieneFina ? ' <span style="color:#4fc3f7">(2ª época)</span>' : ' <span style="color:#81c784">(1ª época)</span>') + '</div>';
      }
      html += '</div>';

      // Score (solo número, color indica nivel)
      html += '<div class="sc-col-score">';
      html +=   '<span class="sc-total" style="color:' + color + '">' + s.total + '</span>';
      html +=   '<div class="sc-score-bar"><div class="sc-score-fill" style="width:' + s.total + '%;background:' + color + '"></div></div>';
      html += '</div>';

      // Rendimiento estimado
      html += '<div class="sc-col-rend">';
      if (s.eco) {
        html += '<span class="sc-eco-val">' + s.eco.rendEstim.toFixed(1) + '</span>';
        html += '<span class="sc-eco-unit">t/ha</span>';
      } else {
        html += '<span class="sc-eco-nd">—</span>';
      }
      html += '</div>';

      // Margen bruto
      html += '<div class="sc-col-margen">';
      if (s.eco) {
        html += '<span class="sc-eco-val" style="color:' + margenColor + '">' + (s.eco.margen > 0 ? '+' : '') + s.eco.margen + '</span>';
        html += '<span class="sc-eco-unit">USD/ha</span>';
      } else {
        html += '<span class="sc-eco-nd">—</span>';
      }
      html += '</div>';

      // Acción
      html += '<div class="sc-col-accion">';
      if (esActivo) {
        html += '<span class="sc-sel-actual">✓</span>';
      } else {
        html += '<button class="sc-btn-sel" onclick="window.dlSeleccionarCultivo(\'' + c.key + '\',\'' + esc(lote.id) + '\',\'' + esc(grupo || '') + '\')">Usar</button>';
      }
      html += '</div>';

      html += '</div>'; // .sc-row

      // Panel ℹ — breakdown de criterios + detalle económico
      html += '<div class="sc-info-panel" id="' + infoId + '" style="display:none">';
      html +=   '<div class="sc-info-grid">';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">📅 Ventana óptima · 20 / 20 pts</span><span class="sc-info-v">Asumida óptima para el ranking</span></div>';
      if (fechaStr) {
        html +=   '<div class="sc-info-kv" style="opacity:.85;font-size:.78rem"><span class="sc-info-k" style="padding-left:1rem">└─ Fecha elegida (' + fechaStr.split('-').reverse().join('/') + ')</span><span class="sc-info-v">' + s.fecha.pts + ' / 20 pts · ' + esc(s.fecha.label) + '</span></div>';
      } else {
        html +=   '<div class="sc-info-kv" style="opacity:.85;font-size:.78rem"><span class="sc-info-k" style="padding-left:1rem">└─ Fecha elegida</span><span class="sc-info-v">Sin definir</span></div>';
      }
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">💧 Agua · ' + s.hidro.pts + ' / 15 pts</span><span class="sc-info-v">' + esc(s.hidro.label) + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">🌡️ ENSO · ' + s.enso.pts + ' / 10 pts</span><span class="sc-info-v">' + esc(s.enso.label) + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">📍 Zona · ' + s.zona.pts + ' / 15 pts</span><span class="sc-info-v">' + esc(s.zona.label) + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">🔄 Rotación · ' + s.rot.pts + ' / 10 pts</span><span class="sc-info-v">' + esc(s.rot.label) + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">💰 Rentabilidad · ' + s.ecoScore.pts + ' / 30 pts</span><span class="sc-info-v">' + esc(s.ecoScore.label) + '</span></div>';
      if (s.eco) {
        html += '<div class="sc-info-kv"><span class="sc-info-k">💰 Margen Bruto</span><span class="sc-info-v">USD ' + s.eco.margen + '/ha (Rend: ' + s.eco.rendEstim.toFixed(1) + ' t/ha · Precio: USD ' + s.eco.precio + '/t · Costo base: USD ' + s.eco.costoBase + '/ha)</span></div>';
        html += '<div class="sc-info-kv"><span class="sc-info-k">📊 Rel. ins/prod.</span><span class="sc-info-v">' + s.eco.relacion + ' qq/' + c.label.substring(0,3) + ' para cubrir insumos</span></div>';
      }
      html +=   '</div>';
      html += '</div>';

      html += '</div>'; // .sc-row-wrap
    });

    html += '</div>'; // .sc-tabla

    // ── Rendimiento objetivo (solo cuando hay cultivo activo en el grupo)
    if (cultivoAct) {
      var scoredActivo = scored.find(function(c) { return c.key === cultivoAct; });
      var econActivo   = ECON[cultivoAct];
      var rendRec = scoredActivo && scoredActivo.score && scoredActivo.score.eco
        ? scoredActivo.score.eco.rendEstim : null;
      var rendMax = econActivo ? econActivo.rendOpt : null;
      var rendActual = planGrupo.rendimientoObjetivo;
      var cultivoLbl = listaCultivos.find(function(c) { return c.key === cultivoAct; });
      var cultivoNom = cultivoLbl ? cultivoLbl.label : cultivoAct;
      var lId = esc(lote.id);
      var gEsc = esc(grupo || '');

      html += '<div class="sc-rend-obj">';
      html += '<div class="sc-rend-titulo">🎯 Rendimiento objetivo · <strong>' + esc(cultivoNom) + '</strong></div>';
      html += '<div class="sc-rend-chips">';
      if (rendMax != null) {
        html += '<button class="sc-rend-chip sc-rend-chip-max" onclick="window.dlSetRendimientoObjetivo(' + rendMax.toFixed(1) + ',\'' + lId + '\',\'' + gEsc + '\')">📈 Máx ' + rendMax.toFixed(1) + ' t/ha</button>';
      }
      if (rendRec != null) {
        html += '<button class="sc-rend-chip sc-rend-chip-rec" onclick="window.dlSetRendimientoObjetivo(' + rendRec.toFixed(1) + ',\'' + lId + '\',\'' + gEsc + '\')">✅ Rec ' + rendRec.toFixed(1) + ' t/ha</button>';
      }
      html += '</div>';
      html += '<div class="sc-rend-custom">';
      html += '<input type="number" id="sc-rend-input-' + lId + '" class="sc-rend-input" min="0.5" max="20" step="0.1" placeholder="Otro..." value="' + (rendActual ? String(rendActual) : '') + '">';
      html += '<button class="sc-rend-confirm" onclick="window.dlSetRendimientoObjetivo(+document.getElementById(\'sc-rend-input-' + lId + '\').value,\'' + lId + '\',\'' + gEsc + '\')">Confirmar</button>';
      html += '</div>';
      if (rendActual) {
        html += '<div class="sc-rend-actual">🎯 Objetivo actual: <strong>' + rendActual + ' t/ha</strong> · Aplicado en Nutrición y Balance Hídrico</div>';
      } else {
        html += '<div class="sc-rend-hint">Elegí un rendimiento objetivo · Se usará automáticamente en Nutrición y Balance Hídrico</div>';
      }
      html += '</div>';
    }

    html += '<div class="sc-nota">Score agronómico y económico: Rentabilidad (30) · Ventana óptima (20) · Agua (15) · ENSO (10) · Zona (15) · Rotación (10) = 100 pts. El ranking asume siembra en fecha óptima para recomendar el cultivo ideal.</div>';

    // CTA
    html += '<div class="sc-cta">';
    html +=   '<button class="sc-btn-cultivares" onclick="window.dlAbrirModulo(\'cultivares\',\'' + esc(lote.id) + '\')">';
    html +=     '<span>🌾 Ver ranking de cultivares (RECSO/INTA)</span><span>→</span>';
    html +=   '</button>';
    html += '</div>';

    html += '</div>'; // .sc-widget
    return html;
  };

  // ── Helpers ───────────────────────────────────────────
  function esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function obtenerVentanaIdeal(cultivo, zona, tieneFina) {
    var CV = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    var ventanas = (CV && CV[zona] && CV[zona].cultivos && CV[zona].cultivos[cultivo])
      ? CV[zona].cultivos[cultivo].ventana
      : (VENTANAS_EXTRA[zona] && VENTANAS_EXTRA[zona][cultivo]);
    if (!ventanas) return '';

    if (tieneFina) {
      // Si hay cultivo de fina, buscar segunda época
      return ventanas.segunda || ventanas.tardia || ventanas.primera || '';
    } else {
      // Si es de primera (barbecho)
      return ventanas.primera || ventanas.temprana || '';
    }
  }

  function normalizarCultivo(cultivo) {
    var key = String(cultivo || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ÃƒÂ¡|Ã¡/g, 'a').replace(/ÃƒÂ©|Ã©/g, 'e')
      .replace(/ÃƒÂ­|Ã­/g, 'i').replace(/ÃƒÂ³|Ã³/g, 'o')
      .replace(/ÃƒÂº|Ãº/g, 'u').replace(/Ã±|ÃƒÂ±/g, 'n');
    if (/^ma.z$/.test(key)) key = 'maiz';
    return key;
  }

  function cultivoEnGrupo(cultivo, grupo) {
    if (!grupo || !cultivo) return false;
    var permitidos = grupo === 'invierno'
      ? ['trigo', 'cebada', 'colza']
      : grupo === 'verano'
        ? ['soja', 'maiz', 'girasol', 'sorgo']
        : [];
    return permitidos.indexOf(normalizarCultivo(cultivo)) >= 0;
  }

  function leerPlanGrupo(d, grupo) {
    d = d || {};
    var plan = (d.planificacionSiembra && d.planificacionSiembra[grupo]) || {};
    var legacy = grupo === 'verano' ? d.cultivoPlanVerano : grupo === 'invierno' ? d.cultivoPlanInvierno : '';
    var legacyActivoValido = cultivoEnGrupo(d.cultivo, grupo);
    var cultivoPlan = plan.cultivo || legacy || (legacyActivoValido ? d.cultivo : '');
    var rendPlan = plan.rendimientoObjetivo;
    if (!rendPlan && legacyActivoValido) rendPlan = d.rendimientoObjetivo;
    if (typeof window.amNormalizarRendimientoObjetivo === 'function') {
      rendPlan = window.amNormalizarRendimientoObjetivo(rendPlan, cultivoPlan);
    }
    return {
      cultivo: cultivoPlan,
      fechaSiembraPlan: plan.fechaSiembraPlan || (legacyActivoValido ? d.fechaSiembraPlan : ''),
      fechaSiembraConf: plan.fechaSiembraConf || (legacyActivoValido ? d.fechaSiembraConf : ''),
      rendimientoObjetivo: rendPlan || null
    };
  }

  // ── Helpers internos ──────────────────────────────────

  function _reabrirSeccion() {
    if (typeof window.dlAbrirSeccion !== 'function') return;
    var sec = (typeof window.dlGetSeccionAbierta === 'function')
      ? window.dlGetSeccionAbierta() : null;
    window.dlAbrirSeccion(sec || 'planfina');
  }

  // Exponer utilidades de época para el módulo Siembra
  window.calcScoreFecha = calcScoreFecha;
  window.detectarZona   = detectarZona;

  // ── Acciones globales ──────────────────────────────────

  window.dlToggleScoreInfo = function (id) {
    var panel = document.getElementById(id);
    if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  };

  window.dlSetAntecesor = function (cultivo, loteId) {
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.antecesor = cultivo;
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  function grupoActualFallback() {
    var sec = (typeof window.dlGetSeccionAbierta === 'function') ? window.dlGetSeccionAbierta() : '';
    if (sec === 'plangruesa') return 'verano';
    if (sec === 'planfina') return 'invierno';
    return '';
  }

  window.dlSetRendimientoObjetivo = function(val, loteId, grupo) {
    var g = grupo || grupoActualFallback();
    var lote = (window.AM_LOTES || []).find(function(l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    var planCultivo = g && lote.data.planificacionSiembra && lote.data.planificacionSiembra[g]
      ? lote.data.planificacionSiembra[g].cultivo
      : lote.data.cultivo;
    val = typeof window.amNormalizarRendimientoObjetivo === 'function'
      ? window.amNormalizarRendimientoObjetivo(val, planCultivo)
      : Math.round(parseFloat(val) * 10) / 10;
    if (!val || isNaN(val) || val < 0.5) return;
    if (g) {
      lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
      lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
      lote.data.planificacionSiembra[g].rendimientoObjetivo = val;
    } else {
      lote.data.rendimientoObjetivo = val;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amToast === 'function') amToast('Rendimiento objetivo: ' + val + ' t/ha', 'ok');
    _reabrirSeccion();
  };

  window.dlSeleccionarCultivo = function (cultivo, loteId, grupo) {
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    var g = grupo || grupoActualFallback();
    if (g) {
      lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
      lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
      lote.data.planificacionSiembra[g].cultivo = cultivo;
    } else {
      lote.data.cultivoPlanificacion = cultivo;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amRenderSelectLotes  === 'function') amRenderSelectLotes();
    if (typeof amToast === 'function') amToast(cultivo + ' seleccionado para planificar', 'ok');
    _reabrirSeccion();
  };

})();
