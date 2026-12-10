import { app } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import type { RecordingQuality } from '../src/desktopTypes'

const require = createRequire(import.meta.url)
const MAX_STDERR_CHARS = 4096

function appendStderrTail(prev: string, chunk: unknown): string {
  const next = prev + String(chunk)
  return next.length > MAX_STDERR_CHARS ? next.slice(-MAX_STDERR_CHARS) : next
}

function ffmpegBinaryName() {
  return process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
}

export function resolveFfmpegPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'ffmpeg', ffmpegBinaryName())
  }

  try {
    const fromPackage = require('ffmpeg-static') as string | null
    if (fromPackage) return fromPackage
  } catch {
    // fall through
  }

  throw new Error('ffmpeg binary not found (dev: install ffmpeg-static; packaged: missing extraResources)')
}

function mp4QualityArgs(quality: RecordingQuality): string[] {
  switch (quality) {
    case 'maxCompatible':
      // Near-lossless; CRF 0 is incompatible with High + yuv420p.
      return ['-preset', 'veryslow', '-crf', '12']
    case 'high':
      return ['-preset', 'slow', '-crf', '17']
    case 'standard':
    default:
      return ['-preset', 'medium', '-crf', '23']
  }
}

function webmQualityArgs(quality: RecordingQuality): string[] {
  switch (quality) {
    case 'maxCompatible':
      return ['-crf', '12', '-b:v', '0']
    case 'high':
      return ['-crf', '18', '-b:v', '0']
    case 'standard':
    default:
      return ['-crf', '30', '-b:v', '0']
  }
}

function mp4CompatibilityArgs(): string[] {
  // Conservative defaults for Windows built-in decoder compatibility.
  return ['-profile:v', 'high', '-level:v', '5.2']
}

export async function convertWebmToMp4(
  webmPath: string,
  mp4Path: string,
  quality: RecordingQuality
): Promise<void> {
  const ffmpegPath = resolveFfmpegPath()
  await fs.access(ffmpegPath)

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      ffmpegPath,
      [
        '-y',
        '-i',
        webmPath,
        '-c:v',
        'libx264',
        ...mp4QualityArgs(quality),
        ...mp4CompatibilityArgs(),
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-an',
        mp4Path,
      ],
      { windowsHide: true }
    )

    let stderr = ''
    child.stderr.on('data', chunk => {
      stderr = appendStderrTail(stderr, chunk)
    })
    child.on('error', error => reject(error))
    child.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-800)}`))
    })
  })
}

function runFfmpegWithProgress(
  ffmpegPath: string,
  args: string[],
  totalFrames: number,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { windowsHide: true })

    let stderr = ''
    child.stderr.on('data', (chunk: Buffer) => {
      const text = String(chunk)
      stderr = appendStderrTail(stderr, text)
      if (onProgress && totalFrames > 0) {
        const match = /frame=\s*(\d+)/.exec(text)
        if (match) {
          const done = parseInt(match[1], 10)
          onProgress(Math.min(100, Math.round((done / totalFrames) * 100)))
        }
      }
    })
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) {
        onProgress?.(100)
        resolve()
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-800)}`))
      }
    })
  })
}

type EncodePngFramesOptions = {
  framesDir: string
  fps: number
  frameCount: number
  quality: RecordingQuality
  outputPath: string
  onProgress?: (percent: number) => void
}

async function encodePngFrames(
  options: EncodePngFramesOptions & { codecArgs: string[] }
): Promise<void> {
  const ffmpegPath = resolveFfmpegPath()
  await fs.access(ffmpegPath)
  const inputPattern = path.join(options.framesDir, 'frame_%06d.png')

  await runFfmpegWithProgress(
    ffmpegPath,
    [
      '-y',
      '-framerate',
      String(options.fps),
      '-start_number',
      '0',
      '-i',
      inputPattern,
      '-frames:v',
      String(options.frameCount),
      ...options.codecArgs,
      '-pix_fmt',
      'yuv420p',
      '-an',
      options.outputPath,
    ],
    options.frameCount,
    options.onProgress
  )
}

export async function encodePngFramesToMp4(options: EncodePngFramesOptions): Promise<void> {
  return encodePngFrames({
    ...options,
    codecArgs: [
      '-c:v',
      'libx264',
      ...mp4QualityArgs(options.quality),
      ...mp4CompatibilityArgs(),
      '-movflags',
      '+faststart',
    ],
  })
}

export async function encodePngFramesToWebm(options: EncodePngFramesOptions): Promise<void> {
  return encodePngFrames({
    ...options,
    codecArgs: ['-c:v', 'libvpx-vp9', ...webmQualityArgs(options.quality)],
  })
}

export async function verifyEncodedVideo(
  filePath: string,
  minBytes = 16 * 1024
): Promise<void> {
  const stat = await fs.stat(filePath)
  if (stat.size < minBytes) {
    throw new Error(`Encoded video looks too small (${stat.size} bytes): ${path.basename(filePath)}`)
  }

  const ffmpegPath = resolveFfmpegPath()
  await fs.access(ffmpegPath)

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      ffmpegPath,
      ['-v', 'error', '-i', filePath, '-f', 'null', '-'],
      { windowsHide: true }
    )
    let stderr = ''
    child.stderr.on('data', chunk => {
      stderr = appendStderrTail(stderr, chunk)
    })
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(`Encoded video verification failed (${path.basename(filePath)}): ${stderr.slice(-800)}`))
    })
  })
}
