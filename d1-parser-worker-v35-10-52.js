'use strict';

function norm(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function rowObj(headers, row) {
  const result = {};
  headers.forEach((header, index) => {
    result[String(header == null ? '' : header).trim()] = row[index] == null ? '' : row[index];
  });
  return result;
}

function csvToObjects(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const candidates = [';', ',', '\t'];
  let delimiter = ';';
  let best = -1;

  for (const candidate of candidates) {
    const matcher = candidate === '\t' ? /\t/g : new RegExp('\\' + candidate, 'g');
    const count = (first.match(matcher) || []).length;
    if (count > best) {
      best = count;
      delimiter = candidate;
    }
  }

  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index++;
      row.push(cell);
      cell = '';
      if (row.some(value => String(value).trim() !== '')) rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }

  if (cell.length || row.length) {
    row.push(cell);
    if (row.some(value => String(value).trim() !== '')) rows.push(row);
  }

  if (!rows.length) return [];
  const headers = rows[0].map(value => value.trim());
  return rows.slice(1).map(value => rowObj(headers, value));
}

function matrixToD1Objects(matrix) {
  const rows = (matrix || []).slice(0);
  if (!rows.length) return [];

  const primary = [
    'pedido', 'data pedido', 'cod. pdv', 'cod pdv', 'nome pdv',
    'setor', 'produto', 'quant. venda', 'quant venda', 'tipo'
  ];
  const aux = ['veiculo', 'mapa'];

  let main = -1;
  let best = -1;

  for (let index = 0; index < Math.min(rows.length, 20); index++) {
    const values = (rows[index] || []).map(norm);
    const score = primary.reduce((count, key) => count + (values.includes(norm(key)) ? 1 : 0), 0);
    if (score > best) {
      best = score;
      main = index;
    }
  }

  if (main < 0 || best < 2) {
    let headerIndex = rows.findIndex(row =>
      ['pedido', 'produto'].every(key => row.some(value => norm(value) === norm(key)))
    );
    if (headerIndex < 0) {
      headerIndex = rows.findIndex(row =>
        ['pedido', 'produto'].some(key => row.some(value => norm(value) === norm(key)))
      );
    }
    if (headerIndex < 0) headerIndex = 0;
    const headers = (rows[headerIndex] || []).map((value, index) =>
      String(value || 'col' + index).trim()
    );
    return rows.slice(headerIndex + 1)
      .filter(row => row.some(value => String(value).trim() !== ''))
      .map(row => rowObj(headers, row));
  }

  let extra = -1;
  let extraScore = -1;
  for (let index = Math.max(0, main - 2); index <= Math.min(rows.length - 1, main + 3); index++) {
    if (index === main) continue;
    const values = (rows[index] || []).map(norm);
    const score = aux.reduce((count, key) => count + (values.includes(norm(key)) ? 1 : 0), 0);
    if (score > extraScore) {
      extraScore = score;
      extra = index;
    }
  }

  const topHeaders = rows[main] || [];
  const bottomHeaders = extra >= 0 ? (rows[extra] || []) : [];
  const columnCount = Math.max(topHeaders.length, bottomHeaders.length);
  const headers = [];
  const strongTop = new Set(primary.map(norm));

  for (let index = 0; index < columnCount; index++) {
    const top = String(topHeaders[index] == null ? '' : topHeaders[index]).trim();
    const bottom = String(bottomHeaders[index] == null ? '' : bottomHeaders[index]).trim();
    const normalizedTop = norm(top);
    const normalizedBottom = norm(bottom);
    let header = '';

    if (normalizedBottom === 'veiculo' || normalizedBottom === 'mapa') header = bottom;
    else if (strongTop.has(normalizedTop)) header = top;
    else if (normalizedTop.includes('unidade') && bottom) header = (top + ' ' + bottom).trim();
    else if (top) header = top;
    else if (bottom) header = bottom;
    else header = 'col' + index;

    headers.push(header);
  }

  const start = Math.max(main, extra) + 1;
  return rows.slice(start)
    .filter(row => row.some(value => String(value == null ? '' : value).trim() !== ''))
    .map(row => rowObj(headers, row));
}

self.onmessage = event => {
  const payload = event.data || {};
  const id = payload.id;

  try {
    const name = String(payload.name || '');
    const buffer = payload.buffer;

    if (/\.csv$|\.txt$/i.test(name)) {
      let text = new TextDecoder('utf-8').decode(buffer);
      if ((text.match(/�/g) || []).length > 3) {
        text = new TextDecoder('windows-1252').decode(buffer);
      }
      self.postMessage({ id, ok: true, format: 'csv', rows: csvToObjects(text) });
      return;
    }

    if (!self.XLSX) {
      importScripts('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
    }
    if (!self.XLSX) throw new Error('A biblioteca de leitura Excel não ficou disponível.');

    const workbook = self.XLSX.read(buffer, { type: 'array', cellDates: false });
    const sheetName = (workbook.SheetNames || [])[0];
    if (!sheetName) throw new Error('O arquivo Excel não possui uma aba válida.');
    const matrix = self.XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      defval: '',
      raw: false,
      blankrows: true
    });

    self.postMessage({
      id,
      ok: true,
      format: 'xlsx',
      sheet: sheetName,
      rows: matrixToD1Objects(matrix)
    });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: String(error && error.message ? error.message : error)
    });
  }
};