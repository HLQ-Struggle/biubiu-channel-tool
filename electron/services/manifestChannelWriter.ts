import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ChannelWriter, WriteChannelOptions } from './channelWriter.js';
import {
  isExecutableNotFoundError,
  resolveApktoolExecutable,
  resolveApksignerExecutable,
  resolveBundledApksignerJar,
  resolveBundledApktoolJar,
  resolveBundledDebugKeystore,
  resolveJavaExecutable,
  resolveKeytoolExecutable,
} from './toolResolver.js';

const execFileAsync = promisify(execFile);
const DEBUG_KEYSTORE_PASSWORD = 'biubiu123';
const DEBUG_KEYSTORE_ALIAS = 'biubiu-channel-tool';
const CHANNEL_META_DATA_NAMES = [
  'UMENG_CHANNEL',
  'CHANNEL',
  'APP_CHANNEL',
  'channel',
  'com.umeng.Channel',
  'BUGLY_APP_CHANNEL',
];

interface ManifestChannelBatchJob {
  channel: string;
  outputApkPath: string;
  onProgress?: (progress: number, stage: string) => void;
}

interface ManifestChannelBatchOptions {
  sourceApkPath: string;
  jobs: ManifestChannelBatchJob[];
}

/**
 * 通过解包、修改 Manifest 渠道字段、重打包并重签名的方式生成渠道包。
 */
export class ManifestChannelWriter implements ChannelWriter {
  async write(options: WriteChannelOptions) {
    await this.writeBatch({
      sourceApkPath: options.sourceApkPath,
      jobs: [
        {
          channel: options.channel,
          outputApkPath: options.outputApkPath,
          onProgress: options.onProgress,
        },
      ],
    });
  }

  /**
   * 同一个源 APK 只解包一次，再循环替换渠道、重打包和签名。
   */
  async writeBatch(options: ManifestChannelBatchOptions) {
    const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'biubiu-channel-'));

    try {
      const decodedDirectory = path.join(workspace, 'decoded');
      const unsignedApkPath = path.join(workspace, 'unsigned.apk');
      const manifestPath = path.join(decodedDirectory, 'AndroidManifest.xml');

      updateBatchProgress(options.jobs, 8, `解包 APK 中，共 ${options.jobs.length} 个渠道`);
      await runApktool(['d', '-f', options.sourceApkPath, '-o', decodedDirectory]);
      const originalManifest = await fs.readFile(manifestPath, 'utf8');

      for (const [index, job] of options.jobs.entries()) {
        const label = `${index + 1}/${options.jobs.length} ${job.channel}`;

        job.onProgress?.(35, `替换 Manifest 渠道：${label}`);
        await fs.writeFile(manifestPath, originalManifest);
        await replaceManifestChannel(manifestPath, job.channel);

        job.onProgress?.(55, `重新打包 APK：${label}`);
        await fs.rm(unsignedApkPath, { force: true });
        await runApktool(['b', decodedDirectory, '-o', unsignedApkPath]);

        job.onProgress?.(82, `重新签名 APK：${label}`);
        await fs.rm(job.outputApkPath, { force: true });
        await fs.rm(`${job.outputApkPath}.idsig`, { force: true });
        await signApk(unsignedApkPath, job.outputApkPath);

        job.onProgress?.(100, `生成完成：${label}`);
      }
    } finally {
      await fs.rm(workspace, { recursive: true, force: true });
    }
  }
}

/**
 * 批量更新所有任务的共享阶段，例如只需要执行一次的 APK 解包。
 */
function updateBatchProgress(jobs: ManifestChannelBatchJob[], progress: number, stage: string) {
  for (const job of jobs) {
    job.onProgress?.(progress, stage);
  }
}

/**
 * 替换 Manifest 中已有的渠道 meta-data；找不到渠道字段时添加 UMENG_CHANNEL。
 */
async function replaceManifestChannel(manifestPath: string, channel: string) {
  const manifest = await fs.readFile(manifestPath, 'utf8');
  const escapedChannel = escapeXmlAttribute(channel);
  const metaDataPattern = /<meta-data\b[^>]*>/g;
  let replaced = false;

  const nextManifest = manifest.replace(metaDataPattern, (metaDataTag) => {
    const name = readXmlAttribute(metaDataTag, 'android:name') ?? readXmlAttribute(metaDataTag, 'name');
    if (!name || !isChannelMetaDataName(name)) {
      return metaDataTag;
    }

    replaced = true;
    return writeXmlAttribute(metaDataTag, 'android:value', escapedChannel);
  });

  if (replaced) {
    await fs.writeFile(manifestPath, nextManifest);
    return;
  }

  const injectedManifest = nextManifest.replace(
    /<application\b([^>]*)>/,
    `<application$1>\n        <meta-data android:name="UMENG_CHANNEL" android:value="${escapedChannel}" />`,
  );

  if (injectedManifest === nextManifest) {
    throw new Error('未找到 AndroidManifest.xml 中的 application 节点，无法写入渠道');
  }

  await fs.writeFile(manifestPath, injectedManifest);
}

/**
 * 判断 meta-data 名称是否属于常见渠道字段。
 */
function isChannelMetaDataName(name: string) {
  return CHANNEL_META_DATA_NAMES.includes(name) || name.toLowerCase().includes('channel');
}

/**
 * 读取 XML 标签中的属性值。
 */
function readXmlAttribute(tag: string, attributeName: string) {
  const escapedName = attributeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tag.match(new RegExp(`\\s${escapedName}="([^"]*)"`, 'i'));
  return match?.[1] ?? null;
}

/**
 * 写入或替换 XML 标签中的属性值。
 */
