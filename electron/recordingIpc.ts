import { dialog, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { constants as fsConstants } from 'node:fs'
import fs from 'node:fs/promises'
import crypto from 'node:crypto'
import path from 'node:path'
import {
  convertWebmToMp4,
  encodePngFramesToMp4,
  encodePngFramesToWebm,
  verifyEncodedVideo,
} from './ffmpeg'
import { finishImagesExport } from './recordingImages'
import { needsExportMask } from '../src/lib/recordingPresets'
import type {
  AppendRecordingFramePayload,
  FinishRecordingSessionPayload,
  RecordingExportFormat,
  RecordingImagesOptions,
  RecordingQuality,
  RecordingSessionFormat,
  SaveRecordingPayload,
  StartRecordingSessionPayload,
} from '../src/desktopTypes'
import type { MessageKey } from '../src/i18n/messages'
import { authorizeProtectedAction } from './modelFiles'
import { IPC_EVENT, IPC_INVOKE } from './ipcChannels'
import {
  asAbsolutePath,
  asBinary,
  asBoundedText,
  asDefaultName,
  asOptionalAbsolutePath,
  asRecordingImagesOptions,
  isRecordingExportFormat,
  isRecordingQuality,
  isRecordingSessionFormat,
  isValidFps,
  isValidFrameCount,
  isValidFrameIndex,
  MAX_FRAME_BYTES,
  MAX_RECORDING_BLOB_BYTES,
  MAX_RECORDING_FRAMES,
  MAX_RECORDING_SESSIONS,
} from './ipcValidation'

type RecordingSession = {
  senderId: number
  tempDir: string
  framesDir: string
  /** Grayscale mask PNGs (JPEG + no background). */
  masksDir?: string
  defaultName: string
  format: RecordingSessionFormat
  quality: RecordingQuality
  fps: number
  images?: RecordingImagesOptions
  receivedFrames: number
}

const recordingSessions = new Map<string, RecordingSession>()

async function abortRecordingSessionById(sessionId: string): Promise<void> {
  const session = recordingSessions.get(sessionId)
  if (!session) return
  recordingSessions.delete(sessionId)
  await fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
}

export function cleanupAllRecordingSessions(): void {
  for (const sessionId of [...recordingSessions.keys()]) {
    void abortRecordingSessionById(sessionId)
  }
}

function stripVideoExtension(name: string) {
  return name.replace(/\.(webm|mp4)$/i, '')
}

function sanitizeRecordingStem(name: string) {
  const cleaned = name
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || 'turntable'
}

function buildRecordingStem(defaultName: string) {
  return sanitizeRecordingStem(stripVideoExtension(defaultName) || 'turntable')
}

async function isWritableDirectory(dir: string) {
  try {
    const st = await fs.stat(dir)
    if (!st.isDirectory()) return false
    await fs.access(dir, fsConstants.W_OK)
    return true
  } catch {
    return false
  }
}

async function allocateUniqueFilePath(dir: string, stem: string, ext: string) {
  let candidate = path.join(dir, `${stem}.${ext}`)
  let suffix = 1
  for (;;) {
    try {
      await fs.access(candidate)
      candidate = path.join(dir, `${stem}_${suffix}.${ext}`)
      suffix += 1
    } catch {
      return candidate
    }
  }
}

async function allocateUniqueStem(dir: string, stem: string): Promise<string> {
  let candidate = stem
  let suffix = 1
  for (;;) {
    const framesDir = path.join(dir, `${candidate}_frames`)
    const framesZip = path.join(dir, `${candidate}_frames.zip`)
    const atlasProbe = path.join(dir, `${candidate}_atlas_01.png`)
    const atlasProbeJpg = path.join(dir, `${candidate}_atlas_01.jpg`)
    const atlasProbeWebp = path.join(dir, `${candidate}_atlas_01.webp`)
    const atlasMaskProbe = path.join(dir, `${candidate}_atlas_01_mask.png`)
    try {
      await Promise.any([
        fs.access(framesDir),
        fs.access(framesZip),
        fs.access(atlasProbe),
        fs.access(atlasProbeJpg),
        fs.access(atlasProbeWebp),
        fs.access(atlasMaskProbe),
      ])
      candidate = `${stem}_${suffix}`
      suffix += 1
    } catch {
      return candidate
    }
  }
}

export type RecordingIpcDeps = {
  getMainWindow: () => BrowserWindow | null
  resolveTempRoot: () => Promise<string>
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
  handleMainIpc: <Args extends unknown[], Result>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: Args) => Promise<Result> | Result
  ) => void
}

