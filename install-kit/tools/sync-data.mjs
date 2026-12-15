// 把旧 DSH 数据目录同步到 LinkBots 的数据目录（增量，不删除任何文件）。
//
// 背景：LinkBots 的数据目录默认是 D:\LinkBots\data，而旧的 Link Harness 仍在写
// D:\LinkBot\data。只要旧实例还在用，两个目录就各自增长；正式切换前必须再跑一次
// 本脚本，把旧目录里最新的会话、附件、任务补过来。
//
// 用法：
//   node sync-data.mjs                      增量同步（默认 D:\LinkBot\data → D:\LinkBots\data）
//   node sync-data.mjs --check              只报告差异，不写任何文件
//   node sync-data.mjs --from <旧目录> --to <新目录>
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const DEFAULTS = { from: 'D:\\LinkBot\\data', to: 'D:\\LinkBots\\data' }

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 || process.argv[index + 1] === undefined ? fallback : process.argv[index + 1]
}

const SRC = resolve(arg('from', DEFAULTS.from))
const DST = resolve(arg('to', DEFAULTS.to))
const SKIP_TOP = new Set(['logs'])
const checkOnly = process.argv.includes('--check')

if (SRC === DST) {
  console.error('[x] 源目录和目标目录相同，不需要同步')
  process.exit(1)
}
if (!existsSync(SRC)) {
  console.error(`[x] 找不到旧数据目录 ${SRC}`)
  process.exit(1)
}

function walk(root, dir = root, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    const rel = relative(root, full)
    if (rel.split('\\').length === 1 && SKIP_TOP.has(entry.name)) continue
    if (entry.isDirectory()) walk(root, full, out)
    else if (entry.isFile()) out.push(rel)
  }
  return out
}

const srcFiles = walk(SRC)
let missing = 0
let newer = 0
for (const rel of srcFiles) {
  const target = join(DST, rel)
  if (!existsSync(target)) { missing += 1; continue }
  // 一秒的容差：文件系统时间戳精度不同，避免每次都判定为「较旧」而重复复制。
  if (statSync(join(SRC, rel)).mtimeMs > statSync(target).mtimeMs + 1000) newer += 1
}
console.log(`${SRC}：${srcFiles.length} 个文件；${DST} 缺 ${missing} 个、内容较旧 ${newer} 个`)

if (checkOnly) process.exit(0)
if (missing === 0 && newer === 0) {
  console.log('[ok] 两边已一致，无需同步')
  process.exit(0)
}

// /E 递归含空目录，/XO 只覆盖较旧的目标文件，不删除目标里多出来的内容。
const args = [SRC, DST, '/E', '/XO', '/R:1', '/W:1', '/MT:16', '/XD', join(SRC, 'logs'), '/NFL', '/NDL', '/NJH']
const result = spawnSync('robocopy', args, { stdio: ['ignore', 'inherit', 'inherit'] })
// robocopy：0 无变化、1 有复制、2 目标有多余文件、3 两者都有，均算成功；>=8 才是失败。
if (result.status === null || result.status >= 8) {
  console.error(`[x] 同步失败，robocopy 退出码 ${String(result.status)}`)
  process.exit(1)
}
console.log(`[ok] 数据已同步（robocopy 退出码 ${String(result.status)}）；旧数据仍保留在 ${SRC}`)
