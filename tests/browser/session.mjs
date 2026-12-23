import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

async function monitor(page) {
  const context = page.context()
  const events = []
  for (const event of ['request', 'console', 'weberror']) {
    context.on(event, () => events.push(event))
  }
  page.on('websocket', () => events.push('websocket'))
  // Chromium can notify observers on the first enumeration of an empty database list.
  assert.equal(await page.evaluate(async () => (await indexedDB.databases()).length), 0)
  const session = await context.newCDPSession(page)
  const origin = new URL(page.url()).origin
  await session.send('DOMStorage.enable')
  await session.send('Storage.trackIndexedDBForOrigin', { origin })
  await session.send('Storage.trackCacheStorageForOrigin', { origin })
  for (const event of [
    'DOMStorage.domStorageItemAdded', 'DOMStorage.domStorageItemUpdated',
    'Storage.indexedDBListUpdated', 'Storage.indexedDBContentUpdated',
    'Storage.cacheStorageListUpdated', 'Storage.cacheStorageContentUpdated',
  ]) {
    session.on(event, () => events.push(event))
  }
  await context.setOffline(true)
  return async () => {
    assert.deepEqual(await context.cookies(), [])
    assert.deepEqual(await page.evaluate(async () => ({
      online: navigator.onLine,
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
      files: !(await (await navigator.storage.getDirectory()).keys().next()).done,
    })), { online: false, local: 0, session: 0, databases: 0, caches: 0, files: false })
    assert.deepEqual(events, [])
  }
}

export async function withBrowser(run) {
  const client = fileURLToPath(new URL('client.ts', import.meta.url))
  const bundle = await build({ entryPoints: [client], bundle: true, write: false, format: 'esm' })
  const browser = await chromium.launch()
  try {
    console.log('Chromium', browser.version())
    const page = await browser.newPage({ serviceWorkers: 'block' })
    await page.route('https://reader.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto('https://reader.test/')
    await page.addScriptTag({ type: 'module', content: bundle.outputFiles[0].text })
    await page.waitForFunction(() => typeof window.probe === 'function')
    const checkPrivacy = await monitor(page)
    let workers = 0
    page.on('worker', () => workers++)
    async function probe(bytes, mode, dictionaries, substitute) {
      const result = await page.evaluate(args => window.probe(...args), [[...bytes], mode, dictionaries, substitute])
      await Promise.all(page.workers().map(worker => worker.waitForEvent('close', { timeout: 3000 })))
      assert.equal(page.workers().length, 0)
      return result
    }
    await run(probe)
    assert.ok(workers > 0)
    console.log('Closed workers', workers)
    await checkPrivacy()
    console.log('OK offline, no requests, logs or storage writes detected')
  } finally {
    await browser.close()
  }
}
