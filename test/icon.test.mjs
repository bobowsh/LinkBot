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

test('the icon is there and carries every size Windows asks for', () => {
  assert.equal(existsSync(join(root, 'build/icon.ico')), true)
  assert.deepEqual(icons.map((image) => image.width), [16, 24, 32, 48, 64, 128, 256])
  // Square images: a tall or wide one renders as a squashed tile in the taskbar.
  for (const image of icons) assert.equal(image.height, image.width, `${image.width} is not square`)
})

test('every size is a 32-bit image', () => {
  for (const image of icons) assert.equal(image.bitCount, 32, `${image.width}x${image.height} is ${image.bitCount}bpp`)
})

test('small sizes are BMP entries, large ones PNG', () => {
  for (const image of icons) {
    if (image.width <= 48) {
      assert.equal(image.png, false, `${image.width}x${image.height} is a PNG, which old icon readers drop`)
      // A DIB entry: a 40-byte BITMAPINFOHEADER, BGRA pixels for the image and the height doubled,
      // then the 1bpp AND mask padded to 4 bytes per row.
      assert.equal(image.payload.readUInt32LE(0), 40, `${image.width}x${image.height} header is not 40 bytes`)
      assert.equal(image.payload.readInt32LE(4), image.width, `${image.width} header width`)
      assert.equal(image.payload.readInt32LE(8), image.height * 2, `${image.height} header height is not doubled`)
      assert.equal(image.payload.readUInt16LE(12), 1, 'one colour plane')
      assert.equal(image.payload.readUInt16LE(14), 32, 'header bit count')
      assert.equal(image.payload.readUInt32LE(16), 0, 'BI_RGB: uncompressed')
      const maskRow = Math.ceil(image.width / 32) * 4
      const expected = 40 + image.width * image.height * 4 + maskRow * image.height
      assert.equal(image.payload.length, expected, `${image.width}x${image.height} payload size`)
    } else {
      assert.equal(image.png, true, `${image.width}x${image.height} should stay a PNG entry`)
      assert.equal(image.payload.toString('latin1', 12, 16), 'IHDR', 'a PNG payload starts with IHDR')
      assert.equal(image.payload.readUInt32BE(16), image.width, 'PNG width')
      assert.equal(image.payload.readUInt32BE(20), image.height, 'PNG height')
      // Colour type 6 is RGBA: without the alpha channel the rounded corners come out black.
      assert.equal(image.payload[25], 6, 'colour type 6 (RGBA)')
    }
  }
})

test('the exe, the installer and the uninstaller all take that one icon', () => {
  const config = read('electron-builder.yml')
  const line = (pattern, why) => {
    const found = pattern.exec(config)
    assert.notEqual(found, null, why)
    return found[1]
  }
  assert.equal(line(/^win:\n(?:[ \t].*\n)*?[ \t]+icon:[ \t]*(\S+)/m, 'win.icon is not set'), 'build/icon.ico')
  assert.equal(line(/^nsis:\n(?:[ \t].*\n)*?[ \t]+installerIcon:[ \t]*(\S+)/m, 'nsis.installerIcon is not set'), 'build/icon.ico')
  assert.equal(line(/^nsis:\n(?:[ \t].*\n)*?[ \t]+uninstallerIcon:[ \t]*(\S+)/m, 'nsis.uninstallerIcon is not set'), 'build/icon.ico')
  // The window needs the file too, and a packaged app only has what extraResources ships.
  assert.match(config, /- from: build\/icon\.ico\n\s+to: icon\.ico/, 'the icon does not travel with the app')
})

test('the window is created with that icon, packaged or from source', () => {
  const main = read('src/main.mjs')
  assert.match(main, /const windowIcon = app\.isPackaged \? join\(process\.resourcesPath, 'icon\.ico'\) : join\(appRoot, 'build', 'icon\.ico'\)/)
  assert.match(main, /icon: windowIcon,/)
})