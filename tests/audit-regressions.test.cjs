const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const root = path.resolve(__dirname, '..');

test('backup reminders use the newest valid local or synced export date',()=>{
  const r=runtime(),c=r.context;c.getCurrentDateString=()=> '2026-11-07';
  r.storage.set('lastSuccessfulBackupDate','2026-10-01');
  r.run('state.settings.lastLocalBackupDate="2026-11-06"');
  assert.equal(c.latestLocalBackupDate(),'2026-11-06');
  for(const value of ['2099-01-01','2026-02-31','bad']){
    r.run('state.settings.lastLocalBackupDate='+JSON.stringify(value));
    assert.equal(c.latestLocalBackupDate(),'2026-10-01');
  }
});

test('confirmed sync and subscription actions unwind both dialogs without reopening the parent', () => {
  for (const parent of ['cloudSyncModal', 'formModal']) {
    const r = runtime(), c = r.context, moves = [];
    const base = parent === 'formModal' ? ['subscriptionsModal'] : [];
    c.history.state = { modalOpen:true, modalId:'confirmationModal', openModals:[...base, parent, 'confirmationModal'] };
    c.history.go = delta => moves.push(delta);
    c.history.back = () => moves.push(-1);
    for (const id of c.history.state.openModals) r.element('#'+id).style.display = 'block';
    c.closeModal(parent);
    c.closeModal('confirmationModal');
    assert.deepEqual(moves, [-2]);
    c.history.state = { openModals:base };
    for (const fn of r.windowEvents.get('popstate')) fn({state:c.history.state});
    for (const id of [parent, 'confirmationModal']) assert.equal(r.element('#'+id).style.display, 'none');
    if (base.length) assert.equal(r.element('#subscriptionsModal').style.display, 'block');
  }
});

test('the automatic backup reminder dismisses without consuming browser history', () => {
  const r = runtime(), c = r.context;
  let pushes = 0, backs = 0;
  c.history.state = { modalOpen: true, modalId: 'monthlyViewModal', openModals: ['monthlyViewModal'] };
  c.history.pushState = () => pushes++;
  c.history.back = () => backs++;
  c.getCurrentDateString = () => '2026-11-30';
  c.showConfirmationModal = (title, message, confirm, cancel, onConfirm, onCancel, buttonClass, options) => {
    c.openModalHelper('confirmationModal', options);
    assert.equal(r.element('#confirmationModal').style.display, 'block');
    onCancel();
    assert.equal(r.element('#confirmationModal').style.display, 'block', 'the confirmation handler owns dismissal');
    c.closeModal('confirmationModal');
  };

  c.showBackupReminderPopup();

  assert.equal(r.element('#confirmationModal').style.display, 'none');
  assert.equal(r.storage.get('lastBackupReminderDismissedDate'), '2026-11-30');
  assert.equal(pushes, 0);
  assert.equal(backs, 0);
});

class Element {
  constructor() {
    this.style = {}; this.dataset = {}; this.children = []; this.value = '';
    this.textContent = ''; this.events = new Map(); this.attributes = new Map();
    this.classes = new Set(); this.classList = {
      add: (...names) => names.forEach(name => this.classes.add(name)),
      remove: (...names) => names.forEach(name => this.classes.delete(name)),
      contains: name => this.classes.has(name),
      toggle: (name, force) => {
        const add = force === undefined ? !this.classes.has(name) : force;
        if (add) this.classes.add(name); else this.classes.delete(name);
        return add;
      }
    };
    this.form = { elements: {} };
    this.options = []; this.scrollTop = 0; this.offsetHeight = 100; this.scrollHeight = 200;
  }
  set innerHTML(value) { this.html = value; this.children = []; }
  get innerHTML() { return this.html || ''; }
  addEventListener(type, callback) {
    if (!this.events.has(type)) this.events.set(type, []);
    this.events.get(type).push(callback);
  }
  removeEventListener() {}
  appendChild(child) { this.children.push(child); child.parentElement = this; return child; }
  insertBefore(child, before) {
    this.children = this.children.filter(item => item !== child);
    const index = this.children.indexOf(before);
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
    child.parentElement = this; return child;
  }
  replaceChildren(...children) { this.children = children; }
  querySelector() { return new Element(); }
  querySelectorAll() { return []; }
  setAttribute(key, value) { this.attributes.set(key, value); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  removeAttribute(key) { this.attributes.delete(key); }
  focus() { this.focused = true; }
  blur() { this.focused = false; }
  dispatchEvent() {}
  getClientRects() { return [{}]; }
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 100, bottom: 100 }; }
  remove() {}
}

function runtime(mobile = false) {
  const elements = new Map();
  const element = selector => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector);
  };
  const documentEvents = new Map(); const windowEvents = new Map(); const timers = [];
  const register = map => (type, callback) => {
    if (!map.has(type)) map.set(type, []);
    map.get(type).push(callback);
  };
  const storage = new Map();
  const localStorage = {
    failMain: false, failMetadata: false,
    getItem: key => storage.get(key) ?? null,
    setItem(key, value) {
      if ((this.failMain && key === 'KaasiData') || (this.failMetadata && key !== 'KaasiData')) {
        const error = new Error('Simulated full storage'); error.name = 'QuotaExceededError'; throw error;
      }
      storage.set(key, String(value));
    },
    removeItem: key => storage.delete(key), key: index => [...storage.keys()][index],
    get length() { return storage.size; }
  };
  const document = {
    querySelector: element, querySelectorAll: () => [], getElementById: id => element(`#${id}`),
    createElement: () => new Element(), body: new Element(), documentElement: new Element(),
    activeElement: new Element(), addEventListener: register(documentEvents), removeEventListener() {}
  };
  const context = vm.createContext({
    console: { log() {}, warn() {}, error() {} }, document, localStorage,
    navigator: { onLine: true }, history: { back() {}, pushState() {}, go() {} },
    crypto: webcrypto, TextEncoder, URL, Blob,
    performance: { now: () => 0 },
    setTimeout: callback => { timers.push(callback); return timers.length; }, clearTimeout() {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    addEventListener: register(windowEvents), removeEventListener() {},
    matchMedia: () => ({ matches: mobile }), scrollTo() {}, focus() {},
    supabase: { createClient: () => null },
    storageOperationPending: false, storageStartupReady: true, storageActionPending:false,
    appPreferences: { ...localStorage, flush: async () => {} },
    showStorageFailure() {},
    getComputedStyle: () => ({ getPropertyValue: () => '', position: 'relative' }),
    FormData: class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] ?? null; } },
    Event: class { constructor(type) { this.type = type; } }
  });
  context.window = context;
  // Financial-domain tests inject a controllable async backend; indexeddb.test.cjs
  // separately exercises the native IndexedDB boundary and transaction failures.
  let revision=0;
  const canonical=value=>Array.isArray(value)?`[${value.map(canonical).join(',')}]`:value&&typeof value==='object'?`{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`:JSON.stringify(value);
  context.KaasiStorage={ready:true,mode:'indexeddb',get revision(){return revision;},
    canonical,
    async digest(value){return Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)))).toString('hex');},
    get current(){return JSON.parse(storage.get('KaasiData')||'{}');},
    async commit(value,metadata={}){
      if(localStorage.failMain)throw new Error('Changes were not saved');
      if(localStorage.failMetadata&&Object.keys(metadata).length)throw new Error('Transaction metadata failed');
      storage.set('KaasiData',JSON.stringify(value));revision++;
      if(!localStorage.failMetadata)Object.entries(metadata).forEach(([key,entry])=>storage.set(key,String(entry)));
    },
    async replace(value,expected=revision){if(expected!==revision)throw new Error('Revision changed');return this.commit(value);},
    async snapshot(){return this.current;}};
  for (const file of ['globals', 'import-validation', 'animations', 'data-sync', 'cloud-sync', 'math-tool', 'settings', 'charts', 'ui', 'settings-workspace', 'features', 'subscription-assets', 'subscription-services', 'subscriptions', 'security', 'app']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'js', `${file}.js`), 'utf8'), context, { filename: `${file}.js` });
  }
  const run = source => vm.runInContext(source, context);
  element('#settingsTabsContainer').dataset.workspaceReady='true';
  const notices = []; context.showNotification = (...args) => notices.push(args);
  for (const name of ['renderDashboard', 'populateDropdowns', 'updateHeaderShortcutButtons']) context[name] = () => {};
  run('state=getDefaultState();state.settings.initialSetupDone=true;state.accounts[0].balance=1000;lastPersistedStateJson=JSON.stringify(state);');
  storage.set('KaasiData',run('JSON.stringify(state)'));
  notices.length = 0;
  return { context, run, element, documentEvents, windowEvents, storage, localStorage, notices, timers };
}

test('monthly budget reminder persists dismissal, survives backup restore and returns next month without resetting budgets',async()=>{
  const r=runtime();r.context.getCurrentDateString=()=> '2026-11-23';
  await r.run('state.budgets=[{id:"old-budget",name:"Groceries",limit:500,categories:["Groceries"]}];saveData();');
  const original=r.run('JSON.stringify(state.budgets)');
  r.context.renderCategoryBudgets();
  assert.equal(r.element('#categoryBudgetsTipContainer').classes.has('hidden'),false);
  await r.context.dismissMonthlyBudgetReminder();
  assert.equal(r.element('#categoryBudgetsTipContainer').classes.has('hidden'),true);
  assert.equal(JSON.parse(r.storage.get('KaasiData')).settings.budgetReminderHandledMonth,'2026-11');
  const backup=r.run('JSON.stringify(portableKaasiData(state))');
  const other=runtime();other.context.getCurrentDateString=()=> '2026-11-28';other.context.backup=JSON.parse(backup);
  await other.context.applyImportedData(other.context.backup);
  other.context.renderCategoryBudgets();
  assert.equal(other.element('#categoryBudgetsTipContainer').classes.has('hidden'),true);
  other.context.getCurrentDateString=()=> '2026-12-18';other.context.renderCategoryBudgets();
  assert.equal(other.element('#categoryBudgetsTipContainer').classes.has('hidden'),false);
  assert.equal(other.run('JSON.stringify(state.budgets)'),original);
});

test('dismissed budget reminder uploads through the existing cloud sync flow',async()=>{
  const r=runtime();r.context.getCurrentDateString=()=> '2026-11-23';
  await r.run('state.budgets=[{id:"b",name:"Groceries",limit:500,categories:["Groceries"]}];saveData();');
  const local=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:local,updated_at:'2026-11-22T00:00:00Z'});await cloud.baseline(local,'2026-11-22T00:00:00Z');
  await r.context.dismissMonthlyBudgetReminder();await r.context.syncCloudData();
  assert.equal(cloud.row.data.settings.budgetReminderHandledMonth,'2026-11');
  assert.deepEqual(cloud.row.data.budgets,local.budgets);
});

test('failed reminder dismissal retains its previous saved month and visible reminder',async()=>{
  const r=runtime();r.context.getCurrentDateString=()=> '2026-11-23';
  await r.run('state.budgets=[{id:"b",name:"Groceries",limit:500,categories:["Groceries"]}];state.settings.budgetReminderHandledMonth="2026-10";saveData();');
  r.context.renderCategoryBudgets();r.localStorage.failMain=true;
  await r.context.dismissMonthlyBudgetReminder();
  assert.equal(r.run('state.settings.budgetReminderHandledMonth'),'2026-10');
  assert.equal(r.element('#categoryBudgetsTipContainer').classes.has('hidden'),false);
});

test('adding or saving a budget handles the month atomically while invalid and failed saves do not',async()=>{
  const r=runtime();r.context.getCurrentDateString=()=> '2026-11-23';
  for(const name of ['renderBudgetsSettingsList','buildBudgetCategoryCheckboxes','renderCategoryBudgets'])r.context[name]=()=>{};
  r.element('#addBudgetForm').reset=()=>{};
  const checkbox={checked:true,value:'Groceries'};
  r.element('#addBudgetCategoriesContainer').querySelectorAll=()=>[checkbox];
  r.element('#editBudgetCategoriesContainer').querySelectorAll=()=>[checkbox];
  r.element('#addBudgetName').value='Food';r.element('#addBudgetLimit').value='0';
  const event={preventDefault(){}};
  await r.context.handleAddBudgetSubmit(event);
  assert.equal(r.run('state.settings.budgetReminderHandledMonth'),undefined);
  r.element('#addBudgetLimit').value='500';await r.context.handleAddBudgetSubmit(event);
  assert.equal(r.run('state.settings.budgetReminderHandledMonth'),'2026-11');
  r.element('#editBudgetId').value=r.run('state.budgets[0].id');r.element('#editBudgetName').value='Food';r.element('#editBudgetLimit').value='600';
  r.context.getCurrentDateString=()=> '2026-12-09';r.localStorage.failMain=true;
  await assert.rejects(r.context.handleEditBudgetSubmit(event));
  assert.equal(r.run('state.settings.budgetReminderHandledMonth'),'2026-11');assert.equal(r.run('state.budgets[0].limit'),500);
  r.localStorage.failMain=false;await r.context.handleEditBudgetSubmit(event);
  assert.equal(r.run('state.settings.budgetReminderHandledMonth'),'2026-12');assert.equal(r.run('state.budgets[0].limit'),600);
});

test('monthly reminder field is optional for old backups, validated and included in cloud comparisons',()=>{
  const r=runtime();const original=JSON.parse(r.run('JSON.stringify(state)'));
  assert.equal(r.context.prepareImportedData(original).settings.budgetReminderHandledMonth,undefined);
  const updated=JSON.parse(JSON.stringify(original));updated.settings.budgetReminderHandledMonth='2026-11';updated.futureField={keep:true};
  assert.equal(r.context.prepareImportedData(updated).settings.budgetReminderHandledMonth,'2026-11');
  assert.equal(JSON.stringify(r.context.prepareImportedData(updated).futureField),JSON.stringify(updated.futureField));
  assert.ok(r.context.cloudSyncDifferences(original,updated).length>0);
  for(const invalid of ['2026-13','2026-1','',true,202611]){
    updated.settings.budgetReminderHandledMonth=invalid;assert.throws(()=>r.context.prepareImportedData(updated),/budget reminder month/);
  }
});

test('startup shows updates during sync, waits to enable them, then rechecks backup eligibility',()=>{
  const r=runtime(),c=r.context;
  c.document.querySelector=()=>null;
  c.uiInitialized=true;
  const notice=r.element('#appUpdateNotice');
  const button = r.element('#updateButton');
  notice.querySelector = () => button;
  for(const flag of ['storageActionPending','kaasiAppLocked','storageOperationPending']){
    c[flag]=true;c.refreshKaasiUpdateNotice();assert.equal(notice.hidden,true,flag);c[flag]=false;
  }
  for (const flag of ['cloudSessionCheckPending','cloudSyncPriorityPending']) {
    c[flag] = true;
    c.refreshKaasiUpdateNotice();
    assert.equal(notice.hidden, false);
    assert.equal(button.disabled, true);
    assert.equal(c.startupReminderReady(), false);
    c[flag] = false;
  }
  c.refreshKaasiUpdateNotice();assert.equal(notice.hidden,false);
  assert.equal(button.disabled, false);
  let shown=0;
  c.showBackupReminderPopup=()=>shown++;
  c.checkAndTriggerBackupReminder();
  r.timers.at(-1)();assert.equal(shown,0);
  r.run('updateFirstShownAt -= 6000');
  c.document.querySelectorAll=()=>[{}];c.getComputedStyle=()=>({display:'block'});
  r.timers.at(-1)();assert.equal(shown,0);
  c.document.querySelectorAll=()=>[];
  r.run('state.settings.backupReminderFrequency="off"');
  r.timers.at(-1)();assert.equal(shown,0);
  r.run('state.settings.backupReminderFrequency="3"');
  c.checkAndTriggerBackupReminder();r.timers.at(-1)();assert.equal(shown,1);
});

test('expired and failed sign-in returns release the pending restore screen without replacing records',async()=>{
  for(const expired of [true,false]){
    const r=runtime(),c=r.context;
    const before=r.run('JSON.stringify(state)');
    r.storage.set('preferredSyncMethod','cloud');
    r.storage.set('pendingCloudRestore','true');
    c.authResult=expired?{data:{session:null}}:{error:new Error('offline')};
    r.run('supabaseClient={auth:{onAuthStateChange(){},getSession:async()=>authResult}}');
    const session = c.initializeSupabase();
    c.executePreloaderSequence();
    await session;
    assert.equal(r.element('#preloader').style.display,'none');
    assert.equal(r.run('cloudRestoreInteractionLocked'),false);
    assert.equal(c.cloudSessionCheckPending,false);
    assert.equal(r.storage.has('pendingCloudRestore'),false);
    assert.equal(r.run('JSON.stringify(state)'),before);
    if(expired)assert.equal(r.element('#cloudSessionExpiredModal').style.display,'block');
  }
});

test('startup uses the remaining two-second budget and locks through a slow transfer',()=>{
  const r=runtime(), c=r.context, content=r.element('#app-content'), overlay=r.element('#cloudRestoreOverlay');
  c.document.body.children=[content];
  c.performance.now=()=>600;
  const timers=new Map();
  c.setTimeout=(fn,delay)=>{timers.set(delay,fn);return delay;};
  c.clearTimeout=id=>timers.delete(id);
  c.cloudSessionCheckPending=true;
  c.executePreloaderSequence(0);
  assert.equal(content.inert,true);
  assert.equal(r.run('canShowUpdateNotice()'),false);
  timers.get(1400)();
  assert.equal(overlay.hidden,false);
  assert.equal(content.classes.has('visible'),true);
  c.cloudSessionCheckPending=false;
  c.setCloudSyncBusy(true);
  c.beginCloudRestoreLock()();
  c.navigator.onLine=false;
  timers.get(20000)();
  assert.equal(content.inert,true);
  c.setCloudSyncBusy(false);
  assert.equal(content.inert,false);
  assert.equal(overlay.hidden,true);
  assert.equal(timers.size,0);
});

test('fast, stalled and offline launches release the dashboard without a late overlay',()=>{
  for(const scenario of ['fast','stalled','offline']){
    const r=runtime(),c=r.context;
    c.cloudSessionCheckPending=true;
    c.navigator.onLine=scenario!=='offline';
    c.executePreloaderSequence();
    if(scenario==='fast'){
      c.cloudSessionCheckPending=false;
      c.scheduleAutomaticCloudSync(0);
    }
    if(scenario==='stalled') r.timers.at(-1)();
    assert.equal(r.element('#preloader').style.display,'none');
    assert.equal(r.run('cloudRestoreInteractionLocked'),false);
    assert.equal(c.releaseStartupSync,undefined);
  }
});

test('a completed sync cannot release a queued follow-up sync early',async()=>{
  const r=runtime(),c=r.context;
  c.automaticCloudSyncEnabled=()=>true;
  c.runAutomaticCloudSync=async()=>c.scheduleAutomaticCloudSync();
  c.scheduleAutomaticCloudSync();
  const initialSync=r.timers.at(-1);
  c.executePreloaderSequence();
  await initialSync();
  assert.equal(r.run('cloudRestoreInteractionLocked'),true);
  assert.equal(c.cloudSyncPriorityPending,true);
  c.runAutomaticCloudSync=async()=>{};
  await r.timers.at(-1)();
  assert.equal(c.cloudSyncPriorityPending,false);
  assert.equal(r.run('cloudRestoreInteractionLocked'),false);
});

test('saved-edit sync debounce is 500ms, groups rapid edits and retains failure backoff',()=>{
  const r=runtime(),pending=new Map();let id=0;
  r.context.automaticCloudSyncEnabled=()=>true;
  r.context.setTimeout=(callback,delay)=>{pending.set(++id,{callback,delay});return id;};
  r.context.clearTimeout=key=>pending.delete(key);
  r.context.scheduleAutomaticCloudSync();r.context.scheduleAutomaticCloudSync();
  assert.equal(pending.size,1);assert.equal([...pending.values()][0].delay,500);
  r.run('automaticCloudSyncFailures=2;');r.context.scheduleAutomaticCloudSync();
  assert.equal(pending.size,1);assert.equal([...pending.values()][0].delay,20000);
});

test('opening a phone dialog focuses its container while desktop forms retain field focus', () => {
  for (const mobile of [true,false]) {
    const r=runtime(mobile),modal=r.element('#formModal'),container=new Element(),input=new Element();
    modal.id='formModal';modal.style.display='block';
    input.tabIndex=0;input.closest=()=>null;input.matches=()=>true;
    modal.querySelector=()=>container;modal.querySelectorAll=()=>[input];
    r.context.focusModalStart(modal);
    assert.equal(!!container.focused,mobile);
    assert.equal(!!input.focused,!mobile);
  }
});

