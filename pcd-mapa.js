/* PCD/MAPA • Painel Roteirizador
   Ordena os relatórios pela coluna Número Rota, relaciona Mapa ↔ Placa pelo PDF
   e Placa ↔ Veículo pela matriz oficial. Não tenta adivinhar vínculos ausentes. */
(function () {
  'use strict';
  if (window.__DWS_PCD_MAPA__) return;
  window.__DWS_PCD_MAPA__ = true;

  const MATRIX_KEY = 'dws_pcd_mapa_vehicle_matrix_v2';
  // Lista oficial FIDELIZAÇÃO - DEZEMBRO (FROTA -> PLACA).
  // REC0004 não consta nesta relação e, por isso, deve ser sinalizada como não autorizada.
  const DEFAULT_MATRIX_TEXT = [
    'KXC2589=131','LRN5575=189','LRN5576=190','KQS7970=209','LTN6078=213',
    'LTN6079=214','LTN6080=215','LTN6082=216','KRG5262=220','LSC8378=221',
    'LSC8379=222','LSC8381=224','KRS5434=237','KRS5435=238','KRS5436=239',
    'LST7659=240','LSV7666=241','KRT6127=242','LSU8274=243','LRG4205=250',
    'LRG4206=251','LRG4207=252','KXQ6273=253','KPY7678=254','KYN9082=259',
    'LTG9844=260','LTG9845=261','LUJ9A05=276','LUK3A78=277','LTZ9E34=278',
    'LUT7F48=280','RKI4A72=284','RJQ3I20=285','RJB3I51=286','RKC4B73=287',
    'RIU3I39=288','RJM5A12=291','RJM5A09=292','RKE5B86=293','RJV5I40=294',
    'RKM7D29=296','RKC9H60=300','RKH9B60=301','RKF9A88=302','SRI1H67=307',
    'SQW5J04=308','LRP7842=205','LRP7845=207','LRP7846=208','LUH8J92=279',
    'LSC8380=223'
  ];
  const DEFAULT_MATRIX = new Map(DEFAULT_MATRIX_TEXT.map(function (x) {
    const p = x.split('=');
    return [p[0], p[1]];
  }));

  let matrix = loadSavedMatrix() || new Map(DEFAULT_MATRIX);
  let csvFile = null;
  let pdfFile = null;
  let result = null;
  let activeTab = 'pcd';
  let matinalAssignments = new Map();
  let matinalAssignmentsByVehicle = new Map();
  let matinalScaleMonth = '';
  let matinalScaleFound = false;
  let matinalScaleSource = '';

  function norm(v) {
    return String(v == null ? '' : v).replace(/^\uFEFF/, '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }
  function clean(v) { return String(v == null ? '' : v).replace(/^\uFEFF/, '').trim(); }
  function plateKey(v) { return clean(v).toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  function splitRouteNames(value) {
    const source = Array.isArray(value) ? value.join(' / ') : String(value == null ? '' : value);
    const seen = new Set();
    return source.split(/[\/;|_\r\n]+/).map(function (part) { return clean(part); })
      .filter(Boolean).filter(function (part) {
        const key = norm(part);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }
  function routeIdentity(routeName, maps, sourceRow) {
    const parts = splitRouteNames(routeName).map(norm);
    const ids = (maps || []).map(function (x) { return clean(x.map || x.map_id).replace(/\D/g,''); }).filter(Boolean).sort();
    return parts.join(' / ') + (ids.length ? ' :: MAP ' + ids.join(',') : ' :: ROW ' + String(sourceRow || 'N/D'));
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]);
    });
  }
  function numberBR(v) {
    let s = clean(v).replace(/\s/g, '').replace(/R\$/gi, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    const n = Number(s.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  function durationParts(v) {
    const s = clean(v);
    const m = s.match(/^(\d{1,3}):([0-5]?\d):([0-5]?\d)$/);
    if (m) return { h:Number(m[1]), m:Number(m[2]), s:Number(m[3]), text:s };
    const d = s.match(/^(\d{1,3}):([0-5]?\d)$/);
    if (d) return { h:Number(d[1]), m:Number(d[2]), s:0, text:s + ':00' };
    return { h:0, m:0, s:0, text:s };
  }
  function durationExcel(v) {
    const d = durationParts(v);
    return d.h / 24 + d.m / 1440 + d.s / 86400;
  }
  function parseOperationDate(value) {
    const numeric = typeof value === 'number' ? value : (/^\d{5}(?:\.0+)?$/.test(clean(value)) ? Number(value) : null);
    if (numeric != null && Number.isFinite(numeric) && numeric > 20000 && numeric < 80000) {
      const date = new Date(Date.UTC(1899,11,30) + Math.round(numeric) * 86400000);
      return date.toISOString().slice(0,10);
    }
    const source = clean(value);
    if (!source) return '';
    let m = source.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](20\d{2})(?:\D|$)/);
    if (m) return m[3] + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0');
    m = source.match(/^(20\d{2})-(\d{2})-(\d{2})(?:\D|$)/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return '';
  }

  function dateFromFileName(fileName) {
    const source = clean(fileName);
    let m = source.match(/(?:^|\D)(\d{1,2})[._\-](\d{1,2})[._\-](20\d{2})(?:\D|$)/);
    if (m) return {date:m[3] + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0'),source:'nome do arquivo'};
    m = source.match(/(?:^|\D)(20\d{2})-(\d{2})-(\d{2})(?:\D|$)/);
    if (m) return {date:m[1] + '-' + m[2] + '-' + m[3],source:'nome do arquivo'};
    return {date:'',source:'',reason:'O CSV não informa Data Roteiro e o nome do arquivo não contém uma data reconhecível.'};
  }

  function resolveOperationDate(routes, csvFileName, pdfFileName) {
    const raw = (routes || []).map(function (row) { return clean(row.date); }).filter(Boolean);
    if (raw.length) {
      const parsed = raw.map(parseOperationDate);
      if (parsed.some(function (date) { return !date; })) {
        return {date:'',source:'',reason:'Há valores de Data Roteiro que não puderam ser interpretados.'};
      }
      const unique = Array.from(new Set(parsed));
      if (unique.length !== 1) {
        return {date:'',source:'',reason:'O CSV contém mais de uma Data Roteiro. Separe os dias antes de gravar o histórico.'};
      }
      return {date:unique[0],source:'Data Roteiro',reason:''};
    }
    const csvNameDate = dateFromFileName(csvFileName);
    if (csvNameDate.date) return csvNameDate;
    const pdfNameDate = dateFromFileName(pdfFileName);
    if (pdfNameDate.date) return pdfNameDate;
    return {date:'',source:'',reason:'O CSV não informa Data Roteiro e nenhum dos dois nomes de arquivo contém uma data reconhecível.'};
  }

  function manausTodayISO() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'
    }).formatToParts(new Date());
    const get = function (name) { return parts.find(function (part) { return part.type === name; })?.value || ''; };
    return get('year') + '-' + get('month') + '-' + get('day');
  }
  function addISODateDays(value, days) {
    const date = new Date(value + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0,10);
  }

  function parseCSV(input) {
    const s = String(input || '').replace(/^\uFEFF/, '');
    const first = s.split(/\r?\n/, 1)[0] || '';
    const counts = {';':0, ',':0, '\t':0};
    let quoted = false;
    for (let i = 0; i < first.length; i++) {
      if (first[i] === '"') {
        if (quoted && first[i+1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && Object.prototype.hasOwnProperty.call(counts, first[i])) counts[first[i]]++;
    }
    let delimiter = Object.keys(counts).sort(function (a,b) { return counts[b] - counts[a]; })[0];
    if (!counts[delimiter]) delimiter = ';';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let p = 0; p < s.length; p++) {
      const ch = s[p];
      if (ch === '"') {
        if (q && s[p+1] === '"') { cell += '"'; p++; }
        else q = !q;
      } else if (ch === delimiter && !q) {
        row.push(cell); cell = '';
      } else if ((ch === '\n' || ch === '\r') && !q) {
        if (ch === '\r' && s[p+1] === '\n') p++;
        row.push(cell); cell = '';
        if (row.some(function (x) { return clean(x) !== ''; })) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(function (x) { return clean(x) !== ''; })) rows.push(row);
    return rows;
  }
  function findCol(headers, names) {
    const h = headers.map(norm);
    for (const name of names) {
      const i = h.indexOf(norm(name));
      if (i >= 0) return i;
    }
    return -1;
  }
  function timeOfDay(value) {
    const s = clean(value);
    if (!s) return '';
    const m = s.match(/(?:^|[ T])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:[.,]\d+)?(?:\s*(?:Z|[+-]\d{2}:?\d{2}))?$/i);
    if (m) return m[1].padStart(2,'0') + ':' + m[2];
    const direct = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    return direct ? direct[1].padStart(2,'0') + ':' + direct[2] : '';
  }

  function parseRoutes(csvText) {
    const rows = parseCSV(csvText);
    if (rows.length < 2) throw new Error('O CSV não contém rotas para processar.');
    const headers = rows[0].map(clean);
    const c = {
      route:findCol(headers,['Número Rota','Numero Rota','Nº Rota','Num Rota','Número da Rota']),
      plate:findCol(headers,['Placa','Veículo Placa','Placa Veículo']),
      routeName:findCol(headers,['Nome Rota','Rotas','Rota','Nome']),
      routeExtra:findCol(headers,['Outras Rotas','Rota Adicional','Rotas Adicionais','Rota 2']),
      vehicleType:findCol(headers,['Tipo Veículo','Tipo Veiculo','Tipo de Veículo','Tipo de Veiculo','Veículo','Classificação Veículo']),
      driver:findCol(headers,['Motorista','Nome Motorista']),
      duration:findCol(headers,['Tempo em Rota (HH:MM:SS)','Tempo em Rota']),
      arrival:findCol(headers,['Fim da Rota','Previsão de Chegada','Previsão Chegada','Prev. Cheg','Hora Fim']),
      km:findCol(headers,['Distância (km)','Distancia (km)','KM']),
      volume:findCol(headers,['Capacidade Utilizada','Volume','Volume Utilizado']),
      deliveries:findCol(headers,['Quantidade Entregas','Quantidade de Entregas','Número de Entregas','Numero de Entregas','Nº Entregas','Nº de Entregas','Quant. Entregas','Qtd. Entregas','Quantidade Paradas','Quantidade de Paradas','Quant. Par']),
      date:findCol(headers,['Data Roteiro'])
    };
    const required = ['route','routeName'];
    const missing = required.filter(function (k) { return c[k] < 0; });
    if (missing.length) throw new Error('Não encontrei as colunas obrigatórias Número Rota e Nome Rota. A placa é usada somente para vincular mapas e veículo; a rota continua sendo priorizada mesmo sem placa associada.');
    const out = [];
    rows.slice(1).forEach(function (r, i) {
      const routeValue = clean(r[c.route]);
      const plate = plateKey(r[c.plate]);
      if (!routeValue) return;
      const routeNumber = Number(routeValue.replace(/[^\d.-]/g,'').replace(',', '.'));
      if (!Number.isFinite(routeNumber)) return;
      out.push({
        routeNumber:routeNumber,
        routeLabel:routeValue,
        plate:plate,
        routeName:[c.routeName >= 0 ? clean(r[c.routeName]) : '',c.routeExtra >= 0 ? clean(r[c.routeExtra]) : ''].filter(Boolean).join(' / '),
        routeSegments:splitRouteNames([c.routeName >= 0 ? clean(r[c.routeName]) : '',c.routeExtra >= 0 ? clean(r[c.routeExtra]) : ''].filter(Boolean).join(' / ')),
        vehicleType:c.vehicleType >= 0 ? clean(r[c.vehicleType]) : '',
        driver:c.driver >= 0 ? clean(r[c.driver]) : '',
        duration:c.duration >= 0 ? clean(r[c.duration]) : '',
        arrival:c.arrival >= 0 ? timeOfDay(r[c.arrival]) : '',
        km:c.km >= 0 ? numberBR(r[c.km]) : 0,
        volume:c.volume >= 0 ? numberBR(r[c.volume]) : 0,
        deliveries:c.deliveries >= 0 ? numberBR(r[c.deliveries]) : 0,
        date:c.date >= 0 ? clean(r[c.date]) : '',
        sourceRow:i + 2
      });
    });
    if (!out.length) throw new Error('Não encontrei linhas válidas com Número Rota e Placa.');
    out.sort(function (a,b) { return a.routeNumber - b.routeNumber || a.routeName.localeCompare(b.routeName,'pt-BR'); });
    return out;
  }

  async function loadScript(src, test) {
    if (test()) return;
    const existing = Array.from(document.scripts).find(function (s) { return s.src === src; });
    if (existing) {
      await new Promise(function (resolve, reject) {
        existing.addEventListener('load',resolve,{once:true});
        existing.addEventListener('error',reject,{once:true});
      });
      if (test()) return;
      throw new Error('Não foi possível inicializar a biblioteca necessária.');
    }
    await new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = src; script.async = true;
      script.onload = resolve;
      script.onerror = function () { reject(new Error('Falha ao carregar uma biblioteca externa. Verifique a conexão e tente novamente.')); };
      document.head.appendChild(script);
    });
    if (!test()) throw new Error('A biblioteca foi carregada, mas não ficou disponível.');
  }
  async function ensurePDFJS() {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',function(){return !!window.pdfjsLib;});
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
  async function ensureXLSX() {
    await loadScript('https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js',function(){return !!window.XLSX;});
  }
  function joinBytes(parts) {
    var total = parts.reduce(function (sum, part) { return sum + part.length; }, 0);
    var out = new Uint8Array(total), offset = 0;
    parts.forEach(function (part) { out.set(part, offset); offset += part.length; });
    return out;
  }
  function uint32le(value) {
    var out = new Uint8Array(4);
    new DataView(out.buffer).setUint32(0, value >>> 0, true);
    return out;
  }
  function base64Bytes(value) {
    var binary = atob(value || ''), out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  function utf16leBytes(value) {
    var out = new Uint8Array(value.length * 2), view = new DataView(out.buffer);
    for (var i = 0; i < value.length; i++) view.setUint16(i * 2, value.charCodeAt(i), true);
    return out;
  }
  function hexBytes(value) {
    var out = new Uint8Array(value.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  async function sha512Bytes(value) {
    return new Uint8Array(await crypto.subtle.digest('SHA-512', value));
  }
  function readCompoundStreams(fileBytes) {
    var signature = [0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1];
    for (var s = 0; s < signature.length; s++) if (fileBytes[s] !== signature[s]) throw new Error('O arquivo não é um contêiner Office válido.');
    var view = new DataView(fileBytes.buffer, fileBytes.byteOffset, fileBytes.byteLength);
    var sectorSize = 1 << view.getUint16(30, true);
    var miniSectorSize = 1 << view.getUint16(32, true);
    var fatCount = view.getUint32(44, true);
    var directoryStart = view.getUint32(48, true);
    var miniCutoff = view.getUint32(56, true);
    var miniFatStart = view.getUint32(60, true);
    var miniFatCount = view.getUint32(64, true);
    var difatStart = view.getUint32(68, true);
    var difatCount = view.getUint32(72, true);
    var FREE = 0xffffffff, END = 0xfffffffe;
    function sector(id) {
      var offset = (id + 1) * sectorSize;
      if (offset < 0 || offset + sectorSize > fileBytes.length) throw new Error('A escala contém um setor Office inválido.');
      return fileBytes.subarray(offset, offset + sectorSize);
    }
    var fatSectorIds = [];
    for (var i = 0; i < 109; i++) {
      var sid = view.getUint32(76 + i * 4, true);
      if (sid !== FREE && sid !== END) fatSectorIds.push(sid);
    }
    var nextDifat = difatStart;
    for (var di = 0; di < difatCount && nextDifat !== FREE && nextDifat !== END; di++) {
      var difatBytes = sector(nextDifat), difatView = new DataView(difatBytes.buffer, difatBytes.byteOffset, difatBytes.byteLength);
      for (var dj = 0; dj < sectorSize / 4 - 1; dj++) {
        var fatSid = difatView.getUint32(dj * 4, true);
        if (fatSid !== FREE && fatSid !== END) fatSectorIds.push(fatSid);
      }
      nextDifat = difatView.getUint32(sectorSize - 4, true);
    }
    fatSectorIds = fatSectorIds.slice(0, fatCount);
    var fat = [];
    fatSectorIds.forEach(function (id) {
      var bytes = sector(id), dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (var j = 0; j < sectorSize / 4; j++) fat.push(dv.getUint32(j * 4, true));
    });
    function readChain(start, table, limit) {
      var parts = [], total = 0, seen = new Set(), current = start;
      var maxSize = typeof limit === 'number' && Number.isFinite(limit) ? limit : Infinity;
      while (current !== FREE && current !== END && current < table.length && !seen.has(current) && total < maxSize) {
        seen.add(current);
        var block = sector(current);
        parts.push(block); total += block.length;
        current = table[current];
      }
      if (Number.isFinite(maxSize) && total < maxSize) throw new Error('O arquivo oficial está incompleto ou corrompido.');
      var joined = joinBytes(parts);
      return Number.isFinite(maxSize) ? joined.subarray(0, maxSize) : joined;
    }
    var directory = readChain(directoryStart, fat);
    var directoryEntries = [];
    var decoder = new TextDecoder('utf-16le');
    for (var off = 0; off + 128 <= directory.length; off += 128) {
      var nameLength = new DataView(directory.buffer, directory.byteOffset + off, 128).getUint16(64, true);
      var entryView = new DataView(directory.buffer, directory.byteOffset + off, 128);
      var type = directory[off + 66];
      if (!type) continue;
      var name = nameLength >= 2 ? decoder.decode(directory.subarray(off, off + nameLength - 2)) : '';
      var start = entryView.getUint32(116, true);
      var size = entryView.getUint32(120, true);
      if (view.getUint16(26, true) >= 4) size += entryView.getUint32(124, true) * 4294967296;
      directoryEntries.push({ name:name, type:type, start:start, size:size });
    }
    var root = directoryEntries.find(function (entry) { return entry.type === 5; });
    if (!root) throw new Error('Não encontrei a raiz do arquivo oficial.');
    var miniFatBytes = miniFatCount ? readChain(miniFatStart, fat, miniFatCount * sectorSize) : new Uint8Array(0);
    var miniFat = [];
    var mfView = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
    for (var mi = 0; mi + 4 <= miniFatBytes.length; mi += 4) miniFat.push(mfView.getUint32(mi, true));
    var miniStream = root.size ? readChain(root.start, fat, root.size) : new Uint8Array(0);
    function readMiniChain(start, size) {
      var parts = [], total = 0, seen = new Set(), current = start;
      while (current !== FREE && current !== END && current < miniFat.length && !seen.has(current) && total < size) {
        seen.add(current);
        var miniOffset = current * miniSectorSize;
        parts.push(miniStream.subarray(miniOffset, miniOffset + miniSectorSize));
        total += miniSectorSize;
        current = miniFat[current];
      }
      if (total < size) throw new Error('Não foi possível ler os metadados protegidos da escala.');
      return joinBytes(parts).subarray(0, size);
    }
    var streams = {};
    directoryEntries.forEach(function (entry) {
      if (entry.type !== 2 || !entry.size) return;
      streams[entry.name] = entry.size >= miniCutoff
        ? readChain(entry.start, fat, entry.size)
        : readMiniChain(entry.start, entry.size);
    });
    return streams;
  }
  async function aesCbcDecryptWithoutPadding(key, iv, ciphertext) {
    if (!ciphertext.length) return new Uint8Array(0);
    if (ciphertext.length % 16) throw new Error('Bloco criptografado desalinhado.');
    var lastCipherBlock = ciphertext.subarray(ciphertext.length - 16);
    var paddingBlock = new Uint8Array(await crypto.subtle.encrypt(
      { name:'AES-CBC', iv:lastCipherBlock }, key, new Uint8Array(0)
    ));
    return new Uint8Array(await crypto.subtle.decrypt(
      { name:'AES-CBC', iv:iv }, key, joinBytes([ciphertext, paddingBlock])
    ));
  }
  async function decryptAgileOfficeFile(fileBytes, password) {
    if (!crypto || !crypto.subtle) throw new Error('Este navegador não oferece criptografia segura para abrir a escala protegida.');
    var streams = readCompoundStreams(fileBytes);
    var info = streams.EncryptionInfo, encryptedPackage = streams.EncryptedPackage;
    if (!info || !encryptedPackage || info.length < 9 || encryptedPackage.length < 24) {
      throw new Error('A escala não possui um pacote Office protegido compatível.');
    }
    var infoView = new DataView(info.buffer, info.byteOffset, info.byteLength);
    if (infoView.getUint16(0, true) !== 4 || infoView.getUint16(2, true) !== 4) {
      throw new Error('A escala usa um formato de proteção Office não compatível.');
    }
    var xmlText = new TextDecoder('utf-8').decode(info.subarray(8));
    var xml = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('Não foi possível ler os metadados de proteção da escala.');
    var nodes = Array.from(xml.getElementsByTagName('*'));
    var keyData = nodes.find(function (node) { return node.localName === 'keyData'; });
    var passwordKey = nodes.find(function (node) { return node.localName === 'encryptedKey'; });
    if (!keyData || !passwordKey) throw new Error('A escala não usa a proteção por senha esperada.');
    if (String(passwordKey.getAttribute('hashAlgorithm')).toUpperCase() !== 'SHA512' ||
        String(keyData.getAttribute('hashAlgorithm')).toUpperCase() !== 'SHA512' ||
        String(passwordKey.getAttribute('cipherAlgorithm')).toUpperCase() !== 'AES' ||
        String(keyData.getAttribute('cipherAlgorithm')).toUpperCase() !== 'AES') {
      throw new Error('A escala usa parâmetros de criptografia não suportados.');
    }
    var passwordSalt = base64Bytes(passwordKey.getAttribute('saltValue'));
    var spinCount = Number(passwordKey.getAttribute('spinCount'));
    if (!passwordSalt.length || !Number.isInteger(spinCount) || spinCount < 1 || spinCount > 1000000) {
      throw new Error('Os parâmetros de proteção da escala são inválidos.');
    }
    var h = await sha512Bytes(joinBytes([passwordSalt, utf16leBytes(password)]));
    for (var iteration = 0; iteration < spinCount; iteration++) {
      h = await sha512Bytes(joinBytes([uint32le(iteration), h]));
      if (iteration && iteration % 500 === 0) await new Promise(function (resolve) { setTimeout(resolve, 0); });
    }
    async function passwordKeyFor(blockKey) {
      var digest = await sha512Bytes(joinBytes([h, blockKey]));
      return digest.subarray(0, 32);
    }
    var iv = passwordSalt.subarray(0, 16);
    var encryptedVerifierInput = base64Bytes(passwordKey.getAttribute('encryptedVerifierHashInput'));
    var encryptedVerifierHash = base64Bytes(passwordKey.getAttribute('encryptedVerifierHashValue'));
    var encryptedKeyValue = base64Bytes(passwordKey.getAttribute('encryptedKeyValue'));
    var keyVerifierInput = await crypto.subtle.importKey('raw', await passwordKeyFor(hexBytes('fea7d2763b4b9e79')), { name:'AES-CBC' }, false, ['encrypt','decrypt']);
    var verifierInput = await aesCbcDecryptWithoutPadding(keyVerifierInput, iv, encryptedVerifierInput);
    var keyVerifierHash = await crypto.subtle.importKey('raw', await passwordKeyFor(hexBytes('d7aa0f6d3061344e')), { name:'AES-CBC' }, false, ['encrypt','decrypt']);
    var verifierHash = await aesCbcDecryptWithoutPadding(keyVerifierHash, iv, encryptedVerifierHash);
    var calculatedVerifierHash = await sha512Bytes(verifierInput);
    var validPassword = calculatedVerifierHash.length === verifierHash.length;
    for (var vi = 0; vi < calculatedVerifierHash.length && validPassword; vi++) {
      if (calculatedVerifierHash[vi] !== verifierHash[vi]) validPassword = false;
    }
    if (!validPassword) throw new Error('A senha informada não confere com a escala oficial.');
    var keyValueKey = await crypto.subtle.importKey('raw', await passwordKeyFor(hexBytes('146e0be7abacd0d6')), { name:'AES-CBC' }, false, ['encrypt','decrypt']);
    var secretKey = await aesCbcDecryptWithoutPadding(keyValueKey, iv, encryptedKeyValue);
    var key = await crypto.subtle.importKey('raw', secretKey, { name:'AES-CBC' }, false, ['encrypt','decrypt']);
    var packageView = new DataView(encryptedPackage.buffer, encryptedPackage.byteOffset, encryptedPackage.byteLength);
    var packageSize = packageView.getUint32(0, true) + packageView.getUint32(4, true) * 4294967296;
    var ciphertext = encryptedPackage.subarray(8);
    if (!Number.isSafeInteger(packageSize) || packageSize < 1 || ciphertext.length % 16) {
      throw new Error('O pacote criptografado da escala está inválido.');
    }
    var output = new Uint8Array(packageSize), written = 0, blockIndex = 0;
    for (var offset = 0; offset < ciphertext.length; offset += 4096) {
      var block = ciphertext.subarray(offset, Math.min(offset + 4096, ciphertext.length));
      var blockIv = (await sha512Bytes(joinBytes([base64Bytes(keyData.getAttribute('saltValue')), uint32le(blockIndex)]))).subarray(0, 16);
      var plaintext = await aesCbcDecryptWithoutPadding(key, blockIv, block);
      var count = Math.min(plaintext.length, packageSize - written);
      if (count > 0) output.set(plaintext.subarray(0, count), written);
      written += count;
      blockIndex++;
    }
    if (written !== packageSize || output[0] !== 0x50 || output[1] !== 0x4b) {
      throw new Error('Não foi possível abrir o conteúdo XLSX da escala.');
    }
    return output;
  }
  async function workbookBytes(file, password) {
    var bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return bytes;
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      if (!password) throw new Error('Informe a senha da escala oficial para abrir este arquivo protegido.');
      return await decryptAgileOfficeFile(bytes, password);
    }
    throw new Error('Formato de escala não reconhecido. Selecione o arquivo oficial .xlsx.');
  }
  function parseOfficialMatinalRows(book) {
    var targets = [
      { matinal:1, test:function (name) { return name.includes('top sul') && !name.startsWith('lista'); }, shift:'TOP SUL (06:55)' },
      { matinal:2, test:function (name) { return name.includes('padrao norte') && !name.startsWith('lista'); }, shift:'PADRÃO NORTE (07:20)' },
      { matinal:3, test:function (name) { return name.includes('super leste') && !name.startsWith('lista'); }, shift:'SUPER LESTE (07:50)' }
    ];
    var byPlate = new Map(), matchedSheets = 0;
    targets.forEach(function (target) {
      var sheetName = book.SheetNames.find(function (name) { return target.test(norm(name)); });
      if (!sheetName) return;
      var rows = window.XLSX.utils.sheet_to_json(book.Sheets[sheetName], { header:1, raw:false, defval:'' });
      var headerRow = -1;
      for (var ri = 0; ri < rows.length; ri++) {
        var normalized = rows[ri].map(norm);
        if (normalized.includes('frota') && normalized.includes('placa')) { headerRow = ri; break; }
      }
      if (headerRow < 0) return;
      matchedSheets++;
      var headers = rows[headerRow].map(norm);
      var fleetCol = headers.indexOf('frota');
      var plateCol = headers.indexOf('placa');
      var orderCol = headers.findIndex(function (v) { return v === 'n' || v === 'numero' || v === 'ordem'; });
      if (fleetCol < 0 || plateCol < 0 || orderCol < 0) return;
      for (var rowIndex = headerRow + 1; rowIndex < rows.length; rowIndex++) {
        var row = rows[rowIndex] || [];
        var order = numberBR(row[orderCol]);
        var vehicle = clean(row[fleetCol]).replace(/\D/g, '');
        var plateValue = plateKey(row[plateCol]);
        if (!(order > 0) || !vehicle || !plateValue) continue;
        var assignment = { plate:plateValue, vehicle:vehicle, matinal:target.matinal, shift:target.shift };
        var previous = byPlate.get(plateValue);
        if (previous && (previous.matinal !== assignment.matinal || previous.vehicle !== assignment.vehicle)) {
          throw new Error('A placa ' + plateValue + ' aparece em mais de um matinal na escala oficial.');
        }
        byPlate.set(plateValue, assignment);
      }
    });
    if (matchedSheets !== targets.length) throw new Error('A escala precisa conter as três abas oficiais de veículos: TOP SUL, PADRÃO NORTE e SUPER LESTE, cada uma com cabeçalho Nª, FROTA e PLACA.');
    if (!byPlate.size) throw new Error('As abas da escala não contêm veículos ativos com frota e placa.');
    return Array.from(byPlate.values()).sort(function (a,b) { return a.matinal - b.matinal || Number(a.vehicle) - Number(b.vehicle); });
  }
  async function parseOfficialMatinalScale(file, password) {
    var bytes = await workbookBytes(file, password);
    await ensureXLSX();
    var book = window.XLSX.read(bytes, { type:'array', cellDates:false, raw:false });
    return parseOfficialMatinalRows(book);
  }
  function monthFromDate(value) {
    var match = clean(value).match(/^(20\d{2})-(\d{2})/);
    if (match) return match[1] + '-' + match[2];
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  }
  async function matinalApi(payload) {
    var response = await fetch('/api/priority-matinals', {
      method:'POST',
      headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify(payload),
      credentials:'same-origin'
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok || !data.ok) throw new Error(data.error || 'Não foi possível acessar a escala mensal de matinais.');
    return data;
  }
  async function loadMatinalScale(month, force) {
    if (!force && matinalScaleMonth === month) return matinalScaleFound;
    var data = await matinalApi({ action:'get_matinals', month:month });
    matinalAssignments = new Map((data.assignments || []).filter(function (item) { return plateKey(item.plate); }).map(function (item) {
      return [plateKey(item.plate), item];
    }));
    matinalAssignmentsByVehicle = new Map((data.assignments || []).filter(function (item) { return clean(item.vehicle); }).map(function (item) {
      return [clean(item.vehicle).replace(/\D/g,''), item];
    }));
    matinalScaleMonth = month;
    matinalScaleFound = !!data.found;
    matinalScaleSource = data.sourceFile || '';
    setText('pcdmScaleState', data.found
      ? data.assignmentCount + ' veículos · referência ' + month + ' · ' + (data.sourceFile || 'fonte oficial')
      : 'Nenhuma escala oficial cadastrada para ' + month + '.');
    if (data.found) setText('pcdmScaleName', data.sourceFile || 'Escala oficial de veículos carregada');
    return matinalScaleFound;
  }
  async function importOfficialMatinalScale() {
    var fileInput = document.querySelector('#pcd-mapa .pcdm-scale-file');
    var file = fileInput && fileInput.files && fileInput.files[0];
    var monthInput = document.getElementById('pcdmScaleMonth');
    var passwordInput = document.getElementById('pcdmScalePassword');
    var month = monthInput ? monthInput.value : '';
    var password = passwordInput ? passwordInput.value : '';
    if (!file) throw new Error('Selecione o arquivo oficial da escala mensal.');
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Informe o mês de referência da escala.');
    try {
      setStatus('Lendo a escala oficial protegida e identificando os veículos de cada turno...', '');
      var assignments = await parseOfficialMatinalScale(file, password);
      var saved = await matinalApi({
        action:'save_matinals',
        month:month,
        sourceFile:file.name,
        assignments:assignments
      });
      matinalAssignments = new Map((saved.assignments || []).filter(function (item) { return plateKey(item.plate); }).map(function (item) {
        return [plateKey(item.plate), item];
      }));
      matinalAssignmentsByVehicle = new Map((saved.assignments || []).filter(function (item) { return clean(item.vehicle); }).map(function (item) {
        return [clean(item.vehicle).replace(/\D/g,''), item];
      }));
      matinalScaleMonth = month;
      matinalScaleFound = true;
      matinalScaleSource = file.name;
      var counts = [1,2,3].map(function (number) {
        return assignments.filter(function (item) { return item.matinal === number; }).length;
      });
      setText('pcdmScaleName',file.name + ' · ' + assignments.length + ' veículos');
      setText('pcdmScaleState','Escala ' + month + ' salva · 1º: ' + counts[0] + ' · 2º: ' + counts[1] + ' · 3º: ' + counts[2]);
      setStatus('Escala oficial de veículos salva para ' + month + '. Ela fica como referência operacional; o matinal não será transferido para uma rota apenas pela placa.','success');
      if (result && monthFromDate(result.date) === month) {
        applyMatinalsToResult(result, true);
        publishPriorityToEngine(result);
        setStatus('Escala oficial atualizada. O matinal de cada rota será associado ao veículo atualmente alocado, sem agrupar ou deduplicar rotas pela placa.','success');
      }
    } finally {
      if (passwordInput) passwordInput.value = '';
      if (fileInput) fileInput.value = '';
    }
  }
  function applyMatinalsToResult(data, found) {
    // O turno é atributo da rota nesta execução, herdado do veículo atualmente
    // alocado na escala mensal. A prioridade continua sendo calculada por rota:
    // não há agrupamento, deduplicação ou identidade baseada em placa/frota.
    data.rows = (data.rows || []).map(function (row) {
      var scale = matinalAssignments.get(plateKey(row.plate)) ||
        matinalAssignmentsByVehicle.get(clean(row.vehicle).replace(/\D/g,''));
      var matinal = found && scale ? Number(scale.matinal) : null;
      return Object.assign({}, row, {
        routeMatinal:matinal,
        matinal:matinal,
        matinalShift:found && scale ? clean(scale.shift) : ''
      });
    });
    data.matinalScaleFound = !!found;
    data.matinalScaleMonth = matinalScaleMonth;
    data.matinalUnmatchedCount = data.rows.filter(function (row) { return !row.routeMatinal; }).length;
    return data;
  }

  async function parsePDFMaps(file) {
    await ensurePDFJS();
    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({data:buffer}).promise;
    const found = new Map();
    const conflicts = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const raw = content.items.map(function (x) { return x.str || ''; }).join(' ');
      // Preserve the dot in map identifiers (e.g. 530.633); norm() removes punctuation.
      const text = raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
      const re = /mapa\s*:?\s*([0-9][0-9.\s]*?)\s+veiculo\s*:?\s*([a-z0-9-]+)/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const mapId = m[1].replace(/\D/g,'');
        const plate = plateKey(m[2]);
        if (!mapId || !plate) continue;
        const prior = found.get(mapId);
        if (prior && prior !== plate) conflicts.push('Mapa ' + mapId + ' aparece com placas diferentes (' + prior + ' / ' + plate + ').');
        else found.set(mapId,plate);
      }
    }
    const records = Array.from(found.entries()).map(function (x) {
      return { map:x[0], plate:x[1] };
    });
    if (!records.length) throw new Error('Não consegui localizar os campos “Mapa” e “Veículo” no PDF. Confira se é o relatório PW02055R.');
    return { records:records, conflicts:conflicts, pages:pdf.numPages };
  }

  function loadSavedMatrix() {
    try {
      const raw = localStorage.getItem(MATRIX_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
      const entries = Object.entries(data).filter(function (x) { return plateKey(x[0]) && clean(x[1]); });
      return entries.length ? new Map(entries.map(function (x) { return [plateKey(x[0]),clean(x[1])]; })) : null;
    } catch (e) { return null; }
  }
  function saveMatrix(map) {
    try {
      const obj = {};
      map.forEach(function (value,key) { obj[key] = value; });
      localStorage.setItem(MATRIX_KEY,JSON.stringify(obj));
    } catch (e) {
      throw new Error('Não foi possível salvar a matriz neste navegador. Use a matriz padrão ou tente liberar espaço de armazenamento.');
    }
  }
  function matrixFromRows(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('A matriz não contém dados.');
    const firstA = norm(rows[0][0]);
    const firstB = norm(rows[0][1]);
    const secondA = norm(rows[1]?.[0]);
    const secondB = norm(rows[1]?.[1]);
    let start = 0, plateCol = 0, carCol = 1;

    // FIDELIZAÇÃO.xlsx tem um título na primeira linha e cabeçalho FROTA | PLACA na segunda.
    // A aba Base Veiculos do modelo legado tem a ordem PLACA | Veículo.
    if (firstA === 'frota' && firstB === 'placa') {
      start = 1; plateCol = 1; carCol = 0;
    } else if (secondA === 'frota' && secondB === 'placa') {
      start = 2; plateCol = 1; carCol = 0;
    } else if (firstA.indexOf('placa') >= 0 && (firstB.indexOf('frota') >= 0 || firstB.indexOf('veiculo') >= 0)) {
      start = 1; plateCol = 0; carCol = 1;
    }

    const out = new Map();
    for (let i = start; i < rows.length; i++) {
      const plate = plateKey(rows[i][plateCol]);
      const car = clean(rows[i][carCol]);
      if (!plate || !car) continue;
      if (out.has(plate) && out.get(plate) !== car) throw new Error('A placa ' + plate + ' está duplicada com números de frota diferentes.');
      out.set(plate,car);
    }
    if (!out.size) throw new Error('Não encontrei pares válidos de frota e placa. Use a planilha FIDELIZAÇÃO (FROTA | PLACA).');
    return out;
  }
  async function importMatrix(file) {
    if (!file) return;
    let rows;
    if (/\.csv$|\.txt$/i.test(file.name)) rows = parseCSV(await file.text());
    else {
      await ensureXLSX();
      const book = window.XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});
      const sheetName = book.SheetNames.find(function (x) { return norm(x) === 'base veiculos'; }) || book.SheetNames[0];
      if (!sheetName) throw new Error('A planilha não possui abas.');
      rows = window.XLSX.utils.sheet_to_json(book.Sheets[sheetName],{header:1,raw:false,defval:''});
    }
    const next = matrixFromRows(rows);
    saveMatrix(next);
    matrix = next;
    setText('pcdmMatrixName',file.name + ' · ' + matrix.size + ' placas salvas');
    setText('pcdmMatrixState','Fidelização personalizada ativa');
    setStatus('FIDELIZAÇÃO atualizada. A lista será reaproveitada neste navegador.','success');
    if (result) {
      result = null;
      setPreviewEmpty('Matriz alterada. Processe novamente os dois relatórios para atualizar os vínculos.');
      setExportEnabled(false);
    }
  }

  function buildResult(routes, pdfData, sourceCsvFileName, sourcePdfFileName) {
    const mapByPlate = new Map();
    pdfData.records.forEach(function (item) {
      const key = item.plate;
      if (!mapByPlate.has(key)) mapByPlate.set(key,[]);
      const list = mapByPlate.get(key);
      if (!list.some(function (x) { return x.map === item.map; })) list.push(item);
    });
    mapByPlate.forEach(function (list) {
      list.sort(function (a,b) { return Number(a.map) - Number(b.map); });
    });
    const routeCountByPlate = new Map();
    routes.forEach(function (r) { if (r.plate) routeCountByPlate.set(r.plate,(routeCountByPlate.get(r.plate)||0)+1); });
    const routePlates = new Set(routes.map(function (r) { return r.plate; }).filter(Boolean));
    const rows = routes.map(function (r) {
      const allMaps = mapByPlate.get(r.plate) || [];
      const ambiguousPlate = !!r.plate && (routeCountByPlate.get(r.plate) || 0) > 1;
      // Se a mesma placa aparece em várias linhas de rota, não replica os mapas
      // em todas elas: isso duplicaria entregas e mix. O vínculo fica pendente.
      const maps = ambiguousPlate ? [] : allMaps;
      const vehicle = matrix.get(r.plate) || '';
      const routeSegments = r.routeSegments || splitRouteNames(r.routeName);
      return Object.assign({},r,{
        vehicle:vehicle,
        maps:maps,
        mapIds:maps.map(function (x) { return String(x.map).replace(/\D/g,''); }).filter(Boolean),
        routeSegments:routeSegments,
        routeKey:routeIdentity(r.routeName,maps,r.sourceRow),
        map:maps.length ? maps[0].map : '',
        warnings:[
          !vehicle ? 'Placa fora da matriz de veículos' : '',
          ambiguousPlate ? 'Placa aparece em mais de uma rota; mapas não foram duplicados entre as linhas' : '',
          !maps.length && !ambiguousPlate ? 'Placa sem mapa no PDF' : '',
          maps.length > 1 ? 'Vários mapas associados ao grupo de rota' : ''
        ].filter(Boolean)
      });
    });
    const mapRows = [];
    rows.forEach(function (r) {
      r.maps.forEach(function (m) {
        mapRows.push({routeNumber:r.routeNumber,map:m.map,plate:r.plate,vehicle:r.vehicle,km:r.km,driver:r.driver});
      });
    });
    const extraMaps = pdfData.records.filter(function (m) { return !routePlates.has(m.plate); });
    const duplicatePlates = [];
    const seen = new Map();
    rows.forEach(function (r) {
      if (!r.plate) return;
      if (seen.has(r.plate)) duplicatePlates.push('Placa ' + r.plate + ' aparece nas rotas ' + seen.get(r.plate) + ' e ' + r.routeLabel + '.');
      else seen.set(r.plate,r.routeLabel);
    });
    const warnings = rows.flatMap(function (r) {
      return r.warnings.map(function (w) { return 'Rota ' + r.routeLabel + ' · ' + r.plate + ': ' + w + '.'; });
    }).concat(pdfData.conflicts,duplicatePlates);
    const pending = rows.filter(function (r) { return !r.vehicle || !r.maps.length; }).length;
    const operationDate = resolveOperationDate(routes, sourceCsvFileName, sourcePdfFileName);
    return {
      rows:rows,
      mapRows:mapRows,
      warnings:warnings,
      pending:pending,
      extraMaps:extraMaps,
      pdfPages:pdfData.pages,
      date:operationDate.date,
      dateSource:operationDate.source,
      dateError:operationDate.reason,
      routeCount:rows.length,
      mapCount:mapRows.length,
      plateCount:matrix.size
    };
  }

  function installStyle() {
    if (document.getElementById('pcdmStyles')) return;
    const s = document.createElement('style'); s.id = 'pcdmStyles';
    s.textContent = [
      '#pcd-mapa{width:100%;box-sizing:border-box}',
      '#pcd-mapa .pcdm-wrap{width:100%;max-width:1500px;margin:0 auto;padding:10px 22px 28px;box-sizing:border-box;color:#eaf2fb}',
      '#pcd-mapa .pcdm-head{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin:0 0 14px}',
      '#pcd-mapa .pcdm-title{font-size:25px;line-height:1.15;font-weight:800;letter-spacing:-.025em;margin:0 0 5px;color:#f3f7fb}',
      '#pcd-mapa .pcdm-sub{font-size:12px;line-height:1.45;color:#9bb0c4;margin:0;max-width:670px}',
      '#pcd-mapa .pcdm-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '#pcd-mapa .pcdm-btn{border:1px solid #294963;border-radius:9px;background:#10263a;color:#eaf3fc;padding:9px 13px;font-weight:700;font-size:11px;cursor:pointer;transition:background .15s,border-color .15s}',
      '#pcd-mapa .pcdm-btn:hover{background:#173852;border-color:#47718f}',
      '#pcd-mapa .pcdm-btn.main{background:#17658c;border-color:#267fa8;color:#fff}',
      '#pcd-mapa .pcdm-btn.main:hover{background:#1b769f}',
      '#pcd-mapa .pcdm-btn:disabled{opacity:.38;cursor:not-allowed}',
      '#pcd-mapa .pcdm-uploadgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:0 0 11px}',
      '#pcd-mapa .pcdm-upload{position:relative;display:flex;align-items:center;gap:11px;min-height:61px;box-sizing:border-box;border:1px solid #223e56;background:rgba(11,29,46,.72);padding:10px 12px;border-radius:10px;cursor:pointer;transition:border-color .15s,background .15s;min-width:0}',
      '#pcd-mapa .pcdm-upload:hover{border-color:#47718f;background:#10263a}',
      '#pcd-mapa .pcdm-upload input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}',
      '#pcd-mapa .pcdm-fileicon{width:28px;height:28px;flex:0 0 28px;display:grid;place-items:center;border-radius:8px;background:#173852;color:#a7d9f4;font-size:11px;font-weight:900}',
      '#pcd-mapa .pcdm-filecopy{display:flex;flex-direction:column;gap:3px;min-width:0}',
      '#pcd-mapa .pcdm-filecopy strong{font-size:11px;color:#edf4f9;white-space:nowrap}',
      '#pcd-mapa .pcdm-filecopy small{font-size:9px;color:#91a9bd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#pcd-mapa .pcdm-matrixline{display:flex;justify-content:space-between;align-items:center;gap:10px;color:#92aabe;font-size:10px;margin:-2px 0 11px;flex-wrap:wrap}',
      '#pcd-mapa .pcdm-link{border:0;background:none;color:#8fc9ea;font-size:10px;font-weight:700;padding:2px 0;cursor:pointer}',
      '#pcd-mapa .pcdm-scale-controls{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;margin:-2px 1px 14px;padding:10px 12px;border:1px solid #29465f;border-radius:10px;background:rgba(10,29,45,.68)}',
      '#pcd-mapa .pcdm-scale-field{display:flex;flex-direction:column;gap:5px;color:#9db2c6;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.04em}',
      '#pcd-mapa .pcdm-scale-field input{min-height:34px;box-sizing:border-box;min-width:145px;border:1px solid #31516b;border-radius:8px;background:#091c2d;color:#eaf3fc;padding:7px 9px;font:11px Segoe UI,Arial,sans-serif;color-scheme:dark}',
      '#pcd-mapa .pcdm-scale-state{flex:1 1 220px;min-width:180px;color:#9db8ca;font-size:10px;line-height:1.45;padding:4px 0}',

      '#pcd-mapa .pcdm-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 12px}',
      '#pcd-mapa .pcdm-card{height:66px!important;min-height:66px!important;max-height:66px!important;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(145deg,#10263a,#0b1d2d);border:1px solid #24445e;border-radius:11px;padding:9px 13px!important;overflow:hidden}',
      '#pcd-mapa .pcdm-label{font-size:9px;line-height:1.2;color:#91a9bd;text-transform:uppercase;font-weight:800;letter-spacing:.055em}',
      '#pcd-mapa .pcdm-value{font-size:21px;line-height:1.1;font-weight:800;color:#f2f7fb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}',
      '#pcd-mapa .pcdm-status{display:none;border:1px solid #294963;background:#0c2032;border-radius:9px;padding:9px 12px;margin:0 0 11px;font-size:10px;line-height:1.5;color:#a7bfd2}',
      '#pcd-mapa .pcdm-status.show{display:block}',
      '#pcd-mapa .pcdm-status.error{border-color:#78404a;background:#301c25;color:#ffc0c6}',
      '#pcd-mapa .pcdm-status.success{border-color:#276b59;background:#102a25;color:#a5e3c8}',
      '#pcd-mapa .pcdm-history{display:block;border:1px solid #31516d;background:#10263a;border-radius:9px;padding:10px 13px;margin:0 0 12px;color:#b8cee0;font-size:11px;line-height:1.5}',
      '#pcd-mapa .pcdm-history.production{border-color:#276b59;background:#102a25;color:#a5e3c8}',
      '#pcd-mapa .pcdm-history.test{border-color:#74552f;background:#2b241b;color:#ffd09a}',
      '#pcd-mapa .pcdm-history.saving{border-color:#31516d;background:#10263a;color:#b8cee0}',
      '#pcd-mapa .pcdm-history.error{border-color:#78404a;background:#301c25;color:#ffc0c6}',
      '#pcd-mapa .pcdm-warning{border:1px solid #58482e;background:#2a241b;border-radius:9px;padding:9px 12px;margin:0 0 11px;color:#eecb9d;font-size:10px;line-height:1.5}',
      '#pcd-mapa .pcdm-warning strong{color:#f4d6ae}',
      '#pcd-mapa .pcdm-warning ul{margin:5px 0 0;padding-left:17px}',
      '#pcd-mapa .pcdm-tabs{display:flex;align-items:center;gap:6px;margin:0 0 9px;border-bottom:1px solid #203b52}',
      '#pcd-mapa .pcdm-tab{border:0;border-bottom:2px solid transparent;background:transparent;color:#8fa8bd;padding:9px 14px;font-size:11px;font-weight:800;cursor:pointer}',
      '#pcd-mapa .pcdm-tab.active{color:#e9f5fc;border-bottom-color:#4ea1ce}',
      '#pcd-mapa .pcdm-tablebox{overflow:auto;border:1px solid #223f58;border-radius:11px;background:rgba(8,24,39,.78)}',
      '#pcd-mapa table{width:100%;border-collapse:collapse;min-width:920px}',
      '#pcd-mapa th{background:#10283d;color:#9fb6ca;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.045em;font-weight:800;padding:10px 11px;border-bottom:1px solid #294963;white-space:nowrap}',
      '#pcd-mapa td{padding:9px 11px;border-bottom:1px solid rgba(42,68,91,.7);font-size:10px;vertical-align:middle;white-space:nowrap}',
      '#pcd-mapa tbody tr:hover{background:rgba(23,57,81,.34)}',
      '#pcd-mapa .pcdm-num{font-variant-numeric:tabular-nums;color:#9bd8f8;font-weight:800}',
      '#pcd-mapa .pcdm-tag{display:inline-block;border:1px solid #31536d;background:#102d43;color:#b4dff5;border-radius:20px;padding:3px 7px;font-size:9px;font-weight:800}',
      '#pcd-mapa .pcdm-tag.warn{border-color:#74552f;background:#2b241b;color:#ffd09a}',
      '#pcd-mapa .pcdm-empty{text-align:center;padding:25px;color:#9bb2c8;font-size:11px}',
      '#pcd-mapa .pcdm-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:8px 1px 0;font-size:9px;color:#809bb2}',
      '@media(max-width:980px){#pcd-mapa .pcdm-uploadgrid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media(max-width:650px){#pcd-mapa .pcdm-wrap{padding:10px 12px 22px}#pcd-mapa .pcdm-title{font-size:22px}#pcd-mapa .pcdm-uploadgrid{grid-template-columns:1fr}#pcd-mapa .pcdm-cards{gap:7px}#pcd-mapa .pcdm-card{height:62px!important;min-height:62px!important;max-height:62px!important;padding:8px 10px!important}#pcd-mapa .pcdm-value{font-size:18px}#pcd-mapa .pcdm-head{align-items:flex-start}}',
      /* Visual refinements: styles are scoped to PCD/MAPA only. */
      '#pcd-mapa{max-width:100%;overflow-x:clip}',
      '#pcd-mapa .pcdm-wrap{max-width:1480px;padding:18px clamp(16px,2.1vw,30px) 30px}',
      '#pcd-mapa .pcdm-head{align-items:flex-end;gap:18px;margin-bottom:20px}',
      '#pcd-mapa .pcdm-head>div:first-child{flex:1 1 520px;min-width:0}',
      '#pcd-mapa .pcdm-title{font-size:28px;line-height:1.12;letter-spacing:-.035em;margin:0 0 7px}',
      '#pcd-mapa .pcdm-sub{font-size:12px;line-height:1.55;color:#a7bbce;max-width:650px}',
      '#pcd-mapa .pcdm-actions{flex:0 0 auto;justify-content:flex-end;gap:9px}',
      '#pcd-mapa .pcdm-btn{min-height:38px;border-radius:10px;padding:9px 15px;font-size:11px;letter-spacing:.005em}',
      '#pcd-mapa .pcdm-btn:disabled{opacity:.62;background:#122a3d;color:#a1b5c7;border-color:#29445c;cursor:not-allowed}',
      '#pcd-mapa .pcdm-btn.main:disabled{background:#15516f;color:#b8d8e8;border-color:#286987}',
      '#pcd-mapa .pcdm-uploadgrid{gap:11px;margin-bottom:12px}',
      '#pcd-mapa .pcdm-upload{min-height:72px;padding:12px 14px;border-radius:12px;gap:12px;background:linear-gradient(145deg,rgba(15,37,57,.94),rgba(9,27,44,.96));border-color:#29465f}',
      '#pcd-mapa .pcdm-fileicon{width:34px;height:34px;flex-basis:34px;border-radius:10px;font-size:11px}',
      '#pcd-mapa .pcdm-filecopy{gap:5px}',
      '#pcd-mapa .pcdm-filecopy strong{font-size:12px;font-weight:750}',
      '#pcd-mapa .pcdm-filecopy small{font-size:10px;color:#9db2c6}',
      '#pcd-mapa .pcdm-matrixline{font-size:10px;margin:0 1px 16px;color:#a3b7c9}',
      '#pcd-mapa .pcdm-link{font-size:10px;padding:6px 9px;border-radius:7px;transition:background .15s,color .15s}',
      '#pcd-mapa .pcdm-link:hover{background:rgba(65,139,180,.13);color:#c7eaff}',
      '#pcd-mapa .pcdm-cards{gap:12px;margin-bottom:16px}',
      '#pcd-mapa .pcdm-card{height:76px!important;min-height:76px!important;max-height:76px!important;border-radius:12px;padding:12px 15px!important;background:linear-gradient(145deg,#102940,#0c2032);border-color:#2a4a64;box-shadow:0 5px 16px rgba(0,0,0,.08)}',
      '#pcd-mapa .pcdm-label{font-size:9px;letter-spacing:.075em;color:#9bb2c6}',
      '#pcd-mapa .pcdm-value{font-size:24px;letter-spacing:-.02em}',
      '#pcd-mapa .pcdm-status{border-radius:10px;padding:11px 14px;margin-bottom:13px;font-size:11px}',
      '#pcd-mapa .pcdm-warning{border-radius:10px;padding:11px 14px;margin-bottom:13px;font-size:11px}',
      '#pcd-mapa .pcdm-tabs{gap:7px;margin:2px 0 12px;padding-bottom:9px;border-bottom-color:#29465e}',
      '#pcd-mapa .pcdm-tab{border:1px solid transparent;border-radius:9px;padding:10px 14px;font-size:11px;transition:background .15s,border-color .15s,color .15s}',
      '#pcd-mapa .pcdm-tab:hover{background:rgba(44,97,132,.18);color:#e4f2fc}',
      '#pcd-mapa .pcdm-tab.active{background:#12334b;border:1px solid #285675;color:#f1f8fd;box-shadow:inset 0 -2px 0 #4ea1ce}',
      '#pcd-mapa .pcdm-tablebox{overflow:auto;border:1px solid #29465f;border-radius:12px;background:#081a2a;box-shadow:0 8px 22px rgba(0,0,0,.10)}',
      '#pcd-mapa .pcdm-tablebox.is-empty{overflow:hidden}',
      '#pcd-mapa .pcdm-tablebox.is-empty table{min-width:0;width:100%}',
      '#pcd-mapa table{min-width:920px}',
      '#pcd-mapa th{padding:12px 13px;font-size:9px;letter-spacing:.06em;background:#102b42;color:#afc3d5;border-bottom-color:#2b4a63}',
      '#pcd-mapa td{padding:11px 13px;font-size:11px;border-bottom-color:rgba(54,82,105,.58)}',
      '#pcd-mapa tbody tr:nth-child(even){background:rgba(17,42,63,.28)}',
      '#pcd-mapa tbody tr:hover{background:rgba(35,84,116,.24)}',
      '#pcd-mapa .pcdm-tag{padding:4px 8px;font-size:9px}',
      '#pcd-mapa .pcdm-empty{min-height:108px;display:flex;align-items:center;justify-content:center;padding:22px;font-size:12px;color:#9db3c7}',
      '#pcd-mapa .pcdm-foot{margin:10px 2px 0;font-size:10px;color:#91a9bd}',
      '.nav button[data-view="pcd-mapa"]{display:flex;align-items:center;gap:11px;white-space:nowrap;text-align:left;overflow:hidden}',
      '.nav button[data-view="pcd-mapa"]>.pcdm-nav-label{display:block;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:inherit;color:inherit;line-height:inherit}',
      '@media(max-width:980px){#pcd-mapa .pcdm-head{align-items:flex-start}#pcd-mapa .pcdm-actions{width:100%;justify-content:flex-start}}',
      '@media(max-width:650px){#pcd-mapa .pcdm-wrap{padding:12px 12px 24px}#pcd-mapa .pcdm-title{font-size:23px}#pcd-mapa .pcdm-uploadgrid{grid-template-columns:1fr}#pcd-mapa .pcdm-card{height:64px!important;min-height:64px!important;max-height:64px!important}#pcd-mapa .pcdm-value{font-size:19px}#pcd-mapa .pcdm-actions{width:100%}#pcd-mapa .pcdm-btn{flex:1}#pcd-mapa .pcdm-tabs{flex-wrap:wrap}#pcd-mapa .pcdm-foot{font-size:9px}}'
    ].join('');
    document.head.appendChild(s);
  }

  function buildView() {
    const first = document.querySelector('.view');
    if (!first) return null;
    let view = document.getElementById('pcd-mapa');
    if (view) return view;
    view = document.createElement('section');
    view.id = 'pcd-mapa';
    view.className = 'view';
    view.innerHTML =
      '<div class="pcdm-wrap">' +
        '<header class="pcdm-head"><div><h2 class="pcdm-title">PCD / MAPA</h2><p class="pcdm-sub">Organize os relatórios pela sequência de roteirização. A prioridade é calculada por rota e seus trechos; placa/frota servem apenas para vínculo operacional com os mapas.</p></div>' +
        '<div class="pcdm-actions"><button class="pcdm-btn" id="pcdmExportPcd" disabled>Exportar PCD.xlsx</button><button class="pcdm-btn main" id="pcdmExportMap" disabled>Exportar MAPA.xlsx</button></div></header>' +
        '<div class="pcdm-uploadgrid">' +
          '<label class="pcdm-upload"><input id="pcdmCsv" type="file" accept=".csv,.txt"><span class="pcdm-fileicon">CSV</span><span class="pcdm-filecopy"><strong>Relatório do roteirizador</strong><small id="pcdmCsvName">Selecione o CSV com a coluna Número Rota</small></span></label>' +
          '<label class="pcdm-upload"><input id="pcdmPdf" type="file" accept=".pdf"><span class="pcdm-fileicon">PDF</span><span class="pcdm-filecopy"><strong>Relatório PCD / MAPA</strong><small id="pcdmPdfName">Selecione o PDF PW02055R</small></span></label>' +
          '<label class="pcdm-upload"><input id="pcdmMatrix" type="file" accept=".csv,.txt,.xlsx,.xls"><span class="pcdm-fileicon">↔</span><span class="pcdm-filecopy"><strong>Fidelização · frota e placas</strong><small id="pcdmMatrixName">Fidelização oficial · ' + matrix.size + ' placas válidas</small></span></label>' +
          '<label class="pcdm-upload"><input class="pcdm-scale-file" type="file" accept=".xlsx"><span class="pcdm-fileicon">XLSX</span><span class="pcdm-filecopy"><strong>Escala oficial de matinais</strong><small id="pcdmScaleName">Selecione a escala mensal protegida</small></span></label>' +
        '</div>' +
        '<div class="pcdm-matrixline"><span id="pcdmMatrixState">Fidelização oficial · placa fora da lista não recebe frota.</span><button class="pcdm-link" type="button" id="pcdmResetMatrix">Restaurar FIDELIZAÇÃO oficial</button></div>' +
        '<div class="pcdm-scale-controls">' +
          '<label class="pcdm-scale-field">Mês de referência<input id="pcdmScaleMonth" type="month"></label>' +
          '<label class="pcdm-scale-field">Senha da planilha<input id="pcdmScalePassword" type="password" autocomplete="new-password" placeholder="Senha do arquivo"></label>' +
          '<button class="pcdm-btn" type="button" id="pcdmImportScale">Importar escala</button>' +
          '<span class="pcdm-scale-state" id="pcdmScaleState">A escala oficial mensal ainda não foi carregada.</span>' +
        '</div>' +
        '<div class="pcdm-status" id="pcdmStatus"></div>' +
        '<div class="pcdm-history" id="pcdmHistoryStatus">A data da operação será conferida com a regra D+1 de Manaus. Arquivos antigos poderão ser testados sem entrar no histórico oficial.</div>' +
        '<div class="pcdm-cards">' +
          '<div class="pcdm-card"><div class="pcdm-label">Rotas na sequência</div><div class="pcdm-value" id="pcdmRoutes">—</div></div>' +
          '<div class="pcdm-card"><div class="pcdm-label">Mapas vinculados</div><div class="pcdm-value" id="pcdmMaps">—</div></div>' +
          '<div class="pcdm-card"><div class="pcdm-label">Pendências de vínculo</div><div class="pcdm-value" id="pcdmPending">—</div></div>' +
        '</div>' +
        '<div class="pcdm-warning" id="pcdmWarnings" hidden></div>' +
        '<div class="pcdm-tabs"><button class="pcdm-tab active" data-tab="pcd" type="button">Prévia PCD</button><button class="pcdm-tab" data-tab="mapa" type="button">Prévia MAPA</button><span style="flex:1"></span><button class="pcdm-btn main" id="pcdmProcess" type="button">Processar relatórios</button></div>' +
        '<div class="pcdm-tablebox is-empty"><table><thead id="pcdmThead"></thead><tbody id="pcdmTbody"><tr><td><div class="pcdm-empty">Envie o CSV e o PDF para ordenar os relatórios.</div></td></tr></tbody></table></div>' +
        '<div class="pcdm-foot"><span>Ordem crescente pelo campo Número Rota.</span><span id="pcdmFootInfo">A matriz fica salva somente neste navegador.</span></div>' +
      '</div>';
    first.parentElement.appendChild(view);
    return view;
  }

  function setText(id,value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }
  function setStatus(message,type) {
    const el = document.getElementById('pcdmStatus');
    if (!el) return;
    el.textContent = message || '';
    el.className = 'pcdm-status' + (message ? ' show' : '') + (type ? ' ' + type : '');
  }

  function setHistoryClassification(message,tone) {
    const el = document.getElementById('pcdmHistoryStatus');
    if (!el) return;
    el.textContent = message || '';
    el.className = 'pcdm-history' + (tone ? ' ' + tone : '');
  }
  window.__DWS_PCD_SET_HISTORY_STATUS__ = setHistoryClassification;

  function setExportEnabled(enabled) {
    ['pcdmExportPcd','pcdmExportMap'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.disabled = !enabled;
    });
  }
  function setPreviewEmpty(message) {
    const head = document.getElementById('pcdmThead');
    const body = document.getElementById('pcdmTbody');
    if (!head || !body) return;
    const box = document.querySelector('#pcd-mapa .pcdm-tablebox');
    if (box) box.classList.add('is-empty');
    head.innerHTML = '';
    body.innerHTML = '<tr><td><div class="pcdm-empty">' + esc(message) + '</div></td></tr>';
  }

  function renderWarnings(data) {
    const el = document.getElementById('pcdmWarnings');
    if (!el) return;
    const items = data.warnings.slice(0,8);
    const extras = data.warnings.length - items.length;
    const info = [];
    if (data.extraMaps.length) info.push(data.extraMaps.length + ' mapa(s) do PDF não aparecem no CSV e foram ignorados.');
    if (data.warnings.length) {
      el.hidden = false;
      el.innerHTML = '<strong>Confira os vínculos:</strong><ul>' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
        (extras > 0 ? '<li>Mais ' + extras + ' divergência(s) não exibida(s).</li>' : '') +
        info.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    } else if (info.length) {
      el.hidden = false;
      el.innerHTML = '<strong>Observação:</strong><ul>' + info.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    } else {
      el.hidden = true; el.innerHTML = '';
    }
  }
  function renderPreview() {
    if (!result) return;
    const head = document.getElementById('pcdmThead');
    const body = document.getElementById('pcdmTbody');
    if (!head || !body) throw new Error('A tabela de prévia PCD/MAPA não está disponível no painel.');
    const rows = result.rows;
    const tableBox = document.querySelector('#pcd-mapa .pcdm-tablebox');
    if (tableBox) tableBox.classList.remove('is-empty');
    if (activeTab === 'pcd') {
      head.innerHTML = '<tr><th>Nº Rota</th><th>Placa</th><th>Nº Ordem</th><th>Prev. Cheg</th><th>Motorista</th><th>KM</th><th>Volume</th><th>Nome Rota</th><th>Quant. Par</th><th>Mapa(s)</th></tr>';
      body.innerHTML = rows.map(function (r) {
        const hasIssue = r.warnings.length > 0;
        return '<tr><td class="pcdm-num">' + esc(r.routeLabel) + '</td><td>' + esc(r.plate) + '</td><td>' + esc(r.vehicle || '—') + '</td><td>' + esc(durationParts(r.duration).text || '—') + '</td><td>' + esc(r.driver || '—') + '</td><td>' + esc(r.km.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})) + '</td><td>' + esc(r.volume.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})) + '</td><td>' + esc(r.routeName || '—') + '</td><td>' + esc(String(Math.round(r.deliveries))) + '</td><td>' + (r.maps.length ? r.maps.map(function (m) { return '<span class="pcdm-tag">' + esc(m.map) + '</span>'; }).join(' ') : '<span class="pcdm-tag warn">Sem mapa</span>') + (hasIssue ? ' <span class="pcdm-tag warn">Conferir</span>' : '') + '</td></tr>';
      }).join('') || '<tr><td colspan="10"><div class="pcdm-empty">Nenhuma rota encontrada.</div></td></tr>';
    } else {
      head.innerHTML = '<tr><th>Nº Rota</th><th>Mapa</th><th>Placa</th><th>Veículo</th><th>KM</th></tr>';
      const mapRows = result.mapRows;
      body.innerHTML = mapRows.map(function (r) {
        return '<tr><td class="pcdm-num">' + esc(String(r.routeNumber)) + '</td><td class="pcdm-num">' + esc(r.map) + '</td><td>' + esc(r.plate) + '</td><td>' + esc(r.vehicle || '—') + '</td><td>' + esc(r.km.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})) + '</td></tr>';
      }).join('') || '<tr><td colspan="5"><div class="pcdm-empty">Nenhum mapa vinculado.</div></td></tr>';
    }
    document.querySelectorAll('#pcd-mapa .pcdm-tab').forEach(function (b) {
      b.classList.toggle('active',b.dataset.tab === activeTab);
    });
  }

  function styleCell(cell,style) { if (cell) cell.s = style; }
  const thinBorder = {
    top:{style:'thin',color:{rgb:'AAB8C4'}},
    bottom:{style:'thin',color:{rgb:'AAB8C4'}},
    left:{style:'thin',color:{rgb:'AAB8C4'}},
    right:{style:'thin',color:{rgb:'AAB8C4'}}
  };
  const headerStyle = {
    fill:{patternType:'solid',fgColor:{rgb:'D9E8F2'}},
    font:{name:'Calibri',sz:11,bold:true,color:{rgb:'18364D'}},
    alignment:{horizontal:'center',vertical:'center',wrapText:true},
    border:thinBorder
  };
  const bodyStyle = {
    font:{name:'Calibri',sz:10,color:{rgb:'182B3A'}},
    alignment:{vertical:'center'},
    border:thinBorder
  };
  const centerStyle = {
    font:{name:'Calibri',sz:10,color:{rgb:'182B3A'}},
    alignment:{horizontal:'center',vertical:'center'},
    border:thinBorder
  };
  function applyRangeStyle(ws,range,style) {
    const r = window.XLSX.utils.decode_range(range);
    for (let R = r.s.r; R <= r.e.r; R++) {
      for (let C = r.s.c; C <= r.e.c; C++) {
        const ref = window.XLSX.utils.encode_cell({r:R,c:C});
        if (ws[ref]) styleCell(ws[ref],JSON.parse(JSON.stringify(style)));
      }
    }
  }
  function addSheetMeta(ws,cols,landscape) {
    ws['!cols'] = cols.map(function (x) { return typeof x === 'number' ? {wch:x} : x; });
    ws['!views'] = [{showGridLines:false}];
    ws['!margins'] = {left:0.51,right:0.51,top:0.79,bottom:0.79,header:0.31,footer:0.31};
    ws['!pageSetup'] = {orientation:landscape?'landscape':'portrait',paperSize:9,fitToWidth:1,fitToHeight:0};
  }
  function buildPcdSheet() {
    const X = window.XLSX;
    const ws = X.utils.aoa_to_sheet([
      ['Veículo','NºOrdem','Prev. Cheg','Motorista','KM','Volume','Nome Rota','Quant. Par']
    ]);
    const main = result.rows.map(function (r) {
      return [
        r.plate,
        r.vehicle || '',
        durationExcel(r.duration),
        r.driver || '',
        r.km,
        r.volume,
        r.routeName || '',
        Math.round(r.deliveries)
      ];
    });
    X.utils.sheet_add_aoa(ws,main,{origin:'A2'});
    const mapRows = [['Mapa','']].concat(result.mapRows.map(function (r) { return [Number(r.map),r.plate]; }));
    X.utils.sheet_add_aoa(ws,mapRows,{origin:'J1'});
    const plateRows = [['Placa','Veículo']];
    const used = new Set();
    result.rows.forEach(function (r) {
      if (!used.has(r.plate)) {
        used.add(r.plate);
        plateRows.push([r.plate,r.vehicle || '']);
      }
    });
    X.utils.sheet_add_aoa(ws,plateRows,{origin:'L1'});
    const vanRows = [['Véiculo','Mapa','Km','Volume','Entregas','Obs.']];
    result.rows.filter(function (r) {
      return norm(r.vehicleType).indexOf('van') >= 0;
    }).forEach(function (r) {
      vanRows.push([r.vehicle || '',r.map ? Number(r.map) : '',r.km,r.volume,Math.round(r.deliveries),'']);
    });
    // Retain the manual workshop row present in the current PCD template.
    if (!vanRows.some(function (r) { return String(r[0]) === '296'; })) {
      vanRows.push(['296','','','','','Oficina']);
    }
    X.utils.sheet_add_aoa(ws,vanRows,{origin:'P1'});

    const mainEnd = Math.max(1,main.length + 1);
    applyRangeStyle(ws,'A1:H' + mainEnd,bodyStyle);
    applyRangeStyle(ws,'A1:H1',headerStyle);
    if (result.mapRows.length) {
      applyRangeStyle(ws,'J1:K' + (result.mapRows.length + 1),bodyStyle);
      applyRangeStyle(ws,'J1:K1',headerStyle);
    } else applyRangeStyle(ws,'J1:K1',headerStyle);
    applyRangeStyle(ws,'L1:M' + Math.max(1,plateRows.length),bodyStyle);
    applyRangeStyle(ws,'L1:M1',headerStyle);
    applyRangeStyle(ws,'P1:U' + Math.max(1,vanRows.length),bodyStyle);
    applyRangeStyle(ws,'P1:U1',headerStyle);

    for (let r = 2; r <= mainEnd; r++) {
      ['A','B','C','D','E','F','G','H'].forEach(function (c) {
        const cell = ws[c + r];
        if (!cell) return;
        if (c === 'C') { cell.t = 'n'; cell.z = '[h]:mm:ss'; cell.s = JSON.parse(JSON.stringify(centerStyle)); }
        else if (['A','B','E','F','H'].includes(c)) cell.s = JSON.parse(JSON.stringify(centerStyle));
        else cell.s = JSON.parse(JSON.stringify(bodyStyle));
      });
      if (ws['E' + r]) ws['E' + r].z = '#,##0.00';
      if (ws['F' + r]) ws['F' + r].z = '#,##0.00';
      if (ws['H' + r]) ws['H' + r].z = '0';
    }
    for (let r = 2; r <= result.mapRows.length + 1; r++) if (ws['J' + r]) ws['J' + r].z = '0';
    for (let r = 2; r <= vanRows.length; r++) {
      if (ws['Q' + r]) ws['Q' + r].z = '0';
      if (ws['R' + r]) ws['R' + r].z = '#,##0.00';
      if (ws['S' + r]) ws['S' + r].z = '#,##0.00';
      if (ws['T' + r]) ws['T' + r].z = '0';
    }
    addSheetMeta(ws,[12.7,13,13,15.5,12.7,10.3,24.7,19.7,12.7,9.2,{wch:1,hidden:true},29.5,30.3,9.2,13,11.3,14.7,10.3,10,13,21.7],true);
    ws['!autofilter'] = {ref:'A1:H' + mainEnd};
    return ws;
  }
  function buildMapSheet() {
    const X = window.XLSX;
    const rows = [['Mapa','Placa','Veículo']].concat(result.mapRows.map(function (r) {
      return [Number(r.map),r.plate,r.vehicle || ''];
    }));
    const ws = X.utils.aoa_to_sheet(rows);
    applyRangeStyle(ws,'A1:C' + Math.max(1,rows.length),bodyStyle);
    applyRangeStyle(ws,'A1:C1',headerStyle);
    for (let r = 2; r <= rows.length; r++) {
      if (ws['A' + r]) { ws['A' + r].t = 'n'; ws['A' + r].z = '0'; ws['A' + r].s = JSON.parse(JSON.stringify(centerStyle)); }
      if (ws['B' + r]) ws['B' + r].s = JSON.parse(JSON.stringify(centerStyle));
      if (ws['C' + r]) ws['C' + r].s = JSON.parse(JSON.stringify(centerStyle));
    }
    addSheetMeta(ws,[14,16,12],false);
    ws['!autofilter'] = {ref:'A1:C' + rows.length};
    return ws;
  }
  function downloadWorkbook(ws,name,sheetName) {
    const X = window.XLSX;
    const book = X.utils.book_new();
    X.utils.book_append_sheet(book,ws,sheetName);
    const data = X.write(book,{bookType:'xlsx',type:'array',cellStyles:true});
    const blob = new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); },1500);
  }
  async function exportPcd() {
    if (!result) return;
    try {
      await ensureXLSX();
      downloadWorkbook(buildPcdSheet(),'PCD-' + result.date + '.xlsx','PCD');
      setStatus('Arquivo PCD exportado na ordem de roteirização.','success');
    } catch (e) { setStatus(e.message || String(e),'error'); }
  }
  async function exportMap() {
    if (!result) return;
    if (!result.mapRows.length) {
      setStatus('Não há mapas vinculados para exportar. Confira o PDF e a coluna Placa.','error');
      return;
    }
    try {
      await ensureXLSX();
      downloadWorkbook(buildMapSheet(),'MAPA-' + result.date + '.xlsx','Mapa');
      setStatus('Arquivo MAPA exportado na ordem de roteirização.','success');
    } catch (e) { setStatus(e.message || String(e),'error'); }
  }

  function publishPriorityToEngine(data) {
    if (typeof window.finalizePriority !== 'function') {
      console.warn('PCD/MAPA: motor de priorização ainda não está disponível.');
      return;
    }
    window.__DWS_PCD_HISTORY_CONTEXT__ = {
      operationDate:data.date || '',
      dateSource:data.dateSource || '',
      dateError:data.dateError || '',
      expectedOperationDate:data.expectedOperationDate || '',
      isD1:!!data.isD1,
      sourceCsvFile:csvFile ? csvFile.name : '',
      sourcePdfFile:pdfFile ? pdfFile.name : '',
      routeCount:data.routeCount || 0,
      mapCount:data.mapCount || 0,
      pendingCount:data.pending || 0,
      warnings:Array.isArray(data.warnings) ? data.warnings : [],
      routes:(data.rows || []).map(function (r) {
        return {routeNumber:r.routeNumber,routeLabel:r.routeLabel,routeName:r.routeName,routeSegments:r.routeSegments,routeKey:r.routeKey,vehicle:r.vehicle,vehicleType:r.vehicleType,plate:r.plate,driver:r.driver,duration:r.duration,arrival:r.arrival,km:r.km,volume:r.volume,deliveries:r.deliveries,mapIds:r.mapIds,matinal:r.matinal,matinalShift:r.matinalShift,warnings:r.warnings,maps:r.maps};
      }),
      mapRows:Array.isArray(data.mapRows) ? data.mapRows : [],
      extraMaps:Array.isArray(data.extraMaps) ? data.extraMaps : []
    };
    const rows = (data.rows || []).filter(function (r) {
      return clean(r.routeName) !== '' && clean(r.routeLabel) !== '';
    }).map(function (r) {
      const maps = Array.isArray(r.maps) ? r.maps.length : 0;
      const deliveries = Number(r.deliveries) || 0;
      return {
        vehicle: clean(r.vehicle),
        plate: plateKey(r.plate),
        route: clean(r.routeName),
        routeName: clean(r.routeName),
        routeSegments: Array.isArray(r.routeSegments) ? r.routeSegments : splitRouteNames(r.routeName),
        routeKey: clean(r.routeKey),
        mapIds: Array.isArray(r.mapIds) ? r.mapIds : (r.maps || []).map(function (m) { return String(m.map || '').replace(/\D/g,''); }),
        driver: clean(r.driver),
        volume: Number(r.volume) > 0 ? Number(r.volume) : null,
        km: Number(r.km) > 0 ? Number(r.km) : null,
        arrival: clean(r.arrival),
        duration: clean(r.duration),
        // Entregas/paradas vêm do CSV do PCD; mapas são uma dimensão separada.
        // Não usar a quantidade de mapas como substituta quando o PCD informa entregas.
        deliveryCount: deliveries > 0 ? deliveries : (maps > 0 ? maps : null),
        mapCount: maps,
        vehicleType: clean(r.vehicleType),
        // Não herdar matinal da placa/frota. O critério só será pontuado com vínculo explícito à rota.
        routeMatinal: Number(r.routeMatinal) >= 1 && Number(r.routeMatinal) <= 3 ? Number(r.routeMatinal) : null,
        matinal: null,
        matinalShift: ''
      };
    });
    window.__DWS_PCD_PRIORITY_ROWS__ = rows.map(function (r) { return Object.assign({},r); });
    window.finalizePriority(rows, 'PCD/MAPA · ' + (csvFile ? csvFile.name : 'relatórios do dia'), true);
  }

  async function processFiles() {
    if (!csvFile || !pdfFile) {
      setStatus('Selecione o CSV do roteirizador e o PDF de mapas antes de processar.','error');
      return;
    }
    const processButton = document.getElementById('pcdmProcess');
    let processStage = 'leitura dos arquivos';
    processButton.disabled = true;
    processButton.textContent = 'Processando...';
    setHistoryClassification('Lendo a data da operação e verificando se os relatórios correspondem ao próximo dia operacional…','saving');
    setStatus('Lendo o CSV e relacionando as placas aos mapas do PDF...', '');
    try {
      processStage = 'leitura do CSV e do PDF de mapas';
      const routes = parseRoutes(await csvFile.text());
      const pdfData = await parsePDFMaps(pdfFile);
      processStage = 'consolidação e identificação da data da operação';
      result = buildResult(routes,pdfData,csvFile.name,pdfFile.name);
      result.expectedOperationDate = addISODateDays(manausTodayISO(),1);
      result.isD1 = !!result.date && result.date === result.expectedOperationDate;
      if (!result.date) {
        setHistoryClassification('SEM DATA CONFIÁVEL — ' + (result.dateError || 'informe a Data Roteiro ou use um arquivo com data no nome') + ' O processamento poderá ser usado em teste, mas não será gravado no histórico oficial.','test');
      } else if (!result.isD1) {
        setHistoryClassification('MODO TESTE / HISTÓRICO — operação ' + result.date + '; o painel espera D+1 em ' + result.expectedOperationDate + '. Os cálculos serão executados, mas estes arquivos não serão gravados no histórico oficial.','test');
      } else {
        setHistoryClassification('D+1 CONFIRMADO — operação ' + result.date + '. Os resultados serão gravados no histórico oficial após a priorização terminar.','production');
      }
      var scaleFound = false;
      var scaleMonth = result.date ? monthFromDate(result.date) : '';
      processStage = 'consulta à escala oficial de matinais';
      try {
        if (scaleMonth) scaleFound = await loadMatinalScale(scaleMonth, true);
        else setText('pcdmScaleState','Matinal N/D: data da operação não identificada.');
      } catch (scaleError) {
        matinalAssignments = new Map();
        matinalAssignmentsByVehicle = new Map();
        matinalScaleMonth = '';
        matinalScaleFound = false;
        setText('pcdmScaleState','Falha ao consultar a escala oficial: ' + (scaleError.message || String(scaleError)));
      }
      applyMatinalsToResult(result, scaleFound);
      setText('pcdmRoutes',result.routeCount.toLocaleString('pt-BR'));
      setText('pcdmMaps',result.mapCount.toLocaleString('pt-BR'));
      setText('pcdmPending',result.pending.toLocaleString('pt-BR'));
      setText('pcdmFootInfo',result.pdfPages + ' páginas lidas · ' + result.plateCount + ' placas na matriz ativa · data da rota ' + (result.date || 'não identificada') + ' · escala ' + (scaleMonth || 'N/D'));
      processStage = 'montagem da prévia PCD/MAPA';
      renderWarnings(result);
      activeTab = 'pcd';
      renderPreview();
      setExportEnabled(true);
      processStage = 'integração com a priorização';
      var priorityError = null;
      try {
        publishPriorityToEngine(result);
      } catch (priorityErr) {
        priorityError = priorityErr;
        console.error('[PCD/MAPA] Falha ao entregar dados à priorização:', priorityErr);
      }
      var statusMessages = [];
      if (priorityError) {
        statusMessages.push('PCD/MAPA lido e disponível para exportação, mas a integração com a priorização falhou: ' +
          (priorityError.message || String(priorityError)));
      }
      if (result.pending || result.warnings.length) {
        statusMessages.push('Processamento concluído com ' + result.pending + ' rota(s) pendente(s) de vínculo. Revise os avisos antes de exportar.');
      }
      if (!scaleFound && scaleMonth) {
        statusMessages.push('A escala oficial de ' + scaleMonth + ' não está cadastrada; o critério matinal ficará N/D.');
      } else if (scaleFound && result.matinalUnmatchedCount > 0) {
        statusMessages.push(result.matinalUnmatchedCount + ' rota(s) sem matinal associado ao veículo atual na escala mensal; o critério ficará N/D nessas rotas.');
      }
      if (statusMessages.length) {
        setStatus(statusMessages.join(' '),'error');
      } else {
        setStatus('Processamento concluído. As ' + result.routeCount + ' rotas foram ordenadas e vinculadas.','success');
      }
    } catch (e) {
      result = null;
      setText('pcdmRoutes','—'); setText('pcdmMaps','—'); setText('pcdmPending','—');
      setExportEnabled(false);
      const warningElement = document.getElementById('pcdmWarnings');
      if (warningElement) warningElement.hidden = true;
      setPreviewEmpty('Não foi possível processar os relatórios.');
      console.error('[PCD/MAPA] Falha na etapa ' + processStage + ':', e);
      setStatus('Falha na etapa ' + processStage + ': ' + (e.message || String(e)),'error');
    } finally {
      processButton.disabled = false;
      processButton.textContent = 'Processar relatórios';
    }
  }

  function activate(view,button,nav) {
    document.body.classList.add('pcdm-page-active');
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active',v === view); });
    nav.querySelectorAll('button[data-view]').forEach(function (b) { b.classList.toggle('active',b === button); });
    hideGenericTitle();
    setTimeout(hideGenericTitle,80);
    setTimeout(hideGenericTitle,250);
  }
  function hideGenericTitle() {
    if (!document.body || !document.body.classList.contains('pcdm-page-active')) return;
    document.querySelectorAll('h1,h2,h3,h4,p,small,span,div,header,[class*="title"],[id*="title"]').forEach(function (el) {
      if (el.closest('#pcd-mapa')) return;
      const value = norm(el.textContent || '');
      if (value === 'pcd mapa' || value === 'pcd mapa modulo') {
        el.style.setProperty('display','none','important');
        el.setAttribute('data-pcdm-hidden','1');
      }
    });
  }
  function restoreGenericTitles() {
    document.querySelectorAll('[data-pcdm-hidden="1"]').forEach(function (el) {
      el.style.removeProperty('display'); el.removeAttribute('data-pcdm-hidden');
    });
  }

  function init() {
    const view = buildView();
    if (!view) return false;
    installStyle();
    const nav = document.querySelector('.nav');
    if (!nav) return false;
    const buttonExists = nav.querySelector('button[data-view="pcd-mapa"]');
    let button = buttonExists;
    const sample = nav.querySelector('button[data-view]:not([data-view="pcd-mapa"])');
    if (!button) {
      button = document.createElement('button');
      if (sample) {
        button.className = sample.className.replace(/\bactive\b/g,'').trim();
        sample.parentNode.insertBefore(button,sample.nextSibling);
      } else {
        nav.appendChild(button);
      }
      button.type = 'button';
      button.dataset.view = 'pcd-mapa';
      button.title = 'Ordenar e exportar os relatórios PCD e MAPA';
    }
    // Rebuild only the label/icon markup. This avoids carrying leftover text
    // from the copied menu entry ("Visão Geral") into the PCD/MAPA button.
    if (button.dataset.pcdmNavMarkup !== 'clean-v2') {
      const iconSource = sample && (sample.querySelector('svg, .nav-icon, [aria-hidden="true"]') || sample.firstElementChild);
      button.innerHTML = '';
      if (iconSource) button.appendChild(iconSource.cloneNode(true));
      else {
        const glyph = document.createElement('span');
        glyph.setAttribute('aria-hidden','true');
        glyph.textContent = '⇄';
        button.appendChild(glyph);
      }
      const label = document.createElement('span');
      label.className = 'pcdm-nav-label';
      label.textContent = 'PCD/MAPA';
      button.appendChild(label);
      button.dataset.pcdmNavMarkup = 'clean-v2';
    }
    if (!button.dataset.pcdmBound) {
      button.dataset.pcdmBound = '1';
      button.addEventListener('click',function () { activate(view,button,nav); });
      nav.addEventListener('click',function (e) {
        const target = e.target.closest && e.target.closest('button[data-view]');
        if (target && target !== button) {
          view.classList.remove('active');
          button.classList.remove('active');
          document.body.classList.remove('pcdm-page-active');
          restoreGenericTitles();
        }
      },true);
    }
    if (!view.dataset.pcdmBound) {
      view.dataset.pcdmBound = '1';
      document.getElementById('pcdmCsv').addEventListener('change',function (e) {
        csvFile = e.target.files && e.target.files[0] || null;
        setText('pcdmCsvName',csvFile ? csvFile.name : 'Selecione o CSV com a coluna Número Rota');
        result = null; setExportEnabled(false);
      });
      document.getElementById('pcdmPdf').addEventListener('change',function (e) {
        pdfFile = e.target.files && e.target.files[0] || null;
        setText('pcdmPdfName',pdfFile ? pdfFile.name : 'Selecione o PDF PW02055R');
        result = null; setExportEnabled(false);
      });
      document.getElementById('pcdmMatrix').addEventListener('change',async function (e) {
        const file = e.target.files && e.target.files[0];
        try { await importMatrix(file); }
        catch (err) { setStatus(err.message || String(err),'error'); }
        e.target.value = '';
      });
      const scaleFileInput = document.querySelector('#pcd-mapa .pcdm-scale-file');
      if (scaleFileInput) scaleFileInput.addEventListener('change',function () {
        const file = scaleFileInput.files && scaleFileInput.files[0];
        setText('pcdmScaleName',file ? file.name : 'Selecione a escala mensal protegida');
      });
      const monthInput = document.getElementById('pcdmScaleMonth');
      if (monthInput && !monthInput.value) monthInput.value = monthFromDate(new Date().toISOString().slice(0,10));
      document.getElementById('pcdmImportScale').addEventListener('click',function () {
        const button = document.getElementById('pcdmImportScale');
        button.disabled = true;
        button.textContent = 'Importando...';
        importOfficialMatinalScale().catch(function (error) {
          setStatus(error.message || String(error),'error');
        }).finally(function () {
          button.disabled = false;
          button.textContent = 'Importar escala';
        });
      });
      loadMatinalScale(monthInput && monthInput.value ? monthInput.value : monthFromDate(new Date().toISOString().slice(0,10)), false)
        .catch(function (error) { setText('pcdmScaleState','Escala mensal indisponível: ' + (error.message || String(error))); });
      document.getElementById('pcdmResetMatrix').addEventListener('click',function () {
        matrix = new Map(DEFAULT_MATRIX);
        try { localStorage.removeItem(MATRIX_KEY); } catch (e) {}
        setText('pcdmMatrixName','Fidelização oficial · ' + matrix.size + ' placas válidas');
        setText('pcdmMatrixState','Fidelização oficial restaurada · ' + matrix.size + ' placas válidas.');
        result = null; setExportEnabled(false);
        setPreviewEmpty('Matriz restaurada. Processe novamente os dois relatórios.');
        setStatus('Lista oficial FIDELIZAÇÃO restaurada.','success');
      });
      document.getElementById('pcdmProcess').addEventListener('click',processFiles);
      document.getElementById('pcdmExportPcd').addEventListener('click',exportPcd);
      document.getElementById('pcdmExportMap').addEventListener('click',exportMap);
      document.querySelectorAll('#pcd-mapa .pcdm-tab').forEach(function (b) {
        b.addEventListener('click',function () { activeTab = b.dataset.tab; renderPreview(); });
      });
    }
    if (view.classList.contains('active')) {
      document.body.classList.add('pcdm-page-active');
      hideGenericTitle();
      setTimeout(hideGenericTitle,250);
    }
    if (localStorage.getItem(MATRIX_KEY)) {
      setText('pcdmMatrixState','FIDELIZAÇÃO importada · ' + matrix.size + ' placas válidas.');
      setText('pcdmMatrixName','Matriz salva · ' + matrix.size + ' placas');
    }
    console.info('Módulo PCD/MAPA instalado.');
    return true;
  }

  if (!init()) {
    let attempts = 0;
    const timer = setInterval(function () {
      attempts++;
      if (init() || attempts >= 60) clearInterval(timer);
    },100);
  }
  if (!window.__PCDM_TITLE_OBSERVER__ && typeof MutationObserver === 'function' && document.body) {
    window.__PCDM_TITLE_OBSERVER__ = new MutationObserver(function () {
      if (document.body.classList.contains('pcdm-page-active')) hideGenericTitle();
    });
    window.__PCDM_TITLE_OBSERVER__.observe(document.body,{childList:true,subtree:true,characterData:true});
  }
})();