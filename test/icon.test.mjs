// The app has one icon: build/icon.ico. The exe, its window, its shortcuts, the uninstall entry and
// the installer all take it, so it has to carry every size Windows asks for. Small sizes are kept as
// BMP/DIB entries, which the shell and third-party icon readers handle best; 64 and up stay PNG,
// which is what Windows expects there. The icon is not generated at build time: it is source.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

/** Every image in the .ico, as Windows sees them: size, colour depth, format and payload. */
function readIcon(file) {
  const buf = readFileSync(join(root, file))
  assert.equal(buf.readUInt16LE(0), 0, 'the reserved field of an .ico is 0')
  assert.equal(buf.readUInt16LE(2), 1, 'the type of an .ico is 1 (icon)')
  const count = buf.readUInt16LE(4)
  const images = []
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16
    const width = buf[entry] === 0 ? 256 : buf[entry]
    const height = buf[entry + 1] === 0 ? 256 : buf[entry + 1]
    const bitCount = buf.readUInt16LE(entry + 6)
    const bytes = buf.readUInt32LE(entry + 8)
    const offset = buf.readUInt32LE(entry + 12)
    const payload = buf.subarray(offset, offset + bytes)
    assert.equal(payload.length, bytes, `${width}x${height} is truncated`)
    const png = payload[0] === 0x89 && payload.toString('latin1', 1, 4) === 'PNG'
    images.push({ width, height, bitCount, png, payload })
  }
  return images
}

const icons = readIcon('build/icon.ico')

/** One block of the YAML config: its lines, up to the next key at column 0. */
function yamlBlock(key) {
  // Split on both line endings: a Windows checkout must read the same block.
  const lines = read('electron-builder.yml').split(/\r?\n/u)
  const start = lines.findIndex((line) => line === `${key}:`)
  assert.notEqual(start, -1, `electron-builder.yml has no ${key}: block`)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line !== '' && !/^[\s#]/.test(line))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

/**
 * The `from`/`to` pairs of a list block, with comments dropped and the key order ignored: YAML
 * maps are unordered, so `to:` may come first, and a commented-out line is not an entry.
 */
function yamlPairs(block) {
  const pairs = []
  for (const line of block.split('\n')) {
    const text = line.trim()
    if (text === '' || text.startsWith('#')) continue
    const item = /^-\s*(?:(\w+):\s*(\S+))?$/u.exec(text)
    if (item !== null) {
      pairs.push({})
      if (item[1] !== undefined) pairs.at(-1)[item[1]] = item[2]
      continue
    }
    const key = /^(\w+):\s*(\S+)$/u.exec(text)
    if (key !== null && pairs.length > 0) pairs.at(-1)[key[1]] = key[2]
  }
  return pairs
}

test('the icon is there and carries every size Windows asks for', () => {
  assert.equal(existsSync(join(root, 'build/icon.ico')), true)
  const sizes = icons.map((image) => image.width)
  // 16 is the list box, 32 the taskbar and alt-tab, 48 the large icon view, 256 the app tile.
  for (const required of [16, 24, 32, 48, 64, 128, 256]) {
    assert.ok(sizes.includes(required), `build/icon.ico has no ${required}px image`)
  }
  // Ascending and unique: Windows picks the first image that fits, so the order is not cosmetic.
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] > sizes[i - 1], `${sizes[i - 1]} then ${sizes[i]} is out of order`)
  // Square images: a tall or wide one renders as a squashed tile in the taskbar.
  for (const image of icons) assert.equal(image.height, image.width, `${image.width} is not square`)
})

test('the uncompressed sizes are 32-bit bitmaps', () => {
  for (const image of icons.filter((entry) => !entry.png)) {
    assert.equal(image.bitCount, 32, `${image.width}x${image.height} is ${image.bitCount}bpp`)
  }
})

