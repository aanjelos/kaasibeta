/* Build a fresh sample ledger for the isolated Quick Tour. */
function createQuickTourSampleState(today = getAppCalendarDate()) {
  const sample = getDefaultState();
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const calendarDate = date => {
    const monthPart = String(date.getMonth() + 1).padStart(2, "0");
    const dayPart = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${monthPart}-${dayPart}`;
  };
  const sampleDate = (monthsAgo, dayOfMonth) =>
    calendarDate(new Date(year, month - monthsAgo, monthsAgo ? dayOfMonth : Math.min(dayOfMonth, day)));

  const balances = {
    cash: 6250,
    bank_1: 58340.75,
    bank_2: 21485.50,
    bank_3: 11300,
  };
  for (const account of sample.accounts) account.balance = balances[account.id] ?? 0;
  sample.settings.initialSetupDone = true;
  sample.settings.backupReminderFrequency = "off";

  const monthlyEntries = [
    [
      [1, "Salary Credit", 125000, "bank_1"],
      [1, "Apartment Rent", 45000, "bank_1", "Housing & Utilities"],
      [2, "Keells Groceries", 4690.50, "bank_1", "Groceries"],
      [23, "PickMe Ride", 860, "cash", "Transportation"],
      [7, "Electricity Bill", 6360.75, "bank_2", "Housing & Utilities"],
      [9, "Lunch in Colombo", 1780, "cash", "Food & Dining"],
      [10, "Pharmacy", 3840, "bank_2", "Healthcare"],
      [12, "Household Supplies", 7450, "bank_1", "Shopping"],
    ],
    [
      [1, "Salary Credit", 125000, "bank_1"],
      [1, "Apartment Rent", 45000, "bank_1", "Housing & Utilities"],
      [5, "Food City Groceries", 5990, "bank_1", "Groceries"],
      [12, "Fuel", 8000, "bank_2", "Transportation"],
      [20, "Electricity Bill", 7612.50, "bank_2", "Housing & Utilities"],
      [24, "Dinner With Friends", 7200, "cash", "Food & Dining"],
      [26, "Running Shoes", 12990, "bank_2", "Shopping"],
    ],
    [
      [1, "Salary Credit", 118500, "bank_1"],
      [1, "Apartment Rent", 45000, "bank_1", "Housing & Utilities"],
      [6, "Keells Groceries", 4250, "bank_1", "Groceries"],
      [11, "Pharmacy", 1480, "cash", "Healthcare"],
      [18, "Electricity Bill", 8060, "bank_2", "Housing & Utilities"],
      [21, "Family Dinner", 6200, "cash", "Food & Dining"],
      [25, "Bus and Train Pass", 4800, "bank_1", "Transportation"],
    ],
  ];

  sample.transactions = monthlyEntries.flatMap((entries, monthsAgo) =>
    entries.map(([dayOfMonth, description, amount, account, category], index) => {
      const date = sampleDate(monthsAgo, dayOfMonth);
      return {
        id: `demo-entry-${monthsAgo}-${index}`,
        type: category ? "expense" : "income",
        description,
        amount,
        account,
        category: category ?? null,
        date,
        timestamp: new Date(`${date}T09:00:00`).getTime() + index * 60_000,
      };
    })
  );

  sample.debts = [{
    id: "demo-debt",
    who: "Maya",
    why: "Cinema Tickets",
    amount: 2400,
    originalAmount: 2400,
    remainingAmount: 2400,
    dueDate: calendarDate(new Date(year, month, day + 5)),
  }];
  sample.subscriptions = [
    { id: 'demo-spotify', name: 'Spotify', amount: 1269, serviceId: 'spotify', icon: 'letter', nextDueDate: calendarDate(new Date(year, month, day + 2)) },
    { id: 'demo-gym', name: 'Gym Membership', amount: 5000, serviceId: 'custom', icon: 'gym', nextDueDate: calendarDate(new Date(year, month, day - 2)) },
  ].map(subscription => ({
    status: 'active', frequency: 'monthly', method: 'bank', account: 'cash',
    category: 'Subscriptions & Memberships', ...subscription,
  }));
  sample.subscriptionOccurrences = [];
  sample.receivables = [{
    id: "demo-receivable",
    type: "cash",
    who: "Nimal",
    why: "Shared Taxi",
    amount: 1850,
    originalAmount: 1850,
    remainingAmount: 1850,
    dateGiven: sampleDate(0, 2),
    sourceAccount: "cash",
  }];
  sample.installments = [{
    id: "demo-installment",
    description: "Office Chair",
    monthlyAmount: 4850,
    totalMonths: 6,
    monthsLeft: 4,
    startDate: sampleDate(2, 1),
  }];
  sample.creditCard = {
    limit: 75000,
    transactions: [{
      id: "demo-card-purchase",
      description: "Monitor Stand",
      category: "Shopping",
      amount: 7890,
      paidAmount: 0,
      paidOff: false,
      date: sampleDate(0, 3),
    }],
  };
  sample.dailyNotes = [{
    id: sampleDate(0, 4),
    text: "Moved this month’s grocery shopping to the first week.",
  }];

  return sample;
}
