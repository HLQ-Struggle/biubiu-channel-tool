import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TOOLS_DIR = path.join(ROOT, 'tools');
const CACHE_DIR = path.join(TOOLS_DIR, '.cache');

const APKTOOL_VERSION = '2.12.1';
const JAVA_VERSION = '17';
const DEBUG_KEYSTORE_PASSWORD = 'biubiu123';
const DEBUG_KEYSTORE_ALIAS = 'biubiu-channel-tool';

const APKTOOL_JAR = path.join(TOOLS_DIR, 'apktool', 'apktool.jar');
const APKSIGNER_JAR = path.join(TOOLS_DIR, 'android', 'apksigner.jar');
const DEBUG_KEYSTORE = path.join(TOOLS_DIR, 'android', 'debug.keystore');

const RUNTIMES = [
  {
    name: 'mac-arm64',
    url: `https://api.adoptium.net/v3/binary/latest/${JAVA_VERSION}/ga/mac/aarch64/jre/hotspot/normal/eclipse`,
    archive: `temurin-${JAVA_VERSION}-jre-mac-arm64.tar.gz`,
    javaCandidates: ['Contents/Home/bin/java', 'bin/java'],
  },
  {
    name: 'win-x64',
    url: `https://api.adoptium.net/v3/binary/latest/${JAVA_VERSION}/ga/windows/x64/jre/hotspot/normal/eclipse`,
    archive: `temurin-${JAVA_VERSION}-jre-win-x64.zip`,
    javaCandidates: ['bin/java.exe'],
  },
];

await main();

async function main() {
  await ensureDirectories();
  await ensureApktool();
  await ensureRuntimes();
  await ensureApksigner();
  await ensureDebugKeystore();

  console.log('工具资源准备完成。');
}

async function ensureDirectories() {
  await fs.mkdir(path.dirname(APKTOOL_JAR), { recursive: true });
  await fs.mkdir(path.dirname(APKSIGNER_JAR), { recursive: true });
  await fs.mkdir(path.join(TOOLS_DIR, 'runtime'), { recursive: true });
  await fs.mkdir(CACHE_DIR, { recursive: true });
}

async function ensureApktool() {
  if (await exists(APKTOOL_JAR)) {
    console.log('已存在 apktool.jar，跳过下载。');
    return;
  }

  const url = `https://github.com/iBotPeaches/Apktool/releases/download/v${APKTOOL_VERSION}/apktool_${APKTOOL_VERSION}.jar`;
  await downloadFile(url, APKTOOL_JAR);
}

async function ensureRuntimes() {
  for (const runtime of RUNTIMES) {
    const runtimeDir = path.join(TOOLS_DIR, 'runtime', runtime.name);
    const hasJava = await firstExistingPath(runtime.javaCandidates.map((candidate) => path.join(runtimeDir, candidate)));

    if (hasJava) {
      await ensureRuntimePermissions(runtimeDir);
      console.log(`已存在 ${runtime.name} JRE，跳过下载。`);
      continue;
    }

    const archivePath = path.join(CACHE_DIR, runtime.archive);
    await downloadFile(runtime.url, archivePath);
    await extractRuntime(archivePath, runtimeDir, runtime.javaCandidates);
    await ensureRuntimePermissions(runtimeDir);
  }
}

async function ensureApksigner() {
  if (await exists(APKSIGNER_JAR)) {
    console.log('已存在 apksigner.jar，跳过准备。');
    return;
  }

  const explicitPath = process.env.APKSIGNER_JAR;
  if (explicitPath && (await exists(explicitPath))) {
    await fs.copyFile(explicitPath, APKSIGNER_JAR);
    console.log(`已从 APKSIGNER_JAR 复制 apksigner.jar：${explicitPath}`);
    return;
  }

  const sdkJar = await findAndroidSdkApksignerJar();
  if (sdkJar) {
    await fs.copyFile(sdkJar, APKSIGNER_JAR);
    console.log(`已从 Android SDK 复制 apksigner.jar：${sdkJar}`);
    return;
  }

  throw new Error(
    [
      '未找到 apksigner.jar。',
      '请先安装 Android SDK Build-Tools，或设置 APKSIGNER_JAR 指向 build-tools/<version>/lib/apksigner.jar 后重试。',
      'macOS 常见位置：~/Library/Android/sdk/build-tools/<version>/lib/apksigner.jar',
      'Windows 常见位置：%LOCALAPPDATA%\\Android\\Sdk\\build-tools\\<version>\\lib\\apksigner.jar',
    ].join('\n'),
  );
}