test('dialog tab controls exclude disabled, hidden and negative-tabindex elements', () => {
  const r=runtime(),modal=new Element();
  const controls=Array.from({length:7},()=>new Element());
  controls.forEach(el=>{el.tabIndex=0;el.closest=()=>null;});
  controls[1].disabled=true;controls[2].tabIndex=-1;controls[3].closest=()=>({});
  // A responsive utility can override .hidden at the current viewport width.
  controls[4].closest=selector=>selector.split(', ').includes('.hidden') ? {} : null;
  controls[5].getClientRects=()=>[];
  r.context.getComputedStyle=el=>({visibility:el===controls[6]?'hidden':'visible'});
  modal.querySelectorAll=()=>controls;
  assert.deepEqual([...r.context.visibleModalControls(modal)],[controls[0],controls[4]]);
});

test('all application scripts parse', () => {
  for (const name of fs.readdirSync(path.join(root, 'js')).filter(name => name.endsWith('.js'))) {
    new vm.Script(fs.readFileSync(path.join(root, 'js', name), 'utf8'), { filename: name });
  }
});

test('fresh categories and budget sorting change without rewriting existing backups or saved choices',()=>{
  const r=runtime();const fresh=r.run('getDefaultState()');
  assert.ok(fresh.categories.includes('Housing & Utilities'));assert.ok(fresh.categories.includes('Phone & Internet'));
  assert.equal(fresh.settings.budgetSortOrder,'percent_desc');
  const old=JSON.parse(JSON.stringify(fresh));old.categories=old.categories.filter(c=>!['Housing & Utilities','Phone & Internet'].includes(c));
  delete old.settings.budgetSortOrder;
  const imported=r.context.prepareImportedData(old);
  assert.equal(imported.settings.budgetSortOrder,'added');assert.equal(JSON.stringify(imported.categories),JSON.stringify(old.categories));
  for(const choice of ['added','alpha_asc','limit_desc','limit_asc','percent_desc']){
    old.settings.budgetSortOrder=choice;assert.equal(r.context.prepareImportedData(old).settings.budgetSortOrder,choice);
  }
  r.context.legacyDefaults=old;
  vm.runInContext(fs.readFileSync(path.join(root,'js/onboarding.js'),'utf8'),r.context);
  r.run('legacyDefaults.settings.initialSetupDone=false;state=legacyDefaults;');
  assert.equal(r.run('!!Onboarding.hasSavedRecords()'),false);
  r.run('legacyDefaults.categories.push("My custom category");');
  assert.equal(r.run('!!Onboarding.hasSavedRecords()'),true);
});

test('fresh budget sorting prioritizes percentage used rather than absolute spending',()=>{
  const r=runtime();r.context.getCurrentDateString=()=> '2026-11-03';
  r.run('state.budgets=[{id:"large",name:"Large",limit:1000,categories:["Shopping"]},{id:"small",name:"Small",limit:100,categories:["Groceries"]}];state.transactions=[{type:"expense",category:"Shopping",amount:500,date:"2026-11-01"},{type:"expense",category:"Groceries",amount:90,date:"2026-11-01"}];');
  assert.equal(r.run('getSortedBudgets()[0].id'),'small');
  r.run('state.settings.budgetSortOrder="added";');assert.equal(r.run('getSortedBudgets()[0].id'),'large');
});

test('category choices keep Other last after custom categories and CC forms put category before description', async () => {
  const r=runtime();r.run('state.categories=["Other","Zebra Custom","Apple Custom","Groceries"];');
  assert.deepEqual(Array.from(r.run('state.categories.slice().sort(compareCategoryNames)')),['Apple Custom','Groceries','Zebra Custom','Other']);
  const markup=r.context.ccPurchaseCategoryOptions('Other');
  assert.ok(markup.indexOf('Zebra Custom')<markup.indexOf('value="Other"'));
  assert.match(markup,/value="Other" selected/);
  assert.equal(r.run('state.categories[0]'),'Other','display sorting must not mutate saved order');
  await seedCards(r);let html;r.context.openFormModal=(title,markup)=>{html=markup;};
  r.context.openEditCcTransactionModal('c1');
  assert.ok(html.indexOf('for="modalCcPurchaseCategory"')<html.indexOf('for="modalCcDescription"'));
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.ok(index.indexOf('for="ccPurchaseCategory"')<index.indexOf('for="ccDescription"'));
});

test('Other stays last in settings and cannot be renamed or deleted', async () => {
  const r=runtime();r.run('state.categories=["Other","Zebra","Apple"]; state.transactions=[{id:"one",category:"Other"}];');
  r.context.renderCategorySettingsList();
  const rows=r.element('#categorySettingsList').children;
  assert.match(rows[0].innerHTML,/>Apple<\/strong>/);assert.match(rows[1].innerHTML,/>Zebra<\/strong>/);
  assert.match(rows[2].innerHTML,/>Other<\/strong>/);assert.doesNotMatch(rows[2].innerHTML,/Rename Other|Delete Other/);
  assert.match(rows[2].innerHTML,/Hide Other/);
  const input={value:'Renamed',dataset:{originalName:'Other'}};
  await r.context.renameCategory({closest:()=>({querySelector:()=>input})});
  await r.context.deleteCategory('Other');
  assert.equal(input.value,'Other');assert.equal(r.run('state.transactions[0].category'),'Other');
  assert.deepEqual(Array.from(r.run('state.categories')),['Other','Zebra','Apple']);
});

test('reduced motion skips counters and chart animation while exposing exact chart values', () => {
  const r=runtime();
  r.context.window.matchMedia=query=>({matches:query.includes('prefers-reduced-motion'),addEventListener(){}});
  r.context.requestAnimationFrame=()=>{throw new Error('Reduced-motion balance should render immediately');};
  const balance=r.element('#testBalance');
  r.context.animateValue(balance,123);
  assert.match(balance.innerHTML,/123/);
  r.element('#monthlyOverviewChart').getContext=()=>({});
  r.context.Chart=class {constructor(ctx,config){this.data=config.data;this.options=config.options;}update(){}};
  r.context.renderMonthlyOverviewChart();
  assert.equal(r.run('monthlyOverviewChartInstance.options.animation'),false);
  assert.equal(r.element('#monthlyOverviewChart').getAttribute('role'),'img');
  const table=r.element('#overviewChartData').children[0];
  assert.equal(table.children[2].children.length,12);
  assert.equal(table.children[2].children[0].children.length,3);
});

test('balance shortcuts ignore text selections, pointer drags and comparison clicks',()=>{
  const r=runtime(),card=r.element('#balanceOverviewCard'),calls=[];
  r.context.openMonthlyView=options=>calls.push(options);
  r.context.bindBalanceShortcuts(card);
  const target={closest:()=>({dataset:{historyAccount:'cash'}})};
  const click=card.events.get('click')[0];
  card.events.get('pointerdown')[0]({clientX:10,clientY:10});
  const tap={target,detail:1,clientX:10,clientY:10};
  r.context.getSelection=()=>({isCollapsed:false});
  click(tap);
  r.context.getSelection=()=>({isCollapsed:true});
  click({...tap,clientX:100});
  click({...tap,target:{closest:()=>null}});
  assert.equal(calls.length,0);
  click(tap);
  assert.equal(calls[0].shortcut.accountId,'cash');
  assert.equal(calls[0].shortcut.range,'none');
  assert.match(r.context.spendingIndicator(200,120,'yesterday'),/80.00 more than yesterday/);
  assert.equal(r.context.spendingIndicator(120,120,'yesterday'),'');
});

test('empty monthly view renders a single empty state without a category panel', () => {
  const r=runtime();
  r.run('state.transactions=[];');
  r.element('#filterCategoryDropdown').querySelector = () => ({checked:true});
  assert.doesNotThrow(()=>r.context.renderMonthlyDetails(10,2026));
  const grid=r.element('#monthlyDetailsContainer').children.find(el=>el.classList.contains('monthly-empty-grid'));
  assert.ok(grid);
  assert.equal(grid.children[1].hidden,true);
});

test('a search with no matching expenses keeps the distribution column and hides budgets', () => {
  const r=runtime();
  r.element('#filterCategoryDropdown').querySelector = () => ({checked:true});
  r.context.monthlyBudgetProgress = () => assert.fail('Filtered views skip budget calculations');
  r.context.renderMonthlyDetails(10,2026,new Set(),false,'Dentist',true);
  const grid=r.element('#monthlyDetailsContainer').children.find(el=>el.className?.includes('monthly-view-content-grid'));
  assert.equal(grid.classList.contains('monthly-empty-grid'),false);
  assert.equal(grid.children[1].className,'monthly-category-distribution');
});

test('dashboard chart preserves series and points for edits and skips unchanged renders', () => {
  const r=runtime();r.element('#monthlyOverviewChart').getContext=()=>({});
  let creations=0,updates=0;
  r.context.Chart=class {constructor(ctx,config){creations++;this.data=config.data;this.options=config.options;}update(){updates++;}};
  r.context.renderMonthlyOverviewChart();
  const chart=r.run('monthlyOverviewChartInstance');
  const series=chart.data.datasets[1],points=series.data,labels=chart.data.labels;
  points.splice=()=>{throw new Error('Removing/reinserting points would replay their entrance animation');};
  series.hidden=true;
  r.context.renderMonthlyOverviewChart();assert.equal(updates,0);
  r.run('state.transactions.push({id:"chart1",type:"expense",amount:100,date:getCurrentDateString(),category:"Groceries"});');
  r.context.renderMonthlyOverviewChart();
  assert.equal(creations,1);assert.equal(updates,1);
  assert.equal(chart.data.datasets[1],series);assert.equal(series.data,points);assert.equal(chart.data.labels,labels);
  assert.equal(points.at(-1),100);assert.equal(series.hidden,true);
  r.run('state.transactions[0].amount=150;');r.context.renderMonthlyOverviewChart();assert.equal(points.at(-1),150);
  r.run('state.transactions=[];');r.context.renderMonthlyOverviewChart();assert.equal(points.at(-1),0);
  r.run('dashboardChartState="monthly";');r.context.renderMonthlyOverviewChart();
  assert.equal(chart.data.datasets.length,1);assert.equal(chart.data.datasets[0].type,'bar');
  r.run('dashboardChartState="yearly";');r.context.renderMonthlyOverviewChart();
  assert.equal(chart.data.datasets.length,2);assert.equal(creations,1);
});

test('daily tooltips follow the selected period even across identical 31-day datasets',()=>{
  const r=runtime();
  r.element('#monthlyOverviewChart').getContext=()=>({});
  r.context.Chart=class {constructor(ctx,config){this.data=config.data;this.options=config.options;}update(){}};
  r.run('getAppCalendarDate=()=>new Date(2027,0,2);dashboardChartState="monthly";state.transactions=[{type:"expense",date:"2026-10-01",amount:1}]');
  for(const offset of [0,1,0]){
    r.run('dashboardDailyOffset='+offset+';renderMonthlyOverviewChart()');
    assert.equal(r.run('monthlyOverviewChartInstance.options.plugins.tooltip.callbacks.title([{dataIndex:0}])'),
      new Date(2027,-offset,1).toLocaleDateString(undefined,{month:'short',day:'numeric'}));
  }
});

test('expense comparisons use calendar months or matching day counts and skip unbounded ranges',()=>{
  const r=runtime();
  const period=(...args)=>JSON.parse(JSON.stringify(r.context.previousSpendingPeriod(2024,2,...args)));
  assert.deepEqual(period(),{start:'2024-02-01',end:'2024-02-29'});
  assert.deepEqual(period('2024-03-09','2024-03-12','custom'),{start:'2024-03-05',end:'2024-03-08'});
  assert.deepEqual(period('2024-01-01','2024-02-29','ytd'),{start:'2023-01-01',end:'2023-02-28'});
  assert.equal(period('2024-01-01','','custom'),null);
  assert.equal(period('2000-01-01','2100-12-31','allTime'),null);
  assert.equal(r.run('calendarDateString(localCalendarDate("2026-01-01"))'),'2026-01-01');
});

test('overview chart shows twelve months while thinning mobile labels and keeping axis values distinct', () => {
  const r=runtime(); let mobile=true;
  r.context.window.matchMedia=()=>({matches:mobile});
  r.element('#monthlyOverviewChart').getContext=()=>({});
  r.context.Chart=class {constructor(ctx,config){this.data=config.data;this.options=config.options;}update(){}};
  r.run('state.transactions=[{type:"expense",amount:123,date:getCurrentDateString(),category:"Other"}];');
  r.context.renderMonthlyOverviewChart();
  const chart=r.run('monthlyOverviewChartInstance'),series=chart.data.datasets[1],points=series.data;
  assert.equal(chart.data.labels.length,12);assert.equal(points.at(-1),123);
  const label=chart.options.scales.x.ticks.callback;
  const axis={options:{offset:false},chart:{width:320},getLabelForValue:index=>chart.data.labels[index]};
  assert.equal(label.call(axis,1),'');
  assert.equal(label.call(axis,2),chart.data.labels[2]);
  axis.chart.width=900;
  assert.equal(label.call(axis,1),chart.data.labels[1]);
  const ticks=[{value:1000},{value:1200},{value:1400}];
  assert.deepEqual(ticks.map(({value},index)=>chart.options.scales.y.ticks.callback(value,index,ticks)),['LKR 1k','LKR 1.2k','LKR 1.4k']);
  mobile=false;r.context.renderMonthlyOverviewChart();
  assert.equal(chart.data.labels.length,12);assert.equal(series.data,points);
  assert.equal(chart.data.datasets[1],series);assert.equal(points.at(-1),123);
  assert.equal(r.element('#dashboardChartTitle').textContent,'Monthly Income vs Expenses');
});

test('settings siblings share one history entry and preserve the existing financial state', () => {
  const r=runtime(true), c=r.context;
  const workspace=r.run('SettingsWorkspace');
  c.history.state={modalOpen:true,modalId:'settingsModal',openModals:['settingsModal'],settingsDepth:0};
  let pushes=0, replacements=0;
  c.history.pushState=value=>{pushes++;c.history.state=value;};
  c.history.replaceState=value=>{replacements++;c.history.state=value;};
  const before=r.storage.get('KaasiData');
  c.renderSettingsForm=()=>{throw Error('Section navigation must retain current forms and drafts');};
  workspace.navigate('settingsAccountsPanel');
  assert.equal(c.history.state.settingsSection,'settingsAccountsPanel');
  assert.equal(c.history.state.settingsDepth,1);
  workspace.navigate('settingsBudgetsPanel');
  assert.equal(c.history.state.settingsDepth,1);
  assert.equal(r.element('#settingsWorkspaceTitle').textContent,'Budgets');
  workspace.navigate('settingsBudgetsPanel');
  assert.equal(pushes,1);
  assert.equal(replacements,1,'reselecting a section leaves history alone');
  assert.equal(r.storage.get('KaasiData'),before);
});

test('Back returns to the settings hub and closing skips its section history', () => {
  const r=runtime(true),c=r.context,workspace=r.run('SettingsWorkspace');
  let backs=0,skipped=0;c.history.back=()=>backs++;c.history.go=value=>{skipped=value;};
  c.history.state={modalOpen:true,openModals:['settingsModal'],settingsDepth:2,settingsSection:'settingsBudgetsPanel'};
  workspace.back();assert.equal(skipped,-2);assert.equal(backs,0);
  workspace.restore({openModals:['settingsModal'],settingsDepth:0,settingsSection:null});
  assert.equal(r.element('#settingsModal').dataset.settingsView,'hub');
  r.element('#settingsModal').style.display='block';
  c.cancelDeleteAllData=()=>{};
  c.closeModal('settingsModal');
  assert.equal(skipped,-3);assert.equal(r.element('#settingsModal').style.display,'none');
});

test('nested modal history retains its settings section on Back', () => {
  const r=runtime(),c=r.context;
  c.history.state={modalOpen:true,openModals:['settingsModal'],settingsSection:'settingsBudgetsPanel',settingsDepth:1};
  c.history.pushState=value=>{c.history.state=value;};
  c.openModalHelper('formModal');
  assert.equal(c.history.state.settingsSection,'settingsBudgetsPanel');
  assert.equal(c.history.state.settingsDepth,1);
  assert.deepEqual(Array.from(c.history.state.openModals),['settingsModal','formModal']);
  const previous={modalOpen:true,openModals:['settingsModal'],settingsSection:'settingsBudgetsPanel',settingsDepth:1};
  r.windowEvents.get('popstate').forEach(fn=>fn({state:previous}));
  assert.equal(r.element('#formModal').style.display,'none');
  assert.equal(r.element('#settingsModal').style.display,'block');
  assert.equal(r.element('#settingsWorkspaceTitle').textContent,'Budgets');
});

test('closing Settings after an import removes nested confirmation history before the next screen opens', async () => {
  const r=runtime(),c=r.context;let skipped=0,extraBacks=0;
  c.cancelDeleteAllData=()=>{};
  c.history.state={modalOpen:true,openModals:['settingsModal','confirmationModal'],settingsDepth:2};
  c.history.go=offset=>{skipped=offset;};c.history.back=()=>extraBacks++;
  r.element('#settingsModal').style.display='block';r.element('#confirmationModal').style.display='block';
  const closing=c.closeModal('settingsModal');
  assert.equal(skipped,-4);assert.equal(r.element('#confirmationModal').style.display,'none');
  c.closeModal('confirmationModal');assert.equal(extraBacks,0,'a completed confirmation cannot pop history twice');
  let completed=false;closing.then(()=>{completed=true;});await Promise.resolve();assert.equal(completed,false);
  c.history.state={openModals:[]};r.windowEvents.get('popstate').forEach(fn=>fn({state:c.history.state}));
  await closing;assert.equal(completed,true);
});

test('restoring Settings history after reload initializes its controls without pushing a new modal', () => {
  const r=runtime(),c=r.context;let options;
  delete r.element('#settingsTabsContainer').dataset.workspaceReady;
  c.openSettingsModal=value=>{options=value;r.element('#settingsTabsContainer').dataset.workspaceReady='true';};
  r.run('SettingsWorkspace').restore({openModals:['settingsModal'],settingsSection:'settingsAccountsPanel'});
  assert.equal(options.restore,true);assert.equal(r.element('#settingsWorkspaceTitle').textContent,'Accounts');
});

test('storage protection retains its backup reminder on reopen and ignores an outdated permission check', async () => {
  const r = runtime(); const c = r.context;
  for (const name of ['renderSettingsForm','setupSettingsTabs','setupAppearanceListeners','renderBudgetsSettingsList','buildBudgetCategoryCheckboxes','openModalHelper','cancelDeleteAllData','displayAppVersion']) c[name] = () => {};
  c.navigator.storage = { persisted: async () => true, persist: async () => true };
  for (let attempt = 0; attempt < 2; attempt++) {
    c.openSettingsModal(); await new Promise(setImmediate);
    assert.equal(r.element('#persistenceStatus').textContent, 'Your browser has enabled extra protection against automatic cleanup. Keep regular backups too.');
    assert.equal(r.element('#requestPersistenceBtn').disabled, true);
    assert.equal(r.element('#requestPersistenceBtn').textContent, 'Protection Enabled');
  }
  assert.match(r.element('#storageSizeInfo').textContent, /^Approx\. Storage Used: .+ \(IndexedDB\)$/);
  let finishCheck;
  c.navigator.storage.persisted = () => new Promise(resolve => finishCheck = resolve);
  c.openSettingsModal(); await r.element('#requestPersistenceBtn').onclick();
  finishCheck(false); await new Promise(setImmediate);
  assert.match(r.element('#persistenceStatus').textContent, /enabled extra protection/);
  assert.equal(r.element('#requestPersistenceBtn').disabled, true);
  c.KaasiStorage.mode = 'legacy'; c.openSettingsModal();
  assert.match(r.element('#storageSizeInfo').textContent, /\(localStorage\)$/);
  assert.equal(r.element('#storageProtectionSection').hidden, true);
});

