/** Automatic and manual whole-dataset sync. Never merge or choose conflicting copies silently. */
let cloudSyncRemote = null;
let cloudSyncReview = null;
let cloudAccountChoice = null;
let cloudSyncAccountId = null, cloudSyncAccountEpoch = 0;
let cloudSyncCheckSequence = 0;
let cloudSyncRemoteSequence = 0;
let cloudSyncBusy = false;
let returnSyncCheck = null;
let returnSyncSpinner = false;
let lastVerifiedCloudCheck = null;
let cloudSyncActivity = 0;
let cloudSyncFeedback = '';
let cloudRestoreInteractionLocked = false;
function finishStartupSync(timedOut = false) {
  if (!window.releaseStartupSync || cloudSyncBusy) return;
  if (!timedOut && navigator.onLine && (window.cloudSessionCheckPending || window.cloudSyncPriorityPending)) return;
  const release = window.releaseStartupSync;
  delete window.releaseStartupSync;
  release();
}
function isDashboardEntryField(field) {
  return ['transactionForm', 'ccTransactionForm', 'batchEntryForm'].includes(field?.form?.id);
}
function beginCloudRestoreLock({ startup = false, returning = false, applying = false } = {}) {
  if (cloudRestoreInteractionLocked) return () => {};
  const overlay = document.getElementById('cloudRestoreOverlay');
  if (!overlay) return () => {};
  const origin = document.activeElement;
  const blocked = [...(document.body?.children || [])].filter(element =>
    !['cloudRestoreOverlay','pinLockOverlay','storageScreen','notificationArea','preloader'].includes(element.id) &&
    !['SCRIPT','STYLE','LINK'].includes(element.tagName));
  const previous = blocked.map(element => [element, !!element.inert]);
  cloudRestoreInteractionLocked = true;
  // Flush the focused field's native change before measuring sync activity.
  // Otherwise the delayed overlay can look like an edit during the request.
  if (returning && isDashboardEntryField(origin)) origin.blur();
  if(typeof dismissSourceFloatingUI==='function')dismissSourceFloatingUI();
  document.body?.classList?.add('cloud-restoring');
  for (const [element] of previous) element.inert = true;
  let timer, restoreMessage;
  if (returning) {
    timer = setTimeout(() => {
      const title = overlay.querySelector("strong"), description = overlay.querySelector("span");
      const oldTitle = title.textContent, oldDescription = description.textContent;
      restoreMessage = () => { title.textContent = oldTitle; description.textContent = oldDescription; };
      title.textContent = "Syncing Your Data…";
      description.textContent = applying ? "Applying changes from your account." : "Checking for changes across your devices.";
      overlay.hidden = false;
      overlay.focus?.({preventScroll:true});
    }, applying ? 1000 : 500);
  } else if (!startup) {
    overlay.hidden = false;
    overlay.focus?.({preventScroll:true});
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    clearTimeout(timer);
    restoreMessage?.();
    cloudRestoreInteractionLocked = false;
    document.body?.classList?.remove('cloud-restoring');
    overlay.hidden = true;
    const protectedScreen = isAppLocked() || document.getElementById('storageScreen')?.hidden === false;
    for (const [element, wasInert] of previous) {
      element.inert = wasInert || (protectedScreen &&
        (element === document.getElementById('app-content') || element.tagName === 'FOOTER'));
    }
    if (!protectedScreen && origin?.isConnected && origin.getClientRects().length &&
        !(mobileModalFocus() && origin.matches('input,select,textarea'))) origin.focus({preventScroll:true});
  };
}
document.addEventListener('keydown', event => {
  if (!cloudRestoreInteractionLocked || isAppLocked()) return;
  event.stopImmediatePropagation();
  if ((!event.ctrlKey && !event.metaKey) || event.key.toLowerCase() === 's') event.preventDefault();
}, true);
let settingsCloudSyncRevision = null;
function settingsCloudSyncDeferred() {
  return document.getElementById('settingsModal')?.style.display === 'block' &&
    settingsCloudSyncRevision !== KaasiStorage.revision;
}
function noteCloudSyncSave(explicitSettingsSave) {
  settingsCloudSyncRevision = explicitSettingsSave && document.getElementById('settingsModal')?.style.display === 'block'
    ? KaasiStorage.revision : null;
}
function finishSettingsCloudSyncBatch() {
  settingsCloudSyncRevision = null;
  scheduleAutomaticCloudSync();
}
const automaticCloudReviewsSeen = new Set();
function automaticSyncPaused() { return appPreferences.getItem('kaasi_auto_sync_paused') === 'true'; }
async function persistSyncPause() {
  appPreferences.setItem('kaasi_auto_sync_paused','true');
  clearTimeout(automaticCloudSyncTimer);
  await appPreferences.flush();
  updateHeaderShortcutButtons();
}
async function pauseAutomaticSync() {
  if (cloudSyncBusy || storageOperationPending) { showNotification('Wait for the current operation to finish.', 'info'); return; }
  await persistSyncPause();
}
function openCloudSyncSettings() {
  if (isAppLocked()) return;
  if ($('#settingsModal')?.style.display !== 'block') openSettingsModal();
  SettingsWorkspace.navigate('settingsDataManagementPanel');
  $('#cloudBackupLoggedIn')?.scrollIntoView?.({block:'center',behavior:'smooth'});
}
async function finishSyncResume(context) {
  if (!context.resume) return;
  appPreferences.removeItem('kaasi_auto_sync_paused');
  await appPreferences.flush();
}
function updateSyncPauseControls() {
  const paused=automaticSyncPaused();
  const actions={pauseAutomaticSyncBtn:pauseAutomaticSync,resumeAutomaticSyncBtn:()=>syncCloudData({resume:true}),reviewPausedCopiesBtn:()=>syncCloudData({reviewOnly:true}),manualCloudUploadBtn:()=>manualCloudTransfer('local'),manualCloudRestoreBtn:()=>manualCloudTransfer('cloud')};
  for(const [id,action] of Object.entries(actions)){const button=document.getElementById(id);if(button){button.onclick=action;button.disabled=cloudSyncBusy||storageOperationPending;}}
  const pause=document.getElementById('pauseAutomaticSyncBtn');if(pause){pause.hidden=paused;pause.style.display=paused?'none':'';}
  const controls=document.getElementById('pausedCloudActions');if(controls)controls.hidden=!paused;
  const sync=$('#syncCloudBtn');if(sync?.parentElement){sync.parentElement.hidden=paused;sync.parentElement.style.display=paused?'none':'';}
  const review=document.getElementById('reviewPausedCopiesBtn');if(review)review.style.display=paused && window.currentCloudSyncStatus==='conflict'?'':'none';
  const hint=document.getElementById('automaticSyncDescription');
  if(hint)hint.textContent=paused ? 'Uploads and downloads are paused on this device.' : 'Changes sync automatically when you’re online.';
  const warning=document.getElementById('pausedSyncWarning');
  if(warning){warning.hidden=!paused||!['conflict','local_newer','cloud_newer'].includes(window.currentCloudSyncStatus);warning.textContent=window.currentCloudSyncStatus==='conflict' ? 'This device and the cloud have different changes. Review copies before replacing either.' : window.currentCloudSyncStatus==='local_newer' ? 'This device has changes that have not been uploaded.' : window.currentCloudSyncStatus==='cloud_newer' ? 'A newer cloud copy is available. Your device has not been replaced.' : '';}
}
async function manualCloudTransfer(which, options = {}) {
  if (cloudSyncBusy || storageOperationPending || isAppLocked()) return;
  const initialRestore = which === 'cloud' && options.initialRestore === true &&
    !state.settings?.initialSetupDone && !Onboarding.hasSavedRecords();
  if (options.initialRestore && !initialRestore) {
    showNotification('This device has saved data. Review both copies before restoring.','error');
    return;
  }
  setCloudSyncBusy(true);
  const releaseRestoreLock = which === 'cloud' ? beginCloudRestoreLock() : () => {};
  try {
    const userId=supabaseUser?.id, accountEpoch=cloudSyncAccountEpoch;cloudSyncAssertUser(userId);
    const revision=KaasiStorage.revision;
    const [saved,row]=await Promise.all([KaasiStorage.snapshot(),readCloudSyncRow(userId,which==='cloud')]);
    const local=portableKaasiData(saved);
    if(which==='cloud'&&!row)throw new Error('There is no cloud copy to restore.');
    const context={userId,revision,saved,local,hash:await KaasiStorage.digest(local),updatedAt:row?.updated_at??null,automatic:false,accountEpoch};
    if(which==='cloud')context.cloud=portableKaasiData(prepareImportedData(row.data));
    await assertCloudSyncLocal(context);
    if (initialRestore) {
      approveCloudAccountChoice(context);
      await downloadCloudSync(context);
      return;
    }
    if (appPreferences.getItem('kaasi_cloud_data_owner') !== userId) {
      await prepareCloudAccountChoice(context, row, which === 'cloud');
      return;
    }
    cloudSyncReview=context;
  } catch(error){showNotification(error.message,'error');return;}
  finally{releaseRestoreLock();setCloudSyncBusy(false);}
  if (!initialRestore) chooseCloudSyncCopy(which);
}

