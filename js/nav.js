// ════════════════════════════════════════════════════════
// AGROMOTOR — nav.js
// switchMod con lazy loading · DOMContentLoaded init
// renderSueloModulo · Control de navegación principal
// ════════════════════════════════════════════════════════

(function() {
  window.AM = window.AM || {};
  window.AM.nav = {};

// ── ORDEN DE PESTAÑAS (única fuente de verdad) ───────────
// Coincide con el orden visual del nav en index.html.
var AM_TAB_ORDER = [
  'lotes',
  'dashboard','decision','cultivares',
  'siembra','suelo','hidrico',
  'nutricion','rotacion',
  'economia','cosecha','maquinaria',
  'plagas','alerta-sanitaria','pulverizacion',
  'siembra-variable','mapa','donde-comprar','asistente',
  'fen-plan','fen-seg',
  'malezas','bitacora','huella-carbono','hist-campanas'
];
var AM_IDX_MAP = AM_TAB_ORDER.reduce(function(acc, m, i) { acc[m] = i; return acc; }, {});

// ── LAZY LOADER ──────────────────────────────────────────
var AM_MODULOS_CARGADOS = {};

function amCargarModulo(archivo, callback) {
  if (AM_MODULOS_CARGADOS[archivo]) {
    if (callback) callback();
    return;
  }
  var yaExiste = Array.prototype.some.call(document.scripts, function(s) {
    return s.src && s.src.indexOf('/js/' + archivo) !== -1;
  });
  if (yaExiste) {
    AM_MODULOS_CARGADOS[archivo] = true;
    if (callback) callback();
    return;
  }
  var script = document.createElement('script');
  var version = (window.AM_CONFIG && window.AM_CONFIG.assetVersion) || '64';
  script.src = 'js/' + archivo + '?v=' + version;
  script.onload = function() {
    AM_MODULOS_CARGADOS[archivo] = true;
    if (callback) callback();
  };
  script.onerror = function() {
    console.error('Error cargando modulo:', archivo);
    if (callback) callback();
  };
  document.head.appendChild(script);
}

// ── SWITCH DE MÓDULOS ─────────────────────────────────────
function switchMod(mod) {
  if (mod === 'decision') {
    mod = 'dashboard';
  }

  if (typeof amTieneAcceso === 'function' && !amTieneAcceso(mod)) {
    if (typeof amMostrarModalUpgrade === 'function') amMostrarModalUpgrade(mod);
    return;
  }
  amCerrarModalNavegacion();

  var modLazy = {
    'hidrico':       ['hidrico.js'],
    'cultivares':    ['densidad-retaa-db.js', 'densidad-retaa.js', 'cultivares.js', 'cultivares-extra.js'],
    'mapa':          ['mapa.js', 'mapa-ndvi.js'],
    'donde-comprar': ['mapa.js', 'donde-comprar.js'],
    'pulverizacion': ['pulverizacion.js'],
    'decision':      ['decision.js'],
    'nutricion':     ['nutricion.js'],
    'rotacion':      ['rotacion.js'],
    'seguimiento':   ['seguimiento.js'],
    'cosecha':       ['cosecha.js'],
    'plagas':           ['plagas.js'],
    'siembra-variable':  ['densidad-retaa-db.js', 'densidad-retaa.js', 'siembra-variable.js'],
    'alerta-sanitaria':  ['alerta-sanitaria.js'],
  };

  var archivos = modLazy[mod];
  if (archivos) {
    var pendientes = archivos.filter(function(a) { return !AM_MODULOS_CARGADOS[a]; });
    if (pendientes.length > 0) {
      document.querySelectorAll('.module-panel').forEach(function(p) { p.classList.remove('active'); });
      var panel = document.getElementById('mod-' + mod);
      if (panel && !panel.children.length) {
        panel.classList.add('active');
        panel.innerHTML = '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:4rem;gap:1rem;color:rgba(237,224,196,.4)"><div style="font-size:3rem">⟳</div><div style="font-size:.9rem">Cargando...</div></div>';
      } else if (panel) {
        panel.classList.add('active');
      }
      document.querySelectorAll('.nav-tab:not(.locked)').forEach(function(t) { t.classList.remove('active'); });
      var tabs = document.querySelectorAll('.nav-tab:not(.locked)');
      if (tabs[AM_IDX_MAP[mod]]) tabs[AM_IDX_MAP[mod]].classList.add('active');

      var i = 0;
      function cargarSiguiente() {
        if (i >= archivos.length) { _activarModulo(mod); return; }
        amCargarModulo(archivos[i], function() { i++; cargarSiguiente(); });
      }
      cargarSiguiente();
      return;
    }
  }

  _activarModulo(mod);
}

function amCerrarModalNavegacion() {
  var modal = document.getElementById('am-modal');
  if (modal && !modal.classList.contains('hidden')) {
    if (typeof amCerrarModal === 'function') {
      try { amCerrarModal(); } catch(e) {}
    }
    modal.classList.add('hidden');
    modal.style.opacity = '';
    modal.style.transform = '';
    modal.style.transition = '';
  }
  document.documentElement.classList.remove('modal-open', 'am-modal-open');
  document.body.classList.remove('modal-open', 'am-modal-open');
  document.body.style.overflow = '';
}
window.amCerrarModalNavegacion = amCerrarModalNavegacion;

function _activarModulo(mod) {
  // Sincronizar master inputs (s-cultivo y s-fecha) con el contexto de la planificación antes de activar el módulo
  var loteCtx = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
  var secCtx = typeof dlGetSeccionAbierta === 'function' ? dlGetSeccionAbierta() : '';
  if (loteCtx) {
    var grupoCtx = secCtx === 'planfina' ? 'invierno'
      : secCtx === 'plangruesa' ? 'verano'
      : (window.AM_CAMPANIA_GRUPO_ACTIVO || '');
    var ctxCamp = typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(loteCtx, { grupo: grupoCtx })
      : null;
    if (ctxCamp) {
      var masterCult = document.getElementById('s-cultivo');
      if (masterCult && ctxCamp.cultivoLabel) masterCult.value = ctxCamp.cultivoLabel;
      var masterFecha = document.getElementById('s-fecha');
      if (masterFecha && ctxCamp.fechaSiembra && !masterFecha._touched) masterFecha.value = ctxCamp.fechaSiembra;
      var masterSuelo = document.getElementById('s-suelo');
      if (masterSuelo && ctxCamp.suelo) masterSuelo.value = ctxCamp.suelo;
    }
  }

  document.querySelectorAll('.nav-tab:not(.locked)').forEach(function(t) { t.classList.remove('active'); });
  document.querySelectorAll('.module-panel').forEach(function(p) { p.classList.remove('active'); });

  var tabs = document.querySelectorAll('.nav-tab:not(.locked)');
  if (tabs[AM_IDX_MAP[mod]]) tabs[AM_IDX_MAP[mod]].classList.add('active');
  var panel = document.getElementById('mod-' + mod);
  if (panel) panel.classList.add('active');

  // Mostrar/ocultar botón "Volver al Dashboard"
  var btnVolver = document.getElementById('btn-volver-dash');
  if (btnVolver) {
    if (mod === 'dashboard' || mod === 'lotes' || (document.body.classList.contains('dl-en-modulo') && document.getElementById('dl-mod-topbar'))) btnVolver.classList.add('hidden');
    else btnVolver.classList.remove('hidden');
  }

  // Mostrar botón "Exportar PDF" solo en módulos con generador disponible
  var btnPDFMod = document.getElementById('btn-pdf-modulo');
  if (btnPDFMod) {
    var pdfModulos = ['decision','nutricion','suelo','hidrico','cosecha','plagas','pulverizacion','cultivares','economia','fen-seg'];
    if (pdfModulos.indexOf(mod) >= 0) btnPDFMod.classList.remove('hidden');
    else btnPDFMod.classList.add('hidden');
  }
  // Refrescar estados de tarjetas al volver al Dashboard
  if (mod === 'dashboard' && typeof dashRefreshCards === 'function') {
    setTimeout(dashRefreshCards, 100);
  }
  // Scroll al inicio al cambiar de módulo
  try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) { window.scrollTo(0,0); }

  if (mod === 'siembra') {
    // Sync cultivo y fecha desde la planificación activa del lote
    var _ltSb = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
    if (_ltSb && _ltSb.data) {
      var _dSb  = _ltSb.data;
      var _psSb = _dSb.planificacionSiembra || {};
      var _sCult  = document.getElementById('s-cultivo');
      var _sFecha = document.getElementById('s-fecha');
      var _syncOk = false;
      // Prioridad: grupo explícito pasado por dlAbrirModulo o widget pre-siembra
      var _targetGrupo = window.AM_SIEMBRA_GRUPO || null;
      window.AM_SIEMBRA_GRUPO = null;
      if (!_targetGrupo && typeof window.amGetFaseGrupo === 'function') {
        var _enCursoGs = ['verano', 'invierno'].filter(function(g) { return window.amGetFaseGrupo(_ltSb, g) === 'en-curso'; });
        var _preGs = ['verano', 'invierno'].filter(function(g) { return window.amGetFaseGrupo(_ltSb, g) === 'pre-siembra'; });
        if (_enCursoGs.length === 1) _targetGrupo = _enCursoGs[0];
        else if (_preGs.length === 1) _targetGrupo = _preGs[0];
      }
      window.AM_SIEMBRA_CURRENT_GRUPO = _targetGrupo; // persiste para siembra.js
      var _faseGrupo = (_ltSb && _targetGrupo && typeof window.amGetFaseGrupo === 'function')
        ? window.amGetFaseGrupo(_ltSb, _targetGrupo)
        : ((_ltSb && _ltSb.data && _ltSb.data.faseGrupos && _targetGrupo) ? _ltSb.data.faseGrupos[_targetGrupo] : null);
      if (_targetGrupo) {
        var _gdT = _psSb[_targetGrupo] || {};
        // Si no hay cultivo en el plan, usar el default del grupo
        var _cultDefault = _targetGrupo === 'invierno' ? 'Trigo' : 'Soja';
        if (_sCult) _sCult.value = _gdT.cultivo || _cultDefault;
        var _fechT = (typeof window.amGetFechaSiembraGrupo === 'function')
          ? window.amGetFechaSiembraGrupo(_ltSb, _targetGrupo)
          : (_gdT.fechaSiembraConf || _gdT.fechaSiembraPlan || '');
        if (_fechT && _sFecha && !_sFecha._touched) _sFecha.value = _fechT;
        _syncOk = true;
      }
      if (!_syncOk) {
        var _rendSb = parseFloat(_dSb.rendimientoObjetivo);
        Object.keys(_psSb).forEach(function(g) {
          var gd = _psSb[g];
          if (!_syncOk && gd && gd.cultivo && gd.rendimientoObjetivo &&
              Math.abs(parseFloat(gd.rendimientoObjetivo) - _rendSb) < 0.01) {
            if (_sCult) _sCult.value = gd.cultivo;
            var _fech = gd.fechaSiembraConf || gd.fechaSiembraPlan || '';
            if (_fech && _sFecha && !_sFecha._touched) _sFecha.value = _fech;
            _syncOk = true;
          }
        });
        // Fallback: cultivo directo del lote
        if (!_syncOk && _sCult && _dSb.cultivo) _sCult.value = _dSb.cultivo;
      }
    }
    // Banner "ya sembrado" cuando el cultivo ya está en curso
    var _sYaInfo = window.AM_SIEMBRA_SEMBRADO || null;
    window.AM_SIEMBRA_SEMBRADO = null;
    var _sYaDiv = document.getElementById('siembra-ya-sembrado-card');
    if (_sYaDiv) {
      if (_sYaInfo && _sYaInfo.fecha) {
        var _sYaGrupLabel = _sYaInfo.grupo === 'invierno' ? 'Plan. Fina' : 'Plan. Gruesa';
        var _sYaCond = _sYaInfo.condiciones || null;
        var _sYaCondHtml = '';
        if (_sYaCond && _sYaCond.score != null) {
          var _sYaCol = _sYaCond.score >= 75 ? '#4A9A5A' : _sYaCond.score >= 50 ? '#B87A20' : '#C94A2A';
          _sYaCondHtml =
            '<div style="margin-top:.6rem;padding:.55rem .7rem;background:rgba(0,0,0,.18);border-radius:8px;display:flex;flex-wrap:wrap;gap:.5rem .9rem">' +
              '<span style="font-size:.75rem;color:#A8E6BB;font-weight:700">Score ' + _sYaCond.score + '/100</span>' +
              '<span style="font-size:.75rem;color:rgba(168,230,187,.7)">' + _sYaCond.label + '</span>' +
              (_sYaCond.humedad   != null ? '<span style="font-size:.73rem;color:rgba(168,230,187,.6)">Hum. ' + _sYaCond.humedad + '%</span>' : '') +
              (_sYaCond.vpd       != null ? '<span style="font-size:.73rem;color:rgba(168,230,187,.6)">VPD ' + _sYaCond.vpd + ' kPa</span>' : '') +
              (_sYaCond.diasReserva != null ? '<span style="font-size:.73rem;color:rgba(168,230,187,.6)">' + _sYaCond.diasReserva + ' días reserva</span>' : '') +
            '</div>';
        }
        _sYaDiv.innerHTML =
          '<div style="background:linear-gradient(135deg,#1A4D2E,#2A6D4E);border:1.5px solid rgba(74,140,92,.4);border-radius:14px;padding:1.2rem 1.5rem;margin-bottom:1.2rem">' +
            '<div style="display:flex;align-items:center;gap:1rem;margin-bottom:.45rem">' +
              '<span style="font-size:1.8rem">✅</span>' +
              '<div>' +
                '<div style="font-family:\'DM Serif Display\',serif;font-size:1.1rem;color:#A8E6BB;font-weight:700">CULTIVO YA SEMBRADO</div>' +
                '<div style="font-size:.8rem;color:rgba(168,230,187,.8);margin-top:.15rem">' + _sYaInfo.cultivo + ' · ' + _sYaInfo.fecha + ' · ' + _sYaGrupLabel + '</div>' +
              '</div>' +
            '</div>' +
            _sYaCondHtml +
            '<div style="display:flex;gap:.45rem;flex-wrap:wrap;margin:.75rem 0 .2rem">' +
              '<button onclick="window.dlEditarSiembra&&window.dlEditarSiembra(\'' + (_ltSb ? _ltSb.id : '') + '\',\'' + _sYaInfo.grupo + '\')" style="background:rgba(109,191,130,.12);color:#DDF6E4;border:1.5px solid rgba(109,191,130,.45);border-radius:8px;padding:.42rem .78rem;font-size:.76rem;font-weight:700;cursor:pointer">Editar fecha</button>' +
              '<button onclick="window.dlRevertirSiembra&&window.dlRevertirSiembra(\'' + (_ltSb ? _ltSb.id : '') + '\',\'' + _sYaInfo.grupo + '\')" style="background:rgba(201,74,42,.10);color:#F3A08D;border:1.5px solid rgba(201,74,42,.35);border-radius:8px;padding:.42rem .78rem;font-size:.76rem;font-weight:700;cursor:pointer">Volver a pre-siembra</button>' +
            '</div>' +
            '<div style="font-size:.76rem;color:rgba(168,230,187,.6);border-top:1px solid rgba(74,140,92,.25);padding-top:.55rem;margin-top:.55rem">' +
              'El cultivo está en curso. Podés usar este diagnóstico para referencia retrospectiva o para evaluar condiciones de resiembra.' +
            '</div>' +
          '</div>';
        _sYaDiv.style.display = '';
      } else if (_faseGrupo === 'pre-siembra' && _targetGrupo) {
        var _gdPre = (_psSb && _psSb[_targetGrupo]) || {};
        var _cultPre = _gdPre.cultivo || (_targetGrupo === 'invierno' ? 'Trigo' : 'Soja');
        var _fechaPre = _gdPre.fechaSiembraConf || _gdPre.fechaSiembraPlan || '';
        var _labelPre = _targetGrupo === 'invierno' ? 'Plan. Fina' : 'Plan. Gruesa';
        var _loteIdPre = _ltSb ? _ltSb.id : '';
        _sYaDiv.innerHTML =
          '<div style="background:linear-gradient(135deg,#123820,#1D4F32);border:1.5px solid rgba(109,191,130,.45);border-radius:14px;padding:1rem 1.2rem;margin-bottom:1.2rem">' +
            '<div style="display:flex;align-items:flex-start;gap:.85rem">' +
              '<span style="font-size:1.55rem;line-height:1">⏳</span>' +
              '<div style="flex:1;min-width:0">' +
                '<div style="font-family:\'DM Serif Display\',serif;font-size:1.05rem;color:#A8E6BB;font-weight:700">PRE-SIEMBRA · ' + _cultPre + '</div>' +
                '<div style="font-size:.78rem;color:rgba(237,224,196,.78);margin-top:.18rem">' + _labelPre + (_fechaPre ? ' · fecha plan ' + _fechaPre : '') + '</div>' +
                '<div style="font-size:.74rem;color:rgba(237,224,196,.68);margin-top:.55rem;line-height:1.45">Este módulo sirve para decidir si conviene sembrar hoy. El panel de avance por hectáreas aparece después de registrar la siembra realizada.</div>' +
                '<div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.75rem">' +
                  '<button onclick="if(typeof calcSiembra===\'function\')calcSiembra()" style="background:#2A5A3A;color:#fff;border:none;border-radius:8px;padding:.45rem .85rem;font-size:.78rem;font-weight:700;cursor:pointer">Analizar condiciones</button>' +
                  '<button onclick="window.dlRegistrarSiembra&&window.dlRegistrarSiembra(\'' + _loteIdPre + '\',\'' + _targetGrupo + '\')" style="background:rgba(109,191,130,.12);color:#DDF6E4;border:1.5px solid rgba(109,191,130,.45);border-radius:8px;padding:.45rem .85rem;font-size:.78rem;font-weight:700;cursor:pointer">Registrar siembra</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>';
        _sYaDiv.style.display = '';
      } else {
        _sYaDiv.innerHTML = '';
        _sYaDiv.style.display = 'none';
      }
    }
    // Fase del grupo para el panel de gestión de siembra en curso
    window.AM_SIEMBRA_FASE = _faseGrupo || null;
    if (typeof window.siembraRenderGestion === 'function') {
      try { window.siembraRenderGestion(); } catch(e) {}
    }
  }

  if (mod === 'suelo') {
    var coord = document.getElementById('s-coord');
    var coordVal = coord ? coord.value.trim() : '';
    if (window._sgDatos && Object.keys(window._sgDatos).length > 0) {
      // Datos ya cargados — renderizar directamente
      if (typeof renderSueloModulo === 'function') renderSueloModulo(window._sgDatos);
    } else if (coordVal && typeof consultarSuelo === 'function') {
      // Sin datos aún pero hay coordenadas — disparar consulta automática
      setTimeout(consultarSuelo, 250);
    }
    // Hidratar P/K/Zn desde OLM/IDECOR si nutricion.js ya está cargado
    if (typeof window.ncHidratarPKZ === 'function') {
      window.ncHidratarPKZ().then(function() {
        if (window._sgDatos && Object.keys(window._sgDatos).length > 0) {
          if (typeof renderSueloModulo === 'function') renderSueloModulo(window._sgDatos);
        }
      });
    }
  }
  // ── Sincronizar cultivo/fecha a módulos ──────────────────
  // Lee siempre desde el DOM master (s-cultivo / s-fecha), que es la fuente
  // más actualizada. El Store puede estar desincronizado si cacheCargar()
  // asignó .value sin disparar el evento change.
  var amGetContextoPlanificacion = function() {
    var lote = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
    if (!lote) return null;
    var sec = typeof dlGetSeccionAbierta === 'function' ? dlGetSeccionAbierta() : '';
    var grupo = '';
    if (sec === 'planfina') grupo = 'invierno';
    else if (sec === 'plangruesa') grupo = 'verano';
    if (typeof window.amGetContextoCampania === 'function') {
      var ctx = window.amGetContextoCampania(lote, { grupo: grupo || window.AM_CAMPANIA_GRUPO_ACTIVO || '' });
      return {
        cultivo: ctx.cultivoLabel || ctx.cultivo,
        fecha: ctx.fechaSiembra,
        grupo: ctx.grupo,
        rendimientoObjetivo: ctx.rendimientoObjetivo,
        suelo: ctx.suelo,
        lote: lote
      };
    }
    if (!grupo) return null;
    var plan = (lote.data && lote.data.planificacionSiembra && lote.data.planificacionSiembra[grupo]) || {};
    var cultivo = plan.cultivo || (grupo === 'invierno' ? 'Trigo' : 'Soja');
    var fecha = plan.fechaSiembraConf || plan.fechaSiembraPlan || '';
    return { cultivo: cultivo, fecha: fecha, grupo: grupo, lote: lote };
  };
  window.amGetContextoPlanificacion = amGetContextoPlanificacion;

  var _getMasterCultivo = function() {
    var sc = document.getElementById('s-cultivo');
    if (sc && sc.value) return sc.value;
    if (typeof AM !== 'undefined' && AM.store) return AM.store.getState().cultivo || 'Soja';
    return 'Soja';
  };
  var _getMasterFecha = function() {
    var sf = document.getElementById('s-fecha');
    if (sf && sf.value) return sf.value;
    if (typeof AM !== 'undefined' && AM.store) return AM.store.getState().fecha || '';
    return '';
  };
  // destId: ID del select destino. Si el elemento no existe, no hace nada.
  var _normTxt = function(v) {
    return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  };
  var _asignarSelectCultivo = function(sel, rawVal) {
    if (!sel) return;
    var norm = _normTxt(rawVal);
    if (!norm) return;
    var base = norm.indexOf('soja') >= 0 ? 'soja'
      : norm.indexOf('maiz') >= 0 ? 'maiz'
      : norm.indexOf('trigo') >= 0 ? 'trigo'
      : norm.indexOf('girasol') >= 0 ? 'girasol'
      : norm.indexOf('cebada') >= 0 ? 'cebada'
      : norm.indexOf('sorgo') >= 0 ? 'sorgo'
      : norm.indexOf('colza') >= 0 ? 'colza'
      : norm;
    var opts = sel.options ? Array.prototype.slice.call(sel.options) : [];
    var match = opts.find(function(o) { return _normTxt(o.value) === norm; })
      || opts.find(function(o) { return _normTxt(o.value) === base; })
      || opts.find(function(o) { return _normTxt(o.textContent) === base; });
    if (match) {
      sel.value = match.value;
    } else if (!opts.length) {
      sel.value = rawVal;
    }
  };
  var _syncCultivo = function(destId) {
    var d = document.getElementById(destId);
    if (!d) return;
    var ctx = amGetContextoPlanificacion();
    var targetVal = (ctx && ctx.cultivo) ? ctx.cultivo : _getMasterCultivo();
    _asignarSelectCultivo(d, targetVal);
  };
  var _syncFecha = function(destId) {
    var d = document.getElementById(destId);
    if (!d) return;
    var ctx = amGetContextoPlanificacion();
    if (ctx && ctx.grupo) {
      var lote = ctx.lote || (typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null);
      var planG = lote && lote.data && lote.data.planificacionSiembra && lote.data.planificacionSiembra[ctx.grupo];
      var siemG = lote && lote.data && lote.data.siembraRealizada && lote.data.siembraRealizada[ctx.grupo];
      var fechaGrupo = (siemG && siemG.fecha) || (planG && (planG.fechaSiembraConf || planG.fechaSiembraPlan)) || '';
      if (fechaGrupo) {
        d.value = fechaGrupo;
        return;
      }
      // Si el grupo activo (ej. Gruesa) aún no tiene fecha propia, no arrastrar una fecha de la otra estación (ej. Trigo junio)
      var fFallback = ctx.fecha || _getMasterFecha();
      if (fFallback) {
        var m = parseInt(String(fFallback).split('-')[1], 10);
        var esFechaInvierno = m >= 4 && m <= 8;
        if ((ctx.grupo === 'verano' && esFechaInvierno) || (ctx.grupo === 'invierno' && !esFechaInvierno)) {
          d.value = '';
          return;
        }
        d.value = fFallback;
      }
      return;
    }
    if (ctx && ctx.fecha) {
      d.value = ctx.fecha;
    } else {
      d.value = _getMasterFecha();
    }
  };
  // Cosecha usa id="cultivo" con valores en minúscula sin acentos
  var _syncCultivoNorm = function(destId) {
    var d = document.getElementById(destId);
    if (!d) return;
    var ctx = amGetContextoPlanificacion();
    var val = (ctx && ctx.cultivo) ? ctx.cultivo : _getMasterCultivo();
    d.value = val.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  };

  if (mod === 'economia') {
    _syncCultivo('ec-cultivo');
    if (typeof ecActualizarDolar === 'function' && !window._ecDolarCargado) {
      ecActualizarDolar(); window._ecDolarCargado = true;
    }
    if (typeof ecRenderDolar === 'function') ecRenderDolar();
    if (typeof ecActualizarCultivo === 'function') ecActualizarCultivo();
    if (typeof window.ecSetModo === 'function') {
      window.ecSetModo(window.AM_ECO_MODO_INICIAL || 'presupuesto');
      window.AM_ECO_MODO_INICIAL = null;
    }
  }
  if (mod === 'maquinaria') {
    if (typeof loadMaq === 'function') {
      try {
        var ltMq = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
        var selMq = document.getElementById('m-maq');
        if (selMq && ltMq && ltMq.data && ltMq.data.maquinaria && ltMq.data.maquinaria.modeloId) {
          selMq.value = ltMq.data.maquinaria.modeloId;
        }
      } catch (_) {}
      loadMaq();
      window._fertMaqCargado = true;
    }
  }
  if (mod === 'siembra') {
    _syncCultivo('s-cultivo');
    _syncFecha('s-fecha');
    if (typeof calcSiembra === 'function') calcSiembra();
    if (typeof window.siembraRenderCalibrador === 'function') window.siembraRenderCalibrador();
    try {
      var ltSm = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
      var coordSm = ltSm && ltSm.data && ltSm.data.coord;
      if (coordSm && document.getElementById('s-coord')) {
        document.getElementById('s-coord').value = coordSm;
      }
      if (coordSm && typeof buscarAPI === 'function' && window._siembraAutoFetchedLote !== String(ltSm.id)) {
        window._siembraAutoFetchedLote = String(ltSm.id);
        setTimeout(function() { buscarAPI(); }, 180);
      }
    } catch (_) {}
  }
  if (mod === 'decision') {
    _syncCultivo('dec-cultivo');
    _syncFecha('dec-fecha');
    if (typeof window.decAnalizar === 'function') window.decAnalizar();
  }
  if (mod === 'cosecha') {
    _syncCultivoNorm('cultivo'); // cosecha.js usa id="cultivo" con valores lowercase
    _syncFecha('cos-fecha');     // si existe; si no, no hace nada
  }
  if (mod === 'rotacion' && typeof window.rotCargarLoteActivo === 'function') {
    window.rotCargarLoteActivo();
  }
  if (mod === 'siembra-variable') {
    _syncCultivo('sv-cultivo');
  }
  if (mod === 'hidrico') {
    // hidrico.js lee gv('s-cultivo') directamente; no hay select bh-cultivo
    _syncFecha('bh-fecha');
    var bhs = document.getElementById('bh-suelo');
    var ss = document.getElementById('s-suelo');
    if (bhs && ss) bhs.value = ss.value || 'Molisol';
    var loteHidPre = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
    var liveHid = loteHidPre && loteHidPre._hidricoLive;
    var autoHid = loteHidPre && loteHidPre.data && loteHidPre.data.hydricAutomation;
    var elBhAgua = document.getElementById('bh-agua-perfil');
    var elBhCap  = document.getElementById('bh-cap-max');
    var hidAplicado = false;
    if (liveHid && isFinite(liveHid.aguaUtilMm) && elBhAgua && !elBhAgua.dataset.userEdited) {
      elBhAgua.value = Math.round(liveHid.aguaUtilMm);
      if (elBhCap && !elBhCap.dataset.userEdited && isFinite(liveHid.capacidadUtilMm) && liveHid.capacidadUtilMm > 40) elBhCap.value = Math.round(liveHid.capacidadUtilMm);
      hidAplicado = true;
    } else if (autoHid && elBhAgua && !elBhAgua.dataset.userEdited) {
      var mmAutoNav = Number(autoHid.current_useful_mm != null ? autoHid.current_useful_mm : autoHid.agua_util_mm);
      var capAutoNav = Number(autoHid.capacidad_mm != null ? autoHid.capacidad_mm : autoHid.cap_max_mm);
      if (isFinite(mmAutoNav) && mmAutoNav >= 0) { elBhAgua.value = Math.round(mmAutoNav); hidAplicado = true; }
      if (elBhCap && !elBhCap.dataset.userEdited && isFinite(capAutoNav) && capAutoNav > 40) elBhCap.value = Math.round(capAutoNav);
    }
    var h1 = parseFloat((document.getElementById('s-h1') || {}).value) || 0;
    var h2 = parseFloat((document.getElementById('s-h2') || {}).value) || 0;
    var h3 = parseFloat((document.getElementById('s-h3') || {}).value) || 0;
    if (!hidAplicado && h1 > 0 && elBhAgua && !elBhAgua.dataset.userEdited) {
      var sgBh = Object.assign({}, window._sgDatos || {});
      var labBh = window._labDatos || {};
      if (labBh.da != null) sgBh.da = labBh.da;
      if (labBh.cc != null) sgBh.cc = labBh.cc;
      if (labBh.pmp != null) sgBh.pmp = labBh.pmp;
      if (labBh.retencionBase) sgBh.retencionBase = labBh.retencionBase;
      var sueloBh = ss ? ss.value : 'Molisol';
      var t1 = h1, t2 = h2, t3 = h3;
      if (typeof window.amReconcileOpenMeteoForLote === 'function') {
        var recBh = window.amReconcileOpenMeteoForLote({ soil_moisture_3_to_9cm: h1 / 100, soil_moisture_9_to_27cm: h2 / 100, soil_moisture_27_to_81cm: h3 / 100 }, loteHidPre, sueloBh, sgBh);
        if (recBh && recBh.reconciled && recBh.current) {
          if (recBh.current.soil_moisture_3_to_9cm != null) t1 = recBh.current.soil_moisture_3_to_9cm * 100;
          if (recBh.current.soil_moisture_9_to_27cm != null) t2 = recBh.current.soil_moisture_9_to_27cm * 100;
          if (recBh.current.soil_moisture_27_to_81cm != null) t3 = recBh.current.soil_moisture_27_to_81cm * 100;
        }
      }
      var ctxBhPre = loteHidPre && typeof window.amGetContextoCampania === 'function'
        ? window.amGetContextoCampania(loteHidPre, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
        : null;
      var cultBh = (ctxBhPre && ctxBhPre.cultivoLabel) || (loteHidPre && loteHidPre.data && loteHidPre.data.cultivo) || (document.getElementById('s-cultivo') || {}).value || '';
      var esFinaBh = /trigo|cebada|avena|centeno|colza/i.test(String(cultBh));
      var profExtraCm = esFinaBh ? 42 : 72; // 78 cm base + 42 cm = 120 cm (fina) · + 72 cm = 150 cm (gruesa)
      var et0Bh = parseFloat((document.getElementById('s-et0') || {}).value);
      var sgDeepBh = typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sgBh,27,81):sgBh;
      var perfilBh = typeof window.amSoilWaterProfile === 'function'
        ? window.amSoilWaterProfile([
            {theta:t1,depthCm:6,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sgBh,3,9):sgBh},
            {theta:t2,depthCm:18,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sgBh,9,27):sgBh},
            {theta:t3,depthCm:54,sg:sgDeepBh},
            {theta:t3,depthCm:profExtraCm,sg:sgDeepBh}
          ], sueloBh, sgBh, {cultivo:cultBh, et0:et0Bh, kc:0.4})
        : null;
      if (perfilBh) {
        elBhAgua.value = Math.round(perfilBh.aguaUtilMm);
        if (elBhCap && !elBhCap.dataset.userEdited) elBhCap.value = Math.round(perfilBh.capacidadUtilMm);
        hidAplicado = true;
      }
    }
    if (!hidAplicado && elBhAgua && !elBhAgua.dataset.userEdited) {
      var ckHid = (loteHidPre && loteHidPre.data && loteHidPre.data.calcKeys) || {};
      var fenAgua = ckHid.am_fen_agua_perfil || localStorage.getItem('am_fen_agua_perfil');
      if (fenAgua) elBhAgua.value = fenAgua;
    }

    // Precargar precipitación histórica base desde fenología (NASA, sin ajuste ENSO)
    // hidrico.js aplica su propio factor ENSO sobre bh-precip-hist → bh-precip
    var fenPrecipNasa = localStorage.getItem('am_fen_precip_nasa');
    if (fenPrecipNasa && document.getElementById('bh-precip-hist'))
      document.getElementById('bh-precip-hist').value = fenPrecipNasa;
    if (typeof ENSO_DATA !== 'undefined' && ENSO_DATA.fase && document.getElementById('bh-enso'))
      document.getElementById('bh-enso').value = ENSO_DATA.fase;
    // Rendimiento objetivo desde planificación (si el usuario no lo cambió manualmente)
    var bhRendEl = document.getElementById('bh-rend-obj');
    var loteHid = typeof amGetLoteActivo === 'function' ? amGetLoteActivo() : null;
    var ctxHid = loteHid && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(loteHid, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    if (bhRendEl && !bhRendEl._touched && ctxHid && ctxHid.rendimientoObjetivo) {
      bhRendEl.value = ctxHid.rendimientoObjetivo;
    } else if (bhRendEl && !bhRendEl._touched && loteHid && loteHid.data && loteHid.data.rendimientoObjetivo) {
      bhRendEl.value = loteHid.data.rendimientoObjetivo;
    }
    if (typeof bhActualizar === 'function') bhActualizar();
    // Auto-cargar ENSO si no fue consultado aún o si los datos tienen más de 1 hora; siempre pintar ENSO v2
    if (typeof renderENSO === 'function') renderENSO();
    if (typeof consultarENSO === 'function') {
      var ensoTs = (typeof ENSO_DATA !== 'undefined') ? ENSO_DATA.ts : null;
      var ensoVencido = !ensoTs || (Date.now() - ensoTs.getTime() > 3600000);
      if (ensoVencido) consultarENSO();
    }
    if (typeof window.amFuentesHealthCheck === 'function') {
      window.amFuentesHealthCheck(false);
    }
    // Gráficos automáticos (etapas + evolución diaria)
    setTimeout(function() {
      if (typeof window.ghGraficoRender === 'function') window.ghGraficoRender();
      if (typeof window.ghDiarioRender === 'function') window.ghDiarioRender();
    }, 350);
  }
  if (mod === 'cultivares') {
    _syncCultivo('cv-cultivo');
    _syncFecha('cv-fecha');
    if (typeof cvActualizar === 'function') cvActualizar();
    setTimeout(function() { if (typeof dsRender === 'function') dsRender(); }, 300);
  }
  if (mod === 'nutricion') {
    if (typeof ncActualizar === 'function') ncActualizar();
    setTimeout(function() { if (typeof window.ncTimingRender === 'function') window.ncTimingRender(); }, 300);
  }
  if (mod === 'asistente' && typeof iaActualizarContextoBanner === 'function') iaActualizarContextoBanner();
  if (mod === 'mapa') setTimeout(function() {
    if (typeof mapaSatelitalInit === 'function') mapaSatelitalInit();
    if (typeof mapaSatAnalizar === 'function') mapaSatAnalizar();
  }, 100);
  if (mod === 'donde-comprar') setTimeout(function() { if (typeof window.dcInit === 'function') window.dcInit(); else if (typeof mapaFiltrar === 'function') mapaFiltrar(); }, 100);
  if (mod === 'pulverizacion') {
    _syncCultivo('pulv-cultivo');
    if (typeof window.pulvPrepararAutoLote === 'function') window.pulvPrepararAutoLote();
    setTimeout(function() { if (typeof pulvRefrescarMeteo === 'function') pulvRefrescarMeteo(); }, 200);
    setTimeout(function() {
      if (typeof pulvRenderHistorial === 'function') pulvRenderHistorial();
      if (typeof pulvRenderHRAC      === 'function') pulvRenderHRAC();
      if (typeof pulvCalcAgua        === 'function') pulvCalcAgua();
    }, 300);
  }
  if (mod === 'seguimiento' && typeof segInit === 'function') segInit();
  if (mod === 'cosecha' && typeof cosInit === 'function') cosInit();
  if (mod === 'rotacion') setTimeout(function() { if (typeof window.rotCargarLoteActivo === 'function') window.rotCargarLoteActivo(); }, 80);
  if (mod === 'siembra-variable'  && typeof svInit === 'function') svInit();
  if (mod === 'alerta-sanitaria'  && typeof asInit === 'function') {
    asInit();
    setTimeout(function() {
      if (typeof window.asPrepararAutoLote === 'function') window.asPrepararAutoLote();
      if (typeof window.asAnalizar === 'function') window.asAnalizar();
    }, 250);
  }
  if (mod === 'plagas') {
    _syncCultivo('plagas-cultivo');
    _syncFecha('plagas-siembra');
    // Mostrar panel estacional inmediatamente al entrar
    setTimeout(function() {
      if (typeof window.plagasPrepararAutoLote === 'function') window.plagasPrepararAutoLote();
      if (typeof window.amAnalizarPlagas === 'function') window.amAnalizarPlagas();
      else if (typeof plagasRenderEstacional === 'function') plagasRenderEstacional();
    }, 150);
  }
  if (mod === 'malezas') {
    if (typeof window.malezasRender === 'function') window.malezasRender();
    if (typeof window.amActualizarBadgesLote === 'function') window.amActualizarBadgesLote();
  }
  if (mod === 'bitacora') {
    if (typeof window.bitacoraRender === 'function') window.bitacoraRender();
    if (typeof window.amActualizarBadgesLote === 'function') window.amActualizarBadgesLote();
  }
  if (mod === 'huella-carbono') {
    if (typeof window.huellaCarbonoRender === 'function') window.huellaCarbonoRender();
  }
  if (mod === 'hist-campanas') {
    if (typeof window.histCampanasRender === 'function') window.histCampanasRender();
  }
  if (mod === 'arroz') {
    if (typeof window.arrozInit === 'function') window.arrozInit();
    if (typeof window.amActualizarBadgesLote === 'function') window.amActualizarBadgesLote();
  }
  if (mod === 'fen-plan' || mod === 'fen-seg') {
    var activarFenologia = function() {
    // Sincronizar coordenadas del lote
    var coord = document.getElementById('s-coord');
    if (coord && coord.value) {
      var parts = coord.value.split(',');
      if (parts.length === 2) {
        var lat = parseFloat(parts[0].trim());
        var lon = parseFloat(parts[1].trim());
        if (mod === 'fen-plan') {
          var fpLat = document.getElementById('fp-lat');
          var fpLon = document.getElementById('fp-lon');
          if (fpLat) fpLat.value = lat;
          if (fpLon) fpLon.value = lon;
        } else {
          var fsLat = document.getElementById('fs-lat');
          var fsLon = document.getElementById('fs-lon');
          if (fsLat) fsLat.value = lat;
          if (fsLon) fsLon.value = lon;
        }
      }
    }
    _syncCultivoNorm(mod === 'fen-plan' ? 'fp-cultivo' : 'fs-cultivo');
    _syncFecha(mod === 'fen-plan' ? 'fp-fecha' : 'fs-fecha');
    if (mod === 'fen-plan') {
      setTimeout(function() {
        if (typeof fpPrepararDetalleLote === 'function') fpPrepararDetalleLote();
        else if (typeof fpUsarLote === 'function') fpUsarLote();
        if (typeof fpCalcular === 'function') fpCalcular();
      }, 250);
    }
    if (mod === 'fen-seg') {
      window.AM_FEN_AUTO_DETALLE = false;
      setTimeout(function() {
        if (typeof fsPrepararDetalleLote === 'function') fsPrepararDetalleLote();
        else if (typeof fsUsarLote === 'function') fsUsarLote();
        if (typeof fsCalcular === 'function') fsCalcular();
      }, 250);
    }
    };
    // No disparar el cálculo hasta que el motor haya terminado de cargar.
    if (!window.Fenologia) amCargarModulo('fenologia.js', activarFenologia);
    else activarFenologia();
  }
}