test('storage protection refreshes after revocation on focus, visibility, Data tab, and modal reopen', async () => {
  const r = runtime(); const c = r.context;
  for (const name of ['renderSettingsForm','setupSettingsTabs','setupAppearanceListeners','renderBudgetsSettingsList','buildBudgetCategoryCheckboxes','openModalHelper','cancelDeleteAllData','displayAppVersion']) c[name] = () => {};
  let granted=true, requests=0, checks=0;
  c.navigator.storage={persisted:async()=>{checks++;return granted;},persist:async()=>{requests++;return true;}};
  r.element('#settingsModal').style.display='block';c.document.visibilityState='visible';
  c.openSettingsModal();await new Promise(setImmediate);
  assert.equal(r.element('#requestPersistenceBtn').textContent,'Protection Enabled');
  granted=false;
  for(const fn of r.windowEvents.get('focus'))fn();await new Promise(setImmediate);
  assert.equal(r.element('#requestPersistenceBtn').disabled,false);
  assert.equal(r.element('#requestPersistenceBtn').textContent,'Enable Protection');
  assert.equal(r.element('#persistenceStatus').textContent,'Ask your browser to protect Kaasi’s saved records from automatic cleanup. Keep regular backups too.');
  granted=true;
  for(const fn of r.documentEvents.get('visibilitychange'))fn();await new Promise(setImmediate);
  assert.equal(r.element('#requestPersistenceBtn').disabled,true);
  granted=false;r.run('SettingsWorkspace.navigate("settingsDataManagementPanel")');await new Promise(setImmediate);
  assert.equal(r.element('#requestPersistenceBtn').disabled,false);
  granted=true;c.openSettingsModal();await new Promise(setImmediate);
  assert.equal(r.element('#requestPersistenceBtn').textContent,'Protection Enabled');
  assert.equal(requests,0,'status checks never request permission');
  const count=checks;r.element('#settingsModal').style.display='none';
  for(const fn of r.windowEvents.get('focus'))fn();assert.equal(checks,count);
  r.element('#settingsModal').style.display='block';c.document.visibilityState='hidden';
  c.refreshVisibleStorageProtection();assert.equal(checks,count);
});

test('a delayed protection check cannot overwrite a newer refresh result', async () => {
  const r=runtime(),c=r.context;let finish;
  c.navigator.storage={persist:async()=>true,persisted:()=>new Promise(resolve=>finish=resolve)};
  const old=c.refreshStorageProtection();
  c.navigator.storage.persisted=async()=>false;await c.refreshStorageProtection();
  finish(true);await old;
  assert.equal(r.element('#requestPersistenceBtn').textContent,'Enable Protection');
  assert.equal(r.element('#requestPersistenceBtn').disabled,false);
});

test('startup only checks protection; manual requests remember refusal and permit retry',async()=>{
  const r=runtime(),c=r.context;let requests=0,granted=false;
  c.navigator.storage={persisted:async()=>granted,persist:async()=>{requests++;return granted;}};
  await c.requestStartupStorageProtection();await c.requestStartupStorageProtection();assert.equal(requests,0);
  await r.element('#requestPersistenceBtn').onclick();
  assert.equal(requests,1);
  assert.equal(r.storage.get('kaasi_storage_protection_denied'),'true');
  r.run('storageProtectionLaunchChecked=false');await c.requestStartupStorageProtection();assert.equal(requests,1);
  granted=true;await r.element('#requestPersistenceBtn').onclick();assert.equal(requests,2);
  assert.equal(r.storage.has('kaasi_storage_protection_denied'),false);
  assert.equal(r.element('#requestPersistenceBtn').textContent,'Protection Enabled');
});

test('startup respects browser denial, existing grants, unsupported APIs, PIN lock, and legacy mode',async()=>{
  for(const scenario of ['denied','granted','unsupported','locked','legacy']){
    const r=runtime(),c=r.context;let requests=0;
    c.navigator.storage={persisted:async()=>scenario==='granted',persist:async()=>{requests++;return true;}};
    if(scenario==='denied')c.navigator.permissions={query:async()=>({state:'denied'})};
    if(scenario==='unsupported')c.navigator.storage={};
    if(scenario==='locked')c.kaasiAppLocked=true;
    if(scenario==='legacy')c.KaasiStorage.mode='legacy';
    await c.requestStartupStorageProtection();assert.equal(requests,0,scenario);
  }
});

test('migration persistence decision is reused instead of immediately requesting again',async()=>{
  const r=runtime(),c=r.context;let requests=0;c.storagePersistenceDecision=false;
  c.navigator.storage={persisted:async()=>false,persist:async()=>{requests++;return false;}};
  await c.requestStartupStorageProtection();assert.equal(requests,0);
  assert.equal(r.storage.get('kaasi_storage_protection_denied'),'true');
});

test('strict calculator evaluates supported operations and rejects partial/invalid expressions', () => {
  const { context: c } = runtime();
  for (const [input, expected] of [['(1500*2)+350', 3350], ['1,000+250', 1250], ['-.5+1', .5], ['10/4', 2.5], ['25', 25]]) {
    assert.equal(c.evaluateMathExpression(input), expected, input);
  }
  for (const input of ['1000/0', '2(3+4)', '1.2.3+4', '100abc', '1+', '1 2+3', '(1+2', '1+2)', 'Infinity', '1e309']) {
    assert.equal(c.evaluateMathExpression(input), null, input);
    assert.ok(Number.isNaN(c.parseAmountValue(input)), input);
  }
  const plain = { value: '25' };
  assert.equal(c.processCalculation(plain), false, 'Enter can submit an ordinary numeric value');
});

test('failed financial save retains previous data and form input without a success message', async () => {
  const r = runtime(); const before = r.storage.get('KaasiData');
  const form = { values: { transactionType: 'expense', amount: '100', account: 'cash', category: 'Other', description: 'Lunch', date: '2026-10-20' }, reset() { this.resetCalled = true; }, querySelector() { return null; } };
  r.localStorage.failMain = true;
  let blurred = false;
  r.context.document.activeElement = { blur() { blurred = true; } };
  form.contains = element => element === r.context.document.activeElement;
  await assert.rejects(r.context.handleTransactionSubmit({ preventDefault() {}, target: form }), /not saved/);
  assert.equal(blurred, false);
  assert.equal(r.storage.get('KaasiData'), before);
  assert.equal(r.run('state.accounts[0].balance'), 1000);
  assert.equal(r.run('state.transactions.length'), 0);
  assert.equal(form.resetCalled, undefined);
  assert.ok(!r.notices.some(([, type]) => type === 'success'));
  r.localStorage.failMain = false;
  await r.context.handleTransactionSubmit({ preventDefault() {}, target: form });
  assert.equal(blurred, true);
  assert.equal(r.run('state.accounts[0].balance'), 900);
  assert.equal(r.run('state.transactions.length'), 1);
});

test('save rollback preserves captured account references for retrying a confirmation', async () => {
  const r = runtime(); r.run('var capturedAccount = state.accounts[0]; capturedAccount.balance -= 100;');
  r.localStorage.failMain = true;
  await assert.rejects(r.context.saveData());
  assert.equal(r.run('capturedAccount === state.accounts[0]'), true);
  assert.equal(r.run('capturedAccount.balance'), 1000);
});

test('financial forms wait for commit completion before clearing inputs or announcing success',async()=>{
  const r=runtime();const commit=r.context.KaasiStorage.commit.bind(r.context.KaasiStorage);let complete;
  r.context.KaasiStorage.commit=(value,metadata)=>new Promise((resolve,reject)=>{complete=()=>commit(value,metadata).then(resolve,reject);});
  const form={values:{transactionType:'expense',amount:'10',account:'cash',category:'Other',description:'Wait for commit',date:'2026-10-21'},reset(){this.cleared=true;},querySelector(){return null;}};
  const pending=r.context.handleTransactionSubmit({preventDefault(){},target:form});
  assert.equal(form.cleared,undefined);assert.ok(!r.notices.some(([,type])=>type==='success'));
  assert.equal(r.context.storageOperationPending,true);
  complete();await pending;assert.equal(form.cleared,true);
  assert.equal(JSON.parse(r.storage.get('KaasiData')).accounts[0].balance,990);
});

test('transaction metadata failure rolls back the financial save atomically', async () => {
  const r = runtime(); r.localStorage.failMetadata = true;
  await assert.rejects(r.run('state.accounts[0].balance = 500; saveData();'),/not saved/);
  assert.equal(JSON.parse(r.storage.get('KaasiData')).accounts[0].balance, 1000);
  assert.equal(r.run('state.accounts[0].balance'),1000);
});

test('invalid backups never modify state or storage, including unsafe keys and record IDs', async () => {
  const r = runtime(); const before = r.storage.get('KaasiData');
  const corruptions = [
    'backup.transactions = null', 'backup.debts = null', 'backup.budgets = [{}]',
    'backup.accounts[0].balance = "100"', 'backup.creditCard.transactions = null',
    'backup.settings.hiddenCategoryRules = null', 'backup.categories = [null]',
    'backup.accounts[0].id = "cash\\\" onclick=evil()"',
    'backup.accounts.push({...backup.accounts[0]})',
    'backup.transactions = [{id:"t1",type:"expense",amount:10,account:"cash",date:"2026-02-30",description:"X"}]',
    'backup.settings.appPin = {enabled:true,pin:"bad",answer:"bad",question:"Q"}'
  ];
  for (const corruption of corruptions) {
    r.run(`var backup = getDefaultState(); ${corruption};`);
    await assert.rejects(r.run('applyImportedData(backup)'), /Invalid backup/, corruption);
    assert.equal(r.storage.get('KaasiData'), before);
    assert.equal(r.run('state.accounts[0].balance'), 1000);
  }
  await assert.rejects(r.run('applyImportedData(JSON.parse(\'{"accounts":[],"transactions":[],"categories":[],"__proto__":{"polluted":true}}\'))'), /unsafe object key/);
  assert.equal(r.run('({}).polluted'), undefined);
});

test('valid legacy backup fills optional defaults without mutating the source', () => {
  const r = runtime();
  r.run('var backup = {accounts:[{id:"cash",name:"Cash",balance:12.345}],transactions:[],categories:["Other"]}; var prepared = prepareImportedData(backup);');
  assert.equal(r.run('prepared.accounts[0].balance'), 12.35);
  assert.equal(r.run('backup.accounts[0].balance'), 12.345);
  assert.equal(r.run('prepared.settings.initialSetupDone'), true);
  assert.equal(r.run('state.accounts[0].balance'), 1000);
});

test('import rollback covers failed writes and rendering failures', async () => {
  const r = runtime(); const before = r.storage.get('KaasiData');
  r.localStorage.failMain = true;
  await assert.rejects(r.run('applyImportedData(getDefaultState())'), /not saved/);
  assert.equal(r.storage.get('KaasiData'), before);
  r.localStorage.failMain = false;
  r.context.initializeUI = () => { throw new Error('Simulated rendering failure'); };
  await assert.rejects(r.run('applyImportedData(getDefaultState())'), /rendering failure/);
  assert.equal(r.storage.get('KaasiData'), before);
  assert.equal(r.run('state.accounts[0].balance'), 1000);
});

test('cloud restore validates before replacing the local backup', async () => {
  const r = runtime(); const before = r.storage.get('KaasiData');
  r.run('supabaseUser = {id:"test-user"};');
  const query = { select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return this; },
    maybeSingle: async () => ({ data: { data: { accounts: [], transactions: null, categories: [] }, updated_at: '2026-10-20T00:00:00Z' } }) };
  r.context.testClient = { from: () => query }; r.run('supabaseClient = testClient;');
  await r.context.restoreFromSupabase(true);
  assert.equal(r.storage.get('KaasiData'), before);
  assert.ok(r.notices.some(([message]) => message.includes('Invalid backup')));
});

test('PIN lock blocks shortcuts and export/restore entry points, then restores interaction', () => {
  const r = runtime(); let exports = 0; const exportData = r.context.exportData;
  r.context.exportData = () => exports++;
  r.run('state.settings.appPin = { enabled:true, pin:"hash" };');
  r.context.showPinLockScreen();
  assert.equal(r.element('#app-content').inert, true);
  let prevented = false;
  r.context.handleKeyboardShortcuts({ ctrlKey: true, key: 'e', preventDefault() { prevented = true; } });
  assert.equal(exports, 0); assert.equal(prevented, true);
  exportData(); // Would require Blob/download DOM support if the guard were absent.
  r.context.checkAndTriggerBackupReminder = () => {};
  r.context.uiInitialized = true;
  r.context.onAppUnlocked();
  assert.equal(r.element('#app-content').inert, false);
  assert.equal(r.context.isAppLocked(), false);
});

test('monthly refresh redraws other-month date-range results and preserves expansion/search/scroll', () => {
  const r = runtime();
  r.element('#monthlyViewModal').style.display = 'block'; r.element('#monthlyViewModal').scrollTop = 120;
  const active = r.element("#monthTabs .tab-button[data-logically-active='true']"); active.dataset = { month: '9', year: '2026' };
  r.element('#monthlyTransactionsListContainer').scrollTop = 75;
  r.element('#monthlySearchInput').value = 'Lunch';
  const header = new Element(); header.dataset.dayKey = '2026-10-20';
  const group = new Element(); group.querySelector = () => ({ style: { maxHeight: '200px' } }); header.closest = () => group;
  r.context.document.querySelectorAll = selector => selector.includes('monthly-view-day-header') ? [header] : [];
  let captured;
  r.context.renderMonthlyDetails = (...args) => { captured = args; r.element('#monthlyTransactionsListContainer').scrollTop = 0; };
  r.context.refreshMonthlyViewIfRelevant('2026-09-15');
  assert.equal(captured[0], 9); assert.equal(captured[1], 2026);
  assert.ok(captured[2].has('2026-10-20')); assert.equal(captured[4], 'Lunch');
  assert.equal(r.element('#monthlyTransactionsListContainer').scrollTop, 75);
});

test('first-time setup binds filters and CC search exactly once', () => {
  const r = runtime();
  for (const name of ['applyAppearance', 'openInitialSetupWizard', 'setupMonthlyView', 'setupMobileDropdown', 'setupDeleteSlider', 'displayAppVersion', 'updateCcDashboardSectionVisibility']) r.context[name] = () => {};
  r.storage.set('KaasiData',r.run('JSON.stringify(getDefaultState())'));r.run('window.uiInitialized = false;');
  r.context.initializeUI();
  assert.equal(r.context.uiListenersInitialized, undefined);
  r.run('state.settings.initialSetupDone = true;'); r.context.initializeUI(true);
  const filter = r.element('#toggleAdvancedFiltersBtn'); const search = r.element('#ccHistorySearchInput');
  assert.equal(filter.events.get('click').length, 1); assert.equal(search.events.get('input').length, 1);
  r.context.initializeUI(true);
  assert.equal(filter.events.get('click').length, 1); assert.equal(search.events.get('input').length, 1);
});

test('Bank Charges can be renamed repeatedly, stays deletion-protected and round-trips with transfer defaults',async()=>{
  const r=runtime();
  r.context.renderCategorySettingsList();
  let markup=r.element('#categorySettingsList').children.map(row=>row.innerHTML).join('');
  assert.match(markup,/Rename Bank Charges/);assert.doesNotMatch(markup,/Delete Bank Charges/);
  for(const name of ['refreshMonthlyViewIfRelevant','renderBudgetsSettingsList','buildBudgetCategoryCheckboxes'])r.context[name]=()=>{};
  await r.run('state.hiddenCategories=["Bank Charges"];state.budgets=[{id:"b",name:"Fees",limit:100,categories:["Bank Charges"]}];saveData();');
  const rename=async(from,to)=>r.context.renameCategory({closest:()=>({querySelector:()=>({value:to,dataset:{originalName:from}})})});
  await rename('Bank Charges','Bank Fees');await rename('Bank Fees','Service Fees');
  assert.equal(r.run('getTransferFeeCategory()'),'Service Fees');
  assert.equal(r.run('state.hiddenCategories[0]'),'Service Fees');
  assert.equal(r.run('state.budgets[0].categories[0]'),'Service Fees');
  markup=r.element('#categorySettingsList').children.map(row=>row.innerHTML).join('');
  assert.match(markup,/Rename Service Fees/);assert.doesNotMatch(markup,/Delete Service Fees/);
  const before=r.run('JSON.stringify(state)');
  await r.context.deleteCategory('Service Fees');assert.equal(r.run('JSON.stringify(state)'),before);
  const imported=r.run('prepareImportedData(JSON.parse(JSON.stringify(portableKaasiData(state))))');
  assert.equal(imported.settings.defaultTransferFeeCategory,'Service Fees');assert.ok(imported.categories.includes('Service Fees'));assert.ok(!imported.categories.includes('Bank Charges'));
  r.localStorage.failMain=true;await assert.rejects(rename('Service Fees','Failed Rename'));
  assert.equal(r.run('getTransferFeeCategory()'),'Service Fees');
  r.localStorage.failMain=false;
  r.element('#transactionForm').reset=()=>{};
  await r.context.handleTransactionSubmit({preventDefault(){},target:{reset(){},values:{transactionType:'transfer',amount:'100',description:'Transfer fee',date:'2026-11-03',transferFrom:'cash',transferTo:'bank_1',transferFee:'25'}}});
  assert.equal(r.run('state.transactions[0].category'),'Service Fees');
  assert.equal(r.run('state.accounts[0].balance'),875);assert.equal(r.run('state.accounts[1].balance'),100);
});

test('renaming a hidden category preserves exclusions, budgets, and transfer defaults', async () => {
  const r = runtime();
  r.run('state.categories.push("Old"); state.hiddenCategories=["Old"]; state.budgets=[{id:"b1",name:"B",limit:100,categories:["Old"]}]; state.settings.defaultTransferFeeCategory="Old"; state.transactions=[{id:"t1",category:"Old"}];');
  for (const name of ['renderCategorySettingsList', 'refreshMonthlyViewIfRelevant', 'renderBudgetsSettingsList', 'buildBudgetCategoryCheckboxes']) r.context[name] = () => {};
  const input = { value: 'New', dataset: { originalName: 'Old' } };
  await r.context.renameCategory({ closest: () => ({ querySelector: () => input }) });
  assert.equal(r.run('state.hiddenCategories[0]'), 'New');
  assert.equal(r.run('isCategoryExcluded("New", "excludeFromMonthlyTotals")'), true);
  assert.equal(r.run('state.budgets[0].categories[0]'), 'New');
  assert.equal(r.run('state.settings.defaultTransferFeeCategory'), 'New');
  r.run('state.creditCard.transactions=[{id:"rename_cc",category:"New"}];state.categories.push("RenameAgain");');
  const nextInput={value:'Renamed',dataset:{originalName:'New'}};
  await r.context.renameCategory({closest:()=>({querySelector:()=>nextInput})});
  assert.equal(r.run('state.creditCard.transactions[0].category'),'Renamed');
});

test('user labels and record IDs render as data rather than HTML or inline JavaScript', () => {
  const r = runtime();
  r.run('state.accounts[0].name = \'<img src=x onerror="evil()">\'; state.transactions=[{id:"t1",type:"expense",amount:1,description:"<script>evil()</script>",account:"cash",category:"Other",date:"2026-10-20",timestamp:1}];');
  r.context.renderRecentTransactions();
  const html = r.element('#recentTransactionsList').children[0].innerHTML;
  assert.ok(!html.includes('<img')); assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;img')); assert.ok(html.includes('data-record-action="editTransaction"'));
  assert.ok(!html.includes('onclick='));
});

test('Add Entry follows today until a manually selected date is retained', () => {
  const r = runtime();
  for (const name of ['applyAppearance', 'setupMonthlyView', 'setupMobileDropdown', 'setupDeleteSlider', 'displayAppVersion', 'updateCcDashboardSectionVisibility']) r.context[name] = () => {};
  r.context.initializeUI();
  assert.equal(r.element('#date').value, r.context.getCurrentDateString());
  assert.equal(r.element('#ccDate').value, r.context.getCurrentDateString());
  r.context.getCurrentDateString = () => '2026-01-16';
  let refreshes=0;
  r.context.renderDashboard=()=>refreshes++;
  r.context.document.visibilityState = 'visible';
  for (const callback of r.documentEvents.get('visibilitychange') || []) callback();
  assert.equal(r.element('#date').value, '2026-01-16');
  assert.equal(r.element('#ccDate').value, '2026-01-16');
  assert.equal(refreshes,1);
  r.element('#date').value = '2026-01-15'; r.element('#ccDate').value = '2026-02-20';
  for (const callback of r.element('#date').events.get('input')) callback();
  for (const callback of r.element('#ccDate').events.get('input')) callback();
  r.context.getCurrentDateString = () => '2026-01-17';
  for (const callback of r.documentEvents.get('visibilitychange') || []) callback();
  for (const callback of r.windowEvents.get('pageshow') || []) callback();
  assert.equal(refreshes,2);
  assert.equal(r.element('#date').value, '2026-01-15'); assert.equal(r.element('#ccDate').value, '2026-02-20');
  r.context.initializeUI(true);
  assert.equal(r.element('#date').value, '2026-01-15');
  assert.equal(r.element('#date').defaultValue, '2026-01-15');
  assert.equal(r.element('#ccDate').defaultValue, '2026-02-20');
});

