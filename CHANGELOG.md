# Changelog

All notable changes to SwiftMesh are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.6.0] - 2026-12-11

### Security

- **Electron window & renderer hardening:** Blocked untrusted new windows (`setWindowOpenHandler`), cross-origin navigation (`will-navigate`), and webviews (`will-attach-webview`), routing `http(s)` links to `shell.openExternal`; added a Content-Security-Policy `<meta>` header to `index.html`; enabled renderer `sandbox: true`.
- **Main-process IPC validation & sender checks:** Added `assertTrustedMainSender` frame/origin verification across all main-process IPC handlers (`handleMainIpc`), strict path/enum/FPS/frame-count/size bounds (`electron/ipcValidation.ts`), and executable-extension blocking on `open-path`; removed unused GitHub token reading from `electron/updater.ts`.
- **`.smsh` isolated parsing & session-bound permissions:** Unlocked `.smsh` bundles are now decrypted and parsed inside a hidden, sandboxed, offline `BrowserWindow` (`smshParserWindow.ts`, `parser.html`) that returns a sanitized `RenderPayload` (preserving node/material names while stripping raw source bytes, `userData`, and glTF `extras`/`extensions`). Export and recording permissions bind to opaque main-process `protectedSessionId` tokens (`smshSessionStore.ts`) with fail-closed checks, enforced content protection, blocked DevTools, and disabled hierarchy copy controls.

### Changed

- **Modularization & shared IPC contract:** Extracted `electron/ipcChannels.ts` (`IPC_INVOKE` / `IPC_EVENT`) as the single source of truth for main and preload; split `electron/recordingIpc.ts` and `electron/shellOpenPaths.ts` out of `electron/main.ts`; extracted `useAppToasts.ts` and `useAppUpdater.ts` from `src/App.tsx`; split `src/i18n/messages.ts` into `en.ts` and `zh.ts`.
- **Bundle & asset optimization:** Lazy-loaded heavy modal dialogs (`PreferencesModal`, `UnlockModelDialog`, `EncryptModelDialog`, `ConvertFormatDialog`, `WatermarkToolDialog`, `UpdateAvailableDialog`), configured Vite `manualChunks` for Three.js / R3F / MUI / markdown / meshoptimizer, and switched UI logo references from the 1.4 MB master PNG to `public/logo-192.png` (reducing the main entry chunk from 2,368 kB to 299 kB).
- **Toolchain & CI hardening:** Pinned Node 22 (`.nvmrc`, `engines`) and `pnpm@9.15.9` (`packageManager`), enforced `eslint . --max-warnings 0`, pinned all GitHub Actions in `ci.yml` and `release.yml` to full commit SHAs, added advisory `pnpm audit` and `.github/dependabot.yml`, and added Electron unit tests (`ipcValidation.test.ts`, `smshSessionStore.test.ts`, `smshCrypto.test.ts`, `shellOpenPaths.test.ts`).

### Removed

- **Legacy IPC aliases:** Removed deprecated `desktop:open-glb`, `desktop:read-glb-path`, `desktop:set-preview-theme`, `openGlb`, `readGlbPath`, `onGlbOpened`, `OpenedGlb`, `setPreviewTheme`, and `onPreviewThemeChanged`.

## [0.5.1] - 2026-12-10

### Changed

- **Viewport & panel layout coordination:** Surface tools (`Annotate` / `Measure`) and left inspect/watermark panels now auto-collapse mutually to prevent header overlap; below `960px` pane width, left and right floating panels auto-collapse each other; wrapped surface tool options and `ViewportInfoHud` share a top-left flex stack; `AnimationPlaybackBar` adapts more compactly in split views.
- **Empty state & HUD presentation:** Wrapped the welcome empty state in a theme-aware floating card mentioning `.smsh` support, and restyled `ViewportInfoHud` as a clean floating pill matching the viewport toolbars.

### Fixed

- **Light-mode contrast & theme tokens:** Replaced hardcoded light text/border hex values across Hierarchy, Info, Geometries, Decimate, and Preferences descriptions with semantic CSS variables so the `business` light theme renders with high contrast, and brightened `dark` theme `textMuted` to `#8993a5`.
- **Keyboard accessibility & controls:** Restored `:focus-visible` outlines globally and inside Preferences; fixed nested interactive `role="tab"` elements, enlarged tab close targets (`24×24px`), and added arrow-key tab switching; removed unlabeled Hierarchy leaf buttons; forwarded `aria-label` onto real search/frame-count `<input>` elements; added keyboard resizing for splitters and panel handles; expanded `Annotate` swatch targets to `24×24px`; and marked non-error toast alerts with `role="status"` / `aria-live="polite"`.
- **Scene controls, dialogs & titlebar:** Rounded non-editing `Camera` floats, allowed `0` numeric values in `LightingSection`, kept `NavGizmo` orbit dragging active outside card bounds, added top-right close buttons to desktop modal headers, and added titlebar keyboard navigation plus full-path tooltips on recent files.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after the `verify` job and both platform builds finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.5.0] - 2026-12-10