function approveCloudAccountChoice(context) {
  cloudSyncAssertUser(context.userId);
  const owner = appPreferences.getItem('kaasi_cloud_data_owner');
  if (context.owner !== undefined && context.owner !== owner) throw new Error('The device account changed. Start Sync again.');
  context.approvedAccount = context.userId;
  context.approvedOwner = owner;
}
function assertCloudSyncOwnership(context) {
  cloudSyncAssertUser(context.userId);
  if (context.accountEpoch !== undefined && context.accountEpoch !== cloudSyncAccountEpoch) {
    throw new Error('Your signed-in account changed. Start Sync again.');
  }
  const owner = appPreferences.getItem('kaasi_cloud_data_owner');
  if (owner !== context.userId && (context.approvedAccount !== context.userId || context.approvedOwner !== owner)) {
    throw new Error('Choose which data belongs with this account before syncing.');
  }
}
async function prepareCloudAccountChoice(context, row, full = false) {
  const owner = appPreferences.getItem('kaasi_cloud_data_owner');
  if (row && !full) row = await readCloudSyncRow(context.userId, true);
  if ((row?.updated_at ?? null) !== context.updatedAt) throw new Error('The cloud copy changed. Start Sync again.');
  await assertCloudSyncLocal(context);
  context.owner = owner;
  context.cloud = row ? portableKaasiData(prepareImportedData(row.data)) : null;
  context.automatic = false;
  cloudAccountChoice = context;
  window.currentCloudSyncStatus = 'review';
  renderCloudAccountChoice(context);
  openModalHelper('cloudAccountModal');
}
function renderCloudAccountChoice(context) {
  if (cloudAccountChoice !== context) return;
  const hasCloud = context.cloud !== null;
  const otherAccount = !!context.owner && context.owner !== context.userId;
  $('#cloudAccountTitle').textContent = hasCloud ? 'Use this account?' : 'Back up this device?';
  $('#cloudAccountCopy').textContent = otherAccount ? 'This device was previously linked to a different account.' : hasCloud ? 'This device has saved data and hasn’t been linked to this account.' : 'Save this device’s data to the account below.';
  $('#cloudAccountEmail').textContent = supabaseUser?.email || 'Current account';
  const actions = $('#cloudAccountActions');
  actions.replaceChildren();
  const button = (text, primary, action) => {
    const item = document.createElement('button');
    item.type = 'button'; item.className = `btn ${primary ? 'btn-primary' : 'btn-secondary'}`;
    item.textContent = text;
    item.onclick = async () => {
      if (cloudSyncBusy || isAppLocked() || cloudAccountChoice !== context) return;
      setCloudSyncBusy(true);
      try { await assertCloudSyncLocal(context); await action(); }
      catch (error) { showNotification(`Sync stopped: ${error.message}`, 'error', 10000); }
      finally { setCloudSyncBusy(false); }
    };
    actions.appendChild(item);
  };
  if (hasCloud) {
    button('Keep Account Copy', false, () => confirmCloudAccountReplacement(context, 'cloud'));
    button('Keep Device Copy', false, () => confirmCloudAccountReplacement(context, 'local'));
  } else button('Create Backup', true, async () => {
    approveCloudAccountChoice(context);
    await uploadCloudSync(context);
    closeCloudAccountFlow(context);
  });
  const compare = $('#cloudAccountCompare');
  compare.hidden = !hasCloud;
  compare.onclick = () => {
    if (cloudSyncBusy || isAppLocked() || cloudAccountChoice !== context) return;
    cloudSyncReview = context; renderCloudSyncReview(); openModalHelper('cloudSyncModal');
  };
  $('#cloudAccountSignOut').onclick = async () => {
    if (cloudSyncBusy || isAppLocked() || cloudAccountChoice !== context) return;
    cloudAccountChoice = null; cloudSyncReview = null;
    closeModal('cloudAccountModal');
    await signOut();
  };
}
function closeCloudAccountFlow(context) {
  if (cloudAccountChoice !== context) return;
  cloudAccountChoice = null; cloudSyncReview = null;
  const stack = history.state?.openModals || [];
  const index = stack.indexOf('cloudAccountModal');
  for (const id of ['cloudAccountModal','cloudSyncModal','confirmationModal']) $(`#${id}`).style.display = 'none';
  updateBodyScrollState();
  // Unwind the whole choice branch once, rather than reopening its selection screens.
  if (index >= 0) history.go(-(stack.length - index));
  restoreModalFocus('cloudAccountModal');
}
function confirmCloudAccountReplacement(context, which) {
  if (cloudAccountChoice !== context || isAppLocked()) return;
  const restoring = which === 'cloud';
  showConfirmationModal(restoring ? 'Replace This Device’s Data?' : 'Replace the Cloud Data?',
    `${restoring ? 'This device will use the copy from' : 'This device’s copy will replace the data in'} <strong>${escapeHTML(supabaseUser?.email || 'your account')}</strong>. ${restoring ? 'Changes only on this device will be lost.' : 'Changes only in that account will be lost.'}<br><button id="cloudAccountDownload" type="button" class="btn btn-secondary cloud-account-backup">${restoring ? 'Download Device Copy First' : 'Download Cloud Copy First'}</button>`,
    restoring ? 'Replace Device Data' : 'Replace Cloud Data Only', 'Cancel', async () => {
      if (cloudSyncBusy || cloudAccountChoice !== context || isAppLocked()) return true;
      setCloudSyncBusy(true);
      try {
        await assertCloudSyncLocal(context);
        approveCloudAccountChoice(context);
        if (restoring) await downloadCloudSync(context); else await uploadCloudSync(context);
        closeCloudAccountFlow(context);
      } catch (error) { showNotification(`Sync stopped: ${error.message}`, 'error', 10000); }
      finally { setCloudSyncBusy(false); }
      return true;
    }, undefined, 'btn-primary');
  $('#cloudAccountDownload').onclick = async () => {
    if (cloudSyncBusy || cloudAccountChoice !== context || isAppLocked()) return;
    setCloudSyncBusy(true);
    try {
      await assertCloudSyncLocal(context);
      const latest = await readCloudSyncRow(context.userId);
      if ((latest?.updated_at ?? null) !== context.updatedAt) throw new Error('The cloud copy changed. Start Sync again.');
      await assertCloudSyncLocal(context);
      downloadKaasiSnapshot(restoring ? context.local : context.cloud, 'kaasi-before-account-change');
    } catch (error) { showNotification(error.message, 'error', 10000); }
    finally { setCloudSyncBusy(false); }
  };
}

function cloudSyncDownloadSafe(context) {
  const active = document.activeElement;
  const entryFocus = context.preserveEntries && isDashboardEntryField(active);
  return document.visibilityState !== 'hidden' && !storageOperationPending &&
    !document.getElementById('quickTourSandbox')?.open && !document.getElementById('quickTour')?.open &&
    (typeof hasPendingInlineNote !== 'function' || !hasPendingInlineNote()) &&
    context.activity === cloudSyncActivity &&
    (context.preserveEntries || !['amount','description','ccAmount','ccDescription'].some(id => document.getElementById(id)?.value?.trim())) &&
    (entryFocus || !active?.matches?.('input,select,textarea,[contenteditable="true"]')) &&
    ![...document.querySelectorAll('.modal')].some(modal =>
      !(context.preserveEntries && modal.id === 'batchEntryModal') && getComputedStyle(modal).display !== 'none');
}

