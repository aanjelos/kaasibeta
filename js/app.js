/**
 * app.js
 * Main entry point and initialization logic for the application.
 * Sets up UI, event listeners, and coordinates core components.
 */
function initializeUI(isRefresh = false) {
  if (typeof Milestones !== 'undefined') Milestones.baseline(state);
  if (window.uiInitialized && !isRefresh) return;
  window.uiInitialized = true;
  console.log("Initializing UI...");


  if (!isRefresh && supabaseClient) {
    initializeSupabase(); // This will check for a user session
  }
  // --- END NEW ---

  if (!isRefresh) {
    loadData();
    applyAppearance();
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
  const mainDateInput = $("#date");
  if (mainDateInput) mainDateInput.value = getCurrentDateString();
  const mainCcDateInput = $("#ccDate");
  if (mainCcDateInput) mainCcDateInput.value = getCurrentDateString();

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

  $("#transactionForm").onsubmit = handleTransactionSubmit;
  $("#ccTransactionForm").onsubmit = handleCcTransactionSubmit;

  // --- Header & Footer Button Event Listeners ---
  $("#settingsBtn").onclick = openSettingsModal;

  $("#toggleChartBtn").onclick = () => {
    dashboardChartState =
      dashboardChartState === "yearly" ? "monthly" : "yearly";
    renderMonthlyOverviewChart();
  };

  $("#monthlyViewBtn").onclick = () => {
    const yearSelector = $("#yearSelector");
    const currentYear = new Date().getFullYear();
    const selectedYear = currentYear;
    if (yearSelector) {
      yearSelector.value = currentYear;
    }

    renderMonthTabs(selectedYear);

    // Reset advanced filters and search when opening the modal
    if (typeof window.resetAdvancedFiltersAndSearch === "function") {
      window.resetAdvancedFiltersAndSearch(false);
    } else {
      const monthlySearchInput = $("#monthlySearchInput");
      const clearMonthlySearchBtn = $("#clearMonthlySearchBtn");
      if (monthlySearchInput) {
        monthlySearchInput.value = "";
      }
      if (clearMonthlySearchBtn) {
        clearMonthlySearchBtn.style.display = "none";
        clearMonthlySearchBtn.disabled = true;
      }
    }

    openModalHelper("monthlyViewModal");

    const currentMonth = new Date().getMonth();
    const currentMonthTab = $(
      `#monthTabs .tab-button[data-month="${currentMonth}"][data-year="${selectedYear}"]`
    );

    if (currentMonthTab) {
      currentMonthTab.click();
    } else if ($$("#monthTabs .tab-button").length > 0) {
      $$("#monthTabs .tab-button")[0].click();
    } else {
      $("#monthlyDetailsContainer").innerHTML =
        '<div class="flex flex-col items-center justify-center py-12 text-gray-500"><i class="fas fa-search text-4xl mb-3 opacity-40" aria-hidden="true"></i><p class="text-sm font-medium">Select a month to view details.</p></div>';
    }
  };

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
  
  if (bindOnce && toggleAdvancedFiltersBtn && advancedFiltersAccordion) {
    toggleAdvancedFiltersBtn.addEventListener("click", () => {
      advancedFiltersAccordion.classList.toggle("hidden");
    });
  }

  // --- Multi-Select Category Logic ---
  const filterCategoryBtn = $("#filterCategoryBtn");
  const filterCategoryDropdown = $("#filterCategoryDropdown");
  const filterCategoryBtnText = $("#filterCategoryBtnText");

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
        const isAllCheckbox = e.target.id === "filterCategoryAll";
        const allCheckboxes = Array.from(filterCategoryDropdown.querySelectorAll(".filter-category-checkbox"));
        const masterCheckbox = document.getElementById("filterCategoryAll");
        
        if (isAllCheckbox) {
          if (e.target.checked) {
            allCheckboxes.forEach(cb => cb.checked = false);
          } else {
            // Can't uncheck 'All' directly without selecting something else
            e.target.checked = true;
          }
        } else {
          if (e.target.checked) {
            if (masterCheckbox) masterCheckbox.checked = false;
          } else {
            const anyChecked = allCheckboxes.some(cb => cb.checked);
            if (!anyChecked && masterCheckbox) masterCheckbox.checked = true;
          }
        }

        // Update Button Text
        const checkedCount = allCheckboxes.filter(cb => cb.checked).length;
        if (masterCheckbox && masterCheckbox.checked || checkedCount === 0) {
          if (filterCategoryBtnText) filterCategoryBtnText.textContent = "All Categories";
        } else if (checkedCount === 1) {
          const selectedLabel = allCheckboxes.find(cb => cb.checked).value;
          if (filterCategoryBtnText) filterCategoryBtnText.textContent = selectedLabel;
        } else {
          if (filterCategoryBtnText) filterCategoryBtnText.textContent = `${checkedCount} Selected`;
        }

        if (typeof triggerSearch === "function") triggerSearch();
      }
    });
  }

  window.resetAdvancedFiltersAndSearch = (triggerSearchAfter = true) => {
    monthlyDistributionCategory = null;
    const activeTab = $("#monthTabs .tab-button[data-logically-active='true']") || $("#monthTabs .tab-button.active");
    if (activeTab) {
      const month = parseInt(activeTab.dataset.month);
      const year = parseInt(activeTab.dataset.year);
      const firstDay = new Date(year, month, 1).toLocaleDateString("en-CA");
      const lastDay = new Date(year, month + 1, 0).toLocaleDateString("en-CA");
      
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
      const masterCheckbox = document.getElementById("filterCategoryAll");
      if (masterCheckbox) masterCheckbox.checked = true;
      if (filterCategoryBtnText) filterCategoryBtnText.textContent = "All Categories";
    }

    if ($("#filterMinAmount")) $("#filterMinAmount").value = "";
    if ($("#filterMaxAmount")) $("#filterMaxAmount").value = "";
    
    if (advancedFiltersAccordion) {
      advancedFiltersAccordion.classList.add("hidden");
    }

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
      const masterCheckbox = document.getElementById("filterCategoryAll");
      
      if (masterCheckbox) masterCheckbox.checked = false;
      
      let checkedCount = 0;
      let checkedLabel = "";
      allCheckboxes.forEach(cb => {
        if (categories.includes(cb.value)) {
          cb.checked = true;
          checkedCount++;
          checkedLabel = cb.nextElementSibling ? cb.nextElementSibling.textContent : cb.value;
        } else {
          cb.checked = false;
        }
      });
      
      const filterCategoryBtnText = $("#filterCategoryBtnText");
      if (filterCategoryBtnText) {
        if (checkedCount === 1) {
          filterCategoryBtnText.textContent = checkedLabel;
        } else if (checkedCount > 1) {
          filterCategoryBtnText.textContent = `${checkedCount} Categories`;
        } else {
          filterCategoryBtnText.textContent = "All Categories";
        }
      }
    }

    // 4. Set filter type to 'expense'
    if ($("#filterType")) {
      $("#filterType").value = "expense";
    }

    // 5. Expand advanced filters to show the active state
    const advancedFiltersAccordion = $("#advancedFiltersAccordion");
    if (advancedFiltersAccordion) {
      advancedFiltersAccordion.classList.remove("hidden");
    }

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

  const triggerSearch = () => {
    clearTimeout(monthlySearchDebounceTimer);
    monthlySearchDebounceTimer = setTimeout(() => {
      const activeTab = $("#monthTabs .tab-button[data-logically-active='true']") || $("#monthTabs .tab-button.active");
      if (activeTab) {
        const month = parseInt(activeTab.dataset.month);
        const year = parseInt(activeTab.dataset.year);
        const searchTerm = monthlySearchInput.value.trim();
        renderMonthlyDetails(month, year, new Set(), false, searchTerm, true);
      }
    }, 400);
  };
  const filterDateRange = $("#filterDateRange");
  const customDateInputs = $("#customDateInputs");
  
  if (filterDateRange && bindOnce) {
    filterDateRange.addEventListener("change", (e) => {
      if (typeof Milestones !== 'undefined') Milestones.track('search_filters');
      const range = e.target.value;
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
        const now = new Date();
        let start = new Date();
        let end = new Date();
        
        switch (range) {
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
        
        if (filterStartDate) filterStartDate.value = start.toLocaleDateString("en-CA");
        if (filterEndDate) filterEndDate.value = end.toLocaleDateString("en-CA");
      }
      
      if (typeof triggerSearch === 'function') triggerSearch();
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
      
      clearTimeout(monthlySearchDebounceTimer);
      window.resetAdvancedFiltersAndSearch(true);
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
      const searchTerm = ccHistorySearchInput.value.trim();
      clearCcHistorySearchBtn.classList.toggle("hidden", !searchTerm);
      clearTimeout(ccHistorySearchDebounceTimer);
      ccHistorySearchDebounceTimer = setTimeout(triggerCcSearch, 400);
    });

    clearCcHistorySearchBtn.addEventListener("click", () => {
      clearTimeout(ccHistorySearchDebounceTimer);
      ccHistorySearchInput.value = "";
      clearCcHistorySearchBtn.classList.add("hidden");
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
  const categoryGroup = $("#categoryGroup");
  const descriptionInput = $("#description");
  const transactionEntryFields = $("#transactionEntryFields");
  const inlineDailyNoteForm = $("#inlineDailyNoteForm");

  const toggleMainCategoryVisibility = () => {
    if (!transactionTypeSelect) return;
    const isNote = transactionTypeSelect.value === "note";
    if (transactionEntryFields) transactionEntryFields.hidden = transactionEntryFields.disabled = isNote;
    if (inlineDailyNoteForm) {
      inlineDailyNoteForm.hidden = !isNote;
      if (isNote && !inlineDailyNoteForm.onsubmit) {
        bindDailyNoteEditor(inlineDailyNoteForm);
      }
    }
    if (isNote) {
      inlineDailyNoteForm?.querySelector("textarea")?.focus();
      return;
    }
    const isIncome = transactionTypeSelect.value === "income";
    const isTransfer = transactionTypeSelect.value === "transfer";
    const isExpense = transactionTypeSelect.value === "expense";

    const normalAccountGroup = $("#normalAccountGroup");
    const transferAccountsGroup = $("#transferAccountsGroup");
    const transferFeeGroup = $("#transferFeeGroup");
    const categoryLabel = $("#categoryLabel");
    const categorySelect = $("#category");
    const descriptionLabel = document.querySelector('label[for="description"]');

    if (normalAccountGroup) normalAccountGroup.style.display = isTransfer ? "none" : "block";
    if (transferAccountsGroup) transferAccountsGroup.style.display = isTransfer ? "block" : "none";
    if (transferFeeGroup) transferFeeGroup.style.display = isTransfer ? "block" : "none";

    const toggleFeeDetails = () => {
      const feeInput = $("#transferFee");
      if (!feeInput || transactionTypeSelect.value !== "transfer") return;
      const feeVal = parseFloat(String(feeInput.value).replace(/,/g, ''));
      const shouldDisable = isNaN(feeVal) || feeVal <= 0;
      
      const descGroup = descriptionInput ? descriptionInput.parentElement : null;
      
      if (shouldDisable) {
        if (categoryGroup) categoryGroup.classList.add('opacity-50', 'pointer-events-none', 'transition-opacity', 'duration-300');
        if (descGroup) descGroup.classList.add('opacity-50', 'pointer-events-none', 'transition-opacity', 'duration-300');
        
        if (descriptionInput) descriptionInput.value = "-";
        if (categorySelect) {
           let dashOpt = categorySelect.querySelector('option[value="-disabled-"]');
           if (!dashOpt) {
             dashOpt = document.createElement("option");
             dashOpt.value = "-disabled-";
             dashOpt.textContent = "-";
             categorySelect.insertBefore(dashOpt, categorySelect.firstChild);
           }
           categorySelect.value = "-disabled-";
        }
      } else {
        if (categoryGroup) categoryGroup.classList.remove('opacity-50', 'pointer-events-none');
        if (descGroup) descGroup.classList.remove('opacity-50', 'pointer-events-none');
        
        if (categorySelect) {
          const dashOpt = categorySelect.querySelector('option[value="-disabled-"]');
          if (dashOpt) dashOpt.remove();
          
          if (!categorySelect.value || categorySelect.value === "-disabled-") {
            const defaultCat = getTransferFeeCategory();
            if (Array.from(categorySelect.options).some(opt => opt.value === defaultCat)) {
              categorySelect.value = defaultCat;
            } else if (categorySelect.options.length > 1) {
               categorySelect.value = categorySelect.options[1].value;
            }
          }
        }
        if (descriptionInput && (descriptionInput.value === "-" || !descriptionInput.value)) {
          descriptionInput.value = "Transfer Fee";
        }
      }
    };

    if (categoryGroup) {
      if (isIncome) {
        categoryGroup.style.display = "none";
        if (categorySelect) categorySelect.required = false;
        if (descriptionLabel) descriptionLabel.textContent = "Description";
        if (descriptionInput) {
          descriptionInput.placeholder = "e.g., Monthly Salary";
          if (descriptionInput.value === "Transfer Fee" || descriptionInput.value === "-") descriptionInput.value = "";
        }
      } else if (isTransfer) {
        categoryGroup.style.display = "block";
        if (categorySelect) categorySelect.required = true;
        if (categoryLabel) categoryLabel.textContent = "Fee Category";
        if (descriptionLabel) descriptionLabel.textContent = "Fee Description";
        if (descriptionInput) {
          descriptionInput.placeholder = "e.g., Transfer to Savings";
          if (!descriptionInput.value) descriptionInput.value = "Transfer Fee";
        }
        
        // Auto-select default fee category if available
        if (categorySelect) {
          const defaultCat = getTransferFeeCategory();
          if (Array.from(categorySelect.options).some(opt => opt.value === defaultCat)) {
            categorySelect.value = defaultCat;
          }
        }
        
        // Setup toggle Fee Details on input
        const feeInput = $("#transferFee");
        if (feeInput) {
          if (!feeInput.value) {
            feeInput.value = state.settings.defaultTransferFee !== undefined ? state.settings.defaultTransferFee : 25;
          }
          feeInput.removeEventListener("input", toggleFeeDetails);
          feeInput.addEventListener("input", toggleFeeDetails);
          toggleFeeDetails(); // Initial evaluate
        }
      } else {
        // Expense
        categoryGroup.style.display = "block";
        
        // Clean up classes if switching from transfer
        const descGroup = descriptionInput ? descriptionInput.parentElement : null;
        if (categoryGroup) categoryGroup.classList.remove('opacity-50', 'pointer-events-none');
        if (descGroup) descGroup.classList.remove('opacity-50', 'pointer-events-none');
        if (categorySelect) {
          const dashOpt = categorySelect.querySelector('option[value="-disabled-"]');
          if (dashOpt) dashOpt.remove();
        }

        if (categorySelect) categorySelect.required = true;
        if (categoryLabel) categoryLabel.textContent = "Category";
        if (descriptionLabel) descriptionLabel.textContent = "Description";
        if (descriptionInput) {
          descriptionInput.placeholder = "e.g., Lunch, Groceries";
          if (descriptionInput.value === "Transfer Fee" || descriptionInput.value === "-") descriptionInput.value = "";
        }
      }
    }

    const dateInput = $("#date");
    if (dateInput && !dateInput.value) {
      dateInput.value = getCurrentDateString();
    }
  };

  if (transactionTypeSelect) {
    transactionTypeSelect.onchange = toggleMainCategoryVisibility;
    toggleMainCategoryVisibility();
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
  const syncMarkup = `<i class="fas ${pausedConflict ? 'fa-exclamation-triangle sync-paused-warning' : 'fa-sync-alt'}${cloudSyncBusy ? ' fa-spin' : ''}" aria-hidden="true"></i>`;
  const lastSynced = Number(appPreferences.getItem('lastLocalCloudSync'));
  const syncHint = `${cloudSyncStatusText()}${lastSynced ? ` · Last synced: ${formatCloudBackupTime(new Date(lastSynced).toISOString())}` : ''} (Ctrl+S)`;
  if (mobileSyncBtn) {
    mobileSyncBtn.hidden = !isCloud;
    mobileSyncBtn.onclick = syncCloudData;
    mobileSyncBtn.disabled = cloudSyncBusy;
    mobileSyncBtn.innerHTML = `<span id="mobileSyncStatus" class="dashboard-sync-status" role="status" aria-live="polite"></span>${syncMarkup}`;
    mobileSyncBtn.setAttribute("aria-busy", String(isCloud && cloudSyncBusy));
    mobileSyncBtn.setAttribute("aria-label", cloudSyncBusy ? "Syncing…" : "Sync");
    mobileSyncBtn.title = syncHint;
  }
  if (desktopSyncBtn) {
    desktopSyncBtn.hidden = !isCloud;
    desktopSyncBtn.disabled = cloudSyncBusy;
    desktopSyncBtn.onclick = syncCloudData;
    desktopSyncBtn.innerHTML = `<span id="desktopSyncStatus" class="dashboard-sync-status" role="status" aria-live="polite"></span>${syncMarkup}`;
    desktopSyncBtn.setAttribute('aria-busy',String(cloudSyncBusy));
    desktopSyncBtn.setAttribute('aria-label',cloudSyncBusy ? 'Syncing…' : cloudSyncStatusText());
    desktopSyncBtn.title = syncHint;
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
  backupBtn.innerHTML = isCloud ? `<i class="fas fa-sync-alt fa-lg${cloudSyncBusy ? " fa-spin" : ""}" aria-hidden="true"></i>` : '<i class="fas fa-floppy-disk fa-lg"></i>';
  backupBtn.setAttribute("aria-busy", String(isCloud && cloudSyncBusy));
  if (dropBackupBtn) dropBackupBtn.innerHTML = isCloud ? '<i class="fas fa-sync-alt fa-lg"></i>' : '<i class="fas fa-floppy-disk fa-lg"></i>';
  if (isCloud) {
    const text = cloudSyncBusy ? "Syncing…" : automaticSyncPaused() ? (pausedConflict ? 'Sync Paused — Both copies changed; open Data & Backups' : 'Sync Paused — Open Data & Backups') : descriptions[status] || descriptions.unknown;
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
    if (typeof executePreloaderSequence === "function") executePreloaderSequence();
    onAppUnlocked();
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

window.executePreloaderSequence = function() {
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

  if (preloaderElement && appContentElement) {
    if (appPreferences.getItem("pendingCloudRestore") === "true") {
      console.log("Pending cloud restore detected. Keeping preloader visible until restore completes.");
      // We attach a global helper to hide it later when restore finishes
      window.hidePreloader = () => {
        console.log("Manual trigger: Hiding preloader, showing app content.");
        preloaderElement.classList.add("hidden");
        appContentElement.classList.add("visible");
        setTimeout(() => {
          preloaderElement.style.display = "none";
        }, 750);
      };
    } else {
      preloaderElement.style.display = "none";
      appContentElement.classList.add("visible");
    }
  } else {
    if (!preloaderElement) {
      console.error("Preloader element with ID 'preloader' not found.");
    }
    if (!appContentElement) {
      console.error("App content element with ID 'app-content' not found.");
    }
    // Fallback to show app content if preloader elements are missing
    if (appContentElement) {
      appContentElement.classList.add("visible");
      console.warn(
        "Attempted to show app content due to missing preloader elements."
      );
    }
    if (preloaderElement) {
      preloaderElement.style.display = "none";
    }
  }
};

// --- PWA Offline Support & Install Logic ---
let deferredPrompt;

async function applyKaasiUpdate(reg, button) {
  if (button.disabled) return;
  if (storageOperationPending) return showNotification("Wait for your save to finish before updating.", "info");
  button.disabled = true;
  button.textContent = "Updating…";
  let cleanup = () => {};
  try {
    await appPreferences.flush();
    if (storageOperationPending) {
      showNotification("Wait for your save to finish before updating.", "info");
      return;
    }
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
    location.reload();
  } catch (error) {
    console.error("Kaasi update could not be applied.", error);
    showNotification("The update could not finish. Please close other Kaasi tabs, then refresh and retry.", "error");
  } finally {
    cleanup();
    button.disabled = false;
    button.textContent = "Update Kaasi";
  }
}

function kaasiUpdateNoticeSafe() {
  if(window.cloudSessionCheckPending || window.cloudSyncPriorityPending)return false;
  return !isAppLocked() && !storageOperationPending && !cloudSyncBusy &&
    ![...document.querySelectorAll('.modal')].some(modal=>modal.style.display==='block') &&
    document.getElementById('storageScreen')?.hidden!==false &&
    document.getElementById('cloudRestoreOverlay')?.hidden!==false &&
    !['amount','description','ccAmount','ccDescription'].some(id=>document.getElementById(id)?.value?.trim()) &&
    !document.activeElement?.matches?.('input,select,textarea,[contenteditable="true"]');
}
function refreshKaasiUpdateNotice() {
  const notice=document.getElementById('appUpdateNotice');
  if(notice)notice.hidden=!kaasiUpdateNoticeSafe();
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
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
        notice.append(label, button);
        document.body.appendChild(notice);
        const refresh=refreshKaasiUpdateNotice;
        refresh();
        for(const event of ['input','change','focusin','focusout','click','popstate'])window.addEventListener(event,()=>setTimeout(refresh,0));
        const observer=new MutationObserver(refresh);
        document.querySelectorAll('.modal, #pinLockOverlay, #storageScreen, #cloudRestoreOverlay').forEach(element=>observer.observe(element,{attributes:true,attributeFilter:['style','class','hidden']}));
      };
      offerUpdate();
      reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", offerUpdate));
    }).catch((err) => {
      console.error("Service Worker registration failed:", err);
    });
  });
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
    requestAnimationFrame(() => {
      tooltipEl.classList.add("visible");
    });
  }

  function hideTooltip() {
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

  // Event delegation for hover states (only trigger tooltips on hover-capable pointer devices)
  document.addEventListener("mouseover", (e) => {
    if (window.matchMedia("(hover: hover)").matches) {
      const target = e.target.closest("[data-tooltip]");
      if (target) {
        activeTarget = target;
        updateTooltipPosition();
      }
    }
  });

  document.addEventListener("mouseout", (e) => {
    if (activeTarget && (!e.relatedTarget || !activeTarget.contains(e.relatedTarget))) {
      hideTooltip();
    }
  });

  // Mobile tap-to-tooltip support
  document.addEventListener("click", (e) => {
    if (!window.matchMedia("(hover: hover)").matches) {
      const target = e.target.closest("[data-tooltip]");
      if (target) {
        // Skip buttons so tooltips don't stick over opened modals
        if (target.tagName.toLowerCase() === "button" || target.closest("button")) {
          if (activeTarget) hideTooltip();
          return;
        }

        if (activeTarget !== target) {
          activeTarget = target;
          updateTooltipPosition();
          
          // Auto-hide after 2 seconds
          setTimeout(() => {
            if (activeTarget === target) hideTooltip();
          }, 2000);
        }
      } else if (activeTarget) {
        // Tap outside dismisses immediately
        hideTooltip();
      }
    }
  });

  // Keep positioned during window scrolling or resizing
  window.addEventListener("scroll", () => {
    if (activeTarget) {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      animationFrameId = requestAnimationFrame(updateTooltipPosition);
    }
  }, { passive: true });

  window.addEventListener("resize", () => {
    if (activeTarget) {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      animationFrameId = requestAnimationFrame(updateTooltipPosition);
    }
  }, { passive: true });
}




