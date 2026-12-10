<div align="center">
  <img src="docs/assets/logo.png" alt="SwiftMesh Logo" width="112" />
  <h1>SwiftMesh</h1>
  <p><strong>本地优先的桌面端 3D 模型查看器、场景检视器、加密水印分享与转盘录制工具。</strong></p>

  <p>
    <a href="https://github.com/somertang/swiftmesh/releases"><img src="https://img.shields.io/github/v/release/somertang/swiftmesh?style=flat-square&color=2563eb" alt="最新版本" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%20x64%20%7C%20macOS%20Universal-475569?style=flat-square" alt="支持平台" />
    <img src="https://img.shields.io/badge/stack-Electron%20%C2%B7%20React%20%C2%B7%20Three.js-0ea5e9?style=flat-square" alt="技术栈" />
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/somertang/swiftmesh?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">English</a> · <strong>简体中文</strong>
  </p>

  <p>
    <a href="#下载与安装">下载安装</a> ·
    <a href="#核心亮点">核心亮点</a> ·
    <a href="#功能展示">功能展示</a> ·
    <a href="#快速上手">快速上手</a> ·
    <a href="#开发者文档">开发者文档</a> ·
    <a href="https://somertang.github.io/swiftmesh/">产品官网</a>
  </p>

  <br />

  <img src="docs/assets/shots/hero.png" alt="SwiftMesh 桌面端工作区" width="900" />
</div>

<br />

SwiftMesh 是一款跨平台本地桌面应用，支持直接打开 `.glb`、`.gltf`、`.obj`、`.fbx` 以及加密 `.smsh` 模型，全程无需上传云端。你可以快速检视模型结构与贴图材质、进行变换与网格减面、通过密码权限或三维水印保护资产交付，并一键录制转盘视频或精灵图集。

---

## 核心亮点

- **纯本地离线工作流**：支持文件选择、拖拽打开和最近打开，无任何远程 URL 拉取或云端上传；可开启文件变更自动重载，本地改完模型立即刷新预览。
- **大图元与高速资产检视**：内置 `three-mesh-bvh` 加速拾取与虚拟化层级树，流畅应对复杂模型；支持一键复制层级 JSON 或节点名，并完整检视材质、纹理、几何体与模型统计信息。
- **`.smsh` 加密授权分享与水印**：可将模型打包为带密码的 `.smsh` 文件，细粒度限制导出、录屏、资产检视权限并设置过期时间与水印，支持尽力而为的系统级防截屏保护（`setContentProtection`）；也可通过三平面实时预览，将文字或图片水印直接烘焙进反照率贴图导出。
- **变换、减面与测量标注**：Blender 风格移动 / 旋转 / 缩放工具（快捷键 `G` / `R` / `S`，支持 `Ctrl+Z` / `Ctrl+Shift+Z` 撤销重做）、Z-up 导入修正开关、静态网格滑块减面并导出 GLB、视口标注与测距，以及 glTF / FBX 骨骼动画播放。
- **转盘视频与图集录制**：内嵌 `ffmpeg` 录制 MP4 / WebM 视频，或导出 PNG / JPEG / WebP 序列帧与雪碧图图集（支持多俯仰角 Multi-Axis 扫描）。
- **分屏标签与个性化定制**：支持多标签页与向右/向下分屏、4 套界面主题（`SwiftMesh` / `Dark` / `Business` / `Night`）、简约与专业双预览背景主题、4 种光照模式（`Studio` / `Classic` / `Neutral` / `Rendered`）及 **English / 简体中文** 双语界面。

---

## 功能展示

### 加密授权与实时三维水印

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/shots/encrypt.gif" alt=".smsh 模型加密演示" width="100%" />
      <br />
      <strong><code>.smsh</code> 加密打包与权限控制</strong>
      <br />
      <sub>支持密码加密、有效期、导出/录制/检视权限开关与水印策略，并在解锁标签页请求系统级防截屏保护。</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/shots/watermark.gif" alt="实时三平面水印演示" width="100%" />
      <br />
      <strong>三平面实时水印与烘焙导出</strong>
      <br />
      <sub>在 3D 表面实时交互调整文字或图片水印，并将水印烘焙进漫反射贴图后导出为独立 GLB/GLTF 副本。</sub>
    </td>
  </tr>
</table>

### 场景检视、标注测量与转盘录制

