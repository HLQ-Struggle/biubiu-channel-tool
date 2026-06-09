import fs from 'node:fs/promises';
import { BrowserWindow, ipcMain } from 'electron';
import { validateApkFile } from '../services/apkValidator.js';
import type { ChannelBatchRequest, ChannelBatchResult, ChannelTask } from '../services/channelWriter.js';
import { ManifestChannelWriter } from '../services/manifestChannelWriter.js';
import { createOutputApkPath } from '../services/outputNamer.js';
import { VasDollyChannelWriter } from '../services/vasdollyChannelWriter.js';

const apktoolWriter = new ManifestChannelWriter();
const vasdollyWriter = new VasDollyChannelWriter();

/**
 * 注册渠道包批量生成的 IPC 处理器，并通过事件持续回传每个任务的状态。
 */
export function registerChannelTaskHandlers() {
  ipcMain.handle('channel:start-batch', async (event, request: ChannelBatchRequest): Promise<ChannelBatchResult> => {
    const tasks = createTasks(request);
    const sender = BrowserWindow.fromWebContents(event.sender);

    await fs.mkdir(request.outputDirectory, { recursive: true });

    for (const task of tasks) {
      updateTask(sender, task, { status: 'running', progress: 1, stage: '准备处理 APK', error: undefined });
    }

    try {
      const apkPaths = uniqueValues(tasks.map((task) => task.apkPath));
      if (apkPaths.length !== 1) {
        throw new Error('当前仅支持单个 APK 文件');
      }

      await validateApkFile(apkPaths[0]);
      const writer = request.mode === 'vasdolly' ? vasdollyWriter : apktoolWriter;
      await writer.writeBatch({
        sourceApkPath: apkPaths[0],
        jobs: tasks.map((task) => ({
          channel: task.channel,
          outputApkPath: task.outputPath,
          onProgress: (progress, stage) => {
            updateTask(sender, task, { status: 'running', progress, stage });
          },
        })),
      });

      for (const task of tasks) {
        updateTask(sender, task, { status: 'success', progress: 100, stage: '生成完成' });
      }
    } catch (error) {
      for (const task of tasks) {
        if (task.status !== 'success') {
          updateTask(sender, task, {
            status: 'failed',
            progress: 100,
            stage: '生成失败',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    return {
      tasks,
      successCount: tasks.filter((task) => task.status === 'success').length,
      failedCount: tasks.filter((task) => task.status === 'failed').length,
    };
  });
}

/**
 * 将用户选择的 APK 和渠道列表展开为可执行任务队列。
 */
function createTasks(request: ChannelBatchRequest): ChannelTask[] {
  const apkPaths = uniqueValues(request.apkPaths);
  const channels = uniqueValues(request.channels.map((channel) => channel.trim()).filter(Boolean));

  if (apkPaths.length === 0) {
    throw new Error('请先添加 APK 文件');
  }

  if (channels.length === 0) {
    throw new Error('请先添加渠道');
  }

  if (!request.outputDirectory) {
    throw new Error('请选择输出目录');
  }

  return apkPaths.flatMap((apkPath) =>
    channels.map((channel) => ({
      id: `${apkPath}:${channel}`,
      apkPath,
      channel,
      outputPath: createOutputApkPath(request.outputDirectory, channel, request.outputApkNamePrefix),
      status: 'queued',
      progress: 0,
      stage: '等待生成',
    })),
  );
}

/**
 * 更新内存中的任务状态，并同步通知渲染进程刷新进度。
 */
function updateTask(
  sender: BrowserWindow | null,
  task: ChannelTask,
  patch: Pick<Partial<ChannelTask>, 'status' | 'progress' | 'stage' | 'error'>,
) {
  Object.assign(task, patch);
  sender?.webContents.send('channel:task-event', {
    type: 'task-updated',
    task: { ...task },
  });
}

/**
 * 对输入列表去重，保证同一个 APK 或渠道不会重复生成。
 */
function uniqueValues(values: string[]) {
  return Array.from(new Set(values));
}
