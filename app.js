const STORAGE_KEY = 'simArchive_v1';
const NOTIFY_KEY = 'lastNotifyDate';
let sims = [];
let devices = [];
let useApi = true;
let html5QrCode = null;
let availableCameras = [];
let currentCameraIndex = 0;
let searchTerm = '';
let filterType = 'all';
let sortBy = 'default';
let viewMode = 'grid';
let scanMode = 'full';
const OPERATORS = [
  { value: 'TIM', label: 'TIM' },
  { value: 'Vodafone', label: 'Vodafone' },
  { value: 'WindTre', label: 'WindTre' },
  { value: 'Iliad', label: 'Iliad' },
  { value: 'Fastweb', label: 'Fastweb' },
  { value: 'Kena', label: 'Kena (TIM)' },
  { value: 'PosteMobile', label: 'PosteMobile (TIM)' },
  { value: 'Lycamobile', label: 'Lycamobile (TIM)' },
  { value: 'Tiscali Mobile', label: 'Tiscali Mobile (TIM)' },
  { value: 'ho.', label: 'ho. (Fastweb + Vodafone)' },
  { value: 'CoopVoce', label: 'CoopVoce (Fastweb + Vodafone)' },
  { value: '1Mobile', label: '1Mobile (Fastweb + Vodafone)' },
  { value: 'Digi Mobil', label: 'Digi Mobil (Fastweb + Vodafone)' },
  { value: 'Sky Mobile', label: 'Sky Mobile (Fastweb + Vodafone)' },
  { value: 'Enel Mobile', label: 'Enel Mobile (Fastweb + Vodafone)' },
  { value: 'Very Mobile', label: 'Very Mobile (WindTre)' },
  { value: 'spusu', label: 'spusu (WindTre)' },
  { value: 'CMLink', label: 'CMLink (WindTre)' },
  { value: 'Airalo', label: 'Airalo' },
  { value: 'Holafly', label: 'Holafly' },
  { value: 'Nomad', label: 'Nomad' },
  { value: 'Saily', label: 'Saily' },
  { value: 'Ubigi', label: 'Ubigi' },
  { value: 'Altro', label: 'Altro' }
];


const DEVICE_TYPES = [
  { value: 'phone', label: 'Telefono' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'router', label: 'Router' },
  { value: 'watch', label: 'Orologio' }
];
const NETWORKS = {
  TIM: 'TIM', Kena: 'TIM', PosteMobile: 'TIM', Lycamobile: 'TIM', 'Tiscali Mobile': 'TIM',
  Vodafone: 'Vodafone', 'ho.': 'Vodafone', CoopVoce: 'Vodafone', '1Mobile': 'Vodafone', 'Digi Mobil': 'Vodafone', 'Sky Mobile': 'Vodafone', 'Enel Mobile': 'Vodafone', Fastweb: 'Vodafone',
  WindTre: 'WindTre', 'Very Mobile': 'WindTre', spusu: 'WindTre', CMLink: 'WindTre',
  Iliad: 'Iliad'
};

function deviceTypeLabel(type) {
  return (DEVICE_TYPES.find((item) => item.value === type) || DEVICE_TYPES[0]).label;
}

function defaultMaxSims(type) {
  return type === 'tablet' || type === 'watch' ? 1 : 2;
}

function guessType(name) {
  const value = (name || '').toLowerCase();
  if (/ipad|tablet|tab /.test(value)) return 'tablet';
  if (/router|modem|fritz|cudy|tp-link|archer/.test(value)) return 'router';
  if (/watch|orologio|apple watch/.test(value)) return 'watch';
  return 'phone';
}

function deviceIcon(type) {
  return { phone: 'fa-mobile-screen', tablet: 'fa-tablet-screen-button', router: 'fa-wifi', watch: 'fa-clock' }[type] || 'fa-mobile-screen';
}

function slotDots(count, max) {
  return Array.from({ length: max }, (_, i) => `<span class="inline-block w-2.5 h-2.5 rounded-full ${i < count ? 'bg-indigo-400' : 'bg-slate-600'}"></span>`).join('');
}

function deviceMax(device) {
  return device && device.maxSims ? device.maxSims : defaultMaxSims(device && device.type);
}

function simsOn(deviceId, exceptIndex) {
  return sims.filter((sim, index) => sim.deviceId === deviceId && sim.status !== 'archived' && index !== exceptIndex).length;
}

function findDevice(id) {
  return devices.find((item) => item.id === id) || null;
}

function deviceLabel(sim) {
  const device = findDevice(sim.deviceId);
  return device ? device.name : (sim.device || '');
}

function networkOf(operator) {
  return NETWORKS[operator] || operator || '';
}


const ROLES = [
  { value: 'primary', label: 'Principale' },
  { value: 'secondary', label: 'Secondaria' },
  { value: 'data', label: 'Solo dati' },
  { value: 'backup', label: 'Riserva' }
];

function roleLabel(role) {
  return (ROLES.find((item) => item.value === role) || ROLES[0]).label;
}

function slotFields(sim) {
  const device = findDevice(sim.deviceId);
  const max = device ? deviceMax(device) : 2;
  const slots = Array.from({ length: max }, (_, i) => `<option value="${i + 1}" ${Number(sim.slot) === i + 1 ? 'selected' : ''}>Slot ${i + 1}</option>`).join('');
  const roles = ROLES.map((item) => `<option value="${item.value}" ${sim.role === item.value ? 'selected' : ''}>${item.label}</option>`).join('');
  return `<div id="slotFields" class="${device ? '' : 'hidden'}">
    <div class="grid grid-cols-2 gap-3">
      <div><label class="text-sm text-slate-300">Slot</label><select name="slot" onchange="updateSlotHint()" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg">${slots}</select></div>
      <div><label class="text-sm text-slate-300">Priorità</label><select name="role" onchange="updateSlotHint()" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg">${roles}</select></div>
    </div>
    <p id="slotHint" class="text-xs mt-1"></p>
  </div>`;
}


function slotConflict(sim, editIndex) {
  if (!sim.deviceId) return null;
  return sims.find((item, index) => item.deviceId === sim.deviceId && index !== editIndex && item.status !== 'archived' && item.slot === sim.slot) || null;
}

function primaryConflict(sim, editIndex) {
  if (!sim.deviceId || sim.role !== 'primary') return null;
  return sims.find((item, index) => item.deviceId === sim.deviceId && index !== editIndex && item.status !== 'archived' && item.role === 'primary') || null;
}

function resolveConflicts(sim, editIndex) {
  const notes = [];
  const occupant = slotConflict(sim, editIndex);
  if (occupant) {
    const previous = isFinite(editIndex) && sims[editIndex] && sims[editIndex].deviceId === sim.deviceId ? sims[editIndex].slot : null;
    const free = [];
    const device = findDevice(sim.deviceId);
    for (let n = 1; n <= deviceMax(device); n++) {
      if (n !== sim.slot && !sims.some((item, index) => item.deviceId === sim.deviceId && index !== editIndex && item !== occupant && item.slot === n)) free.push(n);
    }
    occupant.slot = previous && previous !== sim.slot ? previous : (free[0] || occupant.slot);
    addHistory(occupant, 'Spostata allo slot ' + occupant.slot + ' per conflitto');
    notes.push(occupant.name + ' spostata allo slot ' + occupant.slot);
  }
  const primary = primaryConflict(sim, editIndex);
  if (primary && primary !== occupant) {
    primary.role = 'secondary';
    addHistory(primary, 'Diventata secondaria');
    notes.push(primary.name + ' è ora secondaria');
  } else if (primary && primary === occupant) {
    primary.role = 'secondary';
    notes.push(occupant.name + ' è ora secondaria');
  }
  return notes;
}