<table>
  <tr>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/inspect.png" alt="场景层级树与资产检视面板" width="100%" />
      <br />
      <strong>层级树与资产检视</strong>
      <br />
      <sub>虚拟化层级树、BVH 拾取、JSON 一键复制以及完整材质/贴图明细。</sub>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/annotate.png" alt="视口标注与测量工具" width="100%" />
      <br />
      <strong>标注、测量与变换</strong>
      <br />
      <sub>支持 3D 表面标记点、距离测量以及 <code>G</code>/<code>R</code>/<code>S</code> 变换操纵杆。</sub>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/record.png" alt="转盘录屏输出效果" width="100%" />
      <br />
      <strong>转盘视频与精灵图集</strong>
      <br />
      <sub>输出 MP4/WebM 视频或多仰角雪碧图，支持录制时锁定透视/正交视角。</sub>
    </td>
  </tr>
</table>

### 双预览主题与偏好设置

<table>
  <tr>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/model-theme-simple.png" alt="简约模型预览主题" width="100%" />
      <br />
      <strong>简约预览主题（Simple）</strong>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/model-theme-professional.png" alt="专业模型预览主题" width="100%" />
      <br />
      <strong>专业预览主题（Professional）</strong>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/prefs.png" alt="SwiftMesh 偏好设置弹窗" width="100%" />
      <br />
      <strong>丰富的偏好设置</strong>
    </td>
  </tr>
</table>

---

## 下载与安装

