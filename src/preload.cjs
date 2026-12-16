// The page's bridge to the window frame. DSH's own web frontend draws the caption band when the
// document carries the `data-windows-titlebar` marker (see apps/desktop windows-layout.ts and
// preload-windows.ts in DSH): it reserves the band at the top of the frame, makes it draggable and
// moves the sidebar toggle into it. This preload sets that marker on every page of the window, so
// the system's minimise/maximise/close buttons at the top right never cover page content, and it
// reports the colour of the surface under them so the buttons stay readable.
const { contextBridge, ipcRenderer } = require('electron')

/** The band's height, handed over by the main process; absent on platforms with a system frame. */
const captionHeight = argument('linkbot-caption')
/** Whether this platform draws the page under its own window buttons. */
const frameless = captionHeight !== undefined

function argument(name) {
  const prefix = `--${name}=`
  const found = process.argv.find((value) => value.startsWith(prefix))
  return found === undefined ? undefined : found.slice(prefix.length)
}

// The boot page's bridge. The DSH interface talks to the Host over HTTP, so it needs nothing from
// the shell beyond the frame marker below.
contextBridge.exposeInMainWorld('linkbot', {
  /** Subscribe to boot progress and failures. Returns an unsubscribe function. */
  onStatus: (listener) => {
    const handler = (_event, payload) => { listener(payload) }
    ipcRenderer.on('boot-status', handler)
    return () => { ipcRenderer.removeListener('boot-status', handler) }
  },
  /** Start the Host again after a failure. */
  retry: () => ipcRenderer.invoke('boot-retry'),
  /** Open a folder of this install: 'logs' or 'data'. */
  openPath: (what) => ipcRenderer.invoke('open-path', what),
})

if (frameless) {
  // Fullscreen hides the system window buttons, so the band goes away with them instead of being
  // left as a blank strip: DSH reserves it through the height variable.
  ipcRenderer.on('window-fullscreen', (_event, fullscreen) => {
    const root = document.documentElement
    if (root === null) return
    if (fullscreen) {
      root.dataset.fullscreen = 'true'
      root.style.setProperty('--dsh-windows-titlebar-height', '0px')
    } else {
      delete root.dataset.fullscreen
      root.style.setProperty('--dsh-windows-titlebar-height', `${captionHeight}px`)
    }
  })
  markFrame()
}

/** Mark the document for the caption band, and keep the band's colours in step with the theme. */
function markFrame() {
  const mark = () => {
    const root = document.documentElement
    if (root === null) return false
    root.dataset.windowsTitlebar = ''
    root.style.setProperty('--dsh-windows-titlebar-height', `${captionHeight}px`)
    return true
  }
  // The root can be missing until the HTML parser has created it.
  if (mark()) watchCaption()
  else {
    const observer = new MutationObserver(() => {
      if (!mark()) return
      observer.disconnect()
      watchCaption()
    })
    observer.observe(document, { childList: true, subtree: true })
  }
}

// Windows paints the window buttons over the page and ignores the alpha of their colour, so the
// colour must be the opaque surface beneath them. The band is painted with the sidebar fill, which
// the page exposes as a theme variable; the probe resolves that variable to a real colour.
function watchCaption() {
  const probe = document.createElement('span')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;'
    + 'background-color:var(--dsw-specific-sidebar-fill);color:var(--dsw-alias-label-primary)'
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) return
  // A plain colour for the window buttons: canvas resolves variables, colour functions and alpha.
  const native = (color) => {
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
    return `rgba(${red}, ${green}, ${blue}, ${Number(alpha) / 255})`
  }
  let sent
  const send = () => {
    const style = getComputedStyle(probe)
    const color = native(style.backgroundColor)
    // A page without DSH's palette (the boot page) resolves the variable to nothing; its band keeps
    // the colour the window was created with.
    if (color.endsWith(', 0)')) return
    const symbolColor = native(style.color)
    const current = `${color}|${symbolColor}`
    if (current === sent) return
    sent = current
    ipcRenderer.send('window-caption', color, symbolColor)
  }
  const attach = () => {
    if (!document.body) return false
    document.body.append(probe)
    // Theme flips and layout churn arrive as bursts; one measurement per frame is enough, and a
    // stylesheet being injected is not a reason to measure at all.
    let frame
    const schedule = () => {
      if (frame !== undefined) return
      frame = requestAnimationFrame(() => { frame = undefined; send() })
    }
    const observer = new MutationObserver((records) => {
      if (records.every((record) => record.target instanceof HTMLStyleElement || record.target instanceof HTMLLinkElement)) return
      schedule()
    })
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'style', 'class'] })
    observer.observe(document.head, { childList: true, subtree: true, characterData: true })
    window.addEventListener('pagehide', () => {
      observer.disconnect()
      if (frame !== undefined) cancelAnimationFrame(frame)
      probe.remove()
    }, { once: true })
    send()
    return true
  }
  if (!attach()) document.addEventListener('DOMContentLoaded', attach, { once: true })
}
