/**
 * app.js
 * Main entry point and initialization logic for the application.
 * Sets up UI, event listeners, and coordinates core components.
 */
function initializeDashboardCalendar() {
  const automatic = new Set([$("#date"), $("#ccDate")].filter(Boolean));
  for (const input of automatic) {
    const rememberDate = () => {
      if (!input.value) return;
      automatic.delete(input);
      input.defaultValue = input.value;
    };
    input.addEventListener("input", rememberDate);
    input.addEventListener("change", rememberDate);
  }
  let day;
  let midnightTimer;
  const syncDate = () => {
    clearTimeout(midnightTimer);
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    midnightTimer = setTimeout(syncDate, Math.max(1, midnight.getTime() - Date.now()));
    const today = getCurrentDateString();
    if (day === today) return;
    for (const input of automatic) input.value = input.defaultValue = today;
    const previous = day;
    day = today;
    if (previous && previous.slice(0, 4) !== today.slice(0, 4)) {
      const year = $("#monthlyViewModal")?.style.display === "block" ? Number($("#yearSelector").value) : Number(today.slice(0, 4));
      populateHistoryYears(year);
    }
    if (previous && !isAppLocked()) renderDashboard();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncDate();
  });
  window.addEventListener("pageshow", syncDate);
  syncDate();
}

function bindBalanceShortcuts(card) {
  let start;
  card.addEventListener("pointerdown", event => {
    start = { x: event.clientX, y: event.clientY };
  });
  card.addEventListener("click", event => {
    const target = event.target.closest("[data-history-account], [data-history-range]");
    if (!target || isAppLocked()) return;
    if (event.detail && (window.getSelection()?.isCollapsed === false ||
        (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6))) return;
    const { historyAccount, historyRange, historyType } = target.dataset;
    openMonthlyView({ shortcut: { accountId: historyAccount, range: historyRange || "none", type: historyType } });
  });
}

