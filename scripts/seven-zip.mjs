// The 7z executable the build packs with: LINKBOT_7Z, then electron-builder's own cache (it ships
// 7za for its NSIS toolchain), then the usual installs, then PATH.
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const fromPath = (name) => (process.env.PATH ?? '')
  .split(process.platform === 'win32' ? ';' : ':')
  .filter(Boolean)
  .map((dir) => join(dir, name))
  .find((candidate) => existsSync(candidate))

/** electron-builder's cache directories, by platform. */
function cacheRoots() {
  if (process.platform === 'win32') return [join(process.env.LOCALAPPDATA ?? '', 'electron-builder', 'cache')]
  if (process.platform === 'darwin') return [join(homedir(), 'Library', 'Caches', 'electron-builder')]
  return [join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'electron-builder')]
}

/**
 * The 7za electron-builder downloaded, or undefined.
 * @returns {string | undefined}
 */
export function cachedSevenZip() {
  const exe = process.platform === 'win32' ? '7za.exe' : '7za'
  for (const root of cacheRoots()) {
    let versions
    try { versions = readdirSync(root).filter((name) => name.startsWith('7zip@')).sort().reverse() } catch { continue }
    for (const version of versions) {
      let builds
      try { builds = readdirSync(join(root, version)).filter((name) => !name.endsWith('.state') && !name.endsWith('.tar.gz')) } catch { continue }
      for (const build of builds) {
        const bin = join(root, version, build, 'bin', exe)
        if (existsSync(bin)) return bin
      }
    }
  }
  return undefined
}

/**
 * The 7z executable to pack with.
 * @returns {string}
 * @throws when none is found
 */
export function findSevenZip() {
  const exe = process.platform === 'win32' ? '7z.exe' : '7z'
  const candidates = [
    process.env.LINKBOT_7Z,
    cachedSevenZip(),
    process.platform === 'win32' ? 'C:\\Program Files\\7-Zip\\7z.exe' : undefined,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\7-Zip\\7z.exe' : undefined,
    fromPath(exe),
    fromPath(process.platform === 'win32' ? '7za.exe' : '7za'),
  ]
  const found = candidates.find((candidate) => candidate !== undefined && candidate !== '' && existsSync(candidate))
  if (found === undefined) {
    throw new Error('找不到 7z：请安装 7-Zip，或用环境变量 LINKBOT_7Z 指定可执行文件路径')
  }
  return found
}
