// Mocked-API smoke tests: no backend or database needed. Run after `ng build --configuration development`:
//   npm run e2e:mock          (set SHOTS=./e2e-mock/shots to also save screenshots)
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./harness');

let h;
let hideBalances = false;
test.before(async () => {
  let paymentRecorded = false;
  let walletBalance = 70;
  h = await start({
    'user-settings/accounts': () => ({ hideBalances }),
    'Transactions/category-hints': () => ({
      history: [{ description: 'food grocery market', type: 1, transactionCategoryId: 1, count: 3 }],
      rules: [],
      merchants: []
    }),
    'AccountCategories': () => [{ id: 8, name: 'Credit Cards', accountType: 1, isLiability: true }],
    'Split/groups/2/full': () => ({
      group: {
        id: 2, name: 'Test split group', status: 0, currency: 'INR', totalSpend: 0,
        members: [{ id: 1, name: 'Alex' }, { id: 2, name: 'Sam' }]
      },
      expenses: [],
      balances: { balances: [], simplifiedPlan: [] }
    }),
    'RecurringTransactions/search': () => ({
      totalRecords: 1,
      data: [{
        id: 1,
        description: 'Insurance premium for a recurring household expense',
        accountName: 'Household account',
        amount: 1200,
        frequency: 3,
        nextProcessDate: '2026-12-20T00:00:00'
      }]
    }),
    'Accounts/search': () => ({
      totalRecords: 3,
      data: [
        { id: 1, name: 'Funding account', balance: 2000, accountType: 0, accountCategoryName: 'Bank' },
        {
          id: 43, name: 'Test credit card', balance: paymentRecorded ? -42 : -392,
          accountType: 1, accountCategoryName: 'Credit Cards',
          creditCardDetails: {
            creditLimit: 10000, cardNetwork: 'Visa', cardTier: 'Classic',
            latestBillAmount: 1000, remainingBillAmount: paymentRecorded ? 42 : 392,
            minimumDueAmount: 100, totalPaidForCycle: paymentRecorded ? 958 : 608
          }
        },
        {
          id: 44, name: 'Card with older statements', balance: -10, accountType: 1, accountCategoryName: 'Credit Cards',
          creditCardDetails: { latestBillAmount: 100, latestBillIsPaid: true, hasOlderUnpaidBills: true, isPaid: true }
        }
      ]
    }),
    'Accounts/43/outstanding-bills': () => [{
      id: 1, statementDate: '2026-11-12', remainingAmount: paymentRecorded ? 42 : 392
    }],
    'Accounts/44/outstanding-bills': () => [
      { id: 2, statementDate: '2026-09-12', remainingAmount: 2500 },
      { id: 3, statementDate: '2026-10-12', remainingAmount: 1200 }
    ],
    'Accounts/payment-app-wallets': () => [{ paymentAppName: 'Test Wallet', currentBalance: walletBalance }],
    'Accounts/payment-app-wallets/history': url => {
      const pageNumber = Number(url.searchParams.get('page'));
      return {
        totalRecords: 21, pageNumber, pageSize: 20,
        data: Array.from({ length: pageNumber === 1 ? 20 : 1 }, (_, index) => ({
          id: (pageNumber - 1) * 20 + index + 1,
          amount: pageNumber === 1 ? 1 : 51, date: '2026-11-12', type: 'Earned', creditCardPaymentId: 10
        }))
      };
    },
    'Accounts/payment-app-wallets/adjust': () => (walletBalance = 80),
    'Accounts/make-credit-card-payment-batch': () => {
      paymentRecorded = true;
      return { totalPaid: 350, totalInterestPaid: 0, totalCashbackReceived: 0, remainingBalance: 42 };
    }
  });
});
test.after(async () => { await h.stop(); });
test.afterEach(() => { assert.deepEqual(h.errors, [], 'uncaught page errors'); });

