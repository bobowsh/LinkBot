// Install the DSH runtime's dependencies into runtime/node_modules with npm.
//
// The runtime is an ordinary npm project (runtime/package.json): a pinned @deepseek-ai/dsh and the
// bundles the desktop profile boots. Nothing is installed into the Electron app itself, so the
// shell's asar stays small and every DSH file is a plain file on disk.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runtimeDir } from './pack-runtime.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const appDir = join(here, '..')

/**
 * How to run npm: through the npm that started this script when there is one, otherwise the npm on
 * PATH. The arguments are this script's own literals, so the Windows command line is safe to build.
 * @param {string[]} args
 * @returns {{ command: string, args: string[] }}
 */
function npmCommand(args) {
  const execpath = process.env.npm_execpath
  if (execpath !== undefined && execpath.endsWith('.js')) return { command: process.execPath, args: [execpath, ...args] }
  if (process.platform === 'win32') return { command: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/s', '/c', `npm.cmd ${args.join(' ')}`] }
  return { command: 'npm', args }
}

/**
 * Run a command in the runtime directory and wait for it.
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 * @returns {Promise<void>}
 */
function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit' })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} ${args.join(' ')} 退出码 ${String(code)}`))
    })
  })
}

const runtime = runtimeDir(appDir)
// A lockfile makes the install reproducible; without one the first install creates it.
const installArgs = existsSync(join(runtime, 'package-lock.json'))
  ? ['ci', '--omit=dev', '--no-audit', '--no-fund']
  : ['install', '--omit=dev', '--no-audit', '--no-fund']
const { command, args } = npmCommand(installArgs)
await run(command, args, runtime)
if (!existsSync(join(runtime, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))) {
  throw new Error('DSH 运行时安装后仍缺少 node_modules/@deepseek-ai/dsh')
}
console.log(`DSH 运行时已就绪：${runtime}`)
