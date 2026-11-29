const STORAGE_PREFIX = 'account:';
const LEGACY_ID = 'secret';
const PERIOD = 30;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const accounts = document.querySelector('#accounts');
const accountSearch = document.querySelector('#account-search');
const searchResult = document.querySelector('#search-result');
const accountTemplate = document.querySelector('#account-template');
const loading = document.querySelector('#loading');
const empty = document.querySelector('#empty');
const addKey = document.querySelector('#add-key');
const addFirstKey = document.querySelector('#add-first-key');
const scanButton = document.querySelector('#open-scanner');
const countdown = document.querySelector('#countdown');
const timer = document.querySelector('#timer');
const progress = document.querySelector('#progress');
const status = document.querySelector('#status');
const announcement = document.querySelector('#announcement');

const addDialog = document.querySelector('#add-dialog');
const setup = document.querySelector('#setup');
const nameInput = document.querySelector('#name');
const secretInput = document.querySelector('#secret');
const formError = document.querySelector('#form-error');
const saveKey = document.querySelector('#save-key');
const cancelAdd = document.querySelector('#cancel-add');

const removeDialog = document.querySelector('#remove-dialog');
const removeName = document.querySelector('#remove-name');
const removeError = document.querySelector('#remove-error');
const confirmRemove = document.querySelector('#confirm-remove');
const cancelRemove = document.querySelector('#cancel-remove');

const cards = new Map();
let accountIdToRemove;

async function importSecret(value) {
  const encoded = normalizeSecret(value).replace(/=+$/, '');
  if (!/^[A-Z2-7]{2,}$/.test(encoded)) throw new Error('Invalid setup key');

  const bytes = new Uint8Array(Math.floor(encoded.length * 5 / 8));
  let buffer = 0;
  let bits = 0;
  let index = 0;

  for (const character of encoded) {
    buffer = (buffer << 5) | BASE32.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = buffer >> bits;
      buffer &= (1 << bits) - 1;
    }
  }

  try {
    return await crypto.subtle.importKey(
      'raw', bytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'],
    );
  } finally {
    bytes.fill(0);
  }
}

async function generate(key, step) {
  const counter = new ArrayBuffer(8);
  new DataView(counter).setBigUint64(0, BigInt(step));
  const hash = new DataView(await crypto.subtle.sign('HMAC', await key, counter));
  const offset = hash.getUint8(hash.byteLength - 1) & 15;
  const number = hash.getUint32(offset) & 0x7fffffff;
  return String(number % 1000000).padStart(6, '0');
}

function currentStep() {
  return Math.floor(Date.now() / (PERIOD * 1000));
}

function codeFor(card, step) {
  if (card.step !== step) {
    card.step = step;
    card.pendingCode = generate(card.key, step);
  }
  return card.pendingCode;
}

