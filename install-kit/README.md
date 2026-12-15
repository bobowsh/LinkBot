# LinkBots 安装说明（D:\LinkBots）

LinkBots 是 DSH（DeepSeek Harness）的桌面版：Electron 壳 + 钉住版本的 DSH 运行时，
界面就是 DSH 自己的 Web 前端，额外装了我们自己的两个插件（@kadaliao/dsh-bots 与 dsh-screenshot）。

## 目录

| 路径 | 作用 |
| --- | --- |
| `D:\LinkBots\app` | 程序本体（免安装目录）。`LinkBots.exe` 是 Electron 主程序 |
| `D:\LinkBots\app\resources\app.asar` | 壳代码（约 38 KB，只有 `package.json` 与 `src/**`） |
| `D:\LinkBots\app\resources\dsh-runtime` | 已解压的 DSH 运行时（0.2.2-rc.5，约 1.6 GB） |
| `D:\LinkBots\app\resources\dsh-runtime.7z` | 运行时的压缩包，留着供重装/修复用 |
| `D:\LinkBots\data` | **数据目录**（DSH home）：bot、任务、需求看板、记忆、会话、附件、插件 |
| `D:\LinkBots\backup` | 安装与迁移前的备份 |
| `D:\LinkBots\tools` | 同步/回退用的小脚本 |

用户配置（Chromium 的缓存、单实例锁、日志）仍在 `%APPDATA%\LinkBot`，这是为了升级时
能接着用原来的 userData；真正的内容数据在 `D:\LinkBots\data`，由
`%APPDATA%\LinkBot\locations.json` 指定。

## 启动

双击桌面 **LinkBots** 快捷方式。快捷方式的命令行是：

```
D:\LinkBots\app\LinkBots.exe --no-sandbox
```

`--no-sandbox` 是必需的：本机装有 360 安全卫士，Chromium 沙箱在普通权限下无法初始化，
不带这个参数会在读到主进程 JS 之前就以 `0x80000003` 退出（无窗口、无日志）。

> 注意：如果你在某个已经把 `ELECTRON_RUN_AS_NODE=1` 写进环境变量的终端里启动
> `LinkBots.exe`，Electron 会当成纯 Node 运行并报 `bad option: --no-sandbox` 直接退出。
> 从桌面/开始菜单双击不受影响。

## 数据从哪来

`D:\LinkBots\data` 是从旧版 Link Harness 的 `D:\LinkBot\data` 复制过来的（bot 配置、任务卡片、
需求看板、长期记忆、会话记录、附件、插件 profile 全都在）。旧目录 `D:\LinkBot\data` **原样保留**，
没有删也没有改，可以随时回退。

## 两个数据目录的关系（重要）

旧的 Link Harness 仍在运行、仍在往 `D:\LinkBot\data` 写；LinkBots 读写 `D:\LinkBots\data`。
两个实例不要同时启动（它们共用 `%APPDATA%\LinkBot` 里的端口、单实例锁和 Chromium 存储）。

**正式切换到 LinkBots 之前**，先完全退出 Link Harness，然后双击 `D:\LinkBots\同步数据.cmd`
把旧目录里最新的会话/附件/任务补过来，再启动 LinkBots。这个脚本只做增量复制
（`robocopy /E /XO`），不删除任何文件，跑多少次都安全。想先看差异不写文件：

```
node D:\LinkBots\tools\sync-data.mjs --check
```

`--check` 打印的「缺 N 个 / 时间戳较新 M 个」只是粗略参考，不作为「要不要同步」的判断：
时间戳容差在文件系统之间不一致（robocopy 自己也有约 2 秒容差），真正逐文件比对的是
robocopy。所以拿不准就照常跑一次同步，它不会重复复制没变的文件。

## 回退到旧版

双击 `D:\LinkBots\回退到旧数据.cmd`：它只把 `%APPDATA%\LinkBot\locations.json` 指回
`D:\LinkBot\data`，然后你启动旧的 Link Harness 即可（程序仍在 `D:\LinkBot\app`）。
写盘是「临时文件 + rename」的原子替换，不会留下半截指针文件。

`locations.json.bak-*` 有两种，别搞混：

| 备份 | 内容 | 能不能用来恢复 |
| --- | --- | --- |
| `locations.json.bak-20261216-005031`（迁移前手工留的） | 指向 `%APPDATA%\LinkBot\data` 这个空骨架目录 | **不能**。覆盖后表现为「数据全丢」 |
| `locations.json.bak-<时间戳>`（每次跑回退脚本自动留的） | 记的是脚本运行前的指针（通常指向 `D:\LinkBots\data`） | 能，是有效的恢复点 |

一句话：要恢复就**指向真正有数据的目录**，不要照抄某份 .bak 的内容。

## 卸载 / 重装

LinkBots 目前是免安装目录，没有注册表卸载项，也没有「应用和功能」里的条目：

- 卸载：退出 LinkBots，删掉 `D:\LinkBots\app` 即可（数据在 `D:\LinkBots\data`，想保留就别删）。
- 重装：把新的 `dist-pack\win-unpacked` 覆盖到 `D:\LinkBots\app`，如果 `resources\dsh-runtime`
  被删了，用随包的 `resources\tools\7za.exe` 解开 `resources\dsh-runtime.7z` 即可：

  ```
  D:\LinkBots\app\resources\tools\7za.exe x D:\LinkBots\app\resources\dsh-runtime.7z -oD:\LinkBots\app\resources\dsh-runtime -y
  ```

  解压后确认 `resources\dsh-runtime\runtime.json` 的 `appVersion` 与程序版本一致，否则下次
  启动会重新解压一遍。

## 备份

| 备份 | 内容 |
| --- | --- |
| `D:\LinkBots\backup\app-20261216-0042` | 迁移前的旧 `D:\LinkBots\app`（约 2.2 GB） |
| `D:\LinkBots\backup\dsh-bots-profile-20261216-004922` | 插件升级前的 `@kadaliao/dsh-bots` |
| `%APPDATA%\LinkBot\locations.json.bak-20261216-005031` | 改路径前的 locations.json |
| `D:\LinkBots\backup\LinkBot.lnk.bak-20261216-010350` | 旧的、已失效的桌面快捷方式 |