export function registerRecordingIpcHandlers(deps: RecordingIpcDeps): void {
  const { getMainWindow, resolveTempRoot, t, handleMainIpc } = deps

  async function resolveExplicitOutputDir(
    win: BrowserWindow,
    rawOutputDir: string | undefined
  ): Promise<{ dir: string; valid: boolean }> {
    const outputDir = typeof rawOutputDir === 'string' ? rawOutputDir.trim() : ''
    if (!outputDir) return { dir: '', valid: false }
    if (await isWritableDirectory(outputDir)) {
      return { dir: outputDir, valid: true }
    }
    await dialog.showMessageBox(win, {
      type: 'warning',
      title: t('record.outputDir.invalidTitle'),
      message: t('record.outputDir.invalidMessage'),
      detail: outputDir,
      buttons: [t('common.ok')],
      defaultId: 0,
    })
    return { dir: outputDir, valid: false }
  }

  async function resolveRecordingSavePath(options: {
    defaultName: string
    format: RecordingExportFormat
    outputDir?: string
  }): Promise<string | null> {
    const win = getMainWindow()
    if (!win) return null

    const stem = buildRecordingStem(options.defaultName)
    const defaultExt = options.format === 'webm' ? 'webm' : 'mp4'
    const filters =
      options.format === 'webm'
        ? [{ name: 'WebM Video', extensions: ['webm'] }]
        : options.format === 'mp4'
          ? [{ name: 'MP4 Video', extensions: ['mp4'] }]
          : [{ name: 'MP4 + WebM', extensions: ['mp4'] }]

    const { dir: outputDir, valid } = await resolveExplicitOutputDir(win, options.outputDir)
    if (valid) {
      return allocateUniqueFilePath(outputDir, stem, defaultExt)
    }

    const result = await dialog.showSaveDialog(win, {
      title: t('record.saveDialogTitle'),
      defaultPath: outputDir
        ? path.join(outputDir, `${stem}.${defaultExt}`)
        : `${stem}.${defaultExt}`,
      filters,
    })
    if (result.canceled || !result.filePath) return null
    return result.filePath
  }

  async function resolveImagesOutputBase(options: {
    defaultName: string
    outputDir?: string
  }): Promise<{ dir: string; stem: string } | null> {
    const win = getMainWindow()
    if (!win) return null

    const baseStem = buildRecordingStem(options.defaultName)
    const { dir: outputDir, valid } = await resolveExplicitOutputDir(win, options.outputDir)
    if (valid) {
      const stem = await allocateUniqueStem(outputDir, baseStem)
      return { dir: outputDir, stem }
    }

    const result = await dialog.showSaveDialog(win, {
      title: t('record.saveDialogTitle'),
      defaultPath: outputDir ? path.join(outputDir, baseStem) : baseStem,
      filters: [{ name: 'Images export', extensions: ['*'] }],
    })
    if (result.canceled || !result.filePath) return null

    const chosen = result.filePath
    const dir = path.dirname(chosen)
    const rawStem = sanitizeRecordingStem(
      path.basename(chosen).replace(/\.[^.]+$/, '') || baseStem
    )
    const stem = await allocateUniqueStem(dir, rawStem || baseStem)
    return { dir, stem }
  }

  async function saveRecordingFiles(
    webmData: ArrayBuffer,
    format: RecordingExportFormat,
    quality: RecordingQuality,
    chosenPath: string
  ): Promise<string[]> {
    const stemPath = stripVideoExtension(chosenPath)
    const webmPath = `${stemPath}.webm`
    const mp4Path = `${stemPath}.mp4`
    const written: string[] = []
    const tempDir = await fs.mkdtemp(path.join(await resolveTempRoot(), 'swiftmesh-rec-'))
    const tempWebm = path.join(tempDir, 'recording.webm')

    try {
      await fs.writeFile(tempWebm, Buffer.from(webmData))

      if (format === 'webm' || format === 'both') {
        await fs.copyFile(tempWebm, webmPath)
        await verifyEncodedVideo(webmPath, 16 * 1024)
        written.push(webmPath)
      }

      if (format === 'mp4' || format === 'both') {
        await convertWebmToMp4(tempWebm, mp4Path, quality)
        await verifyEncodedVideo(mp4Path, 24 * 1024)
        written.push(mp4Path)
      }
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
    }

    return written
  }

  handleMainIpc(
    IPC_INVOKE.startRecordingSession,
    async (event, payload: StartRecordingSessionPayload) => {
      if (!getMainWindow()) return { ok: false as const, reason: 'No window' }
      if (!payload || typeof payload !== 'object') {
        return { ok: false as const, reason: 'Invalid recording payload.' }
      }
      if (recordingSessions.size >= MAX_RECORDING_SESSIONS) {
        return { ok: false as const, reason: 'Too many active recording sessions.' }
      }
      if (!isRecordingSessionFormat(payload.format)) {
        return { ok: false as const, reason: 'Invalid recording format.' }
      }
      if (!isRecordingQuality(payload.quality)) {
        return { ok: false as const, reason: 'Invalid recording quality.' }
      }
      if (!isValidFps(payload.fps)) {
        return { ok: false as const, reason: 'Invalid recording FPS.' }
      }
      const sourcePath = asOptionalAbsolutePath(payload.sourcePath)
      if (sourcePath === null) {
        return { ok: false as const, reason: 'Invalid source path.' }
      }
      const defaultName = asDefaultName(payload.defaultName, 'turntable')

      let validatedImages: RecordingImagesOptions | undefined
      if (payload.format === 'images') {
        const denied = authorizeProtectedAction(
          payload.protectedSessionId,
          p => p.allowRecordImages
        )
        if (denied) return { ok: false as const, reason: denied }

        const images = asRecordingImagesOptions(payload.images)
        if (!images) {
          return { ok: false as const, reason: 'Invalid images export options.' }
        }
        validatedImages = images
      } else {
        const denied = authorizeProtectedAction(
          payload.protectedSessionId,
          p => p.allowRecordVideo
        )
        if (denied) return { ok: false as const, reason: denied }
      }

      const sessionId = crypto.randomUUID()
      const tempDir = await fs.mkdtemp(path.join(await resolveTempRoot(), 'swiftmesh-frames-'))
      const framesDir = path.join(tempDir, 'frames')
      await fs.mkdir(framesDir, { recursive: true })

      const wantsMask =
        payload.format === 'images' &&
        validatedImages != null &&
        needsExportMask({
          imageFormat: validatedImages.imageFormat,
          exportBackground: validatedImages.exportBackground,
          jpegNoBgMode: validatedImages.jpegNoBgMode,
        })
      const masksDir = wantsMask ? path.join(tempDir, 'masks') : undefined
      if (masksDir) {
        await fs.mkdir(masksDir, { recursive: true })
      }

      recordingSessions.set(sessionId, {
        senderId: event.sender.id,
        tempDir,
        framesDir,
        masksDir,
        defaultName,
        format: payload.format,
        quality: payload.quality,
        fps: payload.fps,
        images: validatedImages,
        receivedFrames: 0,
      })

      return { ok: true as const, sessionId }
    }
  )

  handleMainIpc(
    IPC_INVOKE.appendRecordingFrame,
    async (event, payload: AppendRecordingFramePayload) => {
      if (!payload || typeof payload !== 'object' || typeof payload.sessionId !== 'string') {
        throw new Error('Invalid frame payload')
      }
      const session = recordingSessions.get(payload.sessionId)
      if (!session || session.senderId !== event.sender.id) {
        throw new Error('Unknown recording session')
      }
      if (!isValidFrameIndex(payload.index)) {
        throw new Error(`Invalid frame index: ${String(payload.index)}`)
      }
      if (session.receivedFrames >= MAX_RECORDING_FRAMES) {
        throw new Error('Recording frame limit exceeded')
      }
      const frameBytes = asBinary(payload.data, MAX_FRAME_BYTES)
      if (!frameBytes) {
        throw new Error('Invalid frame data')
      }

      const indexStr = String(payload.index).padStart(6, '0')
      const framePath = path.join(session.framesDir, `frame_${indexStr}.png`)
      await fs.writeFile(framePath, frameBytes)
      if (payload.maskData !== undefined && session.masksDir) {
        const maskBytes = asBinary(payload.maskData, MAX_FRAME_BYTES)
        if (!maskBytes) {
          throw new Error('Invalid mask frame data')
        }
        const maskPath = path.join(session.masksDir, `frame_${indexStr}_mask.png`)
        await fs.writeFile(maskPath, maskBytes)
      }
      session.receivedFrames += 1
    }
  )

  handleMainIpc(IPC_INVOKE.abortRecordingSession, async (event, sessionId: string) => {
    if (typeof sessionId !== 'string' || !sessionId) return
    const session = recordingSessions.get(sessionId)
    if (!session || session.senderId !== event.sender.id) return
    await abortRecordingSessionById(sessionId)
  })

  handleMainIpc(
    IPC_INVOKE.finishRecordingSession,
    async (event, payload: FinishRecordingSessionPayload) => {
      const win = getMainWindow()
      if (!win) return { ok: false as const, reason: 'No window' }
      if (!payload || typeof payload !== 'object' || typeof payload.sessionId !== 'string') {
        return { ok: false as const, reason: 'Invalid finish payload.' }
      }

      const session = recordingSessions.get(payload.sessionId)
      if (!session || session.senderId !== event.sender.id) {
        return { ok: false as const, reason: 'Unknown recording session' }
      }

      try {
        const { tempDir, framesDir, defaultName, format, quality, fps, images } = session
        const outputFps = typeof payload.fps === 'number' && payload.fps > 0 ? payload.fps : fps
        if (!isValidFps(outputFps)) {
          return { ok: false as const, reason: 'Invalid recording FPS.' }
        }
        if (!isValidFrameCount(payload.frameCount)) {
          return { ok: false as const, reason: 'No frames captured; recording failed.' }
        }
        const outputDir = asOptionalAbsolutePath(payload.outputDir)
        if (outputDir === null) {
          return { ok: false as const, reason: 'Invalid output directory.' }
        }

        const sendProgress = (stage: string, percent: number) => {
          getMainWindow()?.webContents.send(IPC_EVENT.exportProgress, { stage, percent })
        }

        if (format === 'images') {
          if (!images) {
            return { ok: false as const, reason: 'Missing images export options.' }
          }
          const base = await resolveImagesOutputBase({
            defaultName,
            outputDir: outputDir || undefined,
          })
          if (!base) {
            return { ok: false as const, reason: 'canceled' }
          }

          const result = await finishImagesExport({
            framesDir,
            masksDir: session.masksDir,
            frameCount: payload.frameCount,
            outputDir: base.dir,
            stem: base.stem,
            images,
            onProgress: sendProgress,
          })
          return { ok: true as const, path: result.primaryPath, paths: result.paths }
        }

        const mp4Temp = path.join(tempDir, 'out.mp4')
        const webmTemp = path.join(tempDir, 'out.webm')

        const encodeBoth = format === 'both'
        if (format === 'mp4' || encodeBoth) {
          sendProgress('Encoding MP4…', 0)
          await encodePngFramesToMp4({
            framesDir,
            fps: outputFps,
            frameCount: payload.frameCount,
            quality,
            outputPath: mp4Temp,
            onProgress: pct =>
              sendProgress('Encoding MP4…', encodeBoth ? Math.round(pct / 2) : pct),
          })
          await verifyEncodedVideo(mp4Temp, 24 * 1024)
        }
        if (format === 'webm' || encodeBoth) {
          sendProgress('Encoding WebM…', encodeBoth ? 50 : 0)
          await encodePngFramesToWebm({
            framesDir,
            fps: outputFps,
            frameCount: payload.frameCount,
            quality,
            outputPath: webmTemp,
            onProgress: pct =>
              sendProgress('Encoding WebM…', encodeBoth ? 50 + Math.round(pct / 2) : pct),
          })
          await verifyEncodedVideo(webmTemp, 16 * 1024)
        }
        sendProgress('Done', 100)

        const chosenPath = await resolveRecordingSavePath({
          defaultName,
          format,
          outputDir: outputDir || undefined,
        })
        if (!chosenPath) {
          return { ok: false as const, reason: 'canceled' }
        }

        if (format === 'mp4') {
          await fs.copyFile(mp4Temp, chosenPath)
          return { ok: true as const, path: chosenPath, paths: [chosenPath] }
        }

        if (format === 'webm') {
          await fs.copyFile(webmTemp, chosenPath)
          return { ok: true as const, path: chosenPath, paths: [chosenPath] }
        }

        const outStem = stripVideoExtension(chosenPath)
        const outMp4 = `${outStem}.mp4`
        const outWebm = `${outStem}.webm`
        await fs.copyFile(mp4Temp, outMp4)
        await fs.copyFile(webmTemp, outWebm)
        return { ok: true as const, path: outMp4, paths: [outMp4, outWebm] }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        return { ok: false as const, reason }
      } finally {
        recordingSessions.delete(payload.sessionId)
        await fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
      }
    }
  )

  handleMainIpc(
    IPC_INVOKE.saveRecording,
    async (_event, payload: SaveRecordingPayload) => {
      if (!getMainWindow()) return { ok: false as const, reason: 'No window' }
      if (!payload || typeof payload !== 'object') {
        return { ok: false as const, reason: 'Invalid recording payload.' }
      }
      if (!isRecordingExportFormat(payload.format)) {
        return { ok: false as const, reason: 'Invalid recording format.' }
      }
      if (!isRecordingQuality(payload.quality)) {
        return { ok: false as const, reason: 'Invalid recording quality.' }
      }
      const sourcePath = asOptionalAbsolutePath(payload.sourcePath)
      if (sourcePath === null) {
        return { ok: false as const, reason: 'Invalid source path.' }
      }
      const outputDir = asOptionalAbsolutePath(payload.outputDir)
      if (outputDir === null) {
        return { ok: false as const, reason: 'Invalid output directory.' }
      }
      const rawBytes = asBinary(payload.data, MAX_RECORDING_BLOB_BYTES)
      if (!rawBytes) {
        return { ok: false as const, reason: 'Invalid recording data.' }
      }
      const denied = authorizeProtectedAction(
        payload.protectedSessionId,
        p => p.allowRecordVideo
      )
      if (denied) return { ok: false as const, reason: denied }

      const format = payload.format
      const chosenPath = await resolveRecordingSavePath({
        defaultName: asDefaultName(payload.defaultName, 'turntable'),
        format,
        outputDir: outputDir || undefined,
      })
      if (!chosenPath) {
        return { ok: false as const, reason: 'canceled' }
      }

      try {
        const arrayBuf = rawBytes.buffer.slice(
          rawBytes.byteOffset,
          rawBytes.byteOffset + rawBytes.byteLength
        ) as ArrayBuffer
        const paths = await saveRecordingFiles(arrayBuf, format, payload.quality, chosenPath)
        const primary = paths.find(p => p.endsWith('.mp4')) ?? paths[0]!
        return { ok: true as const, path: primary, paths }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        return { ok: false as const, reason }
      }
    }
  )

  handleMainIpc(
    IPC_INVOKE.pickImagesOutputBase,
    async (_event, payload: { defaultName?: string; outputDir?: string }) => {
      const defaultName = asDefaultName(payload?.defaultName, 'export')
      const outputDir = asOptionalAbsolutePath(payload?.outputDir)
      if (outputDir === null) return null
      return resolveImagesOutputBase({ defaultName, outputDir })
    }
  )

  handleMainIpc(IPC_INVOKE.chooseRecordingOutputDir, async () => {
    const win = getMainWindow()
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: t('record.outputDir.chooseTitle'),
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })

  handleMainIpc(
    IPC_INVOKE.writeRecordingManifest,
    async (
      _event,
      payload: { outputDir: string; fileName: string; json: string }
    ): Promise<{ ok: true; path: string } | { ok: false; reason: string }> => {
      const outputDir = asAbsolutePath(payload?.outputDir)
      const fileName = typeof payload?.fileName === 'string' ? payload.fileName.trim() : ''
      const json = asBoundedText(payload?.json, 4 * 1024 * 1024)
      if (!outputDir || !(await isWritableDirectory(outputDir))) {
        return { ok: false as const, reason: 'Invalid output directory' }
      }
      if (!fileName || fileName.includes('..') || /[<>:"/\\|?*]/.test(fileName)) {
        return { ok: false as const, reason: 'Invalid manifest file name' }
      }
      if (!fileName.toLowerCase().endsWith('.json')) {
        return { ok: false as const, reason: 'Manifest must be a .json file' }
      }
      if (json === null) {
        return { ok: false as const, reason: 'Invalid JSON payload' }
      }
      try {
        JSON.parse(json)
      } catch {
        return { ok: false as const, reason: 'Invalid JSON payload' }
      }
      const outPath = path.join(outputDir, fileName)
      await fs.writeFile(outPath, json, 'utf8')
      return { ok: true as const, path: outPath }
    }
  )
}
