import { useCallback, useEffect, useMemo, useState } from 'react';
import { getBiubiuApi } from '../services/biubiuApi';
import type { ChannelBatchResult, ChannelMode, ChannelTask } from '../types/channel';
import { createOutputApkName } from '../utils/outputNamer';

/**
 * 管理渠道包生成任务的运行状态、进度统计和主进程事件订阅。
 */
export function useChannelTasks() {
  const [tasks, setTasks] = useState<ChannelTask[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [lastResult, setLastResult] = useState<ChannelBatchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  /**
   * 订阅主进程推送的任务状态变更，保证 UI 能实时刷新。
   */
  useEffect(() => {
    return getBiubiuApi().onChannelTaskEvent((event) => {
      setTasks((currentTasks) => {
        const index = currentTasks.findIndex((task) => task.id === event.task.id);
        if (index === -1) {
          return [...currentTasks, event.task];
        }

        const nextTasks = [...currentTasks];
        nextTasks[index] = event.task;
        return nextTasks;
      });
    });
  }, []);

  /**
   * 任务运行期间持续刷新耗时，让长时间处理时不会显得卡住。
   */
  useEffect(() => {
    if (!isRunning) {
      return undefined;
    }

    const startedAt = Date.now() - elapsedMs;
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 500);

    return () => {
      window.clearInterval(timer);
    };
  }, [elapsedMs, isRunning]);

  /**
   * 发起一次批量生成任务，并在开始前先创建本地排队状态。
   */
  const startBatch = useCallback(async (apkPaths: string[], channels: string[], outputDirectory: string, outputApkNamePrefix: string, mode: ChannelMode) => {
    const startedAt = Date.now();
    setError(null);
    setLastResult(null);
    setElapsedMs(0);
    setTasks(createQueuedTasks(apkPaths, channels, outputDirectory, outputApkNamePrefix));
    setIsRunning(true);

    try {
      const result = await getBiubiuApi().startChannelBatch({
        apkPaths,
        channels,
        outputDirectory,
        outputApkNamePrefix,
        mode,
      });
      const resultWithDuration = {
        ...result,
        durationMs: Date.now() - startedAt,
      };
      setLastResult(resultWithDuration);
      setTasks(result.tasks);
      return resultWithDuration;
    } catch (batchError) {
      setError(batchError instanceof Error ? batchError.message : String(batchError));
      return null;
    } finally {
      setElapsedMs(Date.now() - startedAt);
      setIsRunning(false);
    }
  }, []);

  /**
   * 根据已完成任务数量计算整体进度百分比。
   */
  const progress = useMemo(() => {
    if (tasks.length === 0) {
      return 0;
    }

    const totalProgress = tasks.reduce((sum, task) => {
      if (task.status === 'success' || task.status === 'failed') {
        return sum + 100;
      }

      return sum + (task.progress ?? 0);
    }, 0);

    return Math.round(totalProgress / tasks.length);
  }, [tasks]);

  return {
    tasks,
    isRunning,
    lastResult,
    error,
    elapsedMs,
    progress,
    startBatch,
  };
}

/**
 * 在主进程回传真实结果前，先为 UI 创建待执行任务列表。
 */
function createQueuedTasks(apkPaths: string[], channels: string[], outputDirectory: string, outputApkNamePrefix: string): ChannelTask[] {
  return apkPaths.flatMap((apkPath) =>
    channels.map((channel) => ({
      id: `${apkPath}:${channel}`,
      apkPath,
      channel,
      outputPath: `${outputDirectory}/${createOutputApkName(channel, outputApkNamePrefix)}`,
      status: 'queued',
      progress: 0,
      stage: '等待生成',
    })),
  );
}
