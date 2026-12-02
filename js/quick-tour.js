/* An explainer over the live interface. Only the tour controls accept input. */
const QuickTour = (() => {
  if (!document.documentElement.hasAttribute('data-quick-tour-demo')) {
    return { exit: () => QuickTourSandbox.exit() };
  }

  const parentOrigin = new URL(document.baseURI).origin;
  const signal = command => window.parent.postMessage(`kaasi-quick-tour-${command}`, parentOrigin);
  const byId = id => document.getElementById(id);
  const dialog = byId("quickTour");
  const panel = byId("quickTourPanel");
  const spotlight = byId("quickTourSpotlight");
  const title = byId("quickTourTitle");
  const back = byId("quickTourBack");
  const next = byId("quickTourNext");
  const settingsControl = "#settingsBtn, #mobileMenuBtn";
  const historyModal = "monthlyViewModal";
  const entryTypeGroup = '#transactionForm > div:has(> #transactionType)';
  const amountGroup = '#transactionEntryFields > div:has(> label[for="amount"])';
  const compactEntry = [`${entryTypeGroup}, ${amountGroup}, #normalAccountGroup`,
    `${amountGroup}, #normalAccountGroup`, '#normalAccountGroup'];

  const guide = [
    {
      target: '#addTransactionCard',
      compact: compactEntry,
      section: true,
      entryType: 'expense',
      title: 'Record an expense',
      description: 'You are viewing sample data.\n\nChoose Expense for money you spend. Enter the amount, paying account, description, category and date.',
      shortcut: 'Minus key',
    },
    {
      target: '#addTransactionCard',
      compact: compactEntry,
      section: true,
      entryType: 'income',
      title: 'Record income',
      description: 'Choose Income for money you receive, such as your salary.\n\nEnter the amount, receiving account, description and date.',
      shortcut: 'Plus key',
    },
    {
      target: '#addTransactionCard',
      compact: ['#transferAccountsGroup', '#transferFrom, #transferTo', '#transferFrom'],
      section: true,
      entryType: 'transfer',
      title: 'Move money between accounts',
      description: 'Choose the account money leaves and the account it goes into. Only a transfer fee counts as spending.\n\nExamples\nATM withdrawal: Bank → Cash\nCash deposit: Cash → Bank',
      shortcut: 'T',
    },
    {
      target: '#addTransactionCard',
      compact: ['#inlineDailyNoteText, #inlineDailyNoteDate', '#inlineDailyNoteText'],
      section: true,
      entryType: 'note',
      title: 'Add a Daily Note',
      description: 'Choose Daily Note to add context to a date, even on a day with no transactions. You can edit the note later from All Transactions.',
    },
    {
      target: '#upcomingPaymentsNotice',
      section: true,
      title: 'Check upcoming payments',
      description: 'See which subscriptions and debts are due soon.\n\nOverdue payments stay visible until you record them as paid.',
    },
    {
      target: '#balanceOverviewCard',
      section: true,
      title: 'See what’s available',
      description: 'Total Available adds up your cash and account balances. If someone owes you cash, Total Potential also shows what you’d have once they pay you back.',
    },
    {
      target: '#recentTransactionsCard',
      compact: ['.recent-transactions-heading', '#monthlyViewBtn'],
      section: true,
      title: 'Find earlier entries',
      description: 'Recent Transactions shows your latest activity. Open All Transactions to look back by month and find entries and Daily Notes.',
    },
    {
      target: '.monthly-search-controls',
      view: historyModal,
      title: 'Search and filter your history',
      description: 'Searching for PickMe finds entries with PickMe in their description.\n\nYou can also search by amount or use Filters to narrow the list.',
    },
    {
      target: '#creditCardDashboardSection',
      compact: ['#creditCardDashboardSection > div:first-child', '#ccHistoryBtn'],
      section: true,
      optional: true,
      title: 'Track credit card purchases',
      description: 'Record purchases under Add CC Transaction. View & Pay shows which purchases are unpaid or settled and lets you record a payment.',
    },
    {
      target: '#debtsInstallmentsCard',
      compact: ['#debtsReceivablesContainer', '#debtsReceivablesContainer h3', '#debtsReceivablesContainer h3:has(#oweSectionLabel)'],
      section: true,
      optional: true,
      title: 'Keep track of what’s due',
      description: 'Use I Owe for debts and Owes Me for money someone owes you.\n\nTrack subscriptions and installments here too. Upcoming Payments shows reminders as due dates approach.',
    },
    {
      target: '.card:has(> .dashboard-chart-header)',
      compact: ['.dashboard-chart-header', '.dashboard-chart-view'],
      section: true,
      title: 'See how spending changes',
      description: 'Use the chart switch to compare monthly income and expenses or check spending by day this month.',
    },
    {
      target: settingsControl,
      title: 'Make Kaasi yours',
      description: 'Open Settings from the dashboard gear or mobile menu. Set up accounts, categories and budgets, review Stats, or manage backups and cloud sync. Replay the Quick Tour from About & Support.',
    },
  ];

  let steps = [];
  let step = 0;
  let showingHistory = false;
  let frame = 0;
  let dock = '';
  let touchY = null;
  const gap = 12;
  let targets = [];

  function visibleTarget(selector) {
    return [...document.querySelectorAll(selector)].find(element =>
      element.getClientRects().length && getComputedStyle(element).visibility === 'visible'
    );
  }

  function targetBounds(elements) {
    if (elements.length === 0) return null;
    const rects = elements.map(element => element.getBoundingClientRect());
    const left = Math.min(...rects.map(rect => rect.left));
    const top = Math.min(...rects.map(rect => rect.top));
    const right = Math.max(...rects.map(rect => rect.right));
    const bottom = Math.max(...rects.map(rect => rect.bottom));
    return { left, top, right, bottom, height: bottom - top };
  }

  function chooseTargets(lesson, stage, requiredSpace) {
    const full = visibleTarget(lesson.target);
    if (!full) return [];
    const rect = full.getBoundingClientRect();
    const sideSpace = Math.max(rect.left - stage.left, stage.right - rect.right);
    const verticalSpace = stage.height - requiredSpace - gap;
    if (!lesson.compact || rect.height <= verticalSpace ||
        (rect.height <= stage.height - gap * 2 && sideSpace >= panel.offsetWidth + gap * 2 + 5)) return [full];
    let fallback = [full];
    for (const selector of lesson.compact) {
      const elements = [...document.querySelectorAll(selector)].filter(element => element.getClientRects().length);
      if (elements.length === 0) continue;
      fallback = elements;
      if (targetBounds(elements).height <= verticalSpace) break;
    }
    return fallback;
  }

  function placePanel() {
    const stage = dialog.getBoundingClientRect();
    const target = targetBounds(targets);
    const [panelWidth, panelHeight] = [panel.offsetWidth, panel.offsetHeight];
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    const centerX = (stage.width - panelWidth) / 2;
    const centerY = (stage.height - panelHeight) / 2;
    const visibleTop = dock === 'top' ? gap * 2 + panelHeight : 3;
    const visibleBottom = dock === 'bottom' ? stage.height - panelHeight - gap * 2 : stage.height - 3;
    let left = centerX;
    let top = centerY;
    let highlight = false;

    if (target) {
      const x1 = clamp(target.left - stage.left - 5, 3, stage.width - 3);
      const x2 = clamp(target.right - stage.left + 5, 3, stage.width - 3);
      const y1 = clamp(target.top - stage.top - 5, visibleTop, visibleBottom);
      const y2 = clamp(target.bottom - stage.top + 5, visibleTop, visibleBottom);

      if (x2 > x1 && y2 > y1) {
        const centeredX = (x1 + x2 - panelWidth) / 2;
        const centeredY = (y1 + y2 - panelHeight) / 2;
        if (dock === 'top') {
          top = gap;
        } else if (dock === 'bottom') {
          top = stage.height - panelHeight - gap;
        } else if (stage.width - x2 >= panelWidth + gap * 2) {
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
        highlight = y2 > y1 && (
          left + panelWidth <= x1 || left >= x2 || top + panelHeight <= y1 || top >= y2
        );
        if (highlight) {
          Object.assign(spotlight.style, {
            left: `${x1}px`, top: `${y1}px`,
            width: `${x2 - x1}px`, height: `${y2 - y1}px`,
          });
        }
      }
    }

    spotlight.hidden = !highlight;
    spotlight.classList.toggle('continues-above', highlight && target.top - stage.top - 5 < visibleTop);
    spotlight.classList.toggle('continues-below', highlight && target.bottom - stage.top + 5 > visibleBottom);
    dialog.classList.toggle('has-spotlight', highlight);
    panel.style.left = `${clamp(left, gap, stage.width - panelWidth - gap)}px`;
    panel.style.top = `${clamp(top, gap, stage.height - panelHeight - gap)}px`;

  }

  function schedulePlacement() {
    if (!dialog.open || frame || dialog.classList.contains('is-moving')) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (dialog.open) placePanel();
    });
  }

  function revealTarget(event) {
    if (!dialog.open) return;
    if (event && dialog.classList.contains('is-moving')) return;
    const lesson = steps[step];
    const stage = dialog.getBoundingClientRect();
    const requiredSpace = panel.offsetHeight + gap * 2 + 8;
    targets = chooseTargets(lesson, stage, requiredSpace);
    const target = targets[0];
    dock = '';
    if (target) {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const rect = targetBounds(targets);
      const sideSpace = Math.max(rect.left - stage.left, stage.right - rect.right);
      const scrollContainer = lesson.view ? byId(lesson.view) : window;
      if (sideSpace < panel.offsetWidth + gap * 2 + 5) {
        // Give the caption room beneath the target when the page can scroll further.
        const shortage = requiredSpace - (stage.bottom - rect.bottom);
        const above = rect.top - stage.top;
        if (shortage > 0 && above < requiredSpace && above - shortage >= gap) {
          scrollContainer.scrollBy({ top: shortage, behavior: 'instant' });
        }
        const positioned = targetBounds(targets);
        if (lesson.section && positioned.top - stage.top < requiredSpace &&
            stage.bottom - positioned.bottom < requiredSpace) {
          target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
          scrollContainer.scrollBy({ top: -gap, behavior: 'instant' });
          const section = targetBounds(targets);
          const sectionTop = section.top - stage.top;
          const sectionBottom = section.bottom - stage.top;
          const spaceAboveCaption = Math.min(sectionBottom, stage.height - requiredSpace) - Math.max(0, sectionTop);
          const spaceBelowCaption = Math.min(sectionBottom, stage.height) - Math.max(requiredSpace, sectionTop);
          // Prefer showing the start of the section unless the top caption reveals substantially more.
          dock = spaceBelowCaption > spaceAboveCaption + gap * 3 ? 'top' : 'bottom';
        }
      }
    }
    schedulePlacement();
  }

  function scrollSection(delta) {
    if (dialog.classList.contains('is-moving')) return false;
    const lesson = steps[step];
    if (!lesson.section) return false;
    const rect = targetBounds(targets);
    if (!rect) return false;
    const stage = dialog.getBoundingClientRect();
    const caption = panel.getBoundingClientRect();
    const top = dock === 'top' ? caption.bottom + gap : stage.top + gap;
    const bottom = dock === 'bottom' ? caption.top - gap : stage.bottom - gap;
    const scrollContainer = lesson.view ? byId(lesson.view) : window;
    const movement = delta > 0
      ? Math.min(delta, Math.max(0, rect.bottom - bottom))
      : Math.max(delta, Math.min(0, rect.top - top));
    scrollContainer.scrollBy({ top: movement, behavior: 'instant' });
    return true;
  }

  function closeHistory() {
    if (!showingHistory) return;
    showingHistory = false;
    closeModal(historyModal, { trackHistory: false });
  }

  async function showStep(index) {
    if (dialog.classList.contains('is-moving')) return;
    const moving = dialog.open && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (moving) dialog.classList.add('is-moving');
    step = index;
    const lesson = steps[step];
    byId('transactionType').value = lesson.entryType || 'expense';
    updateMainEntryLayout({ demo: true });
    if (lesson.view && !showingHistory) {
      openMonthlyView({ trackHistory: false });
      byId(historyModal).scrollTop = 0;
      const today = getAppCalendarDate();
      byId('monthlySearchInput').value = 'PickMe';
      const clear = byId('clearMonthlySearchBtn');
      clear.classList.remove('hidden');
      clear.style.display = '';
      clear.disabled = false;
      renderMonthlyDetails(today.getMonth(), today.getFullYear(), new Set(), false, 'pickme', true);
      showingHistory = true;
      if (moving) {
        const historyView = byId(historyModal);
        await new Promise(resolve => requestAnimationFrame(resolve));
        const animations = historyView.getAnimations?.().filter(animation =>
          animation.effect?.getTiming().iterations !== Infinity) || [];
        await Promise.allSettled(animations.map(animation => animation.finished));
      }
    } else if (!lesson.view) {
      closeHistory();
    }

    byId('quickTourProgress').textContent = `Step ${step + 1} of ${steps.length}`;
    title.textContent = lesson.title;
    byId('quickTourCopy').textContent = lesson.description;
    const shortcut = byId('quickTourShortcut');
    shortcut.hidden = !lesson.shortcut;
    shortcut.textContent = lesson.shortcut ? `Keyboard shortcut: ${lesson.shortcut}` : '';
    back.hidden = step === 0;
    next.textContent = step === steps.length - 1 ? 'Done' : 'Next';
    panel.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    const scrollContainer = lesson.view ? byId(lesson.view) : window;
    const position = () => lesson.view ? scrollContainer.scrollTop : window.scrollY;
    const from = position();
    revealTarget();
    const destination = position();
    if (moving && Math.abs(from - destination) > 1) {
      scrollContainer.scrollTo({ top: from, behavior: 'instant' });
      scrollContainer.scrollTo({ top: destination, behavior: 'smooth' });
      await new Promise(resolve => {
        const deadline = performance.now() + 1200;
        function check(now) {
          if (Math.abs(position() - destination) <= 1 || now >= deadline) resolve();
          else requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      });
    }
    dialog.classList.remove('is-moving');
    placePanel();
    title.focus({ preventScroll: true });
  }

  function start() {
    try {
      state = createQuickTourSampleState();
      populateDropdowns();
      setupMonthlyView();
      renderDashboard();
      steps = guide.filter(lesson => !lesson.optional || visibleTarget(lesson.target));
      showStep(0);
      signal('ready');
    } catch (error) {
      console.error('Could not render the Quick Tour', error);
      signal('error');
    }
  }

  function exit() {
    if (dialog.open) signal('exit');
  }

  byId('quickTourExit').addEventListener('click', () => exit());
  back.addEventListener('click', () => showStep(step - 1));
  next.addEventListener('click', () => step === steps.length - 1 ? signal('done') : showStep(step + 1));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    exit();
  });
  // Keep global app shortcuts from invoking actions behind the dialog.
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    const movements = { ArrowDown: 48, ArrowUp: -48, PageDown: 200, PageUp: -200 };
    if (Object.hasOwn(movements, event.key) && scrollSection(movements[event.key])) event.preventDefault();
  });
  dialog.addEventListener('wheel', event => {
    if (panel.contains(event.target)) return;
    event.preventDefault();
    scrollSection(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 200 : 1));
  }, { passive: false });
  dialog.addEventListener('touchstart', event => {
    touchY = panel.contains(event.target) ? null : event.touches[0]?.clientY;
  }, { passive: true });
  dialog.addEventListener('touchmove', event => {
    if (panel.contains(event.target) || event.touches.length !== 1) return;
    event.preventDefault();
    const y = event.touches[0].clientY;
    if (touchY !== null) scrollSection(touchY - y);
    touchY = y;
  }, { passive: false });
  window.addEventListener('resize', revealTarget);
  window.addEventListener('scroll', schedulePlacement, { capture: true, passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(schedulePlacement).observe(panel);

  // Render helpers only need read-only preference defaults in the sandbox.
  window.appPreferences = { getItem: () => null };
  window.isAppLocked = () => false;
  document.addEventListener('DOMContentLoaded', start, { once: true });
  return { exit };
})();
