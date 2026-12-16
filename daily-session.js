(function () {
  'use strict';
  if (window.__DWS_DAILY_SESSION_V1__) return;
  window.__DWS_DAILY_SESSION_V1__ = true;

  const DB_NAME = 'dws-daily-session-v1';
  const STORE = 'records';
  let today = localDate();
  let dbPromise = null;
  let restoreObserver = null;
  let restoreTimer = null;
  let autoPcdTriggered = false;
  let toastTimer = null;
  let restoreBusy = false;
  const restoring = new Set();
  const restoredIds = new Set();

  function localDate() {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }

  function notify(message, tone) {
    if (!document.body) return;
    let el = document.getElementById('dwsDailySessionNotice');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dwsDailySessionNotice';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99999;max-width:min(420px,calc(100vw - 36px));padding:10px 14px;border:1px solid #31516d;border-radius:10px;background:#0c2032;color:#dceaf7;font:12px/1.45 Segoe UI,Arial,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.28);opacity:0;transform:translateY(6px);transition:opacity .18s,transform .18s;pointer-events:none;';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.style.borderColor = tone === 'error' ? '#9b4a54' : tone === 'success' ? '#327960' : '#31516d';
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
    }, 4200);
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('Este navegador não disponibiliza armazenamento local para os arquivos do dia.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        const database = req.result;
        if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: 'key' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Não foi possível abrir o histórico local do dia.')); };
      req.onblocked = function () { reject(new Error('O armazenamento do painel está bloqueado por outra aba.')); };
    });
    return dbPromise;
  }

  function transactionDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = resolve;
      tx.onerror = function () { reject(tx.error || new Error('Falha ao salvar o histórico do dia.')); };
      tx.onabort = function () { reject(tx.error || new Error('Gravação do histórico cancelada.')); };
    });
  }

  async function getAllRecords() {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function putRecord(record) {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    await transactionDone(tx);
  }

  async function deleteRecord(key) {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    await transactionDone(tx);
  }

  async function clearOldDays() {
    const records = await getAllRecords();
    const stale = records.filter(function (r) { return r.date !== today; });
    if (!stale.length) return 0;
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    stale.forEach(function (r) { store.delete(r.key); });
    await transactionDone(tx);
    return stale.length;
  }

  async function saveInput(input) {
    const id = input && input.id;
    if (!id || restoring.has(id)) return;
    const files = Array.from(input.files || []);
    const key = 'file:' + id;
    if (!files.length) {
      await deleteRecord(key);
      return;
    }
    const packed = files.map(function (file) {
      const type = file.type || 'application/octet-stream';
      return {
        name: file.name,
        type: type,
        lastModified: file.lastModified || Date.now(),
        blob: file.slice(0, file.size, type)
      };
    });
    await putRecord({ key: key, kind: 'files', inputId: id, date: today, files: packed, savedAt: Date.now() });
  }

  document.addEventListener('change', function (event) {
    const input = event.target;
    if (!input || input.tagName !== 'INPUT' || String(input.type).toLowerCase() !== 'file' || !input.id) return;
    if (restoring.has(input.id)) return;
    saveInput(input).then(function () {
      if (input.files && input.files.length) notify('Arquivo salvo neste navegador para continuar disponível durante o dia.', 'success');
    }).catch(function (error) {
      console.warn('Não foi possível guardar o arquivo do dia:', error);
      notify('Não consegui salvar este arquivo para depois da atualização. Verifique o espaço do navegador.', 'error');
    });
  }, true);

  function tryAutoProcessPCD() {
    if (autoPcdTriggered || !restoredIds.has('pcdmCsv') || !restoredIds.has('pcdmPdf')) return;
    const csv = document.getElementById('pcdmCsv');
    const pdf = document.getElementById('pcdmPdf');
    const process = document.getElementById('pcdmProcess');
    if (!csv || !pdf || !process || !csv.files.length || !pdf.files.length) return;
    autoPcdTriggered = true;
    setTimeout(function () {
      const button = document.getElementById('pcdmProcess');
      if (button && !button.disabled) {
        notify('Relatórios PCD/MAPA recuperados. Reprocessando a priorização do dia.', 'success');
        button.click();
      }
    }, 400);
  }

  async function restoreRecord(record) {
    const input = document.getElementById(record.inputId);
    if (!input) return false;
    if (input.files && input.files.length) {
      restoredIds.add(record.inputId);
      return true;
    }
    if (typeof DataTransfer !== 'function' || typeof File !== 'function') {
      notify('Seu navegador não permite restaurar arquivos automaticamente. Atualize o Edge para manter os envios do dia.', 'error');
      return true;
    }
    const transfer = new DataTransfer();
    for (const item of record.files || []) {
      const file = new File([item.blob], item.name, { type: item.type, lastModified: item.lastModified });
      transfer.items.add(file);
    }
    try {
      input.files = transfer.files;
      restoring.add(record.inputId);
      input.dispatchEvent(new Event('change', { bubbles: true }));
      restoring.delete(record.inputId);
      restoredIds.add(record.inputId);
      return true;
    } catch (error) {
      restoring.delete(record.inputId);
      console.warn('Falha ao restaurar arquivo:', record.inputId, error);
      notify('Não consegui restaurar automaticamente: ' + record.inputId + '. Selecione o arquivo novamente.', 'error');
      return true;
    }
  }

  async function restoreAvailableInputs(records) {
    const pending = new Map(records.map(function (r) { return [r.inputId, r]; }));
    async function attempt() {
      if (restoreBusy) return;
      restoreBusy = true;
      try {
        for (const [id, record] of Array.from(pending.entries())) {
          const done = await restoreRecord(record);
          if (done) pending.delete(id);
        }
        tryAutoProcessPCD();
        if (!pending.size && restoreObserver) {
          restoreObserver.disconnect();
          restoreObserver = null;
          clearTimeout(restoreTimer);
          window.__DWS_DAILY_RESTORE_COMPLETE__ = true;
          if (restoredIds.size) notify(restoredIds.size + ' arquivo(s) do dia recuperado(s) após a atualização.', 'success');
        }
      } finally {
        restoreBusy = false;
      }
    }
    await attempt();
    if (pending.size) {
      restoreObserver = new MutationObserver(function () {
        attempt().catch(function (error) { console.warn('Restauração do dia:', error); });
      });
      restoreObserver.observe(document.documentElement, { childList: true, subtree: true });
      restoreTimer = setTimeout(function () {
        if (restoreObserver) {
          restoreObserver.disconnect();
          restoreObserver = null;
          notify('Alguns arquivos salvos não foram localizados nesta tela. Abra o módulo correspondente ou selecione-os novamente.', 'error');
        }
      }, 20000);
    } else {
      window.__DWS_DAILY_RESTORE_COMPLETE__ = true;
    }
  }

  async function initialize() {
    try {
      const removed = await clearOldDays();
      if (removed) notify('Novo dia detectado. Os arquivos da operação anterior foram removidos.', 'success');
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(function () {});
      }
      const records = (await getAllRecords()).filter(function (r) {
        return r.date === today && r.kind === 'files' && r.inputId && Array.isArray(r.files) && r.files.length;
      });
      if (records.length) {
        notify('Recuperando os arquivos enviados hoje...', 'success');
        await restoreAvailableInputs(records);
      } else {
        window.__DWS_DAILY_RESTORE_COMPLETE__ = true;
      }
    } catch (error) {
      console.warn('Histórico diário indisponível:', error);
      notify('O salvamento diário está indisponível neste navegador. ' + (error.message || ''), 'error');
    }
  }

  let currentDate = today;
  setInterval(function () {
    const nextDate = localDate();
    if (nextDate === currentDate) return;
    currentDate = nextDate;
    today = nextDate;
    clearOldDays().catch(function (error) { console.warn('Limpeza de arquivos do dia:', error); });
    notify('A data mudou. Os arquivos da operação anterior foram encerrados.', 'success');
    setTimeout(function () { window.location.reload(); }, 900);
  }, 60000);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }

  window.__DWS_DAILY_SESSION__ = {
    get date() { return today; },
    async list() { return (await getAllRecords()).filter(function (r) { return r.date === today; }); }
  };
})();