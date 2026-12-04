const STORAGE_KEY = 'simArchive_v1';
const NOTIFY_KEY = 'lastNotifyDate';
let sims = [];
let useApi = true;
let html5QrCode = null;
let availableCameras = [];
let currentCameraIndex = 0;
let searchTerm = '';
let filterType = 'all';
let sortBy = 'default';
let viewMode = 'grid';

function handleSearch(value) { searchTerm = value; renderCards(); }
function setFilter(type) {
  filterType = type;
  document.querySelectorAll('#filterChips .chip').forEach(el => el.classList.toggle('chip-active', el.dataset.filter === type));
  renderCards();
}
function setSort(value) { sortBy = value; renderCards(); }
function toggleView() {
  viewMode = viewMode === 'grid' ? 'list' : 'grid';
  const btn = document.getElementById('viewToggle');
  if (btn) btn.innerHTML = viewMode === 'grid' ? '<i class="fa-solid fa-list"></i>' : '<i class="fa-solid fa-grip"></i>';
  renderCards();
}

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

function parseScannedCode(text) {
  const result = { operator: '', number: '', iccid: '', type: 'physical', activationCode: '', smdpAddress: '', matchingId: '', notes: 'Importato da scansione', tags: 'scan', maxUses: null, usedCount: 0, expiry: '', pin: '', puk: '', history: [], attachment: null };
  const clean = (text || '').trim();
  if (clean.startsWith('LPA:')) {
    result.type = 'esim';
    result.activationCode = clean;
    result.tags = 'qr,esim';
    const parts = clean.split('$');
    result.smdpAddress = parts[1] || '';
    result.matchingId = parts[2] || '';
    const domain = result.smdpAddress.toLowerCase();
    if (domain.includes('vodafone')) result.operator = 'Vodafone';
    else if (domain.includes('tim')) result.operator = 'TIM';
    else if (domain.includes('wind')) result.operator = 'WindTre';
    else if (domain.includes('iliad')) result.operator = 'Iliad';
    else if (domain.includes('fastweb')) result.operator = 'Fastweb';
    else if (domain.includes('ho')) result.operator = 'ho.';
    else if (domain.includes('poste')) result.operator = 'PosteMobile';
    else if (domain.includes('kena')) result.operator = 'Kena';
    else if (domain.includes('very')) result.operator = 'Very Mobile';
    else result.operator = 'eSIM';
    result.notes = 'Importato da QR eSIM';
  } else if (isValidICCID(clean)) {
    result.iccid = clean.replace(/[^0-9]/g, '');
    result.operator = 'SIM fisica';
    result.notes = 'ICCID scansionato da SIM fisica';
    result.tags = 'physical,iccid';
  } else {
    const iccidMatch = clean.match(/\b(89\d{17,18})\b/);
    if (iccidMatch && isValidICCID(iccidMatch[1])) {
      result.iccid = iccidMatch[1];
      result.operator = 'SIM fisica';
      result.notes = 'ICCID estratto da scansione';
    } else {
      result.activationCode = clean;
      result.type = 'esim';
      result.operator = 'eSIM';
    }
  }
  return result;
}

