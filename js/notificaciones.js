// ════════════════════════════════════════════════════════
// AGROMOTOR — notificaciones.js  v2.0
// Centro de Alertas Proactivas Multi-Lote + Push Navegador + Parte Diario WA
// Escanea toda la flota (Sentinel-2, Agua/ECMWF, UDE Plagas/Sanidad,
// OTs pendientes, Ventana Pulverización y Desvío de Margen Real)
// ════════════════════════════════════════════════════════

(function () {
  'use strict';

  var LS_PERM       = 'am_notif_permiso';
  var LS_LAST_NOTIF = 'am_notif_ultima';
  var LS_SEEN_IDS   = 'am_notif_vistas';
  var CHECK_MS      = 60 * 1000;
  var ICON          = '/favicon.svg';

  function _ls(k) { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } }
  function _lsJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } }
  function _lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function permisoConcedido() {
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  }

  function solicitarPermiso(callback) {
    if (typeof Notification === 'undefined') { if (callback) callback(false); return; }
    if (Notification.permission === 'granted') { if (callback) callback(true); return; }
    if (Notification.permission === 'denied')  { if (callback) callback(false); return; }
    Notification.requestPermission(function (result) {
      _lsSet(LS_PERM, result);
      if (callback) callback(result === 'granted');
    });
  }

  function notifAlreadySent(id) {
    var vistas = _lsJSON(LS_SEEN_IDS) || [];
    return vistas.indexOf(id) !== -1;
  }

  function marcarVista(id) {
    var vistas = _lsJSON(LS_SEEN_IDS) || [];
    if (vistas.indexOf(id) === -1) vistas.push(id);
    if (vistas.length > 120) vistas = vistas.slice(-90);
    _lsSet(LS_SEEN_IDS, JSON.stringify(vistas));
  }

  function enviar(titulo, cuerpo, tag) {
    if (!permisoConcedido()) return;
    try {
      var n = new Notification(titulo, { body: cuerpo, icon: ICON, tag: tag || 'agromotor-alerta', silent: false });
      n.onclick = function () { try { window.focus(); } catch (_) {} n.close(); };
      _lsSet(LS_LAST_NOTIF, Date.now().toString());
    } catch (e) {
      console.warn('[AM Notif] Error enviando notificación:', e && e.message);
    }
  }

  // ── MOTOR PROACTIVO MULTI-LOTE ────────────────────────
  function evaluarAlertasFlota(lotesParam) {
    var lotes = Array.isArray(lotesParam) ? lotesParam : (Array.isArray(window.AM_LOTES) ? window.AM_LOTES : []);
    var alertas = [];
    var ahora = Date.now();

    lotes.forEach(function (lote) {
      if (!lote || lote.deleted_at) return;
      var ld = lote.data || {};
      var lNom = lote.nombre || 'Lote';
      var cult = ld.cultivo || '';
      var lId = String(lote.id || '');

      // 1. Sentinel-2: caída brusca de NDVI o focos GPS activos
      var ndvi = ld.ndviSeguimiento;
      if (ndvi) {
        var delta = ndvi.delta != null ? Number(ndvi.delta) : null;
        var focos = Array.isArray(ndvi.focos) ? ndvi.focos : [];
        if ((delta != null && isFinite(delta) && delta <= -0.10) || focos.length > 0) {
          alertas.push({
            id: 'sat-' + lId + '-' + (ndvi.fecha || ''),
            nivel: (delta != null && delta <= -0.12) ? 'critica' : 'preventiva',
            icono: '🛰️',
            loteId: lId,
            loteNombre: lNom,
            cultivo: cult,
            modulo: 'mapa',
            titulo: 'Anomalía satelital Sentinel-2',
            detalle: (delta != null ? ('Delta NDVI ' + delta.toFixed(2) + ' · ') : '') + (focos.length ? (focos.length + ' foco(s) GPS detectado(s)') : 'Revisar escena')
          });
        }
      }

      // 2. Agua útil crítica (<30%) o anegamiento/saturación
      var hyd = lote._hidricoLive && isFinite(Number(lote._hidricoLive.pct)) ? lote._hidricoLive : null;
      var hydAuto = ld.hydricAutomation || null;
      var pctAgua = hyd ? Math.round(Number(hyd.pct))
        : (hydAuto && isFinite(Number(hydAuto.current_pct != null ? hydAuto.current_pct : hydAuto.pct))
          ? Math.round(Number(hydAuto.current_pct != null ? hydAuto.current_pct : hydAuto.pct)) : null);

      if (hyd && hyd.saturado) {
        alertas.push({
          id: 'agua-sat-' + lId,
          nivel: 'critica',
          icono: '🌊',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'hidrico',
          titulo: 'Riesgo de anegamiento / saturación',
          detalle: 'Perfil por encima de capacidad de campo. Verificar tránsito y asfixia radicular.'
        });
      } else if (pctAgua != null && pctAgua < 30) {
        alertas.push({
          id: 'agua-low-' + lId + '-' + Math.floor(pctAgua / 10),
          nivel: pctAgua < 20 ? 'critica' : 'preventiva',
          icono: '💧',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'hidrico',
          titulo: 'Reserva hídrica baja (' + pctAgua + '%)',
          detalle: 'Agua útil por debajo del umbral de 30%. Evaluar impacto en rendimiento y fechas críticas.'
        });
      }

      // 3. Conteos a campo sobre UDE (Plagas / Enfermedades)
      var monPl = ld.plagasMonitoreo && typeof ld.plagasMonitoreo === 'object' ? Object.values(ld.plagasMonitoreo) : [];
      var plUde = monPl.filter(function (x) { return x && Number(x.valor) > 0 && /ude|crit|alto|supera/i.test(String(x.estado || '')); });
      if (plUde.length) {
        alertas.push({
          id: 'plaga-ude-' + lId + '-' + plUde.length,
          nivel: 'critica',
          icono: '🐛',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'plagas',
          titulo: 'Plaga sobre UDE (' + plUde.length + ')',
          detalle: plUde.slice(0, 2).map(function (x) { return (x.nombre || x.id) + ': ' + x.valor; }).join(' · ')
        });
      }
      var monSn = ld.sanidadMonitoreo && typeof ld.sanidadMonitoreo === 'object' ? Object.values(ld.sanidadMonitoreo) : [];
      var snUde = monSn.filter(function (x) { return x && Number(x.valor) > 0 && /ude|crit|alto|supera/i.test(String(x.estado || '')); });
      if (snUde.length) {
        alertas.push({
          id: 'san-ude-' + lId + '-' + snUde.length,
          nivel: 'critica',
          icono: '🦠',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'alerta-sanitaria',
          titulo: 'Enfermedad sobre umbral (' + snUde.length + ')',
          detalle: snUde.slice(0, 2).map(function (x) { return (x.nombre || x.id) + ': ' + x.valor + '%'; }).join(' · ')
        });
      }

      // 4. Órdenes de Trabajo pendientes sin confirmar
      var ots = Array.isArray(ld.ordenesTrabajo) ? ld.ordenesTrabajo : [];
      var otsPend = ots.filter(function (o) { return o && o.estado === 'enviada'; });
      if (otsPend.length) {
        var masVieja = otsPend[otsPend.length - 1];
        var horas = masVieja && masVieja.creadaEn ? Math.round((ahora - new Date(masVieja.creadaEn).getTime()) / 3600000) : 0;
        alertas.push({
          id: 'ot-pend-' + lId + '-' + otsPend.length,
          nivel: horas >= 48 ? 'preventiva' : 'oportunidad',
          icono: '📋',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'bitacora',
          titulo: otsPend.length + ' OT pendiente(s) de confirmar',
          detalle: 'Última: ' + (masVieja.id || 'OT') + (horas >= 24 ? (' · hace ' + Math.round(horas / 24) + ' d') : ' · enviada')
        });
      }

      // 5. Desvío negativo relevante en Margen Real vs Presupuesto
      var mr = ld.margenRealResumen;
      if (mr && isFinite(Number(mr.deltaHa)) && Number(mr.deltaHa) <= -50) {
        alertas.push({
          id: 'margen-dev-' + lId + '-' + Math.round(mr.deltaHa),
          nivel: Number(mr.deltaHa) <= -120 ? 'critica' : 'preventiva',
          icono: '💰',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'economia',
          titulo: 'Desvío de Margen Real (-USD ' + Math.abs(Math.round(mr.deltaHa)) + '/ha)',
          detalle: 'Real/Cierre USD ' + mr.margenRealHa + '/ha vs Plan USD ' + mr.margenPlanHa + '/ha.'
        });
      }

      // 6. Ventana óptima de pulverización en lote con malezas/alertas
      var pv = lote._climaPulvLive;
      var hayMalezas = Array.isArray(ld.malezasLote) && ld.malezasLote.length > 0;
      if (pv && /optimo|óptimo|buena/i.test(String(pv.estado || pv.label || '')) && (hayMalezas || plUde.length)) {
        alertas.push({
          id: 'pulv-ok-' + lId,
          nivel: 'oportunidad',
          icono: '💦',
          loteId: lId,
          loteNombre: lNom,
          cultivo: cult,
          modulo: 'pulverizacion',
          titulo: 'Ventana óptima de pulverización ahora',
          detalle: (pv.label || 'Condiciones óptimas') + ' · ideal para despachar OT de aplicación.'
        });
      }
    });

    // Ordenar: críticas -> preventivas -> oportunidades
    var peso = { critica: 0, preventiva: 1, oportunidad: 2 };
    alertas.sort(function (a, b) { return (peso[a.nivel] ?? 9) - (peso[b.nivel] ?? 9); });

    return {
      alertas: alertas,
      conteo: {
        total: alertas.length,
        criticas: alertas.filter(function (a) { return a.nivel === 'critica'; }).length,
        preventivas: alertas.filter(function (a) { return a.nivel === 'preventiva'; }).length,
        oportunidades: alertas.filter(function (a) { return a.nivel === 'oportunidad'; }).length
      }
    };
  }

  function chequearAlertas() {
    // 1. Alertas legacy en localStorage
    var alertas = _lsJSON('am_alertas_activas');
    if (Array.isArray(alertas)) {
      alertas.forEach(function (a) {
        var sv = a.severidad || 'info';
        var msg = a.mensaje || a.msg || '';
        if (!msg || (sv !== 'critica' && sv !== 'advertencia')) return;
        var id = sv + ':' + msg.slice(0, 40).replace(/[^a-z0-9]/gi, '').toLowerCase();
        if (notifAlreadySent(id)) return;
        enviar((sv === 'critica' ? '🚨' : '⚠️') + ' AGROMOTOR · ' + (_ls('am_lote_nombre') || 'Lote activo'), msg.slice(0, 120), 'am-alerta-' + id.slice(0, 20));
        marcarVista(id);
      });
    }
    // 2. Alertas proactivas multi-lote críticas
    var fl = evaluarAlertasFlota();
    fl.alertas.filter(function (a) { return a.nivel === 'critica'; }).slice(0, 3).forEach(function (a) {
      if (notifAlreadySent(a.id)) return;
      enviar(a.icono + ' AGROMOTOR · ' + a.loteNombre, a.titulo + ' — ' + a.detalle, 'am-fl-' + a.id.slice(0, 24));
      marcarVista(a.id);
    });
  }

  function chequearEstresHidrico() {
    var dias = parseInt(_ls('am_hidrico_dias_estres'), 10) || 0;
    if (dias < 7) return;
    var id = 'estres-hidrico-' + Math.floor(dias / 5);
    if (notifAlreadySent(id)) return;
    var cultivo = _ls('am_siembra_cultivo') || 'cultivo';
    var lote = _ls('am_lote_nombre') || 'Lote activo';
    enviar('💧 AGROMOTOR · Estrés hídrico · ' + lote, cultivo + ': ' + dias + ' días en estrés hídrico.', 'am-estres-' + id);
    marcarVista(id);
  }

  function correrChequeos() {
    renderBtnNotif();
    if (!permisoConcedido()) return;
    chequearAlertas();
    chequearEstresHidrico();
  }

  // ── UI: BADGE + MODAL CENTRO DE ALERTAS v2 ────────────
  function renderBtnNotif() {
    var fl = evaluarAlertasFlota();
    var n = fl.conteo.criticas + fl.conteo.preventivas;
    var badgeHtml = n > 0 ? ' <span class="am-notif-badge' + (fl.conteo.criticas > 0 ? ' is-crit' : '') + '">' + n + '</span>' : '';

    ['am-btn-notif', 'dl-btn-alertas'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = '🔔 Alertas' + badgeHtml;
      el.disabled = false;
    });
  }

  function irAAlerta(loteId, modulo) {
    cerrarCentroAlertas();
    if (loteId && typeof window.amSeleccionarLote === 'function') {
      try { window.amSeleccionarLote(loteId); } catch (_) {}
    }
    setTimeout(function () {
      if (modulo === 'economia') window.AM_ECO_MODO_INICIAL = 'real';
      if (typeof window.dlAbrirModulo === 'function') window.dlAbrirModulo(modulo);
      else if (typeof window.irAModulo === 'function') window.irAModulo(modulo);
    }, 80);
  }

  function compartirParteAlertasWA() {
    var fl = evaluarAlertasFlota();
    var fecha = new Date().toLocaleDateString('es-AR');
    var lines = [
      '🔔 *PARTE DIARIO DE ALERTAS — AgroMotor* (' + fecha + ')',
      '📊 ' + fl.conteo.criticas + ' crítica(s) · ' + fl.conteo.preventivas + ' preventiva(s) · ' + fl.conteo.oportunidades + ' oportunidad(es)',
      ''
    ];
    if (!fl.alertas.length) {
      lines.push('🟢 Toda la cartera sin alertas críticas hoy.');
    } else {
      fl.alertas.slice(0, 12).forEach(function (a) {
        var sem = a.nivel === 'critica' ? '🔴' : a.nivel === 'preventiva' ? '🟡' : '🟢';
        lines.push(sem + ' *' + a.loteNombre + '*' + (a.cultivo ? (' (' + a.cultivo + ')') : '') + ' — ' + a.titulo);
        lines.push('   ' + a.detalle);
      });
    }
    lines.push('', '_Generado desde AgroMotor · Centro de Alertas Proactivas_');
    try { window.open('https://wa.me/?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener'); } catch (_) {}
  }

  function cerrarCentroAlertas() {
    var old = document.getElementById('am-alertas-modal');
    if (old) old.remove();
  }

  function abrirCentroAlertas() {
    cerrarCentroAlertas();
    var fl = evaluarAlertasFlota();
    var perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    var pushBtn = perm === 'granted'
      ? '<span class="am-al-pill is-ok">✅ Push navegador activo</span>'
      : perm === 'denied'
        ? '<span class="am-al-pill is-bad">🔕 Push bloqueado en navegador</span>'
        : perm === 'default'
          ? '<button type="button" class="am-al-btn" onclick="window.amActivarNotificaciones()">🔔 Activar avisos push</button>'
          : '';

    var listHtml = fl.alertas.length
      ? fl.alertas.map(function (a) {
          var cls = a.nivel === 'critica' ? 'is-crit' : a.nivel === 'preventiva' ? 'is-prev' : 'is-op';
          return '<div class="am-al-item ' + cls + '">' +
            '<div class="am-al-ico">' + a.icono + '</div>' +
            '<div class="am-al-body">' +
              '<div class="am-al-top"><strong>' + _esc(a.loteNombre) + '</strong>' + (a.cultivo ? (' · <span>' + _esc(a.cultivo) + '</span>') : '') + '</div>' +
              '<div class="am-al-ttl">' + _esc(a.titulo) + '</div>' +
              '<div class="am-al-det">' + _esc(a.detalle) + '</div>' +
            '</div>' +
            '<button type="button" class="am-al-go" onclick="window.amAlertaIr(\'' + _esc(a.loteId) + '\',\'' + _esc(a.modulo) + '\')">Ver →</button>' +
          '</div>';
        }).join('')
      : '<div class="am-al-empty">🟢 Toda tu cartera está sin anomalías críticas hoy.</div>';

    var ov = document.createElement('div');
    ov.id = 'am-alertas-modal';
    ov.className = 'am-cli-overlay';
    ov.innerHTML =
      '<div class="am-cli-box" style="max-width:640px">' +
        '<div class="am-cli-head">' +
          '<div><strong>🔔 Centro de Alertas Proactivas</strong><small>' + fl.conteo.criticas + ' crítica(s) · ' + fl.conteo.preventivas + ' preventiva(s) · ' + fl.conteo.oportunidades + ' oportunidad(es)</small></div>' +
          '<button type="button" onclick="window.amCerrarCentroAlertas()" title="Cerrar">✕</button>' +
        '</div>' +
        '<div class="am-cli-body">' +
          '<div style="display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;justify-content:space-between;margin-bottom:.85rem">' +
            '<div style="display:flex;gap:.35rem;flex-wrap:wrap">' +
              '<span class="am-al-pill is-bad">🔴 ' + fl.conteo.criticas + ' Críticas</span>' +
              '<span class="am-al-pill is-warn">🟡 ' + fl.conteo.preventivas + ' Preventivas</span>' +
              '<span class="am-al-pill is-ok">🟢 ' + fl.conteo.oportunidades + ' Oportunidades</span>' +
            '</div>' +
            '<div style="display:flex;gap:.4rem;flex-wrap:wrap">' +
              pushBtn +
              '<button type="button" class="am-al-btn is-wa" onclick="window.amCompartirParteAlertasWA()">📲 Parte Diario WA</button>' +
            '</div>' +
          '</div>' +
          '<div class="am-al-list">' + listHtml + '</div>' +
        '</div>' +
      '</div>';
    ov.addEventListener('click', function (e) { if (e.target === ov) cerrarCentroAlertas(); });
    document.body.appendChild(ov);
  }

  window.amActivarNotificaciones = function () {
    solicitarPermiso(function (ok) {
      renderBtnNotif();
      if (ok) {
        enviar('✅ AGROMOTOR · Alertas proactivas activas', 'Recibirás avisos críticos de Sentinel-2, agua, plagas y OTs.', 'am-welcome');
        if (typeof window.amToast === 'function') window.amToast('🔔 Alertas push del navegador activadas', 'ok');
        setTimeout(correrChequeos, 800);
        if (document.getElementById('am-alertas-modal')) abrirCentroAlertas();
      } else if (typeof window.amToast === 'function') {
        window.amToast('El navegador bloqueó el permiso de notificaciones.', 'error');
      }
    });
  };

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(renderBtnNotif, 1000);
      if (permisoConcedido()) {
        setTimeout(correrChequeos, 2500);
        setInterval(correrChequeos, CHECK_MS);
      } else {
        setInterval(renderBtnNotif, CHECK_MS);
      }
      window.addEventListener('storage', function (e) {
        if (['am_alertas_activas', 'am_hidrico_dias_estres'].indexOf(e.key) !== -1) {
          setTimeout(correrChequeos, 500);
        }
      });
      document.addEventListener('am:alertas-actualizadas', function () {
        setTimeout(correrChequeos, 400);
      });
    });
  }

  window.amEvaluarAlertasFlota = evaluarAlertasFlota;
  window.amAbrirCentroAlertas = abrirCentroAlertas;
  window.amCerrarCentroAlertas = cerrarCentroAlertas;
  window.amCompartirParteAlertasWA = compartirParteAlertasWA;
  window.amAlertaIr = irAAlerta;
  window.amNotifRenderBtn = renderBtnNotif;
  window.amNotifChequear = correrChequeos;
})();
