import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  ChannelBatchRequest,
  ChannelBatchResult,
  ChannelTaskEvent,
} from './services/channelWriter.js';
import type { ApkInfo } from './services/apkInfoReader.js';

/**
 * 暴露给渲染进程的安全 API 白名单，避免 React 页面直接访问 Node 能力。
 */
const api = {
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  readApkInfo: (apkPath: string) => ipcRenderer.invoke('apk:read-info', apkPath) as Promise<ApkInfo>,
  selectOutputDirectory: (preferredPath?: string) => ipcRenderer.invoke('dialog:select-output-directory', preferredPath) as Promise<string | null>,
  openPath: (targetPath: string) => ipcRenderer.invoke('shell:open-path', targetPath) as Promise<string>,
  startChannelBatch: (request: ChannelBatchRequest) =>
    ipcRenderer.invoke('channel:start-batch', request) as Promise<ChannelBatchResult>,
  onChannelTaskEvent: (callback: (event: ChannelTaskEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: ChannelTaskEvent) => callback(payload);
    ipcRenderer.on('channel:task-event', listener);

    return () => {
      ipcRenderer.removeListener('channel:task-event', listener);
    };
  },
};

contextBridge.exposeInMainWorld('biubiuApi', api);

export type BiubiuApi = typeof api;