function initializeUI(isRefresh = false) {
  if (typeof Milestones !== 'undefined') Milestones.baseline(state);
  if (window.uiInitialized && !isRefresh) return;
  window.uiInitialized = true;
  console.log("Initializing UI...");

  if (!isRefresh) {
    loadData();
    applyAppearance();
    if (supabaseClient) initializeSupabase();
    else appPreferences.removeItem("pendingCloudRestore");
  }

  if (
    !state.settings ||
    state.settings.initialSetupDone === undefined ||
    state.settings.initialSetupDone === false
  ) {
    if (!isRefresh) {
      if (appPreferences.getItem("pendingCloudRestore") === "true") {
        console.log("Pending cloud restore detected. Skipping initial render and waiting for restore...");
        return;
      }
      console.log("Initial setup not done. Opening wizard.");
      openInitialSetupWizard();
      return;
    }
  }

  const bindOnce = !window.uiListenersInitialized;
  if (bindOnce) {
    initializeDashboardCalendar();
    bindBalanceShortcuts($("#balanceOverviewCard"));
  }

  populateDropdowns();
  renderDashboard();
  updateCcDashboardSectionVisibility();
  setupMonthlyView();


  // The onclick logic is now dynamic, so we set it in updateHeaderShortcutButtons()
  // This function will set their initial state (icons, tooltips, onclick)
  updateHeaderShortcutButtons();
  setupMobileDropdown();
  // --- END NEW ---

  if (!window.deleteSliderInitialized) {
    setupDeleteSlider();
    window.deleteSliderInitialized = true;
  }

  displayAppVersion();

  $("#transactionForm").onsubmit = event => submitDashboardEntry(event, handleTransactionSubmit);
  $("#ccTransactionForm").onsubmit = event => submitDashboardEntry(event, handleCcTransactionSubmit);

  // --- Header & Footer Button Event Listeners ---
  $("#settingsBtn").onclick = openSettingsModal;

  document.querySelectorAll("[data-chart-view]").forEach(button => {
    button.onclick = () => {
      dashboardChartState = button.dataset.chartView;
      renderMonthlyOverviewChart();
    };
  });

  $("#monthlyViewBtn").onclick = () => openMonthlyView();

  const shortcutsHelpBtn = $("#shortcutsHelpBtn");
  if (shortcutsHelpBtn) {
    shortcutsHelpBtn.onclick = openShortcutsHelpModal;
  }


  const donatePanel = document.getElementById("settingsDonatePanel");
  if (donatePanel) {
    if (bindOnce) {

      // Handle copy to clipboard functionality for the new modal
      const copyButtons = donatePanel.querySelectorAll(".copy-button");
      copyButtons.forEach((button) => {
        button.addEventListener("click", () => {
          const textToCopy = button.dataset.copyText;
          
          if (navigator.clipboard && window.isSecureContext) {
            // Modern Clipboard API
            navigator.clipboard.writeText(textToCopy).then(() => {
              button.textContent = "Copied!";
              setTimeout(() => {
                button.innerHTML = '<i class="far fa-copy"></i>';
              }, 2000);
            }).catch(err => {
              console.error("Clipboard API failed:", err);
              button.textContent = "Failed!";
              setTimeout(() => {
                button.innerHTML = '<i class="far fa-copy"></i>';
              }, 2000);
            });
          } else {
            // Fallback (must be executed synchronously to preserve user gesture)
            const textArea = document.createElement("textarea");
            textArea.value = textToCopy;
            
            // Minimal styling to prevent page jump but keep it selectable
            textArea.style.position = "fixed";
            textArea.style.top = "0";
            textArea.style.left = "0";
            textArea.style.width = "2em";
            textArea.style.height = "2em";
            textArea.style.padding = "0";
            textArea.style.border = "none";
            textArea.style.outline = "none";
            textArea.style.boxShadow = "none";
            textArea.style.background = "transparent";
            document.body.appendChild(textArea);
            
            textArea.focus();
            textArea.select();

            try {
              document.execCommand("copy");
              button.textContent = "Copied!";
            } catch (err) {
              console.error("Fallback clipboard failed:", err);
              button.textContent = "Failed!";
            }
            
            document.body.removeChild(textArea);
            setTimeout(() => {
              button.innerHTML = '<i class="far fa-copy"></i>';
            }, 2000);
          }
        });
      });
    }
  } else {
    console.warn(
      "Donation settings panel was not found."
    );
  }

  const monthlySearchInput = $("#monthlySearchInput");
  const clearMonthlySearchBtn = $("#clearMonthlySearchBtn");
  // --- Advanced Filters Logic ---
  const toggleAdvancedFiltersBtn = $("#toggleAdvancedFiltersBtn");
  const advancedFiltersAccordion = $("#advancedFiltersAccordion");
  const resetAdvancedFiltersBtn = $("#resetAdvancedFiltersBtn");
  
  const setAdvancedFiltersExpanded = expanded => {
    advancedFiltersAccordion?.classList.toggle("hidden", !expanded);
    toggleAdvancedFiltersBtn?.setAttribute("aria-expanded", String(expanded));
  };

  if (bindOnce && toggleAdvancedFiltersBtn && advancedFiltersAccordion) {
    toggleAdvancedFiltersBtn.addEventListener("click", () => {
      setAdvancedFiltersExpanded(advancedFiltersAccordion.classList.contains("hidden"));
    });
  }

  // --- Multi-Select Category Logic ---
  const filterCategoryBtn = $("#filterCategoryBtn");
  const filterCategoryDropdown = $("#filterCategoryDropdown");

  if (bindOnce && filterCategoryBtn && filterCategoryDropdown) {
    filterCategoryBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      filterCategoryDropdown.classList.toggle("hidden");
    });

    document.addEventListener("click", (e) => {
      if (!filterCategoryDropdown.contains(e.target) && e.target !== filterCategoryBtn && !filterCategoryBtn.contains(e.target)) {
        filterCategoryDropdown.classList.add("hidden");
      }
    });

    filterCategoryDropdown.addEventListener("change", (e) => {
      if (typeof Milestones !== 'undefined') Milestones.track('search_filters');
      if (e.target.tagName.toLowerCase() === "input" && e.target.type === "checkbox") {
        if (e.target.id === "filterCategoryAll" && e.target.checked) {
          filterCategoryDropdown.querySelectorAll(".filter-category-checkbox").forEach(cb => cb.checked = false);
        }

        syncMonthlyCategoryFilterLabel();

        if (typeof triggerSearch === "function") triggerSearch(true);
      }
    });
  }

  window.resetAdvancedFiltersAndSearch = (triggerSearchAfter = true) => {
    clearTimeout(monthlySearchDebounceTimer);
    delete $("#monthlyViewModal").dataset.accountId;
    delete $("#monthlyViewModal").dataset.totalRule;
    const activeTab = $("#monthTabs .tab-button[data-logically-active='true']") || $("#monthTabs .tab-button.active");
    if (activeTab) {
      const month = parseInt(activeTab.dataset.month);
      const year = parseInt(activeTab.dataset.year);
      const firstDay = calendarDateString(new Date(year, month, 1));
      const lastDay = calendarDateString(new Date(year, month + 1, 0));
      
      if ($("#filterStartDate")) $("#filterStartDate").value = firstDay;
      if ($("#filterEndDate")) $("#filterEndDate").value = lastDay;
    } else {
      if ($("#filterStartDate")) $("#filterStartDate").value = "";
      if ($("#filterEndDate")) $("#filterEndDate").value = "";
    }

    const filterDateRange = $("#filterDateRange");
    const customDateInputs = $("#customDateInputs");
    if (filterDateRange) filterDateRange.value = "none";
    if (customDateInputs) customDateInputs.style.display = "none";

    if ($("#filterType")) $("#filterType").value = "all";
    
    // Reset Category Multi-Select
    if (filterCategoryDropdown) {
      const allCheckboxes = filterCategoryDropdown.querySelectorAll(".filter-category-checkbox");
      allCheckboxes.forEach(cb => cb.checked = false);
      syncMonthlyCategoryFilterLabel();
    }

    if ($("#filterMinAmount")) $("#filterMinAmount").value = "";
    if ($("#filterMaxAmount")) $("#filterMaxAmount").value = "";
    
    setAdvancedFiltersExpanded(false);

    const monthlySearchInput = $("#monthlySearchInput");
    const clearMonthlySearchBtn = $("#clearMonthlySearchBtn");
    if (monthlySearchInput) monthlySearchInput.value = "";
    if (clearMonthlySearchBtn) {
      clearMonthlySearchBtn.style.display = "none";
      clearMonthlySearchBtn.disabled = true;
    }

    if (triggerSearchAfter && typeof triggerSearch === "function") {
      triggerSearch();
    }
  };

  window.openMonthlyViewWithCategories = (categories) => {
    // 1. Setup month tabs
    const yearSelector = $("#yearSelector");
    const currentYear = new Date().getFullYear();
    if (yearSelector) {
      yearSelector.value = currentYear;
    }
    if (typeof renderMonthTabs === "function") {
      renderMonthTabs(currentYear);
    }

    // 2. Reset filters (without triggering search yet)
    if (typeof window.resetAdvancedFiltersAndSearch === "function") {
      window.resetAdvancedFiltersAndSearch(false);
    }

    // 3. Apply category filters
    const filterCategoryDropdown = $("#filterCategoryDropdown");
    if (filterCategoryDropdown && categories && categories.length > 0) {
      const allCheckboxes = filterCategoryDropdown.querySelectorAll(".filter-category-checkbox");
      allCheckboxes.forEach(cb => {
        cb.checked = categories.includes(cb.value);
      });
      syncMonthlyCategoryFilterLabel();
    }

    // 4. Set filter type to 'expense'
    if ($("#filterType")) {
      $("#filterType").value = "expense";
    }

    // 5. Expand advanced filters to show the active state
    setAdvancedFiltersExpanded(true);

    // 6. Set current month tab to active
    const currentMonth = new Date().getMonth();
    const currentMonthTab = $(
      `#monthTabs .tab-button[data-month='${currentMonth}'][data-year='${currentYear}']`
    );
    if (currentMonthTab) {
      $$("#monthTabs .tab-button").forEach((btn) => {
        btn.classList.remove("active");
        btn.removeAttribute("data-logically-active");
      });
      currentMonthTab.classList.add("active");
      currentMonthTab.setAttribute("data-logically-active", "true");
      if (typeof updateTabIndicator === 'function') {
        setTimeout(updateTabIndicator, 10);
      }
    }

    // 7. Trigger search
    if (typeof triggerSearch === "function") {
      triggerSearch();
    }

    // 8. Open the modal
    if (typeof openModalHelper === "function") {
      openModalHelper("monthlyViewModal");
    }
    
    // 9. Scroll to current month tab
    if (currentMonthTab) {
      setTimeout(() => {
        currentMonthTab.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }, 50);
    }
  };

  const triggerSearch = (expandCategoryMatches = false) => {
    clearTimeout(monthlySearchDebounceTimer);
    monthlySearchDebounceTimer = setTimeout(() => {
      const activeTab = $("#monthTabs .tab-button[data-logically-active='true']") || $("#monthTabs .tab-button.active");
      if (activeTab) {
        const month = parseInt(activeTab.dataset.month);
        const year = parseInt(activeTab.dataset.year);
        const searchTerm = monthlySearchInput.value.trim();
        renderMonthlyDetails(month, year, new Set(), false, searchTerm, true, expandCategoryMatches);
      }
    }, 400);
  };
  const filterDateRange = $("#filterDateRange");
  const customDateInputs = $("#customDateInputs");
  
  if (filterDateRange && bindOnce) {
    window.applyHistoryDateRange = range => {
      filterDateRange.value = range;
      const filterStartDate = $("#filterStartDate");
      const filterEndDate = $("#filterEndDate");
      
      if (range === "custom") {
        if (customDateInputs) customDateInputs.style.display = "flex";
        return; // wait for user to select dates
      } else {
        if (customDateInputs) customDateInputs.style.display = "none";
      }

      if (range === "none") {
        if (filterStartDate) filterStartDate.value = "";
        if (filterEndDate) filterEndDate.value = "";
      } else {
        const now = getAppCalendarDate();
        let start = new Date(now);
        let end = new Date(now);
        
        switch (range) {
          case "today":
            break;
          case "week":
            start.setDate(now.getDate() - 6);
            break;
          case "allTime":
            start = new Date(2000, 0, 1);
            end = new Date(2100, 11, 31);
            break;
          case "ytd":
            start = new Date(now.getFullYear(), 0, 1);
            break;
          case "6m":
            start.setMonth(now.getMonth() - 6);
            break;
          case "1y":
            start.setFullYear(now.getFullYear() - 1);
            break;
          case "lastYear":
            start = new Date(now.getFullYear() - 1, 0, 1);
            end = new Date(now.getFullYear() - 1, 11, 31);
            break;
        }
        
        if (filterStartDate) filterStartDate.value = calendarDateString(start);
        if (filterEndDate) filterEndDate.value = calendarDateString(end);
      }
      
    };
    filterDateRange.addEventListener("change", (e) => {
      if (typeof Milestones !== 'undefined') Milestones.track('search_filters');
      delete $("#monthlyViewModal").dataset.totalRule;
      window.applyHistoryDateRange(e.target.value);
      if (e.target.value !== "custom") triggerSearch();
    });
  }

  const filterInputs = [
    $("#filterStartDate"),
    $("#filterEndDate"),
    $("#filterType"),
    $("#filterCategory"),
    $("#filterMinAmount"),
    $("#filterMaxAmount")
  ];

  if (bindOnce) filterInputs.forEach(input => {
    if (input) {
      const handler = (e) => {
        if (["filterStartDate","filterEndDate","filterType"].includes(input.id)) delete $("#monthlyViewModal").dataset.totalRule;
        if ((input.id === "filterStartDate" || input.id === "filterEndDate") && e.isTrusted) {
          if (filterDateRange) filterDateRange.value = "custom";
        }
        triggerSearch();
      };
      input.addEventListener("input", handler);
      input.addEventListener("change", handler); // for selects and dates
    }
  });

  if (bindOnce && resetAdvancedFiltersBtn) {
    resetAdvancedFiltersBtn.addEventListener("click", () => {
      window.resetAdvancedFiltersAndSearch(true);
    });
  }

  if (bindOnce && monthlySearchInput && clearMonthlySearchBtn) {
    if (!monthlySearchInput.value.trim()) {
      clearMonthlySearchBtn.style.display = "none";
      clearMonthlySearchBtn.disabled = true;
    }

    monthlySearchInput.addEventListener("input", () => {
      const searchTerm = monthlySearchInput.value.trim();
      if (searchTerm) {
        clearMonthlySearchBtn.style.display = "inline-flex";
        clearMonthlySearchBtn.disabled = false;
      } else {
        clearMonthlySearchBtn.style.display = "none";
        clearMonthlySearchBtn.disabled = true;
      }
      triggerSearch();
    });

    monthlySearchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        clearTimeout(monthlySearchDebounceTimer);
        triggerSearch();
      }
    });

    clearMonthlySearchBtn.addEventListener("click", () => {
      monthlySearchInput.value = "";
      clearMonthlySearchBtn.style.display = "none";
      clearMonthlySearchBtn.disabled = true;
      
      // Clearing a text query should keep the active account and period chips.
      triggerSearch();
      monthlySearchInput.focus();
    });
  }



  // --- CC History Modal Search Logic ---
  const ccHistorySearchInput = $("#ccHistorySearchInput");
  const clearCcHistorySearchBtn = $("#clearCcHistorySearchBtn");

  if (bindOnce && ccHistorySearchInput && clearCcHistorySearchBtn) {
    const triggerCcSearch = () => {
      const renderFunction = document.body.renderCcHistoryList;
      if (typeof renderFunction === "function") {
        renderFunction();
      }
    };

    ccHistorySearchInput.addEventListener("input", () => {
      clearCcHistorySearchBtn.disabled = !ccHistorySearchInput.value.trim();
      clearTimeout(ccHistorySearchDebounceTimer);
      ccHistorySearchDebounceTimer = setTimeout(triggerCcSearch, 400);
    });

    clearCcHistorySearchBtn.addEventListener("click", () => {
      clearTimeout(ccHistorySearchDebounceTimer);
      ccHistorySearchInput.value = "";
      clearCcHistorySearchBtn.disabled = true;
      triggerCcSearch();
      ccHistorySearchInput.focus();
    });
  }


  const googleLoginButton = $("#googleLoginBtn");
  if (googleLoginButton) {
    googleLoginButton.onclick = signInWithGoogle;
  }

  const googleLogoutButton = $("#googleLogoutBtn");
  if (googleLogoutButton) {
    googleLogoutButton.onclick = signOut;
  }

  const backupToSupabaseButton = $("#syncCloudBtn");
  if (backupToSupabaseButton) {
    backupToSupabaseButton.onclick = syncCloudData;
  }

  // --- MODIFIED: shortcutTargetGroup listener ---
  const shortcutTargetGroup = $("#shortcutTargetGroup");
  if (shortcutTargetGroup) {
    shortcutTargetGroup.onchange = (e) => {
      if (e.target.name === "shortcutTarget") {
        console.log(`Shortcut target changed to: ${e.target.value}`);
        appPreferences.setItem("preferredSyncMethod", e.target.value);
        updateHeaderShortcutButtons();
      }
    };
  }
  // --- END MODIFICATION ---

  // --- END NEW ---

  $("#exportDataBtn").onclick = exportData;
  $("#importDataInput").onchange = importData;
  $("#initiateDeleteBtn").onclick = initiateDeleteAllData;
  $("#cancelDeleteBtn").onclick = cancelDeleteAllData;
  $("#addDebtBtn").onclick = openAddDebtForm;
  $("#addReceivableBtn").onclick = openAddReceivableForm;
  $("#addInstallmentBtn").onclick = openAddInstallmentForm;
  $("#ccHistoryBtn").onclick = openCcHistoryModal;

  const viewDebtsBtn = $("#viewDebtsBtn");
  if (viewDebtsBtn) {
    viewDebtsBtn.onclick = () => {
      renderDebtList();
      openModalHelper("debtsViewModal");
    };
  }

  const viewReceivablesBtn = $("#viewReceivablesBtn");
  if (viewReceivablesBtn) {
    viewReceivablesBtn.onclick = () => {
      renderReceivableList();
      openModalHelper("receivablesViewModal");
    };
  }

  const transactionTypeSelect = $("#transactionType");

  if (transactionTypeSelect) {
    transactionTypeSelect.onchange = () => updateMainEntryLayout();
    updateMainEntryLayout();
  }

  if (!document.body.dataset.keyboardListenerAttached) {
    document.addEventListener("keydown", handleKeyboardShortcuts);
    document.body.dataset.keyboardListenerAttached = "true";
    console.log("Keyboard shortcut listener attached.");
  }
  window.uiListenersInitialized = true;
}



