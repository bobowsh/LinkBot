// The app's own DSH profile: its name, its bundles and its installation.
//
// The bundles are DSH's own: the shared core and DSH Web, whose frontend is the whole interface
// of this app. Nothing here mounts a custom UI; the window loads what DSH Web serves.
export const PROFILE = 'linkbot'

/** The bundle layers of the profile, in order. */
export const BUNDLES = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']

/**
 * Put the app's bundles at the head of the profile's bundle list and keep the user's after them.
 * initProfile writes the list only into a new profile, so a profile from an earlier build keeps its old list.
 * @param {typeof import('@deepseek-ai/dsh-app-boot')} boot - the runtime's app-boot module
 * @param {string} dir - the profile directory
 */
export function claimBundles(boot, dir) {
  const manifest = boot.readProfileManifest('dsh', dir)
  const listed = manifest.dsh?.profile?.bundles ?? []
  const bundles = [...BUNDLES, ...listed.filter((name) => !BUNDLES.includes(name))]
  if (bundles.join('\n') !== listed.join('\n')) boot.writeProfileBundles(dir, manifest, bundles)
}

/**
 * Create or update the profile under the current DSH_HOME and load it.
 * @param {typeof import('@deepseek-ai/dsh-app-boot')} boot - the runtime's app-boot module
 * @param {string} installAnchor - package.json of the runtime's dsh installation
 * @returns {import('@deepseek-ai/dsh-app-boot').Profile} the loaded profile
 * @throws when one of the app's own bundles does not load
 */
export function loadAppProfile(boot, installAnchor) {
  const dir = boot.resolveProfileDir(PROFILE)
  boot.initProfile(dir, BUNDLES)
  claimBundles(boot, dir)
  const profile = boot.loadProfileDirectory('dsh', dir, installAnchor)
  const lost = profile.skippedBundles.filter(({ packageName }) => BUNDLES.includes(packageName))
  if (lost.length > 0) {
    throw new Error(`LinkBots 无法加载自带的 DSH 组件：\n${lost.map(({ packageName, reason }) => `${packageName}: ${reason}`).join('\n')}`)
  }
  return profile
}
