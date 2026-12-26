# 幕境 LUMIÈRE

私人巨幕影院 · 高码率 4K / 1080P 聚合观影、弹幕、本地与 NAS 播放器。

本仓库是 **线上静态成品 + Android 原生壳 + 发布流水线** 仓库，线上入口为 <https://yingxia.cc.cd/>。

## 当前版本

- 版本号唯一来源：`version.json`（当前 `2.6.0`，`nativeVersionCode 240`）
- `scripts/sync-version.mjs` 会把版本号与资源版本串统一同步到 `package.json`、`package-lock.json`、`android/app/build.gradle`、`assets/*.js`、`index.html` 与 `sw.js`（并支持 `--check` 校验一致性）
- 修改版本时只改 `version.json`，然后执行 `npm run sync:version`

## 目录说明

| 路径 | 说明 |
| --- | --- |
| `index.html` / `assets/` | 构建后的 Web / PWA 成品，入口与懒加载脚本使用内容哈希命名 |
| `assets/subtitle.js` | 外挂字幕（SRT / VTT / ASS）：播放器内注入「字幕」按钮，字号/延迟可调 |
| `assets/sync.js` | 跨端同步（同步码合并收藏/追剧/进度，逐条 LWW + 删除墓碑 + 隐私条目豁免）与 Web Push 订阅/一起看邀请通知；设置页「云端同步与通知」卡片 |
| `assets/ioshls.js` | iOS 原生 HLS 清晰度切换：嗅探 master playlist，播放器内「清晰度」按钮，切换保留进度、记住偏好 |
| `assets/enhance.js` | 平台增强：iOS 标记与毛玻璃降级、audioSession、SW 更新提示、添加到主屏幕引导、Wake Lock 封装 |
| `sw.js` | Service Worker，当前缓存名 `lumiere-shell-v62`，版本化静态资源走 Cache-First 秒开、版本清单不缓存、图片按天配额安全缓存 |
| `offline.html` | 离线兜底页，使用相对路径回连当前站点 |
| `version.json` | 版本与 APK 更新地址清单 |
| `android/` | Capacitor Android 原生工程、NativeUi 插件、Media3 原生播放器（音轨/字幕轨切换、外挂字幕、双击±10s、长按2×、画中画、片头片尾跳过） |
| `scripts/sync-www.mjs` | 把静态资源复制到 `www/` 供 Capacitor 同步 |
| `scripts/sync-version.mjs` | 统一同步各处版本号 |
| `.github/workflows/android-apk.yml` | 自动构建、签名、发布 APK 与 SHA-256 校验文件 |

## 安全基线

- WebView 禁止混合内容（`MIXED_CONTENT_NEVER_ALLOW` / `allowMixedContent: false`），并开启 Safe Browsing
- `allowNavigation` 只允许主域名 `yingxia.cc.cd`，第三方链接交给系统浏览器
- 关闭 `CapacitorCookies`、关闭应用数据备份（`allowBackup=false`）
- `index.html` 使用 CSP：脚本仅允许同源，禁止 `object`，限制 `base-uri` 与表单提交
- 原生 OkHttp 仍允许访问第三方 HTTP 采集接口/片源；主域名与 GitHub 强制 HTTPS，WebView 不加载 HTTP 主动混合内容
- 应用内 APK 更新只接受 HTTPS，下载后校验包名与更高版本号，最终由 Android 系统校验签名

## Android 构建与签名

GitHub Actions 在以下两种模式间自动选择：

1. **Release 签名（推荐，需配置仓库 Secrets）**
   - `ANDROID_KEYSTORE_BASE64`：release keystore 的 base64
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`

   配置后自动执行 `assembleRelease`，开启混淆与资源压缩并发布正式签名 APK。

2. **固定调试签名兜底（未配置 Secrets 时）**
   - 使用仓库内固定密钥 `android/app/debug.keystore` 签名的 debug 包（别名 `androiddebugkey`，密码 `android`）
   - 目的是让 CI 每次构建的签名一致，后续更新可以覆盖安装；正式对外分发前请切到上面的 Release Secrets

> 注意：早期版本由临时 debug 密钥签名，换成本仓库固定密钥后需要**卸载旧版一次再安装**；之后同签名可直接覆盖更新。

发布产物：

- 每次构建创建版本化 Release：`android-v{version}-b{run_number}`，附带 `CineVault-{version}.apk` 与 `.sha256`
- 同时更新固定标签 `latest-apk` 下的 `CineVault-latest.apk` 与 `CineVault-latest.apk.sha256`，供应用内更新与 `version.json` 使用

本地构建需要 JDK 17、Android SDK 35：

```bash
npm ci
npm run cap:sync
cd android && ./gradlew assembleDebug
```

## 发布检查清单

- [ ] 修改 `version.json`（版本号与 `nativeVersionCode` 同时递增）
- [ ] 执行 `npm run sync:version`
- [ ] 确认 `index.html` 引用的静态资源全部存在
- [ ] 推送 `main` 后等待 Pages 与 Android APK 两个工作流成功
- [ ] 核对线上设置页显示新版本、`version.json` 与 Release SHA-256 校验文件