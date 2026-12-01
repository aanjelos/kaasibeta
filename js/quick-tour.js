/* An explainer over the live interface. Only the tour controls accept input. */
const QuickTour = (() => {
  const byId = id => document.getElementById(id);
  const dialog = byId("quickTour");
  const panel = byId("quickTourPanel");
  const spotlight = byId("quickTourSpotlight");
  const title = byId("quickTourTitle");
  const back = byId("quickTourBack");
  const next = byId("quickTourNext");
  const settingsControl = "#settingsBtn, #mobileMenuBtn";
  const historyModal = "monthlyViewModal";

  const guide = [
    {
      target: '#transactionType',
      title: 'Start with Add Entry',
      description: 'Choose Expense, Income, Transfer or Daily Note. For an expense, enter the amount, account, description and category, then check the date before saving. This tour won’t add any records.',
    },
    {
      target: '#totalBalance',
      title: 'See what’s available',
      description: 'Total Available adds up your cash and account balances. If someone owes you cash, Total Potential also shows what you’d have once they pay you back.',
    },
    {
      target: '#monthlyViewBtn',
      title: 'Find earlier entries',
      description: 'Recent Transactions shows your latest activity. Open All Transactions to look back by month and find entries and Daily Notes.',
    },
    {
      target: '.monthly-search-controls',
      view: historyModal,
      title: 'Search and filter your history',
      description: 'Search by description or amount. Open Filters to narrow results by date, type, category or amount. Tap a category name under the donut to see just those expenses.',
    },
    {
      target: '#ccHistoryBtn',
      optional: true,
      title: 'Track credit card purchases',
      description: 'Record purchases under Add CC Transaction. View & Pay shows which purchases are unpaid or settled and lets you record a payment.',
    },
    {
      target: '#debtsInstallmentsTitle',
      optional: true,
      title: 'Keep track of what’s due',
      description: 'Track money you owe, money owed to you, regular subscriptions and installment plans here. Upcoming Payments shows reminders when a payment is approaching.',
    },
    {
      target: '.dashboard-chart-header',
      title: 'See how spending changes',
      description: 'Use the chart switch to compare monthly income and expenses over the past year or check spending by day this month.',
    },
    {
      target: settingsControl,
      title: 'Make Kaasi yours',
      description: 'Open Settings from the dashboard gear or mobile menu. Set up accounts, categories and budgets, review Stats, or manage backups and cloud sync. Replay the Quick Tour from About & Support.',
    },
  ];

  let steps = [];
  let step = 0;
  let starting = false;
  let showingHistory = false;
  let origin = null;
  let frame = 0;

  function visibleTarget(selector) {
    return [...document.querySelectorAll(selector)].find(element =>
      element.getClientRects().length && getComputedStyle(element).visibility === 'visible'
    );
  }

  function placePanel() {
    const stage = dialog.getBoundingClientRect();
    const target = visibleTarget(steps[step].target)?.getBoundingClientRect();
    const gap = 12;
    const [panelWidth, panelHeight] = [panel.offsetWidth, panel.offsetHeight];
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    const centerX = (stage.width - panelWidth) / 2;
    const centerY = (stage.height - panelHeight) / 2;
    let left = centerX;
    let top = centerY;
    let highlight = false;

    if (target) {
      const x1 = clamp(target.left - stage.left - 5, 3, stage.width - 3);
      const x2 = clamp(target.right - stage.left + 5, 3, stage.width - 3);
      const y1 = clamp(target.top - stage.top - 5, 3, stage.height - 3);
      const y2 = clamp(target.bottom - stage.top + 5, 3, stage.height - 3);

      if (x2 > x1 && y2 > y1) {
        const centeredX = (x1 + x2 - panelWidth) / 2;
        const centeredY = (y1 + y2 - panelHeight) / 2;
        if (stage.width - x2 >= panelWidth + gap * 2) {
          left = x2 + gap;
          top = centeredY;
        } else if (x1 >= panelWidth + gap * 2) {
          left = x1 - panelWidth - gap;
          top = centeredY;
        } else if (stage.height - y2 >= panelHeight + gap * 2) {
          left = centeredX;
          top = y2 + gap;
        } else if (y1 >= panelHeight + gap * 2) {
          left = centeredX;
          top = y1 - panelHeight - gap;
        }
        highlight = left + panelWidth <= x1 || left >= x2 || top + panelHeight <= y1 || top >= y2;
        if (highlight) {
          Object.assign(spotlight.style, {
            left: `${x1}px`, top: `${y1}px`,
            width: `${x2 - x1}px`, height: `${y2 - y1}px`,
          });
        }
      }
    }

    spotlight.hidden = !highlight;
    dialog.classList.toggle('has-spotlight', highlight);
    panel.style.left = `${clamp(left, gap, stage.width - panelWidth - gap)}px`;
    panel.style.top = `${clamp(top, gap, stage.height - panelHeight - gap)}px`;
  }

  function schedulePlacement() {
    if (!dialog.open || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (dialog.open) placePanel();
    });
  }

  function revealTarget() {
    if (!dialog.open) return;
    const lesson = steps[step];
    const target = visibleTarget(lesson.target);
    if (target) {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const stage = dialog.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      // On short phone screens, make room for the caption beneath the spotlight.
      const requiredSpace = panel.offsetHeight + 32;
      const shortage = requiredSpace - (stage.bottom - rect.bottom);
      const above = rect.top - stage.top;
      if (stage.width < 600 && shortage > 0 && above < requiredSpace && above - shortage >= 12) {
        const scrollContainer = lesson.view ? byId(lesson.view) : window;
        scrollContainer.scrollBy({ top: shortage, behavior: 'instant' });
      }
    }
    schedulePlacement();
  }

  function closeHistory() {
    if (!showingHistory) return;
    showingHistory = false;
    closeModal(historyModal, { trackHistory: false });
  }

  function showStep(index) {
    step = index;
    const lesson = steps[step];
    if (lesson.view && !showingHistory) {
      openMonthlyView({ trackHistory: false });
      byId(historyModal).scrollTop = 0;
      showingHistory = true;
    } else if (!lesson.view) {
      closeHistory();
    }

    byId('quickTourProgress').textContent = `Step ${step + 1} of ${steps.length}`;
    title.textContent = lesson.title;
    byId('quickTourDescription').textContent = lesson.description;
    back.hidden = step === 0;
    next.textContent = step === steps.length - 1 ? 'Done' : 'Next';
    panel.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    revealTarget();
    placePanel();
    title.focus({ preventScroll: true });
  }

  async function start() {
    if (starting || dialog.open || isAppLocked()) return;
    starting = true;
    try {
      await closeModal('settingsModal');
      if (isAppLocked() || topVisibleModal()) return;
      origin = { x: window.scrollX, y: window.scrollY };
      dismissSourceFloatingUI();
      steps = guide.filter(lesson => !lesson.optional || visibleTarget(lesson.target));
      showStep(0);
    } finally {
      starting = false;
    }
  }

  function exit({ restoreFocus = true } = {}) {
    if (!dialog.open) return;
    closeHistory();
    dialog.close();
    window.scrollTo({ left: origin.x, top: origin.y, behavior: 'instant' });
    if (restoreFocus && !isAppLocked()) visibleTarget(settingsControl)?.focus({ preventScroll: true });
  }

  if (typeof dialog.showModal !== 'function') {
    byId('startQuickTour').closest('.onboard-replay').hidden = true;
    return { exit() {} };
  }

  byId('startQuickTour').addEventListener('click', start);
  byId('quickTourExit').addEventListener('click', () => exit());
  back.addEventListener('click', () => showStep(step - 1));
  next.addEventListener('click', () => step === steps.length - 1 ? exit() : showStep(step + 1));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    exit();
  });
  // Keep global app shortcuts from invoking actions behind the dialog.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  for (const eventName of ['wheel', 'touchmove']) {
    dialog.addEventListener(eventName, event => {
      if (!panel.contains(event.target)) event.preventDefault();
    }, { passive: false });
  }
  window.addEventListener('popstate', () => exit({ restoreFocus: false }), { capture: true });
  window.addEventListener('resize', revealTarget);
  window.addEventListener('scroll', schedulePlacement, { capture: true, passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(schedulePlacement).observe(panel);

  return { exit };
})();