// ── INIT ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  var hoy = new Date().toISOString().split('T')[0];
  ['s-fecha','bh-fecha','cv-fecha'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.value = hoy;
  });

  // Vincular inputs maestros con el Store
  var sc = document.getElementById('s-cultivo');
  var sf = document.getElementById('s-fecha');
  var scoord = document.getElementById('s-coord');
  
  // ── Propagación de cultivo a módulos con select propio ──
  // Cuando el usuario cambia s-cultivo directamente, sincronizar
  // los selects de módulos que tienen su propio control de cultivo.
  function _propagarCultivo(val) {
    // Cultivares
    var cv = document.getElementById('cv-cultivo');
    if (cv) cv.value = val;
    // Cosecha (lowercase, sin acentos)
    var cos = document.getElementById('cultivo');
    if (cos) cos.value = val.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    // Nutrición: sync select balance + re-render contexto lote
    if (typeof ncActualizar === 'function') {
      var nb = document.getElementById('nc-bn-cultivo');
      if (nb) {
        var map = {'Maíz':'Maiz','Maiz':'Maiz','Soja':'Soja','Trigo':'Trigo',
                   'Girasol':'Girasol','Sorgo':'Sorgo','Cebada':'Cebada','Colza':'Colza'};
        nb.value = map[val] || val;
      }
      ncActualizar();
    }
    // Actualizar ec-lbl-cult (Economía)
    if (typeof ecActualizarCultivo === 'function') ecActualizarCultivo();
  }

  if (typeof AM !== 'undefined' && AM.store) {
    // Escuchar DOM y actualizar Store
    if (sc) sc.addEventListener('change', function() {
      AM.store.update({ cultivo: this.value });
      _propagarCultivo(this.value);
    });
    if (sf) sf.addEventListener('change', function() { AM.store.update({ fecha: this.value }); });
    if (scoord) scoord.addEventListener('input', function() { AM.store.update({ coordenadas: this.value }); });

    // Escuchar Store y actualizar DOM (bidi)
    AM.store.subscribe('cultivo', function(val) {
      if(sc && sc.value !== val) sc.value = val;
      _propagarCultivo(val);
    });
    AM.store.subscribe('fecha', function(val) { if(sf && sf.value !== val) sf.value = val; });
    AM.store.subscribe('coordenadas', function(val) { if(scoord && scoord.value !== val) scoord.value = val; });
  }
  if (typeof amCargarSesion    === 'function') amCargarSesion();
  if (typeof amActualizarUI    === 'function') amActualizarUI();
  // ENSO se consulta una vez en background (datos compartidos por hidrico, siembra)
  setTimeout(function() {
    if (typeof consultarENSO === 'function' && !window._ensoCargado) {
      consultarENSO(); window._ensoCargado = true;
    }
  }, 1500);
  
  setTimeout(function() { amCargarModulo('hidrico.js'); amCargarModulo('cultivares.js'); }, 2000);
  setTimeout(function() {
    amCargarModulo('cultivares-extra.js');
    amCargarModulo('mapa.js', function() { amCargarModulo('mapa-ndvi.js'); });
    // Nota: pulverizacion.js (242 KB) se carga bajo demanda al abrir Pulverización para acelerar arranque móvil
  }, 5000);
  setTimeout(function() { amCargarModulo('fenologia.js'); }, 8000);
  var trafico = document.getElementById('s-trafico');
  if (trafico) {
    trafico.addEventListener('change', function() {
      var sg = window._sgDatos; if (!sg) return;
      var hum = parseFloat((document.getElementById('s-h1')||{}).value) || 22;
      var traf = parseInt(this.value) || 0;
      if (typeof calcularCompactacion === 'function') {
        var calc = calcularCompactacion(sg, hum, traf, window._diaRef);
        if (calc) {
          if (typeof setR === 'function') setR('s-compact', calc.mpaEstimado, 1);
          var cs = document.getElementById('compact-source');
          if (cs) cs.textContent = '← recalculado (tráfico actualizado)';
          if (typeof renderCompactacion === 'function') renderCompactacion(calc, sg);
        }
      }
    });
  }
  
  // Cierre universal de modales con tecla Escape
  if (!window._amEscBound) {
    window._amEscBound = true;
    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape') return;
      var modalAuth = document.getElementById('am-modal');
      if (modalAuth && !modalAuth.classList.contains('hidden') && typeof window.amCerrarModal === 'function') {
        window.amCerrarModal();
        return;
      }
      ['am-modal-feedback', 'am-cli-overlay', 'am-legal-overlay', 'pulv-hrac-modal'].forEach(function(id) {
        var el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) {
          el.classList.add('hidden');
          if (el.style && el.style.display === 'flex') el.style.display = 'none';
        }
      });
      ['dl-recuperacion-modal', 'am-ot-modal', 'am-ot-print-modal', 'am-cierre-modal'].forEach(function(id) {
        var el = document.getElementById(id);
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
      document.documentElement.classList.remove('modal-open');
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
    });
  }

  // Custom scroll horizontal
  var navInner = document.querySelector('.nav-inner');
  if(navInner) {
    navInner.addEventListener('wheel', function(e) {
      if(e.deltaY !== 0) { e.preventDefault(); navInner.scrollLeft += e.deltaY; }
    });
  }
});