### Added

- **Engineering guardrails & CI:** Added GitHub Actions CI (`ci.yml`) running `typecheck`, `lint`, `test`, and `build`; added `verify` gate to `release.yml`; expanded TypeScript coverage (`tsconfig.electron.json`, `tsconfig.test.json`), ESLint 9 flat config (`eslint.config.mjs`), and new unit tests for glTF export isolation, Object3D disposal, `.smsh` scrypt bounds, and permissions.
- **Bilingual documentation:** Redesigned `README.md` with visual feature showcases and inline demos, and added `README.zh-CN.md` with cross-linked EN / 简体中文 navigation.

### Changed

- **Performance & memory management:** Added centralized Three.js resource disposal (`disposeObject3D`), reused offscreen render/stencil resources and IBL textures, decoupled `AnimationPlaybackBar` updates from full scene re-renders, optimized `ObjectTransformGizmo` / `NavGizmo` hot paths, and made `extractTextures` previews lazy.
- **Modular architecture:** Split `electron/modelFiles.ts` from `electron/main.ts`, decomposed `ViewerScene.tsx` into `src/components/viewer/*`, decomposed `PreferencesModal.tsx` into `src/components/preferences/*`, extracted `useRecordingWorkflow.ts` from `App.tsx`, and consolidated shared texture slot, visibility, path, ffmpeg, and atlas helpers.

### Fixed

- **Security & data integrity:** Hardened `.smsh` scrypt parameter bounds, bundle limits, fail-closed expiration checks, and symlink-safe permission tracking; isolated exported glTF material/texture mutations and KTX2 transcoding paths; enforced atomic recording frame swaps, IPC abort cleanup, and decimation race-condition guards.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after the `verify` job and both platform builds finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.4.2] - 2026-09-22

### Added

- **Hierarchy copy:** Header button copies the full model layer tree as indented JSON (`name` / `children` only, no synthetic Scene root). Each row (except Scene) has a copy control next to visibility that copies that layer name; success briefly shows a checkmark.

### Changed

- **Selection camera:** Viewport and Hierarchy / Materials selection no longer auto-frames the camera (Blender-like: highlight and hierarchy only). Initial whole-model framing on load is unchanged.
- **Large-model pick performance:** Accelerate mesh picking with `three-mesh-bvh` (AABB fallback while trees build in idle time), virtualize the Hierarchy list, avoid full-tree re-expand on selection, and use bounding-box wireframes for meshes above ~100k triangles.

### Fixed

- **Viewport mesh pick:** Clicking a mesh in the viewport selects the matching Hierarchy node while keeping LMB orbit for drag gestures.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.4.1] - 2026-08-27

### Added

- **Viewport transform tools:** Blender-style left toolbar (Select / Move / Rotate / Scale). Transforms apply to the whole loaded model, not individual meshes. G / R / S shortcuts switch tools; Ctrl+Z / Ctrl+Shift+Z undo and redo transform history.
- **Custom transform gizmo:** Move, rotate, and scale handles with axis-constrained rotation rings, a view-aligned ring, trackball (center disc or drag on the model), and an axis-colored radius guide during ring drag.
- **Import assume Z-up:** Preferences toggle to rotate Z-up sources to Y-up on import (Rx −90°).

### Changed

- **Preferences → About:** Remove the Project card (author / Open on GitHub). About keeps Updates and License only.
- **Help → Check for Updates…:** When already up to date (or on a dev build / check error), show the same app toast as Preferences → About. Background auto-update checks stay silent.
- **Product page:** Rewrite `docs/index.html` around a local-first model-viewing story and strengthen the visual hierarchy: readable Hero, proof-led Inspect/Capture layouts, GIF-first protected sharing, compact supporting features/themes, connected workflow, and OS-recommended downloads. EN/ZH copy stays within actual feature boundaries; unsigned/Gatekeeper notes remain in Download.
- **User Guide:** Document Tools (Encrypt / Convert / Watermark), Rendered lighting, `.smsh`, Help check-for-updates toast; remove batch Encrypt Models…; About no longer lists author/repository.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.4.0] - 2026-08-21

