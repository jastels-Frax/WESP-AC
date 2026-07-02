// ---------- IndexedDB ----------
const DB_NAME = 'wespac_db', DB_VERSION = 1, STORE = 'assessments';
let db;
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) {
        d.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}
function dbPut(record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function dbGetAll() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function dbDelete(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- App state ----------
let current = null; // {id, siteName, investigator, visitDate, answers:{OF:{},F:{},S:{}}}
let formOF, formF, formS, scoreLabels;
let engine = new WespEngine();
let engineLoaded = false;

function newAssessment() {
  return {
    id: 'site_' + Date.now(),
    siteName: '', investigator: '', visitDate: '', comments: '',
    answers: { OF: {}, F: {}, S: {} },
    lastModified: Date.now(),
  };
}

function ans(sheet, addr) {
  return current.answers[sheet][addr];
}
function setAns(sheet, addr, val) {
  current.answers[sheet][addr] = val;
  current.lastModified = Date.now();
  saveDebounced();
}

let saveTimer = null;
function saveDebounced() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { dbPut(current); updateSiteLabel(); }, 400);
}

function updateSiteLabel() {
  document.getElementById('siteLabel').textContent = current.siteName ? current.siteName : 'Untitled assessment';
}

// ---------- Tabs ----------
const tabs = ['site', 'OF', 'F', 'S', 'results'];
let activeTab = 'site';
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  render();
}

// ---------- Menu ----------
const sideMenu = document.getElementById('sideMenu'), overlay = document.getElementById('overlay');
document.getElementById('menuBtn').addEventListener('click', async () => {
  await refreshSiteList();
  sideMenu.classList.remove('hidden'); overlay.classList.remove('hidden');
});
document.getElementById('closeMenuBtn').addEventListener('click', closeMenu);
overlay.addEventListener('click', closeMenu);
function closeMenu() { sideMenu.classList.add('hidden'); overlay.classList.add('hidden'); }

document.getElementById('newSiteBtn').addEventListener('click', async () => {
  current = newAssessment();
  await dbPut(current);
  updateSiteLabel(); closeMenu(); switchTab('site');
});
document.getElementById('exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (current.siteName || 'wespac_assessment') + '.json';
  a.click();
});

async function refreshSiteList() {
  const list = document.getElementById('siteList');
  const all = await dbGetAll();
  all.sort((a, b) => b.lastModified - a.lastModified);
  list.innerHTML = '';
  all.forEach(rec => {
    const div = document.createElement('div');
    div.className = 'site-item';
    div.textContent = (rec.siteName || 'Untitled') + ' — ' + new Date(rec.lastModified).toLocaleDateString();
    div.addEventListener('click', () => { current = rec; updateSiteLabel(); closeMenu(); switchTab('site'); });
    list.appendChild(div);
  });
}

