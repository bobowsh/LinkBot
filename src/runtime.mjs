// The DSH runtime: the pinned @deepseek-ai/dsh installation the shell runs the Host from.
//
// In development it is the npm-installed tree in ./runtime. A packaged app carries it as
// resources/dsh-runtime.7z: the NSIS installer unpacks it at install time (build/installer.nsh),
// and a portable copy unpacks it here on first start. The unpacked tree is plain files, never an
// asar: DSH loads native modules (node-pty, sharp, koffi) and spawns programs from it.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The file that tells a runtime directory apart from an empty one. */
const DSH_MANIFEST = join('node_modules', '@deepseek-ai', 'dsh', 'package.json')

/**
 * Where the runtime lives and where its archive sits, for a packaged app and for development.
 * @param {{ packaged: boolean, resourcesPath: string, appRoot: string }} options
 * @returns {{ dir: string, archive: string, marker: string }}
 */
export function runtimePaths({ packaged, resourcesPath, appRoot }) {
  const dir = packaged ? join(resourcesPath, 'dsh-runtime') : join(appRoot, 'runtime')
  const archive = packaged ? join(resourcesPath, 'dsh-runtime.7z') : join(appRoot, 'build', 'dsh-runtime.7z')
  return { dir, archive, marker: join(dir, 'runtime.json') }
}

/** Whether a directory holds an unpacked DSH installation. */
export function runtimeReady(dir) {
  return existsSync(join(dir, DSH_MANIFEST))
}

/** The version of DSH an unpacked runtime holds, or undefined. */
export function runtimeDshVersion(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, DSH_MANIFEST), 'utf8')).version
  } catch {
    return undefined
  }
}

/**
 * The 7z executable to unpack with: the one the app ships, then the usual installs, then PATH.
 * @param {{ packaged: boolean, resourcesPath: string }} options
 * @returns {string | undefined}
 */
export function findSevenZip({ packaged, resourcesPath }) {
  const candidates = [
    process.env.LINKBOT_7Z,
    packaged ? join(resourcesPath, 'tools', process.platform === 'win32' ? '7za.exe' : '7za') : undefined,
    process.platform === 'win32' ? 'C:\\Program Files\\7-Zip\\7z.exe' : undefined,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\7-Zip\\7z.exe' : undefined,
    process.platform === 'win32' ? '7z.exe' : '7z',
    '7za',
    '7zz',
  ]
  return candidates.find((candidate) => candidate !== undefined && candidate !== '')
}

/**
 * Unpack the runtime archive next to `dir`, replacing an older tree, and mark it with the app version.
 * @param {{ archive: string, dir: string, sevenZip: string, appVersion: string, onProgress?: (text: string) => void }} options
 * @returns {Promise<void>}
 */
export async function extractRuntime({ archive, dir, sevenZip, appVersion, onProgress = () => {} }) {
  const size = statSync(archive).size
  onProgress(`正在解压 DSH 运行时（${(size / 1048576).toFixed(0)} MB）…`)
  // A half-written tree must never look like a ready runtime: the old one goes first, and a failed
  // unpack leaves a directory without the DSH manifest, which the caller reports.
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  await new Promise((resolve, reject) => {
    // The archive holds the runtime's own entries at its root (node_modules, package.json, …).
    const child = spawn(sevenZip, ['x', archive, `-o${dir}`, '-y', '-bso0', '-bsp0'], { stdio: ['ignore', 'ignore', 'pipe'] })
    let output = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => { output += chunk })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`7z 无法解压 DSH 运行时（退出码 ${String(code)}）：${output.trim().split('\n').slice(-3).join(' ')}`))
    })
  })
  if (!runtimeReady(dir)) {
    rmSync(dir, { recursive: true, force: true })
    throw new Error('DSH 运行时压缩包已解压，但其中没有 node_modules/@deepseek-ai/dsh')
  }
  writeFileSync(join(dir, 'runtime.json'), `${JSON.stringify({
    appVersion,
    dsh: runtimeDshVersion(dir),
    extractedAt: new Date().toISOString(),
  }, undefined, 2)}\n`)
}

/**
 * Make sure an unpacked runtime exists, unpacking the archive when it is missing or stale.
 * @param {{ packaged: boolean, resourcesPath: string, appRoot: string, appVersion: string, onProgress?: (text: string) => void }} options
 * @returns {Promise<{ dir: string, dsh: string | undefined }>} the runtime directory and its DSH version
 */
export async function ensureRuntime(options) {
  const { dir, archive, marker } = runtimePaths(options)
  const onProgress = options.onProgress ?? (() => {})
  if (runtimeReady(dir)) {
    let marked
    try { marked = JSON.parse(readFileSync(marker, 'utf8')).appVersion } catch { marked = undefined }
    // In development the npm-installed tree is the runtime, whatever the archive says.
    // A packaged install unpacks without a marker and deletes the archive, so such a tree is as
    // current as the install; a tree from an older app version, or one left half-written beside a
    // still-present archive, is unpacked again.
    const current = !options.packaged
      || (marked === options.appVersion)
      || (marked === undefined && !existsSync(archive))
    if (current) return { dir, dsh: runtimeDshVersion(dir) }
  }
  if (!existsSync(archive)) {
    throw new Error(`找不到 DSH 运行时：既没有已解压的 ${dir}，也没有压缩包 ${archive}`)
  }
  const sevenZip = findSevenZip(options)
  if (sevenZip === undefined) throw new Error('解压 DSH 运行时需要 7z，但本机没有找到（可用 LINKBOT_7Z 指定路径）')
  await extractRuntime({ archive, dir, sevenZip, appVersion: options.appVersion, onProgress })
  return { dir, dsh: runtimeDshVersion(dir) }
}
