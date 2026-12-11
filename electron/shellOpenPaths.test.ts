import { describe, expect, it } from 'vitest'
import { collectModelPathsFromArgv } from './shellOpenPaths'

describe('electron/shellOpenPaths', () => {
  it('filters flags, non-models, and duplicates while resolving quoted and file:// paths', () => {
    const argv = [
      '/usr/local/bin/electron',
      '.',
      '--inspect=9229',
      '/tmp/readme.txt',
      '"/tmp/hero.glb"',
      'file:///tmp/prop.smsh',
      '/tmp/HERO.GLB',
      '/tmp/scene.fbx',
    ]
    const paths = collectModelPathsFromArgv(argv, '/usr/local/bin/electron')
    expect(paths).toEqual(['/tmp/hero.glb', '/tmp/prop.smsh', '/tmp/scene.fbx'])
  })
})
