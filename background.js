importScripts('setup-key.js', 'vendor/jsqr-1.4.0/jsQR.js');

async function captureSelection(tab, area) {
  let interrupted = false;
  function onActivated(active) {
    if (active.windowId === tab.windowId && active.tabId !== tab.id) interrupted = true;
  }
  function onUpdated(tabId, change) {
    if (tabId === tab.id && change.status === 'loading') interrupted = true;
  }

  chrome.tabs.onActivated.addListener(onActivated);
  chrome.tabs.onUpdated.addListener(onUpdated);
  try {
    const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (interrupted || active?.id !== tab.id) return { error: 'Return to this tab and select the QR code again.' };
    const capture = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (interrupted) return { error: 'The page changed. Select the QR code again.' };

    const png = Uint8Array.from(atob(capture.slice(capture.indexOf(',') + 1)), char => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([png], { type: 'image/png' }));
    let qr;
    try {
      const left = Math.floor(area.left * image.width);
      const top = Math.floor(area.top * image.height);
      const width = Math.ceil(area.right * image.width) - left;
      const height = Math.ceil(area.bottom * image.height) - top;
      const scale = Math.min(1, 2400 / Math.max(width, height));
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)),
      );
      const context = canvas.getContext('2d');
      context.drawImage(image, left, top, width, height, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      qr = jsQR(pixels.data, pixels.width, pixels.height);
    } finally {
      image.close();
    }

    if (interrupted) return { error: 'The page changed. Select the QR code again.' };
    if (!qr) return { error: 'No QR code found. Drag around the entire code, including its border.' };
    const account = readSetupUri(qr.data);
    if (!account) return { error: 'This QR code is not an authenticator setup code.' };
    if (account.error) return account;

    const storageKey = 'scan:' + tab.id;
    await chrome.storage.session.set({ [storageKey]: { account, expiresAt: Date.now() + 120_000 } });
    if (interrupted) {
      await chrome.storage.session.remove(storageKey);
      return { error: 'The page changed. Select the QR code again.' };
    }
    try {
      await chrome.action.openPopup({ windowId: tab.windowId });
      return { opened: true };
    } catch {
      return { opened: false };
    }
  } finally {
    chrome.tabs.onActivated.removeListener(onActivated);
    chrome.tabs.onUpdated.removeListener(onUpdated);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'scan-selection' || sender.id !== chrome.runtime.id ||
      sender.frameId !== 0 || !sender.tab || !/^https?:\/\//i.test(sender.url ?? '')) return;
  const { area } = message;
  if (!area || ![area.left, area.top, area.right, area.bottom]
    .every(value => Number.isFinite(value) && value >= 0 && value <= 1) ||
    area.left >= area.right || area.top >= area.bottom) {
    respond({ error: 'Drag around the QR code to select an area.' });
    return;
  }
  captureSelection(sender.tab, area).then(respond, () => {
    respond({ error: 'Could not capture this area. Wait a moment, then select the QR code again.' });
  });
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading') chrome.storage.session.remove('scan:' + tabId).catch(() => {});
});
chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove('scan:' + tabId).catch(() => {});
});
