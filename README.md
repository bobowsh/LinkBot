# LinkBots

LinkBots 是一个 DSH（DeepSeek Harness）桌面版：Electron 壳 + 自带的 DSH 运行时，界面就是 DSH 自己的 Web 前端。

- 壳只负责窗口、生命周期和打包，不带任何自有 UI（只有一个启动页）。
- DSH 运行时是一个独立的 npm 工程（`runtime/`），打包时用 7z 压成一个 `dsh-runtime.7z`。
- 架构参考 DS-Bot 的 `app/`（主进程 → Host 子进程 → DSH Web → 窗口），但不包含它的 UI、引擎和 Bot 插件。

## 窗口

没有原生标题栏，也没有菜单栏：窗口顶部直接是 DSH 页面。

- Windows 用 `titleBarStyle: 'hidden'` + `titleBarOverlay`（高 40px），系统把最小化/最大化/关闭三个按钮画在页面右上角，`src/window-frame.mjs` 给出参数。
- macOS 用 `titleBarStyle: 'hiddenInset'`，红绿灯留在左上角；其他平台保留系统标题栏。
- preload 在页面 `<html>` 上打 `data-windows-titlebar` 标记并设 `--dsh-windows-titlebar-height: 40px`，DSH 前端据此在顶部留出可拖拽的标题栏带、把侧栏开关移进去；全屏时高度归零，不留空白。
- 标题栏带的底色与符号色随深浅色主题走：页面用 canvas 量出实际表面色，经 IPC 交给主进程的 `setTitleBarOverlay`。
- 菜单栏不显示，但应用菜单仍然保留，只为承载快捷键（`Ctrl+R` 重新加载、`F12` 开发者工具、`Ctrl+0/+/-` 缩放、`F11` 全屏、`Ctrl+Q` 退出、`Ctrl+Shift+F5` 重启 DSH、`Ctrl+Shift+D/L` 打开数据/日志目录）。

## 架构

```
Electron 主进程 (src/main.mjs)
  ├─ 准备 DSH 运行时        src/runtime.mjs   解压 resources/dsh-runtime.7z（首次启动或免安装版）
  ├─ 选端口                 src/host-port.mjs 固定回环端口，页面 localStorage 才能跨启动保留
  ├─ 拉起 Host 子进程       src/host-process.mjs（Electron 的 Node 模式，IPC 通信）
  │    └─ src/host.mjs      从运行时目录导入 @deepseek-ai/dsh，用 runProfile 启动 linkbot profile
  │         └─ DSH Web      dsh-base + dsh-web-app，监听 127.0.0.1:<port>
  └─ 窗口                   加载 Host 给的一次性 launch URL（换 cookie），之后用 http://127.0.0.1:<port>/
```

profile 名为 `linkbot`，bundle 只有 `@deepseek-ai/dsh-base` 和 `@deepseek-ai/dsh-web-app`；用户在 profile 里自己加的 bundle 会保留在后面。

## 目录

| 路径 | 作用 |
|---|---|
| `src/main.mjs` | 主进程：单实例、窗口、菜单快捷键、导航限制、Host 生命周期 |
| `src/window-frame.mjs` | 无边框窗口的参数：标题栏带高度、三个系统按钮的颜色 |
| `src/host.mjs` | Host 子进程入口：导入运行时里的 DSH 并启动 profile |
| `src/host-process.mjs` | 子进程的启动、输出脱敏、关闭 |
| `src/runtime.mjs` | 运行时目录定位、7z 解压、校验 |
| `src/boot/` | 启动页（进度与失败原因），LinkBots 自己的 |
| `runtime/package.json` | DSH 运行时依赖（钉住 `@deepseek-ai/dsh` 版本） |
| `scripts/prepare-runtime.mjs` | 在 `runtime/` 里执行 npm 安装 |
| `scripts/pack-runtime.mjs` | 把 `runtime/` 压成 `build/dsh-runtime.7z` |
| `scripts/before-pack.mjs` | 打包前确保压缩包和免安装版用的 `7za.exe` 就位 |
| `build/installer.nsh` | NSIS 安装时解压运行时并删除压缩包 |

## 构建

```sh
npm install            # Electron 与 electron-builder
npm run runtime        # 安装 DSH 运行时依赖到 runtime/node_modules
npm run runtime:pack   # 7z 压缩成 build/dsh-runtime.7z
npm run pack           # 生成免安装目录 dist-pack/win-unpacked
npm run dist           # 生成 NSIS 安装包
```

开发时直接 `npm start`：壳会使用 `runtime/` 里已安装的目录，不需要压缩包。

压缩级别默认 `-mx=5`，可用 `node scripts/pack-runtime.mjs --level 7` 调整。7z 可执行文件按 `LINKBOT_7Z` → electron-builder 缓存里的 `7za` → 系统 7-Zip → `PATH` 的顺序查找。

## 运行时压缩包怎么落地

- **安装包**：`build/installer.nsh` 在安装时用 NSIS 自带的 `Nsis7z` 把 `resources/dsh-runtime.7z` 解到 `resources/dsh-runtime`，成功后删除压缩包。解压失败不中断安装，压缩包保留给首次启动重试。
- **免安装目录 / 首次启动**：`src/runtime.mjs` 发现没有已解压的运行时（或版本标记过期）时，用随包的 `tools/7za.exe` 解压；找不到时退回本机 7-Zip 或 `LINKBOT_7Z`。

运行时必须是磁盘上的普通文件，不能放进 asar：DSH 要从里面加载原生模块（node-pty、sharp、koffi）并启动程序。

## 数据与配置

| 项 | 位置 |
|---|---|
| DSH home | `%APPDATA%/LinkBot/data`（可用 `LINKBOT_DSH_HOME` 覆盖） |
| 默认工作区 | `<DSH home>/workspace`（可用 `LINKBOT_WORKSPACE` 覆盖） |
| Host 端口 | `%APPDATA%/LinkBot/host-port.json` |
| 日志 | `%APPDATA%/LinkBot/logs/host.log` |

遥测默认关闭（`DSH_TELEMETRY_DISABLED=1`），需要时在环境里自行打开。

## 与 DS-Bot 的关系

借鉴：主进程/Host 子进程的分工、端口复用、launch URL 换 cookie 的进入方式、`profile-boot` 的 `runProfile` 用法、electron-builder 的 `extraResources` 与 `npmRebuild: false`。

不带：DS-Bot 的 `ui/` 前端、启动页、dsbot-engine、`ds-bot` 插件、各类 patch（goal/market/search/office）、导入迁移、托盘与更新。
