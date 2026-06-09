export const DEFAULT_OUTPUT_APK_NAME_PREFIX = 'biu_';

/**
 * 清理文件名片段中的非法字符，避免渠道或前缀导致输出路径不可用。
 */
export function sanitizeOutputApkNamePart(value: string) {
  return value.trim().replace(/[\\/:*?"<>|\s]+/g, '_');
}

/**
 * 用户未填写前缀时，默认使用 biu_。
 */
export function normalizeOutputApkNamePrefix(value: string) {
  return value.trim() || DEFAULT_OUTPUT_APK_NAME_PREFIX;
}

/**
 * 输出 APK 命名规则：前缀 + 渠道名 + .apk，例如 biu_hebiubiu.apk。
 */
export function createOutputApkName(channel: string, outputApkNamePrefix: string) {
  const safePrefix = sanitizeOutputApkNamePart(normalizeOutputApkNamePrefix(outputApkNamePrefix));
  const safeChannel = sanitizeOutputApkNamePart(channel);

  return `${safePrefix}${safeChannel}.apk`;
}
