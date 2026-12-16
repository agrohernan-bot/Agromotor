// ════════════════════════════════════════════════════════
// AGROMOTOR — onboarding.js  v2.0
// Tour guiado Dark Executive · 5 pasos · skippable
// Se dispara la primera vez que un profesional logueado entra a la app
// ════════════════════════════════════════════════════════

(function() {
  'use strict';

  var STORAGE_KEY = 'am_onboarding_completed';

  var STEPS = [
    {
      icon: '🌾',
      title: 'Bienvenido a AgroMotor v2',
      body: function(nombre) {
        return 'Hola' + (nombre ? ' Ing. ' + nombre : '') + ', te muestro en 30 segundos cómo aprovechar el motor agronómico completo. Podés saltar el tour cuando quieras.';
      },
      chips: ['🛰️ Satélite + Clima vivos', '📋 20+ módulos integrados', '📲 OTs y PDF en 1 clic'],
      target: null,
      placement: 'center',
    },
    {
      icon: '📍',
      title: '1 · Cargá tus lotes y cartera de clientes',
      body: function() {
        return 'Creá lotes dibujando el polígono, por GPS o importando KML/GeoJSON. Desde "Clientes" agrupás lotes por productor para ver hectáreas, semáforo del Radar y Margen Total en USD.';
      },
      chips: ['🗺️ Dibujo / GPS / KML', '👥 Cartera por productor', '🚦 Radar de Flota'],
      target: '#mod-lotes',
      placement: 'center',
    },
    {
      icon: '🛰️',
      title: '2 · Planificación y Monitoreo sincronizados',
      body: function() {
        return 'Cada lote hereda automáticamente Sentinel-2 (NDVI/NDMI/NDRE + focos GPS), agua en el perfil ECMWF, ENSO NOAA, suelo USDA/Laboratorio, Balance Hídrico, Margen Real y Huella de Carbono.';
      },
      chips: ['📡 Sentinel-2 multiespectral', '💧 Balance Hídrico + ENSO', '💰 Margen Real + CO₂'],
      target: null,
      placement: 'center',
    },
    {
      icon: '🤖',
      title: '3 · Asistente IA con Visión + Órdenes BPA',
      body: function() {
        return 'Consultá al Asistente IA por texto, voz o foto de campo con la memoria completa del lote y convertí respuestas en Bitácora u Órdenes de Trabajo con link sin login (campo.html) para el contratista.';
      },
      chips: ['📷 Diagnóstico por foto', '🧠 Memoria viva del lote', '📋 OT WhatsApp sin login'],
      target: '#btn-ia-header',
      placement: 'bottom',
    },
    {
      icon: '📄',
      title: '4 · PDF Integral firmado y Modo Sin Señal',
      body: function() {
        return 'Generá el Informe Integral PDF v2 con tu matrícula CPIA/CIER o mandá el Parte Semanal por WhatsApp. Si te quedás sin señal en el campo, AgroMotor encola tus registros y sincroniza solo al volver.';
      },
      chips: ['✍️ Firma CPIA/CIER', '📲 Parte Semanal WA', '📡 Funciona sin señal'],
      target: '#btn-pdf',
      placement: 'bottom',
    },
  ];

  var currentStep = 0;
  var overlay, tooltip;

  function isCompleted() {
    try { return !!localStorage.getItem(STORAGE_KEY); } catch(e) { return false; }
  }
  function markCompleted() {
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch(e) {}
  }

  function buildOverlay() {
    cleanup();
    overlay = document.createElement('div');
    overlay.id = 'am-onboarding-overlay';
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:10050',
      'background:rgba(7,16,10,.76)',
      'backdrop-filter:blur(5px)',
      'pointer-events:auto'
    ].join(';');
    overlay.addEventListener('click', function(e) { if (e.target === overlay) skipTour(); });

    tooltip = document.createElement('div');
    tooltip.id = 'am-onboarding-tooltip';
    tooltip.style.cssText = [
      'position:fixed', 'z-index:10051',
      'background:linear-gradient(155deg,#122619,#0B1810)',
      'border:1px solid rgba(232,184,75,.46)',
      'border-radius:16px',
      'box-shadow:0 22px 60px rgba(0,0,0,.58),0 0 0 1px rgba(109,191,130,.12) inset',
      'padding:1.45rem 1.55rem',
      'width:min(430px,calc(100vw - 28px))',
      'font-family:"DM Sans",sans-serif',
      'color:#F5F0E6',
      'transition:top .22s ease,left .22s ease'
    ].join(';');
    document.body.appendChild(overlay);
    document.body.appendChild(tooltip);
  }

  function renderStep() {
    var step = STEPS[currentStep];
    if (!step) { finishTour(); return; }

    var sess = window.AM_SESION;
    var nombre = sess && sess.nombre ? String(sess.nombre).split(' ')[0] : null;
    var bodyText = typeof step.body === 'function' ? step.body(nombre) : step.body;

    var dots = STEPS.map(function(_, idx) {
      var act = idx === currentStep;
      return '<span style="display:inline-block;width:' + (act ? '18px' : '6px') + ';height:6px;border-radius:99px;background:' + (act ? '#E8B84B' : 'rgba(237,224,196,.25)') + ';transition:all .2s"></span>';
    }).join('');

    var btnPrev = currentStep > 0
      ? '<button type="button" onclick="amOnbPrev()" style="background:rgba(255,255,255,.06);border:1px solid rgba(237,224,196,.24);color:#EDE0C4;padding:.48rem .95rem;border-radius:9px;font-size:.8rem;font-weight:600;cursor:pointer;font-family:inherit">← Atrás</button>'
      : '<button type="button" onclick="amOnbSkip()" style="background:transparent;border:none;color:rgba(237,224,196,.55);padding:.48rem .5rem;font-size:.78rem;cursor:pointer;font-family:inherit;text-decoration:underline">Saltar tour</button>';

    var isLast = currentStep === STEPS.length - 1;
    var lotesReales = (window.AM_LOTES || []).filter(function(l) {
      return l && l.id !== 'default' && String(l.nombre || '').toLowerCase() !== 'lote principal';
    });
    var chipsHtml = Array.isArray(step.chips) && step.chips.length
      ? '<div style="display:flex;flex-wrap:wrap;gap:.38rem;margin-bottom:1.05rem">' +
          step.chips.map(function(c) {
            return '<span style="display:inline-flex;align-items:center;padding:.24rem .62rem;border-radius:999px;background:rgba(109,191,130,.12);border:1px solid rgba(109,191,130,.32);color:#C9F2D4;font-size:.71rem;font-weight:600">' + c + '</span>';
          }).join('') +
        '</div>'
      : '';

    var nextLabel = isLast ? '🚀 Empezar' : 'Siguiente →';
    var btnNuevoLote = (isLast && lotesReales.length === 0)
      ? '<button type="button" onclick="amOnbCrearPrimerLote()" style="background:rgba(232,184,75,.18);color:#F7D888;border:1px solid rgba(232,184,75,.48);padding:.52rem .92rem;border-radius:9px;font-size:.78rem;font-weight:700;cursor:pointer;font-family:inherit">➕ Cargar mi primer lote</button>'
      : '';
    var btnNext = '<button type="button" onclick="amOnbNext()" style="background:linear-gradient(135deg,#2A7A4A,#3F9B62);color:#fff;border:1px solid rgba(116,214,152,.45);padding:.52rem 1.2rem;border-radius:9px;font-size:.82rem;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:0 4px 14px rgba(42,122,74,.38)">' + nextLabel + '</button>';

    tooltip.innerHTML =
      '<div style="display:flex;align-items:center;gap:.55rem;margin-bottom:.65rem">' +
        '<div style="font-size:1.5rem">' + step.icon + '</div>' +
        '<div style="display:flex;gap:4px;align-items:center;margin-left:auto">' + dots + '</div>' +
      '</div>' +
      '<div style="font-family:\'DM Serif Display\',serif;font-size:1.28rem;color:#F7D888;line-height:1.22;margin-bottom:.55rem">' + step.title + '</div>' +
      '<div style="font-size:.86rem;line-height:1.58;color:rgba(245,240,230,.88);margin-bottom:.85rem">' + bodyText + '</div>' +
      chipsHtml +
      '<div style="display:flex;justify-content:space-between;gap:.45rem;align-items:center;flex-wrap:wrap">' + btnPrev + '<div style="display:flex;gap:.45rem;align-items:center">' + btnNuevoLote + btnNext + '</div></div>';

    positionTooltip(step);
    highlightTarget(step.target);
  }

  function positionTooltip(step) {
    var placement = step.placement || 'center';
    var el = step.target ? document.querySelector(step.target) : null;
    var rect = el ? el.getBoundingClientRect() : null;
    var visibleRect = rect && rect.width > 0 && rect.height > 0 ? rect : null;
    var ttRect = tooltip.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;

    if (placement === 'center' || !visibleRect) {
      tooltip.style.top = Math.max(40, (vh - ttRect.height) / 2) + 'px';
      tooltip.style.left = Math.max(14, (vw - ttRect.width) / 2) + 'px';
      return;
    }

    var gap = 14;
    var top = Math.min(visibleRect.bottom + gap, vh - ttRect.height - 16);
    var left = Math.max(14, Math.min(visibleRect.left + visibleRect.width / 2 - ttRect.width / 2, vw - ttRect.width - 14));
    if (placement === 'top') top = Math.max(16, visibleRect.top - ttRect.height - gap);
    tooltip.style.top = top + 'px';
    tooltip.style.left = left + 'px';
  }

  function highlightTarget(selector) {
    var prev = document.querySelector('.am-onb-highlight');
    if (prev) {
      prev.classList.remove('am-onb-highlight');
      prev.style.position = '';
      prev.style.zIndex = '';
      prev.style.boxShadow = '';
      prev.style.borderRadius = '';
    }
    if (!selector || selector === '#mod-lotes') return;
    var el = document.querySelector(selector);
    if (!el) return;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    el.classList.add('am-onb-highlight');
    var origPos = window.getComputedStyle(el).position;
    if (origPos === 'static') el.style.position = 'relative';
    el.style.zIndex = '10052';
    el.style.boxShadow = '0 0 0 3px rgba(232,184,75,.85)';
    el.style.borderRadius = '10px';
  }

  function startTour() {
    if (isCompleted()) return;
    currentStep = 0;
    buildOverlay();
    setTimeout(renderStep, 60);
  }
  function nextStep() {
    currentStep++;
    if (currentStep >= STEPS.length) finishTour();
    else renderStep();
  }
  function prevStep() {
    currentStep--;
    if (currentStep < 0) currentStep = 0;
    renderStep();
  }
  function skipTour() {
    markCompleted();
    cleanup();
  }
  function finishTour() {
    markCompleted();
    cleanup();
    if (typeof window.amToast === 'function') {
      window.amToast('🚀 Listo. Si querés ver el tour de nuevo, andá a tu perfil.', 'ok');
    }
  }
  function cleanup() {
    var hl = document.querySelector('.am-onb-highlight');
    if (hl) {
      hl.classList.remove('am-onb-highlight');
      hl.style.position = ''; hl.style.zIndex = ''; hl.style.boxShadow = ''; hl.style.borderRadius = '';
    }
    if (overlay) { overlay.remove(); overlay = null; }
    if (tooltip) { tooltip.remove(); tooltip = null; }
  }

  window.amOnbNext = nextStep;
  window.amOnbPrev = prevStep;
  window.amOnbSkip = skipTour;
  window.amOnbCrearPrimerLote = function() {
    markCompleted();
    cleanup();
    if (typeof window.dlAbrirNuevoLote === 'function') window.dlAbrirNuevoLote();
    else if (typeof window.amCrearLoteGlobal === 'function') window.amCrearLoteGlobal();
  };
  window.amOnbStart = function() {
    try { localStorage.removeItem(STORAGE_KEY); } catch(e) {}
    startTour();
  };

  function checkAndStart() {
    if (isCompleted()) return;
    if (!window.AM_SESION) return;
    var lotesAct = document.getElementById('mod-lotes')?.classList.contains('active');
    var dashAct  = document.getElementById('mod-dashboard')?.classList.contains('active');
    if (!lotesAct && !dashAct) return;
    setTimeout(startTour, 1200);
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', function() {
      setTimeout(checkAndStart, 1500);
      var lastSess = null;
      setInterval(function() {
        var hasSess = !!window.AM_SESION;
        if (hasSess && !lastSess) checkAndStart();
        lastSess = hasSess;
      }, 1000);
    });
  }
})();
