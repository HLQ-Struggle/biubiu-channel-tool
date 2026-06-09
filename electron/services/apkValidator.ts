import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * 校验输入路径是否是一个可读取的非空 APK 文件。
 */
export async function validateApkFile(apkPath: string) {
  if (path.extname(apkPath).toLowerCase() !== '.apk') {
    throw new Error('仅支持 .apk 文件');
  }

  const stat = await fs.stat(apkPath);
  if (!stat.isFile()) {
    throw new Error('APK 路径不是文件');
  }

  if (stat.size <= 0) {
    throw new Error('APK 文件为空');
  }
}