// ── SUELO v2: USDA TEXTURA + SAXTON-RAWLS + TRIÁNGULO SVG + DIAGNÓSTICO ──
function sueloClasificarUSDA(sand, silt, clay) {
  var s = Number(sand), l = Number(silt), c = Number(clay);
  if (!isFinite(s) || !isFinite(c)) return null;
  if (!isFinite(l)) l = Math.max(0, 100 - s - c);
  var sum = s + l + c;
  if (sum <= 0) return null;
  s = (s / sum) * 100; l = (l / sum) * 100; c = (c / sum) * 100;
  if (s >= 85 && (l + 1.5 * c) < 15) return 'Arenoso';
  if (s >= 70 && s <= 90 && (l + 1.5 * c) >= 15 && (l + 2 * c) < 30) return 'Areno Franco';
  if ((c >= 7 && c < 20 && s > 52 && (l + 2 * c) >= 30) || (c < 7 && l < 50 && (l + 2 * c) >= 30)) return 'Franco Arenoso';
  if (c >= 7 && c < 27 && l >= 28 && l < 50 && s <= 52) return 'Franco';
  if ((l >= 50 && c >= 12 && c < 27) || (l >= 50 && l < 80 && c < 12)) return 'Franco Limoso';
  if (l >= 80 && c < 12) return 'Limoso';
  if (c >= 20 && c < 35 && l < 28 && s > 45) return 'Franco Arcillo Arenoso';
  if (c >= 27 && c < 40 && s > 20 && s <= 45) return 'Franco Arcilloso';
  if (c >= 27 && c < 40 && s <= 20) return 'Franco Arcillo Limoso';
  if (c >= 35 && s >= 45) return 'Arcillo Arenoso';
  if (c >= 40 && l >= 40) return 'Arcillo Limoso';
  if (c >= 40) return 'Arcilloso';
  return 'Franco';
}