test('Split bill itemisation keeps names, prices, tax and tip editable', async () => {
  await h.go('/app/split/2');
  await h.page.evaluate(() => {
    localStorage.setItem('fp-theme-config', JSON.stringify({ themeId: 'dark' }));
  });
  await h.go('/app/split/2');
  await h.page.locator('html[data-theme="dark"]').waitFor();
  try {
    for (const [width, height] of [[320, 568], [430, 518], [768, 1024], [1366, 768]]) {
      await h.page.setViewportSize({ width, height });
      await h.page.getByRole('button', { name: 'Add Expense', exact: true }).first().click();
      const expense = h.page.getByRole('dialog', { name: 'Add Expense' });
      await expense.getByRole('button', { name: /Itemise bill/ }).click();
      const itemise = h.page.getByRole('dialog', { name: 'Itemise bill' });
      for (const name of ['Item 1 name', 'Item 1 price', 'Tax', 'Tip']) {
        const field = itemise.getByRole(name.endsWith('name') ? 'textbox' : 'spinbutton', { name, exact: true });
        await field.waitFor();
        const bounds = await field.boundingBox();
        assert.ok(bounds && bounds.width >= 48 && bounds.x >= 0 && bounds.x + bounds.width <= width,
          `${name} at ${width}×${height}: ${JSON.stringify(bounds)}`);
      }
      await itemise.getByRole('textbox', { name: 'Item 1 name' }).fill('Pizza');
      await itemise.getByRole('spinbutton', { name: 'Item 1 price' }).pressSequentially('100');
      await itemise.getByRole('spinbutton', { name: 'Tax', exact: true }).pressSequentially('5');
      await itemise.getByRole('spinbutton', { name: 'Tip', exact: true }).pressSequentially('10');
      await itemise.getByText(/Total ₹115\.00/).waitFor();
      await h.shot(`split-itemise-${width}`);
      await itemise.getByRole('button', { name: 'Use this split' }).click();
      await itemise.waitFor({ state: 'hidden' });
      const toast = h.page.getByRole('alert').filter({ hasText: 'Bill split by items' });
      await toast.getByRole('button', { name: 'Close' }).click();
      await expense.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expense.waitFor({ state: 'hidden' });
    }
  } finally {
    await h.page.setViewportSize({ width: 1280, height: 900 });
    await h.page.evaluate(() => localStorage.removeItem('fp-theme-config'));
  }
});

test('Recurring list and dialog fit phone, tablet, laptop and desktop viewports', async () => {
  await h.go('/app/recurring-transactions');
  const previousTheme = await h.page.evaluate(() => {
    const key = 'fp-theme-config';
    const previous = localStorage.getItem(key);
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(previous ?? '{}'), themeId: 'dark' }));
    return previous;
  });
  const row = h.page.locator('.p-datatable-tbody > tr').filter({ hasText: 'Insurance premium' });
  const dialog = h.page.getByRole('dialog', { name: 'New Recurring Transaction' });
  try {
    await h.go('/app/recurring-transactions');
    await h.page.locator('html[data-theme="dark"]').waitFor();
    for (const [width, height] of [[320, 568], [430, 518], [430, 932], [768, 1024], [1366, 768], [1912, 994]]) {
      await h.page.setViewportSize({ width, height });
      await row.getByText('Monthly', { exact: true }).waitFor();
      assert.equal(await row.evaluate(element => getComputedStyle(element).display), width <= 1023 ? 'grid' : 'table-row');
      await h.page.getByRole('button', { name: 'New Recurring Transaction' }).click();
      const close = dialog.getByRole('button', { name: 'Close' });
      await close.waitFor();
      await dialog.getByRole('button', { name: 'Cancel' }).scrollIntoViewIfNeeded();
      const bounds = await close.boundingBox();
      assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height, 'Close stays inside the viewport while scrolling');
      await close.click();
      await dialog.waitFor({ state: 'hidden' });
    }
  } finally {
    await h.page.setViewportSize({ width: 1280, height: 900 });
    await h.page.evaluate(previous => {
      if (previous) localStorage.setItem('fp-theme-config', previous);
      else localStorage.removeItem('fp-theme-config');
    }, previousTheme);
  }
});

