import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  isExecutableNotFoundError,
  resolveApktoolExecutable,
  resolveBundledApktoolJar,
  resolveJavaExecutable,
} from './toolResolver.js';
import { readVasDollyChannel } from './vasdollyChannelWriter.js';
import { readWalleChannel } from './walleChannelWriter.js';

const execFileAsync = promisify(execFile);
const CHANNEL_META_DATA_NAMES = [
  'UMENG_CHANNEL',
  'CHANNEL',
  'APP_CHANNEL',
  'channel',
  'com.umeng.Channel',
  'BUGLY_APP_CHANNEL',
];
const IMAGE_EXTENSIONS = ['.png', '.webp', '.jpg', '.jpeg'];

export interface ApkInfo {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: string;
  defaultChannel: string;
  iconDataUrl: string | null;
}

/**
 * 解包 APK 并读取用于页面展示的基础 App 信息。
 */
export async function readApkInfo(apkPath: string): Promise<ApkInfo> {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'biubiu-apk-info-'));
  const signingBlockChannelPromise = readSigningBlockChannel(apkPath);

  try {
    const decodedDirectory = path.join(workspace, 'decoded');
    const manifestPath = path.join(decodedDirectory, 'AndroidManifest.xml');

    await runApktool(['d', '-f', '-s', apkPath, '-o', decodedDirectory]);
    const manifest = await fs.readFile(manifestPath, 'utf8');
    const manifestTag = manifest.match(/<manifest\b[^>]*>/)?.[0] ?? '';
    const applicationTag = manifest.match(/<application\b[^>]*>/)?.[0] ?? '';
    const strings = await readStringResources(decodedDirectory);
    const apktoolMetadata = await readApktoolMetadata(decodedDirectory);
    const signingBlockChannel = await signingBlockChannelPromise;
    const manifestChannel = readDefaultChannel(manifest, strings);
    const labelReference = readXmlAttribute(applicationTag, 'android:label') ?? readXmlAttribute(applicationTag, 'label');
    const iconReference = readXmlAttribute(applicationTag, 'android:icon') ?? readXmlAttribute(applicationTag, 'icon');
    const versionNameReference = readXmlAttribute(manifestTag, 'android:versionName') ?? readXmlAttribute(manifestTag, 'versionName');

    return {
      appName: resolveResourceValue(labelReference, strings) || labelReference || path.basename(apkPath, '.apk'),
      packageName: readXmlAttribute(manifestTag, 'package') || apktoolMetadata.packageName || '未知',
      versionName: resolveResourceValue(versionNameReference, strings) || versionNameReference || apktoolMetadata.versionName || '未知',
      versionCode: readXmlAttribute(manifestTag, 'android:versionCode') || readXmlAttribute(manifestTag, 'versionCode') || apktoolMetadata.versionCode || '未知',
      defaultChannel: signingBlockChannel || manifestChannel || '未识别',
      iconDataUrl: await readIconDataUrl(decodedDirectory, iconReference),
    };
  } finally {
    await fs.rm(workspace, { recursive: true, force: true });
  }
}

interface ApktoolMetadata {
  packageName: string;
  versionName: string;
  versionCode: string;
}

/**
 * apktool 会把部分基础包信息写入 apktool.yml，作为 Manifest 属性缺失时的兜底来源。
 */
async function readApktoolMetadata(decodedDirectory: string): Promise<ApktoolMetadata> {
  try {
    const content = await fs.readFile(path.join(decodedDirectory, 'apktool.yml'), 'utf8');

    return {
      packageName: readYamlValue(content, 'renameManifestPackage') || readYamlValue(content, 'package'),
      versionName: readYamlValue(content, 'versionName'),
      versionCode: readYamlValue(content, 'versionCode'),
    };
  } catch {
    return {
      packageName: '',
      versionName: '',
      versionCode: '',
    };
  }
}

function readYamlValue(content: string, key: string) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = content.match(new RegExp(`^\\s*${escapedKey}:\\s*['"]?([^'"\\n]+)['"]?\\s*$`, 'm'));
  return match?.[1]?.trim() ?? '';
}

/**
 * 读取默认 values 目录中的字符串资源，用于解析 @string/app_name。
 */
async function readStringResources(decodedDirectory: string) {
  const strings = new Map<string, string>();
  const valuesDirectory = path.join(decodedDirectory, 'res', 'values');

  try {
    const files = await fs.readdir(valuesDirectory);
    for (const file of files.filter((name) => name.endsWith('.xml'))) {
      const content = await fs.readFile(path.join(valuesDirectory, file), 'utf8');
      const stringPattern = /<string\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g;
      for (const match of content.matchAll(stringPattern)) {
        strings.set(match[1], decodeXmlText(match[2]));
      }
    }
  } catch {
    return strings;
  }

  return strings;
}

/**
 * 从 Manifest meta-data 中读取常见渠道字段。
 */
