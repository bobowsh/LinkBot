// Where this install keeps its data: the DSH home and the default workspace root.
// Both are remembered in <userData>/locations.json; LINKBOT_DSH_HOME and LINKBOT_WORKSPACE override them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * The remembered locations, or an empty object when there are none yet.
 * @param {string} file
 * @returns {{ dataDir?: string, workspace?: string }}
 */
export function readLocations(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return typeof parsed === 'object' && parsed !== null ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Remember the locations of this install.
 * @param {string} file
 * @param {{ dataDir: string, workspace: string }} locations
 */
export function writeLocations(file, locations) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(locations, undefined, 2)}\n`)
}

/**
 * The DSH home and workspace root of this install.
 * @param {{ file: string, userData: string, env: NodeJS.ProcessEnv }} options
 * @returns {{ dataDir: string, workspace: string }}
 */
export function resolveLocations({ file, userData, env }) {
  const remembered = readLocations(file)
  const dataDir = env.LINKBOT_DSH_HOME || remembered.dataDir || `${userData}/data`
  const workspace = env.LINKBOT_WORKSPACE || remembered.workspace || `${dataDir}/workspace`
  return { dataDir, workspace }
}
