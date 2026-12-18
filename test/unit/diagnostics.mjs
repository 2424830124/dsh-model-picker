import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { sanitizeDiagnostic } from '../../shared/diagnostics.js'
import { apply } from '../../index.js'

assert.equal(sanitizeDiagnostic('token=abc&x=1'), 'token=[redacted]&x=1')
assert.equal(sanitizeDiagnostic('?token=abc&x=1'), '?token=[redacted]&x=1')
assert.equal(sanitizeDiagnostic('Authorization: Bearer abc123'), 'Authorization: [redacted]')
assert.equal(sanitizeDiagnostic('{"apiKey":"secret"}'), '{"apiKey":"[redacted]"}')
assert.equal(sanitizeDiagnostic('a' + String.fromCharCode(0) + 'b'), 'a b')
assert.equal(sanitizeDiagnostic('123456', 4), '1234')

// Exercise the published Host entry too: it must use the same redaction policy.
let handler
const messages = []
apply({
  logger: { info: (message) => messages.push(message) },
  get: () => undefined,
  inject: (_dependencies, callback) => callback({
    webServer: { register: (route) => { handler = route.handler; return () => {} } },
    effect: () => {}
  })
})
for (const [stage, expected] of [
  ['Authorization: Bearer abc123', 'Authorization: [redacted]'],
  ['?token=abc&x=1', '?token=[redacted]&x=1'],
  ['a' + String.fromCharCode(0) + 'b', 'a b']
]) {
  const req = new EventEmitter()
  req.method = 'POST'
  req.url = '/model-picker/client-log'
  const res = { end: () => {}, statusCode: 0 }
  const done = handler(req, res)
  req.emit('data', Buffer.from(JSON.stringify({ stage })))
  req.emit('end')
  await done
  assert.equal(res.statusCode, 204)
  assert.equal(messages.at(-1), `[model-picker] 客户端自检：${expected}`)
}

console.log('diagnostics.mjs OK — shared client/Host redaction and bounded text')
