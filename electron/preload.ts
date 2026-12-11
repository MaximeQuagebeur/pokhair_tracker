import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

contextBridge.exposeInMainWorld('pokhair', {
  platform: process.platform,
  selectFolder: (room: string): Promise<string | null> => ipcRenderer.invoke('folder:select', room),
  openFolder: (dir: string, room: string) => ipcRenderer.invoke('folder:open', dir, room),
  readFile: (filePath: string): Promise<string> => ipcRenderer.invoke('file:read', filePath),
  cloudStatus: () => ipcRenderer.invoke('cloud:status'),
  configureCloud: (url: string, token: string) => ipcRenderer.invoke('cloud:configure', url, token),
  disconnectCloud: () => ipcRenderer.invoke('cloud:disconnect'),
  pushToCloud: (payload: unknown): Promise<number> => ipcRenderer.invoke('cloud:push', payload),
  cloudChanges: (kind: string, cursor: unknown) => ipcRenderer.invoke('cloud:changes', kind, cursor),
  onFolderChanged: (callback: () => void) => {
    const listener = (_e: IpcRendererEvent) => callback();
    ipcRenderer.on('folder:changed', listener);
    return () => {
      ipcRenderer.removeListener('folder:changed', listener);
    };
  },
});
