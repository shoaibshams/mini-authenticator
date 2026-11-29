(() => {
  if (globalThis.miniAuthenticatorSelection?.isConnected) return;

  const host = document.createElement('div');
  globalThis.miniAuthenticatorSelection = host;
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    dialog {
      position: fixed;
      inset: 0;
      margin: 0;
      padding: 0;
      border: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      overflow: hidden;
      background: transparent;
      color: #fff;
      cursor: crosshair;
      touch-action: none;
      user-select: none;
      font: 14px/1.4 system-ui, sans-serif;
      overscroll-behavior: contain;
    }
    dialog::backdrop { background: transparent; }
    dialog.capturing { opacity: 0; cursor: wait; }
    .toolbar {
      position: absolute;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      width: max-content;
      max-width: calc(100% - 24px);
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 10px 8px 14px;
      border: 1px solid #ffffff49;
      border-radius: 10px;
      background: #24183a;
      box-shadow: 0 3px 14px #0006;
      pointer-events: none;
    }
    button {
      pointer-events: auto;
      border: 1px solid #ffffff6b;
      border-radius: 6px;
      padding: 5px 9px;
      color: inherit;
      background: #ffffff22;
      font: inherit;
      cursor: pointer;
    }
    button:focus-visible { outline: 2px solid white; outline-offset: 2px; }
    .selection {
      position: absolute;
      pointer-events: none;
      box-sizing: border-box;
      border: 2px solid #8154ea;
      outline: 1px solid white;
      box-shadow: 0 0 0 200vmax #21193466;
    }
  `);
  root.adoptedStyleSheets = [sheet];

  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Select an authenticator QR code');
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  const feedback = document.createElement('span');
  feedback.setAttribute('role', 'status');
  const instructions = 'Drag around the QR code, including its border.';
  feedback.textContent = instructions;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  toolbar.append(feedback, cancel);

  const selection = document.createElement('div');
  selection.className = 'selection';
  selection.hidden = true;
  selection.setAttribute('aria-hidden', 'true');
  dialog.append(selection, toolbar);
  root.append(dialog);
  document.documentElement.append(host);

  let drag;
  let scanning = false;
  let ready = false;

  function close() {
    chrome.runtime.onMessage.removeListener(onMessage);
    dialog.close();
    host.remove();
  }

  function onMessage(message) {
    if (message?.type === 'close-qr-selection') close();
  }

  function point(event) {
    return {
      x: Math.max(0, Math.min(1, event.clientX / window.innerWidth)),
      y: Math.max(0, Math.min(1, event.clientY / window.innerHeight)),
    };
  }

  function draw(event) {
    const end = point(event);
    const left = Math.min(drag.start.x, end.x);
    const right = Math.max(drag.start.x, end.x);
    const top = Math.min(drag.start.y, end.y);
    const bottom = Math.max(drag.start.y, end.y);
    Object.assign(selection.style, {
      left: left * 100 + '%',
      top: top * 100 + '%',
      width: (right - left) * 100 + '%',
      height: (bottom - top) * 100 + '%',
    });
    return { left, right, top, bottom };
  }

  dialog.addEventListener('pointerdown', event => {
    if (!event.isTrusted || scanning || ready || drag || event.target === cancel || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    feedback.textContent = instructions;
    drag = { id: event.pointerId, start: point(event), width: window.innerWidth, height: window.innerHeight };
    dialog.setPointerCapture(event.pointerId);
    draw(event);
    selection.hidden = false;
  });
  dialog.addEventListener('pointermove', event => {
    if (event.isTrusted && drag?.id === event.pointerId) draw(event);
  });
  dialog.addEventListener('lostpointercapture', event => {
    if (!event.isTrusted || drag?.id !== event.pointerId) return;
    drag = null;
    selection.hidden = true;
  });
  dialog.addEventListener('pointerup', async event => {
    if (!event.isTrusted || drag?.id !== event.pointerId) return;
    const { width, height } = drag;
    const area = draw(event);
    drag = null;
    if ((area.right - area.left) * width < 8 || (area.bottom - area.top) * height < 8) {
      selection.hidden = true;
      feedback.textContent = instructions;
      return;
    }

    scanning = true;
    dialog.classList.add('capturing');
    try {
      // Let Chrome paint the underlying page before the worker captures it.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (width !== window.innerWidth || height !== window.innerHeight || document.hidden) {
        feedback.textContent = 'The viewport changed. Select the QR code again.';
        return;
      }
      const result = await chrome.runtime.sendMessage({ type: 'scan-selection', area });
      if (result.opened) {
        close();
      } else if (result.error) {
        feedback.textContent = result.error;
      } else {
        ready = true;
        feedback.textContent = 'QR ready. Open Mini Authenticator from the toolbar to review and save.';
        cancel.textContent = 'Close';
      }
    } catch {
      feedback.textContent = 'Could not scan this selection. Try again or reopen Mini Authenticator.';
    } finally {
      scanning = false;
      selection.hidden = true;
      dialog.classList.remove('capturing');
    }
  });

  cancel.addEventListener('click', event => {
    if (event.isTrusted && !scanning) close();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (event.isTrusted && !scanning) close();
  });
  dialog.addEventListener('wheel', event => event.preventDefault(), { passive: false });
  try {
    dialog.showModal();
    chrome.runtime.onMessage.addListener(onMessage);
  } catch (error) {
    host.remove();
    throw error;
  }
})();