// Snapshot only dashboard controls, never balances or saved records. Restore against
// the freshly populated options, including when the storage replacement rolls back.
function captureCloudEntryDrafts() {
  const type = $('#transactionType').value;
  const fields = [];
  if (type !== 'note' && ($('#amount').value || $('#description').value || $('#category').value ||
      $('#account').selectedIndex > 0 || type === 'transfer' || type === 'income')) {
    fields.push('transactionType', 'amount', 'description', 'date');
    if (type === 'transfer') fields.push('transferFrom', 'transferTo', 'transferFee');
    else fields.push('account');
    if (type !== 'income') fields.push('category');
  }
  if ($('#ccAmount').value || $('#ccDescription').value || $('#ccPurchaseCategory').value) {
    fields.push('ccAmount', 'ccDescription', 'ccDate', 'ccPurchaseCategory');
  }
  const values = fields.map(id => [id, document.getElementById(id).value]);
  return () => {
    const missing = new Set();
    for (const [id, value] of values) {
      const field = document.getElementById(id);
      if (field.selectedOptions?.[0]?.dataset.needsChoice && !value) continue;
      if (field.value !== value) field.value = value;
      if (!value || field.value === value || field.tagName !== 'SELECT') continue;
      const label = ['category','ccPurchaseCategory'].includes(id) ? 'category' : 'account';
      missing.add(label);
      if (id === 'category') field.value = '';
      else requireEntryChoice(field, label);
    }
    if (type === 'transfer' && missing.has('account')) updateTransferAccountOptions();
    if (missing.size) showNotification('Your draft is still here. Choose a new ' + [...missing].join(' and ') + ' before saving.', 'warning', 8000);
    if (fields.includes('ccAmount') && state.settings.showCcDashboardSection === false) {
      $('#creditCardDashboardSection').style.display = '';
    }
  };
}

function cloudSyncStatusText() {
  if (!supabaseUser) return '';
  if (cloudSyncIndicatorBusy()) return 'Syncing…';
  if (automaticSyncPaused()) return 'Sync Paused';
  if (!navigator.onLine) return 'Offline';
  const status = window.currentCloudSyncStatus;
  if (status === 'review' || status === 'conflict') return 'Review Changes';
  if (cloudSyncFeedback) return 'Sync Pending';
  if (status === 'local_newer') return 'Waiting to Sync';
  if (status === 'cloud_newer') return 'Update Pending';
  return status === 'synced' ? 'Up to Date' : 'Checking…';
}

function cloudSyncIndicatorBusy() {
  return cloudSyncBusy && navigator.onLine && (!returnSyncCheck || returnSyncSpinner);
}

