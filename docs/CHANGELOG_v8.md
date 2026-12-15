# Kaasi v8 - Development Changelog

Versioned features, bug fixes, and maintenance updates for Kaasi Beta, listed newest first. V8 development builds use `v7.<internal number>m` until the public V8 release. Earlier maintenance builds are in the [V7 changelog](v7%20Changelog/CHANGELOG_v7.md).

## v7.662m

- Align the percentage used with the left edge of Dashboard budget bars and the amount left with the right edge.

## v7.661m

- Reuse cloud checks for 30 seconds on return, delay the sync spinner by one second, and keep the dashboard usable until a cloud copy needs to be applied.

## v7.660m

- Rename Appearance to Display, group dashboard controls together, show categories before their exclusion rules, and lead Data & Backups with sync and backup files.

## v7.659m

- Keep unfinished Batch Entry rows and IDs intact during return-time sync. Check for cloud changes before online saves, flag unavailable accounts and categories, and retain the draft on conflicts or failed checks. Offline and paused saves stay local.

## v7.658m

- Preserve unfinished Add Entry and Credit Card Entry fields in memory when a newer cloud copy loads on return. Require a fresh choice for unavailable accounts or categories and defer transfers that no longer have two available accounts.

## v7.657m

- Check for cloud changes immediately on return or repeat PIN unlock when due. Protect the idle dashboard during the check and show the syncing overlay after 500 ms without replaying startup. Preserve drafts, open forms and offline access.

## v7.656m

- Close the comparison and confirmation together after keeping either sync copy. Prevent the same history issue from reopening Manage Subscription after skipping a renewal or deleting a subscription.

## v7.655m

- Align the PDF budget column heading with its amounts when space is reserved for “over”.

## v7.654m

- Right-align PDF budget balances under Left and reserve space across the column only when a budget displays “over”.

## v7.653m

- Hide monthly budgets during searches and filtering. Keep the selected month's spending chart in Income Only and refresh tapped donut details when results change.

## v7.652m

- Remove the orange hover outline from dashboard account cards.

## v7.651m

- Run the first cloud comparison behind the preloader after local startup and unlock. Show a locked sync overlay after two seconds, skip the wait offline, and defer updates and reminders until the dashboard is ready.

## v7.650m

- Check for updates earlier and show a dismissible banner during startup sync. Enable updates after sync and give them priority over routine reminders.

## v7.649m

- Open account shortcuts in the current month. Change the date range in Advanced Filters while keeping the selected account.

## v7.648m

- Open filtered history from account cards and dashboard totals while preserving text selection. Show comparison amounts and differences in separate tap targets.
- Search credit card categories, show transaction counts and contextual empty states, and retain filter chips when clearing a text search.

## v7.647m

- Match daily chart tooltips to the displayed month and apply the same transaction filters to previous-period spending.
- Retain eligible card selections across views and show how many are hidden. Resolve dashboard budget shortcuts against the current categories.
- Refresh the dashboard on local date changes while preserving manual entry dates. Interpret date-only records consistently across time zones.

## v7.646m

- Prioritize storage recovery, unlock and cloud sync before update notices, backup reminders and subscription prompts. Recheck pending work before reloading.

## v7.645m

- Applied session date retention and local-midnight rollover to Credit Card Entry.

## v7.644m

- Kept the chosen Add Entry date for the session and updated untouched dates at local midnight.

## v7.643m

- Let forms handle Enter normally unless a history suggestion is highlighted.

## v7.642m

- Restored remaining and overspent amounts in dashboard budget rows.

## v7.641m

- Rounded displayed budget amounts and percentages to whole numbers on Dashboard and in All Transactions.

## v7.640m

- Aligned the widths of the Budgets and Category Distribution cards.

## v7.639m

- Matched the monthly Budgets card typography to Category Distribution.

## v7.638m

- Gave monthly budgets their own card, applied the budget sort preference to historical months, and simplified dashboard budget rows.

## v7.637m

- Aligned budget figures on Dashboard and All Transactions, with the percentage beside the budget name on mobile.

## v7.636m

- Added read-only monthly budget progress below Category Distribution in All Transactions.

## v7.635m

