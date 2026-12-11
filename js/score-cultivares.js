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
    Trigo:   { rendBase:3.4, rendOpt:5.4,  costoBase:490, retencion:12, aguaMin:250, aguaOpt:400, penRot:5,  precioDisp:205, gastoComTon:32, ensoNino:+5,  ensoNina:-8  },
    Cebada:  { rendBase:3.2, rendOpt:5.2,  costoBase:470, retencion:12, aguaMin:220, aguaOpt:380, penRot:5,  precioDisp:200, gastoComTon:32, ensoNino:-5,  ensoNina:+3  },
    Colza:   { rendBase:1.6, rendOpt:2.7,  costoBase:560, retencion:7,  aguaMin:300, aguaOpt:450, penRot:5,  precioDisp:465, gastoComTon:38, ensoNino:+8,  ensoNina:0   },
    Soja:    { rendBase:3.2, rendOpt:4.5,  costoBase:560, retencion:33, aguaMin:300, aguaOpt:500, penRot:15, precioDisp:295, gastoComTon:34, ensoNino:+10, ensoNina:-15 },
    Maíz:    { rendBase:8.0, rendOpt:11.5, costoBase:960, retencion:12, aguaMin:400, aguaOpt:600, penRot:8,  precioDisp:195, gastoComTon:35, ensoNino:+15, ensoNina:-20 },
    Girasol: { rendBase:2.2, rendOpt:3.4,  costoBase:510, retencion:7,  aguaMin:260, aguaOpt:460, penRot:10, precioDisp:345, gastoComTon:36, ensoNino:+2,  ensoNina:-4  },
    Sorgo:   { rendBase:5.8, rendOpt:8.5,  costoBase:540, retencion:12, aguaMin:200, aguaOpt:400, penRot:5,  precioDisp:170, gastoComTon:34, ensoNino:+8,  ensoNina:-10 },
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
    Girasol: { nino: -1, nina: +1 },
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
    { key: 'Sorgo',    label: '🌾 Sorgo' },
    { key: 'Colza',    label: '🟡 Colza' },
    { key: 'Servicio', label: '🌿 Cultivo de servicio' },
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
    if (!v || typeof v !== 'string') return null;
    var p = v.split(' al ');
    if (p.length < 2) return null;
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

  function detectarZona(lat, lon) {
    if (lat == null || lat === '') return null;
    var latN = parseFloat(lat);
    var lonN = (lon != null && lon !== '') ? parseFloat(lon) : NaN;
    if (isNaN(latN)) return null;
    // Discriminación por longitud + latitud (Entre Ríos / Mesopotamia = NEA, oeste = Semiárida)
    if (!isNaN(lonN)) {
      if (lonN > -60.5 && latN >= -34.0 && latN <= -25.0) return 'nea';
      if (latN > -29.0 && lonN <= -60.5) return 'noa';
      if (lonN <= -63.5 && latN < -29.0 && latN >= -38.5) return 'semiarida';
      if (latN < -35.5) return 'pampeana_sur';
      return 'pampeana_norte';
    }
    var CV = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    if (CV) {
      var orden = ['pampeana_norte','pampeana_sur','semiarida','nea','noa'];
      for (var i = 0; i < orden.length; i++) {
        var k = orden[i];
        if (CV[k] && latN >= CV[k].latMin && latN <= CV[k].latMax) return k;
      }
    }
    if (latN > -29) return 'noa';
    if (latN < -35.5) return 'pampeana_sur';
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

  // ── 2. Agua (15 pts max) — Cobertura hídrica real del ciclo (perfil + lluvia ENSO vs ETc) ──
  var ETC_CICLO_REF = {
    Soja: 540, Maíz: 580, Trigo: 430, Cebada: 400, Girasol: 460, Sorgo: 480, Colza: 420
  };
  var PRECIP_ZONA_REF = {
    nea: 580, pampeana_norte: 540, pampeana_sur: 460, noa: 500, semiarida: 390
  };

  function calcScoreHidrico(cultivo, pctAgua, ctxHidro) {
    ctxHidro = ctxHidro || {};
    var etcRef = ETC_CICLO_REF[cultivo] || 520;
    var capMax = (ctxHidro.capMax > 40) ? ctxHidro.capMax : 175;
    var esFutura = !!ctxHidro.esFutura;
    var esPostFina = !!ctxHidro.esPostFina;
    var esServicio = !!ctxHidro.esServicio;
    var fase = ctxHidro.fase || '';
    var ensoMult = /niño|nino/i.test(fase) ? 1.18 : /niña|nina/i.test(fase) ? 0.82 : 1.0;

    // Si no hay ni agua ni contexto climático (test mínimo), mantener comportamiento neutro
    if (pctAgua < 0 && !fase && !ctxHidro.zona) {
      return { pts:8, label:'Sin datos — completá el Balance Hídrico para obtener este criterio (usa valor neutro 8/15 hasta entonces)' };
    }

    var precipHist = (ctxHidro.precipHist > 150) ? ctxHidro.precipHist : (PRECIP_ZONA_REF[ctxHidro.zona] || 520);
    // Cultivos de invierno tienen menor lluvia estacional (~55% de gruesa)
    if (cultivo === 'Trigo' || cultivo === 'Cebada' || cultivo === 'Colza') {
      precipHist = Math.round(precipHist * 0.62);
    }
    var lluviaEfec = precipHist * ensoMult * 0.78;

    // Agua útil inicial a siembra según horizonte temporal y antecesor
    var aguaActMm = (ctxHidro.aguaMm > 0) ? ctxHidro.aguaMm : (pctAgua >= 0 ? (capMax * pctAgua / 100) : (capMax * 0.55));
    var aguaIniMm = aguaActMm;
    var notaHorizonte = '';
    if (esFutura) {
      var pctEsperado = esPostFina ? 0.42 : esServicio ? 0.50 : 0.62;
      aguaIniMm = Math.max(aguaActMm, capMax * pctEsperado);
      notaHorizonte = esPostFina
        ? ' · salida de fina (~42% perfil est.)'
        : esServicio
          ? ' · salida de servicio (~50% perfil est.)'
          : ' · proyección de campaña';
    } else if ((esPostFina || esServicio) && ctxHidro.aguaFuente !== 'Balance hídrico') {
      aguaIniMm = aguaActMm * (esPostFina ? 0.78 : 0.88);
      notaHorizonte = esPostFina ? ' · ajustado por consumo de fina' : ' · ajustado por cultivo de servicio';
    }

    var cobPct = Math.round(((aguaIniMm + lluviaEfec) / etcRef) * 100);
    var pts;
    var lbl;
    if (cobPct >= 95) {
      pts = 15;
      lbl = 'Cobertura hídrica óptima (' + Math.min(120, cobPct) + '% del ciclo' + notaHorizonte + ') ✓';
    } else if (cobPct >= 85) {
      pts = Math.round(11 + (cobPct - 85) / 10 * 3);
      lbl = 'Buena oferta hídrica (' + cobPct + '% del ciclo' + notaHorizonte + ') ✓';
    } else if (cobPct >= 72) {
      pts = Math.round(7 + (cobPct - 72) / 13 * 3);
      lbl = 'Oferta hídrica moderada (' + cobPct + '% del ciclo' + notaHorizonte + ')';
    } else {
      pts = Math.max(1, Math.min(6, Math.round(1 + Math.max(0, cobPct - 45) / 27 * 5)));
      lbl = 'Déficit proyectado (' + cobPct + '% del ciclo' + notaHorizonte + ') — riesgo alto ✗';
    }

    // Si la siembra es inminente y el perfil superficial está muy seco (< 25%), avisar cama de siembra
    if (!esFutura && pctAgua >= 0 && pctAgua < 25) {
      pts = Math.min(pts, 10);
      lbl += ' · verificar humedad en 3–10 cm para siembra';
    }
    return { pts: pts, label: lbl, cobPct: cobPct };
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
    if (antecesor === 'Servicio') return { pts:10, label:'Sobre cultivo de servicio: mejor infiltración, cobertura y supresión de malezas ✓' };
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
    var pts = Math.min(30, Math.round((rentabilidad / 90) * 30));
    return { pts:pts, label:'ROI proyectado (campo propio): ' + rentabilidad.toFixed(0) + '%' + (rentabilidad >= 60 ? ' (Muy bueno ✓)' : rentabilidad >= 35 ? ' (Bueno)' : ' (Ajustado)') };
  }

  // ── Modalidad agronómica real por fecha probable (1ª / 2ª / Tardío / Cerrada) ──
  function _getVentanasCultivo(cultivo, zona) {
    var CV = (typeof window.CV_ZONAS !== 'undefined') ? window.CV_ZONAS : null;
    if (CV && CV[zona] && CV[zona].cultivos && CV[zona].cultivos[cultivo]) {
      return CV[zona].cultivos[cultivo].ventana;
    }
    var spV = (typeof window !== 'undefined' && window.AM_SIEMBRA_VENTANAS) ? window.AM_SIEMBRA_VENTANAS : null;
    var spKey = cultivo === 'Maíz' ? 'Maiz' : cultivo;
    if (spV && spV[spKey] && spV[spKey][zona]) return spV[spKey][zona];
    return (VENTANAS_EXTRA[zona] && VENTANAS_EXTRA[zona][cultivo]) || null;
  }

  function _diasRestantesEnVentana(mes0, dia, v) {
    if (!v || !v.ini || !v.fin) return null;
    var doyAct = mes0 * 31 + dia;
    var doyFin = v.fin.mes * 31 + v.fin.dia;
    if (v.ini.mes > v.fin.mes) {
      if (mes0 <= v.fin.mes) return Math.max(0, doyFin - doyAct);
      return Math.max(0, (12 * 31 + doyFin) - doyAct);
    }
    return Math.max(0, doyFin - doyAct);
  }

  function evaluarModalidadFecha(cultivo, zona, fechaISO, tieneFina, modoCampana, ventanasOverride) {
    var ventanas = ventanasOverride || _getVentanasCultivo(cultivo, zona);
    var ventanaIdeal = obtenerVentanaIdeal(cultivo, zona, tieneFina);
    var base = {
      modalidad: tieneFina ? '2ª época' : '1ª época',
      badge: tieneFina ? '2ª época' : '1ª época',
      clase: tieneFina ? 'segunda' : 'primera',
      ptsFecha: tieneFina ? 18 : 20,
      factorRend: tieneFina ? 0.82 : 1.0,
      factorCosto: tieneFina ? 0.90 : 1.0,
      perdidaDiaKg: 0,
      diasRestantes: null,
      alertaChicharrita: false,
      cerrada: false,
      ventanaTexto: ventanaIdeal || '',
      notaAgro: tieneFina ? 'Doble cultivo post-fina: ajustar GM y densidad.' : 'Siembra en ventana óptima de primera época.'
    };
    if (modoCampana === 'campana' || !fechaISO || !ventanas) {
      return base;
    }

    var p = String(fechaISO).split('-');
    var mes = parseInt(p[1], 10); // 1-12
    var mes0 = mes - 1;           // 0-11 (igual que getMonth() y parsearVentana())
    var dia = parseInt(p[2], 10);
    if (isNaN(mes) || isNaN(dia)) return base;

    var vTemp = parsearVentana(ventanas.temprana);
    var vPrim = parsearVentana(ventanas.primera);
    var vSeg  = parsearVentana(ventanas.segunda);
    var vTard = parsearVentana(ventanas.tardia);

    var enTemp = vTemp && enVentana(mes0, dia, vTemp);
    var enPrim = vPrim && enVentana(mes0, dia, vPrim);
    var enSeg  = vSeg  && enVentana(mes0, dia, vSeg);
    var enTard = vTard && enVentana(mes0, dia, vTard);

    var esMaiz    = cultivo === 'Maíz';
    var esSoja    = cultivo === 'Soja';
    var esSorgo   = cultivo === 'Sorgo';
    var esGirasol = cultivo === 'Girasol';
    var zonaChich = zona === 'nea' || zona === 'noa' || zona === 'pampeana_norte';

    // Maíz tardío / de 2ª (dic–ene en Argentina: estrategia defensiva real)
    if (esMaiz && (enTard || enSeg || (mes === 12 || (mes === 1 && dia <= 15)))) {
      var esDicEne = (mes === 12 || (mes === 1 && dia <= 15));
      var modM = tieneFina ? 'Maíz de 2ª' : (esDicEne ? 'Maíz tardío' : 'Maíz 2ª / tardío');
      var diasR = _diasRestantesEnVentana(mes0, dia, vTard || vSeg || { ini:{mes:11,dia:1}, fin:{mes:0,dia:15} });
      return {
        modalidad: modM,
        badge: modM,
        clase: 'tardia',
        ptsFecha: esDicEne ? (tieneFina ? 17 : 18) : 16,
        factorRend: tieneFina ? 0.84 : (esDicEne ? 0.90 : 0.93),
        factorCosto: tieneFina ? 0.92 : 0.95,
        perdidaDiaKg: esDicEne ? 45 : 20,
        diasRestantes: diasR,
        alertaChicharrita: zonaChich,
        cerrada: false,
        ventanaTexto: ventanas.tardia || ventanas.segunda || '1-dic al 15-ene',
        notaAgro: 'Floración en feb/mar (escapa al golpe de calor de ene, mayor estabilidad hídrica)' + (zonaChich ? ' · ⚠️ Monitorear chicharrita (Dalbulus maidis) y elegir híbrido tolerante.' : '.')
      };
    }

    // Soja de 2ª / tardía
    if (esSoja && (enSeg || enTard || (mes === 12 || mes === 1))) {
      var muyTardia = (mes === 1 && dia > 15) || enTard;
      var modS = tieneFina ? 'Soja de 2ª' : (muyTardia ? 'Soja muy tardía' : 'Soja tardía');
      var diasRS = _diasRestantesEnVentana(mes0, dia, muyTardia ? vTard : (vSeg || vTard));
      return {
        modalidad: modS,
        badge: modS,
        clase: muyTardia ? 'muy-tardia' : 'segunda',
        ptsFecha: muyTardia ? 8 : (tieneFina ? 18 : 16),
        factorRend: muyTardia ? 0.66 : (tieneFina ? 0.78 : 0.85),
        factorCosto: tieneFina ? 0.86 : 0.94,
        perdidaDiaKg: muyTardia ? 35 : 28,
        diasRestantes: diasRS,
        alertaChicharrita: false,
        cerrada: false,
        ventanaTexto: (muyTardia ? ventanas.tardia : ventanas.segunda) || ventanaIdeal,
        notaAgro: muyTardia
          ? 'Techo de rinde muy acotado por fotoperíodo corto: subir densidad y usar GM intermedio-largo.'
          : (tieneFina ? 'Doble cultivo sobre rastrojo de fina: menor costo de barbecho · −28 kg/ha por día de atraso.' : 'Menor potencial que 1ª pero buena estabilidad; cuidar fecha de cierre antes del 15-ene.')
      };
    }

    // Sorgo tardío / 2ª
    if (esSorgo && (enSeg || enTard)) {
      var modSo = tieneFina ? 'Sorgo de 2ª' : 'Sorgo tardío';
      return {
        modalidad: modSo,
        badge: modSo,
        clase: 'tardia',
        ptsFecha: enSeg ? 17 : 11,
        factorRend: enSeg ? 0.88 : 0.74,
        factorCosto: 0.94,
        perdidaDiaKg: 30,
        diasRestantes: _diasRestantesEnVentana(mes0, dia, enSeg ? vSeg : vTard),
        alertaChicharrita: false,
        cerrada: false,
        ventanaTexto: (enSeg ? ventanas.segunda : ventanas.tardia) || ventanaIdeal,
        notaAgro: 'Mantiene ventana abierta y alta tolerancia al estrés térmico; vigilar pulgón amarillo en floración.'
      };
    }

    // Girasol 2ª / tardío
    if (esGirasol && (enSeg || enTard)) {
      return {
        modalidad: enTard ? 'Girasol tardío' : 'Girasol 2ª',
        badge: enTard ? 'Girasol tardío' : 'Girasol 2ª',
        clase: enTard ? 'muy-tardia' : 'segunda',
        ptsFecha: enTard ? 9 : 13,
        factorRend: enTard ? 0.72 : 0.84,
        factorCosto: 0.96,
        perdidaDiaKg: 18,
        diasRestantes: _diasRestantesEnVentana(mes0, dia, enTard ? vTard : vSeg),
        alertaChicharrita: false,
        cerrada: false,
        ventanaTexto: (enTard ? ventanas.tardia : ventanas.segunda) || ventanaIdeal,
        notaAgro: 'Mayor presión de enfermedades de capítulo (Phomopsis/Sclerotinia) y menor porcentaje de aceite.'
      };
    }

    // Ventana 1ª época (cualquier cultivo, sin conflicto con fina)
    if (enPrim && !tieneFina) {
      return {
        modalidad: '1ª época',
        badge: '1ª época',
        clase: 'primera',
        ptsFecha: 20,
        factorRend: 1.0,
        factorCosto: 1.0,
        perdidaDiaKg: 0,
        diasRestantes: _diasRestantesEnVentana(mes0, dia, vPrim),
        alertaChicharrita: false,
        cerrada: false,
        ventanaTexto: ventanas.primera || ventanaIdeal,
        notaAgro: 'Ventana óptima de 1ª época: máximo potencial de rendimiento.'
      };
    }

    // Siembra temprana
    if (enTemp && !tieneFina) {
      return {
        modalidad: 'Temprana',
        badge: 'Temprana',
        clase: 'temprana',
        ptsFecha: 14,
        factorRend: 0.94,
        factorCosto: 1.0,
        perdidaDiaKg: 0,
        diasRestantes: _diasRestantesEnVentana(mes0, dia, vTemp),
        alertaChicharrita: false,
        cerrada: false,
        ventanaTexto: ventanas.temprana || ventanaIdeal,
        notaAgro: 'Siembra temprana: vigilar temperatura de suelo y riesgo de heladas tardías.'
      };
    }

    // Cultivos de invierno en 2ª / tardía
    if (enSeg || enTard) {
      var esT = !!enTard && !enSeg;
      return {
        modalidad: esT ? 'Tardía (ciclo corto)' : '2ª época',
        badge: esT ? 'Tardía' : '2ª época',
        clase: esT ? 'muy-tardia' : 'segunda',
        ptsFecha: esT ? 9 : 15,
        factorRend: esT ? 0.76 : 0.88,
        factorCosto: 0.96,
        perdidaDiaKg: 25,
        diasRestantes: _diasRestantesEnVentana(mes0, dia, esT ? vTard : vSeg),
        alertaChicharrita: false,
        cerrada: false,
        ventanaTexto: (esT ? ventanas.tardia : ventanas.segunda) || ventanaIdeal,
        notaAgro: esT ? 'Ciclo corto obligado: menor techo y mayor riesgo de golpe de calor en llenado.' : 'Segunda época viable con ciclo intermedio-corto.'
      };
    }

    // Fecha anterior a la apertura de la ventana (ej. Sorgo en oct cuando abre 1-nov): aún no abrió, NO está cerrada
    if (vPrim && vPrim.ini && !tieneFina) {
      var doyNow = mes0 * 31 + dia;
      var doyIni = vPrim.ini.mes * 31 + vPrim.ini.dia;
      var diasHasta = doyIni - doyNow;
      if (diasHasta < -180) diasHasta += 12 * 31;
      if (diasHasta > 0 && diasHasta <= 48) {
        var iniTxt = String(ventanas.primera || '').split(' al ')[0] || '';
        return {
          modalidad: 'Pre-apertura',
          badge: '⏳ Abre ' + (iniTxt || 'en ' + diasHasta + 'd'),
          clase: 'pre-apertura',
          ptsFecha: 12,
          factorRend: 0.92,
          factorCosto: 1.0,
          perdidaDiaKg: 0,
          diasRestantes: null,
          alertaChicharrita: false,
          cerrada: false,
          ventanaTexto: ventanas.primera || ventanaIdeal,
          notaAgro: 'Todavía no abrió la ventana óptima (' + (ventanas.primera || ventanaIdeal) + '). Faltan ' + diasHasta + ' días para alcanzar temperatura de suelo ideal.'
        };
      }
    }

    // Ventana cerrada para la fecha elegida
    return {
      modalidad: 'Ventana cerrada',
      badge: '⛔ Cerrada',
      clase: 'cerrada',
      ptsFecha: 0,
      factorRend: 0.55,
      factorCosto: 1.0,
      perdidaDiaKg: 0,
      diasRestantes: 0,
      alertaChicharrita: false,
      cerrada: true,
      ventanaTexto: ventanaIdeal || '',
      notaAgro: 'Fecha fuera de ventana agronómica para ' + cultivo + ' en esta zona (próxima ventana: ' + (ventanaIdeal || 'próxima campaña') + ').'
    };
  }

  // ── Cálculo de métricas económicas ───────────────────
  function calcEconomia(cultivo, aguaMm, fase, pctAgua, modInfo, esFutura, esPostFina, esServicio) {
    var e = ECON[cultivo];
    if (!e) return null;
    var pctEf = pctAgua;
    var aguaEf = aguaMm;
    if (esFutura) {
      var pctRec = esPostFina ? 45 : esServicio ? 55 : 68;
      pctEf = pctAgua >= 0 ? Math.max(pctAgua, pctRec) : pctRec;
      aguaEf = 0; // usar pctEf proyectado en vez de la foto seca actual
    }
    var factorAgua = aguaEf > 0
      ? Math.min(1.08, Math.max(0.25, aguaEf / e.aguaOpt))
      : (pctEf >= 0 ? Math.min(1.05, Math.max(0.30, 0.35 + (pctEf / 100) * 0.70)) : 0.65);
    var ensoAdj = 0;
    if (fase) {
      if (/niño|nino/i.test(fase)) ensoAdj = e.ensoNino;
      else if (/niña|nina/i.test(fase)) ensoAdj = e.ensoNina;
    }
    var factorEnso = 1 + ensoAdj / 100;
    var fModRend  = (modInfo && modInfo.factorRend)  || 1.0;
    var fModCosto = (modInfo && modInfo.factorCosto) || 1.0;

    var rendBase1ra = (e.rendBase + (e.rendOpt - e.rendBase) * factorAgua) * factorEnso;
    var rendEstim = Math.max(e.rendBase * 0.38, Math.round(rendBase1ra * fModRend * 10) / 10);
    var costoAjust = Math.round(e.costoBase * fModCosto);

    var _liveFob = typeof window.amGetPrecioGranoSync === 'function' ? window.amGetPrecioGranoSync(cultivo) : null;
    var precioDisp = (_liveFob && _liveFob.disponible > 50) ? _liveFob.disponible : e.precioDisp;
    var fuentePrecio = (_liveFob && _liveFob.fuente) ? _liveFob.fuente : 'Referencia';
    var gastoCom = e.gastoComTon || 34;
    var precioNetoChacra = Math.max(40, precioDisp - gastoCom);
    var ingresoNeto = rendEstim * precioNetoChacra;
    var margen = Math.round(ingresoNeto - costoAjust);
    var peTha = precioNetoChacra > 0 ? (costoAjust / precioNetoChacra) : 0;
    var relacion = precioNetoChacra > 0 ? ((costoAjust / precioNetoChacra) * 10).toFixed(1) : '—';
    return {
      rendEstim:    rendEstim,
      margen:       margen,
      relacion:     relacion,
      peTha:        peTha,
      precio:       precioDisp,
      precioNeto:   precioNetoChacra,
      gastoCom:     gastoCom,
      fuentePrecio: fuentePrecio,
      retencion:    e.retencion,
      costoBase:    costoAjust,
    };
  }

  // ── Score total ────────────────────────────────────────
  function calcularScore(cultivo, params, tieneFina, modoCampana) {
    var modInfo = evaluarModalidadFecha(cultivo, params.zona, params.fechaStr, tieneFina, modoCampana);
    var sFechaReal = calcScoreFecha(cultivo, params.zona, params.fechaStr, tieneFina);
    var sHidro  = calcScoreHidrico(cultivo, params.pctAgua, {
      aguaMm: params.aguaMm,
      capMax: params.capMax,
      fase: params.fase,
      zona: params.zona,
      precipHist: params.precipHist,
      esFutura: params.esFutura,
      esPostFina: params.esPostFina,
      esServicio: params.esServicio,
      aguaFuente: params.aguaFuente
    });
    var sEnso   = calcScoreENSO(cultivo,    params.fase);
    var sZona   = calcScoreZona(cultivo,    params.zona);
    var sRot    = calcScoreRotacion(cultivo, params.antecesor);

    var eco     = calcEconomia(cultivo, params.aguaMm, params.fase, params.pctAgua, modInfo, params.esFutura, params.esPostFina, params.esServicio);
    var rent    = (eco && eco.costoBase > 0) ? (eco.margen / eco.costoBase * 100) : 0;
    var sEco    = calcScoreEconomia(rent);

    var ptsVentana = (modoCampana === 'campana') ? 20 : modInfo.ptsFecha;
    var totalRanking = ptsVentana + sHidro.pts + sEnso.pts + sZona.pts + sRot.pts + sEco.pts;
    if (modoCampana !== 'campana' && modInfo.cerrada) {
      totalRanking = Math.min(35, totalRanking);
    }

    return {
      total:     totalRanking,
      totalReal: ptsVentana + sHidro.pts + sEnso.pts + sZona.pts + sRot.pts + sEco.pts,
      fecha:     sFechaReal,
      modInfo:   modInfo,
      hidro:     sHidro,
      enso:      sEnso,
      zona:      sZona,
      rot:       sRot,
      eco:       eco,
      ecoScore:  sEco,
      rent:      rent,
    };
  }

  // ── Horizontes de campaña Argentina (dinámico según fecha actual) ──
  function _getCampaniasGrupo(grupo) {
    var now = new Date();
    var y = now.getFullYear();
    var m = now.getMonth() + 1;
    var s2 = function(yr) { return String(yr).slice(-2); };
    if (grupo === 'invierno') {
      var yActF = m >= 9 ? y + 1 : y;
      var yProxF = yActF + 1;
      return {
        actualLbl: String(yActF),
        proxLbl: String(yProxF),
        proxYear: yProxF,
        defaultFechaProx: yProxF + '-06-01',
        defaultFechaProx2a: yProxF + '-06-15',
        quickProx1a: [
          { lbl: '15-may', iso: yProxF + '-05-15' },
          { lbl: '1-jun',  iso: yProxF + '-06-01' },
          { lbl: '15-jun', iso: yProxF + '-06-15' },
          { lbl: '1-jul',  iso: yProxF + '-07-01' }
        ],
        quickProx2a: [
          { lbl: '15-may', iso: yProxF + '-05-15' },
          { lbl: '1-jun',  iso: yProxF + '-06-01' },
          { lbl: '15-jun', iso: yProxF + '-06-15' }
        ]
      };
    }
    var yIniAct = m <= 5 ? y - 1 : y;
    var yIniProx = yIniAct + 1;
    return {
      actualLbl: yIniAct + '/' + s2(yIniAct + 1),
      proxLbl: yIniProx + '/' + s2(yIniProx + 1),
      proxYear: yIniProx,
      defaultFechaProx: yIniProx + '-10-01',
      defaultFechaProx2a: yIniProx + '-12-01',
      quickProx1a: [
        { lbl: '15-sep', iso: yIniProx + '-09-15' },
        { lbl: '1-oct',  iso: yIniProx + '-10-01' },
        { lbl: '15-oct', iso: yIniProx + '-10-15' },
        { lbl: '1-nov',  iso: yIniProx + '-11-01' }
      ],
      quickProx2a: [
        { lbl: '20-nov', iso: yIniProx + '-11-20' },
        { lbl: '1-dic',  iso: yIniProx + '-12-01' },
        { lbl: '15-dic', iso: yIniProx + '-12-15' }
      ]
    };
  }

  function _resolverFaseSim(escenario, faseAuto) {
    if (escenario === 'nino') return 'El Niño';
    if (escenario === 'neutro') return 'Neutro';
    if (escenario === 'nina') return 'La Niña';
    return faseAuto || '';
  }

  // ── Matriz sanitaria/rotación entre 2 campañas gruesas (INTA/AACREA) ──
  var ROT_SEQ_MATRIX = {
    'Maíz→Girasol':    { score: 5.0, riesgo: 'bajo',  nota: 'Excelente: gramínea → oleaginosa (corta Sclerotinia y diversifica raíces)' },
    'Soja→Maíz':       { score: 5.0, riesgo: 'bajo',  nota: 'Excelente: leguminosa → gramínea (aprovecha N residual)' },
    'Maíz→Soja':       { score: 5.0, riesgo: 'bajo',  nota: 'Excelente: secuencia clásica pampeana de alta estabilidad' },
    'Girasol→Maíz':    { score: 5.0, riesgo: 'bajo',  nota: 'Excelente: oleaginosa → gramínea' },
    'Soja→Sorgo':      { score: 4.5, riesgo: 'bajo',  nota: 'Muy buena: leguminosa → gramínea rústica tolerante a déficit' },
    'Girasol→Sorgo':   { score: 4.5, riesgo: 'bajo',  nota: 'Muy buena: oleaginosa → gramínea rústica' },
    'Sorgo→Soja':      { score: 4.5, riesgo: 'bajo',  nota: 'Muy buena: gramínea → leguminosa' },
    'Sorgo→Girasol':   { score: 4.0, riesgo: 'bajo',  nota: 'Buena: gramínea → oleaginosa (vigilar rastrojo y N inicial)' },
    'Soja→Girasol':    { score: 2.5, riesgo: 'medio', nota: 'Dos dicotiledóneas seguidas: vigilar Sclerotinia y latifoliadas' },
    'Girasol→Soja':    { score: 2.5, riesgo: 'medio', nota: 'Dos dicotiledóneas seguidas: riesgo de Sclerotinia cruzada' },
    'Sorgo→Maíz':      { score: 2.5, riesgo: 'medio', nota: 'Dos gramíneas de verano: ajustar N y control de gramíneas' },
    'Maíz→Sorgo':      { score: 2.0, riesgo: 'alto',  nota: 'Dos gramíneas de verano seguidas: alta presión de malezas gramíneas' },
    'Maíz→Maíz':       { score: 2.0, riesgo: 'alto',  nota: 'Maíz sobre maíz: mayor presión de chicharrita/Spiroplasma y rastrojo' },
    'Soja→Soja':       { score: 1.5, riesgo: 'alto',  nota: 'Monocultivo de soja: riesgo de SCN, enfermedades y caída de C' },
    'Girasol→Girasol': { score: 1.0, riesgo: 'alto',  nota: 'Evitar repetir girasol: acumulación severa de Sclerotinia y Phoma' },
    'Sorgo→Sorgo':     { score: 2.0, riesgo: 'alto',  nota: 'Repetición de sorgo: riesgo sanitario y alelopatía' }
  };

  function _evalRotSecuencia(c1, puente, c2) {
    if (c1 === 'Barbecho') {
      return { score: 4.0, riesgo: 'bajo', nota: 'Barbecho largo: recarga hídrica completa antes de ' + c2 };
    }
    var base = ROT_SEQ_MATRIX[c1 + '→' + c2] || { score: 3.5, riesgo: 'bajo', nota: 'Rotación equilibrada' };
    // Si hay Trigo/Cebada entre medio, atenúa ligeramente el riesgo de gramínea-dicot, pero mantiene alerta de Sclerotinia en 2 latifoliadas en 24 meses
    if ((puente === 'Trigo' || puente === 'Cebada') && base.score < 3.0 && !(c1 === 'Girasol' && c2 === 'Girasol')) {
      return {
        score: Math.min(4.0, Math.round((base.score + 0.8) * 10) / 10),
        riesgo: base.riesgo === 'alto' ? 'medio' : 'bajo',
        nota: puente + ' intermedio atenúa el puente sanitario · ' + base.nota
      };
    }
    return base;
  }

  var EMOJI_MAP = {
    Soja: '🌱', 'Maíz': '🌽', Girasol: '🌻', Sorgo: '🌾',
    Trigo: '🌾', Cebada: '🌾', Colza: '🟡', Barbecho: '🌿', servicio: '🌱'
  };

  function simularSecuencias2Campanas(opts) {
    opts = opts || {};
    var zona = opts.zona || 'pampeana_norte';
    var fecha1 = opts.fecha1 || new Date().toISOString().slice(0, 10);
    var campInfo = _getCampaniasGrupo('verano');
    var puente = opts.inviernoPuente || 'barbecho';
    var esPuenteFina = (puente === 'Trigo' || puente === 'Cebada');
    var esPuenteServ = (puente === 'servicio');
    var fecha2 = opts.fecha2 || (esPuenteFina ? campInfo.defaultFechaProx2a : campInfo.defaultFechaProx);
    var fase1 = opts.fase1 || 'Neutro';
    var enso2Key = opts.enso2 || 'neutro';
    var fase2 = _resolverFaseSim(enso2Key, fase1) || 'Neutro';
    var capMax = opts.capMax || 175;

    // 1) Evaluar candidatos de Campaña 1 (2026/27)
    var params1 = {
      zona: zona,
      fechaStr: fecha1,
      pctAgua: opts.pctAgua != null ? opts.pctAgua : 55,
      aguaMm: opts.aguaMm || 0,
      capMax: capMax,
      fase: fase1,
      antecesor: opts.antecesor1 || 'no_se',
      esFutura: !!opts.esFutura1,
      esPostFina: !!opts.esPostFina1,
      esServicio: opts.antecesor1 === 'Servicio',
      precipHist: opts.precipHist || 0,
      aguaFuente: opts.aguaFuente || ''
    };
    var cand1 = [];
    CULTIVOS_VERANO.forEach(function(cv) {
      var sc1 = calcularScore(cv.key, params1, !!opts.esPostFina1, 'actual');
      if (sc1.modInfo && sc1.modInfo.cerrada) return; // no proponer cultivos con ventana cerrada hoy
      cand1.push({
        key: cv.key,
        label: cv.label,
        emoji: cv.emoji,
        modBadge: (sc1.modInfo && sc1.modInfo.badge) || (opts.esPostFina1 ? '2ª época' : '1ª época'),
        score: sc1.total,
        margen: sc1.eco ? sc1.eco.margen : 0,
        costo: sc1.eco ? sc1.eco.costoBase : 0,
        rend: sc1.eco ? sc1.eco.rendEstim : 0,
        alertaChich: !!(sc1.modInfo && sc1.modInfo.alertaChicharrita)
      });
    });
    // Opción defensiva: Barbecho en 2026/27 (no hacer 2ª y guardar agua para 1ª 2027/28)
    cand1.push({
      key: 'Barbecho',
      label: 'Barbecho',
      emoji: '🌿',
      modBadge: 'Sin 2ª (recarga)',
      score: 62,
      margen: -55,
      costo: 55,
      rend: 0,
      alertaChich: false
    });

    // 2) Evaluar costo/margen del puente invernal 2027
    var margenPuente = -55;
    var costoPuente = 55;
    var puenteLbl = 'Barbecho largo';
    if (esPuenteServ) {
      margenPuente = -95;
      costoPuente = 95;
      puenteLbl = 'Cultivo de servicio';
    } else if (esPuenteFina) {
      var ecoFina = calcEconomia(puente, Math.round(capMax * 0.58), fase2, 58, { factorRend: 1.0, factorCosto: 1.0 }, true, false, false);
      margenPuente = ecoFina ? ecoFina.margen : 120;
      costoPuente = ecoFina ? ecoFina.costoBase : 480;
      puenteLbl = puente + ' ' + campInfo.proxYear;
    }

    // 3) Combinar Campaña 1 × Puente × Campaña 2 (2027/28)
    var secuencias = [];
    cand1.forEach(function(o1) {
      CULTIVOS_VERANO.forEach(function(cv2) {
        var ant2 = esPuenteFina ? puente : (esPuenteServ ? 'Servicio' : (o1.key === 'Barbecho' ? (opts.antecesor1 || 'ninguno') : o1.key));
        var pctRecarga = o1.key === 'Barbecho' ? 78 : (esPuenteFina ? 42 : (esPuenteServ ? 52 : 65));
        var params2 = {
          zona: zona,
          fechaStr: fecha2,
          pctAgua: pctRecarga,
          aguaMm: Math.round(capMax * pctRecarga / 100),
          capMax: capMax,
          fase: fase2,
          antecesor: ant2,
          esFutura: true,
          esPostFina: esPuenteFina,
          esServicio: esPuenteServ,
          precipHist: opts.precipHist || 0,
          aguaFuente: 'Proyección secuencia'
        };
        var sc2 = calcularScore(cv2.key, params2, esPuenteFina, 'actual');
        var rotSeq = _evalRotSecuencia(o1.key, puente, cv2.key);
        // Crédito de N del cultivo de servicio (vicia) para gramíneas (+USD 35/ha ahorro urea)
        var bonoServN = (esPuenteServ && (cv2.key === 'Maíz' || cv2.key === 'Sorgo')) ? 35 : 0;
        var margen2 = (sc2.eco ? sc2.eco.margen : 0) + bonoServN;
        var costo2 = sc2.eco ? sc2.eco.costoBase : 0;
        // Si ya hizo Barbecho en 26/27 y elige Barbecho en invierno, no cobrar doble barbecho completo
        var puenteAdj = (o1.key === 'Barbecho' && puente === 'barbecho') ? -25 : margenPuente;
        var margenAcum = Math.round(o1.margen + puenteAdj + margen2);
        var invHoy = o1.costo;
        var scoreAgro = Math.round(o1.key === 'Barbecho' ? (sc2.total * 0.85) : ((o1.score + sc2.total) / 2));

        secuencias.push({
          c1: o1.key,
          c1Emoji: o1.emoji,
          c1Mod: o1.modBadge,
          c1Margen: o1.margen,
          c1Costo: invHoy,
          c1Rend: o1.rend,
          c1Chich: o1.alertaChich,
          puente: puente,
          puenteLbl: puenteLbl,
          puenteMargen: puenteAdj,
          c2: cv2.key,
          c2Emoji: cv2.emoji,
          c2Mod: (sc2.modInfo && sc2.modInfo.badge) || (esPuenteFina ? '2ª época' : '1ª época'),
          c2Margen: margen2,
          c2Costo: costo2,
          c2Rend: sc2.eco ? sc2.eco.rendEstim : 0,
          margenAcum: margenAcum,
          invHoy: invHoy,
          rotScore: rotSeq.score,
          rotRiesgo: rotSeq.riesgo,
          rotNota: rotSeq.nota,
          scoreAgro: scoreAgro,
          fecha2: fecha2,
          enso2: enso2Key,
          fase2: fase2
        });
      });
    });

    // Normalizar margen acumulado para calcular score compuesto equilibrado (45% margen + 30% agro + 25% rotación)
    var maxM = Math.max.apply(null, secuencias.map(function(s){ return s.margenAcum; }).concat([400]));
    var minM = Math.min.apply(null, secuencias.map(function(s){ return s.margenAcum; }).concat([0]));
    var spanM = Math.max(100, maxM - minM);
    secuencias.forEach(function(s) {
      var mNorm = ((s.margenAcum - minM) / spanM) * 100;
      var rNorm = (s.rotScore / 5) * 100;
      s.scoreCompuesto = Math.round(mNorm * 0.45 + s.scoreAgro * 0.30 + rNorm * 0.25);
      // Penalizar secuencias sanitariamente prohibidas (rotScore <= 1.5)
      if (s.rotScore <= 1.5) s.scoreCompuesto = Math.min(48, s.scoreCompuesto);
    });

    secuencias.sort(function(a, b) {
      if (b.scoreCompuesto !== a.scoreCompuesto) return b.scoreCompuesto - a.scoreCompuesto;
      return b.margenAcum - a.margenAcum;
    });

    return {
      campActual: campInfo.actualLbl,
      campProx: campInfo.proxLbl,
      puente: puente,
      puenteLbl: puenteLbl,
      fecha2: fecha2,
      enso2: enso2Key,
      fase2: fase2,
      secuencias: secuencias
    };
  }

  // ══════════════════════════════════════════════════════
  // RENDER DEL WIDGET (Multi-Campaña + Secuencias 2 Campañas)
  // ══════════════════════════════════════════════════════

  function renderComparadorSecuencias(lote, grupo, simResult, abierto) {
    if (grupo !== 'verano' || !simResult || !simResult.secuencias || !simResult.secuencias.length) return '';
    var lId = esc(lote.id);
    var gEsc = esc(grupo || '');
    var top = simResult.secuencias[0];
    var topList = simResult.secuencias.slice(0, 6);

    // Encontrar menor inversión inicial hoy (excluyendo Barbecho y márgenes negativos)
    var menorInv = null;
    topList.forEach(function(s) {
      if (s.c1 === 'Barbecho' || s.margenAcum <= 0 || s.rotScore < 2.5) return;
      if (!menorInv || s.invHoy < menorInv.invHoy) menorInv = s;
    });
    // Encontrar mayor margen acumulado
    var mayorMarg = topList.slice().sort(function(a,b){ return b.margenAcum - a.margenAcum; })[0];

    var html = '<div class="sc-seq-card' + (abierto ? ' is-open' : '') + '">';
    html +=   '<button type="button" class="sc-seq-toggle" onclick="window.dlToggleSecuencias2C(\'' + lId + '\',\'' + gEsc + '\')">';
    html +=     '<div class="sc-seq-toggle-left">';
    html +=       '<span class="sc-seq-ico">🔀</span>';
    html +=       '<div>';
    html +=         '<div class="sc-seq-title">Comparador de Secuencias · 2 Campañas (' + esc(simResult.campActual) + ' → ' + esc(simResult.campProx) + ')</div>';
    html +=         '<div class="sc-seq-sub">Top hoy (' + esc(simResult.fase2) + '): <strong>' + top.c1Emoji + ' ' + esc(top.c1) + ' → ' + esc(top.puenteLbl) + ' → ' + top.c2Emoji + ' ' + esc(top.c2) + '</strong> · <span style="color:#6DBF82">+USD ' + top.margenAcum + '/ha acum.</span></div>';
    html +=       '</div>';
    html +=     '</div>';
    html +=     '<span class="sc-seq-chevron">' + (abierto ? 'Ocultar ▲' : 'Simular secuencias ▼') + '</span>';
    html +=   '</button>';

    if (abierto) {
      html += '<div class="sc-seq-body">';
      // Barra de controles del simulador de 2 campañas
      html +=   '<div class="sc-seq-controls">';
      // 1) Invierno puente
      html +=     '<div class="sc-seq-ctrl-grp">';
      html +=       '<span class="sc-seq-ctrl-lbl">Invierno ' + esc(String(simResult.fecha2).slice(0,4)) + '</span>';
      html +=       '<div class="sc-seq-pills">';
      [
        { k: 'barbecho', lbl: '🌿 Barbecho (−USD 55)' },
        { k: 'servicio', lbl: '🌱 Servicio (−USD 95)' },
        { k: 'Trigo',    lbl: '🌾 Trigo' },
        { k: 'Cebada',   lbl: '🌾 Cebada' }
      ].forEach(function(p) {
        html += '<button type="button" class="sc-seq-pill' + (simResult.puente === p.k ? ' active' : '') + '" onclick="window.dlSetSecuenciaOpt(\'inviernoPuente\',\'' + p.k + '\',\'' + lId + '\',\'' + gEsc + '\')">' + p.lbl + '</button>';
      });
      html +=       '</div>';
      html +=     '</div>';

      // 2) Escenario ENSO próxima campaña
      html +=     '<div class="sc-seq-ctrl-grp">';
      html +=       '<span class="sc-seq-ctrl-lbl">Clima ' + esc(simResult.campProx) + '</span>';
      html +=       '<div class="sc-seq-pills">';
      [
        { k: 'nino',   lbl: '🌧️ El Niño' },
        { k: 'neutro', lbl: '⚖️ Neutro' },
        { k: 'nina',   lbl: '☀️ La Niña' }
      ].forEach(function(e) {
        html += '<button type="button" class="sc-seq-pill' + (simResult.enso2 === e.k ? ' active' : '') + '" onclick="window.dlSetSecuenciaOpt(\'ensoFuturo\',\'' + e.k + '\',\'' + lId + '\',\'' + gEsc + '\')">' + e.lbl + '</button>';
      });
      html +=       '</div>';
      html +=     '</div>';

      // 3) Fecha tentativa próxima campaña
      html +=     '<div class="sc-seq-ctrl-grp">';
      html +=       '<span class="sc-seq-ctrl-lbl">Fecha siembra ' + esc(simResult.campProx) + '</span>';
      html +=       '<input type="date" class="sp-fecha-input sc-fprob-inp" value="' + esc(simResult.fecha2) + '" onchange="window.dlSetSecuenciaOpt(\'fechaFutura\',this.value,\'' + lId + '\',\'' + gEsc + '\')">';
      html +=     '</div>';
      html +=   '</div>';

      // Lista comparativa (Top 6 secuencias)
      html +=   '<div class="sc-seq-list">';
      topList.forEach(function(s, i) {
        var isTop = i === 0;
        var isLowCap = menorInv && menorInv.c1 === s.c1 && menorInv.c2 === s.c2 && !isTop;
        var isMaxM = mayorMarg && mayorMarg.c1 === s.c1 && mayorMarg.c2 === s.c2 && !isTop && !isLowCap;
        var rotTone = s.rotScore >= 4 ? 'ok' : s.rotScore >= 2.5 ? 'warn' : 'bad';
        var margCol = s.margenAcum >= 650 ? '#6DBF82' : s.margenAcum > 0 ? '#E5C169' : '#E06342';
        var puenteSign = s.puenteMargen >= 0 ? ('+' + s.puenteMargen) : String(s.puenteMargen);
        var pShort = s.puente === 'barbecho' ? 'Barbecho' : s.puente === 'servicio' ? 'Servicio' : s.puente;

        html += '<div class="sc-seq-row' + (isTop ? ' is-best' : '') + '">';
        html +=   '<div class="sc-seq-path-col">';
        html +=     '<div class="sc-seq-path">';
        html +=       '<span class="sc-seq-step">' + s.c1Emoji + ' <strong>' + esc(s.c1) + '</strong> <small>(' + esc(s.c1Mod) + ')</small></span>';
        html +=       '<span class="sc-seq-arr">→</span>';
        html +=       '<span class="sc-seq-bridge">' + esc(pShort) + '</span>';
        html +=       '<span class="sc-seq-arr">→</span>';
        html +=       '<span class="sc-seq-step">' + s.c2Emoji + ' <strong>' + esc(s.c2) + '</strong> <small>(' + esc(s.c2Mod) + ')</small></span>';
        if (isTop)    html += '<span class="sc-top-badge">★ Mejor equilibrio</span>';
        if (isLowCap) html += '<span class="sc-seq-tag-cap">💼 Menor capital hoy</span>';
        if (isMaxM)   html += '<span class="sc-seq-tag-m">💰 Mayor margen</span>';
        html +=     '</div>';
        html +=     '<div class="sc-seq-meta">';
        html +=       '<span class="sc-seq-rot sc-seq-rot-' + rotTone + '">🔄 Rotación ' + s.rotScore.toFixed(1) + '/5 · ' + esc(s.rotNota) + '</span>';
        if (s.c1Chich) html += '<span class="sc-sub-pill sc-pill-warn">🦟 Chicharrita ' + esc(simResult.campActual) + '</span>';
        html +=     '</div>';
        html +=   '</div>';

        html +=   '<div class="sc-seq-num">';
        html +=     '<div class="sc-seq-num-val" style="color:' + margCol + '">' + (s.margenAcum > 0 ? '+' : '') + 'USD ' + s.margenAcum + '</div>';
        html +=     '<div class="sc-seq-num-sub">' + (s.c1Margen >= 0 ? '+' : '') + s.c1Margen + ' ' + puenteSign + ' ' + (s.c2Margen >= 0 ? '+' : '') + s.c2Margen + ' /ha</div>';
        html +=   '</div>';

        html +=   '<div class="sc-seq-num">';
        html +=     '<div class="sc-seq-num-val" style="color:#EDE0C4">USD ' + s.invHoy + '</div>';
        html +=     '<div class="sc-seq-num-sub">inversión hoy (' + esc(simResult.campActual) + ')</div>';
        html +=   '</div>';

        html +=   '<div class="sc-seq-act">';
        html +=     '<button type="button" class="sc-btn-sel" onclick="window.dlAplicarSecuencia2C(\'' + esc(s.c1) + '\',\'' + esc(s.puente) + '\',\'' + esc(s.c2) + '\',\'' + esc(s.fecha2) + '\',\'' + esc(s.enso2) + '\',\'' + lId + '\',\'' + gEsc + '\')">Aplicar</button>';
        html +=   '</div>';
        html += '</div>';
      });
      html +=   '</div>';
      html +=   '<div class="sc-seq-foot">Margen acumulado neto de comercialización/flete y costo del puente invernal (barbecho químico USD 55/ha · cultivo de servicio USD 95/ha con crédito N +USD 35/ha para gramíneas).</div>';
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  // grupo: 'invierno' → Trigo/Cebada/Colza
  //        'verano'   → Soja/Maíz/Girasol/Sorgo
  //        ''         → todos
  window.dlRenderScoreCultivares = function (lote, grupo) {
    var d  = lote.data || {};
    var ck = d.calcKeys || {};

    var coord      = d.coord   || '';
    var planGrupo  = leerPlanGrupo(d, grupo);
    var psGrupoObj = (d.planificacionSiembra && grupo && d.planificacionSiembra[grupo]) || {};
    var proxPlan   = psGrupoObj.proximaCampana || {};
    var modoCampana = psGrupoObj.modoFecha || 'actual';
    var esProxCampana = modoCampana === 'campana';
    var campInfo   = _getCampaniasGrupo(grupo);
    var hoyIso     = new Date().toISOString().slice(0, 10);

    // Fecha probable de campaña actual
    var rawFechaPlan = planGrupo.fechaSiembraConf || planGrupo.fechaSiembraPlan || '';
    var fechaValidaGrupo = rawFechaPlan;
    if (fechaValidaGrupo && grupo) {
      var mF = parseInt(String(fechaValidaGrupo).split('-')[1], 10);
      if (grupo === 'verano' && mF >= 4 && mF <= 7) fechaValidaGrupo = '';
      if (grupo === 'invierno' && (mF >= 10 || mF <= 1)) fechaValidaGrupo = '';
    }
    var fechaActualStr = fechaValidaGrupo || hoyIso;

    // Puente invernal y fecha probable en Próxima Campaña
    var puenteInv = proxPlan.puenteInvierno || 'barbecho';
    var esPuenteFina = (grupo === 'verano') && (puenteInv === 'Trigo' || puenteInv === 'Cebada');
    var esPuenteServ = (grupo === 'verano') && (puenteInv === 'servicio');
    var fechaProxDefault = esPuenteFina ? campInfo.defaultFechaProx2a : campInfo.defaultFechaProx;
    var fechaStr = esProxCampana
      ? (proxPlan.fechaSiembraPlan || fechaProxDefault)
      : fechaActualStr;

    var cultivoAct = esProxCampana ? (proxPlan.cultivo || '') : (planGrupo.cultivo || '');

    // Heredar agua útil automáticamente (prioridad: telemetría viva > hydricAutomation > calcKeys manual)
    var hydLive = (lote && lote._hidricoLive && isFinite(Number(lote._hidricoLive.pct))) ? lote._hidricoLive : null;
    var hydAuto = d.hydricAutomation || null;
    var hydAutoPct = hydAuto
      ? (hydAuto.current_pct != null && isFinite(Number(hydAuto.current_pct))
          ? Math.round(Number(hydAuto.current_pct))
          : (hydAuto.pct != null && isFinite(Number(hydAuto.pct)) ? Math.round(Number(hydAuto.pct)) : null))
      : null;
    var aguaMm = parseFloat(ck['am_hidrico_agua_actual_mm']) || 0;
    var aguaCC = parseFloat(ck['am_hidrico_cap_max_mm'])     || 0;
    var pctAgua = -1;
    var aguaFuente = '';
    var tieneBhReciente = !!(ck['am_hidrico_calculado_at'] && aguaCC > 0 && aguaMm >= 0);
    if (tieneBhReciente) {
      pctAgua = Math.max(0, Math.min(100, Math.round(aguaMm / aguaCC * 100)));
      aguaFuente = 'Balance hídrico';
    } else if (hydLive) {
      pctAgua = Math.max(0, Math.min(100, Math.round(Number(hydLive.pct))));
      if (!aguaMm && hydLive.aguaUtilMm > 0) aguaMm = hydLive.aguaUtilMm;
      aguaFuente = 'Telemetría viva';
    } else if (hydAutoPct != null) {
      pctAgua = Math.max(0, Math.min(100, hydAutoPct));
      if (!aguaMm && hydAuto.current_useful_mm > 0) aguaMm = Number(hydAuto.current_useful_mm);
      aguaFuente = 'Balance diario';
    } else if (aguaCC > 0 && aguaMm > 0) {
      pctAgua = Math.min(100, Math.round(aguaMm / aguaCC * 100));
      aguaFuente = 'Balance hídrico';
    }

    // Días hasta fecha probable
    var diasHastaSiembra = 0;
    if (fechaStr) {
      var dtF = new Date(fechaStr + 'T12:00:00');
      var dtH = new Date(hoyIso + 'T12:00:00');
      if (!isNaN(dtF) && !isNaN(dtH)) diasHastaSiembra = Math.round((dtF - dtH) / 86400000);
    }

    // Heredar ENSO automáticamente y aplicar escenario simulado si el usuario eligió uno
    var ensoOut = typeof window.amEnsoGetOutlookCampania === 'function'
      ? window.amEnsoGetOutlookCampania(cultivoAct || (grupo === 'invierno' ? 'Trigo' : 'Soja'), fechaStr)
      : null;
    var faseAuto = (ensoOut && ensoOut.label) || ck['am_enso_fase'] || d['hub-enso-fase'] || '';
    var ensoEscenario = esProxCampana
      ? (proxPlan.ensoEscenario || 'auto')
      : (psGrupoObj.ensoEscenario || 'auto');
    var esEnsoSimulado = ensoEscenario !== 'auto';
    var fueraHorizonteNoaa = diasHastaSiembra > 240;
    // En Próxima campaña fuera del horizonte NOAA (>8 meses) con Auto, usar Neutro base
    // en lugar de arrastrar la fase ENSO de la campaña actual (consistente con Comparador 2C)
    var faseEfectivaAuto = (esProxCampana && fueraHorizonteNoaa) ? 'neutro' : faseAuto;
    var fase = _resolverFaseSim(ensoEscenario, faseEfectivaAuto);

    // Antecesor y lógica fina/post-fina (sin encadenar el Trigo de 2026 a la 1ª época 2027/28)
    var antecesor = d.antecesor || '';
    if (!antecesor && Array.isArray(d.rotacion) && d.rotacion.length && d.rotacion[0]) {
      var r0 = String(d.rotacion[0]);
      if (r0 !== 'Barbecho' && r0 !== cultivoAct) antecesor = r0;
    }

    var coordParts = coord ? String(coord).split(',') : [];
    var lat  = coordParts[0] ? coordParts[0].trim() : null;
    var lon  = coordParts[1] ? coordParts[1].trim() : null;
    var zona = detectarZona(lat, lon);

    var listaCultivos = grupo === 'invierno' ? CULTIVOS_INVIERNO
                      : grupo === 'verano'   ? CULTIVOS_VERANO
                      : CULTIVOS_INVIERNO.concat(CULTIVOS_VERANO);

    var grupoLabel = grupo === 'invierno' ? 'Trigo · Cebada · Colza'
                   : grupo === 'verano'   ? 'Soja · Maíz · Girasol · Sorgo'
                   : 'Todos los cultivos';

    var tieneFinaActual = false;
    var cultivoFinaActual = '';
    if (grupo === 'verano' && d.planificacionSiembra && d.planificacionSiembra.invierno) {
      var planFina = d.planificacionSiembra.invierno;
      if (planFina.cultivo && planFina.cultivo.trim().toLowerCase() !== 'ninguno') {
        tieneFinaActual = true;
        cultivoFinaActual = planFina.cultivo;
      }
    }

    // Si en campaña actual puso manualmente una fecha de 1ª época del año siguiente (>180 d y mes ago–nov), no forzar la fina vieja
    var mesFecha = fechaStr ? parseInt(String(fechaStr).split('-')[1], 10) : 0;
    var fechaSaltoProx1a = !esProxCampana && grupo === 'verano' && diasHastaSiembra > 180 && mesFecha >= 8 && mesFecha <= 11;
    var tieneFina = esProxCampana ? esPuenteFina : (fechaSaltoProx1a ? false : tieneFinaActual);
    var cultivoFina = esProxCampana ? (esPuenteFina ? puenteInv : '') : (tieneFina ? cultivoFinaActual : '');

    var antecesorElegido;
    if (esProxCampana) {
      if (esPuenteFina) antecesorElegido = puenteInv;
      else if (esPuenteServ) antecesorElegido = 'Servicio';
      else antecesorElegido = proxPlan.antecesor || planGrupo.cultivo || antecesor || 'no_se';
    } else {
      antecesorElegido = tieneFina ? cultivoFina : antecesor;
    }

    var esPostFina = esProxCampana
      ? esPuenteFina
      : (tieneFina || (grupo === 'verano' && !fechaSaltoProx1a && /^(trigo|cebada|colza)$/i.test(String(antecesorElegido || '').trim())));
    var esServicio = esProxCampana
      ? esPuenteServ
      : (String(antecesorElegido || '').trim() === 'Servicio');

    var esFutura = esProxCampana || diasHastaSiembra > 45;
    var precipHistLote = parseFloat((typeof localStorage !== 'undefined' && localStorage.getItem('am_fen_precip_nasa')) || '0') || 0;

    var params = {
      zona: zona,
      fechaStr: fechaStr,
      pctAgua: pctAgua,
      aguaMm: aguaMm,
      capMax: aguaCC || 175,
      fase: fase,
      antecesor: antecesorElegido,
      esFutura: esFutura,
      esPostFina: esPostFina,
      esServicio: esServicio,
      precipHist: precipHistLote,
      aguaFuente: aguaFuente
    };

    var faseLabel = !fase ? ''
                  : /niño|nino/i.test(fase) ? 'El Niño'
                  : /niña|nina/i.test(fase) ? 'La Niña'
                  : 'Neutro';

    // Evaluar SIEMPRE contra la fechaStr real (incluso en Próxima campaña!)
    var scored = listaCultivos.map(function (c) {
      return Object.assign({}, c, { score: calcularScore(c.key, params, esPostFina, 'actual') });
    });
    scored.sort(function (a, b) {
      var aCer = a.score.modInfo && a.score.modInfo.cerrada ? 1 : 0;
      var bCer = b.score.modInfo && b.score.modInfo.cerrada ? 1 : 0;
      if (aCer !== bCer) return aCer - bCer;
      if (b.score.total !== a.score.total) return b.score.total - a.score.total;
      return ((b.score.eco && b.score.eco.margen) || 0) - ((a.score.eco && a.score.eco.margen) || 0);
    });

    var _fobFuente = scored[0] && scored[0].score && scored[0].score.eco ? scored[0].score.eco.fuentePrecio : 'Referencia';

    // ── HTML ───────────────────────────────────────────
    var html = '<div class="sc-widget sc-widget-v2' + (esProxCampana ? ' sc-is-prox' : '') + '">';

    // Header con chips de telemetría usada automáticamente
    html += '<div class="sc-header sc-header-v2">';
    html +=   '<div class="sc-titulo">🏆 Score de cultivos <span class="sc-subtitulo">' + grupoLabel + (esProxCampana ? ' · ' + esc(campInfo.proxLbl) : '') + '</span></div>';
    html +=   '<div class="sc-meta">';
    if (pctAgua >= 0) html += '<span class="sc-chip sc-chip-ok" title="' + esc(aguaFuente) + '">💧 ' + (esProxCampana ? 'Recarga est.' : (pctAgua + '% perfil')) + '</span>';
    if (faseLabel)    html += '<span class="sc-chip' + (esEnsoSimulado ? ' sc-chip-sim' : '') + '">🌊 ' + esc(faseLabel) + (esEnsoSimulado ? ' (sim.)' : (esProxCampana && fueraHorizonteNoaa ? ' (base)' : '')) + '</span>';
    html += '<span class="sc-chip">💵 ' + esc(_fobFuente === 'MAGyP FOB' ? 'FOB MAGyP' : 'Precios ref.') + ' · campo propio</span>';
    html +=   '</div>';
    html += '</div>';

    // Barra interactiva de Horizonte (Campaña actual vs Próxima campaña) + Fecha probable SIEMPRE editable
    var addDaysIso = function(n) {
      var dt = new Date(); dt.setDate(dt.getDate() + n);
      return dt.toISOString().slice(0, 10);
    };
    var lIdBar = esc(lote.id);
    var gBar = esc(grupo || '');
    var iso3 = addDaysIso(3), iso15 = addDaysIso(15), iso30 = addDaysIso(30);
    var proxBadge = proxPlan.cultivo ? (' · ' + (EMOJI_MAP[proxPlan.cultivo] || '') + ' ' + esc(proxPlan.cultivo)) : '';

    html += '<div class="sc-fecha-bar">';
    html +=   '<div class="sc-modo-tabs">';
    html +=     '<button type="button" class="sc-modo-btn' + (!esProxCampana ? ' active' : '') + '" onclick="window.dlSetModoFecha(\'actual\',\'' + lIdBar + '\',\'' + gBar + '\')">📅 Campaña ' + esc(campInfo.actualLbl) + '</button>';
    html +=     '<button type="button" class="sc-modo-btn' + (esProxCampana ? ' active' : '') + '" onclick="window.dlSetModoFecha(\'campana\',\'' + lIdBar + '\',\'' + gBar + '\')">🗓️ Próxima ' + esc(campInfo.proxLbl) + proxBadge + '</button>';
    html +=   '</div>';

    html +=   '<div class="sc-fecha-picker-wrap">';
    html +=     '<label class="sc-fecha-lbl" for="sc-fprob-' + lIdBar + '">Fecha probable:</label>';
    html +=     '<input type="date" id="sc-fprob-' + lIdBar + '" class="sp-fecha-input sc-fprob-inp" value="' + esc(fechaStr) + '" onchange="window.dlSetFechaProbable(this.value,\'' + lIdBar + '\',\'' + gBar + '\')">';
    if (!esProxCampana) {
      html +=   '<button type="button" class="sc-fquick' + (fechaStr === hoyIso || fechaStr === iso3 ? ' active' : '') + '" onclick="window.dlSetFechaProbable(\'' + iso3 + '\',\'' + lIdBar + '\',\'' + gBar + '\')">Esta semana</button>';
      html +=   '<button type="button" class="sc-fquick' + (fechaStr === iso15 ? ' active' : '') + '" onclick="window.dlSetFechaProbable(\'' + iso15 + '\',\'' + lIdBar + '\',\'' + gBar + '\')">+15 días</button>';
      html +=   '<button type="button" class="sc-fquick' + (fechaStr === iso30 ? ' active' : '') + '" onclick="window.dlSetFechaProbable(\'' + iso30 + '\',\'' + lIdBar + '\',\'' + gBar + '\')">+30 días</button>';
    } else {
      var qList = esPuenteFina ? campInfo.quickProx2a : campInfo.quickProx1a;
      qList.forEach(function(q) {
        html += '<button type="button" class="sc-fquick' + (fechaStr === q.iso ? ' active' : '') + '" onclick="window.dlSetFechaProbable(\'' + q.iso + '\',\'' + lIdBar + '\',\'' + gBar + '\')">' + esc(q.lbl) + '</button>';
      });
    }
    html +=   '</div>';
    html += '</div>';

    // Barra de contexto de Próxima Campaña (Puente Invernal + Simulador Clima ENSO) o ENSO futuro si saltó >150d
    if (esProxCampana || diasHastaSiembra > 150) {
      html += '<div class="sc-prox-bar">';
      if (esProxCampana && grupo === 'verano') {
        html += '<div class="sc-prox-grp">';
        html +=   '<span class="sc-prox-lbl">Invierno ' + esc(String(campInfo.proxYear)) + ':</span>';
        [
          { k: 'barbecho', lbl: '🌿 Barbecho largo (1ª)' },
          { k: 'servicio', lbl: '🌱 Servicio (1ª)' },
          { k: 'Trigo',    lbl: '🌾 Trigo (→ 2ª)' },
          { k: 'Cebada',   lbl: '🌾 Cebada (→ 2ª)' }
        ].forEach(function(p) {
          html += '<button type="button" class="sc-prox-pill' + (puenteInv === p.k ? ' active' : '') + '" onclick="window.dlSetPuenteInvierno(\'' + p.k + '\',\'' + lIdBar + '\',\'' + gBar + '\')">' + p.lbl + '</button>';
        });
        html += '</div>';
      }
      html += '<div class="sc-prox-grp">';
      html +=   '<span class="sc-prox-lbl">Clima ' + esc(esProxCampana ? campInfo.proxLbl : 'proyectado') + ':</span>';
      [
        { k: 'auto',   lbl: '🌊 Auto NOAA' },
        { k: 'nino',   lbl: '🌧️ El Niño' },
        { k: 'neutro', lbl: '⚖️ Neutro' },
        { k: 'nina',   lbl: '☀️ La Niña' }
      ].forEach(function(e) {
        html += '<button type="button" class="sc-prox-pill' + (ensoEscenario === e.k ? ' active' : '') + '" onclick="window.dlSetEnsoSim(\'' + e.k + '\',\'' + lIdBar + '\',\'' + gBar + '\')">' + e.lbl + '</button>';
      });
      if (fueraHorizonteNoaa && ensoEscenario === 'auto') {
        html += '<span class="sc-prox-hint">Sin pronóstico NOAA (&gt;8 meses) · usando Neutro base — simulá El Niño o La Niña</span>';
      }
      html += '</div>';
      html += '</div>';
    }

    if (esProxCampana) {
      var planActTxt = planGrupo.cultivo ? (esc(planGrupo.cultivo) + ' (' + esc(campInfo.actualLbl) + ')') : 'sin cultivo elegido';
      html += '<div class="sc-prox-banner">';
      html +=   '<span>🗓️ Planificando <strong>' + esc(campInfo.proxLbl) + '</strong> sin modificar tu campaña activa (<strong>' + planActTxt + '</strong>).</span>';
      if (proxPlan.cultivo) {
        html += '<span class="sc-prox-saved">✓ Guardado ' + esc(campInfo.proxLbl) + ': <strong>' + esc(proxPlan.cultivo) + '</strong> (' + fechaStr.split('-').reverse().join('/') + ')</span>';
      }
      html += '</div>';
    }

    // Selector antecesor / Indicador antecesor fijo
    if (tieneFina) {
      html += '<div class="sc-antecesor" style="background:rgba(79,195,247,.06);border:1px solid rgba(79,195,247,.18);border-radius:8px;padding:.6rem .9rem;margin:.55rem 1rem">';
      html +=   '<span class="sc-ant-label" style="margin-bottom:0;color:#4fc3f7;display:block">🌱 Antecesor fijado por ' + (esProxCampana ? ('fina ' + esc(String(campInfo.proxYear)) + ': ') : 'fina activa: ') + '<strong>' + esc(cultivoFina) + '</strong></span>';
      html +=   '<div style="font-size:.72rem;color:rgba(237,224,196,.65);margin-top:.2rem">Planificando cultivos de 2ª época (post-cosecha) para la campaña gruesa' + (esProxCampana ? ' ' + esc(campInfo.proxLbl) : '') + '.</div>';
      html += '</div>';
    } else {
      var fnAnt = esProxCampana ? 'window.dlSetAntecesorProx' : 'window.dlSetAntecesor';
      html += '<div class="sc-antecesor">';
      html +=   '<span class="sc-ant-label">' + (esProxCampana ? ('Cultivo previo (' + esc(campInfo.actualLbl) + ')') : 'Cultivo antecesor') + '</span>';
      html +=   '<div class="sc-ant-opciones">';
      ANTECESORES.forEach(function (a) {
        var isActivo = antecesorElegido ? (antecesorElegido === a.key) : (a.key === 'no_se');
        html += '<button class="sc-ant-btn' + (isActivo ? ' sc-ant-btn-activo' : '') + '"';
        html +=   ' onclick="' + fnAnt + '(\'' + a.key + '\',\'' + esc(lote.id) + '\',\'' + gBar + '\')">';
        html +=   a.label + '</button>';
      });
      html +=   '</div>';
      html += '</div>';
    }

    // Banner sutil SOLO si realmente falta agua (lote sin coordenadas ni telemetría)
    var sinAgua = pctAgua < 0 && !coord;
    if (sinAgua) {
      html += '<div class="sc-pendiente">';
      html +=   '<button class="sc-pendiente-btn" onclick="window.dlAbrirModulo(\'hidrico\',\'' + esc(lote.id) + '\')">';
      html +=     '💧 Completar Balance Hídrico para afinar criterio agua';
      html +=     '<span class="sc-pendiente-pts">+15 pts</span>';
      html +=   '</button>';
      html += '</div>';
    }

    // Tabla — columnas limpias con aire entre Margen y Acción
    html += '<div class="sc-tabla">';
    html += '<div class="sc-tabla-head sc-grid-v2">';
    html +=   '<span>Cultivo y factores</span>';
    html +=   '<span class="sc-col-score">Score</span>';
    html +=   '<span class="sc-col-rend">Rinde est.</span>';
    html +=   '<span class="sc-col-margen">Margen neto</span>';
    html +=   '<span class="sc-col-accion">' + (esProxCampana ? esc(campInfo.proxLbl) : 'Plan') + '</span>';
    html += '</div>';

    scored.forEach(function (c, idx) {
      var s = c.score;
      var esActivo = c.key === cultivoAct;
      var color = s.total >= 80 ? '#6DBF82'
                : s.total >= 65 ? '#E5C169'
                : s.total >= 45 ? '#E8A040'
                : '#E06342';
      var margenColor = s.eco && s.eco.margen >= 350 ? '#6DBF82'
                      : s.eco && s.eco.margen > 0    ? '#E5C169'
                      : '#E06342';
      var infoId = 'sci-' + c.key + '_' + esc(lote.id);

      var mi = s.modInfo || {};
      var ventanaIdeal = obtenerVentanaIdeal(c.key, zona, esPostFina);
      var ventMostrar = mi.ventanaTexto || ventanaIdeal;
      var modVentTag = '';
      var modVentCol = '#8DD8A0';
      if (mi.clase === 'segunda') {
        modVentTag = '2ª época';
        modVentCol = '#4fc3f7';
      } else if (mi.clase === 'tardia' || mi.clase === 'muy-tardia') {
        modVentTag = mi.modalidad || 'Tardía';
        modVentCol = '#E8B84B';
      } else if (mi.clase === 'temprana') {
        modVentTag = 'Temprana';
        modVentCol = '#9CD6FA';
      } else if (mi.clase === 'pre-apertura') {
        modVentTag = 'Apertura óptima';
        modVentCol = '#E8B84B';
      } else if (mi.clase === 'cerrada') {
        modVentTag = 'Próxima ventana';
        modVentCol = '#F07152';
      } else {
        modVentTag = esPostFina ? '2ª época' : '1ª época';
        modVentCol = esPostFina ? '#4fc3f7' : '#8DD8A0';
      }
      var etiquetaVentana = ventMostrar ? '📅 ' + (mi.clase === 'cerrada' ? 'Próx. ventana: ' : 'Ideal: ') + ventMostrar : '';
      var ensoTag = s.enso.pts >= 9 ? '🌊 ENSO +' : s.enso.pts <= 3 ? '🌊 ENSO −' : '🌊 ENSO =';
      var rotTag  = s.rot.pts >= 9 ? '🔄 Rot. ✓' : s.rot.pts <= 4 ? '🔄 Monocultivo' : '';
      var aguaTag = pctAgua >= 0 ? ('💧 ' + s.hidro.pts + '/15') : '';
      var esCerrada = !!mi.cerrada;

      html += '<div class="sc-row-wrap' + (esCerrada ? ' sc-row-cerrada' : '') + '">';
      html += '<div class="sc-row sc-grid-v2' + (esActivo ? ' sc-row-activa' : '') + (idx === 0 && !esCerrada ? ' sc-row-top' : '') + '" onclick="window.dlToggleScoreInfo(\'' + infoId + '\')" title="Clic para ver desglose agronómico y económico">';

      // Cultivo + modalidad real (1ª / 2ª / Tardío / Cerrada) + micro-pills
      html += '<div class="sc-cultivo-v2">';
      html +=   '<div class="sc-cultivo-line">';
      html +=     '<span class="sc-emoji">' + c.emoji + '</span>';
      html +=     '<span class="sc-nombre">' + c.label + '</span>';
      if (mi.badge) html += '<span class="sc-mod-badge sc-mod-' + esc(mi.clase || 'primera') + '">' + esc(mi.badge) + '</span>';
      if (esActivo) html += '<span class="sc-activo-badge">' + (esProxCampana ? ('Plan ' + esc(campInfo.proxLbl)) : 'Elegido') + '</span>';
      if (idx === 0 && !esActivo && !esCerrada) html += '<span class="sc-top-badge">★ Mejor opción</span>';
      html +=     '<span class="sc-detail-cue">▾ detalle</span>';
      html +=   '</div>';
      html +=   '<div class="sc-sub-pills">';
      if (etiquetaVentana) {
        html += '<span class="sc-sub-pill">' + esc(etiquetaVentana) + ' <strong style="color:' + modVentCol + '">(' + esc(modVentTag) + ')</strong></span>';
      }
      if (!esCerrada && mi.diasRestantes != null && mi.diasRestantes > 0) {
        html += '<span class="sc-sub-pill sc-pill-dias">⏳ ' + mi.diasRestantes + ' d de ventana</span>';
      }
      if (mi.perdidaDiaKg > 0) {
        html += '<span class="sc-sub-pill">📉 −' + mi.perdidaDiaKg + ' kg/ha·día atraso</span>';
      }
      if (mi.alertaChicharrita) {
        html += '<span class="sc-sub-pill sc-pill-warn">🦟 Vigilar chicharrita</span>';
      }
      if (aguaTag) html += '<span class="sc-sub-pill">' + aguaTag + '</span>';
      if (faseLabel) html += '<span class="sc-sub-pill">' + ensoTag + '</span>';
      if (rotTag)  html += '<span class="sc-sub-pill">' + rotTag + '</span>';
      html +=   '</div>';
      html += '</div>';

      // Score
      html += '<div class="sc-col-score">';
      html +=   '<span class="sc-total" style="color:' + color + '">' + s.total + '<small>/100</small></span>';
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

      // Margen bruto neto de comercialización y flete
      html += '<div class="sc-col-margen">';
      if (s.eco) {
        html += '<span class="sc-eco-val" style="color:' + margenColor + '">' + (s.eco.margen > 0 ? '+' : '') + 'USD ' + s.eco.margen + '</span>';
        html += '<span class="sc-eco-unit">/ha · PE ' + s.eco.peTha.toFixed(1) + ' t</span>';
      } else {
        html += '<span class="sc-eco-nd">—</span>';
      }
      html += '</div>';

      // Acción (aislada si es Próxima campaña)
      var fnSel = esProxCampana ? 'window.dlSeleccionarCultivoProx' : 'window.dlSeleccionarCultivo';
      html += '<div class="sc-col-accion" onclick="event.stopPropagation()">';
      if (esActivo) {
        html += '<span class="sc-sel-pill">✓ ' + (esProxCampana ? 'Guardado' : 'En plan') + '</span>';
      } else {
        html += '<button type="button" class="sc-btn-sel" onclick="' + fnSel + '(\'' + c.key + '\',\'' + esc(lote.id) + '\',\'' + esc(grupo || '') + '\')">' + (esProxCampana ? 'Guardar' : 'Usar') + '</button>';
      }
      html += '</div>';

      html += '</div>'; // .sc-row

      // Panel expandible — desglose completo
      html += '<div class="sc-info-panel" id="' + infoId + '" style="display:none">';
      html +=   '<div class="sc-info-grid">';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">📅 Modalidad (' + esc(mi.modalidad || '1ª época') + ') · ' + (mi.ptsFecha || 0) + ' / 20 pts</span><span class="sc-info-v">' + esc(mi.notaAgro || '') + (fechaStr ? ' · Fecha probable: ' + fechaStr.split('-').reverse().join('/') : '') + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">💧 Agua · ' + s.hidro.pts + ' / 15 pts</span><span class="sc-info-v">' + esc(s.hidro.label) + (pctAgua >= 0 && !esProxCampana ? ' (' + pctAgua + '% perfil)' : '') + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">🌊 ENSO · ' + s.enso.pts + ' / 10 pts</span><span class="sc-info-v">' + esc(s.enso.label) + (esEnsoSimulado ? ' (escenario simulado)' : '') + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">📍 Zona · ' + s.zona.pts + ' / 15 pts</span><span class="sc-info-v">' + esc(s.zona.label) + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">🔄 Rotación · ' + s.rot.pts + ' / 10 pts</span><span class="sc-info-v">' + esc(s.rot.label) + '</span></div>';
      html +=     '<div class="sc-info-kv"><span class="sc-info-k">💰 Rentabilidad · ' + s.ecoScore.pts + ' / 30 pts</span><span class="sc-info-v">' + esc(s.ecoScore.label) + '</span></div>';
      if (s.eco) {
        html += '<div class="sc-info-kv"><span class="sc-info-k">🧾 Ecuación económica</span><span class="sc-info-v">Disp. USD ' + s.eco.precio + '/t − Com./flete USD ' + s.eco.gastoCom + '/t = <strong>USD ' + s.eco.precioNeto + '/t en chacra</strong> · Costo directo USD ' + s.eco.costoBase + '/ha</span></div>';
        html += '<div class="sc-info-kv"><span class="sc-info-k">⚖️ Punto de equilibrio</span><span class="sc-info-v"><strong>' + s.eco.peTha.toFixed(2) + ' t/ha</strong> (' + s.eco.relacion + ' qq/ha para cubrir costos directos)</span></div>';
      }
      html +=   '</div>';
      html += '</div>';

      html += '</div>'; // .sc-row-wrap
    });

    html += '</div>'; // .sc-tabla

    // ── Rendimiento objetivo en 1 sola línea compacta ─────
    if (cultivoAct) {
      var scoredActivo = scored.find(function(c) { return c.key === cultivoAct; });
      var econActivo   = ECON[cultivoAct];
      var rendRec = scoredActivo && scoredActivo.score && scoredActivo.score.eco
        ? scoredActivo.score.eco.rendEstim : null;
      var rendMax = econActivo ? econActivo.rendOpt : null;
      var rendActual = esProxCampana ? proxPlan.rendimientoObjetivo : planGrupo.rendimientoObjetivo;
      var cultivoLbl = listaCultivos.find(function(c) { return c.key === cultivoAct; });
      var cultivoNom = cultivoLbl ? cultivoLbl.label : cultivoAct;
      var lId = esc(lote.id);
      var gEsc = esc(grupo || '');
      var fnRend = esProxCampana ? 'window.dlSetRendimientoProx' : 'window.dlSetRendimientoObjetivo';

      // Rendimiento alcanzable hídrico: 1) real desde Balance Hídrico si coincide el cultivo (en campaña actual), 2) estimado con motor FAO-56
      var _normC = function(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); };
      var rendHidrico = null;
      var hidFuenteLbl = '';
      var bhCultGuard = ck['am_hidrico_cultivo'] || '';
      var bhRendGuard = parseFloat(ck['am_hidrico_rend_alcanzable']);
      if (!esProxCampana && !esEnsoSimulado && Number.isFinite(bhRendGuard) && bhRendGuard >= 0.5 && (!bhCultGuard || _normC(bhCultGuard) === _normC(cultivoNom))) {
        rendHidrico = Math.round(bhRendGuard * 10) / 10;
        hidFuenteLbl = 'Balance Hídrico del lote';
      } else if (typeof window.bhNormalizarCultivo === 'function') {
        var cHid = window.bhNormalizarCultivo(cultivoNom).cfg;
        var baseRendH = rendActual || rendRec || rendMax || 4.0;
        var precipBaseH = parseFloat((typeof localStorage !== 'undefined' && localStorage.getItem('am_fen_precip_nasa')) || '550') || 550;
        var ensoMultH = /niño|nino/i.test(fase) ? 1.18 : /niña|nina/i.test(fase) ? 0.82 : 1.0;
        var aguaIniH = esProxCampana
          ? Math.round((aguaCC || 175) * (esPostFina ? 0.42 : esServicio ? 0.52 : 0.65))
          : (aguaMm > 0 ? aguaMm : (pctAgua >= 0 ? Math.round((aguaCC || 180) * pctAgua / 100) : 110));
        var aguaTotH = aguaIniH + precipBaseH * ensoMultH * 0.77;
        var etcH = Math.max(cHid.etcMin, Math.min(cHid.etcMax, cHid.mmPorTon * baseRendH));
        var etaH = Math.min(aguaTotH, etcH);
        var rEstH = Math.max(0.5, baseRendH * (1 - cHid.ky * Math.max(0, 1 - etaH / etcH)));
        rendHidrico = Math.round(rEstH * 10) / 10;
        hidFuenteLbl = esProxCampana ? ('Proyección hídrica ' + campInfo.proxLbl + ' (' + (faseLabel || 'Neutro') + ')') : 'Proyección hídrica estimada';
      }

      var superaTechoHid = !!(rendActual && rendHidrico && rendActual > rendHidrico * 1.05);

      html += '<div class="sc-rend-obj sc-rend-inline">';
      html +=   '<div class="sc-rend-bar">';
      html +=     '<div class="sc-rend-titulo-inline">🎯 Objetivo <strong>' + esc(cultivoNom) + '</strong>' + (esProxCampana ? ' <small style="opacity:.6">(' + esc(campInfo.proxLbl) + ')</small>' : '') + (rendActual ? ' <span class="sc-rend-badge-ok">' + rendActual + ' t/ha</span>' : '') + '</div>';
      html +=     '<div class="sc-rend-controls">';
      if (rendHidrico != null) {
        html += '<button type="button" class="sc-rend-chip sc-rend-chip-hid" title="' + esc(hidFuenteLbl) + ' · clic para fijar como objetivo" onclick="' + fnRend + '(' + rendHidrico.toFixed(1) + ',\'' + lId + '\',\'' + gEsc + '\')">💧 Hídrico ' + rendHidrico.toFixed(1) + ' t/ha</button>';
      }
      if (rendRec != null) {
        html += '<button type="button" class="sc-rend-chip sc-rend-chip-rec" title="Referencia promedio zonal ajustada por ENSO y fecha" onclick="' + fnRend + '(' + rendRec.toFixed(1) + ',\'' + lId + '\',\'' + gEsc + '\')">📍 Ref. zona ' + rendRec.toFixed(1) + ' t/ha</button>';
      }
      if (rendMax != null) {
        html += '<button type="button" class="sc-rend-chip sc-rend-chip-max" title="Potencial máximo zonal del cultivo" onclick="' + fnRend + '(' + rendMax.toFixed(1) + ',\'' + lId + '\',\'' + gEsc + '\')">📈 Techo ' + rendMax.toFixed(1) + ' t/ha</button>';
      }
      html +=       '<div class="sc-rend-custom">';
      html +=         '<input type="number" id="sc-rend-input-' + lId + '" class="sc-rend-input" min="0.5" max="20" step="0.1" placeholder="Ej: ' + (rendHidrico ? rendHidrico.toFixed(1) : (rendRec ? rendRec.toFixed(1) : '4.0')) + '" value="' + (rendActual ? String(rendActual) : '') + '">';
      html +=         '<button type="button" class="sc-rend-confirm" onclick="' + fnRend + '(+document.getElementById(\'sc-rend-input-' + lId + '\').value,\'' + lId + '\',\'' + gEsc + '\')">Aplicar</button>';
      html +=       '</div>';
      html +=     '</div>';
      html +=   '</div>';
      html +=   '<div class="sc-rend-hint sc-rend-hint-flex">';
      html +=     superaTechoHid
        ? '<span class="sc-rend-warn">⚠️ Tu objetivo (' + rendActual + ' t/ha) supera el alcanzable hídrico (' + rendHidrico.toFixed(1) + ' t/ha).</span>'
        : '<span>' + (esProxCampana ? ('Objetivo guardado en el borrador de ' + esc(campInfo.proxLbl) + '.') : (rendActual ? 'Sincronizado en Nutrición, Balance Hídrico y Economía.' : 'Elegí un objetivo para sincronizar Nutrición, Balance Hídrico y Economía.')) + '</span>';
      html +=     '<button type="button" class="sc-rend-bh-link" onclick="window.dlAbrirModulo(\'hidrico\',\'' + lId + '\')">💧 ' + (superaTechoHid ? 'Ajustar en Balance Hídrico →' : 'Ver Balance Hídrico →') + '</button>';
      html +=   '</div>';
      html += '</div>';
    }

    // ── Comparador de Secuencias 2 Campañas (Gruesa) ──────
    if (grupo === 'verano') {
      var seqCfg = psGrupoObj.secuenciaSim || {};
      var puenteSeq = seqCfg.inviernoPuente || proxPlan.puenteInvierno || 'barbecho';
      var ensoSeq = seqCfg.ensoFuturo || (proxPlan.ensoEscenario && proxPlan.ensoEscenario !== 'auto' ? proxPlan.ensoEscenario : (/niño|nino/i.test(faseAuto) ? 'neutro' : 'neutro'));
      var esPFSeq = puenteSeq === 'Trigo' || puenteSeq === 'Cebada';
      var fecha2Seq = seqCfg.fechaFutura || proxPlan.fechaSiembraPlan || (esPFSeq ? campInfo.defaultFechaProx2a : campInfo.defaultFechaProx);
      var simRes = simularSecuencias2Campanas({
        zona: zona,
        fecha1: fechaActualStr,
        antecesor1: tieneFinaActual ? cultivoFinaActual : antecesor,
        esPostFina1: tieneFinaActual || /^(trigo|cebada|colza)$/i.test(String(antecesor || '').trim()),
        esFutura1: false,
        fase1: faseAuto || 'Neutro',
        pctAgua: pctAgua,
        aguaMm: aguaMm,
        capMax: aguaCC || 175,
        precipHist: precipHistLote,
        aguaFuente: aguaFuente,
        inviernoPuente: puenteSeq,
        enso2: ensoSeq,
        fecha2: fecha2Seq
      });
      html += renderComparadorSecuencias(lote, grupo, simRes, !!seqCfg.abierto);
    }

    html += '<div class="sc-nota">Score 0–100: Rentabilidad neta de flete/comercialización en campo propio (30) · Ventana óptima (20) · Agua útil (15) · Zona (15) · ENSO (10) · Rotación (10). Hacé clic en cualquier fila para ver el desglose.</div>';

    // CTA inteligente de cultivares (muestra cultivar elegido si existe)
    var cvElegido = (d.planificacionSiembra && d.planificacionSiembra[grupo] && d.planificacionSiembra[grupo].cultivarElegido) || null;
    var cvTexto = cvElegido && cvElegido.nombre
      ? ('✅ Cultivar asignado: <strong>' + esc(cvElegido.nombre) + '</strong>' + (cvElegido.empresa ? ' (' + esc(cvElegido.empresa) + ')' : '') + (cvElegido.gm ? ' · ' + esc(cvElegido.gm) : '') + ' — Cambiar en RECSO/INTA')
      : ('🌾 Elegir cultivar' + (cultivoAct ? ' de ' + esc(cultivoAct) : '') + ' en ranking RECSO/INTA');
    html += '<div class="sc-cta">';
    html +=   '<button type="button" class="sc-btn-cultivares' + (cvElegido ? ' has-cultivar' : '') + '" onclick="window.dlAbrirModulo(\'cultivares\',\'' + esc(lote.id) + '\')">';
    html +=     '<span>' + cvTexto + '</span><span>→</span>';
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

  function _ensureProxPlan(lote, g) {
    lote.data = lote.data || {};
    lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
    lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
    lote.data.planificacionSiembra[g].proximaCampana = lote.data.planificacionSiembra[g].proximaCampana || {};
    return lote.data.planificacionSiembra[g].proximaCampana;
  }

  window.dlSetFechaProbable = function (fechaIso, loteId, grupo) {
    if (!fechaIso) return;
    var g = grupo || grupoActualFallback();
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    if (g) {
      lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
      lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
      if (lote.data.planificacionSiembra[g].modoFecha === 'campana') {
        var pp = _ensureProxPlan(lote, g);
        pp.fechaSiembraPlan = fechaIso;
      } else {
        lote.data.planificacionSiembra[g].fechaSiembraPlan = fechaIso;
        lote.data.planificacionSiembra[g].fechaSiembraConf = '';
        lote.data.planificacionSiembra[g].modoFecha = 'actual';
      }
    } else {
      lote.data.fechaSiembraPlan = fechaIso;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlSetModoFecha = function (modo, loteId, grupo) {
    var g = grupo || grupoActualFallback();
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    if (g) {
      lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
      lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
      lote.data.planificacionSiembra[g].modoFecha = modo === 'campana' ? 'campana' : 'actual';
      if (modo === 'campana') {
        var pp = _ensureProxPlan(lote, g);
        var ci = _getCampaniasGrupo(g);
        if (!pp.fechaSiembraPlan) pp.fechaSiembraPlan = ci.defaultFechaProx;
        if (!pp.puenteInvierno) pp.puenteInvierno = 'barbecho';
      }
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlSetPuenteInvierno = function (puente, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    var pp = _ensureProxPlan(lote, g);
    pp.puenteInvierno = puente || 'barbecho';
    var ci = _getCampaniasGrupo(g);
    var mCur = pp.fechaSiembraPlan ? parseInt(String(pp.fechaSiembraPlan).split('-')[1], 10) : 0;
    if (puente === 'Trigo' || puente === 'Cebada') {
      if (!pp.fechaSiembraPlan || (mCur >= 8 && mCur <= 10)) pp.fechaSiembraPlan = ci.defaultFechaProx2a;
    } else {
      if (!pp.fechaSiembraPlan || mCur === 12 || mCur === 1) pp.fechaSiembraPlan = ci.defaultFechaProx;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlSetEnsoSim = function (escenario, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
    lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
    if (lote.data.planificacionSiembra[g].modoFecha === 'campana') {
      var pp = _ensureProxPlan(lote, g);
      pp.ensoEscenario = escenario || 'auto';
    } else {
      lote.data.planificacionSiembra[g].ensoEscenario = escenario || 'auto';
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlSetAntecesorProx = function (ant, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    var pp = _ensureProxPlan(lote, g);
    pp.antecesor = ant || 'no_se';
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlSeleccionarCultivoProx = function (cultivo, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    var pp = _ensureProxPlan(lote, g);
    var ci = _getCampaniasGrupo(g);
    pp.cultivo = cultivo;
    if (!pp.fechaSiembraPlan) {
      pp.fechaSiembraPlan = (pp.puenteInvierno === 'Trigo' || pp.puenteInvierno === 'Cebada') ? ci.defaultFechaProx2a : ci.defaultFechaProx;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amToast === 'function') amToast(cultivo + ' guardado en Próxima campaña ' + ci.proxLbl + ' (plan actual intacto)', 'ok');
    _reabrirSeccion();
  };

  window.dlSetRendimientoProx = function (val, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    var pp = _ensureProxPlan(lote, g);
    val = typeof window.amNormalizarRendimientoObjetivo === 'function'
      ? window.amNormalizarRendimientoObjetivo(val, pp.cultivo)
      : Math.round(parseFloat(val) * 10) / 10;
    if (!val || isNaN(val) || val < 0.5) return;
    pp.rendimientoObjetivo = val;
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amToast === 'function') amToast('Objetivo próxima campaña: ' + val + ' t/ha', 'ok');
    _reabrirSeccion();
  };

  window.dlToggleSecuencias2C = function (loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
    lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
    var sim = lote.data.planificacionSiembra[g].secuenciaSim || {};
    sim.abierto = !sim.abierto;
    lote.data.planificacionSiembra[g].secuenciaSim = sim;
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlSetSecuenciaOpt = function (campo, valor, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
    lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
    var sim = lote.data.planificacionSiembra[g].secuenciaSim || {};
    sim.abierto = true;
    sim[campo] = valor;
    if (campo === 'inviernoPuente') {
      var ci = _getCampaniasGrupo(g);
      var mCur = sim.fechaFutura ? parseInt(String(sim.fechaFutura).split('-')[1], 10) : 0;
      if (valor === 'Trigo' || valor === 'Cebada') {
        if (!sim.fechaFutura || (mCur >= 8 && mCur <= 10)) sim.fechaFutura = ci.defaultFechaProx2a;
      } else {
        if (!sim.fechaFutura || mCur === 12 || mCur === 1) sim.fechaFutura = ci.defaultFechaProx;
      }
    }
    lote.data.planificacionSiembra[g].secuenciaSim = sim;
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    _reabrirSeccion();
  };

  window.dlAplicarSecuencia2C = function (c1, puente, c2, fecha2, enso2, loteId, grupo) {
    var g = grupo || grupoActualFallback() || 'verano';
    var lote = (window.AM_LOTES || []).find(function (l) { return l.id === loteId; });
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
    lote.data.planificacionSiembra[g] = lote.data.planificacionSiembra[g] || {};
    if (c1 && c1 !== 'Barbecho') {
      lote.data.planificacionSiembra[g].cultivo = c1;
    }
    var pp = _ensureProxPlan(lote, g);
    pp.cultivo = c2;
    pp.fechaSiembraPlan = fecha2;
    pp.puenteInvierno = puente || 'barbecho';
    pp.ensoEscenario = enso2 || 'neutro';
    pp.antecesor = (puente === 'Trigo' || puente === 'Cebada')
      ? puente
      : (puente === 'servicio' ? 'Servicio' : (c1 === 'Barbecho' ? (lote.data.antecesor || 'ninguno') : c1));

    // Sincronizar los primeros eslabones en lote.data.rotacion (compatible con js/rotacion.js)
    var validosRot = ['Soja', 'Maíz', 'Trigo', 'Cebada', 'Colza', 'Girasol', 'Sorgo', 'Barbecho'];
    var ant0 = validosRot.indexOf(lote.data.antecesor) >= 0 ? lote.data.antecesor : 'Trigo';
    var paso1 = validosRot.indexOf(c1) >= 0 ? c1 : 'Barbecho';
    var pasoPuente = (puente === 'Trigo' || puente === 'Cebada') ? puente : 'Barbecho';
    var paso2 = validosRot.indexOf(c2) >= 0 ? c2 : 'Soja';
    var paso5 = paso2 === 'Maíz' ? 'Soja' : (paso2 === 'Girasol' ? 'Maíz' : 'Trigo');
    lote.data.rotacion = [ant0, paso1, pasoPuente, paso2, paso5];

    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    var pLbl = puente === 'barbecho' ? 'Barbecho' : puente === 'servicio' ? 'Servicio' : puente;
    if (typeof amToast === 'function') {
      amToast('Secuencia aplicada: ' + c1 + ' → ' + pLbl + ' → ' + c2 + ' (Rotación sincronizada)', 'ok');
    }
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
      // Sincronizar la fecha probable elegida en el score con Operativa de Siembra
      var inpF = document.getElementById('sc-fprob-' + loteId);
      if (inpF && inpF.value && !lote.data.planificacionSiembra[g].fechaSiembraPlan) {
        lote.data.planificacionSiembra[g].fechaSiembraPlan = inpF.value;
      }
    } else {
      lote.data.cultivoPlanificacion = cultivo;
    }
    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amRenderSelectLotes  === 'function') amRenderSelectLotes();
    if (typeof amToast === 'function') amToast(cultivo + ' seleccionado para planificar', 'ok');
    _reabrirSeccion();
  };

  window.amEvaluarModalidadFecha = evaluarModalidadFecha;
  window.amSimularSecuencias2Campanas = simularSecuencias2Campanas;

})();
