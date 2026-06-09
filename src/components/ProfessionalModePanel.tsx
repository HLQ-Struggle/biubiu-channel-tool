import { ApkDropzone } from './ApkDropzone';
import { ChannelEditor } from './ChannelEditor';
import { OutputSelector } from './OutputSelector';
import { TaskList } from './TaskList';
import { getBiubiuApi } from '../services/biubiuApi';
import type { ChannelTask } from '../types/channel';

interface ProfessionalModePanelProps {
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
 * 专业模式面向开发和测试用户，固定使用 apktool 兼容改渠流程。
 */
export function ProfessionalModePanel({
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
}: ProfessionalModePanelProps) {
  return (
    <div className="workspace-grid">
      <div className="left-column">
        <ApkDropzone
          apkPaths={apkPaths}
          isAutoApkInfoParseEnabled={isAutoApkInfoParseEnabled}
          onAutoApkInfoParseChange={onAutoApkInfoParseChange}
          onSelectApk={onSelectApk}
          onRemoveApk={onRemoveApk}
        />
        <OutputSelector
          outputApkNamePrefix={outputApkNamePrefix}
          outputDirectory={outputDirectory}
          onNamePrefixChange={onOutputApkNamePrefixChange}
          onSelect={onOutputSelect}
        />
        <ChannelEditor channelCount={channelCount} channelsText={channelsText} onChange={onChannelsChange} />
      </div>

      <div className="right-column">
        <section className="panel action-panel professional-action-panel">
          <div>
            <p className="eyebrow">apktool 专业模式</p>
            <h2>兼容改渠</h2>
            <p>直接替换 Manifest 渠道，适合未接入 VasDolly 的 APK；会重打包并重新签名，速度较慢且体积可能变化。</p>
          </div>

          <div className="warning-note">请确认输出目录后再开始生成，生成后的 APK 会使用工具内置 debug 签名。</div>

          <div className="action-buttons">
            <button className="primary-button" disabled={!canStart} type="button" onClick={onStart}>
              {isRunning ? '生成中...' : '开始生成'}
            </button>
            {outputDirectory && (
              <button className="secondary-button" type="button" onClick={() => void getBiubiuApi().openPath(outputDirectory)}>
                打开输出目录
              </button>
            )}
          </div>
        </section>

        <TaskList elapsedMs={elapsedMs} isRunning={isRunning} progress={progress} tasks={tasks} />
      </div>
    </div>
  );
}