- Made Enter accept the highlighted or first history suggestion across entry forms. Tab keeps the typed text and moves focus, and Escape closes the list.

## v7.634m

- Let Enter accept the highlighted Batch Entry description suggestion, or the first suggestion when none is highlighted.

## v7.633m

- Prevented duplicate browser history entries when reopening a screen before Back navigation finishes.

## v7.632m

- Prevented background scrolling while the cloud restore overlay is visible.

## v7.631m

- Reused expense history for transfer fee descriptions and stopped maintaining a separate transfer description list.

## v7.630m

- Suggested transfer descriptions from recent transfers and bank-charge history without changing the transfer fee category.

## v7.629m

- Filled the category when a typed description exactly matches a recent entry, while preserving manually selected categories.

## v7.628m

- Used Kaasi confirmation dialogs for discarding batch drafts and deleting budgets.

## v7.627m

- Improved Batch Entry footer spacing and hid the income total when there is no income.

## v7.626m

- Simplified the dashboard chart header and kept month navigation on Daily Expenses. The monthly overview always shows a rolling twelve months.

## v7.625m

- Kept all twelve months in the mobile overview, placed the selected period beside the dashboard chart controls, and clarified compact value-axis labels.

## v7.624m

- Added dashboard chart chevrons for browsing historical months and years within the available data.

## v7.623m

- Restored the previous dashboard chart views and moved the spending calendar and historical period selectors to the roadmap.

## v7.622m

- Added a Spending Calendar to the dashboard chart. Browse twelve months, open a month to see daily spending, and pick past periods on all three chart views.

## v7.621m

- Keep the selected account in Add Entry after saving an expense so consecutive purchases need fewer taps.

## v7.620m

- Stack the bulk credit-card payment amount and category on mobile so amounts display all digits and cents.

## v7.619m

- Show which account was selected when a saved credit-card payment default is unavailable.

## v7.618m

- Use focused Quick Tour highlights when a full card and its tip cannot fit together.
- Hide keyboard shortcut hints in the mobile Quick Tour.

## v7.617m

- Add an optional default credit-card payment account for individual and bulk payments.

## v7.616m

- Keep the setup or Settings screen visible while Quick Tour prepares. Show a compact, dismissible loading overlay only after 300 ms.

## v7.615m

- Replace the legacy tutorial with Quick Tour in setup and Settings. Award the Quick Tour milestone on completion.

## v7.614m

- Set the Quick Tour backdrop to 80% dimming.

## v7.613m

- Use a fixed calendar date inside the Quick Tour sandbox so sample history, charts, and due labels stay aligned.

## v7.612m

- Refine Quick Tour shortcuts and transfer examples, demonstrate a PickMe search, and return to the dashboard on completion.

## v7.611m

- Scroll to the next Quick Tour section before revealing its tip and wait for the normal All Transactions opening behavior.

## v7.610m

- Add sample subscriptions and a due-soon debt to the Quick Tour’s Upcoming Payments step.

## v7.609m

- Darken the Quick Tour backdrop and break up longer instructions. Add relevant desktop shortcuts.

## v7.608m

- Share Add Entry layout between the live dashboard and Quick Tour. Add separate expense, income, transfer and Daily Note steps and darken the spotlight backdrop slightly.

## v7.607m

- Refine the Quick Tour spotlight to frame full sections and use a lighter scrim. Show three months of sample data in an isolated, temporary sandbox.

## v7.606m

- Branch preview: add a read-only Quick Tour of live app controls alongside the existing tutorial. Launch it from Settings → About & Support.

## v7.605m

- Use the same brighter green for income, payment actions, and budget progress across all four themes.

## v7.604m

- Restore the original orange primary action fills in Light mode.

## v7.603m

- Match primary action labels to each theme’s surface palette and improve contrast in default and hover states.

## v7.602m

- Use Alt + Plus as the only keyboard shortcut for adding a batch row.

## v7.601m

- Save Batch Entry directly from the sheet with inline totals, amount calculations and a scoped plus-key shortcut.

## v7.600m

- Match the Batch Entry column order to Add Entry and keep the first same-date batch row older in transaction history.

## v7.599m

