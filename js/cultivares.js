// ════════════════════════════════════════════════════════
// AGROMOTOR — cultivares.js (v2 Decision Engine)
// DB RECSO/RET-INASE/INTA 2025-26 · Match por Lote (ENSO + Agua + Malezas)
// Estrategia Multi-Cultivar (Mix de GMs) · Cultivar Propio
// Planificador Único de Densidad, Sembradora y Bolsas (ReTAA + Lote)
// ════════════════════════════════════════════════════════

(function() {
  window.AM = window.AM || {};
  window.AM.cultivares = {};

  function _el(id) { return (typeof document !== 'undefined' && document.getElementById) ? document.getElementById(id) : null; }
  function _val(id) { const e = _el(id); return e ? e.value : ''; }
  function _esc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function _escJs(s) { return String(s == null ? '' : s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"); }
  function _norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

const CV_ZONAS = {
  pampeana_norte: {
    label: 'Pampeana Norte',
    desc: 'Sur de Santa Fe, Este de Córdoba, Norte de Buenos Aires · Zona núcleo',
    latMin: -35, latMax: -29,
    cultivos: {
      Soja:    { gms: ['III corto','III largo','IV corto','IV largo','V corto'],
                 ventana: { primera:'15-sep al 15-nov', segunda:'20-nov al 20-dic', temprana:'1-sep al 14-sep', tardia:'16-dic al 10-ene' },
                 gmPorTipo: { primera:['IV corto','IV largo'], segunda:['III corto','III largo','IV corto'], temprana:['III corto','III largo'], tardia:['V corto','IV largo'] },
                 gmPorAmbiente: { alto:['III corto','III largo','IV corto'], medio:['IV corto','IV largo'], bajo:['IV largo','V corto'] } },
      Maíz:   { gms: ['Precoz','Intermedio','Tardío'],
                 ventana: { primera:'15-sep al 15-oct', segunda:'15-oct al 15-nov', temprana:'1-sep al 14-sep', tardia:'16-nov al 15-dic' },
                 gmPorTipo: { primera:['Intermedio','Tardío'], segunda:['Precoz','Intermedio'], temprana:['Precoz'], tardia:['Intermedio','Precoz'] },
                 gmPorAmbiente: { alto:['Tardío','Intermedio'], medio:['Intermedio'], bajo:['Precoz','Intermedio'] } },
      Trigo:  { gms: ['Subregión IV','Subregión V','Subregión III'],
                 ventana: { primera:'10-jun al 10-jul', segunda:'11-jul al 31-jul', temprana:'1-jun al 9-jun', tardia:'1-ago al 31-ago' },
                 gmPorTipo: { primera:['Subregión III','Subregión IV'], segunda:['Subregión IV','Subregión V'], temprana:['Subregión V','Subregión IV'], tardia:['Subregión IV'] },
                 gmPorAmbiente: { alto:['Subregión III','Subregión IV'], medio:['Subregión IV'], bajo:['Subregión V'] } },
      Girasol:{ gms: ['Precoz','Intermedio'],
                 ventana: { primera:'1-oct al 15-nov', segunda:'16-nov al 10-dic', temprana:'15-sep al 30-sep', tardia:'16-nov al 30-nov' },
                 gmPorTipo: { primera:['Intermedio'], segunda:['Precoz'], temprana:['Precoz'], tardia:['Precoz'] },
                 gmPorAmbiente: { alto:['Intermedio'], medio:['Intermedio'], bajo:['Precoz'] } },
    }
  },
  pampeana_sur: {
    label: 'Pampeana Sur',
    desc: 'Centro y Sur de Buenos Aires · La Pampa norte',
    latMin: -39, latMax: -35,
    cultivos: {
      Soja:   { gms: ['II largo','III corto','III largo','IV corto'],
                ventana: { primera:'1-nov al 20-dic', segunda:'15-nov al 31-dic', temprana:'15-oct al 31-oct', tardia:'21-dic al 15-ene' },
                gmPorTipo: { primera:['III corto','III largo'], segunda:['II largo','III corto'], temprana:['II largo','III corto'], tardia:['IV corto'] },
                gmPorAmbiente: { alto:['III corto','III largo'], medio:['III corto','III largo'], bajo:['II largo','III corto'] } },
      Maíz:  { gms: ['Precoz','Intermedio'],
                ventana: { primera:'1-oct al 31-oct', segunda:'1-nov al 20-nov', temprana:'15-sep al 30-sep', tardia:'1-nov al 20-nov' },
                gmPorTipo: { primera:['Precoz','Intermedio'], segunda:['Precoz'], temprana:['Precoz'], tardia:['Precoz'] },
                gmPorAmbiente: { alto:['Intermedio'], medio:['Precoz','Intermedio'], bajo:['Precoz'] } },
      Trigo: { gms: ['Subregión II','Subregión III'],
                ventana: { primera:'1-jun al 30-jun', segunda:'1-jul al 31-jul', temprana:'15-may al 31-may', tardia:'1-ago al 15-ago' },
                gmPorTipo: { primera:['Subregión II'], segunda:['Subregión II','Subregión III'], temprana:['Subregión III'], tardia:['Subregión II'] },
                gmPorAmbiente: { alto:['Subregión II'], medio:['Subregión II'], bajo:['Subregión III'] } },
      Girasol:{ gms: ['Precoz','Intermedio'],
                 ventana: { primera:'15-oct al 15-nov', segunda:'16-nov al 30-nov', temprana:'1-oct al 14-oct', tardia:'1-dic al 15-dic' },
                 gmPorTipo: { primera:['Intermedio'], segunda:['Precoz'], temprana:['Precoz'], tardia:['Precoz'] },
                 gmPorAmbiente: { alto:['Intermedio'], medio:['Precoz','Intermedio'], bajo:['Precoz'] } },
    }
  },
  nea: {
    label: 'NEA / Litoral',
    desc: 'Entre Ríos, Corrientes, Misiones · Norte húmedo',
    latMin: -32, latMax: -27,
    cultivos: {
      Soja:   { gms: ['IV largo','V corto','V largo','VI corto'],
                ventana: { primera:'15-oct al 30-nov', segunda:'1-dic al 10-ene', temprana:'1-oct al 14-oct', tardia:'11-ene al 31-ene' },
                gmPorTipo: { primera:['V corto','V largo','IV largo'], segunda:['IV largo','V corto'], temprana:['IV largo','V corto'], tardia:['V largo','VI corto'] },
                gmPorAmbiente: { alto:['V largo','VI corto'], medio:['V corto','V largo'], bajo:['IV largo','V corto'] } },
      Maíz:  { gms: ['Intermedio','Tardío'],
                ventana: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 20-dic' },
                gmPorTipo: { primera:['Tardío','Intermedio'], segunda:['Intermedio','Tardío'], temprana:['Intermedio'], tardia:['Intermedio','Tardío'] },
                gmPorAmbiente: { alto:['Tardío'], medio:['Intermedio','Tardío'], bajo:['Intermedio'] } },
      Trigo: { gms: ['Subregión IV','Subregión V','Subregión VI'],
                ventana: { primera:'15-jun al 15-jul', segunda:'16-jul al 15-ago', temprana:'1-jun al 14-jun', tardia:'16-ago al 31-ago' },
                gmPorTipo: { primera:['Subregión IV','Subregión V'], segunda:['Subregión V','Subregión VI'], temprana:['Subregión V'], tardia:['Subregión IV','Subregión V'] },
                gmPorAmbiente: { alto:['Subregión IV','Subregión V'], medio:['Subregión V'], bajo:['Subregión VI'] } },
      Girasol:{ gms: ['Intermedio','Tardío'],
                 ventana: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 15-dic' },
                 gmPorTipo: { primera:['Intermedio'], segunda:['Intermedio'], temprana:['Tardío'], tardia:['Intermedio'] },
                 gmPorAmbiente: { alto:['Tardío'], medio:['Intermedio'], bajo:['Intermedio'] } },
    }
  },
  noa: {
    label: 'NOA',
    desc: 'Salta, Tucumán, Santiago del Estero, Chaco · Región norte',
    latMin: -28, latMax: -22,
    cultivos: {
      Soja:   { gms: ['VI corto','VI largo','VII','VIII'],
                ventana: { primera:'15-oct al 30-nov', segunda:'1-dic al 31-dic', temprana:'1-ago al 30-sep', tardia:'1-ene al 31-ene' },
                gmPorTipo: { primera:['VI largo','VII','VIII'], segunda:['VI corto','VI largo'], temprana:['VI corto'], tardia:['VII','VIII'] },
                gmPorAmbiente: { alto:['VII','VIII'], medio:['VI largo','VII'], bajo:['VI corto','VI largo'] } },
      Maíz:  { gms: ['Tardío','Intermedio'],
                ventana: { primera:'15-oct al 30-nov', segunda:'1-dic al 15-dic', temprana:'1-sep al 14-oct', tardia:'1-ene al 15-ene' },
                gmPorTipo: { primera:['Tardío'], segunda:['Tardío','Intermedio'], temprana:['Tardío'], tardia:['Tardío'] },
                gmPorAmbiente: { alto:['Tardío'], medio:['Tardío'], bajo:['Tardío','Intermedio'] } },
      Trigo: { gms: ['Subregión VI','Subregión VII'],
                ventana: { primera:'1-jul al 15-ago', segunda:'16-ago al 30-sep', temprana:'15-jun al 30-jun', tardia:'1-oct al 31-oct' },
                gmPorTipo: { primera:['Subregión VII'], segunda:['Subregión VI'], temprana:['Subregión VI'], tardia:['Subregión VII'] },
                gmPorAmbiente: { alto:['Subregión VII'], medio:['Subregión VI','Subregión VII'], bajo:['Subregión VI'] } },
      Girasol:{ gms: ['Tardío','Intermedio'],
                 ventana: { primera:'15-sep al 31-oct', segunda:'1-nov al 30-nov', temprana:'1-sep al 14-sep', tardia:'1-dic al 15-dic' },
                 gmPorTipo: { primera:['Tardío'], segunda:['Tardío'], temprana:['Tardío'], tardia:['Tardío'] },
                 gmPorAmbiente: { alto:['Tardío'], medio:['Tardío'], bajo:['Tardío'] } },
    }
  },
  semiarida: {
    label: 'Semiárida Pampeana',
    desc: 'Oeste de Buenos Aires · La Pampa sur · San Luis',
    latMin: -38, latMax: -34,
    cultivos: {
      Soja:   { gms: ['III corto','III largo','IV corto','IV largo'],
                ventana: { primera:'15-nov al 15-dic', segunda:'15-dic al 10-ene', temprana:'1-nov al 14-nov', tardia:'16-dic al 31-dic' },
                gmPorTipo: { primera:['III corto','III largo','IV corto'], segunda:['III corto'], temprana:['III corto'], tardia:['IV corto','IV largo'] },
                gmPorAmbiente: { alto:['III largo','IV corto'], medio:['III corto','III largo'], bajo:['III corto'] } },
      Maíz:  { gms: ['Precoz','Intermedio'],
                ventana: { primera:'15-oct al 15-nov', segunda:'16-nov al 30-nov', temprana:'1-oct al 14-oct', tardia:'1-dic al 15-dic' },
                gmPorTipo: { primera:['Precoz','Intermedio'], segunda:['Precoz'], temprana:['Precoz'], tardia:['Precoz'] },
                gmPorAmbiente: { alto:['Intermedio'], medio:['Precoz'], bajo:['Precoz'] } },
      Trigo: { gms: ['Subregión II','Subregión III'],
                ventana: { primera:'1-jun al 15-jul', segunda:'16-jul al 15-ago', temprana:'15-may al 31-may', tardia:'16-ago al 15-sep' },
                gmPorTipo: { primera:['Subregión II'], segunda:['Subregión III'], temprana:['Subregión III'], tardia:['Subregión II'] },
                gmPorAmbiente: { alto:['Subregión II'], medio:['Subregión II'], bajo:['Subregión III'] } },
      Girasol:{ gms: ['Precoz','Intermedio'],
                 ventana: { primera:'15-oct al 15-nov', segunda:'16-nov al 30-nov', temprana:'1-oct al 14-oct', tardia:'1-dic al 15-dic' },
                 gmPorTipo: { primera:['Precoz','Intermedio'], segunda:['Precoz'], temprana:['Precoz'], tardia:['Precoz'] },
                 gmPorAmbiente: { alto:['Intermedio'], medio:['Precoz'], bajo:['Precoz'] } },
    }
  },
};

// Extender CV_ZONAS con Cebada y Sorgo para todas las zonas
(function() {
  const sorgoVentanas = {
    pampeana_norte: { primera:'1-nov al 15-dic',  segunda:'16-dic al 15-ene', temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
    pampeana_sur:   { primera:'1-nov al 30-nov',  segunda:'1-dic al 15-ene',  temprana:'15-oct al 31-oct', tardia:'16-ene al 28-feb' },
    semiarida:      { primera:'15-nov al 15-dic', segunda:'16-dic al 31-ene', temprana:'1-nov al 14-nov',  tardia:'1-feb al 28-feb'  },
    nea:            { primera:'1-oct al 30-nov',  segunda:'1-dic al 31-ene',  temprana:'15-sep al 30-sep', tardia:'1-feb al 28-feb'  },
    noa:            { primera:'1-oct al 15-nov',  segunda:'16-nov al 31-dic', temprana:'15-sep al 30-sep', tardia:'1-ene al 31-ene'  }
  };
  const cebadaVentanas = {
    pampeana_norte: { primera:'15-jun al 10-jul', segunda:'11-jul al 31-jul', temprana:'1-jun al 14-jun',  tardia:'1-ago al 15-ago'  },
    pampeana_sur:   { primera:'1-jun al 30-jun',  segunda:'1-jul al 31-jul',  temprana:'15-may al 31-may', tardia:'1-ago al 15-ago'  },
    semiarida:      { primera:'15-jun al 10-jul', segunda:'11-jul al 31-jul', temprana:'1-jun al 14-jun',  tardia:'1-ago al 15-ago'  },
    nea:            { primera:'15-jun al 15-jul', segunda:'16-jul al 15-ago', temprana:'1-jun al 14-jun',  tardia:'16-ago al 31-ago' },
    noa:            { primera:'15-jun al 31-jul', segunda:'1-ago al 31-ago',  temprana:'1-jun al 14-jun',  tardia:'1-sep al 30-sep'  }
  };

  for (const z in CV_ZONAS) {
    if (CV_ZONAS[z] && CV_ZONAS[z].cultivos) {
      CV_ZONAS[z].cultivos.Sorgo = {
        gms: ['Ciclo Corto','Ciclo Intermedio','Ciclo Largo'],
        ventana: sorgoVentanas[z] || sorgoVentanas.pampeana_norte,
        gmPorTipo: { primera:['Ciclo Intermedio','Ciclo Largo'], segunda:['Ciclo Corto','Ciclo Intermedio'], temprana:['Ciclo Corto'], tardia:['Ciclo Corto'] },
        gmPorAmbiente: { alto:['Ciclo Largo','Ciclo Intermedio'], medio:['Ciclo Intermedio'], bajo:['Ciclo Corto','Ciclo Intermedio'] }
      };
      CV_ZONAS[z].cultivos.Cebada = {
        gms: ['Ciclo Corto','Ciclo Intermedio','Ciclo Largo'],
        ventana: cebadaVentanas[z] || cebadaVentanas.pampeana_norte,
        gmPorTipo: { primera:['Ciclo Intermedio','Ciclo Largo'], segunda:['Ciclo Corto','Ciclo Intermedio'], temprana:['Ciclo Largo'], tardia:['Ciclo Corto'] },
        gmPorAmbiente: { alto:['Ciclo Intermedio','Ciclo Largo'], medio:['Ciclo Intermedio'], bajo:['Ciclo Corto'] }
      };
    }
  }
})();

// ── BASE DE CULTIVARES 2025/26 (RECSO / RET-INASE / INTA) ──
const CV_DB = {
  Soja: [
    // GM II LARGO — Sur
    { nombre:'DM 25E24 SE',      empresa:'Don Mario',   gm:'II largo',  tec:'Enlist E3+STS', zonas:['pampeana_sur'],                         rend:106, est:'A', san:4, precoz:true,  nota:'Ciclo ultra corto para sudeste bonaerense y siembras de 2ª sobre cebada/trigo', camp:2, dest:true },
    // GM III CORTO
    { nombre:'DM 33E22 SE',      empresa:'Don Mario',   gm:'III corto', tec:'Enlist E3+STS', zonas:['pampeana_norte','pampeana_sur'],        rend:108, est:'A', san:4, precoz:true,  nota:'Top 3 en zona núcleo 3 campañas consecutivas · Alta estabilidad · Enlist E3 + STS', camp:3, dest:true },
    { nombre:'STINE 33EA52 STS', empresa:'Stine',       gm:'III corto', tec:'Enlist E3+STS', zonas:['pampeana_norte'],                       rend:107, est:'A', san:4, precoz:true,  nota:'Excelente rendimiento y estructura de planta · Muy buena sanidad foliar', camp:3, dest:true },
    { nombre:'BRV 3324 SE',      empresa:'Brevant',     gm:'III corto', tec:'Enlist E3+STS', zonas:['pampeana_norte'],                       rend:109, est:'B', san:3, precoz:true,  nota:'Alto techo de rinde en ambientes de alta productividad de zona núcleo', camp:2, dest:false },
    { nombre:'NK 39x22 STS',     empresa:'NK/Syngenta', gm:'III corto', tec:'STS',           zonas:['pampeana_norte','semiarida','pampeana_sur'], rend:105, est:'A', san:4, precoz:true, nota:'Gran estabilidad en ambientes medios y bajos · Excelente comportamiento ante estrés', camp:3, dest:false },
    // GM III LARGO
    { nombre:'DM 36E18 SE',      empresa:'Don Mario',   gm:'III largo', tec:'Enlist E3+STS', zonas:['pampeana_norte','pampeana_sur','semiarida'], rend:110, est:'A', san:4, precoz:true, nota:'Líder zona núcleo GM III largo · Tecnología Enlist E3 + STS · Alta adaptación', camp:3, dest:true },
    { nombre:'ACA 3776 STS',     empresa:'ACA',         gm:'III largo', tec:'STS',           zonas:['pampeana_norte','pampeana_sur'],        rend:106, est:'A', san:5, precoz:true,  nota:'Excelente sanidad foliar y estabilidad · Muy elegida en cooperativas', camp:3, dest:false },
    { nombre:'NS 3989 IPRO',     empresa:'Nidera',      gm:'III largo', tec:'IPRO',          zonas:['pampeana_norte','semiarida'],           rend:104, est:'B', san:4, precoz:true,  nota:'Buena tolerancia a sequía · Recomendada en ambientes medios a restrictivos', camp:3, dest:false },
    // GM IV CORTO
    { nombre:'DM 40E23 SE',      empresa:'Don Mario',   gm:'IV corto',  tec:'Enlist E3+STS', zonas:['pampeana_norte','pampeana_sur','nea'],  rend:111, est:'A', san:4, precoz:false, nota:'Cultivar referencia GM IV corto · Máximo rendimiento con control flexible de malezas Enlist', camp:3, dest:true },
    { nombre:'DM 42E25 CE',      empresa:'Don Mario',   gm:'IV corto',  tec:'Conkesta E3',   zonas:['pampeana_norte','nea'],                 rend:110, est:'A', san:4, precoz:false, nota:'Tecnología Conkesta E3 (Enlist + Bt lepidópteros) · Ideal donde hay presión de isocas + malezas', camp:2, dest:true },
    { nombre:'ACA 4220 STS',     empresa:'ACA',         gm:'IV corto',  tec:'STS',           zonas:['pampeana_norte','nea'],                 rend:106, est:'A', san:5, precoz:false, nota:'Excelente perfil sanitario contra EFC y mancha ojo de rana · Muy sólida en Entre Ríos', camp:3, dest:false },
    { nombre:'NS 4251 IPRO',     empresa:'Nidera',      gm:'IV corto',  tec:'IPRO',          zonas:['pampeana_norte','semiarida'],           rend:104, est:'B', san:4, precoz:false, nota:'Tolerancia intermedia a déficit hídrico · Buena adaptación zona semiárida', camp:3, dest:false },
    // GM IV LARGO
    { nombre:'DM 46E21 SE',      empresa:'Don Mario',   gm:'IV largo',  tec:'Enlist E3+STS', zonas:['pampeana_norte','pampeana_sur','nea','semiarida'], rend:112, est:'A', san:4, precoz:false, nota:'Referencia absoluta GM IV largo en Argentina · 4 campañas RECSO · Enlist E3 + STS', camp:4, dest:true },
    { nombre:'DM 46i20 IPRO',    empresa:'Don Mario',   gm:'IV largo',  tec:'IPRO',          zonas:['pampeana_norte','nea','semiarida'],     rend:109, est:'A', san:4, precoz:false, nota:'Clásico de altísima estabilidad con protección Bt (IPRO) · Amplia plasticidad de fecha', camp:5, dest:true },
    { nombre:'ACA 4940 STS',     empresa:'ACA',         gm:'IV largo',  tec:'STS',           zonas:['pampeana_norte','nea'],                 rend:107, est:'A', san:5, precoz:false, nota:'Mejor sanidad GM IV largo · Muy buena tolerancia a vuelco en ambientes húmedos', camp:3, dest:false },
    { nombre:'NS 4990 IPRO',     empresa:'Nidera',      gm:'IV largo',  tec:'IPRO',          zonas:['pampeana_norte','semiarida','nea'],     rend:106, est:'A', san:4, precoz:false, nota:'Gran estabilidad entre ambientes alto/medio/bajo · Referencia en lotes heterogéneos', camp:3, dest:false },
    { nombre:'NK 46x23 E',       empresa:'NK/Syngenta', gm:'IV largo',  tec:'Enlist E3',     zonas:['pampeana_norte','nea'],                 rend:109, est:'A', san:4, precoz:false, nota:'Excelente potencial y sanidad de caña · Tecnología Enlist E3 contra yuyo colorado', camp:2, dest:false },
    { nombre:'HB4 AW1402',       empresa:'Bioceres',    gm:'IV largo',  tec:'HB4',           zonas:['pampeana_norte','semiarida','pampeana_sur'], rend:107, est:'A', san:4, precoz:false, nota:'Tolerancia genética a sequía (gen HaHB4) · Ventaja diferencial en campañas Niña y suelos someros', camp:3, dest:false },
    // GM V CORTO
    { nombre:'DM 52E23 SE',      empresa:'Don Mario',   gm:'V corto',   tec:'Enlist E3+STS', zonas:['pampeana_norte','nea'],                 rend:109, est:'A', san:4, precoz:false, nota:'Líder GM V corto en Entre Ríos y norte pampeano · Excelente sanidad y control de malezas', camp:3, dest:true },
    { nombre:'NS 5208 IPRO',     empresa:'Nidera',      gm:'V corto',   tec:'IPRO',          zonas:['pampeana_norte','nea'],                 rend:105, est:'B', san:4, precoz:false, nota:'Buena tolerancia a estrés térmico y excelente desempeño en siembras de 2ª/tardías', camp:3, dest:false },
    { nombre:'ACA 5020 STS',     empresa:'ACA',         gm:'V corto',   tec:'STS',           zonas:['nea','pampeana_norte'],                 rend:106, est:'A', san:5, precoz:false, nota:'Sanidad destacada (5/5) para ambientes húmedos del Litoral y Entre Ríos', camp:3, dest:false },
    // GM V LARGO — NEA / Litoral
    { nombre:'DM 56E24 CE',      empresa:'Don Mario',   gm:'V largo',   tec:'Conkesta E3',   zonas:['nea'],                                  rend:111, est:'A', san:5, precoz:false, nota:'Referencia GM V largo en Entre Ríos y NEA · Conkesta E3 (Enlist + Bt) · Alta sanidad foliar', camp:3, dest:true },
    { nombre:'NS 5959 IPRO',     empresa:'Nidera',      gm:'V largo',   tec:'IPRO',          zonas:['nea'],                                  rend:107, est:'B', san:4, precoz:false, nota:'Buena adaptación en ambientes húmedos del Litoral · Sólida cobertura de surco', camp:3, dest:false },
    { nombre:'NK 55x24 STS',     empresa:'NK/Syngenta', gm:'V largo',   tec:'STS',           zonas:['nea','pampeana_norte'],                 rend:108, est:'A', san:4, precoz:false, nota:'Excelente estabilidad y porte erecto · Gran desempeño en campañas Niño', camp:2, dest:false },
    // GM VI+ — NEA / NOA
    { nombre:'DM 60i62 IPRO',    empresa:'Don Mario',   gm:'VI corto',  tec:'IPRO',          zonas:['noa','nea'],                            rend:109, est:'A', san:4, precoz:false, nota:'Referencia GM VI en norte argentino · Muy alta adaptación a ambientes subtropicales', camp:4, dest:true },
    { nombre:'NS 6419 IPRO',     empresa:'Nidera',      gm:'VI largo',  tec:'IPRO',          zonas:['noa'],                                  rend:107, est:'B', san:4, precoz:false, nota:'Alto potencial zona NOA · Ciclo largo con protección contra defoliadoras', camp:3, dest:false },
    { nombre:'DM 70E23 CE',      empresa:'Don Mario',   gm:'VII',       tec:'Conkesta E3',   zonas:['noa'],                                  rend:110, est:'A', san:4, precoz:false, nota:'Conkesta E3 para NOA/Chaco · Control integrado de malezas y lepidópteros', camp:2, dest:true },
  ],

  Maíz: [
    // PRECOCES
    { nombre:'NK 842 VIPTERA3',   empresa:'NK/Syngenta', gm:'Precoz',     tec:'Viptera3',   spiro:'Media', zonas:['pampeana_sur','semiarida','pampeana_norte'], rend:109, est:'A', san:4, precoz:true,  nota:'Referencia maíz precoz zona sur/semiárida · Viptera3 excelente control de cogollero y espiga', camp:4, dest:true },
    { nombre:'DK 72-10 VT3P',     empresa:'Dekalb',      gm:'Precoz',     tec:'VT3P',       spiro:'Media', zonas:['pampeana_sur','semiarida','pampeana_norte'], rend:107, est:'A', san:4, precoz:true,  nota:'Clásico de máxima estabilidad en ambientes restrictivos y siembras tempranas', camp:5, dest:true },
    { nombre:'ACA 470 VT3P',      empresa:'ACA',         gm:'Precoz',     tec:'VT3P',       spiro:'Alta',  zonas:['pampeana_sur','semiarida'],                  rend:104, est:'A', san:5, precoz:true,  nota:'Excelente sanidad de espiga y caña · Gran opción en ambientes de riesgo moderado', camp:3, dest:false },
    // INTERMEDIOS
    { nombre:'P1815 VYHR',        empresa:'Pioneer',     gm:'Intermedio', tec:'VYHR',       spiro:'Alta',  zonas:['pampeana_norte','nea','pampeana_sur'],       rend:113, est:'A', san:5, precoz:false, nota:'Referencia de potencial y tolerancia a Spiroplasma/Chicharrita · Excelente caña y raíz', camp:3, dest:true },
    { nombre:'DK 72-72 TRECEPTA', empresa:'Dekalb',      gm:'Intermedio', tec:'Trecepta',   spiro:'Alta',  zonas:['pampeana_norte','nea','pampeana_sur'],       rend:112, est:'A', san:5, precoz:false, nota:'Top en zona núcleo y Litoral · Trecepta superior en cogollero + alta tolerancia a achaparramiento', camp:3, dest:true },
    { nombre:'NK 870 VIPTERA3',   empresa:'NK/Syngenta', gm:'Intermedio', tec:'Viptera3',   spiro:'Alta',  zonas:['pampeana_norte','nea','noa'],                rend:110, est:'A', san:5, precoz:false, nota:'Muy destacado en ensayos 2024/25 frente a Chicharrita · Altísima estabilidad en tardíos', camp:3, dest:true },
    { nombre:'Brevant 8421 PWU',  empresa:'Brevant',     gm:'Intermedio', tec:'PWU Enlist', spiro:'Media', zonas:['pampeana_norte','nea'],                      rend:109, est:'A', san:4, precoz:false, nota:'PowerCore Ultra Enlist · Permite post-emergencia con Enlist Colex-D y galant en lotes enmalezados', camp:2, dest:false },
    { nombre:'ACA 499 VT3P',      empresa:'ACA',         gm:'Intermedio', tec:'VT3P',       spiro:'Media', zonas:['pampeana_norte','nea'],                      rend:106, est:'B', san:5, precoz:false, nota:'Excelente perfil sanitario frente a tizón y roya · Muy buena relación costo-beneficio', camp:3, dest:false },
    // TARDÍOS
    { nombre:'P2089 VYHR',        empresa:'Pioneer',     gm:'Tardío',     tec:'VYHR',       spiro:'Alta',  zonas:['pampeana_norte','nea','noa'],                rend:115, est:'A', san:5, precoz:false, nota:'Techo productivo y sobresaliente comportamiento sanitario frente a Spiroplasma en NEA/NOA', camp:3, dest:true },
    { nombre:'DK 78-23 TRECEPTA', empresa:'Dekalb',      gm:'Tardío',     tec:'Trecepta',   spiro:'Alta',  zonas:['pampeana_norte','nea','noa'],                rend:111, est:'A', san:4, precoz:false, nota:'Excelente equilibrio potencial/estabilidad en fechas de 2ª y tardías del norte', camp:3, dest:true },
    { nombre:'NS 8240 VIPTERA3',  empresa:'Nidera',      gm:'Tardío',     tec:'Viptera3',   spiro:'Alta',  zonas:['pampeana_norte','nea','noa'],                rend:109, est:'A', san:5, precoz:false, nota:'Muy firme en ambientes húmedos del Litoral/NEA · Alta tolerancia a quebrado y chicharrita', camp:3, dest:false },
  ],

  Trigo: [
    // SUBREGIÓN II
    { nombre:'Baguette 620',     empresa:'Nidera/Baguette', gm:'Subregión II',  tec:'Conv', gc:'GC2', zonas:['pampeana_sur','semiarida'],             rend:113, est:'A', san:4, precoz:false, nota:'Líder de rendimiento en sudeste bonaerense · Ciclo intermedio-largo · GC2 estable', camp:4, dest:true },
    { nombre:'Buck Ciprés',      empresa:'Buck',            gm:'Subregión II',  tec:'Conv', gc:'GC1', zonas:['pampeana_sur'],                         rend:108, est:'A', san:5, precoz:true,  nota:'Calidad panadera GC1 superior · Alta resistencia a roya amarilla y fusariosis', camp:4, dest:true },
    { nombre:'Klein Tauro',      empresa:'Klein',           gm:'Subregión II',  tec:'Conv', gc:'GC1', zonas:['pampeana_sur','semiarida'],             rend:106, est:'A', san:4, precoz:false, nota:'Muy buena estabilidad · Calidad industrial GC1 · Referencia sur bonaerense', camp:4, dest:false },
    // SUBREGIÓN III
    { nombre:'DM Audaz',         empresa:'Don Mario',       gm:'Subregión III', tec:'Conv', gc:'GC2', zonas:['pampeana_norte','pampeana_sur'],        rend:112, est:'A', san:5, precoz:false, nota:'Top RET-INASE zona núcleo · Excelente sanidad de roya amarilla y hoja · Ciclo intermedio', camp:4, dest:true },
    { nombre:'ACA 360',          empresa:'ACA',             gm:'Subregión III', tec:'Conv', gc:'GC1', zonas:['pampeana_norte','pampeana_sur'],        rend:109, est:'A', san:4, precoz:false, nota:'Calidad panadera GC1 con excelente techo de rendimiento y proteína', camp:3, dest:false },
    { nombre:'SY 211 HB4',       empresa:'Bioceres/SY',     gm:'Subregión III', tec:'HB4',  gc:'GC2', zonas:['pampeana_norte','semiarida'],           rend:111, est:'A', san:4, precoz:false, nota:'Trigo HB4 con tolerancia genética a sequía · Diferencial clave en campañas secas o Niña', camp:3, dest:true },
    // SUBREGIÓN IV-V (Núcleo Norte / Entre Ríos)
    { nombre:'DM Catalpa',       empresa:'Don Mario',       gm:'Subregión IV',  tec:'Conv', gc:'GC2', zonas:['pampeana_norte','nea'],                 rend:112, est:'A', san:5, precoz:false, nota:'Líder RET-INASE Entre Ríos y centro-norte Santa Fe · Gran sanidad frente a fusariosis y royas', camp:3, dest:true },
    { nombre:'Baguette 550',     empresa:'Nidera/Baguette', gm:'Subregión IV',  tec:'Conv', gc:'GC2', zonas:['pampeana_norte','nea'],                 rend:110, est:'A', san:4, precoz:true,  nota:'Ciclo corto-intermedio ideal para liberar lote temprano para soja de 2ª', camp:3, dest:true },
    { nombre:'BioINTA 3008',     empresa:'INTA',            gm:'Subregión IV',  tec:'Conv', gc:'GC1', zonas:['pampeana_norte','nea'],                 rend:106, est:'A', san:5, precoz:false, nota:'Cultivar público INTA · GC1 · Excelente comportamiento sanitario en campañas Niño húmedas', camp:4, dest:false },
    { nombre:'Klein Guerrero',   empresa:'Klein',           gm:'Subregión V',   tec:'Conv', gc:'GC1', zonas:['nea','pampeana_norte'],                 rend:108, est:'A', san:4, precoz:false, nota:'Adaptado a zonas húmedas del Litoral · Excelente fuerza panadera GC1', camp:3, dest:false },
    // SUBREGIÓN VI-VII (NOA)
    { nombre:'SY Matteo',        empresa:'NK/Syngenta',     gm:'Subregión VI',  tec:'Conv', gc:'GC2', zonas:['noa','nea'],                            rend:110, est:'A', san:4, precoz:false, nota:'Referencia trigo NOA · Alta tolerancia térmica y adaptación subtropical', camp:3, dest:true },
    { nombre:'BioINTA 1001',     empresa:'INTA',            gm:'Subregión VII', tec:'Conv', gc:'GC1', zonas:['noa'],                                  rend:106, est:'B', san:4, precoz:false, nota:'Cultivar público INTA · Resistencia a enfermedades foliares del norte', camp:3, dest:false },
  ],

  Girasol: [
    { nombre:'Paraíso 1800 CL+', empresa:'Nidera',      gm:'Intermedio', tec:'CL+',         zonas:['pampeana_norte','pampeana_sur','semiarida','nea'], rend:112, est:'A', san:5, precoz:false, nota:'Referencia nacional Clearfield Plus · Alto contenido de aceite y excelente sanidad de capítulo', camp:4, dest:true },
    { nombre:'NK 3979 CLHO',     empresa:'NK/Syngenta', gm:'Intermedio', tec:'CL+AO',       zonas:['pampeana_norte','pampeana_sur','nea'],             rend:110, est:'A', san:5, precoz:false, nota:'Clearfield + Alto Oleico · Bonificación comercial de aceite + tolerancia a Phomopsis', camp:4, dest:true },
    { nombre:'ADV 5310 CL',      empresa:'Advanta',     gm:'Intermedio', tec:'CL',          zonas:['pampeana_sur','semiarida','nea','noa'],            rend:108, est:'A', san:4, precoz:false, nota:'Muy estable en ambientes variables y norte argentino · Excelente tolerancia a sequía', camp:4, dest:false },
    { nombre:'Ambar CL',         empresa:'Don Mario',   gm:'Precoz',     tec:'CL',          zonas:['pampeana_sur','semiarida','pampeana_norte'],       rend:105, est:'B', san:4, precoz:true,  nota:'Alta precocidad · Escapa a estrés térmico de fin de ciclo y facilita siembra tardía', camp:3, dest:false },
    { nombre:'M6 Alto Oleico',   empresa:'Nidera',      gm:'Tardío',     tec:'Alto Oleico', zonas:['pampeana_norte','nea','noa'],                      rend:111, est:'B', san:4, precoz:false, nota:'Máximo perfil oleico · Requiere convenio comercial de identidad preservada', camp:3, dest:false },
  ],

  Cebada: [
    { nombre:'Andreia',  empresa:'Maltería Pampa',     gm:'Ciclo Intermedio', tec:'Cervecera',           zonas:['pampeana_sur','pampeana_norte','semiarida','nea'], rend:111, est:'A', san:4, precoz:false, nota:'Referencia cervecera nacional · Excelente calibre y estabilidad en toda la región pampeana', camp:5, dest:true },
    { nombre:'Montoya',  empresa:'Ackermann/INTA',     gm:'Ciclo Intermedio', tec:'Cervecera',           zonas:['pampeana_sur','pampeana_norte','nea'],             rend:110, est:'A', san:5, precoz:false, nota:'Sanidad foliar sobresaliente frente a mancha en red y escaldadura · Clave en años húmedos', camp:4, dest:true },
    { nombre:'Jennifer', empresa:'Cervecería Quilmes', gm:'Ciclo Largo',      tec:'Cervecera',           zonas:['pampeana_sur','semiarida'],                        rend:108, est:'A', san:4, precoz:false, nota:'Gran potencial de rendimiento y excelente respuesta a fertilización nitrogenada', camp:4, dest:false },
    { nombre:'Charles',  empresa:'INTA Bordenave',     gm:'Ciclo Corto',      tec:'Forrajera/Cervecera', zonas:['semiarida','pampeana_sur','pampeana_norte','nea'], rend:105, est:'A', san:4, precoz:true,  nota:'Rústica y precoz · Libera el lote 10-12 días antes para maximizar soja de 2ª', camp:3, dest:false },
  ],

  Sorgo: [
    { nombre:'ADV 1302 IG', empresa:'Advanta', gm:'Ciclo Intermedio', tec:'igrowth',     zonas:['pampeana_norte','nea','noa','semiarida'],    rend:113, est:'A', san:5, precoz:false, nota:'Tecnología igrowth (control de gramíneas en pre/post) · Alta tolerancia a pulgón amarillo', camp:4, dest:true },
    { nombre:'A 9904 W',    empresa:'Nidera',  gm:'Ciclo Intermedio', tec:'Bajo Tanino', zonas:['pampeana_norte','pampeana_sur','semiarida'], rend:109, est:'A', san:4, precoz:false, nota:'Grano blanco sin taninos · Excelente estabilidad y calidad forrajera/grano', camp:4, dest:true },
    { nombre:'TOB 78 T',    empresa:'Tobin',   gm:'Ciclo Largo',      tec:'Alto Tanino', zonas:['nea','noa','pampeana_norte'],                rend:110, est:'A', san:5, precoz:false, nota:'Referencia contra daño de pájaros y alta tolerancia a estrés térmico en el Litoral/NOA', camp:5, dest:false },
    { nombre:'DKS 55-20',   empresa:'Dekalb',  gm:'Ciclo Corto',      tec:'Bajo Tanino', zonas:['semiarida','pampeana_sur','pampeana_norte','nea'], rend:107, est:'A', san:4, precoz:true, nota:'Ciclo corto ideal para siembras tardías o de 2ª sobre fina · Gran sanidad de caña', camp:3, dest:false },
  ],
};

// Referencias técnicas por cultivo (PMS g, rinde base regional t/ha, estándar bolsa)
const CV_SEED_REF = {
  Soja:    { pms: 155, rindeBase: 3.8, unidadDens: 'kg sem/ha', esKgHa: true,  bolsaKg: 40,  bolsaLabel: 'bolsas 40 kg',  surcoDef: 0.52 },
  Maíz:    { pms: 310, rindeBase: 9.5, unidadDens: 'mil pl/ha', esKgHa: false, bolsaSem: 80000,  bolsaLabel: 'bolsas 80k sem', surcoDef: 0.52 },
  Trigo:   { pms: 38,  rindeBase: 4.2, unidadDens: 'kg sem/ha', esKgHa: true,  bolsaKg: 50,  bolsaLabel: 'bolsas 50 kg',  surcoDef: 0.19 },
  Girasol: { pms: 68,  rindeBase: 2.6, unidadDens: 'mil pl/ha', esKgHa: false, bolsaSem: 150000, bolsaLabel: 'bolsas 150k sem', surcoDef: 0.52 },
  Cebada:  { pms: 42,  rindeBase: 4.5, unidadDens: 'kg sem/ha', esKgHa: true,  bolsaKg: 50,  bolsaLabel: 'bolsas 50 kg',  surcoDef: 0.19 },
  Sorgo:   { pms: 26,  rindeBase: 7.0, unidadDens: 'mil pl/ha', esKgHa: false, bolsaKg: 20,  bolsaLabel: 'bolsas 20 kg',  surcoDef: 0.52 },
};

const CV_TEC_CHIPS_POR_CULTIVO = {
  Soja:    ['todas', 'Enlist', 'Conkesta', 'STS', 'IPRO', 'HB4'],
  Maíz:    ['todas', 'Viptera3', 'Trecepta', 'VYHR', 'PWU Enlist', 'VT3P'],
  Trigo:   ['todas', 'GC1', 'GC2', 'HB4'],
  Girasol: ['todas', 'CL+', 'CL', 'Alto Oleico'],
  Cebada:  ['todas', 'Cervecera', 'Forrajera'],
  Sorgo:   ['todas', 'igrowth', 'Bajo Tanino', 'Alto Tanino'],
};

let _cvLastSugerida = null;
let _cvLastCultivoChips = '';

// ── LÓGICA DE DETECCIÓN Y CONTEXTO ────────────────────────

function cvDetectarZona(lat) {
  if (lat === null) return null;
  if (lat > -29) return 'noa';
  if (lat > -32) return 'nea';
  if (lat > -35) return 'pampeana_norte';
  if (lat > -38) return 'pampeana_sur';
  return 'semiarida';
}

function cvInferirTipoSiembra(cultivo, fecha) {
  const m = fecha.getMonth() + 1;
  const d = fecha.getDate();

  if (cultivo === 'Soja') {
    if (m === 8 || (m === 9 && d < 15))                              return { tipo:'temprana', enVentana:true };
    if ((m === 9 && d >= 15) || m === 10 || (m === 11 && d <= 20))   return { tipo:'primera',  enVentana:true };
    if ((m === 11 && d > 20) || (m === 12 && d <= 20))               return { tipo:'segunda',  enVentana:true };
    if ((m === 12 && d > 20) || m === 1)                             return { tipo:'tardia',   enVentana:true };
    return { tipo:'fuera_ventana', enVentana:false, proximaVentana:'Agosto – Enero' };
  }
  if (cultivo === 'Maíz') {
    if (m === 8 || (m === 9 && d < 15))           return { tipo:'temprana', enVentana:true };
    if ((m === 9 && d >= 15) || m === 10)         return { tipo:'primera',  enVentana:true };
    if (m === 11)                                 return { tipo:'segunda',  enVentana:true };
    if (m === 12)                                 return { tipo:'tardia',   enVentana:true };
    return { tipo:'fuera_ventana', enVentana:false, proximaVentana:'Agosto – Diciembre' };
  }
  if (cultivo === 'Trigo') {
    if (m === 5 || (m === 6 && d < 10))           return { tipo:'temprana', enVentana:true };
    if ((m === 6 && d >= 10) || m === 7)          return { tipo:'primera',  enVentana:true };
    if (m === 8)                                  return { tipo:'segunda',  enVentana:true };
    if (m === 9)                                  return { tipo:'tardia',   enVentana:true };
    return { tipo:'fuera_ventana', enVentana:false, proximaVentana:'Mayo – Septiembre' };
  }
  if (cultivo === 'Girasol') {
    if (m === 9)                                  return { tipo:'temprana', enVentana:true };
    if (m === 10 || (m === 11 && d <= 15))        return { tipo:'primera',  enVentana:true };
    if ((m === 11 && d > 15) || (m === 12 && d <= 15)) return { tipo:'segunda', enVentana:true };
    if (m === 12 && d > 15)                       return { tipo:'tardia',   enVentana:true };
    return { tipo:'fuera_ventana', enVentana:false, proximaVentana:'Septiembre – Diciembre' };
  }
  if (cultivo === 'Cebada') {
    if (m === 5 || (m === 6 && d < 10))           return { tipo:'temprana', enVentana:true };
    if ((m === 6 && d >= 10) || m === 7)          return { tipo:'primera',  enVentana:true };
    if (m === 8 && d <= 15)                       return { tipo:'segunda',  enVentana:true };
    if (m === 8 && d > 15)                        return { tipo:'tardia',   enVentana:true };
    return { tipo:'fuera_ventana', enVentana:false, proximaVentana:'Mayo – Agosto' };
  }
  if (cultivo === 'Sorgo') {
    if (m === 9 || (m === 10 && d < 15))          return { tipo:'temprana', enVentana:true };
    if ((m === 10 && d >= 15) || m === 11 || (m === 12 && d <= 15)) return { tipo:'primera', enVentana:true };
    if ((m === 12 && d > 15) || (m === 1 && d <= 15)) return { tipo:'segunda', enVentana:true };
    if ((m === 1 && d > 15) || m === 2)           return { tipo:'tardia',   enVentana:true };
    return { tipo:'fuera_ventana', enVentana:false, proximaVentana:'Octubre – Febrero' };
  }
  return { tipo:'primera', enVentana:true };
}
window.cvInferirTipoSiembra = cvInferirTipoSiembra;

function cvCalcularAmbiente(sgDatos, aguaPct) {
  if (!sgDatos) {
    if (aguaPct != null) {
      const nivel = aguaPct >= 70 ? 'alto' : aguaPct >= 45 ? 'medio' : 'bajo';
      return {
        nivel,
        icono: nivel === 'alto' ? '🟢' : nivel === 'medio' ? '🟡' : '🔴',
        label: (nivel === 'alto' ? 'Alto' : nivel === 'medio' ? 'Medio' : 'Bajo') + ' potencial',
        razon: `Agua útil viva: ${Math.round(aguaPct)}% perfil`,
        fuente: 'ECMWF'
      };
    }
    return { nivel:'medio', icono:'⚪', label:'Medio (estimado)', razon:'Sin datos de suelo — analizá en Suelo', fuente:'' };
  }
  const mo = sgDatos.soc ? (sgDatos.soc * 1.724 / 10) : (sgDatos.mo || null);
  const cec = sgDatos.cec || null;
  const ph  = sgDatos.ph  || null;
  let pts = 0, cnt = 0;
  const det = [];
  if (mo !== null) {
    cnt++;
    if (mo >= 3.2)      { pts += 2; det.push(`MO ${mo.toFixed(1)}% alta`); }
    else if (mo >= 2.0) { pts += 1; det.push(`MO ${mo.toFixed(1)}% media`); }
    else                { pts += 0; det.push(`MO ${mo.toFixed(1)}% baja`); }
  }
  if (cec !== null) {
    cnt++;
    if (cec >= 22)      { pts += 2; det.push(`CEC ${cec.toFixed(0)}`); }
    else if (cec >= 14) { pts += 1; det.push(`CEC ${cec.toFixed(0)}`); }
    else                { pts += 0; det.push(`CEC ${cec.toFixed(0)} baja`); }
  }
  if (ph !== null) {
    cnt++;
    if (ph >= 5.8 && ph <= 7.5) { pts += 2; }
    else if (ph >= 5.2 && ph <= 8.2) { pts += 1; det.push(`pH ${ph.toFixed(1)}`); }
    else { pts += 0; det.push(`pH ${ph.toFixed(1)} restrictivo`); }
  }
  if (aguaPct != null) {
    det.push(`Agua ${Math.round(aguaPct)}%`);
    if (aguaPct < 35 && pts > 0) pts -= 0.6;
    if (aguaPct >= 75) pts += 0.4;
  }
  if (cnt === 0) return { nivel:'medio', icono:'⚪', label:'Medio (estimado)', razon:'Datos incompletos', fuente:'SoilGrids' };
  const prom = pts / cnt;
  const fuente = sgDatos._fuente || 'SoilGrids 250m';
  if (prom >= 1.5) return { nivel:'alto',  icono:'🟢', label:'Alto potencial',  razon:det.join(' · '), fuente };
  if (prom >= 0.8) return { nivel:'medio', icono:'🟡', label:'Medio potencial', razon:det.join(' · '), fuente };
  return                  { nivel:'bajo',  icono:'🔴', label:'Bajo potencial',  razon:det.join(' · '), fuente };
}

function cvGetAguaVivaPct(lote) {
  if (!lote) return null;
  if (lote._hidricoLive && typeof lote._hidricoLive.pct === 'number' && isFinite(lote._hidricoLive.pct)) {
    return Math.max(0, Math.min(100, lote._hidricoLive.pct));
  }
  if (lote.data && lote.data.hydricAutomation && typeof lote.data.hydricAutomation.current_pct === 'number') {
    return Math.max(0, Math.min(100, lote.data.hydricAutomation.current_pct));
  }
  return null;
}

function cvGetEnsoVivo(cultivo, fechaStr) {
  try {
    if (typeof window.amEnsoGetOutlookCampania === 'function') {
      const out = window.amEnsoGetOutlookCampania(cultivo, fechaStr);
      if (out && out.fase) return out;
    }
  } catch (_) {}
  if (typeof ENSO_DATA !== 'undefined' && ENSO_DATA && ENSO_DATA.fase) {
    return { fase: ENSO_DATA.fase, label: ENSO_DATA.label || ENSO_DATA.fase, probabilidad: ENSO_DATA.prob || null, temporada: ENSO_DATA.temporada || '' };
  }
  return null;
}

function cvDetectarMalezasLote(lote) {
  if (!lote || !lote.data) return { tieneResistentes: false, resumen: '' };
  const textos = [];
  if (Array.isArray(lote.data.malezas)) {
    lote.data.malezas.forEach(m => textos.push(typeof m === 'string' ? m : (m.nombre || m.especie || '')));
  }
  if (Array.isArray(lote.data.bitacora)) {
    lote.data.bitacora.slice(0, 12).forEach(b => {
      if (b && (b.tipo === 'malezas' || b.tipo === 'recorrida' || b.tipo === 'sanidad')) {
        textos.push(b.nota || b.texto || b.titulo || '');
      }
    });
  }
  const joined = _norm(textos.join(' '));
  const claves = ['yuyo colorado', 'amaranthus', 'rama negra', 'conyza', 'eleusine', 'echinochloa', 'capin', 'sorgo de alepo', 'nabo', 'brassica', 'resistente'];
  const halladas = claves.filter(k => joined.includes(k));
  return {
    tieneResistentes: halladas.length > 0,
    resumen: halladas.slice(0, 3).join(', ')
  };
}

function cvCultivarAptoMalezas(c, cultivo) {
  const tec = _norm(c.tec || '');
  if (cultivo === 'Soja') return tec.includes('enlist') || tec.includes('conkesta') || tec.includes('sts');
  if (cultivo === 'Maíz') return tec.includes('enlist') || tec.includes('pwu');
  if (cultivo === 'Girasol') return tec.includes('cl');
  if (cultivo === 'Sorgo') return tec.includes('igrowth');
  return false;
}

function cvCalcularMatchScore(c, ctx) {
  // 0..100 score personalizado al lote
  let score = 50;
  // 1. Rendimiento RECSO/RET (hasta +26 pts)
  score += Math.max(-8, Math.min(26, (c.rend - 100) * 1.7));
  // 2. Estabilidad (+8 / +3 / -4)
  if (c.est === 'A') score += 8;
  else if (c.est === 'B') score += 3;
  else score -= 4;
  // 3. Sanidad (hasta +10 pts)
  score += (c.san - 3) * 5;
  // 4. Campañas de validación (+1 por campaña, máx +4)
  score += Math.min(4, Math.max(0, (c.camp || 1) - 1));
  // 5. Ajuste GM óptimo
  if (ctx.gmsRecom && ctx.gmsRecom.includes(c.gm)) score += 6;
  else if (ctx.gmsFinal && !ctx.gmsFinal.includes(c.gm)) score -= 7;

  // 6. Ajuste ENSO v2 + Agua útil viva
  const fase = ctx.enso ? ctx.enso.fase : '';
  const aguaBaja = ctx.aguaPct != null && ctx.aguaPct < 45;
  const tecNorm = _norm(c.tec);
  if (fase === 'nina' || aguaBaja) {
    if (c.est === 'A') score += 5;
    if (c.precoz) score += 4;
    if (tecNorm.includes('hb4')) score += 9;
  } else if (fase === 'nino') {
    if (c.san >= 5) score += 6;
    else if (c.san <= 3) score -= 5;
    if (!c.precoz) score += 2;
  }

  // 7. Chicharrita / Spiroplasma en Maíz tardío / 2ª / NEA / NOA
  if (ctx.alertaSpiro && c.spiro) {
    if (c.spiro === 'Alta') score += 9;
    else if (c.spiro === 'Baja') score -= 8;
  }

  // 8. Cruce con malezas resistentes del lote
  if (ctx.malezas && ctx.malezas.tieneResistentes && cvCultivarAptoMalezas(c, ctx.cultivo)) {
    score += 7;
  }

  return Math.max(45, Math.min(99, Math.round(score)));
}

function cvMapCultivoReTAA(cultivo) {
  const c = String(cultivo || '').toLowerCase();
  if (c.includes('soja')) return 'soja';
  if (c.includes('maíz') || c.includes('maiz')) return 'maiz';
  if (c.includes('trigo')) return 'trigo';
  if (c.includes('girasol')) return 'girasol';
  if (c.includes('cebada')) return 'cebada';
  if (c.includes('sorgo')) return 'sorgo';
  return null;
}

function cvSetTxt(id, v) { const e = _el(id); if (e) e.textContent = v; }

function cvObtenerSurcoInicial(lote, cultivo) {
  const ref = CV_SEED_REF[cultivo] || CV_SEED_REF.Soja;
  const grupo = (typeof window.amGrupoPorCultivo === 'function') ? window.amGrupoPorCultivo(cultivo) : ((cultivo === 'Trigo' || cultivo === 'Cebada') ? 'invierno' : 'verano');
  if (lote && lote.data && lote.data.planificacionSiembra && lote.data.planificacionSiembra[grupo] && lote.data.planificacionSiembra[grupo].surcoM) {
    return lote.data.planificacionSiembra[grupo].surcoM;
  }
  try {
    if (typeof window.amMaqObtenerSembradoraActiva === 'function') {
      const sem = window.amMaqObtenerSembradoraActiva(grupo);
      if (sem && sem.distanciaCm) return +(sem.distanciaCm / 100).toFixed(3);
    }
  } catch (_) {}
  return ref.surcoDef;
}

function cvCalcularDensidadSugerida(cultivo, obsVal, ambiente, aguaPct, tipo) {
  const ref = CV_SEED_REF[cultivo] || CV_SEED_REF.Soja;
  let base = (typeof obsVal === 'number' && isFinite(obsVal) && obsVal > 0)
    ? obsVal
    : (cultivo === 'Soja' ? 68 : cultivo === 'Maíz' ? 74 : cultivo === 'Trigo' ? 120 : cultivo === 'Girasol' ? 50 : cultivo === 'Cebada' ? 125 : 145);

  let factor = 1.0;
  const motivos = [];
  // Ajuste por ambiente
  if (ambiente === 'alto')  { factor *= 1.06; motivos.push('amb. alto +6%'); }
  if (ambiente === 'bajo')  { factor *= 0.90; motivos.push('amb. bajo −10%'); }
  // Ajuste por agua viva
  if (aguaPct != null) {
    if (aguaPct < 38)      { factor *= 0.92; motivos.push(`agua ${Math.round(aguaPct)}% −8%`); }
    else if (aguaPct > 75) { factor *= 1.03; motivos.push(`agua ${Math.round(aguaPct)}% +3%`); }
  }
  // Ajuste por fecha (en Soja/Trigo tardía suele subirse 8%; en Maíz tardío suele bajarse 8%)
  if (tipo === 'segunda' || tipo === 'tardia') {
    if (cultivo === 'Soja' || cultivo === 'Trigo' || cultivo === 'Cebada') {
      factor *= 1.08; motivos.push('siembra 2ª/tardía +8%');
    } else if (cultivo === 'Maíz') {
      factor *= 0.92; motivos.push('maíz tardío −8%');
    }
  }
  const valor = ref.esKgHa ? Math.round(base * factor) : +(base * factor).toFixed(1);
  return {
    valor,
    unidad: ref.unidadDens,
    motivo: motivos.length ? motivos.join(' · ') : 'referencia regional equilibrada'
  };
}

function cvRenderReTAA(lat, lon, cultivo, fechaStr, ambiente, aguaPct, tipo) {
  const card = _el('cv-retaa-card');
  if (!card) return;
  const ref = CV_SEED_REF[cultivo] || CV_SEED_REF.Soja;
  const key = cvMapCultivoReTAA(cultivo);
  let r = null;
  if (typeof window.AM_RETAA !== 'undefined' && lat !== null && key) {
    const hidCode = aguaPct == null ? 'n' : (aguaPct < 42 ? 'b' : aguaPct > 72 ? 'a' : 'n');
    try {
      r = window.AM_RETAA.calcular({ lat, lon, cultivo: key, fechaSiembra: fechaStr, ambiente, hidrico: hidCode });
    } catch (_) { r = null; }
  }

  card.classList.remove('hidden');
  const badge = _el('cv-retaa-badge');
  if (r) {
    const colMap = {
      '◉': ['#8EE8A8', 'rgba(42,122,74,.25)'],
      '◎': ['#9ED0F8', 'rgba(58,122,184,.24)'],
      '◈': ['#F5D27E', 'rgba(212,168,71,.22)']
    };
    const col = colMap[r.densidad.fuente] || colMap['◎'];
    if (badge) { badge.textContent = r.densidad.fuenteLabel; badge.style.color = col[0]; badge.style.background = col[1]; }
    cvSetTxt('cv-retaa-sub', r.subregion.nombre + ' · ' + r.campania + ' · ' + r.informe + (r.fechaLabel ? ' · ' + r.fechaLabel : ''));
    cvSetTxt('cv-retaa-obs', r.densidad.valor != null ? r.densidad.valor : '—');
    cvSetTxt('cv-retaa-unit', r.unidad);
    cvSetTxt('cv-retaa-n', r.fertilN != null ? r.fertilN : '—');
    cvSetTxt('cv-retaa-p', r.fertilP != null ? r.fertilP : '—');
    cvSetTxt('cv-retaa-dens-unit', r.unidad);
    cvSetTxt('cv-retaa-nota', (r.esFallback ? '⚠️ Referencia nacional/núcleo (sin relevamiento específico en la subregión). ' : '') + r.nota);
    try { window.AM_RETAA.renderTendencia('cv-retaa-chart', r); } catch (_) {}
  } else {
    if (badge) { badge.textContent = 'Referencia agronómica'; badge.style.color = '#F5D27E'; badge.style.background = 'rgba(212,168,71,.18)'; }
    cvSetTxt('cv-retaa-obs', '—');
    cvSetTxt('cv-retaa-unit', ref.unidadDens);
    cvSetTxt('cv-retaa-n', '—');
    cvSetTxt('cv-retaa-p', '—');
    cvSetTxt('cv-retaa-dens-unit', ref.unidadDens);
  }

  // Densidad sugerida ajustada al lote
  const obsNum = (r && r.densidad && typeof r.densidad.valor === 'number') ? r.densidad.valor : null;
  const sug = cvCalcularDensidadSugerida(cultivo, obsNum, ambiente, aguaPct, tipo);
  _cvLastSugerida = sug;
  cvSetTxt('cv-dens-sug', sug.valor + ' ' + sug.unidad.replace(' sem/ha', '').replace(' pl/ha', 'k'));
  cvSetTxt('cv-dens-sug-sub', sug.motivo);

  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  const edit = _el('cv-retaa-dens-edit');
  if (edit && (typeof document === 'undefined' || document.activeElement !== edit)) {
    let valorPersistido = null;
    if (lote && lote.data && typeof window.amGrupoPorCultivo === 'function') {
      const grupo = window.amGrupoPorCultivo(cultivo);
      if (grupo && lote.data.planificacionSiembra && lote.data.planificacionSiembra[grupo]) {
        valorPersistido = lote.data.planificacionSiembra[grupo].densidadConf;
      }
    }
    const defVal = (r && r.densidad && r.densidad.ajustada != null) ? r.densidad.ajustada : sug.valor;
    edit.value = (valorPersistido != null && valorPersistido > 0) ? valorPersistido : defVal;
  }

  // Cargar variables de semilla (con PMS de referencia automático para evitar NaN!)
  const pmsEl = _el('cv-calc-pms');
  const pgEl = _el('cv-calc-pg');
  const logroEl = _el('cv-calc-logro');
  const pmsRefEl = _el('ds-pms-ref');
  if (pmsRefEl) pmsRefEl.textContent = `(ref. ${ref.pms}g)`;
  if (pmsEl) {
    const pmsGuardado = lote && lote.data && lote.data.semillaPMS > 0 ? lote.data.semillaPMS : null;
    if (typeof document === 'undefined' || document.activeElement !== pmsEl) {
      if (pmsGuardado && pmsEl.dataset && pmsEl.dataset.cultivo === cultivo) {
        pmsEl.value = pmsGuardado;
      } else if (!pmsEl.value || (pmsEl.dataset && pmsEl.dataset.cultivo && pmsEl.dataset.cultivo !== cultivo)) {
        pmsEl.value = ref.pms;
      }
      if (pmsEl.dataset) pmsEl.dataset.cultivo = cultivo;
    }
  }
  if (pgEl && (!pgEl.value || parseFloat(pgEl.value) <= 0)) {
    pgEl.value = (lote && lote.data && lote.data.semillaPG) ? lote.data.semillaPG : '95';
  }
  if (logroEl && (!logroEl.value || parseFloat(logroEl.value) <= 0)) {
    logroEl.value = (lote && lote.data && lote.data.semillaLogro) ? lote.data.semillaLogro : '85';
  }

  // Sincronizar distancia de surco heredada de Maquinaria / lote
  const surcoInit = cvObtenerSurcoInicial(lote, cultivo);
  const surcoInp = _el('ds-surco');
  const surcoSel = _el('ds-surco-sel');
  if (surcoInp && !surcoInp._userEdited) surcoInp.value = String(surcoInit);
  if (surcoSel && !surcoSel._userEdited && surcoSel.options) {
    const optMatch = Array.from(surcoSel.options).find(o => Math.abs(parseFloat(o.value) - surcoInit) < 0.005);
    if (optMatch) surcoSel.value = optMatch.value;
  }

  cvCalcularEquivalenciaSemilla();
}

function cvPoblarFiltrosDinamicos(cultivo, listaCompleta) {
  // 1. Chips de tecnología según cultivo
  const tecWrap = _el('cv-tec-chips');
  const tecSel = _el('cv-tecnologia');
  const curTec = tecSel ? (tecSel.value || 'todas') : 'todas';
  if (tecWrap && _cvLastCultivoChips !== cultivo) {
    _cvLastCultivoChips = cultivo;
    const chips = CV_TEC_CHIPS_POR_CULTIVO[cultivo] || ['todas'];
    const nextTec = chips.includes(curTec) ? curTec : 'todas';
    if (tecSel) {
      tecSel.innerHTML = chips.map(t => `<option value="${_esc(t)}">${t === 'todas' ? 'Todas' : _esc(t)}</option>`).join('');
      tecSel.value = nextTec;
    }
    tecWrap.innerHTML = '<span class="cv-filter-lbl">Tecnología</span>' + chips.map(t =>
      `<button type="button" class="cv-chip${t === nextTec ? ' active' : ''}" data-tec="${_esc(t)}" onclick="cvSetTecnologia('${_escJs(t)}')">${t === 'todas' ? 'Todas' : _esc(t)}</button>`
    ).join('');
  }

  // 2. Select de empresas dinámico para este cultivo
  const empSel = _el('cv-empresa');
  if (empSel && empSel.options) {
    const prev = empSel.value || 'todas';
    const empresas = [...new Set(listaCompleta.map(c => c.empresa).filter(Boolean))].sort();
    const keyEmp = cultivo + ':' + empresas.join('|');
    if (!empSel.dataset || empSel.dataset.empKey !== keyEmp) {
      empSel.innerHTML = '<option value="todas">Todos los semilleros</option>' +
        empresas.map(e => `<option value="${_esc(e)}">${_esc(e)}</option>`).join('');
      empSel.value = empresas.includes(prev) ? prev : 'todas';
      if (empSel.dataset) empSel.dataset.empKey = keyEmp;
    }
  }
}

function cvSetPrioridad(prio) {
  const sel = _el('cv-prioridad');
  if (sel) sel.value = prio;
  if (typeof document !== 'undefined' && document.querySelectorAll) {
    document.querySelectorAll('#cv-prio-chips .cv-chip').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-prio') === prio);
    });
  }
  cvActualizar();
}

function cvSetTecnologia(tec) {
  const sel = _el('cv-tecnologia');
  if (sel) sel.value = tec;
  if (typeof document !== 'undefined' && document.querySelectorAll) {
    document.querySelectorAll('#cv-tec-chips .cv-chip').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-tec') === tec);
    });
  }
  cvActualizar();
}

function cvRenderEstrategiaLote(lote, cultivo) {
  const body = _el('cv-estrategia-body');
  if (!body) return;
  const grupo = (cultivo === 'Trigo' || cultivo === 'Cebada' || cultivo === 'Colza') ? 'invierno' : 'verano';
  const plan = (lote && lote.data && lote.data.planificacionSiembra && lote.data.planificacionSiembra[grupo]) || {};
  const pri = plan.cultivarElegido || (lote && lote.data && lote.data.cultivarElegido && lote.data.cultivarElegido.cultivo === cultivo ? lote.data.cultivarElegido : null);
  const sec = plan.cultivarMix || null;
  const pctPri = sec ? (plan.mixPctPrincipal || 60) : 100;
  const pctSec = sec ? (100 - pctPri) : 0;
  const sup = lote && lote.data && parseFloat(lote.data.superficie) > 0 ? parseFloat(lote.data.superficie) : 0;
  const bolsasTot = plan.semillaBolsasTotal || 0;
  const bolsaLbl = plan.semillaUnidadBolsa || (CV_SEED_REF[cultivo] ? CV_SEED_REF[cultivo].bolsaLabel : 'bolsas');

  if (!pri || !pri.nombre) {
    body.innerHTML = `
      <div style="padding:.75rem;border-radius:10px;background:rgba(255,255,255,.035);border:1px dashed rgba(109,191,130,.28);color:rgba(237,224,196,.7)">
        Sin cultivar asignado todavía para <strong>${_esc(cultivo)}</strong>.<br>
        <span style="font-size:.73rem;color:rgba(237,224,196,.56)">Tocá <strong>✓ Usar en el lote</strong> en el ranking o sumá un segundo material en <strong>Mix de GMs</strong> para repartir riesgo de floración.</span>
      </div>`;
    return;
  }

  let html = '';
  html += `<div class="cv-strat-slot is-primary">
    <div>
      <div style="font-size:.62rem;text-transform:uppercase;letter-spacing:.08em;color:#8EE8A8;font-weight:700">Cultivar Principal${pri.propio ? ' · Propio' : ''}</div>
      <div style="font-weight:800;font-size:.9rem;color:#F4EFE4">${_esc(pri.nombre)}</div>
      <div style="font-size:.71rem;color:rgba(237,224,196,.68)">${_esc(pri.empresa || '—')} · ${_esc(pri.gm || '—')} · ${_esc(pri.tec || '—')}</div>
    </div>
    <div style="text-align:right">
      <span class="cv-strat-pct">${pctPri}%</span>
      ${sup > 0 ? `<div style="font-size:.68rem;color:rgba(237,224,196,.62);margin-top:.2rem">${Math.round(sup * pctPri / 100)} ha${bolsasTot ? ` · ~${Math.ceil(bolsasTot * pctPri / 100)} ${bolsaLbl.split(' ')[0]}` : ''}</div>` : ''}
    </div>
  </div>`;

  if (sec && sec.nombre) {
    html += `<div class="cv-strat-slot">
      <div>
        <div style="font-size:.62rem;text-transform:uppercase;letter-spacing:.08em;color:#9ED0F8;font-weight:700">Mix Complementario (Diversificación GM)</div>
        <div style="font-weight:800;font-size:.86rem;color:#F4EFE4">${_esc(sec.nombre)}</div>
        <div style="font-size:.71rem;color:rgba(237,224,196,.68)">${_esc(sec.empresa || '—')} · ${_esc(sec.gm || '—')} · ${_esc(sec.tec || '—')}</div>
      </div>
      <div style="text-align:right">
        <div style="display:flex;align-items:center;gap:.3rem;justify-content:flex-end">
          <span class="cv-strat-pct" style="background:rgba(122,186,238,.2);color:#A8D6FA">${pctSec}%</span>
          <button type="button" onclick="cvQuitarMix()" title="Quitar cultivar del mix" style="background:none;border:none;color:rgba(237,224,196,.55);cursor:pointer;font-size:.8rem">✕</button>
        </div>
        ${sup > 0 ? `<div style="font-size:.68rem;color:rgba(237,224,196,.62);margin-top:.2rem">${Math.round(sup * pctSec / 100)} ha${bolsasTot ? ` · ~${Math.ceil(bolsasTot * pctSec / 100)} ${bolsaLbl.split(' ')[0]}` : ''}</div>` : ''}
      </div>
    </div>`;
    html += `<div style="display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;margin-top:.35rem;font-size:.7rem;color:rgba(237,224,196,.62)">
      <span>Proporción Mix:</span>
      ${[70, 60, 50].map(p => `<button type="button" class="cv-chip${pctPri === p ? ' active' : ''}" style="padding:.16rem .5rem;font-size:.68rem" onclick="cvSetMixPct(${p})">${p}/${100-p}</button>`).join('')}
    </div>`;
  } else {
    html += `<div style="font-size:.72rem;color:rgba(237,224,196,.6);margin-top:.3rem">💡 Tip: podés tocar <strong>🔀 Mix</strong> en un segundo cultivar de distinto GM para diversificar floración y escalonar cosecha.</div>`;
  }
  body.innerHTML = html;
}

// ── MOTOR PRINCIPAL cvActualizar() ────────────────────────

function cvActualizar() {
  const cultivo  = _val('cv-cultivo')    || 'Soja';
  if (typeof window.dsActualizarCultivo === 'function') {
    try { window.dsActualizarCultivo(cultivo); } catch (_) {}
  }
  const tec      = _val('cv-tecnologia') || 'todas';
  const empresa  = _val('cv-empresa')    || 'todas';
  const prior    = _val('cv-prioridad')  || 'match';
  const searchQ  = _norm(_val('cv-search-input') || '').trim();
  const verTodosEl = _el('cv-ver-todos-gm');
  const verTodosGM = !!(verTodosEl && verTodosEl.checked);

  const fechaStr = _val('cv-fecha') || new Date().toISOString().split('T')[0];
  const fecha    = new Date(fechaStr + 'T12:00:00');
  if (!_val('cv-fecha')) {
    const fEl = _el('cv-fecha');
    if (fEl) fEl.value = fechaStr;
  }

  // ── Auto-detección desde lote activo ─────────────────
  let lat = null, lon = null, loteNombre = '', sgDatos = null;
  const lote = (typeof window.amGetLoteActivo === 'function')
    ? window.amGetLoteActivo()
    : ((typeof AM_LOTES !== 'undefined' && typeof AM_LOTE_ACTIVO !== 'undefined')
      ? AM_LOTES.find(l => l.id === AM_LOTE_ACTIVO) : null);

  if (lote) {
    loteNombre = lote.nombre || '';
    const datos = lote.data || {};
    const coordCached = (datos.coord || '').trim();
    if (coordCached && typeof parsCoord === 'function') {
      const p = parsCoord(coordCached);
      if (p[0] !== null) { lat = p[0]; lon = p[1]; }
    }
    sgDatos = datos.sgDatos || null;
  }
  if (lat === null) {
    const coordDash = (_val('s-coord') || '').trim();
    if (coordDash && typeof parsCoord === 'function') {
      const p = parsCoord(coordDash);
      if (p[0] !== null) { lat = p[0]; lon = p[1]; }
    }
  }
  if (!sgDatos) sgDatos = window._sgDatos || null;

  const aguaPct = cvGetAguaVivaPct(lote);
  const ensoObj = cvGetEnsoVivo(cultivo, fechaStr);
  const malezasInfo = cvDetectarMalezasLote(lote);

  // ── Zona agroecológica ───────────────────────────────
  const zonaDetectada = (lat !== null) ? cvDetectarZona(lat) : null;
  const zona = zonaDetectada || 'pampeana_norte';
  const selZona = _el('cv-zona');
  if (selZona) selZona.value = zona;
  const zonaInfo = CV_ZONAS[zona];
  const loteLabel = _el('cv-lote-badge');
  const sinLoteDiv = _el('cv-sin-lote');
  if (loteNombre && loteLabel) { loteLabel.textContent = '📂 ' + loteNombre; loteLabel.style.display = ''; }
  if (sinLoteDiv) sinLoteDiv.style.display = (lat === null) ? '' : 'none';
  const zonaLabelEl = _el('cv-zona-label');
  if (zonaLabelEl) {
    zonaLabelEl.textContent = zonaInfo ? zonaInfo.label : zona;
    zonaLabelEl.title = zonaInfo ? zonaInfo.desc : zona;
  }

  // ── Posición de siembra ──────────────────────────────
  const tipoResult  = cvInferirTipoSiembra(cultivo, fecha);
  const tipo        = tipoResult.enVentana ? tipoResult.tipo : 'primera';
  const tipoLabels  = { primera:'Siembra de 1ª', segunda:'Siembra de 2ª (post-fina)', temprana:'Siembra temprana', tardia:'Siembra tardía' };
  const tipoLabelEl = _el('cv-tipo-label');
  const tipoDisplay = _el('cv-tipo-display');
  if (!tipoResult.enVentana) {
    if (tipoLabelEl) tipoLabelEl.textContent = `⚠️ Fuera de ventana (${tipoResult.proximaVentana})`;
    if (tipoDisplay && tipoDisplay.classList) tipoDisplay.classList.add('is-warn');
  } else {
    if (tipoLabelEl) tipoLabelEl.textContent = tipoLabels[tipo] || tipo;
    if (tipoDisplay && tipoDisplay.classList) tipoDisplay.classList.remove('is-warn');
  }

  // ── Ambiente (Suelo + Agua útil viva) ────────────────
  const ambienteCalc = cvCalcularAmbiente(sgDatos, aguaPct);
  const selAmb = _el('cv-ambiente');
  if (selAmb) selAmb.value = ambienteCalc.nivel;
  cvSetTxt('cv-amb-icono', ambienteCalc.icono);
  cvSetTxt('cv-amb-label', ambienteCalc.label);
  cvSetTxt('cv-amb-razon', ambienteCalc.razon + (ambienteCalc.fuente ? ' · ' + ambienteCalc.fuente : ''));
  const ambiente = ambienteCalc.nivel;

  // ── Chip ENSO v2 en barra de contexto ────────────────
  const ensoChip = _el('cv-enso-chip');
  if (ensoChip) {
    if (ensoObj && ensoObj.fase) {
      ensoChip.style.display = '';
      ensoChip.className = 'cv-ctx-pill ' + (ensoObj.fase === 'nino' ? 'is-enso-nino' : ensoObj.fase === 'nina' ? 'is-enso-nina' : 'is-enso-neutro');
      const icoE = ensoObj.fase === 'nino' ? '🌧️' : ensoObj.fase === 'nina' ? '☀️' : '⚖️';
      const probTxt = ensoObj.probabilidad ? ` ${ensoObj.probabilidad}%` : '';
      ensoChip.innerHTML = `<span>${icoE}</span><span><strong>${_esc(ensoObj.label || ensoObj.fase)}${probTxt}</strong>${ensoObj.temporada ? `<span class="cv-ctx-pill-sub">Período crítico: ${_esc(ensoObj.temporada)}</span>` : ''}</span>`;
    } else {
      ensoChip.style.display = 'none';
    }
  }

  // ── Planificador único de densidad (ReTAA + Lote) ────
  cvRenderReTAA(lat, lon, cultivo, fechaStr, ambiente, aguaPct, tipo);

  // ── Estrategia activa del lote ───────────────────────
  cvRenderEstrategiaLote(lote, cultivo);

  if (!zonaInfo) return;
  const cultivoCfg = zonaInfo.cultivos[cultivo];
  const zonaInfoEl = _el('cv-zona-info');
  if (!cultivoCfg) {
    if (zonaInfoEl) zonaInfoEl.innerHTML = `<div class="alert warn"><span class="ai">⚠️</span><div class="ac">El cultivo ${_esc(cultivo)} no tiene datos zonales en esta versión.</div></div>`;
    return;
  }

  // GMs recomendados
  const gmsRecom = cultivoCfg.gmPorTipo[tipo] || cultivoCfg.gms.slice(0, 2);
  const gmsPorAmbiente = cultivoCfg.gmPorAmbiente[ambiente] || gmsRecom;
  const gmsFinal = [...new Set([...gmsRecom, ...gmsPorAmbiente])];

  const alertaFueraVentana = !tipoResult.enVentana
    ? `<div class="alert warn" style="margin-bottom:.65rem"><span class="ai">📅</span><div class="ac">
        <strong>Fecha fuera de ventana para ${_esc(cultivo)}</strong> — Ventana típica: <strong>${_esc(tipoResult.proximaVentana)}</strong>. Mostrando referencia para planificar próxima campaña.
      </div></div>`
    : '';

  const tipoLabelsCortos = { primera:'1ª', segunda:'2ª (post-fina)', temprana:'temprana', tardia:'tardía' };
  const ambLabels = { alto:'alto potencial 🟢', medio:'medio potencial 🟡', bajo:'bajo potencial 🔴' };
  if (zonaInfoEl) {
    zonaInfoEl.innerHTML = alertaFueraVentana + `
      <div style="font-size:.67rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#A8E6BB;margin-bottom:.45rem">
        GMs / Ciclos óptimos · Siembra ${tipoLabelsCortos[tipo] || tipo} · Ambiente ${ambLabels[ambiente] || ambiente}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:.4rem">
        ${gmsFinal.map(gm => `<span class="cv-gm-chip${gmsRecom.includes(gm) ? ' is-opt' : ''}">${_esc(gm)}${gmsRecom.includes(gm) ? ' ★' : ''}</span>`).join('')}
      </div>`;
  }

  // Ventana óptima
  const ventana = cultivoCfg.ventana[tipo] || cultivoCfg.ventana.primera;
  const ventCard = _el('cv-ventana-card');
  const ventInfo = _el('cv-ventana-info');
  if (ventCard) ventCard.classList.remove('hidden');
  if (ventInfo) {
    ventInfo.innerHTML = `
      <div class="cv-win-grid">
        <div class="cv-win-box">
          <div class="cv-win-lbl">Ventana óptima (${tipoLabelsCortos[tipo] || tipo})</div>
          <div class="cv-win-val" style="color:#8EE8A8">${_esc(ventana)}</div>
          <div class="cv-win-sub">${_esc(zonaInfo.label)}</div>
        </div>
        <div class="cv-win-box">
          <div class="cv-win-lbl">Fecha planificada</div>
          <div class="cv-win-val">${fecha.toLocaleDateString('es-AR', { day:'2-digit', month:'short', year:'numeric' })}</div>
          <div class="cv-win-sub">${tipoResult.enVentana ? '✅ Dentro de campaña activa' : '⚠️ Ajustar fecha de siembra'}</div>
        </div>
      </div>`;
  }

  // ── RANKING INTELIGENTE ──────────────────────────────
  const propios = (lote && lote.data && Array.isArray(lote.data.cultivaresPropios))
    ? lote.data.cultivaresPropios.filter(p => _norm(p.cultivo) === _norm(cultivo)).map(p => ({
        nombre: p.nombre, empresa: p.empresa || 'Propio', gm: p.gm || gmsFinal[0] || 'Intermedio',
        tec: p.tec || 'Propio', zonas: [zona], rend: 105, est: 'A', san: 4, precoz: false,
        nota: 'Material propio cargado por el agrónomo en este lote.', camp: 1, dest: false, propio: true
      }))
    : [];

  const baseCultivo = [...propios, ...(CV_DB[cultivo] || [])];
  cvPoblarFiltrosDinamicos(cultivo, baseCultivo);

  let cultivares = baseCultivo.filter(c => c.propio || c.zonas.includes(zona));
  if (cultivares.length === 0) cultivares = baseCultivo.slice();

  // Filtrar por tecnología (incluye GC1/GC2 en Trigo)
  if (tec !== 'todas') {
    const tNorm = _norm(tec);
    cultivares = cultivares.filter(c => _norm(c.tec).includes(tNorm) || _norm(c.gc || '').includes(tNorm));
  }
  if (empresa !== 'todas') {
    cultivares = cultivares.filter(c => c.empresa === empresa);
  }
  if (searchQ) {
    cultivares = cultivares.filter(c =>
      _norm(c.nombre).includes(searchQ) ||
      _norm(c.empresa).includes(searchQ) ||
      _norm(c.gm).includes(searchQ) ||
      _norm(c.tec).includes(searchQ) ||
      _norm(c.gc || '').includes(searchQ) ||
      _norm(c.nota).includes(searchQ)
    );
  }

  let listaFinal = verTodosGM ? cultivares.slice() : cultivares.filter(c => c.propio || gmsFinal.includes(c.gm));
  if (listaFinal.length === 0) listaFinal = cultivares.slice();

  const alertaSpiro = cultivo === 'Maíz' && (tipo === 'segunda' || tipo === 'tardia' || zona === 'nea' || zona === 'noa');
  const matchCtx = { cultivo, zona, gmsRecom, gmsFinal, enso: ensoObj, aguaPct, malezas: malezasInfo, alertaSpiro };

  // Enriquecer con Match Score
  listaFinal = listaFinal.map(c => Object.assign({}, c, { _match: cvCalcularMatchScore(c, matchCtx) }));

  // Ordenar según prioridad elegida
  listaFinal.sort((a, b) => {
    if (prior === 'match')       return b._match - a._match || b.rend - a.rend;
    if (prior === 'rendimiento') return b.rend - a.rend || b._match - a._match;
    if (prior === 'estabilidad') return a.est.localeCompare(b.est) || b._match - a._match;
    if (prior === 'sanidad')     return b.san - a.san || b._match - a._match;
    if (prior === 'precoz')      return (b.precoz ? 1 : 0) - (a.precoz ? 1 : 0) || b._match - a._match;
    return b._match - a._match;
  });

  const rankOut = _el('cv-ranking-content');
  if (!rankOut) return;

  if (listaFinal.length === 0) {
    cvSetTxt('cv-ranking-badge', '0 resultados');
    rankOut.innerHTML = `<div class="alert warn"><span class="ai">⚠️</span><div class="ac">No hay cultivares con esos filtros. Probá limpiar la búsqueda o marcar <strong>Ver todos los GMs</strong>.</div></div>`;
    return;
  }

  cvSetTxt('cv-ranking-badge', `${listaFinal.length} materiales · ${zonaInfo.label} · 2025/26`);

  // Rinde base para traducir % vs testigo a t/ha reales del lote
  const grupoEleg = (cultivo === 'Trigo' || cultivo === 'Cebada' || cultivo === 'Colza') ? 'invierno' : 'verano';
  const planGrupo = (lote && lote.data && lote.data.planificacionSiembra && lote.data.planificacionSiembra[grupoEleg]) || {};
  const seedRef = CV_SEED_REF[cultivo] || CV_SEED_REF.Soja;
  const rindeBase = (planGrupo.rendimientoObjetivo && planGrupo.rendimientoObjetivo > 0) ? parseFloat(planGrupo.rendimientoObjetivo) : seedRef.rindeBase;

  const elegidoActual = (planGrupo.cultivarElegido && planGrupo.cultivarElegido.nombre)
    || (lote && lote.data && lote.data.cultivarElegido && lote.data.cultivarElegido.nombre) || '';
  const mixActual = (planGrupo.cultivarMix && planGrupo.cultivarMix.nombre) || '';

  // Alertas contextuales inteligentes
  let banners = '';
  const fase = ensoObj ? ensoObj.fase : '';
  if (fase === 'nino') {
    const msgNino = cultivo === 'Maíz'
      ? 'Mayor oferta hídrica esperada — el Match premia híbridos de alto potencial y excelente sanidad de caña/espiga.'
      : cultivo === 'Trigo' || cultivo === 'Cebada'
        ? 'Mayor riesgo de humedad en espigazón — el Match prioriza resistencia a fusariosis y royas foliares.'
        : 'Mayor disponibilidad hídrica y presión fúngica — el Match prioriza sanidad foliar (4-5★) y GMs que capitalicen radiación.';
    banners += `<div class="alert ok" style="margin-bottom:.75rem"><span class="ai">🌧️</span><div class="ac"><strong>ENSO activo: ${_esc(ensoObj.label || 'El Niño')}${ensoObj.probabilidad ? ` (${ensoObj.probabilidad}%)` : ''}</strong> — ${msgNino}</div></div>`;
  } else if (fase === 'nina') {
    banners += `<div class="alert warn" style="margin-bottom:.75rem"><span class="ai">☀️</span><div class="ac"><strong>ENSO activo: ${_esc(ensoObj.label || 'La Niña')}${ensoObj.probabilidad ? ` (${ensoObj.probabilidad}%)` : ''}</strong> — El Match prioriza estabilidad (A), precocidad para escape a déficit hídrico y genética tolerante (HB4).</div></div>`;
  }
  if (alertaSpiro) {
    banners += `<div class="alert info" style="margin-bottom:.75rem"><span class="ai">🦟</span><div class="ac"><strong>Maíz en fecha tardía / zona norte — Alerta Chicharrita (Spiroplasma):</strong> El Match bonifica híbridos con tolerancia sanitaria <strong>Alta</strong> frente a achaparramiento.</div></div>`;
  }
  if (malezasInfo.tieneResistentes) {
    banners += `<div class="alert info" style="margin-bottom:.75rem"><span class="ai">🌿</span><div class="ac"><strong>Cruce con Malezas del lote (${_esc(malezasInfo.resumen)}):</strong> Se destacan materiales con tecnología herbicida compatible (🎯 Apto malezas).</div></div>`;
  }

  const estLabel = { 'A':'🟢 Alta', 'B':'🟡 Media', 'C':'🔴 Baja' };
  const cards = listaFinal.map((c, i) => {
    const pos = i + 1;
    const medalla = pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : `#${pos}`;
    const sanStars = '★'.repeat(c.san) + '☆'.repeat(5 - c.san);
    const esElegido = elegidoActual && elegidoActual === c.nombre;
    const esMix = mixActual && mixActual === c.nombre;
    const rindeEst = (rindeBase * (c.rend / 100)).toFixed(1);
    const aptoMal = malezasInfo.tieneResistentes && cvCultivarAptoMalezas(c, cultivo);
    const cNomEsc = _escJs(c.nombre);
    const cEmpEsc = _escJs(c.empresa);
    const cGmEsc  = _escJs(c.gm || '');
    const cTecEsc = _escJs(c.tec || '');
    const cCulEsc = _escJs(cultivo || '');

    return `
    <div class="cv-card${c.dest ? ' is-dest' : ''}${esElegido ? ' is-elegido' : ''}">
      <div>
        <div class="cv-card-top">
          <div style="display:flex;align-items:flex-start;gap:.5rem;min-width:0">
            <span style="font-size:1.15rem;line-height:1.1">${medalla}</span>
            <div style="min-width:0">
              <div class="cv-card-name">${_esc(c.nombre)} ${c.dest ? '⭐' : ''}${c.propio ? ' <span style="font-size:.66rem;color:#9ED0F8">(Propio)</span>' : ''}</div>
              <div class="cv-card-meta">${_esc(c.empresa)} · <strong>${_esc(c.gm)}</strong> · ${_esc(c.tec)}</div>
            </div>
          </div>
          <div class="cv-score-box">
            <div class="cv-match-pill${c._match < 80 ? ' mid' : ''}">${c._match}/100 Match</div>
            <div class="cv-rinde-est">${rindeEst} t/ha <span style="color:#8EE8A8;font-size:.73rem">(${c.rend}%)</span></div>
            <div class="cv-rinde-sub">est. lote · vs testigo</div>
          </div>
        </div>

        <div class="cv-bar-track"><div class="cv-bar-fill" style="width:${Math.min(100, c._match)}%"></div></div>

        <div class="cv-tags-row">
          <span class="cv-tag">Estab: ${estLabel[c.est] || c.est}</span>
          <span class="cv-tag">Sanidad: <span style="color:${c.san >= 4 ? '#8EE8A8' : '#F5D27E'}">${sanStars}</span></span>
          ${c.gc ? `<span class="cv-tag is-gc">🥖 Calidad ${_esc(c.gc)}</span>` : ''}
          ${c.spiro ? `<span class="cv-tag is-spiro">🦟 Spiroplasma: ${_esc(c.spiro)}</span>` : ''}
          ${c.precoz ? '<span class="cv-tag">⚡ Precoz</span>' : ''}
          ${aptoMal ? '<span class="cv-tag is-weed">🎯 Apto malezas del lote</span>' : ''}
          <span class="cv-tag">${c.camp} camp.</span>
        </div>

        <div class="cv-card-nota">${_esc(c.nota)}</div>
      </div>

      <div class="cv-card-actions">
        <button type="button" class="cv-act-btn primary${esElegido ? ' active' : ''}"
          onclick="cvUsarCultivarEnLote('${cNomEsc}','${cEmpEsc}','${cGmEsc}','${cTecEsc}','${cCulEsc}')">
          ${esElegido ? '✅ Principal en lote' : '✓ Usar en el lote'}
        </button>
        <button type="button" class="cv-act-btn${esMix ? ' active' : ''}"
          onclick="cvAgregarAlMix('${cNomEsc}','${cEmpEsc}','${cGmEsc}','${cTecEsc}','${cCulEsc}')">
          ${esMix ? '🔀 En el Mix' : '🔀 Mix'}
        </button>
        <button type="button" class="cv-act-btn comp" id="btn-comp-${_esc(c.nombre.replace(/\s/g,'_'))}"
          onclick="cvAgregarComparador('${cNomEsc}')">
          ⚖️ Comparar
        </button>
        <button type="button" class="cv-act-btn"
          onclick="dcSeleccionarCultivar('${cNomEsc}','${cEmpEsc}','${cCulEsc}')">
          🏪 Comprar
        </button>
      </div>
    </div>`;
  }).join('');

  rankOut.innerHTML = banners + `<div class="cv-rank-grid">${cards}</div>`;
}

// ── SELECTOR DE CULTIVAR → DONDE COMPRAR ──────────────────
function dcSeleccionarCultivar(cultivar, empresa, especie) {
  let lat = null, lon = null;
  const _ltDc = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
  const coordTxt = (_ltDc && _ltDc.data && _ltDc.data.coord) || _val('s-coord') || _val('suelo-coord');
  if (coordTxt && typeof parsCoord === 'function') {
    const parsed = parsCoord(coordTxt);
    lat = parsed[0]; lon = parsed[1];
  }
  if (typeof cvRenderDondeComprar === 'function') {
    cvRenderDondeComprar(cultivar, empresa, especie, lat, lon);
  }
}

// ── DENSIDAD, SEMBRADORA Y BOLSAS (ÚNICO PLANIFICADOR) ────
function cvGuardarDensidad(val) {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (!lote) return;
  const cultivo = _val('cv-cultivo') || (lote.data && lote.data.cultivo) || 'Soja';
  const grupo = (typeof window.amGrupoPorCultivo === 'function') ? window.amGrupoPorCultivo(cultivo) : '';
  if (!grupo) return;

  lote.data = lote.data || {};
  lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
  lote.data.planificacionSiembra[grupo] = lote.data.planificacionSiembra[grupo] || {};

  const num = parseFloat(val);
  if (!isNaN(num) && isFinite(num) && num > 0) {
    lote.data.planificacionSiembra[grupo].densidadConf = num;
  } else {
    delete lote.data.planificacionSiembra[grupo].densidadConf;
  }

  if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  if (typeof window.svActualizar === 'function') { try { window.svActualizar(); } catch (_) {} }
}

const editEl = _el('cv-retaa-dens-edit');
if (editEl && editEl.addEventListener) {
  editEl.addEventListener('input', function() {
    cvGuardarDensidad(this.value);
    cvCalcularEquivalenciaSemilla();
  });
}

function cvAplicarDensidadSugerida() {
  if (!_cvLastSugerida || !isFinite(_cvLastSugerida.valor)) return;
  const edit = _el('cv-retaa-dens-edit');
  if (edit) edit.value = _cvLastSugerida.valor;
  cvGuardarDensidad(_cvLastSugerida.valor);
  cvCalcularEquivalenciaSemilla();
  if (typeof window.amToast === 'function') {
    window.amToast(`✨ Densidad sugerida aplicada: ${_cvLastSugerida.valor} ${_cvLastSugerida.unidad}`, 'ok');
  }
}

function cvCalcularEquivalenciaSemilla() {
  const pmsEl = _el('cv-calc-pms');
  const pgEl = _el('cv-calc-pg');
  const logroEl = _el('cv-calc-logro');
  const densEl = _el('cv-retaa-dens-edit');
  const resEl = _el('cv-calc-result');
  const lblEl = _el('cv-calc-lbl-result');
  const semMEl = _el('cv-calc-sem-m');
  const semSubEl = _el('cv-calc-sem-sub');
  const bolsasEl = _el('cv-calc-bolsas');
  const bolsasSubEl = _el('cv-calc-bolsas-sub');

  if (!resEl) return;

  const pms = pmsEl ? parseFloat(pmsEl.value) : NaN;
  const pg = pgEl ? parseFloat(pgEl.value) : NaN;
  const logro = logroEl ? parseFloat(logroEl.value) : NaN;
  const dens = densEl ? parseFloat(densEl.value) : NaN;
  const surco = parseFloat(_val('ds-surco')) || 0.52;

  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (lote) {
    lote.data = lote.data || {};
    if (isFinite(pms) && pms > 0) lote.data.semillaPMS = pms; else delete lote.data.semillaPMS;
    if (isFinite(pg) && pg > 0) lote.data.semillaPG = pg; else delete lote.data.semillaPG;
    if (isFinite(logro) && logro > 0) lote.data.semillaLogro = logro; else delete lote.data.semillaLogro;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  }

  // Guard estricto contra NaN (corrige bug NaN pl/m²)
  if (!isFinite(pms) || pms <= 0 || !isFinite(pg) || pg <= 0 || !isFinite(logro) || logro <= 0 || !isFinite(dens) || dens <= 0) {
    resEl.innerHTML = '—';
    if (semMEl) semMEl.textContent = '—';
    if (bolsasEl) bolsasEl.textContent = '—';
    return;
  }

  const cultivo = _val('cv-cultivo') || (lote && lote.data && lote.data.cultivo) || 'Soja';
  const key = cvMapCultivoReTAA(cultivo);
  const ref = CV_SEED_REF[cultivo] || CV_SEED_REF.Soja;
  const sup = (lote && lote.data && parseFloat(lote.data.superficie) > 0) ? parseFloat(lote.data.superficie) : 0;

  let kgHa = 0;
  let semHa = 0;

  if (key === 'trigo' || key === 'cebada' || key === 'soja') {
    if (lblEl) lblEl.textContent = 'Plantas logradas/m²';
    // pl/m2 = Dosis (kg/ha) * PG% * Logro% / (PMS(g) * 100)
    const plM2 = (dens * pg * logro) / (pms * 100);
    resEl.innerHTML = `<strong>${plM2.toFixed(1)}</strong> pl/m²`;
    kgHa = dens;
    // Semillas reales a tirar por ha = kg/ha * 1e6 / PMS(g)
    semHa = (kgHa * 1e6) / pms;
  } else {
    if (lblEl) lblEl.textContent = 'Dosis Equivalente';
    // Dosis (kg/ha) = mil pl/ha * PMS * 10 / (PG% * Logro%)
    kgHa = (dens * pms * 10) / (pg * logro);
    resEl.innerHTML = `<strong>${kgHa.toFixed(1)}</strong> kg/ha`;
    // Semillas reales a tirar por ha = (mil pl/ha * 1000) / ((PG/100) * (Logro/100))
    semHa = (dens * 1000) / ((pg / 100) * (logro / 100));
  }

  // Calibración de sembradora: semillas reales / metro lineal
  const semM2 = semHa / 10000;
  const semLineal = semM2 * surco;
  if (semMEl) semMEl.textContent = (semLineal >= 10 ? semLineal.toFixed(1) : semLineal.toFixed(2)) + ' sem/m';
  if (semSubEl) semSubEl.textContent = `surco ${surco} m · ${(semHa / 1000).toFixed(0)}k sem/ha`;

  // Bolsas totales para el lote
  const haCalc = sup > 0 ? sup : 100;
  const kgTotal = Math.round(kgHa * haCalc);
  const bolsas = ref.bolsaSem
    ? Math.ceil((semHa * haCalc) / ref.bolsaSem)
    : Math.ceil(kgTotal / (ref.bolsaKg || 40));

  if (bolsasEl) bolsasEl.textContent = `${bolsas} ${ref.bolsaLabel.split(' ')[0]}`;
  if (bolsasSubEl) bolsasSubEl.textContent = `${kgTotal.toLocaleString('es-AR')} kg · ${ref.bolsaLabel} (${sup > 0 ? sup + ' ha' : 'ref. 100 ha'})`;

  // Guardar cálculo resumido en planificacionSiembra para que Operativa y Estrategia lo lean
  if (lote && typeof window.amGrupoPorCultivo === 'function') {
    const grupo = window.amGrupoPorCultivo(cultivo);
    if (grupo) {
      lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
      lote.data.planificacionSiembra[grupo] = lote.data.planificacionSiembra[grupo] || {};
      lote.data.planificacionSiembra[grupo].semillaKgHa = +kgHa.toFixed(1);
      lote.data.planificacionSiembra[grupo].semillaBolsasTotal = sup > 0 ? bolsas : 0;
      lote.data.planificacionSiembra[grupo].semillaUnidadBolsa = ref.bolsaLabel;
      lote.data.planificacionSiembra[grupo].surcoM = surco;
    }
  }
}

function cvSincronizarSiembraYEconomia() {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (!lote) {
    if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote para sincronizar semilla y densidad', 'warn');
    return;
  }
  const dens = _val('cv-retaa-dens-edit');
  cvGuardarDensidad(dens);
  cvCalcularEquivalenciaSemilla();
  if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  cvRenderEstrategiaLote(lote, _val('cv-cultivo') || 'Soja');
  if (typeof window.amToast === 'function') {
    window.amToast('✅ Densidad, calibración y bolsas sincronizadas con Operativa, Siembra Variable y Economía', 'ok');
  }
}

// ── ASIGNAR CULTIVAR PRINCIPAL, MIX MULTI-CULTIVAR Y PROPIO ──
function cvUsarCultivarEnLote(nombre, empresa, gm, tec, cultivo, esPropio) {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (!lote) {
    if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote antes de asignar un cultivar', 'warn');
    return false;
  }
  const cult = cultivo || _val('cv-cultivo') || (lote.data && lote.data.cultivo) || 'Soja';
  const grupo = (cult === 'Trigo' || cult === 'Cebada' || cult === 'Colza') ? 'invierno' : 'verano';
  lote.data = lote.data || {};
  lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
  lote.data.planificacionSiembra[grupo] = lote.data.planificacionSiembra[grupo] || {};
  const sel = {
    nombre: String(nombre || ''),
    empresa: String(empresa || ''),
    gm: String(gm || ''),
    tec: String(tec || ''),
    cultivo: String(cult),
    propio: !!esPropio,
    fecha: new Date().toISOString().slice(0, 10)
  };
  lote.data.planificacionSiembra[grupo].cultivarElegido = sel;
  lote.data.cultivarElegido = sel;
  if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  if (typeof window.amBitacoraAgregar === 'function') {
    window.amBitacoraAgregar({
      tipo: 'siembra',
      loteId: lote.id,
      loteNombre: lote.nombre || 'Lote',
      cultivo: cult,
      nota: 'Cultivar elegido (' + (grupo === 'invierno' ? 'Fina' : 'Gruesa') + '): ' + sel.nombre + (sel.empresa ? ' (' + sel.empresa + ')' : '') + (sel.gm ? ' · ' + sel.gm : '') + (sel.tec ? ' · ' + sel.tec : '')
    });
  }
  if (typeof window.amToast === 'function') {
    window.amToast('✅ Cultivar ' + sel.nombre + ' asignado a ' + (lote.nombre || 'el lote'), 'ok');
  }
  try { cvActualizar(); } catch (_) {}
  return true;
}

function cvAgregarAlMix(nombre, empresa, gm, tec, cultivo) {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (!lote) {
    if (typeof window.amToast === 'function') window.amToast('Seleccioná un lote antes de armar un Mix', 'warn');
    return false;
  }
  const cult = cultivo || _val('cv-cultivo') || (lote.data && lote.data.cultivo) || 'Soja';
  const grupo = (cult === 'Trigo' || cult === 'Cebada' || cult === 'Colza') ? 'invierno' : 'verano';
  lote.data = lote.data || {};
  lote.data.planificacionSiembra = lote.data.planificacionSiembra || {};
  lote.data.planificacionSiembra[grupo] = lote.data.planificacionSiembra[grupo] || {};
  const plan = lote.data.planificacionSiembra[grupo];

  // Si todavía no había cultivar principal, asignarlo como principal primero
  if (!plan.cultivarElegido || !plan.cultivarElegido.nombre) {
    return cvUsarCultivarEnLote(nombre, empresa, gm, tec, cult);
  }
  if (plan.cultivarElegido.nombre === nombre) {
    if (typeof window.amToast === 'function') window.amToast('Ese cultivar ya es el principal. Elegí otro GM para el Mix.', 'info');
    return false;
  }
  plan.cultivarMix = { nombre: String(nombre), empresa: String(empresa || ''), gm: String(gm || ''), tec: String(tec || ''), cultivo: String(cult) };
  if (!plan.mixPctPrincipal) plan.mixPctPrincipal = 60;
  if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
  if (typeof window.amBitacoraAgregar === 'function') {
    window.amBitacoraAgregar({
      tipo: 'siembra',
      loteId: lote.id,
      loteNombre: lote.nombre || 'Lote',
      cultivo: cult,
      nota: `Estrategia Mix GM (${plan.mixPctPrincipal}/${100 - plan.mixPctPrincipal}): ${plan.cultivarElegido.nombre} + ${nombre} (${gm})`
    });
  }
  if (typeof window.amToast === 'function') window.amToast(`🔀 ${nombre} sumado al Mix del lote (${plan.mixPctPrincipal}/${100 - plan.mixPctPrincipal})`, 'ok');
  try { cvActualizar(); } catch (_) {}
  return true;
}

function cvSetMixPct(pct) {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (!lote || !lote.data || !lote.data.planificacionSiembra) return;
  const cult = _val('cv-cultivo') || 'Soja';
  const grupo = (cult === 'Trigo' || cult === 'Cebada' || cult === 'Colza') ? 'invierno' : 'verano';
  if (lote.data.planificacionSiembra[grupo]) {
    lote.data.planificacionSiembra[grupo].mixPctPrincipal = pct;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    cvRenderEstrategiaLote(lote, cult);
  }
}

function cvQuitarMix() {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  if (!lote || !lote.data || !lote.data.planificacionSiembra) return;
  const cult = _val('cv-cultivo') || 'Soja';
  const grupo = (cult === 'Trigo' || cult === 'Cebada' || cult === 'Colza') ? 'invierno' : 'verano';
  if (lote.data.planificacionSiembra[grupo]) {
    delete lote.data.planificacionSiembra[grupo].cultivarMix;
    delete lote.data.planificacionSiembra[grupo].mixPctPrincipal;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    cvActualizar();
  }
}

function cvToggleFormPropio(force) {
  const panel = _el('cv-custom-panel');
  if (!panel) return;
  if (typeof force === 'boolean') panel.classList.toggle('hidden', !force);
  else panel.classList.toggle('hidden');
}

function cvGuardarCultivarPropio() {
  const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
  const nombre = (_val('cv-prop-nombre') || '').trim();
  if (!nombre) {
    if (typeof window.amToast === 'function') window.amToast('Ingresá el nombre comercial del cultivar', 'warn');
    return false;
  }
  const empresa = (_val('cv-prop-empresa') || 'Propio').trim();
  const gm = (_val('cv-prop-gm') || 'Intermedio').trim();
  const tec = (_val('cv-prop-tec') || 'Propio').trim();
  const cultivo = _val('cv-cultivo') || (lote && lote.data && lote.data.cultivo) || 'Soja';

  if (lote) {
    lote.data = lote.data || {};
    lote.data.cultivaresPropios = Array.isArray(lote.data.cultivaresPropios) ? lote.data.cultivaresPropios : [];
    lote.data.cultivaresPropios = lote.data.cultivaresPropios.filter(p => !(p.nombre === nombre && p.cultivo === cultivo));
    lote.data.cultivaresPropios.unshift({ nombre, empresa, gm, tec, cultivo });
  }
  cvToggleFormPropio(false);
  ['cv-prop-nombre', 'cv-prop-empresa', 'cv-prop-gm', 'cv-prop-tec'].forEach(id => { const e = _el(id); if (e) e.value = ''; });
  return cvUsarCultivarEnLote(nombre, empresa, gm, tec, cultivo, true);
}

  // Exposición global
  window.cvUsarCultivarEnLote = cvUsarCultivarEnLote;
  window.cvAgregarAlMix = cvAgregarAlMix;
  window.cvSetMixPct = cvSetMixPct;
  window.cvQuitarMix = cvQuitarMix;
  window.cvToggleFormPropio = cvToggleFormPropio;
  window.cvGuardarCultivarPropio = cvGuardarCultivarPropio;
  window.cvSetPrioridad = cvSetPrioridad;
  window.cvSetTecnologia = cvSetTecnologia;
  window.cvAplicarDensidadSugerida = cvAplicarDensidadSugerida;
  window.cvSincronizarSiembraYEconomia = cvSincronizarSiembraYEconomia;
  window.cvCalcularMatchScore = cvCalcularMatchScore;
  window.cvActualizar = cvActualizar;
  window.dcSeleccionarCultivar = dcSeleccionarCultivar;
  window.CV_DB = CV_DB;
  window.CV_ZONAS = CV_ZONAS;
  window.CV_SEED_REF = CV_SEED_REF;
  window.cvGuardarDensidad = cvGuardarDensidad;
  window.cvCalcularEquivalenciaSemilla = cvCalcularEquivalenciaSemilla;

})();