function showMessage(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

async function copyCode(card) {
  showMessage(status);
  try {
    const step = currentStep();
    const code = await codeFor(card, step);
    if (step !== currentStep() || cards.get(card.id) !== card) return;

    await navigator.clipboard.writeText(code);
    announcement.textContent = `Copied code for ${card.name}.`;
    card.copyLabel.textContent = 'Copied';
    card.copyButton.dataset.copied = '';
    clearTimeout(card.copyTimeout);
    card.copyTimeout = setTimeout(() => {
      card.copyLabel.textContent = 'Copy';
      delete card.copyButton.dataset.copied;
      announcement.textContent = '';
    }, 1800);
  } catch {
    showMessage(status, 'Could not copy the code. You can select and copy it manually.');
  }
}

function updateCodes() {
  const seconds = Math.floor(Date.now() / 1000);
  const step = Math.floor(seconds / PERIOD);
  const remaining = PERIOD - seconds % PERIOD;
  if (progress.value !== remaining || !timer.textContent) {
    timer.textContent = `${remaining}s`;
    progress.value = remaining;
    countdown.toggleAttribute('data-expiring', remaining <= 5);
  }

  for (const card of cards.values()) {
    if (card.displayStep === step) continue;
    card.displayStep = step;
    card.code.textContent = '••• •••';
    card.code.removeAttribute('data-error');

    // Leave keyboard focus on Copy when the code rotates.
    codeFor(card, step).then(code => {
      if (card.displayStep !== step || currentStep() !== step) return;
      card.code.textContent = `${code.slice(0, 3)} ${code.slice(3)}`;
      card.copyButton.disabled = false;
    }).catch(() => {
      if (card.displayStep !== step) return;
      card.code.textContent = 'Setup key unavailable';
      card.code.dataset.error = '';
      card.copyButton.disabled = true;
    });
  }
}

function filterAccounts() {
  const query = accountSearch.value.trim().normalize().toLowerCase();
  let matches = 0;
  for (const card of cards.values()) {
    card.element.hidden = !card.name.normalize().toLowerCase().includes(query);
    if (!card.element.hidden) matches++;
  }

  let summary = '';
  if (query) {
    summary = matches ? `${matches} matching account${matches === 1 ? '' : 's'}` : 'No matching accounts.';
  }
  searchResult.textContent = summary;
}

accountSearch.addEventListener('input', filterAccounts);

function renderAccounts() {
  const ordered = [...cards.values()].sort((a, b) => a.createdAt - b.createdAt);
  ordered.forEach(({ element }, index) => {
    const sibling = accounts.children[index] ?? null;
    if (sibling !== element) accounts.insertBefore(element, sibling);
  });

  empty.hidden = cards.size > 0;
  scanButton.hidden = false;
  document.querySelector('#scan-hint').hidden = false;
  addKey.hidden = !cards.size;
  countdown.hidden = !cards.size;
  accountSearch.hidden = !cards.size;
  if (!cards.size) accountSearch.value = '';
  filterAccounts();
  updateCodes();
}

function setAccount(id, value) {
  if (id !== LEGACY_ID && !id.startsWith(STORAGE_PREFIX)) return;

  const previous = cards.get(id);
  if (previous) {
    clearTimeout(previous.copyTimeout);
    previous.element.remove();
    cards.delete(id);
  }

  const data = id === LEGACY_ID ? { name: 'Saved key', secret: value, createdAt: 0 } : value;
  if (typeof data?.name !== 'string' || typeof data.secret !== 'string' || !data.secret) return;

  const element = accountTemplate.content.firstElementChild.cloneNode(true);
  const { name, createdAt } = data;
  element.querySelector('.account-name').textContent = name;
  element.querySelector('.account-mark').textContent = [...name][0]?.toUpperCase() || '?';
  const removeButton = element.querySelector('.remove-key');
  removeButton.setAttribute('aria-label', `Remove ${name}`);
  const copyButton = element.querySelector('.copy-code');
  copyButton.setAttribute('aria-label', `Copy code for ${name}`);

  const card = {
    id, name, createdAt, element, copyButton,
    key: importSecret(data.secret),
    code: element.querySelector('.code'),
    copyLabel: element.querySelector('.copy-label'),
  };

  copyButton.addEventListener('click', () => copyCode(card));
  removeButton.addEventListener('click', () => {
    accountIdToRemove = id;
    removeName.textContent = name;
    showMessage(removeError);
    removeDialog.showModal();
  });
  cards.set(id, card);
}

function clearFormError() {
  for (const input of [nameInput, secretInput]) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
  showMessage(formError);
}

function openAddDialog(scannedAccount) {
  clearFormError();
  document.querySelector('#add-description').textContent = scannedAccount
    ? 'Review the name from the QR code before saving this key.'
    : 'Enter a name you’ll recognize and the setup key from your service.';
  if (scannedAccount) {
    nameInput.value = scannedAccount.name;
    secretInput.value = scannedAccount.secret;
  }
  addDialog.showModal();
}

scanButton.addEventListener('click', async () => {
  scanButton.disabled = true;
  showMessage(status);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['select-qr.js'] });
    window.close();
  } catch {
    showMessage(status, 'Chrome blocked selection on this page. Open the page with the setup QR or use Add key to enter it manually.');
  } finally {
    scanButton.disabled = false;
  }
});