- Delay shared hover tooltips by 350 ms, show them on keyboard focus, and keep action buttons direct on touch screens.
- Add missing category, calculator, and subscription action hints and move native title hints to the shared tooltip system.

## v7.598m

- Align the budget reminder bulb with the action title.

## v7.597m

- Tighten the monthly budget reminder and align its action with the dismiss control.

## v7.596m

- Open Settings directly to Budgets from the monthly dashboard reminder.

## v7.595m

- Render large All Transactions results in batches while calculating the full result count and totals immediately.
- Verify the pinned Font Awesome CDN stylesheet with Subresource Integrity.

## v7.594m

- Remove unused Settings navigation and cloud sync wrappers. Exercise the active entry points in the regression tests.

## v7.593m

- Place monthly dashboard tooltips below the hovered point, or above it when space is tight.

## v7.589m

- Combine the empty chart and category list into one compact Category Distribution empty state.

## v7.588m

- Keep keyboard Tab navigation moving through visible responsive actions in All Transactions and Credit Cards.
- Widen the desktop click-safe margins around All Transactions, Credit Cards and Settings.

## v7.586m

- Let desktop users close Settings by clicking beyond the content margins while keeping sidebar navigation and the toolbar interactive.

## v7.585m

- Align Daily Notes with date headers, wrap long notes earlier on desktop, and match transaction action styling.

## v7.584m

- Improve Dark-mode primary button contrast with charcoal labels and icons and a lighter orange hover.

## v7.583m

- Add Evergreen, an opt-in deep pine theme with warm ivory text and Kaasi-orange accents.

## v7.582m

- Restore the lighter charcoal backdrop on All Transactions and Credit Cards in Classic.

## v7.581m

- Restore the earlier dark Kaasi look in Classic, with a deeper canvas and blue-gray balance tiles, list rows, and controls.

## v7.580m

- Add Classic, a slate-blue appearance option with coordinated surfaces, controls, charts, and Kaasi-orange accents.

## v7.577m

- Dismiss the automatic local backup reminder without navigating browser history.
- Reuse one browser history entry when switching between Settings sections.
- Improve date picker visibility, search reset states, daily history labels, advanced filter controls and the mobile batch table overflow cue.

## v7.576m

- Dim empty month tabs in All Transactions while keeping months with transactions or Daily Notes visible at full strength.

## v7.575m

- Clarify the Credit Cards status switch and keep the month navigation in place for Unpaid, with an All Dates option.

## v7.574m

- Add a sliding highlight to the Credit Cards status filter and match dashboard tooltip dots to the 8 px chart legend.

## v7.573m

- Slide the dashboard chart switch highlight between views, respecting reduced motion.

## v7.572m

- Add a two-icon dashboard chart switcher, remove the daily chart legend, and simplify its narrow-screen date labels while retaining all daily values.

## v7.571m

- Match the dashboard chart legend dots to the 8 px category distribution dots.

## v7.570m

- Use the shared income green and expense red on the dashboard trend chart, with smaller, better-spaced legend dots.

## v7.569m

- Refine the dashboard income and expense curves with soft fades and small markers in both themes.

## v7.568m

- Consolidate shared theme colors and remove duplicate CSS for the current appearance modes.

## v7.567m

- Use slimmer keyboard focus outlines and remove stacked focus glows across the app.

## v7.566m

- Restore the previous opening and closing behavior in All Transactions and Credit Cards.

## v7.565m

- Use a shared dark gray canvas and card color across the dashboard, Settings, and history pages.
- Give All Transactions and Credit Cards short entry and exit transitions with reduced-motion support.

## v7.564m

- Expand every matching day when categories are selected from Category Distribution or Advanced Filters.

## v7.563m

- Add Clear All beside multiple filter chips in All Transactions.

## v7.562m

- Restore compact category rows and share their selection with Advanced Filters.
- Show individually removable chips for date, type, category, and amount filters.

## v7.561m

- Filter the transaction list from Category Distribution with a removable filter chip and wrapping category names.
- Remove redundant tooltips from the category breakdown and Filters control.

## v7.560m

- Restore the original income and expense colors on transaction descriptions and daily spending totals in All Transactions.

