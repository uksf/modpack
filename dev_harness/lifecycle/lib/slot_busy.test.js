import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))
const functions = join(here, '../../../addons/telemetry/functions')
const rust = join(here, '../../../extension/src/telemetry')

function body(file) {
  const source = readFileSync(file, 'utf8')
  const mark = source.lastIndexOf('*/')
  return mark < 0 ? source : source.slice(mark + 2)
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
  return ''
}

function contentionResult(lockSource, openSource) {
  const message = lockSource.match(/TryLockError::WouldBlock[^"]*"([^"]+)"/)?.[1]
  if (!message) throw new Error('lock contention message missing')
  const at = openSource.indexOf('fn reported(')
  if (at < 0) return `error: ${message}`
  const mapped = braceBlock(openSource, openSource.indexOf('{', at))
  if (mapped.includes(`"${message}"`) && mapped.includes('"error: busy"')) return 'error: busy'
  return `error: ${message}`
}

function schedulesRetry(source) {
  const at = source.indexOf('call FUNC(captureRetry)')
  const window = source.slice(Math.max(0, at - 240), at)
  return [...window.matchAll(/_result isEqualTo "([^"]+)"/g)].map(match => match[1])
}

function stillBlocked(source) {
  const line = source.split(/\r?\n/).find(item => item.includes('exitWith {}')) || ''
  return [...line.matchAll(/_result isEqualTo "([^"]+)"/g)].map(match => match[1])
}

function captureStart(world, fromRetry) {
  const result = world.lockHeld ? world.contention : 'ok'
  if (!fromRetry && world.retryable.includes(result)) {
    world.admission = { run: world.run, producer: world.producer, role: world.role }
    world.retrying = true
    return false
  }
  if (world.retryable.includes(result)) return false
  if (result !== 'ok') return false
  world.captureActive = true
  world.opened = { run: world.run, producer: world.producer, role: world.role }
  return true
}

function admitBegin(world) {
  world.missionStarts += 1
  return captureStart(world, false)
}

function retryTick(world) {
  if (!world.retrying || !world.admission) return
  const result = world.lockHeld ? world.contention : 'ok'
  if (world.continues.includes(result)) return
  world.retrying = false
  world.admission = null
  if (result === 'ok') captureStart(world, true)
}

test('a contended slot stays retryable and the same admission opens after release', () => {
  const start = body(join(functions, 'fnc_captureStart.sqf'))
  const retry = body(join(functions, 'fnc_captureRetry.sqf'))
  const world = {
    run: 'run-a',
    producer: 1,
    role: 'server',
    lockHeld: true,
    contention: contentionResult(readFileSync(join(rust, 'lock.rs'), 'utf8'), readFileSync(join(rust, 'open.rs'), 'utf8')),
    retryable: schedulesRetry(start),
    continues: stillBlocked(retry),
    missionStarts: 0,
    retrying: false,
    admission: null,
    captureActive: false,
    opened: null,
  }
  assert.equal(admitBegin(world), false)
  assert.equal(world.missionStarts, 1)
  world.lockHeld = false
  retryTick(world)
  assert.equal(world.captureActive, true, `retry did not open after ${world.contention}`)
  assert.equal(world.missionStarts, 1, 'retry started another mission')
  assert.deepEqual(world.opened, { run: 'run-a', producer: 1, role: 'server' })
})
