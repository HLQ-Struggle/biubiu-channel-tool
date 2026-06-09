export type ChannelTaskStatus = 'queued' | 'running' | 'success' | 'failed';
export type ChannelMode = 'vasdolly' | 'apktool';

export interface ChannelBatchRequest {
  apkPaths: string[];
  channels: string[];
  outputDirectory: string;
  outputApkNamePrefix?: string;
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
}

export interface WriteChannelOptions {
  sourceApkPath: string;
  outputApkPath: string;
  channel: string;
  onProgress?: (progress: number, stage: string) => void;
}

export interface ChannelWriter {
  write(options: WriteChannelOptions): Promise<void>;
}
