/* Stage all changes on a copy so invalid rows and failed writes leave live balances intact. */
async function saveTransactionBatch(entries) {
  if (!entries.length) throw new Error("Add at least one entry.");
  const stored = new Map((KaasiStorage.current?.transactions || state.transactions).map(entry => [entry.id, entry]));
  const ids = new Set(entries.map(entry => entry.id));
  if (ids.size !== entries.length) throw new Error("This batch contains duplicate entry IDs.");
  const existing = entries.filter(entry => stored.has(entry.id));
  if (existing.length) {
    const matches = existing.every(entry => Object.keys(entry).every(key => stored.get(entry.id)[key] === entry[key]));
    if (matches && existing.length === entries.length) return;
    throw new Error("An entry ID is already in use. This batch was not saved.");
  }

  const next = structuredClone(state);
  const accounts = new Map(next.accounts.filter(account => !account.hidden).map(account => [account.id, account]));
  const lowBalances = new Set();
  for (const [index, entry] of entries.entries()) {
    const account = accounts.get(entry.account);
    const date = new Date(entry.date + "T00:00:00Z");
    const validDate = Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === entry.date;
    if (!account || !["expense", "income"].includes(entry.type) || !validDate ||
        !entry.description.trim() || !Number.isSafeInteger(Math.round(entry.amount * 100)) || entry.amount <= 0 ||
        (entry.type === "expense" && !next.categories.includes(entry.category))) {
      throw new Error(`Check the details for entry ${index + 1}.`);
    }
    const change = entry.type === "income" ? entry.amount : -entry.amount;
    account.balance = roundToTwoDecimals(account.balance + change);
    if (!Number.isSafeInteger(Math.round(account.balance * 100))) {
      throw new Error(`The balance for entry ${index + 1} is outside the supported range.`);
    }
    if (entry.type === "expense" && account.balance < 0) lowBalances.add(account.name);
    next.transactions.push(entry);
  }
  await saveData(next);
  return lowBalances;
}

// Keep row nodes, IDs, unfinished calculations and dates intact across refreshes.
function refreshBatchEntryChoices(newRow, initialAccount) {
  const rows = newRow ? [newRow] : document.getElementById('batchRows').children;
  if (!rows.length) return;
  const accounts = state.accounts.filter(account => !account.hidden);
  const categories = Array.from(document.getElementById('category').options)
    .filter(option => option.value && option.value !== '-disabled-');
  let missing = false;
  for (const row of rows) {
    const account = row.querySelector('[name="account"]');
    const category = row.querySelector('[name="category"]');
    const accountId = initialAccount ?? account.value;
    const categoryName = category.value;
    account.replaceChildren(...accounts.map(item => new Option(item.name, item.id)));
    category.replaceChildren(...categories.map(option => option.cloneNode(true)));
    for (const [field, value] of [[account, accountId], [category, categoryName]]) {
      if (value && [...field.options].some(option => option.value === value)) {
        field.value = value;
      } else {
        requireEntryChoice(field, field.name);
        if (value && !field.disabled) {
          field.setAttribute('aria-invalid', 'true');
          missing = true;
        }
      }
    }
  }
  if (missing) document.getElementById('batchError').textContent =
    'Some accounts or categories are no longer available. Choose replacements in the highlighted cells.';
}

