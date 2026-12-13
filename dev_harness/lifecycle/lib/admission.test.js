import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../addons/telemetry/functions')

function body(name) {
  const source = readFileSync(join(root, name), 'utf8')
  return source.slice(source.lastIndexOf('*/') + 2)
}

function blockAfter(source, marker) {
  const at = source.indexOf(marker)
  assert.notEqual(at, -1, marker)
  const opened = source.indexOf('{', source.indexOf('exitWith', at))
  let depth = 0
  for (let index = opened; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(opened, index + 1)
    }
  }
  throw new Error(`unclosed ${marker}`)
}

function depthAt(source, at) {
  let depth = 0
  for (let index = 0; index < at; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') depth -= 1
  }
  return depth
}

function clientReady(world, writeOk) {
  const source = body('fnc_clientReady.sqf')
  const pending = world.pending
  if (!Array.isArray(pending) || pending.length < 3) return
  if (pending[0] !== world.runId || pending[1] !== world.producerId) return
  const token = pending[2]
  const writeAt = source.indexOf('telemetryToken')
  const clearAt = source.indexOf('GVAR(pendingToken) = []')
  const ackAt = source.indexOf('admitAck')
  const failAt = source.indexOf('exitWith', writeAt)
  const storesAfterWrite = writeAt >= 0 && clearAt > writeAt && ackAt > clearAt && depthAt(source, failAt) === 0
  if (!storesAfterWrite) {
    world.pending = []
    world.acks.push([world.producerId, token !== ''])
    return
  }
  const stored = token === '' || writeOk
  if (!stored) return
  world.pending = []
  world.acks.push([world.producerId, token !== ''])
}

function captureStart(world, runId, producerId, role) {
  const source = body('fnc_captureStart.sqf')
  if (source.includes('sealStarted') && world.sealStarted) return false
  if (!world.captureActive) {
    world.captureActive = true
    world.runId = runId
    world.producerId = producerId
    world.role = role
    clientReady(world, true)
    return true
  }
  const branch = blockAfter(source, 'captureActive')
  const matches = branch.includes('GVAR(runId)') && branch.includes('GVAR(producerId)') && branch.includes('clientReady')
  if (!matches || world.runId !== runId || world.producerId !== producerId) return false
  clientReady(world, world.writeOk)
  return true
}

function retryContinues(source, ticks, sealed) {
  if (source.includes('diag_tickTime + 30') || source.includes('diag_tickTime >= _deadline')) return ticks < 30
  if (sealed && source.includes('sealStarted')) return false
  return true
}

test('a later matching token is stored without reopening and a failed write is not acknowledged', () => {
  const world = { captureActive: false, sealStarted: false, pending: ['run-a', 2, ''], acks: [], writeOk: true }
  assert.equal(captureStart(world, 'run-a', 2, 'client'), true)
  assert.equal(world.acks.at(-1)[1], false)
  world.pending = ['run-a', 2, 'secret']
  world.writeOk = false
  assert.equal(captureStart(world, 'run-a', 2, 'client'), true)
  assert.equal(world.captureActive, true)
  assert.deepEqual(world.pending, ['run-a', 2, 'secret'])
  assert.equal(world.acks.length, 1)
  world.writeOk = true
  assert.equal(captureStart(world, 'run-a', 2, 'client'), true)
  assert.deepEqual(world.pending, [])
  assert.deepEqual(world.acks.at(-1), [2, true])
  world.pending = ['run-b', 2, 'other']
  assert.equal(captureStart(world, 'run-b', 2, 'client'), false)
  assert.equal(world.acks.length, 2)
})

test('a busy open keeps retrying past thirty seconds until seal cancels it', () => {
  const source = body('fnc_captureRetry.sqf')
  assert.equal(retryContinues(source, 31, false), true)
  assert.equal(retryContinues(source, 31, true), false)
  assert.equal(body('fnc_captureStart.sqf').includes('sealStarted'), true)
  assert.equal(body('fnc_clientAdmit.sqf').includes('sealStarted'), true)
  assert.equal(body('fnc_admitDeliver.sqf').includes('sealStarted'), true)
})

test('a terminal seal error is reported before the deadline and not replaced by the initial reply', () => {
  const source = body('fnc_seal.sqf')
  const wait = source.indexOf('diag_tickTime < _deadline')
  const guard = source.slice(Math.max(0, wait - 180), wait)
  assert.equal(guard.includes('_sealStatus isNotEqualTo "error"'), true)
  assert.equal(source.includes('_sealReply'), false)
  const warning = source.indexOf('[_warning] call FUNC(captureLimit)')
  assert.ok(warning >= 0 && warning < wait, 'drained warning must be logged before seal keeps waiting')
})
