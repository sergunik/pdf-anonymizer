import assert from 'node:assert/strict'
import test from 'node:test'
import { withPdf } from '../dist/anonymize.js'
import { AnonymizeError } from '../dist/index.js'

const file = new File(['input'], 'private.pdf')
const pages = [{ page: 1, text: 'synthetic' }]

const fullCycle = ['open', 'read', 'process', 'close']
for (const [failures, code, calls = fullCycle] of [
  [[], null],
  [['open'], 'INVALID_PDF', ['open', 'close']],
  [['read'], 'UNSUPPORTED_PDF', ['open', 'read', 'close']],
  [['process'], 'VERIFICATION_FAILED'],
  [['process', 'close'], 'VERIFICATION_FAILED'],
  [['close'], 'UNSUPPORTED_PDF'],
]) {
  const outcome = failures.length ? failures.join(' and ') + ' failure' : 'success'
  test(`reader lifecycle on ${outcome}`, async () => {
    const events = []
    function record(operation) {
      events.push(operation)
      if (!failures.includes(operation)) return
      if (operation === 'process') throw new AnonymizeError('VERIFICATION_FAILED')
      throw new Error('private engine details')
    }
    const reader = {
      async open(bytes) {
        record('open')
        bytes.fill(0)
      },
      async read() {
        record('read')
        return pages
      },
      async close() {
        record('close')
      },
    }
    const result = withPdf(file, reader, async input => {
      await Promise.resolve()
      record('process')
      return input
    })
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
      assert.deepEqual(await result, pages)
    }
    assert.deepEqual(events, calls)
    assert.equal(await file.text(), 'input')
  })
}
