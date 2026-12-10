import { describe, expect, it } from 'vitest'
import {
  asAbsolutePath,
  asAllowedDefaultAppExt,
  asBinary,
  asBoundedText,
  asDefaultName,
  asOptionalAbsolutePath,
  asRecordingImagesOptions,
  asWatchedPaths,
  isExecutableLikePath,
  isHttpUrl,
  isRecordingExportFormat,
  isRecordingQuality,
  isRecordingSessionFormat,
  isSafeOpenFileExtension,
  isUrlWithinAppBase,
  isValidFps,
  isValidFrameCount,
  isValidFrameIndex,
  isWindowMenuAction,
  MAX_RECORDING_FRAMES,
  MAX_WATCHED_MODEL_PATHS,
} from './ipcValidation'

describe('electron/ipcValidation', () => {
  it('validates absolute and optional paths safely', () => {
    expect(asAbsolutePath('/tmp/model.glb')).toBe('/tmp/model.glb')
    expect(asAbsolutePath('relative/model.glb')).toBeNull()
    expect(asAbsolutePath('/tmp/bad\0path.glb')).toBeNull()
    expect(asAbsolutePath('')).toBeNull()
    expect(asAbsolutePath(123)).toBeNull()

    expect(asOptionalAbsolutePath(undefined)).toBe('')
    expect(asOptionalAbsolutePath('')).toBe('')
    expect(asOptionalAbsolutePath('   ')).toBe('')
    expect(asOptionalAbsolutePath('/tmp/out')).toBe('/tmp/out')
    expect(asOptionalAbsolutePath('relative/out')).toBeNull()
  })

  it('rejects executable extensions and allows only safe openable extensions', () => {
    expect(isExecutableLikePath('/tmp/run.sh')).toBe(true)
    expect(isExecutableLikePath('/tmp/evil.exe')).toBe(true)
    expect(isExecutableLikePath('/Applications/Calc.app')).toBe(true)
    expect(isExecutableLikePath('/tmp/video.mp4')).toBe(false)

    expect(isSafeOpenFileExtension('/tmp/video.mp4')).toBe(true)
    expect(isSafeOpenFileExtension('/tmp/atlas.png')).toBe(true)
    expect(isSafeOpenFileExtension('/tmp/model.glb')).toBe(true)
    expect(isSafeOpenFileExtension('/tmp/script.sh')).toBe(false)
    expect(isSafeOpenFileExtension('/tmp/readme.txt')).toBe(false)
    expect(isSafeOpenFileExtension('/tmp/noext')).toBe(false)
  })

  it('validates app base URLs and http(s) URLs', () => {
    expect(isUrlWithinAppBase('http://localhost:5174/index.html', 'http://localhost:5174')).toBe(true)
    expect(isUrlWithinAppBase('https://evil.example/index.html', 'http://localhost:5174')).toBe(false)
    expect(
      isUrlWithinAppBase('file:///app/dist/index.html', 'file:///app/dist')
    ).toBe(true)
    expect(
      isUrlWithinAppBase('file:///etc/passwd', 'file:///app/dist')
    ).toBe(false)
    expect(isUrlWithinAppBase('not-a-url', 'file:///app/dist')).toBe(false)

    expect(isHttpUrl('https://github.com/somertang/swiftmesh')).toBe(true)
    expect(isHttpUrl('http://localhost:5174')).toBe(true)
    expect(isHttpUrl('file:///etc/passwd')).toBe(false)
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
  })

  it('validates recording enums, fps, frame bounds, and binary sizes', () => {
    expect(isRecordingExportFormat('mp4')).toBe(true)
    expect(isRecordingExportFormat('images')).toBe(false)
    expect(isRecordingSessionFormat('images')).toBe(true)
    expect(isRecordingSessionFormat('avi')).toBe(false)
    expect(isRecordingQuality('high')).toBe(true)
    expect(isRecordingQuality('ultra')).toBe(false)
    expect(isWindowMenuAction('reload')).toBe(true)
    expect(isWindowMenuAction('exec')).toBe(false)

    expect(isValidFps(60)).toBe(true)
    expect(isValidFps(0)).toBe(false)
    expect(isValidFps(241)).toBe(false)
    expect(isValidFps(Number.NaN)).toBe(false)

    expect(isValidFrameIndex(0)).toBe(true)
    expect(isValidFrameIndex(-1)).toBe(false)
    expect(isValidFrameIndex(MAX_RECORDING_FRAMES)).toBe(false)
    expect(isValidFrameCount(1)).toBe(true)
    expect(isValidFrameCount(0)).toBe(false)
    expect(isValidFrameCount(MAX_RECORDING_FRAMES + 1)).toBe(false)

    const buf = new Uint8Array([1, 2, 3]).buffer
    expect(asBinary(buf, 10)?.byteLength).toBe(3)
    expect(asBinary(buf, 2)).toBeNull()
    expect(asBinary(new ArrayBuffer(0), 10)).toBeNull()
    expect(asBinary('not-binary', 10)).toBeNull()
  })

  it('validates recording images options', () => {
    const valid = {
      exportSequence: true,
      exportAtlas: false,
      exportBackground: true,
      imageFormat: 'png',
      imageQuality: 92,
      sequencePackage: 'folder',
    }
    expect(asRecordingImagesOptions(valid)).toEqual(valid)
    expect(asRecordingImagesOptions({ ...valid, exportSequence: false })).toBeNull()
    expect(asRecordingImagesOptions({ ...valid, imageFormat: 'bmp' })).toBeNull()
    expect(asRecordingImagesOptions({ ...valid, imageQuality: 101 })).toBeNull()
  })

  it('caps watched paths and validates bounded helpers', () => {
    const many = Array.from({ length: MAX_WATCHED_MODEL_PATHS + 10 }, (_, i) => `/tmp/m${i}.glb`)
    const out = asWatchedPaths([...many, 'relative.glb', '/tmp/m0.glb'])
    expect(out.length).toBe(MAX_WATCHED_MODEL_PATHS)

    expect(asBoundedText('abc', 5)).toBe('abc')
    expect(asBoundedText('abcdef', 5)).toBeNull()
    expect(asDefaultName('', 'fallback')).toBe('fallback')
    expect(asAllowedDefaultAppExt('.GLB')).toBe('glb')
    expect(asAllowedDefaultAppExt('exe')).toBeUndefined()
  })
})
