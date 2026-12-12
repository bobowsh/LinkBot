// Runs the Host in Electron's Node mode (plain Node in development) and owns its lifetime.
import { spawn } from 'node:child_process'

const STDERR_TAIL_CHARS = 8 * 1024

/**
 * The executable the Host runs under: Electron's own binary in Node mode.
 * LINKBOT_NODE overrides it (development, or a runtime that ships its own Node).
 * @param {NodeJS.ProcessEnv} env
 * @returns {string}
 */
export function hostExecutable(env = process.env) {
  return env.LINKBOT_NODE || process.execPath
}

/** The launch token in the URL the web server prints must never surface in logs or error boxes. */
export const redact = (text) => {
  let out = text
  if (out.includes('token=')) out = out.replace(/([?&]token=)[^&\s]+/gu, '$1<hidden>')
  if (out.includes('://') && out.includes('@')) out = out.replace(/((?:https?|socks(?:4a?|5h?)?):\/\/)[^/\s"'<>@]+@/giu, '$1<hidden>@')
  return out
}

// Command-line Git config inherited from a parent shell breaks DSH's terminal tool: the subprocess
// layer strips GIT_CONFIG_KEY_n but keeps GIT_CONFIG_COUNT and GIT_CONFIG_VALUE_n, and git then exits
// 128 on a missing key. The whole group is dropped at this child-env boundary; the input is not mutated.
export const scrubHostEnv = (env) => Object.fromEntries(
  Object.entries(env).filter(([key]) => !/^GIT_CONFIG_(?:COUNT|PARAMETERS|(?:KEY|VALUE)_\d+)$/iu.test(key)),
)

// The engine's own report of a failure is on the Host's stderr; the error box gets its tail with
// the message so the real cause reaches the user.
export const withLogTail = (message, stderr) => {
  const tail = redact(stderr.trim())
  return tail === '' ? message : `${message}:\n${tail}`
}

export const hostStoppedMessage = (code, signal) => (
  typeof signal === 'string' && signal !== ''
    ? `DSH Host 已停止（退出码 ${String(code)}，信号 ${signal}）`
    : `DSH Host 已停止（退出码 ${String(code)}）`
)

const settlesWithin = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => { resolve(false) }, ms)
  void promise.then(() => { clearTimeout(timer); resolve(true) })
})

export class HostProcess {
  #options
  #child
  #ready
  #exit
  #stderr = ''
  #stopping = false
  #failed = false
  #messageListeners = new Set()

  /**
   * @param {{ entry: string, cwd: string, env: NodeJS.ProcessEnv, onFailure: (error: Error) => void, output?: (stream: 'stdout' | 'stderr', text: string) => void, redactOutput?: boolean }} options
   *   `onFailure` receives the first unexpected failure, also after the Host was ready. `output`
   *   takes the Host's output with the launch token hidden (unless `redactOutput: false`).
   */
  constructor(options) { this.#options = options }

  /**
   * @returns {Promise<{ url: string }>} the Host's launch URL
   */
  start() {
    this.#ready ??= new Promise((resolve, reject) => {
      const { entry, cwd, env, output = (stream, text) => { process[stream].write(text) }, redactOutput = true } = this.#options
      const child = spawn(hostExecutable(env), ['--expose-internals', entry], {
        cwd,
        env: { ...scrubHostEnv(env), ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      })
      this.#child = child
      child.stdout.setEncoding('utf8')
      child.stderr.setEncoding('utf8')
      child.stdout.on('data', (chunk) => { output('stdout', redactOutput ? redact(chunk) : chunk) })
      child.stderr.on('data', (chunk) => {
        output('stderr', redactOutput ? redact(chunk) : chunk)
        this.#stderr = (this.#stderr + chunk).slice(-STDERR_TAIL_CHARS)
      })
      child.on('message', (message) => {
        for (const listener of this.#messageListeners) listener(message)
        if (message?.type === 'ready') resolve({ url: message.url })
        else if (message?.type === 'fatal') this.#fail(new Error(withLogTail(message.message, this.#stderr)), reject)
      })
      child.once('error', (error) => { this.#fail(error, reject) })
      this.#exit = new Promise((done) => {
        child.once('close', (code, signal) => {
          this.#fail(new Error(withLogTail(hostStoppedMessage(code, signal), this.#stderr)), reject)
          done()
        })
      })
    })
    return this.#ready
  }

  onMessage(listener) { this.#messageListeners.add(listener); return () => this.#messageListeners.delete(listener) }

  send(message) {
    if (!this.#child?.connected) throw new Error('DSH Host 的 IPC 通道已关闭')
    this.#child.send(message)
  }

  /** Ask the Host to shut down, then end it if it does not exit in time. */
  async stop({ now = false } = {}) {
    const child = this.#child
    if (child === undefined) return
    this.#stopping = true
    if (now) child.kill()
    else {
      if (child.connected) child.send({ type: 'shutdown' }, (error) => { if (error) console.error(error) })
      if (!await settlesWithin(this.#exit, 10_000)) child.kill()
    }
    if (!await settlesWithin(this.#exit, 5_000)) child.kill('SIGKILL')
    this.#child = undefined
  }

  #fail(error, reject) {
    reject(error)
    if (this.#failed || this.#stopping) return
    this.#failed = true
    this.#options.onFailure(error)
  }
}
