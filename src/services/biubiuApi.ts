import type { ApkInfo, ChannelBatchRequest, ChannelBatchResult, ChannelTaskEvent } from '../types/channel';
import { createOutputApkName } from '../utils/outputNamer';

interface BiubiuApi {
  getPathForFile: (file: File) => string;
  readApkInfo: (apkPath: string) => Promise<ApkInfo>;
  selectOutputDirectory: (preferredPath?: string) => Promise<string | null>;
  openPath: (targetPath: string) => Promise<string>;
  startChannelBatch: (request: ChannelBatchRequest) => Promise<ChannelBatchResult>;
  onChannelTaskEvent: (callback: (event: ChannelTaskEvent) => void) => () => void;
}

/**
 * 获取 Electron preload 注入的真实 API；在纯 Vite 页面中提供 mock，方便实时调试 UI。
 */
export function getBiubiuApi(): BiubiuApi {
  if (window.biubiuApi) {
    return window.biubiuApi;
  }

  return browserMockApi;
}

const browserMockApi: BiubiuApi = {
  getPathForFile: (file) => file.name,
  readApkInfo: async () => ({
    appName: 'Biubiu 改渠助手',
    packageName: 'com.biubiu.hebiubiu',
    versionName: '1.0.0',
    versionCode: '100',
    defaultChannel: '未识别',
    iconDataUrl: null,
  }),
  selectOutputDirectory: async (preferredPath) => preferredPath || '/tmp/biubiu-channel-output',
  openPath: async () => '',
  startChannelBatch: async (request) => ({
    tasks: request.channels.map((channel) => ({
      id: `${request.apkPaths[0] ?? 'mock.apk'}:${channel}`,
      apkPath: request.apkPaths[0] ?? 'mock.apk',
      channel,
      outputPath: `${request.outputDirectory}/${createOutputApkName(channel, request.outputApkNamePrefix)}`,
      status: 'success',
      progress: 100,
      stage: 'UI 调试模拟完成',
    })),
    successCount: request.channels.length,
    failedCount: 0,
  }),
  onChannelTaskEvent: () => () => undefined,
};
