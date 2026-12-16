import { expect, test, type Page, type Route } from '@playwright/test';

const SPREADSHEET = '1N7dyYVjNC8HbYDOnJsZSpHtYcMTqmmmHniBFMp_fug8';

test('loads offline-first with no external requests and is installable', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (host !== '127.0.0.1' && host !== 'localhost') external.push(request.url());
  });
  await page.goto('./#/today');
  await expect(page.getByRole('heading', { name: 'No workout loaded' })).toBeVisible();
  const html = await (await page.request.get('./')).text();
  expect(html).toContain('./assets/');
  expect(html).not.toMatch(/src="\/assets\//);
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifestUrl = new URL(manifestHref!, page.url());
  const manifest = (await (await page.request.get(manifestUrl.href)).json()) as {
    name: string;
    short_name: string;
    display: string;
    orientation: string;
    start_url: string;
    scope: string;
    id: string;
    icons: { src: string; sizes: string; purpose: string }[];
  };
  expect(manifest.name).toBe('Iron Log');
  expect(manifest.display).toBe('standalone');
  expect(manifest.orientation).toBe('portrait');
  expect(manifest.start_url.startsWith('http')).toBe(false);
  expect(manifest.start_url.startsWith('/workout')).toBe(false);
  expect(manifest.scope.startsWith('/')).toBe(false);
  expect(manifest.id).toBe('./');
  const sizes = manifest.icons.map((icon) => icon.sizes);
  expect(sizes).toContain('192x192');
  expect(sizes).toContain('512x512');
  expect(manifest.icons.map((icon) => icon.purpose)).toEqual(expect.arrayContaining(['any', 'maskable']));
  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, manifestUrl);
    const response = await page.request.get(iconUrl.href);
    expect(response.ok()).toBeTruthy();
    const body = await response.body();
    expect(body.readUInt32BE(16)).toBe(Number(icon.sizes.split('x')[0]));
  }
  const workerSource = await (await page.request.get(new URL('./sw.js', page.url()).href)).text();
  expect(workerSource).toContain("addEventListener('fetch'");
  expect(workerSource).toContain('./index.html');
  expect(workerSource).toContain('url.origin !== self.location.origin');
  expect(external).toEqual([]);
});

