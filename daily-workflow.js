/* DWS Daily Workflow • PCD -> Segmentação -> Priorização
   Arquivos de trabalho ficam no IndexedDB deste navegador até a virada do dia.
   A troca de data local elimina os arquivos e reinicia as etapas.
*/
(function () {
  'use strict';
  if (window.__DWS_DAILY_WORKFLOW_V1__) return;
  window.__DWS_DAILY_WORKFLOW_V1__ = true;

  const DB_NAME = 'dws_daily_workflow';
  const DB_VERSION = 1;
  const DAY_KEY = 'dws_daily_workflow_day_v1';
  const STATE_KEY = 'dws_daily_workflow_state_v1';
  const MATRIX_KEY = 'dws_pcd_mapa_vehicle_matrix_v2';
  const FLOW_ID = 'dwsDailyWorkflow';
  let dbPromise = null;
  let dbAvailable = true;
  let currentDay = localDay();
  let initialCleanup = Promise.resolve();
  let initialDayChanged = false;
  let restoreScheduled = false;
  let pcdRecoveryScheduled = false;
  let noticeTimer = null;

  function localDay() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }
  function normalize(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        dbAvailable = false;
        reject(new Error('Este navegador não oferece armazenamento local de arquivos.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('files')) {
          const store = db.createObjectStore('files', { keyPath: 'key' });
          store.createIndex('byDayInput', ['day', 'inputKey'], { unique: false });
          store.createIndex('byDay', 'day', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbAvailable = false;
        reject(request.error || new Error('Não foi possível abrir o armazenamento diário.'));
      };
    });
    return dbPromise;
  }
  function requestValue(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function clearDailyFiles() {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').clear();
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  function baseState() {
    return { day: currentDay, pcd: false, segmentation: false, prioritization: false };
  }
  function state() {
    try {
      const raw = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
      if (!raw || raw.day !== currentDay) return baseState();
      return Object.assign(baseState(), raw);
    } catch (_) { return baseState(); }
  }
  function writeState(next) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(Object.assign(baseState(), next, { day: currentDay }))); }
    catch (_) {}
    renderFlow();
  }
  function notify(message, tone) {
    const el = document.getElementById('dwsDailyWorkflowNotice');
    if (!el) return;
    el.textContent = message;
    el.className = 'dws-dwf-notice ' + (tone || 'info') + ' show';
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => el.classList.remove('show'), 6500);
  }

  async function checkDay() {
    const today = localDay();
    if (today === currentDay) return false;
    currentDay = today;
    try { localStorage.removeItem(STATE_KEY); localStorage.removeItem(MATRIX_KEY); localStorage.setItem(DAY_KEY, currentDay); } catch (_) {}
    try { await clearDailyFiles(); } catch (error) { console.warn('[DWS workflow] limpeza diária:', error); }
    document.querySelectorAll('input[type="file"]').forEach(input => {
      if (input.files && input.files.length) {
        input.value = '';
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
      delete input.dataset.dwfRestored;
    });
    window.dispatchEvent(new CustomEvent('dws:daily-workflow-day-changed', { detail: { day: currentDay } }));
    try {
      const ui = JSON.parse(localStorage.getItem('dws_ui_state_v1') || '{}') || {};
      ui.view = 'pcd-mapa'; ui.scrollY = 0;
      localStorage.setItem('dws_ui_state_v1', JSON.stringify(ui));
    } catch (_) {}
    notify('Virou o dia. Os arquivos operacionais e as etapas anteriores foram apagados. Comece novamente pelo PCD.', 'warn');
    setTimeout(() => { try { window.location.reload(); } catch (_) {} }, 350);
    renderFlow();
    return true;
  }
  try {
    const storedDay = localStorage.getItem(DAY_KEY);
    if (storedDay !== currentDay) {
      initialDayChanged = true;
      localStorage.setItem(DAY_KEY, currentDay);
      localStorage.removeItem(STATE_KEY);
      localStorage.removeItem(MATRIX_KEY);
      try {
        const ui = JSON.parse(localStorage.getItem('dws_ui_state_v1') || '{}') || {};
        ui.view = 'pcd-mapa'; ui.scrollY = 0;
        localStorage.setItem('dws_ui_state_v1', JSON.stringify(ui));
      } catch (_) {}
      initialCleanup = clearDailyFiles().catch(error => console.warn('[DWS workflow] limpeza inicial:', error));
    }
  } catch (_) {}

  function inputKey(input) {
    const viewId = input.closest('.view')?.id || 'global';
    if (input.id) return viewId + '|id:' + input.id;
    if (input.name) return viewId + '|name:' + input.name;
    if (!input.dataset.dwfKey) {
      const label = input.closest('label');
      const heading = input.closest('section,form,article')?.querySelector('h1,h2,h3,strong');
      const hint = normalize((label && label.textContent) || (heading && heading.textContent) || input.accept || 'arquivo');
      input.dataset.dwfKey = 'auto:' + viewId + ':' + hint;
    }
    return viewId + '|' + input.dataset.dwfKey;
  }
  function shouldSkipInput(input) {
    return !input || input.type !== 'file' || input.dataset.dwfExclude === '1';
  }
  function findSteps() {
    const buttons = Array.from(document.querySelectorAll('.nav button[data-view]'));
    const describe = button => normalize([
      button.dataset.view, button.getAttribute('title'), button.getAttribute('aria-label'), button.textContent
    ].filter(Boolean).join(' '));
    const pcd = buttons.find(b => b.dataset.view === 'pcd-mapa' || /pcd mapa/.test(describe(b)));
    const segment = buttons.find(b => /segment/.test(describe(b)) || /(^| )seg( |$)/.test(describe(b)));
    const priority = buttons.find(b => /priori/.test(describe(b)) || /(^| )(priority|prio)( |$)/.test(describe(b)));
    return { buttons, pcd, segment, priority };
  }
  function stageForInput(input) {
    const id = normalize(input.id + ' ' + (input.closest('.view')?.id || ''));
    if (id.includes('pcd mapa') || id.includes('pcdmcsv') || id.includes('pcdmpdf') || id.includes('pcdmmatrix')) return 'pcd';
    const steps = findSteps();
    const segment = steps.segment;
    const view = input.closest('.view');
    if (id.includes('segment')) return 'segmentation';
    if (segment && view && view.id === segment.dataset.view) return 'segmentation';
    return null;
  }
  function invalidate(stage) {
    const s = state();
    if (stage === 'pcd') {
      s.pcd = false; s.segmentation = false; s.prioritization = false;
    } else if (stage === 'segmentation') {
      s.segmentation = false; s.prioritization = false;
    }
    writeState(s);
  }

  async function saveInputFiles(input, filesSnapshot) {
    if (shouldSkipInput(input)) return;
    const files = Array.isArray(filesSnapshot) ? filesSnapshot : Array.from(input.files || []);
    await checkDay();
    const key = inputKey(input);
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      const store = tx.objectStore('files');
      const cursor = store.index('byDayInput').openCursor(IDBKeyRange.only([currentDay, key]));
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (c) { c.delete(); c.continue(); }
        else {
          files.forEach((file, i) => store.put({
            key: currentDay + '|' + key + '|' + i,
            day: currentDay,
            inputKey: key,
            index: i,
            name: file.name,
            type: file.type || 'application/octet-stream',
            lastModified: file.lastModified || Date.now(),
            size: file.size,
            blob: file
          }));
        }
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error('Não foi possível salvar os arquivos do dia.'));
      tx.onabort = () => reject(tx.error || new Error('Salvamento dos arquivos foi cancelado.'));
    });
  }
  async function restoreInput(input) {
    if (shouldSkipInput(input) || input.files?.length || input.dataset.dwfRestored === '1') return;
    await initialCleanup;
    await checkDay();
    const db = await openDB();
    const key = inputKey(input);
    const records = await requestValue(db.transaction('files', 'readonly')
      .objectStore('files').index('byDayInput').getAll(IDBKeyRange.only([currentDay, key])));
    if (!records || !records.length || input.files?.length || !input.isConnected) return;
    const transfer = new DataTransfer();
    records.sort((a, b) => a.index - b.index).forEach(record => {
      transfer.items.add(new File([record.blob], record.name, {
        type: record.type, lastModified: record.lastModified
      }));
    });
    input.files = transfer.files;
    input.dataset.dwfRestored = '1';
    input.dataset.dwfRestoring = '1';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(() => { delete input.dataset.dwfRestoring; }, 0);
    window.dispatchEvent(new CustomEvent('dws:daily-file-restored', {
      detail: { inputId: input.id || '', inputKey: key, count: records.length, day: currentDay }
    }));
    if (input.id === 'pcdmCsv' || input.id === 'pcdmPdf') schedulePcdRecovery();
  }
  async function restoreAll() {
    if (restoreScheduled) return;
    restoreScheduled = true;
    try {
      await initialCleanup;
      await checkDay();
      const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
      await Promise.all(inputs.map(input => restoreInput(input).catch(error => {
        console.warn('[DWS workflow] não foi possível restaurar', input.id, error);
      })));
      schedulePcdRecovery();
    } catch (error) {
      dbAvailable = false;
      notify('A persistência diária não ficou disponível neste navegador. Os arquivos continuarão temporários nesta sessão.', 'warn');
      console.warn('[DWS workflow] restauração:', error);
    } finally {
      restoreScheduled = false;
    }
  }
  function schedulePcdRecovery() {
    if (pcdRecoveryScheduled) return;
    pcdRecoveryScheduled = true;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      const csv = document.getElementById('pcdmCsv');
      const pdf = document.getElementById('pcdmPdf');
      const button = document.getElementById('pcdmProcess');
      if (csv?.files?.length && pdf?.files?.length && button && !button.disabled) {
        clearInterval(timer);
        window.__DWS_PCD_AUTO_RESTORED__ = true;
        button.click();
        setTimeout(() => { pcdRecoveryScheduled = false; }, 1800);
      } else if (attempts >= 40) {
        clearInterval(timer);
        pcdRecoveryScheduled = false;
      }
    }, 500);
  }

  function reorderNavigation() {
    const steps = findSteps();
    if (!steps.pcd || !steps.segment || !steps.priority) return false;
    const trio = [steps.pcd, steps.segment, steps.priority];
    if (new Set(trio.map(button => button.parentElement)).size !== 1) return false;
    const parent = steps.pcd.parentElement;
    const all = Array.from(parent.children);
    const first = Math.min(...trio.map(button => all.indexOf(button)).filter(i => i >= 0));
    const anchor = parent.children[first] || null;
    parent.insertBefore(steps.pcd, anchor);
    parent.insertBefore(steps.segment, steps.pcd.nextSibling);
    parent.insertBefore(steps.priority, steps.segment.nextSibling);
    new Map([[steps.pcd, '01'], [steps.segment, '02'], [steps.priority, '03']]).forEach((label, button) => {
      let number = button.querySelector(':scope > .dws-dwf-nav-number');
      if (!number) {
        number = document.createElement('span');
        number.className = 'dws-dwf-nav-number';
        number.setAttribute('aria-hidden', 'true');
        button.insertBefore(number, button.firstChild);
      }
      number.textContent = label;
      button.classList.add('dws-dwf-nav-step');
    });
    return true;
  }
  function activeStep() {
    const steps = findSteps();
    const active = steps.buttons.find(button => button.classList.contains('active'));
    if (active === steps.pcd) return 'pcd';
    if (active === steps.segment) return 'segmentation';
    if (active === steps.priority) return 'prioritization';
    return '';
  }
  function stepForButton(button) {
    const steps = findSteps();
    if (button === steps.pcd) return 'pcd';
    if (button === steps.segment) return 'segmentation';
    if (button === steps.priority) return 'prioritization';
    return '';
  }
  function allowed(step, s) {
    if (step === 'pcd') return true;
    if (step === 'segmentation') return !!s.pcd;
    if (step === 'prioritization') return !!s.pcd && !!s.segmentation;
    return true;
  }

  function ensureFlowCard() {
    if (document.getElementById(FLOW_ID)) return;
    const firstView = document.querySelector('.view');
    if (!firstView || !firstView.parentElement) return;
    const card = document.createElement('section');
    card.id = FLOW_ID;
    card.innerHTML =
      '<div class="dws-dwf-top"><div><strong>Fluxo diário de roteirização</strong><span id="dwsDailyWorkflowDate"></span></div><span class="dws-dwf-storage" id="dwsDailyWorkflowStorage">Salvamento local ativo</span></div>' +
      '<div class="dws-dwf-steps">' +
        '<div class="dws-dwf-step" data-step="pcd"><span class="dws-dwf-index">01</span><span><b>PCD / MAPA</b><small id="dwsDwfPcd">Aguardando processamento</small></span><i></i></div>' +
        '<div class="dws-dwf-connector"></div>' +
        '<div class="dws-dwf-step" data-step="segmentation"><span class="dws-dwf-index">02</span><span><b>Segmentação</b><small id="dwsDwfSeg">Aguardando PCD</small></span><i></i></div>' +
        '<div class="dws-dwf-connector"></div>' +
        '<div class="dws-dwf-step" data-step="prioritization"><span class="dws-dwf-index">03</span><span><b>Priorização</b><small id="dwsDwfPriority">Aguardando PCD e segmentação</small></span><i></i></div>' +
      '</div>' +
      '<div class="dws-dwf-footer"><span id="dwsDailyWorkflowNotice" class="dws-dwf-notice"></span><button type="button" id="dwsConfirmSegmentation" disabled>Confirmar segmentação concluída</button></div>';
    firstView.parentElement.insertBefore(card, firstView);
    document.getElementById('dwsConfirmSegmentation').addEventListener('click', () => {
      if (activeStep() !== 'segmentation') {
        notify('Abra a etapa Segmentação antes de confirmá-la.', 'warn');
        return;
      }
      const s = state();
      if (!s.pcd) {
        notify('Conclua primeiro o processamento PCD/MAPA.', 'warn');
        return;
      }
      s.segmentation = true;
      s.prioritization = false;
      writeState(s);
      notify('Segmentação confirmada. A etapa Priorização está liberada.', 'success');
    });
  }
  function installStyles() {
    if (document.getElementById('dwsDailyWorkflowStyles')) return;
    const style = document.createElement('style');
    style.id = 'dwsDailyWorkflowStyles';
    style.textContent = [
      '#dwsDailyWorkflow{margin:0 0 16px;padding:13px 16px;border:1px solid #29465f;border-radius:12px;background:linear-gradient(135deg,#10283d,#0b1d2e);color:#eaf2fb;box-shadow:0 6px 20px rgba(0,0,0,.10)}',
      '#dwsDailyWorkflow .dws-dwf-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}',
      '#dwsDailyWorkflow .dws-dwf-top>div{display:flex;align-items:baseline;gap:9px;flex-wrap:wrap}',
      '#dwsDailyWorkflow .dws-dwf-top strong{font-size:12px;font-weight:800}',
      '#dwsDailyWorkflow .dws-dwf-top span{font-size:10px;color:#9db5c9}',
      '#dwsDailyWorkflow .dws-dwf-storage{white-space:nowrap}',
      '#dwsDailyWorkflow .dws-dwf-steps{display:flex;align-items:stretch;gap:8px}',
      '#dwsDailyWorkflow .dws-dwf-step{display:flex;align-items:center;gap:9px;flex:1;min-width:0;padding:9px 10px;border:1px solid #29465f;border-radius:9px;background:rgba(5,20,33,.42);opacity:.72}',
      '#dwsDailyWorkflow .dws-dwf-step.done{opacity:1;border-color:#34765f;background:rgba(34,104,78,.16)}',
      '#dwsDailyWorkflow .dws-dwf-step.active{opacity:1;border-color:#4d8cb0;background:rgba(37,97,135,.18)}',
      '#dwsDailyWorkflow .dws-dwf-index{display:grid;place-items:center;flex:0 0 27px;height:27px;border-radius:8px;background:#1b3b55;color:#c6e7f8;font-size:10px;font-weight:900}',
      '#dwsDailyWorkflow .dws-dwf-step.done .dws-dwf-index{background:#246349;color:#c9f3df}',
      '#dwsDailyWorkflow .dws-dwf-step>span:nth-child(2){display:flex;flex-direction:column;gap:3px;min-width:0}',
      '#dwsDailyWorkflow .dws-dwf-step b{font-size:10px;white-space:nowrap}',
      '#dwsDailyWorkflow .dws-dwf-step small{font-size:9px;color:#9fb5c8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#dwsDailyWorkflow .dws-dwf-connector{height:1px;flex:0 0 12px;align-self:center;background:#3b5971}',
      '#dwsDailyWorkflow .dws-dwf-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px}',
      '#dwsDailyWorkflow .dws-dwf-notice{display:none;font-size:10px;line-height:1.45;color:#e3c68b}',
      '#dwsDailyWorkflow .dws-dwf-notice.show{display:block}',
      '#dwsDailyWorkflow .dws-dwf-notice.success{color:#8fe0c0}',
      '#dwsDailyWorkflow .dws-dwf-notice.warn{color:#e3c68b}',
      '#dwsDailyWorkflow #dwsConfirmSegmentation{border:1px solid #33765e;background:#163d32;color:#c8f0df;border-radius:8px;padding:7px 10px;font-size:10px;font-weight:750;cursor:pointer}',
      '#dwsDailyWorkflow #dwsConfirmSegmentation:disabled{display:none}',
      '.dws-dwf-nav-number{display:inline-grid;place-items:center;flex:0 0 22px;width:22px;height:22px;border-radius:6px;background:rgba(77,142,181,.16);color:#a8d4ec;font-size:9px;font-weight:900;margin-right:3px}',
      '.nav button.dws-dwf-nav-step{display:flex;align-items:center;gap:8px}',
      '@media(max-width:850px){#dwsDailyWorkflow .dws-dwf-steps{flex-direction:column;gap:6px}#dwsDailyWorkflow .dws-dwf-connector{display:none}#dwsDailyWorkflow .dws-dwf-footer{align-items:flex-start;flex-direction:column}}'
    ].join('');
    document.head.appendChild(style);
  }
  async function refreshStorageLabel() {
    const el = document.getElementById('dwsDailyWorkflowStorage');
    if (!el) return;
    try {
      const db = await openDB();
      const count = await requestValue(db.transaction('files', 'readonly').objectStore('files').count());
      el.textContent = count ? count + ' arquivo(s) salvos neste navegador até virar o dia' : 'Arquivos do dia serão salvos neste navegador';
    } catch (_) {
      el.textContent = 'Persistência local indisponível';
    }
  }
  function renderFlow() {
    ensureFlowCard();
    const card = document.getElementById(FLOW_ID);
    if (!card) return;
    const s = state();
    const active = activeStep();
    document.getElementById('dwsDailyWorkflowDate').textContent = currentDay;
    document.getElementById('dwsDwfPcd').textContent = s.pcd ? 'Processado neste dia' : 'Aguardando processamento';
    document.getElementById('dwsDwfSeg').textContent = s.segmentation ? 'Concluída neste dia' : s.pcd ? 'Aguardando confirmação' : 'Bloqueada até concluir PCD';
    document.getElementById('dwsDwfPriority').textContent = s.prioritization ? 'Acessada neste dia' : s.segmentation ? 'Liberada' : 'Aguardando PCD e segmentação';
    card.querySelectorAll('.dws-dwf-step').forEach(el => {
      const step = el.dataset.step;
      el.classList.toggle('done', !!s[step]);
      el.classList.toggle('active', active === step);
    });
    const confirm = document.getElementById('dwsConfirmSegmentation');
    if (confirm) {
      confirm.disabled = !(active === 'segmentation' && s.pcd && !s.segmentation);
      confirm.textContent = s.segmentation ? 'Segmentação confirmada' : 'Confirmar segmentação concluída';
    }
    refreshStorageLabel();
  }
  function enforceNavigation(event) {
    const button = event.target.closest && event.target.closest('.nav button[data-view]');
    if (!button) return;
    const step = stepForButton(button);
    if (!step) return;
    const s = state();
    if (!allowed(step, s)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      if (step === 'segmentation') notify('A Segmentação só será liberada depois de processar e validar o PCD/MAPA.', 'warn');
      else notify('A Priorização só será liberada depois de concluir o PCD e confirmar a Segmentação.', 'warn');
      return;
    }
    if (step === 'prioritization') {
      s.prioritization = true;
      writeState(s);
    }
    setTimeout(renderFlow, 0);
  }

  document.addEventListener('click', enforceNavigation, true);
  document.addEventListener('change', event => {
    const input = event.target;
    if (shouldSkipInput(input) || input.dataset.dwfRestoring === '1') return;
    const filesSnapshot = Array.from(input.files || []);
    const stage = stageForInput(input);
    if (stage) invalidate(stage);
    saveInputFiles(input, filesSnapshot).then(refreshStorageLabel).catch(error => {
      console.warn('[DWS workflow] não foi possível guardar arquivo:', error);
      notify('Não foi possível guardar um arquivo para reutilização após atualizar a página. Verifique o espaço disponível no navegador.', 'warn');
    });
  }, true);
  document.addEventListener('click', () => setTimeout(renderFlow, 0), true);
  window.addEventListener('dws:pcd-ready', event => {
    const detail = event.detail || {};
    if (Number(detail.pending || 0) > 0) {
      notify('PCD processado com ' + Number(detail.pending) + ' rota(s) sem vínculo de frota ou mapa. Corrija essas pendências antes de liberar a Segmentação.', 'warn');
      return;
    }
    const s = state();
    s.pcd = true;
    writeState(s);
    if (Number(detail.warningCount || 0) > 0) {
      notify('PCD processado sem pendências de vínculo. Há alertas para revisão, mas a Segmentação está liberada.', 'success');
    } else {
      notify('PCD/MAPA processado. A etapa Segmentação está liberada.', 'success');
    }
  });
  window.addEventListener('dws:pcd-invalidated', () => invalidate('pcd'));
  window.addEventListener('storage', event => {
    if (event.key === DAY_KEY && event.newValue && event.newValue !== currentDay) checkDay();
    if (event.key === STATE_KEY) renderFlow();
  });
  window.addEventListener('focus', () => { checkDay().then(restoreAll); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkDay().then(restoreAll);
  });
  setInterval(() => checkDay(), 60000);

  function boot() {
    installStyles();
    ensureFlowCard();
    reorderNavigation();
    const observer = new MutationObserver(() => {
      ensureFlowCard();
      reorderNavigation();
      Array.from(document.querySelectorAll('input[type="file"]')).forEach(input => {
        if (!input.files?.length && input.dataset.dwfRestored !== '1') {
          restoreInput(input).catch(error => console.warn('[DWS workflow] restore input:', error));
        }
      });
    });
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    restoreAll().then(renderFlow);
  }
  if (initialDayChanged) {
    window.dispatchEvent(new CustomEvent('dws:daily-workflow-day-changed', { detail: { day: currentDay, initial: true } }));
    const openPcd = () => {
      if (typeof window.go === 'function') { try { window.go('pcd-mapa'); return true; } catch (_) {} }
      const button = document.querySelector('.nav button[data-view="pcd-mapa"]');
      if (button) { button.click(); return true; }
      return false;
    };
    if (!openPcd()) {
      let tries = 0;
      const timer = setInterval(() => { tries++; if (openPcd() || tries >= 50) clearInterval(timer); }, 100);
    }
  }
  boot();
  console.info('[DWS workflow] Fluxo diário PCD → Segmentação → Priorização ativo.');
  window.DWSWorkflow = {
    mark: stage => {
      const s = state();
      if (stage === 'pcd') s.pcd = true;
      else if (stage === 'segmentation' && s.pcd) s.segmentation = true;
      else if (stage === 'prioritization' && s.pcd && s.segmentation) s.prioritization = true;
      writeState(s);
    },
    invalidate,
    state,
    notify
  };
})();