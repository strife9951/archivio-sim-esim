const STORAGE_KEY = 'simArchive_v1';
const NEON_KEY = 'neon_connection_string';
let sims = [];
let neonSql = null;
let html5QrCode = null;
let availableCameras = [];
let currentCameraIndex = 0;
let searchTerm = '';
let filterType = 'all';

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
  const result = { operator: '', number: '', iccid: '', type: 'esim', activationCode: text, smdpAddress: '', matchingId: '', notes: 'Importato da scanner QR', tags: 'qr', maxUses: null, usedCount: 0, expiry: '', history: [], attachment: null };
  if (text.startsWith('LPA:')) {
    const parts = text.split('$');
    if (parts.length >= 2) {
      result.smdpAddress = parts[1] || '';
      result.matchingId = parts[2] || '';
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

function addHistory(sim, action) {
  if (!sim.history) sim.history = [];
  sim.history.push({ date: new Date().toISOString(), action });
}

function openPrefilledModal(data, editIndex = null) {
  const isEdit = editIndex !== null;
  const existing = isEdit ? sims[editIndex] : {};
  const op = prompt('Operatore:', data.operator || existing.operator || '');
  if (op === null) return;
  const num = prompt('Numero:', data.number || existing.number || '');
  const iccid = prompt('ICCID:', data.iccid || existing.iccid || '');
  const activation = prompt('Codice attivazione / LPA:', data.activationCode || existing.activationCode || '');
  const tags = prompt('Tag:', data.tags || existing.tags || '');
  const expiry = prompt('Scadenza (YYYY-MM-DD):', data.expiry || existing.expiry || '');
  const maxUses = prompt('Max utilizzi (vuoto=illimitato):', data.maxUses || existing.maxUses || '');

  if (iccid && !isValidICCID(iccid)) {
    if (!confirm('ICCID non valido secondo Luhn. Continuare comunque?')) return;
  }

  const sim = {
    operator: op,
    number: num || '',
    iccid: iccid || '',
    type: data.type || existing.type || 'physical',
    activationCode: activation || '',
    smdpAddress: data.smdpAddress || existing.smdpAddress || '',
    matchingId: data.matchingId || existing.matchingId || '',
    maxUses: maxUses ? parseInt(maxUses) : null,
    usedCount: existing.usedCount || 0,
    notes: data.notes || existing.notes || '',
    tags: tags || '',
    expiry: expiry || '',
    history: existing.history || [],
    attachment: existing.attachment || null
  };

  if (isEdit) {
    addHistory(sim, 'Modificato');
    sims[editIndex] = sim;
  } else {
    addHistory(sim, 'Creato');
    sims.push(sim);
  }
  saveData();
  renderCards();
}

function incrementUse(i) {
  const s = sims[i];
  if (s.maxUses && s.usedCount >= s.maxUses) {
    alert('Limite utilizzi raggiunto!');
    return;
  }
  s.usedCount = (s.usedCount || 0) + 1;
  addHistory(s, '+1 utilizzo');
  saveData();
  renderCards();
}

function editSim(i) {
  openPrefilledModal(sims[i], i);
}

function addAttachment(i) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,.pdf';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      sims[i].attachment = { name: file.name, type: file.type, data: reader.result };
      addHistory(sims[i], 'Allegato aggiunto: ' + file.name);
      saveData();
      renderCards();
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

async function initNeon() {
  const url = localStorage.getItem(NEON_KEY);
  if (!url) return;
  try {
    const { neon } = await import('https://cdn.jsdelivr.net/npm/@neondatabase/serverless/+esm');
    neonSql = neon(url, { disableWarningInBrowsers: true });
    await neonSql`CREATE TABLE IF NOT EXISTS sim_archive (id TEXT PRIMARY KEY DEFAULT 'main', data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`;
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
        checkExpiryNotifications();
        return;
      }
    } catch (e) { console.error(e); }
  }
  const local = localStorage.getItem(STORAGE_KEY);
  if (local) sims = JSON.parse(local);
  renderCards();
  checkExpiryNotifications();
}

