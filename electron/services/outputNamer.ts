import path from 'node:path';

const DEFAULT_OUTPUT_APK_NAME_PREFIX = 'biu_';

/**
 * 清理输出文件名片段中的路径非法字符，避免输出文件名在 macOS 上不可用。
 */
export function sanitizeOutputApkNamePart(value: string) {
  return value.trim().replace(/[\\/:*?"<>|\s]+/g, '_');
}

/**
 * 用户未填写前缀时，默认使用 biu_。
 */
export function normalizeOutputApkNamePrefix(value?: string) {
  return value?.trim() || DEFAULT_OUTPUT_APK_NAME_PREFIX;
}

/**
 * 根据用户前缀和渠道名生成最终渠道包路径。
 */
export function createOutputApkPath(outputDirectory: string, channel: string, outputApkNamePrefix?: string) {
  const safePrefix = sanitizeOutputApkNamePart(normalizeOutputApkNamePrefix(outputApkNamePrefix));
  const safeChannel = sanitizeOutputApkNamePart(channel);

  return path.join(outputDirectory, `${safePrefix}${safeChannel}.apk`);
}
