/* PÁTIO / POSIÇÕES • Painel Roteirizador
 * 11 vagas prioritárias na primeira faixa junto ao acesso.
 * Galpão: 14 posições frontais; baias 01–12 também aceitam fundo (26 posições).
 * Baias 13–14: uma posição frontal cada. Vans: 6 posições.
 */
(function () {
  'use strict';
  if (window.__DWS_YARD_POSITIONS_V3__) return;
  window.__DWS_YARD_POSITIONS_V3__ = true;

  const ROOT_ID = 'dwsYardRealBoard';
  const STYLE_ID = 'dwsYardRealStyles';
  const PRIORITY_CAPACITY = 11;
  const DOUBLE_BAYS = 14;
  const DOUBLE_CAPACITY_BAYS = 12;
  const MAIN_CAPACITY = DOUBLE_BAYS + DOUBLE_CAPACITY_BAYS;
  const TOTAL_TRUCK_CAPACITY = PRIORITY_CAPACITY + MAIN_CAPACITY;
  const VANS_CAPACITY = 6;

  const clean = value => String(value == null ? '' : value).trim();
  const norm = value => clean(value).normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const esc = value => clean(value).replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[ch]));

  function saoPauloDate() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return values.year + '-' + values.month + '-' + values.day;
  }

  function dateLabel(value) {
    const match = clean(value).match(/^(20\d{2})-(\d{2})-(\d{2})$/);
    return match ? match[3] + '/' + match[2] + '/' + match[1] : 'Data não identificada';
  }

  function groupOf(row) {
    const explicit = Number(row && row.priorityGroup);
    if (Number.isFinite(explicit) && explicit >= 0 && explicit <= 3) return explicit;
    if (row && row.isRetira) return 3;
    if (row && row.isDirect) return 2;
    if (row && row.isVan) return 1;
    const type = clean(row && (row.vehicleType || row.vehicle_type));
    if (/van|furg[aã]o/i.test(type)) return 1;
    const description = norm(row && (row.priorityClass || row.class || row.category));
    if (description.includes('retira')) return 3;
    if (description.includes('direta')) return 2;
    if (description.includes('van')) return 1;
    return 0;
  }

  function fleetNumber(row) {
    const raw = clean(row && (
      row.vehicle || row.fleet || row.fleetNumber || row.vehicleNumber ||
      row.frota || row.numeroFrota
    ));
    return raw.replace(/\D/g, '');
  }

  function vehicleKey(row) {
    const fleet = fleetNumber(row);
    if (fleet) return 'FROTA:' + fleet;
    const plate = clean(row && (row.plate || row.placa)).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return plate ? 'PLACA:' + plate : '';
  }

  function matinalRank(row) {
    const value = Number(row && (row.matinal || row.routeMatinal || 0));
    return value >= 1 && value <= 3 ? value : 4;
  }

  function comparePriority(a, b) {
    const groupDiff = groupOf(a.row) - groupOf(b.row);
    if (groupDiff) return groupDiff;

    // A 1ª matinal precisa ficar nas posições mais próximas da saída.
    // Dentro do mesmo matinal, prevalece a ordem oficial da priorização.
    const matinalDiff = matinalRank(a.row) - matinalRank(b.row);
    if (matinalDiff) return matinalDiff;

    const tierA = Number(a.row.priorityTier ?? a.row.priority_tier ?? 9);
    const tierB = Number(b.row.priorityTier ?? b.row.priority_tier ?? 9);
    if (tierA !== tierB) return tierA - tierB;
    const pA = Number(a.row.priority ?? 0);
    const pB = Number(b.row.priority ?? 0);
    if (pA !== pB) return pB - pA;
    const scoreA = Number(a.row.score ?? 0);
    const scoreB = Number(b.row.score ?? 0);
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.index - b.index;
  }

  function vehicleData() {
    const source = Array.isArray(window.__DWS_PRIORITY_ITEMS__) ? window.__DWS_PRIORITY_ITEMS__ : [];
    const ordered = source.map((row, index) => ({row:row || {}, index:index})).sort(comparePriority);
    const unique = new Map();
    const unidentified = [];

    ordered.forEach(entry => {
      const row = entry.row;
      const key = vehicleKey(row);
      if (!key) {
        unidentified.push(row);
        return;
      }
      const current = unique.get(key);
      if (!current) {
        unique.set(key, {
          row:row,
          key:key,
          group:groupOf(row),
          routes:[clean(row.route || row.routeName)].filter(Boolean),
          routeRows:1
        });
        return;
      }
      current.routeRows += 1;
      const route = clean(row.route || row.routeName);
      if (route && !current.routes.includes(route)) current.routes.push(route);
    });

    const all = Array.from(unique.values());
    return {
      trucks:all.filter(item => item.group === 0),
      vans:all.filter(item => item.group === 1),
      directs:all.filter(item => item.group === 2),
      retiras:all.filter(item => item.group === 3),
      unidentified:unidentified,
      sourceCount:source.length
    };
  }


  function allocateYard(data) {
    const firstMatinalTrucks = data.trucks.filter(item => matinalRank(item.row) === 1);
    const otherTrucks = data.trucks.filter(item => matinalRank(item.row) !== 1);

    // As 11 posições prioritárias + 14 frentes do galpão são as 25 posições
    // de saída mais próximas. Nenhuma 1ª matinal é enviada ao fundo.
    const firstMatinalFront = firstMatinalTrucks.slice(0, PRIORITY_CAPACITY + DOUBLE_BAYS);
    const priorityMatinalOverflow = firstMatinalTrucks.slice(PRIORITY_CAPACITY + DOUBLE_BAYS);
    const orderedFrontQueue = firstMatinalFront.concat(otherTrucks);

    const priority = orderedFrontQueue.slice(0, PRIORITY_CAPACITY);
    const nonPriorityTrucks = orderedFrontQueue.slice(PRIORITY_CAPACITY);
    const front = nonPriorityTrucks.slice(0, DOUBLE_BAYS);
    const rearTrucks = nonPriorityTrucks.slice(DOUBLE_BAYS, DOUBLE_BAYS + DOUBLE_CAPACITY_BAYS);
    const rearDirects = data.directs.slice(0, Math.max(0, DOUBLE_CAPACITY_BAYS - rearTrucks.length));
    const rear = Array.from({length:DOUBLE_CAPACITY_BAYS}, (_, index) => {
      if (index < rearTrucks.length) return {item:rearTrucks[index], kind:'main', source:'truck'};
      const direct = rearDirects[index - rearTrucks.length];
      return direct ? {item:direct, kind:'direct', source:'direct'} : null;
    });
    return {
      priority,
      front,
      rear,
      rearTrucks,
      rearDirects,
      priorityMatinalOverflow,
      overflowTrucks: nonPriorityTrucks.slice(DOUBLE_BAYS + DOUBLE_CAPACITY_BAYS),
      overflowDirects: data.directs.slice(rearDirects.length),
      overflowVans: data.vans.slice(VANS_CAPACITY),
      vans: data.vans.slice(0, VANS_CAPACITY)
    };
  }


  function matinalLabel(row) {
    const value = Number(row && (row.matinal || row.routeMatinal || 0));
    if (value === 1) return '1º MATINAL';
    if (value === 2) return '2º MATINAL';
    if (value === 3) return 'DEMAIS';
    return '';
  }

  function vehicleName(item) {
    return fleetNumber(item.row) || clean(item.row.plate || item.row.placa) || 'Frota N/D';
  }

  function routeName(item) {
    const row = item.row || {};
    return clean(row.route || row.routeName) || 'Rota não identificada';
  }

  function vehicleCard(item, label, kind, compact) {
    if (!item) {
      return '<article class="dwy-slot dwy-empty ' + (compact ? 'dwy-compact' : '') + '">' +
        '<strong class="dwy-empty-text">LIVRE</strong></article>';
    }
    const route = routeName(item);
    const classes = ['dwy-slot','dwy-occupied','dwy-' + kind,compact ? 'dwy-compact' : ''].join(' ');
    return '<article class="' + classes + '" title="' + esc(vehicleName(item) + ' • ' + route) + '">' +
      (label ? '<span class="dwy-slot-code">' + esc(label) + '</span>' : '') +
      '<strong class="dwy-fleet">' + esc(vehicleName(item)) + '</strong>' +
      '<span class="dwy-route">' + esc(route) + '</span></article>';
  }

  function supportCard(item, index, prefix) {
    return '<article class="dwy-support-card">' +
      '<span class="dwy-support-index">' + prefix + String(index + 1).padStart(2, '0') + '</span>' +
      '<strong>' + esc(vehicleName(item)) + '</strong>' +
      '<span>' + esc(routeName(item)) + '</span>' +
      '</article>';
  }


  function installStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.dwy-board{width:100%;max-width:1600px;margin:0 auto;padding:4px 0 28px;color:#142638;box-sizing:border-box;font-family:Segoe UI,Arial,sans-serif}',
      '.dwy-board *{box-sizing:border-box}',
      '.dwy-header{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin:0 0 10px}',
      '.dwy-header-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.dwy-date{border:1px solid #29445e;border-radius:22px;padding:8px 12px;color:#c6d3df;background:#0c2032;font-size:10px;font-weight:750}',
      '.dwy-button{border:1px solid #38536d;border-radius:9px;padding:9px 13px;background:#102a42;color:#eef5fb;font-size:10px;font-weight:800;cursor:pointer}',
      '.dwy-button:hover{background:#183a57}',
      '.dwy-map-frame{border:1px solid #cbd6e1;border-radius:16px;background:#eaf0f6;padding:12px;box-shadow:0 10px 28px rgba(0,0,0,.12)}',
      '.dwy-map-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:0 2px 10px;color:#25384b;font-size:10px;font-weight:900;letter-spacing:.055em}',
      '.dwy-map-top span:last-child{font-weight:700;color:#6c7f92;letter-spacing:0}',
      '.dwy-plan{display:grid;grid-template-columns:minmax(0,3.4fr) minmax(205px,.88fr);grid-template-areas:"main vans" "aisle vans" "priority vans" "gates gates";gap:10px;align-items:stretch}',
      '.dwy-zone{border:1px solid #bcc9d6;border-radius:11px;background:#f9fbfd;padding:10px;min-width:0}',
      '.dwy-zone-heading{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap;margin:0 0 8px}',
      '.dwy-zone-title{margin:0;color:#183047;font-size:12px;font-weight:950;letter-spacing:.015em}',
      '.dwy-zone-sub{color:#6f8295;font-size:9px;font-weight:700}',
      '.dwy-roof{grid-area:main;border-top:8px solid #e0b64d;background:linear-gradient(180deg,#fffdf6 0%,#f9fbfd 55%)}',
      '.dwy-roof-tag{display:inline-flex;align-items:center;gap:6px;color:#77531a;background:#fff3ce;border:1px solid #e5c777;border-radius:6px;padding:5px 8px;font-size:9px;font-weight:900}',
      '.dwy-bays{display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:4px;direction:rtl}',
      '.dwy-bay{direction:ltr;min-width:0;border:1px solid #c9d4df;border-radius:6px;background:#e3eaf1;padding:3px;display:flex;flex-direction:column;gap:3px}',
      '.dwy-bay-label{text-align:center;font-size:8px;font-weight:950;color:#52677c;padding:2px 0}',
      '.dwy-bay-places{display:grid;grid-template-rows:1fr 1fr;gap:3px;min-height:155px}',
      '.dwy-bay-places.single{grid-template-rows:1fr;min-height:155px}',
      '.dwy-bay-places.single .dwy-slot{min-height:155px}',
      '.dwy-slot{position:relative;min-width:0;min-height:76px;border:1px dashed #a6b4c2;border-radius:5px;background:#fff;padding:6px 4px 5px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;text-align:center;overflow:hidden}',
      '.dwy-slot-head{display:flex;justify-content:space-between;align-items:center;gap:2px;width:100%;min-width:0}',
      '.dwy-slot-code{font-size:8px;color:#526a80;font-weight:950;white-space:nowrap}',
      '.dwy-slot-state{font-size:6px;color:#92a0ae;font-weight:900;letter-spacing:.025em}',
      '.dwy-empty-text{font-size:8px;color:#97a5b2;font-weight:750}',
      '.dwy-fleet{font-size:15px;line-height:1;color:#fff;font-weight:950;font-variant-numeric:tabular-nums;max-width:100%;overflow:hidden;text-overflow:ellipsis}',
      '.dwy-route{font-size:9px;color:#ecf3f9;line-height:1.2;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
      '.dwy-extra{display:none}',
      '.dwy-occupied{border-style:solid;border-color:#426985;background:#244963}',
      '.dwy-occupied .dwy-slot-code{color:#d9e6f1}',
      '.dwy-occupied .dwy-slot-state{color:#bad0e1}',
      '.dwy-main.dwy-critical,.dwy-priority.dwy-critical{border-color:#ba8232;background:#62461d}',
      '.dwy-direct{border-color:#62869a;background:#36596d}',
      '.dwy-van{border-color:#438194;background:#1d5664}',
      '.dwy-matinal,.dwy-critical-tag{display:none!important}',
      '.dwy-aisle{grid-area:aisle;min-height:95px;border:2px dashed #8fa2b5;border-radius:12px;background:repeating-linear-gradient(135deg,#e5ebf1,#e5ebf1 12px,#edf2f6 12px,#edf2f6 24px);display:flex;align-items:center;justify-content:center;gap:18px;padding:10px;text-align:center;color:#526a80}',
      '.dwy-aisle-arrows{font-size:24px;letter-spacing:7px;color:#869cad;white-space:nowrap}',
      '.dwy-aisle-label strong{display:block;font-size:13px;color:#304a61;font-weight:950;letter-spacing:.04em}',
      '.dwy-aisle-label small{display:block;font-size:9px;color:#71869a;margin-top:3px}',
      '.dwy-priority-zone{grid-area:priority;border-left:7px solid #e0b64d;background:#fffdf8}',
      '.dwy-priority-slots{display:grid;grid-template-columns:repeat(11,minmax(0,1fr));gap:4px}',
      '.dwy-priority-slots .dwy-slot{min-height:92px;background:#fbf4e7;border-color:#cda55e}',
      '.dwy-priority-slots .dwy-occupied{background:#5b411c;border-color:#cda55e}',
      '.dwy-priority-slots .dwy-empty{background:#fffdf9}',
      '.dwy-priority-slots .dwy-fleet{color:#fff}',
      '.dwy-building-tag{display:inline-flex;align-items:center;gap:6px;background:#fff0cb;color:#785414;border:1px solid #dfbd73;border-radius:6px;padding:5px 8px;font-size:8px;font-weight:900;margin:0 0 7px}',
      '.dwy-vans{grid-area:vans;border:2px dashed #55a8b9;background:#edf8fa;display:flex;flex-direction:column;min-height:100%;}',
      '.dwy-van-title{color:#1a5868}',
      '.dwy-vans-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,minmax(96px,auto));grid-auto-flow:column;gap:6px;align-content:start}',
      '.dwy-vans-grid .dwy-slot{min-height:96px}',
      '.dwy-gates{grid-area:gates;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;background:#dfe7ee;color:#53687c}',
      '.dwy-gate{display:inline-flex;align-items:center;gap:7px;border-radius:7px;padding:7px 15px;color:#fff;font-size:10px;font-weight:950;letter-spacing:.04em}',
      '.dwy-entry{background:#1c7651}.dwy-exit{background:#a33d3d}',
      '.dwy-gates-note{font-size:8px;font-weight:800}',
      '.dwy-support{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}',
      '.dwy-support-zone{border:1px solid #c6d2de;border-radius:10px;padding:10px;background:#f8fafc;min-width:0}',
      '.dwy-support-list{display:grid;gap:5px;max-height:180px;overflow:auto}',
      '.dwy-support-card{display:grid;grid-template-columns:46px 65px minmax(0,1fr);gap:7px;align-items:center;border:1px solid #ccd7e1;border-radius:7px;background:#fff;padding:7px 8px;min-width:0}',
      '.dwy-support-index{font-size:8px;font-weight:950;color:#94601e}',
      '.dwy-support-card strong{font-size:10px;color:#1b354b;white-space:nowrap}',
      '.dwy-support-card span:last-child{font-size:8px;color:#6e8295;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dwy-no-items{padding:13px;border:1px dashed #c0ccd7;border-radius:7px;color:#8c9aa8;font-size:9px;text-align:center;background:#fff}',
      '.dwy-warning{border:1px solid #dfbd73;border-radius:8px;background:#fff6df;color:#77551d;padding:9px 11px;font-size:9px;line-height:1.5;margin:10px 0 0}',
      '.dwy-legend{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin:10px 2px 0;color:#607589;font-size:8px;font-weight:800}',
      '.dwy-legend-item{display:inline-flex;align-items:center;gap:5px}',
      '.dwy-swatch{display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid #9eacb9;background:#fff}',
      '.dwy-swatch.occupied{background:#244963;border-color:#426985}.dwy-swatch.priority{background:#62461d;border-color:#ba8232}.dwy-swatch.van{background:#1d5664;border-color:#438194}',
      '.dwy-footer{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:9px 2px 0;color:#8a9caf;font-size:8px}',
      '.dwy-empty-data{display:block;margin:10px 0 0;border:1px solid #d8bf7f;border-radius:8px;background:#fff7e2;color:#785c22;padding:10px 12px;font-size:9px;line-height:1.5}',
      '@media(max-width:1200px){.dwy-bays{grid-template-columns:repeat(7,minmax(0,1fr))}.dwy-plan{grid-template-columns:minmax(0,2.6fr) minmax(180px,.9fr)}.dwy-priority-slots{grid-template-columns:repeat(6,minmax(0,1fr))}}',
      '@media(max-width:820px){.dwy-plan{grid-template-columns:1fr;grid-template-areas:"main" "aisle" "priority" "vans" "gates"}.dwy-vans{min-height:170px}.dwy-bay-places{min-height:155px}}',
      '@media(max-width:520px){.dwy-board{padding:0 0 18px}.dwy-map-frame{padding:7px}.dwy-bays{grid-template-columns:repeat(4,minmax(0,1fr))}.dwy-priority-slots{grid-template-columns:repeat(4,minmax(0,1fr))}.dwy-support{grid-template-columns:1fr}.dwy-aisle{gap:6px;min-height:75px}.dwy-aisle-arrows{font-size:16px;letter-spacing:2px}.dwy-slot{min-height:75px}.dwy-bay-places.single,.dwy-bay-places.single .dwy-slot{min-height:155px}.dwy-vans-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,minmax(86px,auto));grid-auto-flow:column}.dwy-vans-grid .dwy-slot{min-height:86px}.dwy-support-card{grid-template-columns:40px 55px minmax(0,1fr)}}',
      '@page{size:A3 landscape;margin:8mm}',
      '@media print{body *{visibility:hidden!important}.dwy-board,.dwy-board *{visibility:visible!important}.dwy-board{position:absolute;left:0;top:0;width:100%;max-width:none;padding:0;color:#111}.dwy-header-right .dwy-button{display:none!important}.dwy-date{color:#222;background:#fff;border-color:#aaa}.dwy-map-frame{box-shadow:none;border:1px solid #bbb;break-inside:avoid}.dwy-plan{grid-template-columns:minmax(0,3.4fr) minmax(180px,.88fr);grid-template-areas:"main vans" "aisle vans" "priority vans" "gates gates"}.dwy-bays{grid-template-columns:repeat(14,minmax(0,1fr))}.dwy-bay-places{min-height:155px}.dwy-bay-places.single,.dwy-bay-places.single .dwy-slot{min-height:155px}.dwy-priority-slots{grid-template-columns:repeat(11,minmax(0,1fr))}.dwy-vans-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,minmax(82px,auto));grid-auto-flow:column}.dwy-slot{min-height:68px}.dwy-support{break-inside:avoid}.dwy-support-list{max-height:none;overflow:visible}.dwy-empty-data,.dwy-warning{break-inside:avoid}.dwy-zone-sub,.dwy-route,.dwy-footer{color:#333!important}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function boardMarkup() {
    return '<main id="' + ROOT_ID + '" class="dwy-board">' +
      '<header class="dwy-header">' +
        '<span class="dwy-date" id="dwyOperationDate">Operação: aguardando PCD</span>' +
        '<div class="dwy-header-right">' +
          '<button class="dwy-button" type="button" id="dwyRefresh">Atualizar</button>' +
          '<button class="dwy-button" type="button" id="dwyPrint">Exportar PDF</button>' +
          '<button class="dwy-button" type="button" id="dwyExcel">Exportar Excel</button>' +
        '</div>' +
      '</header>' +
      '<section class="dwy-map-frame">' +
        '<div class="dwy-map-top"><span>CROQUI DO PÁTIO • VISTA SUPERIOR</span><span>37 posições para caminhões • 6 posições para vans</span></div>' +
        '<div class="dwy-plan">' +
          '<section class="dwy-zone dwy-roof">' +
            '<div class="dwy-zone-heading"><div><span class="dwy-roof-tag">GALPÃO AMARELO • SETOR COBERTO</span><h2 class="dwy-zone-title" style="margin-top:6px">26 POSIÇÕES DE CAMINHÕES</h2></div>' +
            '<span class="dwy-zone-sub">Baias 01–12: frente + fundo • 13–14: somente frente</span></div>' +
            '<div class="dwy-bays" id="dwyBays"></div>' +
          '</section>' +
          '<aside class="dwy-zone dwy-vans">' +
            '<div class="dwy-zone-heading"><div><h2 class="dwy-zone-title dwy-van-title">VANS • 6 POSIÇÕES</h2><span class="dwy-zone-sub">2 posições • 3 veículos em cada</span></div></div>' +
            '<div class="dwy-vans-grid" id="dwyVans"></div>' +
          '</aside>' +
          '<div class="dwy-aisle"><span class="dwy-aisle-arrows">← ⇄ →</span><span class="dwy-aisle-label"><strong>PÁTIO OPERACIONAL</strong><small>Corredor central de circulação e manobra</small></span><span class="dwy-aisle-arrows">← ⇄ →</span></div>' +
          '<section class="dwy-zone dwy-priority-zone">' +
            '<div class="dwy-building-tag">FRENTE DO PÁTIO • PRIMEIRA FAIXA JUNTO AO ACESSO</div>' +
            '<div class="dwy-zone-heading"><h2 class="dwy-zone-title">11 POSIÇÕES PRIORITÁRIAS</h2><span class="dwy-zone-sub">P01 é a primeira vaga de saída</span></div>' +
            '<div class="dwy-priority-slots" id="dwyPrioritySlots"></div>' +
          '</section>' +
          '<div class="dwy-gates"><span class="dwy-gates-note">FRENTE DO PÁTIO / ACESSO</span><span class="dwy-gate dwy-entry">ENTRADA</span><span class="dwy-gate dwy-exit">SAÍDA</span><span class="dwy-gates-note">Manter faixa de passagem livre</span></div>' +
        '</div>' +
        '<div class="dwy-legend">' +
          '<span class="dwy-legend-item"><i class="dwy-swatch"></i> Livre</span>' +
          '<span class="dwy-legend-item"><i class="dwy-swatch occupied"></i> Ocupada</span>' +
          '<span class="dwy-legend-item"><i class="dwy-swatch priority"></i> Prioridade / crítica</span>' +
          '<span class="dwy-legend-item"><i class="dwy-swatch van"></i> Van</span>' +
          '<span class="dwy-legend-item">1º MATINAL</span><span class="dwy-legend-item">2º MATINAL</span><span class="dwy-legend-item">DEMAIS</span>' +
        '</div>' +
      '</section>' +
      '<div class="dwy-support" id="dwySupport"></div>' +
      '<div class="dwy-footer"><span id="dwySource">Origem: PCD/MAPA + Priorização.</span></div>' +
      '<div class="dwy-empty-data" id="dwyEmptyData" hidden></div>' +
      '<div class="dwy-warning" id="dwyWarnings" hidden></div>' +
    '</main>';
  }

  function findLegacyView() {
    const views = Array.from(document.querySelectorAll('.view'));
    for (const view of views) {
      if (view.querySelector('#' + ROOT_ID)) return view;
      const text = norm(view.innerText || view.textContent);
      if (text.includes('posicao de carros') ||
          (text.includes('faixa a') && text.includes('prioridade de saida') && text.includes('faixa b'))) {
        return view;
      }
    }
    return null;
  }

  function exportRow(area, position, item, freeLabel) {
    const row = item && item.row ? item.row : {};
    const routes = item && Array.isArray(item.routes) && item.routes.length
      ? item.routes.join(' / ') : item ? routeName(item) : '';
    return [
      area,
      position,
      item ? 'OCUPADA' : (freeLabel || 'LIVRE'),
      item ? vehicleName(item) : '',
      clean(row.plate || row.placa),
      clean(row.driver || row.motorista),
      routes,
      clean(row.priorityClass || (item ? ['CAMINHÃO','VAN','DIRETA','RETIRA'][groupOf(row)] : '')),
      matinalLabel(row),
      row.priority == null ? '' : Number(row.priority),
      row.score == null ? '' : Number(row.score),
      item && item.routeRows > 1 ? item.routeRows + ' registros de rota vinculados' : ''
    ];
  }

  function buildExcelRows(data) {
    const allocation = allocateYard(data);
    const rows = [[
      'ÁREA','POSIÇÃO','STATUS','FROTA','PLACA','MOTORISTA','ROTA(S)',
      'CLASSIFICAÇÃO','MATINAL','PRIORIDADE','PONTUAÇÃO','OBSERVAÇÃO'
    ]];
    for (let i = 0; i < PRIORITY_CAPACITY; i++) {
      rows.push(exportRow('CAMINHÕES PRIORITÁRIOS', 'P' + String(i + 1).padStart(2,'0'), allocation.priority[i]));
    }
    for (let i = 0; i < DOUBLE_BAYS; i++) {
      const number = String(i + 1).padStart(2,'0');
      rows.push(exportRow('GALPÃO AMARELO', 'B' + number + '-POSIÇÃO 1', allocation.front[i]));
    }
    for (let i = 0; i < DOUBLE_CAPACITY_BAYS; i++) {
      const number = String(i + 1).padStart(2,'0');
      const slot = allocation.rear[i];
      rows.push(exportRow(
        slot && slot.source === 'direct' ? 'DIRETA • GALPÃO' : 'GALPÃO AMARELO',
        'B' + number + '-POSIÇÃO 2',
        slot ? slot.item : null
      ));
    }
    for (let i = 0; i < VANS_CAPACITY; i++) {
      rows.push(exportRow('VANS', 'V' + String(i + 1).padStart(2,'0'), allocation.vans[i]));
    }
    allocation.overflowDirects.forEach((item,i) => rows.push(exportRow('DIRETAS • EXCEDENTES','D' + String(i + 1).padStart(2,'0'),item,'PENDENTE')));
    data.retiras.forEach((item,i) => rows.push(exportRow('RETIRAS / APOIO','R' + String(i + 1).padStart(2,'0'),item,'FILA DE APOIO')));
    allocation.priorityMatinalOverflow.forEach((item,i) => rows.push(exportRow('1º MATINAL • SEM VAGA FRONTAL','M1' + String(i + 1).padStart(2,'0'),item,'SEM VAGA ENTRE AS 25 POSIÇÕES FRONTAIS')));
    allocation.overflowTrucks.forEach((item,i) => rows.push(exportRow('EXCEDENTE CAMINHÕES','E' + String(i + 1).padStart(2,'0'),item,'PENDENTE')));
    allocation.overflowVans.forEach((item,i) => rows.push(exportRow('EXCEDENTE VANS','EV' + String(i + 1).padStart(2,'0'),item,'PENDENTE')));
    data.unidentified.forEach((row,i) => rows.push(exportRow('SEM IDENTIFICAÇÃO','N' + String(i + 1).padStart(2,'0'),{row:row,routes:[clean(row.route || row.routeName)]},'PENDENTE')));
    return {rows, allocation};
  }


  function loadYardScript(key, src, test) {
    if (test()) return Promise.resolve();
    window.__DWS_YARD_EXPORT_LOADS__ = window.__DWS_YARD_EXPORT_LOADS__ || {};
    if (window.__DWS_YARD_EXPORT_LOADS__[key]) return window.__DWS_YARD_EXPORT_LOADS__[key];
    window.__DWS_YARD_EXPORT_LOADS__[key] = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => test()
        ? resolve()
        : reject(new Error('A biblioteca ' + key + ' carregou sem disponibilizar o recurso esperado.'));
      script.onerror = () => reject(new Error('Não foi possível carregar a biblioteca ' + key + '.'));
      document.head.appendChild(script);
    });
    return window.__DWS_YARD_EXPORT_LOADS__[key];
  }

  async function ensureCaptureLibrary() {
    await loadYardScript(
      'html2canvas',
      'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
      () => typeof window.html2canvas === 'function'
    );
    return window.html2canvas;
  }

  async function captureCroquiCanvas() {
    const root = document.getElementById(ROOT_ID);
    const map = root && root.querySelector('.dwy-map-frame');
    if (!map) throw new Error('O croqui não está visível para exportação.');
    const html2canvas = await ensureCaptureLibrary();
    await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    const width = Math.max(map.scrollWidth, Math.ceil(map.getBoundingClientRect().width));
    const height = Math.max(map.scrollHeight, Math.ceil(map.getBoundingClientRect().height));
    const canvas = await html2canvas(map, {
      backgroundColor:'#eaf0f6',
      scale:2,
      useCORS:true,
      logging:false,
      width:width,
      height:height,
      windowWidth:Math.max(document.documentElement.clientWidth,width),
      windowHeight:Math.max(document.documentElement.clientHeight,height),
      scrollX:0,
      scrollY:0
    });
    if (!canvas || !canvas.width || !canvas.height) {
      throw new Error('O croqui foi capturado sem conteúdo. Verifique se a tela do Pátio está aberta.');
    }
    return canvas;
  }

  function downloadYardFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function exportExcel() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    const button = root.querySelector('#dwyExcel');
    if (button) { button.disabled = true; button.textContent = 'Gerando Excel...'; }
    try {
      await loadYardScript(
        'ExcelJS',
        'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
        () => !!(window.ExcelJS && window.ExcelJS.Workbook)
      );
      const canvas = await captureCroquiCanvas();
      const imageData = canvas.toDataURL('image/png');
      const data = vehicleData();
      const built = buildExcelRows(data);
      const allocation = built.allocation;
      const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
      const opDate = clean(context.operationDate) || '';
      const workbook = new window.ExcelJS.Workbook();
      workbook.creator = 'Painel Roteirizador • Império';
      workbook.subject = 'Croqui operacional do pátio';
      workbook.title = 'Croqui do Pátio';
      workbook.created = new Date();

      const croqui = workbook.addWorksheet('Croqui', {
        views:[{showGridLines:false}],
        pageSetup:{
          orientation:'landscape',
          paperSize:8,
          fitToPage:true,
          fitToWidth:1,
          fitToHeight:1,
          margins:{left:0.2,right:0.2,top:0.25,bottom:0.25,header:0,footer:0}
        }
      });
      croqui.properties.defaultRowHeight = 20;
      for (let col = 1; col <= 20; col++) croqui.getColumn(col).width = 12;
      for (let row = 1; row <= 60; row++) croqui.getRow(row).height = 20;
      const imageId = workbook.addImage({base64:imageData,extension:'png'});
      const displayWidth = Math.min(1700,canvas.width);
      const displayHeight = displayWidth * canvas.height / canvas.width;
      croqui.addImage(imageId,{
        tl:{col:0,row:0},
        ext:{width:displayWidth,height:displayHeight}
      });

      const detail = workbook.addWorksheet('Dados', {
        views:[{state:'frozen',ySplit:1,showGridLines:true}]
      });
      detail.addRows(built.rows);
      detail.columns = [
        {width:24},{width:20},{width:17},{width:12},{width:14},{width:24},
        {width:34},{width:24},{width:16},{width:14},{width:13},{width:34}
      ];
      detail.autoFilter = {from:'A1',to:'L' + built.rows.length};
      detail.getRow(1).height = 30;
      detail.getRow(1).eachCell(cell => {
        cell.font = {bold:true,color:{argb:'FFFFFFFF'}};
        cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF17324B'}};
        cell.alignment = {vertical:'middle',horizontal:'center',wrapText:true};
      });
      detail.eachRow((row,rowNumber) => {
        if (rowNumber === 1) return;
        row.eachCell(cell => {
          cell.alignment = {vertical:'middle',wrapText:true};
        });
      });

      const summary = workbook.addWorksheet('Resumo');
      const occupiedPriority = allocation.priority.filter(Boolean).length;
      const occupiedFront = allocation.front.filter(Boolean).length;
      const occupiedRear = allocation.rear.filter(Boolean).length;
      const occupiedVans = allocation.vans.filter(Boolean).length;
      const summaryRows = [
        ['RESUMO DO PÁTIO'],
        ['Data da operação',opDate ? dateLabel(opDate) : 'Aguardando PCD'],
        ['Fonte',clean(window.__DWS_PRIORITY_SOURCE__) || 'PCD/MAPA + Priorização'],
        [],
        ['SETOR','CAPACIDADE','OCUPADAS','LIVRES'],
        ['Prioritárias',PRIORITY_CAPACITY,occupiedPriority,PRIORITY_CAPACITY-occupiedPriority],
        ['Galpão • frente',DOUBLE_BAYS,occupiedFront,DOUBLE_BAYS-occupiedFront],
        ['Galpão • fundo',DOUBLE_CAPACITY_BAYS,occupiedRear,DOUBLE_CAPACITY_BAYS-occupiedRear],
        ['Vans',VANS_CAPACITY,occupiedVans,VANS_CAPACITY-occupiedVans],
        ['Diretas posicionadas no fundo',allocation.rearDirects.length],
        ['Diretas excedentes',allocation.overflowDirects.length],
        ['Retiras / apoio',data.retiras.length],
        ['1º matinal sem vaga frontal',allocation.priorityMatinalOverflow.length],
        ['Caminhões excedentes',allocation.overflowTrucks.length],
        ['Vans excedentes',allocation.overflowVans.length],
        ['Sem identificação',data.unidentified.length]
      ];
      summary.addRows(summaryRows);
      summary.columns = [{width:34},{width:18},{width:16},{width:16}];
      summary.getRow(1).font = {bold:true,color:{argb:'FFFFFFFF'},size:14};
      summary.getRow(1).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF17324B'}};
      summary.getRow(5).font = {bold:true,color:{argb:'FFFFFFFF'}};
      summary.getRow(5).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF36556F'}};
      summary.views = [{showGridLines:false}];

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      downloadYardFile(blob,'Patio-' + (opDate || saoPauloDate()) + '.xlsx');
    } catch (error) {
      alert('Não foi possível exportar o Excel: ' + (error && error.message ? error.message : error));
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Exportar Excel'; }
    }
  }

  async function exportPdf() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    const button = root.querySelector('#dwyPrint');
    if (button) { button.disabled = true; button.textContent = 'Gerando PDF...'; }
    try {
      await loadYardScript(
        'jsPDF',
        'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
        () => !!((window.jspdf && window.jspdf.jsPDF) || window.jsPDF)
      );
      const canvas = await captureCroquiCanvas();
      const image = canvas.toDataURL('image/png');
      const JsPDF = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
      const pdf = new JsPDF({orientation:'landscape',unit:'mm',format:'a3',compress:true});
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const scale = Math.min((pageWidth-2*margin)/canvas.width,(pageHeight-2*margin)/canvas.height);
      const imageWidth = canvas.width*scale;
      const imageHeight = canvas.height*scale;
      const x = (pageWidth-imageWidth)/2;
      const y = (pageHeight-imageHeight)/2;
      const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
      pdf.setProperties({title:'Croqui do Pátio ' + (clean(context.operationDate) || saoPauloDate())});
      pdf.addImage(image,'PNG',x,y,imageWidth,imageHeight,undefined,'FAST');
      pdf.save('Patio-' + (clean(context.operationDate) || saoPauloDate()) + '.pdf');
    } catch (error) {
      alert('Não foi possível gerar o PDF: ' + (error && error.message ? error.message : error));
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Exportar PDF'; }
    }
  }

  function attachBoard(view) {
    if (!view || view.querySelector('#' + ROOT_ID)) return;
    installStyles();
    view.innerHTML = boardMarkup();
    view.classList.add('dwy-yard-active-view');
    const refresh = view.querySelector('#dwyRefresh');
    const print = view.querySelector('#dwyPrint');
    const excel = view.querySelector('#dwyExcel');
    if (refresh) refresh.addEventListener('click', renderBoard);
    if (print) print.addEventListener('click', exportPdf);
    if (excel) excel.addEventListener('click', exportExcel);
    renderBoard();
  }

  function renderBoard() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return {sourceCount:0,trucks:0,vans:0,directs:0};
    const data = vehicleData();
    const allocation = allocateYard(data);

    const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    const operationDate = clean(context.operationDate) || '';
    root.querySelector('#dwyOperationDate').textContent =
      'Operação: ' + (operationDate ? dateLabel(operationDate) : 'aguardando PCD');

    root.querySelector('#dwyPrioritySlots').innerHTML =
      Array.from({length:PRIORITY_CAPACITY},(_,i) =>
        vehicleCard(allocation.priority[i],'P' + String(i + 1).padStart(2,'0'),'priority',false)
      ).join('');

    root.querySelector('#dwyBays').innerHTML =
      Array.from({length:DOUBLE_BAYS},(_,i) => {
        const front = allocation.front[i] || null;
        const rearSlot = i < DOUBLE_CAPACITY_BAYS ? allocation.rear[i] : null;
        const number = String(i + 1).padStart(2,'0');
        const placesClass = i < DOUBLE_CAPACITY_BAYS ? 'dwy-bay-places' : 'dwy-bay-places single';
        return '<article class="dwy-bay"><div class="dwy-bay-label">BAIA ' + number + '</div>' +
          '<div class="' + placesClass + '">' +
            (i < DOUBLE_CAPACITY_BAYS
              ? vehicleCard(rearSlot && rearSlot.item,'',rearSlot ? rearSlot.kind : 'main',true)
              : '') +
            vehicleCard(front,'','main',true) +
          '</div></article>';
      }).join('');

    root.querySelector('#dwyVans').innerHTML =
      Array.from({length:VANS_CAPACITY},(_,i) =>
        vehicleCard(allocation.vans[i],'','van',false)
      ).join('');

    const directOverflowList = allocation.overflowDirects.length
      ? allocation.overflowDirects.map((item,i) => supportCard(item,i,'D')).join('')
      : '';
    const retiraList = data.retiras.length
      ? data.retiras.map((item,i) => supportCard(item,i,'R')).join('')
      : '<div class="dwy-no-items">Nenhuma retira nesta operação.</div>';
    const firstMatinalOverflowList = allocation.priorityMatinalOverflow.length
      ? allocation.priorityMatinalOverflow.map((item,i) => supportCard(item,i,'M1')).join('') : '';
    const overflowTruckList = allocation.overflowTrucks.length
      ? allocation.overflowTrucks.map((item,i) => supportCard(item,i,'E')).join('') : '';
    const overflowVanList = allocation.overflowVans.length
      ? allocation.overflowVans.map((item,i) => supportCard(item,i,'EV')).join('') : '';
    const unidentifiedList = data.unidentified.length
      ? data.unidentified.map((row,i) =>
          supportCard({row:row,routes:[clean(row.route || row.routeName)]},i,'N')
        ).join('') : '';
    const pendingList = firstMatinalOverflowList + overflowTruckList + overflowVanList + unidentifiedList;

    root.querySelector('#dwySupport').innerHTML =
      (directOverflowList
        ? '<section class="dwy-support-zone"><div class="dwy-zone-heading"><h3 class="dwy-zone-title">DIRETAS • EXCEDENTES</h3><span class="dwy-zone-sub">' + allocation.overflowDirects.length + '</span></div><div class="dwy-support-list">' + directOverflowList + '</div></section>'
        : '') +
      '<section class="dwy-support-zone"><div class="dwy-zone-heading"><h3 class="dwy-zone-title">RETIRAS • APOIO</h3><span class="dwy-zone-sub">' + data.retiras.length + '</span></div><div class="dwy-support-list">' + retiraList + '</div></section>' +
      (pendingList ? '<section class="dwy-support-zone" style="grid-column:1/-1"><div class="dwy-zone-heading"><h3 class="dwy-zone-title">PENDÊNCIAS</h3><span class="dwy-zone-sub">Excedentes ou sem identificação</span></div><div class="dwy-support-list">' + pendingList + '</div></section>' : '');

    const source = clean(window.__DWS_PRIORITY_SOURCE__) || 'PCD/MAPA + Priorização';
    root.querySelector('#dwySource').textContent = 'Origem: ' + source + ' • atualização automática após processar os relatórios.';
    const empty = root.querySelector('#dwyEmptyData');
    empty.hidden = !!data.sourceCount;
    empty.textContent = 'Aguardando o processamento do PCD/MAPA. Ao processar os relatórios, as rotas e frotas identificadas ocuparão automaticamente as posições.';
    const warnings = [];
    if (allocation.priorityMatinalOverflow.length) warnings.push(allocation.priorityMatinalOverflow.length + ' veículo(s) de 1º matinal excedem as 25 posições mais próximas da saída; foram deixados como pendência, não no fundo.');
    if (allocation.overflowTrucks.length) warnings.push(allocation.overflowTrucks.length + ' caminhão(ões) excedem as 37 posições físicas para caminhões.');
    if (allocation.overflowDirects.length) warnings.push(allocation.overflowDirects.length + ' direta(s) excedem os espaços de fundo disponíveis.');
    if (allocation.overflowVans.length) warnings.push(allocation.overflowVans.length + ' van(s) excedem as 6 vagas do setor.');
    if (data.unidentified.length) warnings.push(data.unidentified.length + ' registro(s) sem frota/placa não foram alocados automaticamente.');
    const warning = root.querySelector('#dwyWarnings');
    warning.hidden = !warnings.length;
    warning.textContent = warnings.join(' ');
    root.dataset.operationDate = operationDate;
    root.dataset.truckCount = String(data.trucks.length);
    root.dataset.vanCount = String(data.vans.length);
    root.dataset.directsInRear = String(allocation.rearDirects.length);
    return {
      sourceCount:data.sourceCount,
      trucks:data.trucks.length,
      vans:data.vans.length,
      directsInRear:allocation.rearDirects.length,
      directsOverflow:allocation.overflowDirects.length,
      firstMatinalOverflow:allocation.priorityMatinalOverflow.length
    };
  }

  function scheduleMount() {
    if (document.getElementById(ROOT_ID) || window.__DWS_YARD_MOUNT_PENDING__) return;
    window.__DWS_YARD_MOUNT_PENDING__ = true;
    window.requestAnimationFrame(function () {
      window.__DWS_YARD_MOUNT_PENDING__ = false;
      if (document.getElementById(ROOT_ID)) return;
      const view = findLegacyView();
      if (view) attachBoard(view);
    });
  }

  function hookPriorityRefresh() {
    const original = window.renderPriority;
    if (typeof original !== 'function' || original.__dwyV3Hook) return;
    const wrapped = function () {
      const result = original.apply(this, arguments);
      const root = document.getElementById(ROOT_ID);
      if (root) renderBoard();
      return result;
    };
    wrapped.__dwyV3Hook = true;
    window.renderPriority = wrapped;
  }

  function bindNavigation() {
    document.addEventListener('click', function (event) {
      let node = event.target;
      if (node && node.nodeType !== 1) node = node.parentElement;
      for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
        if (norm(node.innerText || node.textContent) === 'patio / posicoes') {
          scheduleMount();
          return;
        }
      }
    });
  }

  function boot() {
    installStyles();
    scheduleMount();
    bindNavigation();
    hookPriorityRefresh();
    const observer = new MutationObserver(function () {
      scheduleMount();
      hookPriorityRefresh();
    });
    observer.observe(document.documentElement, {
      childList:true, subtree:true, attributes:true, characterData:true
    });
    window.__DWS_YARD_POSITIONS__ = {
      render:renderBoard,
      mount:scheduleMount,
      getCapacity:function () {
        return {priority:PRIORITY_CAPACITY, main:MAIN_CAPACITY, vans:VANS_CAPACITY, total:TOTAL_TRUCK_CAPACITY + VANS_CAPACITY, totalBays:DOUBLE_BAYS, doubleBays:DOUBLE_CAPACITY_BAYS, singleBays:DOUBLE_BAYS - DOUBLE_CAPACITY_BAYS, directSlots:DOUBLE_CAPACITY_BAYS};
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, {once:true});
  } else {
    boot();
  }
})();