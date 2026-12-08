// AGROMOTOR - clientes.js
// Catálogo de clientes + Reporte Consolidado Multi-Lote (PDF / WhatsApp).
(function () {
  'use strict';

  var LEGACY_KEY = 'am_clientes_v1';
  var KEY_PREFIX = 'am_clientes_v1_';
  window.AM_CLIENTES = window.AM_CLIENTES || [];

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
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function escAttr(s) {
    return esc(s).replace(/'/g, '&#39;');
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
    return window.AM_CLIENTES;
  }

  function guardarClientes() {
    try { localStorage.setItem(clientesKey(), JSON.stringify(window.AM_CLIENTES || [])); } catch (_) {}
  }

  function clientePorId(id) {
    return (window.AM_CLIENTES || []).find(function (c) { return c.id === id; }) || null;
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

  function renderLista() {
    if (!window.AM_CLIENTES.length) return '<p class="am-cli-empty">No hay clientes registrados todavia.</p>';
    return window.AM_CLIENTES.map(function (c) {
      var meta = [c.empresa, c.email, c.telefono].filter(Boolean).map(esc).join(' · ');
      return '<div class="am-cli-item">' +
        '<div><strong>' + esc(c.nombre) + '</strong>' +
        (meta ? '<span>' + meta + '</span>' : '') + '</div>' +
        '<div class="am-cli-actions">' +
          '<button class="am-cli-btn-edit" style="background:rgba(37,211,102,.15);color:#146C38;border-color:rgba(37,211,102,.4)" onclick="amClienteEnviarResumenWhatsApp(\'' + escAttr(c.id) + '\')" title="Enviar resumen semanal de todos los lotes de este cliente por WhatsApp">📲 WhatsApp</button>' +
          '<button class="am-cli-btn-edit" style="background:rgba(200,162,85,.15);color:#785312;border-color:rgba(200,162,85,.45)" onclick="amClienteExportarResumenPDF(\'' + escAttr(c.id) + '\')" title="Descargar PDF consolidado con todos los lotes de este cliente">📄 PDF</button>' +
          '<button class="am-cli-btn-edit" onclick="amClienteEditar(\'' + escAttr(c.id) + '\')">Editar</button>' +
          '<button class="am-cli-btn-del" onclick="amClienteEliminar(\'' + escAttr(c.id) + '\')">Eliminar</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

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
    var filas = lotesCli.map(function (l) {
      var d = l.data || {};
      var ck = d.calcKeys || {};
      var ha = parseFloat(d.superficie || 0) || 0;
      totalHa += ha;
      var ev = typeof window.amRadarEvaluarLote === 'function' ? window.amRadarEvaluarLote(l) : null;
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
      var ucTxt = (d.ultimaCosecha && d.ultimaCosecha.rindeTha) ? (d.ultimaCosecha.cultivo + ' ' + Number(d.ultimaCosecha.rindeTha).toFixed(1) + ' t/ha') : '';
      return {
        id: l.id,
        nombre: l.nombre || 'Lote',
        cultivo: d.cultivo || ck.am_siembra_cultivo || 'Sin definir',
        etapa: ck.am_fen_etapa_hoy || (d.seguimientoResumen && d.seguimientoResumen.etapa) || '—',
        ha: ha,
        aguaPct: aguaPct,
        ndvi: ndviVal,
        ndmi: ndmiVal,
        semaforo: ev ? ev.nivel : 'ok',
        motivo: ev ? ev.motivo : 'Seguimiento al día',
        accion: ev && ev.accion ? ev.accion.label : '',
        otsPendientes: otsAbiertas,
        ultimaCosecha: ucTxt,
        climaPulv: (l && l._climaPulvLive && l._climaPulvLive.label) ? l._climaPulvLive.label : ''
      };
    });
    return {
      cliente: cli,
      fecha: new Date().toLocaleDateString('es-AR'),
      totalLotes: filas.length,
      totalHa: Math.round(totalHa * 10) / 10,
      filas: filas
    };
  }

  window.amClienteConstruirResumen = construirResumenCliente;

  window.amClienteEnviarResumenWhatsApp = function (clienteId) {
    var r = construirResumenCliente(clienteId);
    if (!r) return;
    if (!r.filas.length) {
      if (typeof window.amToast === 'function') window.amToast('Este cliente todavía no tiene lotes asignados.', 'error');
      return;
    }
    var lines = [
      '🌾 *RESUMEN AGRONÓMICO — ' + r.cliente.nombre + '* (' + r.fecha + ')',
      '📊 *Cartera:* ' + r.totalLotes + ' lote(s) · ' + r.totalHa + ' ha totales',
      ''
    ];
    r.filas.forEach(function (f) {
      var ico = f.semaforo === 'visita' ? '🔴' : f.semaforo === 'remoto' ? '🟡' : '🟢';
      lines.push(ico + ' *' + f.nombre + '* (' + f.cultivo + (f.ha ? ', ' + f.ha + ' ha' : '') + ')');
      lines.push('   Etapa: ' + f.etapa + ' · Agua: ' + f.aguaPct + ' · NDVI: ' + f.ndvi + (f.ndmi ? (' · NDMI: ' + f.ndmi) : ''));
      lines.push('   Estado: ' + f.motivo + (f.otsPendientes ? (' · ⏳ ' + f.otsPendientes + ' OT pendiente(s)') : '') + (f.ultimaCosecha ? (' · Últ. cosecha: ' + f.ultimaCosecha) : ''));
    });
    lines.push('', '_Generado desde AgroMotor · Monitoreo Remoto Profesional_');
    var tel = String(r.cliente.telefono || '').replace(/[^\d]/g, '');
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
    var ingNom = prof.nombre_completo || prof.nombre || 'Ingeniero Agrónomo';
    var mat = prof.matricula || '';

    doc.setFillColor(15, 31, 20);
    doc.rect(0, 0, 210, 36, 'F');
    doc.setTextColor(253, 250, 245);
    doc.setFontSize(17);
    doc.text('RESUMEN EJECUTIVO DE LOTES — ' + r.cliente.nombre, 14, 15);
    doc.setFontSize(9.5);
    doc.setTextColor(200, 162, 85);
    doc.text(r.totalLotes + ' lote(s) · ' + r.totalHa + ' ha totales · Fecha: ' + r.fecha, 14, 24);
    doc.setTextColor(175, 200, 182);
    doc.setFontSize(8.5);
    doc.text('Ing. Agr. ' + ingNom + (mat ? ' · Mat. ' + mat : '') + ' · AgroMotor', 14, 31);

    var y = 46;
    r.filas.forEach(function (f) {
      if (y > 260) { doc.addPage(); y = 20; }
      var col = f.semaforo === 'visita' ? [180, 35, 24] : f.semaforo === 'remoto' ? [168, 118, 22] : [30, 107, 58];
      doc.setDrawColor(col[0], col[1], col[2]);
      doc.setLineWidth(0.8);
      doc.line(14, y - 3, 14, y + 14);
      doc.setFontSize(11); doc.setTextColor(20, 20, 20);
      doc.text(f.nombre + '  (' + f.cultivo + (f.ha ? ' · ' + f.ha + ' ha' : '') + ')', 18, y);
      doc.setFontSize(8.5); doc.setTextColor(col[0], col[1], col[2]);
      var estLbl = f.semaforo === 'visita' ? 'VERIFICACIÓN REQUERIDA' : f.semaforo === 'remoto' ? 'GESTIÓN REMOTA' : 'SIN NOVEDAD';
      doc.text(estLbl, 152, y);
      y += 5.5;
      doc.setFontSize(8.5); doc.setTextColor(70, 70, 70);
      doc.text('Etapa: ' + f.etapa + '  ·  Agua útil: ' + f.aguaPct + '  ·  NDVI: ' + f.ndvi + (f.ndmi ? ('  ·  NDMI: ' + f.ndmi) : ''), 18, y);
      y += 5;
      doc.setFontSize(8.5); doc.setTextColor(35, 35, 35);
      var detTxt = 'Estado: ' + String(f.motivo || 'Al dia') + (f.otsPendientes ? (' | OTs pendientes: ' + f.otsPendientes) : '') + (f.ultimaCosecha ? (' | Ult. cosecha: ' + f.ultimaCosecha) : '');
      var detLines = doc.splitTextToSize ? doc.splitTextToSize(detTxt, 174) : [detTxt.slice(0, 105)];
      doc.text(detLines, 18, y);
      y += Math.max(8, detLines.length * 4.5 + 4);
    });

    doc.save('Resumen_' + r.cliente.nombre.replace(/\s+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('PDF consolidado de ' + r.cliente.nombre + ' descargado.', 'ok');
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
    return {
      lote: l,
      nombre: l.nombre || 'Lote',
      clienteNombre: (d.clienteNombre || '').trim(),
      cultivo: d.cultivo || ck.am_siembra_cultivo || 'Sin cultivo activo',
      ha: parseFloat(d.superficie || 0) || 0,
      etapa: ck.am_fen_etapa_hoy || (d.seguimientoResumen && d.seguimientoResumen.etapa) || '—',
      aguaPct: aguaPct,
      ndvi: ndviVal,
      semaforo: ev ? ev.nivel : 'ok',
      motivo: ev ? ev.motivo : 'Seguimiento al día',
      pulv: (l._climaPulvLive && l._climaPulvLive.label) ? l._climaPulvLive.label : '',
      otsPendientes: otsPend,
      ultimaRecorrida: ultBit ? ((ultBit.fecha || '') + (ultBit.nota ? (' · ' + String(ultBit.nota).slice(0, 90)) : '')) : '',
      ultimaCosecha: (d.ultimaCosecha && d.ultimaCosecha.rindeTha) ? (d.ultimaCosecha.cultivo + ' ' + Number(d.ultimaCosecha.rindeTha).toFixed(1) + ' t/ha') : '',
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
      if (cli && cli.telefono) tel = String(cli.telefono).replace(/[^\d]/g, '');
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
    doc.setFillColor(15, 31, 20); doc.rect(0, 0, 210, 36, 'F');
    doc.setTextColor(253, 250, 245); doc.setFontSize(17);
    doc.text('PARTE SEMANAL — ' + p.nombre, 14, 15);
    doc.setFontSize(9.5); doc.setTextColor(200, 162, 85);
    doc.text((p.clienteNombre ? (p.clienteNombre + '  |  ') : '') + p.cultivo + (p.ha ? ('  |  ' + p.ha + ' ha') : '') + '  |  ' + p.fecha, 14, 24);
    doc.setFontSize(8.5); doc.setTextColor(175, 200, 182);
    doc.text('Ing. Agr. ' + ingNom + (mat ? ' · Mat. ' + mat : '') + ' · AgroMotor', 14, 31);
    var y = 48;
    var rows = [
      ['Etapa fenologica', p.etapa],
      ['Agua util en perfil', p.aguaPct],
      ['Vigor satelital (NDVI)', p.ndvi],
      ['Ventana pulverizacion', p.pulv || 'Sin telemetria horaria'],
      ['Estado general', p.motivo],
      ['OTs pendientes', String(p.otsPendientes)],
      ['Ultima cosecha', p.ultimaCosecha || 'Sin cierre registrado'],
      ['Ultima bitacora', p.ultimaRecorrida || 'Sin registros recientes']
    ];
    rows.forEach(function (rw) {
      doc.setFontSize(8.5); doc.setTextColor(110, 110, 110); doc.text(rw[0].toUpperCase(), 14, y);
      doc.setFontSize(10); doc.setTextColor(25, 25, 25);
      var ls = doc.splitTextToSize ? doc.splitTextToSize(String(rw[1]), 130) : [String(rw[1])];
      doc.text(ls, 68, y);
      y += Math.max(8, ls.length * 5 + 3);
    });
    doc.save('Parte_' + p.nombre.replace(/\s+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('PDF del parte semanal descargado.', 'ok');
  };

  window.amMostrarModalClientes = function () {
    cargarClientes();
    var old = document.getElementById('am-cli-overlay');
    if (old) old.remove();
    var overlay = document.createElement('div');
    overlay.id = 'am-cli-overlay';
    overlay.className = 'am-cli-overlay';
    overlay.innerHTML =
      '<div class="am-cli-box">' +
        '<div class="am-cli-head"><span>Mis clientes</span><button onclick="amCerrarModalClientes()" title="Cerrar">x</button></div>' +
        '<div class="am-cli-body">' +
          '<div class="am-cli-section-title">Clientes registrados</div>' +
          '<div id="am-cli-lista" class="am-cli-lista">' + renderLista() + '</div>' +
          '<div class="am-cli-section-title">Agregar / editar cliente</div>' +
          '<input id="am-cli-id" type="hidden">' +
          '<div class="am-cli-grid">' +
            '<input id="am-cli-nombre" class="am-cli-input" placeholder="Nombre o razon social">' +
            '<input id="am-cli-empresa" class="am-cli-input" placeholder="Empresa / campo">' +
            '<input id="am-cli-email" class="am-cli-input" type="email" placeholder="cliente@email.com">' +
            '<input id="am-cli-telefono" class="am-cli-input" placeholder="Telefono">' +
          '</div>' +
          '<textarea id="am-cli-notas" class="am-cli-input am-cli-textarea" placeholder="Notas internas"></textarea>' +
        '</div>' +
        '<div class="am-cli-footer">' +
          '<button class="am-cli-btn-sec" onclick="amClienteLimpiarForm()">Limpiar</button>' +
          '<button class="am-cli-btn-guardar" onclick="amClienteGuardar()">Guardar cliente</button>' +
        '</div>' +
      '</div>';
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) window.amCerrarModalClientes();
    });
    document.body.appendChild(overlay);
    setTimeout(function () {
      var inp = document.getElementById('am-cli-nombre');
      if (inp) inp.focus();
    }, 50);
  };

  window.amCerrarModalClientes = function () {
    var el = document.getElementById('am-cli-overlay');
    if (el) el.remove();
  };

  window.amClienteLimpiarForm = function () {
    ['am-cli-id','am-cli-nombre','am-cli-empresa','am-cli-email','am-cli-telefono','am-cli-notas'].forEach(function (id) {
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
    var loteSelect = document.getElementById('lnv-cliente-sel');
    if (loteSelect && typeof window.amClienteOptions === 'function') {
      loteSelect.innerHTML = window.amClienteOptions(data.id);
      loteSelect.value = data.id;
    }
    window.amClienteLimpiarForm();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    if (typeof dlRefrescar === 'function') dlRefrescar();
    if (typeof amToast === 'function') amToast('Cliente guardado.', 'ok');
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
  };

  window.amClienteEliminar = function (id) {
    cargarClientes();
    var c = clientePorId(id);
    if (!c) return;
    if (!confirm('Eliminar cliente "' + c.nombre + '"?\nLos lotes asignados quedaran sin cliente.')) return;
    window.AM_CLIENTES = window.AM_CLIENTES.filter(function (cli) { return cli.id !== id; });
    guardarClientes();
    sincronizarLotesCliente(id);
    var lista = document.getElementById('am-cli-lista');
    if (lista) lista.innerHTML = renderLista();
    if (typeof amRenderSelectLotes === 'function') amRenderSelectLotes();
    if (typeof dlRefrescar === 'function') dlRefrescar();
  };

  cargarClientes();
  window.amClientesCargar = cargarClientes;
  window.amClientesGuardar = guardarClientes;
})();
