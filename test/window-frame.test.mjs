// The window has no native title bar and no menu bar: the page draws the chrome and the system's
// window buttons stand in a band at its top right.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { CAPTION_HEIGHT, captionFill, captionSymbol, cssColor, frameOptions, framelessOn } from '../src/window-frame.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

test('the caption band is 40px, as in DSH own desktop app', () => {
  assert.equal(CAPTION_HEIGHT, 40)
})

test('Windows draws the page under its own window buttons', () => {
  assert.equal(framelessOn('win32'), true)
  assert.equal(framelessOn('darwin'), true)
  // Linux keeps its system title bar, so the page reserves nothing.
  assert.equal(framelessOn('linux'), false)
})

test('the Windows frame hides the title bar and keeps the system buttons', () => {
  const options = frameOptions('win32', false)
  assert.equal(options.titleBarStyle, 'hidden')
  assert.deepEqual(options.titleBarOverlay, {
    height: CAPTION_HEIGHT,
    color: captionFill(false),
    symbolColor: captionSymbol(false),
  })
  // No frameless flag: with titleBarOverlay Windows still draws its own buttons over the page.
  assert.equal(options.frame, undefined)
})

test('macOS hides the title bar inset and leaves the traffic lights inside it', () => {
  const options = frameOptions('darwin', true)
  assert.equal(options.titleBarStyle, 'hiddenInset')
  assert.equal(options.titleBarOverlay, undefined)
  assert.equal(options.trafficLightPosition.y, 18)
})

test('every other platform keeps its system frame', () => {
  assert.deepEqual(frameOptions('linux', false), {})
})

test('the band keeps the page surface readable in both themes', () => {
  assert.equal(captionFill(true), '#1b1b1c')
  assert.equal(captionFill(false), '#f9fafb')
  assert.equal(captionSymbol(true), '#f9fafb')
  assert.equal(captionSymbol(false), '#0f1115')
})

test('only plain CSS colours reach the window buttons', () => {
  for (const colour of ['#fff', '#0f1115', 'rgba(27, 27, 28, 1)', 'rgb(249, 250, 251)']) {
    assert.equal(cssColor(colour), true, colour)
  }
  for (const value of ['red', 'url(x)', '', undefined, 42, 'rgb(1,2,3); color: red']) {
    assert.equal(cssColor(value), false, String(value))
  }
})

test('the window is created with the frame options and no menu bar', () => {
  const main = read('src/main.mjs')
  // The frame options reach the BrowserWindow.
  assert.match(main, /\.\.\.frameOptions\(process\.platform, dark\)/)
  // The preload learns the band height so the page reserves it.
  assert.match(main, /--linkbot-caption=\$\{CAPTION_HEIGHT\}/)
  // The menu keeps only accelerators: no top-level item is visible, so no menu bar is drawn.
  const menu = main.slice(main.indexOf('function buildMenu()'), main.indexOf('if (!app.requestSingleInstanceLock())'))
  assert.doesNotMatch(menu, /label: '文件'/)
  assert.doesNotMatch(menu, /label: '编辑'/)
  assert.doesNotMatch(menu, /label: '视图'/)
  for (const accelerator of ['CmdOrCtrl+R', 'CmdOrCtrl+0', 'CmdOrCtrl+Plus', 'CmdOrCtrl+-', 'F11']) {
    assert.match(menu, new RegExp(accelerator.replace('+', '\\+')), `the ${accelerator} shortcut is gone`)
  }
  // The editing shortcuts the old 编辑 menu carried are still bound.
  for (const role of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']) {
    assert.match(menu, new RegExp(`role: '${role}', visible: false`), `the ${role} shortcut is gone`)
  }
  assert.match(menu, /visible: false/)
})

test('the caption colours of the page reach the window buttons', () => {
  const main = read('src/main.mjs')
  assert.match(main, /ipcMain\.on\('window-caption'/)
  assert.match(main, /mainWindow\.setTitleBarOverlay\(\{ color, symbolColor \}\)/)
  // Only this window's own top frame may set them.
  assert.match(main, /if \(event\.sender !== mainWindow\.webContents\) return/)
  assert.match(main, /if \(event\.senderFrame !== mainWindow\.webContents\.mainFrame\) return/)
  // Only a plain colour from this window's own page is accepted.
  assert.match(main, /if \(!cssColor\(color\) \|\| !cssColor\(symbolColor\)\) return/)
})

test('a packaged app never moves its user data folder', () => {
  const main = read('src/main.mjs')
  // The development override only applies to an unpackaged run, so an upgrade keeps its data.
  assert.match(main, /\(!app\.isPackaged && process\.env\.LINKBOT_USER_DATA\) \|\| join\(app\.getPath\('appData'\), 'LinkBot'\)/)
})

test('the preload marks the page for the band on every load', () => {
  const preload = read('src/preload.cjs')
  assert.match(preload, /root\.dataset\.windowsTitlebar = ''/)
  assert.match(preload, /--dsh-windows-titlebar-height/)
  // The band is dropped while the window is fullscreen, so it is not left as a blank strip.
  assert.match(preload, /root\.style\.setProperty\('--dsh-windows-titlebar-height', '0px'\)/)
  assert.match(preload, /root\.dataset\.fullscreen = 'true'/)
})

test('the boot page reserves and drags the same band', () => {
  const css = read('src/boot/boot.css')
  assert.match(css, /html\[data-windows-titlebar\] body \{\s*padding-top: var\(--dsh-windows-titlebar-height, 0\);/)
  const band = /html\[data-windows-titlebar\]:not\(\[data-fullscreen\]\) body::before \{([^}]*)\}/.exec(css)
  assert.notEqual(band, null)
  assert.match(band[1], /-webkit-app-region: drag/)
  assert.match(band[1], /height: var\(--dsh-windows-titlebar-height, 0\)/)
})
