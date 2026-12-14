// ════════════════════════════════════════════════════════════════════
// AGROMOTOR — clientes.js  v2.0
// Catálogo Ejecutivo de Clientes / Productores + Auto-hidratación Nube
// · KPIs en vivo por cliente (lotes, ha, semáforo, OTs, Margen USD)
// · Reporte Consolidado Multi-Lote v2 (PDF WinAnsi + WhatsApp)
// · Filtro 1-clic a Mis Lotes + Parte Semanal de Lote
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';

  var LEGACY_KEY = 'am_clientes_v1';
  var KEY_PREFIX = 'am_clientes_v1_';
  window.AM_CLIENTES = window.AM_CLIENTES || [];
  var _cliSearchQuery = '';

  function uidActual() {
    try {
      if (window.AM_SESION && window.AM_SESION.id) return String(window.AM_SESION.id);
      if (window.AM_SESION && window.AM_SESION.uid) return String(window.AM_SESION.uid);
      if (window.AM_SESION && window.AM_SESION.user && window.AM_SESION.user.id) return String(window.AM_SESION.user.id);
      var raw = localStorage.getItem('am_sesion');
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.id) return String(s.id);
        if (s && s.uid) return String(s.uid);
        if (s && s.user && s.user.id) return String(s.user.id);
      }
    } catch (_) {}
    return '';
  }

  function clientesKey() {
    var uid = uidActual();
    return uid ? KEY_PREFIX + uid : LEGACY_KEY;
  }

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function escAttr(s) {
    return esc(s).replace(/'/g, '&#39;');
  }

  function cleanPdf(s) {
    return String(s == null ? '' : s)
      .replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, '')
      .replace(/[·•]/g, '-')
      .replace(/—|–|−/g, '-')
      .replace(/₂/g, '2')
      .replace(/Δ/g, 'Delta')
      .trim();
  }

  function guardarClientes() {
    try { localStorage.setItem(clientesKey(), JSON.stringify(window.AM_CLIENTES || [])); } catch (_) {}
  }

  // Auto-hidrata clientes faltantes a partir de lotes sincronizados en la nube (PC <-> celular)
  function reconstruirDesdeLotes() {
    var lotes = Array.isArray(window.AM_LOTES) ? window.AM_LOTES : [];
    if (!lotes.length) return false;
    var changed = false;
    lotes.forEach(function (l) {
      var d = (l && l.data) || {};
      var nom = String(d.clienteNombre || '').trim();
      var cid = String(d.clienteId || '').trim();
      if (!nom) return;
      var normNom = nom.toLowerCase();
      var existe = window.AM_CLIENTES.some(function (c) {
        return c && ((cid && c.id === cid) || String(c.nombre || '').trim().toLowerCase() === normNom);
      });
      if (!existe) {
        window.AM_CLIENTES.push({
          id: cid || ('cli_sync_' + normNom.replace(/[^a-z0-9]+/g, '_')),
          nombre: nom,
          empresa: '',
          email: '',
          telefono: '',
          notas: 'Reconstruido automáticamente desde lotes en nube',
          ts: Date.now()
        });
        changed = true;
      }
    });
    if (changed) guardarClientes();
    return changed;
  }

  function cargarClientes() {
    var key = clientesKey();
    try {
      var raw = localStorage.getItem(key);
      if (!raw && key !== LEGACY_KEY) {
        raw = localStorage.getItem(LEGACY_KEY);
        if (raw) localStorage.setItem(key, raw);
      }
      window.AM_CLIENTES = raw ? (JSON.parse(raw) || []) : [];
    } catch (_) {
      window.AM_CLIENTES = [];
    }
    if (!Array.isArray(window.AM_CLIENTES)) window.AM_CLIENTES = [];
    reconstruirDesdeLotes();
    return window.AM_CLIENTES;
  }

  function clientePorId(id) {
    return (window.AM_CLIENTES || []).find(function (c) { return c && c.id === id; }) || null;
  }

  function sincronizarLotesCliente(clienteId) {
    var cli = clientePorId(clienteId);
    var changed = false;
    (window.AM_LOTES || []).forEach(function (lote) {
      var d = lote.data || {};
      if (d.clienteId !== clienteId) return;
      lote.data = d;
      d.clienteNombre = cli ? cli.nombre : '';
      if (!cli) d.clienteId = '';
      changed = true;
    });
    if (changed && typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  }

  window.amClienteOptions = function (clienteIdActual) {
    cargarClientes();
    var opts = ['<option value="">Sin cliente asignado</option>'];
    (window.AM_CLIENTES || []).slice().sort(function (a, b) {
      return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
    }).forEach(function (c) {
      var sel = c.id === clienteIdActual ? ' selected' : '';
      opts.push('<option value="' + escAttr(c.id) + '"' + sel + '>' + esc(c.nombre) + '</option>');
    });
    opts.push('<option value="__nuevo__">+ Nuevo cliente...</option>');
    return opts.join('');
  };

  function construirResumenCliente(clienteId) {
    cargarClientes();
    var cli = clientePorId(clienteId);
    if (!cli) return null;
    var todos = Array.isArray(window.AM_LOTES) ? window.AM_LOTES : [];
    var lotesCli = todos.filter(function (l) {
      var d = (l && l.data) || {};
      return d.clienteId === cli.id || (d.clienteNombre && d.clienteNombre.trim().toLowerCase() === cli.nombre.trim().toLowerCase());
    });
    var totalHa = 0;
    var margenTotalUsd = 0;
    var totalOtsPendientes = 0;
    var lotesCriticos = 0, lotesRemotos = 0, lotesOk = 0;

    var filas = lotesCli.map(function (l) {
      var d = l.data || {};
      var ck = d.calcKeys || {};
      var ha = parseFloat(d.superficie || d.ha || 0) || 0;
      totalHa += ha;
      var ev = typeof window.amRadarEvaluarLote === 'function' ? window.amRadarEvaluarLote(l) : null;
      var sem = ev ? ev.nivel : 'ok';
      if (sem === 'visita') lotesCriticos++;
      else if (sem === 'remoto') lotesRemotos++;
      else lotesOk++;

      var ndvi = d.ndviSeguimiento;
      var ndviVal = ndvi && ndvi.mean != null ? Number(ndvi.mean).toFixed(2)
        : (ndvi && ndvi.estadisticas && ndvi.estadisticas.mean != null ? Number(ndvi.estadisticas.mean).toFixed(2) : '—');
      var ndmiVal = ndvi && ndvi.ndmi != null ? Number(ndvi.ndmi).toFixed(2) : null;

      var hydLive = l && l._hidricoLive && isFinite(Number(l._hidricoLive.pct)) ? Math.round(Number(l._hidricoLive.pct)) : null;
      var hydAutoPct = d.hydricAutomation && isFinite(Number(d.hydricAutomation.current_pct != null ? d.hydricAutomation.current_pct : d.hydricAutomation.pct))
        ? Math.round(Number(d.hydricAutomation.current_pct != null ? d.hydricAutomation.current_pct : d.hydricAutomation.pct)) : null;
      var aguaMm = parseFloat(ck.am_hidrico_agua_actual_mm);
      var aguaCC = parseFloat(ck.am_hidrico_cap_max_mm);
      var aguaPct = hydLive != null ? (hydLive + '%')
        : (hydAutoPct != null ? (hydAutoPct + '%')
          : (isFinite(aguaMm) && isFinite(aguaCC) && aguaCC > 0 ? Math.round((aguaMm / aguaCC) * 100) + '%' : '—'));

      var otsAbiertas = Array.isArray(d.ordenesTrabajo) ? d.ordenesTrabajo.filter(function (o) { return o && o.estado === 'enviada'; }).length : 0;
      totalOtsPendientes += otsAbiertas;

      var ucTxt = (d.ultimaCosecha && d.ultimaCosecha.rindeTha) ? (d.ultimaCosecha.cultivo + ' ' + Number(d.ultimaCosecha.rindeTha).toFixed(1) + ' t/ha') : '';

      // Métricas v2: Margen Bruto Real / Plan, Huella CO₂, Malezas
      var mr = d.margenRealResumen;
      var ep = d.economiaPlan;
      var margenHa = (mr && isFinite(Number(mr.margenRealHa))) ? Math.round(Number(mr.margenRealHa))
        : (ep && isFinite(Number(ep.resNetoDisp)) ? Math.round(Number(ep.resNetoDisp)) : null);
      var filaMargenTot = (margenHa != null && ha > 0) ? Math.round(margenHa * ha) : 0;
      margenTotalUsd += filaMargenTot;

      var hc = d.huellaCarbono;
      var huellaTon = (hc && isFinite(Number(hc.brutaTon))) ? Math.round(Number(hc.brutaTon)) : null;
      var aptoIscc = !!(hc && hc.aptoIscc);
      var malezasN = Array.isArray(d.malezasLote) ? d.malezasLote.length : 0;

      return {
        id: l.id,
        nombre: l.nombre || 'Lote',
        cultivo: d.cultivo || ck.am_siembra_cultivo || 'Sin definir',
        etapa: ck.am_fen_etapa_hoy || (d.seguimientoResumen && d.seguimientoResumen.etapa) || '—',
        ha: ha,
        aguaPct: aguaPct,
        ndvi: ndviVal,
        ndmi: ndmiVal,
        semaforo: sem,
        motivo: ev ? ev.motivo : 'Seguimiento al día',
        accion: ev && ev.accion ? ev.accion.label : '',
        otsPendientes: otsAbiertas,
        ultimaCosecha: ucTxt,
        climaPulv: (l && l._climaPulvLive && l._climaPulvLive.label) ? l._climaPulvLive.label : '',
        margenHa: margenHa,
        margenTotalUsd: filaMargenTot,
        huellaTon: huellaTon,
        aptoIscc: aptoIscc,
        malezasN: malezasN
      };
    });

    return {
      cliente: cli,
      fecha: new Date().toLocaleDateString('es-AR'),
      totalLotes: filas.length,
      totalHa: Math.round(totalHa * 10) / 10,
      margenTotalUsd: Math.round(margenTotalUsd),
      totalOtsPendientes: totalOtsPendientes,
      lotesCriticos: lotesCriticos,
      lotesRemotos: lotesRemotos,
      lotesOk: lotesOk,
      filas: filas
    };
  }
  window.amClienteConstruirResumen = construirResumenCliente;

  function renderLista() {
    var q = _cliSearchQuery.trim().toLowerCase();
    var lista = (window.AM_CLIENTES || []).filter(function (c) {
      if (!c) return false;
      if (!q) return true;
      return (String(c.nombre || '') + ' ' + String(c.empresa || '') + ' ' + String(c.email || '') + ' ' + String(c.telefono || '')).toLowerCase().includes(q);
    });
    if (!lista.length) {
      return '<p class="am-cli-empty">' + (q ? 'Sin clientes que coincidan con la búsqueda.' : 'No hay clientes registrados todavía.') + '</p>';
    }

    return lista.map(function (c) {
      var res = construirResumenCliente(c.id);
      var meta = [c.empresa, c.telefono, c.email].filter(Boolean).map(esc).join(' · ');
      var semPill = '';
      if (res && res.totalLotes > 0) {
        if (res.lotesCriticos > 0) semPill = '<span class="am-cli-kpi is-bad">🔴 ' + res.lotesCriticos + ' visita</span>';
        else if (res.lotesRemotos > 0) semPill = '<span class="am-cli-kpi is-warn">🟡 ' + res.lotesRemotos + ' remoto</span>';
        else semPill = '<span class="am-cli-kpi is-ok">🟢 Al día</span>';
      }
      var kpiHtml = res
        ? '<div class="am-cli-kpis">' +
            '<span class="am-cli-kpi">📂 ' + res.totalLotes + ' lote' + (res.totalLotes === 1 ? '' : 's') + '</span>' +
            '<span class="am-cli-kpi is-gold">📐 ' + res.totalHa + ' ha</span>' +
            semPill +
            (res.totalOtsPendientes > 0 ? '<span class="am-cli-kpi is-warn">📋 ' + res.totalOtsPendientes + ' OT</span>' : '') +
            (res.margenTotalUsd !== 0 ? '<span class="am-cli-kpi ' + (res.margenTotalUsd > 0 ? 'is-ok' : 'is-bad') + '">💰 USD ' + res.margenTotalUsd.toLocaleString('es-AR') + '</span>' : '') +
          '</div>'
        : '';

      return (
        '<div class="am-cli-item">' +
          '<div class="am-cli-info">' +
            '<strong>' + esc(c.nombre) + '</strong>' +
            (meta ? '<span class="am-cli-meta">' + meta + '</span>' : '') +
            kpiHtml +
          '</div>' +
          '<div class="am-cli-actions">' +
            (res && res.totalLotes > 0
              ? '<button type="button" class="am-cli-btn is-filter" onclick="amClienteVerLotes(\'' + escAttr(c.id) + '\')" title="Filtrar Mis Lotes por este cliente">🔍 Lotes</button>'
              : '') +
            '<button type="button" class="am-cli-btn is-wa" onclick="amClienteEnviarResumenWhatsApp(\'' + escAttr(c.id) + '\')" title="Enviar resumen consolidado por WhatsApp">📲 WA</button>' +
            '<button type="button" class="am-cli-btn is-pdf" onclick="amClienteExportarResumenPDF(\'' + escAttr(c.id) + '\')" title="Descargar PDF ejecutivo de todos los lotes">📄 PDF</button>' +
            '<button type="button" class="am-cli-btn" onclick="amClienteEditar(\'' + escAttr(c.id) + '\')">✏️</button>' +
            '<button type="button" class="am-cli-btn is-del" onclick="amClienteEliminar(\'' + escAttr(c.id) + '\')">🗑️</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  window.amClienteVerLotes = function (clienteId) {
    var cli = clientePorId(clienteId);
    if (!cli) return;
    window.amCerrarModalClientes();
    if (typeof window.dlVolverNueva === 'function') window.dlVolverNueva();
    setTimeout(function () {
      if (typeof window._dlFiltrar === 'function') window._dlFiltrar(cli.nombre);
    }, 60);
  };

  window.amClienteBuscar = function (q) {
    _cliSearchQuery = String(q || '');
    var lista = document.getElementById('am-cli-lista');
    if (lista) lista.innerHTML = renderLista();
    actualizarHeaderClientes();
  };

  function normalizarTelefonoWA(raw) {
    var d = String(raw || '').replace(/[^\d]/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.indexOf('0') === 0) d = d.slice(1);
    if (d.length === 10 && d.indexOf('54') !== 0) return '549' + d;
    if (d.length === 12 && d.indexOf('54') === 0 && d.indexOf('549') !== 0) return '549' + d.slice(2);
    return d;
  }

  function actualizarHeaderClientes() {
    var el = document.getElementById('am-cli-head-meta');
    if (!el) return;
    var totalHaAll = 0;
    var lotesAsig = 0;
    (window.AM_CLIENTES || []).forEach(function (c) {
      var r = construirResumenCliente(c.id);
      if (r) { totalHaAll += r.totalHa; lotesAsig += r.totalLotes; }
    });
    el.textContent = (window.AM_CLIENTES || []).length + ' cliente(s) · ' + lotesAsig + ' lote(s) · ' + (Math.round(totalHaAll * 10) / 10) + ' ha gestionadas';
  }

  window.amClienteEnviarResumenWhatsApp = function (clienteId) {
    var r = construirResumenCliente(clienteId);
    if (!r) return;
    var tel = normalizarTelefonoWA(r.cliente.telefono);
    if (!r.filas.length) {
      if (!tel) {
        if (typeof window.amToast === 'function') window.amToast('Este cliente no tiene lotes ni teléfono WhatsApp cargado.', 'error');
        return;
      }
      var saludo = [
        '🌾 Hola *' + r.cliente.nombre + '*, te escribo desde AgroMotor para coordinar el seguimiento agronómico' + (r.cliente.empresa ? (' de ' + r.cliente.empresa) : '') + '.',
        '',
        '_Enviado desde AgroMotor · Monitoreo Remoto Profesional_'
      ].join('\n');
      try { window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(saludo), '_blank', 'noopener'); } catch (_) {}
      return;
    }
    var lines = [
      '🌾 *RESUMEN AGRONÓMICO — ' + r.cliente.nombre + '* (' + r.fecha + ')',
      '📊 *Cartera:* ' + r.totalLotes + ' lote(s) · ' + r.totalHa + ' ha' +
        (r.margenTotalUsd ? (' · Margen est. USD ' + r.margenTotalUsd.toLocaleString('es-AR')) : ''),
      ''
    ];
    r.filas.forEach(function (f) {
      var ico = f.semaforo === 'visita' ? '🔴' : f.semaforo === 'remoto' ? '🟡' : '🟢';
      lines.push(ico + ' *' + f.nombre + '* (' + f.cultivo + (f.ha ? ', ' + f.ha + ' ha' : '') + ')');
      lines.push('   Etapa: ' + f.etapa + ' · Agua: ' + f.aguaPct + ' · NDVI: ' + f.ndvi + (f.ndmi ? (' · NDMI: ' + f.ndmi) : ''));
      var extraV2 = [];
      if (f.margenHa != null) extraV2.push('Margen: USD ' + f.margenHa + '/ha');
      if (f.huellaTon != null) extraV2.push('CO₂: ' + f.huellaTon + ' kg/t' + (f.aptoIscc ? ' (ISCC ✓)' : ''));
      if (f.malezasN > 0) extraV2.push(f.malezasN + ' maleza(s)');
      if (extraV2.length) lines.push('   ' + extraV2.join(' · '));
      lines.push('   Estado: ' + f.motivo + (f.otsPendientes ? (' · ⏳ ' + f.otsPendientes + ' OT pendiente(s)') : '') + (f.ultimaCosecha ? (' · Últ. cosecha: ' + f.ultimaCosecha) : ''));
    });
    lines.push('', '_Generado desde AgroMotor · Monitoreo Remoto Profesional_');
    try { window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener'); } catch (_) {}
  };

  window.amClienteExportarResumenPDF = function (clienteId) {
    var r = construirResumenCliente(clienteId);
    if (!r || !r.filas.length) {
      if (typeof window.amToast === 'function') window.amToast('Este cliente todavía no tiene lotes asignados.', 'error');
      return;
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
      if (typeof window.amToast === 'function') window.amToast('jsPDF no disponible aún.', 'error');
      return;
    }
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'mm', format: 'a4' });
    var prof = window.AM_PERFIL || window.AM_SESION || {};
    var ingNom = prof.nombre_completo || prof.nombre || 'Ingeniero Agronomo';
    var mat = prof.matricula || '';

    doc.setFillColor(12, 26, 17);
    doc.rect(0, 0, 210, 38, 'F');
    doc.setTextColor(253, 250, 245);
    doc.setFontSize(16);
    doc.text(cleanPdf('RESUMEN EJECUTIVO DE LOTES - ' + r.cliente.nombre), 14, 14);
    doc.setFontSize(9.5);
    doc.setTextColor(232, 184, 75);
    doc.text(cleanPdf(r.totalLotes + ' lote(s) | ' + r.totalHa + ' ha totales' + (r.margenTotalUsd ? (' | Margen est.: USD ' + r.margenTotalUsd.toLocaleString('es-AR')) : '') + ' | ' + r.fecha), 14, 23);
    doc.setTextColor(175, 208, 186);
    doc.setFontSize(8.5);
    doc.text(cleanPdf('Ing. Agr. ' + ingNom + (mat ? ' - Mat. ' + mat : '') + ' - AgroMotor'), 14, 31);

    var y = 47;
    r.filas.forEach(function (f) {
      if (y > 256) { doc.addPage(); y = 20; }
      var col = f.semaforo === 'visita' ? [180, 35, 24] : f.semaforo === 'remoto' ? [168, 118, 22] : [30, 107, 58];
      doc.setDrawColor(col[0], col[1], col[2]);
      doc.setLineWidth(0.9);
      doc.line(14, y - 3, 14, y + 19);
      doc.setFontSize(11); doc.setTextColor(20, 20, 20);
      doc.text(cleanPdf(f.nombre + ' (' + f.cultivo + (f.ha ? ' - ' + f.ha + ' ha' : '') + ')'), 18, y);
      doc.setFontSize(8.5); doc.setTextColor(col[0], col[1], col[2]);
      var estLbl = f.semaforo === 'visita' ? 'VERIFICACION REQUERIDA' : f.semaforo === 'remoto' ? 'GESTION REMOTA' : 'SIN NOVEDAD';
      doc.text(estLbl, 148, y);
      y += 5.5;

      doc.setFontSize(8.5); doc.setTextColor(70, 70, 70);
      var kpiLine = 'Etapa: ' + f.etapa + ' | Agua util: ' + f.aguaPct + ' | NDVI: ' + f.ndvi + (f.ndmi ? (' | NDMI: ' + f.ndmi) : '');
      if (f.margenHa != null) kpiLine += ' | Margen: USD ' + f.margenHa + '/ha';
      if (f.huellaTon != null) kpiLine += ' | CO2: ' + f.huellaTon + ' kg/t';
      doc.text(cleanPdf(kpiLine), 18, y);
      y += 5;

      doc.setFontSize(8.5); doc.setTextColor(35, 35, 35);
      var detTxt = cleanPdf('Estado: ' + String(f.motivo || 'Al dia') + (f.otsPendientes ? (' | OTs pendientes: ' + f.otsPendientes) : '') + (f.malezasN ? (' | Malezas activas: ' + f.malezasN) : '') + (f.ultimaCosecha ? (' | Ult. cosecha: ' + f.ultimaCosecha) : ''));
      var detLines = doc.splitTextToSize ? doc.splitTextToSize(detTxt, 174) : [detTxt.slice(0, 105)];
      doc.text(detLines, 18, y);
      y += Math.max(9, detLines.length * 4.6 + 5);
    });

    doc.save('Resumen_' + cleanPdf(r.cliente.nombre).replace(/\s+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 PDF consolidado de ' + r.cliente.nombre + ' descargado.', 'ok');
  };

  window.amConstruirParteLote = function (loteId) {
    var todos = Array.isArray(window.AM_LOTES) ? window.AM_LOTES : [];
    var l = todos.find(function (x) { return String(x.id) === String(loteId); }) || (typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null);
    if (!l) return null;
    var d = l.data || {};
    var ck = d.calcKeys || {};
    var ev = typeof window.amRadarEvaluarLote === 'function' ? window.amRadarEvaluarLote(l) : null;
    var hydLive = l._hidricoLive && isFinite(Number(l._hidricoLive.pct)) ? Math.round(Number(l._hidricoLive.pct)) : null;
    var hydAutoPct = d.hydricAutomation && isFinite(Number(d.hydricAutomation.current_pct != null ? d.hydricAutomation.current_pct : d.hydricAutomation.pct))
      ? Math.round(Number(d.hydricAutomation.current_pct != null ? d.hydricAutomation.current_pct : d.hydricAutomation.pct)) : null;
    var aguaPct = hydLive != null ? (hydLive + '%') : (hydAutoPct != null ? (hydAutoPct + '%') : '—');
    var ndvi = d.ndviSeguimiento;
    var ndviVal = ndvi && ndvi.mean != null ? Number(ndvi.mean).toFixed(2) : (ndvi && ndvi.estadisticas && ndvi.estadisticas.mean != null ? Number(ndvi.estadisticas.mean).toFixed(2) : '—');
    var ots = Array.isArray(d.ordenesTrabajo) ? d.ordenesTrabajo : [];
    var otsPend = ots.filter(function (o) { return o && o.estado === 'enviada'; }).length;
    var ultBit = Array.isArray(d.bitacora) && d.bitacora.length ? d.bitacora[d.bitacora.length - 1] : null;
    var mr = d.margenRealResumen;
    var ep = d.economiaPlan;
    var margenHa = (mr && isFinite(Number(mr.margenRealHa))) ? Math.round(Number(mr.margenRealHa))
      : (ep && isFinite(Number(ep.resNetoDisp)) ? Math.round(Number(ep.resNetoDisp)) : null);
    var huellaTon = (d.huellaCarbono && isFinite(Number(d.huellaCarbono.brutaTon))) ? Math.round(Number(d.huellaCarbono.brutaTon)) : null;

    return {
      lote: l,
      nombre: l.nombre || 'Lote',
      clienteNombre: (d.clienteNombre || '').trim(),
      cultivo: d.cultivo || ck.am_siembra_cultivo || 'Sin cultivo activo',
      ha: parseFloat(d.superficie || d.ha || 0) || 0,
      etapa: ck.am_fen_etapa_hoy || (d.seguimientoResumen && d.seguimientoResumen.etapa) || '—',
      aguaPct: aguaPct,
      ndvi: ndviVal,
      semaforo: ev ? ev.nivel : 'ok',
      motivo: ev ? ev.motivo : 'Seguimiento al día',
      pulv: (l._climaPulvLive && l._climaPulvLive.label) ? l._climaPulvLive.label : '',
      otsPendientes: otsPend,
      ultimaRecorrida: ultBit ? ((ultBit.fecha || '') + (ultBit.nota ? (' · ' + String(ultBit.nota).slice(0, 90)) : '')) : '',
      ultimaCosecha: (d.ultimaCosecha && d.ultimaCosecha.rindeTha) ? (d.ultimaCosecha.cultivo + ' ' + Number(d.ultimaCosecha.rindeTha).toFixed(1) + ' t/ha') : '',
      margenHa: margenHa,
      huellaTon: huellaTon,
      fecha: new Date().toLocaleDateString('es-AR')
    };
  };

  window.amParteSemanalLoteWhatsApp = function (loteId) {
    var p = window.amConstruirParteLote(loteId);
    if (!p) return;
    var ico = p.semaforo === 'visita' ? '🔴' : p.semaforo === 'remoto' ? '🟡' : '🟢';
    var lines = [
      '🌾 *PARTE SEMANAL DE LOTE — ' + p.nombre + '* (' + p.fecha + ')',
      (p.clienteNombre ? ('👤 Productor: ' + p.clienteNombre) : ''),
      '📌 *Cultivo:* ' + p.cultivo + (p.ha ? (' · ' + p.ha + ' ha') : '') + (p.etapa !== '—' ? (' · Etapa: ' + p.etapa) : ''),
      '💧 *Agua útil:* ' + p.aguaPct + ' · 🛰️ *NDVI:* ' + p.ndvi + (p.pulv ? (' · 💦 ' + p.pulv) : ''),
      (p.margenHa != null || p.huellaTon != null) ? ((p.margenHa != null ? ('💰 *Margen:* USD ' + p.margenHa + '/ha') : '') + (p.margenHa != null && p.huellaTon != null ? ' · ' : '') + (p.huellaTon != null ? ('🌍 *CO₂:* ' + p.huellaTon + ' kg/t') : '')) : '',
      ico + ' *Estado:* ' + p.motivo,
      (p.otsPendientes ? ('⏳ *OTs pendientes:* ' + p.otsPendientes) : ''),
      (p.ultimaRecorrida ? ('📓 *Última nota:* ' + p.ultimaRecorrida) : ''),
      (p.ultimaCosecha ? ('🏁 *Última cosecha:* ' + p.ultimaCosecha) : ''),
      '',
      '_Enviado desde AgroMotor · Monitoreo Remoto Profesional_'
    ].filter(function (x) { return x !== ''; });
    var tel = '';
    if (p.lote && p.lote.data && p.lote.data.clienteId) {
      cargarClientes();
      var cli = clientePorId(p.lote.data.clienteId);
      if (cli && cli.telefono) tel = normalizarTelefonoWA(cli.telefono);
    }
    try { window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener'); } catch (_) {}
  };

  window.amParteSemanalLotePDF = function (loteId) {
    var p = window.amConstruirParteLote(loteId);
    if (!p) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
      if (typeof window.amToast === 'function') window.amToast('jsPDF no disponible aún.', 'error');
      return;
    }
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'mm', format: 'a4' });
    var prof = window.AM_PERFIL || window.AM_SESION || {};
    var ingNom = prof.nombre_completo || prof.nombre || 'Ingeniero Agronomo';
    var mat = prof.matricula || '';
    doc.setFillColor(12, 26, 17); doc.rect(0, 0, 210, 36, 'F');
    doc.setTextColor(253, 250, 245); doc.setFontSize(17);
    doc.text(cleanPdf('PARTE SEMANAL - ' + p.nombre), 14, 15);
    doc.setFontSize(9.5); doc.setTextColor(232, 184, 75);
    doc.text(cleanPdf((p.clienteNombre ? (p.clienteNombre + ' | ') : '') + p.cultivo + (p.ha ? (' | ' + p.ha + ' ha') : '') + ' | ' + p.fecha), 14, 24);
    doc.setFontSize(8.5); doc.setTextColor(175, 208, 186);
    doc.text(cleanPdf('Ing. Agr. ' + ingNom + (mat ? ' - Mat. ' + mat : '') + ' - AgroMotor'), 14, 31);
    var y = 48;
    var rows = [
      ['Etapa fenologica', p.etapa],
      ['Agua util en perfil', p.aguaPct],
      ['Vigor satelital (NDVI)', p.ndvi],
      ['Ventana pulverizacion', p.pulv || 'Sin telemetria horaria'],
      ['Margen estimado', p.margenHa != null ? ('USD ' + p.margenHa + '/ha') : 'Sin presupuesto guardado'],
      ['Huella de carbono', p.huellaTon != null ? (p.huellaTon + ' kg CO2-eq/t') : 'Sin calcular'],
      ['Estado general', p.motivo],
      ['OTs pendientes', String(p.otsPendientes)],
      ['Ultima cosecha', p.ultimaCosecha || 'Sin cierre registrado'],
      ['Ultima bitacora', p.ultimaRecorrida || 'Sin registros recientes']
    ];
    rows.forEach(function (rw) {
      doc.setFontSize(8.5); doc.setTextColor(110, 110, 110); doc.text(cleanPdf(rw[0].toUpperCase()), 14, y);
      doc.setFontSize(10); doc.setTextColor(25, 25, 25);
      var ls = doc.splitTextToSize ? doc.splitTextToSize(cleanPdf(String(rw[1])), 130) : [cleanPdf(String(rw[1]))];
      doc.text(ls, 68, y);
      y += Math.max(8, ls.length * 5 + 3);
    });
    doc.save('Parte_' + cleanPdf(p.nombre).replace(/\s+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('📄 PDF del parte semanal descargado.', 'ok');
  };

  window.amMostrarModalClientes = function () {
    cargarClientes();
    _cliSearchQuery = '';
    var old = document.getElementById('am-cli-overlay');
    if (old) old.remove();

    var totalHaAll = 0;
    var lotesAsig = 0;
    (window.AM_CLIENTES || []).forEach(function (c) {
      var r = construirResumenCliente(c.id);
      if (r) { totalHaAll += r.totalHa; lotesAsig += r.totalLotes; }
    });

    var overlay = document.createElement('div');
    overlay.id = 'am-cli-overlay';
    overlay.className = 'am-cli-overlay';
    overlay.innerHTML =
      '<div class="am-cli-box">' +
        '<div class="am-cli-head">' +
          '<div><strong>👥 Cartera de Clientes / Productores</strong><small id="am-cli-head-meta">' + window.AM_CLIENTES.length + ' cliente(s) · ' + lotesAsig + ' lote(s) · ' + (Math.round(totalHaAll * 10) / 10) + ' ha gestionadas</small></div>' +
          '<button type="button" onclick="amCerrarModalClientes()" title="Cerrar">✕</button>' +
        '</div>' +
        '<div class="am-cli-body">' +
          '<div class="am-cli-toprow">' +
            '<div class="am-cli-section-title" style="margin:0">Clientes registrados</div>' +
            '<input id="am-cli-search" type="search" class="am-cli-input am-cli-search" placeholder="🔍 Buscar productor o empresa…" oninput="window.amClienteBuscar&&window.amClienteBuscar(this.value)">' +
          '</div>' +
          '<div id="am-cli-lista" class="am-cli-lista">' + renderLista() + '</div>' +
          '<div class="am-cli-form-wrap">' +
            '<div class="am-cli-section-title">Agregar / editar cliente</div>' +
            '<input id="am-cli-id" type="hidden">' +
            '<div class="am-cli-grid">' +
              '<input id="am-cli-nombre" class="am-cli-input" placeholder="Nombre o razón social">' +
              '<input id="am-cli-empresa" class="am-cli-input" placeholder="Establecimiento / empresa">' +
              '<input id="am-cli-email" class="am-cli-input" type="email" placeholder="cliente@email.com">' +
              '<input id="am-cli-telefono" class="am-cli-input" placeholder="WhatsApp (ej: 5493415000000)">' +
            '</div>' +
            '<textarea id="am-cli-notas" class="am-cli-input am-cli-textarea" placeholder="Notas comerciales o técnicas internas…"></textarea>' +
          '</div>' +
        '</div>' +
        '<div class="am-cli-footer">' +
          '<button type="button" class="am-cli-btn-sec" onclick="amClienteLimpiarForm()">Limpiar</button>' +
          '<button type="button" class="am-cli-btn-guardar" onclick="amClienteGuardar()">💾 Guardar cliente</button>' +
        '</div>' +
      '</div>';
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) window.amCerrarModalClientes();
    });
    document.body.appendChild(overlay);
  };

  window.amCerrarModalClientes = function () {
    var el = document.getElementById('am-cli-overlay');
    if (el) el.remove();
  };

  window.amClienteLimpiarForm = function () {
    ['am-cli-id', 'am-cli-nombre', 'am-cli-empresa', 'am-cli-email', 'am-cli-telefono', 'am-cli-notas'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
  };

  window.amClienteGuardar = function () {
    cargarClientes();
    var id = (document.getElementById('am-cli-id') || {}).value || '';
    var nombre = ((document.getElementById('am-cli-nombre') || {}).value || '').trim();
    if (!nombre) {
      if (typeof amToast === 'function') amToast('Ingresá el nombre del cliente.', 'error');
      return;
    }
    var data = {
      id: id || ('cli_' + Date.now()),
      nombre: nombre,
      empresa: ((document.getElementById('am-cli-empresa') || {}).value || '').trim(),
      email: ((document.getElementById('am-cli-email') || {}).value || '').trim(),
      telefono: ((document.getElementById('am-cli-telefono') || {}).value || '').trim(),
      notas: ((document.getElementById('am-cli-notas') || {}).value || '').trim(),
      ts: Date.now()
    };
    var idx = window.AM_CLIENTES.findIndex(function (c) { return c.id === data.id; });
    if (idx >= 0) window.AM_CLIENTES[idx] = Object.assign({}, window.AM_CLIENTES[idx], data);
    else window.AM_CLIENTES.push(data);
    guardarClientes();
    sincronizarLotesCliente(data.id);
    var lista = document.getElementById('am-cli-lista');
    if (lista) lista.innerHTML = renderLista();
    actualizarHeaderClientes();
    var loteSelect = document.getElementById('lnv-cliente-sel');
    if (loteSelect && typeof window.amClienteOptions === 'function') {
      loteSelect.innerHTML = window.amClienteOptions(data.id);
      loteSelect.value = data.id;
    }
    window.amClienteLimpiarForm();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    if (typeof dlRefrescar === 'function') dlRefrescar();
    if (typeof amToast === 'function') amToast('✅ Cliente guardado.', 'ok');
  };

  window.amClienteEditar = function (id) {
    cargarClientes();
    var c = clientePorId(id);
    if (!c) return;
    var map = {
      'am-cli-id': c.id,
      'am-cli-nombre': c.nombre,
      'am-cli-empresa': c.empresa,
      'am-cli-email': c.email,
      'am-cli-telefono': c.telefono,
      'am-cli-notas': c.notas
    };
    Object.keys(map).forEach(function (idEl) {
      var el = document.getElementById(idEl);
      if (el) el.value = map[idEl] || '';
    });
    var inp = document.getElementById('am-cli-nombre');
    if (inp) inp.focus();
  };

  window.amClienteEliminar = function (id) {
    cargarClientes();
    var c = clientePorId(id);
    if (!c) return;
    if (!confirm('¿Eliminar cliente "' + c.nombre + '"?\nLos lotes asignados quedarán sin cliente.')) return;
    window.AM_CLIENTES = window.AM_CLIENTES.filter(function (cli) { return cli.id !== id; });
    guardarClientes();
    sincronizarLotesCliente(id);
    var lista = document.getElementById('am-cli-lista');
    if (lista) lista.innerHTML = renderLista();
    actualizarHeaderClientes();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    if (typeof dlRefrescar === 'function') dlRefrescar();
  };

  cargarClientes();
  window.amClientesCargar = cargarClientes;
  window.amClientesGuardar = guardarClientes;
  window.amClientesReconstruirDesdeLotes = reconstruirDesdeLotes;
})();