test('Accounts refreshes the remaining statement balance after settlement', async () => {
  await h.page.setViewportSize({ width: 430, height: 932 });
  try {
    await h.go('/app/accounts');
    const card = h.page.getByRole('link', { name: 'Open Test credit card transactions' });
    const identity = card.locator('app-card-identity');
    await identity.getByText('Visa', { exact: true }).waitFor();
    await identity.getByText('Classic', { exact: true }).waitFor();
    await card.getByRole('progressbar', { name: 'Credit limit used' }).waitFor();
    await card.getByText('Remaining statement balance', { exact: true }).waitFor();
    assert.match(await card.innerText(), /₹392\.00/);
    await card.getByRole('button', { name: '1-Tap Settlement' }).click();
    const dialog = h.page.getByRole('dialog');
    const amount = dialog.getByRole('spinbutton');
    await amount.press('Control+a');
    await amount.pressSequentially('350');
    await dialog.getByText('Select account', { exact: true }).click();
    await h.page.getByRole('option', { name: /Funding account/ }).click();
    await dialog.getByRole('button', { name: 'Submit Batch Payment' }).click();
    await dialog.getByText(/Remaining balance.*₹42\.00/).waitFor();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await card.getByText('Remaining statement balance', { exact: true }).locator('..')
      .getByText('₹42.00', { exact: true }).waitFor();
    await card.getByText('₹1,000.00', { exact: true }).waitFor();
  } finally {
    await h.page.setViewportSize({ width: 1280, height: 900 });
  }
});

test('Older statements update the batch total and repeated funding accounts show insufficient funds', async () => {
  await h.go('/app/accounts');
  await h.page.getByLabel('Search accounts', { exact: true }).fill('older statements');
  await h.page.getByRole('button', { name: 'Settle older statements' }).click();
  const dialog = h.page.getByRole('dialog');
  await dialog.getByText('₹2,500.00', { exact: true }).first().waitFor();
  await dialog.getByText(/Statement 12 Sept? 2026/).first().click();
  await h.page.getByRole('option', { name: /Statement 12 Oct 2026/ }).click();
  await dialog.getByText('₹1,200.00', { exact: true }).nth(1).waitFor();
  await dialog.getByText(/Statement 12 Oct 2026/).first().click();
  await h.page.getByRole('option', { name: /Statement 12 Sept? 2026/ }).click();

  const setAmount = async (index, value) => {
    const field = dialog.getByPlaceholder('e.g. 5,000').and(dialog.getByRole('spinbutton')).nth(index);
    await field.press('Control+a');
    await field.pressSequentially(value);
  };
  const selectFunding = async () => {
    await dialog.getByText('Select account', { exact: true }).first().click();
    await h.page.getByPlaceholder('Search accounts', { exact: true }).last().fill('Funding');
    await h.page.getByRole('option', { name: /Funding account/ }).click();
  };
  await setAmount(0, '1500');
  await selectFunding();
  await dialog.getByText(/Balance after this payment.*₹500\.00/).waitFor();
  await dialog.getByRole('button', { name: 'Add Another Funding Source' }).click();
  await selectFunding();
  await dialog.getByRole('alert').filter({ hasText: /Insufficient funds.*₹500\.00/ }).waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Submit Batch Payment' }).isDisabled(), true);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('Account search and filters fit phone, tablet, laptop and desktop', async () => {
  await h.go('/app/accounts');
  try {
    for (const width of [320, 430, 768, 1366, 1912]) {
      await h.page.setViewportSize({ width, height: 900 });
      for (const name of ['Search accounts', 'Filter account category', 'Sort accounts', 'Table view']) {
        const control = h.page.getByLabel(name, { exact: true });
        await control.waitFor();
        const bounds = await control.boundingBox();
        assert.ok(bounds && bounds.width >= 30 && bounds.x >= 0 && bounds.x + bounds.width <= width, name);
      }
    }
  } finally {
    await h.page.setViewportSize({ width: 1280, height: 900 });
  }
});

