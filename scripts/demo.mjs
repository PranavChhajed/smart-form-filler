import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { startServer } from './serve.mjs';

// A dedicated profile keeps this local development run out of your everyday browser.
const server = await startServer();
let context;
try {
  context = await chromium.launchPersistentContext(resolve('.browser-profile'), {
    channel: 'chrome',
    headless: false,
    viewport: null,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging']
  });
  const connection = await context.browser().newBrowserCDPSession();
  const { id } = await connection.send('Extensions.loadUnpacked', { path: resolve('dist') });
  const form = context.pages()[0] || await context.newPage();
  await form.goto('http://127.0.0.1:4173/forms.html');
  const settings = await context.newPage();
  await settings.goto(`chrome-extension://${id}/settings.html`);
  await settings.locator('#firstName').waitFor();
  await settings.bringToFront();
  console.log('Smart Form Filler is running in Chrome.');
  console.log('Profile editor opened. Save your details, then switch to the test form tab.');
  console.log('Test form: http://127.0.0.1:4173/forms.html');
  console.log('Close this Chrome window to stop the local demo.');
  await new Promise(resolve => context.on('close', resolve));
} catch (error) {
  console.error(error.message);
  await context?.close();
  process.exitCode = 1;
} finally {
  await new Promise(resolve => server.close(resolve));
}
