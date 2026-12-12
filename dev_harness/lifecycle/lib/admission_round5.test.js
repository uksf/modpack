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

function depthAt(source, at) {
  let depth = 0
  for (let index = 0; index < at; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') depth -= 1
  }
  return depth
}

function tokenAckCompletes(ackSource, deliverSource) {
  const had = ackSource.indexOf('_hadToken')
  if (had < 0) return false
  if (/_state set \[5,\s*true\]/.test(ackSource.slice(0, had))) return false
  if (!/_state set \[7,\s*true\]/.test(ackSource.slice(had))) return false
  const at = deliverSource.indexOf('private _finished')
  if (at < 0) return false
  const expr = deliverSource.slice(at, deliverSource.indexOf(';', at))
  return expr.includes('_tokenAcked') && !expr.includes('_tokenSent')
}

function retriesIssue(deliverSource, ownerSource) {
  return !ownerSource.includes('_token = "error"') && !deliverSource.includes('_token = "error"') && deliverSource.includes('telemetryIssueToken')
}

function invalidatesAtEntry(source) {
  const openAt = source.indexOf('telemetryOpen')
  const clearAt = source.indexOf('GVAR(openAdmission) = []')
  return clearAt >= 0 && clearAt < openAt && depthAt(source, clearAt) === 0
}

function checksBeforeOpen(source) {
  const openAt = source.indexOf('telemetryOpen')
  const before = source.slice(0, openAt)
  return before.includes('isNotEqualTo _owned') || before.includes('isNotEqualTo _expected')
}

function clientReady(world, source) {
  const pending = world.pending
  if (!Array.isArray(pending) || pending.length < 3) return
  if (pending[0] !== world.runId || pending[1] !== world.producerId) return
  const token = pending[2]
  const writeAt = source.indexOf('telemetryToken')
  const clearAt = source.indexOf('GVAR(pendingToken) = []')
  const ackAt = source.indexOf('admitAck')
  const failAt = source.indexOf('exitWith', writeAt)
  const storesAfterWrite = writeAt >= 0 && clearAt > writeAt && ackAt > clearAt && depthAt(source, failAt) === 0
  world.writes.push(token)
  if (!storesAfterWrite) {
    world.pending = []
    world.acks.push([world.producerId, token !== ''])
    if (token !== '') world.stored = token
    return
  }
  if (!(token === '' || world.writeOk)) return
  world.pending = []
  if (token !== '') world.stored = token
  world.acks.push([world.producerId, token !== ''])
}

function clientReceive(world, payload, writeOk) {
  world.pending = [world.runId, world.producerId, payload]
  world.writeOk = writeOk
  world.captureActive = true
  clientReady(world, world.readySource)
}

function applyAck(world, hadToken) {
  if (!world.state) return
  if (world.separateAck) {
    if (hadToken) world.state.tokenAcked = true
    else world.state.acked = true
    return
  }
  world.state.acked = true
  if (hadToken) world.state.tokenSent = true
}

function tick(world, now) {
  const state = world.state
  if (!state) return
  if (!state.headless && state.token === '') {
    const result = world.api.result()
    if (result.startsWith('token:')) {
      state.token = result.slice(6)
    } else if (result !== 'pending') {
      if (!world.retryIssue) state.token = 'error'
      else if (state.lastIssue < 0 || now - state.lastIssue >= 2) {
        world.api.issue()
        state.lastIssue = now
      }
    }
  }
  const haveToken = state.token !== '' && state.token !== 'error'
  const finished = world.separateAck
    ? state.tokenAcked
    : state.acked && (state.token === 'error' || (haveToken && state.tokenSent))
  if (finished) {
    world.state = null
    return
  }
  const due = state.lastSend < 0 || now - state.lastSend >= 2
  const shouldSend = haveToken ? !state.tokenSent || (!state.tokenAcked && due) : !state.emptySent || (!state.acked && due)
  if (!world.unit || !shouldSend) return
  world.outbox.push(haveToken ? state.token : '')
  state.emptySent = true
  if (haveToken) state.tokenSent = true
  state.lastSend = now
}

function admit(world, now) {
  world.api.issue()
  world.state = {
    headless: false,
    token: '',
    emptySent: false,
    tokenSent: false,
    acked: false,
    tokenAcked: false,
    lastSend: -1,
    lastIssue: now,
  }
  world.runId = 'run-a'
  world.producerId = 2
  world.unit = true
  tick(world, now)
}

function serverWorld(api) {
  const deliverSource = body('fnc_admitDeliver.sqf')
  const ackSource = body('fnc_admitAck.sqf')
  const ownerSource = body('fnc_admitOwner.sqf')
  return {
    api,
    deliverSource,
    ackSource,
    ownerSource,
    readySource: body('fnc_clientReady.sqf'),
    separateAck: tokenAckCompletes(ackSource, deliverSource),
    retryIssue: retriesIssue(deliverSource, ownerSource),
    outbox: [],
    acks: [],
    writes: [],
    pending: [],
    captureActive: false,
    stored: undefined,
  }
}