test('Credit card variants follow the selected network and allow custom values', async () => {
  await h.go('/app/accounts');
  await h.page.locator('app-accounts-page p-button[label="Add Account"] button').click();
  const dialog = h.page.getByRole('dialog', { name: 'Create New Account' });
  await dialog.locator('#accountCategory').getByRole('button', { name: 'dropdown trigger' }).click();
  await h.page.getByRole('option', { name: 'Credit Cards', exact: true }).click();
  const network = dialog.getByRole('combobox', { name: 'Card network', exact: true });
  await network.click();
  await h.page.getByRole('option', { name: 'RuPay', exact: true }).click();
  const input = dialog.getByRole('combobox', { name: 'Card tier or product' });
  await dialog.locator('p-autocomplete button').click();
  await h.page.getByRole('option', { name: 'Select', exact: true }).click();
  assert.equal(await input.inputValue(), 'Select');
  await network.click();
  await h.page.getByRole('option', { name: 'Mastercard', exact: true }).click();
  assert.equal(await input.inputValue(), '');
  await dialog.locator('p-autocomplete button').click();
  await h.page.getByRole('option', { name: 'World Legend', exact: true }).waitFor();
  await input.fill('Issuer-specific variant');
  await input.press('Tab');
  assert.equal(await input.inputValue(), 'Issuer-specific variant');
  await dialog.getByRole('button', { name: 'Close' }).click();
});

test('Wide screens keep account cards independent and use available width for Categories and Tips', async () => {
  await h.page.setViewportSize({ width: 2240, height: 1050 });
  try {
    await h.go('/app/accounts');
    const bank = h.page.getByRole('link', { name: 'Open Funding account transactions' });
    const card = h.page.getByRole('link', { name: 'Open Test credit card transactions' });
    await card.waitFor();
    const [bankBox, cardBox] = await Promise.all([bank.boundingBox(), card.boundingBox()]);
    assert.ok(bankBox && cardBox && bankBox.height < cardBox.height, 'Bank card keeps its natural height');
    const utilization = card.locator('app-credit-utilization');
    for (const label of ['Total limit', 'Limit left']) {
      await utilization.getByText(label, { exact: true }).waitFor();
    }
    const utilizationBox = await utilization.boundingBox();
    assert.ok(utilizationBox && utilizationBox.height < 110, 'Credit utilization stays compact');
    await h.shot('accounts-layout');
    await h.page.getByRole('button', { name: 'Table view', exact: true }).click();
    const cardRow = h.page.getByRole('row').filter({ hasText: 'Test credit card' });
    await cardRow.getByText('Visa', { exact: true }).waitFor();
    await cardRow.getByText('Classic', { exact: true }).waitFor();

    for (const [route, header] of [
      ['/app/transaction-categories', 'Transaction categories'],
      ['/app/tips', 'Tips & how-tos']
    ]) {
      await h.go(route);
      const page = h.page.getByRole('heading', { name: header, exact: true }).locator('../..');
      await page.waitFor();
      const bounds = await page.boundingBox();
      assert.ok(bounds && bounds.width > 1700, 'Page uses the available width on wide screens');
      await h.shot(route.split('/').pop());
    }
  } finally {
    await h.page.setViewportSize({ width: 1280, height: 900 });
  }
});

test('Cashback wallets open further history pages and refresh after a correction', async () => {
  await h.go('/app/cashback-wallets');
  await h.page.getByRole('button', { name: /Test Wallet/ }).click();
  await h.page.getByRole('button', { name: 'Next Page' }).click();
  await h.page.getByText('+₹51.00', { exact: true }).waitFor();
  await h.page.getByRole('button', { name: 'Adjust balance' }).click();
  const amount = h.page.getByRole('spinbutton', { name: 'Corrected wallet balance' });
  await amount.press('Control+a');
  await amount.pressSequentially('80');
  await h.page.getByRole('button', { name: 'Save balance' }).click();
  await h.page.getByRole('button', { name: /Test Wallet.*₹80\.00/ }).waitFor();
});

