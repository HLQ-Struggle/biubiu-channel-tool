export type ChannelTaskStatus = 'queued' | 'running' | 'success' | 'failed';
export type ChannelMode = 'vasdolly' | 'apktool';

export interface ChannelBatchRequest {
  apkPaths: string[];
  channels: string[];
  outputDirectory: string;
  outputApkNamePrefix: string;
  mode: ChannelMode;
}

export interface ChannelTask {
  id: string;
  apkPath: string;
  channel: string;
  outputPath: string;
  status: ChannelTaskStatus;
  progress?: number;
  stage?: string;
  error?: string;
}

export interface ChannelTaskEvent {
  type: 'task-updated';
  task: ChannelTask;
}

export interface ChannelBatchResult {
  tasks: ChannelTask[];
  successCount: number;
  failedCount: number;
  durationMs?: number;
}

export interface ApkInfo {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: string;
  defaultChannel: string;
  iconDataUrl: string | null;
}
