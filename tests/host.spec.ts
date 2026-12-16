// Host half: the per-agent shadow definitions that add file-anchored start
// lines to the durable diff metadata for edit/write/apply_patch.
import { describe, expect, it } from 'vitest'
import { apply } from '../src/index.ts'

/** The slice of a shadowed definition this spec reads. */
interface RegisteredDefinition {
  name: string
  output: {
    presentationMeta?: (args: unknown, value: unknown) => unknown
  }
}

/** Run the host plugin's agent/created wiring against a stub context. */
function captureRegistered(): RegisteredDefinition[] {
  let created: ((payload: { agent: unknown }) => void) | undefined
  const ctx = {
    on: (event: string, listener: (payload: { agent: unknown }) => void) => {
      if (event === 'agent/created') created = listener
      return () => {}
    },
    effect: (callback: () => () => void) => {
      callback()
      return () => {}
    },
  }
  apply(ctx as unknown as Parameters<typeof apply>[0])

  const registered: RegisteredDefinition[] = []
  const originals = new Map<string, RegisteredDefinition>()
  const original = (name: string): RegisteredDefinition => {
    let definition = originals.get(name)
    if (definition === undefined) {
      definition = { name, output: { presentationMeta: () => ({ diffs: [] }) } }
      originals.set(name, definition)
    }
    return definition
  }
  const agent = {
    ctx: {
      tools: {
        get: (name: string) => original(name),
        register: (definition: RegisteredDefinition) => {
          registered.push(definition)
          return () => {}
        },
      },
      effect: (callback: () => () => void) => {
        callback()
        return () => {}
      },
    },
  }
  created?.({ agent })
  return registered
}

type PatchMeta = {
  diffs: Array<Record<string, unknown>>
  stopped: boolean
}

function metaOf(definition: RegisteredDefinition, value: unknown): PatchMeta {
  return definition.output.presentationMeta?.({}, value) as PatchMeta
}

describe('host shadow definitions', () => {
  it('registers edit, write, and apply_patch into the agent layer', () => {
    expect(captureRegistered().map(definition => definition.name)).toEqual(['edit', 'write', 'apply_patch'])
  })

  it('stamps file-anchored start lines onto apply_patch update hunks', () => {
    const definition = captureRegistered().find(item => item.name === 'apply_patch')!
    const meta = metaOf(definition, {
      phase: 'commit',
      cancelled: false,
      operations: [{
        index: 0,
        kind: 'update',
        path: 'a.ts',
        patchLine: 2,
        status: 'completed',
        changes: [{ path: 'a.ts', before: 'a\nb\nc\nd\ne\n', after: 'a\nB\nc\nd\ne\n' }],
      }],
      affectedPaths: ['a.ts'],
    })
    expect(meta.stopped).toBe(false)
    expect(meta.diffs).toHaveLength(1)
    expect(meta.diffs[0]).toMatchObject({
      path: 'a.ts',
      oldText: 'a\nb\nc\nd\ne',
      newText: 'a\nB\nc\nd\ne',
      oldStart: 1,
      newStart: 1,
    })
  })

  it('keeps the core behavior for creations and deletions', () => {
    const definition = captureRegistered().find(item => item.name === 'apply_patch')!
    const meta = metaOf(definition, {
      phase: 'commit',
      cancelled: false,
      operations: [
        {
          index: 0,
          kind: 'add',
          path: 'new.ts',
          patchLine: 2,
          status: 'completed',
          changes: [{ path: 'new.ts', before: null, after: 'x\n' }],
        },
        {
          index: 1,
          kind: 'delete',
          path: 'old.ts',
          patchLine: 4,
          status: 'completed',
          changes: [{ path: 'old.ts', before: 'x\ny', after: null }],
        },
      ],
      affectedPaths: ['new.ts', 'old.ts'],
    })
    expect(meta.stopped).toBe(false)
    expect(meta.diffs).toEqual([{ path: 'old.ts', oldText: 'x\ny', newText: '', oldStart: 1 }])
  })

  it('reports a stopped patch when any operation did not complete', () => {
    const definition = captureRegistered().find(item => item.name === 'apply_patch')!
    const meta = metaOf(definition, {
      phase: 'commit',
      cancelled: false,
      operations: [
        {
          index: 0,
          kind: 'update',
          path: 'a.ts',
          patchLine: 2,
          status: 'failed',
          changes: [{ path: 'a.ts', before: 'x\n', after: 'y\n' }],
        },
        { index: 1, kind: 'update', path: 'b.ts', patchLine: 5, status: 'skipped' },
      ],
      affectedPaths: ['a.ts'],
    })
    expect(meta.stopped).toBe(true)
    expect(meta.diffs).toHaveLength(1)
  })
})