test('Undo centre: lists deletes with outcome previews, blocks the unsafe one, ring has no box', async () => {
  await h.go('/app/undo');
  const cards = h.page.locator('article');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 3);
  const text = await h.page.locator('main, body').first().innerText();
  assert.match(text, /Lunch/); assert.match(text, /Fuel/);
  assert.match(text, /Takes off ₹100\.00 from the account again/);
  assert.match(text, /Food goes from 84% to 85% of its budget/);
  assert.match(text, /No budget is set for this category/);
  assert.match(text, /overdraw/i);                                   // blocked reason shown for the refund
  const btns = h.page.getByRole('button', { name: /Undo delete/ });
  assert.equal(await btns.count(), 3);
  assert.equal(await btns.nth(0).isDisabled(), false);
  assert.equal(await btns.nth(2).isDisabled(), true);                 // the blocked refund can't be undone
  const shadow = await h.page.locator('svg.count-ring').first().evaluate(e => getComputedStyle(e).boxShadow);
  assert.equal(shadow, 'none');                                       // regression: Tailwind `.ring` used to draw a square
  await h.shot('undo-centre');
});

test('Budgets: card opens the sub-category split; overall budget drills down and back', async () => {
  await h.go('/app/budgets');
  const cards = h.page.locator('article.budget-card');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 3);

  await cards.first().click();
  const drawer = h.page.locator('.p-drawer');
  await drawer.getByText('Grocery').waitFor();
  let t = await drawer.innerText();
  for (const s of ['Grocery', 'Dining', 'Directly in Food', '₹5,200', '₹2,600', '₹700', 'Split by sub-categories']) assert.ok(t.includes(s), `missing ${s}`);
  await h.shot('budget-drawer-food');
  await h.page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });

  await cards.nth(2).click();
  await drawer.getByText('Split by categories').waitFor();
  await drawer.getByText('Food', { exact: true }).first().click();
  await drawer.getByText('Grocery').waitFor();
  assert.match(await drawer.locator('nav').innerText(), /All spending\s*›\s*Food/);
  await drawer.locator('nav button').first().click();
  await drawer.getByText('Rent').waitFor();
  assert.match(await drawer.innerText(), /Uncategorised/);
});

test('Dashboard: Indian grouping, compact tiles with full amount on hover, detail drawers', async () => {
  await h.go('/app/dashboard');
  await h.page.getByText('Real Available Cash', { exact: false }).first().waitFor();
  const body = await h.page.innerText('body');
  assert.ok(body.includes('₹1,10,000.00'), 'Indian grouping expected');          // liquid cash
  assert.ok(!body.includes('₹110,000.00'), 'Western grouping must not appear');
  assert.ok(body.includes('₹3.12L'), 'compact net worth tile');
  const title = await h.page.getByText('₹3.12L').first().getAttribute('title');
  assert.match(title, /3,12,000/);                                                  // full amount on hover

  await h.page.getByText('Expenses', { exact: true }).first().click();
  const drawer = h.page.locator('.p-drawer');
  await drawer.getByText('Daily average so far').waitFor();
  assert.match(await drawer.innerText(), /Where it went/);
  await h.shot('dashboard-expenses-drawer');
  await h.page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });

  await h.page.getByText('Net Worth', { exact: true }).first().click();
  await drawer.getByText('Credit-card debt').waitFor();
});

test('Dashboard: account privacy setting masks balances in both layouts', async () => {
  hideBalances = true;
  try {
    await h.go('/app/dashboard');
    const reveal = h.page.locator('button:visible').filter({ hasText: /^Show balances$/ });
    await reveal.waitFor();
    await h.page.getByText('••••', { exact: true }).first().waitFor();
    assert.doesNotMatch(await h.page.innerText('body'), /₹3\.12L|₹1,10,000\.00/);
    await reveal.click();
    await h.page.getByText('₹3.12L', { exact: true }).waitFor();
    await h.page.locator('button:visible').filter({ hasText: /^Classic$/ }).click();
    await h.page.locator('button:visible').filter({ hasText: /^Hide balances$/ }).click();
    await h.page.getByText('••••', { exact: true }).first().waitFor();
    assert.doesNotMatch(await h.page.innerText('body'), /₹3,12,000\.00|₹1,10,000\.00/);
    await h.page.locator('button:visible').filter({ hasText: /^Modern$/ }).click();
  } finally {
    hideBalances = false;
  }
});