/**
 * Initializes the Supabase client and checks for an active user session.
 * Updates the UI based on the user's login status.
 */


/**
 * Updates the Data Management UI based on login state.
 */


/**
 * Updates the header backup/restore buttons to reflect the selected shortcut target.
 */
async function submitDashboardEntry(event, save) {
  event.preventDefault();
  const form = event.currentTarget;
  if (isAppLocked() || storageOperationPending || form.dataset.checkingSync) return;
  if (navigator.onLine && (returnSyncCheck || window.currentCloudSyncStatus === 'cloud_newer') && !automaticSyncPaused()) {
    const button = form.querySelector('button[type="submit"]');
    const content = Array.from(button.childNodes);
    form.dataset.checkingSync = 'true';
    button.disabled = true;
    button.textContent = 'Checking Sync…';
    try { await waitForReturnSyncBeforeSave(); }
    catch (error) { showNotification(error.message, 'warning'); return; }
    finally {
      button.replaceChildren(...content);
      button.disabled = false;
      delete form.dataset.checkingSync;
    }
    if (isAppLocked() || storageOperationPending || document.visibilityState === 'hidden' || !form.reportValidity()) return;
  }
  return save(event);
}

function updateHeaderShortcutButtons() {
  refreshKaasiUpdateNotice();
  if(typeof updateSyncPauseControls==='function')updateSyncPauseControls();
  const backupBtn = $("#headerBackupBtn"), restoreBtn = $("#headerRestoreBtn");
  const cloudRadio = $("#shortcutCloud");
  if (!backupBtn || !restoreBtn || !cloudRadio) return;
  const isCloud = cloudRadio.checked && !cloudRadio.disabled;
  const dropBackupBtn = $("#dropBackupBtn"), dropRestoreBtn = $("#dropRestoreBtn");
  const dropBackupText = $("#dropBackupText"), dropRestoreText = $("#dropRestoreText");
  const syncBtn = $("#syncCloudBtn"), menuIcon = $("#mobileMenuIcon");
  const mobileSyncBtn = $("#mobileSyncBtn");
  const desktopSyncBtn = $('#headerCloudSyncBtn');
  for (const indicator of [mobileSyncBtn, desktopSyncBtn]) {
    indicator?.classList.toggle('sync-offline-pulse', isCloud && !navigator.onLine);
  }
  const pausedConflict=automaticSyncPaused() && window.currentCloudSyncStatus==='conflict';
  const visibleSync = cloudSyncIndicatorBusy();
  const syncMarkup = `<i class="fas ${pausedConflict ? 'fa-exclamation-triangle sync-paused-warning' : 'fa-sync-alt'}${visibleSync ? ' fa-spin' : ''}" aria-hidden="true"></i>`;
  const lastSynced = Number(appPreferences.getItem('lastLocalCloudSync'));
  const syncHint = `${cloudSyncStatusText()}${lastSynced ? ` · Last synced: ${formatCloudBackupTime(new Date(lastSynced).toISOString())}` : ''} (Ctrl+S)`;
  if (mobileSyncBtn) {
    mobileSyncBtn.hidden = !isCloud;
    mobileSyncBtn.onclick = syncCloudData;
    mobileSyncBtn.disabled = cloudSyncBusy;
    mobileSyncBtn.innerHTML = `<span id="mobileSyncStatus" class="dashboard-sync-status" role="status" aria-live="polite"></span>${syncMarkup}`;
    mobileSyncBtn.setAttribute("aria-busy", String(isCloud && visibleSync));
    mobileSyncBtn.setAttribute("aria-label", visibleSync ? "Syncing…" : "Sync");
    mobileSyncBtn.dataset.tooltip = syncHint;
  }
  if (desktopSyncBtn) {
    desktopSyncBtn.hidden = !isCloud;
    desktopSyncBtn.disabled = cloudSyncBusy;
    desktopSyncBtn.onclick = syncCloudData;
    desktopSyncBtn.innerHTML = `<span id="desktopSyncStatus" class="dashboard-sync-status" role="status" aria-live="polite"></span>${syncMarkup}`;
    desktopSyncBtn.setAttribute('aria-busy',String(visibleSync));
    desktopSyncBtn.setAttribute('aria-label',visibleSync ? 'Syncing…' : cloudSyncStatusText());
    desktopSyncBtn.dataset.tooltip = syncHint;
  }
  if (dropBackupBtn?.parentElement) {
    dropBackupBtn.parentElement.hidden = isCloud;
    dropBackupBtn.parentElement.classList.toggle("hidden", isCloud);
  }
  const status = window.currentCloudSyncStatus || "unknown";
  for (const id of ['desktopSyncStatus','mobileSyncStatus']) {
    const label = document.getElementById(id);
    if (label) { label.hidden = !isCloud; label.textContent = isCloud ? cloudSyncStatusText() : ''; }
  }
  const descriptions = {
    local_newer: "Sync — local changes ready to upload",
    cloud_newer: "Sync — cloud changes ready to download",
    conflict: "Sync — changes on both devices; review copies",
    review: "Sync — compare copies before choosing",
    synced: "Sync — already synced",
    unknown: "Sync — check cloud status"
  };
  for (const element of [backupBtn, restoreBtn, dropBackupBtn, dropRestoreBtn, syncBtn, menuIcon, mobileSyncBtn, desktopSyncBtn]) {
    element?.classList.remove("pulse-orange", "pulse-green", "pulse-sync-conflict");
  }
  restoreBtn.hidden = isCloud;
  backupBtn.hidden = isCloud;
  backupBtn.classList.toggle('hidden',isCloud);
  restoreBtn.classList.toggle("hidden", isCloud);
  if (dropRestoreBtn?.parentElement) { dropRestoreBtn.parentElement.hidden = isCloud; dropRestoreBtn.parentElement.classList.toggle("hidden", isCloud); }
  backupBtn.innerHTML = isCloud ? `<i class="fas fa-sync-alt fa-lg${visibleSync ? " fa-spin" : ""}" aria-hidden="true"></i>` : '<i class="fas fa-floppy-disk fa-lg"></i>';
  backupBtn.setAttribute("aria-busy", String(isCloud && visibleSync));
  if (dropBackupBtn) dropBackupBtn.innerHTML = isCloud ? '<i class="fas fa-sync-alt fa-lg"></i>' : '<i class="fas fa-floppy-disk fa-lg"></i>';
  if (isCloud) {
    const text = visibleSync ? "Syncing…" : automaticSyncPaused() ? (pausedConflict ? 'Sync Paused — Both copies changed; open Data & Backups' : 'Sync Paused — Open Data & Backups') : descriptions[status] || descriptions.unknown;
    mobileSyncBtn?.setAttribute("aria-label", text);
    backupBtn.dataset.tooltip = `${text} (Ctrl+S)`;
    backupBtn.setAttribute("aria-keyshortcuts", "Control+S");
    backupBtn.setAttribute("aria-label", text);
    backupBtn.disabled = cloudSyncBusy;
    backupBtn.onclick = syncCloudData;
    if (dropBackupBtn) dropBackupBtn.disabled = cloudSyncBusy;
    if (dropBackupText) dropBackupText.textContent = text;
    if (navigator.onLine && !cloudSyncBusy && !automaticSyncPaused()) {
      const pulse = status === "local_newer" ? "pulse-orange" : status === "cloud_newer" ? "pulse-green"
        : status === "conflict" || status === "review" ? "pulse-sync-conflict" : null;
      if (pulse) for (const element of [backupBtn, mobileSyncBtn, desktopSyncBtn]) element?.classList.add(pulse);
    }
  } else {
    backupBtn.disabled = false;
    backupBtn.dataset.tooltip = "Export Local File (Ctrl+E)";
    backupBtn.setAttribute("aria-keyshortcuts", "Control+E");
    backupBtn.setAttribute("aria-label", "Export Local File");
    backupBtn.onclick = exportData;
    restoreBtn.dataset.tooltip = "Import Local File (Ctrl+I)";
    restoreBtn.onclick = triggerDataImport;
    if (dropBackupText) dropBackupText.textContent = "Export Local File";
    if (dropRestoreText) dropRestoreText.textContent = "Import Local File";
    if (dropBackupBtn) dropBackupBtn.disabled = false;
  }
}

