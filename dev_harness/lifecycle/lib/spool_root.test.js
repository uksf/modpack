import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))
const functions = join(here, '../../../addons/telemetry/functions')

function body(name) {
  const source = readFileSync(join(functions, name), 'utf8')
  return source.slice(source.lastIndexOf('*/') + 2)
}

function applyFormat(format, values) {
  return format.replace(/%(\d)/g, (_, index) => values[Number(index) - 1])
}

function spoolBranch(source) {
  const at = source.indexOf('"error: spool root"')
  if (at < 0) return { started: true, reason: '', retried: true }
  const next = source.indexOf('if (_result isNotEqualTo "ok")', at)
  const branch = source.slice(at, next < 0 ? source.length : next)
  const reason = (branch.match(/"([^"]+)"\] call FUNC\(alertMissing\)/) || [])[1] || ''
  return {
    started: false,
    reason,
    retried: branch.includes('captureRetry') || branch.includes('telemetryOpen') || branch.includes('telemetryToken'),
  }
}

function raised(source, name, uid, producer, reason) {
  const branchAt = source.indexOf('if (_reason isNotEqualTo "")')
  if (reason !== '' && branchAt >= 0) {
    const branch = source.slice(branchAt, source.indexOf('};', branchAt))
    const formats = [...branch.matchAll(/format \["([^"]+)"/g)].map(match => match[1])
    return {
      log: `[UKSF] (telemetry) WARNING: ${applyFormat(formats[0], [reason, name, uid, String(producer)])}`,
      hint: applyFormat(formats[1], [reason, name, uid]),
    }
  }
  const line = source.match(/format \["(Missing extension:[^"]+)"/)[1]
  const hint = source.match(/format \["(Missing telemetry extension:[^"]+)"/)[1]
  return {
    log: `[UKSF] (telemetry) WARNING: ${applyFormat(line, [name, uid, String(producer)])}`,
    hint: applyFormat(hint, [name, uid]),
  }
}

test('an unresolved client spool does not start capture and explains why', () => {
  const start = body('fnc_captureStart.sqf')
  const missing = body('fnc_alertMissing.sqf')
  const raise = body('fnc_alertRaise.sqf')
  const outcome = spoolBranch(start)
  assert.equal(outcome.started, false, 'capture started without a spool path')
  assert.equal(outcome.retried, false, 'unresolved spool path was retried or given a token')
  assert.notEqual(outcome.reason, '', 'spool failure did not explain why')
  assert.match(missing, /_reason/, 'client did not forward the reason')
  const report = raised(raise, 'Pilot', 'uid', 2, outcome.reason)
  assert.match(report.log, new RegExp(outcome.reason))
  assert.match(report.log, /Pilot \(uid\) producer 2/)
  assert.match(report.hint, new RegExp(outcome.reason))
  assert.match(report.hint, /Pilot \(uid\)/)
  const unchanged = raised(raise, 'Pilot', 'uid', 2, '')
  assert.equal(unchanged.log, '[UKSF] (telemetry) WARNING: Missing extension: Pilot (uid) producer 2')
  assert.equal(unchanged.hint, 'Missing telemetry extension: Pilot (uid)')
})

test('the capture harness reads the per-user client spool', () => {
  const harness = readFileSync(join(here, 'captured.js'), 'utf8')
  assert.match(harness, /LOCALAPPDATA[\s\S]{0,120}UKSF[\s\S]{0,40}telemetry/)
})
