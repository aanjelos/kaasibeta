# Graph Report - kaasibeta  (2026-12-03)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 630 nodes · 1047 edges · 50 communities (34 shown, 16 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 58 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `83711220`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- features.js
- cloud-sync.js
- App Shell and Settings Surfaces
- Cloud Synchronization
- Shared State and Utilities
- IndexedDB Regression Tests
- Interaction Regression Tests
- Settings and Budgets
- UI Test Runtime
- Backups and Cloud Sessions
- app.js
- storage-ui.js
- Subscription Regression Tests
- Standalone Error and Confirmation Pages
- Artwork Attribution and Notices
- fetch-official-subscription-icons.cjs
- service-worker.test.cjs
- math-tool.js
- Sync Performance Benchmarks
- security.js
- History Suggestions
- serve-qa.cjs
- Amount Calculator
- Third Party MIT Notices
- PIN Lock and Recovery
- ref_node_assert
- PWA Manifest
- ref_node_test
- App Update Tests
- fetch-subscription-icons.cjs
- milestones.test.cjs
- transfer-selection.test.cjs
- ui-polish.test.cjs
- sw.js
- Simple Icons Licensing
- Offline Service Worker
- import-validation.js
- Cloud Sync Test Fixtures
- Tailwind Configuration
- Form Containment Helpers
- IndexedDB Write Adapter
- stats.js
- storage.js
- subscription-services.js
- subscriptions.js
- form

## God Nodes (most connected - your core abstractions)
1. `renderDashboard()` - 27 edges
2. `syncCloudData()` - 24 edges
3. `Element` - 21 edges
4. `openCcHistoryModal()` - 14 edges
5. `refreshMonthlyViewIfRelevant()` - 12 edges
6. `downloadCloudSync()` - 12 edges
7. `manualCloudTransfer()` - 11 edges
8. `renderMonthlyDetails()` - 10 edges
9. `confirmCloudAccountReplacement()` - 10 edges
10. `uploadCloudSync()` - 10 edges

## Surprising Connections (you probably didn't know these)
- `applyAppearance()` --indirect_call--> `renderDashboard()`  [INFERRED]
  js/ui.js → js/features.js
- `Onboarding` --indirect_call--> `compareCategoryNames()`  [INFERRED]
  js/onboarding.js → js/globals.js
- `buildBudgetCategoryCheckboxes()` --indirect_call--> `compareCategoryNames()`  [INFERRED]
  js/settings.js → js/globals.js
- `renderCategorySettingsList()` --indirect_call--> `compareCategoryNames()`  [INFERRED]
  js/settings.js → js/globals.js
- `initializeUI()` --indirect_call--> `handleKeyboardShortcuts()`  [INFERRED]
  js/app.js → js/ui.js

## Import Cycles
- None detected.

## Communities (50 total, 16 thin omitted)

### Community 0 - "features.js"
Cohesion: 0.06
Nodes (71): bindDailyNoteEditor(), persist(), submit(), ccPurchaseCategoryOptions(), confirmDailyNoteDeletion(), deleteCcTransaction(), deleteDebt(), deleteInstallment() (+63 more)

### Community 1 - "cloud-sync.js"
Cohesion: 0.14
Nodes (43): approveCloudAccountChoice(), assertCloudSyncLocal(), assertCloudSyncOwnership(), automaticCloudReviewsSeen, automaticCloudSyncEnabled(), automaticSyncPaused(), beginCloudRestoreLock(), checkVisibleCloudSync() (+35 more)

### Community 2 - "App Shell and Settings Surfaces"
Cohesion: 0.06
Nodes (27): CATEGORY_ICONS, ccHistoryOpenMonthKeys, ccSelectedMonth, ccSelectedYear, deepMerge(), DEFAULT_CATEGORY_ICONS, ensureDefaultAccounts(), ensureDefaultCategories() (+19 more)

### Community 3 - "Cloud Synchronization"
Cohesion: 0.06
Nodes (25): devDependencies, fake-indexeddb@6.2.4, name, private, scripts, test, fake-indexeddb, assert (+17 more)

### Community 4 - "Shared State and Utilities"
Cohesion: 0.11
Nodes (26): applyAppearance(), calculateCashTotal(), closeModal(), dismissSourceFloatingUI(), focusModalStart(), handleKeyboardShortcuts(), isModalBackdropClick(), mathToolbar (+18 more)

### Community 5 - "IndexedDB Regression Tests"
Cohesion: 0.07
Nodes (7): assert, fs, path, root, test, vm, { webcrypto }

### Community 6 - "Interaction Regression Tests"
Cohesion: 0.16
Nodes (22): addCategory(), buildBudgetCategoryCheckboxes(), deleteBudget(), deleteCategory(), handleAddBudgetSubmit(), handleEditBudgetSubmit(), handleManageAccountsSubmit(), openCategoryIconPicker() (+14 more)

### Community 7 - "Settings and Budgets"
Cohesion: 0.08
Nodes (9): assert, env(), c, fs, path, root, test, vm (+1 more)

### Community 9 - "Backups and Cloud Sessions"
Cohesion: 0.17
Nodes (13): checkAndTriggerBackupReminder(), completeDeletion(), exportData(), fetchAndUpdateLastCloudSyncTime(), handleBackupReminderDismiss(), initializeSupabase(), latestLocalBackupDate(), openCloudSessionExpiredModal() (+5 more)