async function ensureDebugKeystore() {
  if (await exists(DEBUG_KEYSTORE)) {
    console.log('已存在 debug.keystore，跳过生成。');
    return;
  }

  const keytool = await resolveKeytool();
  if (!keytool) {
    throw new Error('未找到 keytool，无法生成 debug.keystore。请安装 JDK，或手动提供 tools/android/debug.keystore。');
  }

  await run(keytool, [
    '-genkeypair',
    '-v',
    '-keystore',
    DEBUG_KEYSTORE,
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
  ]);
}

async function extractRuntime(archivePath, runtimeDir, javaCandidates) {
  const extractDir = `${runtimeDir}-extracting`;
  await fs.rm(extractDir, { recursive: true, force: true });
  await fs.rm(runtimeDir, { recursive: true, force: true });
  await fs.mkdir(extractDir, { recursive: true });

  await run(resolveTarCommand(), ['-xf', archivePath, '-C', extractDir]);

  const entries = await fs.readdir(extractDir);
  if (entries.length === 0) {
    throw new Error(`JRE 解压失败：${archivePath}`);
  }

  const extractedRoot = path.join(extractDir, entries[0]);
  await fs.rename(extractedRoot, runtimeDir);
  await fs.rm(extractDir, { recursive: true, force: true });

  const javaPath = await firstExistingPath(javaCandidates.map((candidate) => path.join(runtimeDir, candidate)));
  if (!javaPath) {
    throw new Error(`JRE 中未找到 java 可执行文件：${runtimeDir}`);
  }

  if (process.platform !== 'win32') {
    await fs.chmod(javaPath, 0o755);
  }
}

async function ensureRuntimePermissions(runtimeDir) {
  if (!(await exists(runtimeDir))) {
    return;
  }

  await chmodRuntimeRecursive(runtimeDir, runtimeDir);
}

async function chmodRuntimeRecursive(targetPath, runtimeDir) {
  const stat = await fs.lstat(targetPath);

  if (stat.isDirectory()) {
    await fs.chmod(targetPath, 0o755);
    const entries = await fs.readdir(targetPath);
    for (const entry of entries) {
      await chmodRuntimeRecursive(path.join(targetPath, entry), runtimeDir);
    }
    return;
  }

  await fs.chmod(targetPath, isRuntimeBinFile(targetPath, runtimeDir) ? 0o755 : 0o644);
}

function isRuntimeBinFile(targetPath, runtimeDir) {
  const relativePath = path.relative(runtimeDir, targetPath);
  return relativePath.startsWith(`bin${path.sep}`) || relativePath.startsWith(`Contents${path.sep}Home${path.sep}bin${path.sep}`);
}

function resolveTarCommand() {
  return process.platform === 'win32' ? 'tar.exe' : 'tar';
}

async function findAndroidSdkApksignerJar() {
  const sdkRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '',
    process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Android/sdk') : '',
  ].filter(Boolean);

  for (const sdkRoot of sdkRoots) {
    const buildToolsDir = path.join(sdkRoot, 'build-tools');
    try {
      const versions = (await fs.readdir(buildToolsDir)).sort((left, right) =>
        right.localeCompare(left, undefined, { numeric: true }),
      );

      for (const version of versions) {
        const candidate = path.join(buildToolsDir, version, 'lib', 'apksigner.jar');
        if (await exists(candidate)) {
          return candidate;
        }
      }
    } catch {
      continue;
    }
  }

  return null;
}

async function resolveKeytool() {
  const executableName = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
  const candidates = [
    process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', executableName) : '',
    '/usr/bin/keytool',
    '/usr/local/bin/keytool',
    '/opt/homebrew/bin/keytool',
  ].filter(Boolean);

  return firstExistingPath(candidates);
}

async function downloadFile(url, targetPath, redirectCount = 0) {
  if (await exists(targetPath)) {
    console.log(`已存在 ${path.relative(ROOT, targetPath)}，跳过下载。`);
    return;
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  console.log(`下载 ${url}`);

  await new Promise((resolve, reject) => {
    const request = https.get(url, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && response.headers.location) {
        response.resume();
        if (redirectCount > 5) {
          reject(new Error(`下载重定向过多：${url}`));
          return;
        }

        downloadFile(response.headers.location, targetPath, redirectCount + 1).then(resolve, reject);
        return;
      }

      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`下载失败：${url}，HTTP ${response.statusCode}`));
        return;
      }

      const file = createWriteStream(targetPath);
      response.pipe(file);
      file.on('finish', () => {
        file.close(resolve);
      });
      file.on('error', reject);
    });

    request.on('error', reject);
  }).catch(async (error) => {
    await fs.rm(targetPath, { force: true });
    throw error;
  });
}

async function run(command, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`命令执行失败：${command} ${args.join(' ')}`));
    });
  });
}

async function firstExistingPath(candidates) {
  for (const candidate of candidates) {
    if (await exists(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}