function cloudSyncBaselineKey(userId) { return `kaasi_cloud_sync_baseline_${userId}`; }
function cloudSyncBaseline(userId) {
  try {
    const value = JSON.parse(appPreferences.getItem(cloudSyncBaselineKey(userId)));
    return value?.userId === userId && /^[a-f0-9]{64}$/.test(value.hash) && typeof value.updatedAt === "string" ? value : null;
  } catch (_) { return null; }
}
async function portableCloudBaseline(userId, snapshot) {
  const baseline = cloudSyncBaseline(userId);
  if (baseline && !baseline.portable && baseline.hash === await KaasiStorage.digest(snapshot)) {
    const migrated = { ...baseline, portable: true, hash: await KaasiStorage.digest(portableKaasiData(snapshot)) };
    if (JSON.stringify(cloudSyncBaseline(userId)) !== JSON.stringify(baseline)) return cloudSyncBaseline(userId);
    appPreferences.setItem(cloudSyncBaselineKey(userId), JSON.stringify(migrated));
    return migrated;
  }
  return baseline;
}
function cloudSyncDirection(localHash, baseline, remote) {
  if (!remote.exists) return "local_newer";
  if (!baseline) return "review";
  const localChanged = localHash !== baseline.hash;
  const remoteChanged = remote.updatedAt !== baseline.updatedAt;
  return localChanged && remoteChanged ? "conflict" : remoteChanged ? "cloud_newer" : localChanged ? "local_newer" : "synced";
}
function cloudSyncAssertUser(userId) {
  if (isAppLocked()) throw new Error("Unlock Kaasi before syncing.");
  if (!supabaseUser || supabaseUser.id !== userId) throw new Error("Your signed-in account changed. Start Sync again.");
  if (!navigator.onLine) throw new Error("You are offline. Your saved data is unchanged; reconnect to sync.");
}
function formatCloudBackupTime(updatedAt, now = new Date()) {
  const date = new Date(updatedAt);
  if (!Number.isFinite(date.getTime())) return "Unavailable";
  const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
  const day = date.toDateString() === now.toDateString() ? "Today"
    : date.toDateString() === yesterday.toDateString() ? "Yesterday"
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
  return `${day} at ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}`;
}
async function updateLocalCloudSyncStatus() {
  const userId = supabaseUser?.id;
  const json = lastPersistedStateJson;
  const sequence = ++cloudSyncCheckSequence;
  if (!userId || !json) return;
  try {
    const hash = await KaasiStorage.digest(portableKaasiData(JSON.parse(json)));
    const baseline = await portableCloudBaseline(userId, JSON.parse(json));
    if (sequence !== cloudSyncCheckSequence || userId !== supabaseUser?.id || json !== lastPersistedStateJson) return;
    window.currentCloudSyncStatus = appPreferences.getItem('kaasi_cloud_data_owner') !== userId ? 'review' : cloudSyncRemote?.userId === userId
      ? cloudSyncDirection(hash, baseline, cloudSyncRemote) : "unknown";
    updateHeaderShortcutButtons();
  } catch (_) { window.currentCloudSyncStatus = "unknown"; updateHeaderShortcutButtons(); }
}
async function readCloudSyncRow(userId, full = false) {
  cloudSyncAssertUser(userId);
  const { data, error } = await cloudSyncRequest(supabaseClient.from("user_data")
    .select(full ? "data, updated_at" : "updated_at").eq("user_id", userId));
  cloudSyncAssertUser(userId);
  if (error) throw new Error(error.message || "The cloud could not be checked.");
  if (data && (typeof data.updated_at !== "string" || !Number.isFinite(Date.parse(data.updated_at)))) {
    throw new Error("The cloud backup has an invalid timestamp. No data was replaced.");
  }
  return data;
}
async function cloudSyncRequest(query) {
  let timer;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  if (controller && typeof query.abortSignal === 'function') query = query.abortSignal(controller.signal);
  try {
    return await Promise.race([query.maybeSingle(), new Promise((_, reject) => {
      timer = setTimeout(() => { reject(new Error('The cloud request timed out. Your local data is saved; Sync will retry.')); controller?.abort(); }, 20000);
    })]);
  } finally { clearTimeout(timer); }
}
async function refreshCloudSyncStatus() {
  const userId = supabaseUser?.id;
  if (!userId || !supabaseClient || isAppLocked() || cloudSyncBusy) return;
  const sequence = ++cloudSyncRemoteSequence;
  const timeEl = $("#lastCloudBackupTime");
  try {
    const row = await readCloudSyncRow(userId);
    if (sequence !== cloudSyncRemoteSequence || cloudSyncBusy) return;
    cloudSyncRemote = { userId, exists: !!row, updatedAt: row?.updated_at ?? null };
    lastCloudSyncTimeString = row ? formatCloudBackupTime(row.updated_at) : "";
    if (timeEl) timeEl.textContent = row ? `Last backed up: ${lastCloudSyncTimeString}` : "No cloud copy yet. Select Sync to upload.";
    await updateLocalCloudSyncStatus();
  } catch (_) {
    if (userId !== supabaseUser?.id || sequence !== cloudSyncRemoteSequence || cloudSyncBusy) return;
    cloudSyncRemote = null; window.currentCloudSyncStatus = "unknown";
    if (timeEl) timeEl.textContent = navigator.onLine ? "Cloud status unavailable. Select Sync to retry." : "Offline — cloud status has not been checked.";
    updateHeaderShortcutButtons();
  }
}
async function recordCloudSync(userId, snapshot, updatedAt, uploaded) {
  cloudSyncAssertUser(userId);
  const hash = await KaasiStorage.digest(portableKaasiData(snapshot));
  cloudSyncAssertUser(userId);
  appPreferences.setItem(cloudSyncBaselineKey(userId), JSON.stringify({ userId, hash, updatedAt, portable: true }));
  appPreferences.setItem('kaasi_cloud_data_owner', userId);
  // Keep legacy backup-reminder metadata usable, but never trust its unscoped hash as a sync baseline.
  appPreferences.setItem("lastSyncedCloudUpdatedAt", updatedAt);
  appPreferences.setItem("kaasi_synced_state_hash", generateDataHash(JSON.stringify(snapshot)));
  appPreferences.setItem("lastLocalCloudSync", Date.now().toString());
  if (uploaded) appPreferences.setItem("lastSuccessfulCloudBackupDate", getCurrentDateString());
  if (uploaded && typeof Milestones !== 'undefined' && !state.achievements?.cloud_backup) Milestones.track('cloud_backup');
  await appPreferences.flush();
  cloudSyncRemote = { userId, exists: true, updatedAt };
  lastVerifiedCloudCheck = { userId, at: Date.now() };
  lastCloudSyncTimeString = formatCloudBackupTime(updatedAt);
  $("#lastCloudBackupTime").textContent = `Last backed up: ${lastCloudSyncTimeString}`;
  await updateLocalCloudSyncStatus();
}
async function assertCloudSyncLocal(context) {
  cloudSyncAssertUser(context.userId);
  if (context.accountEpoch !== undefined && context.accountEpoch !== cloudSyncAccountEpoch) throw new Error('Your signed-in account changed. Start Sync again.');
  if (storageOperationPending || KaasiStorage.stale || KaasiStorage.revision !== context.revision) {
    throw new Error("Local data changed. Start Sync again to compare the latest copies.");
  }
  if (context.saved && KaasiStorage.mode === 'indexeddb' && KaasiStorage.assertSnapshotCurrent) {
    // Recheck durable revision/generation/hash, rather than rebuild the same verified records.
    await KaasiStorage.assertSnapshotCurrent(context.saved, context.revision);
  } else {
    const saved = await KaasiStorage.snapshot();
    if (await KaasiStorage.digest(portableKaasiData(saved)) !== context.hash || KaasiStorage.revision !== context.revision) {
      throw new Error("Local data changed in another window. Reload before syncing.");
    }
  }
  cloudSyncAssertUser(context.userId);
}
async function uploadCloudSync(context) {
  await assertCloudSyncLocal(context);
  assertCloudSyncOwnership(context);
  const updatedAt = new Date(Math.max(Date.now(), context.updatedAt ? Date.parse(context.updatedAt) + 1 : 0)).toISOString();
  const payload = { data: context.local, updated_at: updatedAt };
  const table = supabaseClient.from("user_data");
  const query = context.updatedAt === null
    ? table.insert({ ...payload, user_id: context.userId })
    : table.update(payload).eq("user_id", context.userId).eq("updated_at", context.updatedAt);
  const { data, error } = await cloudSyncRequest(query.select("updated_at"));
  assertCloudSyncOwnership(context);
  if (error || !data) throw new Error(error?.code === "23505" || !error
    ? "The cloud copy changed. Nothing was overwritten; start Sync again."
    : error.message || "Upload failed. Your local copy is unchanged.");
  if (typeof data.updated_at !== "string" || !Number.isFinite(Date.parse(data.updated_at))) throw new Error("The cloud response could not be verified. Check Sync again before replacing either copy.");
  await recordCloudSync(context.userId, context.local, data.updated_at, true);
  await finishSyncResume(context);
  if (!context.automatic) showNotification(context.resume ? 'Automatic sync resumed.' : window.currentCloudSyncStatus === "local_newer"
    ? "Cloud copy updated. Changes made during upload still need syncing." : "Sync complete. This device's copy was uploaded.", "success");
}
async function downloadCloudSync(context) {
  if (KaasiStorage.mode !== "indexeddb") throw new Error("Complete the local storage upgrade before applying a cloud copy. Your saved data has not been replaced.");
  if (context.automatic && !cloudSyncDownloadSafe(context)) return;
  let releaseRestoreLock = context.quietReturn ? () => {} : beginCloudRestoreLock();
  try {
  await assertCloudSyncLocal(context);
  assertCloudSyncOwnership(context);
  const latest = await readCloudSyncRow(context.userId);
  if (!latest || latest.updated_at !== context.updatedAt) throw new Error("The cloud copy changed. Start Sync again before restoring.");
  await assertCloudSyncLocal(context);
  assertCloudSyncOwnership(context);
  if (context.automatic && !cloudSyncDownloadSafe(context)) return;
  if (context.preserveEntries && $('#transactionType').value === 'transfer' &&
      context.cloud.accounts.filter(account => !account.hidden).length < 2) {
    showNotification('The cloud copy has fewer than two available accounts. Sync will wait until you leave Transfer.', 'warning', 8000);
    return;
  }
  if (context.quietReturn) releaseRestoreLock = beginCloudRestoreLock({returning:true, applying:true});
  const restoreEntries = context.preserveEntries ? captureCloudEntryDrafts() : null;
  try { await applyImportedData(context.cloud, context.revision, {source:'cloud'}); }
  finally { restoreEntries?.(); }
  assertCloudSyncOwnership(context);
  // applyImportedData normalizes legacy optional defaults; baseline matches what was actually saved.
  await recordCloudSync(context.userId, KaasiStorage.current, context.updatedAt, false);
  await finishSyncResume(context);
  if (state.settings.initialSetupDone && $("#initialSetupModal")?.style.display === "block") closeModal("initialSetupModal");
  if (!context.automatic) showNotification(context.resume ? 'Automatic sync resumed.' : "Sync complete. The cloud copy was applied.", "success");
  return true;
  } finally { releaseRestoreLock(); }
}
function setCloudSyncBusy(busy) {
  cloudSyncBusy = busy;
  if (!busy) finishStartupSync();
  window.cloudBackupInProgress = busy;
  const button = $("#syncCloudBtn");
  const visibleBusy = cloudSyncIndicatorBusy();
  button?.setAttribute("aria-busy", String(visibleBusy));
  if (button) { button.disabled = busy; button.innerHTML = visibleBusy ? '<i class="fas fa-spinner fa-spin mr-2"></i>Syncing…' : '<i class="fas fa-sync-alt mr-2"></i>Sync'; }
  updateHeaderShortcutButtons();
}
async function syncCloudData(options = {}) {
  const automatic = options.automatic === true;
  const resume = options.resume === true;
  if (!automatic && !resume && !options.reviewOnly && automaticSyncPaused()) { openCloudSyncSettings(); return; }
  if (automatic && automaticSyncPaused()) return;
  if (isAppLocked() || storageOperationPending || cloudSyncBusy) return;
  if (automatic && !automaticCloudSyncEnabled()) return;
  if (automatic && settingsCloudSyncDeferred()) return;
  if (!supabaseUser || !supabaseClient) { showNotification("Sign in to sync with the cloud.", "info"); return; }
  cloudSyncFeedback = '';
  setCloudSyncBusy(true);
  ++cloudSyncRemoteSequence;
  let releaseRestoreLock = () => {};
  try {
    if (cloudSyncReview && !automatic) { closeModal("cloudSyncModal"); cloudSyncReview = null; }
    const userId = supabaseUser.id, accountEpoch = cloudSyncAccountEpoch;
    const activity = cloudSyncActivity;
    cloudSyncAssertUser(userId);
    const revision = KaasiStorage.revision;
    const [saved, remote] = await Promise.all([KaasiStorage.snapshot(), readCloudSyncRow(userId)]);
    const baseline = await portableCloudBaseline(userId, saved);
    const local = portableKaasiData(saved);
    const hash = await KaasiStorage.digest(local);
    if(options.reviewOnly && !remote)throw new Error('There is no cloud copy to compare. Use Upload to Cloud if you want to create one.');
    const context = { userId, revision, saved, local, hash, automatic, resume, activity, updatedAt: remote?.updated_at ?? null, accountEpoch, quietReturn:options.quietReturn };
    await assertCloudSyncLocal(context);
    cloudSyncRemote = { userId, exists: !!remote, updatedAt: context.updatedAt };
    if (appPreferences.getItem('kaasi_cloud_data_owner') !== userId) {
      window.currentCloudSyncStatus = 'review';
      const key = `${userId}:account-choice`;
      if (automatic && (automaticCloudReviewsSeen.has(key) || !cloudSyncDownloadSafe(context))) return;
      await prepareCloudAccountChoice(context, remote);
      automaticCloudReviewsSeen.add(key);
      return;
    }
    let direction = cloudSyncDirection(hash, baseline, cloudSyncRemote);
    if ((resume || options.reviewOnly) && remote) direction='review';
    if (resume && !remote) {
      cloudSyncReview=context;
      // Confirmation is opened after releasing the busy state below.
      return;
    }
    window.currentCloudSyncStatus = direction;
    // The batch commit will schedule the upload. Never publish an intermediate copy.
    if (options.batchSave && (direction === 'synced' || direction === 'local_newer')) return true;
    if (direction === "synced") {
      lastVerifiedCloudCheck = { userId, at: Date.now() };
      if (!automatic) showNotification("Already synced.", "success");
      return true;
    }
    if (direction === "local_newer") { await uploadCloudSync(context); return true; }
    // Prompt once per cloud revision, after the active form/dialog is finished.
    const reviewKey = `${userId}:${context.updatedAt}`;
    context.preserveEntries = automatic && options.returning && direction === 'cloud_newer';
    if (automatic && (direction === 'review' || direction === 'conflict') && automaticCloudReviewsSeen.has(reviewKey)) return;
    if (automatic && !cloudSyncDownloadSafe(context)) return;
    if (direction === 'cloud_newer' && !context.quietReturn) releaseRestoreLock = beginCloudRestoreLock();
    const full = await readCloudSyncRow(userId, true);
    if (!full || full.updated_at !== context.updatedAt) throw new Error("The cloud copy changed. Start Sync again.");
    context.cloud = portableKaasiData(prepareImportedData(full.data));
    await assertCloudSyncLocal(context);
    if (KaasiStorage.canonical(local) === KaasiStorage.canonical(context.cloud)) {
      await recordCloudSync(userId, local, context.updatedAt, false);
      await finishSyncResume(context);
      if (!automatic) showNotification(resume ? 'Automatic sync resumed.' : "Already synced. Both copies contain the same data.", "success");
      return true;
    } else if (['cloud_newer', 'conflict'].includes(direction) && cloudSyncEquivalentForReview(local, context.cloud) && !resume && !options.reviewOnly) {
      // The cloud is the chosen copy for differences limited to order and milestone dates.
      return await downloadCloudSync(context);
    } else if (direction === "cloud_newer") {
      return await downloadCloudSync(context);
    } else {
      window.currentCloudSyncStatus = direction;
      cloudSyncReview = context;
      if (automatic) {
        if (!cloudSyncDownloadSafe(context)) { cloudSyncReview = null; return; }
        automaticCloudReviewsSeen.add(reviewKey);
        context.automatic = false; // Choosing a copy is an explicit manual action.
      }
      renderCloudSyncReview();
      openModalHelper("cloudSyncModal");
    }
  } catch (error) {
    cloudSyncRemote = null; window.currentCloudSyncStatus = "unknown";
    cloudSyncFeedback = 'Sync Pending · Retry';
    if (!automatic) showNotification(`Sync stopped: ${error.message}`, "error", 10000);
    if (automatic) automaticCloudSyncFailures = Math.min(automaticCloudSyncFailures + 1, 4);
  } finally {
    releaseRestoreLock();
    setCloudSyncBusy(false);
    if(resume && cloudSyncReview?.resume && cloudSyncReview.updatedAt===null)chooseCloudSyncCopy('local');
    if (automatic && !cloudSyncFeedback) automaticCloudSyncFailures = 0;
    if (window.currentCloudSyncStatus === 'local_newer') scheduleAutomaticCloudSync();
  }
}