- **产品官网：** **[somertang.github.io/swiftmesh](https://somertang.github.io/swiftmesh/)**
- **发布页面：** **[GitHub Releases](https://github.com/somertang/swiftmesh/releases)**

| 平台 | 安装包 | 说明 |
| --- | --- | --- |
| Windows x64 | `SwiftMesh-Setup-x.y.z.exe` | NSIS 安装包（**支持应用内自动更新**） |
| Windows x64 | `SwiftMesh-x.y.z.exe` | 绿色便携版（部分版本随附发布） |
| macOS Apple Silicon | `SwiftMesh-x.y.z-arm64.dmg` | M1 / M2 / M3 / M4 芯片 Mac 首选 |
| macOS Intel | `SwiftMesh-x.y.z-x64.dmg` | Intel 芯片 Mac 适用 |

> [!IMPORTANT]
> **macOS 提示“SwiftMesh.app 已损坏，无法打开”怎么办？**
>
> 当前 macOS 安装包尚未进行 Apple 签名与公证，通过浏览器下载后系统 Gatekeeper 会附加隔离属性，较新的 macOS 系统会直接将其提示为“已损坏”。将应用拖入「应用程序」后，在终端执行以下命令清除隔离标记即可正常打开：
>
> ```bash
> xattr -cr /Applications/SwiftMesh.app
> ```
>
> 之后即可通过访达、聚焦搜索或程序坞正常启动。

**版本更新：** Windows NSIS 安装版支持应用内一键下载并重启更新；macOS 版本会自动检查 GitHub Releases 并提示手动下载最新 DMG。

---

## 快速上手

### 支持格式

| 用途 | 格式 |
| --- | --- |
| **本地预览与检视** | `.glb` · `.gltf` · `.obj`（自动关联 `.mtl`） · `.fbx` · `.smsh` |
| **格式转换** | `GLB ↔ GLTF` · `OBJ → GLB` · `FBX → GLB` |
| **转盘录制导出** | 视频（`MP4`、`WebM`） · 静帧（`PNG`、`JPEG`、`WebP` 序列帧或图集） |

### 常用操作与快捷键

1. 通过 **文件 → 打开…**（`Ctrl+O` / `⌘O`）或直接将模型文件拖入窗口打开。
2. 在视口控制栏切换着色模式、光照预设（`Studio` / `Classic` / `Neutral` / `Rendered`）以及透视/正交相机。
3. 使用左侧工具栏切换 **选择 / 移动（`G`）/ 旋转（`R`）/ 缩放（`S`）**（支持 `Ctrl+Z` / `Ctrl+Shift+Z` 撤销与重做），以及 **标注**、**测量** 和 **网格减面**。
4. 在检查面板中查看 **层级树**、**贴图**、**材质**、**几何体** 与 **模型信息**。
5. 通过 **工具** 菜单使用 **加密模型…**、**转换格式…** 或 **添加水印…**。
6. 点击视口右下角录制按钮生成转盘视频或多角度图集，可在 **偏好设置**（`Ctrl+,` / `⌘,`）中配置默认输出参数与主题。

---

## 开发者文档

<details>
<summary><strong>环境要求、本地开发、常用脚本、目录结构与 CI/发版流程</strong></summary>

### 环境要求

- **Node.js** 20+（CI 使用 Node 22）
- **[pnpm](https://pnpm.io/)** 9+
- **Windows 打包：** Windows x64（或 CI `windows-latest`）
- **macOS 打包：** macOS 环境（或 CI `macos-latest`，生成 `.icns` 需要 `iconutil`）

### 本地启动

```bash
pnpm install
pnpm run dev          # 同步 glTF 转码资源并启动 Vite + Electron
```

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `pnpm run dev` | 同步 glTF 转码资产并启动 Vite + Electron 开发环境 |
| `pnpm run typecheck` | 对渲染进程、Electron 主进程/预加载及单元测试执行 TypeScript 检查 |
| `pnpm run lint` | 全仓执行 ESLint 代码规范检查 |
| `pnpm test` | 运行 Vitest 单元测试 |
| `pnpm run build` | 同步转码资产、类型检查并构建生产产物 |
| `pnpm run sync:vendor` | 将 Draco / Basis 转码文件拷贝到 `public/vendor` |
| `pnpm run brand-icons` | 生成 Windows `.ico`（及 macOS `.icns`）品牌图标 |
| `pnpm run prepare-ffmpeg-mac` | 下载 darwin arm64/x64 `ffmpeg` 至 `build/ffmpeg/` |
| `pnpm run sync:release-notes` | 从 `CHANGELOG.md` 同步 Release Notes 至 GitHub Release |
| `pnpm run dist:win` | 构建 Windows NSIS 安装包与便携版 `.exe` 至 `release/` |
| `pnpm run dist:win:publish` | 仅构建 **NSIS 安装包**并直接发布到 GitHub Releases |
| `pnpm run dist:mac` | 构建 macOS arm64 + x64 `.dmg` 与 `.zip` 至 `release/` |
| `pnpm run preview` | 使用 Vite 预览构建后的渲染层页面 |

### 项目目录

```text
swiftmesh/
├── electron/                    # Electron 主进程（窗口、IPC、modelFiles、smshCrypto、ffmpeg、自动更新）
├── src/
│   ├── components/
│   │   ├── viewer/              # 3D 视口核心子模块（相机控制、截帧桥接、模型加载、光照、选中高亮）
│   │   ├── preferences/         # 偏好设置弹窗分栏组件与共享表单控件
│   │   └── transform/           # 3D 变换操纵杆
│   ├── hooks/                   # 录制工作流等自定义 React Hooks
│   ├── lib/                     # 模型加载、格式转换、减面、BVH 拾取、水印、.smsh 加解密、会话管理
│   ├── config/                  # 相机与光照默认配置
│   ├── i18n/                    # 中英文多语言词条
│   ├── uiTheme/                 # Material UI 界面主题配置
│   └── previewTheme/            # 3D 视口预览主题配置
├── public/vendor/               # glTF 加载所需的 Draco / Basis 资产
├── scripts/                     # 依赖资产同步、图标生成、macOS ffmpeg 准备、发版日志同步脚本
├── docs/                        # 产品官网、帮助文档与 README 展示媒体资源
├── .github/workflows/           # CI 验证门禁（ci.yml）与版本标签自动发版（release.yml）
└── release/                     # electron-builder 本地打包产物（已 gitignore）
```

### CI 与发版流程

- **持续集成（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）：** 针对 `main` 分支与 PR 自动执行 `typecheck`、`lint`、`test` 与 `build`。
- **自动发版（[`.github/workflows/release.yml`](.github/workflows/release.yml)）：** 推送版本标签后会先执行 `verify`，随后并行构建 Windows（`dist:win`）和 macOS（`dist:mac`）安装包、上传产物与更新清单（`latest.yml` / `latest-mac.yml`），并自动从 [CHANGELOG.md](./CHANGELOG.md) 同步更新日志：

```bash
git tag v0.4.2
git push origin v0.4.2
```

</details>

---

## 开源协议

MIT © [Somer Tang](https://github.com/somertang) — 详见 [LICENSE](./LICENSE)。