function receivableEdit(values = {}) {
  return { preventDefault() {}, target: { values: {
    editReceivableId: 'r1', recOriginalAmount: '2000', recRemainingAmount: '2000',
    recType: 'cash', receivableSourceAccount: 'cash', recWho: 'Changed',
    recWhy: 'Changed reason', recDateGiven: '2026-10-20', ...values
  } } };
}

async function seedReceivable(r) {
  await r.run(`state.receivables = [{id:'r1',who:'Original',why:'Loan',dateGiven:'2026-10-01',
    type:'cash',sourceAccount:'cash',originalAmount:100,amount:100,remainingAmount:80,timestamp:1}];
    state.accounts[0].balance=900; saveData();`);
  r.context.renderCreditCardSection = () => {};
}

test('rejected receivable edit leaves every field and stored balance unchanged; retry uses original amount', async () => {
  const r = runtime(); await seedReceivable(r);
  const before = r.run('JSON.stringify(state)'); const saved = r.storage.get('KaasiData');
  await r.context.handleEditReceivableSubmit(receivableEdit());
  assert.equal(r.run('JSON.stringify(state)'), before);
  assert.equal(r.storage.get('KaasiData'), saved);
  await r.context.handleEditReceivableSubmit(receivableEdit({recOriginalAmount:'200',recRemainingAmount:'180'}));
  assert.equal(r.run('state.accounts[0].balance'), 800);
  assert.equal(r.run('state.receivables[0].originalAmount'), 200);
  assert.equal(r.run('state.receivables[0].remainingAmount'), 180);
});

test('receivable account/type switches validate first and financial save failure rolls back the whole edit', async () => {
  const r = runtime(); await seedReceivable(r);
  await r.run('state.accounts.push({id:"other",name:"Other bank",balance:50});saveData();');
  const before = r.run('JSON.stringify(state)');
  await r.context.handleEditReceivableSubmit(receivableEdit({receivableSourceAccount:'other'}));
  assert.equal(r.run('JSON.stringify(state)'), before);
  await r.context.handleEditReceivableSubmit(receivableEdit({receivableSourceAccount:'missing'}));
  assert.equal(r.run('JSON.stringify(state)'), before);
  r.localStorage.failMain = true;
  await assert.rejects(r.context.handleEditReceivableSubmit(receivableEdit({recOriginalAmount:'200',recRemainingAmount:'180'})), /not saved/);
  assert.equal(r.run('JSON.stringify(state)'), before);
  r.localStorage.failMain = false;
  await r.context.handleEditReceivableSubmit(receivableEdit({recType:'cc',recOriginalAmount:'100',recRemainingAmount:'80'}));
  assert.equal(r.run('state.accounts[0].balance'), 1000);
  assert.equal(r.run('state.receivables[0].sourceAccount'), null);
  await r.context.handleEditReceivableSubmit(receivableEdit({recOriginalAmount:'100',recRemainingAmount:'80',receivableSourceAccount:'other'}));
  assert.equal(r.run('state.receivables[0].type'), 'cc');
  assert.equal(r.run('state.accounts.find(a=>a.id==="other").balance'), 50);
});

test('card search matches category names and distinguishes absent results',async()=>{
  const r=runtime(),open=r.context.openCcHistoryModal;
  await seedCards(r);
  r.run('state.creditCard.transactions[0].category="Groceries";state.creditCard.transactions[1].description="Bus"');
  r.context.openModalHelper=()=>{};
  open();
  const list=r.element('#ccHistoryListContainer');
  r.element('#ccHistorySearchInput').value='Grocer';
  r.context.document.body.renderCcHistoryList();
  assert.equal(list.children[0].textContent,'1 Transaction');
  r.element('#ccHistorySearchInput').value='absent';
  r.context.document.body.renderCcHistoryList();
  assert.equal(list.children[0].textContent,'0 Transactions');
  assert.match(list.children[1].innerHTML,/No purchases match your search/);
});

test('bulk selection survives filtering, drops settled rows and clears on cancel',async()=>{
  const r=runtime(),open=r.context.openCcHistoryModal;
  await seedCards(r);
  r.context.openModalHelper=()=>{};
  open();
  const select=r.element('#ccSelectMultipleBtn');
  select.onclick();
  r.context.ccSelectedItems.add('c1');
  r.element('#ccHistorySearchInput').value='groceries';
  r.context.document.body.renderCcHistoryList();
  assert.match(r.element('#ccBulkPaymentText').innerHTML,/1 hidden/);
  r.context.ccSelectedItems.add('c2');
  r.run('state.creditCard.transactions[0].paidOff=true');
  r.context.document.body.renderCcHistoryList();
  assert.deepEqual([...r.context.ccSelectedItems],['c2']);
  select.onclick();
  assert.equal(r.context.ccSelectedItems.size,0);
});

async function seedCards(r) {
  await r.run(`state.creditCard.limit=10000;state.creditCard.transactions=[
    {id:'c1',amount:100,paidAmount:0,paidOff:false,description:'Online shopping shoes',date:'2026-10-20',timestamp:1},
    {id:'c2',amount:100,paidAmount:0,paidOff:false,description:'Online shopping groceries',date:'2026-10-20',timestamp:2}
  ];saveData();`);
  for (const name of ['renderCreditCardSection','refreshMonthlyViewIfRelevant','openCcHistoryModal']) r.context[name]=()=>{};
}

function cardPayment(r, id, amount = '20') {
  return r.context.handlePayCcItemSubmit({preventDefault(){},target:{values:{
    ccItemId:id,ccItemPayAmount:amount,ccPayFromAccount:'cash',logCcPaymentAsExpense:'on',ccPayCategory:'Groceries'
  }}});
}

test('new CC payments omit purchase links while legacy links survive import and purchase deletion', async () => {
  const r = runtime(); await seedCards(r);
  await cardPayment(r,'c1'); await cardPayment(r,'c2');
  assert.equal(r.run('state.transactions.every(t=>!Object.hasOwn(t,"ccPurchaseId"))'), true);
  await r.run(`state.transactions.push({id:'legacy',type:'expense',amount:20,account:'cash',category:'Credit Card Payment',
    description:'Credit Card Payment: Online shopping shoes',date:'2026-10-20',timestamp:3,ccPurchaseId:'c1',futureMetadata:{keep:true}});
    state.creditCard.transactions[0].description='Renamed purchase';saveData();`);
  const balance = r.run('state.accounts[0].balance');
  const payments = r.run('JSON.stringify(state.transactions)');
  assert.equal(r.run('JSON.stringify(prepareImportedData(JSON.parse(JSON.stringify(state))).transactions)'), payments);
  let confirmed; r.context.showConfirmationModal = (...args) => { confirmed=args[4](); };
  r.context.deleteCcTransaction('c1'); await confirmed;
  assert.equal(r.run('state.transactions.length'), 3);
  assert.equal(r.run('JSON.stringify(state.transactions)'), payments);
  assert.equal(r.run('state.transactions.some(t=>t.ccPurchaseId==="c1")'), true);
  assert.equal(r.run('state.transactions.find(t=>t.id==="legacy").futureMetadata.keep'), true);
  assert.equal(r.run('state.transactions.some(t=>t.id==="legacy")'), true);
  assert.equal(r.run('state.accounts[0].balance'), balance);
  assert.equal(r.run('state.creditCard.transactions.some(t=>t.id==="c1")'), false);
  assert.equal(JSON.parse(r.storage.get('KaasiData')).transactions.length, 3);
});

test('CC purchase categories are optional, round-trip backups, and remember first payment without rewriting previous expenses', async () => {
  const r=runtime();await seedCards(r);
  await cardPayment(r,'c1','20');
  assert.equal(r.run('state.creditCard.transactions[0].category'),'Groceries');
  await r.context.handlePayCcItemSubmit({preventDefault(){},target:{values:{ccItemId:'c1',ccItemPayAmount:'10',ccPayFromAccount:'cash',logCcPaymentAsExpense:'on',ccPayCategory:'Other'}}});
  assert.equal(r.run('state.creditCard.transactions[0].category'),'Groceries');
  assert.equal(r.run('state.transactions[0].category'),'Groceries');
  assert.equal(r.run('state.transactions[1].category'),'Other');
  const parsed=r.context.prepareImportedData(JSON.parse(r.run('JSON.stringify(state)')));
  assert.equal(parsed.creditCard.transactions[0].category,'Groceries');
  assert.equal(parsed.creditCard.transactions[1].category,undefined);
  const missing=JSON.parse(r.run('JSON.stringify(state)'));missing.creditCard.transactions[0].category='Removed';
  assert.equal(r.context.prepareImportedData(missing).creditCard.transactions[0].category,undefined);
  missing.creditCard.transactions[0].category={bad:true};
  assert.throws(()=>r.context.prepareImportedData(missing),/credit card category/);
});

test('CC category edits only update purchase metadata and payment forms prefill valid saved categories', async () => {
  const r=runtime();await seedCards(r);await cardPayment(r,'c1','20');
  const before=r.run('JSON.stringify(state.transactions)');
  await r.context.handleEditCcTransactionModalSubmit({preventDefault(){},target:{values:{editCcTransactionId:'c1',ccAmount:'100',ccDescription:'Edited purchase',ccDate:'2026-10-20',ccPurchaseCategory:'Other'}}});
  assert.equal(r.run('state.creditCard.transactions[0].category'),'Other');
  assert.equal(r.run('JSON.stringify(state.transactions)'),before);
  r.context.openFormModal=()=>{};r.context.openPayCcItemForm('c1');
  assert.match(r.element('#modalCcPayCategory').innerHTML,/value="Other" selected/);
});

test('category deletion confirmation explains affected subscription defaults only when needed',async()=>{
  const r=runtime();let confirmation;
  r.context.showConfirmationModal=(...args)=>{confirmation=args;};
  r.context.renderCategorySettingsList=()=>{};r.context.renderCategoryBudgets=()=>{};
  await r.run('state.categories.push("Custom <b>category</b>");state.subscriptions=[{id:"a",category:"Custom <b>category</b>",status:"active"},{id:"b",category:"Other",status:"paused"}];saveData();');
  const before=r.run('JSON.stringify(state)');
  await r.context.deleteCategory('Custom <b>category</b>');
  assert.match(confirmation[1],/1 subscription\. Its saved category selection will be cleared/);
  assert.match(confirmation[1],/Edit that subscription to choose a new default, or select a category when recording each payment/);
  assert.match(confirmation[1],/Custom &lt;b&gt;category&lt;\/b&gt;/);
  assert.equal(r.run('JSON.stringify(state)'),before,'opening/cancelling confirmation does not change saved defaults');
  r.run('state.subscriptions[1].category="Custom <b>category</b>";');
  await r.context.deleteCategory('Custom <b>category</b>');
  assert.match(confirmation[1],/2 subscriptions\. Their saved category selections will be cleared/);
  await confirmation[4]();
  assert.equal(r.run('state.subscriptions.every(s=>s.category==="")'),true);
  assert.equal(r.run('state.transactions.length'),0);
  await r.context.deleteCategory('Entertainment');
  assert.doesNotMatch(confirmation[1],/subscription|default/);
});

test('CC category deletion removes purchase defaults; categories remain optional on addition', async () => {
  const r=runtime();await seedCards(r);r.run('state.categories.push("Temporary");state.creditCard.transactions[0].category="Temporary";');
  let confirmed;r.context.showConfirmationModal=(...args)=>{confirmed=args[4]();};r.context.renderCategorySettingsList=()=>{};r.context.renderCategoryBudgets=()=>{};
  await r.context.deleteCategory('Temporary');
  await confirmed;
  assert.equal(r.run('state.creditCard.transactions[0].category'),undefined);
  const form={values:{ccAmount:'50',ccDescription:'No category',ccDate:'2026-10-23'},reset(){},querySelector(){return null;}};
  await r.context.handleCcTransactionSubmit({preventDefault(){},target:form});
  assert.equal(r.run('state.creditCard.transactions.at(-1).category'),undefined);
  form.values.ccPurchaseCategory='Groceries';await r.context.handleCcTransactionSubmit({preventDefault(){},target:form});
  assert.equal(r.run('state.creditCard.transactions.at(-1).category'),'Groceries');
});

test('deleting a fully paid CC purchase keeps its payments, bank balance and other purchases intact', async () => {
  const r=runtime();await seedCards(r);await cardPayment(r,'c1','100');await cardPayment(r,'c2','20');
  const before=r.run('JSON.stringify({payments:state.transactions,accounts:state.accounts,other:state.creditCard.transactions[1]})');
  let confirmed;r.context.showConfirmationModal=(...args)=>{confirmed=args[4]();};
  r.context.deleteCcTransaction('c1');await confirmed;
  assert.equal(r.run('JSON.stringify({payments:state.transactions,accounts:state.accounts,other:state.creditCard.transactions[0]})'),before);
  assert.equal(r.run('state.creditCard.transactions.length'),1);
  assert.equal(r.run('prepareImportedData(JSON.parse(JSON.stringify(state))).transactions.length'),2);
});

test('deleting a payment expense continues to leave the CC purchase paid as requested', async () => {
  const r = runtime(); await seedCards(r); await cardPayment(r,'c1','100');
  let confirmed;r.context.showConfirmationModal = (...args) => {confirmed=args[4]();};
  const id=r.run('state.transactions[0].id'); r.context.deleteTransaction(id);await confirmed;
  assert.equal(r.run('state.creditCard.transactions[0].paidOff'), true);
  assert.equal(r.run('state.creditCard.transactions[0].paidAmount'), 100);
  assert.equal(r.run('state.accounts[0].balance'), 1000);
});

function delayedBackup(r) {
  let finish, payload, uploads=0,row=null;
  const refresh=r.context.fetchAndUpdateLastCloudSyncTime;
  r.context.testClient={from:()=>{let write=false;return {
    insert(value){payload=value;uploads++;write=true;return this;},update(value){payload=value;uploads++;write=true;return this;},select(){return this;},eq(){return this;},
    maybeSingle(){return write?new Promise(resolve=>{finish=resolve;}):Promise.resolve({data:row&&{updated_at:row.updated_at},error:null});}};}};
  r.run('supabaseUser={id:"test-user"};supabaseClient=testClient;');
  r.storage.set('kaasi_cloud_data_owner','test-user');
  r.context.fetchAndUpdateLastCloudSyncTime=()=>{};
  return {refresh,async ready(count=1){for(let i=0;i<100&&uploads<count;i++)await new Promise(setImmediate);assert.equal(uploads,count,'upload started');},
    complete(error=null){if(!error)row={...payload,updated_at:'2026-10-20T01:00:00Z'};finish({data:error?null:{updated_at:row.updated_at},error});},
    get payload(){return payload;},get uploads(){return uploads;}};
}

test('editing during upload leaves the uploaded snapshot fixed and new local edits pending, even inside two seconds', async () => {
  const r=runtime();const cloud=delayedBackup(r);const pending=r.context.syncCloudData();
  await cloud.ready();
  const uploaded=JSON.stringify(cloud.payload.data);
  await r.context.syncCloudData();assert.equal(cloud.uploads,1);
  await r.run('state.accounts[0].balance=990;saveData();');
  const editTime=r.storage.get('lastLocalDataModification');
  assert.equal(JSON.stringify(cloud.payload.data),uploaded);
  cloud.complete();await pending;
  assert.equal(r.storage.get('lastLocalDataModification'),editTime);
  assert.equal(r.storage.get('kaasi_synced_state_hash'),r.context.generateDataHash(uploaded));
  assert.equal(r.context.currentCloudSyncStatus,'local_newer');
  assert.ok(r.notices.some(([msg])=>msg.includes('still need syncing')));
  // Run the real cloud-status refresh to cover the former two-second blind spot.
  r.context.statusClient={from:()=>({select(){return this;},eq(){return this;},
    maybeSingle:async()=>({data:{updated_at:'2026-10-20T01:00:00Z'},error:null})})};
  r.run('supabaseClient=statusClient;');
  await cloud.refresh();
  assert.equal(r.context.currentCloudSyncStatus,'local_newer');
});

test('unchanged upload marks only its snapshot synced; failed uploads preserve sync metadata and allow retry', async () => {
  const r=runtime();const cloud=delayedBackup(r);const pending=r.context.syncCloudData();
  await cloud.ready();
  cloud.complete();await pending;
  assert.equal(r.context.currentCloudSyncStatus,'synced');assert.equal(r.context.cloudBackupInProgress,false);
  const hash=r.storage.get('kaasi_synced_state_hash');
  await r.run('state.accounts[0].balance=950;saveData();');
  const retry=r.context.syncCloudData();await cloud.ready(2);cloud.complete({message:'Simulated network failure'});await retry;
  assert.equal(r.storage.get('kaasi_synced_state_hash'),hash);assert.equal(r.context.cloudBackupInProgress,false);
  assert.ok(r.notices.some(([msg])=>msg.includes('Sync stopped')));
  const successfulRetry=r.context.syncCloudData();await cloud.ready(3);cloud.complete();await successfulRetry;
  assert.equal(r.context.currentCloudSyncStatus,'synced');
  assert.equal(r.storage.get('kaasi_synced_state_hash'),r.context.generateDataHash(r.run('JSON.stringify(state)')));
});

function syncCloud(r, initial) {
  const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
  const cloud={row:clone(initial),calls:[],beforeRead:null,beforeWrite:null,error:null};
  r.context.initializeUI=()=>{};
  r.context.openModalHelper=id=>{r.element(`#${id}`).style.display='block';};
  r.context.closeModal=id=>{r.element(`#${id}`).style.display='none';};
  r.context.showConfirmationModal=(...args)=>{cloud.confirm=args[4];cloud.confirmTitle=args[0];cloud.confirmLabel=args[2];};
  r.context.testClient={from:()=>{
    const call={type:'read',fields:null,filters:{},payload:null};
    return {select(fields){call.fields=fields;return this;},eq(key,value){call.filters[key]=value;return this;},
      update(value){call.type='update';call.payload=clone(value);return this;},insert(value){call.type='insert';call.payload=clone(value);return this;},
      async maybeSingle(){
        cloud.calls.push(clone(call));
        if(cloud.error)return {data:null,error:cloud.error};
        if(call.type==='read'){
          if(cloud.beforeRead)await cloud.beforeRead(call);
          return {data:cloud.row?(call.fields==='updated_at'?{updated_at:cloud.row.updated_at}:clone(cloud.row)):null,error:null};
        }
        if(cloud.beforeWrite)await cloud.beforeWrite(call);
        if(call.type==='insert'&&cloud.row)return {data:null,error:{code:'23505',message:'duplicate'}};
        if(call.type==='update'&&(!cloud.row||call.filters.updated_at!==cloud.row.updated_at))return {data:null,error:null};
        cloud.row={...clone(call.payload)};return {data:{updated_at:cloud.row.updated_at},error:null};
      }};
  }};
  r.run('supabaseUser={id:"sync-user"};supabaseClient=testClient;');
  // Existing sync regressions model a device already associated with this account.
  // Account-switch tests explicitly replace/remove this association below.
  if (!r.storage.has('kaasi_cloud_data_owner')) r.storage.set('kaasi_cloud_data_owner','sync-user');
  cloud.baseline=async(data=JSON.parse(r.storage.get('KaasiData')),updated='2026-10-21T00:00:00Z')=>{
    await r.context.recordCloudSync('sync-user',data,updated,false);
  };
  return cloud;
}

test('first-run cloud sign-in restores a clean device directly but never replaces saved local data', async () => {
  const r=runtime();
  r.run('state=getDefaultState();lastPersistedStateJson=JSON.stringify(state);');
  r.storage.set('KaasiData',r.run('JSON.stringify(state)'));
  const cloudData=JSON.parse(r.storage.get('KaasiData'));
  cloudData.settings.initialSetupDone=true;
  cloudData.accounts[0].balance=500;
  const cloud=syncCloud(r,{data:cloudData,updated_at:'2026-10-22T00:00:00Z'});
  r.context.Onboarding={hasSavedRecords:()=>false};
  r.element('#initialSetupModal').style.display='block';
  await r.context.manualCloudTransfer('cloud',{initialRestore:true});
  assert.equal(JSON.parse(r.storage.get('KaasiData')).accounts[0].balance,500);
  assert.equal(r.element('#initialSetupModal').style.display,'none');
  assert.equal(cloud.calls.filter(call=>call.type!=='read').length,0);
  assert.equal(r.run('cloudRestoreInteractionLocked'),false);

  const dirty=runtime();
  dirty.run('state.settings.initialSetupDone=false;');
  dirty.context.Onboarding={hasSavedRecords:()=>true};
  const dirtyBefore=dirty.storage.get('KaasiData');
  await dirty.context.manualCloudTransfer('cloud',{initialRestore:true});
  assert.equal(dirty.storage.get('KaasiData'),dirtyBefore);
  assert.equal(dirty.run('cloudRestoreInteractionLocked'),false);
});

