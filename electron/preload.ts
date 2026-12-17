import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('vivamusDesktop', {
  getVersion: () => ipcRenderer.invoke('app:version'),
  enqueueOfflinePunch: (tx: unknown) => ipcRenderer.invoke('offline:enqueue', tx),
  listPendingPunches: () => ipcRenderer.invoke('offline:list'),
  markPunchesSynced: (ids: string[]) => ipcRenderer.invoke('offline:markSynced', ids),
  getServerConfig: () => ipcRenderer.invoke('server:getConfig'),
  setServerConfig: (config: { mode: 'STANDALONE' | 'LAN_CLIENT'; serverUrl: string }) =>
    ipcRenderer.invoke('server:setConfig', config),
  testServerConnection: (serverUrl: string) => ipcRenderer.invoke('server:testConnection', serverUrl),
});