let lastCloudSyncTimeString = "";

/**
 * Fetches the last updated timestamp from Supabase and updates the UI and tooltips.
 */


/**
 * Initiates the Google Sign-In flow via Supabase.
 */


/**
 * Signs the user out from Supabase.
 */


/**
 * Backs up the entire local 'state' object to the Supabase database.
 */


/**
 * Restores the 'state' object from Supabase, overwriting local data.
 */


// --- END NEW SUPABASE FUNCTIONS ---

document.addEventListener("DOMContentLoaded", async () => {
  const startupStartedAt = performance.now();
  console.log("DOM Loaded. Initializing...");
  document.getElementById("app-content").inert = true;
  try { await startLocalStorage(); }
  catch (error) { showStorageFailure(error); return; }
  // Reload starts with no open dialogs, even if the previous page had pushed
  // modal navigation entries before it was refreshed.
  history.replaceState({ openModals: [] }, "", location.href);
  loadData(); // Load existing data or set up default state
  
  if (state.settings && state.settings.appPin && state.settings.appPin.enabled) {
    // Hide main container until unlocked to prevent inspect-element vulnerability
    const appContent = document.getElementById("app-content");
    if (appContent) appContent.inert = true;
    
    // Hide preloader so it doesn't run its timer in the background
    const preloaderElement = document.getElementById("preloader");
    if (preloaderElement) {
      preloaderElement.style.display = "none";
      preloaderElement.classList.add("hidden");
    }
    
    showPinLockScreen();
  } else {
    document.getElementById("app-content").inert = false;
    initializeUI(); // Set up all initial UI elements, event listeners, and render initial views
    initializeGlobalTooltips(); // Initialize the global tooltip handler
    onAppUnlocked();
    executePreloaderSequence(startupStartedAt);
  }

  // --- AUTO-LOCK INACTIVITY TIMER ---
  let inactivityTimer;
  function resetInactivityTimer() {
    clearTimeout(inactivityTimer);
    const pinOverlay = document.getElementById("pinLockOverlay");
    if (state.settings && state.settings.appPin && state.settings.appPin.enabled && pinOverlay && pinOverlay.classList.contains("hidden")) {
      inactivityTimer = setTimeout(() => {
        showPinLockScreen();
      }, 5 * 60 * 1000); // 5 minutes
    }
  }

  ["touchstart", "mousemove", "keydown", "scroll", "click"].forEach(evt => {
    document.addEventListener(evt, resetInactivityTimer, { passive: true });
  });
  resetInactivityTimer();
  // --- END AUTO-LOCK ---

  // Date defaults are set by initializeUI on launch/refresh. Returning from
  // another tab must preserve the date on an unfinished transaction.
});

