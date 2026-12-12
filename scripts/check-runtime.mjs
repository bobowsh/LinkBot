// Report what the DSH runtime holds: the installed tree, and the archive when it is packed.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { archivePath, runtimeDir } from './pack-runtime.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const appDir = join(here, '..')
const runtime = runtimeDir(appDir)

const version = (name) => {
  try {
    return JSON.parse(readFileSync(join(runtime, 'node_modules', ...name.split('/'), 'package.json'), 'utf8')).version
  } catch {
    return undefined
  }
}

const required = ['@deepseek-ai/dsh', '@deepseek-ai/dsh-app-boot', '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']
const missing = required.filter((name) => version(name) === undefined)
if (missing.length > 0) {
  console.error(`DSH 运行时缺少：${missing.join(', ')}（先运行 npm run runtime）`)
  process.exitCode = 1
} else {
  for (const name of required) console.log(`${name} ${version(name)}`)
  const archive = archivePath(appDir)
  if (existsSync(archive)) console.log(`压缩包：${archive}（${(statSync(archive).size / 1048576).toFixed(1)} MB）`)
  else console.log('压缩包：尚未打包（npm run runtime:pack）')
  const extra = readdirSync(runtime).filter((name) => !['node_modules', 'package.json', 'package-lock.json'].includes(name))
  if (extra.length > 0) console.log(`随运行时的其他内容：${extra.join(', ')}`)
}
