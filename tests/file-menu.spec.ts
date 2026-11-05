// File gesture helpers: the takeover row must resolve a recorded argument path
// exactly like the stock file-bearing rows (live working directory first, the
// Session directory snapshot second), and pass absolute paths through.
import { describe, expect, it } from 'vitest'
import { filePathInject, resolveWorkspacePath } from '../src/client/file-menu.ts'

describe('resolveWorkspacePath', () => {
  it('joins a relative path to a POSIX workspace root', () => {
    expect(resolveWorkspacePath('/work/project', 'src/a.ts')).toBe('/work/project/src/a.ts')
    expect(resolveWorkspacePath('/work/project/', './src/a.ts')).toBe('/work/project/src/a.ts')
  })

  it('joins with the root spelling of a Windows workspace', () => {
    expect(resolveWorkspacePath('C:\\work\\project', 'src\\a.ts')).toBe('C:\\work\\project\\src\\a.ts')
    // A drive-letter root written with forward slashes keeps that separator.
    expect(resolveWorkspacePath('C:/work/project', 'src/a.ts')).toBe('C:/work/project/src/a.ts')
    expect(resolveWorkspacePath('\\\\server\\share', 'src/a.ts')).toBe('\\\\server\\share\\src/a.ts')
  })

  it('passes absolute paths through and leaves a relative path alone without a root', () => {
    expect(resolveWorkspacePath('/work', '/etc/hosts')).toBe('/etc/hosts')
    expect(resolveWorkspacePath('/work', 'D:/repo/a.ts')).toBe('D:/repo/a.ts')
    expect(resolveWorkspacePath(undefined, 'src/a.ts')).toBe('src/a.ts')
    expect(resolveWorkspacePath('', 'src/a.ts')).toBe('src/a.ts')
  })
})

/** Minimal Session directory double: the two reads the resolver performs. */
function sessions(cwd: string | undefined, workingDirectory: unknown): Parameters<typeof filePathInject>[0] {
  return {
    sessions: {
      list: { getSnapshot: () => ({ byId: cwd === undefined ? {} : { s1: { cwd } } }) },
      binding: (sessionId: string) => sessionId === 's1'
        ? { session: { projections: { faceOf: () => ({ getSnapshot: () => workingDirectory }) } } }
        : undefined,
    },
  } as unknown as Parameters<typeof filePathInject>[0]
}

describe('filePathInject', () => {
  it('resolves against the live working directory before the directory snapshot', () => {
    const injected = filePathInject(sessions('/work', '/work/moved'))('s1' as never)
    expect(injected.resolveFilePath('src/a.ts')).toBe('/work/moved/src/a.ts')
  })

  it('falls back to the Session cwd while the projection is absent', () => {
    const injected = filePathInject(sessions('/work', null))('s1' as never)
    expect(injected.resolveFilePath('src/a.ts')).toBe('/work/src/a.ts')
  })

  it('leaves a path unchanged when the Session is unknown', () => {
    const injected = filePathInject(sessions(undefined, undefined))('missing' as never)
    expect(injected.resolveFilePath('src/a.ts')).toBe('src/a.ts')
  })
})
