import type { ReactNode } from 'react';
import type { ChannelTask } from '../types/channel';

interface TaskListProps {
  tasks: ChannelTask[];
  progress: number;
  elapsedMs: number;
  isRunning: boolean;
  title?: string;
  action?: ReactNode;
}

const statusText: Record<ChannelTask['status'], string> = {
  queued: '排队中',
  running: '生成中',
  success: '成功',
  failed: '失败',
};

/**
 * 渲染批量生成任务的进度条、状态列表和错误信息。
 */
export function TaskList({ tasks, progress, elapsedMs, isRunning, title = '生成进度', action }: TaskListProps) {
  const hasFinishedTasks = tasks.length > 0 && tasks.every((task) => task.status === 'success' || task.status === 'failed');
  const durationText = isRunning ? `已耗时：${formatDuration(elapsedMs)}` : hasFinishedTasks ? `整体耗时：${formatDuration(elapsedMs)}` : '';
  const successTasks = tasks.filter((task) => task.status === 'success');
  const failedTasks = tasks.filter((task) => task.status === 'failed');
  const activeTasks = tasks.filter((task) => task.status === 'queued' || task.status === 'running');

  return (
    <section className="panel task-panel">
      <div className="panel-header">
        <div>
          <p className="step-label">步骤 4</p>
          <h2>{title}</h2>
        </div>
        <div className="task-header-meta">
          {durationText && <span className="pill">{durationText}</span>}
          <span className="pill">{progress}%</span>
        </div>
      </div>

      {action && <div className="task-action">{action}</div>}

      <div className="progress-track">
        <div className="progress-bar" style={{ width: `${progress}%` }} />
      </div>

      {tasks.length > 0 && (
        <div className="task-summary-grid">
          <div className="task-summary-card">
            <span>总任务</span>
            <strong>{tasks.length}</strong>
          </div>
          <div className="task-summary-card summary-success">
            <span>成功</span>
            <strong>{successTasks.length}</strong>
          </div>
          <div className="task-summary-card summary-failed">
            <span>失败</span>
            <strong>{failedTasks.length}</strong>
          </div>
          <div className="task-summary-card summary-active">
            <span>处理中</span>
            <strong>{activeTasks.length}</strong>
          </div>
        </div>
      )}

      <div className="task-list">
        {tasks.length === 0 ? (
          <div className="empty-state">任务开始后，这里会展示总进度，并按成功和失败汇总生成结果。</div>
        ) : (
          <>
            {failedTasks.length > 0 && <TaskGroup count={failedTasks.length} tasks={failedTasks} title="失败" />}
            {successTasks.length > 0 && <TaskGroup count={successTasks.length} tasks={successTasks} title="成功" />}
            {activeTasks.length > 0 && <TaskGroup count={activeTasks.length} tasks={activeTasks} title="处理中" />}
          </>
        )}
      </div>
    </section>
  );
}

function TaskGroup({ title, count, tasks }: { title: string; count: number; tasks: ChannelTask[] }) {
  return (
    <div className="task-group">
      <div className="task-group-header">
        <h3>{title}</h3>
        <span>{count} 个</span>
      </div>
      {tasks.map((task) => (
        <div className={`task-row status-${task.status}`} key={task.id}>
          <div className="task-content">
            <strong>{task.channel}</strong>
            {task.outputPath && (
              <span className="path-scroll" title={task.outputPath}>
                {task.outputPath}
              </span>
            )}
            {task.error && <em>{task.error}</em>}
          </div>
          <div className="task-status">
            <small>{task.stage ?? statusText[task.status]}</small>
            <b>{statusText[task.status]}</b>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * 将毫秒耗时格式化成分钟和秒。
 */
function formatDuration(durationMs: number) {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) {
    return `${seconds} 秒`;
  }

  return `${minutes} 分 ${seconds} 秒`;
}
