// ════════════════════════════════════════════════════════
// AGROMOTOR — malezas.js  v2.0
// Manejo Integrado de Malezas (MIM) · REM Aapresid · INTA · HRAC Oficial
//
// Capacidades clave:
//   1. Catálogo de 18 malezas críticas de Argentina (sin errores químicos)
//   2. Códigos HRAC oficiales numéricos + ex-letra (G15/K3, G14/E, G27/F2...)
//   3. Ventana real de 4 fases (Barbecho/Pre-siembra con carencias, Pre-em, Post-em, Canopeo)
//   4. Recetas SELECTIVAS por (Maleza × Cultivo × Fase) — nunca sugiere un activo fitotóxico
//   5. Relevamiento persistente por lote (lote.data.malezasPresentes / malezasLote / malezas)
//   6. Armador de tanque multi-maleza + Radar automático de rotación HRAC
// ════════════════════════════════════════════════════════

(function () {
'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// CLASIFICACIÓN HRAC OFICIAL (Numérico 2020+ · Ex-letra de referencia)
// ─────────────────────────────────────────────────────────────────────────────

var HRAC_LABELS = {
  '1':  { code: 'G1 (A)',  label: 'G1 (A) · ACCasa',    color: '#F28B66', desc: 'Fops/Dims/Den (cletodim, haloxifop, pinoxaden): inhiben síntesis de lípidos en gramíneas' },
  '2':  { code: 'G2 (B)',  label: 'G2 (B) · ALS',       color: '#F5C469', desc: 'Sulfonilureas e imidazolinonas (nicosulfurón, metsulfurón, imazetapir)' },
  '4':  { code: 'G4 (O)',  label: 'G4 (O) · Auxinas',   color: '#F3A953', desc: '2,4-D, Dicamba, Fluroxipir, MCPA, Clopiralid: reguladores de crecimiento' },
  '5':  { code: 'G5 (C1)', label: 'G5 (C1) · PSII',     color: '#6BB6FF', desc: 'Triazinas y triazinonas (atrazina, metribuzin, terbutilazina)' },
  '9':  { code: 'G9 (G)',  label: 'G9 (G) · EPSPS',     color: '#D69A6C', desc: 'Glifosato: inhibidor de EPSPS (alta presión de resistencia en Argentina)' },
  '10': { code: 'G10 (H)', label: 'G10 (H) · Glutamina', color: '#7EE09B', desc: 'Glufosinato de amonio: quemante de contacto de amplio espectro' },
  '14': { code: 'G14 (E)', label: 'G14 (E) · PPO',      color: '#F47E7E', desc: 'Saflufenacil, flumioxazin, sulfentrazone, fomesafén, carfentrazone' },
  '15': { code: 'G15 (K3)',label: 'G15 (K3) · VLCFA',   color: '#62D4A7', desc: 'Cloroacetamidas / isoxazolinas (S-metolacloro, acetoclor, pyroxasulfone)' },
  '22': { code: 'G22 (D)', label: 'G22 (D) · PSI',      color: '#B69DF8', desc: 'Paraquat / diquat: quemante rápido de contacto (clave en doble golpe)' },
  '27': { code: 'G27 (F2)',label: 'G27 (F2) · HPPD',    color: '#6FD7E8', desc: 'Mesotriona, biciclopirona, topramezone, isoxaflutole (clave en maíz)' },
};

// ─────────────────────────────────────────────────────────────────────────────
// BASE DE 18 MALEZAS CRÍTICAS DE ARGENTINA (REM Aapresid · INTA)
// ─────────────────────────────────────────────────────────────────────────────

var MALEZAS = [
  // ── Gramíneas (8) ──
  { id: 'ryegrass', nombre: 'Raigrás anual', lat: 'Lolium multiflorum',
    cultivos: ['trigo', 'cebada', 'girasol', 'soja', 'maiz'],
    momento: 'Pre-emergencia o hasta 2–3 hojas (antes de macollaje)',
    hrac: ['1', '15', '22'],
    resistencias: ['G9 (Glifosato) muy frecuente', 'G1 (ACCasa) frecuente', 'G2 (ALS) en avance'],
    peligrosidad: 3, tipo: 'graminea',
    tip: 'En barbecho con resistencia a glifosato usar doble golpe (cletodim → paraquat) o pre-emergentes G15 (pyroxasulfone/S-metolacloro).' },

  { id: 'sorgo_alepo', nombre: 'Sorgo de Alepo', lat: 'Sorghum halepense',
    cultivos: ['soja', 'maiz', 'girasol', 'sorgo'],
    momento: 'Hasta 4–6 hojas / 20–30 cm (antes de formación fuerte de rizomas)',
    hrac: ['1', '2', '10'],
    resistencias: ['G9 (Glifosato) generalizada', 'G1 (ACCasa) confirmada en varias provincias'],
    peligrosidad: 3, tipo: 'graminea',
    tip: 'En maíz post-emergente usar sulfonilureas selectivas (G2: nicosulfurón) o híbridos con tecnología tolerante; nunca aplicar ACCasa (cletodim) sobre maíz convencional.' },

  { id: 'capim_mongol', nombre: 'Capín / Pata de gallo', lat: 'Echinochloa colona / crus-galli',
    cultivos: ['soja', 'maiz', 'girasol', 'sorgo'],
    momento: 'Pre-emergencia o plántula 1–3 hojas (antes de macollar)',
    hrac: ['15', '1', '27'],
    resistencias: ['G9 (Glifosato) confirmada', 'G1 (ACCasa) reportes confirmados'],
    peligrosidad: 3, tipo: 'graminea',
    tip: 'Clave frenar nacimientos con pre-emergentes G15 (S-metolacloro / acetoclor). En post-emergencia de maíz complementar con G27 (topramezone/tembotriona).' },

  { id: 'grama_rhodes', nombre: 'Pata de ganso (Eleusine)', lat: 'Eleusine indica',
    cultivos: ['soja', 'maiz', 'girasol'],
    momento: 'Pre-emergencia o 1–3 hojas verdaderas (muy difícil macollada)',
    hrac: ['15', '1', '10'],
    resistencias: ['G9 (Glifosato) frecuente', 'G1 (ACCasa) confirmada'],
    peligrosidad: 3, tipo: 'graminea',
    tip: 'Alta pérdida de eficacia si macolla. Basar el manejo en residuales G15 a la siembra y rotar FOPs/DIMs o glufosinato en barbecho.' },

  { id: 'chloris', nombre: 'Chloris / Grama carraspera', lat: 'Chloris virgata / Trichloris',
    cultivos: ['soja', 'maiz', 'girasol', 'sorgo'],
    momento: 'Pre-emergencia o plántula ≤ 3 hojas (antes de encañar)',
    hrac: ['15', '1', '22'],
    resistencias: ['G9 (Glifosato) tolerante/resistente extendida'],
    peligrosidad: 3, tipo: 'graminea',
    tip: 'Una vez macollada requiere doble golpe en barbecho (graminicida G1 + paraquat G22 a los 7–10 días) y residuales G15 antes de la siembra.' },

  { id: 'avena_fatua', nombre: 'Avena fatua / Cebadilla', lat: 'Avena fatua',
    cultivos: ['trigo', 'cebada'],
    momento: 'Pre-emergencia o 1–4 hojas verdaderas del malezón',
    hrac: ['1', '15', '2'],
    resistencias: ['G1 (ACCasa) frecuente en sur bonaerense', 'G2 (ALS) en avance'],
    peligrosidad: 3, tipo: 'graminea',
    tip: 'Muestrear temprano en trigo/cebada. Alternar pre-emergentes G15 (pyroxasulfone) con post-emergentes G1 (pinoxaden).' },

  { id: 'pasto_cuaresma', nombre: 'Pasto cuaresma', lat: 'Digitaria sanguinalis',
    cultivos: ['soja', 'maiz', 'girasol', 'sorgo'],
    momento: 'Pre-emergencia o 2–4 hojas',
    hrac: ['15', '1', '27'],
    resistencias: ['G1 (ACCasa) reportes puntuales en SD prolongada'],
    peligrosidad: 2, tipo: 'graminea',
    tip: 'Muy buena respuesta a residuales cloroacetamidas (G15: S-metolacloro / acetoclor) incorporados con lluvia de 15–20 mm.' },

  { id: 'urochloa', nombre: 'Urochloa / Brachiaria', lat: 'Urochloa panicoides',
    cultivos: ['soja', 'maiz', 'sorgo'],
    momento: 'Pre-emergencia o plántula ≤ 3 hojas',
    hrac: ['15', '1', '27'],
    resistencias: ['G9 (Glifosato) confirmada en NOA/Centro'],
    peligrosidad: 2, tipo: 'graminea',
    tip: 'Emergencia escalonada estival: usar residuales G15 a la siembra y repasar escapes chicos antes de cierre de surco.' },

  // ── Latifoliadas y Ciperáceas (10) ──
  { id: 'amaranto', nombre: 'Yuyo colorado / Amaranto', lat: 'Amaranthus hybridus / palmeri',
    cultivos: ['soja', 'maiz', 'girasol', 'sorgo'],
    momento: 'Pre-emergencia (clave) o post-emergencia ≤ 8–10 cm (≤ 4 hojas)',
    hrac: ['14', '15', '5', '27', '4'],
    resistencias: ['G9 (Glifosato) + G2 (ALS) múltiple', 'G4 (2,4-D) y G14 (PPO) reportes confirmados'],
    peligrosidad: 3, tipo: 'latifoliada',
    tip: 'Prioridad #1 en gruesa. Nunca depender de una sola aplicación post-emergente: superponer residuales (G15 + G5/G27 en maíz; G15 + G14 en soja) y controlar escapes ≤ 10 cm.' },

  { id: 'rama_negra', nombre: 'Rama negra', lat: 'Conyza bonariensis / sumatrensis',
    cultivos: ['soja', 'maiz', 'trigo', 'cebada', 'girasol'],
    momento: 'Roseta ≤ 8–10 cm en barbecho (antes de elongar vara)',
    hrac: ['4', '14', '22', '10', '27'],
    resistencias: ['G9 (Glifosato) generalizada', 'G2 (ALS) y G22 (Paraquat) casos puntuales'],
    peligrosidad: 3, tipo: 'latifoliada',
    tip: 'En barbecho: 2,4-D + saflufenacil (o doble golpe con paraquat/glufosinato). Evitar picloram si el lote va a soja o girasol por carryover.' },

  { id: 'nabo', nombre: 'Nabo / Nabón / Mostacilla', lat: 'Brassica rapa / Raphanus sativus',
    cultivos: ['trigo', 'cebada', 'girasol', 'soja', 'maiz'],
    momento: 'Hasta 4 hojas verdaderas (antes de botón floral)',
    hrac: ['4', '5', '14', '27'],
    resistencias: ['Resistencia múltiple G9 + G2 (ALS) + G4 (2,4-D) en Bs. As. / La Pampa'],
    peligrosidad: 3, tipo: 'latifoliada',
    tip: 'Alta competencia temprana. Combinar al menos dos sitios de acción efectivos (ej. G14 + G5 o G27 + G5 en maíz; fluroxipir/diflufenican en fina).' },

  { id: 'senecio', nombre: 'Senecio', lat: 'Senecio madagascariensis / pampeanus',
    cultivos: ['trigo', 'cebada', 'soja'],
    momento: 'Planta activa menor a 5 cm, antes de elongación',
    hrac: ['4', '5', '14'],
    resistencias: ['G2 (ALS) muy frecuente en zona bonaerense'],
    peligrosidad: 3, tipo: 'latifoliada',
    tip: 'Clave en fina y barbechos otoñales. Ante resistencia ALS, rotar a auxinas (G4) o mezclas con PPO (G14) / PSII (G5).' },

  { id: 'commelina', nombre: 'Flor de Santa Lucía', lat: 'Commelina erecta',
    cultivos: ['soja', 'maiz', 'girasol'],
    momento: 'Plántulas de semilla o brotes ≤ 10 cm en barbecho',
    hrac: ['4', '14', '27'],
    resistencias: ['Tolerancia natural alta a G9 (Glifosato)'],
    peligrosidad: 2, tipo: 'latifoliada',
    tip: 'El glifosato solo no la controla. Usar 2,4-D + PPO (saflufenacil/flumioxazin) en barbecho o G27 (mesotriona/biciclopirona) en maíz.' },

  { id: 'sunchillo', nombre: 'Sunchillo', lat: 'Wedelia glauca',
    cultivos: ['soja', 'maiz', 'girasol', 'sorgo'],
    momento: 'Barbecho o pre-siembra en inicio de floración (máxima translocación a rizomas)',
    hrac: ['4', '27'],
    resistencias: ['Tolerante a G9 (Glifosato) por rizomas profundos'],
    peligrosidad: 2, tipo: 'latifoliada',
    tip: 'Perenne rizomatosa: aplicar auxinas selectivas (2,4-D / fluroxipir / clopiralid respetando carencia y rotación) o G27 en maíz.' },

  { id: 'cleome', nombre: 'Cleome / Poroto del diablo', lat: 'Cleome tucumanensis',
    cultivos: ['soja', 'maiz'],
    momento: 'Pre-emergencia o plántula ≤ 10 cm',
    hrac: ['14', '5', '27'],
    resistencias: ['Tolerancia parcial a G9 en plantas pasadas'],
    peligrosidad: 2, tipo: 'latifoliada',
    tip: 'Emergencia escalonada: difícil control en una sola pasada post-emergente. Clave sumar residual pre-emergente.' },

  { id: 'correhuela', nombre: 'Correhuela / Enredadera', lat: 'Convolvulus arvensis',
    cultivos: ['soja', 'girasol', 'maiz', 'trigo'],
    momento: 'Guías activas ≤ 15 cm en barbecho o macollaje de fina',
    hrac: ['4', '14'],
    resistencias: ['Tolerante a G9 (Glifosato)'],
    peligrosidad: 2, tipo: 'latifoliada',
    tip: 'En barbecho: 2,4-D + fluroxipir o saflufenacil. En trigo/maíz: fluroxipir + MCPA / 2,4-D en ventana selectiva.' },

  { id: 'verbena', nombre: 'Verbena', lat: 'Verbena bonariensis / litoralis',
    cultivos: ['soja', 'girasol', 'maiz'],
    momento: 'Plántula pequeña ≤ 5–8 cm en barbecho',
    hrac: ['4', '14', '22'],
    resistencias: ['Tolerancia moderada a G9 y G2 en plantas lignificadas'],
    peligrosidad: 1, tipo: 'latifoliada',
    tip: 'Fácil en estado chico con auxinas (2,4-D) + PPO o quemante (paraquat) en barbecho; evitar que lignifique.' },

  { id: 'cebollin', nombre: 'Cebollín / Ciperácea', lat: 'Cyperus rotundus / esculentus',
    cultivos: ['soja', 'maiz', 'girasol'],
    momento: 'Pre-emergencia o 3–5 hojas antes de tuberización',
    hrac: ['2', '15', '14'],
    resistencias: ['Tolerante a G9 por banco de tubérculos subterráneos'],
    peligrosidad: 2, tipo: 'latifoliada',
    tip: 'En maíz: halosulfurón (G2) post-emergente o S-metolacloro (G15) pre-emergente. En soja: sulfentrazone (G14) + S-metolacloro.' },
];

// ─────────────────────────────────────────────────────────────────────────────
// RECETAS SELECTIVAS REALES POR (MALEZA × CULTIVO × FASE)
// Nunca sugiere un herbicida fitotóxico para el cultivo activo.
// ─────────────────────────────────────────────────────────────────────────────

var ACTIVO_CATALOGO = {
  cletodim:      { nombre: 'Cletodim 12%',             dosis: 1.0,   unidad: 'L/ha',  formulacion: 'EC', sigla: 'EC', grupo: 'G1 (A)' },
  pinoxaden:     { nombre: 'Pinoxaden 5%',             dosis: 0.8,   unidad: 'L/ha',  formulacion: 'EC', sigla: 'EC', grupo: 'G1 (A)' },
  nicosulfuron:  { nombre: 'Nicosulfurón 75%',         dosis: 0.06,  unidad: 'kg/ha', formulacion: 'WG', sigla: 'WG', grupo: 'G2 (B)' },
  halosulfuron:  { nombre: 'Halosulfurón 75%',         dosis: 0.05,  unidad: 'kg/ha', formulacion: 'WG', sigla: 'WG', grupo: 'G2 (B)' },
  metsulfuron:   { nombre: 'Metsulfurón 60%',          dosis: 0.008, unidad: 'kg/ha', formulacion: 'WG', sigla: 'WG', grupo: 'G2 (B)' },
  d24:           { nombre: '2,4-D Colina/Amina 72%',   dosis: 1.0,   unidad: 'L/ha',  formulacion: 'SL', sigla: 'SL', grupo: 'G4 (O)' },
  fluroxipir:    { nombre: 'Fluroxipir 20%',           dosis: 0.7,   unidad: 'L/ha',  formulacion: 'EC', sigla: 'EC', grupo: 'G4 (O)' },
  atrazina:      { nombre: 'Atrazina 90% WG',          dosis: 1.5,   unidad: 'kg/ha', formulacion: 'WG', sigla: 'WG', grupo: 'G5 (C1)' },
  glufosinato:   { nombre: 'Glufosinato de amonio 20%',dosis: 2.0,   unidad: 'L/ha',  formulacion: 'SL', sigla: 'SL', grupo: 'G10 (H)' },
  saflufenacil:  { nombre: 'Saflufenacil 70% WG',      dosis: 0.05,  unidad: 'kg/ha', formulacion: 'WG', sigla: 'WG', grupo: 'G14 (E)' },
  sulfentrazone: { nombre: 'Sulfentrazone 50% SC',     dosis: 0.4,   unidad: 'L/ha',  formulacion: 'SC', sigla: 'SC', grupo: 'G14 (E)' },
  flumioxazin:   { nombre: 'Flumioxazin 48% SC',       dosis: 0.15,  unidad: 'L/ha',  formulacion: 'SC', sigla: 'SC', grupo: 'G14 (E)' },
  fomesafen:     { nombre: 'Fomesafén 25% SL',         dosis: 1.0,   unidad: 'L/ha',  formulacion: 'SL', sigla: 'SL', grupo: 'G14 (E)' },
  smetolacloro:  { nombre: 'S-Metolacloro 96% EC',     dosis: 1.2,   unidad: 'L/ha',  formulacion: 'EC', sigla: 'EC', grupo: 'G15 (K3)' },
  pyroxasulfone: { nombre: 'Pyroxasulfone 85% WG',     dosis: 0.12,  unidad: 'kg/ha', formulacion: 'WG', sigla: 'WG', grupo: 'G15 (K3)' },
  paraquat:      { nombre: 'Paraquat 27.6% SL',        dosis: 2.0,   unidad: 'L/ha',  formulacion: 'SL', sigla: 'SL', grupo: 'G22 (D)' },
  mesotriona:    { nombre: 'Mesotriona 48% SC',        dosis: 0.35,  unidad: 'L/ha',  formulacion: 'SC', sigla: 'SC', grupo: 'G27 (F2)' },
};

function _resolverRecetaSelectiva(m, cultKey, faseInfo) {
  var fase = (faseInfo && faseInfo.fase) || 'barbecho';
  var faltanDias = (faseInfo && typeof faseInfo.faltanDias === 'number') ? faseInfo.faltanDias : 20;
  var enCarenciaCorta = fase === 'barbecho' && faltanDias <= 10;

  // Gramíneas
  if (m.tipo === 'graminea') {
    if (m.id === 'ryegrass') {
      if (cultKey === 'trigo' || cultKey === 'cebada') {
        if (fase === 'pre') return { activo: ACTIVO_CATALOGO.pyroxasulfone, nota: 'Pre-emergente selectivo de fina (G15)' };
        if (fase === 'post') return { activo: ACTIVO_CATALOGO.pinoxaden, nota: 'Selectivo post-emergente en trigo/cebada (G1)' };
      }
      if (enCarenciaCorta && (cultKey === 'maiz' || cultKey === 'sorgo')) {
        return { activo: ACTIVO_CATALOGO.paraquat, nota: 'Quemante sin carencia previo a siembra de ' + (cultKey === 'maiz' ? 'maíz' : 'sorgo') };
      }
      return { activo: ACTIVO_CATALOGO.cletodim, nota: 'Barbecho / selectivo latifoliadas (G1 · respetar 7–10 d si sigue gramínea)' };
    }

    if (m.id === 'avena_fatua') {
      if (fase === 'pre') return { activo: ACTIVO_CATALOGO.pyroxasulfone, nota: 'Pre-emergente selectivo de fina (G15)' };
      return { activo: ACTIVO_CATALOGO.pinoxaden, nota: 'Post-emergente selectivo trigo/cebada (G1)' };
    }

    if (cultKey === 'maiz') {
      if (fase === 'pre') return { activo: ACTIVO_CATALOGO.smetolacloro, nota: 'Residual pre-emergente selectivo de maíz (G15)' };
      if (fase === 'post') {
        if (m.id === 'sorgo_alepo') return { activo: ACTIVO_CATALOGO.nicosulfuron, nota: 'Selectivo post-emergente de maíz (G2 · verificar tolerancia del híbrido)' };
        return { activo: ACTIVO_CATALOGO.mesotriona, nota: 'Post-emergente en maíz (G27 · combinar con atrazina en gramíneas chicas)' };
      }
      // Barbecho previo a maíz
      if (enCarenciaCorta) {
        return { activo: ACTIVO_CATALOGO.glufosinato, nota: 'Pre-siembra inmediata (<10 d a maíz): quemante sin residualidad fitotóxica' };
      }
      return { activo: ACTIVO_CATALOGO.smetolacloro, nota: 'Barbecho corto / pre-siembra maíz: residual G15 (+ quemante si hay nacidas)' };
    }

    if (cultKey === 'sorgo') {
      if (fase === 'barbecho' && enCarenciaCorta) return { activo: ACTIVO_CATALOGO.paraquat, nota: 'Pre-siembra inmediata a sorgo (sin carencia)' };
      return { activo: ACTIVO_CATALOGO.smetolacloro, nota: 'Pre-emergente selectivo en sorgo (exige semilla con antídoto fluxofenim)' };
    }

    // Soja / Girasol / sin cultivo
    if (fase === 'pre') return { activo: ACTIVO_CATALOGO.smetolacloro, nota: 'Residual pre-emergente selectivo (G15)' };
    return { activo: ACTIVO_CATALOGO.cletodim, nota: 'Selectivo post-emergente / barbecho (G1 · agregar MSO)' };
  }

  // Ciperácea (Cebollín)
  if (m.id === 'cebollin') {
    if (cultKey === 'maiz') return { activo: fase === 'post' ? ACTIVO_CATALOGO.halosulfuron : ACTIVO_CATALOGO.smetolacloro, nota: fase === 'post' ? 'Post-emergente selectivo en maíz (G2)' : 'Pre-emergente supresor en maíz (G15)' };
    if (cultKey === 'soja') return { activo: ACTIVO_CATALOGO.sulfentrazone, nota: 'Pre-emergente selectivo en soja (G14)' };
    return { activo: ACTIVO_CATALOGO.smetolacloro, nota: 'Supresión pre-emergente (G15)' };
  }

  // Latifoliadas por cultivo y fase
  if (cultKey === 'maiz') {
    if (fase === 'pre') return { activo: ACTIVO_CATALOGO.atrazina, nota: 'Pre-emergente base en maíz (G5 · combinar con S-Metolacloro G15)' };
    if (fase === 'post') return { activo: ACTIVO_CATALOGO.mesotriona, nota: 'Post-emergente selectivo en maíz (G27 · excelente sobre latifoliadas resistentes)' };
    // Barbecho a maíz
    if (enCarenciaCorta) {
      return { activo: ACTIVO_CATALOGO.saflufenacil, nota: 'Pre-siembra inmediata (<10 d a maíz): PPO quemante seguro antes de emerger' };
    }
    return { activo: ACTIVO_CATALOGO.atrazina, nota: 'Pre-siembra maíz: residual G5 (combinable con 2,4-D si faltan >10 días)' };
  }

  if (cultKey === 'soja') {
    if (fase === 'pre') return { activo: ACTIVO_CATALOGO.sulfentrazone, nota: 'Residual pre-emergente selectivo soja (G14)' };
    if (fase === 'post') return { activo: ACTIVO_CATALOGO.fomesafen, nota: 'Post-emergente selectivo en soja (G14 · malezas ≤ 10 cm)' };
    if (enCarenciaCorta) return { activo: ACTIVO_CATALOGO.paraquat, nota: 'Pre-siembra inmediata (<10 d a soja): evitar 2,4-D por carencia' };
    return { activo: ACTIVO_CATALOGO.flumioxazin, nota: 'Barbecho corto / pre-siembra soja (G14 · sumar auxina solo con ≥15 d de carencia)' };
  }

  if (cultKey === 'trigo' || cultKey === 'cebada') {
    if (fase === 'post') return { activo: ACTIVO_CATALOGO.fluroxipir, nota: 'Selectivo post-emergente en fina (G4 · supera resistencia ALS)' };
    return { activo: ACTIVO_CATALOGO.metsulfuron, nota: 'Barbecho / pre-siembra fina (G2 · rotar si hay resistencia ALS)' };
  }

  if (cultKey === 'girasol') {
    if (fase === 'pre') return { activo: ACTIVO_CATALOGO.sulfentrazone, nota: 'Pre-emergente selectivo de girasol (G14)' };
    if (enCarenciaCorta) return { activo: ACTIVO_CATALOGO.paraquat, nota: 'Pre-siembra inmediata (<10 d a girasol): nunca aplicar auxinas cerca de siembra' };
    return { activo: ACTIVO_CATALOGO.flumioxazin, nota: 'Barbecho / pre-siembra girasol (respetar carencia del marbete)' };
  }

  if (cultKey === 'sorgo') {
    if (fase === 'pre' || fase === 'post') return { activo: ACTIVO_CATALOGO.atrazina, nota: 'Selectivo en sorgo (G5 · pre o post temprana)' };
    return { activo: enCarenciaCorta ? ACTIVO_CATALOGO.paraquat : ACTIVO_CATALOGO.d24, nota: enCarenciaCorta ? 'Quemante inmediato previo a siembra' : 'Barbecho con auxina (>10 días antes de siembra)' };
  }

  // Fallback general (sin cultivo seleccionado)
  if (m.id === 'amaranto' || m.id === 'cleome') return { activo: ACTIVO_CATALOGO.sulfentrazone, nota: 'Residual PPO (G14)' };
  if (m.id === 'rama_negra' || m.id === 'commelina') return { activo: ACTIVO_CATALOGO.saflufenacil, nota: 'Quemante PPO (G14)' };
  return { activo: ACTIVO_CATALOGO.d24, nota: 'Auxina de barbecho (G4 · respetar carencia)' };
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS DE ESTADO DEL LOTE Y CONTEXTO
// ─────────────────────────────────────────────────────────────────────────────

function _ls(k) { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } }

function _loteActivo() {
  try {
    return (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  } catch (_) {
    return null;
  }
}

function _loteVal(data, keys) {
  data = data || {};
  for (var i = 0; i < keys.length; i++) {
    var v = data[keys[i]];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return '';
}

function _fechaPlanificada(data) {
  var plan = data && data.planificacionSiembra;
  if (!plan || typeof plan !== 'object') return '';
  for (var k in plan) {
    if (!Object.prototype.hasOwnProperty.call(plan, k)) continue;
    var v = plan[k];
    if (typeof v === 'string' && v) return v;
    if (v && typeof v === 'object') {
      if (v.fechaSiembraConf) return v.fechaSiembraConf;
      if (v.fechaSiembra) return v.fechaSiembra;
      if (v.fecha) return v.fecha;
    }
  }
  return '';
}

function _normCultivo(c) {
  var s = (c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (s.includes('maiz')) return 'maiz';
  if (s.includes('trigo')) return 'trigo';
  if (s.includes('cebada')) return 'cebada';
  if (s.includes('girasol')) return 'girasol';
  if (s.includes('sorgo')) return 'sorgo';
  if (s.includes('soja')) return 'soja';
  return null;
}

function _labelCultivo(k) {
  var m = { soja: 'Soja', maiz: 'Maíz', trigo: 'Trigo', cebada: 'Cebada', girasol: 'Girasol', sorgo: 'Sorgo' };
  return m[k] || 'Todos';
}

function _leerMapaPresentes(lote) {
  if (!lote || !lote.data || !lote.data.malezasPresentes || typeof lote.data.malezasPresentes !== 'object') {
    return {};
  }
  return lote.data.malezasPresentes;
}

function _sincronizarResumenLote(lote) {
  if (!lote) return;
  lote.data = lote.data || {};
  var mapa = _leerMapaPresentes(lote);
  var activas = [];
  Object.keys(mapa).forEach(function (id) {
    var st = mapa[id];
    if (!st || !st.nivel || st.nivel === 'ninguna') return;
    var m = MALEZAS.find(function (x) { return x.id === id; });
    if (!m) return;
    activas.push({
      id: m.id,
      nombre: m.nombre + (m.resistencias && m.resistencias.length ? ' resistente' : ''),
      nombreCorto: m.nombre,
      nivel: st.nivel,
      tamano: st.tamano || 'chica',
      peligrosidad: m.peligrosidad,
      hrac: m.hrac,
      fecha: st.fecha || new Date().toISOString().split('T')[0],
    });
  });
  // Sincroniza los 3 contratos del ecosistema (Monitoreo dashboard, Cultivares Match Score, MIM)
  lote.data.malezasLote = activas;
  lote.data.malezas = activas;
  if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
}

function _detectarHracUsadosEnLote(lote) {
  var counts = {};
  var textos = [];
  if (typeof window.amGetAplicacionesEjecutadas === 'function') {
    window.amGetAplicacionesEjecutadas(lote).forEach(function (r) {
      if (r && r._texto) textos.push(r._texto);
    });
  } else if (lote && lote.data) {
    var sources = [];
    if (lote.data.pulverizacion && Array.isArray(lote.data.pulverizacion.aplicaciones)) {
      sources = sources.concat(lote.data.pulverizacion.aplicaciones);
    }
    if (Array.isArray(lote.data.pulvHistorial)) sources = sources.concat(lote.data.pulvHistorial);
    if (Array.isArray(lote.data.aplicaciones)) sources = sources.concat(lote.data.aplicaciones);
    sources.forEach(function (r) {
      if (!r || r.ejecutada === false) return;
      textos.push((r.producto || '') + ' ' + (r.productos || '') + ' ' + (r.obs || '') + ' ' + (r.nota || ''));
    });
  }

  var patrones = [
    { g: '1',  re: /cletodim|haloxifop|quizalofop|pinoxaden|graminicida|accasa/i },
    { g: '2',  re: /metsulfur|clorimur|nicosulfur|halosulfur|imazetapir|diclosulam|als\b/i },
    { g: '4',  re: /2,4-d|2\.4-d|dicamba|mcpa|fluroxipir|picloram|clopiralid|hormonal/i },
    { g: '5',  re: /atrazina|metribuzin|terbutilazina|prometrina/i },
    { g: '9',  re: /glifosato|roundup|epsps/i },
    { g: '10', re: /glufosinato/i },
    { g: '14', re: /saflufenacil|sulfentrazone|flumioxazin|fomesafen|fomesafén|carfentrazone|ppo/i },
    { g: '15', re: /metolacloro|acetoclor|pyroxasulfone|dimetenamida/i },
    { g: '22', re: /paraquat|diquat/i },
    { g: '27', re: /mesotriona|biciclopirona|topramezone|isoxaflutole|tembotriona|hppd/i },
  ];

  textos.forEach(function (txt) {
    if (!txt) return;
    patrones.forEach(function (p) {
      if (p.re.test(txt)) counts[p.g] = (counts[p.g] || 0) + 1;
    });
  });
  return counts;
}

function _evalVentanaControl(cultKey, diasSiem) {
  if (diasSiem === null || !isFinite(diasSiem)) {
    return {
      fase: 'barbecho',
      faltanDias: 20,
      tone: 'info',
      ico: '📋',
      titulo: 'SIN FECHA DE SIEMBRA DEFINIDA',
      msg: 'Cargá la fecha de siembra en Planificación o registrá la siembra real para activar alertas exactas de carencia pre-siembra y ventanas post-emergentes.'
    };
  }

  var VENTANAS_CTRL = {
    soja:    { pre: { hasta: 5,  label: 'Pre-emergencia hasta VE (0–5 días post-siembra)' }, post: { desde: 10, hasta: 38, label: 'Post-emergencia V1–V4' } },
    maiz:    { pre: { hasta: 5,  label: 'Pre-emergencia (siembra a VE · 0–5 días)' },        post: { desde: 12, hasta: 45, label: 'Post-emergencia V2–V6' } },
    trigo:   { pre: { hasta: 10, label: 'Pre-emergencia (0–10 días)' },                       post: { desde: 18, hasta: 60, label: 'Macollaje Z21–Z31' } },
    cebada:  { pre: { hasta: 10, label: 'Pre-emergencia (0–10 días)' },                       post: { desde: 18, hasta: 55, label: 'Macollaje Z21–Z31' } },
    girasol: { pre: { hasta: 5,  label: 'Pre-emergencia (0–5 días)' },                        post: { desde: 12, hasta: 40, label: 'Post-emergencia V2–V4 ≤ 25 cm' } },
    sorgo:   { pre: { hasta: 5,  label: 'Pre-emergencia (0–5 días)' },                        post: { desde: 12, hasta: 40, label: 'Post-emergencia V2–V5' } },
  };
  var vv = VENTANAS_CTRL[cultKey] || VENTANAS_CTRL.soja;
  var cultNom = _labelCultivo(cultKey);

  // Fase 1: Barbecho / Pre-siembra (días negativos)
  if (diasSiem < 0) {
    var faltan = Math.abs(diasSiem);
    if (faltan <= 10) {
      return {
        fase: 'barbecho',
        faltanDias: faltan,
        tone: 'warn',
        ico: '⏳',
        titulo: 'PRE-SIEMBRA INMINENTE · FALTAN ' + faltan + ' DÍA' + (faltan === 1 ? '' : 'S') + ' PARA ' + cultNom.toUpperCase(),
        msg: 'Respetar carencias pre-siembra: evitar 2,4-D/Dicamba sin ventana de seguridad del marbete. Priorizar quemantes de contacto (paraquat/glufosinato/saflufenacil) + residuales selectivos de ' + cultNom + '.'
      };
    }
    return {
      fase: 'barbecho',
      faltanDias: faltan,
      tone: 'ok',
      ico: '🟢',
      titulo: 'BARBECHO CORTO ACTIVO · FALTAN ' + faltan + ' DÍAS PARA ' + cultNom.toUpperCase(),
      msg: 'Ventana óptima para llegar limpio a siembra: controlar malezas resistentes en roseta/plántula y planificar residuales pre-siembra selectivos de ' + cultNom + '.'
    };
  }

  // Fase 2: Pre-emergencia post-siembra
  if (diasSiem <= vv.pre.hasta) {
    return {
      fase: 'pre',
      faltanDias: 0,
      tone: 'ok',
      ico: '🟢',
      titulo: 'VENTANA PRE-EMERGENCIA ACTIVA · DÍA ' + diasSiem + ' POST-SIEMBRA',
      msg: vv.pre.label + '. Aplicar únicamente herbicidas pre-emergentes residuales selectivos de ' + cultNom + ' antes de la emergencia del cultivo.'
    };
  }

  // Fase 3: Post-emergencia
  if (diasSiem >= vv.post.desde && diasSiem <= vv.post.hasta) {
    return {
      fase: 'post',
      faltanDias: 0,
      tone: 'info',
      ico: '🔵',
      titulo: 'VENTANA POST-EMERGENCIA ACTIVA · DÍA ' + diasSiem,
      msg: vv.post.label + '. Controlar escapes con herbicidas selectivos post-emergentes de ' + cultNom + ' respetando tamaño máximo de maleza (≤ 10 cm).'
    };
  }

  // Intermedio emergencia -> post
  if (diasSiem < vv.post.desde) {
    var faltaPost = vv.post.desde - diasSiem;
    return {
      fase: 'pre',
      faltanDias: 0,
      tone: 'warn',
      ico: '🌱',
      titulo: 'CULTIVO EN EMERGENCIA · POST-EMERGENCIA EN ~' + faltaPost + ' DÍAS',
      msg: 'Evitar aplicaciones de contacto mientras emerge el cultivo. Monitorear escapes para entrar en ' + vv.post.label + '.'
    };
  }

  // Fase 4: Canopeo cerrado
  return {
    fase: 'cerrado',
    faltanDias: 0,
    tone: 'warn',
    ico: '⚠️',
    titulo: 'CANOPEO CERRADO · DÍA ' + diasSiem,
    msg: 'Las ventanas óptimas de control ya pasaron. Monitorear focos de escapes para evitar aporte al banco de semillas en la próxima campaña.'
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ESTADO UI Y RENDER PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────

var _cultFiltro = null;
var _tipoFiltro = 'todas'; // 'todas' | 'graminea' | 'latifoliada' | 'criticas' | 'presentes'
var _termBusqueda = '';
var _ctxActual = { cultKey: null, cultivo: '', diasSiem: null, faseInfo: null, lote: null };

function malezasParaCultivo(cultKey) {
  if (!cultKey) return MALEZAS;
  return MALEZAS.filter(function (m) {
    return m.cultivos.indexOf(cultKey) !== -1;
  });
}

function renderModulo() {
  var el = document.getElementById('mod-malezas');
  if (!el) return;

  var lote = _loteActivo();
  var data = (lote && lote.data) || {};
  var cultivo = _loteVal(data, ['cultivo', 'cultivoActual']) || _ls('am_siembra_cultivo') || (document.getElementById('s-cultivo') ? document.getElementById('s-cultivo').value : '');
  var cultKey = _normCultivo(cultivo);
  var etapa = _loteVal(data, ['fenologiaEtapa', 'etapaFenologica', 'etapaActual']) || _ls('am_fen_etapa_hoy') || '';
  var diasSiem = null;
  var fechaSiem = _loteVal(data, ['fechaSiembraReal', 'fechaSiembra']) || _fechaPlanificada(data) || _ls('am_siembra_fecha');
  if (fechaSiem) {
    var d = new Date(fechaSiem + 'T12:00:00');
    var h = new Date(); h.setHours(12, 0, 0, 0);
    if (!isNaN(d.getTime())) diasSiem = Math.round((h - d) / 86400000);
  }

  // Si el usuario no eligió otro filtro de cultivo manualmente, sincronizar con el lote activo
  if (_cultFiltro === null && cultKey) _cultFiltro = cultKey;
  var cultEval = _cultFiltro || cultKey;
  var faseInfo = _evalVentanaControl(cultEval, diasSiem);
  _ctxActual = { cultKey: cultEval, cultivo: cultivo, diasSiem: diasSiem, faseInfo: faseInfo, lote: lote };

  el.innerHTML =
    '<div class="mz-wrap">' +
      _htmlHeader(cultivo, etapa, diasSiem, lote && lote.nombre) +
      '<div id="mz-resumen-lote">' + _htmlResumenLote(lote) + '</div>' +
      _htmlVentana(faseInfo) +
      _htmlFiltros(cultEval, lote) +
      '<div id="mz-lista">' + _htmlLista(cultEval, lote, faseInfo) + '</div>' +
      '<div id="mz-rotacion">' + _htmlRotacion(lote) + '</div>' +
    '</div>';

  _initFiltros();
}

function _htmlHeader(cultivo, etapa, diasSiem, loteActivoNombre) {
  var loteNombre = loteActivoNombre || _ls('am_lote_nombre') || 'Lote Principal';
  var diaTxt = diasSiem === null ? '' : (diasSiem < 0 ? 'Faltan ' + Math.abs(diasSiem) + ' d' : 'Día ' + diasSiem);
  return (
    '<div class="mz-hdr">' +
      '<div>' +
        '<div class="module-title" style="margin-bottom:.15rem">🌿 Manejo Integrado de <em>Malezas</em></div>' +
        '<div class="module-subtitle">Relevamiento por lote · Ventanas selectivas por cultivo · Resistencias REM · Rotación HRAC</div>' +
      '</div>' +
      '<div class="mz-hdr-pills">' +
        (cultivo ? '<span class="mz-pill mz-pill-green">🌾 ' + _esc(cultivo) + '</span>' : '') +
        (etapa ? '<span class="mz-pill">🌱 ' + _esc(etapa) + '</span>' : '') +
        (diaTxt ? '<span class="mz-pill mz-pill-amber">📅 ' + _esc(diaTxt) + '</span>' : '') +
        '<span id="mod-lote-badge-malezas" class="mz-pill">📂 ' + _esc(loteNombre) + '</span>' +
      '</div>' +
    '</div>'
  );
}

function _htmlResumenLote(lote) {
  var mapa = _leerMapaPresentes(lote);
  var activas = [];
  var altas = 0;
  var pasadas = 0;
  var resistentes = 0;

  Object.keys(mapa).forEach(function (id) {
    var st = mapa[id];
    if (!st || !st.nivel || st.nivel === 'ninguna') return;
    var m = MALEZAS.find(function (x) { return x.id === id; });
    if (!m) return;
    activas.push({ m: m, st: st });
    if (st.nivel === 'alta') altas++;
    if (st.tamano === 'pasada') pasadas++;
    if (m.resistencias && m.resistencias.length) resistentes++;
  });

  var loteNom = (lote && lote.nombre) || 'este lote';
  if (!activas.length) {
    return (
      '<div class="mz-summary-bar is-empty">' +
        '<div class="mz-sum-left">' +
          '<span class="mz-sum-ico">🔎</span>' +
          '<div>' +
            '<strong>Sin malezas marcadas en ' + _esc(loteNom) + '</strong>' +
            '<span>Marcá las especies que encontraste en tu recorrida (Foco / Media / Alta) para armar el tanque combinado y sincronizar Monitoreo y Cultivares.</span>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  var nombresTxt = activas.slice(0, 4).map(function (x) { return x.m.nombre; }).join(' · ') + (activas.length > 4 ? ' +' + (activas.length - 4) : '');
  return (
    '<div class="mz-summary-bar is-active">' +
      '<div class="mz-sum-left">' +
        '<span class="mz-sum-count">' + activas.length + '</span>' +
        '<div>' +
          '<strong>' + activas.length + ' maleza' + (activas.length === 1 ? '' : 's') + ' activa' + (activas.length === 1 ? '' : 's') + ' en ' + _esc(loteNom) + '</strong>' +
          '<span>' + _esc(nombresTxt) +
            (altas ? ' · 🔴 ' + altas + ' presión alta' : '') +
            (pasadas ? ' · 📏 ' + pasadas + ' pasada' + (pasadas === 1 ? '' : 's') + ' (>10 cm)' : '') +
            (resistentes ? ' · ⚠️ ' + resistentes + ' con resistencia REM' : '') +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="mz-sum-actions">' +
        '<button type="button" class="btn btn-p btn-sm" onclick="window.mzArmarTanqueLote()">⚡ Armar tanque (' + activas.length + ')</button>' +
        '<button type="button" class="btn btn-s btn-sm" onclick="window.mzGuardarRelevamientoBitacora()">📝 Relevamiento a Bitácora</button>' +
      '</div>' +
    '</div>'
  );
}

function _htmlVentana(faseInfo) {
  if (!faseInfo) return '';
  return (
    '<div class="mz-ventana is-' + faseInfo.tone + '">' +
      '<div class="mz-ventana-ttl">' + faseInfo.ico + ' ' + _esc(faseInfo.titulo) + '</div>' +
      '<div class="mz-ventana-msg">' + _esc(faseInfo.msg) + '</div>' +
    '</div>'
  );
}

function _htmlFiltros(cultKey, lote) {
  var mapa = _leerMapaPresentes(lote);
  var nActivas = Object.keys(mapa).filter(function (k) { return mapa[k] && mapa[k].nivel && mapa[k].nivel !== 'ninguna'; }).length;

  var cultOpts = [
    { v: '',        label: 'Todos los cultivos' },
    { v: 'maiz',    label: '🌽 Maíz' },
    { v: 'soja',    label: '🟡 Soja' },
    { v: 'trigo',   label: '🌾 Trigo' },
    { v: 'cebada',  label: '🟤 Cebada' },
    { v: 'girasol', label: '🌻 Girasol' },
    { v: 'sorgo',   label: '🔴 Sorgo' },
  ].map(function (o) {
    return '<option value="' + o.v + '"' + ((cultKey || '') === o.v ? ' selected' : '') + '>' + o.label + '</option>';
  }).join('');

  return (
    '<div class="mz-filter-bar">' +
      '<select id="mz-fil-cultivo" class="form-inp mz-sel-cult">' + cultOpts + '</select>' +
      '<div class="mz-chip-row">' +
        '<button type="button" id="mz-fil-todas"     onclick="mzFiltrar(\'todas\')"       class="mz-tipo-btn' + (_tipoFiltro === 'todas' ? ' mz-active' : '') + '">Todas</button>' +
        '<button type="button" id="mz-fil-presentes" onclick="mzFiltrar(\'presentes\')"   class="mz-tipo-btn mz-btn-pres' + (_tipoFiltro === 'presentes' ? ' mz-active' : '') + '">📌 En este lote (' + nActivas + ')</button>' +
        '<button type="button" id="mz-fil-criticas"  onclick="mzFiltrar(\'criticas\')"    class="mz-tipo-btn' + (_tipoFiltro === 'criticas' ? ' mz-active' : '') + '">🚨 Críticas</button>' +
        '<button type="button" id="mz-fil-gram"      onclick="mzFiltrar(\'graminea\')"    class="mz-tipo-btn' + (_tipoFiltro === 'graminea' ? ' mz-active' : '') + '">🌾 Gramíneas</button>' +
        '<button type="button" id="mz-fil-lati"      onclick="mzFiltrar(\'latifoliada\')" class="mz-tipo-btn' + (_tipoFiltro === 'latifoliada' ? ' mz-active' : '') + '">🌿 Latifoliadas</button>' +
      '</div>' +
      '<input id="mz-buscar" type="text" class="form-inp mz-search" placeholder="🔍 Buscar maleza, científico o grupo HRAC..." value="' + _esc(_termBusqueda) + '" oninput="mzBuscar(this.value)">' +
    '</div>'
  );
}

function _htmlLista(cultKey, lote, faseInfo) {
  var lista = malezasParaCultivo(cultKey || null);
  var mapa = _leerMapaPresentes(lote);

  if (_tipoFiltro === 'graminea' || _tipoFiltro === 'latifoliada') {
    lista = lista.filter(function (m) { return m.tipo === _tipoFiltro; });
  } else if (_tipoFiltro === 'criticas') {
    lista = lista.filter(function (m) { return m.peligrosidad >= 3; });
  } else if (_tipoFiltro === 'presentes') {
    lista = lista.filter(function (m) { return mapa[m.id] && mapa[m.id].nivel && mapa[m.id].nivel !== 'ninguna'; });
  }

  if (_termBusqueda) {
    var t = _termBusqueda.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    lista = lista.filter(function (m) {
      var hay = (m.nombre + ' ' + m.lat + ' ' + (m.resistencias || []).join(' ') + ' ' + (m.hrac || []).map(function (h) { return (HRAC_LABELS[h] && HRAC_LABELS[h].label) || h; }).join(' '))
        .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return hay.includes(t);
    });
  }

  if (!lista.length) {
    return '<div class="mz-empty">' + (_tipoFiltro === 'presentes' ? 'Todavía no marcaste malezas presentes en este lote. Volvé a "Todas" y tocá Foco / Media / Alta en las especies que detectaste.' : 'Sin malezas para los filtros seleccionados.') + '</div>';
  }

  // Ordenar: primero las marcadas presentes en el lote, luego por peligrosidad descendente
  var pesoNivel = { alta: 3, media: 2, foco: 1, ninguna: 0 };
  lista = lista.slice().sort(function (a, b) {
    var pa = pesoNivel[(mapa[a.id] && mapa[a.id].nivel) || 'ninguna'] || 0;
    var pb = pesoNivel[(mapa[b.id] && mapa[b.id].nivel) || 'ninguna'] || 0;
    if (pb !== pa) return pb - pa;
    return (b.peligrosidad || 0) - (a.peligrosidad || 0);
  });

  var gram = lista.filter(function (m) { return m.tipo === 'graminea'; });
  var lati = lista.filter(function (m) { return m.tipo === 'latifoliada'; });

  var html = '';
  if (gram.length) html += _sectionHTML('🌾 Gramíneas (' + gram.length + ')', gram, cultKey, mapa, faseInfo);
  if (lati.length) html += _sectionHTML('🌿 Latifoliadas y Ciperáceas (' + lati.length + ')', lati, cultKey, mapa, faseInfo);
  return html;
}

function _sectionHTML(titulo, lista, cultKey, mapa, faseInfo) {
  var html = '<div class="mz-sec-ttl">' + titulo + '</div><div class="mz-grid">';
  lista.forEach(function (m) {
    var pLabel = ['', 'Baja', 'Media', 'Alta'][m.peligrosidad] || 'Alta';
    var pCls = ['', 'is-baja', 'is-media', 'is-alta'][m.peligrosidad] || 'is-alta';
    var st = mapa[m.id] || { nivel: 'ninguna', tamano: 'chica' };
    var esActiva = st.nivel && st.nivel !== 'ninguna';
    var receta = _resolverRecetaSelectiva(m, cultKey, faseInfo);

    var hracBadges = (m.hrac || []).map(function (h) {
      var hInfo = HRAC_LABELS[h] || { code: 'G' + h, color: '#9ca3af', desc: '' };
      return '<span class="mz-hrac-chip" style="--hcol:' + hInfo.color + '" title="' + _esc(hInfo.desc) + '">' + _esc(hInfo.code) + '</span>';
    }).join('');

    var resBadges = (m.resistencias || []).map(function (r) {
      return '<span class="mz-res-chip">⚠️ ' + _esc(r) + '</span>';
    }).join('');

    html +=
      '<div class="mz-card' + (esActiva ? ' is-present is-lvl-' + st.nivel : '') + '" data-mz-id="' + _esc(m.id) + '">' +
        '<div class="mz-card-top">' +
          '<div class="mz-card-names">' +
            '<div class="mz-name">' + _esc(m.nombre) + '</div>' +
            '<div class="mz-lat">' + _esc(m.lat) + '</div>' +
          '</div>' +
          '<span class="mz-pelig ' + pCls + '">' + '★'.repeat(m.peligrosidad) + ' ' + pLabel + '</span>' +
        '</div>' +

        // Relevamiento rápido 1 clic
        '<div class="mz-scout-bar">' +
          '<span class="mz-scout-lbl">En lote:</span>' +
          '<div class="mz-scout-btns">' +
            '<button type="button" class="mz-lvl-btn' + (st.nivel === 'ninguna' ? ' active' : '') + '" onclick="mzMarcarPresencia(\'' + _esc(m.id) + '\',\'ninguna\')">No vista</button>' +
            '<button type="button" class="mz-lvl-btn is-foco' + (st.nivel === 'foco' ? ' active' : '') + '" onclick="mzMarcarPresencia(\'' + _esc(m.id) + '\',\'foco\')">🟡 Foco</button>' +
            '<button type="button" class="mz-lvl-btn is-media' + (st.nivel === 'media' ? ' active' : '') + '" onclick="mzMarcarPresencia(\'' + _esc(m.id) + '\',\'media\')">🟠 Media</button>' +
            '<button type="button" class="mz-lvl-btn is-alta' + (st.nivel === 'alta' ? ' active' : '') + '" onclick="mzMarcarPresencia(\'' + _esc(m.id) + '\',\'alta\')">🔴 Alta</button>' +
          '</div>' +
          (esActiva
            ? '<button type="button" class="mz-size-btn' + (st.tamano === 'pasada' ? ' is-pasada' : '') + '" onclick="mzToggleTamano(\'' + _esc(m.id) + '\')" title="Cambiar estado fenológico de la maleza">' +
                (st.tamano === 'pasada' ? '📏 >10 cm (pasada)' : '📏 ≤10 cm (en tiempo)') +
              '</button>'
            : '') +
        '</div>' +

        '<div class="mz-meta-row">⏰ <strong>Momento:</strong> ' + _esc(m.momento) + '</div>' +
        '<div class="mz-hrac-row"><span class="mz-row-k">Modos sugeridos:</span> ' + hracBadges + '</div>' +
        (resBadges ? '<div class="mz-res-row">' + resBadges + '</div>' : '') +

        '<div class="mz-receta-box">' +
          '<div class="mz-receta-k">🎯 Opción selectiva' + (cultKey ? ' (' + _esc(_labelCultivo(cultKey)) + ')' : '') + ':</div>' +
          '<div class="mz-receta-v"><strong>' + _esc(receta.activo.nombre) + '</strong> (' + receta.activo.dosis + ' ' + receta.activo.unidad + ' · ' + _esc(receta.activo.grupo) + ') — ' + _esc(receta.nota) + '</div>' +
        '</div>' +

        '<div class="mz-tip">💡 ' + _esc(m.tip) + '</div>' +

        '<div class="mz-card-foot">' +
          '<button type="button" class="btn btn-s btn-sm" onclick="window.mzRegistrarEnBitacora&&window.mzRegistrarEnBitacora(\'' + _esc(m.id) + '\')">📝 Bitácora</button>' +
          '<button type="button" class="btn btn-p btn-sm" onclick="window.mzEnviarAPulverizacion&&window.mzEnviarAPulverizacion(\'' + _esc(m.id) + '\')">💦 Enviar a Caldo</button>' +
        '</div>' +
      '</div>';
  });
  html += '</div>';
  return html;
}

function _htmlRotacion(lote) {
  var usados = _detectarHracUsadosEnLote(lote);
  var totalUsados = Object.keys(usados).length;
  var grupos = Object.keys(HRAC_LABELS);

  var html =
    '<div class="mz-rot-card">' +
      '<div class="mz-rot-hdr">' +
        '<div>' +
          '<div class="mz-rot-ttl">🔄 Radar de Rotación de Modos de Acción HRAC (Oficial)</div>' +
          '<div class="mz-rot-sub">' +
            (totalUsados > 0
              ? 'Cruzado automáticamente con las aplicaciones registradas en ' + _esc((lote && lote.nombre) || 'este lote') + ': evitá repetir grupos marcados en ámbar/rojo.'
              : 'Rotá entre grupos HRAC distintos entre barbecho, pre-emergencia y post-emergencia para frenar resistencias. Al registrar aplicaciones en Pulverización, este radar marcará los grupos ya usados.') +
          '</div>' +
        '</div>' +
        (totalUsados > 0 ? '<span class="mz-pill mz-pill-amber">⚠️ ' + totalUsados + ' grupo(s) usado(s)</span>' : '<span class="mz-pill mz-pill-green">✅ Todos libres</span>') +
      '</div>' +
      '<div class="mz-rot-grid">';

  grupos.forEach(function (h) {
    var info = HRAC_LABELS[h];
    var n = usados[h] || 0;
    var stCls = n >= 2 ? 'is-repetido' : n === 1 ? 'is-usado' : 'is-libre';
    var stBadge = n >= 2 ? '🚨 Repetido (' + n + 'x)' : n === 1 ? '⚠️ Usado (1x)' : '✓ Libre';
    html +=
      '<div class="mz-rot-item ' + stCls + '" style="--hcol:' + info.color + '">' +
        '<div class="mz-rot-item-top">' +
          '<span class="mz-rot-code">' + _esc(info.label) + '</span>' +
          '<span class="mz-rot-st">' + stBadge + '</span>' +
        '</div>' +
        '<div class="mz-rot-desc">' + _esc(info.desc) + '</div>' +
      '</div>';
  });

  html +=
      '</div>' +
      '<div class="mz-rot-foot">📚 Clasificación HRAC Global vigente (código numérico + ex-letra) · Red de Manejo de Plagas (REM Aapresid) · INTA.</div>' +
    '</div>';
  return html;
}

// ─────────────────────────────────────────────────────────────────────────────
// INTERACCIONES Y RELEVAMIENTO
// ─────────────────────────────────────────────────────────────────────────────

function _refrescarVistaParcial() {
  var lote = _loteActivo();
  var cultEval = _cultFiltro || _ctxActual.cultKey;
  var faseInfo = _evalVentanaControl(cultEval, _ctxActual.diasSiem);
  _ctxActual.cultKey = cultEval;
  _ctxActual.faseInfo = faseInfo;
  _ctxActual.lote = lote;

  var resEl = document.getElementById('mz-resumen-lote');
  if (resEl) resEl.innerHTML = _htmlResumenLote(lote);

  var mapa = _leerMapaPresentes(lote);
  var nAct = Object.keys(mapa).filter(function (k) { return mapa[k] && mapa[k].nivel && mapa[k].nivel !== 'ninguna'; }).length;
  var btnPres = document.getElementById('mz-fil-presentes');
  if (btnPres) btnPres.textContent = '📌 En este lote (' + nAct + ')';

  var listaEl = document.getElementById('mz-lista');
  if (listaEl) listaEl.innerHTML = _htmlLista(cultEval, lote, faseInfo);

  var rotEl = document.getElementById('mz-rotacion');
  if (rotEl) rotEl.innerHTML = _htmlRotacion(lote);
}

function _initFiltros() {
  var selCult = document.getElementById('mz-fil-cultivo');
  if (selCult) {
    selCult.onchange = function () {
      _cultFiltro = selCult.value || '';
      var faseInfo = _evalVentanaControl(_cultFiltro || null, _ctxActual.diasSiem);
      _ctxActual.cultKey = _cultFiltro || null;
      _ctxActual.faseInfo = faseInfo;
      var ventEl = document.querySelector('#mod-malezas .mz-ventana');
      if (ventEl) ventEl.outerHTML = _htmlVentana(faseInfo);
      _refrescarVistaParcial();
    };
  }
}

window.mzFiltrar = function (tipo) {
  _tipoFiltro = tipo || 'todas';
  document.querySelectorAll('#mod-malezas .mz-tipo-btn').forEach(function (b) { b.classList.remove('mz-active'); });
  var mapId = { todas: 'todas', presentes: 'presentes', criticas: 'criticas', graminea: 'gram', latifoliada: 'lati' };
  var btn = document.getElementById('mz-fil-' + (mapId[_tipoFiltro] || 'todas'));
  if (btn) btn.classList.add('mz-active');
  _refrescarVistaParcial();
};

window.mzBuscar = function (term) {
  _termBusqueda = term || '';
  _refrescarVistaParcial();
};

window.mzMarcarPresencia = function (malezaId, nivel) {
  var lote = _loteActivo();
  if (!lote) {
    if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote activo para registrar malezas', 'warn');
    return;
  }
  lote.data = lote.data || {};
  lote.data.malezasPresentes = lote.data.malezasPresentes || {};
  if (nivel === 'ninguna') {
    delete lote.data.malezasPresentes[malezaId];
  } else {
    var prev = lote.data.malezasPresentes[malezaId] || {};
    lote.data.malezasPresentes[malezaId] = {
      nivel: nivel,
      tamano: prev.tamano || 'chica',
      fecha: new Date().toISOString().split('T')[0],
    };
  }
  _sincronizarResumenLote(lote);
  _refrescarVistaParcial();
};

window.mzToggleTamano = function (malezaId) {
  var lote = _loteActivo();
  if (!lote || !lote.data || !lote.data.malezasPresentes || !lote.data.malezasPresentes[malezaId]) return;
  var cur = lote.data.malezasPresentes[malezaId];
  cur.tamano = cur.tamano === 'pasada' ? 'chica' : 'pasada';
  _sincronizarResumenLote(lote);
  _refrescarVistaParcial();
};

window.mzEnviarAPulverizacion = function (malezaId) {
  var m = MALEZAS.find(function (x) { return x.id === malezaId; });
  if (!m) return;
  var lote = _loteActivo();
  var cultKey = _ctxActual.cultKey || _normCultivo(lote && lote.data && (lote.data.cultivo || lote.data.cultivoActual));
  var rec = _resolverRecetaSelectiva(m, cultKey, _ctxActual.faseInfo);
  var elegido = rec.activo;

  if (typeof window.pulvPrepararOrdenRapida === 'function') {
    window.pulvPrepararOrdenRapida({
      tipo: 'herbicida',
      productoNombre: elegido.nombre + ' — ' + m.nombre,
      dosis: elegido.dosis,
      unidad: elegido.unidad || 'L/ha',
      formulacion: elegido.formulacion || 'SL',
      sigla: elegido.sigla || 'SL',
      grupo: elegido.grupo || ''
    });
  } else if (typeof window.switchMod === 'function') {
    window.switchMod('pulverizacion');
  }
};

window.mzArmarTanqueLote = function () {
  var lote = _loteActivo();
  var mapa = _leerMapaPresentes(lote);
  var ids = Object.keys(mapa).filter(function (k) { return mapa[k] && mapa[k].nivel && mapa[k].nivel !== 'ninguna'; });
  if (!ids.length) {
    if (typeof window.amToast === 'function') window.amToast('Marcá al menos una maleza presente en el lote', 'warn');
    return;
  }
  var cultKey = _ctxActual.cultKey || _normCultivo(lote && lote.data && (lote.data.cultivo || lote.data.cultivoActual));
  var vistos = {};
  var ordenes = [];
  ids.forEach(function (id) {
    var m = MALEZAS.find(function (x) { return x.id === id; });
    if (!m) return;
    var rec = _resolverRecetaSelectiva(m, cultKey, _ctxActual.faseInfo);
    if (!vistos[rec.activo.nombre]) {
      vistos[rec.activo.nombre] = { activo: rec.activo, targets: [m.nombre] };
      ordenes.push(vistos[rec.activo.nombre]);
    } else {
      vistos[rec.activo.nombre].targets.push(m.nombre);
    }
  });

  if (typeof window.pulvPrepararOrdenRapida === 'function') {
    ordenes.forEach(function (o, idx) {
      setTimeout(function () {
        window.pulvPrepararOrdenRapida({
          tipo: 'herbicida',
          reemplazar: idx === 0,
          productoNombre: o.activo.nombre + ' — ' + o.targets.join(', '),
          dosis: o.activo.dosis,
          unidad: o.activo.unidad || 'L/ha',
          formulacion: o.activo.formulacion || 'SL',
          sigla: o.activo.sigla || 'SL',
          grupo: o.activo.grupo || ''
        });
      }, idx * 80);
    });
    if (typeof window.amToast === 'function') {
      window.amToast('⚡ Tanque combinado con ' + ordenes.length + ' activo(s) selectivo(s) enviado a Pulverización', 'ok');
    }
  }
};

window.mzRegistrarEnBitacora = function (malezaId) {
  var m = MALEZAS.find(function (x) { return x.id === malezaId; });
  if (!m) return;
  var lote = _loteActivo();
  var st = _leerMapaPresentes(lote)[malezaId];
  var hracTxt = (m.hrac || []).map(function (h) { return (HRAC_LABELS[h] && HRAC_LABELS[h].code) || h; }).join(', ');
  var presTxt = st && st.nivel && st.nivel !== 'ninguna' ? ' · Presión: ' + st.nivel.toUpperCase() + ' (' + (st.tamano === 'pasada' ? '>10 cm' : '≤10 cm') + ')' : '';
  var nota = 'Maleza detectada: ' + m.nombre + ' (' + m.lat + ')' + presTxt + ' · Control sugerido: ' + m.momento + ' · Modos HRAC: ' + hracTxt;
  if (typeof window.amBitacoraAgregar === 'function') {
    window.amBitacoraAgregar({
      tipo: 'incidencia',
      nota: nota,
      quick: {
        estado: 'Regular',
        stand: 'Bueno',
        malezas: (st && st.nivel === 'alta') ? 'Infestación alta' : 'Presencia media/alta',
        sanidad: 'Monitorear',
        agua: 'Adecuada',
        prioridad: (m.peligrosidad >= 3 || (st && st.nivel === 'alta')) ? 'Alta' : 'Atencion'
      },
      extra: { malezaId: m.id, hrac: m.hrac, presencia: st || null }
    });
    if (typeof window.amToast === 'function') window.amToast('Maleza registrada en Bitácora del lote', 'ok');
  }
};

window.mzGuardarRelevamientoBitacora = function () {
  var lote = _loteActivo();
  var mapa = _leerMapaPresentes(lote);
  var items = [];
  Object.keys(mapa).forEach(function (id) {
    var st = mapa[id];
    if (!st || !st.nivel || st.nivel === 'ninguna') return;
    var m = MALEZAS.find(function (x) { return x.id === id; });
    if (m) items.push(m.nombre + ' [' + st.nivel.toUpperCase() + ', ' + (st.tamano === 'pasada' ? '>10 cm' : '≤10 cm') + ']');
  });
  if (!items.length) {
    if (typeof window.amToast === 'function') window.amToast('Marcá al menos una maleza antes de registrar el relevamiento', 'warn');
    return;
  }
  if (typeof window.amBitacoraAgregar === 'function') {
    window.amBitacoraAgregar({
      tipo: 'recorrida',
      nota: 'Relevamiento MIM (' + items.length + ' especies): ' + items.join(' · '),
      quick: {
        estado: 'Regular',
        stand: 'Sin evaluar',
        malezas: items.length >= 3 ? 'Infestación alta' : 'Presencia media/alta',
        sanidad: 'Sin evaluar',
        agua: 'Sin evaluar',
        prioridad: 'Alta',
        origenObservacion: 'malezas'
      },
      extra: { relevamientoMalezas: mapa }
    });
    if (typeof window.amToast === 'function') window.amToast('📝 Relevamiento de ' + items.length + ' malezas guardado en Bitácora', 'ok');
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// UTILIDADES E INIT
// ─────────────────────────────────────────────────────────────────────────────

function _esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

window.malezasRender = renderModulo;
window.mzResolverRecetaSelectiva = _resolverRecetaSelectiva;
document.addEventListener('am:malezas-activado', renderModulo);

})(); // fin malezas.js v2.0
