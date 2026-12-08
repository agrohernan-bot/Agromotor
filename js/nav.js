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
    'donde-comprar': ['mapa.js'],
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
  }
  if (mod === 'maquinaria') {
    if (typeof loadMaq === 'function' && !window._fertMaqCargado) {
      loadMaq(); window._fertMaqCargado = true;
    }
  }
  if (mod === 'decision') {
    _syncCultivo('dec-cultivo');
    _syncFecha('dec-fecha');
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
      var cultBh = (document.getElementById('s-cultivo') || {}).value || '';
      var et0Bh = parseFloat((document.getElementById('s-et0') || {}).value);
      var perfilBh = typeof window.amSoilWaterProfile === 'function'
        ? window.amSoilWaterProfile([
            {theta:t1,depthCm:6,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sgBh,3,9):sgBh},
            {theta:t2,depthCm:18,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sgBh,9,27):sgBh},
            {theta:t3,depthCm:54,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sgBh,27,81):sgBh}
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
    // Auto-cargar ENSO si no fue consultado aún o si los datos tienen más de 1 hora
    if (typeof consultarENSO === 'function') {
      var ensoTs = (typeof ENSO_DATA !== 'undefined') ? ENSO_DATA.ts : null;
      var ensoVencido = !ensoTs || (Date.now() - ensoTs.getTime() > 3600000);
      if (ensoVencido) consultarENSO();
    }
    if (typeof window.amFuentesHealthCheck === 'function') {
      window.amFuentesHealthCheck(false);
    }
    // Gráfico diario automático
    setTimeout(function() { if (typeof window.ghDiarioRender === 'function') window.ghDiarioRender(); }, 500);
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
  if (mod === 'donde-comprar') setTimeout(function() { if (typeof mapaFiltrar === 'function') mapaFiltrar(); }, 100);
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