test('Bulk add: card rows refine a parent hint and retain a manual category', async () => {
  await h.go('/app/bulk-transaction-add');
  await h.page.locator('button:visible').filter({ hasText: /^Cards$/ }).click();
  const category = h.page.locator('input[placeholder="Category"]:visible').first();
  const description = h.page.locator('input[placeholder="Description"]:visible').first();

  await description.fill('food grocery market');
  assert.match(await category.inputValue(), /Grocery/);
  await description.fill('unmatched synthetic row');
  assert.equal(await category.inputValue(), '');
  await category.fill('Ren');
  await h.page.getByRole('option', { name: 'Rent', exact: true }).click();
  await description.fill('food grocery market');
  assert.equal(await category.inputValue(), 'Rent');
});

test('Category manager: tree with sub-categories and a sub-category button', async () => {
  await h.go('/app/transaction-categories');
  await h.page.getByText('Transaction categories').first().waitFor();
  await h.page.getByRole('button', { name: /1 subcategory/ }).waitFor();
  assert.equal(await h.page.getByText('Fuel', { exact: true }).count(), 0);
  await h.page.getByRole('button', { name: /2 subcategories/ }).click();
  await h.page.getByRole('button', { name: /1 subcategory/ }).click();
  await h.page.getByText('Fuel', { exact: true }).waitFor();          // tree rendered
  const t = await h.page.innerText('body');
  for (const s of ['Food', '2 sub', 'Grocery', 'Dining', 'Travel', 'Fuel', 'Rent']) assert.ok(t.includes(s), `missing ${s}`);
  assert.ok((await h.page.getByRole('button', { name: /Sub-category/ }).count()) >= 3);
  await h.page.getByRole('textbox', { name: 'Search categories' }).fill('Fuel');
  await h.page.getByText('Fuel', { exact: true }).waitFor();
  assert.equal(await h.page.getByRole('heading', { name: 'Food', exact: true }).count(), 0);
  await h.page.getByRole('button', { name: 'Clear search categories' }).click();
  await h.page.getByRole('heading', { name: 'Food', exact: true }).waitFor();
  assert.equal(await h.page.getByRole('textbox', { name: 'Search categories' }).inputValue(), '');
});

test('Tips page loads', async () => {
  await h.go('/app/tips');
  await h.page.getByRole('heading', { name: /Tips & how-tos/ }).waitFor();
  await h.page.getByRole('heading', { name: 'Accounts', exact: true }).waitFor();
  assert.equal(await h.page.getByRole('heading', { name: 'Transactions', exact: true }).count(), 0);
  await h.page.getByRole('combobox', { name: 'Filter tips by topic' }).click();
  await h.page.getByRole('option', { name: 'Transactions', exact: true }).click();
  await h.page.getByText(/Deleted by mistake/).waitFor();
  assert.match(await h.page.innerText('body'), /Undo centre/);
});

test('Bulk add: Quick Cards add today\'s copy of a habitual entry, can be hidden', async () => {
  await h.go('/app/bulk-transaction-add');
  const bus = h.page.getByRole('button', { name: /Add Bus 16/ });
  await bus.waitFor();
  const strip = await h.page.locator('section[aria-label="Quick Cards"]').innerText();
  assert.match(strip, /Bus/); assert.match(strip, /₹16/); assert.match(strip, /Transport/); assert.match(strip, /used 23×/);
  // an untouched starter row must not show the warning icon
  assert.equal(await h.page.locator('tbody tr').first().locator('.pi-exclamation-triangle').count(), 0, 'blank first row has no warning');
  await bus.click(); await bus.click();
  await h.page.locator('section[aria-label="Quick Cards"]').getByText('×2').waitFor({ timeout: 4000 });   // tapped twice this session
  const rows = await h.page.locator('input[value="Bus"], input').evaluateAll(els => els.map(e => e.value).filter(v => v === 'Bus').length);
  assert.ok(rows >= 2, 'two Bus rows were added');
  const firstRow = await h.page.locator('tbody tr').first().locator('input').evaluateAll(els => els.map(e => e.value));
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.ok(firstRow.includes(today), `tapped card uses today's date (${today}), got ${firstRow.join(',')}`);
  assert.ok(firstRow.includes('Bus'), 'first (empty) row is reused, not skipped: ' + firstRow.join(','));
  await h.shot('quick-cards');
  await h.page.getByRole('button', { name: /Hide card Auto/ }).click();
  await h.page.getByRole('button', { name: /Add Auto 18/ }).waitFor({ state: 'detached', timeout: 4000 });
});

