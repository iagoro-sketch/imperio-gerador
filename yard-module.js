/* PÁTIO / POSIÇÕES • Painel Roteirizador
 * Distribuição visual baseada na ordem oficial de window.__DWS_PRIORITY_ITEMS__.
 * Não recalcula prioridade, não altera os registros PCD e não grava posições fictícias.
 */
(function () {
  'use strict';
  if (window.__DWS_YARD_POSITIONS_V1__) return;
  window.__DWS_YARD_POSITIONS_V1__ = true;

  const STYLE_ID = 'dwsYardPositionsStyles';
  const MODAL_ID = 'dwsYardPositionsModal';
  const BUTTON_ID = 'dwsYardPositionsOpen';
  const TRUCK_PRIORITY_CAPACITY = 11;
  const MAIN_COLUMNS = 14;
  const MAIN_CAPACITY = MAIN_COLUMNS * 2;
  const TOTAL_TRUCK_CAPACITY = TRUCK_PRIORITY_CAPACITY + MAIN_CAPACITY;

  const clean = value => String(value == null ? '' : value).trim();
  const escapeHtml = value => clean(value).replace(/[&<>"']/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[character]));

  function localDateISO() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return values.year + '-' + values.month + '-' + values.day;
  }

  function displayDate(value) {
    const match = clean(value).match(/^(20\d{2})-(\d{2})-(\d{2})$/);
    return match ? match[3] + '/' + match[2] + '/' + match[1] : 'Data não identificada';
  }

  function priorityGroup(row) {
    const explicit = Number(row && row.priorityGroup);
    if (Number.isFinite(explicit) && explicit >= 0 && explicit <= 3) return explicit;
    if (row && row.isRetira) return 3;
    if (row && row.isDirect) return 2;
    if (row && row.isVan) return 1;
    const type = clean(row && (row.vehicleType || row.vehicle_type));
    if (/van|furg[aã]o/i.test(type)) return 1;
    const description = clean(row && (row.priorityClass || row.class || row.category)).toLowerCase();
    if (description.includes('retira')) return 3;
    if (description.includes('direta')) return 2;
    if (description.includes('van')) return 1;
    return 0;
  }

  function vehicleLabel(row) {
    const raw = clean(row && (
      row.vehicle || row.fleet || row.fleetNumber || row.vehicleNumber ||
      row.frota || row.numeroFrota
    ));
    const digits = raw.replace(/\D/g, '');
    return digits || '';
  }

  function vehicleKey(row) {
    const fleet = vehicleLabel(row);
    if (fleet) return 'FROTA:' + fleet;
    const plate = clean(row && (row.plate || row.placa)).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return plate ? 'PLACA:' + plate : '';
  }

  function priorityComparator(a, b) {
    const groupDiff = priorityGroup(a.row) - priorityGroup(b.row);
    if (groupDiff) return groupDiff;
    const tierA = Number(a.row.priorityTier ?? a.row.priority_tier ?? 9);
    const tierB = Number(b.row.priorityTier ?? b.row.priority_tier ?? 9);
    if (tierA !== tierB) return tierA - tierB;
    const priorityA = Number(a.row.priority ?? 0);
    const priorityB = Number(b.row.priority ?? 0);
    if (priorityA !== priorityB) return priorityB - priorityA;
    const scoreA = Number(a.row.score ?? 0);
    const scoreB = Number(b.row.score ?? 0);
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.index - b.index;
  }

  function getVehicles() {
    const source = Array.isArray(window.__DWS_PRIORITY_ITEMS__) ? window.__DWS_PRIORITY_ITEMS__ : [];
    const ordered = source.map((row, index) => ({row:row || {}, index:index})).sort(priorityComparator);
    const byVehicle = new Map();
    const unidentified = [];

    ordered.forEach(entry => {
      const key = vehicleKey(entry.row);
      if (!key) {
        unidentified.push(entry.row);
        return;
      }
      const current = byVehicle.get(key);
      if (!current) {
        byVehicle.set(key, {
          row:entry.row,
          key:key,
          group:priorityGroup(entry.row),
          routes:[clean(entry.row.route || entry.row.routeName)].filter(Boolean),
          sourceRows:1
        });
        return;
      }
      current.sourceRows += 1;
      const route = clean(entry.row.route || entry.row.routeName);
      if (route && !current.routes.includes(route)) current.routes.push(route);
    });

    const vehicles = Array.from(byVehicle.values());
    return {
      trucks:vehicles.filter(item => item.group === 0),
      vans:vehicles.filter(item => item.group === 1),
      directs:vehicles.filter(item => item.group === 2),
      retiras:vehicles.filter(item => item.group === 3),
      unidentified:unidentified,
      sourceCount:source.length
    };
  }

  function fleetText(item) {
    return vehicleLabel(item.row) || clean(item.row.plate || item.row.placa) || 'Frota N/D';
  }

  function vehicleTitle(item) {
    const row = item.row || {};
    const route = clean(row.route || row.routeName) || 'Rota não identificada';
    const plate = clean(row.plate || row.placa);
    const routes = item.routes.length > 1 ? ' • ' + item.routes.length + ' rotas vinculadas' : '';
    return route + (plate ? ' • ' + plate : '') + routes;
  }

  function vehicleTile(item, label, extraClass) {
    if (!item) {
      return '<div class="ym-slot ym-empty" aria-label="' + escapeHtml(label) + ' livre">' +
        '<span class="ym-slot-label">' + escapeHtml(label) + '</span><span class="ym-free">LIVRE</span></div>';
    }
    const row = item.row || {};
    const critical = row.critical || Number(row.priorityTier) === 1;
    const plate = clean(row.plate || row.placa);
    const route = clean(row.route || row.routeName);
    const title = vehicleTitle(item);
    const routeText = route.length > 26 ? route.slice(0, 24) + '…' : route;
    return '<div class="ym-slot ' + (extraClass || '') + (critical ? ' ym-critical' : '') +
      '" title="' + escapeHtml(title) + '">' +
      '<span class="ym-slot-label">' + escapeHtml(label) + '</span>' +
      '<strong class="ym-fleet">' + escapeHtml(fleetText(item)) + '</strong>' +
      '<span class="ym-route">' + escapeHtml(routeText || plate || 'Rota não identificada') + '</span>' +
      (item.routes.length > 1 ? '<span class="ym-multi">' + item.routes.length + ' rotas</span>' : '') +
      '</div>';
  }

  function queueTile(item, index, prefix) {
    const row = item.row || {};
    const details = clean(row.route || row.routeName) || clean(row.plate || row.placa) || 'Rota não identificada';
    return '<div class="ym-queue-item" title="' + escapeHtml(vehicleTitle(item)) + '">' +
      '<span class="ym-queue-index">' + prefix + String(index + 1).padStart(2, '0') + '</span>' +
      '<strong>' + escapeHtml(fleetText(item)) + '</strong>' +
      '<small>' + escapeHtml(details) + '</small></div>';
  }

  function installStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#'+MODAL_ID+'{position:fixed;inset:0;z-index:100000;display:none;overflow:auto;background:rgba(3,10,18,.94);color:#eaf2fb;font:13px/1.4 "Segoe UI",Arial,sans-serif;padding:18px;box-sizing:border-box}',
      '#'+MODAL_ID+'.is-open{display:block}',
      '#'+MODAL_ID+' *{box-sizing:border-box}',
      '#'+MODAL_ID+' .ym-shell{max-width:1600px;margin:0 auto}',
      '#'+MODAL_ID+' .ym-header{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:0 0 14px}',
      '#'+MODAL_ID+' .ym-title{margin:0;font-size:24px;font-weight:850;letter-spacing:-.025em;color:#fff}',
      '#'+MODAL_ID+' .ym-subtitle{margin:4px 0 0;color:#9eb4c9;font-size:11px}',
      '#'+MODAL_ID+' .ym-actions{display:flex;gap:8px;flex-wrap:wrap}',
      '#'+MODAL_ID+' .ym-btn{border:1px solid #34516b;border-radius:9px;padding:9px 13px;background:#10283e;color:#edf5fc;font-weight:750;font-size:11px;cursor:pointer}',
      '#'+MODAL_ID+' .ym-btn.primary{background:#f47a20;border-color:#f47a20;color:#fff}',
      '#'+MODAL_ID+' .ym-btn.close{background:#202f3e}',
      '#'+MODAL_ID+' .ym-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:0 0 12px}',
      '#'+MODAL_ID+' .ym-kpi{border:1px solid #29445c;border-radius:10px;background:#0b1d2f;padding:9px 11px;min-width:0}',
      '#'+MODAL_ID+' .ym-kpi span{display:block;color:#94abc0;font-size:9px;text-transform:uppercase;letter-spacing:.06em;font-weight:800}',
      '#'+MODAL_ID+' .ym-kpi strong{display:block;color:#fff;font-size:21px;line-height:1.2;margin-top:3px;font-variant-numeric:tabular-nums}',
      '#'+MODAL_ID+' .ym-kpi small{display:block;color:#819ab0;font-size:9px;margin-top:2px}',
      '#'+MODAL_ID+' .ym-map{border:1px solid #29445e;border-radius:14px;background:#0a1928;padding:12px;overflow:hidden}',
      '#'+MODAL_ID+' .ym-main-row{display:grid;grid-template-columns:130px minmax(0,1fr);gap:10px;align-items:stretch}',
      '#'+MODAL_ID+' .ym-gate{display:flex;flex-direction:column;gap:9px;justify-content:center;border:1px solid #40546a;border-radius:10px;background:#102338;padding:10px;text-align:center}',
      '#'+MODAL_ID+' .ym-building{font-weight:900;font-size:10px;letter-spacing:.07em;color:#d8e4f0;border-bottom:1px solid #3c5267;padding:3px 0 9px}',
      '#'+MODAL_ID+' .ym-gate-label{font-size:9px;font-weight:900;border-radius:7px;padding:8px 4px}',
      '#'+MODAL_ID+' .ym-entry{background:#143c32;color:#93e1c0;border:1px solid #28694f}',
      '#'+MODAL_ID+' .ym-exit{background:#47282a;color:#ffb0aa;border:1px solid #884247}',
      '#'+MODAL_ID+' .ym-sector{border:1px solid #3d5268;border-radius:11px;background:#0d2032;padding:10px;min-width:0}',
      '#'+MODAL_ID+' .ym-sector-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 8px}',
      '#'+MODAL_ID+' .ym-sector-title{margin:0;font-size:12px;font-weight:900;color:#f3f7fc;letter-spacing:.015em}',
      '#'+MODAL_ID+' .ym-sector-note{color:#91a9bf;font-size:9px}',
      '#'+MODAL_ID+' .ym-warehouse{border-radius:7px 7px 3px 3px;background:repeating-linear-gradient(135deg,#a17a30,#a17a30 8px,#b89143 8px,#b89143 16px);color:#172333;text-align:center;padding:7px;font-weight:950;font-size:10px;letter-spacing:.1em;margin:0 0 8px}',
      '#'+MODAL_ID+' .ym-row-wrap{margin:7px 0}',
      '#'+MODAL_ID+' .ym-row-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 5px;color:#9db4c8;font-size:9px;font-weight:900;text-transform:uppercase;letter-spacing:.06em}',
      '#'+MODAL_ID+' .ym-grid14{display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:4px;direction:rtl}',
      '#'+MODAL_ID+' .ym-grid14 .ym-slot{direction:ltr}',
      '#'+MODAL_ID+' .ym-slot{position:relative;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:3px;min-width:0;min-height:62px;padding:5px 3px;border:1px solid #4a637c;border-radius:6px;background:#142d43;text-align:center;overflow:hidden}',
      '#'+MODAL_ID+' .ym-slot-label{position:absolute;top:3px;right:4px;font-size:8px;color:#9fb5c9;font-weight:900}',
      '#'+MODAL_ID+' .ym-fleet{font-size:15px;color:#fff;font-weight:950;line-height:1.05;max-width:100%;overflow:hidden;text-overflow:ellipsis}',
      '#'+MODAL_ID+' .ym-route{font-size:7px;color:#a7bacb;line-height:1.1;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#'+MODAL_ID+' .ym-multi{font-size:7px;color:#ffc17c}',
      '#'+MODAL_ID+' .ym-empty{background:#101f2d;border:1px dashed #40576e}',
      '#'+MODAL_ID+' .ym-free{font-size:9px;font-weight:900;color:#647e94;letter-spacing:.04em}',
      '#'+MODAL_ID+' .ym-priority{border-color:#b26a23;background:#372817}',
      '#'+MODAL_ID+' .ym-priority .ym-fleet{color:#ffd29b}',
      '#'+MODAL_ID+' .ym-critical{border-color:#b64c4c;background:#3b2028}',
      '#'+MODAL_ID+' .ym-critical .ym-fleet{color:#ffb9b9}',
      '#'+MODAL_ID+' .ym-callout{margin-top:8px;border-radius:7px;background:#14283b;padding:7px 9px;color:#9fb4c7;font-size:9px}',
      '#'+MODAL_ID+' .ym-circulation{margin:10px 0;padding:12px;border:1px dashed #647b8f;border-radius:48% 44% 42% 36%/38% 44% 40% 46%;min-height:64px;display:flex;align-items:center;justify-content:center;text-align:center;background:rgba(40,69,91,.14);color:#a9c0d3;font-weight:900;font-size:11px;position:relative}',
      '#'+MODAL_ID+' .ym-circulation:before{content:"";position:absolute;left:7%;right:7%;top:50%;border-top:2px dashed #7e98ad;opacity:.6}',
      '#'+MODAL_ID+' .ym-circulation span{position:relative;background:#0a1928;padding:0 14px}',
      '#'+MODAL_ID+' .ym-lower{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(250px,.8fr);gap:10px;align-items:stretch}',
      '#'+MODAL_ID+' .ym-priority-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px}',
      '#'+MODAL_ID+' .ym-priority-grid .ym-slot{transform:skewX(-7deg);min-height:66px}',
      '#'+MODAL_ID+' .ym-priority-grid .ym-slot>*{transform:skewX(7deg)}',
      '#'+MODAL_ID+' .ym-van-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}',
      '#'+MODAL_ID+' .ym-van-list .ym-slot{min-height:64px;background:#12313c;border-color:#367083}',
      '#'+MODAL_ID+' .ym-van-list .ym-fleet{color:#a8e1ed}',
      '#'+MODAL_ID+' .ym-queue-section{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}',
      '#'+MODAL_ID+' .ym-queue-list{display:grid;gap:5px;max-height:170px;overflow:auto}',
      '#'+MODAL_ID+' .ym-queue-item{display:grid;grid-template-columns:44px 65px minmax(0,1fr);gap:7px;align-items:center;border:1px solid #344a5e;background:#102337;border-radius:7px;padding:6px 8px;min-width:0}',
      '#'+MODAL_ID+' .ym-queue-index{color:#f6b86b;font-size:9px;font-weight:900}',
      '#'+MODAL_ID+' .ym-queue-item strong{font-size:11px;color:#fff;white-space:nowrap}',
      '#'+MODAL_ID+' .ym-queue-item small{font-size:9px;color:#99aec1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#'+MODAL_ID+' .ym-warning{border:1px solid #8e713a;background:#332b1c;color:#f3d59b;border-radius:8px;padding:9px 11px;margin:10px 0;font-size:10px}',
      '#'+MODAL_ID+' .ym-empty-state{border:1px dashed #52697d;border-radius:9px;padding:12px;color:#9eb3c7;text-align:center;font-size:10px}',
      '#'+MODAL_ID+' .ym-footer{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#8199ae;font-size:9px;margin-top:10px}',
      '#'+MODAL_ID+' .ym-launch{margin-left:7px;border:1px solid #d36f22!important;background:#4a2a16!important;color:#ffd2a8!important}',
      '@media(max-width:1050px){#'+MODAL_ID+' .ym-grid14{grid-template-columns:repeat(7,minmax(0,1fr))}#'+MODAL_ID+' .ym-summary{grid-template-columns:repeat(3,minmax(0,1fr))}}',
      '@media(max-width:760px){#'+MODAL_ID+'{padding:9px}#'+MODAL_ID+' .ym-main-row{grid-template-columns:1fr}#'+MODAL_ID+' .ym-gate{display:grid;grid-template-columns:1fr 1fr 1fr;align-items:center}#'+MODAL_ID+' .ym-building{border:0;padding:0}#'+MODAL_ID+' .ym-lower{grid-template-columns:1fr}#'+MODAL_ID+' .ym-queue-section{grid-template-columns:1fr}#'+MODAL_ID+' .ym-grid14{grid-template-columns:repeat(7,minmax(0,1fr))}#'+MODAL_ID+' .ym-priority-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}',
      '@media(max-width:420px){#'+MODAL_ID+' .ym-summary{grid-template-columns:repeat(2,minmax(0,1fr))}#'+MODAL_ID+' .ym-grid14{grid-template-columns:repeat(4,minmax(0,1fr))}#'+MODAL_ID+' .ym-van-list{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media print{body>*:not(#'+MODAL_ID+'){display:none!important}#'+MODAL_ID+'{position:static;display:block!important;background:#fff;color:#111;padding:0;overflow:visible}#'+MODAL_ID+' .ym-shell{max-width:none}#'+MODAL_ID+' .ym-header .ym-actions{display:none}#'+MODAL_ID+' .ym-map,#'+MODAL_ID+' .ym-sector,#'+MODAL_ID+' .ym-kpi{break-inside:avoid}#'+MODAL_ID+' .ym-fleet{color:#111}#'+MODAL_ID+' .ym-route,#'+MODAL_ID+' .ym-sector-note,#'+MODAL_ID+' .ym-slot-label{color:#333}#'+MODAL_ID+' .ym-circulation span{background:#fff}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureModal() {
    let modal = document.getElementById(MODAL_ID);
    if (modal) return modal;
    modal = document.createElement('section');
    modal.id = MODAL_ID;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Pátio e posições dos veículos');
    modal.innerHTML =
      '<div class="ym-shell">' +
        '<header class="ym-header">' +
          '<div><h2 class="ym-title">PÁTIO / POSIÇÕES</h2><p class="ym-subtitle" id="ymOperationDate">Distribuição automática a partir da Matriz de Priorização.</p></div>' +
          '<div class="ym-actions"><button type="button" class="ym-btn" id="ymRefresh">Atualizar distribuição</button><button type="button" class="ym-btn" id="ymPrint">Imprimir croqui</button><button type="button" class="ym-btn close" id="ymClose">Fechar ×</button></div>' +
        '</header>' +
        '<div class="ym-summary" id="ymSummary"></div>' +
        '<div class="ym-map" id="ymMap"></div>' +
        '<div class="ym-footer"><span>Fonte: ordem vigente do motor de Priorização / PCD. Uma frota ocupa apenas uma posição, mesmo quando possui mais de uma rota.</span><span>Posições lógicas; croqui não está em escala.</span></div>' +
      '</div>';
    document.body.appendChild(modal);
    modal.querySelector('#ymClose').addEventListener('click', close);
    modal.querySelector('#ymRefresh').addEventListener('click', render);
    modal.querySelector('#ymPrint').addEventListener('click', function () { window.print(); });
    modal.addEventListener('click', function (event) {
      if (event.target === modal) close();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && modal.classList.contains('is-open')) close();
    });
    return modal;
  }

  function emptyQueue(message) {
    return '<div class="ym-empty-state">' + escapeHtml(message) + '</div>';
  }

  function render() {
    const modal = ensureModal();
    const data = getVehicles();
    const trucksPriority = data.trucks.slice(0, TRUCK_PRIORITY_CAPACITY);
    const mainTrucks = data.trucks.slice(TRUCK_PRIORITY_CAPACITY, TOTAL_TRUCK_CAPACITY);
    const front = mainTrucks.slice(0, MAIN_COLUMNS);
    const back = mainTrucks.slice(MAIN_COLUMNS, MAIN_CAPACITY);
    const overflow = data.trucks.slice(TOTAL_TRUCK_CAPACITY);
    const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    const operationDate = clean(context.operationDate) || localDateISO();
    const dateLabel = displayDate(operationDate);
    const summary = modal.querySelector('#ymSummary');
    const map = modal.querySelector('#ymMap');
    const date = modal.querySelector('#ymOperationDate');

    date.textContent = 'Operação ' + dateLabel + ' • ' + data.sourceCount + ' registros de rota recebidos da priorização.';
    summary.innerHTML =
      '<div class="ym-kpi"><span>Caminhões identificados</span><strong>' + data.trucks.length + '</strong><small>Veículos únicos por frota/placa</small></div>' +
      '<div class="ym-kpi"><span>11 posições prioritárias</span><strong>' + trucksPriority.length + '/11</strong><small>Primeira alocação</small></div>' +
      '<div class="ym-kpi"><span>Setor principal</span><strong>' + Math.min(mainTrucks.length, MAIN_CAPACITY) + '/28</strong><small>14 na frente + 14 atrás</small></div>' +
      '<div class="ym-kpi"><span>Vans</span><strong>' + data.vans.length + '</strong><small>Setor dedicado</small></div>' +
      '<div class="ym-kpi"><span>Sem posição mapeada</span><strong>' + (overflow.length + data.unidentified.length) + '</strong><small>Excedentes ou sem frota</small></div>';

    const prioritySlots = Array.from({length:TRUCK_PRIORITY_CAPACITY}, (_, index) =>
      vehicleTile(trucksPriority[index], 'P' + String(index + 1).padStart(2, '0'), 'ym-priority')
    ).join('');
    const frontSlots = Array.from({length:MAIN_COLUMNS}, (_, index) =>
      vehicleTile(front[index], 'F' + String(index + 1).padStart(2, '0'), '')
    ).join('');
    const backSlots = Array.from({length:MAIN_COLUMNS}, (_, index) =>
      vehicleTile(back[index], 'T' + String(index + 1).padStart(2, '0'), '')
    ).join('');
    const vanSlots = data.vans.length
      ? data.vans.map((item, index) => vehicleTile(item, 'V' + String(index + 1).padStart(2, '0'), '')).join('')
      : emptyQueue('Nenhuma van identificada na priorização atual. O setor permanece reservado.');
    const directQueue = data.directs.length
      ? data.directs.map((item, index) => queueTile(item, index, 'D')).join('')
      : emptyQueue('Nenhuma direta nesta operação.');
    const retiraQueue = data.retiras.length
      ? data.retiras.map((item, index) => queueTile(item, index, 'R')).join('')
      : emptyQueue('Nenhuma retira nesta operação.');
    const overflowQueue = overflow.length
      ? overflow.map((item, index) => queueTile(item, index, 'E')).join('')
      : '';
    const unidentifiedQueue = data.unidentified.length
      ? data.unidentified.map((row, index) => queueTile({
          row:row, routes:[clean(row.route || row.routeName)].filter(Boolean)
        }, index, 'N')).join('')
      : '';

    const warnings = [];
    if (!data.sourceCount) warnings.push('Nenhuma matriz PCD/priorização está carregada. O desenho aparece vazio até o processamento dos arquivos da operação.');
    if (overflow.length) warnings.push(overflow.length + ' caminhão(ões) excedem a capacidade mapeada de 39 posições (11 prioritárias + 28 principais).');
    if (data.unidentified.length) warnings.push(data.unidentified.length + ' rota(s) sem frota/placa identificável não foram colocadas em uma vaga.');
    const warningHtml = warnings.length
      ? '<div class="ym-warning">' + warnings.map(escapeHtml).join('<br>') + '</div>' : '';

    map.innerHTML =
      '<div class="ym-main-row">' +
        '<aside class="ym-gate"><div class="ym-building">PRÉDIO / ACESSO</div><div class="ym-gate-label ym-entry">← ENTRADA</div><div class="ym-gate-label ym-exit">← SAÍDA</div><span class="ym-sector-note">Lado esquerdo do pátio</span></aside>' +
        '<section class="ym-sector">' +
          '<div class="ym-warehouse">GALPÃO / COBERTURA</div>' +
          '<div class="ym-sector-head"><h3 class="ym-sector-title">CAMINHÕES • SETOR PRINCIPAL • 28 VAGAS</h3><span class="ym-sector-note">14 posições × 2 caminhões • direita → esquerda</span></div>' +
          '<div class="ym-row-wrap"><div class="ym-row-heading"><span>Fila de trás</span><span>01 à direita • 14 à esquerda</span></div><div class="ym-grid14">' + backSlots + '</div></div>' +
          '<div class="ym-row-wrap"><div class="ym-row-heading"><span>Fila da frente</span><span>01 à direita • 14 à esquerda</span></div><div class="ym-grid14">' + frontSlots + '</div></div>' +
          '<div class="ym-callout">A fila da frente e a fila de trás são tratadas como posições independentes, conforme a confirmação operacional. A primeira fila recebe os próximos caminhões após o setor prioritário.</div>' +
        '</section>' +
      '</div>' +
      '<div class="ym-circulation"><span>ÁREA CENTRAL DE CIRCULAÇÃO E MANOBRA • ACESSO AO SETOR DE CAMINHÕES</span></div>' +
      '<div class="ym-lower">' +
        '<section class="ym-sector">' +
          '<div class="ym-sector-head"><h3 class="ym-sector-title">CAMINHÕES • 11 POSIÇÕES PRIORITÁRIAS</h3><span class="ym-sector-note">Ocupadas primeiro pelos maiores prioritários</span></div>' +
          '<div class="ym-priority-grid">' + prioritySlots + '</div>' +
          '<div class="ym-callout">P01 recebe o caminhão de maior prioridade; a sequência segue até P11. Depois, a distribuição continua na fila da frente do setor de 28 vagas.</div>' +
        '</section>' +
        '<section class="ym-sector">' +
          '<div class="ym-sector-head"><h3 class="ym-sector-title">SETOR DE VANS</h3><span class="ym-sector-note">Área dedicada • posições lógicas</span></div>' +
          '<div class="ym-van-list">' + vanSlots + '</div>' +
          '<div class="ym-callout">As vans não ocupam as vagas de caminhões. A numeração V01, V02… identifica a ordem na lista; a quantidade física de vagas ainda não foi cadastrada.</div>' +
        '</section>' +
      '</div>' +
      '<div class="ym-queue-section">' +
        '<section class="ym-sector"><div class="ym-sector-head"><h3 class="ym-sector-title">DIRETAS • FILA SEPARADA</h3><span class="ym-sector-note">' + data.directs.length + ' veículo(s)</span></div><div class="ym-queue-list">' + directQueue + '</div></section>' +
        '<section class="ym-sector"><div class="ym-sector-head"><h3 class="ym-sector-title">RETIRAS • FILA SEPARADA</h3><span class="ym-sector-note">' + data.retiras.length + ' veículo(s)</span></div><div class="ym-queue-list">' + retiraQueue + '</div></section>' +
      '</div>' +
      '<div class="ym-callout" style="margin-top:10px">Diretas e retiras aparecem em filas de apoio para não serem perdidas na priorização. Como ainda não foi mapeado um setor físico próprio para elas, o módulo não inventa vagas nem as mistura com caminhões ou vans.</div>' +
      (overflowQueue || unidentifiedQueue ? '<section class="ym-sector" style="margin-top:10px"><div class="ym-sector-head"><h3 class="ym-sector-title">PENDÊNCIAS DE POSICIONAMENTO</h3><span class="ym-sector-note">Não alocados automaticamente</span></div><div class="ym-queue-list">' + overflowQueue + unidentifiedQueue + '</div></section>' : '') +
      warningHtml;

    modal.dataset.operationDate = operationDate;
    modal.dataset.truckCount = String(data.trucks.length);
    return data;
  }

  function open() {
    const modal = ensureModal();
    render();
    modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function close() {
    const modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function ensureButton() {
    if (document.getElementById(BUTTON_ID)) return true;
    const actions = document.getElementById('priorityActions');
    const heading = document.querySelector('#priority .sectiontitle');
    const host = actions || heading;
    if (!host) return false;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = BUTTON_ID;
    button.className = 'ym-btn ym-launch';
    button.textContent = 'Pátio / Posições';
    button.addEventListener('click', open);
    if (actions) actions.appendChild(button);
    else host.appendChild(button);
    return true;
  }

  function hookPriorityRefresh() {
    const original = window.renderPriority;
    if (typeof original !== 'function' || original.__yardPositionsHook) return;
    const wrapped = function () {
      const result = original.apply(this, arguments);
      const modal = document.getElementById(MODAL_ID);
      if (modal && modal.classList.contains('is-open')) render();
      return result;
    };
    wrapped.__yardPositionsHook = true;
    window.renderPriority = wrapped;
  }

  function bindYardNavigation() {
    if (window.__DWS_YARD_NAV_BOUND__) return;
    window.__DWS_YARD_NAV_BOUND__ = true;

    // O menu lateral ainda possui uma tela legada estática. Intercepta o clique
    // no item exato e abre o croqui dinâmico, sem executar a navegação antiga.
    window.addEventListener('click', function (event) {
      let node = event.target;
      if (node && node.nodeType !== 1) node = node.parentElement;

      for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
        const label = clean(node.innerText || node.textContent)
          .replace(/\s+/g, ' ')
          .trim()
          .toLocaleLowerCase('pt-BR');

        if (label !== 'pátio / posições') continue;
        if (node.closest && (node.closest('#' + MODAL_ID) || node.closest('#' + BUTTON_ID))) return;

        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
        open();
        return;
      }
    }, true);
  }

  function bindLegacyViewRedirect() {
    let wasLegacyViewVisible = false;

    function isVisibleElement(element) {
      if (!element || !element.getClientRects || !element.getClientRects().length) return false;
      let current = element;
      while (current && current !== document.documentElement) {
        const style = window.getComputedStyle(current);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        current = current.parentElement;
      }
      return true;
    }

    function syncLegacyView() {
      const candidates = document.querySelectorAll('h1,h2,h3,h4,div,span,p,strong');
      let visible = false;
      for (const element of candidates) {
        const label = clean(element.textContent).replace(/\\s+/g, ' ').toLocaleLowerCase('pt-BR');
        if (label !== 'posição de carros' && label !== 'posicao de carros') continue;
        if (isVisibleElement(element)) {
          visible = true;
          break;
        }
      }

      if (visible && !wasLegacyViewVisible) {
        open();
      }
      wasLegacyViewVisible = visible;
    }

    syncLegacyView();
    const observer = new MutationObserver(syncLegacyView);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true
    });
  }

  function boot() {
    installStyles();
    ensureModal();
    ensureButton();
    bindYardNavigation();
    bindLegacyViewRedirect();
    hookPriorityRefresh();
    const observer = new MutationObserver(function () {
      ensureButton();
      hookPriorityRefresh();
    });
    observer.observe(document.documentElement, {childList:true, subtree:true});
    window.__DWS_YARD_POSITIONS__ = {
      open:open,
      close:close,
      render:render,
      getCapacity:function () { return {priority:TRUCK_PRIORITY_CAPACITY, main:MAIN_CAPACITY, total:TOTAL_TRUCK_CAPACITY}; }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, {once:true});
  } else {
    boot();
  }
})();