function updateSlotHint() {
  const form = document.getElementById('simForm');
  const hint = document.getElementById('slotHint');
  if (!form || !hint) return;
  const deviceId = form.querySelector('[name="deviceId"]').value;
  const slot = parseInt(form.querySelector('[name="slot"]').value, 10);
  const role = form.querySelector('[name="role"]').value;
  const editIndex = Number(form.dataset.editIndex);
  const probe = { deviceId, slot, role };
  const occupant = slotConflict(probe, editIndex);
  const primary = primaryConflict(probe, editIndex);
  const parts = [];
  if (occupant) parts.push('Slot ' + slot + ' è di ' + (occupant.name || occupant.operator) + ': al salvataggio viene spostata');
  if (primary) parts.push((primary.name || primary.operator) + ' è già principale: diventerà secondaria');
  hint.textContent = parts.join('. ');
  hint.className = 'text-xs mt-1 ' + (parts.length ? 'text-amber-400' : 'text-slate-500');
}

function refreshSlotFields() {
  const form = document.getElementById('simForm');
  if (!form) return;
  const device = findDevice(form.querySelector('[name="deviceId"]').value);
  const box = document.getElementById('slotFields');
  if (!box) return;
  box.classList.toggle('hidden', !device);
  box.classList.toggle('grid', !!device);
  if (!device) return;
  const slot = form.querySelector('[name="slot"]');
  const current = slot.value;
  slot.innerHTML = Array.from({ length: deviceMax(device) }, (_, i) => `<option value="${i + 1}">Slot ${i + 1}</option>`).join('');
  if ([...slot.options].some((option) => option.value === current)) slot.value = current;
}

function deviceOptions(selected) {
  const options = `<option value="">Nessun dispositivo</option>` + devices.map((device) => {
    const free = deviceMax(device) - simsOn(device.id);
    const note = free > 0 ? free + ' liberi' : 'pieno';
    return `<option value="${device.id}" ${device.id === selected ? 'selected' : ''}>${escapeHtml(device.name)} · ${deviceTypeLabel(device.type)} · ${note}</option>`;
  }).join('');
  return `<div>
    <label class="text-sm text-slate-300">Dispositivo</label>
    <div class="flex gap-2 mt-1">
      <select name="deviceId" onchange="refreshSlotFields()" class="flex-1 px-3 py-2 bg-slate-700 rounded-lg">${options}</select>
      <button type="button" onclick="manageDevices()" class="px-3 py-2 bg-slate-700 rounded-lg" title="Gestisci"><i class="fa-solid fa-pen"></i></button>
    </div>
  </div>`;
}

