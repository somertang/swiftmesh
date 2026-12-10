<div align="center">
  <img src="docs/assets/logo.png" alt="SwiftMesh Logo" width="112" />
  <h1>SwiftMesh</h1>
  <p><strong>Local-first 3D model viewer, scene inspector, protected sharing &amp; turntable recorder for desktop.</strong></p>

  <p>
    <a href="https://github.com/somertang/swiftmesh/releases"><img src="https://img.shields.io/github/v/release/somertang/swiftmesh?style=flat-square&color=2563eb" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%20x64%20%7C%20macOS%20Universal-475569?style=flat-square" alt="Platforms" />
    <img src="https://img.shields.io/badge/stack-Electron%20%C2%B7%20React%20%C2%B7%20Three.js-0ea5e9?style=flat-square" alt="Tech Stack" />
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/somertang/swiftmesh?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  </p>

  <p>
    <a href="#download--install">Download</a> ·
    <a href="#highlights">Highlights</a> ·
    <a href="#feature-showcase">Showcase</a> ·
    <a href="#quick-start">Quick Start</a> ·
    <a href="#for-developers">Developers</a> ·
    <a href="https://somertang.github.io/swiftmesh/">Product Page</a>
  </p>

  <br />

  <img src="docs/assets/shots/hero.png" alt="SwiftMesh Desktop Workspace" width="900" />
</div>

<br />

SwiftMesh is a cross-platform desktop application for opening local `.glb`, `.gltf`, `.obj`, `.fbx`, and encrypted `.smsh` models without uploading anything to the cloud. Inspect meshes and materials, transform or decimate geometry, protect deliverables with passwords or watermarks, and capture smooth turntable videos or spritesheet atlases.

---

## Highlights

