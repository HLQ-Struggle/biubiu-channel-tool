import { useCallback, useEffect, useRef, useState } from 'react';
import { getBiubiuApi } from '../services/biubiuApi';

interface ApkDropzoneProps {
  apkPaths: string[];
  isAutoApkInfoParseEnabled: boolean;
  stepLabel?: string;
  onAutoApkInfoParseChange: (isEnabled: boolean) => void;
  onSelectApk: (path: string) => void;
  onRemoveApk: (path: string) => void;
}

/**
 * APK 拖拽区域，负责把 Electron 文件对象转换成真实本地路径。
 */
export function ApkDropzone({
  apkPaths,
  isAutoApkInfoParseEnabled,
  stepLabel = '步骤 1',
  onAutoApkInfoParseChange,
  onSelectApk,
  onRemoveApk,
}: ApkDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  /**
   * 过滤拖入文件，只使用第一个 .apk；再次拖入会替换当前 APK。
   */
  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files) {
        return;
      }

      const paths = Array.from(files)
        .map((file) => getBiubiuApi().getPathForFile(file))
        .filter((path): path is string => Boolean(path))
        .filter((path) => path.toLowerCase().endsWith('.apk'));

      if (paths[0]) {
        onSelectApk(paths[0]);
      }
    },
    [onSelectApk],
  );

  return (
    <section className="panel apk-panel">
      <div className="panel-header">
        <div>
          <p className="step-label">{stepLabel}</p>
          <h2>拖拽 APK</h2>
        </div>
        <div className="apk-header-actions">
          <label className="parse-toggle">
            <input
              checked={isAutoApkInfoParseEnabled}
              type="checkbox"
              onChange={(event) => onAutoApkInfoParseChange(event.target.checked)}
            />
            <span className="parse-toggle-track" aria-hidden="true">
              <span className="parse-toggle-thumb" />
            </span>
            <span>默认 App 解析</span>
          </label>
          <span className="parse-help" aria-label="查看默认 App 解析说明">
            <span className="parse-help-button" aria-hidden="true">
              ?
            </span>
            <span className="parse-tooltip" role="tooltip">
              开启后，拖入 APK 时会自动读取应用名称、版本号和默认渠道，帮助你确认当前包是否选对，降低改渠出错风险。
            </span>
          </span>
          <span className="pill">{apkPaths.length ? '已选择' : '未选择'}</span>
        </div>
      </div>

      <div
        className={`dropzone ${apkPaths.length ? 'has-file' : ''} ${isDragging ? 'is-dragging' : ''}`}
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          handleFiles(event.dataTransfer.files);
        }}
      >
        <strong>{apkPaths.length ? '拖入新 APK 可替换当前文件' : '把一个 APK 拖到这里'}</strong>
        <span>仅接收单个 .apk 文件</span>
      </div>

      {apkPaths.length > 0 && (
        <div className="file-list">
          {apkPaths.map((apkPath) => (
            <div className="file-row" key={apkPath}>
              <FilePathText path={apkPath} />
              <button type="button" onClick={() => onRemoveApk(apkPath)}>
                移除
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function FilePathText({ path }: { path: string }) {
  const pathRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useEffect(() => {
    const pathElement = pathRef.current;
    if (!pathElement) {
      return undefined;
    }

    const updateOverflow = () => {
      setIsOverflowing(pathElement.scrollWidth > pathElement.clientWidth + 1);
    };

    updateOverflow();
    const resizeObserver = new ResizeObserver(updateOverflow);
    resizeObserver.observe(pathElement);
    window.addEventListener('resize', updateOverflow);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateOverflow);
    };
  }, [path]);

  return (
    <span ref={pathRef} className={`path-scroll ${isOverflowing ? 'is-overflowing' : ''}`} title={path}>
      {path}
    </span>
  );
}