function sueloEstimarHidrica(sandPct, clayPct, moPct) {
  var S = Math.max(0, Math.min(1, (Number(sandPct) || 40) / 100));
  var C = Math.max(0, Math.min(1, (Number(clayPct) || 20) / 100));
  var OM = Math.max(0.5, Math.min(8, Number(moPct) || 3.0));
  // Pedotransferencia Saxton & Rawls (2006)
  var t1500t = -0.024 * S + 0.487 * C + 0.006 * OM + 0.005 * (S * OM) - 0.013 * (C * OM) + 0.068 * (S * C) + 0.031;
  var pmp = Math.max(0.04, Math.min(0.35, t1500t + (0.14 * t1500t - 0.02)));
  var t33t = -0.251 * S + 0.195 * C + 0.011 * OM + 0.006 * (S * OM) - 0.027 * (C * OM) + 0.452 * (S * C) + 0.299;
  var cc = Math.max(pmp + 0.05, Math.min(0.55, t33t + (1.283 * t33t * t33t - 0.374 * t33t - 0.015)));
  var ccPct = +(cc * 100).toFixed(1);
  var pmpPct = +(pmp * 100).toFixed(1);
  var auMmM = Math.round((cc - pmp) * 1000);
  var drenaje = S > 0.55 ? 'Rápido' : C > 0.35 ? 'Lento' : 'Moderado';
  return { ccPct: ccPct, pmpPct: pmpPct, auMmM: auMmM, drenaje: drenaje };
}