### Added

- **Add Watermark…:** Tools menu opens a left-dock panel under the tab bar for the active model. Live triplanar preview (orbit/zoom while editing); bake into albedo on export as a GLB/GLTF copy. Text and image stamp modes (image dropzone; near-black keyed to transparent). No custom font upload; toast “Open file” after export.

### Removed

- **Encrypt Models… (batch):** Remove the Tools batch-encrypt entry and related Electron IPC / dialog batch mode.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.6] - 2026-08-21

### Added

- **Convert Format…:** Tools menu entry opens a single-file converter (GLB ↔ GLTF, OBJ → GLB, FBX → GLB) with a click/drop source picker, target format select, optional “open when done”, progress, and a file-saved toast (including skipped-texture hints).

### Fixed

- **Skinned FBX → GLB:** Export via `SkeletonUtils.clone` (and pass clips when present) so Mixamo-style rigs reopen without the GLTFLoader `isBone` error.
- **Embedded FBX textures:** Wait for textures to finish loading before sanitize/export so embedded maps are kept; only confirmed missing/invalid maps are stripped.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.5] - 2026-08-21

### Changed

- **Tools menu:** Add a top-level Tools menu and move Encrypt Model… / Encrypt Models… out of File (Windows/Linux title bar and macOS system menu), so File stays document-focused.
- **Help → Check for Updates…:** Expose the existing updater from Help (User Guide → Check for Updates → About). Preferences keeps its check-for-updates button as a second entry point.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.4] - 2026-08-21

### Fixed

- **Offline icons:** Register missing Material Symbols glyphs in the Iconify offline bundle (`system-update-alt`, `check-circle-outline`, `error-outline`, `folder-open`, `videocam`, `photo-camera`) so the update dialog and related UI no longer show empty icon wells. Add a Vitest check that every `material-symbols:` usage in `src` is registered.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.3] - 2026-08-20

### Added

- **Encrypted models (`.smsh`):** File → Encrypt Model… packs the current local model (and sidecars) into a password-protected container. Recipients open it in SwiftMesh with the shared password. Optional permissions can disable GLB export, video/image recording, and texture/structure inspect; optional expiry and viewport/capture watermark are supported. This is encrypted storage to prevent casual opening and accidental sharing — not DRM.
- **Batch encrypt:** File → Encrypt Models… multi-selects local models, reuses the encrypt dialog (password / permissions / validity), writes `.smsh` beside each source or into a chosen folder, shows progress, and summarizes failures without stopping the whole batch.
- **`.smsh` document icon:** Distinct install icon (`build/smsh.ico` / `smsh.icns`) so Explorer/Finder can tell encrypted files apart from other model associations; the app window icon is unchanged.
- **Window content protection:** While any unlocked `.smsh` tab is open, the main window enables Electron `setContentProtection` to lower OS capture success; it turns off when no `.smsh` tabs remain. Best-effort only — not a hard screen-recording block.
- **Encrypt expiry date:** Use MUI DatePicker with dayjs so the calendar UI follows the app language (English / 中文), not the OS locale.
- **Encrypt validity presets:** Chip choices for 1 / 3 / 7 / 30 days, permanent, or custom date; presets count from encrypt time and store a local YYYY-MM-DD expiry. Chip labels include the calendar date; DRM notes live in tooltips.
- **Encrypt / unlock passphrase UX:** Passphrases stay visible (no show/hide). Encrypt opens with a generated passphrase shown as large monospace text; edit switches to a custom field in place, refresh regenerates and returns to the display. Strength meter removed; encrypt still requires at least 8 non-whitespace characters.
- **Encrypt dialog fields:** Unify password / expiry / watermark to Preferences-style `small` outlined fields with floating labels, and reorder to Password → Optional settings → Permissions.
- **DatePicker field styling:** Theme `MuiPickersOutlinedInput` to match `MuiOutlinedInput` (input background, radius, font size, hover/focus border) so DatePicker fields align with TextField app-wide.
- **Small outlined field density:** Align floating-label font size, line height, padding, and label translate with input text so empty labels sit vertically centered; keep DatePicker on the same metrics.
- **DatePicker open icon:** Shrink calendar (and clear) icons to match TextField adornment `IconButton size="small"` weight (18px inherit).

### Notes

- **Out of scope for `.smsh`:** No online license check or remote revocation (no server). Reduce-mesh export stays preview GLB only — encrypting decimated results is not offered because it cannot match disk OBJ+MTL+texture fidelity of encrypting the original source.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.2] - 2026-08-20

