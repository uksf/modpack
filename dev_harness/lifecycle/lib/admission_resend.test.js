import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const functions = join(dirname(fileURLToPath(import.meta.url)), '../../../addons/telemetry/functions')

function deliverSource() {
  const file = process.env.UKSF_ADMIT_DELIVER || join(functions, 'fnc_admitDeliver.sqf')
  const source = readFileSync(file, 'utf8')
  return source.slice(source.lastIndexOf('*/') + 2)
}

function braceBlock(source, open) {
  let depth = 0
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, index)
    }
  }
  throw new Error('resend predicate missing')
}

function tokenResend(source, tokenSent, tokenAcked, due) {
  const marker = 'if (_haveToken) then {'
  const at = source.indexOf(marker)
  if (at < 0) throw new Error('resend predicate missing')
  const expr = braceBlock(source, at + marker.length - 1)
    .replaceAll('{', '(')
    .replaceAll('}', ')')
    .replaceAll('_tokenSent', tokenSent ? 'true' : 'false')
    .replaceAll('_tokenAcked', tokenAcked ? 'true' : 'false')
    .replaceAll('_due', due ? 'true' : 'false')
    .trim()
  if (expr.includes('_')) throw new Error(`predicate not taken from source: ${expr}`)
  return Function(`"use strict"; return (${expr});`)()
}

function resend(source, state) {
  if (!tokenResend(source, state.tokenSent, state.tokenAcked, state.due)) return null
  return state.token
}

test('a sent unacknowledged token is resent by the admitDeliver predicate', () => {
  const source = deliverSource()
  assert.equal(resend(source, { token: 'secret', tokenSent: true, tokenAcked: false, due: true }), 'secret', 'server did not resend the token')
  assert.equal(resend(source, { token: 'secret', tokenSent: false, tokenAcked: false, due: false }), 'secret')
  assert.equal(resend(source, { token: 'secret', tokenSent: true, tokenAcked: true, due: true }), null)
  assert.equal(resend(source, { token: 'secret', tokenSent: true, tokenAcked: false, due: false }), null)
})
