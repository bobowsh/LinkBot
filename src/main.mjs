// LinkBots' shell: it prepares the DSH runtime, runs the DSH Host as a child process, and shows
// DSH's own web interface in the window. There is no interface of its own beyond the boot page.
import { app, BrowserWindow, ipcMain, Menu, session, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HostProcess } from './host-process.mjs'
import { hostPort } from './host-port.mjs'
import { resolveLocations, writeLocations } from './locations.mjs'
import { hostLog } from './logs.mjs'
import { ensureRuntime } from './runtime.mjs'

// The install directory was renamed from LinkBot to LinkBots, but user data must stay under the
// original folder so an upgrade still finds its DSH home, remembered locations and host port.
// Set this before app.ready, while Electron still accepts the override.
app.setPath('userData', join(app.getPath('appData'), 'LinkBot'))

const here = dirname(fileURLToPath(import.meta.url))
const appRoot = join(here, '..')
const bootPage = join(here, 'boot', 'boot.html')

/** @type {BrowserWindow | undefined} */
let mainWindow
/** @type {HostProcess | undefined} */
let host
/** The Host's loopback origin once it is ready. */
let origin
/** The one-time launch URL that trades its token for the session cookie. */
let launchUrl
let tokenSpent = false
/** Whether the window has carried the launch URL, so later loads use the plain address. */
let hostReady = false
/** The start in progress, so a second request waits for it instead of starting a second Host. */
let starting

const status = (text) => {
  if (mainWindow !== undefined && !mainWindow.isDestroyed()) mainWindow.webContents.send('boot-status', { text })
}

const showError = (error) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(error)
  if (mainWindow !== undefined && !mainWindow.isDestroyed()) mainWindow.webContents.send('boot-status', { error: message })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'LinkBots',
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.once('ready-to-show', () => { win.show() })
  win.webContents.on('did-finish-load', () => { console.log(`LinkBots: loaded ${win.webContents.getURL()}`) })
  win.on('closed', () => { if (mainWindow === win) mainWindow = undefined })

  // The window stays on the Host's origin; everything else is the user's browser. The boot page
  // (a file:// URL) is only reachable while no Host is running.
  win.webContents.on('will-navigate', (event, url) => {
    const own = origin === undefined ? url.startsWith('file://') : URL.canParse(url) && new URL(url).origin === origin
    if (own) return
    event.preventDefault()
    if (URL.canParse(url) && /^https?:$/u.test(new URL(url).protocol)) void shell.openExternal(url)
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (origin !== undefined && URL.canParse(url) && new URL(url).origin === origin) return { action: 'allow' }
    if (URL.canParse(url) && /^https?:$/u.test(new URL(url).protocol)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  return win
}

// The window talks to the Host that runs. The first load trades the launch URL for the Host's
// cookie; later ones use the plain address, which that cookie carries.
async function connect(win) {
  if (origin === undefined) return
  if (hostReady) { await win.loadURL(`${origin}/`); return }
  if (await hostCookie()) {
    hostReady = true
    await win.loadURL(`${origin}/`)
    return
  }
  if (launchUrl !== undefined && !tokenSpent) {
    tokenSpent = true
    await win.loadURL(launchUrl)
    hostReady = true
    return
  }
  await win.loadURL(`${origin}/`)
}

// The Host's cookie: the launch URL trades its token for it. The app does not need to know its
// name, only whether the browser holds one for the Host's address.
async function hostCookie() {
  if (origin === undefined) return false
  try {
    const cookies = await session.defaultSession.cookies.get({ url: `${origin}/` })
    return cookies.length > 0
  } catch (error) {
    console.error(error)
    return false
  }
}

async function startHost() {
  const userData = app.getPath('userData')
  const locationsFile = join(userData, 'locations.json')
  const { dataDir, workspace } = resolveLocations({ file: locationsFile, userData, env: process.env })
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  writeLocations(locationsFile, { dataDir, workspace })

  status('正在准备 DSH 运行时…')
  const { dir, dsh } = await ensureRuntime({
    packaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appRoot,
    appVersion: app.getVersion(),
    onProgress: status,
  })

  status(`DSH ${dsh ?? ''} 已就绪，正在启动…`.replace(/\s+/gu, ' '))
  const port = await hostPort(join(userData, 'host-port.json'))
  const logFile = join(userData, 'logs', 'host.log')
  host = new HostProcess({
    entry: join(here, 'host.mjs'),
    cwd: workspace,
    env: {
      ...process.env,
      DSH_HOME: dataDir,
      LINKBOT_RUNTIME_DIR: dir,
      LINKBOT_PORT: String(port),
      LINKBOT_APP_VERSION: app.getVersion(),
      // Telemetry stays off unless the user turns it on for this install.
      ...(process.env.DSH_TELEMETRY_DISABLED === undefined ? { DSH_TELEMETRY_DISABLED: '1' } : {}),
    },
    onFailure: showError,
    output: hostLog(logFile),
  })
  const { url } = await host.start()
  origin = new URL(url).origin
  launchUrl = url
  tokenSpent = false
  hostReady = false
}

async function start() {
  if (starting !== undefined) return starting
  starting = (async () => {
    try {
      await startHost()
      if (mainWindow !== undefined && !mainWindow.isDestroyed()) await connect(mainWindow)
    } catch (error) {
      showError(error)
    } finally {
      starting = undefined
    }
  })()
  return starting
}

async function restart() {
  await host?.stop()
  host = undefined
  origin = undefined
  launchUrl = undefined
  tokenSpent = false
  hostReady = false
  if (mainWindow !== undefined && !mainWindow.isDestroyed()) await mainWindow.loadFile(bootPage)
  await start()
}

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '重新启动 DSH', click: () => { void restart() } },
        { type: 'separator' },
        { label: '打开数据目录', click: () => { void shell.openPath(join(app.getPath('userData'), 'data')) } },
        { label: '打开日志目录', click: () => { void shell.openPath(join(app.getPath('userData'), 'logs')) } },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow === undefined || mainWindow.isDestroyed()) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    buildMenu()
    ipcMain.handle('boot-retry', () => restart())
    ipcMain.handle('open-path', (_event, what) => {
      const target = what === 'logs' ? join(app.getPath('userData'), 'logs') : join(app.getPath('userData'), 'data')
      return shell.openPath(target)
    })

    mainWindow = createWindow()
    await mainWindow.loadFile(bootPage)
    await start()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length > 0) return
      mainWindow = createWindow()
      void (async () => {
        await mainWindow.loadFile(bootPage)
        await connect(mainWindow)
      })()
    })
  })

  app.on('window-all-closed', () => { app.quit() })
  // The Host keeps DSH's data open: it is asked to shut down before the app leaves.
  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting || host === undefined) return
    event.preventDefault()
    quitting = true
    void host.stop().finally(() => { app.exit(0) })
  })
}