test('cloud restore locks before full fetch and releases on success, invalid data, failure and timeout',async()=>{
  for(const outcome of ['success','invalid','storage','network','timeout']) {
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
    const content=r.element('#app-content'),footer=new Element();footer.inert=true;
    r.context.document.body.children=[content,footer];r.element('#cloudRestoreOverlay').hidden=true;
    cloud.row.data.accounts[0].balance=500;cloud.row.updated_at='2026-10-22T00:00:00Z';
    let fullFetched=false;
    cloud.beforeRead=async call=>{
      if(!call.fields.includes('data'))return;
      fullFetched=true;
      assert.equal(content.inert,true);assert.equal(r.element('#cloudRestoreOverlay').hidden,false);
      if(outcome==='network')throw Error('Connection lost');
      if(outcome==='invalid')cloud.row.data.transactions=null;
      if(outcome==='storage')r.localStorage.failMain=true;
      if(outcome==='timeout')await new Promise(()=>{});
    };
    const operation=r.context.syncCloudData();
    if(outcome==='timeout') {
      for(let i=0;i<50&&!fullFetched;i++)await new Promise(setImmediate);
      assert.equal(fullFetched,true);r.timers.at(-1)();
    }
    await operation;
    assert.equal(fullFetched,true);assert.equal(content.inert,false);
    assert.equal(footer.inert,true,'preserve existing interaction restrictions');
    assert.equal(r.element('#cloudRestoreOverlay').hidden,true);
    assert.equal(r.run('cloudRestoreInteractionLocked'),false);
    assert.equal(r.run('state.accounts[0].balance'),outcome==='success'?500:1000);
  }
});

test('restore lock retains PIN protection and automatic downloads wait for unfinished input',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  const content=r.element('#app-content'),otherDialog=new Element();r.context.document.body.children=[content,otherDialog];
  cloud.row.updated_at='2026-10-22T00:00:00Z';cloud.row.data.accounts[0].balance=500;
  r.element('#description').value='Unfinished entry';
  await r.context.runAutomaticCloudSync();
  assert.equal(cloud.calls.some(call=>call.fields?.includes('data')),false);
  assert.equal(r.run('cloudRestoreInteractionLocked'),false);
  r.element('#description').value='';
  const release=r.context.beginCloudRestoreLock();r.context.kaasiAppLocked=true;release();
  assert.equal(content.inert,true);assert.equal(r.element('#cloudRestoreOverlay').hidden,true);
  assert.equal(otherDialog.inert,false,'do not leave unrelated dialogs permanently inert after PIN unlock');
});

test('Settings toggles persist locally but automatic checks wait for explicit Save or closing',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  r.element('#settingsModal').style.display='block';
  await r.run('state.settings.hideTotalPotential=true;saveData();');
  assert.equal(JSON.parse(r.storage.get('KaasiData')).settings.hideTotalPotential,true);
  await r.context.runAutomaticCloudSync();await r.context.syncCloudData({automatic:true});
  assert.equal(cloud.calls.length,0,'polling and direct automatic attempts must not bypass batching');
  await r.run('state.settings.defaultTransferFee=42;saveData(state,{syncSettings:true});');
  await r.context.runAutomaticCloudSync();
  assert.equal(cloud.row.data.settings.defaultTransferFee,42);
  assert.equal(cloud.row.data.settings.hideTotalPotential,true);
  cloud.calls.length=0;
  await r.run('state.settings.hideTotalPotential=false;saveData();');
  await r.context.runAutomaticCloudSync();assert.equal(cloud.calls.length,0,'later toggles revoke the previous Save allowance');
  r.element('#settingsModal').style.display='none';r.context.finishSettingsCloudSyncBatch();
  await r.context.runAutomaticCloudSync();assert.equal(cloud.row.data.settings.hideTotalPotential,false);
});

test('Settings close via button or browser history releases batching, section navigation does not',async()=>{
  for(const route of ['button','history']) {
    const r=runtime();r.run('supabaseUser={id:"batch-user"};supabaseClient={};');enableAutomaticSync(r);
    r.context.cancelDeleteAllData=()=>{};
    const pending=new Map();let id=0;r.context.setTimeout=(callback,delay)=>{pending.set(++id,{callback,delay});return id;};r.context.clearTimeout=key=>pending.delete(key);
    r.element('#settingsModal').style.display='block';
    await r.run('state.settings.hideTotalPotential=true;saveData();');
    assert.equal(pending.size,0);
    r.run('SettingsWorkspace.navigate("settingsBudgetsPanel");');
    assert.equal(pending.size,0);
    if(route==='button')r.context.closeModal('settingsModal');
    else for(const listener of r.windowEvents.get('popstate'))listener({state:{openModals:[]}});
    assert.equal(r.element('#settingsModal').style.display,'none');
    assert.equal(pending.size,1);
    assert.equal([...pending.values()][0].delay,500);
  }
});

test('Settings Save cannot bypass sync pause and failed saves cannot authorize upload',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  r.element('#settingsModal').style.display='block';
  r.localStorage.failMain=true;
  await assert.rejects(r.run('state.settings.defaultTransferFee=99;saveData(state,{syncSettings:true});'));
  assert.equal(r.context.settingsCloudSyncDeferred(),true);
  r.localStorage.failMain=false;r.storage.set('kaasi_auto_sync_paused','true');
  await r.run('state.settings.defaultTransferFee=42;saveData(state,{syncSettings:true});');
  await r.context.runAutomaticCloudSync();
  assert.equal(cloud.calls.some(call=>call.type!=='read'),false);
});

test('manual Sync with an unchanged baseline checks metadata only and never transfers the dataset',async()=>{
  const r=runtime();const local=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:local,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  await r.context.syncCloudData();assert.equal(cloud.calls.length,1);
  assert.equal(cloud.calls[0].fields,'updated_at');assert.equal(cloud.calls[0].type,'read');
  assert.equal(r.context.currentCloudSyncStatus,'synced');assert.ok(r.notices.some(([m])=>m==='Already synced.'));
});

test('old device reminder differences are ignored by review and sync without replacing either copy',async()=>{
  const r=runtime();const local=JSON.parse(r.storage.get('KaasiData'));
  const remote=JSON.parse(JSON.stringify(local));
  remote.subscriptionOccurrences=[{id:'gym_20261011',subscriptionId:'gym',dueDate:'2026-10-11',status:'snoozed',snoozedUntil:1793206590337}];
  remote.settings.lastDismissedBudgetTipMonth='2026-10';
  assert.equal(r.context.cloudSyncDifferences(local,remote).length,0);
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});
  await r.context.syncCloudData();
  assert.equal(r.context.currentCloudSyncStatus,'synced');
  assert.equal(cloud.calls.filter(call=>call.type!=='read').length,0);
});

test('an unchanged older sync baseline upgrades locally and keeps metadata-only checks',async()=>{
  const r=runtime();const local=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:local,updated_at:'2026-10-21T00:00:00Z'});
  // KaasiStorage is a lexical global in the runtime, not a window property.
  const hash=await r.run('KaasiStorage.digest(JSON.parse(lastPersistedStateJson))');
  r.storage.set('kaasi_cloud_sync_baseline_sync-user',JSON.stringify({userId:'sync-user',hash,updatedAt:cloud.row.updated_at}));
  await r.context.syncCloudData();
  assert.equal(cloud.calls.length,1);assert.equal(cloud.calls[0].fields,'updated_at');
  assert.equal(r.context.cloudSyncBaseline('sync-user').portable,true);
});

test('budget history and PDF preference survive a conditional upload and another device restore',async()=>{
  const a=runtime(), original=JSON.parse(a.storage.get('KaasiData'));
  const cloud=syncCloud(a,{data:original,updated_at:'2026-10-21T00:00:00Z'});
  await cloud.baseline();
  await a.run("state.budgets=[{id:'food',name:'Food',limit:12,categories:['Other']}];state.settings.includeBudgetProgressInPdf=true;recordBudgetMonth(state,'2026-01');state.budgets=[];saveData()");
  await a.context.syncCloudData();
  const b=runtime(), remote=syncCloud(b,{data:JSON.parse(b.storage.get('KaasiData')),updated_at:'2026-10-20T00:00:00Z'});
  await remote.baseline();
  remote.row.data=JSON.parse(JSON.stringify(cloud.row.data));
  remote.row.updated_at='2026-11-23T00:00:00Z';
  await b.context.syncCloudData();
  assert.equal(b.run("monthlyBudgetProgress(state,'2026-01')[0].limit"),12);
  assert.equal(b.run('state.budgets.length'),0);
  assert.equal(b.run('state.settings.includeBudgetProgressInPdf'),true);
  assert.equal(b.run('state.budgetHistory.length'),2);
});

test('local-only changes use a conditional upload and return only metadata',async()=>{
  const r=runtime();const original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  const dailyNotes = [{ id: '2026-10-21', text: '<em>Literal note</em> 🙂' }];
  r.context.dailyNotes = dailyNotes;
  await r.run('state.accounts[0].balance=900;state.dailyNotes=dailyNotes;saveData();');await r.context.syncCloudData();
  const write=cloud.calls.find(c=>c.type==='update');assert.equal(write.filters.updated_at,'2026-10-21T00:00:00Z');
  assert.equal(write.filters.user_id,'sync-user');assert.equal(write.fields,'updated_at');
  assert.equal(cloud.row.data.accounts[0].balance,900);assert.equal(r.context.currentCloudSyncStatus,'synced');
  assert.equal(cloud.row.data.dailyNotes[0].text, dailyNotes[0].text);
});

test('cloud-only changes download and apply while preserving the compatible JSON format',async()=>{
  const r=runtime();const original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  cloud.row.data.accounts[0].balance=750;cloud.row.updated_at='2026-10-22T00:00:00Z';
  cloud.row.data.dailyNotes=[{id:'2026-10-21',text:'<img src=x onerror="window.executed=true"> 🙂'}];
  await r.context.syncCloudData();assert.equal(r.run('state.accounts[0].balance'),750);
  assert.equal(r.run('state.dailyNotes[0].text'),cloud.row.data.dailyNotes[0].text);
  assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);assert.equal(r.context.currentCloudSyncStatus,'synced');
});

test('without an account-specific baseline, unequal copies open review without writing either copy',async()=>{
  const r=runtime(),before=r.storage.get('KaasiData');const remote=JSON.parse(before);remote.accounts[0].balance=444;
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});
  // Legacy metadata from another account is deliberately not trusted.
  r.storage.set('kaasi_synced_state_hash',r.context.generateDataHash(before));r.storage.set('lastSyncedCloudUpdatedAt',cloud.row.updated_at);
  await r.context.syncCloudData();assert.equal(r.element('#cloudSyncModal').style.display,'block');
  assert.equal(r.storage.get('KaasiData'),before);assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
  assert.equal(r.element('#cloudSyncChangedCount').textContent,'1');
});

test('first Sync recognizes equal copies despite object-key ordering without uploading',async()=>{
  const r=runtime();const local=JSON.parse(r.storage.get('KaasiData'));const reversed=Object.fromEntries(Object.entries(local).reverse());
  const cloud=syncCloud(r,{data:reversed,updated_at:'2026-10-21T00:00:00Z'});
  await r.context.syncCloudData();assert.equal(r.context.currentCloudSyncStatus,'synced');
  assert.ok(r.context.cloudSyncBaseline('sync-user'));assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
});

test('both-changed status survives local edits and review replacement requires explicit confirmation',async()=>{
  const r=runtime();const original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
  await r.context.refreshCloudSyncStatus();await r.run('state.accounts[0].balance=800;saveData();');
  assert.equal(r.context.currentCloudSyncStatus,'conflict');
  await r.context.syncCloudData();r.context.chooseCloudSyncCopy('local');
  assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
  await cloud.confirm();assert.equal(cloud.row.data.accounts[0].balance,800);
  assert.equal(r.element('#cloudSyncModal').style.display,'none');
});

test('review rejects a local change made after comparison without replacing cloud',async()=>{
  const r=runtime();const remote=JSON.parse(r.storage.get('KaasiData'));remote.accounts[0].balance=444;
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});
  await r.context.syncCloudData();r.context.chooseCloudSyncCopy('local');
  await r.run('state.accounts[0].balance=999;saveData();');await cloud.confirm();
  assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);assert.equal(cloud.row.data.accounts[0].balance,444);
  assert.ok(r.notices.some(([m])=>m.includes('Local data changed')));
});

test('review rejects an account switch and cloud edits after comparison',async()=>{
  const r=runtime();const before=r.storage.get('KaasiData'),remote=JSON.parse(before);remote.accounts[0].balance=444;
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});
  await r.context.syncCloudData();r.context.chooseCloudSyncCopy('cloud');
  cloud.row.updated_at='2026-10-22T00:00:00Z';await cloud.confirm();assert.equal(r.storage.get('KaasiData'),before);
  r.run('supabaseUser={id:"other-user"};');r.context.chooseCloudSyncCopy('local');await cloud.confirm();
  assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);assert.equal(r.storage.get('KaasiData'),before);
});

test('conditional upload cannot overwrite a cloud change between check and write',async()=>{
  const r=runtime();const remote=JSON.parse(r.storage.get('KaasiData'));const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  await r.run('state.accounts[0].balance=900;saveData();');
  cloud.beforeWrite=()=>{cloud.row.updated_at='2026-10-22T00:00:00Z';cloud.row.data.accounts[0].balance=500;};
  await r.context.syncCloudData();assert.equal(cloud.row.data.accounts[0].balance,500);
  assert.equal(r.run('state.accounts[0].balance'),900);assert.ok(r.notices.some(([m])=>m.includes('Nothing was overwritten')));
  assert.equal(r.context.cloudSyncBaseline('sync-user').updatedAt,'2026-10-21T00:00:00Z');
});

test('first-upload collision preserves the existing cloud row',async()=>{
  const r=runtime();const cloud=syncCloud(r,null);
  cloud.beforeWrite=()=>{cloud.row={data:{keep:true},updated_at:'2026-10-22T00:00:00Z'};};
  await r.context.syncCloudData();assert.equal(cloud.row.data.keep,true);assert.equal(r.context.cloudSyncBaseline('sync-user'),null);
});

test('local edits during cloud download prevent replacement',async()=>{
  const r=runtime();const original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  cloud.row.data.accounts[0].balance=500;cloud.row.updated_at='2026-10-22T00:00:00Z';
  cloud.beforeRead=async call=>{if(call.fields.includes('data'))await r.run('state.accounts[0].balance=600;saveData();');};
  await r.context.syncCloudData();assert.equal(r.run('state.accounts[0].balance'),600);
  assert.ok(r.notices.some(([m])=>m.includes('Local data changed')));
});

test('failed downloads, invalid backups, and failed local writes preserve saved data',async()=>{
  for(const failure of ['network','invalid','storage']){
    const r=runtime();const before=r.storage.get('KaasiData'),original=JSON.parse(before);
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
    cloud.row.updated_at='2026-10-22T00:00:00Z';cloud.row.data.accounts[0].balance=500;
    if(failure==='network')cloud.error={message:'Network failed'};
    if(failure==='invalid')cloud.row.data.transactions=null;
    if(failure==='storage')r.localStorage.failMain=true;
    await r.context.syncCloudData();assert.equal(r.storage.get('KaasiData'),before,failure);
    assert.equal(r.context.cloudSyncBaseline('sync-user').updatedAt,'2026-10-21T00:00:00Z');
  }
});

test('offline status is unknown and Sync does not upload or download',async()=>{
  const r=runtime();const cloud=syncCloud(r,null);r.context.navigator.onLine=false;
  await r.context.refreshCloudSyncStatus();assert.equal(r.context.currentCloudSyncStatus,'unknown');
  await r.context.syncCloudData();assert.equal(cloud.calls.length,0);
});

test('comparison hides milestone date differences and unknown objects without raw data',()=>{
  const r=runtime(),local=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(local));
  local.achievements={local_backup:{earnedAt:1000}}; remote.achievements={local_backup:{earnedAt:2000},future_award:{earnedAt:3000}};
  remote.futureSettings={secretStructure:{value:'example'}};
  const changes=r.context.cloudSyncDifferences(local,remote);
  assert.ok(!changes.some(row=>row.fields.some(field=>field.name==='achievementDate')));
  assert.ok(changes.some(row=>row.area==='Milestones' && row.kind==='Only in cloud'));
  r.context.reviewLocal=local;r.context.reviewRemote=remote;
  r.run('cloudSyncReview={userId:"sync-user",local:reviewLocal,cloud:reviewRemote};');r.context.renderCloudSyncReview();
  const textOf = node => (node.textContent || '') + (node.children || []).map(textOf).join('');
  assert.ok(!textOf(r.element('#cloudSyncDifferences')).includes('example'));
});

test('milestone dates and record order do not trigger a comparison, but other differences do',()=>{
  const r=runtime(),local=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(local));
  local.achievements={local_backup:{earnedAt:1000}}; remote.achievements={local_backup:{earnedAt:2000}};
  local.transactions=[{id:'a',amount:10},{id:'b',amount:20}];remote.transactions=[local.transactions[1],local.transactions[0]];
  assert.equal(r.context.cloudSyncDifferences(local,remote).length,0);
  assert.equal(r.context.cloudSyncEquivalentForReview(local,remote),true);
  remote.transactions[0]={...remote.transactions[0],amount:21};
  assert.equal(r.context.cloudSyncEquivalentForReview(local,remote),false);
  remote.transactions[0]={...remote.transactions[0],amount:20,extraFutureField:'retained'};
  assert.equal(r.context.cloudSyncEquivalentForReview(local,remote),false);
});

test('comparison describes debts, categories, settings and account names without exposing IDs',()=>{
  const r=runtime(),local=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(local));
  local.debts=[{id:'private-debt-id',who:'Aiya',why:'Lunch',amount:50}];remote.debts=[];
  local.categories=['Food'];remote.categories=['Travel'];
  local.settings.showCcDashboardSection=true;remote.settings.showCcDashboardSection=false;
  local.transactions=[{id:'entry',description:'Lunch',account:'cash',amount:10}];
  remote.transactions=[{...local.transactions[0],account:'bank_1'}];
  r.context.reviewLocal=local;r.context.reviewRemote=remote;
  r.run('cloudSyncReview={userId:"sync-user",local:reviewLocal,cloud:reviewRemote};');r.context.renderCloudSyncReview();
  const textOf=node=>(node.textContent||'')+(node.children||[]).map(textOf).join('');
  const text=textOf(r.element('#cloudSyncDifferences'));
  assert.match(text,/Aiya · Lunch/);assert.match(text,/Food/);assert.match(text,/Travel/);assert.match(text,/Credit card on dashboard/);
  assert.doesNotMatch(text,/private-debt-id|bank_1|showCcDashboardSection/);
});

test('conflict involving only milestone dates applies the verified cloud copy without prompting',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  original.achievements={local_backup:{earnedAt:1000}};
  r.run('state.achievements={local_backup:{earnedAt:1000}};'); await r.run('saveData();');
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  await r.run('state.achievements.local_backup.earnedAt=2000;saveData();');
  cloud.row.data.achievements.local_backup.earnedAt=3000;cloud.row.updated_at='2026-10-22T00:00:00Z';
  await r.context.syncCloudData();
  assert.equal(r.run('state.achievements.local_backup.earnedAt'),3000);
  assert.notEqual(r.element('#cloudSyncModal').style.display,'block');
  assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
});

test('comparison labels missing records accurately, redacts security values, and paginates safely',async()=>{
  const r=runtime();const local=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(local));
  local.transactions=Array.from({length:31},(_,i)=>({id:`local_${i}`,amount:1,description:'<img src=x onerror=alert(1)>',date:'2026-10-21',type:'expense',account:'cash',category:'Other',timestamp:i}));
  remote.transactions=[{...local.transactions[0],id:'remote_1'}];
  local.settings.appPin={enabled:true,pin:'private-pin-hash',answer:'private-answer-hash'};
  const changes=r.context.cloudSyncDifferences(local,remote);
  assert.equal(changes.filter(c=>c.area==='Transactions' && c.kind==='Only on this device').length,31);
  assert.equal(changes.filter(c=>c.area==='Transactions' && c.kind==='Only in cloud').length,1);
  assert.ok(!JSON.stringify(changes).includes('private-pin-hash'));assert.ok(!JSON.stringify(changes).includes('private-answer-hash'));
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});
  r.context.reviewLocal=local;r.context.reviewRemote=remote;
  r.run('cloudSyncReview={userId:"sync-user",local:reviewLocal,cloud:reviewRemote};');
  r.context.renderCloudSyncReview();assert.equal(r.element('#cloudSyncDifferences').children.length,25);
  assert.equal(r.element('#cloudSyncPage').textContent,'1 / 2');
  const first=r.element('#cloudSyncDifferences').children[0];const title=first.children[0].children[0];assert.match(title.textContent,/<img/);assert.equal(title.innerHTML,'');
  assert.match(first.children[1].children[0].textContent,/1\.00/);assert.equal(first.children[2].children[0].textContent,'—');
  r.element('#cloudSyncNext').onclick();assert.equal(r.element('#cloudSyncPage').textContent,'2 / 2');
  const remoteRow=r.element('#cloudSyncDifferences').children.find(row=>row.children[1]?.children[0]?.textContent==='—');
  assert.match(remoteRow.children[2].children[0].textContent,/1\.00/);assert.equal(cloud.calls.length,0);
});

