// ═══════════════════════════════════════════════════════════════
// AGROMOTOR — ordenes-trabajo.js
// Órdenes de Trabajo (OT) multi-producto, Agenda de Contratistas,
// Link de Campo sin Login (campo.html), WhatsApp y PDF A4.
// ═══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  var LS_CONTRATISTAS_PREFIX = 'am_contratistas_v1_';

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _uid() {
    return (window.AM_SESION && window.AM_SESION.id) || 'anon';
  }

  function _leerContratistas() {
    try {
      var raw = localStorage.getItem(LS_CONTRATISTAS_PREFIX + _uid());
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function _guardarContratistas(lista) {
    try { localStorage.setItem(LS_CONTRATISTAS_PREFIX + _uid(), JSON.stringify(lista.slice(0, 80))); } catch (_) {}
  }

  function _upsertContratista(nombre, telefono, rol) {
    nombre = String(nombre || '').trim();
    telefono = String(telefono || '').replace(/[^\d+]/g, '').trim();
    if (!nombre) return null;
    var lista = _leerContratistas();
    var idx = lista.findIndex(function (c) { return c.nombre.toLowerCase() === nombre.toLowerCase(); });
    var item = { id: idx >= 0 ? lista[idx].id : ('ctr_' + Date.now()), nombre: nombre, telefono: telefono, rol: rol || 'Contratista / Encargado' };
    if (idx >= 0) lista[idx] = item; else lista.unshift(item);
    _guardarContratistas(lista);
    return item;
  }

  function _toBase64Url(obj) {
    var json = JSON.stringify(obj);
    var bytes = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(json)
      : unescape(encodeURIComponent(json)).split('').map(function (c) { return c.charCodeAt(0); });
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = (typeof btoa === 'function')
      ? btoa(bin)
      : (typeof Buffer !== 'undefined' ? Buffer.from(json, 'utf8').toString('base64') : '');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function _fromBase64Url(str) {
    var b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof atob === 'function') {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    if (typeof Buffer !== 'undefined') {
      return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    }
    return null;
  }

  function _getProfesional() {
    var p = window.AM_PERFIL || window.AM_SESION || {};
    return {
      nombre: p.nombre_completo || p.nombre || (p.user_metadata && p.user_metadata.nombre) || 'Ingeniero Agrónomo',
      matricula: p.matricula || (p.user_metadata && p.user_metadata.matricula) || '',
      telefono: p.telefono || (p.user_metadata && p.user_metadata.telefono) || ''
    };
  }

  function _loteActivo() {
    return typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  }

  function _genId() {
    var d = new Date();
    var ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    var rnd = String(Math.floor(1000 + Math.random() * 9000));
    return 'OT-' + ymd + '-' + rnd;
  }

  function buildFieldUrl(ot, baseOrigin) {
    var origin = baseOrigin || (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : 'https://agromotor.com.ar');
    var prof = _getProfesional();
    var compact = {
      id: ot.id,
      tipo: ot.tipo,
      lote: ot.loteNombre,
      cliente: ot.clienteNombre || '',
      cultivo: ot.cultivo || '',
      ha: ot.superficieHa || 0,
      caldo: ot.caldoLha || 0,
      tanques: ot.tanques || 0,
      ventana: ot.ventanaOptima || '',
      prods: (ot.productos || []).slice(0, 10).map(function (p) {
        return { n: p.nombre, d: p.dosis, u: p.unidad || 'L/ha', s: p.sigla || '', t: p.total || '', q: p.porTanque || '' };
      }),
      coord: ot.coord || '',
      focos: (ot.focosGps || []).slice(0, 3),
      notas: (ot.notas || '').slice(0, 260),
      ing: prof.nombre,
      mat: prof.matricula,
      ingTel: prof.telefono,
      fecha: (ot.creadaAt || new Date().toISOString()).slice(0, 10)
    };
    return origin + '/campo.html#d=' + _toBase64Url(compact);
  }

  function buildWhatsAppText(ot, fieldUrl) {
    var tipoLbl = ot.tipo === 'pulverizacion' ? 'PULVERIZACIÓN'
      : ot.tipo === 'fertilizacion' ? 'FERTILIZACIÓN'
      : ot.tipo === 'siembra-variable' ? 'SIEMBRA VARIABLE'
      : 'VERIFICACIÓN EN CAMPO';
    var lines = [
      '📋 *ORDEN DE TRABAJO ' + ot.id + ' (' + tipoLbl + ')*',
      '📍 *Lote:* ' + ot.loteNombre + (ot.clienteNombre ? ' (' + ot.clienteNombre + ')' : ''),
      '🌾 *Cultivo:* ' + (ot.cultivo || '—') + (ot.superficieHa ? ' · *Superficie:* ' + ot.superficieHa + ' ha' : '')
    ];
    if (ot.caldoLha) {
      lines.push('💧 *Caldo:* ' + ot.caldoLha + ' L/ha' + (ot.tanques ? ' · *Tanques:* ' + ot.tanques : ''));
    }
    if (Array.isArray(ot.productos) && ot.productos.length) {
      lines.push('');
      lines.push('🧪 *Orden de carga / Dosis:*');
      ot.productos.forEach(function (p, idx) {
        lines.push((idx + 1) + '. ' + p.nombre + (p.sigla ? ' [' + p.sigla + ']' : '') + ': ' + p.dosis + ' ' + (p.unidad || 'L/ha') +
          (p.total ? ' (Total: ' + p.total + (p.porTanque ? ' · ' + p.porTanque + '/tanque' : '') + ')' : ''));
      });
    }
    if (ot.ventanaOptima) {
      lines.push('');
      lines.push('🌤️ *Ventana operativa:* ' + ot.ventanaOptima);
    }
    if (ot.notas) {
      lines.push('📝 *Indicaciones:* ' + ot.notas);
    }
    if (ot.coord) {
      lines.push('🗺️ *Ubicación:* https://maps.google.com/?q=' + ot.coord.replace(/\s+/g, ''));
    }
    if (fieldUrl) {
      lines.push('');
      lines.push('🔗 *Abrir Orden y confirmar ejecución/lluvia (sin login):*');
      lines.push(fieldUrl);
    }
    return lines.join('\n');
  }

  function _syncOTRemoto(ot) {
    try {
      if (!ot || !window.AM_SB || !window.AM_SESION || !window.AM_SESION.id) return;
      var row = {
        id: String(ot.id),
        user_id: window.AM_SESION.id,
        lote_id: String(ot.loteId || ''),
        tipo: String(ot.tipo || 'pulverizacion'),
        estado: String(ot.estado || 'enviada'),
        payload: ot,
        ejecutada_at: ot.ejecutadaAt || null
      };
      Promise.resolve(window.AM_SB.from('ordenes_trabajo').upsert(row, { onConflict: 'id' })).catch(function () {});
    } catch (_) {}
  }

  function crearOT(data) {
    var lote = _loteActivo();
    var ld = (lote && lote.data) || {};
    var ot = {
      id: data.id || _genId(),
      tipo: data.tipo || 'pulverizacion',
      estado: data.estado || 'enviada',
      loteId: data.loteId || (lote && lote.id) || '',
      loteNombre: data.loteNombre || (lote && lote.nombre) || 'Lote',
      clienteNombre: data.clienteNombre || ld.clienteNombre || '',
      cultivo: data.cultivo || ld.cultivo || '',
      superficieHa: parseFloat(data.superficieHa || ld.superficie || 0) || 0,
      caldoLha: parseFloat(data.caldoLha || 0) || 0,
      tanques: parseFloat(data.tanques || 0) || 0,
      productos: Array.isArray(data.productos) ? data.productos : [],
      ventanaOptima: data.ventanaOptima || '',
      destinatarioNombre: data.destinatarioNombre || '',
      destinatarioTel: data.destinatarioTel || '',
      coord: data.coord || ld.coord || '',
      focosGps: Array.isArray(data.focosGps) ? data.focosGps : [],
      notas: data.notas || '',
      creadaAt: new Date().toISOString(),
      ejecutadaAt: null
    };
    ot.fieldUrl = buildFieldUrl(ot);

    if (lote) {
      lote.data = lote.data || {};
      var lista = Array.isArray(lote.data.ordenesTrabajo) ? lote.data.ordenesTrabajo.slice() : [];
      lista.unshift(ot);
      lote.data.ordenesTrabajo = lista.slice(0, 60);
      if (ot.tipo === 'pulverizacion') {
        lote.data.pulverizacion = lote.data.pulverizacion || {};
        var apps = Array.isArray(lote.data.pulverizacion.aplicaciones) ? lote.data.pulverizacion.aplicaciones.slice() : [];
        var regApp = {
          otId: ot.id,
          fecha: ot.creadaAt.slice(0, 10),
          cultivo: ot.cultivo,
          ha: ot.superficieHa,
          caldoLha: ot.caldoLha,
          productos: ot.productos,
          estado: ot.estado,
          ventana: ot.ventanaOptima || ''
        };
        apps.unshift(regApp);
        lote.data.pulverizacion.aplicaciones = apps.slice(0, 50);
        lote.data.pulverizacion.ultimaAplicacion = regApp;
      }
      if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    }
    if (ot.destinatarioNombre) {
      _upsertContratista(ot.destinatarioNombre, ot.destinatarioTel, 'Contratista / Encargado');
    }
    if (typeof window.amBitacoraAgregar === 'function') {
      var prodTxt = ot.productos.map(function (p) { return p.nombre + ' (' + p.dosis + ' ' + (p.unidad || '') + ')'; }).join(' + ');
      window.amBitacoraAgregar({
        tipo: ot.tipo === 'fertilizacion' ? 'fertilizacion' : ot.tipo === 'siembra-variable' ? 'siembra_acto' : 'fitosanitario',
        nota: 'OT emitida ' + ot.id + (ot.destinatarioNombre ? ' → ' + ot.destinatarioNombre : '') + (prodTxt ? ' · ' + prodTxt : '') + (ot.notas ? ' · ' + ot.notas : ''),
        extra: { otId: ot.id, tipo: ot.tipo, estado: ot.estado }
      });
    }
    _syncOTRemoto(ot);
    return ot;
  }

  function marcarEjecutada(otId, notasCampo) {
    var lote = _loteActivo();
    if (!lote || !lote.data || !Array.isArray(lote.data.ordenesTrabajo)) return false;
    var ot = lote.data.ordenesTrabajo.find(function (x) { return x && x.id === otId; });
    if (!ot) return false;
    ot.estado = 'ejecutada';
    ot.ejecutadaAt = new Date().toISOString();
    if (notasCampo) ot.evidenciaCampo = notasCampo;
    if (ot.tipo === 'pulverizacion' && lote.data.pulverizacion && Array.isArray(lote.data.pulverizacion.aplicaciones)) {
      var appMatch = lote.data.pulverizacion.aplicaciones.find(function (a) { return a && a.otId === otId; });
      if (appMatch) { appMatch.estado = 'ejecutada'; appMatch.ejecutadaAt = ot.ejecutadaAt; }
      if (lote.data.pulverizacion.ultimaAplicacion && lote.data.pulverizacion.ultimaAplicacion.otId === otId) {
        lote.data.pulverizacion.ultimaAplicacion.estado = 'ejecutada';
      }
    }
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amBitacoraAgregar === 'function') {
      window.amBitacoraAgregar({
        tipo: ot.tipo === 'fertilizacion' ? 'fertilizacion' : 'fitosanitario',
        nota: '✅ OT ' + ot.id + ' confirmada EJECUTADA' + (notasCampo ? ' · ' + notasCampo : ''),
        extra: { otId: ot.id, estado: 'ejecutada' }
      });
    }
    _syncOTRemoto(ot);
    return true;
  }

  function exportarPDF(ot) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      if (typeof window.amToast === 'function') window.amToast('jsPDF no disponible aún', 'err');
      return;
    }
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'mm', format: 'a4' });
    var prof = _getProfesional();

    doc.setFillColor(15, 31, 20);
    doc.rect(0, 0, 210, 38, 'F');
    doc.setTextColor(253, 250, 245);
    doc.setFontSize(18);
    doc.text('ORDEN DE TRABAJO — ' + ot.id, 14, 16);
    doc.setFontSize(10);
    doc.setTextColor(200, 162, 85);
    doc.text('AgroMotor · ' + String(ot.tipo || 'pulverizacion').toUpperCase() + ' · ' + (ot.loteNombre || ''), 14, 25);
    doc.setTextColor(175, 200, 182);
    doc.setFontSize(8.5);
    doc.text('Ing. Agr. ' + prof.nombre + (prof.matricula ? ' · Mat. ' + prof.matricula : '') + ' · Fecha: ' + (ot.creadaAt || '').slice(0, 10), 14, 32);

    var y = 48;
    doc.setTextColor(28, 18, 8);
    var resumen = [
      ['Lote / Cliente', (ot.loteNombre || '—') + (ot.clienteNombre ? ' (' + ot.clienteNombre + ')' : '')],
      ['Cultivo / Superficie', (ot.cultivo || '—') + ' · ' + (ot.superficieHa || '—') + ' ha'],
      ['Contratista / Encargado', (ot.destinatarioNombre || 'Sin asignar') + (ot.destinatarioTel ? ' · ' + ot.destinatarioTel : '')],
      ['Volumen de caldo / Tanques', (ot.caldoLha ? ot.caldoLha + ' L/ha' : '—') + (ot.tanques ? ' · ' + ot.tanques + ' tanques' : '')],
      ['Ventana operativa', ot.ventanaOptima || 'Verificar condiciones antes de iniciar']
    ];
    resumen.forEach(function (pair) {
      doc.setFontSize(8.5); doc.setTextColor(110, 90, 60);
      doc.text(pair[0] + ':', 14, y);
      doc.setFontSize(10.5); doc.setTextColor(28, 18, 8);
      doc.text(String(pair[1]).slice(0, 82), 66, y);
      y += 7;
    });

    if (Array.isArray(ot.productos) && ot.productos.length) {
      y += 4;
      doc.setFillColor(242, 246, 242);
      doc.rect(14, y - 5, 182, 7.5, 'F');
      doc.setFontSize(9); doc.setTextColor(20, 65, 38);
      doc.text('ORDEN DE CARGA Y DOSIS', 16, y);
      y += 7;
      ot.productos.forEach(function (p, i) {
        doc.setFontSize(9.5); doc.setTextColor(28, 18, 8);
        doc.text((i + 1) + '. ' + p.nombre + (p.sigla ? ' [' + p.sigla + ']' : ''), 16, y);
        doc.text(String(p.dosis) + ' ' + (p.unidad || ''), 118, y);
        doc.text(String(p.total || '—'), 155, y);
        y += 6.5;
        if (y > 265) { doc.addPage(); y = 20; }
      });
    }

    if (ot.notas) {
      y += 5;
      doc.setFontSize(9); doc.setTextColor(110, 90, 60);
      doc.text('Indicaciones técnicas:', 14, y);
      y += 5.5;
      doc.setFontSize(9.5); doc.setTextColor(28, 18, 8);
      var wrapped = doc.splitTextToSize(ot.notas, 180);
      doc.text(wrapped, 14, y);
      y += wrapped.length * 5 + 6;
    }

    doc.setFontSize(8); doc.setTextColor(120, 120, 120);
    doc.text('Portal de confirmación en campo (sin login): ' + (ot.fieldUrl || '').slice(0, 95), 14, 282);
    doc.save(ot.id + '_' + String(ot.loteNombre || 'lote').replace(/\s+/g, '_') + '.pdf');
    if (typeof window.amToast === 'function') window.amToast('PDF de Orden de Trabajo descargado', 'ok');
  }

  // ── MODAL INTERACTIVO DE ORDEN DE TRABAJO ───────────────────────────
  var _modalPrefill = null;

  function abrirModal(prefill) {
    _modalPrefill = prefill || {};
    var prev = document.getElementById('am-ot-modal');
    if (prev) prev.remove();

    var lote = _loteActivo();
    var ld = (lote && lote.data) || {};
    var contratistas = _leerContratistas();
    var prods = Array.isArray(_modalPrefill.productos) ? _modalPrefill.productos : [];
    var historialOT = (lote && lote.data && Array.isArray(lote.data.ordenesTrabajo)) ? lote.data.ordenesTrabajo : [];

    var optsCtr = '<option value="">— Elegir guardado o escribir nuevo —</option>' +
      contratistas.map(function (c, i) {
        return '<option value="' + i + '">' + _esc(c.nombre) + (c.telefono ? ' (' + _esc(c.telefono) + ')' : '') + '</option>';
      }).join('');

    var prodsHtml = prods.length
      ? prods.map(function (p, i) {
          return '<div style="display:flex;justify-content:space-between;gap:.5rem;padding:.35rem .5rem;background:rgba(255,255,255,.05);border-radius:7px;font-size:.75rem">' +
            '<span><strong>' + (i + 1) + '.</strong> ' + _esc(p.nombre) + (p.sigla ? ' <em style="opacity:.7">[' + _esc(p.sigla) + ']</em>' : '') + '</span>' +
            '<span><strong>' + _esc(p.dosis) + ' ' + _esc(p.unidad || '') + '</strong>' + (p.total ? ' · Total ' + _esc(p.total) : '') + '</span>' +
          '</div>';
        }).join('')
      : '<div style="font-size:.74rem;opacity:.72">Sin productos precargados — se enviarán las indicaciones y ubicación GPS del lote.</div>';

    var histHtml = historialOT.slice(0, 4).map(function (ot) {
      var esOk = ot.estado === 'ejecutada';
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:.35rem .55rem;background:rgba(255,255,255,.04);border-radius:7px;font-size:.72rem">' +
        '<div><strong>' + _esc(ot.id) + '</strong> · ' + _esc(ot.destinatarioNombre || ot.tipo) + ' · <span style="color:' + (esOk ? '#6DBF82' : '#E2BE72') + '">' + (esOk ? '✅ Ejecutada' : '⏳ Enviada') + '</span></div>' +
        (!esOk ? '<button type="button" onclick="window.amOTMarcarEjecutadaUI(\'' + _esc(ot.id) + '\')" style="background:rgba(74,140,92,.25);color:#8DD8A0;border:1px solid rgba(74,140,92,.45);border-radius:6px;padding:.2rem .5rem;font-size:.68rem;cursor:pointer">Marcar ejecutada</button>' : '') +
      '</div>';
    }).join('');

    var lblSt = 'font-size:.67rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:rgba(237,224,196,.78);display:block';
    var inpSt = 'width:100%;margin-top:.25rem;padding:.46rem .55rem;border-radius:7px;border:1px solid rgba(255,255,255,.18);background:#0C1B12;color:#F5F0E6;font-size:.8rem;font-weight:500;text-transform:none;letter-spacing:0';
    var overlay = document.createElement('div');
    overlay.id = 'am-ot-modal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10040;background:rgba(8,16,12,.78);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:1rem;overflow-y:auto';
    overlay.innerHTML =
      '<div style="width:100%;max-width:580px;background:#12261A;color:#F5F0E6;border:1px solid rgba(200,162,85,.38);border-radius:16px;padding:1.2rem 1.3rem;box-shadow:0 18px 48px rgba(0,0,0,.48)">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.85rem">' +
          '<div><div style="font-size:.66rem;font-weight:900;letter-spacing:.1em;color:#E8B84B;text-transform:uppercase">📋 Orden de Trabajo Remota</div>' +
          '<div style="font-size:1.1rem;font-weight:800;color:#F5F0E6">' + _esc(_modalPrefill.loteNombre || (lote && lote.nombre) || 'Lote') + '</div></div>' +
          '<button type="button" onclick="document.getElementById(\'am-ot-modal\').remove()" style="background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:8px;width:32px;height:32px;color:#F5F0E6;font-size:1rem;cursor:pointer">✕</button>' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin-bottom:.7rem">' +
          '<label style="' + lblSt + '">Contratista / Encargado guardado<select id="ot-ctr-sel" onchange="window.amOTCargarContratista(this.value)" style="' + inpSt + '">' + optsCtr + '</select></label>' +
          '<label style="' + lblSt + '">Ventana meteorológica<input id="ot-ventana" type="text" value="' + _esc(_modalPrefill.ventanaOptima || 'Verificar viento <15 km/h y HR >55%') + '" style="' + inpSt + '"></label>' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin-bottom:.75rem">' +
          '<label style="' + lblSt + '">Nombre destinatario<input id="ot-dest-nom" type="text" placeholder="Ej: Juan (Mosquito)" style="' + inpSt + '"></label>' +
          '<label style="' + lblSt + '">WhatsApp (ej: 3454023644)<input id="ot-dest-tel" type="tel" placeholder="5493442..." style="' + inpSt + '"></label>' +
        '</div>' +

        '<div style="margin-bottom:.75rem"><div style="font-size:.68rem;font-weight:800;color:#E8B84B;letter-spacing:.05em;margin-bottom:.38rem">RECETA / ORDEN DE CARGA</div><div style="display:flex;flex-direction:column;gap:.3rem">' + prodsHtml + '</div></div>' +

        '<label style="' + lblSt + ';margin-bottom:.9rem">Indicaciones para campo<textarea id="ot-notas" rows="2" placeholder="Ej: Arrancar por cabecera norte, dejar 100 m de buffer en el alambrado lindero..." style="' + inpSt + '">' + _esc(_modalPrefill.notas || '') + '</textarea></label>' +

        '<div style="display:flex;flex-wrap:wrap;gap:.45rem">' +
          '<button type="button" onclick="window.amOTDespachar(\'whatsapp\')" style="flex:1;min-width:165px;background:#25D366;color:#082012;border:none;border-radius:9px;padding:.58rem .85rem;font-size:.78rem;font-weight:800;cursor:pointer">📲 Enviar por WhatsApp</button>' +
          '<button type="button" onclick="window.amOTDespachar(\'abrir\')" style="background:rgba(99,179,237,.16);color:#B4DFFB;border:1px solid rgba(99,179,237,.45);border-radius:9px;padding:.58rem .75rem;font-size:.75rem;font-weight:700;cursor:pointer">📱 Vista Campo</button>' +
          '<button type="button" onclick="window.amOTDespachar(\'link\')" style="background:rgba(200,162,85,.2);color:#F4D694;border:1px solid rgba(200,162,85,.5);border-radius:9px;padding:.58rem .75rem;font-size:.75rem;font-weight:700;cursor:pointer">🔗 Copiar Link</button>' +
          '<button type="button" onclick="window.amOTDespachar(\'pdf\')" style="background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:9px;padding:.58rem .75rem;font-size:.75rem;font-weight:700;cursor:pointer">📄 PDF OT</button>' +
        '</div>' +
        (histHtml ? '<div style="margin-top:.85rem;padding-top:.7rem;border-top:1px solid rgba(255,255,255,.12)"><div style="font-size:.66rem;font-weight:800;color:rgba(245,240,230,.68);margin-bottom:.35rem">ÚLTIMAS ÓRDENES DEL LOTE</div><div style="display:flex;flex-direction:column;gap:.3rem">' + histHtml + '</div></div>' : '') +
      '</div>';

    overlay.addEventListener('click', function (e) { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
  }

  window.amOTCargarContratista = function (idx) {
    var lista = _leerContratistas();
    var c = lista[Number(idx)];
    if (!c) return;
    var n = document.getElementById('ot-dest-nom');
    var t = document.getElementById('ot-dest-tel');
    if (n) n.value = c.nombre || '';
    if (t) t.value = c.telefono || '';
  };

  function _normTelWA(raw) {
    var d = String(raw || '').replace(/[^\d]/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.indexOf('0') === 0) d = d.slice(1);
    if (d.length === 10 && d.indexOf('54') !== 0) return '549' + d;
    if (d.length === 12 && d.indexOf('54') === 0 && d.indexOf('549') !== 0) return '549' + d.slice(2);
    return d;
  }

  window.amOTDespachar = function (canal) {
    var payload = Object.assign({}, _modalPrefill || {}, {
      destinatarioNombre: (document.getElementById('ot-dest-nom') || {}).value || '',
      destinatarioTel: (document.getElementById('ot-dest-tel') || {}).value || '',
      ventanaOptima: (document.getElementById('ot-ventana') || {}).value || '',
      notas: (document.getElementById('ot-notas') || {}).value || ''
    });
    var ot = crearOT(payload);
    if (canal === 'pdf') {
      exportarPDF(ot);
    } else if (canal === 'abrir') {
      try { window.open(ot.fieldUrl, '_blank', 'noopener'); } catch (_) {}
      if (typeof window.amToast === 'function') window.amToast('Orden ' + ot.id + ' abierta en Vista Campo', 'ok');
    } else if (canal === 'link') {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ot.fieldUrl).then(function () {
          if (typeof window.amToast === 'function') window.amToast('Link de Campo copiado al portapapeles', 'ok');
        });
      }
    } else {
      var tel = _normTelWA(ot.destinatarioTel);
      var txt = buildWhatsAppText(ot, ot.fieldUrl);
      var url = 'https://wa.me/' + tel + '?text=' + encodeURIComponent(txt);
      try { window.open(url, '_blank', 'noopener'); } catch (_) {}
      if (typeof window.amToast === 'function') window.amToast('Orden ' + ot.id + ' creada y lista en WhatsApp', 'ok');
    }
    var m = document.getElementById('am-ot-modal');
    if (m) m.remove();
  };

  function renderPanelLote(lote) {
    var l = lote || _loteActivo();
    var lista = (l && l.data && Array.isArray(l.data.ordenesTrabajo)) ? l.data.ordenesTrabajo : [];
    if (!lista.length) return '';
    var items = lista.slice(0, 4).map(function (ot) {
      var ejec = ot.estado === 'ejecutada';
      var prods = (ot.productos || []).slice(0, 3).map(function (p) { return p.nombre + ' ' + p.dosis + ' ' + (p.unidad || ''); }).join(' · ');
      var badge = ejec
        ? '<span style="background:rgba(109,191,130,.18);color:#8DD8A0;padding:.15rem .48rem;border-radius:99px;font-size:.66rem;font-weight:800">✅ Ejecutada</span>'
        : '<span style="background:rgba(200,162,85,.18);color:#F4D694;padding:.15rem .48rem;border-radius:99px;font-size:.66rem;font-weight:800">⏳ Enviada</span>';
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;border-top:1px solid rgba(255,255,255,.08);padding:.55rem 0">'
        + '<div style="min-width:0;flex:1">'
        +   '<div style="font-size:.78rem;font-weight:800;color:#F5F0E6">' + _esc(ot.id) + ' · ' + _esc(String(ot.tipo || '').toUpperCase()) + ' ' + badge + '</div>'
        +   '<div style="font-size:.7rem;color:rgba(237,224,196,.68);margin-top:.12rem">' + _esc(prods || ot.notas || 'Orden operativa') + (ot.destinatarioNombre ? ' · ' + _esc(ot.destinatarioNombre) : '') + '</div>'
        + '</div>'
        + '<div style="display:flex;gap:.35rem;flex-wrap:wrap">'
        +   (!ejec ? '<button type="button" onclick="window.amOTMarcarEjecutadaUI(\'' + _esc(ot.id) + '\')" style="background:#2A6D4E;color:#fff;border:none;border-radius:7px;padding:.3rem .6rem;font-size:.7rem;font-weight:700;cursor:pointer">✅ Ejecutada</button>' : '')
        +   '<button type="button" onclick="window.amOTReenviarWhatsApp(\'' + _esc(ot.id) + '\')" style="background:rgba(37,211,102,.18);color:#8DD8A0;border:1px solid rgba(37,211,102,.35);border-radius:7px;padding:.3rem .6rem;font-size:.7rem;font-weight:700;cursor:pointer">📲 WA</button>'
        + '</div></div>';
    }).join('');
    return '<div class="dlw-panel" style="margin-top:1.1rem;border-color:rgba(200,162,85,.28)">'
      + '<div class="dlw-panel-titulo">📋 Órdenes de Trabajo del lote (' + lista.length + ')</div>'
      + items + '</div>';
  }

  window.amOTReenviarWhatsApp = function (otId) {
    var l = _loteActivo();
    var lista = (l && l.data && Array.isArray(l.data.ordenesTrabajo)) ? l.data.ordenesTrabajo : [];
    var ot = lista.find(function (x) { return x && x.id === otId; });
    if (!ot) return;
    var tel = _normTelWA(ot.destinatarioTel);
    var url = 'https://wa.me/' + tel + '?text=' + encodeURIComponent(buildWhatsAppText(ot, ot.fieldUrl || buildFieldUrl(ot)));
    try { window.open(url, '_blank', 'noopener'); } catch (_) {}
  };

  window.amOTMarcarEjecutadaUI = function (otId) {
    marcarEjecutada(otId, 'Confirmada por el profesional');
    if (typeof window.amToast === 'function') window.amToast('OT ' + otId + ' marcada como ejecutada', 'ok');
    var m = document.getElementById('am-ot-modal');
    if (m) m.remove();
    if (typeof window.dlRefrescar === 'function') window.dlRefrescar();
  };

  window.amOTRenderPanelLote = renderPanelLote;
  window.amOTCrear = crearOT;
  window.amOTAbrirModal = abrirModal;
  window.amOTMarcarEjecutada = marcarEjecutada;
  window.amOTExportarPDF = exportarPDF;
  window.amOTBuildFieldUrl = buildFieldUrl;
  window.amOTBuildWhatsAppText = buildWhatsAppText;
  window.amOTUtils = {
    toBase64Url: _toBase64Url,
    fromBase64Url: _fromBase64Url,
    buildFieldUrl: buildFieldUrl,
    buildWhatsAppText: buildWhatsAppText
  };
})();