// ── RENDER SUELO ──────────────────────────────────────────
function renderSueloModulo(d) {
  if (!d || Object.keys(d).length === 0) return;
  var mo = d.soc != null ? d.soc * 1.724 / 10 : null;
  var map = {
    'sg-ph':      d.ph   != null ? d.ph.toFixed(1)   : null,
    'sg-soc':     d.soc  != null ? d.soc.toFixed(1)  : null,
    'sg-n':       d.n    != null ? d.n.toFixed(2)     : null,
    'sg-da':      d.da   != null ? d.da.toFixed(2)   : null,
    'sg-cec':     d.cec  != null ? d.cec.toFixed(1)  : null,
    'sg-mo':      mo     != null ? mo.toFixed(1)      : null,
    'sg-textura': d.textura || null,
  };
  Object.keys(map).forEach(function(id) {
    var el = document.getElementById(id);
    if (el && map[id]) el.textContent = map[id];
  });
  var kpis = document.getElementById('suelo-kpis');
  var ph = document.getElementById('suelo-placeholder');
  if (kpis) kpis.classList.remove('hidden');
  if (ph) ph.classList.add('hidden');
  var alertas = [];
  if (d.ph != null && d.ph < 5.5)
    alertas.push('<div class="alert danger"><span class="ai">⚗️</span><div class="ac"><strong>pH muy ácido (' + d.ph.toFixed(1) + ')</strong> — Aplicar cal agrícola para elevar a pH 6.2.</div></div>');
  else if (d.ph != null && d.ph <= 7.5)
    alertas.push('<div class="alert ok"><span class="ai">⚗️</span><div class="ac"><strong>pH óptimo (' + d.ph.toFixed(1) + ')</strong> — Rango ideal para cultivos pampeanos.</div></div>');
  else if (d.ph != null)
    alertas.push('<div class="alert warn"><span class="ai">⚗️</span><div class="ac"><strong>pH alcalino (' + d.ph.toFixed(1) + ')</strong> — Monitorear P, Fe y Zn.</div></div>');
  if (mo != null && mo < 2.0)
    alertas.push('<div class="alert danger"><span class="ai">🌱</span><div class="ac"><strong>MO baja (' + mo.toFixed(1) + '%)</strong> — Priorizar cobertura y SD.</div></div>');
  else if (mo != null && mo < 3.5)
    alertas.push('<div class="alert warn"><span class="ai">🌱</span><div class="ac"><strong>MO media (' + mo.toFixed(1) + '%)</strong> — Mantener manejo de rastrojos.</div></div>');
  else if (mo != null)
    alertas.push('<div class="alert ok"><span class="ai">🌱</span><div class="ac"><strong>MO alta (' + mo.toFixed(1) + '%)</strong> — Buena estructura y reservas.</div></div>');
  if (d.da != null && d.da > 1.45)
    alertas.push('<div class="alert warn"><span class="ai">⚖️</span><div class="ac"><strong>DA alta (' + d.da.toFixed(2) + ' g/cm³)</strong> — Verificar compactación con penetrómetro.</div></div>');
  if (d.cec != null && d.cec < 10)
    alertas.push('<div class="alert info"><span class="ai">🧲</span><div class="ac"><strong>CEC baja (' + d.cec.toFixed(1) + ' cmol/kg)</strong> — Fraccionar aplicaciones de K y Ca.</div></div>');
  var alertasEl = document.getElementById('suelo-alertas');
  if (alertasEl) alertasEl.innerHTML = alertas.join('');

  // ── COMPOSICIÓN GRANULOMÉTRICA Y TEXTURA ─────────────────
  var texEl = document.getElementById('suelo-textura-contenido');
  if (texEl && (d.clay != null || d.sand != null || d.silt != null)) {
    var clay = d.clay != null ? d.clay : (100 - (d.sand||0) - (d.silt||0));
    var sand = d.sand != null ? d.sand : 0;
    var silt = d.silt != null ? d.silt : Math.max(0, 100 - clay - sand);
    var bar = function(label, val, color) {
      var pct = Math.max(0, Math.min(100, val));
      return '<div style="margin-bottom:.55rem"><div style="display:flex;justify-content:space-between;font-size:.78rem;margin-bottom:.2rem"><span style="font-weight:600;color:#3D2210">' + label + '</span><span style="font-family:\'DM Mono\',monospace;font-weight:700;color:' + color + '">' + pct.toFixed(0) + '%</span></div><div style="background:#f1ebe0;height:10px;border-radius:5px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:' + color + ';transition:width .4s ease"></div></div></div>';
    };
    var html = '<div style="font-size:.74rem;color:#5a4a32;margin-bottom:.7rem">Análisis textural en los primeros 0–5 cm</div>';
    html += bar('🏖️ Arena', sand, '#C8A255');
    html += bar('🪨 Limo',  silt, '#8b6f47');
    html += bar('🏺 Arcilla', clay, '#a3543b');
    html += '<div style="margin-top:.9rem;padding:.6rem .85rem;background:#fbf6e9;border:1px solid rgba(200,162,85,.3);border-radius:8px;font-size:.78rem;color:#3D2210"><strong>Textura USDA:</strong> ' + (d.textura || '—') + (d.fuente ? '<div style="font-size:.7rem;color:#6b5b45;margin-top:.25rem">' + d.fuente + '</div>' : '') + '</div>';
    texEl.innerHTML = html;
  }

  // ── PROPIEDADES DEL SUELO — TABLA ─────────────────────────
  var tblEl = document.getElementById('suelo-tabla');
  if (tblEl) {
    // P, K, Zn: prioridad lab > estimado externo (OLM/IDECOR/DB)
    var sd = window._sueloDatos || {};
    var pkzId = d.fuente_pkz_id || '';
    var pkzBadge = pkzId === 'openlandmap' ? ' 🌍' : pkzId.includes('idecor') ? ' 📍' : pkzId === 'db-prov' ? ' 📍' : pkzId === 'db' ? ' 📚' : ' ~';
    var _pRow = (function() {
      if (sd.p && sd.p.fuente === 'laboratorio') return ['⚗️ P disp. 🔬', sd.p.valor.toFixed(1) + ' ppm', 'Fósforo disponible · lab · Bray I'];
      if (d.p != null) return ['⚗️ P disp.' + pkzBadge, d.p.toFixed(1) + ' ppm', 'Fósforo disponible · estimado'];
      return null;
    })();
    var _kRow = (function() {
      if (sd.k && sd.k.fuente === 'laboratorio') return ['🧲 K int. 🔬', sd.k.valor.toFixed(0) + ' ppm', 'Potasio intercambiable · lab'];
      if (d.k != null) return ['🧲 K int.' + pkzBadge, d.k.toFixed(0) + ' ppm', 'Potasio intercambiable · estimado'];
      return null;
    })();
    var _znRow = (function() {
      if (sd.zn && sd.zn.fuente === 'laboratorio') return ['💎 Zn disp. 🔬', sd.zn.valor.toFixed(2) + ' ppm', 'Zinc disponible · lab'];
      if (d.zn != null) return ['💎 Zn disp.' + pkzBadge, d.zn.toFixed(2) + ' ppm', 'Zinc disponible · estimado'];
      return null;
    })();
    var rows = [
      ['⚗️ pH (H₂O)',          d.ph != null ? d.ph.toFixed(1) : '—',           'Acidez/alcalinidad del suelo · óptimo 6.0–7.5'],
      ['🌱 C orgánico',         d.soc != null ? d.soc.toFixed(1) + ' g/kg' : '—', 'Carbono orgánico — base de la fertilidad biológica'],
      ['🌿 Materia orgánica',   mo != null ? mo.toFixed(1) + ' %' : '—',           'MO = SOC × 1.724 — reservas y agregación'],
      ['🔬 Nitrógeno total',    d.n != null ? d.n.toFixed(2) + ' g/kg' : '—',     'N total del suelo — mineralización potencial'],
      ['⚖️ Densidad aparente',  d.da != null ? d.da.toFixed(2) + ' g/cm³' : '—',  'Compactación · normal 1.0–1.4 g/cm³'],
      ['🧲 CEC',                d.cec != null ? d.cec.toFixed(1) + ' cmol/kg' : '—', 'Capacidad de intercambio catiónico'],
      ['🏺 Arcilla',            d.clay != null ? parseFloat(d.clay).toFixed(1) + ' %' : '—', 'Fracción fina · retención de agua y cationes'],
      ['🏖️ Arena',              d.sand != null ? parseFloat(d.sand).toFixed(1) + ' %' : '—', 'Fracción gruesa · drenaje'],
      ['🪨 Limo',               d.silt != null ? parseFloat(d.silt).toFixed(1) + ' %' : '—', 'Fracción media · agua disponible'],
      ['🗺️ Tipo de suelo',      d.textura || '—',                                 'Clasificación textural'],
    ];
    if (_pRow)  rows.push(_pRow);
    if (_kRow)  rows.push(_kRow);
    if (_znRow) rows.push(_znRow);
    var html = '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.82rem">';
    html += '<thead><tr style="background:#f3ede0"><th style="text-align:left;padding:.55rem .8rem;font-size:.66rem;text-transform:uppercase;letter-spacing:.06em;color:#5a4a32">Propiedad</th><th style="text-align:right;padding:.55rem .8rem;font-size:.66rem;text-transform:uppercase;letter-spacing:.06em;color:#5a4a32">Valor</th><th style="text-align:left;padding:.55rem .8rem;font-size:.66rem;text-transform:uppercase;letter-spacing:.06em;color:#5a4a32">Interpretación</th></tr></thead><tbody>';
    rows.forEach(function(r, i) {
      var bg = i % 2 === 0 ? '#fbf8f1' : '#ffffff';
      html += '<tr style="background:' + bg + ';border-bottom:1px solid rgba(74,46,26,.06)"><td style="padding:.55rem .8rem;font-weight:600;color:#3D2210">' + r[0] + '</td><td style="padding:.55rem .8rem;text-align:right;font-family:\'DM Mono\',monospace;font-weight:700;color:#1b3d28">' + r[1] + '</td><td style="padding:.55rem .8rem;font-size:.73rem;color:#5a4a32">' + r[2] + '</td></tr>';
    });
    html += '</tbody></table></div>';
    if (d.fuente) {
      html += '<div style="margin-top:.7rem;font-size:.7rem;color:#6b5b45;padding:.5rem .8rem;background:#fbf8f1;border:1px solid rgba(74,46,26,.12);border-radius:6px">' + (d.esFallback ? '⚠️ ' : '✅ ') + d.fuente + '</div>';
    }
    tblEl.innerHTML = html;
  }
}

  // Exposición a global
  window.AM_TAB_ORDER = AM_TAB_ORDER;
  window.AM_IDX_MAP = AM_IDX_MAP;
  window.AM_MODULOS_CARGADOS = AM_MODULOS_CARGADOS;
  window.amCargarModulo = amCargarModulo;
  window.switchMod = switchMod;
  window._activarModulo = _activarModulo;
  window.renderSueloModulo = renderSueloModulo;

})();
