// The product rename changes the install directory, not the location of user data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')

test('packaging identifies the product as LinkBots', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.productName, 'LinkBots')

  const yml = read('electron-builder.yml')
  assert.match(yml, /^productName:\s*LinkBots$/m)
  assert.match(yml, /^appId:\s*com\.linkbots\.desktop$/m)
  assert.match(yml, /^artifactName:\s*LinkBots-\$\{version\}-\$\{os\}-\$\{arch\}\.\$\{ext\}$/m)
})

test('no LinkBot install identifier survives in packaging config', () => {
  for (const file of ['package.json', 'electron-builder.yml', 'build/installer.nsh']) {
    const text = read(file)
    assert.doesNotMatch(text, /["']?productName["']?\s*[:=]\s*["']?LinkBot["'\s]/, `${file} still names the old product`)
    assert.doesNotMatch(text, /LinkBot-\$\{version\}/, `${file} still names the old artifact`)
    assert.doesNotMatch(text, /com\.linkbot\.desktop/, `${file} still uses the old app id`)
  }
})

test('user data stays under LinkBot so an upgrade keeps its data', () => {
  const main = read('src/main.mjs')
  // A development run beside the installed app can point at its own folder; a packaged app always
  // uses the original LinkBot one.
  assert.match(main, /app\.setPath\('userData',\s*\(!app\.isPackaged && process\.env\.LINKBOT_USER_DATA\) \|\| join\(app\.getPath\('appData'\),\s*'LinkBot'\)\)/)

  const readme = read('README.md')
  assert.match(readme, /%APPDATA%\/LinkBot\/data/)
  assert.match(readme, /%APPDATA%\/LinkBot\/host-port\.json/)

  const locations = read('src/locations.mjs')
  assert.match(locations, /LINKBOT_DSH_HOME/)
  assert.match(locations, /LINKBOT_WORKSPACE/)
})
