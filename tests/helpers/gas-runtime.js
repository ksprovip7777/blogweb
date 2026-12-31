'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const BUNDLE_PATH = path.resolve(__dirname, '..', '..', 'gas', 'MN_PPTANSAIGON_TEST_BUNDLE.gs');

function createGasRuntime(options = {}) {
  const stats = {
    sheetReads: 0,
    sheetWrites: 0,
    formatCalls: 0,
    openByIdCalls: 0,
    flushCalls: 0,
    propsReads: 0,
    propsWrites: 0,
    propsDeletes: 0
  };

  // --- PropertiesService ---
  const propsStore = new Map(Object.entries(options.properties || {}));
  const scriptProperties = {
    getProperty(key) {
      stats.propsReads++;
      return propsStore.has(String(key)) ? String(propsStore.get(String(key))) : null;
    },
    setProperty(key, value) {
      stats.propsWrites++;
      propsStore.set(String(key), String(value));
      return this;
    },
    deleteProperty(key) {
      stats.propsDeletes++;
      propsStore.delete(String(key));
      return this;
    },
    getProperties() {
      stats.propsReads++;
      const out = {};
      for (const [k, v] of propsStore.entries()) out[k] = v;
      return out;
    }
  };

  // --- CacheService ---
  const cacheStore = new Map();
  const scriptCache = {
    get(key) {
      const entry = cacheStore.get(String(key));
      if (!entry) return null;
      if (entry.expiresAt <= Date.now()) {
        cacheStore.delete(String(key));
        return null;
      }
      return entry.value;
    },
    put(key, value, expirationInSeconds = 600) {
      const serialized = String(value);
      if (Buffer.byteLength(serialized, 'utf8') > 102400) {
        throw new Error('Argument too large: value');
      }
      cacheStore.set(String(key), {
        value: serialized,
        expiresAt: Date.now() + Number(expirationInSeconds) * 1000
      });
    },
    remove(key) {
      cacheStore.delete(String(key));
    },
    _clear() {
      cacheStore.clear();
    }
  };

  // --- LockService (detects accidental nested lock acquisition!) ---
  let lockHeld = false;
  const scriptLock = {
    waitLock() {
      if (lockHeld) {
        throw new Error('DEADLOCK: ScriptLock acquired recursively inside an active lock');
      }
      lockHeld = true;
    },
    tryLock() {
      if (lockHeld) return false;
      lockHeld = true;
      return true;
    },
    releaseLock() {
      lockHeld = false;
    }
  };

  // --- SpreadsheetApp ---
  const DataValidationCriteria = {
    VALUE_IN_LIST: 'VALUE_IN_LIST'
  };
  const ProtectionType = {
    SHEET: 'SHEET'
  };

  class MockRange {
    constructor(sheet, row, col, numRows = 1, numCols = 1) {
      this._sheet = sheet;
      this._row = row;
      this._col = col;
      this._numRows = numRows;
      this._numCols = numCols;
    }
    getValues() {
      stats.sheetReads++;
      const out = [];
      for (let r = 0; r < this._numRows; r++) {
        const line = [];
        for (let c = 0; c < this._numCols; c++) {
          line.push(this._sheet._getCell(this._row + r, this._col + c));
        }
        out.push(line);
      }
      return out;
    }
    getDisplayValues() {
      return this.getValues().map(row => row.map(v => (v === '' || v == null ? '' : String(v))));
    }
    getValue() {
      return this.getValues()[0][0];
    }
    setValues(matrix) {
      stats.sheetWrites++;
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          this._sheet._setCell(this._row + r, this._col + c, matrix[r][c]);
        }
      }
      return this;
    }
    setValue(val) {
      return this.setValues([[val]]);
    }
    setNumberFormat(fmt) {
      stats.formatCalls++;
      for (let r = 0; r < this._numRows; r++) {
        for (let c = 0; c < this._numCols; c++) {
          this._sheet._setFormat(this._row + r, this._col + c, fmt);
        }
      }
      return this;
    }
    setNumberFormats(matrix) {
      stats.formatCalls++;
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          this._sheet._setFormat(this._row + r, this._col + c, matrix[r][c]);
        }
      }
      return this;
    }
    getNumberFormat() {
      return this._sheet._getFormat(this._row, this._col);
    }
    getNumberFormats() {
      const out = [];
      for (let r = 0; r < this._numRows; r++) {
        const line = [];
        for (let c = 0; c < this._numCols; c++) {
          line.push(this._sheet._getFormat(this._row + r, this._col + c));
        }
        out.push(line);
      }
      return out;
    }
    setFontWeight() { return this; }
    createFilter() {
      this._sheet._hasFilter = true;
      return {};
    }
    setDataValidation(rule) {
      for (let r = 0; r < this._numRows; r++) {
        for (let c = 0; c < this._numCols; c++) {
          this._sheet._setValidation(this._row + r, this._col + c, rule);
        }
      }
      return this;
    }
    getDataValidation() {
      return this._sheet._getValidation(this._row, this._col);
    }
  }

  class MockSheet {
    constructor(name) {
      this._name = name;
      this._rows = [];
      this._formats = new Map();
      this._validations = new Map();
      this._maxRows = 100;
      this._maxCols = 26;
      this._hasFilter = false;
      this._protections = [];
      this._hidden = false;
      this._frozenRows = 0;
    }
    getName() { return this._name; }
    getLastRow() {
      for (let i = this._rows.length - 1; i >= 0; i--) {
        if (this._rows[i] && this._rows[i].some(v => v !== '' && v !== null && v !== undefined)) {
          return i + 1;
        }
      }
      return 0;
    }
    getLastColumn() {
      let max = 0;
      for (const row of this._rows) {
        if (!row) continue;
        for (let c = row.length - 1; c >= 0; c--) {
          if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
            if (c + 1 > max) max = c + 1;
            break;
          }
        }
      }
      return max;
    }
    getMaxRows() { return this._maxRows; }
    getMaxColumns() { return this._maxCols; }
    insertRowsAfter(_pos, howMany) { this._maxRows += howMany; return this; }
    insertColumnsAfter(_pos, howMany) { this._maxCols += howMany; return this; }
    setFrozenRows(n) { this._frozenRows = n; }
    hideSheet() { this._hidden = true; }
    getFilter() { return this._hasFilter ? {} : null; }
    getRange(row, col, numRows = 1, numCols = 1) {
      return new MockRange(this, row, col, numRows, numCols);
    }
    appendRow(values) {
      stats.sheetWrites++;
      const targetRow = this.getLastRow() + 1;
      if (targetRow > this._maxRows) this._maxRows = targetRow + 20;
      for (let c = 0; c < values.length; c++) {
        this._setCell(targetRow, c + 1, values[c]);
      }
      return this;
    }
    protect() {
      const p = {
        _desc: '',
        setDescription(d) { this._desc = d; return this; },
        getDescription() { return this._desc; },
        setWarningOnly() { return this; }
      };
      this._protections.push(p);
      return p;
    }
    getProtections() { return this._protections.slice(); }
    _getCell(row, col) {
      const line = this._rows[row - 1];
      if (!line || col - 1 >= line.length) return '';
      const val = line[col - 1];
      return val === undefined ? '' : val;
    }
    _setCell(row, col, val) {
      while (this._rows.length < row) this._rows.push([]);
      const line = this._rows[row - 1];
      while (line.length < col) line.push('');
      line[col - 1] = val === undefined ? '' : val;
    }
    _setFormat(row, col, fmt) {
      this._formats.set(row + ':' + col, fmt);
    }
    _getFormat(row, col) {
      return this._formats.get(row + ':' + col) || 'General';
    }
    _setValidation(row, col, rule) {
      this._validations.set(row + ':' + col, rule);
    }
    _getValidation(row, col) {
      return this._validations.get(row + ':' + col) || null;
    }
  }

  class MockSpreadsheet {
    constructor(id, name) {
      this._id = id;
      this._name = name;
      this._sheets = [new MockSheet('Sheet1')];
    }
    getId() { return this._id; }
    getName() { return this._name; }
    getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this._id; }
    getSheets() { return this._sheets.slice(); }
    getSheetByName(name) {
      return this._sheets.find(s => s.getName() === name) || null;
    }
    insertSheet(name) {
      if (this.getSheetByName(name)) throw new Error('Sheet already exists: ' + name);
      const s = new MockSheet(name);
      this._sheets.push(s);
      return s;
    }
    deleteSheet(sheet) {
      this._sheets = this._sheets.filter(s => s !== sheet);
    }
  }

  const workbooks = new Map();
  let activeWorkbook = null;

  const SpreadsheetApp = {
    DataValidationCriteria,
    ProtectionType,
    create(name) {
      const id = 'ss_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      const wb = new MockSpreadsheet(id, name);
      workbooks.set(id, wb);
      activeWorkbook = wb;
      return wb;
    },
    openById(id) {
      stats.openByIdCalls++;
      const wb = workbooks.get(String(id));
      if (!wb) throw new Error('Spreadsheet not found: ' + id);
      return wb;
    },
    getActiveSpreadsheet() {
      return activeWorkbook;
    },
    flush() {
      stats.flushCalls++;
    },
    newDataValidation() {
      let listValues = [];
      return {
        requireValueInList(values) {
          listValues = values.slice();
          return this;
        },
        setAllowInvalid() { return this; },
        build() {
          return {
            getCriteriaType() { return DataValidationCriteria.VALUE_IN_LIST; },
            getCriteriaValues() { return [listValues.slice()]; }
          };
        }
      };
    }
  };

  // --- DriveApp ---
  const folders = new Map();
  class MockFile {
    constructor(name, content, mimeType) {
      this._id = 'file_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      this._name = name;
      this._content = String(content || '');
      this._mimeType = mimeType || 'application/octet-stream';
    }
    getId() { return this._id; }
    getName() { return this._name; }
    getUrl() { return 'https://drive.google.com/file/d/' + this._id; }
    getSize() { return Buffer.byteLength(this._content, 'utf8'); }
    getBlob() { return { getDataAsString: () => this._content }; }
  }
  class MockFolder {
    constructor(id, access = 'PRIVATE') {
      this._id = id;
      this._access = access;
      this._files = [];
      this._editors = [];
      this._viewers = [];
    }
    getId() { return this._id; }
    getSharingAccess() { return this._access; }
    getEditors() { return this._editors.slice(); }
    getViewers() { return this._viewers.slice(); }
    createFile(name, content, mimeType) {
      const f = new MockFile(name, content, mimeType);
      this._files.push(f);
      return f;
    }
    getFilesByName(name) {
      const matches = this._files.filter(f => f.getName() === name);
      let idx = 0;
      return {
        hasNext() { return idx < matches.length; },
        next() { return matches[idx++]; }
      };
    }
  }
  const __mockFilesById = new Map();
  const __origMockCreateFile = MockFolder.prototype.createFile;
  MockFolder.prototype.createFile = function (nameOrBlob, content, mimeType) {
    if (nameOrBlob && typeof nameOrBlob === 'object' && typeof nameOrBlob.getName === 'function') {
      const fName = nameOrBlob.getName() || 'upload.bin';
      const fMime = typeof nameOrBlob.getContentType === 'function' ? nameOrBlob.getContentType() : 'application/octet-stream';
      const bytes = typeof nameOrBlob.getBytes === 'function' ? nameOrBlob.getBytes() : null;
      const fBody = bytes ? Buffer.from(bytes.map(b => b & 255)) : String(nameOrBlob.getDataAsString ? nameOrBlob.getDataAsString() : '');
      const f = __origMockCreateFile.call(this, fName, fBody.toString('latin1'), fMime);
      f._bytesLen = Buffer.isBuffer(fBody) ? fBody.length : Buffer.byteLength(String(fBody));
      if (f && typeof f.getId === 'function') __mockFilesById.set(f.getId(), f);
      return f;
    }
    const f = __origMockCreateFile.call(this, nameOrBlob, content, mimeType);
    if (f && typeof f.getId === 'function') __mockFilesById.set(f.getId(), f);
    return f;
  };
  MockFolder.prototype.getName = function () { return this._name || this._id; };
  MockFolder.prototype.getFoldersByName = function (name) {
    this._subfolders = this._subfolders || [];
    const hits = this._subfolders.filter(s => s.getName() === String(name));
    let idx = 0;
    return { hasNext: () => idx < hits.length, next: () => hits[idx++] };
  };
  MockFolder.prototype.createFolder = function (name) {
    this._subfolders = this._subfolders || [];
    const sid = 'fld_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const sub = DriveApp._createFolder(sid, this._access || 'PRIVATE');
    sub._name = String(name || 'sub');
    this._subfolders.push(sub);
    return sub;
  };
  MockFolder.prototype.setSharing = function (access, _perm) {
    this._access = access;
    return this;
  };
  MockFile.prototype.getMimeType = function () { return this._mimeType || 'application/octet-stream'; };
  MockFile.prototype.setSharing = function (access, _perm) { this._access = access; return this; };
  MockFile.prototype.getSize = function () {
    return this._bytesLen != null ? this._bytesLen : Buffer.byteLength(String(this._content || ''));
  };

  const __namedRootFolders = [];
  const DriveApp = {
    Access: { PRIVATE: 'PRIVATE', ANYONE: 'ANYONE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
    Permission: { VIEW: 'VIEW', EDIT: 'EDIT', NONE: 'NONE' },
    getFoldersByName(name) {
      const hits = __namedRootFolders.filter(f => f.getName() === String(name));
      let idx = 0;
      return { hasNext: () => idx < hits.length, next: () => hits[idx++] };
    },
    createFolder(name) {
      const fid = 'fld_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      const fld = DriveApp._createFolder(fid, 'PRIVATE');
      fld._name = String(name || 'Folder');
      __namedRootFolders.push(fld);
      return fld;
    },
    getFileById(id) {
      return __mockFilesById.get(String(id)) || null;
    },
    getFolderById(id) {
      const f = folders.get(String(id));
      if (!f) throw new Error('Folder not found: ' + id);
      return f;
    },
    _createFolder(id, access = 'PRIVATE') {
      const f = new MockFolder(id, access);
      folders.set(id, f);
      return f;
    }
  };

  // --- Utilities ---
  function signedBytes(buf) {
    return Array.from(buf, b => (b > 127 ? b - 256 : b));
  }
  function unsignedBuffer(arrOrStr) {
    if (typeof arrOrStr === 'string') return Buffer.from(arrOrStr, 'utf8');
    return Buffer.from(arrOrStr.map(b => b & 255));
  }

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    getUuid() {
      return crypto.randomUUID();
    },
    base64Decode(s) {
      return Array.from(Buffer.from(String(s || ''), 'base64'));
    },
    base64Encode(b) {
      return Buffer.from(Array.isArray(b) ? b.map(v => v & 255) : (b || [])).toString('base64');
    },
    newBlob(data, mimeType, name) {
      if (Array.isArray(data)) {
        const buf = Buffer.from(data.map(v => v & 255));
        return {
          getBytes: () => data,
          getContentType: () => mimeType || 'application/octet-stream',
          getName: () => name || '',
          getDataAsString: () => buf.toString('utf8')
        };
      }
      const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : unsignedBuffer(data);
      return {
        getBytes() { return signedBytes(buf); }
      };
    },
    computeDigest(_alg, input) {
      const hash = crypto.createHash('sha256').update(unsignedBuffer(input)).digest();
      return signedBytes(hash);
    },
    computeHmacSha256Signature(value, key) {
      const h = crypto.createHmac('sha256', unsignedBuffer(key)).update(unsignedBuffer(value)).digest();
      return signedBytes(h);
    },
    formatDate(date, tz, pattern) {
      const d = date instanceof Date ? date : new Date(date);
      // Approximate Asia/Ho_Chi_Minh (+07:00) cleanly for deterministic tests
      const offsetMs = tz === 'Asia/Ho_Chi_Minh' ? 7 * 3600000 : 0;
      const shifted = new Date(d.getTime() + offsetMs);
      const pad = (n, w = 2) => String(n).padStart(w, '0');
      const yyyy = String(shifted.getUTCFullYear());
      const yy = yyyy.slice(-2);
      const MM = pad(shifted.getUTCMonth() + 1);
      const dd = pad(shifted.getUTCDate());
      const HH = pad(shifted.getUTCHours());
      const mm = pad(shifted.getUTCMinutes());
      const ss = pad(shifted.getUTCSeconds());
      return pattern
        .replace(/'T'/g, 'T')
        .replace(/yyyy/g, yyyy)
        .replace(/yy/g, yy)
        .replace(/MM/g, MM)
        .replace(/dd/g, dd)
        .replace(/HH/g, HH)
        .replace(/mm/g, mm)
        .replace(/ss/g, ss);
    }
  };

  // --- ContentService / Session / Logger ---
  const ContentService = {
    MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
    createTextOutput(text) {
      let mime = 'TEXT';
      return {
        setMimeType(m) { mime = m; return this; },
        getMimeType() { return mime; },
        getContent() { return String(text); }
      };
    }
  };
  const Session = {
    getScriptTimeZone() { return 'Asia/Ho_Chi_Minh'; }
  };
  const logs = [];
  const Logger = {
    log(msg) { logs.push(String(msg)); }
  };

  const sandbox = {
    SpreadsheetApp,
    PropertiesService: { getScriptProperties: () => scriptProperties },
    CacheService: { getScriptCache: () => scriptCache },
    LockService: { getScriptLock: () => scriptLock },
    DriveApp,
    Utilities,
    ContentService,
    Session,
    Logger,
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Set,
    Map,
    Promise
  };
  if (options.UrlFetchApp) sandbox.UrlFetchApp = options.UrlFetchApp;

  const context = vm.createContext(sandbox);
  const bundleCode = fs.readFileSync(BUNDLE_PATH, 'utf8');
  vm.runInContext(bundleCode, context, { filename: 'MN_PPTANSAIGON_TEST_BUNDLE.gs' });
  const db = vm.runInContext('MN_DB', context);
  const schema = vm.runInContext('MN_SCHEMA', context);

  function post(bodyObj) {
    const raw = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
    const out = context.doPost({ postData: { contents: raw } });
    return JSON.parse(out.getContent());
  }

  function get(params = {}) {
    const out = context.doGet({ parameter: params });
    return JSON.parse(out.getContent());
  }

  return {
    ctx: context,
    db,
    schema,
    post,
    get,
    stats,
    propsStore,
    scriptCache,
    DriveApp,
    logs
  };
}

module.exports = { createGasRuntime };
