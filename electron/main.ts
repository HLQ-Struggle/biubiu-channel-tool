import { app, BrowserWindow, Menu, dialog, ipcMain, shell } from 'electron';
import type { MenuItemConstructorOptions, OpenDialogOptions } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerChannelTaskHandlers } from './ipc/channelTasks.js';
import { readApkInfo } from './services/apkInfoReader.js';

const mainEntryPath = fileURLToPath(import.meta.url);
const __dirname = path.dirname(mainEntryPath);
const isDev = process.env.VITE_DEV_SERVER_URL !== undefined || !app.isPackaged;
const PRODUCT_NAME = 'Biubiu 改渠助手';
const AUTHOR_NAME = 'HeBiubiu';
const ABOUT_ICON_RESOURCE_NAME = 'app-icon.png';

// 当前工具不保存登录态或密码，使用 mock keychain 避免未签名 beta 包反复触发 macOS 钥匙串授权弹窗。
app.commandLine.appendSwitch('use-mock-keychain');
app.setName(PRODUCT_NAME);

let mainWindow: BrowserWindow | null = null;
let aboutWindow: BrowserWindow | null = null;

/**
 * 创建主窗口，并在开发环境加载 Vite 服务，在生产环境加载打包后的静态页面。
 */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 1080,
    minHeight: 800,
    title: PRODUCT_NAME,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    void mainWindow.loadURL('http://127.0.0.1:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function installApplicationMenu() {
  const commonMenus: MenuItemConstructorOptions[] = [
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '显示',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'forceReload', label: '强制重新加载' },
        { role: 'toggleDevTools', label: '切换开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '进入全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'close', label: '关闭窗口' },
      ],
    },
  ];

  const template: MenuItemConstructorOptions[] =
    process.platform === 'darwin'
      ? [
          {
            label: PRODUCT_NAME,
            submenu: [
              { label: `关于 ${PRODUCT_NAME}`, click: openAboutWindow },
              { type: 'separator' },
              { role: 'services', label: '服务' },
              { type: 'separator' },
              { role: 'hide', label: `隐藏 ${PRODUCT_NAME}` },
              { role: 'hideOthers', label: '隐藏其他' },
              { role: 'unhide', label: '全部显示' },
              { type: 'separator' },
              { role: 'quit', label: `退出 ${PRODUCT_NAME}` },
            ],
          },
          ...commonMenus,
        ]
      : [
          ...commonMenus,
          {
            label: '帮助',
            submenu: [{ label: `关于 ${PRODUCT_NAME}`, click: openAboutWindow }],
          },
        ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openAboutWindow() {
  void showAboutWindow().catch((error: unknown) => {
    console.error('Failed to open about window:', error);
    dialog.showErrorBox('无法打开关于窗口', error instanceof Error ? error.message : String(error));
  });
}

async function showAboutWindow() {
  if (aboutWindow && !aboutWindow.isDestroyed()) {
    aboutWindow.focus();
    return;
  }

  const aboutInfo = await getAboutInfo();
  aboutWindow = new BrowserWindow({
    width: 460,
    height: 640,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    title: `关于 ${PRODUCT_NAME}`,
    backgroundColor: '#0f172a',
    parent: mainWindow ?? undefined,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  aboutWindow.once('ready-to-show', () => {
    aboutWindow?.show();
  });

  aboutWindow.on('closed', () => {
    aboutWindow = null;
  });

  await aboutWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildAboutHtml(aboutInfo))}`);
}

async function getAboutInfo() {
  const cpuModel = os.cpus()[0]?.model?.trim() || '未知处理器';
  const totalMemory = formatBytes(os.totalmem());
  const freeMemory = formatBytes(os.freemem());
  const buildTime = await getBuildTime();
  const logoDataUrl = await getLogoDataUrl();

  return {
    productName: PRODUCT_NAME,
    author: AUTHOR_NAME,
    version: app.getVersion(),
    logoDataUrl,
    buildTime,
    platform: formatPlatformInfo(),
    arch: `${os.arch()} (${process.platform})`,
    cpu: `${cpuModel} x ${os.cpus().length}`,
    memory: `${freeMemory} 可用 / ${totalMemory} 总计`,
    runtime: `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}`,
  };
}

async function getBuildTime() {
  try {
    const stat = await fs.stat(mainEntryPath);
    return formatDateTime(stat.mtime);
  } catch {
    return '未知';
  }
}

async function getLogoDataUrl() {
  try {
    const icon = await fs.readFile(resolveAboutIconPath());
    return `data:image/png;base64,${icon.toString('base64')}`;
  } catch (error) {
    console.error('Failed to load about icon:', error);
    return '';
  }
}

function resolveAboutIconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, ABOUT_ICON_RESOURCE_NAME);
  }

  return path.join(app.getAppPath(), 'build', 'icon.png');
}

function buildAboutHtml(info: Awaited<ReturnType<typeof getAboutInfo>>) {
  const items = [
    ['作者', info.author],
    ['版本', `v${info.version} - 公测版`],
    ['构建时间', info.buildTime],
    ['系统', info.platform],
    ['架构', info.arch],
    ['处理器', info.cpu],
    ['内存', info.memory],
    ['运行时', info.runtime],
  ];

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>关于 ${escapeHtml(info.productName)}</title>
  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif;
      color: #e5eefc;
      background:
        radial-gradient(circle at 22% 4%, rgba(56, 189, 248, 0.42), transparent 34%),
        radial-gradient(circle at 82% 12%, rgba(129, 140, 248, 0.34), transparent 30%),
        linear-gradient(145deg, #07111f 0%, #0f172a 46%, #111827 100%);
      overflow: hidden;
    }

    .shell {
      position: relative;
      display: grid;
      min-height: 100vh;
      padding: 30px;
      place-items: center;
    }

    .card {
      width: 100%;
      padding: 28px;
      border: 1px solid rgba(148, 163, 184, 0.24);
      border-radius: 28px;
      background: rgba(15, 23, 42, 0.76);
      box-shadow: 0 24px 70px rgba(2, 6, 23, 0.5);
      backdrop-filter: blur(22px);
    }

    .brand {
      display: flex;
      gap: 16px;
      align-items: center;
      margin-bottom: 24px;
    }

    .logo {
      display: grid;
      width: 62px;
      height: 62px;
      border-radius: 20px;
      place-items: center;
      overflow: hidden;
      background: rgba(15, 23, 42, 0.35);
      box-shadow: 0 18px 36px rgba(59, 130, 246, 0.35);
    }

    .logo img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    h1 {
      margin: 0 0 6px;
      font-size: 25px;
      line-height: 1.15;
      letter-spacing: -0.04em;
    }

    .subtitle {
      margin: 0;
      color: #93c5fd;
      font-size: 13px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
    }

    .meta {
      display: grid;
      gap: 10px;
    }

    .row {
      display: grid;
      grid-template-columns: 76px minmax(0, 1fr);
      gap: 14px;
      align-items: start;
      padding: 12px 0;
      border-top: 1px solid rgba(148, 163, 184, 0.16);
    }

    .label {
      color: #94a3b8;
      font-size: 13px;
    }

    .value {
      color: #f8fafc;
      font-size: 13px;
      line-height: 1.5;
      word-break: break-word;
    }

    .footer {
      margin-top: 22px;
      padding: 13px 16px;
      border-radius: 18px;
      color: #bfdbfe;
      font-size: 12px;
      line-height: 1.5;
      background: rgba(14, 165, 233, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.18);
    }
  </style>
</head>
<body>
  <main class="shell">
    <section class="card" aria-label="关于 ${escapeHtml(info.productName)}">
      <header class="brand">
        <div class="logo" aria-hidden="true">
          <img src="${escapeHtml(info.logoDataUrl)}" alt="" />
        </div>
        <div>
          <h1>${escapeHtml(info.productName)}</h1>
          <p class="subtitle">Channel Packaging Tool</p>
        </div>
      </header>
      <div class="meta">
        ${items
          .map(
            ([label, value]) => `<div class="row">
          <div class="label">${escapeHtml(label)}</div>
          <div class="value">${escapeHtml(value)}</div>
        </div>`,
          )
          .join('')}
      </div>
      <div class="footer">专为 APK 渠道包批量生成设计，当前环境信息由本机实时读取。</div>
    </section>
  </main>
</body>
</html>`;
}

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function formatBytes(bytes: number) {
  const gib = bytes / 1024 / 1024 / 1024;
  return `${gib.toFixed(1)} GB`;
}