window.executePreloaderSequence = function(startedAt = performance.now()) {
  // Preloader logic
  const preloaderElement = document.getElementById("preloader");
  const appContentElement = document.getElementById("app-content");

  // Initialize random preloader loading screen tips
  const PRELOADER_TIPS = [
    // Supabase & Backups
    "Manage local and cloud backups in Settings > Data & Backups.",
    
    // UI Customize & Theme
    "Toggle Dark & Light Mode in Settings > Appearance.",
    "Choose which dashboard sections appear in Settings > Appearance.",
    "Hide unused bank accounts in Settings > Accounts.",
    
    // Tools & Shortcuts
    "Type basic math (+, -, *, /) directly into amount fields.",
    "Click the calculator icon inside inputs to open the Math Toolbar.",
    "Transfer money between accounts by selecting 'Transfer Between Accounts' in Add Entry.",
    
    // Details & Charts
    "Tap a transaction to view its full details and description.",
    "Tap a chart legend to show or hide income and expenses.",
    "Use the chart toggle to switch chart views.",
    "Filter history by category, amount, or date in All Transactions.",
    "Export print-friendly PDF reports inside All Transactions.",
    "Exclude categories from charts or PDFs in Category Settings.",
    "Enable a PIN lock screen in Settings > Security.",
    
    // Easter Eggs & Local-First
    "Track your money offline. Cloud sync resumes when you’re connected.",
    "Adulting is expensive. Kaasi helps you keep track.",
    "Fun Fact: Kaasi means coins in Sinhala.",
    "Your records are saved on this device. Connect cloud backup to sync across devices.",
    "Budgeting: because coffee isn't free.",
    "Budgeting won’t make you rich overnight. It can explain where lunch money went."
  ];

  // Dynamically add keyboard shortcuts for non-mobile/desktop users
  const isMobile = window.innerWidth < 768;
  if (!isMobile) {
    PRELOADER_TIPS.push(
      "Use Ctrl+S to sync with the cloud when signed in.",
      "Use Ctrl+E to export a local backup file.",
      "Use Ctrl+I to import a local backup file.",
      "Press − for an expense, + for income, or T for a transfer.",
      "Press C to start a credit card transaction.",
      "Press S to open Settings, or search while viewing All Transactions.",
      "Press the 'A' key to view All Transactions.",
      "Press the '?' key to view Keyboard Shortcuts."
    );
  }
  
  PRELOADER_TIPS.push(
    "A budget is telling your money where to go, instead of wondering where it went.",
    "Make your categories your own in Settings > Categories.",
    "Use the date filter to see exactly how much you spent last month.",
    "Did you know? Setting limits on categories helps control spending.",
    "Every Rupee counts! Keep tracking.",
    "Start typing a description to find entries from your history.",
    "Count your notes and coins in Settings > Extras > Cash Counter.",
    "Paid a subscription elsewhere? Choose Already Recorded to avoid adding it twice.",
    "A PIN adds privacy to your screen. Keep backups somewhere safe too.",
    "An annual bill is a monthly saving goal in disguise.",
    "Small purchases count. So do small savings.",
    "Your balance deserves attention, not judgment.",
    "Past you bought it. Present you gets to categorize it.",
    "Your wallet called. It appreciates the supervision.",
    "Money talks. Transaction history keeps the receipts.",
    "A little tracking today saves a lot of guessing tomorrow."
  );

  const tipTextElement = document.getElementById("preloader-tip-text");
  if (tipTextElement && PRELOADER_TIPS.length > 0) {
    const randomTip = PRELOADER_TIPS[Math.floor(Math.random() * PRELOADER_TIPS.length)];
    tipTextElement.textContent = randomTip;
  }

  const reveal = () => {
    if (preloaderElement) preloaderElement.style.display = "none";
    appContentElement?.classList.add("visible");
  };
  const returning = state.settings?.initialSetupDone || appPreferences.getItem("pendingCloudRestore") === "true";
  if (!returning || !navigator.onLine || !updateWaitingForSync()) return reveal();

  const release = beginCloudRestoreLock({ startup: true });
  const overlay = document.getElementById("cloudRestoreOverlay");
  const title = overlay.querySelector("strong");
  const description = overlay.querySelector("span");
  const originalTitle = title.textContent;
  const originalDescription = description.textContent;
  const timer = setTimeout(() => {
    if (!window.releaseStartupSync) return;
    reveal();
    title.textContent = "Syncing Your Data…";
    description.textContent = "Checking for changes across your devices.";
    overlay.hidden = false;
    overlay.focus?.({ preventScroll: true });
  }, Math.max(0, 2000 - (performance.now() - startedAt)));

  // Bound the wait for a stalled session lookup. Active transfers keep
  // their lock through the final storage commit.
  const timeout = setTimeout(() => finishStartupSync(true), 20000);
  window.releaseStartupSync = () => {
    clearTimeout(timer);
    clearTimeout(timeout);
    reveal();
    release();
    title.textContent = originalTitle;
    description.textContent = originalDescription;
    refreshKaasiUpdateNotice();
  };
};

