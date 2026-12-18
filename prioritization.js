/* Prioritization engine • Roteirizador
 * Critical routes are a hard tier. Other routes are balanced using only
 * criteria actually supplied by the PCD/matrix input. Missing mix/commercial
 * inputs are reported as unavailable, never fabricated.
 */
(function () {
  'use strict';
  if (window.__DWS_PRIORITY_ENGINE_V1__) return;
  window.__DWS_PRIORITY_ENGINE_V1__ = true;

  const CRITICAL = [{"fleet":241,"plate":"LSV7666","driver":"IVANILDO","driverCode":892,"helper1":"EVANDRO","helper1Code":1895,"helper2":"GUSTAVO","helper2Code":2082,"route":"MERCADOS / PONTA"},{"fleet":216,"plate":"LTN6082","driver":"GOMES","driverCode":2036,"helper1":"KAIO","helper1Code":2085,"helper2":"FABIO","helper2Code":2094,"route":"MERCADOS / VILA SAO LUIZ / METROPOLE"},{"fleet":239,"plate":"KRS5436","driver":"MAURIR","driverCode":1853,"helper1":"DA ROCHA","helper1Code":1995,"helper2":"LIMA","helper2Code":2000,"route":"PARADA ANGELICA"},{"fleet":242,"plate":"KRT6127","driver":"BUARQUE","driverCode":2108,"helper1":"KAUA","helper1Code":2096,"helper2":"CARDOSO","helper2Code":2081,"route":"NILO PECANHA / CENTRO"},{"fleet":251,"plate":"LRG4206","driver":"LEANDRO","driverCode":1832,"helper1":"FLAVIO PATRICK","helper1Code":1982,"helper2":"SILVA","helper2Code":2014,"route":"SARACURUNA"},{"fleet":260,"plate":"LTG9844","driver":"PAULO SERGIO","driverCode":2039,"helper1":"SILVEIRA","helper1Code":2074,"helper2":"CRISTIANBERGUE","helper2Code":869,"route":"FIGUEIRA / PILAR / PARQUE ELDORADO"},{"fleet":280,"plate":"LUT7F48","driver":"VIANA","driverCode":2040,"helper1":"VALDINEI","helper1Code":305,"helper2":"RICHARDSON","helper2Code":1978,"route":"XEREM / VILA CANAA / SANTO ANTONIO"},{"fleet":286,"plate":"RJB3I51","driver":"PAULISTA","driverCode":2063,"helper1":"QUEIROZ","helper1Code":2080,"helper2":"FELICIANO","helper2Code":1830,"route":"25 DE AGOSTO / VILA OPERARIA"},{"fleet":288,"plate":"RIU3I39","driver":"ITAMAR","driverCode":2057,"helper1":"DANIEL","helper1Code":2087,"helper2":"PATRICK","helper2Code":1804,"route":"MERCADOS"},{"fleet":300,"plate":"RKC9H60","driver":"BASTOS","driverCode":99,"helper1":"LUCAS","helper1Code":2061,"helper2":"ALEX","helper2Code":1880,"route":"MERCADOS"},{"fleet":307,"plate":"SRI1H67","driver":"RAFAEL","driverCode":1913,"helper1":"HUGO","helper1Code":1985,"helper2":"ADSON","helper2Code":2097,"route":"MERCADOS / FIGUEIRA / SANTA CRUZ / XEREM"},{"fleet":214,"plate":"LTN6079","driver":"ANDRE","driverCode":872,"helper1":"DUARTE","helper1Code":2088,"helper2":"RICHARD","helper2Code":2100,"route":"JARDIM GRAMACHO / SARAPUI / LEOPOLDINA / LAUREANO / CHOPIN"},{"fleet":221,"plate":"LSC8378","driver":"ANDRADE","driverCode":2024,"helper1":"LUA","helper1Code":1992,"helper2":"FARIAS","helper2Code":1963,"route":"CHOPP"},{"fleet":237,"plate":"KRS5434","driver":"GABRIEL","driverCode":2059,"helper1":"ELDER","helper1Code":2095,"helper2":"NATHAN","helper2Code":1857,"route":"VILA SAO LUIZ / CAROLINA / COPACABANA / ITATIAIA / RONDON"}];
  const weights = { deliveries: 30, mix: 25, occupancy: 20, distance: 10, eta: 10, matinal: 5 };

  const norm = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  const clean = v => String(v == null ? '' : v).trim();
  const plate = v => clean(v).toUpperCase().replace(/[^A-Z0-9]/g, '');

  const mapKey = v => clean(v).replace(/\D/g, '');

  // Names separated by "/" are route segments. Older source exports also use
  // "_" between areas; retain the full row as one operational route group.
  function splitRouteNames(value) {
    const source = Array.isArray(value) ? value.join(' / ') : String(value == null ? '' : value);
    const seen = new Set();
    return source.split(/[\/;|_\r\n]+/)
      .map(part => clean(part))
      .filter(Boolean)
      .filter(part => {
        const key = norm(part);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }
  function canonicalRoute(value) {
    let s = norm(value);
    s = s.replace(/\bv\s+s\s+luis\b/g, 'vila sao luiz')
      .replace(/\bvila\s+sao\s+luis\b/g, 'vila sao luiz')
      .replace(/\bp\s+eldorado\b/g, 'parque eldorado');
    return s;
  }
  const criticalRouteAliases = new Set(
    CRITICAL.flatMap(item => splitRouteNames(item.route).map(canonicalRoute)).filter(Boolean)
  );
  function routeIdentity(row, index) {
    if (clean(row.routeKey)) return clean(row.routeKey);
    const segments = (Array.isArray(row.routeSegments) ? row.routeSegments : splitRouteNames(row.route || row.routeName))
      .map(canonicalRoute).filter(Boolean);
    const maps = (Array.isArray(row.mapIds) && row.mapIds.length ? row.mapIds : Array.isArray(row.maps) ? row.maps.map(x => x && (x.map || x.map_id)) : [])
      .map(mapKey).filter(Boolean).sort();
    const base = segments.join(' / ') || norm(row.route || row.routeName || '');
    return base + (maps.length ? ' :: MAP ' + maps.join(',') : ' :: ROW ' + String(row.sourceRow || row.routeNumber || index + 1));
  }

  const escapeHtml = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = v => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    let s = clean(v).replace(/\s/g, '').replace(/R\$/gi, '');
    if (!s) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const n = Number(s.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  function field(row, names) {
    if (!row || typeof row !== 'object') return { value: null, name: '' };
    const entries = Object.entries(row);
    const indexed = new Map(entries.map(([k,v]) => [norm(k), {value:v,name:k}]));
    for (const name of names) {
      const hit = indexed.get(norm(name));
      if (hit && hit.value !== '' && hit.value != null) return hit;
    }
    return {value:null,name:''};
  }
  function timeMinutes(value) {
    if (value instanceof Date) return value.getHours() * 60 + value.getMinutes();
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (value >= 0 && value < 1) return Math.round(value * 1440);
      return null;
    }
    const s = clean(value);
    // Accept both HH:MM and route-end timestamps such as 16/12/2026 14:35.
    const m = s.match(/(?:^|[ T])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:[.,]\d+)?(?:\s*(?:Z|[+-]\d{2}:?\d{2}))?$/i);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function scoreDistance(km) {
    if (!(km > 0)) return null;
    if (km >= 60) return 5;
    if (km >= 40) return 4;
    if (km >= 30) return 3;
    if (km >= 20) return 2;
    return 1;
  }
  function scoreEta(value) {
    const mins = timeMinutes(value);
    if (mins == null) return null;
    if (mins > 16 * 60) return 5;
    if (mins > 15 * 60) return 4;
    if (mins > 14 * 60) return 3;
    if (mins > 13 * 60) return 2;
    return 1;
  }
  function scoreOccupancy(volume) {
    if (volume == null || volume < 0) return null;
    if (typeof window.occupationScore === 'function') {
      const s = Number(window.occupationScore(volume));
      if (Number.isFinite(s)) return Math.max(1, Math.min(5, s));
    }
    if (volume <= 100) return 1;
    if (volume <= 150) return 2;
    if (volume <= 250) return 3;
    if (volume <= 350) return 4;
    return 5;
  }
  function scoreMix(value, name) {
    const n = num(value);
    if (n == null || n < 0) return null;
    if (norm(name).includes('%') || n > 5) return Math.max(1, Math.min(5, Math.ceil(n / 20)));
    return n >= 1 && n <= 5 ? n : null;
  }
  function scoreRouteCriticality(value) {
    if (value == null || clean(value) === '') return null;
    const s = norm(value);
    if (s.includes('muito pouco critica')) return 1;
    if (s.includes('pouco critica')) return 2;
    if (s.includes('medio critica') || s.includes('media critica')) return 3;
    if (s.includes('muito critica')) return 5;
    if (s === 'critica' || s === 'rota critica') return 4;
    const n = num(value);
    if (n == null) return null;
    if (n >= 45) return 5;
    if (n >= 40) return 4;
    if (n >= 30) return 3;
    if (n >= 20) return 2;
    if (n >= 10) return 1;
    if (n >= 1 && n <= 5) return n;
    return null;
  }
  function criticalRecord(row) {
    const segments = Array.isArray(row.routeSegments) ? row.routeSegments : splitRouteNames(row.route || row.routeName);
    for (const segment of segments) {
      const current = canonicalRoute(segment);
      if (!current) continue;
      for (const alias of criticalRouteAliases) {
        const padded = ' ' + current + ' ';
        if (current === alias || padded.includes(' ' + alias + ' ')) return { route:segment, alias };
      }
    }
    return null;
  }
  function describeScore(value, suffix='') {
    return value == null ? 'N/D' : String(value) + suffix;
  }
  function scoreDeliveries(value) {
    const n = num(value);
    if (n == null || n <= 0) return null;
    if (n === 1) return 1;
    if (n <= 3) return 2;
    if (n <= 6) return 3;
    if (n <= 9) return 4;
    return 5;
  }
  function concentrationFactor(deliveries) {
    if (deliveries == null || deliveries <= 0) return 1;
    if (deliveries === 1) return 0.60;
    if (deliveries <= 3) return 0.75;
    if (deliveries <= 6) return 0.88;
    if (deliveries <= 9) return 0.95;
    return 1;
  }
  function decorate(rows) {
    const list = (rows || []).map((row, index) => {
      const x = {...row};
      const route = clean(x.route || x.routeName || field(x, ['Nome Rota','Rota','Rotas']).value);
      const routeSegments = Array.isArray(x.routeSegments) && x.routeSegments.length
        ? x.routeSegments.map(clean).filter(Boolean)
        : splitRouteNames(route);
      const routeKey = routeIdentity({...x,route,routeSegments},index);
      const fleet = clean(x.vehicle || field(x, ['NºOrdem','Número Ordem','Frota']).value).replace(/\D/g,'');
      const plateValue = plate(x.plate || field(x, ['Placa','Veículo']).value);
      const sourceKm = field(x, ['KM','Distância','Quilometragem']);
      const km = num(x.km != null ? x.km : sourceKm.value);
      const sourceVolume = field(x, ['Volume','Ocupação','Capacidade Utilizada']);
      const volume = num(x.volume != null ? x.volume : sourceVolume.value);
      const sourceEta = field(x, ['Fim da Rota','Prev. Cheg','Previsão Chegada','ETA','Tempo Estimado']);
      const arrival = x.arrival || sourceEta.value || '';
      const sourceDeliveries = field(x, ['Quant. Par','Quantidade de Paradas','Qtd. Paradas','Entregas','Número de Entregas','Mapas','Nº Mapas']);
      const mapIds = (Array.isArray(x.mapIds) ? x.mapIds : Array.isArray(x.maps) ? x.maps.map(item => item && (item.map || item.map_id)) : [])
        .map(mapKey).filter(Boolean);
      // Entregas/paradas são sempre provenientes do PCD. Mapas não substituem paradas.
      const deliveryCount = num(
        x.deliveryCount != null ? x.deliveryCount :
        x.deliveries != null ? x.deliveries :
        sourceDeliveries.value != null && sourceDeliveries.value !== '' ? sourceDeliveries.value :
        mapIds.length ? mapIds.length : x.mapCount
      );
      const mix = x.mixPct != null ? {value:x.mixPct,name:'% Mix da rota'} : {value:null,name:'% Mix da rota'};
      // Matinal só entra quando houver um vínculo explícito da escala à rota.
      const matinal = Number(x.routeMatinal || 0);
      const vehicleType = clean(x.vehicleType || field(x, ['Tipo Veículo','Tipo Veiculo','Tipo de veículo','Tipo']).value);
      const isVan = /van(s)?|furg[aã]o/i.test(vehicleType);
      const routeForType = norm([route, ...(routeSegments || []), x.routeLabel || '', vehicleType].join(' '));
      const isRetira = /(^| )retira(s)?( |$)/.test(routeForType);
      // A classificação operacional tem precedência sobre volume, score ou criticidade.
      // Grupo 0: caminhões; 1: vans; 2: diretas; 3: retiras.
      const isDirect = deliveryCount === 1 && !isVan && !isRetira;
      const priorityGroup = isRetira ? 3 : isDirect ? 2 : isVan ? 1 : 0;
      const criticalMatch = criticalRecord({route,routeSegments});
      // Diretas e retiras não concorrem com as rotas normais, ainda que críticas.
      const critical = (isDirect || isRetira) ? null : criticalMatch;
      const metrics = {
        deliveries: scoreDeliveries(deliveryCount),
        mix: scoreMix(mix.value, mix.name),
        occupancy: scoreOccupancy(volume),
        distance: scoreDistance(km),
        eta: scoreEta(arrival),
        matinal: matinal === 1 ? 5 : matinal === 2 ? 3 : matinal === 3 ? 0 : null
      };
      let weightUsed = 0, weighted = 0;
      for (const [key, weight] of Object.entries(weights)) {
        const metric = metrics[key];
        if (metric == null) continue;
        weightUsed += weight;
        weighted += weight * (metric / 5);
      }
      const baseScore = weightUsed ? Math.round(weighted / weightUsed * 100) : 0;
      const factor = concentrationFactor(deliveryCount);
      const score = (isDirect || isRetira) ? 0 : Math.round(baseScore * factor);
      const tier = (isDirect || isRetira) ? 9 : critical ? 1 : 3;
      const priority = (tier === 1 ? 1000 : 0) + score;
      const reasons = [];
      if (isRetira) {
        reasons.push('RETIRA: não é carregada pelo turno C; fica após as diretas.');
      } else if (isDirect) {
        reasons.push('DIRETA: apenas 1 entrega/parada; fora da prioridade de carregamento.');
      } else {
        if (critical) reasons.push('Rota crítica oficial: ' + critical.route);
        if (deliveryCount === 1 && metrics.occupancy != null && metrics.occupancy >= 4) {
          reasons.push('Veículo de 1 parada; volume concentrado, sem classificação de direta para van.');
        } else if (metrics.deliveries != null && metrics.deliveries >= 4) {
          reasons.push('Múltiplas entregas/paradas na rota');
        }
        if (metrics.distance != null && metrics.distance >= 4) reasons.push('Distância elevada');
        if (metrics.eta != null && metrics.eta >= 4) reasons.push('Chegada prevista tardia');
        if (metrics.occupancy != null && metrics.occupancy >= 4) reasons.push('Volume alto');
        if (metrics.mix != null && metrics.mix >= 4) reasons.push('Mix de SKUs da rota elevado');
        if (matinal === 1) reasons.push('1º matinal da rota');
        else if (matinal === 2) reasons.push('2º matinal da rota');
      }
      const mixSkuCount = x.mixSkuCount != null && x.mixSkuCount !== '' && Number.isFinite(Number(x.mixSkuCount)) ? Number(x.mixSkuCount) : null;
      const mapCount = mapIds.length || (x.mapCount != null && x.mapCount !== '' && Number.isFinite(Number(x.mapCount)) ? Number(x.mapCount) : null);
      const ocpBoxes = x.ocpBoxes != null && x.ocpBoxes !== '' && Number.isFinite(Number(x.ocpBoxes)) ? Number(x.ocpBoxes) : null;
      return {
        ...x,
        route,
        routeName:route,
        routeSegments,
        routeKey,
        mapIds,
        vehicle:fleet || x.vehicle,
        vehicleType,
        isVan,
        isDirect,
        isRetira,
        plate:plateValue || x.plate,
        volume,km,arrival,deliveryCount,mapCount,ocpBoxes,
        mixPct:mix.value == null ? null : num(mix.value),
        mixSkuCount,
        matinal:matinal || null,
        metrics,
        critical:!!critical,
        criticalRoute:critical ? critical.route : '',
        criticalDriver:'',
        priorityTier:tier,
        priorityGroup,
        priorityClass:isRetira ? 'RETIRA' : isDirect ? 'DIRETA' : isVan ? (tier === 1 ? 'VAN CRÍTICA' : 'VAN') : tier === 1 ? 'CRÍTICA' : 'CAMINHÃO',
        score,baseScore,concentrationFactor:factor,priority,
        coveragePct:Math.round(weightUsed),
        reason:reasons.length ? reasons.join(' · ') : 'Critérios disponíveis da rota',
        scoreDetails:[
          'Rota ' + (route || 'N/D'),
          'Trechos ' + (routeSegments.length ? routeSegments.join(' / ') : 'N/D'),
          'Entregas/mapas ' + describeScore(metrics.deliveries, '/5') + (deliveryCount == null ? '' : ' (' + deliveryCount + ')'),
          'Mix da rota ' + describeScore(metrics.mix, '/5') + (mixSkuCount == null ? '' : ' (' + mixSkuCount + ' SKUs)'),
          'Volume ' + describeScore(metrics.occupancy, '/5'),
          'KM ' + describeScore(metrics.distance, '/5'),
          'ETA ' + describeScore(metrics.eta, '/5'),
          'Matinal ' + (metrics.matinal == null ? 'N/D' : describeScore(metrics.matinal, '/5')),
          deliveryCount == null ? 'Concentração N/D' : 'Fator de distribuição ' + Math.round(factor * 100) + '%'
        ].join(' · '),
        _priorityEngine:3
      };
    });
    // Não agrupar por frota ou placa: cada rota conserva sua própria prioridade.
    return list.sort((a,b) =>
      a.priorityGroup - b.priorityGroup ||
      a.priorityTier - b.priorityTier ||
      b.score - a.score ||
      clean(a.route).localeCompare(clean(b.route),'pt-BR') ||
      clean(a.routeKey).localeCompare(clean(b.routeKey),'pt-BR')
    );
  }

  const originalCompute = window.computePriorityFromPCD;
  const originalGut = window.priorityFromGut;
  const originalFinalize = window.finalizePriority;
  const originalRecalc = window.recalcPriorityNow;
  const originalAutoYard = window.autoPlaceYard;
  const originalRenderYard = window.renderYard;
  if (typeof originalCompute !== 'function' || typeof originalFinalize !== 'function') {
    console.error('Motor de priorização: funções principais não localizadas.');
    return;
  }

  window.computePriorityFromPCD = function(rows, externalMatMap) {
    const base = originalCompute.call(this, rows, externalMatMap);
    const sourceRows = rows || [];
    const enriched = base.map((x,index) => {
      const targetPlate = plate(x.plate || field(x,['Placa','Placas','Veículo']).value);
      const targetFleet = clean(x.vehicle || field(x,['NºOrdem','Número Ordem','Frota']).value).replace(/\D/g,'');
      const targetMaps = (Array.isArray(x.mapIds) && x.mapIds.length ? x.mapIds : Array.isArray(x.maps) ? x.maps.map(item => item && (item.map || item.map_id)) : [])
        .map(mapKey).filter(Boolean);
      const routeName = canonicalRoute(x.routeName || x.route || '');
      const routeKey = clean(x.routeKey);
      const byRouteKey = routeKey ? sourceRows.find(y => clean(y.routeKey) === routeKey) : null;
      const byMap = !byRouteKey && targetMaps.length ? sourceRows.find(y => {
        const candidateMaps = (Array.isArray(y.mapIds) && y.mapIds.length ? y.mapIds : Array.isArray(y.maps) ? y.maps.map(item => item && (item.map || item.map_id)) : [])
          .map(mapKey).filter(Boolean);
        return candidateMaps.some(id => targetMaps.includes(id));
      }) : null;
      // Placa/frota só resolve a linha-fonte do relatório diário; nunca é a
      // chave de agrupamento, deduplicação ou prioridade da rota.
      const byAssignedVehicle = !byRouteKey && !byMap ? sourceRows.find(y =>
        targetPlate && plate(y.plate || field(y,['Veículo','Placa','Placas']).value) === targetPlate ||
        targetFleet && clean(y.vehicle || field(y,['NºOrdem','Número Ordem','Frota']).value).replace(/\D/g,'') === targetFleet
      ) : null;
      const sameNameRows = routeName ? sourceRows.filter(y =>
        canonicalRoute(y.routeName || y.route || field(y,['Nome Rota','Rota']).value) === routeName
      ) : [];
      const byUniqueName = !byRouteKey && !byMap && !byAssignedVehicle && sameNameRows.length === 1 ? sameNameRows[0] : null;
      const r = byRouteKey || byMap || byAssignedVehicle || byUniqueName || {};
      const sourceDeliveries = field(r, ['Quantidade Entregas','Quant. Par','Quantidade de Paradas','Qtd. Paradas','Entregas','Número de Entregas']);
      const route = x.route || x.routeName || r.routeName || r.route || '';
      const maps = Array.isArray(r.maps) ? r.maps : [];
      return {
        ...x,
        route,
        routeName:route,
        vehicleType:x.vehicleType || r.vehicleType || field(r,['Tipo Veículo','Tipo Veiculo','Tipo']).value || '',
        routeSegments:Array.isArray(x.routeSegments) && x.routeSegments.length ? x.routeSegments : (r.routeSegments || splitRouteNames(route)),
        mapIds:Array.isArray(x.mapIds) && x.mapIds.length ? x.mapIds : (r.mapIds && r.mapIds.length ? r.mapIds : maps.map(item => item && (item.map || item.map_id)).filter(Boolean)),
        routeKey:x.routeKey || r.routeKey || '',
        deliveryCount:x.deliveryCount != null ? x.deliveryCount :
          r.deliveryCount != null ? r.deliveryCount :
          r.deliveries != null ? r.deliveries :
          x.deliveries != null ? x.deliveries :
          sourceDeliveries.value != null && sourceDeliveries.value !== '' ? sourceDeliveries.value :
          maps.length || null,
        mapCount:x.mapCount != null ? x.mapCount : (r.mapCount != null ? r.mapCount : maps.length)
      };
    });
    return decorate(enriched);
  };

  if (typeof originalGut === 'function') {
    window.priorityFromGut = function(matrix) {
      const rows = originalGut.call(this, matrix);
      return decorate(rows);
    };
  }

  let mixRequestSequence = 0;

  function localISODate(date) {
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  }

  function priorityOperationDateISO() {
    const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    const value = String(context.operationDate || '');
    return /^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value) ? value : localISODate(new Date());
  }

  function priorityGroupLabel(row) {
    const group = Number(row && row.priorityGroup);
    return group === 0 ? 'CAMINHÕES' : group === 1 ? 'VANS' : group === 2 ? 'DIRETAS' : group === 3 ? 'RETIRAS' : 'N/D';
  }


  function setHistoryStatus(message, tone='warn') {
    window.__DWS_PRIORITY_HISTORY_STATUS__ = {message, tone};
    const el = document.getElementById('priorityHistoryStatus');
    if (el) {
      el.textContent = message;
      el.className = 'priority-history-status ' + tone;
    }
    if (typeof window.__DWS_PCD_SET_HISTORY_STATUS__ === 'function') {
      window.__DWS_PCD_SET_HISTORY_STATUS__(message, tone === 'ok' ? 'production' : tone === 'error' ? 'error' : tone === 'test' ? 'test' : 'saving');
    }
  }

  let historySaveSequence = 0;
  async function persistDailyRouteSnapshot(mixStatus) {
    const context = window.__DWS_PCD_HISTORY_CONTEXT__;
    if (!context) return;
    if (!context.operationDate || !context.dateSource) {
      setHistoryStatus('Histórico não gravado: a data da operação não pôde ser identificada com segurança. O processamento ficou disponível apenas para teste.','test');
      return;
    }
    if (!context.isD1) {
      setHistoryStatus('MODO TESTE: operação ' + context.operationDate + '. A próxima data operacional esperada é ' + (context.expectedOperationDate || 'D+1') + '. Nenhum registro foi enviado ao histórico oficial.','test');
      return;
    }

    const requestId = ++historySaveSequence;
    setHistoryStatus('D+1 confirmado para ' + context.operationDate + '. Gravando rotas, mapas e pontuações no histórico oficial…','saving');
    const priorities = (window.__DWS_PRIORITY_ITEMS__ || []).map(function (row) {
      return {
        route:row.route,routeName:row.routeName,routeSegments:row.routeSegments,routeKey:row.routeKey,
        mapIds:row.mapIds,vehicle:row.vehicle,vehicleType:row.vehicleType,plate:row.plate,driver:row.driver,
        score:row.score,baseScore:row.baseScore,priority:row.priority,priorityTier:row.priorityTier,
        priorityGroup:row.priorityGroup,priorityClass:row.priorityClass,critical:row.critical,
        isVan:row.isVan,isDirect:row.isDirect,isRetira:row.isRetira,criticalRoute:row.criticalRoute,
        deliveryCount:row.deliveryCount,mapCount:row.mapCount,mixSkuCount:row.mixSkuCount,
        mixPct:row.mixPct,ocpBoxes:row.ocpBoxes,volume:row.volume,km:row.km,arrival:row.arrival,
        matinal:row.matinal,metrics:row.metrics,coveragePct:row.coveragePct,reason:row.reason,
        scoreDetails:row.scoreDetails
      };
    });
    const historyPayload = {
      schemaVersion:1,
      routes:Array.isArray(context.routes) ? context.routes : [],
      maps:Array.isArray(context.mapRows) ? context.mapRows : [],
      extraMaps:Array.isArray(context.extraMaps) ? context.extraMaps : [],
      warnings:Array.isArray(context.warnings) ? context.warnings : [],
      priorities,
      mixStatus:mixStatus || 'unavailable'
    };
    try {
      const response = await fetch('/api/priority-history', {
        method:'POST',
        credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          action:'save_daily_snapshot',
          operationDate:context.operationDate,
          sourceDateSource:context.dateSource,
          sourceCsvFile:context.sourceCsvFile,
          sourcePdfFile:context.sourcePdfFile,
          routeCount:Number(context.routeCount)||0,
          mapCount:Number(context.mapCount)||0,
          pendingCount:Number(context.pendingCount)||0,
          mixStatus:mixStatus || 'unavailable',
          payload:historyPayload
        })
      });
      const result = await response.json().catch(() => ({}));
      if (requestId !== historySaveSequence) return;
      if (!response.ok || !result.ok) {
        throw new Error(result.error || 'O Supabase não confirmou a gravação do histórico.');
      }
      if (!result.saved) {
        setHistoryStatus('Arquivo classificado como teste: operação ' + (result.operationDate || context.operationDate) + '; data D+1 esperada pelo servidor: ' + (result.expectedOperationDate || 'não informada') + '. Nada foi gravado no histórico oficial.','test');
        return;
      }
      const snapshotId = result.snapshot && result.snapshot.id ? ' · ID ' + result.snapshot.id.slice(0,8) : '';
      setHistoryStatus('SALVO NO HISTÓRICO OFICIAL: operação ' + context.operationDate + ' · ' + (result.snapshot?.route_count ?? context.routeCount) + ' rotas · ' + (result.snapshot?.map_count ?? context.mapCount) + ' mapas' + snapshotId + '.','ok');
    } catch (error) {
      if (requestId !== historySaveSequence) return;
      console.warn('Histórico diário do roteirizador indisponível:', error);
      setHistoryStatus('Não foi possível confirmar a gravação do histórico D+1. O cálculo foi mantido no painel. ' + (error.message || ''),'error');
    }
  }

  function setMixStatus(message, tone='warn') {
    window.__DWS_PRIORITY_MIX_STATUS__ = {message, tone};
    const el = document.getElementById('priorityMixStatus');
    if (el) {
      el.textContent = message;
      el.title = message;
      el.className = 'priority-mix-status ' + tone;
    }
  }

  async function loadDailyMix(baseRows, source, recalcable) {
    const requestId = ++mixRequestSequence;
    const pcdContext = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    const today = /^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(String(pcdContext.operationDate || ''))
      ? String(pcdContext.operationDate)
      : localISODate(new Date());
    setMixStatus('Consultando mix OCP da operação de ' + today + '…', 'loading');
    try {
      const response = await fetch('/api/priority-mix', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({from:today, to:today, dimension:'map'})
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || 'Não foi possível consultar o mix da carga do dia.');
      }
      if (requestId !== mixRequestSequence) return;

      const mixByMap = new Map((payload.maps || []).map(item => [
        mapKey(item.map_id || item.map),
        {
          productCodes:Array.isArray(item.product_codes) ? item.product_codes.map(String) : [],
          productCount:Number(item.product_count) || 0,
          boxCount:Number(item.box_count) || 0
        }
      ]));
      const enrichedBase = (baseRows || []).map(row => {
        const ids = (Array.isArray(row.mapIds) ? row.mapIds : Array.isArray(row.maps) ? row.maps.map(x => x && (x.map || x.map_id)) : [])
          .map(mapKey).filter(Boolean);
        const productCodes = new Set();
        let boxCount = 0, matchedMaps = 0;
        for (const id of ids) {
          const info = mixByMap.get(id);
          if (!info) continue;
          matchedMaps++;
          info.productCodes.forEach(code => productCodes.add(code));
          boxCount += info.boxCount;
        }
        return {
          ...row,
          mapIds:ids,
          mixSkuCount:matchedMaps ? productCodes.size : null,
          mixProductCodes:matchedMaps ? [...productCodes] : null,
          mapCount:ids.length || row.mapCount || null,
          // A quantidade de paradas do PCD não pode ser sobrescrita pela contagem de mapas.
          deliveryCount:row.deliveryCount != null ? row.deliveryCount :
            row.deliveries != null ? row.deliveries :
            (row.mapCount != null ? row.mapCount : (ids.length || null)),
          ocpBoxes:matchedMaps ? boxCount : null,
          mixSource:matchedMaps ? 'OCP por mapa' : null
        };
      });
      const maxRouteProducts = enrichedBase.reduce((max,row) => Math.max(max,Number(row.mixSkuCount)||0),0);
      const enriched = enrichedBase.map(row => ({
        ...row,
        mixPct:row.mixSkuCount != null && maxRouteProducts > 0
          ? Math.round((row.mixSkuCount / maxRouteProducts) * 1000) / 10
          : null
      }));

      window.__DWS_PRIORITY_BASE_ROWS__ = enriched.map(x => ({...x}));
      const balanced = decorate(enriched);
      window.__DWS_PRIORITY_ITEMS__ = balanced;
      window.__DWS_PRIORITY_SOURCE__ = (source || 'Matriz / PCD') + ' + Mix OCP do dia';
      if (!mixByMap.size) {
        const status = payload.ocpStatus || {};
        const brDate = value => /^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(String(value || ''))
          ? String(value).slice(8,10) + '/' + String(value).slice(5,7) + '/' + String(value).slice(0,4)
          : '';
        const details = ['Sem linhas OCP para a operação de ' + brDate(today) + '.'];
        const visible = ['OCP sem linhas para ' + brDate(today) + '.'];
        if (status.inventoryDate) {
          details.push('Inventário MAPAS: ' + brDate(status.inventoryDate) + ' · ' +
            (Number(status.inventoryMapCount) || 0) + ' mapas.');
          visible.push('MAPAS: ' + (Number(status.inventoryMapCount) || 0) + '.');
        }
        if (status.reconciliationStatus) {
          const matched = (Number(status.matchedMaps) || 0) + '/' + (Number(status.plannedMaps) || 0);
          details.push('Conciliação: ' + status.reconciliationStatus + ' · ' + matched + ' mapas.');
          visible.push('Conciliação: ' + matched + '.');
        }
        if (status.lastSkuImportFile) {
          const lastDate = status.lastSkuImportCompletedAt ? brDate(String(status.lastSkuImportCompletedAt).slice(0,10)) : '';
          details.push('Última importação de linhas OCP: ' + status.lastSkuImportFile +
            (lastDate ? ' (' + lastDate + ')' : '') + ' · ' + (Number(status.lastSkuImportRows) || 0).toLocaleString('pt-BR') + ' linhas.');
          visible.push('Últimas linhas: ' + (lastDate || 'data N/D') + '.');
        } else {
          details.push('Nenhuma importação concluída de linhas OCP foi localizada.');
          visible.push('Sem carga de linhas concluída.');
        }
        if (status.agentLastError) {
          details.push('Erro reportado pelo agente OCP: ' + status.agentLastError + '.');
          visible.push('Agente de importação com falha.');
        }
        details.push('Mix/SKUs ficam N/D; não será usado histórico.');
        const summary = visible.join(' ') + ' Passe o mouse para ver os detalhes da última importação e do agente.';
        setMixStatus(summary, 'warn');
        const mixStatusElement = document.getElementById('priorityMixStatus');
        if (mixStatusElement) mixStatusElement.title = details.join(' ');
      } else {
        const matched = enriched.filter(x => x.mixSource === 'OCP por mapa').length;
        setMixStatus('Mix diário por mapa atualizado: ' + mixByMap.size + ' mapas OCP; ' + matched + ' rotas com correspondência na priorização de ' + today + '.', 'ok');
      }
      originalFinalize.call(this, balanced, window.__DWS_PRIORITY_SOURCE__, recalcable);
      await persistDailyRouteSnapshot(mixByMap.size ? 'available' : 'no_ocp_maps');
    } catch (error) {
      if (requestId !== mixRequestSequence) return;
      console.warn('Mix OCP do dia não disponível:', error);
      setMixStatus('Mix da carga do dia indisponível. Não será substituído por histórico. ' + (error.message || ''), 'warn');
      renderPriority();
      await persistDailyRouteSnapshot('unavailable');
    }
  }

  window.finalizePriority = function(rows, source, recalcable) {
    const rawRows = (rows || []).map(x => ({...x, mixPct:null, mixSkuCount:null, ocpBoxes:null}));
    const balanced = decorate(rawRows);
    window.__DWS_PRIORITY_BASE_ROWS__ = rawRows.map(x => ({...x}));
    window.__DWS_PRIORITY_ITEMS__ = balanced;
    window.__DWS_PRIORITY_SOURCE__ = source || 'Matriz / PCD + rotas críticas';
    setMixStatus('Aguardando o mix OCP da carga de hoje…', 'loading');
    try {
      originalFinalize.call(this, balanced, window.__DWS_PRIORITY_SOURCE__, recalcable);
    } catch (error) {
      const message = String(error && error.message ? error.message : error);
      const legacyDomFailure = /Cannot set properties of null\s*\(setting ['"]innerHTML['"]\)/i.test(message);
      if (!legacyDomFailure) throw error;
      console.warn('Renderização antiga do pátio ignorada; usando o croqui dinâmico.', error);
      try { if (typeof window.renderPriority === 'function') window.renderPriority(); }
      catch (renderError) { console.error('Falha ao redesenhar a priorização.', renderError); }
      try { refreshDynamicYard(); }
      catch (yardError) { console.error('Falha ao atualizar o croqui dinâmico.', yardError); }
    }
    loadDailyMix(rawRows, source, recalcable);
  };

  window.recalcPriorityNow = function(showMsg) {
    const base = window.__DWS_PRIORITY_BASE_ROWS__ || [];
    if (!base.length) { if (showMsg) alert('Carregue a Matriz / PCD para recalcular.'); return; }
    window.finalizePriority(base, window.__DWS_PRIORITY_SOURCE__, true);
  };

  const originalPaste = document.getElementById('applyPriorityPaste');
  if (originalPaste) {
    originalPaste.addEventListener('click', () => {
      // The original paste handler calls finalizePriority synchronously.
      setTimeout(() => { window.__DWS_PRIORITY_SOURCE__ = 'Colagem manual + motor inteligente'; }, 0);
    });
  }

  function ensureXLSX() {
    if (window.XLSX) return Promise.resolve();
    if (window.__DWS_PRIORITY_XLSX_PROMISE__) return window.__DWS_PRIORITY_XLSX_PROMISE__;
    window.__DWS_PRIORITY_XLSX_PROMISE__ = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
      script.onload = () => window.XLSX ? resolve() : reject(new Error('Biblioteca Excel não inicializou.'));
      script.onerror = () => reject(new Error('Não foi possível carregar a biblioteca Excel.'));
      document.head.appendChild(script);
    });
    return window.__DWS_PRIORITY_XLSX_PROMISE__;
  }

  function priorityExportRows() {
    return (window.__DWS_PRIORITY_ITEMS__ || []).map((x,i) => ({
      'Ordem': i + 1,
      'Grupo de carregamento': priorityGroupLabel(x),
      'Classe': x.priorityClass || 'NORMAL',
      'Rota / trechos': x.route || '',
      'Trechos identificados': (x.routeSegments || []).join(' / '),
      'Mapas da rota': (x.mapIds || []).join(', '),
      'Frota (referência)': x.vehicle || '',
      'Placa (referência)': x.plate || '',
      'Tipo de veículo': x.vehicleType || '',
      'Entregas / Paradas (PCD)': x.deliveryCount == null ? '' : x.deliveryCount,
      'Mapas vinculados': x.mapCount == null ? '' : x.mapCount,
      'SKUs distintos do dia': x.mixSkuCount == null ? '' : x.mixSkuCount,
      'Mix diário (%)': x.mixPct == null ? '' : x.mixPct,
      'Caixas OCP do dia': x.ocpBoxes == null ? '' : x.ocpBoxes,
      'Volume PCD': x.volume == null ? '' : x.volume,
      'KM': x.km == null ? '' : x.km,
      'Previsão de chegada': x.arrival || '',
      'Matinal': Number(x.matinal)===1 ? '1º' : Number(x.matinal)===2 ? '2º' : Number(x.matinal)===3 ? 'Demais' : '',
      'Pontuação final': x.score,
      'Pontuação antes da distribuição': x.baseScore,
      'Fator de distribuição (%)': Math.round((x.concentrationFactor || 1) * 100),
      'Cobertura dos critérios (%)': x.coveragePct,
      'Motivo': x.reason || '',
      'Detalhamento': x.scoreDetails || ''
    }));
  }

  function exportPriorityExcel() {
    const rows = priorityExportRows();
    if (!rows.length) { alert('Carregue a Matriz / PCD antes de exportar.'); return; }
    ensureXLSX().then(() => {
      const X = window.XLSX;
      const book = X.utils.book_new();
      const ws = X.utils.json_to_sheet(rows);
      const lastColumn = X.utils.encode_col(Object.keys(rows[0] || {}).length - 1);
      ws['!autofilter'] = {ref:'A1:' + lastColumn + (rows.length + 1)};
      ws['!freeze'] = {xSplit:3,ySplit:1};
      ws['!cols'] = [8,14,34,34,26,12,16,18,14,16,14,10,18,12,14,20,18,18,18,64,64,64,64].map(wch => ({wch}));
      const today = priorityOperationDateISO();
      const dateBR = today.split('-').reverse().join('/');
      const dateFile = today.split('-').reverse().join('.');
      book.Props = {Title:'MATRIZ DE PRIORIZAÇÃO',Subject:'Matriz de priorização de carregamento',Author:'Painel Roteirizador'};
      X.utils.book_append_sheet(book, ws, 'Matriz de Priorização');
      const logic = [
        ['INTELIGÊNCIA DE PRIORIZAÇÃO POR ROTA', 'REGRA'],
        ['Data da matriz', dateBR],
        ['Rotas críticas', 'A criticidade é reconhecida pelos nomes/trechos da rota, independentemente da placa ou frota alocada. A regra de DIRETA prevalece sobre a criticidade.'],
        ['Entregas / paradas (PCD)', '30% · A contagem oficial vem da coluna Quantidade Entregas do PCD. A quantidade de mapas é exibida separadamente e não substitui as paradas.'],
        ['DIRETA', 'Veículo com exatamente 1 entrega/parada não é prioridade de carregamento, independentemente de rota ou volume. Vans são exceção e permanecem na classificação normal.'],
        ['Mix do dia', '25% · SKUs distintos por mapa/rota na operação selecionada, usando somente linhas OCP importadas para a data, sem histórico.'],
        ['Volume / ocupação', '20% · volume da linha PCD, com a regra de ocupação já usada pelo painel.'],
        ['Distância', '10% · KM da rota.'],
        ['Previsão de chegada', '10% · quanto mais tarde, maior a pontuação.'],
        ['Matinal', '5% · só é pontuado quando houver vínculo explícito da escala mensal à rota.'],
        ['Distribuição', 'A pontuação dos veículos não-direta é reduzida quando a carga está concentrada em poucas entregas: 1=60%; 2–3=75%; 4–6=88%; 7–9=95%; 10+=100%.'],
        ['Prioridade comercial', 'Ignorada; não participa do cálculo.'],
        ['Dados ausentes', 'Critérios sem fonte ficam N/D e são excluídos da média, sem pontos inventados.'],
        ['Sem OCP do dia', 'Mix, SKUs e caixas ficam N/D; o painel não utiliza histórico.'],
        ['Identidade da rota', 'Cada registro conserva seu nome/trechos e conjunto de mapas. Não existe deduplicação por frota ou placa.'],
        ['Score', 'Média ponderada dos critérios disponíveis (0–100), multiplicada pelo fator de distribuição.']
      ];
      const wl = X.utils.aoa_to_sheet(logic);
      wl['!cols'] = [{wch:26},{wch:110}];
      X.utils.book_append_sheet(book, wl, 'Lógica');
      const filename = 'MATRIZ DE PRIORIZAÇÃO - ' + dateFile + '.xlsx';
      X.writeFile(book, filename);
    }).catch(error => alert(error.message || 'Falha ao exportar Excel.'));
  }

  function printPriority() {
    const rows = priorityExportRows();
    if (!rows.length) { alert('Carregue a Matriz / PCD antes de imprimir.'); return; }
    const printWindow = window.open('', '_blank');
    if (!printWindow) { alert('Permita pop-ups para imprimir a priorização.'); return; }
    const headers = ['Ordem','Grupo de carregamento','Classe','Rota / trechos','Mapas vinculados','Frota','Placa','Tipo de veículo','Entregas / Paradas (PCD)','SKUs distintos do dia','Volume PCD','KM','Previsão de chegada','Matinal','Pontuação final','Motivo'];
    const esc = value => escapeHtml(value == null ? '' : value);
    const table = '<table><thead><tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(row => '<tr>' + headers.map(h => {
        const key = h === 'Frota' ? 'Frota (referência)' :
          h === 'Placa' ? 'Placa (referência)' : h;
        return '<td>' + esc(row[key]) + '</td>';
      }).join('') + '</tr>').join('') +
      '</tbody></table>';
    const today = priorityOperationDateISO();
    const dateBR = today.split('-').reverse().join('/');
    printWindow.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>MATRIZ DE PRIORIZAÇÃO - ' + dateBR + '</title>' +
      '<style>body{font:10px Arial,sans-serif;color:#17212b;margin:18px}h1{font-size:18px;margin:0 0 4px}p{font-size:10px;color:#52606d;margin:0 0 14px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd3da;padding:5px 6px;text-align:left;vertical-align:top}th{background:#e9eef3;font-weight:700}tr:nth-child(even){background:#f7f9fb}@page{size:landscape;margin:10mm}@media print{body{margin:0}}</style>' +
      '</head><body><h1>MATRIZ DE PRIORIZAÇÃO</h1><p>Data: ' + dateBR + ' · OCP somente da operação selecionada · Prioridade comercial ignorada</p>' + table +
      '<script>window.onload=function(){window.focus();window.print();};<\/script></body></html>');
    printWindow.document.close();
  }

  function ensurePriorityActions() {
    const heading = document.querySelector('#priority .sectiontitle');
    if (heading && !document.getElementById('priorityActions')) {
      const actions = document.createElement('div');
      actions.id = 'priorityActions';
      actions.className = 'priority-actions';
      actions.innerHTML = '<button type="button" id="priorityPrintBtn">Imprimir</button><button type="button" id="priorityExcelBtn">Exportar Excel</button>';
      heading.insertAdjacentElement('afterend', actions);
      document.getElementById('priorityPrintBtn').addEventListener('click', printPriority);
      document.getElementById('priorityExcelBtn').addEventListener('click', exportPriorityExcel);
    }

    document.querySelectorAll('#priority button').forEach(button => {
      const label = norm(button.textContent || '');
      if (label === 'imprimir ranking' || (label === 'imprimir' && button.id !== 'priorityPrintBtn')) {
        button.style.display = 'none';
      }
    });
  }

  window.renderPriority = function() {
    ensurePriorityActions();
    const rows = window.__DWS_PRIORITY_ITEMS__ || [];
    const setText = (id, value) => { const el=document.getElementById(id); if(el)el.textContent=value; };
    setText('prioVehicles', rows.length);
    const vehicleLabel = document.querySelector('#priority .prioritycards .pmini:first-child span');
    if (vehicleLabel) vehicleLabel.textContent = 'Rotas priorizadas';
    setText('prioM1', rows.filter(x=>Number(x.matinal)===1).length);
    setText('prioM2', rows.filter(x=>Number(x.matinal)===2).length);
    setText('prioMax', rows.filter(x=>x.critical).length);
    setText('prioSource', window.__DWS_PRIORITY_SOURCE__ || 'Motor inteligente');
    const maxLabel = document.querySelector('#priority .prioritycards .pmini:nth-child(4) span');
    if (maxLabel) maxLabel.textContent = 'Rotas críticas';

    const section = document.querySelector('#priority .sectiontitle p');
    if (section) section.textContent = 'Cada rota e sua sequência de trechos é priorizada individualmente; placa e frota são apenas referências do veículo alocado no dia.';
    const table = document.querySelector('#priority table');
    if (table) {
      const head = table.querySelector('thead tr');
      if (head) head.innerHTML = '<th>#</th><th>Classe</th><th>Rota / trechos</th><th>Mapas</th><th>Frota</th><th>Placa</th><th class="num">Volume</th><th class="num">Entregas</th><th class="num">SKUs hoje</th><th class="num">KM</th><th>Chegada</th><th>Matinal</th><th class="num">Score</th><th>Motivos / critérios</th>';
    }
    const body = document.getElementById('priorityBody');
    if (body) {
      body.innerHTML = rows.length ? rows.map((x,i) => {
        const cls = x.priorityTier === 1 ? 'critical' : 'normal';
        const badge = x.priorityClass === 'CRÍTICA' ? '<span class="priority-class critical">CRÍTICA</span>' :
          '<span class="priority-class normal">NORMAL</span>';
        const eta = clean(x.arrival) || '-';
        const mix = x.mixSkuCount == null ? 'N/D' : String(x.mixSkuCount);
        const mixPct = x.mixPct == null ? '' : ' · ' + String(x.mixPct).replace('.',',') + '%';
        const deliveries = x.deliveryCount == null ? 'N/D' : String(x.deliveryCount);
        const explanation = escapeHtml(x.reason);
        const details = escapeHtml(x.scoreDetails);
        return '<tr class="priority-row '+cls+'">'+
          '<td><b>'+(i+1)+'</b></td><td>'+badge+'</td>'+
          '<td><b>'+escapeHtml(x.route||'-')+'</b><small class="priority-details">'+escapeHtml((x.routeSegments||[]).join(' / '))+'</small></td>'+
          '<td>'+escapeHtml((x.mapIds||[]).join(', ')||'-')+'</td>'+
          '<td>'+escapeHtml(x.vehicle||'-')+'</td><td>'+escapeHtml(x.plate||'-')+'</td>'+
          '<td class="num">'+(x.volume == null ? '-' : x.volume.toLocaleString('pt-BR',{maximumFractionDigits:1}))+'</td>'+
          '<td class="num">'+deliveries+'</td><td class="num">'+mix+mixPct+'</td>'+
          '<td class="num">'+(x.km == null ? '-' : x.km.toLocaleString('pt-BR',{maximumFractionDigits:1}))+'</td>'+
          '<td>'+escapeHtml(eta)+'</td><td>'+escapeHtml(Number(x.matinal)===1?'1º':Number(x.matinal)===2?'2º':Number(x.matinal)===3?'Demais':'N/D')+'</td>'+
          '<td class="num"><b>'+x.score+'/100</b><small class="priority-coverage">'+x.coveragePct+'% dados</small></td>'+
          '<td><b>'+explanation+'</b><small class="priority-details">'+details+'</small></td></tr>';
      }).join('') : '<tr><td colspan="14" class="empty">Carregue a Matriz / PCD.</td></tr>';
    }
    const panels = document.querySelectorAll('#priority .twocol > .card.pad');
    if (panels[1]) panels[1].innerHTML =
      '<h3 style="font-size:13px;margin:0 0 10px">Inteligência de carregamento</h3>'+
      '<p class="muted" style="font-size:10px;line-height:1.6">1. <b>Rota crítica oficial</b>: identificada pelo nome e pelos trechos, independentemente do veículo alocado. '+
      '2. Demais rotas: entregas/mapas (30%), mix de SKUs por mapa/rota (25%), volume (20%), KM (10%), previsão de chegada (10%) e matinal (5%). '+
      '3. O volume é ajustado pela distribuição: 1 entrega aplica 60% da pontuação; 2–3 aplicam 75%; 4–6 aplicam 88%; 7–9 aplicam 95%; 10 ou mais não reduz. '+
      '4. Critérios sem fonte aparecem como <b>N/D</b> e não recebem pontos artificiais.</p>'+
      '<div class="priority-legend"><span class="priority-class critical">CRÍTICA</span> Cadastro oficial de rotas críticas '+
      '<span class="priority-class normal">NORMAL</span> Demais rotas, ordenadas pelo score operacional.</div>'+
      '<div id="priorityHistoryStatus" class="priority-history-status warn">Histórico D+1: aguardando validação da data da rota.</div>'+
      '<div id="priorityMixStatus" class="priority-mix-status warn">Mix OCP do dia: aguardando carregamento.</div>'+
      '<div class="alert show warn" style="margin-top:10px">A prioridade comercial foi retirada. O mix é consolidado pelos mapas vinculados a cada rota; não consulta histórico. Sem carga OCP do dia, o critério fica N/D.</div>';
    const savedHistoryStatus = window.__DWS_PRIORITY_HISTORY_STATUS__;
    if (savedHistoryStatus) setHistoryStatus(savedHistoryStatus.message, savedHistoryStatus.tone);
    const savedMixStatus = window.__DWS_PRIORITY_MIX_STATUS__;
    if (savedMixStatus) setMixStatus(savedMixStatus.message, savedMixStatus.tone);
  };

  const originalPriorityRender = window.renderPriority;
  function formatDateBR(value) {
    const match = String(value || '').match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/);
    return match ? match[3] + '/' + match[2] + '/' + match[1] : '';
  }

  function renderCompactPriority() {
    const root = document.getElementById('priority');
    if (!root) return;
    const rows = window.__DWS_PRIORITY_ITEMS__ || [];
    const cards = root.querySelector('.prioritycards');
    const oldLayout = root.querySelector('.twocol');
    if (oldLayout) {
      oldLayout.style.display = 'none';
      oldLayout.querySelectorAll('#priorityHistoryStatus,#priorityMixStatus').forEach(el => el.removeAttribute('id'));
    }

    let board = document.getElementById('priorityCompactBoard');
    if (!board) {
      board = document.createElement('section');
      board.id = 'priorityCompactBoard';
      board.className = 'priority-compact-board';
      if (cards) cards.insertAdjacentElement('afterend', board);
      else root.appendChild(board);
    }

    let intelligence = document.getElementById('priorityCompactIntelligence');
    if (!intelligence) {
      intelligence = document.createElement('section');
      intelligence.id = 'priorityCompactIntelligence';
      intelligence.className = 'priority-compact-intelligence';
      board.insertAdjacentElement('afterend', intelligence);
    }

    const groupLabels = ['CAMINHÕES','VANS','DIRETAS','RETIRAS'];
    const groupCounts = [0,0,0,0];
    rows.forEach(row => {
      const group = Number(row.priorityGroup);
      if (group >= 0 && group <= 3) groupCounts[group]++;
    });

    let previousGroup = -1;
    const body = rows.map((x,index) => {
      const group = Number(x.priorityGroup);
      const groupLabel = groupLabels[group] || 'OUTROS';
      const groupHeader = group !== previousGroup
        ? '<tr class="p-group-divider"><td colspan="13">' + groupLabel +
          '<span>' + (groupCounts[group] || 0) + ' veículos</span></td></tr>'
        : '';
      previousGroup = group;

      const badge = x.isRetira
        ? '<span class="priority-class retira">RETIRA</span>'
        : x.isDirect
          ? '<span class="priority-class direct">DIRETA</span>'
          : x.isVan
            ? '<span class="priority-class van">' + (x.critical ? 'VAN · CRÍTICA' : 'VAN') + '</span>'
            : x.critical
              ? '<span class="priority-class critical">CRÍTICA</span>'
              : '<span class="priority-class truck">CAMINHÃO</span>';
      const details = [x.reason || '',x.scoreDetails || '',(x.routeSegments || []).join(' / '),(x.mapIds || []).join(', ')].filter(Boolean).join(' · ');
      const fmt = value => value == null || value === '' ? '—' : String(value);
      const vol = x.volume == null ? '—' : Number(x.volume).toLocaleString('pt-BR',{maximumFractionDigits:1});
      const km = x.km == null ? '—' : Number(x.km).toLocaleString('pt-BR',{maximumFractionDigits:1});
      const sku = x.mixSkuCount == null ? 'N/D' : String(x.mixSkuCount);
      const matinal = Number(x.matinal)===1?'1º':Number(x.matinal)===2?'2º':Number(x.matinal)===3?'Demais':'—';
      const rowClass = x.isRetira ? 'retira' : x.isDirect ? 'direct' : x.isVan ? 'van' : x.critical ? 'critical' : 'normal';
      return groupHeader + '<tr class="priority-row ' + rowClass + '" title="' + escapeHtml(details) + '">' +
        '<td class="p-rank">' + (index+1) + '</td><td>' + badge + '</td>' +
        '<td class="p-fleet">' + escapeHtml(fmt(x.vehicle)) + '</td>' +
        '<td class="p-plate">' + escapeHtml(fmt(x.plate)) + '</td>' +
        '<td class="p-route" title="' + escapeHtml(x.route || '') + '">' + escapeHtml(x.route || '—') + '</td>' +
        '<td class="num">' + vol + '</td>' +
        '<td class="num p-stops">' + escapeHtml(fmt(x.deliveryCount)) + '</td>' +
        '<td class="num">' + escapeHtml(fmt(x.mapCount)) + '</td>' +
        '<td class="num">' + escapeHtml(sku) + '</td>' +
        '<td class="num">' + km + '</td>' +
        '<td>' + escapeHtml(fmt(x.arrival)) + '</td>' +
        '<td>' + matinal + '</td>' +
        '<td class="num p-score">' + Number(x.score || 0) + '</td></tr>';
    }).join('');

    board.innerHTML =
      '<div class="priority-compact-card">' +
        '<div class="priority-compact-card-head"><b>MATRIZ DE CARREGAMENTO</b><span>' + rows.length + ' veículos · sequência operacional</span></div>' +
        '<div class="priority-compact-scroll">' +
          '<table class="priority-compact-table">' +
            '<colgroup><col style="width:3%"><col style="width:10%"><col style="width:5%"><col style="width:8%"><col style="width:22%"><col style="width:7%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:7%"><col style="width:6%"><col style="width:5%"></colgroup>' +
            '<thead><tr><th>#</th><th>Grupo</th><th>Frota</th><th>Placa</th><th>Rota</th><th>Vol.</th><th>Ent.</th><th>Map.</th><th>SKUs</th><th>KM</th><th>Cheg.</th><th>Mat.</th><th>Pts.</th></tr></thead>' +
            '<tbody>' + (body || '<tr><td colspan="13" class="p-empty">Carregue a Matriz / PCD.</td></tr>') + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    const operationDate = formatDateBR(context.operationDate) || new Date().toLocaleDateString('pt-BR');
    intelligence.innerHTML =
      '<div class="pci-heading"><b>Inteligência de carregamento</b><div class="priority-legend">' +
        '<span class="priority-class truck">CAMINHÃO</span><span class="priority-class van">VAN</span>' +
        '<span class="priority-class direct">DIRETA</span><span class="priority-class retira">RETIRA</span></div></div>' +
      '<p class="pci-summary"><b>' + operationDate + '</b> · Ordem fixa: caminhões, vans, diretas e retiras. Caminhões e vans mantêm a classificação operacional dentro de seus grupos; diretas não são prioridade e retiras não são carregadas pelo turno C.</p>' +
      '<div class="pci-status"><div id="priorityHistoryStatus" class="priority-history-status warn">Histórico D+1: aguardando validação da data.</div>' +
      '<div id="priorityMixStatus" class="priority-mix-status warn">Mix OCP: aguardando consulta para a operação selecionada.</div></div>';

    const savedHistoryStatus = window.__DWS_PRIORITY_HISTORY_STATUS__;
    if (savedHistoryStatus) setHistoryStatus(savedHistoryStatus.message,savedHistoryStatus.tone);
    const savedMixStatus = window.__DWS_PRIORITY_MIX_STATUS__;
    if (savedMixStatus) setMixStatus(savedMixStatus.message,savedMixStatus.tone);
  }

  window.renderPriority = function() {
    const result = originalPriorityRender ? originalPriorityRender.apply(this,arguments) : undefined;
    renderCompactPriority();
    return result;
  };

  const style = document.createElement('style');
  style.id = 'dwsPriorityEngineStyles';
  style.textContent = [
    '#priority table{min-width:0}',
    '#priority .tablewrap{overflow:hidden}',
    '#priority .priority-row.critical{background:rgba(190,55,55,.10)}',
    '#priority .priority-class{display:inline-flex;align-items:center;justify-content:center;padding:3px 6px;border-radius:999px;font-size:8px;font-weight:800;letter-spacing:0;white-space:nowrap}',
    '#priority .priority-class.critical{background:rgba(215,70,70,.2);color:#ff9d9d;border:1px solid rgba(255,125,125,.35)}',
    '#priority .priority-class.truck{background:rgba(84,130,175,.14);color:#acc7e3;border:1px solid rgba(132,167,202,.24)}',
    '#priority .priority-class.van{background:rgba(48,133,153,.16);color:#91d6e4;border:1px solid rgba(93,178,198,.32)}',
    '#priority .priority-class.direct{background:rgba(135,151,169,.16);color:#c0cbd6;border:1px solid rgba(160,177,193,.30)}',
    '#priority .priority-class.retira{background:rgba(153,112,65,.18);color:#e7c18e;border:1px solid rgba(192,144,87,.32)}',
    '#priority .priority-coverage,#priority .priority-details{display:block;font-size:9px;color:#94abc2;line-height:1.45;margin-top:3px;max-width:380px;white-space:normal}',
    '#priority .priority-history-status{font-size:10px;line-height:1.5;margin-top:10px;padding:8px 10px;border-radius:7px;background:rgba(110,140,170,.10);color:#a9bfd5}',
    '#priority .priority-history-status.ok{background:rgba(46,160,120,.12);color:#8fe0c0}',
    '#priority .priority-history-status.test{background:rgba(190,145,60,.12);color:#e3c68b}',
    '#priority .priority-history-status.saving{background:rgba(90,130,190,.12);color:#a8c8ec}',
    '#priority .priority-history-status.error{background:rgba(190,70,70,.12);color:#ffb5b5}',
    '#priority .priority-mix-status{font-size:10px;line-height:1.5;margin-top:10px;padding:8px 10px;border-radius:7px;background:rgba(110,140,170,.10);color:#a9bfd5}',
    '#priority .priority-mix-status.ok{background:rgba(46,160,120,.12);color:#8fe0c0}',
    '#priority .priority-mix-status.warn{background:rgba(190,145,60,.12);color:#e3c68b}',
    '#priority .priority-mix-status.loading{background:rgba(90,130,190,.12);color:#a8c8ec}',
    '#priority .priority-legend{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:0;font-size:9px;color:#9bb1c8}',
    '#priority .priority-actions{display:flex;justify-content:flex-end;gap:8px;margin:10px 0 14px}',
    '#priority .priority-actions button{border:1px solid #31516d;background:#10283d;color:#dceaf7;border-radius:8px;padding:8px 12px;font-size:11px;font-weight:700;cursor:pointer}',
    '#priority .priority-actions button:last-child{background:#d6e8f8;color:#10263b;border-color:#d6e8f8}',
    '@media print{body *{visibility:hidden!important}#priority,#priority *{visibility:visible!important}#priority{position:absolute;left:0;top:0;width:100%}#priorityActions{display:none!important}}',
    '#priority{height:calc(100vh - 150px);min-height:520px;box-sizing:border-box;overflow:hidden;gap:7px}',
    '#priority.active{display:flex;flex-direction:column}',
    '#priority .sectiontitle{flex:0 0 auto;margin-bottom:2px}',
    '#priority .prioritycards{flex:0 0 auto;margin-bottom:0}',
    '#priority .priority-actions{flex:0 0 auto;margin:0 0 2px;padding:0}',
    '#priorityCompactBoard{display:flex;flex:1 1 auto;min-height:0;overflow:hidden}',
    '#priority .priority-compact-card{display:flex;flex:1 1 auto;flex-direction:column;min-width:0;min-height:0;overflow:hidden;border:1px solid #27435f;border-radius:11px;background:#0a1a2b;padding:7px}',
    '#priority .priority-compact-card-head{display:flex;flex:0 0 auto;justify-content:space-between;align-items:center;margin:0 2px 6px;color:#dceafa;font-size:10px;letter-spacing:.035em}',
    '#priority .priority-compact-card-head span{color:#839bb3;font-size:9px}',
    '#priority .priority-compact-scroll{flex:1 1 auto;min-height:0;width:100%;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable}',
    '#priority .priority-compact-table{width:100%;min-width:0!important;max-width:100%;table-layout:fixed;border-collapse:collapse}',
    '#priority .priority-compact-table thead{position:sticky;top:0;z-index:2}',
    '#priority .priority-compact-table th{padding:7px 4px;background:#16314d;color:#cbdced;text-align:left;font-size:9px;white-space:nowrap}',
    '#priority .priority-compact-table td{padding:5px 4px;border-bottom:1px solid rgba(49,77,105,.44);font-size:9px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#priority .priority-compact-table td.num,#priority .priority-compact-table th.num{text-align:right}',
    '#priority .priority-compact-table .p-route{font-weight:700;color:#eef5ff}',
    '#priority .priority-compact-table .p-score{font-weight:900;color:#9fe4d3}',
    '#priority .priority-compact-table .p-rank{color:#8ea9c4;font-weight:800}',
    '#priority .priority-compact-table .priority-class{font-size:8px;padding:3px 5px}',
    '#priority .priority-row.direct{background:rgba(135,151,169,.10);color:#aebdcb}',
    '#priority .priority-row.retira{background:rgba(153,112,65,.10);color:#d4c0a5}',
    '#priority .priority-row.van{background:rgba(48,133,153,.045)}',
    '#priority .p-group-divider td{padding:6px 7px;background:#102942;color:#a9c9df;border-top:1px solid #31516d;font-size:9px;font-weight:900;letter-spacing:.08em}',
    '#priority .p-group-divider span{float:right;color:#8199b0;font-size:8px;font-weight:600;letter-spacing:0}',
    '#priority .priority-compact-intelligence{display:grid;grid-template-columns:190px minmax(250px,1fr) minmax(340px,1.1fr);gap:12px;align-items:center;flex:0 0 auto;border:1px solid rgba(54,83,110,.55);background:rgba(10,27,44,.75);border-radius:10px;padding:6px 9px;min-height:48px}',
    '#priority .pci-heading{display:flex;flex-direction:column;gap:5px;font-size:10px;color:#dceafa}',
    '#priority .pci-heading .priority-legend{margin:0;gap:4px}',
    '#priority .pci-summary{margin:0;font-size:8.5px;line-height:1.35;color:#9bb0c4}',
    '#priority .pci-status{display:grid;grid-template-columns:1fr 1fr;gap:6px;min-width:0}',
    '#priority .pci-status .priority-history-status,#priority .pci-status .priority-mix-status{margin:0;padding:5px 7px;font-size:8px;line-height:1.25;max-height:44px;overflow:hidden}',
    '#priority .twocol{display:none!important}',
    '@media(max-height:800px){#priority{height:calc(100vh - 138px);min-height:500px}#priority .priority-compact-table td{padding:4px 3px;font-size:8.5px}#priority .priority-compact-intelligence{padding:5px 8px;min-height:42px}}',
    '@media(max-width:1120px){#priority{height:auto;min-height:0;overflow:visible}#priorityCompactBoard{min-height:440px}#priority .priority-compact-intelligence{grid-template-columns:1fr;gap:8px}}',
  ].join('');
  document.head.appendChild(style);

  // O croqui dinâmico substitui o renderizador antigo do pátio.
  function refreshDynamicYard() {
    const yard = window.__DWS_YARD_POSITIONS__;
    if (yard && typeof yard.render === 'function') return yard.render();
    return undefined;
  }
  if (typeof originalAutoYard === 'function') window.autoPlaceYard = refreshDynamicYard;
  if (typeof originalRenderYard === 'function') window.renderYard = refreshDynamicYard;
  const legacyAutoButton = document.getElementById('autoYard');
  if (legacyAutoButton) legacyAutoButton.onclick = refreshDynamicYard;

  ensurePriorityActions();
  console.info('Motor inteligente de Priorização carregado. Rotas críticas:', CRITICAL.length);
})();
