// WESP-AC v3.4 (nontidal) calculation engine — browser build.
// Same logic as the Node engine used for validation against the source
// spreadsheet; only the data-loading (fetch vs fs) differs.

class WespEngine {
  constructor() {
    this.RAW = null; this.FORMULAS = null; this.NAMES = null; this.GLOBAL_NAMES = null;
  }

  async load(baseUrl) {
    const [raw, formulas, names, globalNames] = await Promise.all([
      fetch(baseUrl + 'raw.json').then(r => r.json()),
      fetch(baseUrl + 'formulas.json').then(r => r.json()),
      fetch(baseUrl + 'names.json').then(r => r.json()),
      fetch(baseUrl + 'global_names.json').then(r => r.json()),
    ]);
    this.RAW = raw; this.FORMULAS = formulas; this.NAMES = names; this.GLOBAL_NAMES = globalNames;
    this.reset();
  }

  reset() {
    this.state = {};
    for (const sh in this.RAW) this.state[sh] = { ...this.RAW[sh] };
    this.cache = {};
  }

  setInput(sheet, addr, value) {
    if (!this.state[sheet]) this.state[sheet] = {};
    this.state[sheet][addr] = value;
    this.cache = {};
  }

  setInputs(sheet, obj) {
    for (const addr in obj) this.setInput(sheet, addr, obj[addr]);
  }

  G(sheet, addr) {
    const key = sheet + '!' + addr;
    if (key in this.cache) return this.cache[key];
    this.cache[key] = '#CIRC!';
    let val;
    const f = this.FORMULAS[sheet] && this.FORMULAS[sheet][addr];
    if (f !== undefined) {
      try {
        val = this._evalCompiled(f);
        if (typeof val === 'number' && !Number.isFinite(val)) val = '#ERR:VALUE';
      } catch (e) {
        val = '#ERR:' + e.message;
      }
    } else {
      const raw = this.state[sheet] && this.state[sheet][addr];
      val = (raw === undefined || raw === null) ? '' : raw;
    }
    this.cache[key] = val;
    return val;
  }

  N(sheet, name) {
    const local = this.NAMES[sheet] && this.NAMES[sheet][name];
    const target = local || this.GLOBAL_NAMES[name];
    if (!target) throw new Error(`Unresolved name ${name} on sheet ${sheet}`);
    return this.G(target[0], target[1]);
  }

  RANGE(sheet, addr1, addr2) {
    const [c1, r1] = splitAddr(addr1);
    const [c2, r2] = splitAddr(addr2);
    const out = [];
    const cLo = Math.min(colToNum(c1), colToNum(c2)), cHi = Math.max(colToNum(c1), colToNum(c2));
    const rLo = Math.min(r1, r2), rHi = Math.max(r1, r2);
    for (let c = cLo; c <= cHi; c++) for (let r = rLo; r <= rHi; r++) out.push(this.G(sheet, numToCol(c) + r));
    return out;
  }

  _evalCompiled(jsExpr) {
    const G = (sh, a) => this.G(sh, a);
    const N = (sh, n) => this.N(sh, n);
    const RANGE = (sh, a1, a2) => this.RANGE(sh, a1, a2);
    const X = EXCEL_FUNCS;
    // eslint-disable-next-line no-eval
    return eval(jsExpr);
  }
}

function colToNum(col) { let n = 0; for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
function numToCol(n) { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
function splitAddr(addr) { const m = addr.match(/^([A-Z]+)([0-9]+)$/); return [m[1], parseInt(m[2], 10)]; }

function isErr(v) { return typeof v === 'string' && v.startsWith('#ERR'); }
function firstErr(arr) { return arr.find(isErr); }
function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function num(v) { return typeof v === 'number' ? v : (v === '' || v === null || v === undefined ? 0 : Number(v)); }
function flat(args) { return args.reduce((a, v) => a.concat(Array.isArray(v) ? v : [v]), []); }
function truthy(v) { if (typeof v === 'number') return v !== 0; if (v === '') return false; return !!v; }

const EXCEL_FUNCS = {
  IF(cond, t, f) { if (isErr(cond)) return cond; return truthy(cond) ? t : (f === undefined ? false : f); },
  AND(...args) { const e = firstErr(args); if (e) return e; return args.every(truthy); },
  OR(...args) { const e = firstErr(args); if (e) return e; return args.some(truthy); },
  MAX(...args) { const fl = flat(args); const e = firstErr(fl); if (e) return e; const ns = fl.filter(isNum); return ns.length ? Math.max(...ns) : 0; },
  MIN(...args) { const fl = flat(args); const e = firstErr(fl); if (e) return e; const ns = fl.filter(isNum); return ns.length ? Math.min(...ns) : 0; },
  SUM(...args) { const fl = flat(args); const e = firstErr(fl); if (e) return e; const ns = fl.filter(isNum); return ns.reduce((a, b) => a + b, 0); },
  AVERAGE(...args) { const fl = flat(args); const e = firstErr(fl); if (e) return e; const ns = fl.filter(isNum); return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : '#ERR:DIV/0'; },
  COUNTIF(range, criteria) {
    const arr = Array.isArray(range) ? range : [range];
    const e = firstErr(arr); if (e) return e;
    const m = String(criteria).match(/^(<=|>=|<>|<|>|=)?(.*)$/);
    const op = m[1] || '='; const target = isFinite(m[2]) && m[2] !== '' ? parseFloat(m[2]) : m[2];
    return arr.filter(v => {
      switch (op) {
        case '>': return num(v) > target;
        case '<': return num(v) < target;
        case '>=': return num(v) >= target;
        case '<=': return num(v) <= target;
        case '<>': return v !== target;
        default: return v === target;
      }
    }).length;
  },
  IFERROR(val, fallback) { if (isErr(val)) return fallback; if (typeof val === 'number' && !Number.isFinite(val)) return fallback; return val; },
};

if (typeof module !== 'undefined') module.exports = { WespEngine };