### Added

- **Reduce mesh:** Viewport tool to weld and decimate static meshes with a keep-ratio slider, live triangle/vertex counts, and GLB export. Skinned and morph-target meshes are skipped. Closing the panel restores the original geometry.

### Fixed

- **Reduce mesh export:** Strip runtime `userData` (`__shadingData`, hierarchy ids) before writing GLB so reopening a reduced file keeps a live material and the mesh stays visible.
- **Reduce mesh ratio:** Auto-solve meshoptimizer error from the keep-ratio slider so aggressive targets (e.g. 50%) actually reach the requested triangle count instead of stopping at the old fixed 0.02 cap.
- **Reduce mesh export feedback:** Show a file-saved toast with truncated path, hover for full path, and an Open file action; keep export results out of the reduce panel.
- **Reduce mesh panel:** Restyle Lock UV borders as a settings row with a full-size switch, and show an inline progress bar while exporting.
- **Reduce mesh toolbar:** Use compress for Reduce mesh (shipped in the offline Material Symbols pack so the glyph renders).

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.1] - 2026-08-18

### Added

- **Lighting mode:** Add a new **Rendered** mode that uses embedded model lights, matching Blender-style rendered previews.

### Changed

- **FBX/OBJ material display:** Convert non-PBR Lambert/Phong display materials to PBR for viewport rendering so studio IBL and exposure behave consistently.
- **Scene lighting behavior:** Keep model-authored cameras hidden in display clones; initialize embedded lights off and enable them only in Rendered mode.
- **Lighting UI:** Keep material display modes (wireframe/solid/material) separate from lighting modes, and include Rendered as a first-class lighting option.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.3.0] - 2026-08-14

### Added

- **FBX:** Open local `.fbx` files with texture handling, plus animation clip selection and a playback bar for FBX clips.

### Changed

- **Viewport HUD:** Replace the bottom status bar with a viewport info HUD that shows camera projection, view zoom, and unit scale.
- **Documentation:** Align README, the User Guide, and the product page with current inspect and capture tools, and refresh the demo shots.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.2.15] - 2026-08-13

### Added

- **Viewport camera:** Add a perspective / orthographic toggle, with Fit, zoom, and the NavGizmo working in both projections.
- **Inspect tools:** Add surface annotate and two-point measure on the left toolbar. Hits work on the model, ground plane, or view plane, and overlay lines are not occluded by the mesh.
- **Recording projection:** Add a capture projection option (follow viewport, perspective, or orthographic) used as the default for new recordings.

### Changed

- **Recording prefs:** Recording settings in Preferences apply to all tabs except the per-tab video / images mode; jobs already in progress keep the snapshot from when they started.
- **Image export:** Multi-axis stills ask for one output folder and filename prefix before capture instead of prompting once per axis.
- **Preferences:** Edits stay in a draft until Save; Discard reverts. Language and UI / model themes preview live and restore if the dialog is closed without saving. Reset to defaults uses an in-app confirm, then writes immediately (language is kept).
- **Hierarchy:** Enlarge the filled caret expand controls so they match nearby tree icons.
- **Viewport grid:** Thin the red / green world axes so they sit closer to the grey grid.
- **Empty state:** Enlarge the New tab logo so it balances the SwiftMesh title; the titlebar logo is unchanged.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.2.14] - 2026-08-13

### Changed

- **UI chrome:** Restyle the titlebar, tabs, toolbars, and inspect panels with Minimal-inspired tokens — Public Sans, shared translucent float chrome, and MUI theme overrides — while keeping SwiftMesh orange as the primary accent.
- **Theming:** Apply the new chrome language across swiftmesh / dark / business / night so viewport overlays and panels share the same surface treatment.
- **Recording:** Replace the bottom recording popover with circular FABs (video vs stills) plus a mode-toggle control; recording parameters stay in Preferences, where recording mode is a dropdown.
- **Inspect panels:** Compact hierarchy / textures / materials / geometries search fields, and align the Geometries Meshes column header with cell content.

### Fixed

- **Titlebar:** Keep the Open Recent hover submenu open when moving the pointer into the flyout.

### Unchanged

- **CI releases:** GitHub Actions still builds Windows and macOS on version tags; after both jobs finish, release notes are synced from CHANGELOG onto the GitHub Release.

## [0.2.13] - 2026-08-12

### Fixed

- **macOS updates:** Replace unreliable in-app `electron-updater` install flow with GitHub Releases version checks and a manual DMG download prompt, since unsigned builds cannot update seamlessly.
- **macOS preferences:** Hide the auto-update toggle; users check for updates manually and open the release page from the update dialog.