(() => {
  const modal = document.getElementById("batchEntryModal");
  const form = document.getElementById("batchEntryForm");
  const sheet = document.getElementById("batchSheet");
  const scrollArea = sheet.querySelector(".batch-sheet-scroll");
  const rows = document.getElementById("batchRows");
  const add = document.getElementById("batchAddRow");
  const summary = document.getElementById("batchSummary");
  const discard = document.getElementById("batchDiscard");
  const submit = document.getElementById("batchSubmit");
  const error = document.getElementById("batchError");
  let batchTimestamp;
  let saving = false;

  function updateScrollCue() {
    const remaining = scrollArea.scrollWidth - scrollArea.clientWidth - scrollArea.scrollLeft;
    sheet.classList.toggle("has-more-columns", remaining > 2);
  }

  scrollArea.addEventListener("scroll", updateScrollCue, { passive: true });
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(updateScrollCue).observe(scrollArea);
  }

  function resetDraft() {
    rows.replaceChildren();
    batchTimestamp = undefined;
    error.textContent = "";
    updateSummary();
    updateScrollCue();
  }

  function addRow() {
    const previous = rows.lastElementChild;
    const row = document.createElement("tr");
    row.dataset.id = generateId();
    row.innerHTML = `
      <td><select name="type"><option value="expense">Expense</option><option value="income">Income</option></select></td>
      <td><input name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" required></td>
      <td><select name="account" required></select></td>
      <td><input type="text" name="description" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" placeholder="Enter description" required></td>
      <td><select name="category" required></select><span class="batch-not-applicable" hidden>—</span></td>
      <td><input type="date" name="date" required></td>
      <td><button type="button" data-batch-remove>×</button></td>`;
    const field = name => row.querySelector(`[name="${name}"]`);
    refreshBatchEntryChoices(row, previous?.querySelector('[name="account"]').value ?? document.getElementById("account").value);
    field("date").value = previous?.querySelector('[name="date"]').value || getCurrentDateString();
    field("type").value = previous?.querySelector('[name="type"]').value || "expense";
    const updateCategory = () => {
      const income = field("type").value === "income";
      field("category").disabled = income;
      field("category").hidden = income;
      row.querySelector(".batch-not-applicable").hidden = !income;
      if (income) field("category").removeAttribute("aria-invalid");
    };
    field("type").addEventListener("change", updateCategory);
    updateCategory();
    rows.append(row);
    numberRows();
    updateSummary();
    field("amount").focus();
  }

  function numberRows() {
    Array.from(rows.children).forEach((row, index) => {
      for (const field of row.querySelectorAll("input, select")) {
        field.setAttribute("aria-label", `${field.name}, row ${index + 1}`);
      }
      const remove = row.querySelector("[data-batch-remove]");
      remove.disabled = rows.children.length === 1;
      remove.setAttribute("aria-label", `Remove entry ${index + 1}`);
    });
  }

  function validAmount(value) {
    const amount = parseAmountValue(value);
    return amount > 0 && Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
  }

  function updateSummary() {
    let expenses = 0;
    let income = 0;
    for (const row of rows.children) {
      const amount = validAmount(row.querySelector('[name="amount"]').value);
      if (amount === null) continue;
      if (row.querySelector('[name="type"]').value === "income") income += Math.round(amount * 100);
      else expenses += Math.round(amount * 100);
    }
    const count = rows.children.length;
    const totals = [`${count} ${count === 1 ? "entry" : "entries"}`, `Expenses ${formatCurrency(expenses / 100)}`];
    if (income > 0) totals.push(`Income ${formatCurrency(income / 100)}`);
    summary.textContent = totals.join(" · ");
    submit.textContent = `Save ${count} ${count === 1 ? "entry" : "entries"}`;
  }

  function calculateAmount(input) {
    const amount = validAmount(input.value);
    if (amount !== null) input.value = formatAmountInputResult(amount, input.value);
  }

  function readEntries() {
    const amounts = new Map();
    let firstInvalid;
    for (const row of rows.children) {
      const amountField = row.querySelector('[name="amount"]');
      const amount = validAmount(amountField.value);
      amounts.set(row, amount);
      amountField.setCustomValidity(amount === null ? "Enter a positive amount or a complete calculation." : "");
      const description = row.querySelector('[name="description"]');
      description.setCustomValidity(description.value.trim() ? "" : "Enter a description.");
      for (const field of row.querySelectorAll("input, select")) {
        if (field.checkValidity()) field.removeAttribute("aria-invalid");
        else {
          field.setAttribute("aria-invalid", "true");
          firstInvalid ||= field;
        }
      }
    }
    if (firstInvalid) {
      error.textContent = `Row ${firstInvalid.closest("tr").rowIndex}, ${firstInvalid.name}. ${firstInvalid.validationMessage}`;
      firstInvalid.focus();
      return null;
    }

    // History sorts dates first, then puts later batch rows above earlier ones on the same date.
    batchTimestamp ??= Date.now() - rows.children.length + 1;
    return Array.from(rows.children, (row, index) => {
      const value = name => row.querySelector(`[name="${name}"]`).value;
      const type = value("type");
      return { id: row.dataset.id, type, date: value("date"), description: value("description").trim(),
        account: value("account"), category: type === "expense" ? value("category") : null,
        amount: amounts.get(row), timestamp: batchTimestamp + index };
    });
  }


  document.getElementById("openBatchEntry").onclick = () => {
    if (isAppLocked()) return;
    openModalHelper(modal.id);
    if (!rows.children.length) addRow();
    updateScrollCue();
  };
  add.onclick = addRow;
  modal.addEventListener("keydown", event => {
    if (saving || isAppLocked() || topVisibleModal() !== modal || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    if (event.key === "Enter" && event.target.matches('input[type="text"]')) {
      // Keep implicit form submission from saving an entire batch while a cell is being edited.
      event.preventDefault();
      if (event.target.name === "amount") {
        calculateAmount(event.target);
        updateSummary();
      }
    }
    if (event.key !== "+" || !event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    event.preventDefault();
    addRow();
  });
  rows.addEventListener("focusout", event => {
    if (!cloudRestoreInteractionLocked && event.target.name === "amount") calculateAmount(event.target);
  });
  rows.addEventListener("change", updateSummary);
  rows.onclick = event => {
    const remove = event.target.closest("[data-batch-remove]");
    if (!remove || rows.children.length === 1) return;
    remove.closest("tr").remove();
    numberRows();
    updateSummary();
    error.textContent = "";
    add.focus();
  };
  rows.oninput = event => {
    if (event.target.name === "description") {
      event.target.setCustomValidity(event.target.value.trim() ? "" : "Enter a description.");
    }
    if (event.target.name === "amount") {
      event.target.setCustomValidity(event.target.value.trim() && validAmount(event.target.value) === null ? "Enter a positive amount or a complete calculation." : "");
      updateSummary();
    }
    if (event.target.validity?.valid) {
      event.target.removeAttribute("aria-invalid");
      if (!rows.querySelector('[aria-invalid="true"]')) error.textContent = "";
    }
  };
  discard.onclick = () => {
    showConfirmationModal("Discard Draft?", "The entries in this draft will be removed.",
      "Discard Draft", "Cancel", () => {
        resetDraft();
        closeModal("confirmationModal", { trackHistory: false });
        closeModal(modal.id);
        return true;
      }, undefined, "btn-danger", { trackHistory: false });
  };

  form.onsubmit = async event => {
    event.preventDefault();
    if (saving || isAppLocked()) return;
    if ((cloudSyncBusy && !returnSyncCheck && navigator.onLine) || storageOperationPending) {
      error.textContent = "Wait for the current save or sync to finish, then try again.";
      return;
    }
    if (!readEntries()?.length) return;
    saving = true;
    submit.disabled = discard.disabled = add.disabled = true;
    rows.inert = true;
    error.textContent = "";
    let lowBalances, entries;
    const saveLabel = submit.textContent;
    submit.textContent = "Checking Sync…";
    try {
      await waitForReturnSyncBeforeSave();
      await checkBatchSyncBeforeSave();
      if (isAppLocked() || modal.style.display !== 'block' || document.visibilityState === 'hidden') {
        error.textContent = "Saving was interrupted. Your draft is still here. Try saving again.";
        return;
      }
      // A newer copy can invalidate an account or category. Recheck before the atomic save.
      rows.inert = false;
      entries = readEntries();
      if (!entries?.length) return;
      rows.inert = true;
      lowBalances = await saveTransactionBatch(entries);
    } catch (cause) {
      error.textContent = cause.message;
      return;
    } finally {
      submit.textContent = saveLabel;
      saving = false;
      submit.disabled = discard.disabled = add.disabled = false;
      rows.inert = false;
    }
    resetDraft();
    closeModal(modal.id);
    renderDashboard();
    populateDropdowns();
    for (const date of new Set(entries.map(entry => entry.date))) refreshMonthlyViewIfRelevant(date);
    showNotification(`${entries.length} ${entries.length === 1 ? "entry" : "entries"} saved.`, "success");
    if (lowBalances?.size) showNotification(`Expenses exceeded the available balance in ${[...lowBalances].join(", ")}.`, "warning");
  };
})();
