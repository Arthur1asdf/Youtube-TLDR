import { browser } from 'wxt/browser';
import { panel } from '../../src/panel';
import { defaults } from '../../src/shared';
const root = document.querySelector('main')!;
const request = (m: object) => browser.runtime.sendMessage(m);
async function start() {
  const data = await request({ action: 'get' });
  await panel(root, data?.settings || defaults, request, {
    reason: data?.reason,
    count: data?.count,
  });
}
void start().catch(() => (root.textContent = 'Could not load settings. Reopen the extension to retry.'));
