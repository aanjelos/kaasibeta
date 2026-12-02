/* Build the demo from the uninitialized app shell, before live data is rendered. */
const QuickTourSandbox = (() => {
  const launcher = document.getElementById('startQuickTour');
  const shell = document.getElementById('quickTourSandbox');
  const status = document.getElementById('quickTourStatus');
  const loading = status.parentElement;
  const origin = location.origin;
  let frame = null;
  let timeout = 0;
  let loadingDelay = 0;
  let afterExit = null;

  if (typeof shell.showModal !== 'function') {
    launcher.closest('.onboard-replay').hidden = true;
    return { exit() {} };
  }

  const dashboard = document.getElementById('app-content').cloneNode(true);
  dashboard.classList.add('visible');
  dashboard.querySelectorAll('.modal:not(#monthlyViewModal)').forEach(modal => modal.remove());
  for (const element of dashboard.querySelectorAll('*')) {
    for (const name of element.getAttributeNames()) {
      if (name.startsWith('on')) element.removeAttribute(name);
    }
  }
  const tour = document.getElementById('quickTour').outerHTML;
  const stylesheets = [...document.querySelectorAll('head link[rel="stylesheet"]')]
    .filter(link => new URL(link.href).origin === origin || new URL(link.href).hostname === 'cdnjs.cloudflare.com')
    .map(link => link.outerHTML).join('');

  // Only the renderers and this guide run in the frame. App startup, storage,
  // cloud, analytics and payment controllers are intentionally absent.
  const scripts = ['globals', 'charts', 'ui', 'features', 'subscription-assets', 'subscription-services', 'subscriptions', 'quick-tour'].map(name =>
    document.querySelector(`script[src^="js/${name}.js?"]`).outerHTML
  );
  scripts.unshift(document.querySelector('script[src*="/chart.js@"]').outerHTML);
  scripts.splice(scripts.length - 1, 0, document.getElementById('quickTourDemoAssets').innerHTML);

  function closeFrame() {
    clearTimeout(timeout);
    clearTimeout(loadingDelay);
    frame?.remove();
    frame = null;
    loading.hidden = true;
  }

  function exit() {
    closeFrame();
    afterExit = null;
    shell.classList.remove('is-pending');
    if (shell.open) shell.close();
  }

  function finish(completed = false) {
    const continueSetup = shell.classList.contains('is-pending') ? null : afterExit;
    exit();
    if (completed) {
      trackFeatureEvent('tutorial_completed');
      Milestones.track('tutorial_completed');
      if (document.getElementById('settingsModal').style.display === 'block') closeModal('settingsModal');
    }
    continueSetup?.();
  }

  function show({ onExit = null } = {}) {
    if (shell.open || isAppLocked()) return;
    afterExit = onExit;
    const theme = ['light', 'dark', 'classic', 'evergreen'].find(value => value === document.documentElement.dataset.theme) || 'dark';
    const policy = [
      "default-src 'none'",
      `script-src ${origin} https://cdn.jsdelivr.net`,
      `style-src 'unsafe-inline' ${origin} https://cdnjs.cloudflare.com`,
      `font-src ${origin} https://cdnjs.cloudflare.com`,
      `img-src ${origin} data:`,
      "connect-src 'none'",
      "form-action 'none'",
      "base-uri 'none'",
    ].join('; ');

    loading.hidden = true;
    shell.classList.add('is-pending');
    shell.showModal();
    status.textContent = 'Opening Quick Tour…';
    loadingDelay = setTimeout(() => { loading.hidden = false; }, 300);
    frame = document.createElement('iframe');
    frame.title = 'Quick Tour using sample data';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.visibility = 'hidden';
    frame.srcdoc = `<!doctype html><html lang="en" data-theme="${theme}" data-quick-tour-demo="2026-09-23">
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="${policy}">
      <title>Kaasi Quick Tour</title>${stylesheets}</head>
      <body>${dashboard.outerHTML}${tour}${scripts.join('')}</body></html>`;
    shell.append(frame);
    timeout = setTimeout(() => {
      closeFrame();
      status.textContent = 'The Quick Tour couldn’t load. Close this window and try again.';
      loading.hidden = false;
    }, 12000);
  }

  launcher.addEventListener('click', show);
  document.getElementById('closeQuickTourSandbox').addEventListener('click', () => finish());
  shell.addEventListener('cancel', event => {
    event.preventDefault();
    finish();
  });
  // The deliberately opaque frame has origin "null". Verify the actual sender,
  // and handle only these commands. No data ever travels back to Kaasi.
  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== 'null') return;
    if (event.data === 'kaasi-quick-tour-exit') finish();
    if (event.data === 'kaasi-quick-tour-done') finish(true);
    if (event.data === 'kaasi-quick-tour-error') {
      closeFrame();
      status.textContent = 'The Quick Tour couldn’t load. Close this window and try again.';
      loading.hidden = false;
    }
    if (event.data === 'kaasi-quick-tour-ready') {
      clearTimeout(timeout);
      clearTimeout(loadingDelay);
      shell.classList.remove('is-pending');
      frame.style.visibility = '';
      loading.hidden = true;
      frame.focus();
    }
  });
  window.addEventListener('popstate', exit, { capture: true });

  return { open: show, exit };
})();