// This comparison does not alter backups or suppress any other field differences.
function cloudSyncEquivalentForReview(left, right) {
  const normalize = data => {
    const copy = portableKaasiData(data);
    for (const award of Object.values(copy.achievements || {})) {
      if (award && typeof award === 'object') { delete award.earnedAt; delete award.achievedDate; }
    }
    const arrays = ['accounts','transactions','debts','receivables','installments','budgets','subscriptions','subscriptionOccurrences'];
    const reorder = rows => {
      if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== 'string') || new Set(rows.map(row => row.id)).size !== rows.length) return rows;
      return rows.slice().sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    };
    for (const key of arrays) if (Array.isArray(copy[key])) copy[key] = reorder(copy[key]);
    for (const key of ['categories','hiddenCategories']) if (Array.isArray(copy[key]) && copy[key].every(value => typeof value === 'string')) copy[key] = copy[key].slice().sort();
    if (copy.creditCard && Array.isArray(copy.creditCard.transactions)) copy.creditCard.transactions = reorder(copy.creditCard.transactions);
    return copy;
  };
  return KaasiStorage.canonical(normalize(left)) === KaasiStorage.canonical(normalize(right));
}

/** Compare by record ID. Missing records are not classified as deletions. */
function cloudSyncDifferences(local, cloud) {
  local = portableKaasiData(local);
  cloud = portableKaasiData(cloud);
  const changes = [];
  const equal = (a, b) => KaasiStorage.canonical(a) === KaasiStorage.canonical(b);
  const sensitive = key => /pin|password|answer|secret|token|recovery/i.test(key);
  const safe = (value, key = "") => {
    if (sensitive(key)) return "[Hidden security value]";
    if (Array.isArray(value)) return value.map(item => safe(item));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, safe(entry, name)]));
    return value;
  };
  const compare = (area, label, a, b) => {
    if (equal(a, b)) return;
    let fields = a && b && typeof a === "object" && typeof b === "object"
      ? [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => !equal(a[key], b[key]))
        .map(key => ({ name: sensitive(key) ? "Security setting" : key, local: safe(a[key], key), cloud: safe(b[key], key) })) : [];
    if (a === undefined || b === undefined) {
      const record = a || b;
      if (record && typeof record === "object" && !Array.isArray(record)) fields = Object.keys(record).filter(key => !["id", "timestamp"].includes(key))
        .map(key => ({ name: sensitive(key) ? "Security setting" : key, local: a && safe(a[key], key), cloud: b && safe(b[key], key) }));
    }
    changes.push({ area, label, kind: a === undefined ? "Only in cloud" : b === undefined ? "Only on this device" : "Different values",
      fields: fields.length ? fields : [{ name: "Value", local: safe(a), cloud: safe(b) }] });
  };
  const collections = [["Accounts", "accounts"], ["Transactions", "transactions"], ["Credit card", "ccTransactions"],
    ["Debts", "debts"], ["Receivables", "receivables"], ["Installments", "installments"], ["Budgets", "budgets"],
    ["Subscriptions", "subscriptions"], ["Renewals", "subscriptionOccurrences"], ["Daily Notes", "dailyNotes"],
    ["Budget history", "budgetHistory"], ["Budget categories", "budgetCategoryRefs"]];
  for (const [area, key] of collections) {
    const a = key === "ccTransactions" ? local.creditCard.transactions : (local[key] || []);
    const b = key === "ccTransactions" ? cloud.creditCard.transactions : (cloud[key] || []);
    const left = new Map(a.map(row => [row.id, row])), right = new Map(b.map(row => [row.id, row]));
    for (const id of new Set([...left.keys(), ...right.keys()])) {
      const row = left.get(id) || right.get(id);
      const subscriptionName=key==='subscriptionOccurrences' ? [...(local.subscriptions||[]),...(cloud.subscriptions||[])].find(sub=>sub.id===row.subscriptionId)?.name : '';
      const title = ['debts','receivables'].includes(key) ? [row.who, row.why].filter(Boolean).join(' · ') : (row.description || row.name || subscriptionName);
      const label = key === "dailyNotes" ? `${id} Daily Note`
        : key === "budgetHistory" ? id
        : `${row.date || row.dateGiven || row.dueDate || row.nextDueDate || ""} ${title || 'Unnamed entry'}`.trim();
      compare(area, label, left.get(id), right.get(id));
    }
  }
  compare("Credit card", "Card settings", { ...local.creditCard, transactions: undefined }, { ...cloud.creditCard, transactions: undefined });
  const achievementNames = typeof Milestones !== 'undefined' ? new Map(Milestones.definitions.map(item => [item.id, item.name])) : new Map();
  const localAchievements = local.achievements || {}, cloudAchievements = cloud.achievements || {};
  for (const id of new Set([...Object.keys(localAchievements), ...Object.keys(cloudAchievements)])) {
    if (Boolean(localAchievements[id]) !== Boolean(cloudAchievements[id])) {
      const name = achievementNames.get(id) || 'Other milestone';
      changes.push({ area: 'Milestones', label: name, kind: localAchievements[id] ? 'Only on this device' : 'Only in cloud', fields: [] });
    } else if (localAchievements[id] && cloudAchievements[id]) {
      const other = value => Object.fromEntries(Object.entries(value).filter(([key]) => !['earnedAt', 'achievedDate'].includes(key)));
      if (!equal(other(localAchievements[id]), other(cloudAchievements[id]))) compare('Milestones', achievementNames.get(id) || 'Other milestone', other(localAchievements[id]), other(cloudAchievements[id]));
    }
  }
  for (const categoryKey of ['categories', 'hiddenCategories']) {
    const left = new Set(local[categoryKey] || []), right = new Set(cloud[categoryKey] || []);
    for (const name of new Set([...left, ...right])) if (left.has(name) !== right.has(name)) {
      changes.push({area:categoryKey === 'categories' ? 'Categories' : 'Hidden categories', label:name, kind:left.has(name) ? 'Only on this device' : 'Only in cloud', fields:[]});
    }
  }
  const leftSettings = local.settings || {}, rightSettings = cloud.settings || {};
  for (const key of new Set([...Object.keys(leftSettings), ...Object.keys(rightSettings)])) {
    if (key === 'hiddenCategoryRules') {
      const a = leftSettings[key] || {}, b = rightSettings[key] || {};
      for (const rule of new Set([...Object.keys(a), ...Object.keys(b)])) compare('Settings & categories', rule, a[rule], b[rule]);
    } else compare('Settings & categories', key, leftSettings[key], rightSettings[key]);
  }
  const omitted = new Set([...collections.map(([, key]) => key), "creditCard", "achievements", "categories", "hiddenCategories", "settings"]);
  for (const key of new Set([...Object.keys(local), ...Object.keys(cloud)])) {
    if (!omitted.has(key)) {
      if (sensitive(key)) {
        if (!equal(local[key], cloud[key])) changes.push({area:'Settings & categories',label:'Security setting',kind:'Different values',fields:[{name:'Security setting',local:'Changed',cloud:'Changed'}]});
      } else compare("Settings & categories", key, local[key], cloud[key]);
    }
  }
  return changes;
}
function renderCloudSyncReview(page = 0) {
  const context = cloudSyncReview;
  if (!context) return;
  const changes = cloudSyncDifferences(context.local, context.cloud);
  if (!changes.length && !cloudSyncEquivalentForReview(context.local, context.cloud)) changes.push({area:'Settings & categories',label:'Other saved information',kind:'Different values',fields:[{name:'Value',local:'Saved information differs',cloud:'Saved information differs'}]});
  const pageSize = 25, pages = Math.max(1, Math.ceil(changes.length / pageSize));
  $("#cloudSyncTitle").textContent = changes.length === 0 ? 'These copies match'
    : changes.every(change => change.area === 'Settings & categories' &&
      (Object.hasOwn(context.local.settings || {}, change.label) || Object.hasOwn(context.cloud.settings || {}, change.label)))
      ? 'Your settings differ' : 'Your copies are different';
  $("#cloudSyncSummary").hidden = changes.length <= 2;
  const host = $("#cloudSyncDifferences"); host.replaceChildren();
  $("#cloudSyncDeviceCount").textContent = String(changes.filter(c => c.kind === "Only on this device").length);
  $("#cloudSyncCloudCount").textContent = String(changes.filter(c => c.kind === "Only in cloud").length);
  $("#cloudSyncChangedCount").textContent = String(changes.filter(c => c.kind === "Different values").length);
  $("#cloudSyncSummary").setAttribute("aria-label", `${changes.length} differences`);
  const labels = { amount: "Amount", balance: "Balance", paidAmount: "Amount paid", paidOff: "Fully paid", originalAmount: "Original amount", remainingAmount: "Remaining amount", originalFullAmount: "Original total", monthlyAmount: "Monthly amount", limit: "Limit", type: "Type", date: "Date", description: "Description", account: "Account", category: "Category", name: "Name", ccPurchaseId: "Linked card purchase", timestamp: "Recorded time", hidden: "Hidden", totalMonths: "Total months", monthsLeft: "Months remaining", startDate: "Start date", dueDate: "Due date", dateGiven: "Date lent" };
  Object.assign(labels,{nextDueDate:'Next renewal',frequency:'Frequency',method:'Payment method',status:'Status',anchorDay:'Renewal day',serviceId:'Service',icon:'Icon',subscriptionId:'Subscription',subscriptionOccurrenceId:'Renewal',transactionId:'Recorded entry',kind:'Payment method',snoozedUntil:'Remind after',handledAt:'Recorded time'});
  Object.assign(labels, {who:'Person',why:'Description'});
  labels.achievementDate = 'Achieved';
  const settingNames = {settings:'App settings',categories:'Categories',hiddenCategories:'Hidden categories',showCcDashboardSection:'Credit card on dashboard',showMathToolbar:'Calculator',defaultTransferFee:'Default transfer fee',defaultTransferFeeCategory:'Transfer fee category',backupReminderFrequency:'Backup reminders',hiddenCategoryRules:'Hidden category rules',budgetSortOrder:'Budget order',initialSetupDone:'Setup',theme:'Theme',accent:'Accent colour',excludeFromDashboardCharts:'Hide from dashboard charts',excludeFromReports:'Exclude from PDF reports',excludeFromMonthlyTotals:'Hide from monthly totals',excludeFromPieChart:'Hide from monthly chart',excludeFromQuickStats:'Hide from quick stats',excludeFromYearlyTotals:'Hide from yearly totals',dimInTransactionLists:'Dim in transaction lists'};
  Object.assign(labels, settingNames);
  Object.assign(labels,{sourceAccount:'Account',categories:'Categories'});
  const money = new Set(["amount", "balance", "paidAmount", "originalAmount", "remainingAmount", "originalFullAmount", "monthlyAmount", "limit", "defaultTransferFee"]);
  const display = (value, key, side) => {
    if (value === undefined) return "Absent";
    if (money.has(key) && typeof value === 'number') return formatCurrency(value).replace(/^LKR\s*/, '');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (key === 'Value' && Array.isArray(value)) return 'Order differs';
    if (['account','sourceAccount'].includes(key) && typeof value === 'string') return (context[side]?.accounts || []).find(account => account.id === value)?.name || 'Account unavailable';
    if (/id$/i.test(key) || ['timestamp', 'handledAt', 'snoozedUntil', 'anchorDay', 'icon'].includes(key)) return 'Saved information differs';
    if (typeof value === 'string') return (labels[key] || key === 'Value') ? value : 'Saved information differs';
    if (Array.isArray(value) && value.every(item => typeof item === 'string')) return value.join(', ');
    return 'Different saved information';
  };
  const appendText = (parent, value, className, expand, label, limit = 64) => {
    const text = document.createElement("span"); text.className = className; text.textContent = value;
    parent.appendChild(text);
    if (value.length <= limit && !value.includes("\n")) return;
    text.classList.add("sync-text-preview");
    expand(parent, label, value);
  };
  let rowIndex = 0;
  for (const change of changes.slice(page * pageSize, (page + 1) * pageSize)) {
    const row = document.createElement("tr");
    const detailRow = document.createElement("tr"); detailRow.className = "sync-expanded-row"; detailRow.hidden = true;
    detailRow.id = `cloudSyncText-${page}-${rowIndex++}`;
    const detailCell = document.createElement("td"); detailCell.setAttribute("colspan", "3");
    const panel = document.createElement("div"); panel.className = "sync-expanded-content";
    detailCell.appendChild(panel); detailRow.appendChild(detailCell);
    const sections = new Map(), toggles = [];
    const addSection = (label, value) => {
      // Identical title/field text shares one full-width section, preserving its full value.
      const existing = sections.get(value.trim());
      if (existing) {
        existing.heading.textContent = existing.heading.textContent === "Entry" ? label : `${existing.heading.textContent} / ${label}`;
        existing.full.textContent = value;
      }
      else {
        const section = document.createElement("div"), heading = document.createElement("strong"), full = document.createElement("span");
        heading.textContent = label; full.textContent = value;
        section.appendChild(heading); section.appendChild(full); panel.appendChild(section); sections.set(value.trim(), { heading, full });
      }
    };
    const addToggle = parent => {
      const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "sync-text-toggle";
      toggle.textContent = "Show More"; toggle.setAttribute("aria-expanded", "false"); toggle.setAttribute("aria-controls", detailRow.id);
      toggle.onclick = () => {
        detailRow.hidden = !detailRow.hidden;
        for (const button of toggles) { button.textContent = detailRow.hidden ? "Show More" : "Show Less"; button.setAttribute("aria-expanded", String(!detailRow.hidden)); }
      };
      toggles.push(toggle); parent.appendChild(toggle);
    };
    const expand = (parent, label, value) => { addSection(label, value); addToggle(parent); };
    const entry = document.createElement("th"); entry.setAttribute("scope", "row");
    const dateLabel = change.label.match(/^(\d{4}-\d{2}-\d{2})\s+(.+)$/);
    let dateText = "";
    if (dateLabel) {
      const date = new Date(`${dateLabel[1]}T00:00:00`);
      const options = { day: "numeric", month: "short" };
      if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
      dateText = date.toLocaleDateString(undefined, options);
    }
    const entryName = change.area === 'Settings & categories' ? (settingNames[change.label] || 'Other saved information') : change.label;
    appendText(entry, dateLabel ? dateLabel[2] : entryName.replace(/^./, c => c.toUpperCase()), "sync-entry-name", expand, "Entry");
    const area = { Transactions: "Transaction", Accounts: "Account", Debts: "Debt", Receivables: "Receivable", Installments: "Installment", Budgets: "Budget", "Settings & categories": "Settings" }[change.area] || change.area;
    const fieldLabel = key => labels[key] || 'Other information';
    const descriptionChange = change.kind === "Different values" ? change.fields.find(field => field.name === "description") : null;
    const valueFields = change.fields.filter(field => field.name !== "description");
    if (descriptionChange) {
      addSection("This Device · Description", display(descriptionChange.local, "description", 'local'));
      addSection("Cloud · Description", display(descriptionChange.cloud, "description", 'cloud'));
      if (!toggles.length) addToggle(entry);
    }
    const singleField = change.kind === "Different values" && valueFields.length === 1 && valueFields[0].name !== "Value" ? valueFields[0].name : null;
    const amount = change.kind !== "Different values" && change.fields.find(field => field.name === "amount");
    const subtitle = [dateText, area !== "Transaction" ? area : "", singleField && singleField !== "amount" ? fieldLabel(singleField) : "", descriptionChange ? "Description Changed" : ""].filter(Boolean).join(" · ");
    if (subtitle) {
      const meta = document.createElement("span"); meta.className = "sync-entry-meta"; meta.textContent = subtitle; entry.appendChild(meta);
    }
    row.appendChild(entry);
    for (const side of ["local", "cloud"]) {
      const cell = document.createElement("td");
      if (change.kind !== "Different values") {
        const present = change.kind === "Only on this device" ? side === "local" : side === "cloud";
        const status = document.createElement("span"); status.className = `sync-presence ${present ? "is-present" : "is-absent"}`;
        if (amount) {
          status.className = "sync-cell-text tabular-nums";
          status.textContent = present ? display(amount[side], 'amount', side) : '—';
          if (!present) cell.setAttribute('aria-label', 'No entry');
        } else {
          status.textContent = change.area === 'Milestones' ? (present ? 'Unlocked' : 'Not unlocked') : (present ? "Present" : "Absent");
        }
        cell.appendChild(status);
      } else {
        if (!valueFields.length) { cell.textContent = "—"; cell.setAttribute("aria-label", "Description changed; expand the entry for details"); }
        for (const field of valueFields) {
          const value = document.createElement("div"); value.className = "sync-cell-value";
          if (valueFields.length > 1) {
            const name = document.createElement("span"); name.className = "sync-field-name"; name.textContent = fieldLabel(field.name); value.appendChild(name);
          }
          appendText(value, display(field[side], field.name, side), "sync-cell-text", expand, `${side === "local" ? "This Device" : "Cloud"} · ${fieldLabel(field.name)}`, 96);
          cell.appendChild(value);
        }
      }
      row.appendChild(cell);
    }
    host.appendChild(row);
    if (toggles.length) host.appendChild(detailRow);
  }
  $("#cloudSyncPage").textContent = `${page + 1} / ${pages}`;
  $("#cloudSyncPagination").hidden = pages === 1;
  $("#cloudSyncPrevious").disabled = page === 0; $("#cloudSyncNext").disabled = page + 1 >= pages;
  $("#cloudSyncPrevious").onclick = () => renderCloudSyncReview(page - 1);
  $("#cloudSyncNext").onclick = () => renderCloudSyncReview(page + 1);
  $("#cloudSyncUseLocal").onclick = () => chooseCloudSyncCopy("local");
  $("#cloudSyncUseCloud").onclick = () => chooseCloudSyncCopy("cloud");
}
function chooseCloudSyncCopy(which) {
  if (!cloudSyncReview || cloudSyncBusy || isAppLocked()) return;
  const context = cloudSyncReview;
  if (context === cloudAccountChoice) {
    confirmCloudAccountReplacement(context, which);
    return;
  }
  showConfirmationModal(which === "local" ? "Replace cloud data?" : "Replace this device’s data?",
    which === "local" ? "This replaces your cloud backup with the data on this device. Changes saved only in the cloud will be removed."
      : "This replaces the data on this device with your cloud backup. Changes saved only here will be removed.",
    which === "local" ? "Replace Cloud Data Only" : "Replace Device Data", "Cancel", async () => {
      if (cloudSyncBusy || isAppLocked() || cloudSyncReview !== context) return;
      setCloudSyncBusy(true);
      try {
        if (which === "local") await uploadCloudSync(context); else await downloadCloudSync(context);
        closeModal("cloudSyncModal"); cloudSyncReview = null;
      } catch (error) { showNotification(`Sync stopped: ${error.message}`, "error", 10000); }
      finally { setCloudSyncBusy(false); }
    }, undefined, "btn-danger sync-confirm-action");
}