test('an empty ack does not retire a token admission, and a failed token write is resent', () => {
  const api = {
    ready: false,
    issue() { return 'pending' },
    result() { return this.ready ? 'token:secret' : 'pending' },
  }
  const world = serverWorld(api)
  admit(world, 0)
  assert.deepEqual(world.outbox.shift(), '')
  clientReceive(world, '', true)
  assert.deepEqual(world.acks.at(-1), [2, false])
  api.ready = true
  tick(world, 1)
  assert.equal(world.outbox.at(-1), 'secret')
  clientReceive(world, world.outbox.pop(), false)
  assert.equal(world.acks.length, 1)
  assert.equal(world.stored, undefined)
  applyAck(world, false)
  tick(world, 1.1)
  assert.ok(world.state, 'empty ack retired the token admission')
  tick(world, 3.1)
  assert.equal(world.outbox.at(-1), 'secret', 'server did not resend the token')
  clientReceive(world, world.outbox.pop(), true)
  assert.equal(world.stored, 'secret')
  assert.deepEqual(world.acks.at(-1), [2, true])
  applyAck(world, true)
  tick(world, 3.2)
  assert.equal(world.state, null)
  assert.equal(world.writes.filter((token) => token === 'secret').length, 2)
})

test('a 503 token issue stays pending, retries, and persists the token', () => {
  let issues = 0
  const api = {
    issue() {
      issues += 1
      return 'pending'
    },
    result() {
      return issues <= 1 ? 'error:http 503' : 'token:abc'
    },
  }
  const world = serverWorld(api)
  admit(world, 0)
  assert.equal(world.outbox.shift(), '')
  clientReceive(world, '', true)
  applyAck(world, false)
  tick(world, 0.6)
  assert.ok(world.state, '503 retired the admission')
  assert.equal(world.stored, undefined)
  tick(world, 2)
  assert.equal(issues, 2, 'server did not reissue after 503')
  tick(world, 2.1)
  assert.equal(world.outbox.at(-1), 'abc', 'retried issue did not deliver a token')
  clientReceive(world, world.outbox.pop(), true)
  assert.equal(world.stored, 'abc')
  applyAck(world, true)
  tick(world, 2.2)
  assert.equal(world.state, null)
  assert.equal(world.ownerSource.includes('_token = "error"'), false)
})

function extensionOpen(world, run, producer, role) {
  if (world.forceBusy) {
    world.forceBusy = false
    return 'error: busy'
  }
  if (world.writer && world.writer.state === 'open' && (world.writer.run !== run || world.writer.producer !== producer)) {
    world.writer.state = 'sealing'
    return 'error: busy'
  }
  if (world.writer && world.writer.state === 'open') return 'ok'
  world.writer = { run, producer, role, state: 'open' }
  return 'ok'
}

function captureStart(world, run, producer, role) {
  if (world.sealStarted) return false
  if (invalidatesAtEntry(world.startSource) && checksBeforeOpen(world.retrySource)) world.openAdmission = null
  if (world.captureActive) {
    return world.runId === run && world.producerId === producer
  }
  const result = extensionOpen(world, run, producer, role)
  if (result === 'error: busy' || result === 'error: timeout') {
    world.openAdmission = { run, producer, role }
    world.retry = true
    return false
  }
  if (result !== 'ok') return false
  world.captureActive = true
  world.runId = run
  world.producerId = producer
  world.role = role
  return true
}

function retryTick(world) {
  if (!world.retry) return
  if (world.sealStarted || !world.openAdmission) {
    world.retry = false
    world.openAdmission = null
    return
  }
  const owned = world.openAdmission
  if (checksBeforeOpen(world.retrySource) && world.openAdmission !== owned) return
  const result = extensionOpen(world, owned.run, owned.producer, owned.role)
  if (world.openAdmission !== owned) return
  if (result === 'error: busy' || result === 'error: timeout') return
  world.retry = false
  world.openAdmission = null
  if (result === 'ok') captureStart(world, owned.run, owned.producer, owned.role)
}

test('a direct-success admission invalidates a busy retry before that retry can seal it', () => {
  const world = {
    startSource: body('fnc_captureStart.sqf'),
    retrySource: body('fnc_captureRetry.sqf'),
    sealStarted: false,
    captureActive: false,
    openAdmission: null,
    retry: false,
    forceBusy: true,
    writer: null,
    rows: [],
  }
  assert.equal(captureStart(world, 'run-a', 1, 'client'), false)
  assert.deepEqual(world.openAdmission, { run: 'run-a', producer: 1, role: 'client' })
  world.forceBusy = false
  assert.equal(captureStart(world, 'run-b', 2, 'client'), true)
  retryTick(world)
  assert.equal(world.writer && world.writer.state, 'open', `writer became ${world.writer && world.writer.state}`)
  assert.equal(world.writer.run, 'run-b')
  assert.equal(world.captureActive && world.producerId === 2, true)
  const accepted = world.writer.state === 'open' && world.runId === 'run-b' && world.producerId === 2
  if (accepted) world.rows.push('b-row')
  assert.deepEqual(world.rows, ['b-row'])
  assert.equal(checksBeforeOpen(world.retrySource), true)
})
