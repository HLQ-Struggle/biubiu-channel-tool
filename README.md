# Biubiu 改渠助手

Biubiu 改渠助手是一款 macOS / Windows 桌面端 APK 渠道包生成工具。当前版本支持 `VasDolly 快速模式` 和 `apktool 兼容模式`，适合把一个 APK 快速输出成多个渠道包。

![Biubiu 改渠助手界面预览](docs/assets/app-preview.png)

## 当前版本

- 版本：`1.0.0`
- 阶段：`公开版`
- 平台：macOS Apple Silicon / arm64、Windows x64
- 下载：[GitHub Releases](https://github.com/HLQ-Struggle/biubiu-channel-tool/releases/tag/v1.0.0)

## 核心功能

- 可视化桌面操作：选择输出目录、拖入 `.apk`、粘贴渠道列表后即可开始生成。
- 批量渠道包生成：按 `APK × 渠道` 输出多个渠道包，默认命名为 `biu_<渠道名>.apk`。
- 双模式支持：默认使用 `VasDolly 快速模式`，也可切换到 `apktool 兼容模式`。
- 任务进度展示：实时展示生成进度、成功数量和失败原因。
- APK 信息解析：可自动读取 App 名称、包名、版本号、版本 Code 和当前渠道。
- 输出目录直达：生成完成后可直接打开输出目录查看产物。
- 跨平台打包：支持 macOS Apple Silicon / arm64 和 Windows x64。

## 使用方式

1. 打开 `.dmg` 安装包。
2. 将 `Biubiu 改渠助手.app` 拖入 `Applications`。
3. 启动应用。
4. 选择渠道包输出目录。
5. 拖入单个 APK。
6. 复制粘贴渠道列表，每行一个渠道名。
7. 点击“开始生成”。

### macOS 打开提示

macOS 首次打开从网络下载的应用时，可能会提示无法验证开发者。可以在 Finder 中右键点击 `Biubiu 改渠助手.app`，选择“打开”，或在“系统设置 -> 隐私与安全性”中允许打开。

## 支持作者

如果这个工具帮你节省了时间，欢迎在应用右上角点击“请作者喝杯咖啡”扫码支持。赞赏完全自愿，也可以通过 Star、Issue 和反馈使用体验支持项目继续完善。

## 开发

```bash
npm install
npm run prepare:tools
npm run dev
```

## 构建

```bash
npm run package:mac
npm run package:win
```

`package:mac` 和 `package:win` 会先执行 `prepare:tools`，自动准备 `apktool.jar`、macOS arm64 JRE、Windows x64 JRE、`apksigner.jar` 和内部 debug keystore。打包产物会输出到 `release/`。应用图标来自：

```text
build/icon.icns
build/icon.png
```

`apksigner.jar` 会优先从本机 Android SDK Build-Tools 中复制。若没有安装 Android SDK，可手动设置：

```bash
APKSIGNER_JAR=/path/to/build-tools/<version>/lib/apksigner.jar npm run prepare:tools
```

## 打包模式

### VasDolly 快速模式

默认模式。参考 [Tencent/VasDolly](https://github.com/tencent/vasdolly) 的实现思路，在 APK Signing Block 中写入渠道块：

- 不解包 APK。
- 不重新签名。
- 速度快。
- 包体积变化小。
- 适合批量渠道包。

限制：App 内部需要接入 VasDolly helper 读取渠道，例如：

```java
String channel = ChannelReaderUtil.getChannel(getApplicationContext());
```

VasDolly 命令行本身也支持对已有 APK 追加渠道、读取渠道、fast mode 和多线程生成，参考 [VasDolly command README](https://github.com/Tencent/VasDolly/blob/master/command/README.md)。

### apktool 兼容模式

兼容模式不要求 APK 接入 VasDolly。工具会解包 APK，修改 Manifest 中常见的渠道 `meta-data`：

- `UMENG_CHANNEL`
- `CHANNEL`
- `APP_CHANNEL`
- `channel`
- `com.umeng.Channel`
- `BUGLY_APP_CHANNEL`
- 其他名称中包含 `channel` 的 `meta-data`

如果 Manifest 中没有找到渠道字段，会自动新增：

```xml
<meta-data android:name="UMENG_CHANNEL" android:value="渠道名" />
```

注意：apktool 兼容模式会对 APK 重新打包并使用工具内置 debug keystore 签名，适合调试、测试和渠道验证场景。如果目标 App 对签名有严格要求，请优先使用 VasDolly 快速模式，或使用匹配业务要求的签名流程。

apktool 兼容模式流程：

1. 使用 `apktool` 解包 APK。
2. 修改 `AndroidManifest.xml` 中的渠道 `meta-data`。
3. 使用 `apktool` 重新打包。
4. 使用内置 `apksigner.jar` 重新签名。
5. 输出每个渠道对应的 APK。

## 项目结构

```text
electron/       Electron 主进程、preload、IPC 和本地 APK 处理服务
src/            React 渲染端界面和任务状态管理
build/          应用图标资源
docs/           MVP 产品说明
tools/          apktool、apksigner 等内置工具和说明
release/        本地打包产物，默认不提交
```

## 许可证

本项目基于 [MIT License](LICENSE) 开源。允许使用、复制、修改和分发，但需保留原始版权声明和许可证文本。
