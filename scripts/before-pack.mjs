// electron-builder's beforePack hook: make sure the package carries the DSH runtime archive, and
// the 7za a portable copy unpacks it with. The installer itself unpacks with NSIS's own 7z plugin.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { archivePath, packRuntime } from './pack-runtime.mjs'
import { cachedSevenZip } from './seven-zip.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const appDir = join(here, '..')

/**
 * @param {*} context - electron-builder's beforePack context
 * @returns {Promise<void>}
 */
export async function beforePack(context) {
  const root = context?.packager?.appDir ?? context?.packager?.projectDir ?? appDir
  const archive = archivePath(root)
  if (!existsSync(archive)) {
    console.log('before-pack: build/dsh-runtime.7z 不存在，正在打包…')
    const packed = await packRuntime({ archive })
    console.log(`before-pack: 已打包 ${(packed.bytes / 1048576).toFixed(1)} MB`)
  }

  // A portable (unpacked) copy has no installer to unpack the runtime, so it unpacks it itself and
  // needs a 7za of its own. Without one it falls back to a 7-Zip install or LINKBOT_7Z. The folder
  // is always there, because electron-builder copies build/tools as an extraResource.
  const tools = join(root, 'build', 'tools')
  mkdirSync(tools, { recursive: true })
  if (process.platform === 'win32') {
    const cached = cachedSevenZip()
    if (cached !== undefined) {
      copyFileSync(cached, join(tools, '7za.exe'))
    } else {
      console.warn('before-pack: electron-builder 缓存里没有 7za.exe，免安装版首次启动将依赖本机 7-Zip 或 LINKBOT_7Z')
    }
  }
}

export default beforePack
