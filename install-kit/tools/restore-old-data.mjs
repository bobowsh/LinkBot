// 把 LinkBots 的数据目录指回旧安装的 DSH home（回退用）。
//
// 只改 %APPDATA%\LinkBot\locations.json 一个文件，不动任何数据文件。
//
// 写盘是「临时文件 + rename」的原子替换：locations.json 是数据目录的指针，半截文件
// 会表现为「数据全丢」，所以不做原地截断写。
//
// 注意：迁移前那份 locations.json.bak-* 往往指向 %APPDATA%\LinkBot\data 这个空骨架
// 目录，别拿它覆盖恢复。本脚本每次运行也会另存一份 .bak-<时间戳>，那份记的是「运行前
// 的指针」，才是可用的恢复点。
//
// 用法：
//   node restore-old-data.mjs                    回退到 D:\LinkBot\data
//   node restore-old-data.mjs --to <旧数据目录>
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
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

// 运行前的指针另存一份：它才是「刚才还在用的数据目录」，可作恢复点。
const stamp = new Date().toISOString().replace(/[:.]/gu, '-')
try { copyFileSync(LOC, `${LOC}.bak-${stamp}`) } catch { /* 没有旧文件可备份 */ }

const locations = { dataDir: target, workspace: join(target, 'workspace') }
const temp = `${LOC}.tmp-${stamp}`
try {
  writeFileSync(temp, `${JSON.stringify(locations, undefined, 2)}\n`)
  renameSync(temp, LOC)
} catch (error) {
  try { rmSync(temp, { force: true }) } catch { /* 清理失败不影响结论 */ }
  console.error(`[x] 无法写入 ${LOC}：${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}

console.log(`[ok] 已写回：\n${readFileSync(LOC, 'utf8')}`)
console.log(`接下来：完全退出 LinkBots，启动使用 ${target} 的那个安装。`)
