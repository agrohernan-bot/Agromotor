// ════════════════════════════════════════════════════════════════════
// AGROMOTOR — donde-comprar.js  v2.0
// Marketplace / Directorio Georreferenciado de Insumos y Servicios Agro
// · Lista automática de compra heredada del lote (Cultivares + Siembra + Nutrición + Pulverización)
// · Catálogo dinámico desde Supabase (public.distribuidores) + respaldo regional sin teléfonos falsos
// · Alta gratuita en 60s con geocodificación Nominatim + moderación (estado = 'pendiente')
// · Tracking silencioso de leads comerciales (public.distribuidor_leads) listo para monetizar
// · Mapa Leaflet con radio visual, Callejero/Satélite y respaldo Google Maps
// ════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  var RUBROS_LIST = [
    { key: '',               lbl: 'Todos',          ico: '📦' },
    { key: 'Semillas',       lbl: 'Semillas',       ico: '🌱' },
    { key: 'Fertilizantes',  lbl: 'Fertilizantes',  ico: '🧪' },
    { key: 'Fitosanitarios', lbl: 'Fitosanitarios', ico: '🛡️' },
    { key: 'Biológicos',     lbl: 'Biológicos',     ico: '🦠' },
    { key: 'Contratistas',   lbl: 'Contratistas',   ico: '🚜' },
    { key: 'Silobolsas',     lbl: 'Silobolsas',     ico: '🛢️' }
  ];

  var PROV_CENTROS = {
    'Buenos Aires': [-35.5, -60.5], 'Santa Fe': [-31.8, -61.2], 'Córdoba': [-32.2, -63.5],
    'Entre Ríos': [-31.8, -59.2], 'La Pampa': [-36.6, -64.3], 'Salta': [-24.8, -64.5],
    'Tucumán': [-26.8, -65.2], 'Santiago del Estero': [-27.8, -64.2], 'Chaco': [-27.2, -60.5],
    'Corrientes': [-28.5, -58.5], 'San Luis': [-33.3, -66.0], 'Mendoza': [-33.5, -68.5],
    'Misiones': [-26.9, -54.7], 'Formosa': [-25.0, -59.5], 'Río Negro': [-39.0, -67.0]
  };

  // Estado interno del módulo
  var _map = null;
  var _baseLayers = {};
  var _capaActiva = 'osm';
  var _markers = [];
  var _markerLote = null;
  var _circleRadio = null;

  var _rubroActivo = '';
  var _soloCanje = false;
  var _dbRemote = [];
  var _dbLoadedAt = 0;
  var _dbLoading = false;

  var _cartItems = [];
  var _cartLoteId = null;
  var _cartCustom = [];
  var _lastLista = [];
  var _lastSelectedId = null;

  function $(id) { return document.getElementById(id); }
  function gv(id) { var e = $(id); return e ? String(e.value || '').trim() : ''; }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normTxt(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function _haversine(lat1, lon1, lat2, lon2) {
    if (typeof window.dcDistancia === 'function') return window.dcDistancia(lat1, lon1, lat2, lon2);
    var R = 6371;
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function _getLoteActivo() {
    if (typeof window.amGetLoteActivo === 'function') return window.amGetLoteActivo();
    return null;
  }

  function _getCoordLote(lote) {
    lote = lote || _getLoteActivo();
    if (!lote) return null;
    var d = lote.data || {};
    if (Array.isArray(lote.polygon) && lote.polygon.length >= 3) {
      var sLat = 0, sLon = 0, c = 0;
      lote.polygon.forEach(function (p) {
        var la = parseFloat(p.lat), lo = parseFloat(p.lng != null ? p.lng : p.lon);
        if (isFinite(la) && isFinite(lo)) { sLat += la; sLon += lo; c++; }
      });
      if (c > 0) return { lat: sLat / c, lon: sLon / c, label: (lote.nombre || 'Lote') + ' · ' + (sLat / c).toFixed(4) + ', ' + (sLon / c).toFixed(4) };
    }
    var raw = d.coord || d.coordenadas || d.centroide || lote.coord || '';
    if (!raw) return null;
    var p = String(raw).replace(/\s/g, '').split(',');
    var lat = parseFloat(p[0]), lon = parseFloat(p[1]);
    if (!isFinite(lat) || !isFinite(lon)) return null;
    return { lat: lat, lon: lon, label: (lote.nombre ? lote.nombre + ' · ' : '') + lat.toFixed(4) + ', ' + lon.toFixed(4) };
  }

  // ── 1. CATÁLOGO DINÁMICO (Supabase + Respaldo regional sin teléfonos falsos) ──
  function _normalizarRowSupabase(r) {
    var waClean = String(r.whatsapp || '').replace(/\D/g, '');
    var telClean = String(r.telefono || '').trim();
    var tier = r.tier || 'free';
    return {
      id: String(r.id),
      nombre: r.nombre || 'Distribuidor',
      tipo: r.tipo || 'Agronomía',
      prov: r.provincia || '',
      partido: r.partido || '',
      loc: r.localidad || '',
      dir: r.direccion || '',
      lat: parseFloat(r.lat),
      lon: parseFloat(r.lon),
      tel: telClean,
      wa: waClean,
      email: r.email || '',
      web: String(r.web || '').replace(/^https?:\/\//i, ''),
      rubros: Array.isArray(r.rubros) && r.rubros.length ? r.rubros : ['Semillas'],
      especies: Array.isArray(r.especies) ? r.especies : [],
      empresas: Array.isArray(r.empresas) ? r.empresas : [],
      servicios: Array.isArray(r.servicios) ? r.servicios : [],
      promo: r.promo_texto || '',
      tier: tier,
      dest: tier === 'partner',
      ver: tier === 'partner' || tier === 'verified',
      contactoVerificado: !!(waClean || telClean || r.email),
      origen: 'supabase'
    };
  }

  function dcCargarCatalogoSupabase(force) {
    if (_dbLoading) return Promise.resolve(_dbRemote);
    if (!force && _dbLoadedAt && (Date.now() - _dbLoadedAt < 300000)) return Promise.resolve(_dbRemote);
    var sb = window.AM_SB;
    if (!sb || typeof sb.from !== 'function') return Promise.resolve(_dbRemote);
    _dbLoading = true;
    return Promise.resolve()
      .then(function () {
        return sb.from('distribuidores')
          .select('id,nombre,tipo,provincia,partido,localidad,direccion,lat,lon,telefono,whatsapp,email,web,rubros,especies,empresas,servicios,promo_texto,tier')
          .eq('estado', 'aprobado')
          .limit(300);
      })
      .then(function (res) {
        _dbLoading = false;
        _dbLoadedAt = Date.now();
        if (res && !res.error && Array.isArray(res.data)) {
          _dbRemote = res.data.map(_normalizarRowSupabase).filter(function (x) {
            return isFinite(x.lat) && isFinite(x.lon);
          });
        }
        return _dbRemote;
      })
      .catch(function () {
        _dbLoading = false;
        return _dbRemote;
      });
  }

  function dcObtenerCatalogo() {
    var base = Array.isArray(window.DC_DB) ? window.DC_DB : [];
    var seen = {};
    var out = [];
    // Primero los aprobados de Supabase (reales y Partners)
    _dbRemote.forEach(function (d) {
      seen[d.id] = true;
      out.push(d);
    });
    // Luego los polos de referencia regional (siempre sin teléfonos ficticios)
    base.forEach(function (d) {
      if (!d || seen[d.id]) return;
      seen[d.id] = true;
      out.push(Object.assign({
        rubros: ['Semillas', 'Fertilizantes', 'Fitosanitarios'],
        servicios: ['Canje'],
        tier: d.dest ? 'partner' : d.ver ? 'verified' : 'free',
        contactoVerificado: !!(d.wa || d.tel || d.email),
        origen: 'directorio_ref'
      }, d));
    });
    return out;
  }

  // ── 2. CARRITO AUTOMÁTICO DE COMPRA DEL LOTE ─────────────────────────
  function _fmtCant(total, unidad) {
    if (unidad === 'L/ha' || unidad === 'L') {
      return (total >= 100 ? Math.round(total) : total.toFixed(1)) + ' L';
    }
    if (total >= 1000) {
      return (total / 1000).toFixed(1).replace('.', ',') + ' t (' + Math.round(total).toLocaleString('es-AR') + ' kg)';
    }
    return Math.round(total).toLocaleString('es-AR') + ' kg';
  }

  function dcConstruirCarritoLote(lote) {
    lote = lote || _getLoteActivo();
    if (!lote) return { loteNombre: '', sup: 0, cultivo: '', fecha: '', items: [] };
    var d = lote.data || {};
    var ps = d.planificacionSiembra || {};
    var planV = ps.verano || {};
    var planI = ps.invierno || {};
    var cultivo = planV.cultivo || planI.cultivo || d.cultivo || '';
    var esInv = /^(trigo|cebada|colza)$/i.test(normTxt(cultivo));
    var planAct = esInv ? planI : planV;
    var fecha = planAct.fechaSiembraConf || planAct.fechaSiembraPlan || d.fechaSiembra || '';
    var sup = parseFloat(String(d.superficie || d.sup || d.areaHa || 0).replace(',', '.')) || 0;
    var items = [];

    // A. Semilla (Prescripción Variable > Cultivares + Calibrador de Siembra)
    var pv = d.prescripcionVariable && normTxt(d.prescripcionVariable.cultivo) === normTxt(cultivo) ? d.prescripcionVariable : null;
    if (cultivo) {
      var cvEl = planAct.cultivarElegido || null;
      var calMap = d.calibracionSiembra || {};
      var cal = calMap[cultivo] || calMap[cultivo.replace('í', 'i')] || null;
      var cNorm = normTxt(cultivo);
      var cantTxt = '';
      if (pv && pv.totalBolsas > 0) {
        cantTxt = pv.totalBolsas + ' ' + (pv.bolsasDesc || 'bolsas') + ' (VRA ' + pv.zonas + ' amb.)';
      } else if (pv && pv.totalSemillas > 0 && (cNorm === 'soja' || cNorm === 'trigo' || cNorm === 'cebada')) {
        cantTxt = _fmtCant(pv.totalSemillas, 'kg/ha') + ' (VRA ' + pv.zonas + ' amb.)';
      } else if (sup > 0) {
        if (cNorm === 'maiz') {
          var densM = (cal && cal.dens) || 72000;
          var pgM = (cal && cal.pg) || 90;
          var bolsasM = Math.max(1, Math.ceil((densM / (pgM / 100)) * sup / 80000));
          cantTxt = bolsasM + ' bolsas (80k sem.)';
        } else if (cNorm === 'girasol') {
          var densG = (cal && cal.dens) || 52000;
          var pgG = (cal && cal.pg) || 90;
          var bolsasG = Math.max(1, Math.ceil((densG / (pgG / 100)) * sup / 60000));
          cantTxt = bolsasG + ' bolsas (60k sem.)';
        } else if (cNorm === 'sorgo') {
          var kgS = Math.round(((cal && cal.dens) || 180000) / (((cal && cal.pg) || 85) / 100) * (((cal && cal.pms) || 26) / 1e6) * sup);
          cantTxt = Math.max(1, Math.ceil(kgS / 20)) + ' bolsas (20 kg · ' + kgS + ' kg)';
        } else {
          var defD = cNorm === 'soja' ? 320000 : 3000000;
          var defPms = cNorm === 'soja' ? 160 : 38;
          var densO = (cal && cal.dens) || defD;
          var pgO = (cal && cal.pg) || 88;
          var pmsO = (cal && cal.pms) || defPms;
          var kgTot = (densO / (pgO / 100)) * (pmsO / 1e6) * sup;
          cantTxt = _fmtCant(kgTot, 'kg/ha');
        }
      }
      var nombreSem = 'Semilla ' + cultivo + (cvEl && cvEl.nombre ? (' ' + cvEl.nombre + (cvEl.empresa ? ' (' + cvEl.empresa + ')' : '')) : '');
      items.push({
        id: 'sem-' + cNorm,
        rubro: 'Semillas',
        ico: '🌱',
        nombre: nombreSem,
        cantidad: cantTxt || (sup > 0 ? (sup.toFixed(1) + ' ha') : 'A definir según superficie'),
        fuente: pv ? 'Siembra Variable' : (cvEl ? 'Cultivares + Siembra' : 'Planificación'),
        checked: true
      });
    }

    // B. Fertilizantes (Nutrición)
    var nut = d.nutricionPlan;
    if (nut && nut.resultados) {
      var supNut = parseFloat(nut.superficie) || sup || 0;
      ['N', 'P', 'S', 'K', 'Zn'].forEach(function (k) {
        var r = nut.resultados[k];
        if (!r || !(r.kgFert > 0)) return;
        var un = r.unidadProd || 'kg/ha';
        var totStr = supNut > 0 ? _fmtCant(r.kgFert * supNut, un) : (r.kgFert + ' ' + un);
        items.push({
          id: 'nut-' + k,
          rubro: 'Fertilizantes',
          ico: '🧪',
          nombre: r.fertNombre || ('Fertilizante ' + k),
          cantidad: totStr + ' (' + r.kgFert + ' ' + un + ')',
          fuente: 'Nutrición',
          checked: true
        });
      });
    }

    // C. Fitosanitarios (Pulverización)
    var pulv = d.pulverizacion && d.pulverizacion.ultimaAplicacion;
    if (pulv && (pulv.producto || (Array.isArray(pulv.productos) && pulv.productos.length))) {
      var prods = Array.isArray(pulv.productos) && pulv.productos.length
        ? pulv.productos
        : [{ nombre: pulv.producto, dosis: pulv.dosis, unidad: pulv.unidad || 'L/ha' }];
      prods.slice(0, 4).forEach(function (pr, idx) {
        var nm = pr.nombre || pr.producto || '';
        if (!nm) return;
        var dos = parseFloat(pr.dosis) || 0;
        var un = pr.unidad || 'L/ha';
        var cant = (dos > 0 && sup > 0) ? _fmtCant(dos * sup, un) : (dos > 0 ? (dos + ' ' + un) : 'Según receta');
        items.push({
          id: 'pulv-' + idx,
          rubro: 'Fitosanitarios',
          ico: '🛡️',
          nombre: nm,
          cantidad: cant,
          fuente: 'Pulverización',
          checked: true
        });
      });
    }

    // D. Ítems manuales agregados en esta sesión
    _cartCustom.forEach(function (cm) { items.push(cm); });

    return {
      loteId: lote.id || '',
      loteNombre: lote.nombre || 'Lote activo',
      sup: sup,
      cultivo: cultivo,
      fecha: fecha,
      lugar: d['geo-lugar'] || '',
      items: items
    };
  }

  function _sincronizarCarrito() {
    var lote = _getLoteActivo();
    var lid = lote ? lote.id : null;
    if (lid !== _cartLoteId) {
      _cartLoteId = lid;
      _cartCustom = [];
    }
    var prevChecked = {};
    _cartItems.forEach(function (it) { prevChecked[it.id] = it.checked; });
    var built = dcConstruirCarritoLote(lote);
    built.items.forEach(function (it) {
      if (prevChecked.hasOwnProperty(it.id)) it.checked = prevChecked[it.id];
    });
    _cartItems = built.items;
    return built;
  }

  function dcTextoPedido(destinatarioNombre) {
    var lote = _getLoteActivo();
    var built = dcConstruirCarritoLote(lote);
    var activos = _cartItems.length
      ? _cartItems.filter(function (i) { return i.checked; })
      : built.items;
    var ses = window.AM_SESION || {};
    var prof = ses.nombre ? ('soy ' + ses.nombre + ' ') : '';
    var coord = _getCoordLote(lote);
    var zonaTxt = built.lugar || (coord ? ('zona ' + coord.lat.toFixed(2) + ', ' + coord.lon.toFixed(2)) : 'Argentina');
    var saludo = destinatarioNombre ? ('Hola ' + destinatarioNombre + ', ') : 'Hola, ';
    var lineas = [
      saludo + prof + '(vía AgroMotor).',
      'Necesito cotización para el lote ' + (built.loteNombre || 'activo') +
        (built.sup > 0 ? (' (' + built.sup.toFixed(1) + ' ha') : '(') +
        (built.cultivo ? (' · ' + built.cultivo) : '') +
        ' · ' + zonaTxt + '):'
    ];
    if (activos.length) {
      activos.forEach(function (it) {
        lineas.push('• ' + it.rubro + ': ' + it.nombre + ' — ' + it.cantidad);
      });
    } else {
      lineas.push('• Insumos agrícolas para campaña ' + (built.cultivo || 'actual'));
    }
    if (built.fecha) {
      lineas.push('• Fecha estimada: ' + built.fecha.split('-').reverse().join('/'));
    }
    lineas.push('¿Tienen stock, precio y opciones de canje o financiación?');
    lineas.push('— Generado con AgroMotor (agromotor.com.ar)');
    return lineas.join('\n');
  }

  function _renderCarritoUI(built) {
    var box = $('dc-carrito-box');
    if (!box) return;
    var activos = _cartItems.filter(function (i) { return i.checked; });
    var hasItems = _cartItems.length > 0;
    var supTxt = built.sup > 0 ? (built.sup.toFixed(1) + ' ha') : 'sin superficie';
    var subTxt = built.loteNombre
      ? (esc(built.loteNombre) + ' · ' + esc(supTxt) + (built.cultivo ? ' · ' + esc(built.cultivo) : '') + (built.fecha ? ' · siembra ' + built.fecha.split('-').reverse().join('/') : ''))
      : 'Seleccioná un lote para armar tu lista de insumos automáticamente';

    var html = '<div class="dc-cart-head">';
    html +=   '<div>';
    html +=     '<div class="dc-cart-title">🛒 Pedido Técnico del Lote <span class="dc-cart-count">' + activos.length + ' ítem' + (activos.length !== 1 ? 's' : '') + '</span></div>';
    html +=     '<div class="dc-cart-sub">' + subTxt + '</div>';
    html +=   '</div>';
    html +=   '<div class="dc-cart-actions">';
    html +=     '<button type="button" class="dc-btn-ghost" onclick="window.dcCopiarPedido()" title="Copiar texto listo para pegar en WhatsApp o email">📋 Copiar pedido</button>';
    html +=     '<button type="button" class="dc-btn-wa" onclick="window.dcEnviarPedidoWAGeneral()" title="Abrir WhatsApp y elegir cualquier contacto de tu agenda">💬 Enviar a mi agronomía</button>';
    html +=   '</div>';
    html += '</div>';

    if (hasItems) {
      html += '<div class="dc-cart-items">';
      _cartItems.forEach(function (it, idx) {
        html += '<label class="dc-cart-chip' + (it.checked ? ' is-on' : '') + '">';
        html +=   '<input type="checkbox" ' + (it.checked ? 'checked' : '') + ' onchange="window.dcToggleCartItem(' + idx + ')">';
        html +=   '<span>' + it.ico + ' <strong>' + esc(it.nombre) + '</strong> · ' + esc(it.cantidad) + '</span>';
        html +=   '<small>' + esc(it.fuente) + '</small>';
        html += '</label>';
      });
      html += '</div>';
    } else {
      html += '<div class="dc-cart-empty">Cargá un cultivo en Planificación, Nutrición o Pulverización para completar este pedido automáticamente, o sumá un ítem manual abajo.</div>';
    }

    html += '<div class="dc-cart-add">';
    html +=   '<input type="text" id="dc-custom-item" class="dc-input-sm" placeholder="Sumar ítem o labor (ej. Silobolsa 9 pies — 2 u. · Contratista siembra)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();window.dcAgregarItemManual();}">';
    html +=   '<button type="button" class="dc-btn-add" onclick="window.dcAgregarItemManual()">+ Sumar</button>';
    html +=   '<button type="button" class="dc-btn-quick" onclick="window.dcSumarServicioRapido(\'Servicio de Siembra\')">+ 🚜 Siembra</button>';
    html +=   '<button type="button" class="dc-btn-quick" onclick="window.dcSumarServicioRapido(\'Servicio de Pulverización\')">+ 🚜 Pulv.</button>';
    html += '</div>';

    box.innerHTML = html;
  }

  // ── 3. TRACKING SILENCIOSO DE LEADS COMERCIALES ──────────────────────
  function dcRegistrarLead(dist, accion) {
    try {
      var sb = window.AM_SB;
      if (!sb || typeof sb.from !== 'function') return;
      var lote = _getLoteActivo();
      var coord = _getCoordLote(lote);
      var built = dcConstruirCarritoLote(lote);
      var payload = {
        distribuidor_id: String((dist && dist.id) || 'general'),
        distribuidor_nombre: String((dist && dist.nombre) || 'Búsqueda general'),
        accion: accion,
        rubros: _cartItems.filter(function (i) { return i.checked; }).map(function (i) { return i.rubro; }),
        cultivo: built.cultivo || '',
        superficie_ha: built.sup > 0 ? Math.round(built.sup * 10) / 10 : null,
        zona_lat: coord ? Number(coord.lat.toFixed(5)) : null,
        zona_lon: coord ? Number(coord.lon.toFixed(5)) : null,
        user_id: (window.AM_SESION && window.AM_SESION.id) || null
      };
      sb.from('distribuidor_leads').insert(payload).then(function () {}).catch(function () {});
    } catch (_) {}
  }

  // ── 4. MAPA LEAFLET (Callejero / Satélite + Radio visual) ────────────
  function _initMapa(lat, lon) {
    var el = $('mp-mapa');
    var ph = $('mp-mapa-placeholder');
    if (!el || typeof window.L === 'undefined') return;
    if (ph) ph.style.display = 'none';
    el.style.display = 'block';
    if (!_map) {
      _map = window.L.map(el, { zoomControl: true }).setView([lat, lon], 8);
      _baseLayers.osm = window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap', maxZoom: 18
      });
      _baseLayers.sat = window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '© Esri', maxZoom: 18
      });
      _baseLayers[_capaActiva].addTo(_map);
    } else {
      setTimeout(function () { if (_map) _map.invalidateSize(); }, 100);
    }
  }

  function _iconoPin(tier, ver) {
    var bg = tier === 'partner' ? '#C8A255' : ver ? '#2E8B57' : '#3C5F4C';
    var border = tier === 'partner' ? '#FFF3D1' : '#DDF6E4';
    var txt = tier === 'partner' ? '⭐' : ver ? '✓' : '🏪';
    return window.L.divIcon({
      className: 'dc-pin-icon',
      html: '<div style="width:30px;height:30px;border-radius:50%;background:' + bg + ';border:2px solid ' + border + ';display:flex;align-items:center;justify-content:center;font-size:13px;color:#fff;font-weight:800;box-shadow:0 3px 10px rgba(0,0,0,.45)">' + txt + '</div>',
      iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -16]
    });
  }

  function _iconoLote() {
    return window.L.divIcon({
      className: 'dc-pin-lote',
      html: '<div style="width:34px;height:34px;border-radius:50%;background:#E05A3A;border:3px solid #FFF;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 0 0 6px rgba(224,90,58,.28),0 3px 10px rgba(0,0,0,.45)">📍</div>',
      iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -18]
    });
  }

  // ── 5. FILTRADO Y RENDER PRINCIPAL ───────────────────────────────────
  function _renderRubrosChips() {
    var wrap = $('dc-rubros-bar');
    if (!wrap) return;
    var html = RUBROS_LIST.map(function (r) {
      var on = _rubroActivo === r.key;
      return '<button type="button" class="dc-rubro-chip' + (on ? ' active' : '') + '" onclick="window.dcSetRubro(\'' + r.key + '\')">' + r.ico + ' ' + r.lbl + '</button>';
    }).join('');
    html += '<button type="button" class="dc-rubro-chip dc-rubro-canje' + (_soloCanje ? ' active' : '') + '" onclick="window.dcToggleCanje()">💰 Canje / Financiación</button>';
    wrap.innerHTML = html;
  }

  function _urlGoogleMapsBusqueda(q, lat, lon) {
    var query = encodeURIComponent(q || 'agronomia insumos agropecuarios');
    if (lat != null && lon != null) {
      return 'https://www.google.com/maps/search/' + query + '/@' + lat.toFixed(4) + ',' + lon.toFixed(4) + ',11z';
    }
    return 'https://www.google.com/maps/search/' + query + '+Argentina';
  }

  function dcFiltrar() {
    var built = _sincronizarCarrito();
    _renderCarritoUI(built);
    _renderRubrosChips();

    var query = normTxt(gv('dc-buscar'));
    var especie = gv('mp-especie');
    var tipo = gv('mp-tipo');
    var radio = parseInt(gv('mp-radio') || '200', 10) || 200;
    var soloDest = !!($('mp-solo-dest') && $('mp-solo-dest').checked);
    var soloVer = !!($('mp-solo-ver') && $('mp-solo-ver').checked);

    var coord = _getCoordLote();
    var latLote = coord ? coord.lat : null;
    var lonLote = coord ? coord.lon : null;

    var catalogo = dcObtenerCatalogo();
    var filtrosBase = function (d) {
      if (_rubroActivo && (!Array.isArray(d.rubros) || d.rubros.indexOf(_rubroActivo) < 0)) return false;
      if (_soloCanje) {
        var servs = (d.servicios || []).join(' ') + ' ' + (d.promo || '');
        if (!/canje|financiaci/i.test(servs)) return false;
      }
      if (especie && Array.isArray(d.especies) && d.especies.length && d.especies.indexOf(especie) < 0) return false;
      if (tipo && d.tipo !== tipo) return false;
      if (soloDest && d.tier !== 'partner' && !d.dest) return false;
      if (soloVer && !d.ver && !d.contactoVerificado) return false;
      if (query) {
        var hay = normTxt([d.nombre, d.loc, d.prov, d.partido, d.tipo, (d.empresas || []).join(' '), (d.rubros || []).join(' '), d.promo || ''].join(' '));
        if (hay.indexOf(query) < 0) return false;
      }
      return true;
    };

    var lista = catalogo.filter(filtrosBase).map(function (d) {
      var km = (latLote !== null && isFinite(d.lat) && isFinite(d.lon)) ? _haversine(latLote, lonLote, d.lat, d.lon) : null;
      return Object.assign({}, d, { _km: km });
    });

    var radioAuto = false;
    if (latLote !== null && radio < 99999) {
      var enRadio = lista.filter(function (d) { return d._km !== null && d._km <= radio; });
      if (enRadio.length > 0) {
        lista = enRadio;
      } else if (lista.length > 0) {
        lista = lista.sort(function (a, b) { return (a._km || 99999) - (b._km || 99999); }).slice(0, 6);
        radioAuto = true;
      }
    }

    // Ordenamiento comercial justo: Partners en radio primero -> Verificados con contacto -> Distancia
    lista.sort(function (a, b) {
      var pA = (a.tier === 'partner' || a.dest) && (a._km == null || a._km <= 200) ? 2 : (a.contactoVerificado ? 1 : 0);
      var pB = (b.tier === 'partner' || b.dest) && (b._km == null || b._km <= 200) ? 2 : (b.contactoVerificado ? 1 : 0);
      if (pB !== pA) return pB - pA;
      if (a._km !== null && b._km !== null) return a._km - b._km;
      return a.nombre.localeCompare(b.nombre, 'es');
    });

    _lastLista = lista;

    // Banner de lote + link directo Google Maps fallback
    var banner = $('mp-lote-banner');
    if (banner) {
      var gmapsUrl = _urlGoogleMapsBusqueda((_rubroActivo === 'Contratistas' ? 'contratista agricola siembra cosecha' : 'agronomia insumos agropecuarios') + (built.lugar ? ' ' + built.lugar : ''), latLote, lonLote);
      banner.classList.remove('hidden');
      banner.innerHTML =
        '<div class="dc-lote-bar-inner">' +
          '<div><strong>📍 ' + (coord ? esc(coord.label) : 'Vista nacional Argentina') + '</strong>' +
            '<span class="dc-lote-bar-sub">' + (coord ? (' · radio ' + (radio >= 99999 ? 'todo el país' : radio + ' km')) : ' · elegí un lote con ubicación para ordenar por km') + '</span>' +
          '</div>' +
          '<a class="dc-gmaps-link" href="' + gmapsUrl + '" target="_blank" rel="noopener" onclick="window.dcTrackGmapsFallback()">🗺️ Ver más en Google Maps →</a>' +
        '</div>';
    }

    // Actualizar mapa Leaflet
    var cLat = latLote != null ? latLote : -32.8;
    var cLon = lonLote != null ? lonLote : -60.8;
    _initMapa(cLat, cLon);

    if (_map && typeof window.L !== 'undefined') {
      _markers.forEach(function (m) { m.remove(); });
      _markers = [];
      if (_markerLote) { _markerLote.remove(); _markerLote = null; }
      if (_circleRadio) { _circleRadio.remove(); _circleRadio = null; }

      if (latLote !== null) {
        _markerLote = window.L.marker([latLote, lonLote], { icon: _iconoLote(), zIndexOffset: 1000 })
          .addTo(_map)
          .bindPopup('<strong>📍 ' + esc(built.loteNombre || 'Tu lote') + '</strong>');
        if (radio < 99999 && !radioAuto) {
          _circleRadio = window.L.circle([latLote, lonLote], {
            radius: radio * 1000,
            color: '#6DBF82',
            weight: 1.5,
            dashArray: '6,6',
            fillColor: '#6DBF82',
            fillOpacity: 0.06
          }).addTo(_map);
        }
      }

      lista.forEach(function (d) {
        if (!isFinite(d.lat) || !isFinite(d.lon)) return;
        var m = window.L.marker([d.lat, d.lon], { icon: _iconoPin(d.tier, d.ver) })
          .addTo(_map)
          .bindPopup(
            '<div style="font-family:DM Sans,sans-serif;min-width:210px;color:#1b261e">' +
              '<div style="font-weight:800;font-size:.88rem;margin-bottom:.2rem">' + (d.tier === 'partner' ? '⭐ ' : '') + esc(d.nombre) + '</div>' +
              '<div style="font-size:.74rem;color:#555;margin-bottom:.35rem">' + esc(d.tipo) + ' · ' + esc(d.loc) + ', ' + esc(d.prov) + (d._km != null ? ' · <strong>' + d._km.toFixed(0) + ' km</strong>' : '') + '</div>' +
              (d.promo ? '<div style="font-size:.72rem;background:#fef6e0;color:#7a5200;padding:.25rem .45rem;border-radius:6px;margin-bottom:.4rem;font-weight:700">✨ ' + esc(d.promo) + '</div>' : '') +
              '<div style="display:flex;gap:.35rem;flex-wrap:wrap">' +
                (d.wa ? '<button type="button" onclick="window.dcCotizarWA(\'' + esc(d.id) + '\')" style="background:#25D366;color:#fff;border:none;padding:.32rem .6rem;border-radius:6px;font-size:.72rem;font-weight:700;cursor:pointer">💬 Cotizar WA</button>' : '') +
                '<a href="' + _urlGoogleMapsBusqueda(d.nombre + ' ' + d.loc + ' ' + d.prov, d.lat, d.lon) + '" target="_blank" rel="noopener" style="background:#1c4d2e;color:#fff;padding:.32rem .6rem;border-radius:6px;font-size:.72rem;font-weight:700;text-decoration:none">🧭 Google Maps</a>' +
              '</div>' +
            '</div>',
            { maxWidth: 290 }
          );
        m._dcId = d.id;
        m.on('click', function () { dcSeleccionar(d.id); });
        _markers.push(m);
      });

      if (_markers.length > 0) {
        var grp = window.L.featureGroup(_markers.concat(_markerLote ? [_markerLote] : []));
        _map.fitBounds(grp.getBounds().pad(0.14), { maxZoom: 11 });
      } else if (latLote !== null) {
        _map.setView([latLote, lonLote], 9);
      }
    }

    // Contador y lista lateral Dark Executive
    var countEl = $('mp-count');
    if (countEl) {
      var verifCount = lista.filter(function (d) { return d.contactoVerificado; }).length;
      var radTxt = radioAuto ? (' · sin resultados en ' + radio + ' km (mostrando más cercanos)') : (latLote !== null && radio < 99999 ? (' en radio de ' + radio + ' km') : '');
      countEl.innerHTML = '<strong>' + lista.length + '</strong> punto' + (lista.length !== 1 ? 's' : '') + ' en mapa' + radTxt +
        (verifCount > 0 ? (' · <span style="color:#8DD8A0">' + verifCount + ' con contacto verificado</span>') : ' · <span style="color:#F5D27E">Directorio abierto para altas gratuitas</span>');
    }

    var listaEl = $('mp-lista');
    if (listaEl) {
      if (lista.length === 0) {
        var gmEmpty = _urlGoogleMapsBusqueda((query || _rubroActivo || 'agronomia insumos agropecuarios') + ' ' + (built.lugar || ''), latLote, lonLote);
        listaEl.innerHTML =
          '<div class="dc-empty">' +
            '<div style="font-size:1.4rem;margin-bottom:.35rem">🔍</div>' +
            '<div style="font-weight:700;margin-bottom:.25rem">No hay comercios cargados con esos filtros</div>' +
            '<div style="font-size:.74rem;opacity:.75;margin-bottom:.7rem">Ampliá el radio, probá otro rubro o buscá comercios reales de la zona en Google Maps.</div>' +
            '<div style="display:flex;gap:.45rem;justify-content:center;flex-wrap:wrap">' +
              '<a class="dc-btn-wa" href="' + gmEmpty + '" target="_blank" rel="noopener" onclick="window.dcTrackGmapsFallback()">🗺️ Buscar en Google Maps</a>' +
              '<button type="button" class="dc-btn-ghost" onclick="window.dcAbrirModalAlta()">🏪 Sumar mi negocio gratis</button>' +
            '</div>' +
          '</div>';
      } else {
        listaEl.innerHTML = lista.map(function (d) {
          var isPartner = d.tier === 'partner' || d.dest;
          var kmTxt = d._km != null ? (d._km.toFixed(0) + ' km') : '';
          var kmTone = d._km == null ? '' : d._km <= 50 ? 'near' : d._km <= 120 ? 'mid' : 'far';
          var gmUrl = _urlGoogleMapsBusqueda(d.nombre + ' ' + d.loc + ' ' + d.prov, d.lat, d.lon);
          var badgeHtml = '';
          if (isPartner) badgeHtml += '<span class="dc-badge dc-badge-partner">⭐ Partner</span>';
          else if (d.ver || d.contactoVerificado) badgeHtml += '<span class="dc-badge dc-badge-ver">✓ Verificado</span>';
          else badgeHtml += '<span class="dc-badge dc-badge-ref">📍 Polo regional</span>';

          var rubrosHtml = (d.rubros || []).slice(0, 4).map(function (rb) {
            return '<span class="dc-tag">' + esc(rb) + '</span>';
          }).join('');
          var servHtml = (d.servicios || []).slice(0, 3).map(function (sv) {
            return '<span class="dc-tag dc-tag-serv">' + esc(sv) + '</span>';
          }).join('');

          var actionsHtml = '';
          if (d.wa) {
            actionsHtml += '<button type="button" class="dc-act dc-act-wa" onclick="event.stopPropagation();window.dcCotizarWA(\'' + esc(d.id) + '\')">💬 Cotizar WA</button>';
          }
          if (d.tel) {
            actionsHtml += '<a class="dc-act dc-act-tel" href="tel:+54' + d.tel.replace(/\D/g, '').slice(-10) + '" onclick="event.stopPropagation();window.dcTrackAccion(\'' + esc(d.id) + '\',\'llamar\')">📞 Llamar</a>';
          }
          if (d.email) {
            actionsHtml += '<button type="button" class="dc-act dc-act-mail" onclick="event.stopPropagation();window.dcCotizarEmail(\'' + esc(d.id) + '\')">✉️ Email</button>';
          }
          if (!d.contactoVerificado) {
            actionsHtml += '<a class="dc-act dc-act-maps" href="' + gmUrl + '" target="_blank" rel="noopener" onclick="event.stopPropagation();window.dcTrackAccion(\'' + esc(d.id) + '\',\'como_llegar\')">🔍 Ver comercios en ' + esc(d.loc) + '</a>';
            actionsHtml += '<button type="button" class="dc-act dc-act-claim" onclick="event.stopPropagation();window.dcReclamarFicha(\'' + esc(d.id) + '\')">🏪 Sumar mi local aquí</button>';
          } else {
            actionsHtml += '<a class="dc-act dc-act-maps" href="' + gmUrl + '" target="_blank" rel="noopener" onclick="event.stopPropagation();window.dcTrackAccion(\'' + esc(d.id) + '\',\'como_llegar\')">🧭 Cómo llegar</a>';
          }

          return '<div class="dc-card' + (isPartner ? ' is-partner' : '') + (_lastSelectedId === d.id ? ' is-sel' : '') + '" onclick="window.dcSeleccionar(\'' + esc(d.id) + '\')">' +
            '<div class="dc-card-top">' +
              '<div style="min-width:0">' +
                '<div class="dc-card-name">' + esc(d.nombre) + '</div>' +
                '<div class="dc-card-loc">' + esc(d.tipo) + ' · ' + esc(d.loc) + ', ' + esc(d.prov) + '</div>' +
              '</div>' +
              '<div class="dc-card-right">' +
                (kmTxt ? '<span class="dc-km ' + kmTone + '">' + kmTxt + '</span>' : '') +
                badgeHtml +
              '</div>' +
            '</div>' +
            (d.promo ? '<div class="dc-promo">✨ ' + esc(d.promo) + '</div>' : '') +
            '<div class="dc-tags">' + rubrosHtml + servHtml + '</div>' +
            (d.empresas && d.empresas.length ? '<div class="dc-brands">Marcas ref.: ' + esc(d.empresas.slice(0, 5).join(' · ')) + '</div>' : '') +
            '<div class="dc-card-acts">' + actionsHtml + '</div>' +
          '</div>';
        }).join('');
      }
    }

    _renderMisSolicitudes();
  }

  function _renderMisSolicitudes() {
    var box = $('dc-mis-altas');
    if (!box) return;
    try {
      var list = JSON.parse(localStorage.getItem('am_dc_mis_altas_v1') || '[]');
      if (!Array.isArray(list) || !list.length) { box.innerHTML = ''; return; }
      var last = list[0];
      box.innerHTML = '<div class="dc-pending-pill">✅ Solicitud enviada: <strong>' + esc(last.nombre) + '</strong> (' + esc(last.localidad) + ') — pendiente de verificación</div>';
    } catch (_) { box.innerHTML = ''; }
  }

  function dcSeleccionar(id) {
    var d = _lastLista.find(function (x) { return x.id === id; }) || dcObtenerCatalogo().find(function (x) { return x.id === id; });
    if (!d) return;
    _lastSelectedId = d.id;
    if (_map && isFinite(d.lat) && isFinite(d.lon)) {
      _map.setView([d.lat, d.lon], 11);
      var mk = _markers.find(function (m) { return m._dcId === d.id; });
      if (mk) mk.openPopup();
    }
  }

  // ── 6. ACCIONES DE COTIZACIÓN Y CARRITO ──────────────────────────────
  function dcCotizarWA(id) {
    var d = _lastLista.find(function (x) { return x.id === id; }) || dcObtenerCatalogo().find(function (x) { return x.id === id; });
    if (!d || !d.wa) return;
    dcRegistrarLead(d, 'cotizar_wa');
    var txt = dcTextoPedido(d.nombre);
    window.open('https://wa.me/' + d.wa + '?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  }

  function dcCotizarEmail(id) {
    var d = _lastLista.find(function (x) { return x.id === id; }) || dcObtenerCatalogo().find(function (x) { return x.id === id; });
    if (!d || !d.email) return;
    dcRegistrarLead(d, 'cotizar_email');
    var txt = dcTextoPedido(d.nombre);
    var built = dcConstruirCarritoLote();
    var subj = 'Pedido de cotización AgroMotor — ' + (built.cultivo || 'Insumos') + (built.sup > 0 ? (' (' + built.sup.toFixed(0) + ' ha)') : '');
    window.location.href = 'mailto:' + encodeURIComponent(d.email) + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(txt);
  }

  function dcEnviarPedidoWAGeneral() {
    dcRegistrarLead({ id: 'wa_directo', nombre: 'WhatsApp agenda propia' }, 'cotizar_multi');
    var txt = dcTextoPedido('');
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  }

  function dcCopiarPedido() {
    var txt = dcTextoPedido('');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        if (typeof window.amToast === 'function') window.amToast('Pedido técnico copiado al portapapeles', 'ok');
      }).catch(function () {});
    } else if (typeof window.amToast === 'function') {
      window.amToast('Listo para pegar en WhatsApp', 'ok');
    }
    return txt;
  }

  function dcToggleCartItem(idx) {
    if (_cartItems[idx]) {
      _cartItems[idx].checked = !_cartItems[idx].checked;
      _renderCarritoUI(dcConstruirCarritoLote());
    }
  }

  function dcAgregarItemManual() {
    var inp = $('dc-custom-item');
    if (!inp) return;
    var val = String(inp.value || '').trim();
    if (!val) return;
    var esServ = /siembra|pulveriz|cosech|contrat|flete|embols/i.test(val);
    _cartCustom.push({
      id: 'man-' + Date.now(),
      rubro: esServ ? 'Contratistas' : 'Insumo',
      ico: esServ ? '🚜' : '📦',
      nombre: val,
      cantidad: 'A cotizar',
      fuente: 'Manual',
      checked: true
    });
    inp.value = '';
    var built = _sincronizarCarrito();
    _renderCarritoUI(built);
  }

  function dcSumarServicioRapido(nombreServ) {
    var built = dcConstruirCarritoLote();
    var cant = built.sup > 0 ? (built.sup.toFixed(1) + ' ha') : 'A cotizar';
    _cartCustom.push({
      id: 'srv-' + Date.now(),
      rubro: 'Contratistas',
      ico: '🚜',
      nombre: nombreServ,
      cantidad: cant,
      fuente: 'Contratista',
      checked: true
    });
    _rubroActivo = 'Contratistas';
    dcFiltrar();
  }

  // ── 7. MODAL DE ALTA GRATUITA EN 60 SEGUNDOS ─────────────────────────
  function dcAbrirModalAlta(prefill) {
    var modal = $('dc-modal-alta');
    if (!modal) return;
    modal.classList.remove('hidden');
    var form = $('dc-form-alta');
    if (form) form.reset();
    var status = $('dc-alta-status');
    if (status) status.innerHTML = '';
    if ($('dc-alta-lat')) $('dc-alta-lat').value = '';
    if ($('dc-alta-lon')) $('dc-alta-lon').value = '';
    if (prefill) {
      if ($('dc-alta-nombre') && prefill.nombre) $('dc-alta-nombre').value = prefill.nombre;
      if ($('dc-alta-tipo') && prefill.tipo) $('dc-alta-tipo').value = prefill.tipo;
      if ($('dc-alta-loc') && prefill.loc) $('dc-alta-loc').value = prefill.loc;
      if ($('dc-alta-prov') && prefill.prov) $('dc-alta-prov').value = prefill.prov;
      if ($('dc-alta-lat') && isFinite(prefill.lat)) $('dc-alta-lat').value = String(prefill.lat);
      if ($('dc-alta-lon') && isFinite(prefill.lon)) $('dc-alta-lon').value = String(prefill.lon);
    }
  }

  function dcCerrarModalAlta() {
    var modal = $('dc-modal-alta');
    if (modal) modal.classList.add('hidden');
  }

  function dcReclamarFicha(id) {
    var d = _lastLista.find(function (x) { return x.id === id; }) || dcObtenerCatalogo().find(function (x) { return x.id === id; });
    if (!d) return dcAbrirModalAlta();
    dcAbrirModalAlta({
      nombre: '',
      tipo: d.tipo,
      loc: d.loc,
      prov: d.prov,
      lat: d.lat,
      lon: d.lon
    });
  }

  function _geocodificarAR(localidad, provincia) {
    var q = encodeURIComponent(localidad + ', ' + provincia + ', Argentina');
    var url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ar&q=' + q;
    if (typeof window.fetch !== 'function') {
      var fb = PROV_CENTROS[provincia] || [-32.8, -60.8];
      return Promise.resolve({ lat: fb[0], lon: fb[1], approx: true });
    }
    return fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (arr) {
        if (Array.isArray(arr) && arr[0] && isFinite(parseFloat(arr[0].lat))) {
          return { lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon), approx: false };
        }
        var fb = PROV_CENTROS[provincia] || [-32.8, -60.8];
        return { lat: fb[0], lon: fb[1], approx: true };
      })
      .catch(function () {
        var fb = PROV_CENTROS[provincia] || [-32.8, -60.8];
        return { lat: fb[0], lon: fb[1], approx: true };
      });
  }

  function _normalizarWAArgentina(raw) {
    var dig = String(raw || '').replace(/\D/g, '');
    if (!dig) return '';
    if (dig.indexOf('549') === 0) return dig;
    if (dig.indexOf('54') === 0) return '549' + dig.slice(2);
    if (dig.indexOf('0') === 0) dig = dig.slice(1);
    return '549' + dig;
  }

  function dcEnviarAltaDistribuidor(ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var nombre = gv('dc-alta-nombre');
    var tipo = gv('dc-alta-tipo') || 'Agronomía';
    var loc = gv('dc-alta-loc');
    var prov = gv('dc-alta-prov');
    var waRaw = gv('dc-alta-wa');
    var email = gv('dc-alta-email');
    var web = gv('dc-alta-web').replace(/^https?:\/\//i, '');
    var marcasRaw = gv('dc-alta-marcas');
    var promo = gv('dc-alta-promo');
    var contacto = gv('dc-alta-contacto');
    var interesPartner = !!($('dc-alta-partner') && $('dc-alta-partner').checked);
    var status = $('dc-alta-status');

    if (nombre.length < 2 || loc.length < 2 || !prov) {
      if (status) status.innerHTML = '<div class="dc-alta-err">Completá al menos nombre comercial, localidad y provincia.</div>';
      return false;
    }

    var rubros = [];
    document.querySelectorAll('input[name="dc-alta-rubro"]:checked').forEach(function (el) { rubros.push(el.value); });
    if (!rubros.length) rubros = ['Semillas'];

    var servicios = [];
    document.querySelectorAll('input[name="dc-alta-serv"]:checked').forEach(function (el) { servicios.push(el.value); });

    var empresas = marcasRaw
      ? marcasRaw.split(/[,;·]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12)
      : [];

    var wa = _normalizarWAArgentina(waRaw);
    var latIn = parseFloat(gv('dc-alta-lat'));
    var lonIn = parseFloat(gv('dc-alta-lon'));

    if (status) status.innerHTML = '<div class="dc-alta-wait">📍 Ubicando en el mapa y guardando tu ficha...</div>';

    var geoProm = (isFinite(latIn) && isFinite(lonIn))
      ? Promise.resolve({ lat: latIn, lon: lonIn, approx: false })
      : _geocodificarAR(loc, prov);

    return geoProm.then(function (geo) {
      var row = {
        nombre: nombre,
        tipo: tipo,
        provincia: prov,
        localidad: loc,
        lat: Number(geo.lat.toFixed(6)),
        lon: Number(geo.lon.toFixed(6)),
        telefono: waRaw,
        whatsapp: wa,
        email: email,
        web: web,
        rubros: rubros,
        especies: ['Soja', 'Maíz', 'Trigo', 'Girasol', 'Sorgo'],
        empresas: empresas,
        servicios: servicios,
        promo_texto: promo,
        tier: 'free',
        interes_partner: interesPartner,
        estado: 'pendiente',
        contacto_nombre: contacto,
        created_by: (window.AM_SESION && window.AM_SESION.id) || null
      };

      // Guardar recibo local para confirmación instantánea
      try {
        var prev = JSON.parse(localStorage.getItem('am_dc_mis_altas_v1') || '[]');
        prev.unshift({ nombre: nombre, localidad: loc, provincia: prov, at: new Date().toISOString() });
        localStorage.setItem('am_dc_mis_altas_v1', JSON.stringify(prev.slice(0, 5)));
      } catch (_) {}

      var sb = window.AM_SB;
      var saveProm = (sb && typeof sb.from === 'function')
        ? sb.from('distribuidores').insert(row)
        : Promise.resolve({ error: { message: 'offline' } });

      return saveProm.then(function (res) {
        var guardadoCloud = !(res && res.error);
        var mailBody = encodeURIComponent(
          'Nueva solicitud de alta en AgroMotor Dónde Comprar:\n' +
          'Negocio: ' + nombre + ' (' + tipo + ')\n' +
          'Ubicación: ' + loc + ', ' + prov + ' (' + row.lat + ', ' + row.lon + ')\n' +
          'WhatsApp: ' + waRaw + '\nRubros: ' + rubros.join(', ') + '\n' +
          'Marcas: ' + empresas.join(', ') + '\n' +
          'Interés Partner Destacado: ' + (interesPartner ? 'SÍ' : 'No (Gratis)')
        );
        if (status) {
          status.innerHTML =
            '<div class="dc-alta-ok">' +
              '<strong>✅ ¡Listo! Recibimos los datos de ' + esc(nombre) + '.</strong>' +
              '<div style="margin-top:.25rem;opacity:.85">' +
                (guardadoCloud
                  ? 'Tu ficha quedó guardada en cola de verificación y se publicará en el mapa ni bien se apruebe.'
                  : 'Guardamos tus datos localmente. Enviá el aviso por email para activarla de inmediato:') +
              '</div>' +
              '<div style="margin-top:.55rem;display:flex;gap:.45rem;flex-wrap:wrap">' +
                '<a class="dc-btn-wa" href="mailto:agrohernan@gmail.com?subject=' + encodeURIComponent('Alta Dónde Comprar AgroMotor: ' + nombre) + '&body=' + mailBody + '">✉️ Confirmar por Email</a>' +
                '<button type="button" class="dc-btn-ghost" onclick="window.dcCerrarModalAlta()">Cerrar</button>' +
              '</div>' +
            '</div>';
        }
        _renderMisSolicitudes();
        if (typeof window.amToast === 'function') window.amToast('Solicitud enviada: ' + nombre, 'ok');
        return true;
      });
    });
  }

  // ── 8. COMPATIBILIDAD CON CULTIVARES (cvRenderDondeComprar sin teléfonos falsos) ──
  function cvRenderDondeComprarV2(cultivarNombre, empresa, especie, lat, lon) {
    var card = $('cv-donde-card');
    var content = $('cv-donde-content');
    var badge = $('cv-donde-badge');
    if (!card || !content) return;

    var lista = dcObtenerCatalogo().filter(function (d) {
      var okEmp = !empresa || empresa === 'todas' || (d.empresas || []).indexOf(empresa) >= 0;
      var okEsp = !especie || !(d.especies && d.especies.length) || d.especies.indexOf(especie) >= 0;
      return okEmp && okEsp;
    }).map(function (d) {
      var km = (lat != null && lon != null && isFinite(d.lat) && isFinite(d.lon)) ? _haversine(lat, lon, d.lat, d.lon) : null;
      return Object.assign({}, d, { km: km });
    }).sort(function (a, b) {
      var pA = a.tier === 'partner' && (a.km == null || a.km < 150) ? 2 : a.contactoVerificado ? 1 : 0;
      var pB = b.tier === 'partner' && (b.km == null || b.km < 150) ? 2 : b.contactoVerificado ? 1 : 0;
      if (pB !== pA) return pB - pA;
      return (a.km != null ? a.km : 9999) - (b.km != null ? b.km : 9999);
    }).slice(0, 6);

    if (badge) badge.textContent = lista.length + ' puntos en zona';
    var rows = lista.map(function (d) {
      var gm = _urlGoogleMapsBusqueda(d.nombre + ' ' + d.loc + ' ' + d.prov, d.lat, d.lon);
      return '<div class="dc-card" style="margin-bottom:.55rem">' +
        '<div class="dc-card-top">' +
          '<div><div class="dc-card-name">' + (d.tier === 'partner' ? '⭐ ' : '🏪 ') + esc(d.nombre) + '</div>' +
          '<div class="dc-card-loc">' + esc(d.loc) + ', ' + esc(d.prov) + (d.km != null ? ' · ' + d.km.toFixed(0) + ' km' : '') + '</div></div>' +
          (d.contactoVerificado ? '<span class="dc-badge dc-badge-ver">✓ Verificado</span>' : '<span class="dc-badge dc-badge-ref">📍 Polo regional</span>') +
        '</div>' +
        '<div class="dc-card-acts" style="margin-top:.45rem">' +
          (d.wa ? '<button type="button" class="dc-act dc-act-wa" onclick="window.dcCotizarWA(\'' + esc(d.id) + '\')">💬 Cotizar ' + esc(cultivarNombre || '') + '</button>' : '') +
          '<a class="dc-act dc-act-maps" href="' + gm + '" target="_blank" rel="noopener">🗺️ Ver agronomías en ' + esc(d.loc) + '</a>' +
          '<button type="button" class="dc-act dc-act-claim" onclick="window.switchMod && window.switchMod(\'donde-comprar\')">🛒 Abrir Dónde Comprar →</button>' +
        '</div>' +
      '</div>';
    }).join('');

    content.innerHTML = rows || '<div class="dc-empty">Abrí el módulo Dónde Comprar para cotizar insumos y buscar distribuidores cercanos.</div>';
    card.classList.remove('hidden');
  }

  // ── 9. INIT Y EXPOSICIÓN GLOBAL ──────────────────────────────────────
  function dcInit() {
    dcFiltrar();
    dcCargarCatalogoSupabase(false).then(function (rem) {
      if (rem && rem.length) dcFiltrar();
    });
  }

  function dcCambiarCapa(capa) {
    if (!_map || !_baseLayers[capa]) return;
    Object.keys(_baseLayers).forEach(function (k) {
      if (_map.hasLayer(_baseLayers[k])) _map.removeLayer(_baseLayers[k]);
    });
    _capaActiva = capa;
    _baseLayers[capa].addTo(_map);
    var bOsm = $('dc-capa-osm'), bSat = $('dc-capa-sat');
    if (bOsm) bOsm.classList.toggle('active', capa === 'osm');
    if (bSat) bSat.classList.toggle('active', capa === 'sat');
  }

  window.dcInit = dcInit;
  window.dcFiltrar = dcFiltrar;
  window.dcSeleccionar = dcSeleccionar;
  window.dcSetRubro = function (r) { _rubroActivo = r || ''; dcFiltrar(); };
  window.dcToggleCanje = function () { _soloCanje = !_soloCanje; dcFiltrar(); };
  window.dcCambiarCapa = dcCambiarCapa;
  window.dcConstruirCarritoLote = dcConstruirCarritoLote;
  window.dcTextoPedido = dcTextoPedido;
  window.dcCopiarPedido = dcCopiarPedido;
  window.dcEnviarPedidoWAGeneral = dcEnviarPedidoWAGeneral;
  window.dcToggleCartItem = dcToggleCartItem;
  window.dcAgregarItemManual = dcAgregarItemManual;
  window.dcSumarServicioRapido = dcSumarServicioRapido;
  window.dcCotizarWA = dcCotizarWA;
  window.dcCotizarEmail = dcCotizarEmail;
  window.dcRegistrarLead = dcRegistrarLead;
  window.dcTrackAccion = function (id, acc) {
    var d = _lastLista.find(function (x) { return x.id === id; });
    dcRegistrarLead(d || { id: id, nombre: '' }, acc);
  };
  window.dcTrackGmapsFallback = function () {
    dcRegistrarLead({ id: 'gmaps_fallback', nombre: 'Google Maps zona' }, 'gmaps_fallback');
  };
  window.dcAbrirModalAlta = dcAbrirModalAlta;
  window.dcCerrarModalAlta = dcCerrarModalAlta;
  window.dcReclamarFicha = dcReclamarFicha;
  window.dcEnviarAltaDistribuidor = dcEnviarAltaDistribuidor;
  window.dcCargarCatalogoSupabase = dcCargarCatalogoSupabase;
  window.dcObtenerCatalogo = dcObtenerCatalogo;

  // Compatibilidad con llamadas existentes desde nav.js y cultivares.js
  window.mapaFiltrar = dcInit;
  window.mapaSeleccionar = function (d) { if (d && d.id) dcSeleccionar(d.id); };
  window.cvRenderDondeComprar = cvRenderDondeComprarV2;
})();