function resetCloudSyncAccount(user) {
  const closingAccountChoice = cloudAccountChoice && cloudAccountChoice.userId !== user?.id;
  if (cloudSyncAccountId !== (user?.id || null)) {
    cloudSyncAccountId = user?.id || null; ++cloudSyncAccountEpoch;
    lastVerifiedCloudCheck = null;
    automaticCloudReviewsSeen.clear();
  }
  if (cloudAccountChoice && cloudAccountChoice.userId !== user?.id) {
    cloudAccountChoice = null;
    $('#cloudAccountModal').style.display = 'none';
    $('#confirmationModal').style.display = 'none';
    $('#cloudAccountEmail').textContent = '';
  }
  clearTimeout(automaticCloudSyncTimer);
  cloudSyncFeedback = ''; automaticCloudSyncFailures = 0;
  if (cloudSyncReview && cloudSyncReview.userId !== user?.id) {
    cloudSyncReview = null;
    $("#cloudSyncDifferences").replaceChildren();
    for (const id of ["cloudSyncDeviceCount", "cloudSyncCloudCount", "cloudSyncChangedCount"]) $(`#${id}`).textContent = "";
    $("#cloudSyncModal").style.display = "none";
  }
  if (!user || cloudSyncRemote?.userId !== user.id) {
    cloudSyncRemote = null; window.currentCloudSyncStatus = "unknown"; ++cloudSyncCheckSequence; ++cloudSyncRemoteSequence;
  }
  if (closingAccountChoice) updateBodyScrollState();
}

