import { expect, test } from '@jupyterlab/galata';
import type { IJupyterLabPageFixture } from '@jupyterlab/galata';

/**
 * With a kernel that registers the target, as xeus-r's, the tests check
 * from the kernel that the announcement arrives:
 *
 *   CAPABILITIES_KERNEL=xr jlpm playwright test
 *
 * With the Python kernel, which doesn't, they check that nothing breaks.
 */
const KERNEL = process.env.CAPABILITIES_KERNEL ?? 'python3';

/** Code that prints whether the kernel received the announcement. */
const ANNOUNCED: Record<string, string> = {
  xr: 'cat(hera::frontend_has("r-jupyter.frontend-capabilities", protocol = 1))',
  python3: 'print(1 + 1)'
};
const EXPECTED: Record<string, string> = { xr: 'TRUE', python3: '2' };

const statusBar = (page: IJupyterLabPageFixture) =>
  page.locator('#jp-main-statusbar');

async function openNotebook(
  page: IJupyterLabPageFixture,
  tmpPath: string,
  name: string,
  source = ANNOUNCED[KERNEL]
) {
  const notebook = {
    cells: [
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source
      }
    ],
    metadata: { kernelspec: { name: KERNEL, display_name: KERNEL } },
    nbformat: 4,
    nbformat_minor: 5
  };
  await page.contents.uploadContent(
    JSON.stringify(notebook),
    'text',
    `${tmpPath}/${name}`
  );
  await page.notebook.openByPath(`${tmpPath}/${name}`);
  await page.notebook.activate(name);
  // Announcements are made once the kernel is idle.
  await statusBar(page).getByText('Idle').waitFor();
}

/**
 * Activates the notebook. A console opened from it has the same title, so
 * it is found by its class rather than its title.
 */
async function activateNotebook(page: IJupyterLabPageFixture) {
  await page.evaluate(() => {
    const app = (window as any).jupyterapp;
    for (const widget of app.shell.widgets('main')) {
      if (widget.hasClass('jp-NotebookPanel')) {
        app.shell.activateById(widget.id);
      }
    }
  });
}

/** Runs code in the console's kernel, once it is idle, and returns its output. */
async function runInConsole(
  page: IJupyterLabPageFixture,
  code: string
): Promise<string> {
  return page.evaluate(async code => {
    const app = (window as any).jupyterapp;
    const panel = [...app.shell.widgets('main')].find((widget: any) =>
      widget.hasClass('jp-ConsolePanel')
    ) as any;
    const kernel = panel?.sessionContext.session?.kernel;
    if (!kernel || kernel.status !== 'idle') {
      return '';
    }
    let output = '';
    const future = kernel.requestExecute({ code });
    future.onIOPub = (msg: any) => {
      if (msg.header.msg_type === 'stream') {
        output += msg.content.text;
      }
    };
    await future.done;
    return output.trim();
  }, code);
}

/** Runs the first cell and returns its output. */
async function check(page: IJupyterLabPageFixture): Promise<string> {
  await page.notebook.runCell(0);
  return (await page.notebook.getCellTextOutput(0))?.join('').trim() ?? '';
}

test.use({ autoGoto: false });

test('should emit an activation console message', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', message => {
    logs.push(message.text());
  });

  await page.goto();

  expect(
    logs.filter(
      s =>
        s ===
        'JupyterLab extension @r-jupyter/jupyterlab-frontend-capabilities is activated!'
    )
  ).toHaveLength(1);
});

test.describe(`announcing to the ${KERNEL} kernel`, () => {
  // Galata's mock of the kernels API answers a restart with 201, where
  // JupyterLab expects 200, and the restart never ends: talk to the server.
  test.use({ kernels: null });

  test.beforeEach(async ({ page }) => {
    await page.goto();
  });

  test('the kernel knows what the frontend supports', async ({
    page,
    tmpPath
  }) => {
    await openNotebook(page, tmpPath, 'announce.ipynb');
    expect(await check(page)).toBe(EXPECTED[KERNEL]);
  });

  test('the announcement is made again after a restart', async ({
    page,
    tmpPath
  }) => {
    await openNotebook(page, tmpPath, 'restart.ipynb');
    expect(await check(page)).toBe(EXPECTED[KERNEL]);

    await page.evaluate(() => {
      void (window as any).jupyterapp.commands.execute('kernelmenu:restart');
    });
    await page.locator('.jp-Dialog .jp-mod-accept').click();
    await expect(page.locator('.jp-Dialog')).toHaveCount(0);
    await statusBar(page).getByText('Idle').waitFor();
    expect(await check(page)).toBe(EXPECTED[KERNEL]);
  });

  test('a console on the same kernel announces once', async ({
    page,
    tmpPath
  }) => {
    test.skip(KERNEL !== 'xr', 'needs a kernel that registers the target');

    await openNotebook(
      page,
      tmpPath,
      'console.ipynb',
      'cat(length(hera::frontend_capabilities()))'
    );
    expect(await check(page)).toBe('1');

    await page.evaluate(() =>
      (window as any).jupyterapp.commands.execute('notebook:create-console')
    );
    await expect(page.locator('.jp-CodeConsole')).toBeVisible();
    await statusBar(page).getByText('Idle').waitFor();
    await activateNotebook(page);
    expect(await check(page)).toBe('1');
  });

  test('a console with its own kernel announces', async ({ page }) => {
    test.skip(KERNEL !== 'xr', 'needs a kernel that registers the target');

    await page.evaluate(
      kernel =>
        (window as any).jupyterapp.commands.execute('console:create', {
          kernelPreference: { name: kernel }
        }),
      KERNEL
    );
    await expect(page.locator('.jp-CodeConsole')).toBeVisible();
    await expect
      .poll(() => runInConsole(page, ANNOUNCED[KERNEL]), { timeout: 30000 })
      .toBe(EXPECTED[KERNEL]);
  });

  test('another page announces to a running kernel', async ({
    page,
    tmpPath
  }) => {
    test.skip(KERNEL !== 'xr', 'needs a kernel that registers the target');

    await openNotebook(
      page,
      tmpPath,
      'pages.ipynb',
      'cat(length(hera::frontend_capabilities()))'
    );
    expect(await check(page)).toBe('1');

    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.locator('.jp-NotebookPanel').waitFor();
    await other.locator('#jp-main-statusbar').getByText('Idle').waitFor();
    await expect.poll(() => check(page)).toBe('2');

    await other.close({ runBeforeUnload: true });
    await expect.poll(() => check(page), { timeout: 15000 }).toBe('1');
  });

  test('extensions register through the command, and withdraw', async ({
    page,
    tmpPath
  }) => {
    test.skip(KERNEL !== 'xr', 'needs a kernel that registers the target');

    await openNotebook(
      page,
      tmpPath,
      'command.ipynb',
      'cat(hera::frontend_has("test.target", protocol = 2))'
    );
    expect(await check(page)).toBe('FALSE');

    await page.evaluate(async () => {
      const app = (window as any).jupyterapp;
      (window as any).registration = await app.commands.execute(
        'frontend-capabilities:register',
        { name: 'test.target', protocols: [1, 2] }
      );
    });
    await expect.poll(() => check(page)).toBe('TRUE');

    await page.evaluate(() => (window as any).registration.dispose());
    await expect.poll(() => check(page)).toBe('FALSE');
  });
});