async function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sims));
  if (neonSql) {
    try {
      await neonSql`INSERT INTO sim_archive (id, data, updated_at) VALUES ('main', ${JSON.stringify(sims)}::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
    } catch (e) { console.error('Neon save error', e); }
  }
}

function getFilteredSims() {
  return sims.filter(s => {
    const matchSearch = !searchTerm || [s.operator, s.number, s.iccid, s.tags].some(f => (f || '').toLowerCase().includes(searchTerm.toLowerCase()));
    const matchType = filterType === 'all' || s.type === filterType;
    return matchSearch && matchType;
  });
}

function renderCards() {
  const container = document.getElementById('app');
  if (!container) return;
  const filtered = getFilteredSims();
  if (!filtered.length) {
    container.innerHTML = '<p class="text-gray-500">Nessuna SIM trovata.</p>';
    return;
  }
  container.innerHTML = filtered.map((s, idx) => {
    const i = sims.indexOf(s);
    const iccidValid = s.iccid ? isValidICCID(s.iccid) : true;
    const expiryWarn = s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000);
    const useWarn = s.maxUses && s.usedCount >= s.maxUses;
    return `
      <div class="bg-white dark:bg-gray-800 rounded-xl shadow p-4 mb-4 card">
        <div class="flex justify-between items-start">
          <div>
            <span class="font-bold">${s.operator || 'Sconosciuto'}</span>
            <span class="ml-2 text-xs px-2 py-1 rounded ${s.type === 'esim' ? 'type-esim' : 'type-physical'}">${s.type || 'physical'}</span>
            ${s.tags ? `<span class="ml-2 text-xs bg-gray-200 dark:bg-gray-700 px-2 py-1 rounded">${s.tags}</span>` : ''}
          </div>
          <div class="flex gap-1">
            <button onclick="editSim(${i})" class="text-blue-500 text-sm">Modifica</button>
            <button onclick="deleteSim(${i})" class="text-red-500 text-sm">Elimina</button>
          </div>
        </div>
        <p class="text-sm mt-1">Numero: ${s.number || '-'} | ICCID: ${s.iccid || '-'} ${!iccidValid ? '<span class="text-red-500">(non valido)</span>' : ''}</p>
        ${s.activationCode ? `<p class="text-xs text-gray-500 break-all">LPA: ${s.activationCode.substring(0, 50)}...</p>` : ''}
        <p class="text-xs ${useWarn ? 'text-red-500 font-bold' : 'text-gray-500'}">Utilizzi: ${s.usedCount || 0}${s.maxUses ? ' / ' + s.maxUses : ''} ${s.type === 'esim' ? `<button onclick="incrementUse(${i})" class="ml-2 text-xs bg-green-600 text-white px-2 py-0.5 rounded">+1</button>` : ''}</p>
        ${s.expiry ? `<p class="text-xs ${expiryWarn ? 'text-orange-500' : 'text-gray-500'}">Scadenza: ${s.expiry}</p>` : ''}
        ${s.attachment ? `<p class="text-xs text-blue-500">Allegato: ${s.attachment.name}</p>` : ''}
        <div class="mt-2 flex flex-wrap gap-2">
          <button onclick="showQR(${i})" class="text-xs bg-indigo-600 text-white px-2 py-1 rounded">QR</button>
          <button onclick="exportOne(${i})" class="text-xs bg-teal-600 text-white px-2 py-1 rounded">JSON</button>
          <button onclick="addAttachment(${i})" class="text-xs bg-purple-600 text-white px-2 py-1 rounded">Allegato</button>
          <button onclick="showHistory(${i})" class="text-xs bg-gray-600 text-white px-2 py-1 rounded">Storico</button>
        </div>
      </div>
    `;
  }).join('');
}

function showHistory(i) {
  const h = sims[i].history || [];
  alert(h.length ? h.map(x => x.date.substring(0,16) + ' - ' + x.action).join('\n') : 'Nessuno storico');
}

function checkExpiryNotifications() {
  const soon = sims.filter(s => s.expiry && new Date(s.expiry) < new Date(Date.now() + 15*24*60*60*1000));
  if (soon.length && Notification.permission === 'granted') {
    new Notification('SIM in scadenza', { body: soon.length + ' SIM scadono entro 15 giorni' });
  } else if (soon.length && Notification.permission !== 'denied') {
    Notification.requestPermission();
  }
}

function exportPDF() {
  if (typeof jsPDF === 'undefined') { alert('jsPDF non caricato'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.text('Archivio SIM & eSIM', 14, 20);
  const rows = getFilteredSims().map(s => [s.operator, s.number, s.iccid, s.type, s.usedCount + (s.maxUses ? '/' + s.maxUses : ''), s.expiry || '', s.tags || '']);
  doc.autoTable({ head: [['Operatore','Numero','ICCID','Tipo','Utilizzi','Scadenza','Tag']], body: rows, startY: 30 });
  doc.save('archivio-sim.pdf');
}

function showCharts() {
  const operators = {};
  sims.forEach(s => { operators[s.operator || 'Altro'] = (operators[s.operator || 'Altro'] || 0) + 1; });
  alert('Distribuzione operatori:\n' + Object.entries(operators).map(([k,v]) => k + ': ' + v).join('\n'));
}

function backupAll() {
  const blob = new Blob([JSON.stringify(sims, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'backup-archivio-sim-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
}

function openModal() { openPrefilledModal({ type: 'physical' }); }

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
  } else alert('QR: ' + text);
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
  const rows = getFilteredSims().map(s => [s.operator, s.number, s.iccid, s.type, s.usedCount, s.maxUses, s.tags, s.expiry, s.activationCode || ''].join(',')).join('\n');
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
  if (url) { localStorage.setItem(NEON_KEY, url); initNeon(); }
}

function openScanWindow() {
  const url = location.origin + '/?scan=1';
  const opened = window.open(url, 'esim-scan');
  if (!opened) location.href = url;
}

function takeScanResult(raw) {
  if (!raw) return;
  let payload;
  try { payload = JSON.parse(raw); } catch { return; }
  if (!payload?.text) return;
  localStorage.removeItem('esim_scan_result');
  openPrefilledModal(parseEsimQR(payload.text));
}

async function openQRScanner() {
  const scanning = new URLSearchParams(location.search).get('scan') === '1';
  if (window.self !== window.top && !scanning) {
    openScanWindow();
    return;
  }
  const modal = document.createElement('div');
  modal.id = 'qrScannerModal';
  modal.className = 'fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4';
  modal.innerHTML = `<div class="bg-white dark:bg-gray-800 rounded-2xl p-6 w-full max-w-md text-center"><h3 class="text-lg font-bold mb-4">Scansiona QR eSIM</h3><div id="qr-reader" class="w-full mb-4"></div><p id="scan-result" class="text-sm text-gray-600 mb-2">Inquadra il QR code...</p><div class="flex gap-2 justify-center mb-4"><button id="switchCamBtn" onclick="switchCamera()" class="px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hidden">Cambia fotocamera</button><button id="openScanBtn" onclick="openScanWindow()" class="px-3 py-2 bg-amber-600 text-white rounded-lg text-sm hidden">Apri a schermo intero</button><button onclick="stopScanner()" class="px-4 py-2 bg-red-600 text-white rounded-lg">Chiudi</button></div></div>`;
  document.body.appendChild(modal);
  if (typeof Html5Qrcode === 'undefined') { document.getElementById('scan-result').textContent = 'Libreria scanner non caricata'; return; }
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (err) {
    const note = document.getElementById('scan-result');
    if (note) note.textContent = 'Fotocamera non disponibile qui. Apri a schermo intero.';
    const btn = document.getElementById('openScanBtn');
    if (btn) btn.classList.remove('hidden');
    return;
  }
  if (stream) stream.getTracks().forEach((track) => track.stop());
  try {
    availableCameras = await Html5Qrcode.getCameras();
    if (availableCameras.length > 1) document.getElementById('switchCamBtn').classList.remove('hidden');
    currentCameraIndex = availableCameras.findIndex(c => c.label.toLowerCase().includes('back') || c.label.toLowerCase().includes('rear') || c.label.toLowerCase().includes('environment'));
    if (currentCameraIndex === -1) currentCameraIndex = 0;
  } catch (e) { availableCameras = []; currentCameraIndex = 0; }
  startScannerWithCurrentCamera();
}

function startScannerWithCurrentCamera() {
  if (html5QrCode) html5QrCode.stop().catch(() => {});
  html5QrCode = new Html5Qrcode('qr-reader');
  const config = { fps: 10, qrbox: { width: 250, height: 250 } };
  const cameraId = availableCameras.length ? availableCameras[currentCameraIndex].id : { facingMode: 'environment' };
  html5QrCode.start(cameraId, config, (decodedText) => {
    document.getElementById('scan-result').textContent = 'Trovato!';
    const scanning = new URLSearchParams(location.search).get('scan') === '1';
    if (scanning && window.opener) {
      localStorage.setItem('esim_scan_result', JSON.stringify({ text: decodedText, at: Date.now() }));
      stopScanner();
      window.close();
      return;
    }
    const parsed = parseEsimQR(decodedText);
    stopScanner();
    setTimeout(() => openPrefilledModal(parsed), 300);
  }, () => {}).catch(err => { document.getElementById('scan-result').textContent = 'Errore fotocamera: ' + err; });
}

function switchCamera() {
  if (availableCameras.length < 2) return;
  currentCameraIndex = (currentCameraIndex + 1) % availableCameras.length;
  document.getElementById('scan-result').textContent = 'Fotocamera: ' + (availableCameras[currentCameraIndex].label || currentCameraIndex);
  startScannerWithCurrentCamera();
}

function stopScanner() {
  if (html5QrCode) html5QrCode.stop().then(() => { html5QrCode.clear(); html5QrCode = null; }).catch(() => {});
  const modal = document.getElementById('qrScannerModal');
  if (modal) modal.remove();
}

document.addEventListener('DOMContentLoaded', () => {
  const theme = localStorage.getItem('theme');
  if (theme === 'dark') document.documentElement.classList.add('dark');
  initNeon();
  loadData();
  window.addEventListener('storage', (event) => {
    if (event.key === 'esim_scan_result') takeScanResult(event.newValue);
  });
  if (new URLSearchParams(location.search).get('scan') === '1') openQRScanner();

  const header = document.querySelector('header .flex.flex-wrap');
  if (header) {
    const search = document.createElement('input');
    search.placeholder = 'Cerca...';
    search.className = 'px-3 py-2 border rounded-lg dark:bg-gray-700';
    search.oninput = (e) => { searchTerm = e.target.value; renderCards(); };
    header.prepend(search);

    const filter = document.createElement('select');
    filter.className = 'px-3 py-2 border rounded-lg dark:bg-gray-700';
    filter.innerHTML = '<option value="all">Tutte</option><option value="esim">eSIM</option><option value="physical">Fisiche</option>';
    filter.onchange = (e) => { filterType = e.target.value; renderCards(); };
    header.prepend(filter);

    ['Export CSV', 'Export PDF', 'Backup', 'Statistiche'].forEach((label, idx) => {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.className = 'px-3 py-2 bg-teal-600 text-white rounded-lg text-sm';
      btn.onclick = [exportAllCSV, exportPDF, backupAll, showCharts][idx];
      header.appendChild(btn);
    });
  }
});