function readDefaultChannel(manifest: string, strings: Map<string, string>) {
  const metaDataTags = Array.from(manifest.matchAll(/<meta-data\b[^>]*>/g), (match) => match[0]);
  const exactChannelTag = metaDataTags.find((tag) => {
    const name = readXmlAttribute(tag, 'android:name') ?? readXmlAttribute(tag, 'name');
    return Boolean(name && CHANNEL_META_DATA_NAMES.includes(name));
  });
  const fuzzyChannelTag =
    exactChannelTag ??
    metaDataTags.find((tag) => {
      const name = readXmlAttribute(tag, 'android:name') ?? readXmlAttribute(tag, 'name');
      return Boolean(name && isChannelMetaDataName(name));
    });

  if (!fuzzyChannelTag) {
    return null;
  }

  const value = readXmlAttribute(fuzzyChannelTag, 'android:value') ?? readXmlAttribute(fuzzyChannelTag, 'value');
  return resolveResourceValue(value, strings) || value || null;
}

async function readSigningBlockChannel(apkPath: string) {
  const walleChannel = await readOptionalChannel(() => readWalleChannel(apkPath));
  if (walleChannel) {
    return walleChannel;
  }

  return readOptionalChannel(() => readVasDollyChannel(apkPath));
}

async function readOptionalChannel(reader: () => Promise<string | null>) {
  try {
    return await reader();
  } catch {
    return null;
  }
}

/**
 * 将 @string/name 这类引用解析为真实字符串。
 */
function resolveResourceValue(value: string | null, strings: Map<string, string>) {
  if (!value) {
    return '';
  }

  const stringName = value.match(/^@string\/(.+)$/)?.[1];
  if (stringName) {
    return strings.get(stringName) ?? '';
  }

  return value.startsWith('@') ? '' : value;
}

/**
 * 解析应用图标引用，返回可直接用于 img src 的 data URL。
 */
async function readIconDataUrl(decodedDirectory: string, iconReference: string | null) {
  const resource = iconReference?.match(/^@([^/]+)\/(.+)$/);
  if (!resource) {
    return null;
  }

  const [, type, name] = resource;
  const resDirectory = path.join(decodedDirectory, 'res');
  const iconPath = await findBestImageResource(resDirectory, type, name);
  if (!iconPath) {
    return null;
  }

  const buffer = await fs.readFile(iconPath);
  const mimeType = mimeTypeForPath(iconPath);
  return `data:${mimeType};base64,${buffer.toString('base64')}`;
}

async function findBestImageResource(resDirectory: string, type: string, name: string) {
  try {
    const directories = (await fs.readdir(resDirectory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && entry.name.startsWith(`${type}-`))
      .map((entry) => entry.name)
      .sort(compareResourceDirectory);

    for (const directory of directories) {
      for (const extension of IMAGE_EXTENSIONS) {
        const candidate = path.join(resDirectory, directory, `${name}${extension}`);
        try {
          await fs.access(candidate);
          return candidate;
        } catch {
          continue;
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

function compareResourceDirectory(left: string, right: string) {
  return densityScore(right) - densityScore(left);
}

function densityScore(directory: string) {
  if (directory.includes('xxxhdpi')) return 6;
  if (directory.includes('xxhdpi')) return 5;
  if (directory.includes('xhdpi')) return 4;
  if (directory.includes('hdpi')) return 3;
  if (directory.includes('mdpi')) return 2;
  return 1;
}

function mimeTypeForPath(filePath: string) {
  if (filePath.endsWith('.webp')) return 'image/webp';
  if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/png';
}

function isChannelMetaDataName(name: string) {
  return CHANNEL_META_DATA_NAMES.includes(name) || name.toLowerCase().includes('channel');
}

function readXmlAttribute(tag: string, attributeName: string) {
  const escapedName = attributeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tag.match(new RegExp(`\\s${escapedName}="([^"]*)"`, 'i'));
  return match?.[1] ?? null;
}

function decodeXmlText(value: string) {
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function runApktool(args: string[]) {
  const bundledJar = await resolveBundledApktoolJar();

  if (bundledJar) {
    const javaPath = await resolveJavaExecutable();
    try {
      await execFileAsync(javaPath, ['-Xmx1024M', '-Dfile.encoding=utf-8', '-jar', bundledJar, ...args], { maxBuffer: 1024 * 1024 * 16 });
    } catch (error) {
      throw normalizeToolError(error, '未找到 Java 运行环境，无法读取 APK 信息。请确认安装包内置运行时完整，或配置 JAVA_HOME 后重试。');
    }
    return;
  }

  const apktoolCommand = await resolveApktoolExecutable();
  try {
    await execFileAsync(apktoolCommand, args, { maxBuffer: 1024 * 1024 * 16 });
  } catch (error) {
    throw normalizeToolError(error, '未找到 apktool，无法读取 APK 信息。请确认安装包内置资源完整。');
  }
}

function normalizeToolError(error: unknown, notFoundMessage: string) {
  if (isExecutableNotFoundError(error)) {
    return new Error(notFoundMessage);
  }

  return error;
}
