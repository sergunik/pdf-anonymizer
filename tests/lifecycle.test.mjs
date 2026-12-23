import assert from 'node:assert/strict'
import test from 'node:test'
import { anonymizePdf } from '../dist/anonymize.js'
import { AnonymizeError } from '../dist/index.js'

const file = new File(['input'], 'private.pdf')
const pages = [{ page: 1, text: 'synthetic' }]

const fullCycle = ['open', 'read', 'write', 'verify', 'close']
for (const [failures, code, calls = fullCycle] of [
  [[], null],
  [['open'], 'INVALID_PDF', ['open', 'close']],
  [['read'], 'UNSUPPORTED_PDF', ['open', 'read', 'close']],
  [['write'], 'UNSUPPORTED_PDF', ['open', 'read', 'write', 'close']],
  [['verify'], 'VERIFICATION_FAILED'],
  [['verify', 'close'], 'VERIFICATION_FAILED'],
  [['close'], 'UNSUPPORTED_PDF'],
]) {
  const outcome = failures.length ? failures.join(' and ') + ' failure' : 'success'
  test(`adapter lifecycle on ${outcome}`, async () => {
    const events = []
    const saved = new TextEncoder().encode('output')
    let written
    function record(operation) {
      events.push(operation)
      if (!failures.includes(operation)) return
      throw new Error('private engine details')
    }
    const adapter = {
      async open(bytes) {
        record('open')
        bytes.fill(0)
      },
      async read() {
        record('read')
        return pages
      },
      async write(plan) {
        record('write')
        written = plan
        return saved
      },
      async verify(bytes, plan) {
        await Promise.resolve()
        assert.equal(plan, written)
        assert.equal(bytes, saved)
        record('verify')
      },
      async close() {
        record('close')
      },
    }
    const result = anonymizePdf(file, adapter, { sensitiveWords: ['synthetic'] })
    if (code) {
      await assert.rejects(result, error => {
        assert.ok(error instanceof AnonymizeError)
        assert.equal(error.code, code)
        assert.equal(error.message, code)
        assert.equal(error.cause, undefined)
        assert.equal(error.file, undefined)
        return true
      })
    } else {
      const { file: output, ...stats } = await result
      assert.deepEqual(stats, { redactions: 1, pages: 1, warnings: ['VISUAL_CODES_NOT_CHECKED'] })
      assert.equal(output.type, 'application/pdf')
      assert.equal(await output.text(), 'output')
    }
    assert.deepEqual(events, calls)
    assert.equal(await file.text(), 'input')
  })
}
