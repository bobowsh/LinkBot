// install-kit 的两个脚本都是纯函数式的小工具，这里只验证它们不会在参数上做危险动作：
// 源和目标相同要拒绝、目标不存在要拒绝、--check 绝不写文件。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const syncScript = join(here, '..', 'install-kit', 'tools', 'sync-data.mjs')
const restoreScript = join(here, '..', 'install-kit', 'tools', 'restore-old-data.mjs')

const run = (script, args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('sync-data refuses when source and target are the same directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const result = run(syncScript, ['--from', dir, '--to', dir])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /相同/u)
})

test('sync-data refuses a source directory that does not exist', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const result = run(syncScript, ['--from', join(dir, 'missing'), '--to', dir])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /找不到旧数据目录/u)
})

test('sync-data --check reports the difference and writes nothing', () => {
  const root = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const from = join(root, 'old')
  const to = join(root, 'new')
  mkdirSync(join(from, 'cache'), { recursive: true })
  mkdirSync(join(to, 'cache'), { recursive: true })
  writeFileSync(join(from, 'cache', 'a.json'), '{}')
  const before = readdirSync(to, { recursive: true }).length
  const result = run(syncScript, ['--check', '--from', from, '--to', to])
  assert.equal(result.status, 0)
  assert.match(result.stdout, /缺 1 个/u)
  assert.equal(readdirSync(to, { recursive: true }).length, before)
  assert.equal(existsSync(join(to, 'cache', 'a.json')), false)
})

test('restore-old-data refuses a target directory that does not exist', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linkbots-restore-'))
  const result = run(restoreScript, ['--to', join(dir, 'missing')])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /找不到要回退到的数据目录/u)
})
