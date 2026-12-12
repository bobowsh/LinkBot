// The boot page's bridge. The DSH interface loaded later does not need it: DSH's own web frontend
// talks to the Host over HTTP, and its desktop affordances stay off without a dshDesktop bridge.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('linkbot', {
  /** Subscribe to boot progress and failures. Returns an unsubscribe function. */
  onStatus: (listener) => {
    const handler = (_event, payload) => { listener(payload) }
    ipcRenderer.on('boot-status', handler)
    return () => { ipcRenderer.removeListener('boot-status', handler) }
  },
  /** Start the Host again after a failure. */
  retry: () => ipcRenderer.invoke('boot-retry'),
  /** Open a folder of this install: 'logs' or 'data'. */
  openPath: (what) => ipcRenderer.invoke('open-path', what),
})
