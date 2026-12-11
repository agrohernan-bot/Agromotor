// ═══════════════════════════════════════════════════════════════
// AGROMOTOR — radar-flota.js
// Radar Diario de Flota + Semáforo de Visita (Gestión Remota)
// Evalúa toda la cartera de lotes y clasifica cada uno en:
//   - visita: requiere verificación presencial o del encargado
//   - remoto: gestionable hoy desde AgroMotor (receta, agua, plan)
//   - ok:     telemetría vigente y sin anomalías (viaje evitado)
// ═══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  var _filtroNivel = 'todos'; // 'todos' | 'visita' | 'remoto' | 'ok'
  var _ordenarPorUrgencia = true;

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _diasDesde(ts) {
    if (!ts) return null;
    var t = typeof ts === 'number' ? ts : Date.parse(String(ts));
    if (!isFinite(t)) return null;
    return Math.max(0, Math.floor((Date.now() - t) / 86400000));
  }

  function _parseAlertas(ck) {
    try {
      var arr = JSON.parse((ck && ck.am_alertas_activas) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function _coordsDeLote(lote) {
    var d = (lote && lote.data) || {};
    if (d.coord && typeof d.coord === 'string' && d.coord.indexOf(',') > -1) {
      var p = d.coord.split(',').map(function (x) { return parseFloat(x.trim()); });
      if (p.length >= 2 && isFinite(p[0]) && isFinite(p[1])) return { lat: p[0], lon: p[1] };
    }
    var poly = Array.isArray(d.polygon) ? d.polygon : null;
    if (poly && poly.length >= 3) {
      var sLat = 0, sLon = 0, n = 0;
      poly.forEach(function (pt) {
        if (Array.isArray(pt) && pt.length >= 2 && isFinite(pt[0]) && isFinite(pt[1])) {
          sLat += pt[0]; sLon += pt[1]; n++;
        }
      });
      if (n > 0) return { lat: sLat / n, lon: sLon / n };
    }
    return null;
  }

  function _ultimaRecorrida(d) {
    var bit = Array.isArray(d && d.bitacora) ? d.bitacora : [];
    for (var i = bit.length - 1; i >= 0; i--) {
      if (bit[i] && (bit[i].quick || bit[i].tipo === 'visita')) return bit[i];
    }
    return null;
  }

  function evaluarLote(lote) {
    var d = (lote && lote.data) || {};
    var ck = d.calcKeys || {};
    var razonesVisita = [];
    var razonesRemoto = [];
    var score = 0;
    var accion = { label: 'Abrir lote', mod: 'lotes', tipo: 'ok' };
    var focoGps = null;

    // 1. Satélite (Sentinel-2 NDVI / NDMI / NDRE / focos)
    var ndvi = d.ndviSeguimiento || null;
    var ndviDias = ndvi ? _diasDesde(ndvi.fecha || ndvi.ts) : null;
    if (ndvi) {
      var delta = ndvi.delta != null ? Number(ndvi.delta) : NaN;
      var cvPct = ndvi.cvPct != null ? Number(ndvi.cvPct) : NaN;
      var ndmi = ndvi.ndmi != null ? Number(ndvi.ndmi) : NaN;
      if (Array.isArray(ndvi.focos) && ndvi.focos.length > 0) {
        focoGps = ndvi.focos[0];
      }
      if (isFinite(delta) && delta <= -0.06) {
        score += 45;
        razonesVisita.push('Caída satelital NDVI (' + delta.toFixed(2) + ') — verificar foco');
        accion = { label: 'Ver foco en Mapa', mod: 'mapa', tipo: 'visita' };
      } else if (isFinite(ndmi) && ndmi <= 0.02) {
        score += 38;
        razonesVisita.push('Estrés hídrico en canopeo (NDMI ' + ndmi.toFixed(2) + ')');
        accion = { label: 'Ver estrés NDMI', mod: 'mapa', tipo: 'visita' };
      } else if (isFinite(cvPct) && cvPct >= 20) {
        score += 30;
        razonesVisita.push('Alta heterogeneidad satelital (CV ' + Math.round(cvPct) + '%)');
        accion = { label: 'Ver mapa satelital', mod: 'mapa', tipo: 'visita' };
      }
    }

    // 2. Alertas sanitarias, plagas y climáticas
    var alertas = _parseAlertas(ck);
    var resSan = d.ultimaResolucionSanitaria || null;
    var alertasCriticas = alertas.filter(function (a) {
      var n = String((a && (a.nivel || a.prioridad || a.tipo)) || '').toUpperCase();
      return n === 'CRITICO' || n === 'ALTA' || n === 'HIGH' || n === 'ROJO';
    });
    var alertasAtencion = alertas.filter(function (a) {
      var n = String((a && (a.nivel || a.prioridad || a.tipo)) || '').toUpperCase();
      return n === 'ATENCION' || n === 'MEDIA' || n === 'MED' || n === 'AMARILLO';
    });

    var cultivoActivo = String(d.cultivo || ck.am_siembra_cultivo || '').trim();
    var cultNorm = cultivoActivo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var finCiclo = typeof window.amEvaluarFinDeCiclo === 'function' ? window.amEvaluarFinDeCiclo(lote) : null;
    var cicloCompleto = !!(finCiclo && finCiclo.vencido);

    function _plagaCompatibleConCultivo(item, cNorm) {
      if (!item || !cNorm) return true;
      var nom = String(item.name || item.titulo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      var esInv = /^(trigo|cebada|colza|avena)/.test(cNorm);
      var esVer = /^(soja|maiz|girasol|sorgo)/.test(cNorm);
      if (esInv && /(cogoller|chicharrita|dalbulus|isoca bolillera|barrenador del tallo|diatraea|chinche verde)/.test(nom)) return false;
      if (esVer && /(roya del trigo|fusarium de la espiga|mancha en red|escaldadura)/.test(nom)) return false;
      return true;
    }

    function _riesgoVigente(obj) {
      if (!obj || !Array.isArray(obj.altas) || !obj.altas.length) return [];
      if (cicloCompleto) return [];
      if (obj.cultivo && cultNorm) {
        var rc = String(obj.cultivo).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (rc && rc !== cultNorm) return [];
      }
      var diasR = _diasDesde(obj.ts || obj.fecha || obj.updatedAt);
      if (diasR != null && diasR > 12) return [];
      return obj.altas.filter(function (x) { return _plagaCompatibleConCultivo(x, cultNorm); });
    }

    var riesgoSanAltas = _riesgoVigente(d.riesgoSanitario);
    var riesgoPlAltas = _riesgoVigente(d.riesgoPlagas);

    if ((riesgoSanAltas.length > 0 || riesgoPlAltas.length > 0) && (!resSan || _diasDesde(resSan.ts) > 5)) {
      var nombres = riesgoSanAltas.concat(riesgoPlAltas).slice(0, 2).map(function (x) { return x.name; }).join(', ');
      score += 40;
      razonesVisita.push('Presión sanitaria alta: ' + nombres);
      if (accion.tipo !== 'visita') {
        accion = { label: 'Emitir receta / Sanidad', mod: riesgoSanAltas.length ? 'alerta-sanitaria' : 'plagas', tipo: 'visita' };
      }
    } else if (!cicloCompleto && alertasCriticas.length > 0) {
      var al0 = alertasCriticas[0];
      var esSan = al0.origen === 'plagas' || al0.origen === 'alerta-sanitaria' || al0.categoria === 'sanidad';
      score += 35;
      if (esSan) {
        razonesVisita.push(al0.titulo || 'Alerta sanitaria crítica');
        if (accion.tipo !== 'visita') accion = { label: 'Revisar sanidad', mod: al0.modulo || 'alerta-sanitaria', tipo: 'visita' };
      } else {
        razonesRemoto.push(al0.titulo || 'Alerta climática/operativa crítica');
        if (accion.tipo === 'ok') accion = { label: 'Gestionar alerta', mod: al0.modulo || 'hidrico', tipo: 'remoto' };
      }
    } else if (alertasAtencion.length > 0) {
      score += 15;
      razonesRemoto.push((alertasAtencion[0].titulo || 'Alerta en seguimiento') + (alertasAtencion.length > 1 ? ' (+' + (alertasAtencion.length - 1) + ')' : ''));
      if (accion.tipo === 'ok') accion = { label: 'Ver seguimiento', mod: alertasAtencion[0].modulo || 'alerta-sanitaria', tipo: 'remoto' };
    }

    // 3. Agua / Telemetría hídrica — fuente única unificada (sin contradicciones):
    // Prioridad: 1) Telemetría viva Open-Meteo + SoilGrids (_hidricoLive)
    //            2) Automatización diaria cloud (hydricAutomation.current_pct / pct)
    //            3) Balance manual local (calcKeys) solo si es reciente (<= 14 días) y > 0
    var hydLive = (lote && lote._hidricoLive && isFinite(Number(lote._hidricoLive.pct))) ? lote._hidricoLive : null;
    var hydAuto = d.hydricAutomation || null;
    var hydAutoPct = hydAuto
      ? (hydAuto.current_pct != null && isFinite(Number(hydAuto.current_pct))
          ? Math.round(Number(hydAuto.current_pct))
          : (hydAuto.pct != null && isFinite(Number(hydAuto.pct)) ? Math.round(Number(hydAuto.pct)) : null))
      : null;
    var aguaMm = parseFloat(ck.am_hidrico_agua_actual_mm);
    var aguaCC = parseFloat(ck.am_hidrico_cap_max_mm);
    var hidCalcDias = _diasDesde(ck.am_hidrico_calculado_at);
    var bhCalibradoReciente = !!(ck.am_hidrico_calculado_at && hidCalcDias !== null && hidCalcDias <= 7 && isFinite(aguaMm) && aguaMm >= 0 && isFinite(aguaCC) && aguaCC > 0 && aguaMm <= aguaCC * 1.15);
    var manualVigente = isFinite(aguaMm) && aguaMm > 0 && isFinite(aguaCC) && aguaCC > 0 && (hidCalcDias === null || hidCalcDias <= 14);
    var manualPct = manualVigente ? Math.max(0, Math.min(100, Math.round((aguaMm / aguaCC) * 100))) : null;

    var aguaPct = bhCalibradoReciente
      ? Math.max(0, Math.min(100, Math.round((aguaMm / aguaCC) * 100)))
      : (hydLive
        ? Math.max(0, Math.min(100, Math.round(Number(hydLive.pct))))
        : (hydAutoPct != null ? Math.max(0, Math.min(100, hydAutoPct)) : manualPct));
    var saturadoReal = !!(hydLive && hydLive.saturado)
      || (hydLive == null && hydAutoPct != null && hydAutoPct >= 98);
    var diasEstres = hydAuto && hydAuto.model_stress_days != null && isFinite(Number(hydAuto.model_stress_days))
      ? Number(hydAuto.model_stress_days)
      : (hydLive == null && manualVigente && isFinite(parseFloat(ck.am_hidrico_dias_estres)) ? parseFloat(ck.am_hidrico_dias_estres) : null);

    if (saturadoReal) {
      score += 24;
      razonesVisita.push('Posible anegamiento / saturación (' + (aguaPct != null ? aguaPct + '%' : 'sobre CC') + ')');
      if (accion.tipo !== 'visita') accion = { label: 'Verificar excesos', mod: 'hidrico', tipo: 'visita' };
    } else if (aguaPct != null && aguaPct <= 25) {
      score += 28;
      razonesRemoto.push('Agua útil crítica (' + aguaPct + '% de perfil)');
      if (accion.tipo === 'ok') accion = { label: 'Ver balance hídrico', mod: 'hidrico', tipo: 'remoto' };
    } else if (diasEstres != null && diasEstres > 0 && diasEstres <= 5 && hydAuto) {
      score += 20;
      razonesRemoto.push('Autonomía hídrica corta (' + diasEstres + ' d sin lluvia)');
      if (accion.tipo === 'ok') accion = { label: 'Planificar agua', mod: 'hidrico', tipo: 'remoto' };
    }

    // 4. Recorrida reciente con hallazgo abierto (stand bajo / sanidad / malezas)
    var rec = _ultimaRecorrida(d);
    if (rec && rec.quick) {
      var q = rec.quick;
      var diasRec = _diasDesde(rec.ts || rec.fecha);
      if (diasRec == null || diasRec <= 14) {
        if (q.stand === 'Bajo' || q.estado === 'Comprometido') {
          score += 32;
          razonesVisita.push('Hallazgo abierto en campo: ' + (q.stand === 'Bajo' ? 'stand bajo' : 'lote comprometido'));
          if (accion.tipo !== 'visita') accion = { label: 'Ver Bitácora', mod: 'bitacora', tipo: 'visita' };
        } else if (q.malezas === 'Presencia media/alta') {
          score += 18;
          razonesRemoto.push('Malezas detectadas — preparar receta de pulverización');
          if (accion.tipo === 'ok') accion = { label: 'Armar receta', mod: 'pulverizacion', tipo: 'remoto' };
        }
      }
    }

    // 5. Ciclo completo pendiente de cierre de cosecha O fertilización pendiente en cultivo ya sembrado activo
    var _fechaSiemAct = d.fechaSiembraReal || d.fechaSiembra || d.fecha || '';
    var _hoyIsoRf = new Date().toISOString().slice(0, 10);
    var _sembradoActivo = !cicloCompleto && !!(
      (d.siembraRealizada && ((d.siembraRealizada.verano && d.siembraRealizada.verano.fecha) || (d.siembraRealizada.invierno && d.siembraRealizada.invierno.fecha))) ||
      (_fechaSiemAct && String(_fechaSiemAct).slice(0, 10) <= _hoyIsoRf)
    );
    if (cicloCompleto && finCiclo) {
      score += 14;
      razonesRemoto.push('🌾 ' + (finCiclo.cultivo || cultivoActivo || 'Cultivo') + ' completó ciclo (' + finCiclo.pctCiclo + '%) — registrar cosecha');
      if (accion.tipo === 'ok') accion = { label: 'Registrar cosecha', mod: 'cosecha', tipo: 'remoto' };
    } else if (_sembradoActivo && d.nutricionPlan && !d.ultimaResolucionNutricion) {
      score += 10;
      razonesRemoto.push('Fertilización planificada pendiente de confirmar');
      if (accion.tipo === 'ok') accion = { label: 'Confirmar nutrición', mod: 'nutricion', tipo: 'remoto' };
    }

    // 6. Telemetría satelital desactualizada en lote implantado
    var tieneSiembra = !!(d.fechaSiembra || d.fechaSiembraConf || d.siembraRealizada);
    var tienePoligono = !!(d.geojson && d.geojson.geometry) || (Array.isArray(d.polygon) && d.polygon.length > 2);
    if (tieneSiembra && tienePoligono && (ndviDias == null || ndviDias > 15)) {
      score += 8;
      razonesRemoto.push(ndviDias == null ? 'Sin escena Sentinel-2 descargada' : ('Escena Sentinel-2 con ' + ndviDias + ' días'));
      if (accion.tipo === 'ok') accion = { label: 'Actualizar satélite', mod: 'mapa', tipo: 'remoto' };
    }

    // 7. OTs enviadas sin confirmar ejecución
    var otsAbiertas = Array.isArray(d.ordenesTrabajo) ? d.ordenesTrabajo.filter(function (o) { return o && o.estado === 'enviada'; }) : [];
    if (otsAbiertas.length > 0) {
      var ot0 = otsAbiertas[0];
      var diasOt = _diasDesde(ot0.creadaAt);
      score += (diasOt != null && diasOt >= 2) ? 18 : 8;
      razonesRemoto.push('⏳ ' + otsAbiertas.length + ' OT pendiente' + (otsAbiertas.length > 1 ? 's' : '') + ' (' + ot0.id + ')');
      if (accion.tipo === 'ok') accion = { label: 'Confirmar OT', mod: 'bitacora', tipo: 'remoto' };
    }

    // 8. Guardia sanitaria ligera automática en flota (si no hubo corrida manual reciente)
    var clLive = lote && lote._climaPulvLive;
    if (clLive && !riesgoSanAltas.length && !riesgoPlAltas.length && tieneSiembra) {
      var cultLow = String(d.cultivo || ck.am_siembra_cultivo || '').toLowerCase();
      var mesAct = new Date().getMonth() + 1;
      if (cultLow.indexOf('ma') === 0 && (mesAct === 12 || mesAct <= 2) && isFinite(clLive.temp) && clLive.temp >= 23) {
        score += 12;
        razonesRemoto.push('🦟 Vigilar chicharrita / cogollero en Maíz tardío (' + Math.round(clLive.temp) + '°C)');
        if (accion.tipo === 'ok') accion = { label: 'Ver Plagas', mod: 'plagas', tipo: 'remoto' };
      } else if (isFinite(clLive.temp) && clLive.temp >= 20 && isFinite(clLive.hrPct) && clLive.hrPct >= 82) {
        score += 10;
        razonesRemoto.push('🍄 Condición predisponente a hongos (HR ' + Math.round(clLive.hrPct) + '% · ' + Math.round(clLive.temp) + '°C)');
        if (accion.tipo === 'ok') accion = { label: 'Ver Sanidad', mod: 'alerta-sanitaria', tipo: 'remoto' };
      }
    }

    var nivel = razonesVisita.length > 0 ? 'visita' : (razonesRemoto.length > 0 ? 'remoto' : 'ok');
    var razones = razonesVisita.concat(razonesRemoto);
    var motivo = razones.length
      ? razones[0]
      : (ndvi && ndviDias != null && ndviDias <= 12
        ? 'Satélite (' + ndviDias + 'd) y clima en rango — no hace falta viajar'
        : 'Sin alertas críticas — seguimiento remoto al día');

    var coords = focoGps || _coordsDeLote(lote);
    var mapsUrl = coords ? ('https://maps.google.com/?q=' + Number(coords.lat).toFixed(5) + ',' + Number(coords.lon).toFixed(5)) : '';
    var whatsappMsg = 'Hola! Desde AgroMotor te pido verificar el lote "' + (lote && lote.nombre || 'Lote') + '". ' +
      'Motivo: ' + motivo + '. ' +
      (mapsUrl ? ('Ubicación exacta: ' + mapsUrl + ' · ') : '') +
      '¿Me podés mandar 2 fotos del sector y confirmar estado/lluvia? Gracias!';

    return {
      loteId: lote ? lote.id : '',
      loteNombre: (lote && lote.nombre) || 'Lote',
      clienteNombre: (d.clienteNombre || '').trim(),
      cultivo: d.cultivo || ck.am_siembra_cultivo || '',
      nivel: nivel,
      score: Math.min(100, score),
      motivo: motivo,
      razones: razones,
      accion: accion,
      coords: coords,
      mapsUrl: mapsUrl,
      whatsappMsg: whatsappMsg,
      otsPendientes: otsAbiertas.length,
      climaPulv: clLive || null
    };
  }

  function evaluarFlota(lotes) {
    var lista = Array.isArray(lotes) ? lotes : (window.AM_LOTES || []);
    var resultados = lista.map(evaluarLote);
    var porId = {};
    var conteo = { total: resultados.length, visita: 0, remoto: 0, ok: 0, otsPendientes: 0, aptosPulv: 0, conClimaPulv: 0 };
    resultados.forEach(function (r) {
      porId[r.loteId] = r;
      conteo[r.nivel] = (conteo[r.nivel] || 0) + 1;
      conteo.otsPendientes += (r.otsPendientes || 0);
      if (r.climaPulv) { conteo.conClimaPulv++; if (r.climaPulv.estado === 'apto') conteo.aptosPulv++; }
    });
    var ordenados = resultados.slice().sort(function (a, b) {
      var rank = { visita: 0, remoto: 1, ok: 2 };
      if (rank[a.nivel] !== rank[b.nivel]) return rank[a.nivel] - rank[b.nivel];
      return b.score - a.score;
    });
    return {
      conteo: conteo,
      porId: porId,
      ordenados: ordenados,
      viajesEvitados: conteo.ok + conteo.remoto
    };
  }

  function badgeHtml(ev) {
    if (!ev) return '';
    var cfg = ev.nivel === 'visita'
      ? { cls: 'rf-badge-visita', ico: '🔴', txt: 'Visita / Verificación' }
      : ev.nivel === 'remoto'
        ? { cls: 'rf-badge-remoto', ico: '🟡', txt: 'Gestión remota' }
        : { cls: 'rf-badge-ok', ico: '🟢', txt: 'Sin novedad · No viajar' };
    return '<div class="rf-card-badge ' + cfg.cls + '" title="' + _esc(ev.motivo) + '">' +
      '<span>' + cfg.ico + ' ' + cfg.txt + '</span>' +
      (ev.nivel !== 'ok' ? '<em class="rf-card-motivo">' + _esc(ev.motivo) + '</em>' : '') +
      '</div>';
  }

  function renderPanel(lotes) {
    var fl = evaluarFlota(lotes);
    if (!fl.conteo.total) return '';
    var topPrioritarios = fl.ordenados.filter(function (r) { return r.nivel !== 'ok'; }).slice(0, 4);

    var html = '<div class="rf-panel" id="dl-radar-flota">';
    html += '<div class="rf-head">';
    html +=   '<div>';
    html +=     '<div class="rf-kicker">🛰️ RADAR DIARIO DE FLOTA · GESTIÓN REMOTA</div>';
    html +=     '<div class="rf-sub">' +
                  (fl.conteo.visita > 0
                    ? ('Solo <strong>' + fl.conteo.visita + ' de ' + fl.conteo.total + '</strong> lote(s) requieren verificación física hoy · <strong>' + fl.viajesEvitados + '</strong> se gestionan remoto.')
                    : ('<strong>0 visitas urgentes hoy</strong> · Todos tus ' + fl.conteo.total + ' lote(s) se gestionan desde AgroMotor.')) +
                '</div>';
    html +=   '</div>';
    html +=   '<button type="button" class="rf-sort-btn' + (_ordenarPorUrgencia ? ' active' : '') + '" onclick="window.amRadarToggleOrden&&window.amRadarToggleOrden()">' +
                (_ordenarPorUrgencia ? '↓ Ordenado por urgencia' : 'Orden original') +
              '</button>';
    html += '</div>';

    html += '<div class="rf-pills">';
    html += _pill('todos', '📋 Todos', fl.conteo.total, 'todos');
    html += _pill('visita', '🔴 Requiere visita', fl.conteo.visita, 'visita');
    html += _pill('remoto', '🟡 Gestión remota', fl.conteo.remoto, 'remoto');
    html += _pill('ok', '🟢 Sin novedad', fl.conteo.ok, 'ok');
    if (fl.conteo.conClimaPulv > 0) {
      html += '<span class="rf-pill" style="cursor:default;border-color:rgba(79,195,247,.35);color:#7DD3FC" title="Lotes con ventana apta de pulverización en este momento (viento y ΔT)"><span>💦 Aptos pulverizar hoy</span><strong>' + fl.conteo.aptosPulv + '/' + fl.conteo.conClimaPulv + '</strong></span>';
    }
    if (fl.conteo.otsPendientes > 0) {
      html += '<span class="rf-pill" style="cursor:default;border-color:rgba(216,177,91,.4);color:#F4D694" title="Órdenes de trabajo enviadas esperando confirmación de campo"><span>⏳ OTs pendientes</span><strong>' + fl.conteo.otsPendientes + '</strong></span>';
    }
    html += '</div>';

    if (topPrioritarios.length > 0) {
      html += '<div class="rf-agenda">';
      topPrioritarios.forEach(function (r) {
        var dot = r.nivel === 'visita' ? '🔴' : '🟡';
        html += '<div class="rf-row rf-row-' + r.nivel + '">';
        html +=   '<div class="rf-row-info">';
        html +=     '<div class="rf-row-title">' + dot + ' <strong>' + _esc(r.loteNombre) + '</strong>' +
                      (r.clienteNombre ? ' <span class="rf-row-cli">· ' + _esc(r.clienteNombre) + '</span>' : '') +
                    '</div>';
        html +=     '<div class="rf-row-motivo">' + _esc(r.motivo) + '</div>';
        html +=   '</div>';
        html +=   '<div class="rf-row-actions">';
        if (r.nivel === 'visita') {
          html += '<button type="button" class="rf-btn-wa" onclick="window.amRadarPedirFotoWhatsApp(\'' + _esc(r.loteId) + '\')" title="Pedir foto y chequeo por WhatsApp al encargado">📲 Pedir foto</button>';
        }
        html +=     '<button type="button" class="rf-btn-act" onclick="window.amRadarAbrirAccion(\'' + _esc(r.loteId) + '\',\'' + _esc(r.accion.mod) + '\')">' + _esc(r.accion.label) + ' →</button>';
        html +=   '</div>';
        html += '</div>';
      });
      html += '</div>';
    }
    html += '</div>';
    return html;
  }

  function _pill(id, label, count, cls) {
    var active = _filtroNivel === id ? ' active' : '';
    return '<button type="button" class="rf-pill rf-pill-' + cls + active + '" onclick="window.amRadarSetFiltro(\'' + id + '\')">' +
      '<span>' + label + '</span><strong>' + count + '</strong>' +
      '</button>';
  }

  window.amRadarEvaluarLote = evaluarLote;
  window.amRadarEvaluarFlota = evaluarFlota;
  window.amRadarBadgeHtml = badgeHtml;
  window.amRadarRenderPanel = renderPanel;
  window.amRadarGetFiltro = function () { return _filtroNivel; };
  window.amRadarGetOrden = function () { return _ordenarPorUrgencia; };

  window.amRadarSetFiltro = function (nivel) {
    _filtroNivel = nivel || 'todos';
    if (typeof window.dlRender === 'function') window.dlRender();
  };

  window.amRadarToggleOrden = function () {
    _ordenarPorUrgencia = !_ordenarPorUrgencia;
    if (typeof window.dlRender === 'function') window.dlRender();
  };

  window.amRadarAbrirAccion = function (loteId, mod) {
    if (loteId && typeof window.amSeleccionarLote === 'function') {
      window.amSeleccionarLote(loteId);
    }
    if (mod && mod !== 'lotes' && typeof window.switchMod === 'function') {
      window.switchMod(mod);
    } else if (loteId && typeof window.dlAbrirLote === 'function') {
      window.dlAbrirLote(loteId);
    }
  };

  window.amRadarPedirFotoWhatsApp = function (loteId) {
    var lotes = window.AM_LOTES || [];
    var lote = lotes.find(function (l) { return l.id === loteId; });
    if (!lote) return;
    var ev = evaluarLote(lote);
    var url = 'https://wa.me/?text=' + encodeURIComponent(ev.whatsappMsg);
    try { window.open(url, '_blank', 'noopener'); } catch (_) {}
  };
})();