// --- PWA Offline Support & Install Logic ---
let deferredPrompt;

async function applyKaasiUpdate(reg, button) {
  if (button.disabled) return;
  if (!kaasiUpdateNoticeSafe()) return refreshKaasiUpdateNotice();
  updateApplying = true;
  button.disabled = true;
  button.textContent = "Updating…";
  let cleanup = () => {};
  try {
    await appPreferences.flush();
    if (!kaasiUpdateNoticeSafe()) return;
    // Another tab may have activated the worker while preferences were flushing.
    const worker = reg.waiting;
    if (!worker) { location.reload(); return; }
    await new Promise((resolve, reject) => {
      const controllerChanged = () => resolve();
      const stateChanged = () => {
        if (worker.state === "activated") resolve();
        else if (worker.state === "redundant") reject(new Error("Update was replaced before activation."));
      };
      const timeout = setTimeout(() => reject(new Error("Update activation timed out.")), 15000);
      cleanup = () => {
        clearTimeout(timeout);
        navigator.serviceWorker.removeEventListener("controllerchange", controllerChanged);
        worker.removeEventListener("statechange", stateChanged);
      };
      navigator.serviceWorker.addEventListener("controllerchange", controllerChanged);
      worker.addEventListener("statechange", stateChanged);
      worker.postMessage("KAASI_APPLY_UPDATE");
      stateChanged();
    });
    // Activation can take several seconds. Never reload over a new draft or sync.
    if (kaasiUpdateNoticeSafe()) location.reload();
  } catch (error) {
    console.error("Kaasi update could not be applied.", error);
    showNotification("The update could not finish. Please close other Kaasi tabs, then refresh and retry.", "error");
  } finally {
    cleanup();
    updateApplying = false;
    button.disabled = false;
    button.textContent = "Update Kaasi";
    refreshKaasiUpdateNotice();
  }
}

