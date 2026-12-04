const STORAGE_KEY = 'simArchive_v1';
const NEON_KEY = 'neon_connection_string';
let sims = [];
let neonSql = null;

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
    console.log('Neon connected');
    await loadData();
  } catch (err) {
    console.error('Neon init error:', err);
    neonSql = null;
  }
}

async function loadData() {
  // Try Neon first, fallback to localStorage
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
  container.innerHTML = sims.map((s, i) => `
    <div class="bg-white dark:bg-gray-800 rounded-xl shadow p-4 mb-4 card">
      <div class="flex justify-between">
        <div>
          <span class="font-bold">${s.operator || 'Sconosciuto'}</span>
          <span class="ml-2 text-xs px-2 py-1 rounded ${s.type === 'esim' ? 'type-esim' : 'type-physical'}">${s.type || 'physical'}</span>
        </div>
        <button onclick="deleteSim(${i})" class="text-red-500 text-sm">Elimina</button>
      </div>
      <p class="text-sm mt-1">Numero: ${s.number || '-'} | ICCID: ${s.iccid || '-'}</p>
      <p class="text-xs text-gray-500">Utilizzi: ${s.usedCount || 0}${s.maxUses ? ' / ' + s.maxUses : ''}</p>
    </div>
  `).join('');
}

function openModal() {
  const op = prompt('Operatore:');
  const num = prompt('Numero:');
  const iccid = prompt('ICCID:');
  const type = confirm('È una eSIM?') ? 'esim' : 'physical';
  const maxUses = type === 'esim' ? parseInt(prompt('Numero max utilizzi (vuoto=illimitato):') || '0') : 0;
  sims.push({ operator: op, number: num, iccid, type, maxUses: maxUses || null, usedCount: 0, notes: '' });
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
  alert('Scanner QR: funzione completa disponibile nella versione estesa');
}

// Init
document.addEventListener('DOMContentLoaded', () => {
  const theme = localStorage.getItem('theme');
  if (theme === 'dark') document.documentElement.classList.add('dark');
  initNeon();
  loadData();
});