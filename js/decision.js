// ════════════════════════════════════════════════════════
// AGROMOTOR — decision.js  v2.0
// Matriz de Decisión de Cultivo (6 cultivos · Precios reales)
// Hereda lote activo (agua, suelo Lab>Sat, ENSO, antecesor)
// Sensibilidad ENSO + ponderación Agronómica / Económica
// ════════════════════════════════════════════════════════

(function () {
  window.AM = window.AM || {};
  window.AM.decision = {};

  var DEC_CULTIVOS = {
    Soja: {
      nombre: 'Soja', emoji: '🟡',
      aguaMin: 300, aguaOpt: 500, tMinGerm: 10, tOptGerm: 18,
      costoBase: 415, fleteComPct: 12, precioDef: 295,
      penalizacionRotacion: 15, ensoNino: 10, ensoNina: -15,
      phMin: 5.5, phMax: 7.5, moMin: 1.5, rendBase: 3.3, rendOpt: 4.4
    },
    Maiz: {
      nombre: 'Maíz', emoji: '🌽',
      aguaMin: 400, aguaOpt: 600, tMinGerm: 10, tOptGerm: 16,
      costoBase: 640, fleteComPct: 16, precioDef: 195,
      penalizacionRotacion: 8, ensoNino: 16, ensoNina: -22,
      phMin: 5.5, phMax: 7.5, moMin: 1.8, rendBase: 8.0, rendOpt: 11.2
    },
    Trigo: {
      nombre: 'Trigo', emoji: '🌾',
      aguaMin: 240, aguaOpt: 390, tMinGerm: 4, tOptGerm: 12,
      costoBase: 380, fleteComPct: 14, precioDef: 210,
      penalizacionRotacion: 8, ensoNino: 4, ensoNina: -10,
      phMin: 5.8, phMax: 7.8, moMin: 1.5, rendBase: 3.6, rendOpt: 5.2
    },
    Cebada: {
      nombre: 'Cebada', emoji: '🍺',
      aguaMin: 220, aguaOpt: 360, tMinGerm: 4, tOptGerm: 12,
      costoBase: 365, fleteComPct: 14, precioDef: 205,
      penalizacionRotacion: 8, ensoNino: 3, ensoNina: -8,
      phMin: 6.0, phMax: 7.8, moMin: 1.5, rendBase: 4.0, rendOpt: 5.5
    },
    Girasol: {
      nombre: 'Girasol', emoji: '🌻',
      aguaMin: 260, aguaOpt: 450, tMinGerm: 8, tOptGerm: 14,
      costoBase: 390, fleteComPct: 13, precioDef: 345,
      penalizacionRotacion: 12, ensoNino: 6, ensoNina: -8,
      phMin: 5.5, phMax: 7.5, moMin: 1.3, rendBase: 2.3, rendOpt: 3.3
    },
    Sorgo: {
      nombre: 'Sorgo', emoji: '🔴',
      aguaMin: 200, aguaOpt: 380, tMinGerm: 12, tOptGerm: 18,
      costoBase: 360, fleteComPct: 17, precioDef: 170,
      penalizacionRotacion: 6, ensoNino: 8, ensoNina: -9,
      phMin: 5.3, phMax: 8.2, moMin: 1.1, rendBase: 6.0, rendOpt: 8.5
    }
  };

  function _normAntecesor(raw) {
    var s = String(raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (s.includes('soja')) return 'Soja';
    if (s.includes('maiz')) return 'Maiz';
    if (s.includes('trigo')) return 'Trigo';
    if (s.includes('cebada')) return 'Cebada';
    if (s.includes('girasol')) return 'Girasol';
    if (s.includes('sorgo')) return 'Sorgo';
    if (s.includes('servicio') || s.includes('vicia') || s.includes('centeno') || s.includes('avena')) return 'Servicio';
    return '';
  }

  function _precioReal(cultivoKey) {
    var c = DEC_CULTIVOS[cultivoKey];
    var nom = c ? c.nombre : cultivoKey;
    if (typeof window.amGetPrecioGranoSync === 'function') {
      try {
        var r = window.amGetPrecioGranoSync(nom);
        if (r && isFinite(Number(r.disponible)) && Number(r.disponible) > 50) {
          return { usd: Number(r.disponible), fuente: r.fuente || 'Disponible Rosario' };
        }
      } catch (_) {}
    }
    return { usd: c ? c.precioDef : 250, fuente: 'Ref. Rosario' };
  }

  function decSyncPesoLbl() {
    var r = document.getElementById('dec-peso-eco');
    var lbl = document.getElementById('dec-peso-lbl');
    if (!r || !lbl) return;
    var pEco = parseInt(r.value, 10) || 50;
    lbl.textContent = (100 - pEco) + '% Agronómico · ' + pEco + '% Económico';
  }

  function decAnalizar() {
    var lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    var ld = (lote && lote.data) || {};

    // 1. Antecesor heredado si el usuario no eligió manualmente
    var selAnt = document.getElementById('dec-cult-anterior');
    var antHeredado = _normAntecesor(ld.antecesor || (ld.ultimaCosecha && ld.ultimaCosecha.cultivo) || '');
    if (selAnt && !selAnt.value && antHeredado) selAnt.value = antHeredado;
    var cultAnterior = (selAnt && selAnt.value) || antHeredado || '';

    // 2. Agua real del lote (ECMWF viva / Balance Hídrico)
    var aguaPerfil = (lote && lote._hidricoLive && isFinite(Number(lote._hidricoLive.aguaUtilMm)))
      ? Number(lote._hidricoLive.aguaUtilMm)
      : (parseFloat((document.getElementById('bh-agua-perfil') || {}).value) || 110);
    var precipCiclo = parseFloat((document.getElementById('bh-precip') || {}).value) || 380;

    // 3. Escenario ENSO (heredado o simulado por el usuario)
    var simEl = document.getElementById('dec-enso-sim');
    var simVal = simEl ? simEl.value : 'auto';
    var ensoAuto = (typeof window.amEnsoGetOutlookCampania === 'function' ? window.amEnsoGetOutlookCampania() : null)
      || (typeof ENSO_DATA !== 'undefined' && ENSO_DATA && ENSO_DATA.fase ? ENSO_DATA : { fase: 'neutro', label: 'Neutro' });
    var ensoFase = (simVal && simVal !== 'auto') ? simVal : (ensoAuto.fase || 'neutro');
    var ensoMultPrecip = ensoFase === 'nino' ? 1.15 : ensoFase === 'nina' ? 0.78 : 1.0;
    var aguaTotal = aguaPerfil + precipCiclo * 0.78 * ensoMultPrecip;

    // 4. Suelo (Lab > SoilGrids) y temperatura
    var lab = ld.labDatos && Object.keys(ld.labDatos).length ? ld.labDatos : null;
    var ph = lab && lab.ph != null ? Number(lab.ph) : (window._sgDatos && window._sgDatos.ph ? Number(window._sgDatos.ph) : null);
    var mo = lab && lab.mo != null ? Number(lab.mo) : (window._sgDatos && window._sgDatos.soc ? Number(window._sgDatos.soc) * 1.724 / 10 : null);
    var t6 = parseFloat(((document.getElementById('sv-t6') || document.getElementById('s-t6') || {}).textContent || '').replace(/[^\d.-]/g, '')) || 18;

    // 5. Peso Agronómico vs Económico
    var pesoEco = parseInt((document.getElementById('dec-peso-eco') || {}).value, 10);
    if (!isFinite(pesoEco)) pesoEco = 50;
    var pesoAgro = 100 - pesoEco;
    decSyncPesoLbl();

    // Render pills de contexto heredado
    var ctxEl = document.getElementById('dec-lote-context');
    if (ctxEl) {
      var ensoLbl = ensoFase === 'nino' ? 'El Niño' : ensoFase === 'nina' ? 'La Niña' : 'Neutro';
      ctxEl.innerHTML = [
        lote && lote.nombre ? '<span class="dec-pill is-gold">📂 ' + lote.nombre + (ld.superficie ? (' · ' + ld.superficie + ' ha') : '') + '</span>' : '',
        '<span class="dec-pill is-blue">💧 ' + Math.round(aguaTotal) + ' mm oferta</span>',
        '<span class="dec-pill">🌊 ' + ensoLbl + (simVal !== 'auto' ? ' (sim.)' : '') + '</span>',
        ph != null ? '<span class="dec-pill is-green">🌍 pH ' + ph.toFixed(1) + (lab ? ' (Lab)' : ' (Sat)') + '</span>' : '',
        cultAnterior ? '<span class="dec-pill">🔄 Ant: ' + cultAnterior + '</span>' : ''
      ].filter(Boolean).join('');
    }

    var resultados = [];
    Object.keys(DEC_CULTIVOS).forEach(function (key) {
      var c = DEC_CULTIVOS[key];
      var pInfo = _precioReal(key);
      var precioDisp = pInfo.usd;

      // Score Agronómico (0–100)
      var scoreAgua = aguaTotal < c.aguaMin
        ? Math.max(5, 22 * (aguaTotal / c.aguaMin))
        : (aguaTotal <= c.aguaOpt ? 22 + 23 * ((aguaTotal - c.aguaMin) / (c.aguaOpt - c.aguaMin)) : 45);
      var scoreEnso = ensoFase === 'nino' ? (c.ensoNino >= 10 ? 20 : 14)
        : (ensoFase === 'nina' ? (c.ensoNina <= -15 ? 4 : 11) : 13);
      var scoreSuelo = 15;
      if (ph != null && (ph < c.phMin || ph > c.phMax)) scoreSuelo -= 6;
      if (mo != null && mo < c.moMin) scoreSuelo -= 3;
      var scoreRot = 20;
      if (cultAnterior === key) scoreRot = Math.max(2, 20 - c.penalizacionRotacion);
      else if (cultAnterior === 'Servicio') scoreRot = 20;
      else if (cultAnterior === 'Soja' && (key === 'Maiz' || key === 'Trigo' || key === 'Cebada' || key === 'Sorgo')) scoreRot = 20;
      else if (!cultAnterior) scoreRot = 14;

      var scoreAgro = Math.min(100, Math.max(0, Math.round(scoreAgua + scoreEnso + scoreSuelo + scoreRot)));

      // Rendimiento estimado FAO + ENSO
      var ratioAgua = Math.min(1.05, Math.max(0.45, aguaTotal / c.aguaOpt));
      var factorEnso = 1 + (ensoFase === 'nino' ? c.ensoNino : ensoFase === 'nina' ? c.ensoNina : 0) / 100;
      var factorRot = cultAnterior === key ? 0.92 : (cultAnterior === 'Servicio' ? 1.03 : 1.0);
      var rendEstim = (c.rendBase + (c.rendOpt - c.rendBase) * Math.max(0, Math.min(1, (ratioAgua - 0.6) / 0.45))) * factorEnso * factorRot;
      rendEstim = Math.max(c.rendBase * 0.45, Math.round(rendEstim * 10) / 10);

      // Economía realista: precio Disponible Rosario ya neto de DEX, descontando flete + comercialización en chacra
      var precioChacra = precioDisp * (1 - c.fleteComPct / 100);
      var ingresosNetos = rendEstim * precioChacra;
      var margenBruto = Math.round(ingresosNetos - c.costoBase);
      var relInsumoProd = precioChacra > 0 ? ((c.costoBase / precioChacra) * 10).toFixed(1) : '—'; // qq/ha necesarios para cubrir costos

      resultados.push({
        key: key,
        nombre: c.nombre,
        emoji: c.emoji,
        scoreAgro: scoreAgro,
        rendEstim: rendEstim,
        margenBruto: margenBruto,
        costoTotal: c.costoBase,
        precioDisp: Math.round(precioDisp),
        precioChacra: Math.round(precioChacra),
        fuentePrecio: pInfo.fuente,
        relInsumoProd: relInsumoProd,
        rotNota: cultAnterior === key ? 'Monocultivo (-8% rinde)' : (cultAnterior ? ('Post-' + cultAnterior + ' OK') : 'Sin historial')
      });
    });

    // Normalizar score económico relativo entre los 6 cultivos (0–100) y calcular Score Combinado ponderado
    var maxMg = Math.max.apply(null, resultados.map(function (x) { return x.margenBruto; }));
    var minMg = Math.min.apply(null, resultados.map(function (x) { return x.margenBruto; }));
    var span = Math.max(100, maxMg - minMg);
    resultados.forEach(function (r) {
      r.scoreEco = Math.min(100, Math.max(0, Math.round(25 + ((r.margenBruto - minMg) / span) * 75)));
      r.scoreFinal = Math.round((r.scoreAgro * pesoAgro + r.scoreEco * pesoEco) / 100);
    });

    var rankFinal = resultados.slice().sort(function (a, b) { return b.scoreFinal - a.scoreFinal; });
    var rankAgro  = resultados.slice().sort(function (a, b) { return b.scoreAgro - a.scoreAgro; });
    var rankEco   = resultados.slice().sort(function (a, b) { return b.margenBruto - a.margenBruto; });
    resultados.forEach(function (r) {
      r.posAgro = rankAgro.findIndex(function (x) { return x.key === r.key; }) + 1;
      r.posEco  = rankEco.findIndex(function (x) { return x.key === r.key; }) + 1;
    });

    decRender(rankFinal, rankAgro[0], rankEco[0], aguaTotal, ensoFase, pesoAgro, pesoEco);
    return rankFinal;
  }

  function decRender(rankFinal, mejorAgro, mejorEco, aguaTotal, ensoFase, pesoAgro, pesoEco) {
    var container = document.getElementById('dec-resultado');
    if (!container) return;

    var ganador = rankFinal[0];
    var coinciden = mejorAgro.key === mejorEco.key;
    var ensoTxt = ensoFase === 'nino' ? 'El Niño' : ensoFase === 'nina' ? 'La Niña' : 'Neutro';

    var html = '<div class="dec-verdict-box">';
    html += '<div class="dec-verdict-eyebrow">⚖️ Veredicto Matriz v2 · ' + ensoTxt + ' · ' + Math.round(aguaTotal) + ' mm · Peso ' + pesoAgro + '/' + pesoEco + '</div>';
    if (coinciden) {
      html += '<div class="dec-verdict-title">' + ganador.emoji + ' ' + ganador.nombre + ' lidera en ambos frentes</div>';
      html += '<div class="dec-verdict-sub">Score integrado <strong>' + ganador.scoreFinal + '/100</strong> · Mejor aptitud agronómica (' + ganador.scoreAgro + '/100) y mayor margen neto estimado (<strong>USD ' + ganador.margenBruto + '/ha</strong>).</div>';
    } else {
      html += '<div class="dec-verdict-split">';
      html += '<div class="dec-v-card is-gold"><div class="dec-v-lbl">🏆 Ganador ponderado (' + pesoAgro + '/' + pesoEco + ')</div><div class="dec-v-val">' + ganador.emoji + ' ' + ganador.nombre + '</div><div class="dec-v-meta">Score ' + ganador.scoreFinal + '/100 · USD ' + ganador.margenBruto + '/ha</div></div>';
      html += '<div class="dec-v-card is-green"><div class="dec-v-lbl">🌱 Mejor Agronómico</div><div class="dec-v-val">' + mejorAgro.emoji + ' ' + mejorAgro.nombre + '</div><div class="dec-v-meta">Aptitud ' + mejorAgro.scoreAgro + '/100</div></div>';
      html += '<div class="dec-v-card"><div class="dec-v-lbl">💰 Mayor Margen</div><div class="dec-v-val">' + mejorEco.emoji + ' ' + mejorEco.nombre + '</div><div class="dec-v-meta">USD ' + mejorEco.margenBruto + '/ha</div></div>';
      html += '</div>';
    }
    html += '</div>';

    html += '<div class="dec-tbl-wrap"><table class="dec-tbl"><thead><tr>';
    html += '<th>Cultivo</th><th class="c">Integrado</th><th class="c">Agron.</th><th class="c">Rinde est.</th><th class="c">Margen neto</th><th class="c">Costo en qq</th><th class="c">Acción</th>';
    html += '</tr></thead><tbody>';

    rankFinal.forEach(function (r, idx) {
      var med = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '#' + (idx + 1);
      var scCol = r.scoreFinal >= 72 ? '#7BE0A0' : r.scoreFinal >= 55 ? '#F7D888' : '#F69C7B';
      var mgCol = r.margenBruto >= 250 ? '#7BE0A0' : r.margenBruto >= 0 ? '#F7D888' : '#F69C7B';
      html += '<tr class="' + (idx === 0 ? 'is-top' : '') + '">';
      html += '<td><div class="dec-cult-cell"><span class="dec-cult-ico">' + r.emoji + '</span><div><strong>' + r.nombre + '</strong><div class="dec-cult-sub">Disp. USD ' + r.precioDisp + '/t (chacra USD ' + r.precioChacra + ') · ' + r.rotNota + '</div></div></div></td>';
      html += '<td class="c"><span class="dec-med">' + med + '</span> <strong style="color:' + scCol + ';font-size:1rem">' + r.scoreFinal + '</strong></td>';
      html += '<td class="c"><strong>' + r.scoreAgro + '</strong><span class="dec-u">/100</span></td>';
      html += '<td class="c mn">' + r.rendEstim.toFixed(1) + ' <span class="dec-u">t/ha</span></td>';
      html += '<td class="c"><strong style="color:' + mgCol + '">USD ' + r.margenBruto + '</strong><div class="dec-u">/ha</div></td>';
      html += '<td class="c mn">' + r.relInsumoProd + ' <span class="dec-u">qq/ha</span></td>';
      html += '<td class="c"><button type="button" class="dec-pick-btn" onclick="decElegir(\'' + r.key + '\')">✓ Elegir</button></td>';
      html += '</tr>';
    });

    html += '</tbody></table></div>';
    html += '<div class="dec-foot-note">Precios Disponible Rosario (ya netos de retenciones) descontando flete y comercialización en chacra · Rendimiento ajustado por agua útil real, ENSO (' + ensoTxt + ') y rotación.</div>';

    container.innerHTML = html;
    container.classList.remove('hidden');
    var ph = document.getElementById('dec-placeholder');
    if (ph) ph.classList.add('hidden');
  }

  function decElegir(cultivoKey) {
    var info = DEC_CULTIVOS[cultivoKey] || Object.values(DEC_CULTIVOS).find(function (x) { return x.nombre === cultivoKey; });
    var nombreReal = info ? info.nombre : cultivoKey;

    var lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (lote) {
      lote.data = lote.data || {};
      lote.data.cultivo = nombreReal;
      var esFina = nombreReal === 'Trigo' || nombreReal === 'Cebada';
      var grupo = esFina ? 'invierno' : 'verano';
      lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
      lote.data.planificacionSiembra[grupo] = Object.assign({}, lote.data.planificacionSiembra[grupo] || {}, { cultivo: nombreReal });
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    }

    var selSiembra = document.getElementById('s-cultivo');
    if (selSiembra) selSiembra.value = nombreReal;
    if (typeof window.AM !== 'undefined' && window.AM.store && typeof window.AM.store.update === 'function') {
      window.AM.store.update({ cultivo: nombreReal });
    }
    var selCV = document.getElementById('cv-cultivo');
    if (selCV) selCV.value = nombreReal;
    var selCos = document.getElementById('cultivo');
    if (selCos) selCos.value = nombreReal.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    if (typeof window.cacheGuardar === 'function') window.cacheGuardar();
    var ban = document.getElementById('dec-cult-elegido-banner');
    if (ban) {
      ban.textContent = '✅ Elegiste ' + (info ? info.emoji + ' ' : '') + nombreReal + ' — guardado en el lote activo y sincronizado en el motor.';
      ban.classList.remove('hidden');
    }
    if (typeof window.amToast === 'function') window.amToast('✅ ' + nombreReal + ' seleccionado en el lote activo', 'ok');
    if (typeof window.cvActualizar === 'function') window.cvActualizar();
    if (typeof window.bhActualizar === 'function') window.bhActualizar();
    if (typeof window.ecActualizarCultivo === 'function') window.ecActualizarCultivo();
    if (typeof window.ncActualizar === 'function') window.ncActualizar();
  }

  window.decSyncPesoLbl = decSyncPesoLbl;
  window.decAnalizar = decAnalizar;
  window.decElegir = decElegir;
})();