- **100% Local & Private** — Open models via file picker, drag-and-drop, or Open Recent. No remote URLs or cloud uploads; optional auto-reload watches local files for changes.
- **Fast Scene & Asset Inspection** — `three-mesh-bvh`-accelerated viewport picking and virtualized Hierarchy tree for large models, plus one-click JSON/layer-name copy and Inspectors for Materials, Textures, Geometries, and Model Info.
- **Controlled Sharing (`.smsh`) & Watermarking** — Pack models into password-encrypted `.smsh` files with custom permissions (export, recording, inspection), expiration, and watermarks, or bake live triplanar text/image watermarks directly into albedo textures.
- **Transform, Decimate & Annotate** — Blender-style Move / Rotate / Scale gizmos (`G` / `R` / `S` with `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo), Z-up import orientation toggle, static mesh decimation with GLB export, viewport **Annotate** & **Measure**, and glTF/FBX animation playback.
- **Turntable Video & Stills Capture** — Record MP4 / WebM videos via bundled `ffmpeg`, or export PNG / JPEG / WebP sequences and spritesheet atlases (including multi-axis pitch sweeps).
- **Split-Pane & Customizable UI** — Multi-tab split editor groups (split right / down), 4 UI themes (`SwiftMesh`, `Dark`, `Business`, `Night`), Simple & Professional 3D preview themes, 4 lighting presets (`Studio`, `Classic`, `Neutral`, `Rendered`), and **English / 中文** UI.

---

## Feature Showcase

### Protected Sharing & Live Watermarking

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/shots/encrypt.gif" alt="Encrypt Model to .smsh Demo" width="100%" />
      <br />
      <strong>Encrypted <code>.smsh</code> Packages</strong>
      <br />
      <sub>Password protection, expiry dates, granular export/record/inspect locks, and best-effort OS capture protection (<code>setContentProtection</code>).</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/assets/shots/watermark.gif" alt="Live Triplanar Watermark Demo" width="100%" />
      <br />
      <strong>Live Triplanar Watermarking</strong>
      <br />
      <sub>Preview text or image stamps interactively on the 3D surface and bake them into albedo maps as a clean GLB/GLTF copy.</sub>
    </td>
  </tr>
</table>

### Inspection, Annotation & Turntable Capture

<table>
  <tr>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/inspect.png" alt="Scene Hierarchy and Inspectors" width="100%" />
      <br />
      <strong>Hierarchy &amp; Asset Inspectors</strong>
      <br />
      <sub>Virtualized tree, BVH picking, JSON copy, and full material/texture breakdowns.</sub>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/annotate.png" alt="Viewport Annotate and Measure Tools" width="100%" />
      <br />
      <strong>Annotate, Measure &amp; Transform</strong>
      <br />
      <sub>3D surface pins, distance measurement, and <code>G</code>/<code>R</code>/<code>S</code> transform gizmos.</sub>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/record.png" alt="Turntable Recording Output" width="100%" />
      <br />
      <strong>Turntable Video &amp; Atlases</strong>
      <br />
      <sub>Record MP4/WebM or multi-axis spritesheets with perspective/orthographic lock.</sub>
    </td>
  </tr>
</table>

### Preview Themes & Preferences

<table>
  <tr>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/model-theme-simple.png" alt="Simple Model Preview Theme" width="100%" />
      <br />
      <strong>Simple Preview Theme</strong>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/model-theme-professional.png" alt="Professional Model Preview Theme" width="100%" />
      <br />
      <strong>Professional Preview Theme</strong>
    </td>
    <td width="33.3%" align="center" valign="top">
      <img src="docs/assets/shots/prefs.png" alt="SwiftMesh Preferences Modal" width="100%" />
      <br />
      <strong>Rich Preferences</strong>
    </td>
  </tr>
</table>

---

## Download & Install

- **Product Page:** **[somertang.github.io/swiftmesh](https://somertang.github.io/swiftmesh/)**
- **Releases:** **[GitHub Releases](https://github.com/somertang/swiftmesh/releases)**

| Platform | Asset | Notes |
| --- | --- | --- |
| Windows x64 | `SwiftMesh-Setup-x.y.z.exe` | NSIS installer (**supports in-app auto-updates**) |
| Windows x64 | `SwiftMesh-x.y.z.exe` | Portable executable (when published) |
| macOS Apple Silicon | `SwiftMesh-x.y.z-arm64.dmg` | Recommended for M1 / M2 / M3 / M4 Macs |
| macOS Intel | `SwiftMesh-x.y.z-x64.dmg` | For Intel Macs |

> [!IMPORTANT]
> **macOS: “SwiftMesh.app is damaged and can’t be opened”**
>
> macOS builds are currently **unsigned / not notarized**. Gatekeeper adds a quarantine flag to browser downloads, which newer macOS releases report as *“is damaged”*. Clear the quarantine attribute after copying the app to `/Applications`:
>
> ```bash
> xattr -cr /Applications/SwiftMesh.app
> ```
>
> Then open SwiftMesh normally from Finder, Spotlight, or Dock.

**Updates:** Windows NSIS installs support one-click in-app updates. macOS checks GitHub Releases and notifies you to download the latest DMG manually.

---

## Quick Start

### Supported Formats

| Action | Formats |
| --- | --- |
| **View & Inspect** | `.glb` · `.gltf` · `.obj` (with `.mtl`) · `.fbx` · `.smsh` |
| **Convert Format** | `GLB ↔ GLTF` · `OBJ → GLB` · `FBX → GLB` |
| **Turntable Export** | Video (`MP4`, `WebM`) · Stills (`PNG`, `JPEG`, `WebP` sequence / spritesheet atlas) |

### Basic Workflow & Shortcuts

1. Open a model via **File → Open…** (`Ctrl+O` / `⌘O`) or drag-and-drop into the viewport.
2. Switch shading, lighting (`Studio` / `Classic` / `Neutral` / `Rendered`), and camera projection (`Perspective` / `Orthographic`).
3. Use the left toolbar for **Select / Move (`G`) / Rotate (`R`) / Scale (`S`)** with `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo, **Annotate**, **Measure**, and **Reduce Mesh**.
4. Open the inspector tabs for **Hierarchy**, **Textures**, **Materials**, **Geometries**, and **Info**.
5. Use **Tools** for **Encrypt Model…**, **Convert Format…**, or **Add Watermark…**.
6. Click the viewport record button to capture a turntable video or multi-axis stills, and customize defaults in **Preferences** (`Ctrl+,` / `⌘,`).

---

## For Developers

<details>
<summary><strong>Requirements, Setup, Scripts, Project Structure &amp; Release Pipeline</strong></summary>

### Requirements

- **Node.js** 20+ (CI runs on Node 22)
- **[pnpm](https://pnpm.io/)** 9+
- **Windows packaging:** Windows x64 (or CI `windows-latest`)
- **macOS packaging:** macOS host (or CI `macos-latest`; requires `iconutil` for `.icns`)

### Local Setup

```bash
pnpm install
pnpm run dev          # Syncs glTF vendor assets, then launches Vite + Electron
```

### Available Scripts

| Script | Description |
| --- | --- |
| `pnpm run dev` | Sync glTF vendor assets and start Vite + Electron in dev mode |
| `pnpm run typecheck` | Run TypeScript checks for renderer, Electron main/preload, and tests |
| `pnpm run lint` | Run ESLint across the repository |
| `pnpm test` | Run unit tests with Vitest |
| `pnpm run build` | Sync vendor assets, typecheck renderer, and build production bundles |
| `pnpm run sync:vendor` | Copy Draco / Basis transcoder assets into `public/vendor` |
| `pnpm run brand-icons` | Generate Windows `.ico` (and `.icns` on macOS) |
| `pnpm run prepare-ffmpeg-mac` | Download darwin arm64/x64 `ffmpeg` binaries into `build/ffmpeg/` |
| `pnpm run sync:release-notes` | Sync release notes from `CHANGELOG.md` to GitHub Release |
| `pnpm run dist:win` | Build Windows NSIS installer and portable `.exe` into `release/` |
| `pnpm run dist:win:publish` | Build **NSIS only** and publish directly to GitHub Releases |
| `pnpm run dist:mac` | Build macOS arm64 + x64 `.dmg` and `.zip` into `release/` |
| `pnpm run preview` | Preview the built renderer bundle with Vite |

### Project Layout

```text
swiftmesh/
├── electron/                    # Main process (window, IPC, modelFiles, smshCrypto, ffmpeg, updater)
├── src/
│   ├── components/
│   │   ├── viewer/              # CameraControls, CaptureBridge, ModelLoaders, SceneLighting, SelectionOverlay
│   │   ├── preferences/         # Modular preference sections and shared controls
│   │   └── transform/           # 3D transform gizmos
│   ├── hooks/                   # Recording workflow and custom React hooks
│   ├── lib/                     # Loaders, conversion, decimation, BVH, watermarking, .smsh, session/tabs
│   ├── config/                  # Camera and lighting defaults
│   ├── i18n/                    # English / Chinese localization messages
│   ├── uiTheme/                 # Material UI theme tokens
│   └── previewTheme/            # Viewport background themes
├── public/vendor/               # Synced Draco / Basis assets for glTF loading
├── scripts/                     # Vendor sync, brand icons, macOS ffmpeg prep, release-notes sync
├── docs/                        # Product landing page, help guide, and README media assets
├── .github/workflows/           # CI checks (ci.yml) and tag-triggered releases (release.yml)
└── release/                     # electron-builder output (gitignored)
```

### CI & Releases

- **CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):** Runs `typecheck`, `lint`, `test`, and `build` on pushes to `main` and all pull requests.
- **Releases ([`.github/workflows/release.yml`](.github/workflows/release.yml)):** Pushing a version tag runs `verify`, builds Windows (`dist:win`) and macOS (`dist:mac`) artifacts in parallel, uploads installers and update manifests (`latest.yml` / `latest-mac.yml`), and syncs release notes from [CHANGELOG.md](./CHANGELOG.md):

```bash
git tag v0.4.2
git push origin v0.4.2
```

</details>

---

## License

MIT © [Somer Tang](https://github.com/somertang) — see [LICENSE](./LICENSE).