addKey.addEventListener('click', () => openAddDialog());
addFirstKey.addEventListener('click', () => openAddDialog());
cancelAdd.addEventListener('click', () => addDialog.close());
cancelRemove.addEventListener('click', () => removeDialog.close());
setup.addEventListener('input', clearFormError);

addDialog.addEventListener('close', () => {
  setup.reset();
  if (!addKey.hidden && document.activeElement === document.body) addKey.focus();
});

addDialog.addEventListener('cancel', event => {
  if (saveKey.disabled) event.preventDefault();
});

removeDialog.addEventListener('cancel', event => {
  if (confirmRemove.disabled) event.preventDefault();
});

function invalidInput(input, message) {
  showMessage(formError, message);
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', 'form-error');
  input.focus();
}

setup.addEventListener('submit', async event => {
  event.preventDefault();
  if (saveKey.disabled) return;

  const name = nameInput.value.trim();
  const secret = normalizeSecret(secretInput.value);
  if (!name) {
    invalidInput(nameInput, 'Enter a name for this key.');
    return;
  }
  if (!isBase32(secret)) {
    invalidInput(secretInput, 'Enter a valid Base32 setup key using A–Z and 2–7.');
    return;
  }

  const id = STORAGE_PREFIX + crypto.randomUUID();
  saveKey.disabled = true;
  cancelAdd.disabled = true;
  try {
    await chrome.storage.local.set({
      [id]: { name, secret: secret.replace(/=+$/, ''), createdAt: Date.now() },
    });
    accountSearch.value = '';
    filterAccounts();
    setup.reset();
    addDialog.close();
  } catch {
    showMessage(formError, 'Could not save the key. Try again.');
  } finally {
    saveKey.disabled = false;
    cancelAdd.disabled = false;
  }
});

confirmRemove.addEventListener('click', async () => {
  confirmRemove.disabled = true;
  cancelRemove.disabled = true;
  try {
    await chrome.storage.local.remove(accountIdToRemove);
    removeDialog.close();
    (addKey.hidden ? addFirstKey : addKey).focus();
  } catch {
    showMessage(removeError, 'Could not remove the key. Try again.');
  } finally {
    confirmRemove.disabled = false;
    cancelRemove.disabled = false;
  }
});

async function init() {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    const data = await chrome.storage.local.get(null);
    for (const [id, value] of Object.entries(data)) setAccount(id, value);
    renderAccounts();
    setInterval(updateCodes, 250);
    document.addEventListener('visibilitychange', updateCodes);
    return true;
  } catch {
    showMessage(status, 'Could not load the saved keys. Reopen the popup to try again.');
    return false;
  } finally {
    loading.hidden = true;
  }
}

const initialized = init();
chrome.storage.local.onChanged.addListener(async changes => {
  if (!await initialized) return;
  const focusedCard = document.activeElement?.closest('.account');
  for (const [id, { newValue }] of Object.entries(changes)) setAccount(id, newValue);
  renderAccounts();
  if (focusedCard && !focusedCard.isConnected && !removeDialog.open) {
    (addKey.hidden ? addFirstKey : addKey).focus();
  }
});

async function reviewScan() {
  if (!await initialized) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const key = 'scan:' + tab.id;
  const { [key]: scan } = await chrome.storage.session.get(key);
  if (!scan) return;

  await chrome.storage.session.remove(key);
  if (Date.now() < scan.expiresAt) {
    chrome.tabs.sendMessage(tab.id, { type: 'close-qr-selection' }).catch(() => {});
    openAddDialog(scan.account);
  }
}

reviewScan().catch(() => showMessage(status, 'Could not open the scanned key. Try scanning again.'));
