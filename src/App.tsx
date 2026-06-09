import { useEffect, useMemo, useRef, useState } from 'react';
import { ApkInfoBanner } from './components/ApkInfoBanner';
import { NormalModePanel } from './components/NormalModePanel';
import { ProfessionalModePanel } from './components/ProfessionalModePanel';
import { SupportAuthorModal } from './components/SupportAuthorModal';
import { useChannelTasks } from './hooks/useChannelTasks';
import { getBiubiuApi } from './services/biubiuApi';
import type { ApkInfo, ChannelBatchResult } from './types/channel';
import { DEFAULT_OUTPUT_APK_NAME_PREFIX } from './utils/outputNamer';

type ViewMode = 'normal' | 'professional';

const AUTO_APK_INFO_PARSE_STORAGE_KEY = 'biubiu:auto-apk-info-parse';

/**
 * 应用主页面，负责组织 APK、渠道、输出目录和任务进度四个核心模块。
 */
export default function App() {
  const [apkPath, setApkPath] = useState('');
  const [channelsText, setChannelsText] = useState('');
  const [outputDirectory, setOutputDirectory] = useState('');
  const [outputApkNamePrefix, setOutputApkNamePrefix] = useState(DEFAULT_OUTPUT_APK_NAME_PREFIX);
  const [viewMode, setViewMode] = useState<ViewMode>('normal');
  const [isProfessionalNoticeOpen, setIsProfessionalNoticeOpen] = useState(false);
  const [isSupportAuthorOpen, setIsSupportAuthorOpen] = useState(false);
  const [successResult, setSuccessResult] = useState<ChannelBatchResult | null>(null);
  const [successOutputDirectory, setSuccessOutputDirectory] = useState('');
  const [apkInfo, setApkInfo] = useState<ApkInfo | null>(null);
  const [apkInfoError, setApkInfoError] = useState<string | null>(null);
  const [isApkInfoLoading, setIsApkInfoLoading] = useState(false);
  const [isAutoApkInfoParseEnabled, setIsAutoApkInfoParseEnabled] = useState(readAutoApkInfoParseSetting);
  const apkInfoRequestIdRef = useRef(0);
  const { tasks, isRunning, error, elapsedMs, progress, startBatch } = useChannelTasks();

  const channels = useMemo(() => parseChannels(channelsText), [channelsText]);
  const apkPaths = apkPath ? [apkPath] : [];
  const activeOutputDirectory = viewMode === 'normal' ? outputDirectory || createDefaultOutputDirectory(apkPath) : outputDirectory;
  const canStart = Boolean(apkPath) && channels.length > 0 && Boolean(activeOutputDirectory) && !isRunning;

  useEffect(() => {
    window.localStorage.setItem(AUTO_APK_INFO_PARSE_STORAGE_KEY, String(isAutoApkInfoParseEnabled));
  }, [isAutoApkInfoParseEnabled]);

  /**
   * 保存当前 APK；再次拖入文件时直接替换。
   */
  function selectApk(path: string) {
    setApkPath(path);
    if (isAutoApkInfoParseEnabled) {
      void loadApkInfo(path);
      return;
    }

    clearApkInfo();
  }

  /**
   * 从当前任务输入中移除指定 APK。
   */
  function removeApk(path: string) {
    if (apkPath === path) {
      setApkPath('');
      clearApkInfo();
    }
  }

  /**
   * 切换拖入 APK 后是否自动解析 App 信息，并同步当前已选择 APK 的展示状态。
   */
  function toggleAutoApkInfoParse(isEnabled: boolean) {
    setIsAutoApkInfoParseEnabled(isEnabled);
    if (!isEnabled) {
      clearApkInfo();
      return;
    }

    if (apkPath) {
      void loadApkInfo(apkPath);
    }
  }

  /**
   * 清理 App 信息展示，并让正在进行的解析结果失效。
   */
  function clearApkInfo() {
    apkInfoRequestIdRef.current += 1;
    setApkInfo(null);
    setApkInfoError(null);
    setIsApkInfoLoading(false);
  }

  /**
   * 读取拖入 APK 的基础信息，用于顶部信息展示。
   */
  async function loadApkInfo(path: string) {
    const requestId = apkInfoRequestIdRef.current + 1;
    apkInfoRequestIdRef.current = requestId;
    setApkInfo(null);
    setApkInfoError(null);
    setIsApkInfoLoading(true);

    try {
      const info = await getBiubiuApi().readApkInfo(path);
      if (apkInfoRequestIdRef.current !== requestId) {
        return;
      }

      setApkInfo(info);
    } catch (infoError) {
      if (apkInfoRequestIdRef.current !== requestId) {
        return;
      }

      setApkInfoError(infoError instanceof Error ? infoError.message : String(infoError));
    } finally {
      if (apkInfoRequestIdRef.current === requestId) {
        setIsApkInfoLoading(false);
      }
    }
  }

  /**
   * 启动批量渠道包生成任务。
   */
  async function handleStart() {
    if (!canStart) {
      return;
    }

    const mode = viewMode === 'normal' ? 'vasdolly' : 'apktool';
    const result = await startBatch(apkPaths, channels, activeOutputDirectory, outputApkNamePrefix, mode);
    if (result && result.failedCount === 0) {
      setSuccessOutputDirectory(activeOutputDirectory);
      setSuccessResult(result);
    }
  }

  function handleModeEntryClick() {
    if (viewMode === 'normal') {
      setIsProfessionalNoticeOpen(true);
      return;
    }

    setViewMode('normal');
  }

  return (
    <main className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Biubiu Channel Assistant</p>
          <h1>Biubiu 改渠助手</h1>
          <p>{viewMode === 'normal' ? '拖入 APK，粘贴渠道，一键生成。' : '专业模式使用 apktool 兼容改渠，适合开发和测试场景。'}</p>
        </div>
        <div className="hero-actions">
          <button className="secondary-button support-entry-button" type="button" onClick={() => setIsSupportAuthorOpen(true)}>
            请作者喝杯咖啡
          </button>
          <button className="secondary-button mode-entry-button" type="button" onClick={handleModeEntryClick}>
            {viewMode === 'normal' ? '专业模式' : '返回普通模式'}
          </button>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}

      <ApkInfoBanner apkInfo={apkInfo} error={apkInfoError} isLoading={isApkInfoLoading} />

      {viewMode === 'normal' ? (
        <NormalModePanel
          apkPaths={apkPaths}
          canStart={canStart}
          channelCount={channels.length}
          channelsText={channelsText}
          elapsedMs={elapsedMs}
          isAutoApkInfoParseEnabled={isAutoApkInfoParseEnabled}
          isRunning={isRunning}
          outputApkNamePrefix={outputApkNamePrefix}
          outputDirectory={activeOutputDirectory}
          progress={progress}
          tasks={tasks}
          onChannelsChange={setChannelsText}
          onAutoApkInfoParseChange={toggleAutoApkInfoParse}
          onOutputApkNamePrefixChange={setOutputApkNamePrefix}
          onOutputSelect={setOutputDirectory}
          onRemoveApk={removeApk}
          onSelectApk={selectApk}
          onStart={() => void handleStart()}
        />
      ) : (
        <ProfessionalModePanel
          apkPaths={apkPaths}
          canStart={canStart}
          channelCount={channels.length}
          channelsText={channelsText}
          elapsedMs={elapsedMs}
          isAutoApkInfoParseEnabled={isAutoApkInfoParseEnabled}
          isRunning={isRunning}
          outputApkNamePrefix={outputApkNamePrefix}
          outputDirectory={outputDirectory}
          progress={progress}
          tasks={tasks}
          onChannelsChange={setChannelsText}
          onAutoApkInfoParseChange={toggleAutoApkInfoParse}
          onOutputApkNamePrefixChange={setOutputApkNamePrefix}
          onOutputSelect={setOutputDirectory}
          onRemoveApk={removeApk}
          onSelectApk={selectApk}
          onStart={() => void handleStart()}
        />
      )}

      {isProfessionalNoticeOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setIsProfessionalNoticeOpen(false)}>
          <section
            className="locked-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="professional-notice-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="locked-modal-icon" aria-hidden="true">
              Pro
            </div>
            <p className="eyebrow">Professional Mode</p>
            <h2 id="professional-notice-title">专业模式暂未开放</h2>
            <p>该功能仅供技术使用，如有需求，请联系贺Biubiu。</p>
            <div className="modal-actions locked-modal-actions">
              <button className="primary-button" type="button" onClick={() => setIsProfessionalNoticeOpen(false)}>
                我知道了
              </button>
            </div>
          </section>
        </div>
      )}

      {isSupportAuthorOpen && <SupportAuthorModal onClose={() => setIsSupportAuthorOpen(false)} />}

      {isApkInfoLoading && (
        <div className="loading-backdrop" role="status" aria-live="polite">
          <section className="parsing-modal">
            <div className="loading-spinner" aria-hidden="true" />
            <div>
              <p className="eyebrow">Parsing APK</p>
              <h2>正在解析 App 信息</h2>
              <p>正在读取应用名称、版本号和渠道信息，请稍候</p>
            </div>
          </section>
        </div>
      )}

      {successResult && (
        <div className="modal-backdrop" role="presentation">
          <section className="success-modal" role="dialog" aria-modal="true" aria-labelledby="success-title">
            <p className="eyebrow">Build success</p>
            <h2 id="success-title">渠道包生成成功</h2>
            <p>本次成功生成 {successResult.successCount} 个 APK。</p>
            <p>构建时间：{formatDuration(successResult.durationMs ?? elapsedMs)}</p>
            <div className="modal-actions">
              <button className="secondary-button" type="button" onClick={() => void getBiubiuApi().openPath(successOutputDirectory)}>
                打开输出目录
              </button>
              <button className="primary-button" type="button" onClick={() => setSuccessResult(null)}>
                我知道了
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

/**
 * 将毫秒耗时格式化成更适合界面展示的文案。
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

/**
 * 将文本框内容解析成去重后的渠道列表，一行代表一个渠道。
 */
function parseChannels(value: string) {
  return Array.from(
    new Set(
      value
        .split(/\r?\n/)
        .map((channel) => channel.trim())
        .filter(Boolean),
    ),
  );
}

/**
 * 普通模式下自动把渠道包输出到源 APK 同级目录，减少用户配置成本。
 */
function createDefaultOutputDirectory(apkPath: string) {
  if (!apkPath) {
    return '';
  }

  const separatorIndex = apkPath.lastIndexOf('/');
  const parentDirectory = separatorIndex === -1 ? '' : apkPath.slice(0, separatorIndex);

  return `${parentDirectory}/biubiu-channel-output`;
}

/**
 * 读取用户本地偏好；没有保存过时默认开启自动 App 信息解析。
 */
function readAutoApkInfoParseSetting() {
  return window.localStorage.getItem(AUTO_APK_INFO_PARSE_STORAGE_KEY) !== 'false';
}
