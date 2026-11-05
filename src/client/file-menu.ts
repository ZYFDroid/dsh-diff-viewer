/**
 * File-gesture support for the takeover row.
 *
 * dsh 0.2.2 adds a file context menu to every shipped file-bearing Tool row:
 * the row binds the global `useContextMenu` hook to the path it renders and
 * resolves the caller's recorded path against the Session's LIVE working
 * directory when the gesture begins. A takeover row that omits this loses a
 * shipped interaction, so this module mirrors the stock `toolFileInject`
 * helper (the client bundle cannot value-import it: only the shell's frozen
 * platform modules are available at runtime).
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { ToolFileInjected } from '@deepseek-ai/dsh-client-ui-tool/src/client/tool/file-menu.ts'
import type { KeyboardEvent, MouseEvent } from 'react'

/** The ordinary gesture bindings a context-menu trigger contributes. */
export interface FileMenuTriggerProps {
  onContextMenu?: ((event: MouseEvent<HTMLElement>) => void) | undefined
  onKeyDown?: ((event: KeyboardEvent<HTMLElement>) => void) | undefined
  tabIndex?: number | undefined
}

/** The registrant-injected path reader a file Tool view receives. */
export interface FilePathInjected {
  /** Resolve a recorded argument path against the live Session directory. */
  resolveFilePath(path: string): string
}

/** Whether a path is absolute in either spelling the Host accepts. */
function isAbsolutePath(path: string): boolean {
  return path.startsWith('/') || /^[A-Za-z]:[/\\]/.test(path) || path.startsWith('\\\\')
}

/**
 * Resolve a Workspace-relative path into the Host-facing absolute spelling.
 *
 * The browser-safe helper lives in `@deepseek-ai/dsh-util-workspace-path`,
 * which is not a platform module, so the client half carries this copy of the
 * same rule: absolute paths pass through; a relative path joins the known
 * root with that root's separator; an unknown root leaves the path unchanged.
 * @param cwd - Session workspace root, when known.
 * @param path - absolute or Workspace-relative path.
 * @returns the path in the spelling path operations use.
 */
export function resolveWorkspacePath(cwd: string | undefined, path: string): string {
  if (isAbsolutePath(path)) return path
  if (cwd === undefined || cwd === '') return path
  const separator = isAbsolutePath(cwd) && cwd.includes('\\') ? '\\' : '/'
  return `${cwd.replace(/[/\\]+$/, '')}${separator}${path.replace(/^(?:\.?[/\\])+/, '')}`
}

/**
 * Bind the takeover row's path reader to its originating Session.
 *
 * Mirrors the stock `toolFileInject`: the recorded path resolves against the
 * Session's live `workingDirectory` projection when the gesture begins, so a
 * workspace switch between render and right-click cannot target the old root;
 * the directory snapshot's `cwd` is the fallback while that projection is
 * absent. The inject factory is called once per rendered Session entry.
 * @param ctx - client root context (provides the Session directory).
 * @returns the Slot registration's inject factory.
 */
export function filePathInject(ctx: Context): (sessionId: ToolCallViewProps['sessionId']) => ToolFileInjected {
  return sessionId => ({
    resolveFilePath: (path) => {
      const cwd = ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd
      const current = ctx.sessions.binding(sessionId)?.session.projections.faceOf('workingDirectory').getSnapshot()
      return resolveWorkspacePath(typeof current === 'string' ? current : cwd, path)
    },
  })
}