function writeXmlAttribute(tag: string, attributeName: string, value: string) {
  const escapedName = attributeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const attributePattern = new RegExp(`\\s${escapedName}="[^"]*"`, 'i');

  if (attributePattern.test(tag)) {
    return tag.replace(attributePattern, ` ${attributeName}="${value}"`);
  }

  return tag.replace(/\s*\/?>$/, ` ${attributeName}="${value}"${tag.trimEnd().endsWith('/>') ? ' />' : '>'}`);
}

/**
 * 转义渠道名，避免破坏 AndroidManifest.xml。
 */
function escapeXmlAttribute(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 调用 apktool 解包或重打包 APK。
 */
async function runApktool(args: string[]) {
  const bundledJar = await resolveBundledApktoolJar();
  if (bundledJar) {
    const javaPath = await resolveJavaExecutable();
    try {
      await execFileAsync(
        javaPath,
        [
          '-Xmx1024M',
          '-Dfile.encoding=utf-8',
          '-Djdk.util.zip.disableZip64ExtraFieldValidation=true',
          '-Djdk.nio.zipfs.allowDotZipEntry=true',
          '-jar',
          bundledJar,
          ...args,
        ],
        { maxBuffer: 1024 * 1024 * 16 },
      );
    } catch (error) {
      throw normalizeToolError(error, '未找到 Java 运行环境，无法执行 apktool。请确认安装包内置运行时完整，或配置 JAVA_HOME 后重试。');
    }
    return;
  }

  const apktoolCommand = await resolveApktoolExecutable();
  try {
    await execFileAsync(apktoolCommand, args, { maxBuffer: 1024 * 1024 * 16 });
  } catch (error) {
    throw normalizeToolError(error, '未找到 apktool，无法生成兼容模式渠道包。请确认安装包内置资源完整。');
  }
}

/**
 * 使用 Android SDK apksigner 对重打包后的 APK 签名。
 */
async function signApk(unsignedApkPath: string, outputApkPath: string) {
  const keystorePath = await ensureDebugKeystore();
  const bundledApksignerJar = await resolveBundledApksignerJar();

  if (bundledApksignerJar) {
    const javaPath = await resolveJavaExecutable();
    try {
      await execFileAsync(
        javaPath,
        [
          '-jar',
          bundledApksignerJar,
          'sign',
          '--ks',
          keystorePath,
          '--ks-key-alias',
          DEBUG_KEYSTORE_ALIAS,
          '--ks-pass',
          `pass:${DEBUG_KEYSTORE_PASSWORD}`,
          '--key-pass',
          `pass:${DEBUG_KEYSTORE_PASSWORD}`,
          '--v4-signing-enabled',
          'false',
          '--out',
          outputApkPath,
          unsignedApkPath,
        ],
        { maxBuffer: 1024 * 1024 * 16 },
      );
    } catch (error) {
      throw normalizeToolError(error, '未找到 Java 运行环境，无法签名 APK。请确认安装包内置运行时完整，或配置 JAVA_HOME 后重试。');
    }
    await fs.rm(`${outputApkPath}.idsig`, { force: true });
    return;
  }

  const apksignerPath = await resolveApksignerExecutable();
  try {
    await execFileAsync(
      apksignerPath,
      [
        'sign',
        '--ks',
        keystorePath,
        '--ks-key-alias',
        DEBUG_KEYSTORE_ALIAS,
        '--ks-pass',
        `pass:${DEBUG_KEYSTORE_PASSWORD}`,
        '--key-pass',
        `pass:${DEBUG_KEYSTORE_PASSWORD}`,
        '--v4-signing-enabled',
        'false',
        '--out',
        outputApkPath,
        unsignedApkPath,
      ],
      { maxBuffer: 1024 * 1024 * 16 },
    );
  } catch (error) {
    throw normalizeToolError(error, '未找到 apksigner，无法签名 APK。请确认安装包内置资源完整。');
  }

  await fs.rm(`${outputApkPath}.idsig`, { force: true });
}

/**
 * 创建并复用内部 debug keystore，用于重签名渠道包。
 */
async function ensureDebugKeystore() {
  const bundledKeystore = await resolveBundledDebugKeystore();

  if (bundledKeystore) {
    return bundledKeystore;
  }

  const keystoreDirectory = path.join(os.homedir(), '.biubiu-channel-tool');
  const keystorePath = path.join(keystoreDirectory, 'debug.keystore');

  try {
    await fs.access(keystorePath);
    return keystorePath;
  } catch {
    await fs.mkdir(keystoreDirectory, { recursive: true });
  }

  const keytoolPath = await resolveKeytoolExecutable();
  try {
    await execFileAsync(
      keytoolPath,
      [
        '-genkeypair',
        '-v',
        '-keystore',
        keystorePath,
        '-storepass',
        DEBUG_KEYSTORE_PASSWORD,
        '-keypass',
        DEBUG_KEYSTORE_PASSWORD,
        '-alias',
        DEBUG_KEYSTORE_ALIAS,
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-dname',
        'CN=Biubiu Channel Assistant, OU=Biubiu, O=Biubiu, L=Unknown, ST=Unknown, C=CN',
      ],
      { maxBuffer: 1024 * 1024 * 4 },
    );
  } catch (error) {
    throw normalizeToolError(error, '未找到 keytool，无法创建签名证书。请确认安装包内置 debug.keystore，或使用包含 keytool 的 Java 运行环境。');
  }

  return keystorePath;
}

function normalizeToolError(error: unknown, notFoundMessage: string) {
  if (isExecutableNotFoundError(error)) {
    return new Error(notFoundMessage);
  }

  return error;
}