test('long comparison descriptions and values stay complete, escaped, and separate from dates',()=>{
  const r=runtime();const local=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(local));
  const description='<img src=x onerror=alert(1)> '+ 'Long household grocery description. '.repeat(100);
  const entry={id:'long-description',amount:2000,description,date:'2026-10-22',type:'expense',account:'cash',category:'Groceries',timestamp:1};
  local.transactions=[entry];remote.transactions=[{...entry,description:description+'Extra cloud note.',amount:1500}];
  r.context.reviewLocal=local;r.context.reviewRemote=remote;
  r.run('cloudSyncReview={userId:"sync-user",local:reviewLocal,cloud:reviewRemote};');
  r.context.renderCloudSyncReview();
  const row=r.element('#cloudSyncDifferences').children[0];
  const title=row.children[0].children[0],toggle=row.children[0].children[1];
  assert.equal(title.textContent,description.trim());assert.equal(title.innerHTML,'');assert.equal(toggle.textContent,'Show More');
  assert.match(row.children[0].children[2].textContent,/22/);
  assert.equal(row.children[1].children[0].children[0].textContent,'2,000.00');
  assert.equal(row.children[2].children[0].children[0].textContent,'1,500.00');
  assert.equal(row.children[1].children.length,1);assert.equal(row.children[2].children.length,1);
  assert.match(row.children[0].children[2].textContent,/Description Changed/);
  const detailRow=r.element('#cloudSyncDifferences').children[1];assert.equal(detailRow.hidden,true);
  assert.equal(detailRow.children[0].getAttribute('colspan'),'3');
  toggle.onclick();assert.equal(detailRow.hidden,false);assert.equal(toggle.getAttribute('aria-expanded'),'true');
  assert.equal(toggle.textContent,'Show Less');
  const sections=detailRow.children[0].children[0].children;
  assert.equal(sections.length,2);assert.equal(sections[0].children[1].textContent,description);
  assert.equal(sections[0].children[0].textContent,'This Device · Description');
  assert.equal(sections[1].children[1].textContent,description+'Extra cloud note.');
  toggle.onclick();assert.equal(detailRow.hidden,true);assert.equal(toggle.textContent,'Show More');
  assert.equal(local.transactions[0].description,description);assert.equal(remote.transactions[0].description,description+'Extra cloud note.');
  local.transactions[0].description='Lunch';remote.transactions[0].description='Lunch with team';remote.transactions[0].amount=2000;
  r.context.renderCloudSyncReview();
  const descriptionOnly=r.element('#cloudSyncDifferences').children[0],descriptionDetails=r.element('#cloudSyncDifferences').children[1];
  assert.equal(descriptionOnly.children[1].textContent,'—');assert.equal(descriptionOnly.children[2].textContent,'—');
  assert.match(descriptionOnly.children[0].children[2].textContent,/Description Changed/);
  descriptionOnly.children[0].children[1].onclick();assert.equal(descriptionDetails.hidden,false);
  const wording=descriptionDetails.children[0].children[0].children;
  assert.equal(wording[0].children[1].textContent,'Lunch');assert.equal(wording[1].children[1].textContent,'Lunch with team');
});

test('single cloud shortcut uses upload/download/conflict colours and local shortcuts remain available',()=>{
  const r=runtime();r.context.updateHeaderShortcutButtons=vm.runInContext('updateHeaderShortcutButtons',r.context);
  // runtime substitutes a rendering stub; load the actual function for this UI check.
  const source=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  vm.runInContext(source.slice(source.indexOf('function updateHeaderShortcutButtons()'),source.indexOf('let lastCloudSyncTimeString')),r.context);
  r.element('#shortcutCloud').checked=true;r.element('#shortcutCloud').disabled=false;
  for(const [status,colour] of [['local_newer','pulse-orange'],['cloud_newer','pulse-green'],['conflict','pulse-sync-conflict']]){
    r.element('#syncCloudBtn').classList.add('pulse-orange','pulse-green','pulse-sync-conflict');
    r.context.currentCloudSyncStatus=status;r.context.updateHeaderShortcutButtons();
    assert.equal(r.element('#headerBackupBtn').classList.contains(colour),true);
    assert.equal(r.element('#mobileSyncBtn').classList.contains(colour),true);
    assert.equal(r.element('#mobileSyncBtn').hidden,false);
    assert.equal(r.element('#mobileSyncBtn').onclick,r.context.syncCloudData);
    assert.equal(r.element('#mobileMenuIcon').classList.contains(colour),false);
    for(const pulse of ['pulse-orange','pulse-green','pulse-sync-conflict']) assert.equal(r.element('#syncCloudBtn').classList.contains(pulse),false);
    assert.match(r.element('#headerBackupBtn').dataset.tooltip,/Ctrl\+S/);
    assert.equal(r.element('#headerRestoreBtn').hidden,true);assert.equal(r.element('#headerBackupBtn').onclick,r.context.syncCloudData);
  }
  r.run('cloudSyncBusy=true');r.context.updateHeaderShortcutButtons();
  assert.match(r.element('#headerBackupBtn').innerHTML,/fa-spin/);
  assert.match(r.element('#mobileSyncBtn').innerHTML,/fa-spin/);
  assert.equal(r.element('#mobileSyncBtn').getAttribute('aria-busy'),'true');
  assert.equal(r.element('#headerBackupBtn').disabled,true);
  r.run('cloudSyncBusy=false');r.context.updateHeaderShortcutButtons();
  assert.doesNotMatch(r.element('#headerBackupBtn').innerHTML,/fa-spin/);
  assert.doesNotMatch(r.element('#mobileSyncBtn').innerHTML,/fa-spin/);
  assert.equal(r.element('#mobileSyncBtn').getAttribute('aria-busy'),'false');
  r.context.navigator.onLine=false;r.context.updateHeaderShortcutButtons();
  for(const id of ['#mobileSyncBtn','#headerCloudSyncBtn']) {
    assert.equal(r.element(id).classList.contains('sync-offline-pulse'),true);
    assert.equal(r.element(id).classList.contains('pulse-sync-conflict'),false);
  }
  assert.equal(r.element('#syncCloudBtn').classList.contains('sync-offline-pulse'),false);
  r.context.navigator.onLine=true;r.context.updateHeaderShortcutButtons();
  for(const id of ['#mobileSyncBtn','#headerCloudSyncBtn'])assert.equal(r.element(id).classList.contains('sync-offline-pulse'),false);
  r.element('#shortcutCloud').checked=false;r.context.updateHeaderShortcutButtons();
  assert.equal(r.element('#headerRestoreBtn').hidden,false);assert.equal(r.element('#headerBackupBtn').onclick,r.context.exportData);
  assert.equal(r.element('#mobileSyncBtn').hidden,true);
});

test('YTD totals include this year through today and exclude future and prior-year entries',()=>{
  const r=runtime();
  const year=new Date().getFullYear();
  const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
  const futureDate=`${tomorrow.getFullYear()}-${String(tomorrow.getMonth()+1).padStart(2,'0')}-${String(tomorrow.getDate()).padStart(2,'0')}`;
  r.run(`state.transactions=[
    {type:'income',amount:100,date:'${year}-01-01'},
    {type:'expense',amount:25,category:'Other',date:'${year}-01-01'},
    {type:'income',amount:900,date:'${year+1}-01-01'},
    {type:'income',amount:800,date:'${futureDate}'},
    {type:'expense',amount:700,category:'Other',date:'${year-1}-12-31'}
  ];`);
  r.context.renderYearlyAndQuickStats();
  const output=r.element('#yearlyTotals').innerHTML;
  assert.match(output,/YTD Earned/);
  assert.match(output,/100\.00/);
  assert.match(output,/25\.00/);
  assert.doesNotMatch(output,/900\.00|800\.00|700\.00/);
});

test('cloud backup times use calendar-relative days and readable local times',()=>{
  const r=runtime(),format=(date,now)=>r.context.formatCloudBackupTime(date.toISOString(),now).replace(/\s+/g,' ');
  assert.equal(format(new Date(2026,9,23,19,30),new Date(2026,9,23,20,0)),'Today at 7:30 PM');
  assert.equal(format(new Date(2026,9,22,19,30),new Date(2026,9,23,0,5)),'Yesterday at 7:30 PM');
  assert.equal(format(new Date(2026,11,31,23,59),new Date(2027,0,1,0,5)),'Yesterday at 11:59 PM');
  assert.equal(format(new Date(2026,9,20,7,5),new Date(2026,9,23,12,0)),'20 Oct at 7:05 AM');
  assert.equal(format(new Date(2025,9,20,7,5),new Date(2026,9,23,12,0)),'20 Oct 2025 at 7:05 AM');
  assert.equal(r.context.formatCloudBackupTime('invalid'),'Unavailable');
});

test('debt and receivable shortcuts distinguish Shift and respect input and dialog guards',()=>{
  const r=runtime(),calls=[];
  for(const id of ['addDebtBtn','viewDebtsBtn','addReceivableBtn','viewReceivablesBtn'])r.element('#'+id).click=()=>calls.push(id);
  const press=(key,shiftKey=false,extra={})=>r.context.handleKeyboardShortcuts({key,shiftKey,ctrlKey:false,altKey:false,metaKey:false,preventDefault(){},...extra});
  press('d');press('D',true);press('r');press('R',true);
  assert.deepEqual(calls,['addDebtBtn','viewDebtsBtn','addReceivableBtn','viewReceivablesBtn']);
  r.context.document.activeElement.tagName='INPUT';press('d');press('R',true);
  r.context.document.activeElement.tagName='DIV';r.context.topVisibleModal=()=>({id:'formModal'});press('r');
  assert.equal(calls.length,4);
});

test('Ctrl+S syncs and Ctrl+E/I remain local in either dashboard mode, with input and lock guards',()=>{
  const r=runtime(),calls=[];
  r.context.syncCloudData=()=>calls.push('sync');r.context.exportData=()=>calls.push('export');r.context.triggerDataImport=()=>calls.push('import');
  const press=(key,extra={})=>{let prevented=false;r.context.handleKeyboardShortcuts({key,ctrlKey:true,altKey:false,metaKey:false,shiftKey:false,repeat:false,preventDefault(){prevented=true;},...extra});return prevented;};
  for(const mode of [false,true]){
    r.element('#shortcutCloud').checked=mode;r.element('#shortcutCloud').disabled=false;
    for(const key of ['s','e','i'])assert.equal(press(key),true);
  }
  assert.deepEqual(calls,['sync','export','import','sync','export','import']);calls.length=0;
  assert.equal(press('s',{repeat:true}),true);assert.equal(press('S',{shiftKey:true}),false);
  r.context.document.activeElement.tagName='INPUT';assert.equal(press('s'),true);press('e');press('i');
  r.context.document.activeElement.tagName='DIV';
  r.run('state.settings.appPin={enabled:true,pin:"hash"};');r.context.showPinLockScreen();
  for(const key of ['s','e','i'])assert.equal(press(key),true);
  assert.deepEqual(calls,[]);
});

test('focus checks transfer metadata only; account changes clear the previous comparison',async()=>{
  const r=runtime();const original=JSON.parse(r.storage.get('KaasiData'));const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});
  r.context.uiInitialized=true;r.context.document.visibilityState='visible';
  await cloud.baseline();
  await r.context.checkVisibleCloudSync();
  assert.equal(cloud.calls.length,0);
  r.run('lastVerifiedCloudCheck.at = Date.now() - 30001');
  await r.context.checkVisibleCloudSync();
  assert.equal(cloud.calls.length,1);assert.equal(cloud.calls[0].fields,'updated_at');
  assert.equal(cloud.calls[0].type,'read');
  r.context.reviewLocal=original;r.run('cloudSyncReview={userId:"sync-user",local:reviewLocal,cloud:reviewLocal};');
  r.context.renderCloudSyncReview();r.element('#cloudSyncModal').style.display='block';
  r.context.resetCloudSyncAccount({id:'different-user'});
  assert.equal(r.element('#cloudSyncDifferences').children.length,0);
  assert.equal(r.element('#cloudSyncModal').style.display,'none');assert.equal(r.run('cloudSyncReview'),null);
});

function enableAutomaticSync(r) {
  r.context.uiInitialized=true;r.context.document.visibilityState='visible';
}

test('paused sync persists a device-only setting and polls metadata without transferring data',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.context.pauseAutomaticSync();await r.run('state.accounts[0].balance=800;saveData();');
  cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
  await r.context.runAutomaticCloudSync();
  assert.equal(r.storage.get('kaasi_auto_sync_paused'),'true');assert.equal(r.context.cloudSyncStatusText(),'Sync Paused');
  assert.ok(cloud.calls.every(c=>c.type==='read'&&c.fields==='updated_at'));
  assert.equal(r.run('state.accounts[0].balance'),800);assert.equal(cloud.row.data.accounts[0].balance,700);
  r.context.updateSyncPauseControls();
  assert.match(r.element('#pausedSyncWarning').textContent,/different changes/);
  assert.equal(r.run('portableKaasiData(state).kaasi_auto_sync_paused'),undefined);
});

test('local import pauses before replacement and cannot overlap a running transfer',async()=>{
  const r=runtime();r.context.initializeUI=()=>{};
  const candidate=JSON.parse(r.storage.get('KaasiData'));candidate.accounts[0].balance=300;
  r.run('cloudSyncBusy=true');await assert.rejects(r.context.applyImportedData(candidate),/Sync is running/);
  assert.equal(r.run('state.accounts[0].balance'),1000);r.run('cloudSyncBusy=false');
  const replace=r.context.KaasiStorage.replace.bind(r.context.KaasiStorage);
  r.context.KaasiStorage.replace=async(...args)=>{assert.equal(r.storage.get('kaasi_auto_sync_paused'),'true');return replace(...args);};
  await r.context.applyImportedData(candidate);assert.equal(r.run('state.accounts[0].balance'),300);
  assert.equal(r.context.automaticSyncPaused(),true);
});

test('resume compares differing copies even when the cloud baseline has not changed',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.context.pauseAutomaticSync();await r.run('state.accounts[0].balance=800;saveData();');
  await r.context.syncCloudData({resume:true});assert.equal(r.element('#cloudSyncModal').style.display,'block');
  assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);assert.equal(r.context.automaticSyncPaused(),true);
  r.context.chooseCloudSyncCopy('local');assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
  await cloud.confirm();assert.equal(cloud.row.data.accounts[0].balance,800);assert.equal(r.context.automaticSyncPaused(),false);
});

test('manual cloud upload and restore confirm replacement and keep automatic sync paused',async()=>{
  for(const which of ['local','cloud']){
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
    await r.context.pauseAutomaticSync();await r.run('state.accounts[0].balance=800;saveData();');
    await r.context.manualCloudTransfer(which);assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
    assert.equal(r.run('state.accounts[0].balance'),800);
    await r.context.runAutomaticCloudSync(); // Metadata checks must not invalidate the pending confirmation.
    await cloud.confirm();assert.equal(r.context.automaticSyncPaused(),true);
    assert.equal(which==='local'?cloud.row.data.accounts[0].balance:r.run('state.accounts[0].balance'),which==='local'?800:1000);
  }
});

test('resume equal copies clears the pause without uploading and empty-cloud resume requires confirmation',async()=>{
  for(const empty of [false,true]){
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,empty?null:{data:original,updated_at:'2026-10-21T00:00:00Z'});enableAutomaticSync(r);
    await r.context.pauseAutomaticSync();await r.context.syncCloudData({resume:true});
    assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
    if(empty){assert.equal(r.context.automaticSyncPaused(),true);await cloud.confirm();}
    assert.equal(r.context.automaticSyncPaused(),false);
  }
});

test('rejected account edits never leak into memory or a later financial save',async()=>{
  const r=runtime();r.context.renderSettingsForm=()=>{};
  const accounts=JSON.parse(r.run('JSON.stringify(state.accounts)')),values={};
  for(const account of accounts){values['accountName_'+account.id]=account.name;values['accountBalance_'+account.id]=String(account.balance);}
  values.accountBalance_cash='900';values['accountName_'+accounts[1].id]='';
  await r.context.handleManageAccountsSubmit({preventDefault(){},target:{values}});
  assert.equal(r.run('state.accounts[0].balance'),1000);
  await r.run('saveData()');assert.equal(JSON.parse(r.storage.get('KaasiData')).accounts[0].balance,1000);
});

test('a different empty cloud identity requires explicit association before automatic upload',async()=>{
  const r=runtime();r.run('supabaseUser={id:"previous-user"}');
  await r.context.recordCloudSync('previous-user',JSON.parse(r.storage.get('KaasiData')),'2026-10-21T00:00:00Z',false);
  const cloud=syncCloud(r,null);enableAutomaticSync(r);
  await r.context.runAutomaticCloudSync();assert.equal(cloud.calls.filter(c=>c.type==='insert').length,0);
  assert.equal(r.element('#cloudAccountModal').style.display,'block');
  await accountAction(r,'Create Backup');assert.equal(cloud.row.data.accounts[0].balance,1000);assert.equal(r.storage.get('kaasi_cloud_data_owner'),'sync-user');
  cloud.calls.length=0;await r.context.runAutomaticCloudSync();assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
});

test('returning to an earlier account cannot silently upload another account\'s local changes',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  r.storage.set('kaasi_cloud_data_owner','different-user');await r.run('state.accounts[0].balance=800;saveData();');
  await r.context.runAutomaticCloudSync();assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);assert.equal(r.element('#cloudAccountModal').style.display,'block');
});

async function accountAction(r, text) {
  const button=r.element('#cloudAccountActions').children.find(item=>item.textContent===text);
  assert.ok(button,`Missing account action: ${text}`);
  await button.onclick();
}

test('unknown and different owners gate automatic, manual, paused and replacement paths even with an old matching baseline',async()=>{
  for(const owner of [null,'another-user'])for(const action of ['automatic','manual','upload','restore','resume']){
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
    if(owner)r.storage.set('kaasi_cloud_data_owner',owner);else r.storage.delete('kaasi_cloud_data_owner');
    const before=r.storage.get('KaasiData');
    if(action==='automatic')await r.context.runAutomaticCloudSync();
    else if(action==='manual')await r.context.syncCloudData();
    else if(action==='resume'){await r.context.pauseAutomaticSync();await r.context.syncCloudData({resume:true});}
    else await r.context.manualCloudTransfer(action==='upload'?'local':'cloud');
    assert.equal(r.element('#cloudAccountModal').style.display,'block',owner+':'+action);
    assert.equal(r.storage.get('KaasiData'),before);assert.equal(cloud.calls.some(c=>c.type!=='read'),false);
    assert.equal(r.storage.get('kaasi_cloud_data_owner')??null,owner);
  }
});

test('account replacement needs a second choice, exports the displaced copy and retains unknown fields and historical IDs',async()=>{
  for(const side of ['cloud','local']){
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    original.futureField={keep:true};original.transactions=[{id:'legacy-123',type:'expense',account:'cash',category:'Other',description:'Historical record',amount:5,date:'2026-10-20',timestamp:1,unknown:'retained'}];
    await r.run('saveData('+JSON.stringify(original)+');');
    const remote=JSON.parse(JSON.stringify(original));remote.accounts[0].balance=700;
    const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});r.storage.set('kaasi_cloud_data_owner','previous-user');
    const backups=[];r.context.downloadKaasiSnapshot=value=>backups.push(JSON.parse(JSON.stringify(value)));
    await r.context.syncCloudData();
    const label=side==='cloud'?'Keep Account Copy':'Keep Device Copy';await accountAction(r,label);
    assert.equal(cloud.calls.some(c=>c.type!=='read'),false);assert.equal(r.run('state.accounts[0].balance'),1000);
    await r.element('#cloudAccountDownload').onclick();
    assert.equal(backups[0].accounts[0].balance,side==='cloud'?1000:700);
    await cloud.confirm();
    const selected=side==='cloud'?JSON.parse(r.storage.get('KaasiData')):cloud.row.data;
    assert.equal(selected.accounts[0].balance,side==='cloud'?700:1000);
    assert.equal(selected.futureField.keep,true);assert.equal(selected.transactions[0].id,'legacy-123');assert.equal(selected.transactions[0].unknown,'retained');
    assert.equal(r.storage.get('kaasi_cloud_data_owner'),'sync-user');assert.equal(r.element('#cloudAccountModal').style.display,'none');
  }
});

