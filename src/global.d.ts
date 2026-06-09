/// <reference types="vite/client" />

import type { ApkInfo, ChannelBatchRequest, ChannelBatchResult, ChannelTaskEvent } from './types/channel';

interface BiubiuApi {
  getPathForFile: (file: File) => string;
  readApkInfo: (apkPath: string) => Promise<ApkInfo>;
  selectOutputDirectory: (preferredPath?: string) => Promise<string | null>;
  openPath: (targetPath: string) => Promise<string>;
  startChannelBatch: (request: ChannelBatchRequest) => Promise<ChannelBatchResult>;
  onChannelTaskEvent: (callback: (event: ChannelTaskEvent) => void) => () => void;
}

declare global {
  interface Window {
    biubiuApi: BiubiuApi;
  }
}

export {};