let updateFirstShownAt;
let updateApplying = false;
let updateCheckDeadline = 0;
function updateWaitingForSync() {
  return window.cloudSessionCheckPending || window.cloudSyncPriorityPending || cloudSyncBusy;
}
function kaasiUpdateNoticeSafe() {
  return canShowUpdateNotice() && !updateWaitingForSync();
}
function canShowUpdateNotice() {
  if (window.releaseStartupSync || !storageStartupReady || storageActionPending || KaasiStorage.stale || !window.uiInitialized ||
      !state.settings?.initialSetupDone || document.visibilityState === 'hidden') return false;
  return !isAppLocked() && !storageOperationPending &&
    !document.querySelector('dialog[open]') &&
    ![...document.querySelectorAll('.modal')].some(modal=>getComputedStyle(modal).display!=='none') &&
    document.getElementById('storageScreen')?.hidden!==false &&
    document.getElementById('cloudRestoreOverlay')?.hidden!==false &&
    !['amount','description','ccAmount','ccDescription'].some(id=>document.getElementById(id)?.value?.trim()) &&
    !hasPendingInlineNote() &&
    !document.activeElement?.matches?.('input,select,textarea,[contenteditable="true"]');
}
function hasPendingInlineNote() {
  const form = document.getElementById('inlineDailyNoteForm');
  if (!form?.onsubmit) return false;
  const date = document.getElementById('inlineDailyNoteDate').value;
  return document.getElementById('inlineDailyNoteText').value !==
    (state.dailyNotes?.find(note => note.id === date)?.text ?? '');
}
function refreshKaasiUpdateNotice() {
  const notice=document.getElementById('appUpdateNotice');
  if (!notice) return;
  notice.hidden = notice.dataset.dismissed === 'true' || !canShowUpdateNotice();
  if (notice.hidden || updateApplying) return;
  const button = notice.querySelector('.btn');
  const waiting = updateWaitingForSync();
  button.disabled = waiting;
  const text = waiting ? (cloudSyncBusy ? "Finishing Sync…" : "Checking Sync…") : "Update Kaasi";
  if (button.textContent !== text) button.textContent = text;
  if (!waiting && updateFirstShownAt === undefined) {
    updateFirstShownAt = Date.now();
    setTimeout(() => Subscriptions.scheduleReminder(), 5000);
  }
}
function startupReminderReady() {
  if (!kaasiUpdateNoticeSafe() || updateApplying || Date.now() < updateCheckDeadline) return false;
  // Give the optional update a head start without making it mandatory.
  return updateFirstShownAt === undefined || Date.now() - updateFirstShownAt >= 5000;
}
if ("serviceWorker" in navigator) {
  // Start alongside dashboard initialization. Bound the wait for routine reminders offline.
  updateCheckDeadline = Date.now() + 1500;
  function registerKaasiWorker() {
    navigator.serviceWorker.register("sw.js", { updateViaCache: 'none' }).then((reg) => {
      console.log("Service Worker registered successfully.", reg);
      const offerUpdate = () => {
        if (!reg.waiting || document.getElementById("appUpdateNotice")) return;
        const notice = document.createElement("div");
        notice.id = "appUpdateNotice";
        notice.setAttribute("role", "status");
        const label = document.createElement("span");
        label.textContent = "A new version is ready.";
        const button = document.createElement("button");
        button.type = "button"; button.className = "btn btn-secondary"; button.textContent = "Update Kaasi";
        button.onclick = () => applyKaasiUpdate(reg, button);
        const dismiss = document.createElement("button");
        dismiss.type = "button";
        dismiss.setAttribute("aria-label", "Dismiss update until next launch");
        dismiss.textContent = "×";
        dismiss.onclick = () => {
          if (updateApplying) return;
          notice.dataset.dismissed = "true";
          notice.hidden = true;
          updateFirstShownAt = undefined;
          Subscriptions.scheduleReminder();
        };
        notice.append(label, button, dismiss);
        updateCheckDeadline = 0;
        document.body.appendChild(notice);
        const refresh=refreshKaasiUpdateNotice;
        refresh();
        for(const event of ['input','change','focusin','focusout','click','popstate'])window.addEventListener(event,()=>setTimeout(refresh,0));
        const observer=new MutationObserver(refresh);
        document.addEventListener('visibilitychange', refresh);
        document.querySelectorAll('.modal, dialog, #pinLockOverlay, #storageScreen, #cloudRestoreOverlay').forEach(element=>observer.observe(element,{attributes:true,attributeFilter:['style','class','hidden','open']}));
      };
      const watchInstallation = () => reg.installing?.addEventListener("statechange", offerUpdate);
      reg.addEventListener("updatefound", watchInstallation);
      watchInstallation();
      offerUpdate();
    }).catch((err) => {
      console.error("Service Worker registration failed:", err);
    });
  }
  registerKaasiWorker();
}

window.addEventListener("beforeinstallprompt", (e) => {
  // Prevent Chrome 67 and earlier from automatically showing the prompt
  e.preventDefault();
  // Stash the event so it can be triggered later.
  deferredPrompt = e;
  
  // Show the custom install button if not in standalone mode
  if (!window.matchMedia('(display-mode: standalone)').matches) {
    const installBtn = document.getElementById("pwaInstallBtn");
    if (installBtn) {
      installBtn.style.display = "inline-flex";
      installBtn.classList.remove("hidden");
    }
  }
});

// Add click event to the custom install button
document.addEventListener("DOMContentLoaded", () => {
  const installBtn = document.getElementById("pwaInstallBtn");
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (deferredPrompt) {
        // Show the install prompt
        deferredPrompt.prompt();
        // Wait for the user to respond to the prompt
        const { outcome } = await deferredPrompt.userChoice;
        console.log(`User response to the install prompt: ${outcome}`);
        // We've used the prompt, and can't use it again, throw it away
        deferredPrompt = null;
        // Hide the button
        installBtn.style.display = "none";
      }
    });
  }
});

