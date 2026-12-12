// The Host: the shell runs this file as a child process in Electron's Node mode (or plain Node in
// development). It boots the app's own `linkbot` profile on a loopback port with the DSH runtime
// and reports the launch URL over IPC. The window then loads DSH's own web interface from it.
//
// The DSH packages are imported from the unpacked runtime directory (LINKBOT_RUNTIME_DIR), not from
// this app: the shell's own dependencies are only Electron's.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inspect } from 'node:util'
import { BUNDLES, loadAppProfile, PROFILE } from './profile.mjs'

const MAX_FATAL_DIAGNOSTIC_CHARS = 64 * 1024

const send = (message) => new Promise((resolve, reject) => {
  if (!process.connected || process.send === undefined) { resolve(); return }
  process.send(message, (error) => { if (error === null) resolve(); else reject(error) })
})

/**
 * Import a package of the unpacked DSH runtime by name, honouring its exports map.
 * @param {string} runtimeDir - the unpacked runtime directory
 * @returns {(specifier: string) => Promise<unknown>}
 */
function runtimeImporter(runtimeDir) {
  const require = createRequire(join(runtimeDir, 'node_modules', 'linkbot-runtime-anchor.js'))
  return async (specifier) => import(pathToFileURL(require.resolve(specifier)).href)
}

async function main() {
  const runtimeDir = process.env.LINKBOT_RUNTIME_DIR
  if (runtimeDir === undefined || runtimeDir === '') throw new Error('LINKBOT_RUNTIME_DIR is not set')
  const importFromRuntime = runtimeImporter(runtimeDir)
  const [boot, profileBoot] = await Promise.all([
    importFromRuntime('@deepseek-ai/dsh-app-boot'),
    importFromRuntime('@deepseek-ai/dsh/profile-boot'),
  ])
  // DSH resolves its plugins from this installation's dependency graph, and its in-box bundles from here first.
  const installAnchor = join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
  const profile = loadAppProfile(boot, installAnchor)
  boot.reportSkippedBundles('dsh', profile)

  const application = profileBoot.runProfile({
    environment: boot.loadLayeredEnv('dsh'),
    profile: PROFILE,
    resolvedProfile: { profile, installAnchor },
    patchFiles: [],
    args: ['--no-open', '--port', process.env.LINKBOT_PORT || '0'],
  })

  let stopping
  const stop = () => stopping ??= (async () => {
    // A Host that failed to boot has nothing to shut down; the shell already has the failure.
    const running = await application.catch(() => undefined)
    await running?.shutdown.shutdown(0)
    await send({ type: 'shutdown-complete' })
    if (process.connected) process.disconnect()
  })()
  process.on('message', (message) => { if (message?.type === 'shutdown') void stop() })
  process.once('disconnect', () => { void stop() })

  const { ctx } = await application
  const [webServer, connection] = [ctx.get('webServer'), ctx.get('connection')]
  // A profile patch can turn these rows off; then the window has nothing to talk to.
  if (webServer === undefined || connection === undefined) {
    throw new Error(`The profile in ${profile.dir} does not start the engine's web server and connection`)
  }
  // The launch URL carries the one-time token that trades for the session cookie.
  const url = connection.authenticatedUrl(`http://127.0.0.1:${String(webServer.port)}`)
  await send({ type: 'ready', url, bundles: BUNDLES })
}

main().catch(async (error) => {
  console.error(error)
  process.exitCode = 1
  const message = error instanceof Error ? error.message : String(error)
  const diagnostic = inspect(error, { depth: 4, maxArrayLength: 50 }).slice(0, MAX_FATAL_DIAGNOSTIC_CHARS)
  await send({ type: 'fatal', message, diagnostic }).catch(() => undefined)
  if (process.connected) process.disconnect()
})