// Pending work is derived from persisted data and the account-specific baseline, not a volatile queue.
let automaticCloudSyncTimer, automaticCloudSyncFailures = 0, automaticCloudSyncLastCheck = 0;
function automaticCloudSyncEnabled() {
  return !!(window.uiInitialized && supabaseUser && supabaseClient && KaasiStorage.ready &&
    KaasiStorage.mode === 'indexeddb' && state.settings?.initialSetupDone && !isAppLocked() && !KaasiStorage.stale);
}
function scheduleAutomaticCloudSync(delay = 500, { returning = false } = {}) {
  clearTimeout(automaticCloudSyncTimer);
  window.cloudSyncPriorityPending = !window.cloudSessionCheckPending && automaticCloudSyncEnabled() && !settingsCloudSyncDeferred();
  finishStartupSync();
  if (typeof refreshKaasiUpdateNotice === 'function') refreshKaasiUpdateNotice();
  if (!window.cloudSyncPriorityPending) return;
  const run = async () => {
    try { await runAutomaticCloudSync(false, returning); }
    finally {
      // A newer save may have queued a follow-up while this request was running.
      if (scheduled === automaticCloudSyncTimer) {
        window.cloudSyncPriorityPending = false;
        finishStartupSync();
        if(typeof refreshKaasiUpdateNotice === 'function')refreshKaasiUpdateNotice();
        if(typeof checkAndTriggerBackupReminder === 'function')checkAndTriggerBackupReminder();
        if(typeof Subscriptions !== 'undefined')Subscriptions.scheduleReminder();
      }
    }
  };
  const scheduled = automaticCloudSyncTimer = returning ? null :
    setTimeout(run, Math.max(delay, automaticCloudSyncFailures ? 5000 * 2 ** automaticCloudSyncFailures : 0));
  if (returning) return run();
}
async function runAutomaticCloudSync(allowHidden = false, returning = false) {
  if (window.cloudSessionCheckPending || !automaticCloudSyncEnabled() || !navigator.onLine || cloudSyncBusy || storageOperationPending ||
    settingsCloudSyncDeferred() || (!allowHidden && document.visibilityState === 'hidden')) return;
  if(automaticSyncPaused()){automaticCloudSyncLastCheck=Date.now();await refreshCloudSyncStatus();return;}
  if ($('#cloudAccountModal')?.style.display === 'block') return;
  if (cloudSyncReview) {
    if ($('#cloudSyncModal')?.style.display === 'block') return;
    cloudSyncReview = null;
  }
  automaticCloudSyncLastCheck = Date.now();
  if (!returning || cloudRestoreInteractionLocked) return syncCloudData({automatic:true});
  // Assign the promise before starting so the header stays quiet from the first render.
  const check = Promise.resolve().then(() => syncCloudData({automatic:true, returning:true, quietReturn:true}));
  returnSyncCheck = check;
  const timer = setTimeout(() => {
    returnSyncSpinner = true;
    if (cloudSyncBusy) setCloudSyncBusy(true);
  }, 1000);
  try { return await check; }
  finally {
    clearTimeout(timer);
    returnSyncCheck = null;
    returnSyncSpinner = false;
    updateHeaderShortcutButtons();
  }
}