// ---------- Generic OF/F form rendering ----------
function renderFormSection(sheet, groups) {
  const el = document.createElement('div');
  const nav = document.createElement('div');
  nav.className = 'group-nav';
  groups.forEach(g => {
    const b = document.createElement('button');
    b.textContent = g.id;
    b.addEventListener('click', () => {
      document.getElementById('grp_' + sheet + '_' + g.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    nav.appendChild(b);
  });
  el.appendChild(nav);

  groups.forEach(g => {
    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'grp_' + sheet + '_' + g.id;
    const answeredCount = g.choices.filter(c => num(ans(sheet, c.addr)) !== 0).length;
    card.innerHTML = `<h3><span class="idtag">${g.id}</span>${escapeHtml(g.name || '')}</h3>` +
      (g.instructions ? `<div class="instructions">${escapeHtml(g.instructions)}</div>` : '');
    g.choices.forEach(c => {
      const row = document.createElement('div');
      row.className = 'choice-row';
      const val = ans(sheet, c.addr);
      if (num(val) !== 0) row.classList.add('selected');
      row.innerHTML = `<label>${escapeHtml(c.label || '')}</label>`;
      const input = document.createElement('input');
      input.type = 'number'; input.step = 'any';
      input.value = (val === undefined || val === null) ? 0 : val;
      input.addEventListener('input', () => {
        setAns(sheet, c.addr, input.value === '' ? 0 : parseFloat(input.value));
        row.classList.toggle('selected', num(input.value) !== 0);
        nav.querySelector(`button:nth-child(${groups.indexOf(g) + 1})`)?.classList.toggle('answered', true);
      });
      row.appendChild(input);
      card.appendChild(row);
    });
    if (answeredCount > 0) {
      const navBtn = nav.children[groups.indexOf(g)];
      if (navBtn) navBtn.classList.add('answered');
    }
    el.appendChild(card);
  });
  return el;
}

// ---------- Stressor (S) form rendering ----------
function renderStressorSection(groups) {
  const el = document.createElement('div');
  groups.forEach(g => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<h3><span class="idtag">${g.id}</span>${escapeHtml(g.name || '')}</h3>`;
    if (g.checklist.length) {
      const ul = document.createElement('div');
      ul.className = 'instructions';
      ul.innerHTML = 'Consider whether any of the following apply, then score below:<ul style="margin:4px 0 0 18px;padding:0;">' +
        g.checklist.map(c => `<li>${escapeHtml(c)}</li>`).join('') + '</ul>';
      card.appendChild(ul);
    }
    g.scoring_rows.forEach(row => {
      const wrap = document.createElement('div');
      wrap.className = 'stress-row';
      wrap.innerHTML = `<div class="qlabel">${escapeHtml(row.label)}</div>`;
      const curVal = ans('S', row.addr) ?? 0;
      row.options.forEach(opt => {
        const id = 'opt_' + row.addr + '_' + opt.points;
        const label = document.createElement('label');
        label.className = 'opt';
        const radio = document.createElement('input');
        radio.type = 'radio'; radio.name = row.addr; radio.value = opt.points; radio.id = id;
        if (num(curVal) === opt.points) radio.checked = true;
        radio.addEventListener('change', () => setAns('S', row.addr, opt.points));
        label.appendChild(radio);
        const span = document.createElement('span');
        span.textContent = opt.label;
        label.appendChild(span);
        wrap.appendChild(label);
      });
      card.appendChild(wrap);
    });
    el.appendChild(card);
  });
  return el;
}

// ---------- Site tab ----------
function renderSiteTab() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="card">
      <div class="field"><label>Site Name / ID</label><input id="f_siteName" value="${escapeAttr(current.siteName)}"></div>
      <div class="field"><label>Investigator</label><input id="f_investigator" value="${escapeAttr(current.investigator)}"></div>
      <div class="field"><label>Date of Field Assessment</label><input id="f_visitDate" type="date" value="${escapeAttr(current.visitDate)}"></div>
      <div class="field"><label>Province</label>
        <select id="f_province">
          <option value="">— select —</option>
          <option value="D7">Nova Scotia</option>
          <option value="D6">New Brunswick</option>
          <option value="D8">Prince Edward Island</option>
          <option value="D9">Newfoundland &amp; Labrador</option>
        </select>
      </div>
      <div class="field"><label>Comments</label><textarea id="f_comments" rows="3">${escapeHtml(current.comments || '')}</textarea></div>
    </div>
    <p class="muted">This app mirrors WESP-AC v3.4 (nontidal). Fill in Office, Field, and Stressor tabs, then check Results. All original weightings and formulas are preserved from the source spreadsheet — see the Fraxinus internal note for validation details.</p>
  `;
  setTimeout(() => {
    document.getElementById('f_siteName').addEventListener('input', e => { current.siteName = e.target.value; saveDebounced(); });
    document.getElementById('f_investigator').addEventListener('input', e => { current.investigator = e.target.value; saveDebounced(); });
    document.getElementById('f_visitDate').addEventListener('input', e => { current.visitDate = e.target.value; saveDebounced(); });
    document.getElementById('f_comments').addEventListener('input', e => { current.comments = e.target.value; saveDebounced(); });
    const provSel = document.getElementById('f_province');
    const provs = ['D6', 'D7', 'D8', 'D9'];
    const selected = provs.find(p => num(ans('OF', p)) === 1);
    if (selected) provSel.value = selected;
    provSel.addEventListener('change', () => {
      provs.forEach(p => setAns('OF', p, 0));
      if (provSel.value) setAns('OF', provSel.value, 1);
    });
  }, 0);
  return el;
}

// ---------- Results tab ----------
const FUNC_ROWS = Array.from({ length: 22 }, (_, i) => i + 8); // Scores rows 8-29
const GROUP_ROWS = [31, 32, 33, 34, 35];

async function renderResultsTab() {
  const el = document.createElement('div');
  el.innerHTML = '<p class="muted">Calculating…</p>';
  if (!engineLoaded) {
    await engine.load('data/');
    engineLoaded = true;
  }
  engine.reset();
  engine.setInputs('OF', current.answers.OF);
  engine.setInputs('F', current.answers.F);
  engine.setInputs('S', current.answers.S);

  const rows = FUNC_ROWS.map(r => ({
    label: scoreLabels[r], row: r,
    norm: engine.G('Scores', 'C' + r), rating: engine.G('Scores', 'D' + r),
    benefitNorm: engine.G('Scores', 'E' + r), benefitRating: engine.G('Scores', 'F' + r),
  }));
  const groups = GROUP_ROWS.map(r => ({
    label: scoreLabels[r], row: r,
    norm: engine.G('Scores', 'C' + r), rating: engine.G('Scores', 'D' + r),
  }));
  const wssConclusion = engine.G('Scores', 'C65');
  const habRule = engine.G('Scores', 'C62'), supRule = engine.G('Scores', 'C63'), hybRule = engine.G('Scores', 'C64');

  function fmt(v) { return (v === '' || v === null || v === undefined) ? '—' : (typeof v === 'number' ? v.toFixed(1) : v); }
  function ratingBadge(v) { return v ? `<span class="rating ${v}">${v}</span>` : '—'; }

  let html = '';
  if (wssConclusion !== '' && wssConclusion !== undefined) {
    const isWss = wssConclusion === 'YES';
    html += `<div class="wss-banner ${isWss ? 'wss-yes' : 'wss-no'}">
      Nova Scotia WSS Determination: ${isWss ? 'MEETS Wetland of Special Significance criteria' : 'Does not meet WSS criteria (by automatic rule)'}
    </div>
    <p class="muted">Habitat Rule: ${habRule || '—'} · Support Rule: ${supRule || '—'} · Hybrid Rule: ${hybRule || '—'}. Automatic determination only — confirm with current NS Wetland Conservation Policy guidance before relying on this for regulatory submissions.</p>`;
  }

  html += '<div class="section-title">Individual Functions</div>';
  html += '<table class="score-table"><thead><tr><th>Function</th><th>Score</th><th>Rating</th><th>Benefit</th><th>Rating</th></tr></thead><tbody>';
  rows.forEach(r => {
    html += `<tr><td>${escapeHtml(r.label || '')}</td><td>${fmt(r.norm)}</td><td>${ratingBadge(r.rating)}</td><td>${fmt(r.benefitNorm)}</td><td>${ratingBadge(r.benefitRating)}</td></tr>`;
  });
  html += '</tbody></table>';

  html += '<div class="section-title">Grouped Functions</div>';
  html += '<table class="score-table"><thead><tr><th>Group</th><th>Score</th><th>Rating</th></tr></thead><tbody>';
  groups.forEach(g => {
    html += `<tr><td>${escapeHtml(g.label || '')}</td><td>${fmt(g.norm)}</td><td>${ratingBadge(g.rating)}</td></tr>`;
  });
  html += '</tbody></table>';
  html += '<p class="muted">Scores are normalised 0–10 against the WESP-AC calibration wetland set for the selected province. If a row shows "—", the required Office/Field inputs for that function have not been completed yet.</p>';

  el.innerHTML = html;
  return el;
}

// ---------- Main render ----------
async function render() {
  const content = document.getElementById('content');
  content.innerHTML = '';
  let node;
  if (activeTab === 'site') node = renderSiteTab();
  else if (activeTab === 'OF') node = renderFormSection('OF', formOF);
  else if (activeTab === 'F') node = renderFormSection('F', formF);
  else if (activeTab === 'S') node = renderStressorSection(formS);
  else if (activeTab === 'results') { node = await renderResultsTab(); }
  content.appendChild(node);

  if (activeTab !== 'results') {
    const btn = document.createElement('button');
    btn.className = 'btn-calc';
    btn.textContent = 'View Scores →';
    btn.addEventListener('click', () => switchTab('results'));
    content.appendChild(btn);
  }
}

function num(v) { return typeof v === 'number' ? v : (v === '' || v === undefined || v === null ? 0 : Number(v) || 0); }
function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function escapeAttr(s) { return escapeHtml(s); }

// ---------- Boot ----------
(async function boot() {
  await openDB();
  [formOF, formF, formS, scoreLabels] = await Promise.all([
    fetch('data/form_OF.json').then(r => r.json()),
    fetch('data/form_F.json').then(r => r.json()),
    fetch('data/form_S.json').then(r => r.json()),
    fetch('data/score_labels.json').then(r => r.json()),
  ]);
  const all = await dbGetAll();
  current = all.length ? all.sort((a, b) => b.lastModified - a.lastModified)[0] : newAssessment();
  if (!all.length) await dbPut(current);
  updateSiteLabel();
  render();
})();