## v7.559m

- Restore the earlier history page surfaces, mute daily spending totals, match category markers to the donut, and soften the selected credit card filter.

## v7.558m

- Match All Transactions and Credit Cards to the dashboard background, using the same card and field colors as Settings.

## v7.557m

- Match the Settings background to the dashboard and soften the contrast between its cards, fields, and secondary controls using the existing theme colors.
- Restore the visible unfilled portion of budget progress bars in Settings.

## v7.556m

- Match Settings backgrounds, cards, and fields to the history views in both themes.

## v7.555m

- Combine the category chart and exact amounts in a sticky desktop card and widen the history views’ click-safe gutter on large screens.

## v7.554m

- Increase the category summary’s visible height, style the month-selection empty state, add a click-safe gutter around history pages, and align the credit-card bulk payment bar with the page content.

## v7.553m

- Rework All Transactions and Credit Card History & Payments as full-screen workspaces with responsive summaries and dashboard navigation.

## v7.552m

- Use brand orange with ivory labels and icons on light-mode primary buttons.

## v7.551m

- Brighten light-mode primary actions while retaining white labels.

## v7.550m

- Refine light mode with ivory cards on beige, warm chart labels and higher-contrast financial colors and orange accents.

## v7.549m

- Disable browser form-history suggestions and typing corrections on description and name fields with Kaasi suggestions, and on search fields.

## v7.548m

- Use the brand orange for category icons and reduce the glow opacity.

## v7.547m

- Add healthcare, medication and everyday category icons, plus searchable A–Z initials. Soften the category glow with a wider blur.

## v7.546m

- Match the category icon picker’s no-results state to transaction history and soften the orange icon glow.
- Save and close the category icon picker when an icon is selected, cleared or reset.

## v7.545m

- Give Total Potential a warm neutral surface and clarify that it includes cash owed to the user.

- Align debt, receivable and installment controls in payment, edit and delete order. Use neutral edit icons with an orange hover and focus state in those lists and transaction history.

## v7.544m

- Replace the Batch Entry header button with a table icon.

- Add framed category icons to Recent Transactions and All Transactions, with a searchable picker in Settings. Save current choices in backups and sync.

## v7.543m

- Distinguish account sync from backup files, clarify which copy a replacement keeps, and show the differences immediately with pagination for longer comparisons.
- Keep calculator visibility on the current device. Use its existing setting as the starting preference without changing older backup records.

## v7.542m

- Match the Expense Categories, Storage Usage, Quick Action Shortcut and App PIN Lock headings to their peer Settings card titles.

## v7.541m

- Align standard entry fields, category pickers, history filters, Settings controls and tutorial fields at 14 px on desktop and 16 px on phones at the default browser text size.
- Reserve space for dropdown chevrons, align batch cell text, simplify category prompts and use the standard dropdown arrow for budget sorting.
- Match the title size and weight across the seven full-screen mobile lists and editors.

## v7.540m

- Give full-screen mobile lists and batch entry consistent side gutters, inset header dividers, and clearance around titles, close buttons and bottom actions for device safe areas.

## v7.539m

- Use full-screen mobile list views for All Transactions, Credit Card History & Payments, debts, receivables, subscriptions and upcoming payments, with a persistent close control.
- Reuse local transaction suggestions in batch descriptions, filtered by the row's entry type. Selecting a previous expense fills an empty category on that row.

## v7.538m

- Inset the dropdown chevrons and align dropdown labels with the other batch table cells.

## v7.537m

- Adjust batch table column widths and align amount headings with their values.

## v7.536m

- Redesign the batch editor as a table with inline cell validation and a sticky description column on phones.

## v7.535m

- Add batch entry for expenses and income, with review, stable UUIDs and a single commit for transactions and balances.

## v7.534m - 2026-11-26

- Use a lighter grey for category labels beneath budget names in monthly PDFs.

## v7.533m - 2026-11-26

- Show historical category labels beneath each budget name in monthly PDFs. Omit the category line when the sole category matches the budget name.

## v7.532m - 2026-11-24

- Align budget balances by decimal point in monthly PDFs and place the overspending label to the right.

## v7.531m - 2026-11-24

