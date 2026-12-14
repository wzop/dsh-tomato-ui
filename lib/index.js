/**
 * dsh-tomato-ui — Host half.
 *
 * Responsibilities (deliberately small):
 *   - expose one same-origin JSON endpoint under /api so the browser half can
 *     read/write the pomodoro settings;
 *   - persist them to <workspace>/.dsh/pomodoro-ui/settings.json.
 *
 * The route is registered through the webServer service as a `prefix` HANDLER
 * route (not a `resource` route): a resource route only answers GET/HEAD and
 * returns 405 for everything else, and this endpoint must accept POST.
 *
 * It sits under /api, longer than the bridge prefix, so HTTP matching (exact,
 * then longest prefix) sends these requests here instead of the RPC bridge.
 *
 * The payload is a pair of durations — no secrets, no user content. The server
 * binds loopback by default, so the route is declared `anonymous` to keep the
 * browser half working in every profile (web, desktop) without depending on a
 * cookie the desktop shell may not issue.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const API_PREFIX = '/api/dsh-tomato-api'
const SETTINGS_ROUTE = '/settings'
const SETTINGS_DIR = join('.dsh', 'pomodoro-ui')

const FOCUS = { min: 1, max: 180, fallback: 25 }
const BREAK = { min: 1, max: 60, fallback: 5 }
const MAX_BODY_BYTES = 4096

// The route must exist from the first page load after a cold start. Declaring
// the dependency makes Cordis wait for webServer before applying this plugin;
// without it apply() could run first, ctx.get('webServer') would be undefined,
// and the Host half would silently stay route-less for the whole process.
export const inject = ['webServer']

export function apply(ctx) {
  const webServer = ctx.webServer || ctx.get('webServer')
  if (!webServer) return

  ctx.effect(
    () => webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      auth: 'anonymous',
      handler: (req, res) => handleRequest(ctx, req, res),
    }),
    'dsh-tomato-ui.settings-route',
  )
}

async function handleRequest(ctx, req, res) {
  let url
  try {
    url = new URL(req.url || '/', 'http://localhost')
  } catch {
    return send(res, 400, failure('invalid-url'))
  }

  const pathname = url.pathname.replace(/\/+$/, '')
  if (pathname !== API_PREFIX + SETTINGS_ROUTE) {
    return send(res, 404, failure('not-found', 'unknown pomodoro route'))
  }

  const sessionId = url.searchParams.get('session_id') || undefined
  let base
  try {
    base = await resolveWorkspaceRoot(ctx, sessionId)
  } catch (error) {
    return send(res, 500, failure('workspace-unavailable', describe(error)))
  }

  const directory = join(base, SETTINGS_DIR)
  const file = join(directory, 'settings.json')
  const method = String(req.method || 'GET').toUpperCase()

  if (method === 'GET' || method === 'HEAD') {
    let stored
    try {
      stored = await readSettings(file)
    } catch (error) {
      return send(res, 500, failure('read-failed', describe(error)))
    }
    return send(res, 200, {
      ok: true,
      value: {
        settings: stored.settings,
        exists: stored.exists,
        workspace: base,
        file,
        source: 'host',
      },
    })
  }

  if (method === 'POST') {
    let body
    try {
      body = JSON.parse(await readBody(req))
    } catch (error) {
      return send(res, 400, failure('invalid-body', describe(error)))
    }
    const settings = normalizeSettings(body && body.settings)
    if (!settings) {
      return send(res, 400, failure('invalid-settings', 'focusMinutes/breakMinutes are required numbers'))
    }
    try {
      await mkdir(directory, { recursive: true })
      await writeFile(file, JSON.stringify(settings, null, 2) + '\n', 'utf8')
    } catch (error) {
      return send(res, 500, failure('write-failed', describe(error)))
    }
    return send(res, 200, {
      ok: true,
      value: {
        settings,
        exists: true,
        workspace: base,
        file,
        source: 'host',
      },
    })
  }

  res.setHeader('allow', 'GET, HEAD, POST')
  return send(res, 405, failure('method-not-allowed', method))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function readSettings(file) {
  let raw
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return { settings: null, exists: false }
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    // A hand-edited, broken file must not break the panel: report "no settings".
    return { settings: null, exists: false }
  }
  const settings = normalizeSettings(parsed)
  return { settings, exists: settings !== null }
}

/**
 * The settings file belongs to the workspace, not to the process directory.
 * A session summary carries its workspace cwd, so an exact session id is the
 * best answer; otherwise the most recently active session is used. process.cwd()
 * is only the last resort.
 */
async function resolveWorkspaceRoot(ctx, sessionId) {
  const fromEnv = process.env.DSH_WORKSPACE || process.env.DSH_WORKSPACE_DIR
  if (typeof fromEnv === 'string' && fromEnv.length > 0) return fromEnv

  const controller = ctx.get('sessionController')
  if (controller && typeof controller.list === 'function') {
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(2500)
      : undefined
    const value = await controller.list({}, signal)
    const items = value && Array.isArray(value.items) ? value.items : []
    if (sessionId) {
      const exact = items.find((item) => item && item.sessionId === sessionId
        && typeof item.cwd === 'string' && item.cwd.length > 0)
      if (exact) return exact.cwd
    }
    const candidates = items.filter((item) => item
      && typeof item.cwd === 'string' && item.cwd.length > 0)
    candidates.sort((left, right) => (right.updatedAt || 0) - (left.updatedAt || 0))
    if (candidates.length > 0) return candidates[0].cwd
  }

  return process.cwd()
}

function normalizeSettings(input) {
  if (!input || typeof input !== 'object') return null
  const focusMinutes = toMinutes(input.focusMinutes, FOCUS)
  const breakMinutes = toMinutes(input.breakMinutes, BREAK)
  if (focusMinutes === null && breakMinutes === null) return null
  return {
    focusMinutes: focusMinutes === null ? FOCUS.fallback : focusMinutes,
    breakMinutes: breakMinutes === null ? BREAK.fallback : breakMinutes,
  }
}

function toMinutes(value, bounds) {
  const numeric = typeof value === 'string' ? Number(value.trim()) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(numeric)))
}

function describe(error) {
  return error instanceof Error ? error.message : String(error === undefined ? 'unknown error' : error)
}

function failure(code, message) {
  return { ok: false, error: { code, message: message || code } }
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}
