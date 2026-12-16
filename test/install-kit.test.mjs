// install-kit 的两个脚本都是小工具，这里既验证它们的拒绝路径，也验证成功路径：
// 拒绝（源=目标、目录不存在）、--check 不写盘、正常同步真的把文件复制过去、
// restore 真的写出正确的 locations.json 且不留下临时文件。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const syncScript = join(here, '..', 'install-kit', 'tools', 'sync-data.mjs')
const restoreScript = join(here, '..', 'install-kit', 'tools', 'restore-old-data.mjs')

const run = (script, args, env) => spawnSync(process.execPath, [script, ...args], {
  encoding: 'utf8',
  env: { ...process.env, ...env },
})

test('sync-data refuses when source and target are the same directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const result = run(syncScript, ['--from', dir, '--to', dir])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /相同/u)
})

test('sync-data sees through case and trailing separators in the same-path check', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const same = `${dir.toUpperCase()}\\`
  const result = run(syncScript, ['--from', dir, '--to', same])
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

test('sync-data copies a missing file and leaves the source alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const from = join(root, 'old')
  const to = join(root, 'new')
  mkdirSync(join(from, 'sessions', 'deep'), { recursive: true })
  mkdirSync(to, { recursive: true })
  writeFileSync(join(from, 'sessions', 'deep', 'a.json'), '{"kept":true}')
  writeFileSync(join(from, 'top.txt'), 'hello')
  const result = run(syncScript, ['--from', from, '--to', to])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(join(to, 'top.txt'), 'utf8'), 'hello')
  assert.equal(readFileSync(join(to, 'sessions', 'deep', 'a.json'), 'utf8'), '{"kept":true}')
  assert.equal(readFileSync(join(from, 'top.txt'), 'utf8'), 'hello')
})

test('sync-data never deletes a file the target has and the source does not', () => {
  const root = mkdtempSync(join(tmpdir(), 'linkbots-sync-'))
  const from = join(root, 'old')
  const to = join(root, 'new')
  mkdirSync(from, { recursive: true })
  mkdirSync(to, { recursive: true })
  writeFileSync(join(from, 'old.txt'), 'from-source')
  writeFileSync(join(to, 'only-in-target.txt'), 'keep me')
  const result = run(syncScript, ['--from', from, '--to', to])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(readFileSync(join(to, 'only-in-target.txt'), 'utf8'), 'keep me')
  assert.equal(readFileSync(join(to, 'old.txt'), 'utf8'), 'from-source')
})

test('restore-old-data refuses a target directory that does not exist', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linkbots-restore-'))
  const result = run(restoreScript, ['--to', join(dir, 'missing')])
  assert.equal(result.status, 1)
  assert.match(result.stderr, /找不到要回退到的数据目录/u)
})

test('restore-old-data writes the locations file and keeps a copy of the previous one', () => {
  const appData = mkdtempSync(join(tmpdir(), 'linkbots-restore-'))
  const oldHome = join(appData, 'old-home')
  mkdirSync(oldHome, { recursive: true })
  mkdirSync(join(appData, 'LinkBot'), { recursive: true })
  const loc = join(appData, 'LinkBot', 'locations.json')
  writeFileSync(loc, JSON.stringify({ dataDir: 'D:\\LinkBots\\data', workspace: 'D:\\LinkBots\\data\\workspace' }))

  const result = run(restoreScript, ['--to', oldHome], { APPDATA: appData })
  assert.equal(result.status, 0, result.stderr)

  const written = JSON.parse(readFileSync(loc, 'utf8'))
  assert.equal(written.dataDir, oldHome)
  assert.equal(written.workspace, join(oldHome, 'workspace'))

  // 运行前的指针另存了一份，可作恢复点。
  const backups = readdirSync(join(appData, 'LinkBot')).filter((name) => name.startsWith('locations.json.bak-'))
  assert.equal(backups.length, 1)
  assert.equal(JSON.parse(readFileSync(join(appData, 'LinkBot', backups[0]), 'utf8')).dataDir, 'D:\\LinkBots\\data')

  // 原子写不留临时文件。
  assert.equal(readdirSync(join(appData, 'LinkBot')).some((name) => name.includes('.tmp-')), false)
  assert.equal(statSync(loc).isFile(), true)
})
