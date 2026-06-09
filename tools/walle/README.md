# Walle 兼容写入

当前项目没有依赖外部 Walle JAR，而是在 Electron 主进程中直接实现 APK Signing Block 的渠道写入。

## 写入策略

- 定位 ZIP EOCD。
- 根据中央目录偏移找到 APK Signing Block。
- 删除已有的 Walle 渠道块。
- 写入新的 Walle 渠道块 ID `0x71777777`。
- 重建 APK Signing Block，并修正 EOCD 中的中央目录偏移。

## 兼容性

该方式适用于存在 APK Signing Block 的 APK。对于没有 v2/v3 签名块的 APK，需要后续扩展 Manifest 修改 + 重签名模式。