test('logs a set in one tap, edits it, keeps Finish & Sync inline, and survives reload', async ({ page }) => {
  await installSheets(page);
  await bootSynced(page);
  await expect(page.getByRole('heading', { name: 'Squat', exact: true })).toBeVisible();
  await expect(page.getByText('70×5')).toBeVisible();
  await expect(page.getByText('12.5 / side')).toBeVisible();
  await expect(page.getByText('Light · 80%')).toBeVisible();
  const warmType = await page.locator('[data-exercise="Squat"] .warm-load').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const plateType = await page.locator('[data-exercise="Squat"] .warm-plates').nth(1).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(warmType).toBeGreaterThanOrEqual(22);
  expect(plateType).toBeGreaterThanOrEqual(18);
  const overflow = await page.locator('.warm-step').evaluateAll((rows) =>
    rows.filter((row) => row.scrollWidth > row.clientWidth + 1).map((row) => row.textContent),
  );
  expect(overflow).toEqual([]);

  const finish = page.getByTestId('finish-sync');
  const order = await page.evaluate(() => {
    const lifts = [...document.querySelectorAll('[data-testid="lift-card"]')];
    const button = document.querySelector('[data-testid="finish-sync"]');
    const last = lifts.at(-1);
    if (!last || !button) return false;
    return (last.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  expect(order).toBe(true);
  const positions = await finish.evaluate((el) => [getComputedStyle(el).position, getComputedStyle(el.parentElement!).position]);
  expect(positions).toEqual(['static', 'static']);

  const squatOne = page.getByRole('button', { name: 'Squat set 1', exact: true });
  const squatTwo = page.getByRole('button', { name: 'Squat set 2', exact: true });
  await squatOne.click();
  await expect(squatOne).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('pending-count')).toContainText('1 pending');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(squatOne).toHaveAttribute('aria-pressed', 'false');

  await squatOne.click();
  await page.getByRole('button', { name: 'Adjust Squat set 2' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit set' })).toBeVisible();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: 'Save set' }).click();
  await expect(page.getByRole('status')).toContainText('saved');
  await expect(squatTwo).toContainText('Short');
  await page.reload();
  await expect(squatOne).toHaveAttribute('aria-pressed', 'true');
  await expect(squatTwo).toContainText('Short');
  await expect(squatTwo).toContainText('× 3');
});

test('works offline after the app shell is cached and syncs a set once', async ({ page, context }) => {
  const traffic = await installSheets(page);
  await bootSynced(page);
  await page.getByRole('button', { name: 'Squat set 1', exact: true }).click();
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.active?.state === 'activated';
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(page.getByRole('button', { name: 'Squat set 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Squat', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Press set 1', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('done as planned');
  await expect(page.getByTestId('pending-count')).toContainText('pending');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Press set 1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Sync status' }).click();
  await page.getByTestId('sync-now').click();
  await expect(page.getByRole('status')).toContainText('Synced with Workouts v2');
  const logPosts = traffic.appends.filter((body) => JSON.stringify(body).includes('Press'));
  expect(logPosts.length).toBeGreaterThan(0);
  const rows = logPosts.flatMap((body) => body.values);
  const keys = rows.map((row) => `${row[1]}|${row[3]}|${row[4]}`);
  expect(new Set(keys).size).toBe(keys.length);
  expect(rows.every((row) => row.length === 10)).toBe(true);

  await page.getByTestId('sync-now').click();
  await expect(page.getByRole('status')).toContainText('Synced with Workouts v2');
  expect(traffic.appends).toHaveLength(logPosts.length);
});

test('approves a coach proposal by writing column G', async ({ page }) => {
  const traffic = await installSheets(page);
  await bootSynced(page);
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await expect(page.getByTestId('proposal')).toContainText('Switch to +2.5');
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status')).toContainText('Coach Log updated');
  const update = traffic.updates.flatMap((body) => body.data).find((item) => item.range.includes('Coach Log'));
  expect(update?.range).toBe("'Coach Log'!G4");
  expect(update?.values).toEqual([['Y']]);
  await expect(page.getByText('No proposals waiting on you.')).toBeVisible();
});

async function bootSynced(page: Page): Promise<void> {
  await page.goto('./#/settings');
  await page.getByLabel('Google OAuth client ID').fill('test-client.apps.googleusercontent.com');
  await page.getByTestId('sign-in').click();
  await expect(page.getByTestId('screen-settings').getByText('Signed in with Google', { exact: true })).toBeVisible();
  await page.getByTestId('sync-now').click();
  await expect(page.getByRole('status')).toContainText('Synced with Workouts v2');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByTestId('screen-today')).toBeVisible();
}

function installSheets(page: Page): Promise<{ appends: { values: unknown[][] }[]; updates: { data: { range: string; values: string[][] }[] }[] }> {
  const traffic = { appends: [] as { values: unknown[][] }[], updates: [] as { data: { range: string; values: string[][] }[] }[] };
  let logRows: unknown[][] = [
    ['Date', 'Session ID', 'Template', 'Exercise', 'Set #', 'Weight', 'Reps', 'Duration (sec)', 'RPE', 'Notes'],
    [46368, '2026-12-12-A', 'Workout A (Bench)', 'Squat', 1, 205, 5, '', '', ''],
    [46368, '2026-12-12-A', 'Workout A (Bench)', 'Squat', 2, 205, 5, '', '', ''],
    [46368, '2026-12-12-A', 'Workout A (Bench)', 'Squat', 3, 205, 5, '', '', ''],
    [46361, '2026-12-05-A', 'Workout A (Press)', 'Squat', 1, 202.5, 5, '', '', ''],
    [46361, '2026-12-05-A', 'Workout A (Press)', 'Squat', 2, 202.5, 3, '', '', ''],
    [46361, '2026-12-05-A', 'Workout A (Press)', 'Squat', 3, 202.5, 0, '', '', ''],
    [46363, '2026-12-07-B', 'Workout B (Bench)', 'Squat', 1, 162.5, 5, '', '', ''],
    [46368, '2026-12-12-A', 'Workout A (Bench)', 'Weighted Chin-Up', 1, 25, 7, '', '', ''],
    [46368, '2026-12-12-A', 'Workout A (Bench)', 'Weighted Chin-Up', 2, 25, 7, '', '', ''],
    [46368, '2026-12-12-A', 'Workout A (Bench)', 'Weighted Chin-Up', 3, 25, 7, '', '', ''],
  ];
  return page.addInitScript(() => {
    const google = {
      accounts: {
        oauth2: {
          initTokenClient: (config: { callback: (response: { access_token: string; expires_in: number }) => void }) => ({
            requestAccessToken: () => config.callback({ access_token: 'test-token', expires_in: 3600 }),
          }),
        },
      },
    };
    Object.defineProperty(window, 'google', { configurable: true, value: google });
  }).then(() =>
    page.route('https://sheets.googleapis.com/**', async (route) => answerSheets(route, traffic, logRows, (rows) => {
      logRows = rows;
    })),
  ).then(() =>
    page.route('https://accounts.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* gis */' })),
  ).then(() => traffic);
}

async function answerSheets(
  route: Route,
  traffic: { appends: { values: unknown[][] }[]; updates: { data: { range: string; values: string[][] }[] }[] },
  logRows: unknown[][],
  setLog: (rows: unknown[][]) => void,
): Promise<void> {
  const url = route.request().url();
  if (!url.includes(SPREADSHEET) && !url.includes('spreadsheets/')) {
    await route.fulfill({ status: 404, body: 'missing spreadsheet' });
    return;
  }
  if (url.includes(':batchGet')) {
    await route.fulfill({
      json: {
        valueRanges: [
          {
            range: 'Plan!A1:F15',
            values: [
              ['PROGRAM BASIS'],
              ['Late-novice linear progression with chins added, per Starting Strength 3e.'],
              ['Update this block when the model changes.'],
              ['Element', 'What the plan does', 'Source'],
              ['Light squat on B (~80%)', 'B-day squat is about 80% of the last heavy squat.', 'PP 3e'],
              ['Chins added', 'Weighted chin-ups, 3 sets of 5–8, on A days.', 'PP 3e'],
              ['Older-lifter recovery and scheduling (48h, at most 3 in 7)', 'At least 48 hours between sessions; at most 3 sessions in any 7 days.', 'PP 3e'],
            ],
          },
          {
            range: 'Plan!A18:T80',
            values: [
              ['Session ID', 'Planned Date', 'Template', 'Order', 'Exercise', 'Target Weight', 'Sets', 'Reps', 'Warmup summary', 'Status', 'Changed By', 'Change Reason', 'Changed On', 'Date tentative', 'Optional', 'Variant / notes', 'Logged sets', 'Logged top weight', 'Logged min reps', 'Outcome'],
              ['2026-12-05-A', 46361, 'Workout A (Press)', 1, 'Squat', 202.5, 3, 5, '', 'done', '', '', '', 'N', 'N', 'heavy', 3, 202.5, 0, 'missed reps'],
              ['2026-12-07-B', 46363, 'Workout B (Bench)', 1, 'Squat', 162.5, 3, 5, '', 'done', '', '', '', 'Y', 'N', 'light (80% of 202.5)', 3, 162.5, 5, 'clean'],
              ['2026-12-12-A', 46368, 'Workout A (Bench)', 1, 'Squat', 205, 3, 5, '', 'done', '', '', '', 'Y', 'N', 'heavy', 3, 205, 5, 'clean'],
              ['2026-12-12-A', 46368, 'Workout A (Bench)', 3, 'Weighted Chin-Up', 25, 3, '5-8', '', 'done', '', '', '', 'Y', 'N', '', 3, 25, 7, 'clean'],
              ['2026-12-14-B', 46370, 'Workout B (Press)', 1, 'Squat', 165, 3, 5, '', 'planned', '', '', '', 'Y', 'N', 'light (80% of 205)', '', '', '', ''],
              ['2026-12-14-B', 46370, 'Workout B (Press)', 2, 'Press', 77.5, 3, 5, '', 'planned', '', '', '', 'Y', 'N', '', '', '', '', ''],
              ['2026-12-14-B', 46370, 'Workout B (Press)', 3, 'Deadlift', 270, 1, 5, '', 'planned', '', '', '', 'Y', 'N', '', '', '', '', ''],
            ],
          },
          { range: 'Warmups!A4:B6', values: [['Bar weight (lb)', 45], ['Rounding step (lb)', 2.5], ['Minimum jump between warm-up sets (lb)', 5]] },
          { range: 'Warmups!A9:M13', values: [] },
          {
            range: "'Coach Log'!A3:G200",
            values: [
              ['Date', 'Type', 'Lift', 'Observation', 'Rule applied (book ref)', 'Action', 'Approved by user'],
              ['2026-12-07', 'note', 'Deadlift', 'The fifth rep was a grind.', 'PP ch.6', 'Switch to +2.5 lb steps after 270.', ''],
            ],
          },
          { range: 'Log!A1:J20', values: logRows },
          { range: 'Sessions!B1:B10', values: [['Session ID'], ['2026-12-12-A'], ['2026-12-05-A']] },
        ],
      },
    });
    return;
  }
  if (url.includes(':append') && url.includes('Log')) {
    const body = route.request().postDataJSON() as { values: unknown[][] };
    traffic.appends.push(body);
    setLog([...logRows, ...body.values]);
    await route.fulfill({ json: { updates: { updatedRows: body.values.length } } });
    return;
  }
  if (url.includes(':append')) {
    await route.fulfill({ json: { updates: { updatedRows: 1 } } });
    return;
  }
  if (url.includes(':batchUpdate')) {
    const body = route.request().postDataJSON() as { data: { range: string; values: string[][] }[] };
    traffic.updates.push(body);
    await route.fulfill({ json: { totalUpdatedCells: body.data.length } });
    return;
  }
  await route.fulfill({ status: 404, body: url });
}