function sueloUmbralCompactacionDA(sandPct, clayPct) {
  var s = Number(sandPct) || 0, c = Number(clayPct) || 0;
  if (s >= 65) return 1.60;
  if (s >= 50) return 1.52;
  if (c >= 35) return 1.35;
  return 1.44;
}

function sueloRenderTrianguloSVG(sand, silt, clay, usdaLbl) {
  // Vértices equilátero: Top=100% Arcilla (110,16), Bottom-Left=100% Arena (22,168), Bottom-Right=100% Limo (198,168)
  var sum = (sand + silt + clay) || 100;
  var s = sand / sum, l = silt / sum, c = clay / sum;
  var px = 22 * s + 198 * l + 110 * c;
  var py = 168 * s + 168 * l + 16 * c;
  return '<div style="margin-top:.75rem;padding:.65rem;border-radius:10px;background:rgba(8,20,13,.66);border:1px solid rgba(109,191,130,.2);display:flex;align-items:center;gap:.85rem;flex-wrap:wrap">'
    + '<svg viewBox="0 0 220 190" style="width:155px;height:134px;flex-shrink:0" aria-label="Triángulo textural USDA">'
    + '<polygon points="110,16 22,168 198,168" fill="rgba(109,191,130,.08)" stroke="rgba(109,191,130,.45)" stroke-width="1.4"/>'
    + '<line x1="66" y1="92" x2="154" y2="92" stroke="rgba(237,224,196,.16)" stroke-dasharray="3,3"/>'
    + '<line x1="88" y1="54" x2="132" y2="54" stroke="rgba(237,224,196,.12)" stroke-dasharray="3,3"/>'
    + '<line x1="44" y1="130" x2="176" y2="130" stroke="rgba(237,224,196,.16)" stroke-dasharray="3,3"/>'
    + '<line x1="110" y1="168" x2="154" y2="92" stroke="rgba(237,224,196,.14)" stroke-dasharray="3,3"/>'
    + '<line x1="110" y1="168" x2="66" y2="92" stroke="rgba(237,224,196,.14)" stroke-dasharray="3,3"/>'
    + '<text x="110" y="11" text-anchor="middle" fill="#E88F7A" font-size="9" font-weight="700">Arcilla 100%</text>'
    + '<text x="20" y="182" text-anchor="start" fill="#E8C56E" font-size="9" font-weight="700">Arena</text>'
    + '<text x="200" y="182" text-anchor="end" fill="#B5A48B" font-size="9" font-weight="700">Limo</text>'
    + '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="8" fill="rgba(109,191,130,.28)"/>'
    + '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4.2" fill="#7EE09B" stroke="#0D1E14" stroke-width="1.5"/>'
    + '</svg>'
    + '<div style="flex:1;min-width:140px">'
    + '<div style="font-size:.62rem;text-transform:uppercase;letter-spacing:.08em;color:#A8E6BB;font-weight:700">Clase Textural USDA</div>'
    + '<div style="font-size:1.08rem;font-weight:800;color:#F4EFE4;margin:.12rem 0 .25rem">' + (usdaLbl || '—') + '</div>'
    + '<div style="font-size:.71rem;color:rgba(237,224,196,.68);line-height:1.45">Arena ' + sand.toFixed(0) + '% · Limo ' + silt.toFixed(0) + '% · Arcilla ' + clay.toFixed(0) + '%</div>'
    + '</div></div>';
}

