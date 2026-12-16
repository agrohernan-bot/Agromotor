// ════════════════════════════════════════════════════════
// AGROMOTOR — pdf.js  v2.0
// Informe Agronómico Integral A4 — Memoria Completa v2
// Membrete profesional · Sentinel-2 · Hídrico/ENSO · Suelo/NPK
// Sanidad/Agua · Margen Real/Cosecha · Carbono ISCC · Bitácora/OT
// ════════════════════════════════════════════════════════

(function () {
  window.AM = window.AM || {};
  window.AM.pdf = window.AM.pdf || {};

  function _amPdfSanitize(val) {
    var cleanOne = function (s) {
      return String(s == null ? '' : s)
        .replace(/₀/g, '0').replace(/₁/g, '1').replace(/₂/g, '2').replace(/₃/g, '3').replace(/₅/g, '5')
        .replace(/[✓✅]/g, '[OK]').replace(/[✗✕❌]/g, '[X]').replace(/⚠/g, '[!]')
        .replace(/→/g, '->').replace(/←/g, '<-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/≈/g, '~').replace(/Δ/g, 'Delta ')
        .replace(/🥇/g, '#1 ').replace(/🥈/g, '#2 ').replace(/🥉/g, '#3 ')
        .replace(/µ/g, 'u')
        .replace(/[\uD800-\uDFFF]/g, '')
        .replace(/[\u2600-\u27BF\uFE0F]/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    };
    return Array.isArray(val) ? val.map(cleanOne) : cleanOne(val);
  }

  function _getEl(id) {
    try { return typeof document !== 'undefined' ? document.getElementById(id) : null; } catch (_) { return null; }
  }
  function _txt(id) { var e = _getEl(id); return e && e.textContent ? e.textContent.trim() : ''; }
  function _inp(id) { var e = _getEl(id); return e && e.value != null ? String(e.value).trim() : ''; }

  // Recolecta la foto completa del lote activo combinando lote.data (fuente primaria v2) + telemetría viva + DOM fallback
  function recolectarResumenLote(loteOverride) {
    var lote = loteOverride || (typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null);
    var ld = (lote && lote.data) || {};
    var ck = ld.calcKeys || {};
    var ctxCamp = (lote && typeof window.amGetContextoCampania === 'function') ? window.amGetContextoCampania(lote) : null;
    var radar = (lote && typeof window.amRadarEvaluarLote === 'function') ? window.amRadarEvaluarLote(lote) : null;

    var nombreLote = (lote && lote.nombre) || _txt('s-loc') || 'Lote sin nombre';
    var clienteNombre = ld.clienteNombre || '';
    var superficie = ld.superficie || ld.ha || _inp('ec-sup') || '';
    var coord = ld.coord || _inp('s-coord') || '';
    var ubicacion = ld['geo-lugar'] || _txt('s-loc') || '';
    var cultivo = (ctxCamp && ctxCamp.cultivoLabel) || ld.cultivo || ck.am_siembra_cultivo || _inp('s-cultivo') || _inp('bh-cultivo') || 'Sin cultivo';
    var fechaSiembra = (ctxCamp && ctxCamp.fechaSiembra) || ld.fechaSiembraReal || ld.fechaSiembra || ld.fecha || _inp('s-fecha') || '';
    var rindeObj = (ctxCamp && ctxCamp.rendimientoObjetivo) || ld.rendimientoObjetivo || _inp('ec-rend') || '';
    var antecesor = ld.antecesor || (ld.ultimaCosecha && ld.ultimaCosecha.cultivo) || '';

    // Cultivar elegido
    var cultivarElegido = null;
    if (ctxCamp && ctxCamp.cultivarElegido) cultivarElegido = ctxCamp.cultivarElegido;
    else if (ld.planificacionSiembra) {
      var ps = ld.planificacionSiembra.verano || ld.planificacionSiembra.invierno;
      if (ps && ps.cultivarElegido) cultivarElegido = ps.cultivarElegido;
    }

    // Agua útil viva
    var hydLive = lote && lote._hidricoLive && isFinite(Number(lote._hidricoLive.pct)) ? lote._hidricoLive : null;
    var hydAuto = ld.hydricAutomation || null;
    var aguaPct = hydLive ? Math.round(Number(hydLive.pct))
      : (hydAuto && isFinite(Number(hydAuto.current_pct != null ? hydAuto.current_pct : hydAuto.pct))
        ? Math.round(Number(hydAuto.current_pct != null ? hydAuto.current_pct : hydAuto.pct)) : null);
    var aguaMm = hydLive && isFinite(Number(hydLive.aguaUtilMm)) ? Math.round(Number(hydLive.aguaUtilMm))
      : (hydAuto && isFinite(Number(hydAuto.current_useful_mm)) ? Math.round(Number(hydAuto.current_useful_mm)) : null);
    var aguaCapMm = hydLive && isFinite(Number(hydLive.capacidadUtilMm)) ? Math.round(Number(hydLive.capacidadUtilMm)) : null;

    // Sentinel-2 multiespectral
    var ndviObj = ld.ndviSeguimiento || null;
    var sat = null;
    if (ndviObj && (ndviObj.mean != null || (ndviObj.estadisticas && ndviObj.estadisticas.mean != null))) {
      var mVal = ndviObj.mean != null ? Number(ndviObj.mean) : Number(ndviObj.estadisticas.mean);
      sat = {
        fecha: String(ndviObj.fecha || '').slice(0, 10),
        ndvi: isFinite(mVal) ? mVal.toFixed(2) : null,
        delta: ndviObj.delta != null && isFinite(Number(ndviObj.delta)) ? Number(ndviObj.delta) : null,
        cvPct: ndviObj.cvPct != null && isFinite(Number(ndviObj.cvPct)) ? Number(ndviObj.cvPct).toFixed(1) : null,
        ndmi: ndviObj.ndmi != null && isFinite(Number(ndviObj.ndmi)) ? Number(ndviObj.ndmi).toFixed(2) : null,
        ndre: ndviObj.ndre != null && isFinite(Number(ndviObj.ndre)) ? Number(ndviObj.ndre).toFixed(2) : null,
        focos: Array.isArray(ndviObj.focos) ? ndviObj.focos.slice(0, 4) : []
      };
    }

    // ENSO
    var enso = (typeof window.ENSO_DATA !== 'undefined' && window.ENSO_DATA && window.ENSO_DATA.label)
      ? window.ENSO_DATA
      : (typeof ENSO_DATA !== 'undefined' && ENSO_DATA && ENSO_DATA.label ? ENSO_DATA : null);

    // Suelo (Lab > SoilGrids)
    var lab = (ld.labDatos && Object.keys(ld.labDatos).length) ? ld.labDatos : null;
    var sgPh = _txt('sg-ph') || ld['sg-ph'] || '';
    var suelo = null;
    if (lab) {
      suelo = {
        fuente: 'Analisis de Laboratorio',
        ph: lab.ph != null ? String(lab.ph) : '—',
        mo: lab.mo != null ? (lab.mo + '%') : '—',
        p: lab.p != null ? (lab.p + ' ppm') : '—',
        k: lab.k != null ? (lab.k + ' ppm') : '—',
        cec: lab.cec != null ? (lab.cec + ' cmol/kg') : '—',
        textura: ld['sg-textura'] || _txt('sg-textura') || _inp('s-suelo') || '—'
      };
    } else if (sgPh && sgPh !== '—') {
      suelo = {
        fuente: 'SoilGrids ISRIC 250m',
        ph: sgPh,
        mo: _txt('sg-soc') ? (_txt('sg-soc') + ' g/kg COS') : '—',
        p: '—',
        k: '—',
        cec: _txt('sg-cec') ? (_txt('sg-cec') + ' cmol/kg') : '—',
        textura: ld['sg-textura'] || _txt('sg-textura') || _inp('s-suelo') || '—'
      };
    }

    // Nutrición
    var nut = (ld.nutricionPlan && ld.nutricionPlan.resultados) ? ld.nutricionPlan : null;

    // Sanidad + Malezas + Calidad de Agua + Ventana Pulverización
    var malezas = Array.isArray(ld.malezasLote) ? ld.malezasLote : [];
    var monPl = ld.plagasMonitoreo && typeof ld.plagasMonitoreo === 'object'
      ? Object.values(ld.plagasMonitoreo).filter(function (x) { return x && Number(x.valor) > 0; }) : [];
    var monSn = ld.sanidadMonitoreo && typeof ld.sanidadMonitoreo === 'object'
      ? Object.values(ld.sanidadMonitoreo).filter(function (x) { return x && Number(x.valor) > 0; }) : [];
    var alertasSan = ((ld.riesgoSanitario && ld.riesgoSanitario.altas) || []).concat((ld.riesgoPlagas && ld.riesgoPlagas.altas) || []);
    var calidadAgua = ld.calidadAgua || null;
    var pulvLive = (lote && lote._climaPulvLive) || null;

    // Economía: Margen Real vs Presupuesto + Cosecha
    var margenReal = ld.margenRealResumen || null;
    var ecoPlan = ld.economiaPlan || null;
    var cosecha = ld.cosechaAnalisis || null;
    var ultimaCosecha = ld.ultimaCosecha || null;

    // Huella de Carbono + Vertical Arroz Pro
    var carbono = ld.huellaCarbono || null;
    var arroz = (ld.arroz && typeof ld.arroz === 'object') ? ld.arroz : null;

    // Bitácora + OTs
    var bitacora = Array.isArray(ld.bitacora) ? ld.bitacora.slice(-5).reverse() : [];
    var ots = Array.isArray(ld.ordenesTrabajo) ? ld.ordenesTrabajo.slice(0, 5) : [];

    return {
      lote: lote,
      nombreLote: nombreLote,
      clienteNombre: clienteNombre,
      superficie: superficie,
      coord: coord,
      ubicacion: ubicacion,
      cultivo: cultivo,
      fechaSiembra: fechaSiembra,
      rindeObj: rindeObj,
      antecesor: antecesor,
      cultivarElegido: cultivarElegido,
      radar: radar,
      aguaPct: aguaPct,
      aguaMm: aguaMm,
      aguaCapMm: aguaCapMm,
      hydAuto: hydAuto,
      sat: sat,
      enso: enso,
      suelo: suelo,
      nut: nut,
      malezas: malezas,
      monPl: monPl,
      monSn: monSn,
      alertasSan: alertasSan,
      calidadAgua: calidadAgua,
      pulvLive: pulvLive,
      margenReal: margenReal,
      arroz: arroz,
      ecoPlan: ecoPlan,
      cosecha: cosecha,
      ultimaCosecha: ultimaCosecha,
      carbono: carbono,
      bitacora: bitacora,
      ots: ots
    };
  }

  async function generarPDF() {
    var btn = _getEl('btn-pdf');
    var textoOriginal = btn ? btn.innerHTML : '';
    if (btn) {
      btn.innerHTML = '⟳ Generando...';
      btn.disabled = true;
    }

    try {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        if (typeof window.amToast === 'function') window.amToast('jsPDF no disponible aún.', 'err');
        return;
      }
      var jsPDF = window.jspdf.jsPDF;
      var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      var _origText = doc.text.bind(doc);
      doc.text = function (txt, x, yPos, opts) { return _origText(_amPdfSanitize(txt), x, yPos, opts); };

      var PW = 210, PH = 297, ML = 14, MR = 14, MT = 14;
      var W = PW - ML - MR; // 182 mm
      var y = MT;

      // Paleta Dark Executive A4 (portada oscura + interior editorial limpio para imprimir)
      var OSCURO = [12, 26, 17];
      var VERDE  = [26, 68, 40];
      var VERDE2 = [45, 112, 68];
      var DORADO = [208, 162, 68];
      var AZUL   = [26, 78, 126];
      var AMBAR  = [172, 114, 24];
      var ROJO   = [182, 46, 34];
      var TIERRA = [58, 36, 18];
      var GRIS   = [108, 112, 108];
      var CLARO  = [245, 243, 237];
      var NEGRO  = [22, 26, 22];

      var r = recolectarResumenLote();
      var sess = window.AM_SESION || (typeof AM_SESION !== 'undefined' ? AM_SESION : null);
      var ahora = new Date();
      var fechaStr = ahora.toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });
      var horaStr = ahora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

      function checkPage(needed) {
        if (y + (needed || 18) > PH - 18) {
          doc.addPage();
          y = MT + 2;
        }
      }

      function seccion(titulo, colorFondo) {
        checkPage(16);
        var col = colorFondo || VERDE;
        doc.setFillColor(col[0], col[1], col[2]);
        doc.roundedRect(ML, y, W, 7.5, 1.8, 1.8, 'F');
        doc.setFillColor(DORADO[0], DORADO[1], DORADO[2]);
        doc.rect(ML, y, 2.2, 7.5, 'F');
        doc.setTextColor(253, 250, 245);
        doc.setFontSize(8.8);
        doc.setFont('helvetica', 'bold');
        doc.text(String(titulo).toUpperCase(), ML + 5, y + 5.1);
        doc.setTextColor(NEGRO[0], NEGRO[1], NEGRO[2]);
        y += 10.5;
      }

      function fila(label, valor, colorVal, banda) {
        if (valor === undefined || valor === null || valor === '') return;
        var valStr = _amPdfSanitize(String(valor));
        var lines = doc.splitTextToSize ? doc.splitTextToSize(valStr, W - 64) : [valStr];
        var h = Math.max(6, lines.length * 4.4 + 2);
        checkPage(h + 2);
        if (banda) {
          doc.setFillColor(CLARO[0], CLARO[1], CLARO[2]);
          doc.rect(ML, y - 3.8, W, h, 'F');
        }
        doc.setFontSize(8.2);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(GRIS[0], GRIS[1], GRIS[2]);
        doc.text(label, ML + 2.5, y);
        var c = colorVal || NEGRO;
        doc.setTextColor(c[0], c[1], c[2]);
        doc.setFont('helvetica', 'bold');
        doc.text(lines, ML + 61, y);
        doc.setTextColor(NEGRO[0], NEGRO[1], NEGRO[2]);
        doc.setFont('helvetica', 'normal');
        y += h;
      }

      function kpiCards(items) {
        if (!items || !items.length) return;
        checkPage(20);
        var gap = 2.2;
        var cw = (W - gap * (items.length - 1)) / items.length;
        items.forEach(function (it, i) {
          var x = ML + i * (cw + gap);
          var bg = it.bg || OSCURO;
          doc.setFillColor(bg[0], bg[1], bg[2]);
          doc.roundedRect(x, y, cw, 16.5, 2, 2, 'F');
          if (it.accent) {
            doc.setFillColor(it.accent[0], it.accent[1], it.accent[2]);
            doc.rect(x, y, cw, 1.2, 'F');
          }
          doc.setTextColor(195, 210, 198);
          doc.setFontSize(6.4);
          doc.setFont('helvetica', 'bold');
          doc.text(String(it.label || '').toUpperCase(), x + 2.4, y + 4.8);
          doc.setTextColor(255, 252, 245);
          doc.setFontSize(10.5);
          doc.setFont('helvetica', 'bold');
          doc.text(String(it.valor || '—'), x + 2.4, y + 10.6);
          if (it.sub) {
            doc.setTextColor(225, 200, 130);
            doc.setFontSize(6.2);
            doc.setFont('helvetica', 'normal');
            doc.text(String(it.sub).slice(0, 24), x + 2.4, y + 14.7);
          }
        });
        doc.setTextColor(NEGRO[0], NEGRO[1], NEGRO[2]);
        y += 20;
      }

      // ════════════════════════════════════════════════════
      // HEADER EJECUTIVO DARK (Página 1)
      // ════════════════════════════════════════════════════
      doc.setFillColor(OSCURO[0], OSCURO[1], OSCURO[2]);
      doc.rect(0, 0, PW, 42, 'F');
      doc.setFillColor(DORADO[0], DORADO[1], DORADO[2]);
      doc.rect(0, 42, PW, 1.5, 'F');

      // Monograma AM
      doc.setFillColor(VERDE2[0], VERDE2[1], VERDE2[2]);
      doc.roundedRect(ML, 8.5, 21, 21, 3, 3, 'F');
      doc.setDrawColor(DORADO[0], DORADO[1], DORADO[2]);
      doc.setLineWidth(0.4);
      doc.roundedRect(ML, 8.5, 21, 21, 3, 3, 'S');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.text('AM', ML + 10.5, 21.5, { align: 'center' });

      // Título principal
      doc.setTextColor(255, 252, 245);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('AgroMotor', ML + 25, 16.5);
      doc.setTextColor(DORADO[0], DORADO[1], DORADO[2]);
      doc.setFontSize(8.2);
      doc.text('INFORME AGRONOMICO INTEGRAL DEL LOTE', ML + 25, 22.5);
      doc.setTextColor(188, 214, 196);
      doc.setFontSize(7.8);
      doc.setFont('helvetica', 'normal');
      var subLote = r.nombreLote + (r.clienteNombre ? (' · ' + r.clienteNombre) : '') + (r.superficie ? (' · ' + r.superficie + ' ha') : '');
      doc.text(subLote, ML + 25, 28.5);
      doc.setFontSize(6.8);
      doc.text('Motor Agronomico de Decision · Metodologia INTA / IPCC / Sentinel-2', ML + 25, 34);

      // Membrete profesional a la derecha
      if (sess) {
        doc.setTextColor(DORADO[0], DORADO[1], DORADO[2]);
        doc.setFontSize(9.2);
        doc.setFont('helvetica', 'bold');
        var pref = sess.rol === 'agronomo' ? 'Ing. Agr. ' : '';
        doc.text(pref + (sess.nombre || ''), PW - ML, 14, { align: 'right' });

        doc.setFontSize(7.2);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(220, 232, 222);
        var matLine = sess.matricula
          ? ('Matricula ' + sess.matricula + (sess.cpia ? (' · ' + sess.cpia) : '') + (sess.matriculaVerificada ? ' [OK]' : ''))
          : (sess.rol === 'estudiante' ? 'Estudiante de Agronomia' : '');
        if (matLine) doc.text(matLine, PW - ML, 19.5, { align: 'right' });
        if (sess.email) doc.text(sess.email, PW - ML, 24.5, { align: 'right' });
      }
      doc.setTextColor(180, 200, 186);
      doc.setFontSize(7);
      doc.text('Emitido: ' + fechaStr + ' · ' + horaStr, PW - ML, 34, { align: 'right' });

      y = 49;

      // ════════════════════════════════════════════════════
      // TABLERO EJECUTIVO DE 5 KPIs DEL LOTE
      // ════════════════════════════════════════════════════
      var radNivel = r.radar ? r.radar.nivel : 'ok';
      var radTxt = radNivel === 'visita' ? 'VISITA' : radNivel === 'remoto' ? 'REMOTO' : 'AL DIA';
      var radBg = radNivel === 'visita' ? ROJO : radNivel === 'remoto' ? AMBAR : VERDE;

      var margenVal = r.margenReal ? ('USD ' + r.margenReal.margenRealHa)
        : (r.ecoPlan ? ('USD ' + r.ecoPlan.resNetoDisp) : '—');
      var margenSub = r.margenReal ? ('Real/ha (Plan ' + r.margenReal.margenPlanHa + ')')
        : (r.ecoPlan ? 'Presupuesto / ha' : 'Sin presupuesto');

      kpiCards([
        { label: 'Estado Radar', valor: radTxt, sub: r.radar ? String(r.radar.motivo || '').slice(0, 24) : 'Seguimiento', bg: radBg, accent: DORADO },
        { label: 'Agua Util', valor: r.aguaPct != null ? (r.aguaPct + '%') : '—', sub: r.aguaMm != null ? (r.aguaMm + (r.aguaCapMm ? ('/' + r.aguaCapMm) : '') + ' mm perfil') : 'Sin telemetria', bg: AZUL, accent: DORADO },
        { label: 'Sentinel-2', valor: r.sat ? ('NDVI ' + r.sat.ndvi) : '—', sub: r.sat && r.sat.ndmi ? ('NDMI ' + r.sat.ndmi + (r.sat.cvPct ? (' · CV ' + r.sat.cvPct + '%') : '')) : (r.sat ? r.sat.fecha : 'Sin escena'), bg: VERDE, accent: DORADO },
        { label: 'Margen Bruto', valor: margenVal, sub: margenSub, bg: OSCURO, accent: DORADO },
        { label: 'Huella CO2', valor: r.carbono ? (r.carbono.brutaTon + ' kg/t') : '—', sub: r.carbono ? (r.carbono.aptoIscc ? 'ISCC APTO' : 'Sobre umbral') : 'Sin calcular', bg: VERDE2, accent: DORADO }
      ]);

      // ════════════════════════════════════════════════════
      // 1. IDENTIFICACIÓN DEL LOTE Y CAMPAÑA ACTIVA
      // ════════════════════════════════════════════════════
      seccion('1. Identificacion del Lote y Campana Activa', OSCURO);
      var b1 = false;
      fila('Lote / Establecimiento', r.nombreLote + (r.ubicacion && r.ubicacion !== r.nombreLote ? (' · ' + r.ubicacion) : ''), null, (b1 = !b1));
      if (r.clienteNombre) fila('Productor / Cliente', r.clienteNombre, null, (b1 = !b1));
      if (r.superficie) fila('Superficie', r.superficie + ' ha', null, (b1 = !b1));
      if (r.coord) fila('Coordenadas GPS', r.coord, null, (b1 = !b1));
      fila('Cultivo campana activa', r.cultivo + (r.rindeObj ? (' · Objetivo: ' + r.rindeObj + ' t/ha') : ''), VERDE, (b1 = !b1));
      if (r.fechaSiembra) fila('Fecha de siembra', r.fechaSiembra, null, (b1 = !b1));
      if (r.cultivarElegido && r.cultivarElegido.nombre) {
        fila('Cultivar seleccionado', r.cultivarElegido.nombre + (r.cultivarElegido.empresa ? (' (' + r.cultivarElegido.empresa + ')') : '') + (r.cultivarElegido.gm ? (' · ' + r.cultivarElegido.gm) : ''), VERDE, (b1 = !b1));
      }
      if (r.antecesor) fila('Antecesor', r.antecesor, null, (b1 = !b1));
      if (r.ultimaCosecha && r.ultimaCosecha.rindeTha) {
        fila('Ultima cosecha cerrada', (r.ultimaCosecha.cultivo || '') + ' · ' + Number(r.ultimaCosecha.rindeTha).toFixed(2) + ' t/ha (' + (r.ultimaCosecha.fechaCosecha || r.ultimaCosecha.fecha || 's/f') + ')', null, (b1 = !b1));
      }
      y += 3;

      // ════════════════════════════════════════════════════
      // 2. TELEDETECCIÓN SATELITAL SENTINEL-2 MULTIESPECTRAL
      // ════════════════════════════════════════════════════
      if (r.sat) {
        seccion('2. Teledeteccion Satelital Sentinel-2 L2A', VERDE);
        var b2 = false;
        fila('Fecha escena', r.sat.fecha || 'Reciente', null, (b2 = !b2));
        var deltaTxt = r.sat.delta != null ? (' (Delta ' + (r.sat.delta >= 0 ? '+' : '') + r.sat.delta.toFixed(2) + ')') : '';
        fila('NDVI vigor medio', r.sat.ndvi + deltaTxt + (r.sat.cvPct ? (' · CV espacial: ' + r.sat.cvPct + '%') : ''), (r.sat.delta != null && r.sat.delta <= -0.1) ? ROJO : VERDE, (b2 = !b2));
        if (r.sat.ndmi || r.sat.ndre) {
          fila('Indices complementarios', (r.sat.ndmi ? ('NDMI humedad canopeo: ' + r.sat.ndmi) : '') + (r.sat.ndmi && r.sat.ndre ? ' · ' : '') + (r.sat.ndre ? ('NDRE clorofila/N: ' + r.sat.ndre) : ''), AZUL, (b2 = !b2));
        }
        if (r.sat.focos.length) {
          var focosStr = r.sat.focos.map(function (f, idx) {
            return '#' + (idx + 1) + ' (' + f.lat + ', ' + f.lon + (f.ndvi != null ? (' · NDVI ' + Number(f.ndvi).toFixed(2)) : '') + ')';
          }).join(' | ');
          fila('Focos GPS de anomalia', r.sat.focos.length + ' punto(s): ' + focosStr, ROJO, (b2 = !b2));
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // 3. CLIMA, BALANCE HÍDRICO Y ESCENARIO ENSO
      // ════════════════════════════════════════════════════
      if (r.aguaPct != null || r.enso || r.pulvLive) {
        seccion('3. Balance Hidrico, Clima y Escenario ENSO (NOAA)', AZUL);
        var b3 = false;
        if (r.enso) {
          var ensoCol = String(r.enso.label).includes('Niña') ? ROJO : String(r.enso.label).includes('Niño') ? VERDE : AZUL;
          var ensoDet = r.enso.label + (r.enso.prob_nino != null ? (' (Nino ' + r.enso.prob_nino + '% · Neutro ' + r.enso.prob_neutro + '% · Nina ' + r.enso.prob_nina + '%)') : '');
          fila('Escenario ENSO', ensoDet, ensoCol, (b3 = !b3));
        }
        if (r.aguaPct != null) {
          var aguaDet = r.aguaPct + '% de agua util' + (r.aguaMm != null ? (' (' + r.aguaMm + (r.aguaCapMm ? (' / ' + r.aguaCapMm) : '') + ' mm)') : '');
          fila('Reserva hidrica perfil', aguaDet, r.aguaPct < 30 ? ROJO : r.aguaPct < 50 ? AMBAR : VERDE, (b3 = !b3));
        }
        if (r.hydAuto && r.hydAuto.model_stress_days != null) {
          fila('Dias estimados a estres', r.hydAuto.model_stress_days + ' dias', r.hydAuto.model_stress_days <= 7 ? ROJO : VERDE, (b3 = !b3));
        }
        if (r.pulvLive) {
          var pv = r.pulvLive;
          fila('Ventana pulverizacion', pv.label + ' · Viento ' + (pv.vientoKmh != null ? pv.vientoKmh : '—') + ' km/h · HR ' + (pv.hrPct != null ? pv.hrPct : '—') + '% · Delta T ' + (pv.deltaT != null ? pv.deltaT : '—') + ' C', null, (b3 = !b3));
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // 4. SUELO Y PLAN NUTRICIONAL (NPK)
      // ════════════════════════════════════════════════════
      if (r.suelo || r.nut) {
        seccion('4. Suelo y Plan Nutricional (INTA)', VERDE2);
        var b4 = false;
        if (r.suelo) {
          fila('Fuente edafica', r.suelo.fuente + (r.suelo.textura && r.suelo.textura !== '—' ? (' · Textura: ' + r.suelo.textura) : ''), null, (b4 = !b4));
          fila('Parametros principales', 'pH ' + r.suelo.ph + ' · MO/COS ' + r.suelo.mo + ' · P Bray ' + r.suelo.p + ' · K ' + r.suelo.k + ' · CIC ' + r.suelo.cec, null, (b4 = !b4));
        }
        var compV = _inp('s-compact') || _txt('sv-compact');
        if (compV && compV !== '—') {
          fila('Compactacion estimada', compV + ' MPa', parseFloat(compV) > 2 ? ROJO : AMBAR, (b4 = !b4));
        }
        if (r.nut) {
          var dosisTxt = ['N', 'P', 'S', 'K'].map(function (k) {
            return r.nut.resultados[k] ? (k + ': ' + r.nut.resultados[k].kgFert + ' kg/ha ' + r.nut.resultados[k].fertNombre) : '';
          }).filter(Boolean).join(' | ');
          fila('Plan nutricional activo', (r.nut.cultivo || r.cultivo) + ' · Obj ' + (r.nut.rendimiento || r.rindeObj || '—') + ' t/ha · Costo USD ' + Math.round(r.nut.costoTotal || 0) + '/ha', VERDE, (b4 = !b4));
          if (dosisTxt) fila('Dosis recomendadas', dosisTxt, null, (b4 = !b4));
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // 5. SANIDAD INTEGRADA Y CALIDAD DE AGUA
      // ════════════════════════════════════════════════════
      if (r.malezas.length || r.monPl.length || r.monSn.length || r.alertasSan.length || r.calidadAgua) {
        seccion('5. Sanidad Integrada (Malezas, Plagas, Enfermedades y Agua)', AMBAR);
        var b5 = false;
        if (r.malezas.length) {
          fila('Malezas activas (HRAC)', r.malezas.map(function (m) { return (m.nombre || m.nombreCorto || m) + (m.nivel ? (' (' + m.nivel + ')') : ''); }).join(', '), ROJO, (b5 = !b5));
        }
        if (r.monPl.length || r.monSn.length) {
          var cTxt = r.monPl.map(function (x) { return (x.nombre || x.id) + ': ' + x.valor + ' (' + x.estado + ')'; })
            .concat(r.monSn.map(function (x) { return (x.nombre || x.id) + ': ' + x.valor + '% (' + x.estado + ')'; }));
          fila('Conteos a campo vs UDE', cTxt.join(' | '), ROJO, (b5 = !b5));
        }
        if (r.alertasSan.length) {
          fila('Alertas riesgo climatico', r.alertasSan.map(function (x) { return x.name + ' (' + x.score + '%)'; }).join(', '), AMBAR, (b5 = !b5));
        }
        if (r.calidadAgua) {
          var ca = r.calidadAgua;
          fila('Calidad agua pulveriz.', 'pH ' + (ca.ph != null ? ca.ph : '—') + ' · Dureza ' + (ca.durezaPpm != null ? ca.durezaPpm : (ca.dureza != null ? ca.dureza : '—')) + ' ppm · CE ' + (ca.ce != null ? ca.ce : '—') + ' uS/cm · ' + (ca.veredicto || ca.estado || 'Registrada'), AZUL, (b5 = !b5));
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // 6. ECONOMÍA: MARGEN BRUTO REAL VS PRESUPUESTO Y COSECHA
      // ════════════════════════════════════════════════════
      if (r.margenReal || r.ecoPlan || r.cosecha) {
        seccion('6. Economia, Margen Bruto Real y Comercializacion', TIERRA);
        var b6 = false;
        if (r.margenReal) {
          var mr = r.margenReal;
          var desvioTxt = (mr.deltaHa >= 0 ? '+USD ' : '-USD ') + Math.abs(mr.deltaHa) + '/ha';
          fila('Margen Real vs Plan', 'Real/Cierre: USD ' + mr.margenRealHa + '/ha · Presupuesto: USD ' + mr.margenPlanHa + '/ha · Desvio: ' + desvioTxt, mr.deltaHa >= 0 ? VERDE : ROJO, (b6 = !b6));
          fila('Ejecucion de gastos', (mr.pctEjecutado != null ? mr.pctEjecutado : 0) + '% ejecutado (USD ' + (mr.gastadoHa != null ? mr.gastadoHa : 0) + '/ha reales registrados)', null, (b6 = !b6));
        }
        if (r.ecoPlan) {
          var ep = r.ecoPlan;
          fila('Presupuesto de campana', 'Margen hoy: USD ' + ep.resNetoDisp + '/ha · Punto Equilibrio: ' + ep.peDisp + ' t/ha · ROI: ' + ep.roiCapDisp + '% · Techo alquiler: ' + ep.alqMaxQq + ' qq soja/ha', null, (b6 = !b6));
        }
        if (r.cosecha) {
          var cs = r.cosecha;
          fila('Economia de cosecha', 'Rinde ' + (cs.rindeQqHa != null ? cs.rindeQqHa : '—') + ' qq/ha · Precio USD ' + (cs.precioUSD != null ? cs.precioUSD : '—') + '/t · Neto Acopio USD ' + (cs.netoAcopio != null ? Number(cs.netoAcopio).toFixed(1) : '—') + '/t · Decision: ' + (cs.decision || '—'), VERDE, (b6 = !b6));
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // 7. HUELLA DE CARBONO Y SUSTENTABILIDAD (IPCC 2019 / AR6)
      // ════════════════════════════════════════════════════
      if (r.carbono) {
        seccion('7. Huella de Carbono y Aptitud Certificaciones (IPCC 2019 / AR6)', VERDE);
        var hc = r.carbono;
        var b7 = false;
        fila('Huella Bruta auditable', hc.brutaTon + ' kg CO2-eq/t grano' + (hc.brutaHa != null ? (' (' + hc.brutaHa + ' kg CO2-eq/ha)') : ''), hc.aptoIscc ? VERDE : AMBAR, (b7 = !b7));
        if (hc.netaTon != null) {
          fila('Balance Neto c/suelo', hc.netaTon + ' kg CO2-eq/t (incluyendo secuestro de COS en suelo)', VERDE, (b7 = !b7));
        }
        fila('Aptitud ISCC / 2BSvs', hc.aptoIscc ? '[OK] APTO para certificaciones de biocombustibles / exportacion' : '[!] Sobre umbral de referencia - revisar fuente/dosis de N', hc.aptoIscc ? VERDE : AMBAR, (b7 = !b7));
        if (hc.secuestroLoteT != null) {
          fila('Secuestro y bonos est.', hc.secuestroLoteT + ' t CO2-eq/ano en el lote (~USD ' + (hc.bonoLoteUSD || 0) + ' estimados)', VERDE2, (b7 = !b7));
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // 8. BITÁCORA RECIENTE Y ÓRDENES DE TRABAJO (OT)
      // ════════════════════════════════════════════════════
      if (r.bitacora.length || r.ots.length) {
        seccion('8. Trazabilidad Operativa (Bitacora y Ordenes de Trabajo)', OSCURO);
        var b8 = false;
        r.ots.forEach(function (o) {
          var prods = Array.isArray(o.productos) && o.productos.length
            ? (' · ' + o.productos.slice(0, 3).map(function (p) { return p.nombre + ' ' + p.dosis + (p.unidad || ''); }).join(', '))
            : '';
          fila('OT ' + (o.id || ''), String(o.tipo || 'labor').toUpperCase() + ' [' + (o.estado || 'enviada') + ']' + prods, o.estado === 'ejecutada' ? VERDE : AMBAR, (b8 = !b8));
        });
        r.bitacora.forEach(function (b) {
          fila((b.fecha || 'Registro') + ' · ' + (b.titulo || b.tipo || 'Nota'), String(b.nota || '').slice(0, 150), null, (b8 = !b8));
        });
        y += 3;
      }

      if (r.arroz) {
        seccion('9. VERTICAL ARROZ PRO (LAMINA SATELITAL, BOMBEO Y CASCARA)');
        var rz = r.arroz;
        var lamPdf = rz.ultimoSat && rz.ultimoSat.lamina;
        var ecPdf = typeof window.arrozCalcEconomiaData === 'function' ? window.arrozCalcEconomiaData(rz) : null;
        fila('Cultivar / Tecnologia', (rz.cultivarId || 'Arroz') + ' · ' + (rz.tecnologia || '—') + ' · Siembra: ' + (rz.fechaSiembra || '—'), null, false);
        if (lamPdf) {
          fila('Lamina Sentinel-2 (MNDWI real)', lamPdf.pctInundado + '% inundado · ' + lamPdf.pctSeco + '% seco · MNDWI ' + Number(rz.ultimoSat.mndwi || 0).toFixed(2), lamPdf.pctInundado >= 70 ? VERDE : AMBAR, true);
        }
        if (ecPdf) {
          fila('Economia Arroz Cascara', ecPdf.rindeKg + ' kg/ha (' + (rz.enteroPct || 58) + '% entero) · Bombeo USD ' + (rz.costoBombeo || 0) + '/ha · Margen USD ' + ecPdf.margenHa + '/ha', ecPdf.margenHa >= 0 ? VERDE : ROJO, false);
        }
        y += 3;
      }

      // ════════════════════════════════════════════════════
      // FIRMA PROFESIONAL + AVISO LEGAL
      // ════════════════════════════════════════════════════
      checkPage(36);
      y += 4;
      doc.setDrawColor(DORADO[0], DORADO[1], DORADO[2]);
      doc.setLineWidth(0.35);
      doc.line(ML, y, ML + W, y);
      y += 5;

      doc.setFontSize(6.8);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(GRIS[0], GRIS[1], GRIS[2]);
      var disclaimer = 'Informe tecnico generado con AgroMotor cruzando datos del lote, Sentinel-2 L2A, Open-Meteo/ECMWF, SoilGrids/Laboratorio, NOAA ENSO y factores IPCC 2019/AR6. Las recomendaciones son orientativas y no reemplazan la receta agronomica oficial ni el criterio profesional del firmante.';
      var dispLines = doc.splitTextToSize ? doc.splitTextToSize(disclaimer, W * 0.54) : [disclaimer];
      doc.text(dispLines, ML, y + 3);

      if (sess && sess.nombre) {
        doc.setDrawColor(DORADO[0], DORADO[1], DORADO[2]);
        doc.line(ML + W * 0.58, y + 12, ML + W, y + 12);
        doc.setTextColor(OSCURO[0], OSCURO[1], OSCURO[2]);
        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'bold');
        var prefFirm = sess.rol === 'agronomo' ? 'Ing. Agr. ' : '';
        doc.text(prefFirm + sess.nombre, ML + W * 0.79, y + 16.5, { align: 'center' });
        doc.setFontSize(7.2);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(GRIS[0], GRIS[1], GRIS[2]);
        if (sess.matricula) {
          doc.text('Matricula ' + sess.matricula + (sess.cpia ? (' · ' + sess.cpia) : ''), ML + W * 0.79, y + 21, { align: 'center' });
        }
      }

      // ════════════════════════════════════════════════════
      // PIE DE PÁGINA EN TODAS LAS HOJAS
      // ════════════════════════════════════════════════════
      var totalPages = doc.internal.getNumberOfPages();
      for (var p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFillColor(OSCURO[0], OSCURO[1], OSCURO[2]);
        doc.rect(0, PH - 13, PW, 13, 'F');
        doc.setFillColor(DORADO[0], DORADO[1], DORADO[2]);
        doc.rect(0, PH - 13, PW, 0.9, 'F');
        doc.setTextColor(188, 212, 194);
        doc.setFontSize(6.8);
        doc.setFont('helvetica', 'normal');
        doc.text('AgroMotor · Informe Integral del Lote · ' + r.nombreLote, ML, PH - 6);
        doc.setTextColor(DORADO[0], DORADO[1], DORADO[2]);
        doc.text('agromotor.com.ar', PW / 2, PH - 6, { align: 'center' });
        doc.setTextColor(188, 212, 194);
        doc.text('Pagina ' + p + ' de ' + totalPages, PW - ML, PH - 6, { align: 'right' });
      }

      var slugLote = _amPdfSanitize(r.nombreLote || 'lote').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      var slugCult = _amPdfSanitize(r.cultivo || 'cultivo').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      var fechaArch = ahora.toISOString().split('T')[0];
      doc.save('AgroMotor_Informe_' + slugLote + '_' + slugCult + '_' + fechaArch + '.pdf');

      if (typeof window.amToast === 'function') window.amToast('✅ Informe Integral PDF v2 descargado', 'ok');
    } catch (e) {
      console.error('PDF error:', e);
      if (typeof window.amToast === 'function') window.amToast('⚠️ Error al generar PDF. Verificá los datos del lote.', 'err');
    } finally {
      if (btn) {
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
      }
    }
  }

  window.AM.pdf.recolectarResumenLote = recolectarResumenLote;
  window.generarPDF = generarPDF;
})();