test('closing an account choice never authorizes retries, and compare actions go directly to replacement confirmation',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(original));remote.accounts[0].balance=500;
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});r.storage.delete('kaasi_cloud_data_owner');enableAutomaticSync(r);
  await r.context.runAutomaticCloudSync();r.context.closeModal('cloudAccountModal');
  await r.context.runAutomaticCloudSync();await r.context.refreshCloudSyncStatus();
  assert.equal(cloud.calls.some(c=>c.type!=='read'),false);assert.equal(r.run('state.accounts[0].balance'),1000);
  await r.context.syncCloudData();r.element('#cloudAccountCompare').onclick();
  assert.equal(r.element('#cloudSyncModal').style.display,'block');r.context.chooseCloudSyncCopy('cloud');
  assert.equal(typeof cloud.confirm,'function');
  assert.equal(cloud.confirmTitle,'Replace This Device’s Data?');assert.equal(cloud.confirmLabel,'Replace Device Data');
  assert.equal(r.element('#cloudSyncModal').style.display,'block');
  assert.equal(r.element('#cloudAccountTitle').textContent,'Use this account?');
  assert.equal(r.run('state.accounts[0].balance'),1000);assert.equal(cloud.calls.some(c=>c.type!=='read'),false);
  const moves=[];r.context.history.state={openModals:['settingsModal','cloudAccountModal','cloudSyncModal','confirmationModal']};r.context.history.go=delta=>moves.push(delta);
  await cloud.confirm();assert.deepEqual(moves,[-3]);assert.equal(r.run('state.accounts[0].balance'),500);
});

test('stale account choices reject local, cloud, owner and sign-in changes before replacing either copy',async()=>{
  for(const race of ['local','cloud','owner','account','away-and-back','offline']){
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(original));remote.accounts[0].balance=500;
    const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});r.storage.set('kaasi_cloud_data_owner','previous-user');
    await r.context.syncCloudData();await accountAction(r,'Keep Device Copy');
    if(race==='local')await r.run('state.accounts[0].balance=800;saveData();');
    if(race==='cloud')cloud.row.updated_at='2026-10-22T00:00:00Z';
    if(race==='owner')r.storage.set('kaasi_cloud_data_owner','third-user');
    if(race==='account')r.run('supabaseUser={id:"third-user"}');
    if(race==='away-and-back'){r.context.resetCloudSyncAccount({id:'third-user'});r.context.resetCloudSyncAccount({id:'sync-user'});}
    if(race==='offline')r.context.navigator.onLine=false;
    const before=r.storage.get('KaasiData');await cloud.confirm();
    assert.equal(r.storage.get('KaasiData'),before,race);assert.equal(cloud.row.data.accounts[0].balance,500,race);
    assert.notEqual(r.storage.get('kaasi_cloud_data_owner'),'sync-user',race);
  }
});

test('signing out from the account choice retains both copies and the device ownership marker',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});r.storage.set('kaasi_cloud_data_owner','previous-user');
  r.context.testClient.auth={signOut:async()=>({error:null})};r.context.updateSupabaseUI=user=>r.context.resetCloudSyncAccount(user);
  const before=r.storage.get('KaasiData');await r.context.syncCloudData();await r.element('#cloudAccountSignOut').onclick();
  assert.equal(r.run('supabaseUser'),null);assert.equal(r.storage.get('KaasiData'),before);
  assert.equal(r.storage.get('kaasi_cloud_data_owner'),'previous-user');assert.equal(cloud.calls.some(c=>c.type!=='read'),false);
});

test('same-account re-login keeps its association, and transfer primitives reject an unapproved owner',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();
  r.context.resetCloudSyncAccount(null);r.context.resetCloudSyncAccount({id:'sync-user'});
  await r.context.syncCloudData();assert.equal(r.context.currentCloudSyncStatus,'synced');assert.notEqual(r.element('#cloudAccountModal').style.display,'block');
  r.storage.set('kaasi_cloud_data_owner','previous-user');
  const saved=await r.context.KaasiStorage.snapshot();
  const local=r.context.portableKaasiData(saved);
  const context={userId:'sync-user',saved,local,cloud:local,revision:r.context.KaasiStorage.revision,hash:await r.context.KaasiStorage.digest(local),updatedAt:cloud.row.updated_at};
  await assert.rejects(r.context.uploadCloudSync(context),/Choose which data/);
  await assert.rejects(r.context.downloadCloudSync(context),/Choose which data/);
  assert.equal(cloud.calls.some(c=>c.type!=='read'),false);
});

test('timed-out requests abort the supported transport and late success is reconciled without duplicate upload',async()=>{
  const r=runtime();r.context.AbortController=AbortController;let signal;
  const pending=r.context.cloudSyncRequest({abortSignal(value){signal=value;return this;},maybeSingle:()=>new Promise(()=>{})});
  const rejected=assert.rejects(pending,/timed out/);r.timers.at(-1)();await rejected;assert.equal(signal.aborted,true);
  const original=JSON.parse(r.storage.get('KaasiData'));const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=800;saveData();');
  cloud.row.data=JSON.parse(r.storage.get('KaasiData'));cloud.row.updated_at='2026-10-22T00:00:00Z';
  await r.context.runAutomaticCloudSync();assert.equal(r.context.currentCloudSyncStatus,'synced');assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);
});

test('automatic saved edits upload silently; unchanged polling reads metadata only',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=900;saveData();');
  await r.timers.at(-1)();
  assert.equal(cloud.row.data.accounts[0].balance,900);assert.equal(r.context.currentCloudSyncStatus,'synced');
  assert.equal(r.notices.length,0);
  cloud.calls.length=0;await r.context.runAutomaticCloudSync();
  assert.equal(cloud.calls.length,1);assert.equal(cloud.calls[0].fields,'updated_at');
});

test('automatic cloud-only changes apply silently and retain a device reminder',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  r.storage.set('kaasi_subscription_reminder_gym','device-only');
  cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
  await r.context.runAutomaticCloudSync();
  assert.equal(r.run('state.accounts[0].balance'),700);assert.equal(r.storage.get('kaasi_subscription_reminder_gym'),'device-only');
  assert.equal(r.notices.length,0);assert.equal(r.context.currentCloudSyncStatus,'synced');
});

test('offline edits survive and reconnection uploads without a refresh',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  r.context.navigator.onLine=false;await r.run('state.accounts[0].balance=800;saveData();');
  await r.context.runAutomaticCloudSync();assert.equal(cloud.calls.length,0);
  r.context.navigator.onLine=true;
  for(const listener of r.windowEvents.get('online'))listener();
  await r.timers.at(-1)();assert.equal(cloud.row.data.accounts[0].balance,800);
});

test('automatic both-changed and missing-baseline cases prompt once without overwriting',async()=>{
  for(const baseline of [true,false]) {
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});
    if(baseline)await cloud.baseline();enableAutomaticSync(r);
    await r.run('state.accounts[0].balance=800;saveData();');
    cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
    await r.context.runAutomaticCloudSync();
    assert.equal(r.run('state.accounts[0].balance'),800);assert.equal(cloud.row.data.accounts[0].balance,700);
    assert.equal(cloud.calls.filter(c=>c.type!=='read').length,0);assert.equal(r.element('#cloudSyncModal').style.display,'block');
    assert.equal(r.context.cloudSyncStatusText(),'Review Changes');
    r.element('#cloudSyncModal').style.display='none';
    await r.context.runAutomaticCloudSync();assert.equal(r.element('#cloudSyncModal').style.display,'none');
    await r.context.syncCloudData();assert.equal(r.element('#cloudSyncModal').style.display,'block');
  }
});

async function returningSyncFixture() {
  const r=runtime(), c=r.context, content=r.element('#app-content'), overlay=r.element('#cloudRestoreOverlay');
  c.document.body.children=[content];
  overlay.hidden=true;
  const cloud=syncCloud(r,{data:c.KaasiStorage.current,updated_at:'2026-10-21T00:00:00Z'});
  await cloud.baseline();
  r.run('lastVerifiedCloudCheck.at = Date.now() - 30001');
  enableAutomaticSync(r);
  cloud.row.data.accounts[0].balance=700;
  cloud.row.updated_at='2026-10-22T00:00:00Z';
  const timers=new Map();
  c.setTimeout=(fn,delay)=>{timers.set(fn,delay);return fn;};
  c.clearTimeout=id=>timers.delete(id);
  c.checkAndTriggerBackupReminder=()=>{};
  c.executePreloaderSequence=()=>assert.fail('Return must not replay startup');
  return {r,c,content,overlay,cloud,timers};
}

async function batchSyncFixture() {
  const fixture=await returningSyncFixture();
  const {r,c}=fixture;
  c.structuredClone=structuredClone;
  r.run(fs.readFileSync(path.join(root,'js/batch-entry.js'),'utf8'));
  const modal=r.element('#batchEntryModal');
  modal.id='batchEntryModal';
  modal.style.display='block';
  c.document.querySelectorAll=selector=>selector==='.modal'?[modal]:[];
  c.getComputedStyle=element=>element.style;
  fixture.entries=['expense','income'].map((type,i)=>({
    id:r.run('generateId()'),type,date:'2026-10-20',description:'Test '+i,account:'cash',
    category:i?null:'Other',amount:i?100.25:40.10,timestamp:100+i
  }));
  return fixture;
}

test('batch preflight pulls cloud changes before a single atomic save and retries cannot duplicate rows',async()=>{
  const {r,c,cloud,entries}=await batchSyncFixture();
  await c.checkBatchSyncBeforeSave();
  assert.equal(c.KaasiStorage.current.accounts[0].balance,700);
  assert.ok(cloud.calls.every(call=>call.type==='read'));
  r.localStorage.failMain=true;
  await assert.rejects(c.saveTransactionBatch(entries),/not saved/);
  assert.equal(c.KaasiStorage.current.transactions.length,0);
  assert.equal(c.KaasiStorage.current.accounts[0].balance,700);
  r.localStorage.failMain=false;
  await c.checkBatchSyncBeforeSave();
  await c.saveTransactionBatch(entries);
  await c.saveTransactionBatch(entries);
  assert.equal(c.KaasiStorage.current.accounts[0].balance,760.15);
  assert.deepEqual(c.KaasiStorage.current.transactions.map(t=>t.id),entries.map(t=>t.id));
  await assert.rejects(c.saveTransactionBatch([entries[0],entries[0]]),/duplicate/);
  await assert.rejects(c.saveTransactionBatch([{...entries[0],amount:10}]),/already in use/);
  assert.equal(c.KaasiStorage.current.accounts[0].balance,760.15);
});

test('batch sync permits returns with the batch open but defers when another dialog is present',async()=>{
  for(const extra of [false,true]){
    const {c,r}=await batchSyncFixture();
    if(extra)c.document.querySelectorAll=()=>[r.element('#batchEntryModal'),{id:'confirmationModal',style:{display:'block'}}];
    await c.checkVisibleCloudSync();
    assert.equal(c.KaasiStorage.current.accounts[0].balance,extra?1000:700);
  }
});

test('batch preflight never overwrites conflicts or proceeds after failed checks',async()=>{
  for(const mode of ['conflict','network','revision','account','session']){
    const {r,c,cloud}=await batchSyncFixture();
    if(mode==='conflict')await r.run('state.accounts[0].balance=800;saveData()');
    if(mode==='network')cloud.error={message:'network failure'};
    if(mode==='revision')cloud.beforeRead=async call=>{if(call.fields!=='updated_at')cloud.row.updated_at='2026-10-23T00:00:00Z';};
    if(mode==='account')cloud.beforeRead=async()=>r.run('supabaseUser={id:"other-user"}');
    if(mode==='session')c.cloudSessionCheckPending=true;
    await assert.rejects(c.checkBatchSyncBeforeSave());
    assert.ok(cloud.calls.every(call=>call.type==='read'));
    assert.equal(c.KaasiStorage.current.accounts[0].balance,mode==='conflict'?800:1000);
    assert.equal(r.run('cloudRestoreInteractionLocked'),false);
  }
});

test('offline, local and paused batch saves stay local and invalid rows cannot partially commit',async()=>{
  for(const mode of ['offline','local','paused']){
    const {r,c,cloud,entries}=await batchSyncFixture();
    if(mode==='offline')c.navigator.onLine=false;
    if(mode==='local')r.run('supabaseUser=null');
    if(mode==='paused')r.storage.set('kaasi_auto_sync_paused','true');
    await c.checkBatchSyncBeforeSave();
    await assert.rejects(c.saveTransactionBatch([entries[0],{...entries[1],account:'missing'}]),/entry 2/);
    assert.equal(c.KaasiStorage.current.transactions.length,0);
    await c.saveTransactionBatch(entries);
    assert.equal(c.KaasiStorage.current.accounts[0].balance,1060.15);
    assert.equal(cloud.calls.length,0);
  }
});

test('return keeps checks quiet, delays the spinner, and locks only during the cloud commit',async()=>{
  for(const slow of [false,true]){
    const {r,c,content,overlay,cloud,timers}=await returningSyncFixture();
    const pending=c.checkVisibleCloudSync();
    assert.ok(!content.inert);
    assert.equal(overlay.hidden,true);
    assert.equal(c.checkVisibleCloudSync(),undefined);
    await Promise.resolve();
    const show=[...timers].find(([,delay])=>delay===1000)[0];
    assert.equal(c.cloudSyncIndicatorBusy(),false);
    if(slow){show();assert.equal(c.cloudSyncIndicatorBusy(),true);}
    const replace=c.KaasiStorage.replace.bind(c.KaasiStorage);
    c.KaasiStorage.replace=async(...args)=>{
      assert.equal(content.inert,true);
      assert.equal(overlay.hidden,true);
      return replace(...args);
    };
    await pending;
    assert.equal(r.run('state.accounts[0].balance'),700);
    assert.equal(timers.has(show),false);
    assert.equal(c.cloudSyncIndicatorBusy(),false);
    assert.equal(content.inert,false);
    assert.equal(overlay.hidden,true);
    const count=cloud.calls.length;
    r.run('automaticCloudSyncLastCheck = Date.now() - 10000');
    await c.checkVisibleCloudSync();
    assert.equal(cloud.calls.length,count);
    r.run('lastVerifiedCloudCheck.at = Date.now() - 30001');
    await c.checkVisibleCloudSync();
    assert.ok(cloud.calls.length > count);
  }
});

test('return sync refreshes saved data without saving or resetting either dashboard draft',async()=>{
  for(const type of ['expense','income','transfer']){
    const {r,c,content,cloud}=await returningSyncFixture();
    const values={transactionType:type,amount:'121.25',description:'Lunch',date:'2026-10-05',
      account:'cash',category:'Other',transferFrom:'bank_1',transferTo:'cash',transferFee:'12.50',
      ccAmount:'70.11',ccDescription:'Coffee',ccDate:'2026-10-11',ccPurchaseCategory:'Other'};
    for(const [id,value] of Object.entries(values)) r.element('#'+id).value=value;
    c.document.activeElement=r.element('#description');
    c.document.activeElement.form.id='transactionForm';
    c.document.activeElement.matches=()=>true;
    c.initializeUI=()=>{
      for(const id of Object.keys(values)){
        if(type==='transfer' && id==='account' || type!=='transfer' && id.startsWith('transfer') || type==='income' && id==='category') continue;
        r.element('#'+id).value='';
      }
    };
    const pending=c.checkVisibleCloudSync();
    assert.ok(!content.inert);
    await pending;
    assert.equal(content.inert,false);
    assert.equal(c.KaasiStorage.current.accounts[0].balance,700);
    assert.equal(c.KaasiStorage.current.transactions.length,0);
    assert.equal(c.KaasiStorage.current.creditCard.transactions.length,0);
    assert.ok(cloud.calls.every(call=>call.type==='read'));
    for(const [id,value] of Object.entries(values)) assert.equal(r.element('#'+id).value,value,id);
  }
});

test('return defers an impossible transfer instead of turning the draft into an expense',async()=>{
  const {r,c,cloud}=await returningSyncFixture();
  r.element('#transactionType').value='transfer';
  r.element('#amount').value='25';
  // Import restores missing default accounts. Hide them as Settings does.
  for(const account of cloud.row.data.accounts) account.hidden=account.id!=='cash';
  await c.checkVisibleCloudSync();
  assert.equal(c.KaasiStorage.current.accounts[0].balance,1000);
  assert.equal(r.element('#transactionType').value,'transfer');
  assert.equal(r.element('#amount').value,'25');
  assert.equal(r.run('cloudRestoreInteractionLocked'),false);
  assert.ok(r.notices.some(([message])=>message.includes('fewer than two')));
});

test('a removed card draft category needs an explicit choice even though categories are optional',async()=>{
  const r=runtime(), c=r.context, select=r.element('#ccPurchaseCategory');
  const form={values:{ccDescription:'Draft',ccAmount:'120',ccDate:'2026-10-21'},querySelector:()=>select};
  select.selectedOptions=[{dataset:{needsChoice:'true'}}];
  await c.handleCcTransactionSubmit({preventDefault(){},target:form});
  assert.equal(c.KaasiStorage.current.creditCard.transactions.length,0);
  assert.ok(r.notices.some(([message])=>message.includes('Uncategorized')));
});

test('a return never replaces saved edits, a changed remote revision or a draft edited during the check',async()=>{
  for(const mode of ['conflict','remote','typing','failed write']){
    const {r,c,cloud}=await returningSyncFixture();
    r.element('#description').value='Draft';
    if(mode==='conflict')await r.run('state.accounts[0].balance=800;saveData()');
    if(mode==='remote')cloud.beforeRead=async call=>{if(call.fields!=='updated_at')cloud.row.updated_at='2026-10-23T00:00:00Z';};
    if(mode==='typing')cloud.beforeRead=async()=>{
      r.element('#description').value='Still typing';
      for(const fn of r.documentEvents.get('input'))fn();
    };
    if(mode==='failed write')r.localStorage.failMain=true;
    await c.checkVisibleCloudSync();
    assert.equal(c.KaasiStorage.current.accounts[0].balance,mode==='conflict'?800:1000);
    assert.equal(r.element('#description').value,mode==='typing'?'Still typing':'Draft');
    assert.equal(cloud.row.data.accounts[0].balance,700);
    assert.equal(r.run('cloudRestoreInteractionLocked'),false);
  }
});

test('return leaves notes, open forms, offline and paused devices usable',async()=>{
  for(const id of ['note','modal','offline','paused']){
    const {r,c,content,overlay,cloud}=await returningSyncFixture();
    if(id==='offline')c.navigator.onLine=false;
    else if(id==='paused')r.storage.set('kaasi_auto_sync_paused','true');
    else if(id==='note')c.hasPendingInlineNote=()=>true;
    else if(id==='modal')c.document.querySelectorAll=()=>[r.element('#formModal')];
    const pending=c.checkVisibleCloudSync();
    assert.ok(!content.inert,id);
    await pending;
    assert.equal(overlay.hidden,true);
    assert.equal(r.run('state.accounts[0].balance'),1000,id);
    if(id==='offline')assert.equal(cloud.calls.length,0);
  }
});

test('return leaves the UI available on failure, lost connectivity or a subsequent PIN lock',async()=>{
  for(const mode of ['failure','offline','pin']){
    const {r,c,content,overlay,cloud}=await returningSyncFixture();
    if(mode==='failure')cloud.error={message:'unavailable'};
    if(mode==='offline')cloud.beforeRead=async()=>{
      c.navigator.onLine=false;
      for(const fn of r.windowEvents.get('offline'))fn();
      assert.ok(!content.inert);
    };
    const pending=c.checkVisibleCloudSync();
    if(mode==='pin')c.kaasiAppLocked=true;
    await pending;
    assert.ok(!content.inert);
    assert.equal(overlay.hidden,true);
    assert.equal(r.run('state.accounts[0].balance'),1000);
  }
});

test('subsequent PIN unlock checks immediately without a preloader',async()=>{
  const {c,content,cloud}=await returningSyncFixture();
  c.kaasiAppLocked=true;
  c.onAppUnlocked();
  assert.equal(content.inert,false);
  await Promise.resolve();
  assert.equal(cloud.calls.length,1);
});

