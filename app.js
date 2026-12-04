const STORAGE_KEY = 'simArchive_v1';
const NEON_KEY = 'neon_connection_string';
let sims = [];
let neonSql = null;
let html5QrCode = null;
let availableCameras = [];
let currentCameraIndex = 0;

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

function parseEsimQR(text) {
  const result = {
    operator: '',
    number: '',
    iccid: '',
    type: 'esim',
    activationCode: text,
    smdpAddress: '',
    matchingId: '',
    notes: 'Importato da scanner QR',
    tags: 'qr',
    maxUses: null,
    usedCount: 0,
    expiry: ''
  };

  if (text.startsWith('LPA:')) {
    const parts = text.split('$');
    if (parts.length >= 2) {
      result.smdpAddress = parts[1] || '';
      result.matchingId = parts[2] || '';
      result.activationCode = text;
      if (result.smdpAddress.includes('vodafone')) result.operator = 'Vodafone';
      else if (result.smdpAddress.includes('tim')) result.operator = 'TIM';
      else if (result.smdpAddress.includes('wind')) result.operator = 'WindTre';
      else if (result.smdpAddress.includes('iliad')) result.operator = 'Iliad';
      else if (result.smdpAddress.includes('fastweb')) result.operator = 'Fastweb';
      else if (result.smdpAddress.includes('ho')) result.operator = 'ho.';
      else result.operator = 'eSIM';
    }
  } else if (isValidICCID(text)) {
    result.iccid = text.replace(/[^0-9]/g, '');
    result.operator = 'SIM da ICCID';
    result.type = 'physical';
  }

  return result;
}

function openPrefilledModal(data) {
  const op = prompt('Operatore:', data.operator || '');
  const num = prompt('Numero:', data.number || '');
  const iccid = prompt('ICCID:', data.iccid || '');
  const activation = prompt('Codice attivazione / LPA:', data.activationCode || '');
  const tags = prompt('Tag:', data.tags || 'qr');
  const expiry = prompt('Scadenza (YYYY-MM-DD):', data.expiry || '');

  if (op === null) return;

  if (iccid && !isValidICCID(iccid)) {
    if (!confirm('ICCID non valido secondo Luhn. Continuare comunque?')) return;
  }

  sims.push({
    operator: op || data.operator,
    number: num || '',
    iccid: iccid || '',
    type: data.type || 'esim',
    activationCode: activation || data.activationCode,
    smdpAddress: data.smdpAddress || '',
    matchingId: data.matchingId || '',
    maxUses: data.maxUses,
    usedCount: 0,
    notes: data.notes,
    tags: tags || data.tags,
    expiry: expiry || ''
  });
  saveData();
  renderCards();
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
        ${s.activationCode ? `<p class="text-xs text-gray-500 break-all">LPA: ${s.activationCode.substring(0, 60)}...</p>` : ''}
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
  openPrefilledModal({ type: 'physical' });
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
  if (typeof QRCode !== 'undefined') {
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50';
    modal.innerHTML = `<div class="bg-white dark:bg-gray-800 p-6 rounded-2xl text-center"><h3 class="font-bold mb-4">QR Code</h3><div id="qrcode"></div><p class="text-xs mt-2 break-all">${text}</p><button onclick="this.closest('.fixed').remove()" class="mt-4 px-4 py-2 bg-gray-600 text-white rounded">Chiudi</button></div>`;
    document.body.appendChild(modal);
    new QRCode(document.getElementById('qrcode'), { text, width: 200, height: 200 });
  } else {
    alert('QR: ' + text);
  }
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
  const header = 'Operatore,Numero,ICCID,Tipo,Utilizzi,Max,Tag,Scadenza,LPA\n';
  const rows = sims.map(s => [s.operator, s.number, s.iccid, s.type, s.usedCount, s.maxUses, s.tags, s.expiry, s.activationCode || ''].join(',')).join('\n');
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

async function openQRScanner() {
  const modal = document.createElement('div');
  modal.id = 'qrScannerModal';
  modal.className = 'fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4';
  modal.innerHTML = `
    <div class="bg-white dark:bg-gray-800 rounded-2xl p-6 w-full max-w-md text-center">
      <h3 class="text-lg font-bold mb-4">Scansiona QR eSIM</h3>
      <div id="qr-reader" class="w-full mb-4"></div>
      <p id="scan-result" class="text-sm text-gray-600 mb-2">Inquadra il QR code...</p>
      <div class="flex gap-2 justify-center mb-4">
        <button id="switchCamBtn" onclick="switchCamera()" class="px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hidden">Cambia fotocamera</button>
        <button onclick="stopScanner()" class="px-4 py-2 bg-red-600 text-white rounded-lg">Chiudi</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  if (typeof Html5Qrcode === 'undefined') {
    document.getElementById('scan-result').textContent = 'Libreria scanner non caricata';
    return;
  }

  try {
    availableCameras = await Html5Qrcode.getCameras();
    if (availableCameras.length > 1) {
      document.getElementById('switchCamBtn').classList.remove('hidden');
    }
    // Prefer environment (rear) camera
    currentCameraIndex = availableCameras.findIndex(c => c.label.toLowerCase().includes('back') || c.label.toLowerCase().includes('rear') || c.label.toLowerCase().includes('environment'));
    if (currentCameraIndex === -1) currentCameraIndex = 0;
  } catch (e) {
    availableCameras = [];
    currentCameraIndex = 0;
  }

  startScannerWithCurrentCamera();
}

function startScannerWithCurrentCamera() {
  if (html5QrCode) {
    html5QrCode.stop().catch(() => {});
  }
  html5QrCode = new Html5Qrcode('qr-reader');
  const config = { fps: 10, qrbox: { width: 250, height: 250 } };

  const cameraId = availableCameras.length ? availableCameras[currentCameraIndex].id : { facingMode: 'environment' };

  html5QrCode.start(
    cameraId,
    config,
    (decodedText) => {
      document.getElementById('scan-result').textContent = 'Trovato!';
      const parsed = parseEsimQR(decodedText);
      stopScanner();
      setTimeout(() => openPrefilledModal(parsed), 300);
    },
    () => {}
  ).catch(err => {
    document.getElementById('scan-result').textContent = 'Errore fotocamera: ' + err;
  });
}

function switchCamera() {
  if (availableCameras.length < 2) return;
  currentCameraIndex = (currentCameraIndex + 1) % availableCameras.length;
  const label = availableCameras[currentCameraIndex].label || `Camera ${currentCameraIndex + 1}`;
  document.getElementById('scan-result').textContent = 'Fotocamera: ' + label;
  startScannerWithCurrentCamera();
}

function stopScanner() {
  if (html5QrCode) {
    html5QrCode.stop().then(() => {
      html5QrCode.clear();
      html5QrCode = null;
    }).catch(() => {});
  }
  const modal = document.getElementById('qrScannerModal');
  if (modal) modal.remove();
}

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