window.addEventListener('appinstalled', () => {
  // Hide the app-provided install promotion
  const installBtn = document.getElementById("pwaInstallBtn");
  if (installBtn) {
    installBtn.style.display = "none";
  }
  // Clear the deferredPrompt so it can be garbage collected
  deferredPrompt = null;
  console.log('PWA was installed');
  if (typeof trackEvent === "function") trackEvent("pwa_installed", "App Support", "Success");
});

// --- Global Analytics Listener ---
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-analytics]");
  if (btn) {
    const action = btn.getAttribute("data-analytics");
    const label = btn.getAttribute("data-analytics-label") || "";
    if (typeof trackEvent === "function") {
      trackEvent(action, "Feature Usage", label);
    }
  }
});


// --- DAU Analytics Tracking ---
// Track explicit app open (useful for PWA/Offline DAU metrics)
if (typeof trackEvent === 'function') {
  trackEvent('app_opened', 'Engagement');
}

// Track when a user returns to the app from the background
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (typeof trackEvent === 'function') {
      trackEvent('app_returned', 'Engagement');
    }
  }
});


/**
 * Global Tooltip System
 * Manages a single body-level tooltip to prevent overflow clipping in scrollable containers.
 */
function initializeGlobalTooltips() {
  const tooltipEl = document.createElement("div");
  tooltipEl.id = "global-tooltip";
  tooltipEl.className = "hidden";
  document.body.appendChild(tooltipEl);

  let activeTarget = null;
  let animationFrameId = null;
  let pendingTarget = null;
  let hoverTimer;
  let keyboardInput = true;

  function updateTooltipPosition() {
    if (!activeTarget) return;
    const layer=sourceFloatingLayer(activeTarget);
    if(layer===null){hideTooltip();return;}
    tooltipEl.style.zIndex=String(layer);

    const rect = activeTarget.getBoundingClientRect();
    const tooltipText = activeTarget.getAttribute("data-tooltip");
    if (!tooltipText) {
      hideTooltip();
      return;
    }

    tooltipEl.textContent = tooltipText;
    tooltipEl.classList.remove("hidden");

    // Center of target horizontally
    let left = rect.left + rect.width / 2;
    // Position below target by default
    let top = rect.bottom + 8;

    const tooltipRect = tooltipEl.getBoundingClientRect();

    // If it overflows the bottom viewport edge, show it above the target
    if (top + tooltipRect.height > window.innerHeight - 8) {
      top = rect.top - tooltipRect.height - 8;
    }

    // Keep it horizontally within screen bounds
    if (left - tooltipRect.width / 2 < 8) {
      left = tooltipRect.width / 2 + 8;
    } else if (left + tooltipRect.width / 2 > window.innerWidth - 8) {
      left = window.innerWidth - tooltipRect.width / 2 - 8;
    }

    tooltipEl.style.top = `${top}px`;
    tooltipEl.style.left = `${left}px`;
    
    // Add class on next tick to trigger transition
    const target = activeTarget;
    requestAnimationFrame(() => {
      if (activeTarget === target) tooltipEl.classList.add("visible");
    });
  }

  function hideTooltip() {
    clearTimeout(hoverTimer);
    pendingTarget = null;
    activeTarget = null;
    tooltipEl.classList.remove("visible");
    
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    setTimeout(() => {
      if (!activeTarget) {
        tooltipEl.classList.add("hidden");
      }
    }, 150);
  }
  const hoverCapable = window.matchMedia("(hover: hover)");
  const tooltipTarget = element => element?.closest?.("[data-tooltip]");
  document.addEventListener("pointerover", event => {
    if (!hoverCapable.matches || event.pointerType === "touch") return;
    const target = tooltipTarget(event.target);
    if (!target || target.contains(event.relatedTarget) || target === activeTarget) return;
    hideTooltip();
    pendingTarget = target;
    hoverTimer = setTimeout(() => {
      pendingTarget = null;
      activeTarget = target;
      updateTooltipPosition();
    }, 350);
  });

  document.addEventListener("pointerout", event => {
    const target = tooltipTarget(event.target);
    if (target && (target === pendingTarget || target === activeTarget)) {
      if (target.contains(event.relatedTarget) || tooltipEl.contains(event.relatedTarget)) return;
      if (keyboardInput && target.contains(document.activeElement)) return;
      hideTooltip();
    } else if (tooltipEl.contains(event.target) && activeTarget &&
               !tooltipEl.contains(event.relatedTarget) && !activeTarget.contains(event.relatedTarget)) {
      if (!keyboardInput || !activeTarget.contains(document.activeElement)) hideTooltip();
    }
  });

  document.addEventListener("pointerdown", () => {
    keyboardInput = false;
    if (pendingTarget || activeTarget) hideTooltip();
  }, true);
  document.addEventListener("keydown", event => {
    keyboardInput = true;
    if (event.key === "Escape") hideTooltip();
  }, true);
  document.addEventListener("focusin", event => {
    const target = tooltipTarget(event.target);
    if (!keyboardInput || !target || !event.target.matches(":focus-visible")) return;
    hideTooltip();
    activeTarget = target;
    updateTooltipPosition();
  });
  document.addEventListener("focusout", event => {
    if (activeTarget === tooltipTarget(event.target) && !activeTarget?.contains(event.relatedTarget)) hideTooltip();
  });

  // Keep the existing tap hint for information, while controls act on the first tap.
  document.addEventListener("click", event => {
    const target = tooltipTarget(event.target);
    if (!target) return;
    if (target.matches(".spending-indicator")) {
      if (event.detail && hoverCapable.matches && event.pointerType !== "touch") return;
    } else if (hoverCapable.matches || event.detail === 0 || event.target.closest("button, a[href], input, select, textarea, [role='button']")) return;
    activeTarget = target;
    updateTooltipPosition();
    setTimeout(() => {
      if (activeTarget === target) hideTooltip();
    }, 2000);
  });

  // Keep positioned during window scrolling or resizing
  window.addEventListener("scroll", () => {
    if (activeTarget) {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      animationFrameId = requestAnimationFrame(updateTooltipPosition);
    }
  }, { passive: true, capture: true });

  window.addEventListener("resize", () => {
    if (activeTarget) {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      animationFrameId = requestAnimationFrame(updateTooltipPosition);
    }
  }, { passive: true });
}




