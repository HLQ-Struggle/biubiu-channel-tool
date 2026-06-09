import type { ApkInfo } from '../types/channel';

interface ApkInfoBannerProps {
  apkInfo: ApkInfo | null;
  error: string | null;
  isLoading: boolean;
}

/**
 * APK 拖入后的应用信息展示条。
 */
export function ApkInfoBanner({ apkInfo, error, isLoading }: ApkInfoBannerProps) {
  if (!apkInfo && !isLoading && !error) {
    return null;
  }

  return (
    <section className="panel apk-info-banner">
      <div className="apk-info-icon">
        {apkInfo?.iconDataUrl ? <img alt={`${apkInfo.appName} logo`} src={apkInfo.iconDataUrl} /> : <span>{isLoading ? '...' : 'APK'}</span>}
      </div>

      <div className="apk-info-content">
        <p className="eyebrow">App 信息</p>
        <h2>{isLoading ? '正在读取 APK 信息...' : apkInfo?.appName ?? 'APK 信息读取失败'}</h2>
        {error ? <p className="helper-text">{error}</p> : <p className="helper-text">{apkInfo?.packageName ?? '解析 Manifest 和资源信息中'}</p>}
      </div>

      <div className="apk-info-grid">
        <InfoItem label="版本号" value={apkInfo?.versionName ?? '-'} />
        <InfoItem label="Version Code" value={apkInfo?.versionCode ?? '-'} />
        <InfoItem label="默认渠道" value={apkInfo?.defaultChannel ?? '-'} />
      </div>
    </section>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="apk-info-item">
      <span>{label}</span>
      <strong title={value}>{value}</strong>
    </div>
  );
}