function manageDevices() {
  const existing = document.getElementById('deviceModal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'deviceModal';
  modal.className = 'fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4';
  const rows = devices.map((device) => {
    const count = simsOn(device.id);
    const max = deviceMax(device);
    const types = DEVICE_TYPES.map((item) => `<option value="${item.value}" ${item.value === device.type ? 'selected' : ''}>${item.label}</option>`).join('');
    return `<div class="py-3 border-b border-slate-700">
      <div class="flex items-center gap-2">
        <i class="fa-solid ${deviceIcon(device.type)} text-slate-400 w-5"></i>
        <input value="${escapeHtml(device.name)}" onchange="renameDevice('${device.id}', this.value)" class="flex-1 px-2 py-1 bg-slate-700 rounded">
        <button type="button" onclick="deleteDevice('${device.id}')" class="text-red-400 text-sm">Elimina</button>
      </div>
      <div class="mt-2 flex items-center gap-2">
        <select onchange="setDeviceType('${device.id}', this.value)" class="flex-1 px-2 py-1 bg-slate-700 rounded text-sm">${types}</select>
        <label class="text-xs text-slate-400">Slot</label>
        <input type="number" min="1" max="4" value="${max}" onchange="setDeviceMax('${device.id}', this.value)" class="w-14 px-2 py-1 bg-slate-700 rounded text-sm">
        <span class="text-xs ${count > max ? 'text-amber-400' : 'text-slate-400'}">${count}/${max}</span>
      </div>
      <div class="mt-2 flex gap-1">${slotDots(Math.min(count, max), max)}</div>
    </div>`;
  }).join('') || '<p class="text-sm text-slate-400 py-4">Nessun dispositivo. Aggiungine uno sotto.</p>';
  const types = DEVICE_TYPES.map((item) => `<option value="${item.value}">${item.label}</option>`).join('');
  modal.innerHTML = `<div class="bg-slate-800 rounded-2xl p-6 w-full max-w-md text-white max-h-[90vh] overflow-y-auto">
    <div class="flex justify-between items-center mb-4"><h2 class="text-xl font-bold">Dispositivi</h2><button onclick="document.getElementById('deviceModal').remove()" class="text-slate-400">Chiudi</button></div>
    <div class="mb-4">${rows}</div>
    <form id="deviceForm" class="space-y-2 border-t border-slate-700 pt-4">
      <p class="text-sm text-slate-300">Nuovo dispositivo</p>
      <input name="name" required placeholder="Nome, es. iPhone Alex" class="w-full px-3 py-2 bg-slate-700 rounded-lg">
      <div class="grid grid-cols-2 gap-2">
        <select name="type" onchange="document.getElementById('maxSimsInput').value = defaultMaxSims(this.value)" class="px-3 py-2 bg-slate-700 rounded-lg">${types}</select>
        <input id="maxSimsInput" name="maxSims" type="number" min="1" max="4" value="2" class="px-3 py-2 bg-slate-700 rounded-lg" title="Slot SIM">
      </div>
      <button class="w-full py-2 bg-indigo-600 rounded-lg">Aggiungi</button>
    </form>
  </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#deviceForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const type = fd.get('type');
    devices.push({ id: 'dev_' + Date.now().toString(36), name: fd.get('name').trim(), type, maxSims: parseInt(fd.get('maxSims'), 10) || defaultMaxSims(type) });
    saveData();
    refreshDeviceSelects();
    manageDevices();
    renderCards();
  };
}

function renameDevice(id, value) {
  const device = findDevice(id);
  const name = (value || '').trim();
  if (!device || !name) return;
  device.name = name;
  sims.forEach((sim) => { if (sim.deviceId === id) sim.device = name; });
  saveData();
  refreshDeviceSelects();
  renderCards();
}

function setDeviceType(id, type) {
  const device = findDevice(id);
  if (!device) return;
  device.type = type;
  if (!device.maxSims) device.maxSims = defaultMaxSims(type);
  saveData();
  refreshDeviceSelects();
  manageDevices();
  renderCards();
}

function setDeviceMax(id, value) {
  const device = findDevice(id);
  if (!device) return;
  const parsed = parseInt(value, 10);
  if (!parsed || parsed < 1) return;
  device.maxSims = parsed;
  saveData();
  manageDevices();
  renderCards();
}

function refreshDeviceSelects() {
  document.querySelectorAll('[name="deviceId"]').forEach((select) => {
    const current = select.value;
    select.innerHTML = `<option value="">Nessun dispositivo</option>` + devices.map((device) => `<option value="${device.id}">${escapeHtml(device.name)} · ${deviceTypeLabel(device.type)}</option>`).join('');
    select.value = current;
  });
}

function deleteDevice(id) {
  const used = sims.some((sim) => sim.deviceId === id);
  if (used && !confirm('Ci sono SIM su questo dispositivo. Le stacco e lo elimino?')) return;
  sims.forEach((sim) => { if (sim.deviceId === id) { sim.deviceId = ''; sim.device = ''; } });
  devices = devices.filter((device) => device.id !== id);
  saveData();
  manageDevices();
  renderCards();
}

function migrateDevices() {
  let changed = false;
  sims.forEach((sim) => {
    if (sim.device && !sim.deviceId) {
      let found = devices.find((device) => device.name.toLowerCase() === sim.device.toLowerCase());
      if (!found) {
        found = { id: 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: sim.device, type: guessType(sim.device) };
        devices.push(found);
      }
      sim.deviceId = found.id;
      changed = true;
    }
    const device = findDevice(sim.deviceId);
    if (device && sim.device !== device.name) { sim.device = device.name; changed = true; }
    if (device && device.type === 'phone' && guessType(device.name) !== 'phone') { device.type = guessType(device.name); changed = true; }
    if (device && !device.maxSims) { device.maxSims = defaultMaxSims(device.type); changed = true; }
  });
  return changed;
}

function operatorFields(current) {
  const value = current || '';
  const known = OPERATORS.some((op) => op.value === value);
  const options = `<option value="" ${!value ? 'selected' : ''}>Seleziona</option>` + OPERATORS.map((op) => `<option value="${escapeHtml(op.value)}" ${value === op.value ? 'selected' : ''}>${escapeHtml(op.label)}</option>`).join('');
  const custom = known || !value ? '' : value;
  return `<div>
    <label class="text-sm text-slate-300">Operatore</label>
    <select name="operator" onchange="toggleCustomOperator(this)" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" required>${options}</select>
    <input name="operatorCustom" value="${escapeHtml(custom)}" placeholder="Altro operatore" class="w-full mt-2 px-3 py-2 bg-slate-700 rounded-lg ${known || !value ? 'hidden' : ''}">
  </div>`;
}

function toggleCustomOperator(select) {
  const input = select.parentElement.querySelector('[name="operatorCustom"]');
  if (!input) return;
  const other = select.value === 'Altro';
  input.classList.toggle('hidden', !other);
  if (!other) input.value = '';
  else input.focus();
}

function chosenOperator(fd) {
  const selected = fd.get('operator') || '';
  if (selected === 'Altro') return (fd.get('operatorCustom') || '').trim();
  return selected;
}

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

function iccidDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

function luhnCheck(digits) {
  let sum = 0;
  let doubleIt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits.charCodeAt(i) - 48;
    if (doubleIt) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleIt = !doubleIt;
  }
  return sum % 10 === 0;
}

function suggestLuhn(digits) {
  const body = digits.slice(0, -1);
  let sum = 0;
  let doubleIt = true;
  for (let i = body.length - 1; i >= 0; i--) {
    let digit = body.charCodeAt(i) - 48;
    if (doubleIt) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
    doubleIt = !doubleIt;
  }
  return body + ((10 - (sum % 10)) % 10);
}

function luhnStatus(iccid) {
  const digits = iccidDigits(iccid);
  if (!digits) return { ok: true, text: '' };
  if (!digits.startsWith('89')) return { ok: false, text: 'ICCID non inizia con 89' };
  if (digits.length !== 19 && digits.length !== 20) return { ok: false, text: 'ICCID: servono 19 o 20 cifre' };
  if (!luhnCheck(digits)) {
    const fixed = suggestLuhn(digits);
    return { ok: false, text: 'Luhn non valido. Cifra corretta: ' + fixed.slice(-1), suggestion: fixed };
  }
  return { ok: true, text: 'Luhn valido' };
}

function applyLuhnSuggestion() {
  const input = document.getElementById('iccidInput');
  if (!input) return;
  const status = luhnStatus(input.value);
  if (!status.suggestion) return;
  input.value = status.suggestion;
  validateICCIDField(input);
}

function isValidICCID(iccid) {
  return luhnStatus(iccid).ok && iccidDigits(iccid).length > 0;
}

function formatPhone(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  if (digits.startsWith('+')) {
    if (!digits.startsWith('+39')) return raw;
    digits = digits.slice(3);
  } else if (digits.startsWith('39') && digits.length >= 11) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^3\d{8,9}$/.test(digits)) return raw;
  const grouped = digits.length === 10
    ? digits.slice(0, 3) + ' ' + digits.slice(3, 6) + ' ' + digits.slice(6)
    : digits.slice(0, 3) + ' ' + digits.slice(3, 6) + ' ' + digits.slice(6);
  return '+39 ' + grouped;
}

function formatNumberField(input) {
  input.value = formatPhone(input.value);
  liveValidate(input, 'number');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '\u0026amp;')
    .replace(/</g, '\u0026lt;')
    .replace(/>/g, '\u0026gt;')
    .replace(/"/g, '\u0026quot;')
    .replace(/'/g, '\u0026#39;');
}

function guessOperator(domain) {
  const host = String(domain || '').toLowerCase().split('/')[0].split(':')[0];
  const labels = host.split('.');
  const label = (token) => labels.some((part) => part === token || part.startsWith(token + '-') || part.endsWith('-' + token));
  const has = (token) => host.includes(token);
  if (has('vodafone') || host.startsWith('vfg.')) return 'Vodafone';
  if (has('windtre') || label('wind')) return 'WindTre';
  if (has('iliad')) return 'Iliad';
  if (has('fastweb')) return 'Fastweb';
  if (has('postemobile') || label('poste')) return 'PosteMobile';
  if (has('kena')) return 'Kena';
  if (has('verymobile') || label('very')) return 'Very Mobile';
  if (has('ho-mobile') || has('homobile')) return 'ho.';
  if (label('tim') || has('telecomitalia')) return 'TIM';
  if (has('coopvoce')) return 'CoopVoce';
  if (has('airalo')) return 'Airalo';
  if (has('holafly')) return 'Holafly';
  if (has('nomad')) return 'Nomad';
  if (has('saily')) return 'Saily';
  if (has('ubigi')) return 'Ubigi';
  if (has('truphone') || has('1global')) return 'Truphone';
  if (has('gigsky')) return 'GigSky';
  if (has('orange')) return 'Orange';
  if (has('lycamobile')) return 'Lycamobile';
  if (has('lebara')) return 'Lebara';
  return '';
}

function decodeOnce(value) {
  try {
    const decoded = decodeURIComponent(value);
    return decoded === value ? value : decoded;
  } catch {
    return value;
  }
}

function extractLpa(raw) {
  let text = String(raw || '').replace(/^\uFEFF/, '').trim();
  text = text.replace(/^(?:QR[-_ ]?Code|QRCODE)\s*:\s*/i, '');
  if (/^https?:\/\//i.test(text)) {
    text = decodeOnce(text);
    const card = text.match(/[?&#](?:carddata|lpa)=([^&#\s]+)/i);
    if (card) text = decodeOnce(card[1]);
  }
  const prefixed = text.match(/LPA:\s*1\$[\s\S]+/i);
  if (prefixed) {
    let lpa = prefixed[0].trim().split(/\s/)[0];
    lpa = 'LPA:' + lpa.replace(/^lpa:\s*/i, '').replace(/\s*\$\s*/g, '$');
    return lpa;
  }
  const bare = text.match(/^1\$\S+/);
  if (bare) return 'LPA:' + bare[0].replace(/\s*\$\s*/g, '$');
  return '';
}

function splitLpa(lpa) {
  const body = lpa.replace(/^LPA:/i, '');
  const parts = body.split('$');
  const smdpAddress = (parts[1] || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const tail = parts.slice(2);
  let confirmationFlag = '';
  if (tail.length >= 2 && (tail[tail.length - 1] === '0' || tail[tail.length - 1] === '1')) confirmationFlag = tail.pop();
  if (tail.length >= 2 && /^\d+(?:\.\d+)+$/.test(tail[tail.length - 1])) tail.pop();
  return { smdpAddress, matchingId: tail.join('$'), confirmationFlag };
}

function parseScannedCode(text) {
  const result = { name: '', operator: '', number: '', iccid: '', type: 'physical', activationCode: '', smdpAddress: '', matchingId: '', confirmationCode: '', notes: 'Importato da scansione', tags: 'scan', maxUses: null, usedCount: 0, expiry: '', pin: '', puk: '', history: [], attachment: null };
  const clean = String(text || '').trim();
  const lpa = extractLpa(clean);
  if (lpa) {
    result.type = 'esim';
    result.activationCode = lpa;
    result.tags = 'qr,esim';
    const fields = splitLpa(lpa);
    result.smdpAddress = fields.smdpAddress;
    result.matchingId = fields.matchingId;
    const host = result.smdpAddress.split('/')[0];
    result.operator = guessOperator(host);
    result.name = result.operator || 'eSIM';
    result.notes = [
      'Importato da QR eSIM',
      'Codice letto: ' + lpa,
      fields.confirmationFlag === '1' ? 'Il QR indica che serve un confirmation code, da inserire a mano' : ''
    ].filter(Boolean).join('\n');
    return result;
  }
  const digits = clean.replace(/[^0-9]/g, '');
  const iccidMatch = clean.match(/\b(89\d{17,18})\b/);
  const candidate = (iccidMatch && iccidMatch[1]) || ((digits.length === 19 || digits.length === 20) && digits.startsWith('89') ? digits : '');
  if (candidate) {
    result.iccid = candidate;
    result.type = 'physical';
    result.operator = 'SIM fisica';
    result.name = 'SIM ' + result.iccid.slice(-4);
    const valid = isValidICCID(candidate);
    result.notes = valid ? 'ICCID letto dal codice' : 'ICCID letto dal codice, controllo Luhn non superato';
    result.tags = 'physical,iccid';
    return result;
  }
  result.type = 'esim';
  result.activationCode = clean;
  result.operator = 'eSIM';
  result.name = 'eSIM';
  result.notes = 'QR non in formato LPA. Testo salvato nel codice attivazione.';
  return result;
}

function showImportConfirmation(parsed) {
  openFormModal(parsed);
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
    <form id="simForm" data-edit-index="${isEdit ? editIndex : -1}" class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">Nome / Etichetta</label><input name="name" value="${d.name || ''}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" placeholder="es. SIM lavoro, eSIM viaggio"></div>
        ${deviceOptions(d.deviceId || '')}
        ${slotFields(d)}
      </div>
      ${operatorFields(d.operator)}
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">Numero</label><input name="number" value="${escapeHtml(formatPhone(d.number || ''))}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" oninput="liveValidate(this,'number')" onblur="formatNumberField(this)"><p id="numberFeedback" class="text-xs mt-1"></p></div>
        <div><label class="text-sm text-slate-300">Tipo</label><select name="type" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"><option value="physical" ${d.type !== 'esim' ? 'selected' : ''}>Fisica</option><option value="esim" ${d.type === 'esim' ? 'selected' : ''}>eSIM</option></select></div>
      </div>
      <div>
        <label class="text-sm text-slate-300">ICCID</label>
        <div class="flex gap-2 mt-1">
          <input id="iccidInput" name="iccid" value="${escapeHtml(d.iccid || '')}" class="flex-1 px-3 py-2 bg-slate-700 rounded-lg" oninput="validateICCIDField(this)">
          <button type="button" onclick="openIccidScanner()" class="px-3 py-2 bg-indigo-600 rounded-lg" title="Scansiona barcode ICCID"><i class="fa-solid fa-barcode"></i></button>
        </div>
        <p id="iccidFeedback" class="text-xs mt-1"></p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">PIN</label><input name="pin" value="${escapeHtml(d.pin || '')}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" oninput="liveValidate(this,'pin')"><p id="pinFeedback" class="text-xs mt-1"></p></div>
        <div><label class="text-sm text-slate-300">PUK</label><input name="puk" value="${escapeHtml(d.puk || '')}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" oninput="liveValidate(this,'puk')"><p id="pukFeedback" class="text-xs mt-1"></p></div>
      </div>
      <div><label class="text-sm text-slate-300">Codice attivazione / LPA</label><div class="flex gap-2 mt-1"><textarea name="activationCode" rows="2" class="flex-1 px-3 py-2 bg-slate-700 rounded-lg" oninput="liveValidate(this,'lpa')">${escapeHtml(d.activationCode || '')}</textarea><button type="button" onclick="pasteLpa()" class="px-3 py-2 bg-indigo-600 rounded-lg" title="Incolla LPA">Incolla</button></div><p id="lpaFeedback" class="text-xs mt-1"></p></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="text-sm text-slate-300">SM-DP+</label><input name="smdpAddress" value="${escapeHtml(d.smdpAddress || '')}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" placeholder="server operatore"></div>
        <div><label class="text-sm text-slate-300">Matching ID</label><input name="matchingId" value="${escapeHtml(d.matchingId || '')}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg"></div>
      </div>
      <div><label class="text-sm text-slate-300">Confirmation code</label><input name="confirmationCode" value="${escapeHtml(d.confirmationCode || '')}" class="w-full mt-1 px-3 py-2 bg-slate-700 rounded-lg" placeholder="Solo se l'operatore lo ha inviato a parte"></div>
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
  updateSlotHint();
  modal.querySelector('#simForm').onsubmit = (e) => {
    e.preventDefault();
    try {
    const fd = new FormData(e.target);
    const operator = chosenOperator(fd);
    const deviceId = fd.get('deviceId') || '';
    const deviceName = (findDevice(deviceId) || {}).name || '';
    const slot = deviceId ? parseInt(fd.get('slot'), 10) || 1 : null;
    const role = deviceId ? (fd.get('role') || 'primary') : '';
    const iccid = String(fd.get('iccid') || '').replace(/\D/g, '');
    const sim = { name: fd.get('name') || [operator, deviceName].filter(Boolean).join(' · ') || 'SIM', device: deviceName, deviceId, slot, role, operator: operator, number: formatPhone(fd.get('number') || ''), iccid, type: fd.get('type'), activationCode: fd.get('activationCode') || '', smdpAddress: fd.get('smdpAddress') || '', matchingId: fd.get('matchingId') || '', confirmationCode: fd.get('confirmationCode') || '', maxUses: fd.get('maxUses') ? parseInt(fd.get('maxUses')) : null, usedCount: d.usedCount || 0, notes: fd.get('notes') || '', tags: fd.get('tags') || '', expiry: fd.get('expiry') || '', pin: fd.get('pin') || '', puk: fd.get('puk') || '', history: d.history || [], attachment: d.attachment || null };
    if (sim.deviceId && sim.status !== 'archived') {
      const deviceObj = findDevice(sim.deviceId);
      const count = simsOn(sim.deviceId, isEdit ? editIndex : -1);
      if (deviceObj && count >= deviceMax(deviceObj) && !confirm(deviceObj.name + ' ha già ' + deviceMax(deviceObj) + ' SIM. Assegnarla comunque?')) return;
      const mates = sims.filter((item, index) => item.deviceId === sim.deviceId && index !== (isEdit ? editIndex : -1) && item.status !== 'archived');
      const resolved = resolveConflicts(sim, isEdit ? editIndex : -1);
      if (resolved.length) sim.notes = [sim.notes, 'Conflitti risolti: ' + resolved.join('; ')].filter(Boolean).join('\n');
    }
    const issues = validateSim({ ...sim, _index: isEdit ? editIndex : -1 });
    if (issues.length && !confirm('Dati da verificare:\n- ' + issues.join('\n- ') + '\n\nSalvare comunque?')) return;
    if (isEdit) {
      const previous = findDevice(existing.deviceId);
      const next = findDevice(sim.deviceId);
      if ((existing.deviceId || '') !== (sim.deviceId || '')) addHistory(sim, 'Spostata da ' + (previous ? previous.name : 'nessun dispositivo') + ' a ' + (next ? next.name : 'nessun dispositivo'));
      addHistory(sim, 'Modificato');
      sims[editIndex] = sim;
    } else { addHistory(sim, 'Creato'); sims.push(sim); }
    saveData(); renderCards(); modal.remove();
    } catch (err) {
      console.error(err);
      alert('Salvataggio non riuscito: ' + err.message);
    }
  };
}

function validateSim(sim) {
  const issues = [];
  const iccid = String(sim.iccid || '').replace(/\D/g, '');
  if (iccid) {
    if (!iccid.startsWith('89')) issues.push('ICCID non inizia con 89');
    if (iccid.length !== 19 && iccid.length !== 20) issues.push('ICCID deve avere 19 o 20 cifre');
    else if (!isValidICCID(iccid)) issues.push('ICCID non supera il controllo Luhn');
  }
  if (sim.pin && !/^\d{4,8}$/.test(sim.pin)) issues.push('PIN deve essere di 4-8 cifre');
  if (sim.puk && !/^\d{8}$/.test(sim.puk)) issues.push('PUK deve essere di 8 cifre');
  const number = String(sim.number || '').replace(/[\s.-]/g, '');
  if (number && !/^(\+39)?3\d{8,9}$/.test(number) && !/^0\d{6,10}$/.test(number)) issues.push('Numero non sembra un cellulare italiano');
  if ((sim.type || '') === 'esim') {
    const lpa = sim.activationCode || '';
    if (!lpa) issues.push('eSIM senza codice di attivazione');
    else if (!/^LPA:1\$[A-Za-z0-9.-]+\$/.test(lpa)) issues.push('Codice eSIM non è nel formato LPA:1$server$codice');
  }
  if (sim.expiry && Number.isNaN(new Date(sim.expiry).getTime())) issues.push('Scadenza non valida');
  if (!sim.operator) issues.push('Operatore mancante');
  const duplicate = iccid && sims.some((other, index) => normIccid(other.iccid) === iccid && index !== sim._index);
  if (duplicate) issues.push('ICCID già presente in un\'altra scheda');
  return issues;
}

function fieldFeedback(id, ok, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text || '';
  el.className = 'text-xs mt-1 ' + (ok ? 'text-emerald-400' : 'text-amber-400');
}

function validateICCIDField(input) {
  const status = luhnStatus(input.value);
  const extra = status.suggestion ? ' <button type="button" onclick="applyLuhnSuggestion()" class="underline">Applica</button>' : '';
  const el = document.getElementById('iccidFeedback');
  if (!el) return;
  el.innerHTML = (status.text || '') + extra;
  el.className = 'text-xs mt-1 ' + (status.ok ? 'text-emerald-400' : 'text-amber-400');
}

async function pasteLpa() {
  let text = '';
  try { text = await navigator.clipboard.readText(); }
  catch (err) { text = prompt('Incolla il codice LPA') || ''; }
  if (!text) return;
  const parsed = parseScannedCode(text);
  const form = document.getElementById('simForm');
  if (!form) return;
  const set = (name, value) => { const el = form.querySelector('[name="' + name + '"]'); if (el && value) el.value = value; };
  set('activationCode', parsed.activationCode);
  set('smdpAddress', parsed.smdpAddress);
  set('matchingId', parsed.matchingId);
  set('type', parsed.type || 'esim');
  if (parsed.operator && OPERATORS.some((op) => op.value === parsed.operator)) set('operator', parsed.operator);
  if (!form.querySelector('[name="name"]').value && parsed.name) set('name', parsed.name);
  liveValidate(form.querySelector('[name="activationCode"]'), 'lpa');
}

function liveValidate(input, kind) {
  const value = input.value.trim();
  if (!value) { fieldFeedback(kind + 'Feedback', true, ''); return; }
  const probe = { type: 'physical' };
  probe[kind === 'lpa' ? 'activationCode' : kind] = value;
  if (kind === 'lpa') probe.type = 'esim';
  const issues = validateSim(probe);
  const relevant = issues.find((item) => item.toLowerCase().includes(kind === 'number' ? 'numero' : kind === 'lpa' ? 'codice' : kind));
  fieldFeedback(kind + 'Feedback', !relevant, relevant || 'Ok');
}

function showValidationReport() {
  const rows = sims.map((sim, index) => ({ sim, index, issues: validateSim({ ...sim, _index: index }) })).filter((row) => row.issues.length);
  if (!rows.length) { alert('Tutte le SIM sono valide.'); return; }
  const text = rows.map((row) => (row.sim.name || row.sim.operator || 'SIM ' + (row.index + 1)) + '\n- ' + row.issues.join('\n- ')).join('\n\n');
  alert('Da verificare: ' + rows.length + '\n\n' + text);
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

function normIccid(value) {
  return String(value || '').replace(/\D/g, '');
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((item) => item.some((value) => String(value).trim()));
}

function csvToSims(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const aliases = {
    operatore: 'operator', operator: 'operator', nome: 'name', name: 'name',
    dispositivo: 'device', device: 'device', numero: 'number', number: 'number',
    iccid: 'iccid', tipo: 'type', type: 'type', utilizzi: 'usedCount',
    max: 'maxUses', maxutilizzi: 'maxUses', tag: 'tags', tags: 'tags',
    scadenza: 'expiry', expiry: 'expiry', pin: 'pin', puk: 'puk',
    lpa: 'activationCode', activationcode: 'activationCode',
    smdp: 'smdpAddress', matchingid: 'matchingId', note: 'notes', notes: 'notes'
  };
  const headers = rows[0].map((value) => aliases[String(value).trim().toLowerCase().replace(/[^a-z0-9]/g, '')] || '');
  return rows.slice(1).map((cols) => {
    const sim = { name: '', device: '', operator: '', number: '', iccid: '', type: 'physical', activationCode: '', smdpAddress: '', matchingId: '', confirmationCode: '', notes: 'Importato da CSV', tags: '', maxUses: null, usedCount: 0, expiry: '', pin: '', puk: '', history: [], attachment: null };
    headers.forEach((key, index) => { if (key) sim[key] = (cols[index] || '').trim(); });
    sim.iccid = normIccid(sim.iccid);
    const type = String(sim.type || '').toLowerCase();
    sim.type = type.includes('esim') ? 'esim' : 'physical';
    sim.maxUses = sim.maxUses ? parseInt(sim.maxUses, 10) : null;
    sim.usedCount = sim.usedCount ? parseInt(sim.usedCount, 10) : 0;
    sim.number = formatPhone(sim.number);
    if (!sim.name) sim.name = sim.operator || (sim.iccid ? 'SIM ' + sim.iccid.slice(-4) : 'Importata');
    return sim;
  });
}

function upsertImported(incoming) {
  const iccid = normIccid(incoming.iccid);
  incoming.iccid = iccid;
  if (!iccid) {
    addHistory(incoming, 'Importato da file');
    sims.push(incoming);
    return 'added';
  }
  const existing = sims.find((sim) => normIccid(sim.iccid) === iccid);
  if (!existing) {
    addHistory(incoming, 'Importato da file');
    sims.push(incoming);
    return 'added';
  }
  ['operator', 'number', 'pin', 'puk', 'name', 'device', 'type', 'tags', 'expiry', 'activationCode', 'smdpAddress', 'matchingId', 'notes'].forEach((key) => {
    if (incoming[key]) existing[key] = incoming[key];
  });
  if (incoming.maxUses) existing.maxUses = incoming.maxUses;
  if (incoming.usedCount) existing.usedCount = incoming.usedCount;
  addHistory(existing, 'Aggiornato da import, ICCID già presente');
  return 'updated';
}

function importRecords(records) {
  let added = 0;
  let updated = 0;
  records.forEach((record) => {
    if (upsertImported(record) === 'updated') updated++;
    else added++;
  });
  saveData();
  renderCards();
  const badLuhn = records.filter((record) => record.iccid && !luhnStatus(record.iccid).ok).length;
  alert('Import completato\nNuove: ' + added + '\nAggiornate (ICCID già presente): ' + updated + (badLuhn ? '\nLuhn non valido: ' + badLuhn : ''));
}

function importFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.csv,text/csv';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = String(reader.result || '');
        const records = file.name.toLowerCase().endsWith('.json')
          ? [].concat(JSON.parse(raw))
          : csvToSims(raw);
        importRecords(records);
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
  if (s.maxUses && s.usedCount >= s.maxUses) { alert('Limite utilizzi raggiunto. È già in Da sostituire.'); return; }
  s.usedCount = (s.usedCount || 0) + 1;
  addHistory(s, '+1 utilizzo');
  if (s.maxUses && s.usedCount >= s.maxUses) {
    s.status = 'archived';
    addHistory(s, 'Spostata in Da sostituire');
  }
  saveData(); renderCards();
}

function restoreSim(i) {
  sims[i].status = 'active';
  addHistory(sims[i], 'Riportata tra le attive');
  saveData(); renderCards();
}

function setMaxUses(i) {
  const current = sims[i].maxUses || '';
  const value = prompt('Numero massimo di utilizzi. Lascia vuoto per illimitato.', current);
  if (value === null) return;
  const parsed = value.trim() ? parseInt(value, 10) : null;
  if (value.trim() && (!parsed || parsed < 1)) { alert('Inserisci un numero maggiore di 0'); return; }
  sims[i].maxUses = parsed;
  addHistory(sims[i], 'Max utilizzi aggiornato');
  saveData();
  renderCards();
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
  if (apiResult && apiResult.data) {
    const payload = apiResult.data;
    if (Array.isArray(payload)) { sims = payload; devices = []; }
    else { sims = payload.sims || []; devices = payload.devices || []; }
    normalizeNumbers();
    if (migrateDevices()) saveData();
    renderCards(); checkExpiryNotifications(); return;
  }
  const local = localStorage.getItem(STORAGE_KEY);
  if (local) {
    const payload = JSON.parse(local);
    if (Array.isArray(payload)) { sims = payload; devices = []; }
    else { sims = payload.sims || []; devices = payload.devices || []; }
    normalizeNumbers();
    migrateDevices();
  }
  renderCards();
  checkExpiryNotifications();
}

function normalizeNumbers() {
  let changed = false;
  sims.forEach((sim) => {
    const formatted = formatPhone(sim.number);
    if (formatted && formatted !== sim.number) { sim.number = formatted; changed = true; }
  });
  if (changed) saveData();
}

async function saveData() {
  const payload = { sims, devices };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  if (useApi) await apiCall('save', payload);
}

function getFilteredSims() {
  let filtered = sims.filter(s => {
    const matchSearch = !searchTerm || [s.name, s.device, s.operator, s.number, s.iccid, s.tags, s.pin, s.smdpAddress, s.matchingId].some(f => (f || '').toLowerCase().includes(searchTerm.toLowerCase()));
    let matchType = true;
    if (filterType === 'esim') matchType = s.type === 'esim';
    else if (filterType === 'physical') matchType = s.type !== 'esim';
    else if (filterType === 'expiring') matchType = s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000);
    else if (filterType === 'invalid') matchType = validateSim(s).length > 0;
    else if (filterType === 'archived') matchType = s.status === 'archived';
    else if (filterType === 'device') matchType = true;
    else matchType = s.status !== 'archived';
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
  const soon = sims.filter((s) => s.status !== 'archived' && s.expiry && new Date(s.expiry) < new Date(Date.now() + 15*24*60*60*1000));
  const banner = soon.length ? `<div class="col-span-full rounded-xl border border-orange-500/40 bg-orange-500/10 p-3 text-sm text-orange-200">In scadenza entro 15 giorni: ${soon.map((s) => escapeHtml(s.name || s.operator || 'SIM') + ' (' + s.expiry + ')').join(', ')}</div>` : '';
  if (!filtered.length) { container.innerHTML = banner + '<p class="text-slate-400 text-center py-8">Nessuna SIM trovata.</p>'; return; }
  if (filterType === 'device') {
    const groups = {};
    filtered.forEach((s) => { const key = s.deviceId || 'none'; (groups[key] = groups[key] || []).push(s); });
    Object.values(groups).forEach((items) => items.sort((a, b) => (a.slot || 9) - (b.slot || 9)));
    container.innerHTML = banner + Object.entries(groups).map(([id, items]) => {
      const device = findDevice(id);
      const title = device ? device.name : 'Senza dispositivo';
      const type = device ? deviceTypeLabel(device.type) : '';
      const nets = [...new Set(items.map((item) => networkOf(item.operator)).filter(Boolean))];
      const note = items.length < 2 ? '' : nets.length === 1
        ? `<p class="text-xs text-amber-400 mt-2">Stessa rete: ${escapeHtml(nets[0])}. Non aumenta la copertura.</p>`
        : `<p class="text-xs text-emerald-400 mt-2">Copertura ok: ${escapeHtml(nets.join(' + '))}</p>`;
      const max = device ? deviceMax(device) : items.length;
      const over = device && items.length > max;
      const head = `<div class="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-700/80">
        <h2 class="text-sm font-medium ${over ? 'text-amber-300' : 'text-slate-100'} flex items-center gap-2"><i class="fa-solid ${device ? deviceIcon(device.type) : 'fa-sim-card'} text-slate-400"></i>${escapeHtml(title)}${type ? '<span class="text-slate-500 font-normal">· ' + type + '</span>' : ''}</h2>
        <div class="flex items-center gap-2 text-xs text-slate-400">${slotDots(Math.min(items.length, max), max)}<span>${items.length}/${max}</span></div>
      </div>`;
      return `<section class="col-span-full rounded-2xl border border-slate-700/80 bg-slate-900/40 overflow-hidden">${head}<div class="p-3 grid gap-3">${items.map((item) => cardHtml(item, { hideDevice: true })).join('')}</div>${note ? `<div class="px-4 pb-3">${note}</div>` : ''}</section>`;
    }).join('');
    paintCodes(container);
    return;
  }
  container.innerHTML = banner + filtered.map((s) => cardHtml(s)).join('');
  paintCodes(container);
}

function copyValue(value, btn) {
  const text = decodeURIComponent(value || '');
  if (!text) return;
  navigator.clipboard.writeText(text).then(() => {
    const prev = btn.innerHTML;
    btn.innerHTML = '<i class="fa-solid fa-check"></i>';
    setTimeout(() => { btn.innerHTML = prev; }, 1000);
  }).catch(() => alert(text));
}

function cardHtml(s, options = {}) {
    const i = sims.indexOf(s);
    const expiryWarn = s.expiry && new Date(s.expiry) < new Date(Date.now() + 30*24*60*60*1000);
    const usePercent = s.maxUses ? Math.min(100, Math.round((s.usedCount || 0) / s.maxUses * 100)) : 0;
    const code = s.activationCode || s.iccid || '';
  const roleTone = s.role === 'primary' ? 'bg-indigo-500/20 text-indigo-200' : s.role === 'backup' ? 'bg-slate-700 text-slate-300' : 'bg-slate-700 text-slate-200';
  return `<div class="card relative overflow-hidden p-4 pl-5">
      <div class="absolute left-0 top-5 bottom-5 w-1 rounded-r-full ${s.role === 'primary' ? 'bg-indigo-400' : s.type === 'esim' ? 'bg-violet-500' : 'bg-blue-500'}"></div>
      <div class="flex items-start justify-between gap-2">
        <h3 class="text-xl font-bold truncate">${escapeHtml(s.name || s.operator || 'Sconosciuto')}${validateSim({ ...s, _index: i }).length ? ' <i class="fa-solid fa-triangle-exclamation text-amber-400 text-sm" title="Dati da verificare"></i>' : ''}</h3>
        <div class="flex gap-2 text-xs shrink-0 pt-1">
          ${s.status === 'archived' ? `<button onclick="restoreSim(${i})" class="text-emerald-400">Ripristina</button>` : ''}
          <button onclick="editSim(${i})" class="text-indigo-300">Modifica</button>
          <button onclick="deleteSim(${i})" class="text-red-400">Elimina</button>
        </div>
      </div>
      ${s.number ? `<p class="mt-1 flex items-center gap-2"><span class="text-lg font-semibold text-cyan-300 tracking-wide whitespace-nowrap">${escapeHtml(s.number)}</span><button type="button" onclick="copyValue('${encodeURIComponent(s.number)}', this)" class="text-slate-400 hover:text-cyan-300" title="Copia numero"><i class="fa-solid fa-copy"></i></button></p>` : ''}
      ${s.operator && s.operator !== 'Altro' ? `<p class="text-sm text-slate-400">${escapeHtml(s.operator)}</p>` : ''}
      <div class="mt-3 flex items-start gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 min-w-0 flex-wrap">
            ${s.slot ? `<span class="shrink-0 w-6 h-6 rounded-md bg-slate-700 text-xs flex items-center justify-center font-semibold">${s.slot}</span>` : ''}
            ${s.role ? `<span class="shrink-0 text-xs px-2 py-1 rounded-full ${roleTone}">${roleLabel(s.role)}</span>` : ''}
            <span class="shrink-0 text-xs px-2 py-1 rounded-full ${s.type === 'esim' ? 'type-esim' : 'type-physical'}">${s.type === 'esim' ? 'eSIM' : 'Fisica'}</span>
            ${!options.hideDevice && deviceLabel(s) ? `<span class="text-xs text-slate-400 truncate"><i class="fa-solid ${findDevice(s.deviceId) ? deviceIcon(findDevice(s.deviceId).type) : 'fa-mobile-screen'} mr-1"></i>${escapeHtml(deviceLabel(s))}</span>` : ''}
          </div>
          ${s.iccid ? `<p class="text-xs mt-2 ${luhnStatus(s.iccid).ok ? 'text-emerald-400' : 'text-amber-400'} break-all flex items-center gap-2"><span>ICCID ${escapeHtml(s.iccid)} · ${luhnStatus(s.iccid).text}</span><button type="button" onclick="copyValue('${encodeURIComponent(s.iccid)}', this)" class="text-slate-400 hover:text-emerald-300 shrink-0" title="Copia ICCID"><i class="fa-solid fa-copy"></i></button></p>` : ''}
        </div>
        ${code ? `<button onclick="showCodes(${i})" class="shrink-0 bg-white rounded-xl p-1.5" title="Apri codici"><div data-qr="${encodeURIComponent(code)}" data-size="72"></div></button>` : ''}
      </div>
      <div class="mt-4 grid grid-cols-2">
        <div class="pr-4"><p class="text-[11px] text-slate-400">PIN</p><p class="font-mono text-2xl font-semibold mt-1">${escapeHtml(s.pin || '—')}</p></div>
        <div class="pl-4 border-l border-slate-600"><p class="text-[11px] text-slate-400">PUK</p><p class="font-mono text-2xl font-semibold mt-1">${escapeHtml(s.puk || '—')}</p></div>
      </div>
      <div class="mt-4 flex items-center justify-between text-sm text-slate-400">
        <button onclick="setMaxUses(${i})" class="text-left ${s.maxUses && (s.usedCount || 0) >= s.maxUses - 1 ? 'text-amber-400' : ''}">Utilizzi ${s.usedCount || 0}${s.maxUses ? '/' + s.maxUses : ' · illimitato'}${s.maxUses && (s.usedCount || 0) >= s.maxUses ? ' · da sostituire' : s.maxUses && (s.usedCount || 0) === s.maxUses - 1 ? ' · ultimo uso' : ''}</button>
        <div class="flex items-center gap-2">
          ${s.expiry ? `<span class="${expiryWarn ? 'text-orange-400' : ''}">${s.expiry}</span>` : ''}
          <button onclick="incrementUse(${i})" class="text-xs bg-emerald-600 text-white px-2 py-1 rounded">+1</button>
        </div>
      </div>
      <div class="progress-bar mt-2 h-2"><div class="progress-fill" style="width:${s.maxUses ? usePercent : 100}%;opacity:${s.maxUses ? 1 : 0.35}"></div></div>
    </div>`;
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

function paintCodes(root) {
  if (typeof QRCode === 'undefined') return;
  root.querySelectorAll('[data-qr]').forEach((el) => {
    if (el.dataset.painted) return;
    let value = el.getAttribute('data-qr') || '';
    try { value = decodeURIComponent(value); } catch {}
    if (!value) return;
    const size = Number(el.getAttribute('data-size')) || 180;
    el.innerHTML = '';
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    new QRCode(el, { text: value, width: size, height: size, correctLevel: QRCode.CorrectLevel.M });
    el.dataset.painted = '1';
  });
  root.querySelectorAll('svg[data-barcode]').forEach((svg) => {
    if (typeof JsBarcode === 'undefined' || !svg.dataset.barcode) return;
    try {
      JsBarcode(svg, svg.dataset.barcode, { format: 'CODE128', width: 1.5, height: 58, displayValue: true, fontSize: 13, margin: 6, background: '#ffffff', lineColor: '#111111' });
    } catch (err) {}
  });
}

function showCodes(i) {
  const s = sims[i];
  const modal = document.createElement('div');
  modal.className = 'fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4';
  modal.innerHTML = `<div class="bg-white text-slate-900 rounded-2xl p-6 w-full max-w-lg text-center max-h-[90vh] overflow-y-auto">
    <h3 class="font-bold text-lg mb-1">${escapeHtml(s.name || s.operator || 'Codici')}</h3>
    <p class="text-xs text-slate-500 mb-4">Inquadra questi codici da un altro telefono</p>
    ${s.activationCode ? `<div class="mb-4"><div data-qr="${encodeURIComponent(s.activationCode)}" data-size="280" class="inline-block"></div><p class="text-xs mt-1">QR eSIM</p></div>` : ''}
    ${s.iccid ? `<div class="mb-4 border-t pt-4"><div data-qr="${encodeURIComponent(s.iccid)}" data-size="220" class="inline-block"></div><p class="text-xs mt-1">QR ICCID</p><div class="overflow-x-auto mt-2"><svg data-barcode="${escapeHtml(s.iccid)}"></svg></div><p class="text-xs mt-1">Barcode ICCID</p></div>` : ''}
    ${!s.activationCode && !s.iccid ? '<p class="text-sm text-slate-500">Nessun codice salvato.</p>' : ''}
    <button onclick="this.closest('.fixed').remove()" class="mt-2 px-4 py-2 bg-slate-800 text-white rounded-lg">Chiudi</button>
  </div>`;
  document.body.appendChild(modal);
  paintCodes(modal);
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

function openIccidScanner() { openQRScanner('iccid'); }

async function openQRScanner(mode) {
  scanMode = mode === 'iccid' ? 'iccid' : 'full';
  const modal = document.createElement('div');
  modal.id = 'qrScannerModal';
  modal.className = 'fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[80] p-4';
  const title = scanMode === 'iccid' ? 'Scansiona barcode ICCID' : 'Scansiona QR eSIM';
  const hint = scanMode === 'iccid' ? 'Inquadra il codice a barre stampato sulla SIM' : 'Inquadra il QR della eSIM';
  modal.innerHTML = `<div class="bg-slate-800 rounded-2xl p-6 w-full max-w-md text-center text-white"><h3 class="text-lg font-bold mb-2">${title}</h3><p class="text-xs text-slate-400 mb-4">${hint}</p><div id="qr-reader" class="w-full mb-4"></div><p id="scan-result" class="text-sm text-slate-300 mb-2">In attesa...</p><div class="flex gap-2 justify-center"><button id="switchCamBtn" onclick="switchCamera()" class="px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm hidden">Cambia fotocamera</button><button onclick="stopScanner()" class="px-4 py-2 bg-red-600 text-white rounded-lg">Chiudi</button></div></div>`;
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

function iccidFromScan(decodedText) {
  const parsed = parseScannedCode(decodedText);
  if (parsed.iccid) return parsed.iccid;
  const digits = String(decodedText || '').replace(/\D/g, '');
  if ((digits.length === 19 || digits.length === 20) && digits.startsWith('89')) return digits;
  return '';
}

function startScannerWithCurrentCamera() {
  if (html5QrCode) html5QrCode.stop().catch(() => {});
  const formats = (typeof Html5QrcodeSupportedFormats !== 'undefined')
    ? (scanMode === 'iccid'
      ? [Html5QrcodeSupportedFormats.CODE_128, Html5QrcodeSupportedFormats.CODE_39, Html5QrcodeSupportedFormats.CODABAR, Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.EAN_13]
      : [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.CODE_128])
    : undefined;
  html5QrCode = new Html5Qrcode('qr-reader', formats ? { formatsToSupport: formats, verbose: false } : undefined);
  const config = scanMode === 'iccid' ? { fps: 10, qrbox: { width: 300, height: 110 } } : { fps: 10, qrbox: { width: 250, height: 250 } };
  const cameraId = availableCameras.length ? availableCameras[currentCameraIndex].id : { facingMode: 'environment' };
  html5QrCode.start(cameraId, config, (decodedText) => {
    const result = document.getElementById('scan-result');
    if (scanMode === 'iccid') {
      const iccid = iccidFromScan(decodedText);
      if (!iccid) { if (result) result.textContent = 'Nessun ICCID in questo codice. Riprova.'; return; }
      const input = document.getElementById('iccidInput');
      if (input) { input.value = iccid; validateICCIDField(input); }
      if (result) result.textContent = 'ICCID letto';
      stopScanner();
      return;
    }
    if (result) result.textContent = 'Codice letto!';
    const parsed = parseScannedCode(decodedText);
    stopScanner();
    setTimeout(() => showImportConfirmation(parsed), 300);
  }, () => {}).catch(err => { const result = document.getElementById('scan-result'); if (result) result.textContent = 'Errore fotocamera: ' + err; });
}

function switchCamera() {
  if (availableCameras.length < 2) return;
  currentCameraIndex = (currentCameraIndex + 1) % availableCameras.length;
  document.getElementById('scan-result').textContent = 'Fotocamera: ' + (availableCameras[currentCameraIndex].label || currentCameraIndex);
  startScannerWithCurrentCamera();
}

function stopScanner() {
  scanMode = 'full';
  if (html5QrCode) html5QrCode.stop().then(() => { html5QrCode.clear(); html5QrCode = null; }).catch(() => { html5QrCode = null; });
  const modal = document.getElementById('qrScannerModal');
  if (modal) modal.remove();
}

document.addEventListener('DOMContentLoaded', () => {
  const theme = localStorage.getItem('theme');
  if (theme === 'dark') document.documentElement.classList.add('dark');
  loadData();
  window.addEventListener('storage', (event) => { if (event.key === 'esim_scan_result') takeScanResult(event.newValue); });
});