function showImportConfirmation(parsed) {
  // Always open form after scan so user can add PIN/PUK
  openFormModal(parsed);
  return;
  // original confirmation disabled
  if (false) {
  const isPhysical = parsed.type === 'physical';
  const summary = ['Tipo: ' + (isPhysical ? 'SIM fisica' : 'eSIM'), 'Operatore: ' + (parsed.operator || '-'), parsed.iccid ? 'ICCID: ' + parsed.iccid : ''].filter(Boolean).join('\n');
  if (confirm('Dati estratti:\n\n' + summary + '\n\nImportare?')) {
    addHistory(parsed, 'Importato da scansione');
    sims.push(parsed);
    saveData();
    renderCards();
    alert((isPhysical ? 'SIM fisica' : 'eSIM') + ' importata!');
  } else {
    openFormModal(parsed);
  }
}

function addHistory(sim, action) {
  if (!sim.history) sim.history = [];
  sim.history.push({ date: new Date().toISOString(), action });
}

async function apiCall(action, data) {
  try {
    const res = await fetch('/api/db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data }) });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  } catch (err) {
    console.error('API error:', err);
    useApi = false;
    return null;
  }
}

function openFormModal(data = {}, editIndex = null) {
  const isEdit = editIndex !== null;
  const existing = isEdit ? sims[editIndex] : {};
  const d = { ...existing, ...data };
  const modal = document.createElement('div');
  modal.className = 'fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4';
  modal.innerHTML = `<div class="bg-slate-800 rounded-2xl p-6 w-full max-w-lg text-white max-h-[90vh] overflow-y-auto">
    <h2 class="text-xl font-bold mb-4">${isEdit ? 'Modifica SIM' : 'Nuova SIM / eSIM'}</h2>
    <form id="simForm" class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">Nome / Etichetta</label><input name="name" value="${d.name || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" placeholder="es. SIM lavoro, eSIM viaggio"></div>
        <div><label class="text-sm text-slate-300">Dispositivo</label><input name="device" value="${d.device || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" placeholder="es. iPhone 15, Samsung S24"></div>
      </div>
      <div><label class="text-sm text-slate-300">Operatore</label><input name="operator" value="${d.operator || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" required></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">Numero</label><input name="number" value="${d.number || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"></div>
        <div><label class="text-sm text-slate-300">Tipo</label><select name="type" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"><option value="physical" ${d.type !== 'esim' ? 'selected' : ''}>Fisica</option><option value="esim" ${d.type === 'esim' ? 'selected' : ''}>eSIM</option></select></div>
      </div>
      <div><label class="text-sm text-slate-300">ICCID</label><input name="iccid" value="${d.iccid || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" oninput="validateICCIDField(this)"><p id="iccidFeedback" class="text-xs mt-1"></p></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">PIN</label><input name="pin" value="${d.pin || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"></div>
        <div><label class="text-sm text-slate-300">PUK</label><input name="puk" value="${d.puk || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"></div>
      </div>
      <div><label class="text-sm text-slate-300">Codice attivazione / LPA</label><textarea name="activationCode" rows="2" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg">${d.activationCode || ''}</textarea></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">Max utilizzi</label><input name="maxUses" type="number" value="${d.maxUses || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" placeholder="Illimitato"></div>
        <div><label class="text-sm text-slate-300">Scadenza</label><input name="expiry" type="date" value="${d.expiry || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"></div>
      </div>
      <div><label class="text-sm text-slate-300">Tag</label><input name="tags" value="${d.tags || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"></div>
      <div><label class="text-sm text-slate-300">Note</label><textarea name="notes" rows="2" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg">${d.notes || ''}</textarea></div>
      <div class="flex justify-end gap-3 pt-4"><button type="button" onclick="this.closest('.fixed').remove()" class="px-4 py-2 text-slate-300">Annulla</button><button type="submit" class="px-6 py-2 bg-indigo-600 rounded-lg">Salva</button></div>
    </form>
  </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#simForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const iccid = fd.get('iccid');
    if (iccid && !isValidICCID(iccid)) { if (!confirm('ICCID non valido secondo Luhn. Continuare comunque?')) return; }
    const sim = { name: fd.get('name') || '', device: fd.get('device') || '', operator: fd.get('operator'), number: fd.get('number') || '', iccid: iccid || '', type: fd.get('type'), activationCode: fd.get('activationCode') || '', smdpAddress: d.smdpAddress || '', matchingId: d.matchingId || '', maxUses: fd.get('maxUses') ? parseInt(fd.get('maxUses')) : null, usedCount: d.usedCount || 0, notes: fd.get('notes') || '', tags: fd.get('tags') || '', expiry: fd.get('expiry') || '', pin: fd.get('pin') || '', puk: fd.get('puk') || '', history: d.history || [], attachment: d.attachment || null };
    if (isEdit) { addHistory(sim, 'Modificato'); sims[editIndex] = sim; } else { addHistory(sim, 'Creato'); sims.push(sim); }
    saveData(); renderCards(); modal.remove();
  };
}

function validateICCIDField(input) {
  const fb = document.getElementById('iccidFeedback');
  if (!input.value) { fb.textContent = ''; return; }
  const valid = isValidICCID(input.value);
  fb.textContent = valid ? '✓ ICCID valido' : 'ICCID non valido';
  fb.className = 'text-xs mt-1 ' + (valid ? 'text-emerald-400' : 'text-red-400');
}

function duplicateSim(i) {
  const copy = JSON.parse(JSON.stringify(sims[i]));
  copy.operator = (copy.operator || '') + ' (copia)';
  copy.usedCount = 0;
  copy.history = [];
  addHistory(copy, 'Duplicata');
  sims.push(copy);
  saveData();
  renderCards();
}

function importFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.csv';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (file.name.endsWith('.json')) {
          const data = JSON.parse(reader.result);
          const arr = Array.isArray(data) ? data : [data];
          arr.forEach(s => { addHistory(s, 'Importato da file'); sims.push(s); });
          saveData(); renderCards();
          alert(arr.length + ' SIM importate');
        } else {
          alert('Import CSV non ancora supportato. Usa JSON.');
        }
      } catch (err) { alert('Errore import: ' + err.message); }
    };
    reader.readAsText(file);
  };
  input.click();
}

function showStats() {
  const total = sims.length;
  const esim = sims.filter(s => s.type === 'esim').length;
  const physical = total - esim;
  const expiring = sims.filter(s => s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000)).length;
  const operators = {};
  sims.forEach(s => { operators[s.operator || 'Altro'] = (operators[s.operator || 'Altro'] || 0) + 1; });
  const opList = Object.entries(operators).map(([k,v]) => k + ': ' + v).join('\n');
  alert(`Statistiche\n\nTotale: ${total}\neSIM: ${esim}\nFisiche: ${physical}\nIn scadenza (30gg): ${expiring}\n\nOperatori:\n${opList}`);
}

function incrementUse(i) {
  const s = sims[i];
  if (s.maxUses && s.usedCount >= s.maxUses) { alert('Limite utilizzi raggiunto!'); return; }
  s.usedCount = (s.usedCount || 0) + 1;
  addHistory(s, '+1 utilizzo');
  saveData(); renderCards();
}

function editSim(i) { openFormModal(sims[i], i); }
function addAttachment(i) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,.pdf';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { sims[i].attachment = { name: file.name, type: file.type, data: reader.result }; addHistory(sims[i], 'Allegato aggiunto'); saveData(); renderCards(); };
    reader.readAsDataURL(file);
  };
  input.click();
}

async function loadData() {
  const apiResult = await apiCall('load');
  if (apiResult && apiResult.data) { sims = apiResult.data; renderCards(); checkExpiryNotifications(); return; }
  const local = localStorage.getItem(STORAGE_KEY);
  if (local) sims = JSON.parse(local);
  renderCards();
  checkExpiryNotifications();
}

async function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sims));
  if (useApi) await apiCall('save', sims);
}

function getFilteredSims() {
  let filtered = sims.filter(s => {
    const matchSearch = !searchTerm || [s.name, s.device, s.operator, s.number, s.iccid, s.tags, s.pin].some(f => (f || '').toLowerCase().includes(searchTerm.toLowerCase()));
    let matchType = true;
    if (filterType === 'esim') matchType = s.type === 'esim';
    else if (filterType === 'physical') matchType = s.type !== 'esim';
    else if (filterType === 'expiring') matchType = s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000);
    return matchSearch && matchType;
  });
  if (sortBy === 'operator') filtered.sort((a,b) => (a.operator||'').localeCompare(b.operator||''));
  else if (sortBy === 'expiry') filtered.sort((a,b) => (a.expiry||'9999').localeCompare(b.expiry||'9999'));
  else if (sortBy === 'uses') filtered.sort((a,b) => (b.usedCount||0) - (a.usedCount||0));
  return filtered;
}

function renderCards() {
  const container = document.getElementById('app');
  if (!container) return;
  container.className = viewMode === 'grid' ? 'grid gap-4 md:grid-cols-2' : 'grid gap-3';
  const filtered = getFilteredSims();
  if (!filtered.length) { container.innerHTML = '<p class="text-slate-400 text-center py-8">Nessuna SIM trovata.</p>'; return; }
  container.innerHTML = filtered.map((s) => {
    const i = sims.indexOf(s);
    const expiryWarn = s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000);
    const usePercent = s.maxUses ? Math.min(100, Math.round((s.usedCount || 0) / s.maxUses * 100)) : 0;
    return `<div class="card p-4">
      <div class="flex justify-between items-start">
        <div><span class="font-bold text-lg">${s.name || s.operator || 'Sconosciuto'}</span>${s.device ? `<span class="ml-2 text-xs text-slate-400">${s.device}</span>` : ''}<span class="ml-2 text-xs px-2 py-1 rounded-full ${s.type === 'esim' ? 'type-esim' : 'type-physical'}">${s.type === 'esim' ? 'eSIM' : 'Fisica'}</span></div>
        <div class="flex gap-2 text-sm">
          <button onclick="editSim(${i})" class="text-indigo-400">Modifica</button>
          <button onclick="duplicateSim(${i})" class="text-amber-400">Duplica</button>
          <button onclick="deleteSim(${i})" class="text-red-400">Elimina</button>
        </div>
      </div>
      <p class="text-sm text-slate-300 mt-2">${s.number || '-'} · ICCID: ${s.iccid || '-'}</p>
      ${s.pin ? `<p class="text-xs text-slate-400">PIN: ${s.pin} ${s.puk ? '· PUK: ' + s.puk : ''}</p>` : ''}
      ${s.tags ? `<div class="mt-2"><span class="chip">${s.tags}</span></div>` : ''}
      <div class="mt-3">
        <div class="flex justify-between text-xs text-slate-400 mb-1"><span>Utilizzi</span><span>${s.usedCount || 0}${s.maxUses ? ' / ' + s.maxUses : ''}</span></div>
        ${s.maxUses ? `<div class="progress-bar"><div class="progress-fill" style="width:${usePercent}%"></div></div>` : ''}
        ${s.type === 'esim' ? `<button onclick="incrementUse(${i})" class="mt-2 text-xs bg-emerald-600 text-white px-2 py-1 rounded">+1 utilizzo</button>` : ''}
      </div>
      ${s.expiry ? `<p class="text-xs mt-2 ${expiryWarn ? 'text-orange-400' : 'text-slate-400'}">Scadenza: ${s.expiry}</p>` : ''}
      <div class="mt-3 flex flex-wrap gap-2">
        <button onclick="showQR(${i})" class="text-xs bg-indigo-600 text-white px-2 py-1 rounded">QR</button>
        <button onclick="exportOne(${i})" class="text-xs bg-slate-600 text-white px-2 py-1 rounded">JSON</button>
        <button onclick="addAttachment(${i})" class="text-xs bg-purple-600 text-white px-2 py-1 rounded">Allegato</button>
      </div>
    </div>`;
  }).join('');
}

function checkExpiryNotifications() {
  const today = new Date().toISOString().slice(0,10);
  if (localStorage.getItem(NOTIFY_KEY) === today) return;
  const soon = sims.filter(s => s.expiry && new Date(s.expiry) < new Date(Date.now() + 15*24*60*60*1000));
  if (soon.length) {
    localStorage.setItem(NOTIFY_KEY, today);
    if (Notification.permission === 'granted') new Notification('SIM in scadenza', { body: soon.length + ' SIM scadono entro 15 giorni' });
    else if (Notification.permission !== 'denied') Notification.requestPermission();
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

function backupAll() {
  const blob = new Blob([JSON.stringify(sims, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'backup-archivio-sim-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
}

function openModal() { openFormModal({ type: 'physical' }); }
function deleteSim(i) { if (confirm('Eliminare?')) { sims.splice(i, 1); saveData(); renderCards(); } }

function showQR(i) {
  const s = sims[i];
  const text = s.activationCode || s.iccid || s.number || 'Nessun dato';
  if (typeof QRCode !== 'undefined') {
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50';
    modal.innerHTML = `<div class="bg-slate-800 p-6 rounded-2xl text-center text-white"><h3 class="font-bold mb-4">QR Code</h3><div id="qrcode"></div><p class="text-xs mt-2 break-all">${text}</p><button onclick="this.closest('.fixed').remove()" class="mt-4 px-4 py-2 bg-slate-600 rounded">Chiudi</button></div>`;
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
  const header = 'Operatore,Numero,ICCID,Tipo,Utilizzi,Max,Tag,Scadenza,PIN,PUK,LPA\n';
  const rows = getFilteredSims().map(s => [s.operator, s.number, s.iccid, s.type, s.usedCount, s.maxUses, s.tags, s.expiry, s.pin, s.puk, s.activationCode || ''].join(',')).join('\n');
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

function openCloudSettings() { alert('Neon è collegato automaticamente tramite Vercel (DATABASE_URL).'); }

function takeScanResult(raw) {
  if (!raw) return;
  let payload;
  try { payload = JSON.parse(raw); } catch { return; }
  if (!payload?.text) return;
  localStorage.removeItem('esim_scan_result');
  showImportConfirmation(parseScannedCode(payload.text));
}

async function openQRScanner() {
  const modal = document.createElement('div');
  modal.id = 'qrScannerModal';
  modal.className = 'fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4';
  modal.innerHTML = `<div class="bg-slate-800 rounded-2xl p-6 w-full max-w-md text-center text-white"><h3 class="text-lg font-bold mb-2">Scansiona SIM / eSIM</h3><p class="text-xs text-slate-400 mb-4">Inquadra il QR eSIM o il codice ICCID sulla SIM fisica</p><div id="qr-reader" class="w-full mb-4"></div><p id="scan-result" class="text-sm text-slate-300 mb-2">In attesa...</p><div class="flex gap-2 justify-center"><button id="switchCamBtn" onclick="switchCamera()" class="px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm hidden">Cambia fotocamera</button><button onclick="stopScanner()" class="px-4 py-2 bg-red-600 text-white rounded-lg">Chiudi</button></div></div>`;
  document.body.appendChild(modal);
  if (typeof Html5Qrcode === 'undefined') { document.getElementById('scan-result').textContent = 'Libreria scanner non caricata'; return; }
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
    document.getElementById('scan-result').textContent = 'Codice letto!';
    const parsed = parseScannedCode(decodedText);
    stopScanner();
    setTimeout(() => showImportConfirmation(parsed), 300);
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
  loadData();
  window.addEventListener('storage', (event) => { if (event.key === 'esim_scan_result') takeScanResult(event.newValue); });
});