function formatPlatformInfo() {
  const release = os.release();

  if (process.platform === 'darwin') {
    return `macOS ${release}`;
  }

  if (process.platform === 'win32') {
    return `Windows ${release}`;
  }

  if (process.platform === 'linux') {
    return `Linux ${release}`;
  }

  return `${os.type()} ${release}`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

app.whenReady().then(() => {
  installApplicationMenu();
  registerChannelTaskHandlers();

  /**
   * 打开系统目录选择器，返回用户选择的渠道包输出目录。
   */
  ipcMain.handle('dialog:select-output-directory', async (_event, preferredPath?: string) => {
    const defaultPath = await resolveDirectoryDefaultPath(preferredPath);
    const options: OpenDialogOptions = {
      title: '选择渠道包输出目录',
      properties: ['openDirectory', 'createDirectory'],
      ...(defaultPath ? { defaultPath } : {}),
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);

    return result.canceled ? null : result.filePaths[0];
  });

  /**
   * 使用系统默认方式打开指定路径，常用于生成完成后打开输出目录。
   */
  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
    return shell.openPath(targetPath);
  });

  /**
   * 读取 APK 基础信息，用于拖入文件后的顶部信息展示。
   */
  ipcMain.handle('apk:read-info', async (_event, apkPath: string) => {
    return readApkInfo(apkPath);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

async function resolveDirectoryDefaultPath(preferredPath?: string) {
  if (!preferredPath) {
    return undefined;
  }

  try {
    const stat = await fs.stat(preferredPath);
    return stat.isDirectory() ? preferredPath : undefined;
  } catch {
    return undefined;
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
