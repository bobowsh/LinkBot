// The window frame: no native title bar and no menu bar. The system window buttons (minimise,
// maximise, close) stand in a band at the top of the page, drawn by Windows over the page itself,
// as DSH's own desktop app (apps/desktop windows-layout.ts) and the older DS Bot do. The page
// reserves that band through the `data-windows-titlebar` marker, so nothing is left blank.

/** Height of the caption band in device-independent pixels. */
export const CAPTION_HEIGHT = 40

/** Whether the window draws the page under its own window buttons. */
export const framelessOn = (platform) => platform === 'win32' || platform === 'darwin'

/**
 * The fill of the band, which is the surface the page paints under the window buttons. Windows
 * ignores the alpha of the overlay colour, so it is always an opaque one; the page measures the
 * real surface once DSH has loaded and sends it back.
 * @param {boolean} dark
 * @returns {string}
 */
export const captionFill = (dark) => (dark ? '#1b1b1c' : '#f9fafb')

/** The colour of the three glyphs, readable on that fill. */
export const captionSymbol = (dark) => (dark ? '#f9fafb' : '#0f1115')

/**
 * The BrowserWindow frame options of a platform: Windows gets the hidden title bar with the
 * overlay buttons, macOS the hidden inset one with the traffic lights inside the sidebar, and
 * every other platform keeps its system title bar.
 * @param {NodeJS.Platform} platform
 * @param {boolean} dark
 * @returns {Record<string, unknown>}
 */
export function frameOptions(platform, dark) {
  if (platform === 'win32') {
    return {
      titleBarStyle: 'hidden',
      titleBarOverlay: { height: CAPTION_HEIGHT, color: captionFill(dark), symbolColor: captionSymbol(dark) },
    }
  }
  // The traffic lights sit inside the sidebar's own top row, as in DSH's desktop app.
  if (platform === 'darwin') return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } }
  return {}
}

const COLOR = /^(?:#[\da-f]{3,8}|rgba?\([\d.,%\s]+\))$/iu

/** Only plain CSS colours cross from the page to the window buttons. */
export const cssColor = (value) => typeof value === 'string' && COLOR.test(value)
