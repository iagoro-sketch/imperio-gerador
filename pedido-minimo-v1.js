/* Pedido Mínimo • Painel Roteirizador */
(function () {
  'use strict';
  if (window.__DWS_PEDIDO_MINIMO__) return;
  window.__DWS_PEDIDO_MINIMO__ = true;
  var LIMIT = 150, data = null, opened = new Set();

  function norm(v) {
    return String(v == null ? '' : v).replace(/^\uFEFF/, '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }
  function txt(v) { return String(v == null ? '' : v).replace(/^\uFEFF/, '').trim(); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]); }); }
  function brMoney(v) {
    var s = txt(v).replace(/R\$/gi, '').replace(/\s/g, '');
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var n = Number(s.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
  }
  function money(v) { return Number(v || 0).toLocaleString('pt-BR', {style:'currency',currency:'BRL'}); }

  function classifyOrder(row, columns) {
    var movement = columns.movement >= 0 ? norm(row[columns.movement]) : '';
    var operation = columns.operation >= 0 ? norm(row[columns.operation]) : '';
    var orderType = columns.orderType >= 0 ? norm(row[columns.orderType]) : '';

    // A classificação usa os campos oficiais de movimento/operação do CORA.
    // TROCA tem prioridade sobre REPOSIÇÃO porque alguns pedidos de reposição
    // carregam operações de troca de produto impróprio/inversão.
    if (movement.indexOf('bonificacao') >= 0 || operation.indexOf('bonif') >= 0 || orderType.indexOf('bonif') >= 0) return 'BONIFICAÇÃO';
    if (movement === 'troca' || operation.indexOf('troca') >= 0) return 'TROCA';
    if (movement.indexOf('simples remessa') >= 0 || orderType.indexOf('reposicao') >= 0 || operation.indexOf('reposicao') >= 0) return 'REPOSIÇÃO';
    if (movement.indexOf('venda') >= 0 || operation.indexOf('venda') >= 0) return 'VENDA';
    return 'NÃO IDENTIFICADO';
  }

  function typeClass(type) {
    if (type === 'VENDA') return 'pm-type-venda';
    if (type === 'BONIFICAÇÃO') return 'pm-type-bonificacao';
    if (type === 'TROCA') return 'pm-type-troca';
    if (type === 'REPOSIÇÃO') return 'pm-type-reposicao';
    return 'pm-type-unknown';
  }

  function parseCSV(input) {
    var first = String(input || '').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] || '';
    var counts = {';':0, ',':0, '\t':0}, quoted = false;
    for (var i=0;i<first.length;i++) {
      if (first[i] === '"') { if (quoted && first[i+1] === '"') i++; else quoted = !quoted; }
      else if (!quoted && Object.prototype.hasOwnProperty.call(counts, first[i])) counts[first[i]]++;
    }
    var delimiter = Object.keys(counts).sort(function(a,b){return counts[b]-counts[a];})[0];
    if (!counts[delimiter]) delimiter = ';';
    var rows=[], row=[], cell='', q=false, s=String(input || '').replace(/^\uFEFF/, '');
    for (var p=0;p<s.length;p++) {
      var ch=s[p];
      if (ch === '"') { if (q && s[p+1] === '"') {cell+='"';p++;} else q=!q; }
      else if (ch === delimiter && !q) {row.push(cell);cell='';}
      else if ((ch === '\n' || ch === '\r') && !q) {
        if (ch === '\r' && s[p+1] === '\n') p++;
        row.push(cell);cell='';
        if (row.some(function(x){return txt(x)!=='';})) rows.push(row);
        row=[];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(function(x){return txt(x)!=='';})) rows.push(row);
    return rows;
  }
  function col(headers, names) {
    var h=headers.map(norm);
    for(var i=0;i<names.length;i++){var k=h.indexOf(norm(names[i]));if(k>=0)return k;}
    return -1;
  }
  function analyze(input) {
    var rows=parseCSV(input);
    if(rows.length<2) throw new Error('O arquivo não contém linhas de pedidos.');
    var h=rows[0].map(txt), c={
      status:col(h,['Situação pedido','Status pedido']),
      client:col(h,['Cód. cliente','Código cliente','Cod cliente']),
      order:col(h,['Número pedido','Numero pedido','Pedido']),
      value:col(h,['Valor total','Valor pedido','Total pedido']),
      name:col(h,['Nome cliente','Cliente']),
      fantasy:col(h,['Nome fantasia','Fantasia']),
      city:col(h,['Desc. município','Município','Cidade']),
      seller:col(h,['Nome vendedor','Vendedor']),
      delivery:col(h,['Data entrega','Data de entrega']),
      orderType:col(h,['Tipo pedido','Tipo de pedido']),
      operation:col(h,['Desc. operação','Descrição operação','Operação']),
      movement:col(h,['Desc. tipo movimento','Descrição tipo movimento','Tipo movimento'])
    };
    var required=['status','client','order','value'];
    var missing=required.filter(function(k){return c[k]<0;});
    if(missing.length) throw new Error('Não encontrei as colunas obrigatórias: Situação pedido, Cód. cliente, Número pedido e Valor total.');
    if(c.orderType<0 && c.operation<0 && c.movement<0) {
      throw new Error('O relatório não possui as colunas de classificação: Tipo pedido, Desc. operação ou Desc. tipo movimento.');
    }
    var clients=new Map(), seen=new Set(), ignored=0, count=0;
    rows.slice(1).forEach(function(r){
      if(norm(r[c.status]).replace(/\s+/g,'_')!=='aguardando_roteirizacao'){ignored++;return;}
      var code=txt(r[c.client]), order=txt(r[c.order]);
      if(!code||!order){ignored++;return;}
      var key=code+'|'+order;
      if(seen.has(key)) return;
      seen.add(key);
      var v=brMoney(r[c.value]), x=clients.get(code);
      if(!x){
        x={code:code,name:c.name>=0?txt(r[c.name]):'',fantasy:c.fantasy>=0?txt(r[c.fantasy]):'',
          city:c.city>=0?txt(r[c.city]):'',seller:c.seller>=0?txt(r[c.seller]):'',orders:[]};
        clients.set(code,x);
      }
      x.orders.push({
        number:order,
        value:v,
        delivery:c.delivery>=0?txt(r[c.delivery]):'',
        type:classifyOrder(r,c),
        operation:c.operation>=0?txt(r[c.operation]):'',
        movement:c.movement>=0?txt(r[c.movement]):''
      });
      count++;
    });
    var all=Array.from(clients.values());
    all.forEach(function(x){
      x.orders.sort(function(a,b){return a.number.localeCompare(b.number,'pt-BR',{numeric:true});});
    });
    return {all:all,pending:count,ignored:ignored};
  }

  function filteredData() {
    var mode=document.getElementById('pmTypeFilter')?.value || 'venda';
    var selectedType={
      venda:'VENDA',
      bonificacao:'BONIFICAÇÃO',
      troca:'TROCA',
      reposicao:'REPOSIÇÃO'
    }[mode] || 'VENDA';

    // A VENDA é obrigatória para todos os clientes analisados.
    // O mínimo é calculado pela soma de TODOS os pedidos válidos do cliente,
    // independentemente do tipo selecionado no filtro.
    // O filtro apenas exige que o cliente também possua o tipo escolhido;
    // ele nunca retira pedidos da soma nem do detalhamento.
    var below=(data?.all||[]).map(function(client){
      var orders=client.orders;
      var hasSale=orders.some(function(order){return order.type==='VENDA';});
      var matchesSelectedType=orders.some(function(order){return order.type===selectedType;});
      var total=Math.round((orders.reduce(function(sum,o){return sum+o.value;},0)+Number.EPSILON)*100)/100;
      var gap=Math.max(0,Math.round((LIMIT-total+Number.EPSILON)*100)/100);
      return Object.assign({},client,{
        orders:orders,
        allOrders:orders,
        total:total,
        gap:gap,
        hasSale:hasSale,
        matchesSelectedType:matchesSelectedType
      });
    }).filter(function(client){
      return client.hasSale && client.matchesSelectedType && client.total<LIMIT;
    });
    below.sort(function(a,b){return a.total-b.total||a.name.localeCompare(b.name,'pt-BR');});
    return {
      below:below,
      orderCount:below.reduce(function(n,x){return n+x.orders.length;},0),
      belowValue:below.reduce(function(n,x){return n+x.total;},0),
      selectedType:selectedType
    };
  }

  function installStyle() {
    if(document.getElementById('pmStyles'))return;
    var s=document.createElement('style');s.id='pmStyles';
    s.textContent=[
      '#pedido-minimo{width:100%;box-sizing:border-box}',
      '#pedido-minimo .pm-wrap{width:100%;max-width:1500px;margin:0 auto;padding:10px 22px 28px;box-sizing:border-box;color:#eaf2fb}',
      '#pedido-minimo .pm-head{display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap;margin:0 0 16px}',
      '#pedido-minimo .pm-title{font-size:26px;line-height:1.15;font-weight:800;letter-spacing:-.025em;margin:0 0 5px;color:#f3f7fb}',
      '#pedido-minimo .pm-sub{font-size:12px;line-height:1.45;color:#9bb0c4;margin:0}',
      '#pedido-minimo .pm-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '#pedido-minimo .pm-btn{border:1px solid #294963;border-radius:9px;background:#10263a;color:#eaf3fc;padding:9px 14px;font-weight:700;font-size:12px;cursor:pointer;transition:background .15s,border-color .15s}',
      '#pedido-minimo .pm-btn:hover{background:#173852;border-color:#47718f}',
      '#pedido-minimo .pm-btn.main{background:#17658c;border-color:#267fa8;color:#fff}',
      '#pedido-minimo .pm-btn.main:hover{background:#1b769f}',
      '#pedido-minimo .pm-btn:disabled{opacity:.4;cursor:not-allowed}',
      '#pedido-minimo .pm-upload{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:38px;box-sizing:border-box;border:1px solid #223e56;background:rgba(11,29,46,.72);padding:7px 12px;border-radius:9px;margin:0 0 12px}',
      '#pedido-minimo .pm-fileinfo{font-size:11px;color:#a9bdcf;min-width:0;overflow-wrap:anywhere}',
      '#pedido-minimo .pm-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 12px}',
      '#pedido-minimo .pm-card{height:68px!important;min-height:68px!important;max-height:68px!important;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(145deg,#10263a,#0b1d2d);border:1px solid #24445e;border-radius:11px;padding:9px 13px!important;overflow:hidden}',
      '#pedido-minimo .pm-label{font-size:9px;line-height:1.2;color:#91a9bd;text-transform:uppercase;font-weight:800;letter-spacing:.055em}',
      '#pedido-minimo .pm-value{font-size:21px;line-height:1.1;font-weight:800;color:#f2f7fb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}',
      '#pedido-minimo .pm-filter{display:flex;align-items:center;gap:9px;margin:0 0 10px;width:100%}',
      '#pedido-minimo .pm-search{flex:1 1 auto;min-width:160px;width:auto;box-sizing:border-box;border:1px solid #294963;background:#081827;color:#eef5fc;border-radius:9px;padding:10px 13px;font-size:12px;outline:none}',
      '#pedido-minimo .pm-search:focus{border-color:#4384a7;box-shadow:0 0 0 2px rgba(67,132,167,.14)}',
      '#pedido-minimo .pm-select{flex:0 0 230px;width:230px;min-width:180px;box-sizing:border-box;border:1px solid #294963;background:#081827;color:#eef5fc;border-radius:9px;padding:10px 12px;font-size:12px;outline:none}',
      '#pedido-minimo .pm-count{flex:0 0 auto;font-size:10px;color:#91a9bf;white-space:nowrap;text-align:right}',
      '#pedido-minimo .pm-tablebox{overflow:auto;border:1px solid #223f58;border-radius:11px;background:rgba(8,24,39,.78)}',
      '#pedido-minimo table{width:100%;min-width:800px;border-collapse:collapse}',
      '#pedido-minimo th{background:#10283d;color:#9fb6ca;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.045em;font-weight:800;padding:10px 12px;border-bottom:1px solid #294963;white-space:nowrap}',
      '#pedido-minimo td{padding:9px 12px;border-bottom:1px solid rgba(42,68,91,.7);font-size:11px;vertical-align:middle}',
      '#pedido-minimo tr.pm-main{cursor:pointer;transition:background .12s}',
      '#pedido-minimo tr.pm-main:hover{background:rgba(23,57,81,.45)}',
      '#pedido-minimo .pm-code{color:#91c9e8;font-weight:800;white-space:nowrap}',
      '#pedido-minimo .pm-client{font-weight:700;color:#edf4f9}',
      '#pedido-minimo .pm-small{font-size:9px;color:#8ea7bd;margin-top:2px}',
      '#pedido-minimo .pm-currency{white-space:nowrap;font-weight:800;font-variant-numeric:tabular-nums;color:#edf4f9}',
      '#pedido-minimo .pm-gap{white-space:nowrap;color:#ffbd83;font-weight:800}',
      '#pedido-minimo .pm-pill{display:inline-block;border:1px solid #59452e;background:#2b241b;color:#f5c18b;border-radius:20px;padding:3px 7px;font-size:9px;font-weight:800}',
      '#pedido-minimo .pm-detail td{background:#071624;padding:7px 10px}',
      '#pedido-minimo .pm-order{display:inline-flex;flex-wrap:wrap;align-items:center;gap:7px;border:1px solid #28445d;background:#0c2032;border-radius:8px;padding:7px 9px;margin:2px;min-width:130px}',
      '#pedido-minimo .pm-type-summary{display:flex;flex-wrap:wrap;gap:3px;margin-top:4px}',
      '#pedido-minimo .pm-type-summary .pm-type{font-size:8px;padding:2px 5px}',
      '#pedido-minimo .pm-order b{font-size:10px}#pedido-minimo .pm-order span{font-size:10px;color:#96aec4}',
      '#pedido-minimo .pm-type{display:inline-block;border-radius:5px;padding:3px 6px;font-size:9px;font-weight:900;white-space:nowrap}',
      '#pedido-minimo .pm-type-venda{background:#123550;color:#9bd8ff;border:1px solid #28618a}',
      '#pedido-minimo .pm-type-bonificacao{background:#302044;color:#d8b5ff;border:1px solid #65468c}',
      '#pedido-minimo .pm-type-troca{background:#432b19;color:#ffc58c;border:1px solid #84542e}',
      '#pedido-minimo .pm-type-reposicao{background:#12382f;color:#91e4c6;border:1px solid #276e59}',
      '#pedido-minimo .pm-type-unknown{background:#353b44;color:#d1dae3;border:1px solid #5c6875}',
      '#pedido-minimo .pm-order-source{display:block;flex-basis:100%;font-size:9px;color:#829cb4;margin-top:2px}',
      '#pedido-minimo .pm-empty{text-align:center;padding:25px;color:#9bb2c8;font-size:11px}',
      '#pedido-minimo .pm-error{display:none;background:#351b24;color:#ffb8be;border:1px solid #7f3d47;border-radius:8px;padding:9px;margin:8px 0;font-size:10px}',
      '@media(max-width:1050px){#pedido-minimo .pm-cards{grid-template-columns:repeat(2,minmax(0,1fr))}#pedido-minimo .pm-select{flex-basis:200px;width:200px}}',
      '@media(max-width:650px){#pedido-minimo .pm-wrap{padding:10px 12px 22px}#pedido-minimo .pm-head{align-items:flex-start}#pedido-minimo .pm-title{font-size:22px}#pedido-minimo .pm-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}#pedido-minimo .pm-card{height:64px!important;min-height:64px!important;max-height:64px!important;padding:8px 10px!important}#pedido-minimo .pm-value{font-size:18px}#pedido-minimo .pm-filter{flex-wrap:wrap}#pedido-minimo .pm-select{flex:1 1 100%;width:100%}#pedido-minimo .pm-count{margin-left:auto}}'
    ].join('');
    document.head.appendChild(s);
  }

  function build() {
    var first=document.querySelector('.view');
    if(!first)return null;
    var parent=first.parentElement, view=document.getElementById('pedido-minimo');
    if(view)return view;
    view=document.createElement('section');view.id='pedido-minimo';view.className='view';
    view.innerHTML=
      '<div class="pm-wrap">'+
        '<div class="pm-head"><div><h2 class="pm-title">Pedido mínimo</h2><p class="pm-sub">Mínimo de R$ 150,00 por código de cliente · Pedidos aguardando roteirização</p></div>'+
        '<div class="pm-actions"><button class="pm-btn main" id="pmSelect">Importar relatório</button><button class="pm-btn" id="pmExport" disabled>Exportar CSV</button><input id="pmFile" type="file" accept=".csv,.txt" hidden></div></div>'+
        '<div class="pm-upload" id="pmDrop"><div class="pm-fileinfo" id="pmFileName">Nenhum relatório carregado</div></div>'+
        '<div class="pm-error" id="pmError"></div>'+
        '<div class="pm-cards">'+
          '<div class="pm-card"><div class="pm-label">Clientes abaixo</div><div class="pm-value" id="pmCustomers">—</div></div>'+
          '<div class="pm-card"><div class="pm-label">Pedidos envolvidos</div><div class="pm-value" id="pmOrders">—</div></div>'+
          '<div class="pm-card"><div class="pm-label">Valor acumulado</div><div class="pm-value" id="pmTotal">—</div></div>'+
        '</div>'+
        '<div class="pm-filter"><input class="pm-search" id="pmSearch" type="search" placeholder="Pesquisar por código, cliente ou pedido..." disabled><select class="pm-select" id="pmTypeFilter" aria-label="Tipo de pedido" disabled><option value="venda" selected>VENDA</option><option value="bonificacao">BONIFICAÇÃO</option><option value="troca">TROCA</option><option value="reposicao">REPOSIÇÃO</option></select><span class="pm-count" id="pmCount">Importe um relatório</span></div>'+
        '<div class="pm-tablebox"><table><thead><tr><th>Código</th><th>Cliente</th><th>Município</th><th>Pedidos</th><th>Valor somado</th><th>Falta p/ mínimo</th></tr></thead><tbody id="pmRows"><tr><td colspan="6"><div class="pm-empty">Importe um relatório para consultar os clientes abaixo do mínimo.</div></td></tr></tbody></table></div>'+
      '</div>';
    parent.appendChild(view);
    return view;
  }

  function hideGenericTitle() {
    if(!document.body||!document.body.classList.contains('pm-page-active'))return;
    var nodes=document.querySelectorAll('h1,h2,h3,h4,p,small,span,div,header,[class*="title"],[id*="title"]');
    nodes.forEach(function(el){
      if(el.closest('#pedido-minimo'))return;
      var value=norm(el.textContent||'');
      var isSlug=value==='pedido minimo'||value==='pedido minimo modulo';
      var isTechLine=value.length<110&&value.indexOf('dws painel roteirizador')===0&&value.indexOf('versao operacional')>=0;
      if(isSlug||isTechLine){
        if(el.style.getPropertyValue('display')!=='none')el.style.setProperty('display','none','important');
        el.setAttribute('data-pm-hidden','1');
      }
    });
  }

  function restorePanelViewState(nav) {
    try {
      var key='dws_ui_state_v1';
      var state=JSON.parse(localStorage.getItem(key)||'{}')||{};
      if(norm(state.view)==='pedido minimo'){
        var home=nav&&nav.querySelector('button[data-view]:not([data-view="pedido-minimo"])');
        if(home)state.view=home.dataset.view;
        else delete state.view;
        state.scrollY=0;
        state.ts=Date.now();
        localStorage.setItem(key,JSON.stringify(state));
      }
    } catch(e) {}
  }

  function restoreGenericTitles() {
    document.querySelectorAll('[data-pm-hidden="1"]').forEach(function(el){
      el.style.removeProperty('display');
      el.removeAttribute('data-pm-hidden');
    });
  }

  function activate(view,button,nav) {
    // This is an injected view, not a native page in the panel router.
    // Do not call window.go() or persist its synthetic slug in the panel state.
    document.body.classList.add('pm-page-active');
    document.querySelectorAll('.view').forEach(function(v){v.classList.toggle('active',v===view);});
    nav.querySelectorAll('button[data-view]').forEach(function(b){b.classList.toggle('active',b===button);});
    hideGenericTitle();
    setTimeout(hideGenericTitle,80);
    setTimeout(hideGenericTitle,250);
    setTimeout(hideGenericTitle,700);
  }

  function render() {
    if(!data)return;
    var viewData=filteredData();
    var query=norm(document.getElementById('pmSearch').value);
    var rows=viewData.below.filter(function(x){
      return !query || [x.code,x.name,x.fantasy,x.city,x.seller,x.orders.map(function(o){return o.number;}).join(' ')].some(function(v){return norm(v).indexOf(query)>=0;});
    });
    document.getElementById('pmCustomers').textContent=viewData.below.length.toLocaleString('pt-BR');
    document.getElementById('pmOrders').textContent=viewData.orderCount.toLocaleString('pt-BR');
    document.getElementById('pmTotal').textContent=money(viewData.belowValue);
    document.getElementById('pmSearch').disabled=false;
    document.getElementById('pmTypeFilter').disabled=false;
    document.getElementById('pmExport').disabled=!viewData.below.length;
    document.getElementById('pmCount').textContent=rows.length.toLocaleString('pt-BR')+' de '+viewData.below.length.toLocaleString('pt-BR')+' cliente(s)';
    var html=rows.map(function(x){
      var details=x.orders.map(function(o){
        var source=[o.operation,o.movement].filter(Boolean).join(' • ');
        return '<div class="pm-order"><b>Pedido '+esc(o.number)+'</b><span class="pm-type '+typeClass(o.type)+'">'+esc(o.type)+'</span><span>'+money(o.value)+(o.delivery?' • Entrega '+esc(o.delivery):'')+'</span>'+(source?'<div class="pm-order-source">'+esc(source)+'</div>':'')+'</div>';
      }).join('');
      var extra=x.fantasy && norm(x.fantasy)!==norm(x.name)?'<div class="pm-small">'+esc(x.fantasy)+'</div>':'';
      var typeCounts=(x.allOrders||x.orders).reduce(function(acc,o){acc[o.type]=(acc[o.type]||0)+1;return acc;},{});
      var typeSummary=Object.keys(typeCounts).sort().map(function(type){return '<span class="pm-type '+typeClass(type)+'">'+esc(type)+' · '+typeCounts[type]+'</span>';}).join('');
      var isOpen=opened.has(x.code);
      return '<tr class="pm-main" data-code="'+esc(x.code)+'"><td class="pm-code">'+esc(x.code)+'</td><td><div class="pm-client">'+esc(x.name||x.fantasy||'Cliente sem nome')+'</div>'+extra+'</td><td>'+esc(x.city||'—')+'</td><td><span class="pm-pill">'+x.orders.length+(x.orders.length===1?' pedido':' pedidos')+'</span> <span class="pm-small">'+(isOpen?'▲':'▼')+'</span><div class="pm-type-summary">'+typeSummary+'</div></td><td class="pm-currency">'+money(x.total)+'</td><td class="pm-gap">'+money(x.gap)+'</td></tr>'+
      (isOpen?'<tr class="pm-detail"><td colspan="6">'+details+'</td></tr>':'');
    }).join('');
    var noneMessage=query?'Nenhum cliente corresponde à pesquisa.':'Nenhum cliente abaixo de R$ 150,00 para o tipo selecionado.';
    document.getElementById('pmRows').innerHTML=html||'<tr><td colspan="6"><div class="pm-empty">'+noneMessage+'</div></td></tr>';
  }

  function error(message) {var e=document.getElementById('pmError');e.textContent=message;e.style.display='block';}
  function clearError(){var e=document.getElementById('pmError');e.textContent='';e.style.display='none';}
  async function load(file) {
    if(!file)return;
    clearError();
    document.getElementById('pmFileName').textContent='Lendo '+file.name+'...';
    try {
      if(!/\.(csv|txt)$/i.test(file.name))throw new Error('Formato não suportado. Exporte o relatório em CSV.');
      data=analyze(await file.text());opened.clear();document.getElementById('pmTypeFilter').value='venda';render();
      document.getElementById('pmFileName').textContent='✓ '+file.name+'  |  '+data.pending.toLocaleString('pt-BR')+' pedidos válidos';
    } catch(e) {
      data=null;
      ['pmCustomers','pmOrders','pmTotal'].forEach(function(id){document.getElementById(id).textContent='—';});
      document.getElementById('pmSearch').disabled=true;document.getElementById('pmTypeFilter').disabled=true;document.getElementById('pmExport').disabled=true;
      document.getElementById('pmRows').innerHTML='<tr><td colspan="7"><div class="pm-empty">Não foi possível processar o arquivo.</div></td></tr>';
      document.getElementById('pmFileName').textContent='Falha ao carregar arquivo.';
      error(e.message||String(e));
    }
  }
  function csvCell(v){return '"'+String(v==null?'':v).replace(/"/g,'""')+'"';}
  function exportCSV() {
    if(!data)return;
    var viewData=filteredData();
    var header=['Cód. cliente','Nome cliente','Nome fantasia','Município','Vendedor','Quantidade pedidos','Tipos de pedido','Pedidos / tipo','Valor acumulado','Valor mínimo','Falta para mínimo'];
    var lines=[header.map(csvCell).join(';')];
    viewData.below.forEach(function(x){
      var types=[...new Set(x.orders.map(function(o){return o.type;}))].join(', ');
      var orders=x.orders.map(function(o){return o.number+' ('+o.type+')';}).join(', ');
      lines.push([x.code,x.name,x.fantasy,x.city,x.seller,x.orders.length,types,orders,
        x.total.toFixed(2).replace('.',','),LIMIT.toFixed(2).replace('.',','),x.gap.toFixed(2).replace('.',',')].map(csvCell).join(';'));
    });
    var blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'});
    var url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='pedido-minimo-'+new Date().toISOString().slice(0,10)+'.csv';
    document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  }

  function init() {
    var view=build();if(!view)return false;
    installStyle();
    var nav=document.querySelector('.nav');if(!nav)return false;
    restorePanelViewState(nav);
    var button=nav.querySelector('button[data-view="pedido-minimo"]');
    if(!button){
      button=document.createElement('button');
      var sample=nav.querySelector('button[data-view]');
      if(sample){
        button.className=sample.className.replace(/\bactive\b/g,'').trim();
        var clonedMarkup=sample.innerHTML;
        button.innerHTML=clonedMarkup.replace(/Visão Geral/i,'Pedido mínimo');
        if(norm(button.textContent).indexOf('pedido minimo')<0)button.textContent='Pedido mínimo';
      }else{
        button.textContent='Pedido mínimo';
      }
      button.type='button';button.dataset.view='pedido-minimo';
      button.title='Conferir clientes abaixo de R$ 150,00';
      if(sample&&sample.parentNode)sample.parentNode.insertBefore(button,sample.nextSibling);else nav.appendChild(button);
    }
    if(!button.dataset.pmBound){
      button.dataset.pmBound='1';button.addEventListener('click',function(){activate(view,button,nav);});hideGenericTitle();
      nav.addEventListener('click',function(e){
        var target=e.target.closest&&e.target.closest('button[data-view]');
        if(target&&target!==button){view.classList.remove('active');button.classList.remove('active');document.body.classList.remove('pm-page-active');restoreGenericTitles();}
      },true);
    }
    if(!view.dataset.pmBound){
      view.dataset.pmBound='1';
      var input=document.getElementById('pmFile');
      function choose(){input.click();}
      document.getElementById('pmSelect').addEventListener('click',choose);
      input.addEventListener('change',function(){if(input.files&&input.files[0])load(input.files[0]);input.value='';});
      document.getElementById('pmSearch').addEventListener('input',render);
      document.getElementById('pmTypeFilter').addEventListener('change',function(){opened.clear();render();});
      document.getElementById('pmExport').addEventListener('click',exportCSV);
      document.getElementById('pmRows').addEventListener('click',function(e){
        var row=e.target.closest&&e.target.closest('tr.pm-main');if(!row)return;
        var code=row.dataset.code;if(opened.has(code))opened.delete(code);else opened.add(code);render();
      });
      var drop=document.getElementById('pmDrop');
      ['dragenter','dragover'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.style.borderColor='#63b7e2';});});
      ['dragleave','drop'].forEach(function(n){drop.addEventListener(n,function(e){e.preventDefault();drop.style.borderColor='';});});
      drop.addEventListener('drop',function(e){var f=e.dataTransfer&&e.dataTransfer.files;if(f&&f[0])load(f[0]);});
    }
    if(!window.__PM_HEADER_OBSERVER__&&typeof MutationObserver==='function'&&document.body){
      window.__PM_HEADER_OBSERVER__=new MutationObserver(function(){
        if(document.body.classList.contains('pm-page-active'))hideGenericTitle();
      });
      window.__PM_HEADER_OBSERVER__.observe(document.body,{childList:true,subtree:true,characterData:true});
    }
    if(view.classList.contains('active')){document.body.classList.add('pm-page-active');hideGenericTitle();setTimeout(hideGenericTitle,250);}
    console.info('Módulo Pedido Mínimo V1 instalado.');
    return true;
  }
  if(!init()){
    var attempts=0,timer=setInterval(function(){attempts++;if(init()||attempts>=60)clearInterval(timer);},100);
  }
})();