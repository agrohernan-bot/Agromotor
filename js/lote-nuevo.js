// ════════════════════════════════════════════════════════
// AGROMOTOR — lote-nuevo.js
// Modal "Nuevo Lote" con mapa Leaflet + polígono + superficie
// Reemplaza el flow básico de texto de amCrearLoteGlobal
// ════════════════════════════════════════════════════════

(function () {
  'use strict';

  // ── Estado interno del modal ───────────────────────────
  var _mapa     = null;   // instancia Leaflet
  var _marker   = null;   // marcador de punto
  var _poly     = null;   // polígono dibujado
  var _vertexMarkers = []; // marcadores visibles de cada esquina
  var _puntos   = [];     // puntos del polígono en construcción
  var _coords   = null;   // { lat, lng } del punto/centroide
  var _supPoly  = 0;      // superficie calculada del polígono (has)
  var _modoMapa = 'poligono';
  var _poligonoCerrado = false;
  var _editLoteId = null;

  function _distKmSimple(lat1, lon1, lat2, lon2) {
    var dLat = (lat2 - lat1) * 111;
    var dLon = (lon2 - lon1) * 111 * Math.cos(lat1 * Math.PI / 180);
    return Math.sqrt(dLat * dLat + dLon * dLon);
  }

  // ── Centro por defecto: Pampa húmeda argentina ─────────
  var DEFAULT_LAT = -34.0;
  var DEFAULT_LNG = -63.0;

  // ══════════════════════════════════════════════════════
  // MOSTRAR MODAL
  // ══════════════════════════════════════════════════════
  window.dlMostrarModalNuevoLote = function (editLoteId) {
    var limite = typeof amGetLoteLimit === 'function' ? amGetLoteLimit() : 5;
    if (!editLoteId && (window.AM_LOTES || []).length >= limite) {
      if (typeof amToast === 'function') amToast('Límite de lotes del plan alcanzado.', 'error');
      return;
    }

    // Limpiar modal previo si existe
    cerrarLimpiar(false);
    _editLoteId = editLoteId || null;

    var modal = document.createElement('div');
    modal.id = 'lnv-overlay';
    modal.className = 'lnv-overlay';
    modal.innerHTML = buildHTML(getLoteEditado());
    document.body.appendChild(modal);

    // Cerrar con click en fondo
    modal.addEventListener('click', function (e) {
      if (e.target === modal) window.dlCerrarModalLote();
    });

    // Foco en el nombre
    setTimeout(function () {
      var inp = document.getElementById('lnv-nombre');
      if (inp) inp.focus();
    }, 80);

    // Inicializar mapa
    setTimeout(initMapa, 120);
  };

  // ══════════════════════════════════════════════════════
  // HTML DEL MODAL
  // ══════════════════════════════════════════════════════
  function buildHTML(loteEdit) {
    var d = loteEdit && loteEdit.data ? loteEdit.data : {};
    var titulo = loteEdit ? 'Editar lote' : 'Nuevo lote';
    var accion = loteEdit ? 'Guardar cambios →' : 'Crear lote →';
    var cultivoOpts = [
      '<option value="">Sin definir todavía</option>',
      '<option value="Trigo">🌾 Trigo</option>',
      '<option value="Maíz">🌽 Maíz</option>',
      '<option value="Soja">🌱 Soja</option>',
      '<option value="Girasol">🌻 Girasol</option>',
      '<option value="Cebada">🌾 Cebada</option>',
      '<option value="Colza">🟡 Colza</option>',
      '<option value="Sorgo">🌾 Sorgo</option>',
      '<option value="Arroz">💧 Arroz (Inundación · Pro)</option>',
    ].join('');

    return [
      '<div class="lnv-box">',

        // ── Cabecera
        '<div class="lnv-head">',
          '<div class="lnv-head-titulo">',
            '<span class="lnv-head-ico">🌍</span>',
            '<span>' + titulo + '</span>',
          '</div>',
          '<button class="lnv-close" onclick="window.dlCerrarModalLote()" title="Cerrar">✕</button>',
        '</div>',

        // ── Cuerpo en 2 columnas (formulario izquierda + mapa satelital amplio derecha)
        '<div class="lnv-body">',

          '<div class="lnv-col-form">',
            // Nombre
            '<div class="lnv-fg">',
              '<label class="lnv-label">Nombre del lote <span class="lnv-req">*</span></label>',
              '<input id="lnv-nombre" class="lnv-input" type="text"',
              '  placeholder="Ej: Lote Sur, La Esperanza, Campo 3..."',
              '  value="' + escAttr(loteEdit ? loteEdit.nombre : '') + '"',
              '  autocomplete="off" oninput="this.style.borderColor=\'\'">',
            '</div>',

            // Cliente
            '<div class="lnv-fg">',
              '<label class="lnv-label">Cliente <span class="lnv-opt">(para agrupar)</span></label>',
              '<select id="lnv-cliente-sel" class="lnv-select" onchange="window.lnvOnClienteChange(this)">',
                (typeof window.amClienteOptions === 'function'
                  ? window.amClienteOptions(d.clienteId || '')
                  : '<option value="">Sin cliente asignado</option><option value="__nuevo__">+ Nuevo cliente...</option>'),
              '</select>',
            '</div>',

            // Cultivo inicial
            '<div class="lnv-fg">',
              '<label class="lnv-label">Cultivo inicial <span class="lnv-opt">(opcional)</span></label>',
              '<select id="lnv-cultivo" class="lnv-select">' + cultivoOpts + '</select>',
            '</div>',

            // Importar KML / KMZ / GeoJSON
            '<div style="display:flex;flex-direction:column;gap:.45rem;padding:.7rem .8rem;border-radius:10px;background:rgba(42,109,78,.14);border:1px dashed rgba(109,191,130,.48)">',
              '<span style="font-size:.75rem;color:rgba(237,224,196,.9);font-weight:600">📂 ¿Ya tenés el límite en Google Earth o GIS?</span>',
              '<label style="cursor:pointer;text-align:center;background:rgba(109,191,130,.22);border:1px solid rgba(109,191,130,.52);color:#B4F2C6;border-radius:8px;padding:.42rem .75rem;font-size:.75rem;font-weight:700">Importar KML / KMZ / GeoJSON<input id="lnv-file-geo" type="file" accept=".kml,.kmz,.geojson,.json" onchange="window.lnvImportarArchivoGeo(this)" style="display:none"></label>',
            '</div>',
            '<div id="lnv-multi-import" style="display:none"></div>',

            // Superficie
            '<div class="lnv-fg-row">',
              '<div class="lnv-fg lnv-half">',
                '<label class="lnv-label">Superficie <span class="lnv-opt">(has)</span></label>',
                '<input id="lnv-sup" class="lnv-input" type="number"',
                '  placeholder="Se calcula sola" min="0.1" max="99999" step="0.1" value="' + escAttr(d.superficie || '') + '">',
              '</div>',
              '<div class="lnv-fg lnv-half" id="lnv-sup-auto-wrap" style="display:none">',
                '<label class="lnv-label">Área del polígono</label>',
                '<div id="lnv-sup-calc" class="lnv-sup-calc">— has</div>',
              '</div>',
            '</div>',
            '<div id="lnv-coord-display" class="lnv-coord"></div>',
          '</div>',

          // Columna derecha: mapa satelital a pantalla amplia
          '<div class="lnv-col-map">',
            '<div class="lnv-mapa-header">',
              '<label class="lnv-label">Ubicación y contorno del lote</label>',
              '<div class="lnv-mapa-modos">',
                '<span class="lnv-modo-fijo">✏️ Dibujá el polígono en el mapa</span>',
              '</div>',
            '</div>',
            '<div style="display:flex;gap:.45rem;flex-wrap:wrap">',
              '<input id="lnv-search-box" class="lnv-input" type="text" placeholder="Buscar localidad (ej: San Salvador, Entre Ríos)" style="margin-bottom:0;flex:1;min-width:170px">',
              '<button type="button" class="lnv-poly-btn" onclick="window.lnvBuscarLocalidad()" style="flex:0 0 auto;padding:.45rem .85rem;font-weight:700">🔍 Buscar</button>',
              '<button type="button" class="lnv-poly-btn" onclick="window.lnvCentrarGPS()" style="flex:0 0 auto;padding:.45rem .8rem;font-weight:700" title="Centrar mapa en mi ubicación actual">📍 Mi GPS</button>',
            '</div>',
            '<div class="lnv-mapa-hint" id="lnv-hint">✏️ PASO 1: Buscá tu zona y hacé click en la primera esquina del lote para empezar a dibujar el polígono.</div>',
            '<div class="lnv-poly-controles" id="lnv-poly-controles">',
              '<button type="button" class="lnv-poly-btn lnv-poly-btn-close" id="lnv-btn-cerrar" style="display:none" onclick="window.lnvCerrarPoligono()">✅ Cerrar polígono</button>',
              '<button type="button" class="lnv-poly-btn" id="lnv-btn-deshacer" onclick="window.lnvDeshacer()">← Deshacer punto</button>',
              '<button type="button" class="lnv-poly-btn lnv-poly-btn-danger" id="lnv-btn-reiniciar" onclick="window.lnvReiniciar()">↺ Reiniciar</button>',
            '</div>',
            '<div id="lnv-mapa" class="lnv-mapa"></div>',
            '<div style="font-size:.58rem;color:#9ca3af;text-align:right">Búsqueda por © <a href="https://www.openstreetmap.org/copyright" target="_blank" style="color:inherit;text-decoration:underline">OpenStreetMap</a> · Satélite Esri World Imagery</div>',
          '</div>',

        '</div>', // .lnv-body

        // ── Footer
        '<div class="lnv-footer">',
          '<button class="lnv-btn-cancel" onclick="window.dlCerrarModalLote()">Cancelar</button>',
          '<button class="lnv-btn-crear" onclick="window.lnvCrearLote()">' + accion + '</button>',
        '</div>',

      '</div>', // .lnv-box
    ].join('');
  }

  // ══════════════════════════════════════════════════════
  // MAPA LEAFLET
  // ══════════════════════════════════════════════════════
  function initMapa() {
    if (typeof L === 'undefined') {
      document.getElementById('lnv-mapa').innerHTML =
        '<div style="padding:2rem;text-align:center;color:rgba(237,224,196,.4);font-size:.8rem">Mapa no disponible — ingresá las coordenadas manualmente</div>';
      return;
    }

    // Punto de partida: coordenadas del lote activo si existen
    var lat0 = DEFAULT_LAT, lng0 = DEFAULT_LNG, zoom0 = 9;
    var loteActivo = (window.AM_LOTES || []).find(function (l) {
      return l.id === window.AM_LOTE_ACTIVO;
    });
    if (loteActivo && loteActivo.data && loteActivo.data.coord) {
      var pts = String(loteActivo.data.coord).split(',');
      if (pts.length === 2) {
        var pLat = parseFloat(pts[0]), pLng = parseFloat(pts[1]);
        if (!isNaN(pLat) && !isNaN(pLng)) { lat0 = pLat; lng0 = pLng; zoom0 = 13; }
      }
    }

    _mapa = L.map('lnv-mapa', { zoomControl: true, attributionControl: false })
              .setView([lat0, lng0], zoom0);
    if (_mapa.doubleClickZoom) _mapa.doubleClickZoom.disable();

    // Imágenes satelitales Esri
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 }
    ).addTo(_mapa);

    // Capa de etiquetas sobre satélite
    L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, opacity: 0.7 }
    ).addTo(_mapa);

    _mapa.on('click', onMapaClick);
    _mapa.on('dblclick', cerrarPoligono);
    cargarLoteEditadoEnMapa();
    setTimeout(function () { if (_mapa && typeof _mapa.invalidateSize === 'function') _mapa.invalidateSize(); }, 140);
  }

  function actualizarBotonesControl() {
    var cont        = document.getElementById('lnv-poly-controles');
    var btnCerrar   = document.getElementById('lnv-btn-cerrar');
    var btnDeshacer = document.getElementById('lnv-btn-deshacer');
    var mapEl       = document.getElementById('lnv-mapa');
    var tienePuntos = _puntos.length > 0;
    if (cont)        cont.style.display        = tienePuntos ? 'flex' : 'none';
    if (btnCerrar)   btnCerrar.style.display   = (!_poligonoCerrado && _puntos.length >= 3) ? '' : 'none';
    if (btnDeshacer) btnDeshacer.style.display = _poligonoCerrado ? 'none' : '';
    if (mapEl)       mapEl.classList.toggle('is-closed', !!_poligonoCerrado);
  }

  function onMapaClick(e) {
    var lat = e.latlng.lat;
    var lng = e.latlng.lng;

    if (_poligonoCerrado) return;
    _puntos.push([lat, lng]);
    redibujarPoligono();
    actualizarBotonesControl();

    if (_puntos.length >= 3) {
      calcularSuperficiePoly();
      actualizarHint('🟢 Llevás ' + _puntos.length + ' vértices (~' + _supPoly + ' has) — Seguí marcando esquinas o tocá "✅ Cerrar polígono" (o doble-click).', 'ready');
    } else {
      var faltan = 3 - _puntos.length;
      actualizarHint('📍 Llevás ' + _puntos.length + ' esquina' + (_puntos.length > 1 ? 's' : '') + ' — Marcá ' + faltan + ' esquina' + (faltan > 1 ? 's' : '') + ' más para formar el lote.', 'drawing');
    }
  }

  function actualizarMarcador(lat, lng) {
    if (_marker) _marker.remove();
    _marker = L.marker([lat, lng], {
      icon: L.divIcon({
        className: '',
        html: '<div class="lnv-pin"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      })
    }).addTo(_mapa);
  }

  function limpiarVertices() {
    _vertexMarkers.forEach(function (m) { try { m.remove(); } catch (_) {} });
    _vertexMarkers = [];
  }

  function redibujarPoligono() {
    if (_poly) { _poly.remove(); _poly = null; }
    limpiarVertices();
    if (!_mapa || _puntos.length === 0) return;

    // Mostrar puntos visibles en cada esquina marcada (incluso desde el 1er click)
    if (!_poligonoCerrado) {
      _puntos.forEach(function (pt) {
        var vm = L.marker(pt, {
          interactive: false,
          icon: L.divIcon({ className: '', html: '<div class="lnv-vertex-dot"></div>', iconSize: [12, 12], iconAnchor: [6, 6] })
        }).addTo(_mapa);
        _vertexMarkers.push(vm);
      });
    }

    if (_puntos.length === 2) {
      _poly = L.polyline(_puntos, { color: '#6DBF82', weight: 2.5, opacity: 0.95, dashArray: '6 4' }).addTo(_mapa);
      return;
    }
    if (_puntos.length < 3) return;

    _poly = L.polygon(_puntos, {
      color: '#6DBF82',
      weight: 2.5,
      opacity: 0.95,
      fillColor: '#6DBF82',
      fillOpacity: _poligonoCerrado ? 0.24 : 0.16
    }).addTo(_mapa);
  }

  function cerrarPoligono(e) {
    if (_modoMapa !== 'poligono' || _poligonoCerrado || _puntos.length < 3) return;
    if (e) L.DomEvent.stopPropagation(e);
    _poligonoCerrado = true;
    redibujarPoligono();
    calcularSuperficiePoly();
    actualizarHint('✅ ¡Polígono listo! ' + _puntos.length + ' vértices · ' + _supPoly + ' has calculadas. Ya podés tocar "Crear lote →" o ↺ Reiniciar.', 'ready');
    actualizarBotonesControl();
  }

  window.lnvCerrarPoligono = function () {
    cerrarPoligono();
  };

  window.lnvCentrarGPS = function () {
    if (!navigator.geolocation || !_mapa) {
      if (typeof window.amToast === 'function') window.amToast('Tu navegador no tiene GPS disponible.', 'warn');
      return;
    }
    actualizarHint('📡 Obteniendo tu ubicación GPS actual…', 'drawing');
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        _mapa.setView([pos.coords.latitude, pos.coords.longitude], 15);
        actualizarHint('✏️ Ubicación centrada. Tocá en el mapa la primera esquina de tu lote para dibujar el polígono.');
      },
      function () {
        if (typeof window.amToast === 'function') window.amToast('No se pudo obtener el GPS. Buscá tu localidad arriba.', 'warn');
        actualizarHint('✏️ PASO 1: Buscá tu zona y hacé click en la primera esquina del lote para empezar a dibujar el polígono.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  window.lnvDeshacer = function () {
    if (_poligonoCerrado || _puntos.length === 0) return;
    _puntos.pop();
    redibujarPoligono();
    if (_puntos.length >= 3) {
      calcularSuperficiePoly();
    } else {
      _supPoly = 0;
      _coords  = null;
      var wrap    = document.getElementById('lnv-sup-auto-wrap');
      var coordEl = document.getElementById('lnv-coord-display');
      if (wrap)    wrap.style.display = 'none';
      if (coordEl) coordEl.innerHTML  = '';
    }
    if (_puntos.length === 0) {
      actualizarHint('✏️ PASO 1: Tocá en el mapa la primera esquina de tu lote para comenzar a dibujar el polígono.');
    } else if (_puntos.length < 3) {
      actualizarHint('📍 Llevás ' + _puntos.length + ' esquina' + (_puntos.length > 1 ? 's' : '') + ' — Marcá al menos 3 esquinas del lote.', 'drawing');
    } else {
      actualizarHint('🟢 Llevás ' + _puntos.length + ' vértices (~' + _supPoly + ' has) — Seguí marcando o tocá "✅ Cerrar polígono".', 'ready');
    }
    actualizarBotonesControl();
  };

  window.lnvReiniciar = function () {
    if (_poly) { _poly.remove(); _poly = null; }
    limpiarVertices();
    _puntos          = [];
    _coords          = null;
    _supPoly         = 0;
    _poligonoCerrado = false;
    var wrap    = document.getElementById('lnv-sup-auto-wrap');
    var supInp  = document.getElementById('lnv-sup');
    var coordEl = document.getElementById('lnv-coord-display');
    if (wrap)    wrap.style.display = 'none';
    if (supInp)  supInp.value       = '';
    if (coordEl) coordEl.innerHTML  = '';
    actualizarHint('✏️ Polígono reiniciado. Tocá en el mapa la primera esquina del lote para volver a dibujarlo.');
    actualizarBotonesControl();
  };

  function calcularSuperficiePoly() {
    if (typeof turf === 'undefined' || _puntos.length < 3) return;

    try {
      var coords = _puntos.map(function (p) { return [p[1], p[0]]; });
      if (coords[0][0] !== coords[coords.length - 1][0]) coords.push(coords[0]);
      var poly = turf.polygon([coords]);
      var areaHa = turf.area(poly) / 10000;
      _supPoly = Math.round(areaHa * 10) / 10;

      // Centroide como coordenada del lote
      var centroid = turf.centroid(poly);
      _coords = {
        lat: centroid.geometry.coordinates[1].toFixed(5),
        lng: centroid.geometry.coordinates[0].toFixed(5)
      };
      actualizarCoordDisplay(_coords.lat, _coords.lng);

      // Mostrar superficie calculada
      var wrap = document.getElementById('lnv-sup-auto-wrap');
      var calc = document.getElementById('lnv-sup-calc');
      if (wrap) wrap.style.display = '';
      if (calc) calc.textContent = _supPoly + ' has';

      // Actualizar siempre el input con el área calculada del polígono
      var supInp = document.getElementById('lnv-sup');
      if (supInp) supInp.value = _supPoly;

    } catch (err) {
      console.warn('[lote-nuevo] Error calculando área:', err);
    }
  }

  function actualizarCoordDisplay(lat, lng) {
    var el = document.getElementById('lnv-coord-display');
    if (el) el.innerHTML = '📍 <strong>' + lat + ', ' + lng + '</strong>';
  }

  function actualizarHint(txt, tone) {
    var el = document.getElementById('lnv-hint');
    if (!el) return;
    el.textContent = txt;
    el.classList.remove('is-drawing', 'is-ready');
    if (tone === 'drawing') el.classList.add('is-drawing');
    else if (tone === 'ready') el.classList.add('is-ready');
  }

  // ── Cambio de modo mapa ───────────────────────────────
  window.lnvSetModo = function (modo) {
    _modoMapa = 'poligono';

    // Actualizar botones
    // Limpiar estado previo
    if (_marker) { _marker.remove(); _marker = null; }
    if (_poly)   { _poly.remove();   _poly   = null; }
    _puntos  = [];
    _coords  = null;
    _supPoly = 0;
    _poligonoCerrado = false;
    var wrap = document.getElementById('lnv-sup-auto-wrap');
    if (wrap) wrap.style.display = 'none';
    var coord = document.getElementById('lnv-coord-display');
    if (coord) coord.innerHTML = '';
    actualizarHint('Hacé click para agregar puntos al polígono. Doble-click para cerrarlo.');
  };

  // ══════════════════════════════════════════════════════
  // CREAR LOTE
  // ══════════════════════════════════════════════════════
  window.lnvCrearLote = function () {
    var editando = !!_editLoteId;
    var nombre  = (document.getElementById('lnv-nombre')?.value  || '').trim();
    var cultivo = (document.getElementById('lnv-cultivo')?.value || '');
    var supVal  = (document.getElementById('lnv-sup')?.value     || '');
    var clienteSel = document.getElementById('lnv-cliente-sel');
    var clienteId  = clienteSel ? clienteSel.value : '';
    if (clienteId === '__nuevo__') clienteId = '';
    var clienteNombre = '';
    if (clienteId && window.AM_CLIENTES) {
      var cli = (window.AM_CLIENTES || []).find(function (c) { return c.id === clienteId; });
      if (cli) clienteNombre = cli.nombre;
    }

    // Validar nombre
    if (!nombre) {
      var inp = document.getElementById('lnv-nombre');
      if (inp) {
        inp.style.borderColor = '#D4522A';
        inp.placeholder = 'El nombre es obligatorio';
        inp.focus();
      }
      return;
    }

    var coordStr = _coords ? (_coords.lat + ', ' + _coords.lng) : '';
    var supFinal = supVal || (_supPoly > 0 ? String(_supPoly) : '');
    var poligono = getPoligonoPersistible();
    if (!poligono) {
      if (typeof amToast === 'function') amToast('Dibujá el polígono del lote antes de guardar.', 'error');
      else alert('Dibujá el polígono del lote antes de guardar.');
      return;
    }

    var id = _editLoteId || ('lote_' + Date.now());
    var data = {
      cultivo:    cultivo,
      clienteId:  clienteId,
      clienteNombre: clienteNombre,
      coord:      coordStr,
      superficie: supFinal,
      ts:         Date.now(),
    };
    data.polygon = poligono.puntos;
    data.geojson = poligono.geojson;

    if (_editLoteId) {
      var loteExistente = (window.AM_LOTES || []).find(function (l) { return l.id === _editLoteId; });
      if (loteExistente) {
        // Invalidar cache de suelo si el centroide se desplazó >1 km
        var prevSgLat = parseFloat((loteExistente.data || {})['sg-lat'] || 0);
        var prevSgLon = parseFloat((loteExistente.data || {})['sg-lon'] || 0);
        var newCLat   = _coords ? parseFloat(_coords.lat) : 0;
        var newCLon   = _coords ? parseFloat(_coords.lng) : 0;
        var centroideMovido = prevSgLat && newCLat &&
                              _distKmSimple(prevSgLat, prevSgLon, newCLat, newCLon) > 1;

        loteExistente.nombre = nombre;
        loteExistente.data = Object.assign({}, loteExistente.data || {}, data);

        if (centroideMovido) {
          ['sg-ts','sg-textura','sg-ph','sg-clay','sg-sand','sg-soc','sg-n','sg-da','sg-cec','sg-lat','sg-lon'].forEach(function(k) {
            delete loteExistente.data[k];
          });
          try { localStorage.removeItem('sg_full_' + _editLoteId); } catch(e) {}
        }
      }
    } else {
      window.AM_LOTES.push({ id: id, nombre: nombre, data: data });
    }
    window.AM_LOTE_ACTIVO = id;

    if (typeof amGuardarLotesEstado === 'function') amGuardarLotesEstado();
    if (typeof amRenderSelectLotes  === 'function') amRenderSelectLotes();

    cerrarLimpiar(true);

    if (typeof amToast === 'function') amToast('Lote "' + nombre + '" ' + (editando ? 'actualizado' : 'creado') + ' ✓', 'ok');

    // Volver a Mis Lotes para que el usuario elija con qué lote continuar
    if (typeof window.dlVolverCards === 'function') window.dlVolverCards();
    else if (typeof window.dlRefrescar === 'function') window.dlRefrescar();
  };

  // ══════════════════════════════════════════════════════
  // CERRAR MODAL
  // ══════════════════════════════════════════════════════
  window.dlCerrarModalLote = function () {
    cerrarLimpiar(true);
  };

  function getPoligonoPersistible() {
    if (_modoMapa !== 'poligono' || _puntos.length < 3) return null;

    var puntos = _puntos.slice();
    var first = puntos[0];
    var last = puntos[puntos.length - 1];
    if (first && last && first[0] === last[0] && first[1] === last[1]) {
      puntos = puntos.slice(0, -1);
    }
    if (puntos.length < 3) return null;

    var coords = puntos.map(function (p) { return [p[1], p[0]]; });
    coords.push(coords[0]);

    return {
      puntos: puntos.map(function (p) {
        return { lat: Number(p[0].toFixed(6)), lng: Number(p[1].toFixed(6)) };
      }),
      geojson: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [coords]
        }
      }
    };
  }

  function getLoteEditado() {
    if (!_editLoteId) return null;
    return (window.AM_LOTES || []).find(function (l) { return l.id === _editLoteId; }) || null;
  }

  function cargarLoteEditadoEnMapa() {
    var lote = getLoteEditado();
    if (!lote || !lote.data) return;

    var d = lote.data;
    if (d.cultivo) {
      var cult = document.getElementById('lnv-cultivo');
      if (cult) cult.value = d.cultivo;
    }

    var coords = null;
    if (d.geojson && d.geojson.geometry && d.geojson.geometry.type === 'Polygon') {
      coords = d.geojson.geometry.coordinates[0].map(function (c) { return [c[1], c[0]]; });
      if (coords.length > 1) {
        var first = coords[0], last = coords[coords.length - 1];
        if (first[0] === last[0] && first[1] === last[1]) coords.pop();
      }
    } else if (Array.isArray(d.polygon)) {
      coords = d.polygon.map(function (p) { return [p.lat, p.lng]; });
    }

    if (coords && coords.length >= 3) {
      _modoMapa = 'poligono';
      _puntos = coords;
      _poligonoCerrado = true;
      redibujarPoligono();
      calcularSuperficiePoly();
      if (_poly) _mapa.fitBounds(_poly.getBounds().pad(0.12));
      actualizarHint('Polígono cargado. Usá ↺ Reiniciar si querés redibujarlo.');
      actualizarBotonesControl();
      return;
    }

    if (d.coord) {
      var parts = String(d.coord).split(',');
      if (parts.length === 2) {
        var lat = parseFloat(parts[0]), lng = parseFloat(parts[1]);
        if (!isNaN(lat) && !isNaN(lng)) _mapa.setView([lat, lng], 14);
      }
    }
  }

  function escAttr(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  function cerrarLimpiar(removerDOM) {
    if (_mapa)   { try { _mapa.remove(); } catch(e) {} _mapa = null; }
    if (_marker) { _marker = null; }
    if (_poly)   { _poly   = null; }
    _puntos  = [];
    _coords  = null;
    _supPoly = 0;
    _poligonoCerrado = false;
    _modoMapa = 'poligono';
    _editLoteId = null;
    if (removerDOM) {
      var el = document.getElementById('lnv-overlay');
      if (el) el.remove();
    }
  }

  // ══════════════════════════════════════════════════════
  // INIT: sobreescribir dlCrearLote de dashboard-lotes.js
  // ══════════════════════════════════════════════════════
  // Se sobreescribe cuando este script carga (después de dashboard-lotes.js)
  window.dlCrearLote = function () {
    window.dlMostrarModalNuevoLote();
  };
  window.amCrearLoteGlobal = function () {
    window.dlMostrarModalNuevoLote();
  };

  window.lnvOnClienteChange = function (sel) {
    if (!sel || sel.value !== '__nuevo__') return;
    sel.value = '';
    if (typeof window.amMostrarModalClientes === 'function') window.amMostrarModalClientes();
  };

  window.lnvBuscarLocalidad = async function() {
    const qEl = document.getElementById('lnv-search-box');
    if (!qEl || !qEl.value.trim()) return;
    const query = qEl.value.trim();
    
    if (!_mapa) {
      if (typeof window.amToast === 'function') window.amToast('El mapa no está inicializado.', 'err');
      return;
    }
    
    try {
      if (typeof window.amToast === 'function') window.amToast('Buscando ubicación...', 'info');
      
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&countrycodes=ar`, {
        headers: {
          'Accept-Language': 'es'
        }
      });
      
      if (!res.ok) throw new Error('Error al consultar Nominatim');
      
      const data = await res.json();
      if (!data || data.length === 0) {
        if (typeof window.amToast === 'function') window.amToast('No se encontró la localidad.', 'err');
        return;
      }
      
      const lat = parseFloat(data[0].lat);
      const lon = parseFloat(data[0].lon);
      
      _mapa.setView([lat, lon], 14);
      if (typeof window.amToast === 'function') window.amToast('Localidad encontrada.', 'ok');
      
    } catch (e) {
      console.error('lnvBuscarLocalidad error:', e);
      if (typeof window.amToast === 'function') window.amToast('Error en la búsqueda.', 'err');
    }
  };


  // ══════════════════════════════════════════════════════
  // IMPORTADOR KML / KMZ / GeoJSON (1 o múltiples lotes)
  // ══════════════════════════════════════════════════════
  function _areaHaPoligono(latLngRing) {
    if (!Array.isArray(latLngRing) || latLngRing.length < 3) return 0;
    var R = 6378137;
    var toRad = Math.PI / 180;
    var area = 0;
    var n = latLngRing.length;
    for (var i = 0; i < n; i++) {
      var p1 = latLngRing[i];
      var p2 = latLngRing[(i + 1) % n];
      area += ((p2[1] - p1[1]) * toRad) * (2 + Math.sin(p1[0] * toRad) + Math.sin(p2[0] * toRad));
    }
    return Math.round((Math.abs(area * R * R / 2) / 10000) * 10) / 10;
  }

  function _centroideRing(latLngRing) {
    var sLat = 0, sLng = 0;
    latLngRing.forEach(function (p) { sLat += p[0]; sLng += p[1]; });
    return { lat: Number((sLat / latLngRing.length).toFixed(5)), lng: Number((sLng / latLngRing.length).toFixed(5)) };
  }

  function _buildLoteImportItem(nombre, latLngRing) {
    var clean = (latLngRing || []).filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]); });
    if (clean.length > 1) {
      var f = clean[0], l = clean[clean.length - 1];
      if (Math.abs(f[0] - l[0]) < 1e-7 && Math.abs(f[1] - l[1]) < 1e-7) clean.pop();
    }
    if (clean.length < 3) return null;
    var ha = _areaHaPoligono(clean);
    var cen = _centroideRing(clean);
    var coordsGj = clean.map(function (p) { return [Number(p[1].toFixed(6)), Number(p[0].toFixed(6))]; });
    coordsGj.push(coordsGj[0]);
    return {
      nombre: String(nombre || '').trim() || 'Lote importado',
      puntos: clean,
      ha: ha,
      centroide: cen,
      coordStr: cen.lat.toFixed(5) + ', ' + cen.lng.toFixed(5),
      polygon: clean.map(function (p) { return { lat: Number(p[0].toFixed(6)), lng: Number(p[1].toFixed(6)) }; }),
      geojson: { type: 'Feature', properties: { name: String(nombre || '').trim() }, geometry: { type: 'Polygon', coordinates: [coordsGj] } }
    };
  }

  function parseKmlText(kmlText) {
    var out = [];
    var xml = String(kmlText || '');
    var pmRegex = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
    var m;
    while ((m = pmRegex.exec(xml)) !== null) {
      var block = m[1];
      var nameMatch = block.match(/<name[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/name>/i);
      var baseName = nameMatch ? nameMatch[1].replace(/<[^>]+>/g, '').trim() : ('Lote ' + (out.length + 1));
      var polyRegex = /<Polygon\b[^>]*>[\s\S]*?<coordinates[^>]*>([\s\S]*?)<\/coordinates>[\s\S]*?<\/Polygon>/gi;
      var pm, subIdx = 0;
      while ((pm = polyRegex.exec(block)) !== null) {
        subIdx++;
        var rawCoords = pm[1].trim().split(/\s+/);
        var ring = [];
        rawCoords.forEach(function (tok) {
          var parts = tok.split(',');
          if (parts.length >= 2) {
            var lon = parseFloat(parts[0]), lat = parseFloat(parts[1]);
            if (isFinite(lat) && isFinite(lon)) ring.push([lat, lon]);
          }
        });
        var item = _buildLoteImportItem(subIdx > 1 ? (baseName + ' #' + subIdx) : baseName, ring);
        if (item) out.push(item);
      }
    }
    return out;
  }

  function parseGeoJsonText(jsonText) {
    var gj = JSON.parse(jsonText);
    var feats = gj.type === 'FeatureCollection' ? (gj.features || []) : (gj.type === 'Feature' ? [gj] : [{ type: 'Feature', properties: {}, geometry: gj }]);
    var out = [];
    feats.forEach(function (f, idx) {
      if (!f || !f.geometry) return;
      var p = f.properties || {};
      var nm = p.name || p.Name || p.nombre || p.NOMBRE || p.lote || p.LOTE || ('Lote ' + (idx + 1));
      if (f.geometry.type === 'Polygon' && Array.isArray(f.geometry.coordinates) && f.geometry.coordinates[0]) {
        var ring = f.geometry.coordinates[0].map(function (c) { return [Number(c[1]), Number(c[0])]; });
        var item = _buildLoteImportItem(nm, ring);
        if (item) out.push(item);
      } else if (f.geometry.type === 'MultiPolygon' && Array.isArray(f.geometry.coordinates)) {
        f.geometry.coordinates.forEach(function (poly, pi) {
          if (!poly || !poly[0]) return;
          var ring = poly[0].map(function (c) { return [Number(c[1]), Number(c[0])]; });
          var item = _buildLoteImportItem(pi > 0 ? (nm + ' #' + (pi + 1)) : nm, ring);
          if (item) out.push(item);
        });
      }
    });
    return out;
  }

  async function _extractKmlFromKmz(arrayBuffer) {
    var u8 = new Uint8Array(arrayBuffer);
    var dv = new DataView(arrayBuffer);
    var offset = 0;
    while (offset + 30 <= u8.length) {
      if (dv.getUint32(offset, true) !== 0x04034b50) break;
      var method = dv.getUint16(offset + 8, true);
      var compSize = dv.getUint32(offset + 18, true);
      var nameLen = dv.getUint16(offset + 26, true);
      var extraLen = dv.getUint16(offset + 28, true);
      var nameBytes = u8.subarray(offset + 30, offset + 30 + nameLen);
      var entryName = new TextDecoder().decode(nameBytes);
      var dataStart = offset + 30 + nameLen + extraLen;
      var dataEnd = compSize > 0 ? (dataStart + compSize) : u8.length;
      if (/\.kml$/i.test(entryName)) {
        var slice = u8.subarray(dataStart, dataEnd);
        if (method === 0) return new TextDecoder().decode(slice);
        if (method === 8 && typeof DecompressionStream !== 'undefined') {
          var ds = new DecompressionStream('deflate-raw');
          var stream = new Blob([slice]).stream().pipeThrough(ds);
          return await new Response(stream).text();
        }
      }
      if (compSize === 0) break;
      offset = dataEnd;
    }
    throw new Error('No se pudo extraer un archivo .kml válido del .kmz');
  }

  window.amParseLotesArchivoGeo = async function (input, filename) {
    var name = String(filename || '').toLowerCase();
    if (name.endsWith('.kmz') && input instanceof ArrayBuffer) {
      var kml = await _extractKmlFromKmz(input);
      return parseKmlText(kml);
    }
    var text = typeof input === 'string' ? input : new TextDecoder().decode(input);
    var trimmed = text.trim();
    if (trimmed.charAt(0) === '{' || name.endsWith('.geojson') || name.endsWith('.json')) {
      return parseGeoJsonText(trimmed);
    }
    return parseKmlText(trimmed);
  };

  var _lnvPendientesImport = [];

  function _aplicarPoligonoImportadoEnModal(item) {
    if (!item) return;
    var nomEl = document.getElementById('lnv-nombre');
    if (nomEl && (!nomEl.value.trim() || _lnvPendientesImport.length <= 1)) nomEl.value = item.nombre;
    var supEl = document.getElementById('lnv-sup');
    if (supEl && item.ha > 0) supEl.value = item.ha;
    _modoMapa = 'poligono';
    _puntos = item.puntos.slice();
    _poligonoCerrado = true;
    _coords = item.centroide;
    _supPoly = item.ha;
    if (_mapa) {
      redibujarPoligono();
      calcularSuperficiePoly();
      if (_poly) _mapa.fitBounds(_poly.getBounds().pad(0.15));
      actualizarBotonesControl();
      actualizarHint('Polígono importado (' + item.ha + ' ha). Revisá los datos y tocá Crear lote.');
    }
  }

  window.lnvAplicarItemImportado = function (idx) {
    var item = _lnvPendientesImport[idx];
    if (item) _aplicarPoligonoImportadoEnModal(item);
  };

  window.lnvImportarTodosMasivo = function () {
    if (!_lnvPendientesImport.length) return;
    var limite = typeof window.amGetLoteLimit === 'function' ? window.amGetLoteLimit() : 50;
    var lotes = window.AM_LOTES || [];
    var cupo = Math.max(0, limite - lotes.length);
    if (cupo <= 0) {
      if (typeof window.amToast === 'function') window.amToast('Límite de lotes del plan alcanzado.', 'error');
      return;
    }
    var cliSel = document.getElementById('lnv-cliente-sel');
    var cliId = cliSel ? cliSel.value : '';
    var cliNom = (cliSel && cliSel.selectedIndex > 0 && cliId && cliId !== '__nuevo__') ? cliSel.options[cliSel.selectedIndex].text : '';
    var cultSel = document.getElementById('lnv-cultivo');
    var cult = cultSel ? cultSel.value : '';
    var aCrear = _lnvPendientesImport.slice(0, cupo);
    aCrear.forEach(function (item, idx) {
      var nuevo = {
        id: 'lote_' + Date.now() + '_' + idx,
        nombre: item.nombre,
        creadoEn: new Date().toISOString(),
        data: {
          coord: item.coordStr,
          superficie: String(item.ha),
          cultivo: cult,
          clienteId: cliId,
          clienteNombre: cliNom,
          polygon: item.polygon,
          geojson: item.geojson,
          calcKeys: {}
        }
      };
      lotes.push(nuevo);
    });
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    window.dlCerrarModalLote();
    if (typeof window.dlRender === 'function') window.dlRender();
    if (typeof window.amToast === 'function') {
      window.amToast('✅ ' + aCrear.length + ' lote(s) importados automáticamente desde archivo.', 'ok');
    }
  };

  window.lnvImportarArchivoGeo = async function (input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    try {
      var buf = await file.arrayBuffer();
      var items = await window.amParseLotesArchivoGeo(buf, file.name);
      if (!items || !items.length) {
        if (typeof window.amToast === 'function') window.amToast('No se encontraron polígonos válidos en el archivo.', 'error');
        return;
      }
      _lnvPendientesImport = items;
      _aplicarPoligonoImportadoEnModal(items[0]);
      var multiBox = document.getElementById('lnv-multi-import');
      if (multiBox) {
        if (items.length > 1) {
          var totHa = Math.round(items.reduce(function (s, x) { return s + (x.ha || 0); }, 0) * 10) / 10;
          multiBox.style.display = 'block';
          multiBox.innerHTML = '<div style="padding:.6rem .75rem;border-radius:10px;background:rgba(216,177,91,.14);border:1px solid rgba(216,177,91,.4);font-size:.74rem;color:#F4EFE4">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin-bottom:.4rem">' +
              '<strong>📦 ' + items.length + ' polígonos detectados (' + totHa + ' ha totales)</strong>' +
              '<button type="button" onclick="window.lnvImportarTodosMasivo()" style="background:#1b5e35;color:#fff;border:1px solid #6DBF82;border-radius:7px;padding:.32rem .7rem;font-size:.73rem;font-weight:800;cursor:pointer">⚡ Importar los ' + items.length + ' lotes juntos</button>' +
            '</div>' +
            '<div style="display:flex;gap:.35rem;flex-wrap:wrap">' +
              items.slice(0, 12).map(function (it, i) {
                return '<button type="button" onclick="window.lnvAplicarItemImportado(' + i + ')" style="background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#EDE0C4;border-radius:6px;padding:.2rem .48rem;font-size:.68rem;cursor:pointer">' + escAttr(it.nombre) + ' (' + it.ha + ' ha)</button>';
              }).join('') +
            '</div></div>';
        } else {
          multiBox.style.display = 'none';
          multiBox.innerHTML = '';
        }
      }
      if (typeof window.amToast === 'function') window.amToast('🗺️ ' + items.length + ' polígono(s) leído(s) de ' + file.name, 'ok');
    } catch (e) {
      if (typeof window.amToast === 'function') window.amToast('Error al leer archivo: ' + (e.message || e), 'error');
    }
  };

})();
