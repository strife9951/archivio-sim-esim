const STORAGE_KEY = 'simArchive_v1';
const NEON_KEY = 'neon_connection_string';
let sims = [];
let neonSql = null;

// Luhn validation for ICCID
function isValidICCID(iccid) {
  const cleaned = (iccid || '').replace(/[^0-9]/g, '');
  if (cleaned.length !== 19 && cleaned.length !== 20) return false;
  let sum = 0;
  const parity = cleaned.length % 2;
  for (let i = 0; i < cleaned.length; i++) {
    let digit = parseInt(cleaned[i]);
    if (i % 2 === parity) digit *= 2;
    if (digit > 9) digit -= 9;
    sum += digit;
  }
  return sum % 10 === 0;
}

async function initNeon() {
  const url = localStorage.getItem(NEON_KEY);
  if (!url) return;
  try {
    const { neon } = await import('https://cdn.jsdelivr.net/npm/@neondatabase/serverless/+esm');
    neonSql = neon(url, { disableWarningInBrowsers: true });
    await neonSql`CREATE TABLE IF NOT EXISTS sim_archive (
      id TEXT PRIMARY KEY DEFAULT 'main',
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`;
    await loadData();
  } catch (err) {
    console.error('Neon init error:', err);
    neonSql = null;
  }
}

async function loadData() {
  if (neonSql) {
    try {
      const rows = await neonSql`SELECT data FROM sim_archive WHERE id = 'main'`;
      if (rows.length && rows[0].data) {
        sims = rows[0].data;
        renderCards();
        return;
      }
    } catch (e) { console.error(e); }
  }
  const local = localStorage.getItem(STORAGE_KEY);
  if (local) sims = JSON.parse(local);
  renderCards();
}

async function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sims));
  if (neonSql) {
    try {
      await neonSql`INSERT INTO sim_archive (id, data, updated_at)
        VALUES ('main', ${JSON.stringify(sims)}::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
    } catch (e) { console.error('Neon save error', e); }
  }
}

function renderCards() {
  const container = document.getElementById('app');
  if (!container) return;
  if (!sims.length) {
    container.innerHTML = '<p class="text-gray-500">Nessuna SIM archiviata. Clicca Aggiungi.</p>';
    return;
  }
  container.innerHTML = sims.map((s, i) => {
    const iccidValid = s.iccid ? isValidICCID(s.iccid) : true;
    const expiryWarn = s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000);
    return `
      <div class="bg-white dark:bg-gray-800 rounded-xl shadow p-4 mb-4 card">
        <div class="flex justify-between items-start">
          <div>
            <span class="font-bold">${s.operator || 'Sconosciuto'}</span>
            <span class="ml-2 text-xs px-2 py-1 rounded ${s.type === 'esim' ? 'type-esim' : 'type-physical'}">${s.type || 'physical'}</span>
            ${s.tags ? `<span class="ml-2 text-xs bg-gray-200 dark:bg-gray-700 px-2 py-1 rounded">${s.tags}</span>` : ''}
          </div>
          <button onclick="deleteSim(${i})" class="text-red-500 text-sm">Elimina</button>
        </div>
        <p class="text-sm mt-1">Numero: ${s.number || '-'} | ICCID: ${s.iccid || '-'} ${!iccidValid ? '<span class="text-red-500">(non valido)</span>' : ''}</p>
        <p class="text-xs text-gray-500">Utilizzi: ${s.usedCount || 0}${s.maxUses ? ' / ' + s.maxUses : ''}</p>
        ${s.expiry ? `<p class="text-xs ${expiryWarn ? 'text-orange-500' : 'text-gray-500'}">Scadenza: ${s.expiry}</p>` : ''}
        <div class="mt-2 flex gap-2">
          <button onclick="showQR(${i})" class="text-xs bg-indigo-600 text-white px-2 py-1 rounded">QR</button>
          <button onclick="exportOne(${i})" class="text-xs bg-teal-600 text-white px-2 py-1 rounded">Export</button>
        </div>
      </div>
    `;
  }).join('');
}

function openModal() {
  const op = prompt('Operatore:');
  const num = prompt('Numero:');
  const iccid = prompt('ICCID:');
  if (iccid && !isValidICCID(iccid)) {
    if (!confirm('ICCID non valido secondo Luhn. Continuare comunque?')) return;
  }
  const type = confirm('È una eSIM?') ? 'esim' : 'physical';
  const maxUses = type === 'esim' ? parseInt(prompt('Numero max utilizzi (vuoto=illimitato):') || '0') : 0;
  const tags = prompt('Tag (separati da virgola):') || '';
  const expiry = prompt('Scadenza (YYYY-MM-DD):') || '';
  sims.push({ operator: op, number: num, iccid, type, maxUses: maxUses || null, usedCount: 0, notes: '', tags, expiry });
  saveData();
  renderCards();
}

function deleteSim(i) {
  if (confirm('Eliminare?')) {
    sims.splice(i, 1);
    saveData();
    renderCards();
  }
}

function showQR(i) {
  const s = sims[i];
  const text = s.activationCode || s.iccid || s.number || 'Nessun dato';
  alert('QR Code per: ' + text + '\n(Implementazione completa con qrcode.js disponibile)');
}

function exportOne(i) {
  const s = sims[i];
  const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sim-${s.operator || i}.json`;
  a.click();
}

function exportAllCSV() {
  const header = 'Operatore,Numero,ICCID,Tipo,Utilizzi,Max,Tag,Scadenza\n';
  const rows = sims.map(s => [s.operator, s.number, s.iccid, s.type, s.usedCount, s.maxUses, s.tags, s.expiry].join(',')).join('\n');
  const blob = new Blob([header + rows], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'archivio-sim.csv';
  a.click();
}

function toggleTheme() {
  document.documentElement.classList.toggle('dark');
  localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
}

function openCloudSettings() {
  const url = prompt('Incolla Connection String Neon:', localStorage.getItem(NEON_KEY) || '');
  if (url) {
    localStorage.setItem(NEON_KEY, url);
    initNeon();
  }
}

function openQRScanner() {
  alert('Scanner QR: apri la fotocamera e inquadra il codice eSIM (funzione base)');
}

// Add export button dynamically
document.addEventListener('DOMContentLoaded', () => {
  const theme = localStorage.getItem('theme');
  if (theme === 'dark') document.documentElement.classList.add('dark');
  initNeon();
  loadData();
  
  const header = document.querySelector('header .flex.flex-wrap');
  if (header) {
    const btn = document.createElement('button');
    btn.textContent = 'Export CSV';
    btn.className = 'px-4 py-2 bg-teal-600 text-white rounded-lg';
    btn.onclick = exportAllCSV;
    header.appendChild(btn);
  }
});