### Unchanged

- **Windows:** Keeps the existing in-app check, download, and restart install flow.

## [0.2.12] - 2026-08-12

### Added

- **Recording:** Add turntable frame sequence and texture atlas export, including multi-axis capture for batch asset pipelines.

## [0.2.11] - 2026-08-06

### Fixed

- **Recording export:** Use near-lossless MP4 encoding for `maxCompatible` quality so exports retain more detail at the same compatibility target.
- **macOS menus:** Fix invalid nested list markup in the Open Recent submenu so menu rendering stays reliable across macOS versions.

## [0.2.10] - 2026-08-05

### Fixed

- **Viewer:** Auto-normalize centimeter and millimeter model units against the floor grid so imported assets appear at a sensible scale without manual adjustment.

## [0.2.9] - 2026-08-04

### Fixed

- **Recording:** Polish recording settings layout and default export filenames so saved outputs are easier to identify in Finder or Explorer.

## [0.2.8] - 2026-08-04

### Fixed

- **Windows updates:** Pin Windows installer artifact names to a space-free pattern so `electron-updater` can resolve `latest.yml` and download updates reliably.

### Unchanged

- **macOS packaging:** Release artifacts and manual install flow are unaffected by this Windows-only updater fix.

## [0.2.7] - 2026-08-04

### Changed

- **Website:** Add OS-aware download links and dual-platform landing copy on GitHub Pages so visitors reach the right Windows or macOS build faster.

### Fixed

- **Preferences:** Use semantic outline icons in the Preferences navigation sidebar for clearer section recognition.

## [0.2.6] - 2026-08-04

### Changed

- **Updates:** Improve desktop update feedback with clearer status messaging and unified top-of-app toast notifications when checks succeed or fail.
- **Documentation:** Clarify the macOS Gatekeeper “damaged app” workaround for unsigned downloads so first-time installs are less confusing.

### Fixed

- **CI releases:** Disable `electron-builder` publish during local `dist` scripts (`--publish never`) so packaging no longer requires `GH_TOKEN`; release uploads remain handled by GitHub Actions.
- **macOS UI:** Move primary menus to the system menu bar so window traffic lights no longer overlap in-app controls.
- **Recording:** Preserve camera framing after recording stops and refine export progress feedback during encode.

## [0.2.5] - 2026-08-03

### Changed

- **CI releases:** Add macOS dual-arch (`arm64` + `x64`) packaging and GitHub Actions jobs that build Windows and macOS artifacts on each version tag.

### Unchanged

- **In-app behavior:** No desktop UI or viewer changes in this release; this version focuses on release infrastructure.

## [0.2.4] - 2026-08-03

### Fixed

- **Updates:** Render sanitized HTML and Markdown release notes inside the update dialog so GitHub Release bodies display safely and readably before download.

## [0.2.3] - 2026-08-03

### Added

- **Website:** Publish a GitHub Pages product landing page with screenshots and model-theme previews for sharing SwiftMesh outside the desktop app.

### Changed

- **Help:** Open the User Guide from GitHub Pages instead of bundled local HTML so help content can be updated without shipping a new app build.

### Unchanged

- **Desktop packaging:** Existing installs can still use the app offline; only the Help entry point now prefers the online guide.

## [0.2.2] - 2026-08-03

### Added

- **Updates:** Show a confirmation dialog with release notes before downloading an update so users can review changes first.
- **Startup:** Add a launch splash and dark window background to reduce visual flash while the Electron shell initializes.

### Fixed

- **UI chrome:** Make title bar and tab menu dividers visible in dark themes.
- **Help:** Bundle the User Guide via `extraResources` so packaged builds include offline help files when needed.

## [0.2.1] - 2026-08-03

### Added

- **Help:** Add a local HTML User Guide under the Help menu for in-app documentation.

### Changed

- **Documentation:** Rewrite the README and standardize the author name as Somer Tang.

## [0.2.0] - 2026-08-03

### Added

- **Preferences:** Expand settings with session, performance, and About sections for deeper desktop customization.
- **Updates:** Add GitHub Releases auto-update plumbing for packaged builds.

### Changed

- **UI:** Migrate the desktop interface from daisyUI to MUI for a more consistent Material Design experience across dialogs, preferences, and controls.

## [0.1.0] - 2026-07-29

### Added

- **Desktop app:** Initial release of SwiftMesh — open local `.glb`, `.gltf`, and `.obj` files, inspect models in 3D, and record turntable animations.