- Start optional PDF budget tables on a dedicated page after Category Breakdown. Color remaining balances green and overspending red in the Left column.

## v7.530m - 2026-11-24

- Remove Budget Progress from the monthly view. Optional monthly PDFs now show historical budgets in a compact table after transaction totals.

## v7.529m - 2026-11-24

- Store effective-month budget plans in IndexedDB, carrying limits and category assignments forward until changed or stopped. Show read-only Budget Progress above the monthly chart and optionally include it in PDF reports from Settings → Budgets.

## v7.528m - 2026-11-24

- Shorten the Stats exclusion toggle label to match the other Exclusion Rules.

## v7.527m - 2026-11-24

- List hidden-category settings under Exclusion Rules and add an off-by-default Stats rule that filters rankings, totals, activity and the share card.

## v7.526m - 2026-11-24

- Restore the Expense Tracker tagline in the inline Kaasi logo on the Stats share card.
- Move the share card stats upward to leave room for the Instagram Stories message box.

## v7.525m - 2026-11-24

- Add ranked expense and income lists to private Stats. Update the share card with the full Kaasi mark, activity counts and the highest-spend date.

## v7.524m - 2026-11-24

- Use the Kaasi wordmark inline with regular Instrument Serif on the share card, show a natural month range for partial years, and slightly strengthen the soft-light grain.

## v7.523m - 2026-11-24

- Use the same outstanding cash receivable total to calculate Total Potential and automatically hide its dashboard card when that total is zero.

## v7.522m - 2026-11-24

- Remove redundant expense and share preview descriptions from Stats.

## v7.521m - 2026-11-24

- Give Stats separate panels for transactions, highlights, activity, and the share card. Align full-width export actions with the preview and label credit card purchases explicitly in Stats and the exported image.

## v7.520m - 2026-11-24

- Add Settings → Extras → Stats for annual and all-time transaction activity, logged income and expenses, spending highlights and a branded 1080 × 1920 share image generated locally from historical records.

## v7.519m - 2026-11-22

- Match Daily Note row edit and delete controls to the transaction list and add direct note deletion with confirmation. Keep both controls available with 44px touch targets on mobile.

## v7.518m - 2026-11-22

- Return Add Entry to Expense after saving an inline Daily Note. Reset the note editor to today's date and load today's saved note when present.
- Show the Daily Note indicator immediately to the right of the date in All Transactions.

## v7.517m - 2026-11-21

- Add the N dashboard shortcut to select Daily Note and focus the inline editor. List it in Keyboard Shortcuts.

## v7.516m - 2026-11-21

- Align the inline Daily Note character counter with the Note label, restoring standard spacing before the date field.

## v7.515m - 2026-11-21

- Match inline Daily Note fields and save action to the Add Entry card. Keep the history modal layout.

## v7.514m - 2026-11-21

- Rename the dashboard card to Add Entry and add an inline Daily Note option to the type selector. Selecting a date loads its note without moving a saved record. The history editor still supports moving or deleting notes.

## v7.513m - 2026-11-21

- Cap Daily Note input and backup validation at 256 characters. Keep the history note indicator visually subdued.

## v7.512m - 2026-11-21

- Put the Daily Note text field first, support Enter to save and Shift+Enter for line breaks, and simplify the dashboard, history and editor controls to icons.
- Allow moving a note to an unoccupied date without changing financial records. Limit new and edited notes to 256 characters and preserve previously saved longer notes in storage and backups.

## v7.511m - 2026-11-21

- Add Daily Notes from the Add Transaction card and edit them in All Transactions. Support plain text, emoji and up to 512 characters. Keep note-only dates in chronological history, including after the last transaction is removed.
- Store notes in a dedicated IndexedDB collection keyed by calendar date within each dataset generation. Include notes in JSON backups and existing cloud sync, accept older backups without notes, and validate unique dates and note text before restore.

## v7.510m - 2026-11-21

- Add a device preference under Appearance → Customize Dashboard for the Upcoming Payments window (3, 5, 7, 14 or 28 calendar days). Default to 7 days and retain overdue unpaid items in the dashboard notice and full list. Preserve subscription prompt timing, snoozes and dismissals.