### Community 10 - "app.js"
Cohesion: 0.14
Nodes (11): activeBalanceAnimations, animateValue(), previousBalances, updateTabIndicator(), initializeGlobalTooltips(), hideTooltip(), updateTooltipPosition(), initializeUI() (+3 more)

### Community 11 - "storage-ui.js"
Cohesion: 0.32
Nodes (14): activeStorageRecoverySource(), addMigrationExport(), authorizeStorageRecovery(), chooseStorageMigration(), guardStorageAction(), openStorageCloudRecovery(), showStorageFailure(), startLocalStorage() (+6 more)

### Community 12 - "Subscription Regression Tests"
Cohesion: 0.23
Nodes (11): close(), configuration(), findHistorySuggestions(), pick(), prepare(), show(), appendOptions(), loadMore() (+3 more)

### Community 13 - "Standalone Error and Confirmation Pages"
Cohesion: 0.15
Nodes (9): baseline, baselineFiles, { environment }, fs, path, { performance }, { runtime, syncCloud }, sourceFs (+1 more)

### Community 14 - "Artwork Attribution and Notices"
Cohesion: 0.17
Nodes (8): assert, fs, globals, helper, onboarding(), c, test, vm

### Community 15 - "fetch-official-subscription-icons.cjs"
Cohesion: 0.23
Nodes (11): dir, fs, get(), icoImage(), main(), worker(), overrides, path (+3 more)

### Community 16 - "service-worker.test.cjs"
Cohesion: 0.17
Nodes (8): assert, fs, path, root, source, test, vm, {webcrypto,createHash}

### Community 17 - "math-tool.js"
Cohesion: 0.31
Nodes (9): evaluateMathExpression(), parseExpression(), parseFactor(), parseTerm(), formatAmountInputResult(), parseAmountValue(), positionMathToolbar(), processCalculation() (+1 more)

### Community 18 - "Sync Performance Benchmarks"
Cohesion: 0.36
Nodes (8): addRow(), calculateAmount(), numberRows(), readEntries(), resetDraft(), updateScrollCue(), updateSummary(), validAmount()

### Community 19 - "security.js"
Cohesion: 0.42
Nodes (8): addPinDigit(), onAppUnlocked(), removePinDigit(), showForgotPinModal(), showPinLockScreen(), updatePinDots(), verifyPin(), verifyRecoveryCode()

### Community 20 - "History Suggestions"
Cohesion: 0.22
Nodes (8): background_color, description, display, icons, name, short_name, start_url, theme_color

### Community 21 - "serve-qa.cjs"
Cohesion: 0.22
Nodes (6): { execFileSync }, fs, http, path, root, types

### Community 22 - "Amount Calculator"
Cohesion: 0.22
Nodes (7): assert, fs, handler, path, source, test, vm

### Community 23 - "Third Party MIT Notices"
Cohesion: 0.22
Nodes (8): context, fixture, fs, http, path, remote, root, vm

### Community 24 - "PIN Lock and Recovery"
Cohesion: 0.25
Nodes (5): assert, context, fs, test, vm

### Community 25 - "ref_node_assert"
Cohesion: 0.29
Nodes (5): assert, fs, summarize, test, vm

### Community 26 - "PWA Manifest"
Cohesion: 0.33
Nodes (5): chooseFrame(), frames, fs, luminance(), path

### Community 27 - "ref_node_test"
Cohesion: 0.29
Nodes (4): assert, fs, test, vm

### Community 28 - "App Update Tests"
Cohesion: 0.29
Nodes (5): context, fs, path, root, vm

### Community 29 - "fetch-subscription-icons.cjs"
Cohesion: 0.29
Nodes (5): c, fs, path, root, vm

### Community 30 - "milestones.test.cjs"
Cohesion: 0.29
Nodes (4): assert, fs, test, vm

### Community 31 - "transfer-selection.test.cjs"
Cohesion: 0.29
Nodes (5): accounts, assert, fs, test, vm

### Community 32 - "ui-polish.test.cjs"
Cohesion: 0.29
Nodes (4): assert, fs, test, vm

### Community 33 - "sw.js"
Cohesion: 0.53
Nodes (5): fresh(), navigationShell(), pendingShells, STATIC_ASSETS, verifiedShell()

### Community 35 - "Offline Service Worker"
Cohesion: 0.40
Nodes (3): fs, path, treatments

## Knowledge Gaps
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `compareCategoryNames()` connect `features.js` to `App Shell and Settings Surfaces`, `Interaction Regression Tests`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Should `features.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06385964912280702 - nodes in this community are weakly interconnected._
- **Why does `Element` connect `UI Test Runtime` to `IndexedDB Regression Tests`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Should `cloud-sync.js` be split into smaller, more focused modules?**
  _Cohesion score 0.1391304347826087 - nodes in this community are weakly interconnected._
- **Why does `handleKeyboardShortcuts()` connect `Shared State and Utilities` to `app.js`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `App Shell and Settings Surfaces` be split into smaller, more focused modules?**
  _Cohesion score 0.06236786469344609 - nodes in this community are weakly interconnected._
- **Should `Cloud Synchronization` be split into smaller, more focused modules?**
  _Cohesion score 0.05832147937411095 - nodes in this community are weakly interconnected._