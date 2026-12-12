// The Host's output goes to the console and to <userData>/logs/host.log, so a failed start can be
// read after the window is gone. The file is capped: past the limit it is rotated once.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

const MAX_BYTES = 8 * 1024 * 1024

/**
 * A writer for the Host's stdout and stderr.
 * @param {string} file - the log file
 * @returns {(stream: 'stdout' | 'stderr', text: string) => void}
 */
export function hostLog(file) {
  mkdirSync(dirname(file), { recursive: true })
  return (stream, text) => {
    process[stream].write(text)
    try {
      if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.1`)
    } catch {
      // No file yet, or the rotation lost a race with another writer: the append below still works.
    }
    try {
      appendFileSync(file, text)
    } catch (error) {
      console.error(error)
    }
  }
}