function renderSueloModulo(d) {
  d = d || window._sgDatos || {};
  var sd = window._sueloDatos || {};
  var hasAny = (d && Object.keys(d).length > 0) || Object.keys(sd).some(function(k) { return k !== 'esFallback' && sd[k] != null; });
  if (!hasAny) return;

  // Helpers prioridad Lab > Satélite / Estimado
  var pick = function(key, sgVal) {
    if (sd[key] && sd[key].valor != null) return { v: sd[key].valor, src: sd[key].fuente || 'soilgrids' };
    if (sgVal != null) return { v: sgVal, src: 'soilgrids' };
    return { v: null, src: null };
  };
  var srcTag = function(src) {
    if (!src) return '';
    if (src === 'laboratorio') return '<span class="suelo-src-tag lab">🔬 Lab</span>';
    if (src === 'soilgrids' || src === 'openlandmap' || src === 'idecor' || src === 'idecor+olm') return '<span class="suelo-src-tag sat">🛰️ Sat</span>';
    return '<span class="suelo-src-tag ref">📚 Ref</span>';
  };

  var phO   = pick('ph', d.ph);
  var socO  = pick('soc', d.soc);
  var moRaw = d.soc != null ? (d.soc * 1.724 / 10) : null;
  var moO   = pick('mo', moRaw);
  var nO    = pick('n', d.n);
  var daO   = pick('da', d.da);
  var cecO  = pick('cec', d.cec);
  var clayO = pick('clay', d.clay);
  var sandO = pick('sand', d.sand);
  var siltVal = d.silt != null ? d.silt : ((sandO.v != null && clayO.v != null) ? Math.max(0, 100 - sandO.v - clayO.v) : null);
  var siltO = pick('silt', siltVal);
  var pO    = pick('p', d.p);
  var kO    = pick('k', d.k);
  var znO   = pick('zn', d.zn);

  var moEff = moO.v != null ? (moO.src === 'laboratorio' ? moO.v : Math.min(moO.v, 4.5)) : null;
  var usdaClase = (sandO.v != null && clayO.v != null) ? sueloClasificarUSDA(sandO.v, siltO.v, clayO.v) : (d.textura || '—');
  var ordenTax = (d.textura && d.textura !== usdaClase) ? d.textura : '';

  // Física hídrica (prioriza lab CC/PMP si existe, sino Saxton & Rawls)
  var hid = sueloEstimarHidrica(sandO.v, clayO.v, moEff || 3.0);
  var hidFuente = 'Saxton & Rawls';
  if (sd.cc && sd.cc.valor != null && sd.pmp && sd.pmp.valor != null) {
    hid.ccPct = +Number(sd.cc.valor).toFixed(1);
    hid.pmpPct = +Number(sd.pmp.valor).toFixed(1);
    hid.auMmM = Math.round((hid.ccPct - hid.pmpPct) * 10);
    hidFuente = '🔬 Curva Lab';
  }

  // Umbral de compactación ajustado por textura
  var daUmbral = sueloUmbralCompactacionDA(sandO.v, clayO.v);
  var daOk = daO.v == null ? true : daO.v <= daUmbral;

  // Índice de Salud Edáfica (0-100)
  var salud = 65;
  if (phO.v != null) {
    if (phO.v >= 6.0 && phO.v <= 7.5) salud += 12;
    else if (phO.v >= 5.5 && phO.v < 6.0) salud += 2;
    else salud -= 12;
  }
  if (moEff != null) {
    if (moEff >= 3.2) salud += 12;
    else if (moEff >= 2.2) salud += 5;
    else salud -= 10;
  }
  if (daO.v != null) salud += daOk ? 6 : -10;
  if (cecO.v != null) salud += cecO.v >= 16 ? 5 : (cecO.v < 10 ? -6 : 1);
  if (pO.v != null) salud += pO.v >= 20 ? 5 : (pO.v < 12 ? -8 : 0);
  salud = Math.max(25, Math.min(98, Math.round(salud)));

  // Sincronizar spans legacy (#sg-*)
  var map = {
    'sg-ph': phO.v != null ? phO.v.toFixed(1) : null,
    'sg-soc': socO.v != null ? socO.v.toFixed(1) : null,
    'sg-n': nO.v != null ? nO.v.toFixed(2) : null,
    'sg-da': daO.v != null ? daO.v.toFixed(2) : null,
    'sg-cec': cecO.v != null ? cecO.v.toFixed(1) : null,
    'sg-mo': moEff != null ? moEff.toFixed(1) : null,
    'sg-textura': usdaClase || null,
  };
  Object.keys(map).forEach(function(id) {
    var el = document.getElementById(id);
    if (el && map[id]) el.textContent = map[id];
  });

  // Pill de fuente en cabecera superior
  var tieneLab = Object.keys(sd).some(function(k) { return sd[k] && sd[k].fuente === 'laboratorio'; });
  var fpEl = document.getElementById('suelo-fuente-pill');
  if (fpEl) fpEl.textContent = tieneLab ? '🔬 Lab + Satélite' : '🛰️ SoilGrids 2.0 + Ref.';

  var kpis = document.getElementById('suelo-kpis');
  var ph = document.getElementById('suelo-placeholder');
  if (kpis) kpis.classList.remove('hidden');
  if (ph) ph.classList.add('hidden');

  // ── 6 KPIs EJECUTIVOS ARRIBA ─────────────────────────────
  var kpiGrid = document.getElementById('suelo-kpi-grid');
  if (kpiGrid) {
    var phCls = phO.v == null ? '' : (phO.v >= 6.0 && phO.v <= 7.5 ? 'ok' : (phO.v < 5.5 || phO.v > 8.0 ? 'danger' : 'warn'));
    var phSub = phO.v == null ? 'sin dato' : (phO.v < 5.5 ? 'Muy ácido' : phO.v < 6.0 ? 'Mod. ácido' : phO.v <= 7.5 ? 'Óptimo (6.0–7.5)' : 'Alcalino');
    var salCls = salud >= 78 ? 'ok' : salud >= 60 ? 'warn' : 'danger';
    var moSub = moO.src === 'laboratorio' ? '🔬 Lab real (0–20 cm)' : (moO.v > 4.5 ? 'Calibrada 0–20 cm (sat. ' + moO.v.toFixed(1) + '%)' : 'Estimada satelital');
    var daSub = daO.v == null ? 'sin dato' : (daOk ? 'Sin compactación (≤' + daUmbral.toFixed(2) + ')' : '⚠️ Supera umbral ' + daUmbral.toFixed(2));
    var cardsKpi = [
      { cls: salCls, lbl: 'Salud Edáfica', val: salud + '/100', sub: salud >= 78 ? 'Perfil muy bueno' : salud >= 60 ? 'Potencial medio-alto' : 'Con limitantes' },
      { cls: 'ok', lbl: 'Textura USDA', val: usdaClase || '—', sub: ordenTax ? 'Orden: ' + ordenTax : 'Clasificación textural' },
      { cls: phCls, lbl: 'pH (H₂O)', val: phO.v != null ? phO.v.toFixed(1) : '—', sub: phSub },
      { cls: moEff != null && moEff >= 3.0 ? 'ok' : 'warn', lbl: 'MO (0–20 cm)', val: moEff != null ? moEff.toFixed(1) + '%' : '—', sub: moSub },
      { cls: hid.auMmM >= 130 ? 'ok' : 'warn', lbl: 'Agua Útil máx.', val: hid.auMmM + ' mm/m', sub: 'CC ' + hid.ccPct + '% · PMP ' + hid.pmpPct + '%' },
      { cls: daOk ? 'ok' : 'warn', lbl: 'Densidad Ap.', val: daO.v != null ? daO.v.toFixed(2) + ' g/cm³' : '—', sub: daSub }
    ];
    kpiGrid.innerHTML = cardsKpi.map(function(c) {
      return '<div class="suelo-kpi-card ' + c.cls + '">'
        + '<div class="suelo-kpi-lbl">' + c.lbl + '</div>'
        + '<div class="suelo-kpi-val">' + c.val + '</div>'
        + '<div class="suelo-kpi-sub">' + c.sub + '</div>'
        + '</div>';
    }).join('');
  }

  // ── GRANULOMETRÍA + TRIÁNGULO USDA SVG + FÍSICA HÍDRICA ──
  var texEl = document.getElementById('suelo-textura-contenido');
  if (texEl && (clayO.v != null || sandO.v != null || siltO.v != null)) {
    var clay = clayO.v != null ? Number(clayO.v) : 20;
    var sand = sandO.v != null ? Number(sandO.v) : 40;
    var silt = siltO.v != null ? Number(siltO.v) : Math.max(0, 100 - clay - sand);
    var bar = function(label, val, color) {
      var pct = Math.max(0, Math.min(100, val));
      return '<div class="suelo-bar-row"><div class="suelo-bar-head"><span class="suelo-bar-lbl">' + label + '</span><span class="suelo-bar-pct" style="color:' + color + '">' + pct.toFixed(0) + '%</span></div>'
        + '<div class="suelo-bar-track"><div style="width:' + pct + '%;height:100%;background:' + color + ';border-radius:999px;transition:width .4s ease"></div></div></div>';
    };
    var tHtml = '<div style="font-size:.72rem;color:rgba(237,224,196,.62);margin-bottom:.7rem">Fracción mineral fina (0–5 cm) · Pedotransferencia hídrica (' + hidFuente + ')</div>';
    tHtml += bar('🏖️ Arena', sand, '#E8C56E');
    tHtml += bar('🪨 Limo',  silt, '#B5A48B');
    tHtml += bar('🏺 Arcilla', clay, '#E88F7A');
    tHtml += sueloRenderTrianguloSVG(sand, silt, clay, usdaClase);
    tHtml += '<div class="suelo-hydro-grid">'
      + '<div class="suelo-hydro-box"><div class="suelo-kpi-lbl">Cap. Campo</div><div style="font-family:\'DM Mono\',monospace;font-size:.95rem;font-weight:800;color:#9ED0F8">' + hid.ccPct + '%</div></div>'
      + '<div class="suelo-hydro-box"><div class="suelo-kpi-lbl">PMP</div><div style="font-family:\'DM Mono\',monospace;font-size:.95rem;font-weight:800;color:#F5D27E">' + hid.pmpPct + '%</div></div>'
      + '<div class="suelo-hydro-box"><div class="suelo-kpi-lbl">Drenaje</div><div style="font-size:.88rem;font-weight:800;color:#8EE8A8">' + hid.drenaje + '</div></div>'
      + '</div>';
    texEl.innerHTML = tHtml;
  }

  // ── PROPIEDADES DEL SUELO — TABLA UNIFICADA DARK EXECUTIVE ──
  var tblEl = document.getElementById('suelo-tabla');
  if (tblEl) {
    var rows = [
      ['⚗️ pH (H₂O)' + srcTag(phO.src), phO.v != null ? phO.v.toFixed(1) : '—', 'Acidez/alcalinidad · óptimo 6.0–7.5'],
      ['🌿 Materia orgánica' + srcTag(moO.src), moEff != null ? (moEff.toFixed(1) + '%' + (moO.src !== 'laboratorio' && moO.v > 4.5 ? ' (cal.)' : '')) : '—', moO.src === 'laboratorio' ? 'Dato real laboratorio 0–20 cm' : 'Calibrada 0–20 cm (satélite 0–5 cm: ' + (moO.v != null ? moO.v.toFixed(1) + '%' : '—') + ')'],
      ['🌱 C orgánico' + srcTag(socO.src), socO.v != null ? socO.v.toFixed(1) + ' g/kg' : '—', 'Base de la fertilidad biológica y estructura'],
      ['🔬 Nitrógeno total' + srcTag(nO.src), nO.v != null ? (nO.v.toFixed(2) + ' g/kg (' + (nO.v / 10).toFixed(2) + '%)') : '—', 'Mineralizable est.: ~' + (moEff != null ? Math.round(moEff * 20) : '—') + ' kg N/ha/año'],
      ['⚖️ Densidad aparente' + srcTag(daO.src), daO.v != null ? daO.v.toFixed(2) + ' g/cm³' : '—', 'Umbral crítico para ' + (usdaClase || 'suelo') + ': ≤' + daUmbral.toFixed(2) + ' g/cm³'],
      ['🧲 CEC' + srcTag(cecO.src), cecO.v != null ? cecO.v.toFixed(1) + ' cmol/kg' : '—', cecO.v != null && cecO.v >= 18 ? 'Alta capacidad de retener cationes' : 'Capacidad de intercambio catiónico'],
      ['🗺️ Textura USDA', usdaClase || '—', ordenTax ? 'Orden taxonómico regional: ' + ordenTax : 'Clasificación según Arena/Limo/Arcilla'],
    ];
    if (pO.v != null) rows.push(['⚗️ P disp. (Bray I)' + srcTag(pO.src), pO.v.toFixed(1) + ' ppm', pO.v < 15 ? '⚠️ Por debajo del umbral crítico (15–20 ppm)' : pO.v < 20 ? 'Nivel medio · responde a arrancador' : 'Nivel adecuado']);
    if (kO.v != null) rows.push(['🧲 K intercambiable' + srcTag(kO.src), kO.v.toFixed(0) + ' ppm', kO.v < 150 ? '⚠️ Nivel bajo · monitorear reposición' : 'Nivel adecuado (umbral >150 ppm)']);
    if (znO.v != null) rows.push(['⚡ Zn disp. (DTPA)' + srcTag(znO.src), znO.v.toFixed(2) + ' ppm', znO.v <= 1.2 ? '⚠️ En umbral crítico (≤1.2 ppm) para Maíz' : 'Nivel adecuado']);

    var tblHtml = '<div style="overflow-x:auto"><table class="suelo-tbl"><thead><tr><th style="text-align:left">Propiedad</th><th style="text-align:right">Valor</th><th style="text-align:left">Interpretación</th></tr></thead><tbody>';
    rows.forEach(function(r) {
      tblHtml += '<tr><td style="font-weight:700">' + r[0] + '</td><td class="suelo-tbl-val">' + r[1] + '</td><td class="suelo-tbl-interp">' + r[2] + '</td></tr>';
    });
    tblHtml += '</tbody></table></div>';
    tblEl.innerHTML = tblHtml;
  }

  // ── DIAGNÓSTICO AGRONÓMICO ACCIONABLE (SIN CONTRADICCIONES) ──
  var alertas = [];
  if (phO.v != null) {
    if (phO.v < 5.5) {
      var calFuerte = Math.round(((6.3 - phO.v) * (cecO.v || 18) * 140) / 100) * 100;
      alertas.push('<div class="alert danger"><span class="ai">⚗️</span><div class="ac"><strong>pH muy ácido (' + phO.v.toFixed(1) + ')</strong> — Limita disponibilidad de P, Ca, Mg y nodulación en leguminosas. Dosis orientativa de encalado: <strong>~' + calFuerte.toLocaleString('es-AR') + ' kg/ha de CaCO₃</strong> para llevar a pH 6,3 (confirmar con pH/acidez intercambiable de laboratorio).</div></div>');
    } else if (phO.v < 6.0) {
      var calMod = Math.round(((6.3 - phO.v) * (cecO.v || 18) * 115) / 100) * 100;
      alertas.push('<div class="alert warn"><span class="ai">⚗️</span><div class="ac"><strong>pH moderadamente ácido (' + phO.v.toFixed(1) + ')</strong> — Por debajo del rango óptimo (6,0–7,5). Puede reducir eficiencia de Fósforo y fijación biológica en Soja/Alfalfa. Encalado orientativo: <strong>~' + calMod.toLocaleString('es-AR') + ' kg/ha de CaCO₃</strong> si el laboratorio confirma pH &lt; 5,8.</div></div>');
    } else if (phO.v <= 7.5) {
      alertas.push('<div class="alert ok"><span class="ai">⚗️</span><div class="ac"><strong>pH óptimo (' + phO.v.toFixed(1) + ')</strong> — Dentro del rango ideal (6,0–7,5) para disponibilidad de macronutrientes y actividad microbiana.</div></div>');
    } else {
      alertas.push('<div class="alert warn"><span class="ai">⚗️</span><div class="ac"><strong>pH alcalino (' + phO.v.toFixed(1) + ')</strong> — Vigilar fijación de P y micronutrientes (Zn, Fe, Mn).</div></div>');
    }
  }

  if (moEff != null) {
    if (moEff < 2.2) {
      alertas.push('<div class="alert danger"><span class="ai">🌱</span><div class="ac"><strong>MO baja (' + moEff.toFixed(1) + '%)</strong> — Priorizar gramíneas en la rotación, cultivos de cobertura y siembra directa continua.</div></div>');
    } else if (moEff < 3.2) {
      alertas.push('<div class="alert warn"><span class="ai">🌱</span><div class="ac"><strong>MO media (' + moEff.toFixed(1) + '%)</strong> — Mantener aporte de rastrojos para sostener la fertilidad física y biológica.</div></div>');
    } else if (moO.src !== 'laboratorio' && moO.v > 4.5) {
      alertas.push('<div class="alert info"><span class="ai">🌱</span><div class="ac"><strong>MO satelital alta (' + moO.v.toFixed(1) + '% en 0–5 cm → calibrada ' + moEff.toFixed(1) + '% en 0–20 cm)</strong> — Buena reserva orgánica estimada; se calibra al horizonte arable para no subestimar la necesidad de N en Nutrición.</div></div>');
    } else {
      alertas.push('<div class="alert ok"><span class="ai">🌱</span><div class="ac"><strong>MO alta (' + moEff.toFixed(1) + '%)</strong> — Excelente estructura y reserva biológica.</div></div>');
    }
  }

  if (daO.v != null && !daOk) {
    alertas.push('<div class="alert warn"><span class="ai">⚖️</span><div class="ac"><strong>Riesgo de compactación (DA ' + daO.v.toFixed(2) + ' g/cm³ &gt; ' + daUmbral.toFixed(2) + ')</strong> — Supera el umbral crítico para textura ' + (usdaClase || '') + '. Evaluar pie de arado/huellas y priorizar raíces pivotantes o descompactación localizada.</div></div>');
  }

  if (sandO.v != null && sandO.v > 55) {
    alertas.push('<div class="alert info"><span class="ai">🏖️</span><div class="ac"><strong>Suelo de textura arenosa (' + Math.round(sandO.v) + '% arena · ' + usdaClase + ')</strong> — Drenaje rápido y menor capacidad de retención de agua (' + hid.auMmM + ' mm/m). Conviene fraccionar el Nitrógeno (evitar lavado) y cuidar fechas de siembra frente a veranicos.</div></div>');
  } else if (clayO.v != null && clayO.v > 35) {
    alertas.push('<div class="alert info"><span class="ai">🏺</span><div class="ac"><strong>Suelo con alta arcilla (' + Math.round(clayO.v) + '% · ' + usdaClase + ')</strong> — Alta retención hídrica pero drenaje lento; evitar tránsito con piso húmedo para prevenir compactación y encharcamiento en años Niño.</div></div>');
  }

  if ((pO.v != null && pO.v < 18) || (znO.v != null && znO.v <= 1.2)) {
    var detNut = [];
    if (pO.v != null && pO.v < 18) detNut.push('P = ' + pO.v.toFixed(1) + ' ppm');
    if (znO.v != null && znO.v <= 1.2) detNut.push('Zn = ' + znO.v.toFixed(2) + ' ppm (umbral crítico Maíz)');
    alertas.push('<div class="alert warn"><span class="ai">🌿</span><div class="ac"><strong>Oportunidad nutricional detectada (' + detNut.join(' · ') + ')</strong> — Estos valores ya están cargados en tu plan de fertilización. <button type="button" class="nc-res-btn" style="padding:.22rem .6rem;font-size:.72rem;margin-left:.4rem" onclick="if(typeof switchMod===\'function\')switchMod(\'nutricion\')">Abrir Nutrición →</button></div></div>');
  }

  var alertasEl = document.getElementById('suelo-alertas');
  if (alertasEl) alertasEl.innerHTML = alertas.join('');
}

  window.sueloClasificarUSDA = sueloClasificarUSDA;
  window.sueloEstimarHidrica = sueloEstimarHidrica;
  window.AM_TAB_ORDER = AM_TAB_ORDER;
  window.AM_IDX_MAP = AM_IDX_MAP;
  window.AM_MODULOS_CARGADOS = AM_MODULOS_CARGADOS;
  window.amCargarModulo = amCargarModulo;
  window.switchMod = switchMod;
  window._activarModulo = _activarModulo;
  window.renderSueloModulo = renderSueloModulo;

})();
