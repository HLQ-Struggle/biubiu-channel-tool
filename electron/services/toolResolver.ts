import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APKTOOL_JAR_RESOURCE = 'tools/apktool/apktool.jar';
const APKSIGNER_JAR_RESOURCE = 'tools/android/apksigner.jar';
const DEBUG_KEYSTORE_RESOURCE = 'tools/android/debug.keystore';

/**
 * 统一解析打包进 App 的工具资源，生产环境优先走 process.resourcesPath，开发环境走项目根目录。
 */
export async function resolveBundledResource(relativePath: string) {
  return firstExistingPath(resourceCandidates(relativePath));
}

export async function resolveBundledApktoolJar() {
  return resolveBundledResource(APKTOOL_JAR_RESOURCE);
}

export async function resolveBundledApksignerJar() {
  return resolveBundledResource(APKSIGNER_JAR_RESOURCE);
}

export async function resolveBundledDebugKeystore() {
  return resolveBundledResource(DEBUG_KEYSTORE_RESOURCE);
}

export async function resolveJavaExecutable() {
  const executableName = process.platform === 'win32' ? 'java.exe' : 'java';
  const bundledJava = await firstExecutablePath(runtimeExecutableCandidates(executableName), { repairPermissions: true });

  if (bundledJava) {
    return bundledJava;
  }

  return resolveExecutableFromCandidates(executableName, [
    ...javaHomeExecutableCandidates(executableName),
    ...platformJavaCandidates(executableName),
  ]);
}

export async function resolveKeytoolExecutable() {
  const executableName = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
  const bundledKeytool = await firstExecutablePath(runtimeExecutableCandidates(executableName), { repairPermissions: true });

  if (bundledKeytool) {
    return bundledKeytool;
  }

  return resolveExecutableFromCandidates(executableName, [
    ...javaHomeExecutableCandidates(executableName),
    ...platformKeytoolCandidates(executableName),
  ]);
}

export async function resolveApktoolExecutable() {
  return resolveExecutableFromCandidates(process.platform === 'win32' ? 'apktool.bat' : 'apktool', platformApktoolCandidates());
}

export async function resolveApksignerExecutable() {
  const executableName = process.platform === 'win32' ? 'apksigner.bat' : 'apksigner';
  return resolveExecutableFromCandidates(executableName, [
    ...(await androidSdkApksignerCandidates()),
    ...platformApksignerCandidates(),
  ]);
}

export function isExecutableNotFoundError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    ['ENOENT', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')
  );
}

function resourceCandidates(relativePath: string) {
  return [process.resourcesPath ? path.join(process.resourcesPath, relativePath) : '', path.join(process.cwd(), relativePath)].filter(Boolean);
}

function runtimeExecutableCandidates(executableName: string) {
  const runtimeDirectory = platformRuntimeDirectory();

  if (!runtimeDirectory) {
    return [];
  }

  return [
    ...resourceCandidates(path.join('tools/runtime', runtimeDirectory, 'bin', executableName)),
    ...resourceCandidates(path.join('tools/runtime', runtimeDirectory, 'Contents/Home/bin', executableName)),
  ];
}

function platformRuntimeDirectory() {
  if (process.platform === 'win32' && process.arch === 'x64') {
    return 'win-x64';
  }

  if (process.platform === 'darwin' && process.arch === 'arm64') {
    return 'mac-arm64';
  }

  return null;
}

function javaHomeExecutableCandidates(executableName: string) {
  const javaHome = process.env.JAVA_HOME;

  if (!javaHome) {
    return [];
  }

  return [path.join(javaHome, 'bin', executableName)];
}

function platformJavaCandidates(executableName: string) {
  if (process.platform === 'win32') {
    return commonWindowsJavaRoots().map((root) => path.join(root, 'bin', executableName));
  }

  return ['/usr/bin/java', '/usr/local/bin/java', '/opt/homebrew/bin/java'];
}

function platformKeytoolCandidates(executableName: string) {
  if (process.platform === 'win32') {
    return commonWindowsJavaRoots().map((root) => path.join(root, 'bin', executableName));
  }

  return ['/usr/bin/keytool', '/usr/local/bin/keytool', '/opt/homebrew/bin/keytool'];
}

function commonWindowsJavaRoots() {
  const programFiles = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((root): root is string => Boolean(root));
  return programFiles.flatMap((root) => [
    path.join(root, 'Eclipse Adoptium'),
    path.join(root, 'Java'),
    path.join(root, 'Microsoft'),
  ]);
}

function platformApktoolCandidates() {
  if (process.platform === 'win32') {
    return ['apktool.bat', 'apktool.exe'];
  }

  return ['/usr/local/bin/apktool', '/opt/homebrew/bin/apktool'];
}

function platformApksignerCandidates() {
  if (process.platform === 'win32') {
    return ['apksigner.bat', 'apksigner.exe'];
  }

  return ['/usr/local/bin/apksigner', '/opt/homebrew/bin/apksigner'];
}

async function androidSdkApksignerCandidates() {
  const buildToolsDirectories = androidSdkRoots().map((sdkRoot) => path.join(sdkRoot, 'build-tools'));
  const executableNames = process.platform === 'win32' ? ['apksigner.bat', 'apksigner.exe'] : ['apksigner'];
  const candidates: string[] = [];

  for (const buildToolsDirectory of buildToolsDirectories) {
    try {
      const versions = (await fs.readdir(buildToolsDirectory)).sort((left, right) =>
        right.localeCompare(left, undefined, { numeric: true }),
      );

      for (const version of versions) {
        for (const executableName of executableNames) {
          candidates.push(path.join(buildToolsDirectory, version, executableName));
        }
      }
    } catch {
      continue;
    }
  }

  return candidates;
}

function androidSdkRoots() {
  return [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '',
    process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Android/sdk') : '',
  ].filter((sdkRoot): sdkRoot is string => Boolean(sdkRoot));
}

async function resolveExecutableFromCandidates(command: string, candidates: string[]) {
  const executable = await firstExecutablePath(candidates.filter((candidate) => path.isAbsolute(candidate)));

  if (executable) {
    return executable;
  }

  return command;
}

async function firstExecutablePath(candidates: string[], options: { repairPermissions?: boolean } = {}) {
  for (const candidate of candidates) {
    if (!(await exists(candidate))) {
      continue;
    }

    if (await canExecute(candidate)) {
      return candidate;
    }

    if (options.repairPermissions && (await repairExecutablePermissions(candidate)) && (await canExecute(candidate))) {
      return candidate;
    }
  }

  return null;
}

async function firstExistingPath(candidates: string[]) {
  for (const candidate of candidates) {
    if (await exists(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function exists(candidate: string) {
  try {
    await fs.access(candidate);
    return true;
  } catch {
    return false;
  }
}

async function canExecute(candidate: string) {
  try {
    await fs.access(candidate, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function repairExecutablePermissions(candidate: string) {
  if (process.platform === 'win32') {
    return false;
  }

  try {
    await fs.chmod(candidate, 0o755);
    return true;
  } catch {
    return false;
  }
}