test('small sizes are BMP entries with a correct transparency mask', () => {
  for (const image of icons.filter((entry) => entry.width <= 48)) {
    const { width, height, payload } = image
    assert.equal(image.png, false, `${width}x${height} is a PNG, which old icon readers drop`)
    // A DIB entry: a 40-byte BITMAPINFOHEADER, BGRA pixels for the image and the height doubled,
    // then the 1bpp AND mask padded to 4 bytes per row.
    assert.equal(payload.readUInt32LE(0), 40, `${width}x${height} header is not 40 bytes`)
    assert.equal(payload.readInt32LE(4), width, `${width} header width`)
    assert.equal(payload.readInt32LE(8), height * 2, `${height} header height is not doubled`)
    assert.equal(payload.readUInt16LE(12), 1, 'one colour plane')
    assert.equal(payload.readUInt16LE(14), 32, 'header bit count')
    assert.equal(payload.readUInt32LE(16), 0, 'BI_RGB: uncompressed')
    const maskRow = Math.ceil(width / 32) * 4
    const pixels = 40 + width * height * 4
    assert.equal(payload.length, pixels + maskRow * height, `${width}x${height} payload size`)
    // The AND mask must be 1 exactly where the pixel is fully transparent: a reader that ignores
    // alpha draws a black corner wherever a clear bit faces a transparent pixel.
    const mask = payload.subarray(pixels)
    for (let y = 0; y < height; y++) {
      // Both the bitmap rows and the mask rows are bottom-up, so display row y is stored last.
      const stored = height - 1 - y
      for (let x = 0; x < width; x++) {
        const alpha = payload.readUInt8(40 + (stored * width + x) * 4 + 3)
        const bit = (mask[stored * maskRow + (x >> 3)] >> (7 - (x & 7))) & 1
        if (alpha === 0) assert.equal(bit, 1, `${width}x${height} pixel ${x},${y} is transparent but the mask bit is clear`)
        else assert.equal(bit, 0, `${width}x${height} pixel ${x},${y} is drawn but the mask bit is set`)
      }
    }
  }
})

test('a PNG entry is a valid RGBA image', () => {
  // Large sizes are PNG here because that is what this icon is; a DIB at 96 or 128 is legal too
  // (Windows reads either), so the format is not pinned, only the validity of what is there.
  for (const image of icons.filter((entry) => entry.png)) {
    assert.equal(image.payload.toString('latin1', 12, 16), 'IHDR', 'a PNG payload starts with IHDR')
    assert.equal(image.payload.readUInt32BE(16), image.width, 'PNG width')
    assert.equal(image.payload.readUInt32BE(20), image.height, 'PNG height')
    // Colour type 6 is RGBA: without the alpha channel the rounded corners come out black.
    assert.equal(image.payload[25], 6, 'colour type 6 (RGBA)')
  }
  // The 256 image is the one the app tile shows; something at that size must be there.
  assert.ok(icons.some((entry) => entry.width === 256), 'no 256px image')
})

test('the exe, the installer and the uninstaller all take that one icon', () => {
  assert.equal(/^\s+icon:[ \t]*(\S+)$/m.exec(yamlBlock('win'))?.[1], 'build/icon.ico', 'win.icon is not set')
  const nsis = yamlBlock('nsis')
  assert.equal(/^\s+installerIcon:[ \t]*(\S+)$/m.exec(nsis)?.[1], 'build/icon.ico', 'nsis.installerIcon is not set')
  assert.equal(/^\s+uninstallerIcon:[ \t]*(\S+)$/m.exec(nsis)?.[1], 'build/icon.ico', 'nsis.uninstallerIcon is not set')
})

test('the icon travels with the app, as an extra resource', () => {
  // The window needs the file too, and a packaged app only has what extraResources ships: the pair
  // has to sit in that block, not merely somewhere in the file.
  const pairs = yamlPairs(yamlBlock('extraResources'))
  assert.ok(
    pairs.some((pair) => pair.from === 'build/icon.ico' && pair.to === 'icon.ico'),
    `the icon is not an extra resource: ${JSON.stringify(pairs)}`,
  )
})

test('the window is created with that icon, packaged or from source', () => {
  const main = read('src/main.mjs')
  assert.match(main, /const windowIcon = app\.isPackaged \? join\(process\.resourcesPath, 'icon\.ico'\) : join\(appRoot, 'build', 'icon\.ico'\)/)
  assert.match(main, /icon: windowIcon,/)
})
