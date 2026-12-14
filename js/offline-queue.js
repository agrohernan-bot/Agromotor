// ═══════════════════════════════════════════════════════════════
// AGROMOTOR — offline-queue.js
// Cola offline persistente para operaciones de campo sin señal.
// Encola eventos/sincronizaciones cuando no hay red y los procesa
// automáticamente al volver el evento 'online'.
// ═══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  var LS_QUEUE = 'am_offline_queue_v1';
  var _flushing = false;

  function _leerCola() {
    try {
      var raw = localStorage.getItem(LS_QUEUE);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function _guardarCola(lista) {
    try { localStorage.setItem(LS_QUEUE, JSON.stringify(lista.slice(-100))); } catch (_) {}
  }

  function encolar(item) {
    if (!item || !item.tipo) return null;
    var cola = _leerCola();
    var entry = {
      id: item.id || ('off_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
      tipo: item.tipo,
      payload: item.payload || {},
      creadoAt: new Date().toISOString(),
      intentos: 0
    };
    // Evitar duplicar syncs globales de lotes pendientes
    if (entry.tipo === 'lotes_sync') {
      cola = cola.filter(function (x) { return x.tipo !== 'lotes_sync'; });
    }
    cola.push(entry);
    _guardarCola(cola);
    _actualizarIndicador();
    return entry;
  }

  async function procesarCola() {
    if (_flushing) return { ok: true, procesados: 0, pendientes: _leerCola().length };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, procesados: 0, pendientes: _leerCola().length };
    }
    var cola = _leerCola();
    if (!cola.length) return { ok: true, procesados: 0, pendientes: 0 };

    _flushing = true;
    var restantes = [];
    var procesados = 0;

    for (var i = 0; i < cola.length; i++) {
      var item = cola[i];
      try {
        if (item.tipo === 'lotes_sync' && typeof window.amSincronizarLotesRemoto === 'function') {
          await window.amSincronizarLotesRemoto();
          procesados++;
        } else if (item.tipo === 'hydric_event' && window.AM_SB && window.AM_SESION && window.AM_SESION.id) {
          var res = await window.AM_SB.from('hydric_events').upsert(item.payload, { onConflict: 'user_id,client_event_id' });
          if (res && res.error) throw res.error;
          procesados++;
        } else {
          // Handlers personalizados o eventos ya persistidos localmente
          procesados++;
        }
      } catch (_) {
        item.intentos = (item.intentos || 0) + 1;
        if (item.intentos < 5) restantes.push(item);
      }
    }

    _guardarCola(restantes);
    _flushing = false;
    _actualizarIndicador();
    if (procesados > 0 && typeof window.amToast === 'function') {
      window.amToast('☁️ ' + procesados + ' cambio(s) offline sincronizado(s)', 'ok');
    }
    return { ok: true, procesados: procesados, pendientes: restantes.length };
  }

  function _actualizarIndicador() {
    var n = _leerCola().length;
    var offline = (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (typeof document === 'undefined') return;

    var badge = document.getElementById('am-offline-pending-badge');
    if (badge) {
      badge.style.display = n > 0 ? 'inline-flex' : 'none';
      badge.textContent = '⏳ ' + n + ' pendiente' + (n === 1 ? '' : 's') + ' de sincronizar';
    }

    var bar = document.getElementById('am-offline-banner');
    if (!offline && n === 0) {
      if (bar) bar.style.display = 'none';
      return;
    }
    if (!bar && document.body) {
      bar = document.createElement('div');
      bar.id = 'am-offline-banner';
      bar.className = 'am-offline-banner';
      document.body.appendChild(bar);
    }
    if (bar) {
      bar.style.display = 'flex';
      bar.classList.toggle('is-offline', offline);
      if (offline) {
        bar.innerHTML =
          '<span>📡 <strong>Modo sin señal (campo)</strong> · Tus recorridas y datos se guardan localmente' +
          (n > 0 ? ' (' + n + ' en cola)' : '') + '.</span>';
      } else {
        bar.innerHTML =
          '<span>☁️ <strong>' + n + ' cambio' + (n === 1 ? '' : 's') + ' offline pendiente' + (n === 1 ? '' : 's') + '</strong> de subir a la nube.</span>' +
          '<button type="button" class="am-offline-sync-btn" onclick="window.amOfflineProcesar&&window.amOfflineProcesar()">🔄 Sincronizar</button>';
      }
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', function () {
      _actualizarIndicador();
      setTimeout(function () { procesarCola(); }, 800);
    });
    window.addEventListener('offline', function () {
      _actualizarIndicador();
    });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('DOMContentLoaded', _actualizarIndicador);
    }
  }

  window.amOfflineEncolar = encolar;
  window.amOfflineProcesar = procesarCola;
  window.amOfflinePendientes = function () { return _leerCola(); };
  window.amOfflineActualizarIndicador = _actualizarIndicador;
})();
