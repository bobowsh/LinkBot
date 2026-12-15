// 把 LinkBots 的数据目录指回旧安装的 DSH home（回退用）。
//
// 只改 %APPDATA%\LinkBot\locations.json 一个文件，不动任何数据文件。
// 注意：不要用 locations.json.bak-* 覆盖恢复——那份备份往往指向 %APPDATA%\LinkBot\data
// 这个空骨架目录，覆盖后会表现为「数据全丢」。要回退就指向真正有数据的旧目录。
//
// 用法：
//   node restore-old-data.mjs                    回退到 D:\LinkBot\data
//   node restore-old-data.mjs --to <旧数据目录>
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DEFAULTS = { to: 'D:\\LinkBot\\data' }

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 || process.argv[index + 1] === undefined ? fallback : process.argv[index + 1]
}

const LOC = join(process.env.APPDATA ?? '', 'LinkBot', 'locations.json')
const target = arg('to', DEFAULTS.to)

if (!existsSync(target)) {
  console.error(`[x] 找不到要回退到的数据目录 ${target}`)
  process.exit(1)
}

let before = '(不存在)'
try { before = readFileSync(LOC, 'utf8') } catch { /* 首次运行没有这个文件 */ }
console.log(`当前 ${LOC}：\n${before}`)

try { copyFileSync(LOC, `${LOC}.bak-${new Date().toISOString().replace(/[:.]/gu, '-')}`) } catch { /* 没有旧文件可备份 */ }
const locations = { dataDir: target, workspace: join(target, 'workspace') }
writeFileSync(LOC, `${JSON.stringify(locations, undefined, 2)}\n`)
console.log(`[ok] 已写回：\n${readFileSync(LOC, 'utf8')}`)
console.log(`接下来：完全退出 LinkBots，启动使用 ${target} 的那个安装。`)