test('Rules page: lists a rule in plain words and opens the editor', async () => {
  await h.go('/app/transactions/rules');
  await h.page.getByRole('heading', { name: 'Rules' }).waitFor();
  await h.page.getByText('description contains').first().waitFor();
  const body = await h.page.innerText('body');
  assert.match(body, /description contains/); assert.match(body, /swiggy/); assert.match(body, /category Food/); assert.match(body, /#food/);
  await h.page.getByRole('button', { name: /New rule/ }).click();
  await h.page.locator('section[aria-label="Rule editor"]').waitFor();
  await h.shot('rules');
});

test('Transactions overview: spending heatmap and top merchants', async () => {
  await h.go('/app/transactions/overview');
  await h.page.getByRole('heading', { name: /Spending heatmap/ }).waitFor();
  await h.page.getByRole('heading', { name: /Top merchants/ }).waitFor();
  await h.page.locator('.heat-cell[data-level="4"]').first().waitFor({ timeout: 5000 });
  await h.page.getByText('Swiggy').first().waitFor({ timeout: 5000 });
  assert.ok(await h.page.locator('.heat-cell[title*="12,000"]').count() === 1, 'tooltip shows the full amount in Indian grouping');
  assert.match(await h.page.innerText('body'), /Swiggy/);
  await h.shot('heatmap');
});

test('Quick add: floating button opens the dialog; Add needs amount and description; /app/quick-add shortcut opens it too', async () => {
  await h.go('/app/dashboard');
  await h.page.locator('.quick-fab').click();
  const dlg = h.page.locator('.p-dialog').filter({ hasText: 'Quick add' });
  await dlg.waitFor();
  const add = dlg.locator('button', { hasText: /^\s*Add\s*$/ });
  await add.first().waitFor();
  assert.equal(await add.first().isDisabled(), true, 'Add is disabled until amount and description are given');
  await dlg.locator('#qa-amount input, input#qa-amount').first().fill('16');
  await dlg.locator('#qa-desc').fill('Bus');
  await dlg.locator('#qa-desc').blur();
  await h.page.waitForFunction(() => { const b = [...document.querySelectorAll('.p-dialog button')].find(x => x.textContent.trim() === 'Add'); return b && !b.disabled; }, null, { timeout: 5000 });
  await h.shot('quick-add');
  await dlg.locator('button', { hasText: 'Add & another' }).waitFor();
  await h.page.keyboard.press('Escape');
  await h.go('/app/quick-add');
  await h.page.locator('.p-dialog').filter({ hasText: 'Quick add' }).waitFor({ timeout: 8000 });
});

test('What-ifs: loan and card results update from the inputs', async () => {
  await h.go('/app/accounts/what-if');
  await h.page.getByRole('heading', { name: 'What-ifs' }).waitFor();
  const loan = h.page.locator('section[aria-label="Loan results"]');
  await loan.waitFor();
  await h.page.waitForFunction(() => /10 yr/.test(document.querySelector('section[aria-label="Loan results"]')?.textContent ?? ''), null, { timeout: 5000 });
  assert.match(await loan.innerText(), /saves/);
  await h.page.getByRole('button', { name: /Credit card/ }).click();
  const card = h.page.locator('section[aria-label="Card results"]');
  await card.waitFor();
  const t = await card.innerText();
  assert.match(t, /No interest/); assert.match(t, /Pay only the minimum/); assert.match(t, /12-month EMI/);
  await h.shot('what-if');
});
