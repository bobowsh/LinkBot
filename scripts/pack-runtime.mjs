// Pack the DSH runtime (runtime/) into one 7z archive, build/dsh-runtime.7z.
//
// The archive holds the runtime's own entries at its root (node_modules, package.json, …), so
// unpacking it into a directory yields that directory's content. The app ships the archive as an
// extraResource: the NSIS installer unpacks it at install time, and a portable copy unpacks it on
// first start (src/runtime.mjs).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { findSevenZip } from './seven-zip.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const appDir = join(here, '..')

export const runtimeDir = (root = appDir) => join(root, 'runtime')
export const archivePath = (root = appDir) => join(root, 'build', 'dsh-runtime.7z')

/**
 * Pack the runtime tree.
 * @param {{ runtime?: string, archive?: string, level?: number, sevenZip?: string }} [options]
 * @returns {Promise<{ archive: string, bytes: number, entries: string[] }>}
 */
export async function packRuntime(options = {}) {
  const runtime = options.runtime ?? runtimeDir()
  const archive = options.archive ?? archivePath()
  const level = options.level ?? 5
  const sevenZip = options.sevenZip ?? findSevenZip()
  if (!existsSync(join(runtime, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))) {
    throw new Error(`${runtime} 里没有 DSH：请先运行 npm run runtime`)
  }
  const entries = readdirSync(runtime).filter((name) => name !== '.npm-cache')
  mkdirSync(dirname(archive), { recursive: true })
  rmSync(archive, { force: true })
  await new Promise((resolve, reject) => {
    const child = spawn(sevenZip, ['a', '-t7z', `-mx=${String(level)}`, '-mmt=on', '-bso0', '-bsp0', archive, ...entries], {
      cwd: runtime,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let output = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => { output += chunk })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`7z 打包 DSH 运行时失败（退出码 ${String(code)}）：${output.trim().split('\n').slice(-3).join(' ')}`))
    })
  })
  return { archive, bytes: statSync(archive).size, entries }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({ options: { runtime: { type: 'string' }, archive: { type: 'string' }, level: { type: 'string' } } })
  const level = values.level === undefined ? 5 : Number(values.level)
  if (!Number.isInteger(level) || level < 0 || level > 9) throw new Error('--level 必须是 0 到 9 的整数')
  const { archive, bytes, entries } = await packRuntime({ runtime: values.runtime, archive: values.archive, level })
  console.log(`dsh-runtime 已打包：${archive}（${(bytes / 1048576).toFixed(1)} MB，压缩级别 ${String(level)}，顶层条目：${entries.join(', ')}）`)
}
