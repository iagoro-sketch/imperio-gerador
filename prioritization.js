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
  const byPlate = new Map(CRITICAL.map(x => [plate(x.plate), x]));
  const byFleet = new Map(CRITICAL.map(x => [String(x.fleet), x]));
  const weights = { distance: 25, eta: 20, occupancy: 20, mix: 15, commercial: 15, matinal: 5 };

  const norm = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  const clean = v => String(v == null ? '' : v).trim();
  const plate = v => clean(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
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
    const m = s.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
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
  function scoreCommercial(value) {
    if (value == null || clean(value) === '') return null;
    const s = norm(value);
    if (/(muito alta|critica|cr[ií]tica|urgente|prioridade maxima)/.test(s)) return 5;
    if (/(alta|prioritaria|priorit[aá]ria)/.test(s)) return 4;
    if (/(media|m[eé]dia)/.test(s)) return 3;
    if (/(baixa)/.test(s)) return 2;
    if (/(sem prioridade|normal|nao|não)/.test(s)) return 1;
    const n = num(value);
    if (n == null) return null;
    if (n >= 0 && n <= 5) return Math.max(1, Math.min(5, n));
    if (n <= 10) return Math.max(1, Math.min(5, Math.ceil(n / 2)));
    if (n <= 100) return Math.max(1, Math.min(5, Math.ceil(n / 20)));
    return null;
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
    const p = plate(row.plate || field(row, ['Placa','Placas','Veículo']).value);
    const v = clean(row.vehicle || field(row, ['NºOrdem','Número Ordem','Frota']).value).replace(/\D/g,'');
    if (p && byPlate.has(p)) {
      const match = byPlate.get(p);
      if (!v || String(match.fleet) === v) return match;
    }
    if (v && byFleet.has(v)) {
      const match = byFleet.get(v);
      if (!p || plate(match.plate) === p) return match;
    }
    return null;
  }
  function describeScore(value, suffix='') {
    return value == null ? 'N/D' : String(value) + suffix;
  }
  function decorate(rows) {
    const list = (rows || []).map(row => {
      const x = {...row};
      const fleet = clean(x.vehicle || field(x, ['NºOrdem','Número Ordem','Frota']).value).replace(/\D/g,'');
      const plateValue = plate(x.plate || field(x, ['Placa','Veículo']).value);
      const sourceKm = field(x, ['KM','Distância','Quilometragem']);
      const km = num(x.km != null ? x.km : sourceKm.value);
      const sourceVolume = field(x, ['Volume','Ocupação','Capacidade Utilizada']);
      const volume = num(x.volume != null ? x.volume : sourceVolume.value);
      const sourceEta = field(x, ['Prev. Cheg','Previsão Chegada','ETA','Tempo Estimado']);
      const arrival = x.arrival || sourceEta.value || '';
      const mix = x.mixPct != null ? {value:x.mixPct,name:'% Mix'} : field(x, ['% Mix','Mix %','Mix Histórico','Mix Historico','Mix']);
      const commercial = x.commercialPriority != null ? {value:x.commercialPriority,name:'Prioridade Comercial'} : field(x, ['Prioridade Comercial','Prioridade de Vendas','Prioridade Vendas','Comercial']);
      const matinal = Number(x.matinal || 0);
      const critical = criticalRecord({vehicle:fleet,plate:plateValue});
      const metrics = {
        distance: scoreDistance(km),
        eta: scoreEta(arrival),
        occupancy: scoreOccupancy(volume),
        mix: scoreMix(mix.value, mix.name),
        commercial: scoreCommercial(commercial.value),
        matinal: matinal === 1 ? 5 : matinal === 2 ? 3 : matinal === 3 ? 0 : null
      };
      let weightUsed = 0, weighted = 0;
      for (const [key, weight] of Object.entries(weights)) {
        const metric = metrics[key];
        if (metric == null) continue;
        weightUsed += weight;
        weighted += weight * (metric / 5);
      }
      const score = weightUsed ? Math.round(weighted / weightUsed * 100) : 0;
      const tier = critical ? 1 : 3;
      const priority = (tier === 1 ? 1000 : 0) + score;
      const reasons = [];
      if (critical) reasons.push('Rota crítica oficial');
      if (metrics.distance != null && metrics.distance >= 4) reasons.push('Distância elevada');
      if (metrics.eta != null && metrics.eta >= 4) reasons.push('Chegada prevista tardia');
      if (metrics.occupancy != null && metrics.occupancy >= 4) reasons.push('Ocupação alta');
      if (metrics.mix != null && metrics.mix >= 4) reasons.push('Mix elevado');
      if (metrics.commercial != null && metrics.commercial >= 4) reasons.push('Prioridade comercial');
      if (matinal === 1) reasons.push('1º matinal');
      else if (matinal === 2) reasons.push('2º matinal');
      const coveragePct = Math.round(weightUsed);
      return {
        ...x,
        vehicle: fleet || x.vehicle,
        plate: plateValue || x.plate,
        volume,
        km,
        arrival,
        mixPct: mix.value == null ? null : num(mix.value),
        mixSkuCount: Number.isFinite(Number(x.mixSkuCount)) ? Number(x.mixSkuCount) : null,
        commercialPriority: commercial.value == null ? null : commercial.value,
        metrics,
        critical: !!critical,
        criticalRoute: critical ? critical.route : '',
        criticalDriver: critical ? critical.driver : '',
        priorityTier: tier,
        priorityClass: tier === 1 ? 'CRÍTICA' : tier === 2 ? 'ALTA' : 'NORMAL',
        score,
        priority,
        coveragePct,
        reason: reasons.length ? reasons.join(' · ') : 'Critérios disponíveis da matriz',
        scoreDetails: [
          'KM ' + describeScore(metrics.distance, '/5'),
          'ETA ' + describeScore(metrics.eta, '/5'),
          'Ocupação ' + describeScore(metrics.occupancy, '/5'),
          'Mix ' + describeScore(metrics.mix, '/5') + (Number.isFinite(Number(x.mixSkuCount)) ? ' (' + Number(x.mixSkuCount) + ' SKUs/90d)' : ''),
          'Comercial ' + describeScore(metrics.commercial, '/5'),
          'Matinal ' + (metrics.matinal == null ? 'N/D' : describeScore(metrics.matinal, '/5'))
        ].join(' · '),
        _priorityEngine: 1
      };
    });
    const best = new Map();
    for (const row of list) {
      const key = row.vehicle || row.plate || String(best.size);
      if (!best.has(key) || row.priority > best.get(key).priority) best.set(key, row);
    }
    return [...best.values()].sort((a,b) => a.priorityTier - b.priorityTier || b.score - a.score || Number(a.vehicle)-Number(b.vehicle));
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
    const enriched = base.map(x => {
      const r = (rows || []).find(y =>
        plate(field(y,['Veículo','Placa','Placas']).value) === plate(x.plate) ||
        clean(field(y,['NºOrdem','Número Ordem','Frota']).value).replace(/\D/g,'') === clean(x.vehicle)
      ) || {};
      return {
        ...x,
        mixPct: field(r, ['% Mix','Mix %','Mix Histórico','Mix Historico','Mix']).value,
        commercialPriority: field(r, ['Prioridade Comercial','Prioridade de Vendas','Prioridade Vendas','Comercial']).value,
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
  let mixPeriodLabel = 'últimos 90 dias';

  function localISODate(date) {
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  }

  function setMixStatus(message, tone='warn') {
    window.__DWS_PRIORITY_MIX_STATUS__ = {message, tone};
    const el = document.getElementById('priorityMixStatus');
    if (el) {
      el.textContent = message;
      el.className = 'priority-mix-status ' + tone;
    }
  }

  async function loadHistoricalMix(baseRows, source, recalcable) {
    const requestId = ++mixRequestSequence;
    const today = new Date();
    const fromDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    fromDate.setDate(fromDate.getDate() - 89);
    const from = localISODate(fromDate);
    const to = localISODate(today);
    mixPeriodLabel = from + ' a ' + to;
    setMixStatus('Consultando mix SKU OCP (' + mixPeriodLabel + ')…', 'loading');

    try {
      const response = await fetch('/api/priority-mix', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({from, to})
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || 'Não foi possível consultar o mix histórico.');
      }
      if (requestId !== mixRequestSequence) return;

      const mixByPlate = new Map((payload.routes || []).map(item => [
        plate(item.plate),
        {
          mixPct: Number(item.mix_percent),
          mixSkuCount: Number(item.product_count) || 0
        }
      ]));
      const enriched = (baseRows || []).map(row => {
        const p = plate(row.plate || field(row, ['Placa','Placas','Veículo']).value);
        const info = mixByPlate.get(p);
        return {
          ...row,
          mixPct: info && Number.isFinite(info.mixPct) ? info.mixPct : null,
          mixSkuCount: info ? info.mixSkuCount : null,
          mixSource: info ? 'OCP' : null
        };
      });

      window.__DWS_PRIORITY_BASE_ROWS__ = enriched.map(x => ({...x}));
      const balanced = decorate(enriched);
      window.__DWS_PRIORITY_ITEMS__ = balanced;
      window.__DWS_PRIORITY_SOURCE__ = (source || 'Matriz / PCD') + ' + Mix OCP 90d';
      setMixStatus(
        'Mix atualizado pelo OCP: ' + mixByPlate.size + ' placas com histórico. Critério: SKUs distintos / 90 dias.',
        'ok'
      );
      originalFinalize.call(this, balanced, window.__DWS_PRIORITY_SOURCE__, recalcable);
    } catch (error) {
      if (requestId !== mixRequestSequence) return;
      console.warn('Mix histórico não disponível para a priorização:', error);
      setMixStatus('Mix OCP indisponível nesta atualização; demais critérios continuam calculados. ' + (error.message || ''), 'warn');
      renderPriority();
    }
  }

  window.finalizePriority = function(rows, source, recalcable) {
    const rawRows = (rows || []).map(x => ({...x, mixPct:null, mixSkuCount:null}));
    const balanced = decorate(rawRows);
    window.__DWS_PRIORITY_BASE_ROWS__ = rawRows.map(x => ({...x}));
    window.__DWS_PRIORITY_ITEMS__ = balanced;
    window.__DWS_PRIORITY_SOURCE__ = source || 'Matriz / PCD + rotas críticas';
    originalFinalize.call(this, balanced, window.__DWS_PRIORITY_SOURCE__, recalcable);
    loadHistoricalMix(rawRows, source, recalcable);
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

  window.renderPriority = function() {
    const rows = window.__DWS_PRIORITY_ITEMS__ || [];
    const setText = (id, value) => { const el=document.getElementById(id); if(el)el.textContent=value; };
    setText('prioVehicles', rows.length);
    setText('prioM1', rows.filter(x=>Number(x.matinal)===1).length);
    setText('prioM2', rows.filter(x=>Number(x.matinal)===2).length);
    setText('prioMax', rows.filter(x=>x.critical).length);
    setText('prioSource', window.__DWS_PRIORITY_SOURCE__ || 'Motor inteligente');
    const maxLabel = document.querySelector('#priority .prioritycards .pmini:nth-child(4) span');
    if (maxLabel) maxLabel.textContent = 'Rotas críticas';

    const section = document.querySelector('#priority .sectiontitle p');
    if (section) section.textContent = 'Rotas críticas primeiro; demais cargas balanceadas por distância, chegada, ocupação, mix, prioridade comercial e matinal.';
    const table = document.querySelector('#priority table');
    if (table) {
      const head = table.querySelector('thead tr');
      if (head) head.innerHTML = '<th>#</th><th>Classe</th><th>Frota</th><th>Placa</th><th>Rota</th><th class="num">Volume</th><th class="num">KM</th><th>Chegada</th><th>Matinal</th><th class="num">Score</th><th>Motivos / critérios</th>';
    }
    const body = document.getElementById('priorityBody');
    if (body) {
      body.innerHTML = rows.length ? rows.map((x,i) => {
        const cls = x.priorityTier === 1 ? 'critical' : 'normal';
        const badge = x.priorityClass === 'CRÍTICA' ? '<span class="priority-class critical">CRÍTICA</span>' :
          '<span class="priority-class normal">NORMAL</span>';
        const eta = clean(x.arrival) || '-';
        const mix = x.metrics.mix == null ? 'N/D' : String(x.metrics.mix) + '/5';
        const mixProducts = Number.isFinite(Number(x.mixSkuCount)) ? ' · ' + Number(x.mixSkuCount) + ' SKUs/90d' : '';
        const commercial = x.metrics.commercial == null ? 'N/D' : String(x.metrics.commercial) + '/5';
        const explanation = escapeHtml(x.reason);
        const details = escapeHtml(x.scoreDetails);
        return '<tr class="priority-row '+cls+'">'+
          '<td><b>'+(i+1)+'</b></td><td>'+badge+'</td>'+
          '<td><b>'+escapeHtml(x.vehicle||'-')+'</b></td><td>'+escapeHtml(x.plate||'-')+'</td>'+
          '<td>'+escapeHtml(x.route||'-')+'</td>'+
          '<td class="num">'+(x.volume == null ? '-' : x.volume.toLocaleString('pt-BR',{maximumFractionDigits:1}))+'</td>'+
          '<td class="num">'+(x.km == null ? '-' : x.km.toLocaleString('pt-BR',{maximumFractionDigits:1}))+'</td>'+
          '<td>'+escapeHtml(eta)+'</td><td>'+escapeHtml(Number(x.matinal)===1?'1º':Number(x.matinal)===2?'2º':Number(x.matinal)===3?'Demais':'N/D')+'</td>'+
          '<td class="num"><b>'+x.score+'/100</b><small class="priority-coverage">'+x.coveragePct+'% dados</small></td>'+
          '<td><b>'+explanation+'</b><small class="priority-details">Mix '+mix+mixProducts+' · Comercial '+commercial+' · '+details+'</small></td></tr>';
      }).join('') : '<tr><td colspan="11" class="empty">Carregue a Matriz / PCD.</td></tr>';
    }
    const panels = document.querySelectorAll('#priority .twocol > .card.pad');
    if (panels[1]) panels[1].innerHTML =
      '<h3 style="font-size:13px;margin:0 0 10px">Inteligência de carregamento</h3>'+
      '<p class="muted" style="font-size:10px;line-height:1.6">1. <b>Rota crítica oficial</b>: classe absoluta, sempre antes das demais. '+
      '2. Dentro de cada classe, score normalizado de 0 a 100 usando distância, ETA, ocupação, mix, prioridade comercial, matinal. '+
      '3. Critérios sem fonte aparecem como <b>N/D</b> e não recebem pontos artificiais; o percentual de dados mostra a cobertura do score.</p>'+
      '<div class="priority-legend"><span class="priority-class critical">CRÍTICA</span> Cadastro oficial de rotas críticas '+
      '<span class="priority-class normal">NORMAL</span> Demais rotas, ordenadas pelo score balanceado.</div>'+
      '<div id="priorityMixStatus" class="priority-mix-status warn">Mix OCP: aguardando carregamento da matriz.</div>'+
      '<div class="alert show warn" style="margin-top:10px">Mix calculado pela variedade de SKUs distintos por placa nos últimos 90 dias. Prioridade comercial permanece N/D sem uma fonte comercial explícita.</div>';
    const savedMixStatus = window.__DWS_PRIORITY_MIX_STATUS__;
    if (savedMixStatus) setMixStatus(savedMixStatus.message, savedMixStatus.tone);
  };

  const style = document.createElement('style');
  style.id = 'dwsPriorityEngineStyles';
  style.textContent = [
    '#priority table{min-width:1060px}',
    '#priority .tablewrap{overflow:auto}',
    '#priority .priority-row.critical{background:rgba(190,55,55,.10)}',
    '#priority .priority-class{display:inline-flex;align-items:center;padding:4px 7px;border-radius:999px;font-size:9px;font-weight:800;letter-spacing:.03em;white-space:nowrap}',
    '#priority .priority-class.critical{background:rgba(215,70,70,.2);color:#ff9d9d;border:1px solid rgba(255,125,125,.35)}',
    '#priority .priority-class.normal{background:rgba(84,130,175,.14);color:#acc7e3;border:1px solid rgba(132,167,202,.24)}',
    '#priority .priority-coverage,#priority .priority-details{display:block;font-size:9px;color:#94abc2;line-height:1.45;margin-top:3px;max-width:380px;white-space:normal}',
    '#priority .priority-mix-status{font-size:10px;line-height:1.5;margin-top:10px;padding:8px 10px;border-radius:7px;background:rgba(110,140,170,.10);color:#a9bfd5}',
    '#priority .priority-mix-status.ok{background:rgba(46,160,120,.12);color:#8fe0c0}',
    '#priority .priority-mix-status.warn{background:rgba(190,145,60,.12);color:#e3c68b}',
    '#priority .priority-mix-status.loading{background:rgba(90,130,190,.12);color:#a8c8ec}',
    '#priority .priority-legend{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;font-size:10px;color:#9bb1c8}'
  ].join('');
  document.head.appendChild(style);

  if (typeof originalAutoYard === 'function') {
    window.autoPlaceYard = function() {
      const rows = window.__DWS_PRIORITY_ITEMS__ || [];
      const criticalRows = rows.filter(x => x.critical);
      const saved = criticalRows.map(x => [x, x.matinal]);
      criticalRows.forEach(x => { x.matinal = 1; });
      originalAutoYard.call(this);
      saved.forEach(([x, matinal]) => { x.matinal = matinal; });
      if (typeof originalRenderYard === 'function') originalRenderYard.call(this);
    };
    const btn = document.getElementById('autoYard');
    if (btn) btn.onclick = () => window.autoPlaceYard();
  }

  console.info('Motor inteligente de Priorização carregado. Rotas críticas:', CRITICAL.length);
})();
