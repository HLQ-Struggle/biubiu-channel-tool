import { ApkDropzone } from './ApkDropzone';
import { ChannelEditor } from './ChannelEditor';
import { OutputSelector } from './OutputSelector';
import { TaskList } from './TaskList';
import type { ChannelTask } from '../types/channel';

interface NormalModePanelProps {
  apkPaths: string[];
  channelsText: string;
  channelCount: number;
  outputDirectory: string;
  outputApkNamePrefix: string;
  canStart: boolean;
  isAutoApkInfoParseEnabled: boolean;
  isRunning: boolean;
  elapsedMs: number;
  progress: number;
  tasks: ChannelTask[];
  onSelectApk: (path: string) => void;
  onRemoveApk: (path: string) => void;
  onAutoApkInfoParseChange: (isEnabled: boolean) => void;
  onChannelsChange: (value: string) => void;
  onOutputApkNamePrefixChange: (value: string) => void;
  onOutputSelect: (path: string) => void;
  onStart: () => void;
}

/**
 * 普通模式面向非技术用户，只保留拖包、粘贴渠道和开始生成。
 */
export function NormalModePanel({
  apkPaths,
  channelsText,
  channelCount,
  outputDirectory,
  outputApkNamePrefix,
  canStart,
  isAutoApkInfoParseEnabled,
  isRunning,
  elapsedMs,
  progress,
  tasks,
  onSelectApk,
  onRemoveApk,
  onAutoApkInfoParseChange,
  onChannelsChange,
  onOutputApkNamePrefixChange,
  onOutputSelect,
  onStart,
}: NormalModePanelProps) {
  return (
    <div className="normal-workspace">
      <OutputSelector
        outputApkNamePrefix={outputApkNamePrefix}
        outputDirectory={outputDirectory}
        stepLabel="步骤 1"
        title="选择输出渠道包目录"
        onNamePrefixChange={onOutputApkNamePrefixChange}
        onSelect={onOutputSelect}
      />
      <ApkDropzone
        apkPaths={apkPaths}
        isAutoApkInfoParseEnabled={isAutoApkInfoParseEnabled}
        stepLabel="步骤 2"
        onAutoApkInfoParseChange={onAutoApkInfoParseChange}
        onSelectApk={onSelectApk}
        onRemoveApk={onRemoveApk}
      />
      <ChannelEditor channelCount={channelCount} channelsText={channelsText} stepLabel="步骤 3" onChange={onChannelsChange} />
      <TaskList
        action={
          <button className="primary-button" disabled={!canStart} type="button" onClick={onStart}>
            {isRunning ? '生成中...' : '开始生成'}
          </button>
        }
        elapsedMs={elapsedMs}
        isRunning={isRunning}
        progress={progress}
        tasks={tasks}
        title="生成结果"
      />
    </div>
  );
}
