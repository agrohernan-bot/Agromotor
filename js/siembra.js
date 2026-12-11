// AGROMOTOR — siembra.js
// Diagnóstico de siembra · Open-Meteo · Score 0-100 · Pronóstico 7 días · Inversión térmica

(function() {
  window.AM = window.AM || {};
  window.AM.siembra = {};

  function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

  function _normCultSiembra(raw) {
    var clean = String(raw || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var mapa = { maiz:'Maíz', soja:'Soja', girasol:'Girasol', trigo:'Trigo', cebada:'Cebada', sorgo:'Sorgo', colza:'Colza' };
    if (mapa[clean]) return mapa[clean];
    var keys = Object.keys(mapa);
    for (var i = 0; i < keys.length; i++) {
      if (clean && clean.indexOf(keys[i]) !== -1) return mapa[keys[i]];
    }
    return 'Soja';
  }

  async function buscarAPI(){
    const[lat,lon]=parsCoord(gv('s-coord'));
    if(lat===null){alert('Formato no reconocido.\nEjemplos:\n• 33°23\'42.55"S 60°11\'29.87"W\n• -33.395, -60.192');return}
    try{localStorage.setItem('am_siembra_lat',String(lat));localStorage.setItem('am_siembra_lon',String(lon));}catch(_){}
    const btn=$('btn-api');btn.disabled=true;btn.textContent='⟳ Consultando...';
    setStatus('Obteniendo ubicación (OpenStreetMap)...');
    try{
      // 1. Nominatim
      let ubi=`${lat.toFixed(4)}, ${lon.toFixed(4)}`;
      try{
        const r=await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`,{headers:{'User-Agent':'AgroMotor/2.0'}});
        const d=await r.json(),a=d.address||{};
        const loc=a.city||a.town||a.village||a.county||'';
        const prov=a.state||'';
        ubi=[loc,prov].filter(Boolean).join(', ')||ubi;

        // --- AgroENSO Mapping ---
        const cleanState = prov.replace(/Provincia de/i, '').replace(/Provincia/i, '').trim();
        const cleanCounty = (a.county || a.city || a.town || a.village || '')
          .replace(/Departamento/i, '')
          .replace(/Partido de/i, '')
          .replace(/Partido/i, '')
          .replace(/Comuna de/i, '')
          .replace(/Comuna/i, '')
          .trim();

        if (cleanState && cleanCounty && typeof window.AM_SB !== 'undefined') {
          window.AM_SB.from('enso_rendimiento')
            .select('provincia_id, depto_id, provincia_nombre, depto_nombre')
            .ilike('provincia_nombre', cleanState)
            .ilike('depto_nombre', cleanCounty)
            .limit(1)
            .then(({ data, error }) => {
              if (!error && data && data.length > 0) {
                const match = data[0];
                const activeLote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
                if (activeLote) {
                  activeLote.data = activeLote.data || {};
                  activeLote.data.provincia_id = match.provincia_id;
                  activeLote.data.depto_id = match.depto_id;
                  activeLote.data.provincia_nombre = match.provincia_nombre;
                  activeLote.data.depto_nombre = match.depto_nombre;
                  if (typeof window.amGuardarLotesEstado === 'function') {
                    window.amGuardarLotesEstado();
                    console.log(`[ENSO Geocoding] Guardado: ${match.depto_nombre}, ${match.provincia_nombre} (Depto ID: ${match.depto_id}, Prov ID: ${match.provincia_id})`);
                  }
                }
              } else {
                console.warn('[ENSO Geocoding] No se encontró correspondencia para:', cleanCounty, cleanState, error);
              }
            });
        }
      }catch(e){}
      $('i-ubi').textContent=ubi;

      // 2. Suelo auto
      const sa=detSuelo(lat,lon);
      if(sa){$('s-suelo').value=sa;$('i-suelo').textContent=sa+' (auto)';$('s-sbadge').textContent='← auto'}
      else{$('i-suelo').textContent='No detectado — elegir manualmente'}

      setStatus('Consultando fuente meteorologica y de suelo - Open-Meteo...');

      // 3. Open-Meteo — llamada única con TODAS las variables
      const hoy=new Date();
      hoy.setHours(12,0,0,0);
      const fs=gv('s-fecha');
      const fsel=fs?new Date(fs+'T12:00:00'):hoy;
      const fmt=d=>d.toISOString().split('T')[0];
      const minApi=new Date(hoy);minApi.setDate(minApi.getDate()-3);
      const maxApi=new Date(hoy);maxApi.setDate(maxApi.getDate()+15);
      const apiRef=(fsel<minApi||fsel>maxApi)?hoy:fsel;
      const fechaFueraRango=apiRef.getTime()!==fsel.getTime();
      const ini=new Date(apiRef);ini.setDate(ini.getDate()-3);
      const fin=new Date(apiRef);fin.setDate(fin.getDate()+15);

      const meteoVars='&hourly=soil_temperature_0cm,soil_temperature_6cm,soil_temperature_18cm,'+
        'soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm,soil_moisture_27_to_81cm,'+
        'et0_fao_evapotranspiration,vapour_pressure_deficit,wind_speed_10m'+
        '&daily=temperature_2m_max,temperature_2m_min,'+
        'precipitation_probability_max,precipitation_sum,'+
        'et0_fao_evapotranspiration,growing_degree_days_base_0_limit_50,'+
        'wind_speed_10m_max,wind_gusts_10m_max,shortwave_radiation_sum';
      const meteoBase=`latitude=${lat}&longitude=${lon}&timezone=auto`;
      const url='https://api.open-meteo.com/v1/forecast?'+
        meteoBase+`&start_date=${fmt(ini)}&end_date=${fmt(fin)}`+meteoVars;
      const urlFallback='https://api.open-meteo.com/v1/forecast?'+
        meteoBase+'&past_days=3&forecast_days=16'+meteoVars;

      const data=await window.amOpenMeteo.fetchJson(url, {
        endpoint:'forecast',
        fallbackUrl:urlFallback
      });

      // Procesar hourly → avg diario
      const h=data.hourly||{},ht=h.time||[];
      const dh={};
      ht.forEach((t,i)=>{
        const d=t.split('T')[0];
        if(!dh[d])dh[d]={st0:[],st6:[],st18:[],sm01:[],sm13:[],sm39:[],sm927:[],sm2781:[],et0:[],vpd:[],wind:[]};
        if(h.soil_temperature_0cm?.[i]!=null)dh[d].st0.push(h.soil_temperature_0cm[i]);
        if(h.soil_temperature_6cm?.[i]!=null)dh[d].st6.push(h.soil_temperature_6cm[i]);
        if(h.soil_temperature_18cm?.[i]!=null)dh[d].st18.push(h.soil_temperature_18cm[i]);
        if(h.soil_moisture_0_to_1cm?.[i]!=null)dh[d].sm01.push(h.soil_moisture_0_to_1cm[i]*100);
        if(h.soil_moisture_1_to_3cm?.[i]!=null)dh[d].sm13.push(h.soil_moisture_1_to_3cm[i]*100);
        if(h.soil_moisture_3_to_9cm?.[i]!=null)dh[d].sm39.push(h.soil_moisture_3_to_9cm[i]*100);
        if(h.soil_moisture_9_to_27cm?.[i]!=null)dh[d].sm927.push(h.soil_moisture_9_to_27cm[i]*100);
        if(h.soil_moisture_27_to_81cm?.[i]!=null)dh[d].sm2781.push(h.soil_moisture_27_to_81cm[i]*100);
        if(h.et0_fao_evapotranspiration?.[i]!=null)dh[d].et0.push(h.et0_fao_evapotranspiration[i]);
        if(h.vapour_pressure_deficit?.[i]!=null)dh[d].vpd.push(h.vapour_pressure_deficit[i]);
        if(h.wind_speed_10m?.[i]!=null)dh[d].wind.push(h.wind_speed_10m[i]);
      });
      const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;

      const dd=data.daily||{},dt=dd.time||[];
      const dias=dt.map((fecha,i)=>{
        const x=dh[fecha]||{};
        return{fecha,
          tMax:dd.temperature_2m_max?.[i]??null,tMin:dd.temperature_2m_min?.[i]??null,
          precP:dd.precipitation_probability_max?.[i]??null,precS:dd.precipitation_sum?.[i]??null,
          et0d:dd.et0_fao_evapotranspiration?.[i]??null,
          gdd:dd.growing_degree_days_base_0_limit_50?.[i]??null,
          windMax:dd.wind_speed_10m_max?.[i]??null,
          rad:dd.shortwave_radiation_sum?.[i]??null,
          st0:avg(x.st0||[]),st6:avg(x.st6||[]),st18:avg(x.st18||[]),
          sm01:avg(x.sm01||[]),sm13:avg(x.sm13||[]),sm39:avg(x.sm39||[]),sm927:avg(x.sm927||[]),sm2781:avg(x.sm2781||[]),
          et0h:avg(x.et0||[]),vpdh:avg(x.vpd||[]),windh:avg(x.wind||[]),
        };
      });

      window._siembraDias=dias;

      const fselStr=fmt(apiRef);
      const dRef=dias.find(d=>d.fecha===fselStr)||dias.find(d=>d.fecha>=fselStr)||dias[3];
      const iRef=dias.indexOf(dRef);

      // GDD acumulados hasta fecha de siembra
      const gddAc=dias.slice(0,iRef+1).reduce((s,d)=>s+(d.gdd||0),0);
      window._gddAc=gddAc;

      // Lluvia 72h
      const lluv72=Math.max(...dias.slice(iRef,iRef+3).map(d=>d.precP||0));

      // Autocompletar sliders
      if(dRef){
        window._siembraCapas = {
          sm01: dRef.sm01, sm13: dRef.sm13, sm39: dRef.sm39, sm927: dRef.sm927,
          st0: dRef.st0, st6: dRef.st6, fecha: dRef.fecha
        };
        if(dRef.st6!=null)setR('s-t6',dRef.st6);
        if(dRef.st18!=null)setR('s-t18',dRef.st18);
        var _sm1Raw = dRef.sm39;
        var _sm1 = dRef.sm39, _sm2 = dRef.sm927, _sm3 = dRef.sm2781;
        if (typeof window.amReconcileOpenMeteoForLote === 'function' && (_sm1 != null || _sm2 != null || _sm3 != null)) {
          var _recSm = window.amReconcileOpenMeteoForLote({
            soil_moisture_3_to_9cm: _sm1 != null ? _sm1 / 100 : null,
            soil_moisture_9_to_27cm: _sm2 != null ? _sm2 / 100 : null,
            soil_moisture_27_to_81cm: _sm3 != null ? _sm3 / 100 : null
          });
          if (_recSm && _recSm.reconciled && _recSm.current) {
            if (_recSm.current.soil_moisture_3_to_9cm != null) _sm1 = _recSm.current.soil_moisture_3_to_9cm * 100;
            if (_recSm.current.soil_moisture_9_to_27cm != null) _sm2 = _recSm.current.soil_moisture_9_to_27cm * 100;
            if (_recSm.current.soil_moisture_27_to_81cm != null) _sm3 = _recSm.current.soil_moisture_27_to_81cm * 100;
          }
        }
        window._siembraSm1Delta = (_sm1 != null && _sm1Raw != null) ? (_sm1 - _sm1Raw) : 0;
        if (window._siembraCapas && _sm1 != null) {
          var _dlt = window._siembraSm1Delta;
          window._siembraCapas.sm39 = _sm1;
          if (window._siembraCapas.sm01 != null) window._siembraCapas.sm01 = Math.max(0, Math.min(50, window._siembraCapas.sm01 + _dlt * 0.7));
          if (window._siembraCapas.sm13 != null) window._siembraCapas.sm13 = Math.max(0, Math.min(50, window._siembraCapas.sm13 + _dlt * 0.85));
          if (_sm2 != null) window._siembraCapas.sm927 = _sm2;
        }
        if(_sm1!=null)setR('s-h1',Math.min(50,_sm1));
        if(_sm2!=null)setR('s-h2',Math.min(50,_sm2));
        if(_sm3!=null)setR('s-h3',Math.min(50,_sm3));
        if(dRef.et0d!=null)setR('s-et0',dRef.et0d,1);
        if(dRef.vpdh!=null)setR('s-vpd',dRef.vpdh,2);
        if(dRef.windh!=null)setR('s-viento',dRef.windh);
      }
      setR('s-lluv',lluv72);

      // Panel info
      $('i-temp').textContent=dRef?.st6!=null?dRef.st6.toFixed(1)+'°C':'—';
      $('i-hum').textContent=dRef?.sm39!=null?dRef.sm39.toFixed(1)+'%':'—';
      $('i-et0').textContent=dRef?.et0d!=null?dRef.et0d.toFixed(1)+' mm/d':'—';
      $('i-vpd').textContent=dRef?.vpdh!=null?dRef.vpdh.toFixed(2)+' kPa':'—';
      $('i-viento').textContent=dRef?.windh!=null?dRef.windh.toFixed(0)+' km/h':'—';
      $('i-gdd').textContent=gddAc>0?gddAc.toFixed(0)+' GDD':'—';
      const placeholder = $('api-info-placeholder');
      if(placeholder) placeholder.classList.add('hidden');
      $('api-info').classList.remove('hidden');

      renderPron(dias,fselStr);
      try{ calcSiembra(); }catch(_){}
      try{ renderGestionSiembra(); }catch(_){}
      const avisoFechaApi=fechaFueraRango?' con fecha actual (la fecha elegida queda fuera del pronóstico disponible)':'';
      setStatus('Actualizado: Open-Meteo'+avisoFechaApi+' - consultando NASA POWER (historico 30 anos)...',true);
      // Actualizar banner del asistente IA
      setTimeout(iaActualizarContextoBanner, 500);

      // Guardar diaRef globalmente para usar en compactación
      window._diaRef = dRef;

      // ── NASA POWER: llamada paralela, no bloquea si falla ──
      const buscarNasa = window.buscarNASAPower;
      const renderNasa = window.renderNASAPower;
      const buscarSuelo = window.buscarSoilGrids;
      const renderSuelo = window.renderSoilGrids;
      if (typeof buscarSuelo !== 'function' || typeof renderSuelo !== 'function') {
        throw new Error('Modulo de APIs de suelo no cargado');
      }
      const mesSimb = fsel.getMonth() + 1; // 1-12
      if (typeof buscarNasa === 'function' && typeof renderNasa === 'function') buscarNasa(lat, lon, mesSimb)
        .then(props => {
          renderNasa(props, mesSimb, lat, lon);
          setStatus('Actualizado: Open-Meteo'+avisoFechaApi+' + NASA POWER', false);
        })
        .catch(e => {
          // Falla silenciosa — Open-Meteo ya funcionó
          setStatus('Actualizado: Open-Meteo'+avisoFechaApi+'. NASA POWER no disponible; se mantiene estimacion operativa.', false);
          console.warn('NASA POWER:', e.message);
        });
      else console.warn('NASA POWER: modulo no cargado');

      // ── SOILGRIDS: mostrar DB interna INMEDIATAMENTE, luego intentar API real ──
      // Paso 1: mostrar datos internos de inmediato (siempre funciona)
      const sueloTipo = detSuelo(lat, lon) || 'Molisol';
      const datosInternos = await buscarSuelo(lat, lon); // tiene fallback garantizado
      // Siempre va a devolver algo (API real o DB interna)
      window._sgDatos = datosInternos;
      renderSuelo(datosInternos);
      renderSueloModulo(datosInternos);
      if ($('suelo-coord') && $('s-coord')?.value) $('suelo-coord').value = $('s-coord').value;
      if (datosInternos.textura) {
        const sel = $('s-suelo');
        if (sel) {
          sel.value = datosInternos.textura;
          $('s-sbadge').textContent = datosInternos.esFallback ? '← DB interna' : '← SoilGrids 250m';
        }
      }
      window._daReal = datosInternos.da;
      // Calcular compactación con los datos disponibles
      const humActualSG = parseFloat($('s-h1')?.value) || 22;
      const traficoSG   = parseInt($('s-trafico')?.value) || 0;
      const calcCompSG  = calcularCompactacion(datosInternos, humActualSG, traficoSG, window._diaRef);
      if (calcCompSG) {
        setR('s-compact', calcCompSG.mpaEstimado, 1);
        $('compact-source').textContent = datosInternos.esFallback
          ? '← estimado (DB interna pampa)'
          : '← calculado (SoilGrids + Open-Meteo)';
        $('compact-calc-info').textContent =
          `Índice S: ${calcCompSG.indiceS.toFixed(3)} · DA: ${datosInternos.da?.toFixed(2)||'—'} g/cm³ · Arcilla: ${datosInternos.clay?.toFixed(0)||'—'}% · MO: ${calcCompSG.mo?.toFixed(1)||'—'}%`;
        renderCompactacion(calcCompSG, datosInternos);
      }
      try{ calcSiembra(); }catch(_){}
      if (typeof window.amEnsoUpdateMacroCard === 'function') {
        window.amEnsoUpdateMacroCard();
      }
      if (typeof window.amEnsoRenderDetailedPanel === 'function') {
        window.amEnsoRenderDetailedPanel();
      }
      if (typeof cacheGuardar === 'function') setTimeout(cacheGuardar, 1000);
    }catch(e){
      const detalle = e && e.message ? e.message : 'error desconocido';
      setStatus('Completar manualmente: no se pudo consultar la fuente (' + detalle + '). Podes ingresar los datos manualmente.',false);
      console.error('[Siembra] Error al consultar APIs', e);
    }finally{btn.disabled=false;btn.textContent='🌡️ Obtener datos'}
  }

  // ── PRONÓSTICO ──
  function renderPron(dias,fRef){
    const cult=_normCultSiembra(gv('s-cultivo')),suelo=DB.suelo[gv('s-suelo')]?gv('s-suelo'):'Molisol';
    const tMinC=DB.tMin[cult]||10,hRef=DB.hum[suelo]?.[cult];
    const hoy=new Date().toISOString().split('T')[0];
    const smDelta = Number(window._siembraSm1Delta) || 0;
    const dias17=dias.filter(d=>{const df=(new Date(d.fecha+'T12:00')-new Date(fRef+'T12:00'))/86400e3;return df>=-2&&df<=16});

    const hdr=`<div class="pr hdr pr-hdr">
      <div>Fecha</div><div class="mn">T°sue.</div><div class="mn">Hum%</div>
      <div class="mn">ET₀</div><div class="mn">Viento</div><div class="mn">Lluv%</div><div>Estado</div>
    </div>`;

    const rows=dias17.map(d=>{
      const esR=d.fecha===fRef,diff=Math.round((new Date(d.fecha+'T12:00')-new Date(fRef+'T12:00'))/86400e3);
      const lbl=esR?'📌 Siembra':d.fecha===hoy?'Hoy':diff>0?`+${diff}d`:`${diff}d`;
      const smAdj = d.sm39 != null ? Math.max(0, Math.min(50, d.sm39 + smDelta)) : null;
      let est='—',ch='';
      if(d.st6!=null&&smAdj!=null){
        const hOk=hRef?smAdj>=hRef.n&&smAdj<=hRef.x:true,tOk=d.st6>=tMinC,wOk=!d.windMax||d.windMax<25;
        if(hOk&&tOk&&wOk){est='✅ Apto';ch='ok-chip'}
        else if(!tOk&&!hOk){est='🚫 T°+H°';ch='danger-chip'}
        else if(!tOk){est='⚠️ T° baja';ch='warn-chip'}
        else if(!wOk){est='⚠️ Viento';ch='warn-chip'}
        else{est='⚠️ Humedad';ch='warn-chip'}
      }
      const ec=d.et0d!=null?(d.et0d>6?'color:#F07152':d.et0d>4?'color:#E8B84B':'color:#6EE09A'):'';
      const wc=d.windMax!=null?(d.windMax>25?'color:#F07152':d.windMax>15?'color:#E8B84B':''):'';
      return`<div class="pr ${esR?'today':''}">
        <div><span class="pr-day-lbl">${lbl}</span><br>${d.fecha.slice(5).replace('-','/')}</div>
        <div class="mn">${d.st6!=null?d.st6.toFixed(1)+'°':'—'}</div>
        <div class="mn">${smAdj!=null?smAdj.toFixed(1)+'%':'—'}</div>
        <div class="mn" style="${ec}">${d.et0d!=null?d.et0d.toFixed(1):'—'}</div>
        <div class="mn" style="${wc}">${d.windMax!=null?d.windMax.toFixed(0):'—'}</div>
        <div class="mn">${d.precP!=null?d.precP+'%':'—'}</div>
        <div><span class="chip ${ch}">${est}</span></div>
      </div>`;
    }).join('');

    $('pron-card').classList.remove('hidden');
    $('pron-tabla').innerHTML=hdr+rows;
  }

  // ── DIAGNÓSTICO SIEMBRA ──
  function calcSiembra(){
    const loteActS = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const ctxCampS = loteActS && typeof window.amGetContextoCampania === 'function'
      ? window.amGetContextoCampania(loteActS, { grupo: window.AM_CAMPANIA_GRUPO_ACTIVO || '' })
      : null;
    const rawCult = gv('s-cultivo') || (ctxCampS && ctxCampS.cultivoLabel) || (loteActS && loteActS.data && loteActS.data.cultivo) || 'Soja';
    const cult = _normCultSiembra(rawCult);
    if ($('s-cultivo') && $('s-cultivo').value !== cult) $('s-cultivo').value = cult;
    const rawSuelo = gv('s-suelo') || (ctxCampS && ctxCampS.suelo) || 'Molisol';
    const suelo = DB.suelo[rawSuelo] ? rawSuelo : 'Molisol';
    const h1=+gv('s-h1'),h2=+gv('s-h2'),h3=+gv('s-h3');
    const lluv=+gv('s-lluv'),t6=+gv('s-t6'),t18=+gv('s-t18');
    const rast=gv('s-rast')==='si',comp=+gv('s-compact');
    const et0=+gv('s-et0'),vpd=+gv('s-vpd'),viento=+gv('s-viento');

    const hRef=DB.hum[suelo]?.[cult],sRef=DB.suelo[suelo],prof=DB.prof[suelo]?.[cult];
    const tMin=DB.tMin[cult],tId=DB.tId[cult];
    if(!hRef||!prof||!sRef)return;

    const tEf=rast?t6-1.5:t6;
    const{cc,pm}=sRef;

    // Agua útil total: θ volumétrica × espesor. La densidad aparente no
    // interviene porque Open-Meteo ya entrega m³ de agua por m³ de suelo.
    const sueloEfectivo = Object.assign({}, window._sgDatos || {});
    const labHidrico = window._labDatos || {};
    if (labHidrico.da != null) sueloEfectivo.da = labHidrico.da;
    if (labHidrico.cc != null) sueloEfectivo.cc = labHidrico.cc;
    if (labHidrico.pmp != null) sueloEfectivo.pmp = labHidrico.pmp;
    if (labHidrico.retencionBase) sueloEfectivo.retencionBase = labHidrico.retencionBase;
    const perfilAgua = typeof window.amSoilWaterProfile === 'function'
      ? window.amSoilWaterProfile([
          {theta:h1,depthCm:6,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sueloEfectivo,3,9):sueloEfectivo},
          {theta:h2,depthCm:18,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sueloEfectivo,9,27):sueloEfectivo},
          {theta:h3,depthCm:54,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sueloEfectivo,27,81):sueloEfectivo}
        ], suelo, sueloEfectivo, {cultivo:cult, et0:et0, kc:0.4})
      : null;
    const auMm = perfilAgua
      ? perfilAgua.aguaUtilMm
      : (Math.max(0,h1-pm)*6 + Math.max(0,h2-pm)*18 + Math.max(0,h3-pm)*54) / 10;
    const awcMm = perfilAgua
      ? perfilAgua.capacidadUtilMm
      : ((cc-pm)*78/10);
    try {
      localStorage.setItem('am_lote_awc_mm', String(Math.round(awcMm)));
      localStorage.setItem('am_fen_agua_perfil', String(Math.round(auMm)));
    } catch (_) {}
    const fechaDiag=gv('s-fecha');
    const diasPron=(window._siembraDias||[]).filter(d=>!fechaDiag||d.fecha>=fechaDiag).slice(0,16);
    const outlookAgua=(perfilAgua&&diasPron.length&&typeof window.amSoilWaterOutlook==='function')
      ? window.amSoilWaterOutlook(perfilAgua,diasPron.map((d,idx)=>{
          const etapa=typeof window.amCropWaterStage==='function'
            ? window.amCropWaterStage(cult,idx,150) : {kc:0.4};
          const modelo=(d.sm39!=null&&d.sm927!=null&&d.sm2781!=null)
            ? window.amSoilWaterProfile([
                {theta:d.sm39,depthCm:6,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sueloEfectivo,3,9):sueloEfectivo},
                {theta:d.sm927,depthCm:18,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sueloEfectivo,9,27):sueloEfectivo},
                {theta:d.sm2781,depthCm:54,sg:typeof window.amSoilAtDepth==='function'?window.amSoilAtDepth(sueloEfectivo,27,81):sueloEfectivo}
              ],suelo,sueloEfectivo,{cultivo:cult,et0:d.et0d,kc:etapa.kc})
            : null;
          return{
            fecha:d.fecha,et0:d.et0d,kc:etapa.kc,
            precipitacion:d.precS,probabilidad:d.precP,modeloPerfil:modelo,
            capacidadUtilMm:modelo?modelo.capacidadUtilMm:null
          };
        }),{cultivo:cult,sg:sueloEfectivo,horizonte:Math.min(16,diasPron.length||16)})
      : null;
    const margenSinEstres=perfilAgua?Math.max(0,perfilAgua.aguaUtilMm-perfilAgua.umbralUtilMm):auMm;
    const demandaDiaria=perfilAgua&&perfilAgua.etc>0?perfilAgua.etc:et0;
    const diasR=outlookAgua?outlookAgua.diasOperativos:(demandaDiaria>0?Math.floor(margenSinEstres/demandaDiaria):null);
    const diasRNum=diasR==null?999:diasR;
    const diasRLabel=diasR==null?'>16':String(diasR);

    // Scores
    // HUMEDAD
    let sH,eH,mH;
    if(h1<hRef.n){sH=lluv>=70?55:Math.max(0,40-(hRef.n-h1)*3);eH=lluv>=70?'a':'r';mH=lluv>=70?`Humedad baja (${h1}%) pero lluvia pronosticada (${lluv}%) podría compensar. Evaluar siembra preventiva.`:`Humedad insuficiente (${h1}% < mín ${hRef.n}%). Sin lluvia prevista, no se recomienda sembrar.`}
    else if(h1>hRef.x){sH=Math.max(20,70-(h1-hRef.x)*4);eH='r';mH=`Humedad excesiva (${h1}% > máx ${hRef.x}%). Riesgo de pudrición de semilla y problemas de apertura de surco.`}
    else{sH=Math.min(100,100-Math.abs(h1-hRef.i)*3);eH=lluv>=80&&h1>hRef.i?'a':'v';mH=eH==='v'?`Humedad óptima (${h1}%). Condición ideal para siembra a ${prof[1]} cm.`:`Humedad adecuada (${h1}%) pero lluvia (${lluv}%) podría exceder el máximo. Sembrar a profundidad máxima (${prof[2]} cm).`}

    // TEMPERATURA
    let sT,eT,mT;
    if(tEf<tMin){sT=Math.max(0,30-(tMin-tEf)*5);eT='r';mT=`Temperatura insuficiente (${tEf.toFixed(1)}°C < mín ${tMin}°C para ${cult}). Alto riesgo de falla en germinación.`}
    else if(tEf<tId){sT=60+(tEf-tMin)/(tId-tMin)*40;eT='a';mT=`Temperatura aceptable pero subóptima (${tEf.toFixed(1)}°C). Germinación lenta. Ideal: ${tId}°C.`}
    else{sT=100;eT='v';mT=`Temperatura óptima (${tEf.toFixed(1)}°C ≥ ${tId}°C). Germinación normal esperada.`}
    const gradT=t6-t18;
    if(gradT>3)mT+=` Gradiente positivo 6→18cm (+${gradT.toFixed(1)}°C) — favorable para emergencia rápida.`;
    else if(gradT<-2)mT+=` ⚠️ INVERSIÓN TÉRMICA: suelo más frío en superficie (${gradT.toFixed(1)}°C). Riesgo de emergencia lenta o encostramiento térmico — considerar retrasar la siembra.`;

    // RESERVA HÍDRICA (ET₀)
    let sE,eE,mE;
    if(diasRNum>=14){sE=100;eE='v';mE=`Reserva hídrica sólida: ${auMm.toFixed(0)} mm útiles → ${diasRLabel} días sin alcanzar el umbral de estrés.`}
    else if(diasRNum>=7){sE=70;eE='a';mE=`Reserva moderada: ${auMm.toFixed(0)} mm útiles → ${diasRLabel} días sin estrés con la demanda prevista del cultivo.`}
    else{sE=25;eE='r';mE=`Reserva crítica: ${auMm.toFixed(0)} mm útiles → ${diasRLabel} días hasta el umbral de estrés.`}
    if(outlookAgua&&outlookAgua.lluviaPuente){
      const lp=outlookAgua.lluviaPuente;
      mE+=` Lluvia probable: ${lp.precipitacion.toFixed(0)} mm (${lp.probabilidad.toFixed(0)}%) ${outlookAgua.puente==='antes'?'antes':'después'} del umbral.`;
    }

    // VPD
    let sV,eV,mV;
    if(vpd<0.4){sV=80;eV='a';mV=`VPD muy bajo (${vpd.toFixed(2)} kPa). Transpiración reducida. Riesgo de enfermedades fúngicas por alta humedad foliar.`}
    else if(vpd<=1.6){sV=100;eV='v';mV=`VPD óptimo (${vpd.toFixed(2)} kPa). Demanda atmosférica normal — condición favorable para establecimiento del cultivo.`}
    else if(vpd<=2.5){sV=60;eV='a';mV=`VPD elevado (${vpd.toFixed(2)} kPa). Estrés hídrico moderado. Germinación más lenta y mayor exigencia de establecimiento.`}
    else{sV=20;eV='r';mV=`VPD muy alto (${vpd.toFixed(2)} kPa). Estrés hídrico severo — evapotranspiración máxima. Postergar siembra de ser posible.`}

    // VIENTO
    let sW,eW,mW;
    if(viento<10){sW=100;eW='v';mW=`Viento calmo (${viento} km/h). Condiciones operativas ideales.`}
    else if(viento<20){sW=85;eW='v';mW=`Viento moderado (${viento} km/h). Sin restricciones para siembra.`}
    else if(viento<30){sW=50;eW='a';mW=`Viento fuerte (${viento} km/h). Puede afectar distribución de semilla en sembradoras a chorrillo. No aplicar herbicidas.`}
    else{sW=15;eW='r';mW=`Viento muy fuerte (${viento} km/h). No se recomienda sembrar ni aplicar agroquímicos.`}

    // COMPACTACIÓN
    let sC,eC,mC;
    if(comp<1){sC=100;eC='v';mC=`Resistencia baja (${comp} MPa). Condición ideal para penetración de raíces.`}
    else if(comp<2){sC=90-(comp-1)*30;eC='v';mC=`Resistencia normal (${comp} MPa). Sin restricciones significativas.`}
    else if(comp<3){sC=60-(comp-2)*30;eC='a';mC=`Resistencia moderada (${comp} MPa). Puede limitar raíces. Evaluar subsolado.`}
    else{sC=Math.max(10,30-(comp-3)*20);eC='r';mC=`Resistencia alta (${comp} MPa). Limitación severa al crecimiento radicular. Se recomienda laboreo.`}

    // SCORE GLOBAL (ponderado)
    const sg=Math.round(sH*.30+sT*.25+sE*.15+sV*.10+sC*.15+sW*.05);
    const[dec,dCol,dIco]=sg>=75?['APTO PARA SIEMBRA','#1A5C2A','✅']:sg>=50?['SIEMBRA CON PRECAUCIÓN','#7A4A10','⚠️']:['NO RECOMENDADO SEMBRAR','#7A1A0A','🚫'];

    let profRec;
    if(eH==='v'&&lluv<60)profRec=`${prof[1]} cm (profundidad ideal)`;
    else if(lluv>=70||h1>hRef.i)profRec=`${prof[2]} cm (máxima — evitar pudrición por exceso hídrico)`;
    else if(h1<hRef.n)profRec=`${prof[2]} cm (máxima — alcanzar humedad disponible)`;
    else profRec=`${prof[1]} cm`;

    const gdd=window._gddAc||0;
    const gddTxt=gdd>0?` · ${gdd.toFixed(0)} GDD acumulados`:'';

    // Persistir datos de siembra para módulos dependientes (fenologia, alertas, informe-cierre)
    try{
      const fecha=gv('s-fecha');
      if(fecha)localStorage.setItem('am_siembra_fecha',fecha);
      localStorage.setItem('am_siembra_cultivo',cult);
      localStorage.setItem('am_cultivo',cult);
      // Coordenadas: refrescar desde el campo por si no pasaron por buscarAPI
      const coordParsed=parsCoord(gv('s-coord'));
      if(coordParsed[0]!==null){
        localStorage.setItem('am_siembra_lat',String(coordParsed[0]));
        localStorage.setItem('am_siembra_lon',String(coordParsed[1]));
      }
    }catch(_){}

    // ÉPOCA DE SIEMBRA — usa amEvaluarModalidadFecha con lat+lon y antecesor (reconoce 2ª época / Maíz tardío)
    let epocaHtml = '';
    try {
      const fechaSb = gv('s-fecha');
      const rawCoordSb = gv('s-coord') || (loteActS && loteActS.data && loteActS.data.coord) || '';
      const coordSb = typeof parsCoord === 'function' ? parsCoord(rawCoordSb) : [null, null];
      const latSb = coordSb[0], lonSb = coordSb[1];
      let zonaSb = null;
      if (latSb != null && lonSb != null) {
        if (lonSb > -60.5 && latSb >= -34.0 && latSb <= -25.0) zonaSb = 'nea';
        else if (latSb > -29.0 && lonSb <= -60.5) zonaSb = 'noa';
        else if (lonSb <= -63.5 && latSb < -29.0 && latSb >= -38.5) zonaSb = 'semiarida';
        else if (latSb < -35.5) zonaSb = 'pampeana_sur';
        else zonaSb = 'pampeana_norte';
      } else if (typeof window.detectarZona === 'function') {
        zonaSb = window.detectarZona(latSb, lonSb);
      }
      const antSb = (loteActS && loteActS.data && loteActS.data.antecesor) || '';
      const esPostFinaSb = /^(trigo|cebada|colza)$/i.test(String(antSb).trim())
        || !!(loteActS && loteActS.data && loteActS.data.planificacionSiembra && loteActS.data.planificacionSiembra.invierno && loteActS.data.planificacionSiembra.invierno.cultivo && loteActS.data.planificacionSiembra.invierno.cultivo !== 'ninguno');
      if (fechaSb && zonaSb && typeof window.amEvaluarModalidadFecha === 'function') {
        const modSb = window.amEvaluarModalidadFecha(cult, zonaSb, fechaSb, esPostFinaSb, 'actual');
        if (modSb && modSb.cerrada) {
          epocaHtml = `<div class="alert danger" style="margin-bottom:.85rem"><span class="ai">⏰</span><div class="ac">
            <strong>Fuera de ventana de siembra (${esc(cult)})</strong> — ${esc(modSb.notaAgro || 'Revisá el calendario para tu zona.')}
          </div></div>`;
        } else if (modSb && modSb.clase && modSb.clase !== 'primera') {
          const icoMod = modSb.alertaChicharrita ? '🦟' : '📅';
          const toneMod = modSb.clase === 'muy-tardia' ? 'warn' : 'info';
          const extraChich = (modSb.alertaChicharrita && !/chicharrita/i.test(modSb.notaAgro || '')) ? ' · Priorizar híbridos tolerantes a Spiroplasma/Chicharrita.' : '';
          epocaHtml = `<div class="alert ${toneMod}" style="margin-bottom:.85rem"><span class="ai">${icoMod}</span><div class="ac">
            <strong>Modalidad activa: ${esc(modSb.badge || modSb.modalidad)}</strong> — ${esc(modSb.notaAgro || '')}${extraChich}
          </div></div>`;
        }
      }
    } catch(_) {}

    // RENDER
    $('s-ph').classList.add('hidden');$('s-res').classList.remove('hidden');

    $('s-banner').innerHTML=epocaHtml+`<div style="background:${dCol};border-radius:12px;padding:1.2rem 1.5rem;margin-bottom:1rem;display:flex;align-items:center;gap:1rem">
      <span style="font-size:1.8rem">${dIco}</span>
      <div>
        <div style="font-family:'DM Serif Display',serif;font-size:1.3rem;color:white">${dec}</div>
        <div style="font-size:.74rem;color:rgba(255,255,255,.65);margin-top:.2rem">${cult} · ${suelo} · Score: ${sg}/100${gddTxt}</div>
      </div>
    </div>`;

    // ── Perfil 0-15 cm: Línea de Humedad vs Fuerza de Emergencia (SVG) ──
    let lineaRes = null;
    try {
      const capasLive = window._siembraCapas || {};
      const sm01Use = Number.isFinite(capasLive.sm01) ? capasLive.sm01 : Math.max(0, h1 - Math.min(8, et0 * 1.1));
      const sm13Use = Number.isFinite(capasLive.sm13) ? capasLive.sm13 : Math.max(0, h1 - Math.min(4, et0 * 0.55));
      lineaRes = siembraCalcularLineaHumedad({
        cult, suelo, sm01: sm01Use, sm13: sm13Use, sm39: h1, sm927: h2,
        compact: comp, t6: tEf, sg: sueloEfectivo, lab: labHidrico
      });
      const lineaBox = $('s-linea-humedad');
      if (lineaBox && lineaRes) {
        lineaBox.innerHTML = siembraRenderLineaHumedadSVG(lineaRes, cult, suelo);
      }
      if (typeof window.siembraRenderCalibrador === 'function') {
        window.siembraRenderCalibrador();
      }
    } catch(_) {}

    const profKpiVal = lineaRes ? lineaRes.profRecCm.toFixed(1) : String(prof[1]);
    $('s-kpis').innerHTML=`
      <div class="kc ${sg<50?'danger':sg<75?'warn':''}"><div class="kl">Score global</div><div class="kv">${sg}</div><div class="ku">/ 100</div></div>
      <div class="kc ${eE==='r'?'warn':eE==='a'?'warn':'neutral'}"><div class="kl">Autonomía sin estrés</div><div class="kv">${diasRLabel}</div><div class="ku">días · ETc + pronóstico</div></div>
      <div class="kc ${eV==='r'?'danger':eV==='a'?'warn':'neutral'}"><div class="kl">VPD</div><div class="kv">${vpd.toFixed(1)}</div><div class="ku">kPa</div></div>
      <div class="kc ${eW==='r'?'danger':eW==='a'?'warn':'neutral'}"><div class="kl">Viento</div><div class="kv">${viento}</div><div class="ku">km/h</div></div>
      <div class="kc neutral"><div class="kl">Agua útil (0–81 cm)</div><div class="kv">${auMm.toFixed(0)}</div><div class="ku">mm en perfil</div></div>
      ${perfilAgua?`<div class="kc neutral"><div class="kl">Humedad volumétrica</div><div class="kv">${(perfilAgua.thetaVolumetrica*100).toFixed(1)}</div><div class="ku">% vol · Open-Meteo</div></div>`:''}
      ${perfilAgua?`<div class="kc ${perfilAgua.estado==='estres'||perfilAgua.estado==='pmp'?'warn':'neutral'}"><div class="kl">Disponibilidad útil</div><div class="kv">${perfilAgua.pct.toFixed(0)}</div><div class="ku">% · estrés &lt;${perfilAgua.pctCritico.toFixed(0)}%</div></div>`:''}
      <div class="kc blue"><div class="kl">Prof. recomendada</div><div class="kv">${profKpiVal}</div><div class="ku">cm (línea de humedad)</div></div>`;

    const inds=[
      {l:'Humedad cama de siembra (3–9 cm)',s:sH,e:eH,v:`${h1}%`,r:`${hRef.n}-${hRef.x}%`},
      {l:'Temperatura suelo (6 cm)',s:sT,e:eT,v:`${tEf.toFixed(1)}°C`,r:`≥${tMin}°C`},
      {l:'Autonomía hídrica (0–81 cm)',s:sE,e:eE,v:`${diasRLabel} días`,r:'hasta umbral de estrés'},
      {l:'VPD atmosférico',s:sV,e:eV,v:`${vpd.toFixed(2)} kPa`,r:'0.4–1.6 kPa'},
      {l:'Compactación',s:sC,e:eC,v:`${comp} MPa`,r:'<2.0 MPa'},
      {l:'Viento operativo',s:sW,e:eW,v:`${viento} km/h`,r:'<20 km/h'},
    ];
    $('s-inds').innerHTML=inds.map(x=>`
      <div style="margin-bottom:.8rem">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.22rem">
          <div style="font-size:.79rem;font-weight:600;color:#EDE0C4">${x.l}</div>
          <div class="sema ${x.e}"><div class="sema-dot"></div>${x.v} · ${x.r}</div>
        </div>
        <div class="pb"><div class="pf ${x.s<50?'danger':x.s<70?'warn':''}" style="width:${x.s}%"></div></div>
      </div>`).join('');

    const tipos={v:'ok',a:'warn',r:'danger'};
    const iconos={v:'✅',a:'⚠️',r:'🚫'};
    const msgs=[[mH,eH],[mT,eT],[mE,eE],[mV,eV],[mC,eC],[mW,eW]];
    let surcoHtml = '';
    try {
      const loteSurco = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      const planSurco = loteSurco && loteSurco.data ? loteSurco.data.nutricionPlan : null;
      if (planSurco && window.AM && window.AM.surcoGuardrails) {
        const surcoEval = planSurco.surcoGuardrails || window.AM.surcoGuardrails.evaluateNutritionPlan(planSurco, { modulo: 'siembra' });
        if (surcoEval && surcoEval.alerts && surcoEval.alerts.length) {
          surcoHtml = window.AM.surcoGuardrails.renderAlerts(surcoEval.alerts, { compact: true, summaryMode: true });
        }
      }
    } catch(_) {}
    $('s-recs').innerHTML=msgs.map(([m,e])=>`<div class="alert ${tipos[e]}"><span class="ai">${iconos[e]}</span><div class="ac">${m}</div></div>`).join('')+surcoHtml;

    // Exponer resultado para captura en dlRegistrarSiembra y tarjeta viva en Planificación
    try {
      const _ltR = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
      window.AM_SIEMBRA_LAST_RESULT = {
        loteId: _ltR ? _ltR.id : null,
        score: sg, label: dec,
        humedad: h1, vpd, viento,
        diasReserva: diasR,
        profRecCm: lineaRes ? lineaRes.profRecCm : null,
        lineaHumCm: lineaRes ? lineaRes.lineaHumCm : null,
        lineaEstado: lineaRes ? lineaRes.estado : null,
        lineaVeredicto: lineaRes ? lineaRes.veredictoCorto : null,
        fechaDiag: gv('s-fecha'),
        ts: Date.now(),
      };
      if (_ltR && lineaRes) {
        _ltR.data = _ltR.data || {};
        _ltR.data.ultimoDiagSiembra = {
          score: sg,
          profRecCm: lineaRes.profRecCm,
          lineaHumCm: lineaRes.lineaHumCm,
          estado: lineaRes.estado,
          veredictoCorto: lineaRes.veredictoCorto,
          cultivo: cult,
          at: new Date().toISOString()
        };
        if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
      }
    } catch(_) {}

    // Botón "Registrar siembra" si hay un grupo en pre-siembra para este lote
    const _sRegDiv = $('s-registrar-btn');
    if (_sRegDiv) {
      try {
        const _ltReg = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
        const _fgReg = (_ltReg && _ltReg.data && _ltReg.data.faseGrupos) || {};
        const _preReg = ['verano','invierno'].filter(g => _fgReg[g] === 'pre-siembra');
        const _grupoReg = window.AM_SIEMBRA_CURRENT_GRUPO || _preReg[0] || null;
        if (_grupoReg && _ltReg && _fgReg[_grupoReg] === 'pre-siembra') {
          const _liReg = _ltReg.id;
          _sRegDiv.innerHTML = `<div style="margin-top:1.2rem;padding-top:1rem;border-top:1px solid rgba(74,46,26,.12)">
            <button onclick="window.dlRegistrarSiembra('${_liReg}','${_grupoReg}')"
              style="background:#2A5A3A;color:#fff;border:none;border-radius:10px;padding:.7rem 1.4rem;font-size:.88rem;font-weight:700;cursor:pointer;width:100%">
              ✅ Registrar siembra realizada
            </button>
          </div>`;
        } else { _sRegDiv.innerHTML = ''; }
      } catch(_) { _sRegDiv.innerHTML = ''; }
    }
  }

  // ══════════════════════════════════════════════════════
  // GESTIÓN DE SIEMBRA EN CURSO
  // Motor de aptitud diaria + ventanas de siembra + progreso
  // ══════════════════════════════════════════════════════

  // Clasifica un día según humedad de suelo, temperatura (ventana 3 días),
  // lluvia y viento. dias = array completo del forecast; i = índice del día.
  function clasificarDiaSiembra(dias, i, cult, suelo) {
    const d = dias[i];
    const sRef = DB.suelo[suelo] || { cc:34, pm:12 };
    const tMin = DB.tMin[cult] || 8;
    const cc = sRef.cc, pm = sRef.pm;
    const h = d.sm39, t = d.st6;
    const precip = d.precS != null ? d.precS : 0;
    const wind = d.windMax != null ? d.windMax : 0;

    // Humedad → condición + agua disponible
    let condHum = '—', aguaDisp = null, humSembrable = false;
    if (h != null) {
      aguaDisp = Math.max(0, h - pm);
      if (h <= pm) { condHum = 'Muy seco'; humSembrable = false; }
      else if (h >= cc) { condHum = 'Anegado'; humSembrable = false; }
      else { condHum = 'Agua útil'; humSembrable = true; }
    }

    // Temperatura: ventana de 3 días (hoy + 2 previos), todos ≥ tMin
    let tempApta = true;
    if (t == null) { tempApta = false; }
    else {
      for (let k = Math.max(0, i - 2); k <= i; k++) {
        if (dias[k].st6 == null || dias[k].st6 < tMin) { tempApta = false; break; }
      }
    }

    // Profundidad dinámica (más profundo cuanto más seco, dentro del rango del suelo)
    let prof = null;
    const profR = (DB.prof[suelo] && DB.prof[suelo][cult]) || null;
    if (profR && humSembrable && h != null) {
      const mp = profR[0], xp = profR[2];
      prof = (mp + (xp - mp) * ((cc - h) / (cc - pm))).toFixed(1);
    }

    // Estado final por prioridad
    let estado, emoji, label;
    if (precip > 5)                  { estado='lluvia';  emoji='🔴'; label='Lluvia ' + precip.toFixed(0) + ' mm'; }
    else if (h != null && h >= cc)   { estado='anegado'; emoji='⛔'; label='Suelo saturado'; }
    else if (h != null && h <= pm)   { estado='seco';    emoji='🟤'; label='Muy seco'; }
    else if (!tempApta)              { estado='frio';    emoji='🔵'; label='Temp. baja'; }
    else if (wind > 25)              { estado='viento';  emoji='💨'; label='Viento ' + wind.toFixed(0) + ' km/h'; }
    else if (humSembrable && tempApta) { estado='apto';  emoji='🟢'; label='Apto'; }
    else                             { estado='marginal';emoji='🟡'; label='Marginal'; }

    return { fecha:d.fecha, estado, emoji, label, condHum, aguaDisp, tempApta, prof,
             h, t, precip, wind, sembrable: (estado==='apto'||estado==='marginal') };
  }

  // Genera recomendación inteligente a partir de la secuencia de días.
  function generarRecomendacion(clasif, idxHoy) {
    if (!clasif.length) return null;
    const hoy = clasif[idxHoy] || clasif[0];
    const futuros = clasif.slice(idxHoy);

    // Próxima lluvia
    let proxLluvia = -1;
    for (let k = 1; k < futuros.length; k++) {
      if (futuros[k].estado === 'lluvia') { proxLluvia = k; break; }
    }
    // Próxima ventana sembrable y su largo
    let proxVentana = -1, largoVentana = 0;
    for (let k = 0; k < futuros.length; k++) {
      if (futuros[k].sembrable) {
        if (proxVentana === -1) proxVentana = k;
        largoVentana++;
      } else if (proxVentana !== -1) {
        break;
      }
    }

    let nivel, titulo, detalle;
    const fechaLbl = f => { const p = f.split('-'); return p[2] + '/' + p[1]; };

    if (hoy.estado === 'lluvia') {
      nivel = 'esperar'; titulo = '⛔ No sembrar hoy — lluvia';
      const sig = proxVentana >= 0 ? '· Próxima ventana: ' + fechaLbl(futuros[proxVentana].fecha) + (largoVentana>1?' ('+largoVentana+' días)':'') : '· Sin ventana clara en el pronóstico';
      detalle = 'Hay ' + hoy.precip.toFixed(0) + ' mm previstos. ' + sig;
    } else if (hoy.estado === 'anegado') {
      let diasSecado = 0;
      for (let k = 1; k < futuros.length; k++) { if (futuros[k].estado !== 'anegado') break; diasSecado++; }
      nivel = 'esperar'; titulo = '⛔ Suelo saturado — esperá ' + (diasSecado>0?diasSecado+' día'+(diasSecado>1?'s':''):'el drenaje');
      detalle = proxVentana >= 0 ? 'El suelo drena hacia ' + fechaLbl(futuros[proxVentana].fecha) + '. No ingreses hasta entonces para evitar compactación.' : 'Monitoreá el drenaje antes de ingresar.';
    } else if (hoy.estado === 'seco') {
      nivel = 'esperar'; titulo = '🟤 Suelo muy seco — riesgo de mala implantación';
      detalle = proxLluvia >= 0 ? 'Lluvia prevista el ' + fechaLbl(futuros[proxLluvia].fecha) + ' podría mejorar la humedad. Evaluá esperar.' : 'Sin lluvia en el pronóstico. Considerá sembrar más profundo para alcanzar humedad.';
    } else if (hoy.estado === 'frio') {
      nivel = 'precaucion'; titulo = '🔵 Temperatura de suelo baja';
      detalle = 'La germinación será lenta. ' + (proxVentana>=0 && futuros[proxVentana].estado==='apto' ? 'Mejores condiciones desde ' + fechaLbl(futuros[proxVentana].fecha) + '.' : 'Monitoreá la evolución de la temperatura.');
    } else if (hoy.sembrable) {
      // Hoy se puede sembrar — ¿urgencia por lluvia próxima?
      if (proxLluvia >= 1 && proxLluvia <= 3) {
        nivel = 'urgente';
        let diasAntes = 0;
        for (let k = 0; k < proxLluvia; k++) { if (futuros[k].sembrable) diasAntes++; }
        titulo = '✅ URGENTE: aprovechá la ventana antes de la lluvia';
        detalle = 'Tenés ' + diasAntes + ' día' + (diasAntes>1?'s':'') + ' aptos antes de la lluvia del ' + fechaLbl(futuros[proxLluvia].fecha) + '. Maximizá el avance.';
      } else if (largoVentana >= 5) {
        nivel = 'optimo'; titulo = '✅ Ventana extendida — condiciones óptimas';
        detalle = 'Tenés ' + largoVentana + ' días consecutivos aptos. Ritmo de siembra normal sin apuro.';
      } else {
        nivel = 'optimo'; titulo = '✅ HOY: condiciones aptas para sembrar';
        detalle = largoVentana>1 ? 'Ventana de ' + largoVentana + ' días. Aprovechá el clima favorable.' : 'Ventana corta de 1 día — priorizá el avance.';
      }
    } else {
      nivel = 'precaucion'; titulo = '🟡 Condiciones marginales';
      detalle = proxVentana>=0 ? 'Mejores condiciones desde ' + fechaLbl(futuros[proxVentana].fecha) + '.' : 'Evaluá con criterio profesional.';
    }
    return { nivel, titulo, detalle };
  }

  function scFechaCorta(fecha) {
    if (!fecha || typeof fecha !== 'string') return '--/--';
    const p = fecha.split('-');
    return p.length >= 3 ? (p[2] + '/' + p[1]) : fecha;
  }

  function scHoyISO() {
    return new Date().toISOString().split('T')[0];
  }

  function scTieneCoordSiembra() {
    try { return parsCoord(gv('s-coord'))[0] !== null; } catch(_) { return false; }
  }

  async function scCargarPronosticoSiembra() {
    if (window.AM_SIEMBRA_FORECAST_LOADING) return;
    window.AM_SIEMBRA_FORECAST_LOADING = true;
    try {
      await buscarAPI();
    } finally {
      window.AM_SIEMBRA_FORECAST_LOADING = false;
      try { renderGestionSiembra(); } catch(_) {}
    }
  }

  function scGetHaDia(sr, lote) {
    const maqLote = (lote && lote.data && lote.data.maquinaria) || {};
    const manual = parseFloat(sr.haDiaria || 0);
    const maq = parseFloat(maqLote.haDia || 0);
    let local = 0;
    try { local = parseFloat(localStorage.getItem('am_maq_hd') || '0'); } catch(_) {}
    if (manual > 0) return { valor: manual, fuente: 'ajuste manual' };
    if (maq > 0) return { valor: maq, fuente: 'Maquinaria' };
    if (local > 0) return { valor: local, fuente: 'ultimo calculo de Maquinaria' };
    const a = parseFloat((document.getElementById('m-ancho') || {}).value || '0');
    const v = parseFloat((document.getElementById('m-vel') || {}).value || '0');
    const ef = parseFloat((document.getElementById('m-efic') || {}).value || '0.85') || 0.85;
    const hs = parseFloat((document.getElementById('m-hs') || {}).value || '0');
    const estimada = a > 0 && v > 0 && hs > 0 ? (a * v * ef / 10) * hs : 0;
    if (estimada > 0) return { valor: estimada, fuente: 'estimado con parametros de Maquinaria' };
    return { valor: 0, fuente: '' };
  }

  function scIndiceInicioProyeccion(clasif, sr, idxHoy) {
    let fecha = sr.fecha || sr.fechaReal || sr.fechaSiembra || '';
    if (typeof window.amFechaISO === 'function') fecha = window.amFechaISO(fecha);
    const idxFecha = fecha ? clasif.findIndex(c => c.fecha >= fecha) : -1;
    if (idxFecha >= 0) return Math.min(idxFecha, Math.max(0, idxHoy));
    return Math.max(0, idxHoy);
  }

  function scAvanceConfirmadoPorFecha(sr) {
    const out = {};
    const arr = Array.isArray(sr.avanceDiario) ? sr.avanceDiario : [];
    arr.forEach(r => {
      if (!r || !r.fecha) return;
      const acum = parseFloat(r.haAcumuladasReales);
      if (!isNaN(acum)) out[r.fecha] = { acumuladas: acum, ts: r.ts || 0 };
    });
    return out;
  }

  function scProyectarAvance(clasif, idxHoy, sr, total, haDia) {
    const hoy = scHoyISO();
    const confirmadas = scAvanceConfirmadoPorFecha(sr);
    const baseManual = parseFloat(sr.hectareasCompletadas || 0) || 0;
    const idxInicio = scIndiceInicioProyeccion(clasif, sr, idxHoy);
    let acumuladas = 0;
    let anclaFecha = '';

    Object.keys(confirmadas).sort().forEach(fecha => {
      if (fecha < clasif[idxInicio].fecha || fecha > hoy) return;
      acumuladas = Math.max(acumuladas, confirmadas[fecha].acumuladas);
      anclaFecha = fecha;
    });
    acumuladas = Math.max(acumuladas, baseManual);

    const filas = [];
    let finEstim = null;
    let diasAptos = 0;
    let diasBloqueados = 0;

    for (let i = idxInicio; i < clasif.length; i++) {
      const c = clasif[i];
      const antes = acumuladas;
      const real = confirmadas[c.fecha];
      let haDiaReal = 0;
      let estadoAvance = 'estimado';
      let motivo = c.label;

      if (real) {
        acumuladas = Math.min(total || real.acumuladas, Math.max(0, real.acumuladas));
        haDiaReal = Math.max(0, acumuladas - antes);
        estadoAvance = 'confirmado';
        motivo = 'Cargado por usuario';
      } else if (total > 0 && acumuladas >= total) {
        estadoAvance = 'completo';
        motivo = 'Siembra completa';
      } else if (c.sembrable && haDia > 0) {
        if (c.fecha >= hoy) diasAptos++;
        haDiaReal = total > 0 ? Math.min(haDia, Math.max(0, total - acumuladas)) : haDia;
        acumuladas += haDiaReal;
        motivo = c.label + ' · avance estimado';
      } else {
        if (c.fecha >= hoy) diasBloqueados++;
        estadoAvance = 'bloqueado';
      }

      if (!finEstim && total > 0 && acumuladas >= total) finEstim = c.fecha;
      filas.push({
        fecha: c.fecha,
        estado: c.estado,
        sembrable: c.sembrable,
        label: c.label,
        avance: haDiaReal,
        acumuladas: acumuladas,
        estadoAvance: estadoAvance,
        motivo: motivo,
        esHoy: c.fecha === hoy,
        desdeAncla: !!anclaFecha
      });
    }

    const hoyFila = filas.find(f => f.fecha === hoy) || filas.find(f => f.fecha > hoy) || filas[0] || null;
    return {
      filas: filas,
      completadasHoy: hoyFila ? hoyFila.acumuladas : acumuladas,
      finEstim: finEstim,
      diasAptos: diasAptos,
      diasBloqueados: diasBloqueados,
      anclaFecha: anclaFecha
    };
  }

  function renderGestionSiembra() {
    const card = $('siembra-curso');
    if (!card) return;

    // Solo mostrar si el grupo activo está en-curso
    if (window.AM_SIEMBRA_FASE !== 'en-curso') { card.classList.add('hidden'); card.innerHTML=''; return; }
    card.classList.remove('hidden');

    const cult = gv('s-cultivo'), suelo = gv('s-suelo');
    const dias = window._siembraDias || null;
    const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
    const grupo = window.AM_SIEMBRA_CURRENT_GRUPO || (cult && ['Trigo','Cebada','Colza'].indexOf(cult)>=0 ? 'invierno':'verano');
    const sr = (lote && lote.data && lote.data.siembraRealizada && lote.data.siembraRealizada[grupo]) || {};

    let html = '<div class="card gap-top" style="border:1.5px solid rgba(74,140,92,.35)">';
    html += '<div class="card-title">📅 Gestión de siembra en curso <span style="font-size:.66rem;font-weight:400;color:rgba(74,46,26,.4);margin-left:auto">' + esc(cult) + ' · pronóstico Open-Meteo</span></div>';

    if (!dias || !dias.length) {
      const puedeCargarPron = scTieneCoordSiembra();
      const cargandoPron = !!window.AM_SIEMBRA_FORECAST_LOADING;
      if (puedeCargarPron && !cargandoPron && !window.AM_SIEMBRA_FORECAST_AUTO_TRIED) {
        window.AM_SIEMBRA_FORECAST_AUTO_TRIED = true;
        setTimeout(scCargarPronosticoSiembra, 0);
      }
      html += '<div style="padding:1.5rem;text-align:center;color:rgba(74,46,26,.58);font-size:.85rem;line-height:1.55">';
      if (cargandoPron) {
        html += '<strong>Consultando Open-Meteo...</strong><br>Estoy cargando el pronóstico extendido para proyectar las ventanas de siembra.';
      } else if (puedeCargarPron) {
        html += 'Para proyectar el avance de siembra necesito cargar el pronóstico extendido del lote.';
        html += '<div style="margin-top:.9rem"><button type="button" onclick="window.scCargarPronosticoSiembra&&window.scCargarPronosticoSiembra()" style="background:#2A5A3A;color:#fff;border:none;border-radius:8px;padding:.55rem 1rem;font-size:.8rem;font-weight:700;cursor:pointer">Cargar pronóstico Open-Meteo</button></div>';
      } else {
        html += 'Ingresá o heredá las coordenadas del lote y luego cargá el pronóstico para ver ventanas y avance estimado.';
      }
      html += '</div>';
    } else {
      // Clasificar todos los días
      const clasif = dias.map((_, i) => clasificarDiaSiembra(dias, i, cult, suelo));
      const hoyStr = new Date().toISOString().split('T')[0];
      let idxHoy = clasif.findIndex(c => c.fecha === hoyStr);
      if (idxHoy < 0) idxHoy = clasif.findIndex(c => c.fecha >= hoyStr);
      if (idxHoy < 0) idxHoy = 0;

      // 1. RECOMENDACIÓN DESTACADA
      const rec = generarRecomendacion(clasif, idxHoy);
      if (rec) {
        const colores = {
          urgente:    ['#7A4A10','#FFF3D6'], optimo: ['#1A5C2A','#D6F5DE'],
          precaucion: ['#7A4A10','#FFF3D6'], esperar:['#7A1A0A','#FBD9D2'],
        };
        const cz = colores[rec.nivel] || colores.optimo;
        html += '<div style="background:' + cz[0] + ';border-radius:12px;padding:1.1rem 1.3rem;margin-bottom:1rem">' +
          '<div style="font-family:\'DM Serif Display\',serif;font-size:1.1rem;color:white;font-weight:700">' + rec.titulo + '</div>' +
          '<div style="font-size:.8rem;color:rgba(255,255,255,.85);margin-top:.3rem">' + rec.detalle + '</div>' +
        '</div>';
      }

      // 2. CALENDARIO DE APTITUD (solo desde hoy en adelante)
      const futuros = clasif.slice(idxHoy);
      html += '<div class="sl">Ventanas de siembra — próximos ' + futuros.length + ' días</div>';
      html += '<div style="display:flex;flex-wrap:wrap;gap:.4rem;margin:.5rem 0 1rem">';
      const diaSemana = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
      futuros.forEach(c => {
        const dObj = new Date(c.fecha + 'T12:00:00');
        const ds = diaSemana[dObj.getDay()];
        const dnum = c.fecha.split('-')[2];
        const bg = c.estado==='apto'?'rgba(74,140,92,.18)':c.estado==='marginal'?'rgba(184,122,32,.16)':c.estado==='lluvia'?'rgba(201,74,42,.16)':c.estado==='anegado'?'rgba(100,100,100,.16)':c.estado==='seco'?'rgba(140,90,40,.14)':c.estado==='frio'?'rgba(42,90,140,.14)':'rgba(120,120,180,.14)';
        const bd = c.estado==='apto'?'rgba(74,140,92,.5)':'rgba(74,46,26,.12)';
        const tip = c.label + (c.h!=null?' · Hum ' + c.h.toFixed(0) + '% (' + c.condHum + ')':'') + (c.t!=null?' · Suelo ' + c.t.toFixed(0) + '°':'') + (c.prof?' · Prof ' + c.prof + 'cm':'');
        html += '<div title="' + esc(tip) + '" style="flex:1 1 calc(14.28% - .4rem);min-width:62px;background:' + bg + ';border:1px solid ' + bd + ';border-radius:9px;padding:.5rem .3rem;text-align:center">' +
          '<div style="font-size:.62rem;color:rgba(74,46,26,.5);text-transform:uppercase;letter-spacing:.5px">' + ds + ' ' + dnum + '</div>' +
          '<div style="font-size:1.15rem;line-height:1.4">' + c.emoji + '</div>' +
          '<div style="font-size:.6rem;color:rgba(74,46,26,.55);font-weight:600">' + (c.h!=null?c.h.toFixed(0)+'%':'—') + '</div>' +
        '</div>';
      });
      html += '</div>';
      html += '<div style="display:flex;flex-wrap:wrap;gap:.5rem .9rem;font-size:.66rem;color:rgba(74,46,26,.5);margin-bottom:1rem">' +
        '<span>🟢 Apto</span><span>🟡 Marginal</span><span>🔴 Lluvia</span><span>⛔ Saturado</span><span>🟤 Muy seco</span><span>🔵 Frío</span><span>💨 Viento</span></div>';

      // 3. PROGRESO DE SIEMBRA
      const total = parseFloat(sr.hectareasTotal || (lote && lote.data && lote.data.superficie) || 0) || 0;
      const completadas = parseFloat(sr.hectareasCompletadas || 0) || 0;
      const haDiaInfo = scGetHaDia(sr, lote);
      let haDia = haDiaInfo.valor;
      const proy = scProyectarAvance(clasif, idxHoy, sr, total, haDia);
      const restantes = Math.max(0, total - completadas);
      const pct = total > 0 ? Math.min(100, Math.round(completadas / total * 100)) : 0;
      const diasNec = haDia > 0 ? Math.ceil(restantes / haDia) : null;

      // Proyectar fin sobre días aptos del forecast
      const finEstim = proy.finEstim;

      html += '<div class="sl">Progreso de siembra</div>';
      html += '<div style="margin:.5rem 0">';
      html += '<div style="display:flex;justify-content:space-between;font-size:.78rem;margin-bottom:.3rem"><span style="color:rgba(74,46,26,.6)">' + completadas.toFixed(0) + ' / ' + (total>0?total.toFixed(0):'—') + ' ha</span><span style="font-weight:700;color:#2A5A3A">' + pct + '%</span></div>';
      html += '<div style="height:10px;background:rgba(74,46,26,.1);border-radius:6px;overflow:hidden"><div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#4A9A5A,#2A5A3A);border-radius:6px"></div></div>';
      html += '</div>';

      html += '<div class="rg" style="margin-top:.7rem">';
      html += '<div class="kc neutral"><div class="kl">Restante</div><div class="kv">' + restantes.toFixed(0) + '</div><div class="ku">ha</div></div>';
      html += '<div class="kc neutral"><div class="kl">Capacidad</div><div class="kv">' + (haDia>0?haDia.toFixed(0):'—') + '</div><div class="ku">ha/día</div></div>';
      html += '<div class="kc ' + (diasNec!=null&&diasNec>0?'':'neutral') + '"><div class="kl">Días de trabajo</div><div class="kv">' + (diasNec!=null?diasNec:'—') + '</div><div class="ku">a capacidad</div></div>';
      html += '<div class="kc blue"><div class="kl">Fin estimado</div><div class="kv" style="font-size:1rem">' + (finEstim?finEstim.split('-').slice(1).reverse().join('/'):'—') + '</div><div class="ku">según ventanas</div></div>';
      html += '</div>';

      html += '<div style="margin-top:.75rem;background:rgba(42,90,58,.07);border:1px solid rgba(42,90,58,.12);border-radius:10px;padding:.75rem .85rem">';
      html += '<div style="display:flex;justify-content:space-between;gap:.7rem;align-items:center;flex-wrap:wrap;margin-bottom:.55rem">';
      html += '<div style="font-size:.74rem;font-weight:800;color:#1E4D2B;text-transform:uppercase;letter-spacing:.04em">Proyección automática</div>';
      html += '<div style="font-size:.68rem;color:rgba(74,46,26,.58)">Capacidad: ' + (haDia>0?haDia.toFixed(1) + ' ha/día': 'sin dato') + (haDiaInfo.fuente ? ' · ' + esc(haDiaInfo.fuente) : '') + '</div>';
      html += '</div>';
      const filasGraf = proy.filas.filter(f => f.fecha >= scHoyISO()).slice(0, 12);
      if (!filasGraf.length || haDia <= 0) {
        html += '<div style="font-size:.75rem;color:rgba(74,46,26,.55)">AgroMotor puede estimar el avance automáticamente cuando tenga la capacidad operativa en ha/día. Cargala acá o calculala en Maquinaria.</div>';
      } else {
        html += '<div style="display:grid;grid-template-columns:repeat(' + Math.min(6, filasGraf.length) + ',minmax(42px,1fr));gap:.4rem">';
        filasGraf.forEach(f => {
          const basePct = haDia > 0 ? Math.min(100, Math.round((f.avance / haDia) * 100)) : 0;
          const bg = f.estadoAvance === 'confirmado' ? '#2E6EA5' : (f.estadoAvance === 'bloqueado' ? '#C94A2A' : (f.estadoAvance === 'completo' ? '#7C8A77' : '#2A8A4A'));
          const fill = f.estadoAvance === 'bloqueado' ? 100 : Math.max(8, basePct);
          html += '<div title="' + esc(f.motivo) + '" style="min-width:0">';
          html += '<div style="height:54px;background:rgba(74,46,26,.08);border-radius:8px;display:flex;align-items:flex-end;overflow:hidden;border:1px solid rgba(74,46,26,.08)"><div style="width:100%;height:' + fill + '%;background:' + bg + ';opacity:' + (f.avance>0 || f.estadoAvance==='bloqueado' ? '1' : '.35') + '"></div></div>';
          html += '<div style="font-size:.58rem;color:rgba(74,46,26,.55);text-align:center;margin-top:.22rem">' + scFechaCorta(f.fecha) + '</div>';
          html += '<div style="font-size:.62rem;font-weight:800;color:#1E4D2B;text-align:center">' + (f.avance>0?f.avance.toFixed(0):'0') + ' ha</div>';
          html += '</div>';
        });
        html += '</div>';
        html += '<div style="display:flex;gap:.65rem;flex-wrap:wrap;margin-top:.55rem;font-size:.64rem;color:rgba(74,46,26,.58)"><span><b style="color:#2A8A4A">■</b> Estimado</span><span><b style="color:#2E6EA5">■</b> Confirmado</span><span><b style="color:#C94A2A">■</b> Bloqueado</span><span>' + proy.diasAptos + ' días aptos · ' + proy.diasBloqueados + ' bloqueados</span></div>';
        if (haDiaInfo.fuente && haDiaInfo.fuente.indexOf('estimado') >= 0) {
          html += '<div style="margin-top:.45rem;font-size:.68rem;color:rgba(74,46,26,.55);line-height:1.45">Usé la configuración actual de Maquinaria como base. Podés confirmar o ajustar la capacidad en el campo ha/día.</div>';
        }
      }
      html += '</div>';

      // Inputs de avance
      html += '<div style="display:flex;flex-wrap:wrap;gap:.6rem;align-items:flex-end;margin-top:.9rem;padding-top:.9rem;border-top:1px solid rgba(74,46,26,.1)">';
      html += '<div style="flex:1;min-width:120px"><label style="font-size:.7rem;color:rgba(74,46,26,.55);display:block;margin-bottom:.2rem">Ha completadas</label><input type="number" id="sc-ha-comp" value="' + completadas + '" min="0" max="' + (total||99999) + '" style="width:100%;padding:.45rem .6rem;border:1px solid rgba(74,46,26,.2);border-radius:8px"></div>';
      html += '<div style="flex:1;min-width:120px"><label style="font-size:.7rem;color:rgba(74,46,26,.55);display:block;margin-bottom:.2rem">Ha/día (capacidad)</label><input type="number" id="sc-ha-dia" value="' + (haDia>0?haDia.toFixed(1):'') + '" placeholder="ej: 35" min="0" step="0.1" style="width:100%;padding:.45rem .6rem;border:1px solid rgba(74,46,26,.2);border-radius:8px"></div>';
      html += '<button onclick="window.scGuardarAvance(\'' + esc(grupo) + '\')" style="background:#2A5A3A;color:#fff;border:none;border-radius:8px;padding:.55rem 1.1rem;font-size:.8rem;font-weight:700;cursor:pointer">Actualizar avance</button>';
      if (haDia <= 0) {
        html += '<button onclick="window.dlAbrirModulo&&window.dlAbrirModulo(\'maquinaria\',(window.amGetLoteActivo&&window.amGetLoteActivo()||{}).id)" style="background:rgba(74,140,92,.12);color:#1E4D2B;border:1px solid rgba(74,140,92,.3);border-radius:8px;padding:.55rem 1.1rem;font-size:.8rem;font-weight:600;cursor:pointer">🚜 Calcular en Maquinaria</button>';
      }
      html += '</div>';

      if (completadas >= total && total > 0) {
        html += '<div style="margin-top:.9rem;background:rgba(74,140,92,.12);border-radius:10px;padding:.8rem 1rem;text-align:center;font-size:.85rem;font-weight:700;color:#1E4D2B">🎉 Siembra completada — el cultivo está 100% implantado</div>';
      }
    }

    html += '</div>';
    card.innerHTML = html;
  }

  // Guardar avance de siembra (ha completadas + capacidad opcional)
  window.scGuardarAvance = function(grupo) {
    const lote = (typeof window.amGetLoteActivo === 'function') ? window.amGetLoteActivo() : null;
    if (!lote) return;
    lote.data = lote.data || {};
    lote.data.siembraRealizada = lote.data.siembraRealizada || {};
    const entry = lote.data.siembraRealizada[grupo] || {};
    const haComp = parseFloat((document.getElementById('sc-ha-comp')||{}).value);
    if (!isNaN(haComp)) {
      entry.hectareasCompletadas = Math.max(0, haComp);
      entry.avanceDiario = Array.isArray(entry.avanceDiario) ? entry.avanceDiario : [];
      const hoy = scHoyISO();
      const idx = entry.avanceDiario.findIndex(r => r && r.fecha === hoy);
      const rec = {
        fecha: hoy,
        haAcumuladasReales: entry.hectareasCompletadas,
        estado: 'confirmado',
        ts: Date.now()
      };
      if (idx >= 0) entry.avanceDiario[idx] = Object.assign({}, entry.avanceDiario[idx], rec);
      else entry.avanceDiario.push(rec);
      entry.avanceDiario.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
    }
    const haDiaEl = document.getElementById('sc-ha-dia');
    if (haDiaEl) {
      const v = parseFloat(haDiaEl.value);
      if (!isNaN(v) && v > 0) {
        entry.haDiaria = v;
        lote.data.maquinaria = lote.data.maquinaria || {};
        lote.data.maquinaria.haDia = v;
        try{ localStorage.setItem('am_maq_hd', String(v)); }catch(_){}
      }
    }
    if (!entry.hectareasTotal && lote.data.superficie) entry.hectareasTotal = parseFloat(lote.data.superficie) || 0;
    lote.data.siembraRealizada[grupo] = entry;
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amToast === 'function') window.amToast('Avance de siembra actualizado', 'ok');
    try { renderGestionSiembra(); } catch(_) {}
  };

  // ══════════════════════════════════════════════════════
  // LÍNEA DE HUMEDAD VS. FUERZA DE EMERGENCIA (0–15 cm)
  // Usa DB.prof[suelo][cult] + Saxton-Rawls CC/PMP + Open-Meteo 4 capas
  // ══════════════════════════════════════════════════════
  const SIEMBRA_TECHO_FISIOLOGICO = {
    'Maíz':    { techoCm: 7.5, mecanismo: 'Mesocótilo fuerte (hipógea)' },
    'Soja':    { techoCm: 5.0, mecanismo: 'Emergencia epígea (cotiledones sensibles)' },
    'Girasol': { techoCm: 5.5, mecanismo: 'Emergencia epígea moderada' },
    'Trigo':   { techoCm: 5.5, mecanismo: 'Coleoptile (varía por cultivar)' },
    'Cebada':  { techoCm: 5.5, mecanismo: 'Coleoptile moderado' },
    'Sorgo':   { techoCm: 4.5, mecanismo: 'Semilla chica · exige T° ≥ 15–18 °C' },
    'Colza':   { techoCm: 2.5, mecanismo: 'Semilla diminuta · no profundizar' },
  };

  function siembraCalcularLineaHumedad(opts) {
    opts = opts || {};
    const cult = opts.cult || 'Soja';
    const suelo = opts.suelo || 'Molisol';
    const profBase = (DB.prof && DB.prof[suelo] && DB.prof[suelo][cult]) || [3, 4, 6];
    const fisio = SIEMBRA_TECHO_FISIOLOGICO[cult] || { techoCm: 5.5, mecanismo: 'Estándar' };

    let cc = (DB.suelo[suelo] && DB.suelo[suelo].cc) || 34;
    let pmp = (DB.suelo[suelo] && DB.suelo[suelo].pm) || 12;
    const sg = opts.sg || {};
    const sand = Number(sg.sand ?? sg.arena);
    const clay = Number(sg.clay ?? sg.arcilla);
    const mo   = Number(sg.mo ?? (sg.soc != null ? sg.soc * 0.1724 : 3.0));
    if (Number.isFinite(sand) && Number.isFinite(clay) && typeof window.sueloEstimarHidrica === 'function') {
      const hid = window.sueloEstimarHidrica(sand, clay, Math.min(4.5, Number.isFinite(mo) ? mo : 3.0));
      if (hid && hid.ccPct > hid.pmpPct) { cc = hid.ccPct; pmp = hid.pmpPct; }
    }
    if (opts.lab && opts.lab.cc != null) cc = Number(opts.lab.cc);
    if (opts.lab && opts.lab.pmp != null) pmp = Number(opts.lab.pmp);

    const span = Math.max(4, cc - pmp);
    const toAuPct = (th) => Math.max(0, Math.min(115, Math.round(((th - pmp) / span) * 100)));

    const sm01  = Number.isFinite(opts.sm01)  ? opts.sm01  : 14;
    const sm13  = Number.isFinite(opts.sm13)  ? opts.sm13  : 18;
    const sm39  = Number.isFinite(opts.sm39)  ? opts.sm39  : 22;
    const sm927 = Number.isFinite(opts.sm927) ? opts.sm927 : 25;

    const capas = [
      { label: '0–1 cm',  centro: 0.5,  ini: 0, fin: 1,  theta: sm01,  auPct: toAuPct(sm01)  },
      { label: '1–3 cm',  centro: 2.0,  ini: 1, fin: 3,  theta: sm13,  auPct: toAuPct(sm13)  },
      { label: '3–9 cm',  centro: 6.0,  ini: 3, fin: 9,  theta: sm39,  auPct: toAuPct(sm39)  },
      { label: '9–15 cm', centro: 12.0, ini: 9, fin: 15, theta: sm927, auPct: toAuPct(sm927) },
    ];

    const comp = Number(opts.compact) || 1.5;
    let penComp = 0;
    if (comp >= 2.8) penComp = 1.0;
    else if (comp >= 2.2) penComp = 0.5;
    else if (Number.isFinite(clay) && clay >= 40) penComp = 0.5;

    const profMin = profBase[0];
    const profOpt = profBase[1];
    const profMaxSegura = Math.max(profOpt, Math.round((Math.min(profBase[2], fisio.techoCm) - penComp) * 10) / 10);

    const UMBRAL_GERM = 35;
    let lineaHumCm = null;
    if (capas[0].auPct >= UMBRAL_GERM) {
      lineaHumCm = 0.5;
    } else {
      for (let i = 1; i < capas.length; i++) {
        const a = capas[i - 1], b = capas[i];
        if (b.auPct >= UMBRAL_GERM) {
          const frac = (UMBRAL_GERM - a.auPct) / Math.max(1, (b.auPct - a.auPct));
          lineaHumCm = Math.round((a.centro + frac * (b.centro - a.centro)) * 10) / 10;
          break;
        }
      }
      if (lineaHumCm === null) lineaHumCm = 15.0;
    }

    let estado, profRecCm, veredicto, veredictoCorto, detalle;
    if (capas[2].auPct >= 98 && capas[1].auPct >= 95) {
      estado = 'anegado';
      profRecCm = profOpt;
      veredicto = 'Suelo saturado en cama de siembra — esperar oreo antes de entrar';
      veredictoCorto = '⛔ Esperar oreo';
      detalle = 'Humedad cercana o por encima de capacidad de campo en 1–9 cm. Riesgo de planchado, cierre deficiente de surco y compactación.';
    } else if (lineaHumCm <= profOpt) {
      estado = 'optimo';
      profRecCm = Math.max(profMin, Math.min(profOpt, Math.round(Math.max(profMin, lineaHumCm + 0.8) * 10) / 10));
      if (lineaHumCm <= profMin) profRecCm = profOpt;
      veredicto = 'Sembrar a ' + profRecCm.toFixed(1) + ' cm (humedad en banda óptima)';
      veredictoCorto = '✅ Sembrar a ' + profRecCm.toFixed(1) + ' cm';
      detalle = 'La línea de humedad útil está a ' + lineaHumCm.toFixed(1) + ' cm, dentro del rango ideal de ' + cult + ' (' + profMin + '–' + profOpt + ' cm). ' + fisio.mecanismo + '.';
    } else if (lineaHumCm <= profMaxSegura - 0.3) {
      estado = 'buscar_humedad';
      profRecCm = Math.min(profMaxSegura, Math.round((lineaHumCm + 0.5) * 10) / 10);
      veredicto = 'Profundizar a ' + profRecCm.toFixed(1) + ' cm para alcanzar humedad';
      veredictoCorto = '⚠️ Buscar humedad (' + profRecCm.toFixed(1) + ' cm)';
      detalle = 'Superficie seca; la línea de humedad aparece a ' + lineaHumCm.toFixed(1) + ' cm. ' + cult + ' tolera hasta ' + profMaxSegura.toFixed(1) + ' cm sin comprometer emergencia (' + fisio.mecanismo + ').';
    } else {
      estado = 'esperar_lluvia';
      profRecCm = profMaxSegura;
      veredicto = 'NO profundizar más de ' + profMaxSegura.toFixed(1) + ' cm — esperar lluvia';
      veredictoCorto = '🚫 Esperar lluvia (hum. > ' + profMaxSegura.toFixed(1) + ' cm)';
      detalle = 'La línea de humedad está a ' + (lineaHumCm >= 15 ? '>15' : lineaHumCm.toFixed(1)) + ' cm y supera la fuerza de emergencia de ' + cult + ' (máx. ' + profMaxSegura.toFixed(1) + ' cm · ' + fisio.mecanismo + '). Sembrar más hondo causará fallas de stand.';
    }

    return {
      cult, suelo, cc, pmp, capas,
      profMin, profOpt, profMaxSegura,
      lineaHumCm, profRecCm,
      t6: opts.t6,
      mecanismo: fisio.mecanismo,
      estado, veredicto, veredictoCorto, detalle
    };
  }

  function siembraRenderLineaHumedadSVG(r, cult) {
    const W = 440, H = 215, padTop = 24, padBot = 16, padLeft = 56, padRight = 152;
    const plotW = W - padLeft - padRight;
    const plotH = H - padTop - padBot;
    const yCm = (cm) => padTop + (Math.max(0, Math.min(15, cm)) / 15) * plotH;

    const bandColor = (au) => {
      if (au >= 95) return 'rgba(56, 152, 224, .44)';
      if (au >= 60) return 'rgba(52, 134, 96, .42)';
      if (au >= 35) return 'rgba(92, 148, 112, .28)';
      if (au >= 15) return 'rgba(184, 138, 64, .26)';
      return 'rgba(198, 92, 54, .28)';
    };

    const bandsSvg = r.capas.map(c => {
      const y1 = yCm(c.ini), y2 = yCm(c.fin);
      const midY = (y1 + y2) / 2;
      return `
        <rect x="${padLeft}" y="${y1.toFixed(1)}" width="${plotW}" height="${Math.max(4, y2 - y1).toFixed(1)}" fill="${bandColor(c.auPct)}" stroke="rgba(237,224,196,.12)" stroke-width="0.8"/>
        <text x="${padLeft - 6}" y="${(midY + 3).toFixed(1)}" text-anchor="end" fill="rgba(237,224,196,.68)" font-size="9.5" font-family="'DM Mono',monospace">${c.label}</text>
        <text x="${padLeft + 8}" y="${(midY + 3).toFixed(1)}" fill="rgba(244,239,228,.82)" font-size="9.5" font-family="'DM Mono',monospace">${c.theta.toFixed(0)}% vol · ${c.auPct}% AU</text>`;
    }).join('');

    const yOpt1 = yCm(r.profMin), yOpt2 = yCm(r.profOpt);
    const yHum  = yCm(r.lineaHumCm);
    const yMax  = yCm(r.profMaxSegura);
    const ySeed = yCm(r.profRecCm);
    const seedX = padLeft + plotW * 0.72;

    const toneCls = r.estado === 'optimo' ? 'ok' : r.estado === 'buscar_humedad' ? 'warn' : 'danger';
    const ico = r.estado === 'optimo' ? '✅' : r.estado === 'buscar_humedad' ? '⚠️' : '🚫';

    return `
      <div class="s-lh-wrap">
        <div class="s-lh-head">
          <div class="s-lh-title">💧 Perfil de Cama de Siembra (0–15 cm) · Línea de Humedad vs. Emergencia</div>
          <span class="s-lh-badge is-${toneCls}">${ico} ${esc(r.veredictoCorto)}</span>
        </div>
        <div class="s-lh-grid">
          <svg viewBox="0 0 ${W} ${H}" class="s-lh-svg" role="img" aria-label="Perfil de humedad del suelo de 0 a 15 cm">
            <line x1="${padLeft}" y1="${padTop}" x2="${padLeft + plotW}" y2="${padTop}" stroke="#8EE8A8" stroke-width="2"/>
            <text x="${padLeft}" y="${padTop - 7}" fill="#A8E6BB" font-size="9.5" font-weight="700">0 cm · Superficie del lote</text>
            ${bandsSvg}
            <rect x="${padLeft + plotW - 14}" y="${yOpt1.toFixed(1)}" width="10" height="${Math.max(6, yOpt2 - yOpt1).toFixed(1)}" rx="3" fill="rgba(78,201,126,.55)" stroke="#6EE09A" stroke-width="1"/>
            <line x1="${padLeft}" y1="${yHum.toFixed(1)}" x2="${padLeft + plotW + 6}" y2="${yHum.toFixed(1)}" stroke="#5AB4F0" stroke-width="2.2" stroke-dasharray="5,3"/>
            <circle cx="${padLeft + plotW + 6}" cy="${yHum.toFixed(1)}" r="3.2" fill="#5AB4F0"/>
            <text x="${padLeft + plotW + 14}" y="${(yHum + 3).toFixed(1)}" fill="#9CD6FA" font-size="9.5" font-weight="700">💧 Humedad: ${r.lineaHumCm >= 15 ? '>15' : r.lineaHumCm.toFixed(1)} cm</text>
            <line x1="${padLeft}" y1="${yMax.toFixed(1)}" x2="${padLeft + plotW + 6}" y2="${yMax.toFixed(1)}" stroke="#F07152" stroke-width="1.8" stroke-dasharray="3,3"/>
            <text x="${padLeft + plotW + 14}" y="${(yMax + (Math.abs(yMax - yHum) < 14 ? 13 : 3)).toFixed(1)}" fill="#F59886" font-size="9.5" font-weight="700">⛔ Tope ${esc(cult)}: ${r.profMaxSegura.toFixed(1)} cm</text>
            <ellipse cx="${seedX.toFixed(1)}" cy="${ySeed.toFixed(1)}" rx="7" ry="4.5" fill="#E8B84B" stroke="#FFF4D4" stroke-width="1.4"/>
            <line x1="${seedX.toFixed(1)}" y1="${(ySeed - 5).toFixed(1)}" x2="${seedX.toFixed(1)}" y2="${padTop + 2}" stroke="rgba(232,184,75,.55)" stroke-width="1.2" stroke-dasharray="2,2"/>
            <text x="${padLeft + plotW + 14}" y="${(ySeed + (Math.abs(ySeed - yHum) < 12 ? -9 : 3)).toFixed(1)}" fill="#F5D27E" font-size="9.5" font-weight="800">🌱 Semilla: ${r.profRecCm.toFixed(1)} cm</text>
          </svg>
          <div class="s-lh-side">
            <div class="s-lh-kpi"><span class="s-lh-k">Profundidad recomendada</span><strong class="s-lh-v">${r.profRecCm.toFixed(1)} cm</strong><span class="s-lh-s">Óptima ${cult}: ${r.profMin}–${r.profOpt} cm</span></div>
            <div class="s-lh-kpi"><span class="s-lh-k">Línea de humedad útil</span><strong class="s-lh-v" style="color:#7CC8FA">${r.lineaHumCm >= 15 ? '>15' : r.lineaHumCm.toFixed(1)} cm</strong><span class="s-lh-s">CC ${r.cc.toFixed(0)}% · PMP ${r.pmp.toFixed(0)}% vol</span></div>
            <div class="s-lh-kpi"><span class="s-lh-k">Fuerza de emergencia máx.</span><strong class="s-lh-v" style="color:#F59886">${r.profMaxSegura.toFixed(1)} cm</strong><span class="s-lh-s">${esc(r.mecanismo)}</span></div>
          </div>
        </div>
        <div class="alert ${toneCls}" style="margin-top:.65rem;margin-bottom:0">
          <span class="ai">${ico}</span>
          <div class="ac"><strong>${esc(r.veredicto)}</strong> — ${esc(r.detalle)}</div>
        </div>
      </div>`;
  }

  // ══════════════════════════════════════════════════════
  // CALIBRADOR DE SIEMBRA Y SEMBRADORA (sincronizado con Cultivares + Maquinaria)
  // ══════════════════════════════════════════════════════
  const SIEMBRA_CAL_DEF = {
    'Maíz':    { surco: 0.525, dens: 72000, pms: 320, pg: 94, unidad: 'sem', bolsaSem: 80000, bolsaKg: null },
    'Soja':    { surco: 0.525, dens: 320000, pms: 165, pg: 88, unidad: 'kg', bolsaSem: null, bolsaKg: 40 },
    'Girasol': { surco: 0.525, dens: 52000, pms: 68,  pg: 90, unidad: 'sem', bolsaSem: 150000, bolsaKg: null },
    'Sorgo':   { surco: 0.525, dens: 150000, pms: 28, pg: 85, unidad: 'kg', bolsaSem: null, bolsaKg: 20 },
    'Trigo':   { surco: 0.175, dens: 280,   pms: 38,  pg: 90, unidad: 'plm2', bolsaSem: null, bolsaKg: 40 },
    'Cebada':  { surco: 0.175, dens: 260,   pms: 42,  pg: 90, unidad: 'plm2', bolsaSem: null, bolsaKg: 40 },
    'Colza':   { surco: 0.175, dens: 60,    pms: 4.5, pg: 88, unidad: 'plm2', bolsaSem: null, bolsaKg: 10 },
  };

  function siembraRenderCalibrador() {
    const box = $('s-calibrador-siembra');
    if (!box) return;
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const d = (lote && lote.data) || {};
    const cult = gv('s-cultivo') || d.cultivo || 'Maíz';
    const def = SIEMBRA_CAL_DEF[cult] || SIEMBRA_CAL_DEF['Maíz'];
    const sup = parseFloat(d.superficie) || 50;
    const saved = d.calibracionSiembra && d.calibracionSiembra[cult] ? d.calibracionSiembra[cult] : {};
    const surco = parseFloat(saved.surco) || def.surco;
    const dens  = parseFloat(saved.dens)  || def.dens;
    const pms   = parseFloat(saved.pms)   || def.pms;
    const pg    = parseFloat(saved.pg)    || def.pg;
    const maq   = d.maquinaria || {};
    const haDia = parseFloat(maq.haDia) || 0;
    const maqNom = maq.modelo || 'Sin configurar';

    const densLbl = def.unidad === 'plm2' ? 'Densidad objetivo (pl/m²)' : 'Densidad objetivo (pl/ha)';
    box.innerHTML = `
      <div class="card-title" style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap">
        <span>⚙️ Calibrador de Siembra y Sembradora — ${esc(cult)}</span>
        <span class="bh-chart-badge" style="margin-left:auto">${sup.toFixed(1)} ha · ${esc(maqNom)}</span>
      </div>
      <div class="grid-4 s-cal-inputs">
        <div class="fg"><label>Distancia surcos (m)</label><input type="number" inputmode="decimal" id="sc-surco" value="${surco}" step="0.025" min="0.15" max="1.0" oninput="siembraRecalcCalibrador()"></div>
        <div class="fg"><label>${densLbl}</label><input type="number" inputmode="decimal" id="sc-dens" value="${dens}" step="${def.unidad === 'plm2' ? 10 : 1000}" min="10" oninput="siembraRecalcCalibrador()"></div>
        <div class="fg"><label>PG semilla (%)</label><input type="number" inputmode="decimal" id="sc-pg" value="${pg}" step="1" min="50" max="100" oninput="siembraRecalcCalibrador()"></div>
        <div class="fg"><label>PMS (g / 1000 sem)</label><input type="number" inputmode="decimal" id="sc-pms" value="${pms}" step="1" min="2" max="500" oninput="siembraRecalcCalibrador()"></div>
      </div>
      <div id="s-cal-out"></div>
      <div style="display:flex;gap:.55rem;flex-wrap:wrap;margin-top:.75rem">
        <button type="button" class="btn btn-p" onclick="siembraGuardarCalibrador()">💾 Guardar calibración en el lote</button>
        <button type="button" class="btn btn-s" onclick="if(typeof dlAbrirModulo==='function')dlAbrirModulo('cultivares');else if(typeof switchMod==='function')switchMod('cultivares')">🌾 Ver densidad ReTAA / Cultivares</button>
        <button type="button" class="btn btn-s" onclick="if(typeof dlAbrirModulo==='function')dlAbrirModulo('maquinaria');else if(typeof switchMod==='function')switchMod('maquinaria')">🚜 Configurar sembradora (${haDia ? haDia + ' ha/d' : 'pendiente'})</button>
      </div>`;
    siembraRecalcCalibrador();
  }

  function siembraRecalcCalibrador() {
    const out = $('s-cal-out');
    if (!out) return;
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    const d = (lote && lote.data) || {};
    const cult = gv('s-cultivo') || d.cultivo || 'Maíz';
    const def = SIEMBRA_CAL_DEF[cult] || SIEMBRA_CAL_DEF['Maíz'];
    const sup = parseFloat(d.superficie) || 50;
    const surco = Math.max(0.12, parseFloat(($('sc-surco') || {}).value) || def.surco);
    const dens  = Math.max(10, parseFloat(($('sc-dens') || {}).value) || def.dens);
    const pg    = Math.max(50, Math.min(100, parseFloat(($('sc-pg') || {}).value) || def.pg));
    const pms   = Math.max(2, parseFloat(($('sc-pms') || {}).value) || def.pms);

    const plHa = def.unidad === 'plm2' ? (dens * 10000) : dens;
    const semHa = Math.round(plHa / (pg / 100));
    const semMetro = (semHa / 10000) * surco;
    const kgHa = (semHa * pms) / 1e6;
    const kgTotal = kgHa * sup;

    let bolsasTxt = '', bolsasSub = '';
    if (def.bolsaSem) {
      const bHa = semHa / def.bolsaSem;
      const bTot = Math.ceil(bHa * sup);
      bolsasTxt = bTot + ' bolsas';
      bolsasSub = bHa.toFixed(2) + ' bl/ha (' + (def.bolsaSem / 1000) + 'k sem)';
    } else {
      const bTot = Math.ceil(kgTotal / (def.bolsaKg || 40));
      bolsasTxt = bTot + ' bolsas';
      bolsasSub = Math.round(kgTotal).toLocaleString('es-AR') + ' kg totales (' + (def.bolsaKg || 40) + ' kg/bl)';
    }

    const haDia = parseFloat(d.maquinaria && d.maquinaria.haDia) || 0;
    const diasTxt = haDia > 0 ? (sup / haDia).toFixed(1) + ' d' : '—';
    const diasSub = haDia > 0 ? (haDia + ' ha/jornada') : 'Configurá en Maquinaria';

    out.innerHTML = `
      <div class="bh-kpis-grid" style="margin-top:.65rem;margin-bottom:0">
        <div class="kc"><div class="kl">Semillas / metro</div><div class="kv">${semMetro.toFixed(1)}</div><div class="ku">sem/m lineal a ${(surco * 100).toFixed(1)} cm</div></div>
        <div class="kc neutral"><div class="kl">Dosis por ha</div><div class="kv">${def.bolsaSem ? (semHa / 1000).toFixed(1) + 'k' : kgHa.toFixed(1)}</div><div class="ku">${def.bolsaSem ? 'sem/ha (' + kgHa.toFixed(1) + ' kg/ha)' : 'kg/ha (' + Math.round(semHa / 10000) + ' sem/m²)'}</div></div>
        <div class="kc neutral"><div class="kl">Compra para ${sup.toFixed(1)} ha</div><div class="kv" style="font-size:1.15rem">${bolsasTxt}</div><div class="ku">${bolsasSub}</div></div>
        <div class="kc neutral"><div class="kl">Tiempo sembradora</div><div class="kv">${diasTxt}</div><div class="ku">${diasSub}</div></div>
      </div>`;
  }

  function siembraGuardarCalibrador() {
    const lote = typeof window.amGetLoteActivo === 'function' ? window.amGetLoteActivo() : null;
    if (!lote) return;
    const cult = gv('s-cultivo') || (lote.data && lote.data.cultivo) || 'Maíz';
    lote.data = lote.data || {};
    lote.data.calibracionSiembra = lote.data.calibracionSiembra || {};
    lote.data.calibracionSiembra[cult] = {
      surco: parseFloat(($('sc-surco') || {}).value) || 0.525,
      dens:  parseFloat(($('sc-dens') || {}).value) || 72000,
      pg:    parseFloat(($('sc-pg') || {}).value) || 90,
      pms:   parseFloat(($('sc-pms') || {}).value) || 320,
      at: new Date().toISOString()
    };
    if (typeof window.amGuardarLotesEstado === 'function') window.amGuardarLotesEstado();
    if (typeof window.amToast === 'function') window.amToast('Calibración de siembra guardada en el lote', 'ok');
  }

  window.siembraCalcularLineaHumedad = siembraCalcularLineaHumedad;
  window.siembraRenderLineaHumedadSVG = siembraRenderLineaHumedadSVG;
  window.siembraRenderCalibrador = siembraRenderCalibrador;
  window.siembraRecalcCalibrador = siembraRecalcCalibrador;
  window.siembraGuardarCalibrador = siembraGuardarCalibrador;

  // Exponer globalmente
  window.buscarAPI = buscarAPI;
  window.calcSiembra = calcSiembra;
  window.scCargarPronosticoSiembra = scCargarPronosticoSiembra;
  window.siembraRenderGestion = renderGestionSiembra;

})();