test('automatic downloads defer for drafts, open modals, hidden tabs and input during requests',async()=>{
  for(const obstacle of ['draft','modal','hidden','typing']) {
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
    cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
    if(obstacle==='draft')r.element('#description').value='Unfinished expense';
    if(obstacle==='modal')r.context.document.querySelectorAll=()=>[{style:{}}];
    if(obstacle==='hidden')r.context.document.visibilityState='hidden';
    if(obstacle==='typing')cloud.beforeRead=async()=>{for(const listener of r.documentEvents.get('input'))listener();};
    await r.context.runAutomaticCloudSync();assert.equal(r.run('state.accounts[0].balance'),1000);
    r.element('#description').value='';r.context.document.querySelectorAll=()=>[];r.context.document.visibilityState='visible';cloud.beforeRead=null;
    await r.context.runAutomaticCloudSync();assert.equal(r.run('state.accounts[0].balance'),700);
  }
});

test('automatic conflict review waits for drafts, then can prompt again for a new cloud revision',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=800;saveData();');
  cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
  r.element('#description').value='Still typing';
  await r.context.runAutomaticCloudSync();assert.notEqual(r.element('#cloudSyncModal').style.display,'block');
  r.element('#description').value='';await r.context.runAutomaticCloudSync();assert.equal(r.element('#cloudSyncModal').style.display,'block');
  r.element('#cloudSyncModal').style.display='none';await r.context.runAutomaticCloudSync();assert.equal(r.element('#cloudSyncModal').style.display,'none');
  cloud.row.updated_at='2026-10-23T00:00:00Z';await r.context.runAutomaticCloudSync();assert.equal(r.element('#cloudSyncModal').style.display,'block');
});

test('unchanged copies show Up to Date even if the last successful sync was yesterday',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  r.storage.set('lastLocalCloudSync',String(Date.now()-86400000));
  await r.context.runAutomaticCloudSync();assert.equal(r.context.cloudSyncStatusText(),'Up to Date');
  r.context.navigator.onLine=false;assert.match(r.context.cloudSyncStatusText(),/Offline/);
});

test('automatic failure keeps saved edits, backs off and successfully retries',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=850;saveData();');cloud.error={message:'Network unavailable'};
  await r.context.runAutomaticCloudSync();
  assert.equal(r.run('state.accounts[0].balance'),850);assert.equal(r.run('automaticCloudSyncFailures'),1);assert.equal(r.notices.length,0);
  cloud.error=null;await r.context.runAutomaticCloudSync();assert.equal(cloud.row.data.accounts[0].balance,850);
  assert.equal(r.run('automaticCloudSyncFailures'),0);
});

test('automatic upload preserves an edit made in flight and queues the next snapshot',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=900;saveData();');
  cloud.beforeWrite=async()=>{cloud.beforeWrite=null;await r.run('state.accounts[0].balance=800;saveData();');};
  await r.context.runAutomaticCloudSync();
  assert.equal(cloud.row.data.accounts[0].balance,900);assert.equal(r.run('state.accounts[0].balance'),800);
  assert.equal(r.context.currentCloudSyncStatus,'local_newer');
  await r.timers.at(-1)();assert.equal(cloud.row.data.accounts[0].balance,800);
  assert.equal(r.context.currentCloudSyncStatus,'synced');
});

test('a competing cloud write rejects automatic upload and becomes review on retry',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=800;saveData();');
  cloud.beforeWrite=async()=>{cloud.beforeWrite=null;cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-23T00:00:00Z';};
  await r.context.runAutomaticCloudSync();await r.context.runAutomaticCloudSync();
  assert.equal(cloud.row.data.accounts[0].balance,700);assert.equal(r.run('state.accounts[0].balance'),800);
  assert.equal(r.context.currentCloudSyncStatus,'conflict');assert.equal(r.notices.length,0);
});

test('a failed automatic replacement releases input and retains the previous financial copy',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  r.context.document.body.children=[r.element('#app-content')];
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  cloud.row.data.accounts[0].balance=700;cloud.row.updated_at='2026-10-22T00:00:00Z';
  r.context.KaasiStorage.replace=async()=>{assert.equal(r.element('#app-content').inert,true);throw new Error('Write failed');};
  await r.context.runAutomaticCloudSync();
  assert.equal(r.element('#app-content').inert,false);assert.equal(r.run('state.accounts[0].balance'),1000);
  assert.equal(r.run('cloudSyncBusy'),false);
});

test('signed-out, locked and legacy devices do not run automatic transfers',async()=>{
  for(const disabled of ['signedout','locked','legacy']) {
    const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
    const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});enableAutomaticSync(r);
    if(disabled==='signedout')r.run('supabaseUser=null');
    if(disabled==='locked')r.context.isAppLocked=()=>true;
    if(disabled==='legacy')r.context.KaasiStorage.mode='legacy';
    await r.context.runAutomaticCloudSync();assert.equal(cloud.calls.length,0);
  }
});

test('request timeout releases the sync lock and does not mark an upload as synced',async()=>{
  const r=runtime(),original=JSON.parse(r.storage.get('KaasiData'));
  const cloud=syncCloud(r,{data:original,updated_at:'2026-10-21T00:00:00Z'});await cloud.baseline();enableAutomaticSync(r);
  await r.run('state.accounts[0].balance=850;saveData();');
  cloud.beforeRead=()=>new Promise(()=>{});
  const pending=r.context.runAutomaticCloudSync();
  for(let i=0;i<20&&!cloud.calls.length;i++)await new Promise(setImmediate);
  assert.equal(cloud.calls.length,1);r.timers.at(-1)();await pending;
  assert.equal(r.run('cloudSyncBusy'),false);assert.equal(r.run('state.accounts[0].balance'),850);
  assert.notEqual(r.context.currentCloudSyncStatus,'synced');assert.equal(cloud.row.data.accounts[0].balance,1000);
});

test('legacy mode cannot replace data without recovery protection',async()=>{
  const r=runtime();const original=JSON.parse(r.storage.get('KaasiData')),remote=JSON.parse(JSON.stringify(original));remote.accounts[0].balance=500;
  const cloud=syncCloud(r,{data:remote,updated_at:'2026-10-21T00:00:00Z'});
  await r.context.syncCloudData();
  r.context.KaasiStorage.mode='legacy';r.context.chooseCloudSyncCopy('cloud');await cloud.confirm();
  assert.equal(r.run('state.accounts[0].balance'),1000);assert.ok(r.notices.some(([m])=>m.includes('Complete the local storage upgrade')));
});

test('bulk CC payments use distinct UUIDs at the same time without purchase links', async () => {
  const r=runtime(); const openHistory=r.context.openCcHistoryModal; await seedCards(r);
  r.context.openModalHelper=()=>{};
  openHistory();
  r.context.ccSelectedItems=new Set(['c1','c2']);
  let submit;
  r.context.openFormModal=(title,html,callback)=>{submit=callback;};
  r.context.openBulkPayCcItemForm();
  r.run('Date.now=()=>1793491200000;Math.random=()=>0.123456789');
  await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'100',payAmount_c2:'100',logBulkCcPaymentAsExpense:'on',payCategory_c1:'Groceries',payCategory_c2:'Other'}}});
  assert.equal(r.run('state.transactions.length'),2);
  assert.equal(r.run('state.transactions.every(t=>!Object.hasOwn(t,"ccPurchaseId"))'),true);
  const ids=JSON.parse(r.run('JSON.stringify(state.transactions.map(t=>t.id))'));
  assert.equal(new Set(ids).size,2);
  ids.forEach(id=>assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
  assert.equal(r.run('state.transactions[0].timestamp'),r.run('state.transactions[1].timestamp'));
  assert.equal(r.run('state.creditCard.transactions.map(t=>t.id).join(",")'),'c1,c2');
  assert.equal(r.run('state.creditCard.transactions[0].category'),'Groceries');
  assert.equal(r.run('state.creditCard.transactions[1].category'),'Other');
  assert.equal(r.run('state.accounts[0].balance'),800);
});

test('partial multiple payments use explicit amounts, retain unpaid balances, and skip zero entries', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);r.context.openModalHelper=()=>{};openHistory();
  r.context.ccSelectedItems=new Set(['c1','c2']);let submit;
  r.context.openFormModal=(title,html,callback)=>{submit=callback;};r.context.openBulkPayCcItemForm();
  r.context.ccSelectedItems.clear(); // The form owns its selection even if the list changes.
  await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'20+5.15',payAmount_c2:'0',logBulkCcPaymentAsExpense:'on',payCategory_c1:'Groceries'}}});
  assert.equal(r.run('state.accounts[0].balance'),974.85);
  assert.equal(r.run('state.creditCard.transactions[0].paidAmount'),25.15);
  assert.equal(r.run('state.creditCard.transactions[0].paidOff'),false);
  assert.equal(r.run('state.creditCard.transactions[1].paidAmount'),0);
  assert.equal(r.run('state.transactions.length'),1);
  assert.equal(r.run('state.transactions[0].amount'),25.15);
  assert.equal(JSON.parse(r.storage.get('KaasiData')).accounts[0].balance,974.85);
});

test('invalid or outdated multiple-payment amounts never mutate financial data', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);r.context.openModalHelper=()=>{};openHistory();
  r.context.ccSelectedItems=new Set(['c1','c2']);let submit;
  r.context.openFormModal=(title,html,callback)=>{submit=callback;};r.context.openBulkPayCcItemForm();
  for(const amount of ['', '-1', '101', 'Infinity', 'nope', '0']){
    const before=r.run('JSON.stringify(state)');
    await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:amount,payAmount_c2:'0'}}});
    assert.equal(r.run('JSON.stringify(state)'),before);
  }
  r.run('state.creditCard.transactions[0].paidAmount=95;');
  const before=r.run('JSON.stringify(state)');
  await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'25',payAmount_c2:'20'}}});
  assert.equal(r.run('JSON.stringify(state)'),before);
});

test('bulk CC settlement without expense logging deducts funds without changing existing payment records', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);await cardPayment(r,'c1','20');r.context.openModalHelper=()=>{};openHistory();
  r.context.ccSelectedItems=new Set(['c1','c2']);let submit;
  r.context.openFormModal=(title,html,callback)=>{submit=callback;assert.match(html,/Log as Expense/);};
  r.context.openBulkPayCcItemForm();
  const before=r.run('JSON.stringify(state.transactions)');
  await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'80',payAmount_c2:'100'}}});
  assert.equal(r.run('state.accounts[0].balance'),800);
  assert.equal(r.run('state.creditCard.transactions.every(item=>item.paidOff && item.paidAmount===item.amount)'),true);
  assert.equal(r.run('JSON.stringify(state.transactions)'),before);
  assert.equal(JSON.parse(r.storage.get('KaasiData')).accounts[0].balance,800);
});

test('bulk CC expense validation and insufficient funds leave all purchases and balances untouched', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);r.context.openModalHelper=()=>{};openHistory();
  r.context.ccSelectedItems=new Set(['c1','c2']);let submit;
  r.context.openFormModal=(title,html,callback)=>{submit=callback;};r.context.openBulkPayCcItemForm();
  const before=r.run('JSON.stringify(state)');
  await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'100',payAmount_c2:'100',logBulkCcPaymentAsExpense:'on',payCategory_c1:'Groceries'}}});
  assert.equal(r.run('JSON.stringify(state)'),before);
  r.run('state.accounts[0].balance=1;');const insufficient=r.run('JSON.stringify(state)');
  await submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'100',payAmount_c2:'100'}}});
  assert.equal(r.run('JSON.stringify(state)'),insufficient);
});

test('bulk expense toggle removes category requirements and restores them when re-enabled', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);r.context.openModalHelper=()=>{};openHistory();
  r.context.ccSelectedItems=new Set(['c1']);r.context.openFormModal=()=>{};r.context.openBulkPayCcItemForm();
  const select=new Element();r.element('#dynamicForm').querySelectorAll=()=>[select];
  const input=new Element();input.value='50';select.parentElement=new Element();
  r.element('#dynamicForm').elements={namedItem:name=>name.startsWith('payAmount_')?input:select};
  const toggle=r.element('#logBulkCcPaymentAsExpense');toggle.checked=false;toggle.onchange();
  assert.equal(select.required,false);assert.equal(select.disabled,true);assert.equal(select.hidden,true);
  toggle.checked=true;toggle.onchange();assert.equal(select.required,true);assert.equal(select.disabled,false);assert.equal(select.hidden,false);
  assert.equal(r.element('#ccPaymentRemainingGroup').hidden,false);
  input.value='100';r.element('#dynamicForm').oninput();
  assert.equal(r.element('#ccPaymentRemainingGroup').hidden,true);
});

test('single payment remaining preview is shown only for a valid partial payment', async () => {
  const r=runtime();await seedCards(r);let html;
  r.context.openFormModal=(title,markup)=>{html=markup;};r.context.populateDropdowns=()=>{};
  r.context.openPayCcItemForm('c1');
  assert.match(html,/id="ccSinglePaymentRemainingGroup"[^>]*hidden/);
  assert.ok(!html.includes('Pay in full or enter a smaller amount.'));
  const input=r.element('#ccItemPayAmount');
  for(const [value,hidden] of [['50',false],['100',true],['0',true],['150',true],['',true]]){
    input.oninput({target:{value}});
    assert.equal(r.element('#ccSinglePaymentRemainingGroup').hidden,hidden);
  }
});

test('multiple selection makes rows select purchases without attaching action drawers', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);r.context.openModalHelper=()=>{};openHistory();
  r.element('#ccSelectMultipleBtn').onclick();
  const row=r.element('#ccHistoryListContainer').children[1];
  assert.equal(row.children.length,1);
  let selected;r.context.toggleCcItemSelection=id=>{selected=id;};
  row.children[0].onclick();assert.equal(selected,undefined);
  row.onclick();assert.equal(selected,'c2');
});

test('reusing, closing, or navigating away from the shared form clears its old payment preview handler', () => {
  const r=runtime();r.context.openModalHelper=()=>{};r.context.updateBodyScrollState=()=>{};
  const form=r.element('#dynamicForm');
  form.oninput=()=>{throw new Error('Stale payment preview');};
  r.context.openFormModal('Another form','<input name="other">',()=>{});
  assert.equal(form.oninput,null);
  form.oninput=()=>{};r.context.closeModal('formModal');
  assert.equal(form.oninput,null);
  form.oninput=()=>{};r.element('#formModal').style.display='block';
  r.windowEvents.get('popstate').forEach(fn=>fn({state:{openModals:[]}}));
  assert.equal(form.oninput,null);
});

test('modal backdrop dismisses only clicks that start and end on the backdrop', () => {
  const r=runtime();const modal=new Element();const content=new Element();
  const pointer=(type,target)=>r.windowEvents.get(type).forEach(fn=>fn({target}));
  pointer('pointerdown',content);pointer('pointerup',modal);
  assert.equal(r.context.isModalBackdropClick({target:modal,detail:1},modal),false);
  pointer('pointerdown',modal);pointer('pointerup',content);
  assert.equal(r.context.isModalBackdropClick({target:modal,detail:1},modal),false);
  pointer('pointerdown',modal);pointer('pointerup',modal);
  assert.equal(r.context.isModalBackdropClick({target:modal,detail:1},modal),true);
  pointer('pointercancel',modal);assert.equal(r.context.isModalBackdropClick({target:modal,detail:1},modal),false);
  assert.equal(r.context.isModalBackdropClick({target:modal,detail:0},modal),true);
});

test('amount inputs retain two decimal places without changing parsed financial values', () => {
  const r=runtime();
  for(const [original, expected] of [['2379.50','2379.50'],['1.50','1.50'],['1.00','1.00'],['1.5','1.50'],['1','1'],['1/2','0.50'],['1.50+0.50','2.00'],['1+1','2'],['1,234.50','1234.50']]) {
    const input=new Element();input.value=original;
    r.context.processCalculation(input);
    assert.equal(input.value,expected,original);
    assert.equal(r.context.parseAmountValue(input.value),r.context.parseAmountValue(original));
  }
});

test('calculator leaves drafts unchanged on blur and evaluates explicitly on Tab, Enter, or equals', () => {
  const r=runtime();const input=new Element();input.classList.add('calc-amount');input.value='10+5';
  r.documentEvents.get('focusout').forEach(fn=>fn({target:input}));assert.equal(input.value,'10+5');
  const key=key=>{let prevented=false;const event={key,target:input,preventDefault(){prevented=true;}};
    r.documentEvents.get('keydown').forEach(fn=>fn(event));return prevented;};
  assert.equal(key('Tab'),false);assert.equal(Number(input.value),15);
  input.value='20+5';assert.equal(key('Enter'),true);assert.equal(Number(input.value),25);
  input.value='25';assert.equal(key('Enter'),false);
  input.value='20/0';key('Tab');assert.equal(input.value,'20/0');
  input.value='30+5=';r.documentEvents.get('input').forEach(fn=>fn({target:input}));assert.equal(Number(input.value),35);
});

test('calculator floats outside scrolling forms and clamps above/below within the visible viewport', () => {
  const r=runtime();r.context.innerWidth=360;r.context.innerHeight=640;
  r.run('mathToolbar.getBoundingClientRect=()=>({width:232,height:50});');
  const input=new Element();r.context.calcTestInput=input;
  input.isConnected=true;input.closest=()=>null;
  input.getBoundingClientRect=()=>({left:10,right:130,top:100,bottom:144});
  r.context.positionMathToolbar(input);
  assert.equal(r.run('mathToolbar.parentElement===document.body'),true);
  assert.equal(r.run('mathToolbar.style.left'),'8px');
  assert.equal(r.run('mathToolbar.style.top'),'148px');
  input.getBoundingClientRect=()=>({left:280,right:400,top:590,bottom:634});
  r.context.positionMathToolbar(input);
  assert.equal(r.run('mathToolbar.style.left'),'120px');
  assert.equal(r.run('mathToolbar.style.top'),'536px');
  r.context.visualViewport={offsetLeft:20,offsetTop:100,width:300,height:200};
  input.getBoundingClientRect=()=>({left:0,right:100,top:280,bottom:324});
  r.context.positionMathToolbar(input);
  assert.equal(r.run('mathToolbar.style.left'),'28px');
  assert.equal(r.run('mathToolbar.style.top'),'226px');
});

test('floating controls follow their source dialog and hide behind another dialog or lock',()=>{
  const r=runtime(),owner=new Element(),confirmation=new Element(),input=new Element();
  owner.style.display='block';confirmation.style.display='none';input.isConnected=true;
  input.closest=selector=>selector==='[inert]'?null:owner;
  r.context.document.querySelectorAll=()=>[owner,confirmation];
  r.context.getComputedStyle=element=>({zIndex:element===owner?'68':'70'});
  assert.equal(r.context.sourceFloatingLayer(input),69);
  confirmation.style.display='block';assert.equal(r.context.sourceFloatingLayer(input),null);
  confirmation.style.display='none';r.context.kaasiAppLocked=true;
  assert.equal(r.context.sourceFloatingLayer(input),null);
});

test('update notice defers around dialogs, draft fields and locks, and returns when safe',()=>{
  const r=runtime(),modal=new Element();r.context.document.querySelectorAll=()=>[modal];
  r.context.uiInitialized=true;
  r.context.document.querySelector=()=>null;
  r.context.getComputedStyle=el=>({display:el.style.display||'none'});
  r.context.refreshKaasiUpdateNotice();assert.equal(r.element('#appUpdateNotice').hidden,false);
  modal.style.display='block';r.context.refreshKaasiUpdateNotice();assert.equal(r.element('#appUpdateNotice').hidden,true);
  modal.style.display='none';r.element('#description').value='Unfinished';r.context.refreshKaasiUpdateNotice();assert.equal(r.element('#appUpdateNotice').hidden,true);
  r.element('#description').value='';r.context.kaasiAppLocked=true;r.context.refreshKaasiUpdateNotice();assert.equal(r.element('#appUpdateNotice').hidden,true);
  r.context.kaasiAppLocked=false;r.context.refreshKaasiUpdateNotice();assert.equal(r.element('#appUpdateNotice').hidden,false);
});

test('failed bulk CC settlement restores the balance and all purchase payment states', async () => {
  const r=runtime();const openHistory=r.context.openCcHistoryModal;await seedCards(r);r.context.openModalHelper=()=>{};openHistory();
  r.context.ccSelectedItems=new Set(['c1','c2']);let submit;
  r.context.openFormModal=(title,html,callback)=>{submit=callback;};r.context.openBulkPayCcItemForm();
  const before=r.run('JSON.stringify(state)');r.localStorage.failMain=true;
  await assert.rejects(submit({preventDefault(){},target:{values:{payFromAccount:'cash',payAmount_c1:'100',payAmount_c2:'100'}}}),/not saved/);
  assert.equal(r.run('JSON.stringify(state)'),before);
  assert.equal(r.notices.some(([message])=>message.includes('Settled')),false);
});
