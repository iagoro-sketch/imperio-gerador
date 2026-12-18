/* PÁTIO / POSIÇÕES • Painel Roteirizador
 * Croqui operacional baseado nas fotos reais enviadas e no layout aprovado.
 * 11 vagas prioritárias junto ao prédio, 14 baias duplas sob o galpão amarelo,
 * área de vans à direita e corredor central de circulação.
 * Os dados dos veículos vêm exclusivamente da Matriz / PCD e da Priorização.
 */
(function () {
  'use strict';
  if (window.__DWS_YARD_POSITIONS_V3__) return;
  window.__DWS_YARD_POSITIONS_V3__ = true;

  const ROOT_ID = 'dwsYardRealBoard';
  const STYLE_ID = 'dwsYardRealStyles';
  const PRIORITY_CAPACITY = 11;
  const DOUBLE_BAYS = 14;
  const MAIN_CAPACITY = DOUBLE_BAYS * 2;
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

  function comparePriority(a, b) {
    const groupDiff = groupOf(a.row) - groupOf(b.row);
    if (groupDiff) return groupDiff;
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
        '<div class="dwy-slot-head"><span class="dwy-slot-code">' + esc(label) +
        '</span><span class="dwy-slot-state">LIVRE</span></div>' +
        '<strong class="dwy-empty-text">Disponível</strong></article>';
    }

    const row = item.row || {};
    const matinal = matinalLabel(row);
    const critical = !!row.critical || Number(row.priorityTier) === 1;
    const plate = clean(row.plate || row.placa);
    const driver = clean(row.driver || row.motorista);
    const routes = item.routes.length > 1 ? item.routes.length + ' rotas' : routeName(item);
    const extra = [plate, driver].filter(Boolean).join(' • ');
    const classes = [
      'dwy-slot','dwy-occupied','dwy-' + kind,
      compact ? 'dwy-compact' : '',
      critical ? 'dwy-critical' : '',
      matinal === '1º MATINAL' ? 'dwy-matinal-1' : '',
      matinal === '2º MATINAL' ? 'dwy-matinal-2' : '',
      matinal === 'DEMAIS' ? 'dwy-matinal-3' : ''
    ].filter(Boolean).join(' ');

    return '<article class="' + classes + '" title="' + esc(routeName(item) + (plate ? ' • ' + plate : '') + (driver ? ' • ' + driver : '')) + '">' +
      '<div class="dwy-slot-head"><span class="dwy-slot-code">' + esc(label) +
      '</span><span class="dwy-slot-state">OCUPADA</span></div>' +
      '<strong class="dwy-fleet">' + esc(vehicleName(item)) + '</strong>' +
      '<span class="dwy-route">' + esc(routes) + '</span>' +
      (extra ? '<small class="dwy-extra">' + esc(extra) + '</small>' : '') +
      (matinal ? '<span class="dwy-matinal">' + esc(matinal) + '</span>' : '') +
      (critical ? '<span class="dwy-critical-tag">PRIORIDADE</span>' : '') +
      '</article>';
  }

  function supportCard(item, index, prefix) {
    const plate = clean(item.row && (item.row.plate || item.row.placa));
    return '<article class="dwy-support-card">' +
      '<span class="dwy-support-index">' + prefix + String(index + 1).padStart(2, '0') + '</span>' +
      '<strong>' + esc(vehicleName(item)) + '</strong>' +
      '<span>' + esc(routeName(item)) + (plate ? ' • ' + esc(plate) : '') + '</span>' +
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
      '.dwy-bay-places{display:grid;grid-template-rows:1fr 1fr;gap:3px;min-height:104px}',
      '.dwy-slot{position:relative;min-width:0;min-height:76px;border:1px dashed #a6b4c2;border-radius:5px;background:#fff;padding:5px 4px 4px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;text-align:center;overflow:hidden}',
      '.dwy-slot-head{display:flex;justify-content:space-between;align-items:center;gap:2px;width:100%;min-width:0}',
      '.dwy-slot-code{font-size:8px;color:#526a80;font-weight:950;white-space:nowrap}',
      '.dwy-slot-state{font-size:6px;color:#92a0ae;font-weight:900;letter-spacing:.025em}',
      '.dwy-empty-text{font-size:8px;color:#97a5b2;font-weight:750}',
      '.dwy-fleet{font-size:15px;line-height:1;color:#fff;font-weight:950;font-variant-numeric:tabular-nums;max-width:100%;overflow:hidden;text-overflow:ellipsis}',
      '.dwy-route{font-size:7px;color:#ecf3f9;line-height:1.15;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dwy-extra{font-size:6px;color:#d4e1eb;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dwy-occupied{border-style:solid;border-color:#426985;background:#244963}',
      '.dwy-occupied .dwy-slot-code{color:#d9e6f1}',
      '.dwy-occupied .dwy-slot-state{color:#bad0e1}',
      '.dwy-main.dwy-critical,.dwy-priority.dwy-critical{border-color:#ba8232;background:#62461d}',
      '.dwy-van{border-color:#438194;background:#1d5664}',
      '.dwy-matinal{font-size:6px;font-weight:950;padding:2px 4px;border-radius:9px;background:#174a39;color:#a8efc9;white-space:nowrap}',
      '.dwy-matinal-2 .dwy-matinal{background:#705b16;color:#ffed9d}',
      '.dwy-matinal-3 .dwy-matinal{background:#642d3a;color:#ffd0d8}',
      '.dwy-critical-tag{font-size:6px;font-weight:950;color:#ffe2a3;background:#6b401c;border-radius:8px;padding:2px 4px}',
      '.dwy-aisle{grid-area:aisle;min-height:95px;border:2px dashed #8fa2b5;border-radius:12px;background:repeating-linear-gradient(135deg,#e5ebf1,#e5ebf1 12px,#edf2f6 12px,#edf2f6 24px);display:flex;align-items:center;justify-content:center;gap:18px;padding:10px;text-align:center;color:#526a80}',
      '.dwy-aisle-arrows{font-size:24px;letter-spacing:7px;color:#869cad;white-space:nowrap}',
      '.dwy-aisle-label strong{display:block;font-size:13px;color:#304a61;font-weight:950;letter-spacing:.04em}',
      '.dwy-aisle-label small{display:block;font-size:9px;color:#71869a;margin-top:3px}',
      '.dwy-priority-zone{grid-area:priority;border-left:7px solid #e0b64d;background:#fffdf8}',
      '.dwy-priority-slots{display:grid;grid-template-columns:repeat(11,minmax(0,1fr));gap:4px;direction:rtl}.dwy-priority-slots .dwy-slot{direction:ltr}',
      '.dwy-priority-slots .dwy-slot{min-height:88px;transform:skewX(-4deg);background:#fbf4e7;border-color:#cda55e}',
      '.dwy-priority-slots .dwy-slot>*{transform:skewX(4deg)}',
      '.dwy-priority-slots .dwy-occupied{background:#5b411c;border-color:#cda55e}',
      '.dwy-priority-slots .dwy-empty{background:#fffdf9}',
      '.dwy-priority-slots .dwy-fleet{color:#fff}',
      '.dwy-building-tag{display:inline-flex;align-items:center;gap:6px;background:#e9edf2;color:#53677a;border:1px solid #c6d0da;border-radius:6px;padding:5px 8px;font-size:8px;font-weight:900;margin:0 0 7px}',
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
      '@media(max-width:820px){.dwy-plan{grid-template-columns:1fr;grid-template-areas:"main" "aisle" "priority" "vans" "gates"}.dwy-vans{min-height:170px}.dwy-bay-places{min-height:98px}}',
      '@media(max-width:520px){.dwy-board{padding:0 0 18px}.dwy-map-frame{padding:7px}.dwy-bays{grid-template-columns:repeat(4,minmax(0,1fr))}.dwy-priority-slots{grid-template-columns:repeat(4,minmax(0,1fr))}.dwy-support{grid-template-columns:1fr}.dwy-aisle{gap:6px;min-height:75px}.dwy-aisle-arrows{font-size:16px;letter-spacing:2px}.dwy-slot{min-height:75px}.dwy-vans-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,minmax(86px,auto));grid-auto-flow:column}.dwy-vans-grid .dwy-slot{min-height:86px}.dwy-support-card{grid-template-columns:40px 55px minmax(0,1fr)}}',
      '@page{size:A3 landscape;margin:8mm}',
      '@media print{body *{visibility:hidden!important}.dwy-board,.dwy-board *{visibility:visible!important}.dwy-board{position:absolute;left:0;top:0;width:100%;max-width:none;padding:0;color:#111}.dwy-header-right .dwy-button{display:none!important}.dwy-date{color:#222;background:#fff;border-color:#aaa}.dwy-map-frame{box-shadow:none;border:1px solid #bbb;break-inside:avoid}.dwy-plan{grid-template-columns:minmax(0,3.4fr) minmax(180px,.88fr)}.dwy-bays{grid-template-columns:repeat(14,minmax(0,1fr))}.dwy-priority-slots{grid-template-columns:repeat(11,minmax(0,1fr))}.dwy-vans-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,minmax(82px,auto));grid-auto-flow:column}.dwy-slot{min-height:68px}.dwy-support{break-inside:avoid}.dwy-support-list{max-height:none;overflow:visible}.dwy-empty-data,.dwy-warning{break-inside:avoid}.dwy-zone-sub,.dwy-route,.dwy-extra,.dwy-footer{color:#333!important}}'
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
        '<div class="dwy-map-top"><span>CROQUI DO PÁTIO • VISTA SUPERIOR</span><span>39 vagas para caminhões • 6 vagas para vans</span></div>' +
        '<div class="dwy-plan">' +
          '<section class="dwy-zone dwy-roof">' +
            '<div class="dwy-zone-heading"><div><span class="dwy-roof-tag">GALPÃO AMARELO • SETOR COBERTO</span><h2 class="dwy-zone-title" style="margin-top:6px">28 POSIÇÕES DE CAMINHÕES</h2></div>' +
            '<span class="dwy-zone-sub">14 baias • 2 posições por baia</span></div>' +
            '<div class="dwy-bays" id="dwyBays"></div>' +
          '</section>' +
          '<aside class="dwy-zone dwy-vans">' +
            '<div class="dwy-zone-heading"><div><h2 class="dwy-zone-title dwy-van-title">VANS • 6 POSIÇÕES</h2><span class="dwy-zone-sub">3 na fileira superior + 3 na inferior</span></div></div>' +
            '<div class="dwy-vans-grid" id="dwyVans"></div>' +
          '</aside>' +
          '<div class="dwy-aisle"><span class="dwy-aisle-arrows">← ⇄ →</span><span class="dwy-aisle-label"><strong>PÁTIO OPERACIONAL</strong><small>Corredor central de circulação e manobra</small></span><span class="dwy-aisle-arrows">← ⇄ →</span></div>' +
          '<section class="dwy-zone dwy-priority-zone">' +
            '<div class="dwy-building-tag">PRÉDIO / GRADIL • FAIXA LATERAL</div>' +
            '<div class="dwy-zone-heading"><h2 class="dwy-zone-title">11 POSIÇÕES PRIORITÁRIAS</h2><span class="dwy-zone-sub">Ordem oficial de saída</span></div>' +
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
    const rows = [[
      'ÁREA','POSIÇÃO','STATUS','FROTA','PLACA','MOTORISTA','ROTA(S)',
      'CLASSIFICAÇÃO','MATINAL','PRIORIDADE','PONTUAÇÃO','OBSERVAÇÃO'
    ]];
    const priority = data.trucks.slice(0, PRIORITY_CAPACITY);
    const main = data.trucks.slice(PRIORITY_CAPACITY, TOTAL_TRUCK_CAPACITY);
    const overflowTrucks = data.trucks.slice(TOTAL_TRUCK_CAPACITY);
    const vans = data.vans.slice(0, VANS_CAPACITY);
    const overflowVans = data.vans.slice(VANS_CAPACITY);

    for (let i = 0; i < PRIORITY_CAPACITY; i++) {
      rows.push(exportRow('CAMINHÕES PRIORITÁRIOS', 'P' + String(i + 1).padStart(2,'0'), priority[i]));
    }
    for (let bay = 0; bay < DOUBLE_BAYS; bay++) {
      const number = String(bay + 1).padStart(2,'0');
      rows.push(exportRow('GALPÃO AMARELO', 'B' + number + '-FRENTE', main[bay * 2]));
      rows.push(exportRow('GALPÃO AMARELO', 'B' + number + '-FUNDO', main[bay * 2 + 1]));
    }
    for (let i = 0; i < VANS_CAPACITY; i++) {
      rows.push(exportRow('VANS', 'V' + String(i + 1).padStart(2,'0'), vans[i]));
    }
    data.directs.forEach((item,i) => rows.push(exportRow('DIRETAS / APOIO','D' + String(i + 1).padStart(2,'0'),item,'FILA DE APOIO')));
    data.retiras.forEach((item,i) => rows.push(exportRow('RETIRAS / APOIO','R' + String(i + 1).padStart(2,'0'),item,'FILA DE APOIO')));
    overflowTrucks.forEach((item,i) => rows.push(exportRow('EXCEDENTE CAMINHÕES','E' + String(i + 1).padStart(2,'0'),item,'PENDENTE')));
    overflowVans.forEach((item,i) => rows.push(exportRow('EXCEDENTE VANS','EV' + String(i + 1).padStart(2,'0'),item,'PENDENTE')));
    data.unidentified.forEach((row,i) => rows.push(exportRow('SEM IDENTIFICAÇÃO','N' + String(i + 1).padStart(2,'0'),{row:row,routes:[clean(row.route || row.routeName)]},'PENDENTE')));
    return {rows, priority, main, overflowTrucks, vans, overflowVans};
  }

  async function ensureYardXLSX() {
    if (window.XLSX && window.XLSX.utils && window.XLSX.writeFile) return window.XLSX;
    const src = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
    await new Promise(function (resolve,reject) {
      const existing = Array.from(document.scripts).find(script => script.src === src);
      if (existing) {
        existing.addEventListener('load',resolve,{once:true});
        existing.addEventListener('error',reject,{once:true});
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Não foi possível carregar a biblioteca de exportação Excel.'));
      document.head.appendChild(script);
    });
    if (!(window.XLSX && window.XLSX.utils && window.XLSX.writeFile)) {
      throw new Error('A biblioteca Excel carregou, mas não disponibilizou as funções necessárias.');
    }
    return window.XLSX;
  }

  async function exportExcel() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    const button = root.querySelector('#dwyExcel');
    if (button) { button.disabled = true; button.textContent = 'Gerando Excel...'; }
    try {
      const XLSX = await ensureYardXLSX();
      const data = vehicleData();
      const built = buildExcelRows(data);
      const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
      const opDate = clean(context.operationDate) || '';
      const book = XLSX.utils.book_new();

      const layout = XLSX.utils.aoa_to_sheet(built.rows);
      layout['!cols'] = [
        {wch:24},{wch:18},{wch:17},{wch:12},{wch:14},{wch:24},
        {wch:34},{wch:24},{wch:16},{wch:14},{wch:13},{wch:34}
      ];
      layout['!autofilter'] = {ref:XLSX.utils.encode_range({
        s:{r:0,c:0},e:{r:built.rows.length - 1,c:11}
      })};
      for (let col = 0; col < 12; col++) {
        const cell = layout[XLSX.utils.encode_cell({r:0,c:col})];
        if (cell) cell.s = {
          font:{bold:true,color:{rgb:'FFFFFF'}},
          fill:{fgColor:{rgb:'17324B'}},
          alignment:{vertical:'center',horizontal:'center',wrapText:true}
        };
      }
      layout['!rows'] = [{hpt:30}];
      XLSX.utils.book_append_sheet(book,layout,'Posições');

      const occupiedPriority = built.priority.filter(Boolean).length;
      const occupiedMain = built.main.filter(Boolean).length;
      const occupiedVans = built.vans.filter(Boolean).length;
      const summaryRows = [
        ['RESUMO DO PÁTIO',''],
        ['Data da operação',opDate ? dateLabel(opDate) : 'Aguardando PCD'],
        ['Fonte',clean(window.__DWS_PRIORITY_SOURCE__) || 'PCD/MAPA + Priorização'],
        ['SETOR','CAPACIDADE','OCUPADAS','LIVRES / PENDÊNCIAS'],
        ['Prioritárias',PRIORITY_CAPACITY,occupiedPriority,PRIORITY_CAPACITY - occupiedPriority],
        ['Galpão amarelo',MAIN_CAPACITY,occupiedMain,MAIN_CAPACITY - occupiedMain],
        ['Vans',VANS_CAPACITY,occupiedVans,VANS_CAPACITY - occupiedVans],
        ['Diretas / apoio','—',data.directs.length,'Fila separada'],
        ['Retiras / apoio','—',data.retiras.length,'Fila separada'],
        ['Excedentes caminhões','—',built.overflowTrucks.length,'Ver aba Posições'],
        ['Excedentes vans','—',built.overflowVans.length,'Ver aba Posições'],
        ['Sem frota/placa','—',data.unidentified.length,'Ver aba Posições']
      ];
      const summary = XLSX.utils.aoa_to_sheet(summaryRows);
      summary['!cols'] = [{wch:28},{wch:18},{wch:16},{wch:24}];
      for (let col = 0; col < 4; col++) {
        const cell = summary[XLSX.utils.encode_cell({r:0,c:col})];
        if (cell) cell.s = {
          font:{bold:true,color:{rgb:'FFFFFF'},sz:14},
          fill:{fgColor:{rgb:'17324B'}}
        };
        const header = summary[XLSX.utils.encode_cell({r:3,c:col})];
        if (header) header.s = {
          font:{bold:true,color:{rgb:'FFFFFF'}},
          fill:{fgColor:{rgb:'36556F'}},
          alignment:{horizontal:'center'}
        };
      }
      XLSX.utils.book_append_sheet(book,summary,'Resumo');

      const filename = 'Patio-' + (opDate || saoPauloDate()) + '.xlsx';
      XLSX.writeFile(book,filename,{compression:true});
    } catch (error) {
      alert('Não foi possível exportar o Excel: ' + (error && error.message ? error.message : error));
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Exportar Excel'; }
    }
  }

  function exportPdf() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    const previousTitle = document.title;
    const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    document.title = 'Patio-' + (clean(context.operationDate) || saoPauloDate());
    window.print();
    window.setTimeout(function () { document.title = previousTitle; },1200);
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
    if (!root) return {sourceCount:0,trucks:0,vans:0};
    const data = vehicleData();
    const priority = data.trucks.slice(0,PRIORITY_CAPACITY);
    const main = data.trucks.slice(PRIORITY_CAPACITY,TOTAL_TRUCK_CAPACITY);
    const overflowTrucks = data.trucks.slice(TOTAL_TRUCK_CAPACITY);
    const vans = data.vans.slice(0,VANS_CAPACITY);
    const overflowVans = data.vans.slice(VANS_CAPACITY);

    const context = window.__DWS_PCD_HISTORY_CONTEXT__ || {};
    const operationDate = clean(context.operationDate) || '';
    root.querySelector('#dwyOperationDate').textContent =
      'Operação: ' + (operationDate ? dateLabel(operationDate) : 'aguardando PCD');

    root.querySelector('#dwyPrioritySlots').innerHTML =
      Array.from({length:PRIORITY_CAPACITY},(_,i) =>
        vehicleCard(priority[i],'P' + String(i + 1).padStart(2,'0'),'priority',false)
      ).join('');

    root.querySelector('#dwyBays').innerHTML =
      Array.from({length:DOUBLE_BAYS},(_,i) => {
        const front = main[i * 2];
        const back = main[i * 2 + 1];
        const number = String(i + 1).padStart(2,'0');
        return '<article class="dwy-bay"><div class="dwy-bay-label">BAIA ' + number + '</div>' +
          '<div class="dwy-bay-places">' +
            vehicleCard(back,number + ' • FUNDO','main',true) +
            vehicleCard(front,number + ' • FRENTE','main',true) +
          '</div></article>';
      }).join('');

    root.querySelector('#dwyVans').innerHTML =
      Array.from({length:VANS_CAPACITY},(_,i) =>
        vehicleCard(vans[i],'V' + String(i + 1).padStart(2,'0'),'van',false)
      ).join('');

    const directList = data.directs.length
      ? data.directs.map((item,i) => supportCard(item,i,'D')).join('')
      : '<div class="dwy-no-items">Nenhuma direta nesta operação.</div>';
    const retiraList = data.retiras.length
      ? data.retiras.map((item,i) => supportCard(item,i,'R')).join('')
      : '<div class="dwy-no-items">Nenhuma retira nesta operação.</div>';
    const overflowTruckList = overflowTrucks.length
      ? overflowTrucks.map((item,i) => supportCard(item,i,'E')).join('') : '';
    const overflowVanList = overflowVans.length
      ? overflowVans.map((item,i) => supportCard(item,i,'EV')).join('') : '';
    const unidentifiedList = data.unidentified.length
      ? data.unidentified.map((row,i) =>
          supportCard({row:row,routes:[clean(row.route || row.routeName)]},i,'N')
        ).join('') : '';

    const pendingList = overflowTruckList + overflowVanList + unidentifiedList;
    root.querySelector('#dwySupport').innerHTML =
      '<section class="dwy-support-zone"><div class="dwy-zone-heading"><h3 class="dwy-zone-title">DIRETAS • APOIO</h3><span class="dwy-zone-sub">' + data.directs.length + '</span></div><div class="dwy-support-list">' + directList + '</div></section>' +
      '<section class="dwy-support-zone"><div class="dwy-zone-heading"><h3 class="dwy-zone-title">RETIRAS • APOIO</h3><span class="dwy-zone-sub">' + data.retiras.length + '</span></div><div class="dwy-support-list">' + retiraList + '</div></section>' +
      (pendingList ? '<section class="dwy-support-zone" style="grid-column:1/-1"><div class="dwy-zone-heading"><h3 class="dwy-zone-title">PENDÊNCIAS</h3><span class="dwy-zone-sub">Excedentes ou sem identificação</span></div><div class="dwy-support-list">' + pendingList + '</div></section>' : '');

    const source = clean(window.__DWS_PRIORITY_SOURCE__) || 'PCD/MAPA + Priorização';
    root.querySelector('#dwySource').textContent = 'Origem: ' + source + ' • atualização automática após processar os relatórios.';
    const empty = root.querySelector('#dwyEmptyData');
    empty.hidden = !!data.sourceCount;
    empty.textContent = 'Aguardando o processamento do PCD/MAPA. Ao processar os relatórios, as rotas e frotas identificadas ocuparão automaticamente as posições.';
    const warnings = [];
    if (overflowTrucks.length) warnings.push(overflowTrucks.length + ' caminhão(ões) excedem as 39 vagas mapeadas.');
    if (overflowVans.length) warnings.push(overflowVans.length + ' van(s) excedem as 6 vagas do setor.');
    if (data.unidentified.length) warnings.push(data.unidentified.length + ' registro(s) sem frota/placa não foram alocados automaticamente.');
    const warning = root.querySelector('#dwyWarnings');
    warning.hidden = !warnings.length;
    warning.textContent = warnings.join(' ');
    root.dataset.operationDate = operationDate;
    root.dataset.truckCount = String(data.trucks.length);
    root.dataset.vanCount = String(data.vans.length);
    return {sourceCount:data.sourceCount,trucks:data.trucks.length,vans:data.vans.length};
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
        return {priority:PRIORITY_CAPACITY, main:MAIN_CAPACITY, vans:VANS_CAPACITY, total:TOTAL_TRUCK_CAPACITY + VANS_CAPACITY, doubleBays:DOUBLE_BAYS};
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, {once:true});
  } else {
    boot();
  }
})();