async function checkBatchSyncBeforeSave() {
  if (!navigator.onLine || automaticSyncPaused()) return;
  if (window.cloudSessionCheckPending) throw new Error('Checking your account. Try saving again in a moment.');
  if (!supabaseUser) return;
  if (!automaticCloudSyncEnabled() || cloudRestoreInteractionLocked || cloudSyncBusy || storageOperationPending) {
    throw new Error('Sync is unavailable. Your batch is still here. Try saving again in a moment.');
  }
  const userId = supabaseUser.id, epoch = cloudSyncAccountEpoch;
  const checked = await syncWithEntryDrafts(true);
  if (!checked || supabaseUser?.id !== userId || epoch !== cloudSyncAccountEpoch) {
    if (['conflict', 'review'].includes(window.currentCloudSyncStatus)) {
      throw new Error('Close Batch Entry and open Sync to review both copies. Your draft will stay here.');
    }
    throw new Error('Could not verify the cloud copy. Your batch was not saved. Try again.');
  }
}

async function waitForReturnSyncBeforeSave() {
  if (!navigator.onLine || automaticSyncPaused()) return;
  if (!returnSyncCheck && window.currentCloudSyncStatus === 'cloud_newer' && !cloudSyncBusy) {
    void runAutomaticCloudSync(false, true);
  }
  const check = returnSyncCheck;
  if (!check) return;
  let onOffline;
  const offline = new Promise(resolve => {
    onOffline = () => resolve(!storageOperationPending);
    window.addEventListener('offline', onOffline, {once:true});
  });
  try {
    if (!await Promise.race([check, offline]) && (navigator.onLine || storageOperationPending)) {
      throw new Error('Sync could not finish. Your draft is still here. Try saving again.');
    }
  } finally {
    window.removeEventListener('offline', onOffline);
  }
}

async function syncWithEntryDrafts(batchSave = false) {
  // Lock before the first network read. Never release in the middle of a local replacement.
  const release = beginCloudRestoreLock({returning:true});
  const offline = () => {
    ++cloudSyncActivity;
    if (!storageOperationPending) release();
  };
  window.addEventListener('offline', offline);
  try { return await syncCloudData({automatic:true, returning:true, batchSave}); }
  finally {
    window.removeEventListener('offline', offline);
    release();
  }
}
function checkVisibleCloudSync() {
  if (document.visibilityState === 'hidden' || !navigator.onLine || window.releaseStartupSync ||
      cloudSyncBusy || returnSyncCheck || Date.now() - automaticCloudSyncLastCheck < 3000 ||
      (lastVerifiedCloudCheck && lastVerifiedCloudCheck.userId === supabaseUser?.id &&
        Date.now() - lastVerifiedCloudCheck.at < 30000)) return;
  return scheduleAutomaticCloudSync(0, {returning:true});
}
window.addEventListener('focus', checkVisibleCloudSync);
window.addEventListener('online', () => { automaticCloudSyncFailures = 0; scheduleAutomaticCloudSync(0); updateHeaderShortcutButtons(); });
window.addEventListener('offline', () => {
  ++cloudSyncRemoteSequence;
  ++cloudSyncActivity;
  lastVerifiedCloudCheck = null;
  cloudSyncRemote = null;
  finishStartupSync();
  updateHeaderShortcutButtons();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (window.currentCloudSyncStatus === 'local_newer') void runAutomaticCloudSync(true);
  } else checkVisibleCloudSync();
});
document.addEventListener('input', () => { ++cloudSyncActivity; }, true);
document.addEventListener('change', () => { ++cloudSyncActivity; }, true);
document.addEventListener('click', () => {
  if (['conflict','review'].includes(window.currentCloudSyncStatus)) scheduleAutomaticCloudSync(250);
});
window.setInterval?.(() => {
  if (Date.now() - automaticCloudSyncLastCheck >= Math.max(30000, 5000 * 2 ** automaticCloudSyncFailures)) void runAutomaticCloudSync();
}, 30000);
