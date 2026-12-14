/**
 * dsh-tomato-ui — Client half.
 *
 * Two contributions, one shared timer:
 *   - `conversation.composer.dock`: the 「番茄钟」 entry under the composer;
 *   - `shell.overlay`: the floating panel, which opts back into pointer events
 *     so the click-through overlay never blocks the conversation.
 *
 * The timer lives outside React (module store + one interval owned by this
 * plugin's effect), so closing the panel does not stop it: it keeps counting and
 * reopens itself when a phase ends. Durations are mirrored to localStorage and
 * to the Host endpoint /api/dsh-tomato-api/settings.
 */
window.__ModuleLoader__.load({
  id: '@wzop/dsh-tomato-ui',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const NS = 'dsh-tomato-ui'
    const API_ENDPOINT = '/api/dsh-tomato-api/settings'
    const STORAGE_KEY = 'dsh-tomato-ui/settings'
    const FOCUS_MIN = 1
    const FOCUS_MAX = 180
    const BREAK_MIN = 1
    const BREAK_MAX = 60
    const FOCUS_DEFAULT = 25
    const BREAK_DEFAULT = 5

    const ZH = {
      'entry.label': '番茄钟',
      'entry.title': '打开番茄钟浮层',
      'panel.title': '番茄钟',
      'panel.close': '关闭浮层（计时继续）',
      'phase.focus': '专注',
      'phase.break': '休息',
      'state.running': '计时中',
      'state.paused': '已暂停',
      'state.idle': '准备开始',
      'focus.done': '专注结束，休息一下吧',
      'break.done': '休息结束，开始下一轮专注吧',
      'break.skipped': '已跳过休息，准备开始下一轮专注',
      'action.start': '开始',
      'action.resume': '继续',
      'action.pause': '暂停',
      'action.reset': '重置',
      'action.skipBreak': '跳过休息',
      'settings.focus': '专注时长',
      'settings.break': '休息时长',
      'unit.minute': '分钟',
      'stepper.less': '减少 1 分钟',
      'stepper.more': '增加 1 分钟',
      'rounds': '已完成 {count} 轮专注',
      'close.note': '关掉浮层计时不会停，到点会自动弹回来提示。',
      'sync.loading': '正在读取工作区设置…',
      'sync.saving': '正在保存…',
      'sync.host': '设置已同步到工作区：{file}',
      'sync.local': '仅保存在本机浏览器（未连上 Host）',
    }

    const EN = {
      'entry.label': 'Pomodoro',
      'entry.title': 'Open the Pomodoro overlay',
      'panel.title': 'Pomodoro',
      'panel.close': 'Close the overlay (the timer keeps running)',
      'phase.focus': 'Focus',
      'phase.break': 'Break',
      'state.running': 'running',
      'state.paused': 'paused',
      'state.idle': 'ready',
      'focus.done': 'Focus is over, take a break',
      'break.done': 'Break is over, start the next focus',
      'break.skipped': 'Break skipped, ready for the next focus',
      'action.start': 'Start',
      'action.resume': 'Resume',
      'action.pause': 'Pause',
      'action.reset': 'Reset',
      'action.skipBreak': 'Skip break',
      'settings.focus': 'Focus length',
      'settings.break': 'Break length',
      'unit.minute': 'min',
      'stepper.less': 'One minute less',
      'stepper.more': 'One minute more',
      'rounds': '{count} focus round(s) done',
      'close.note': 'Closing the overlay does not stop the timer; it reopens when a phase ends.',
      'sync.loading': 'Reading workspace settings…',
      'sync.saving': 'Saving…',
      'sync.host': 'Synced to the workspace: {file}',
      'sync.local': 'Kept in this browser only (Host endpoint unavailable)',
    }

    const CSS = [
      '.dsh-tomato-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1;cursor:pointer;transition:border-color .15s ease,color .15s ease}',
      '.dsh-tomato-chip:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}',
      '.dsh-tomato-chip[data-active="true"]{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.dsh-tomato-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:none}',
      '.dsh-tomato-chip[data-active="true"] .dsh-tomato-dot{background:var(--dsw-alias-brand-primary);animation:dsh-tomato-pulse 1.6s ease-in-out infinite}',
      '@keyframes dsh-tomato-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
      '.dsh-tomato-chip-time{font-variant-numeric:tabular-nums;color:var(--dsw-alias-brand-primary)}',
      '.dsh-tomato-panel{position:fixed;top:76px;right:24px;width:344px;max-width:calc(100vw - 32px);z-index:2147483000;pointer-events:auto;display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:16px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);box-shadow:0 18px 48px rgba(0,0,0,.28);font-size:13px;line-height:1.45}',
      '.dsh-tomato-header{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.dsh-tomato-title{font-size:14px;font-weight:600}',
      '.dsh-tomato-close{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:15px;line-height:1;padding:0}',
      '.dsh-tomato-close:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsh-tomato-stage{display:flex;align-items:center;justify-content:center;padding:2px 0}',
      '.dsh-tomato-ring{position:relative;width:148px;height:148px}',
      '.dsh-tomato-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}',
      '.dsh-tomato-time{font-size:30px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.5px}',
      '.dsh-tomato-caption{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-tomato-notice{display:flex;align-items:flex-start;gap:8px;padding:9px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-left-width:3px}',
      '.dsh-tomato-notice[data-tone="focus"]{border-left-color:var(--dsw-alias-brand-primary)}',
      '.dsh-tomato-notice[data-tone="break"]{border-left-color:var(--dsw-alias-state-success-primary)}',
      '.dsh-tomato-notice[data-tone="info"]{border-left-color:var(--dsw-alias-state-idle-primary)}',
      '.dsh-tomato-notice-text{font-size:12.5px;font-weight:500}',
      '.dsh-tomato-controls{display:flex;gap:8px}',
      '.dsh-tomato-btn{flex:1 1 auto;height:40px;padding:0 12px;border-radius:10px;border:1px solid transparent;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;cursor:pointer;transition:opacity .15s ease;white-space:nowrap}',
      '.dsh-tomato-btn:hover{opacity:.9}',
      '.dsh-tomato-btn[data-variant="primary"]{background:var(--dsw-alias-brand-primary);color:var(--dsw-tomato-on-brand)}',
      '.dsh-tomato-btn[data-variant="ghost"]{background:transparent;border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}',
      '.dsh-tomato-settings{display:flex;flex-direction:column;gap:8px}',
      '.dsh-tomato-field{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.dsh-tomato-field-label{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-tomato-stepper{display:inline-flex;align-items:center;gap:4px}',
      '.dsh-tomato-step{width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:13px;line-height:1;padding:0}',
      '.dsh-tomato-step:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}',
      '.dsh-tomato-num{width:44px;height:24px;text-align:center;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;font-variant-numeric:tabular-nums;padding:0;appearance:textfield;-moz-appearance:textfield}',
      '.dsh-tomato-num::-webkit-outer-spin-button,.dsh-tomato-num::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}',
      '.dsh-tomato-unit{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-tomato-footer{display:flex;flex-direction:column;gap:4px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-tomato-sync[data-status="local"]{color:var(--dsw-alias-state-warn-primary)}',
      '.dsh-tomato-sync[data-status="host"]{color:var(--dsw-alias-state-success-primary)}',
    ].join('')

    // The overlay slot mounts outside the themed root, so theme custom properties
    // do not reach these elements. Resolve the active palette from the theme
    // snapshot and inline the literals instead of trusting var() here.
    const TOKEN_MAP = {
      '--dsw-alias-bg-base': 'base',
      '--dsw-alias-bg-layer-1': 'layer1',
      '--dsw-alias-bg-layer-2': 'layer2',
      '--dsw-alias-bg-overlay': 'overlay',
      '--dsw-alias-border-l1': 'border1',
      '--dsw-alias-border-l2': 'border2',
      '--dsw-alias-brand-primary': 'brand',
      '--dsw-alias-label-primary': 'label1',
      '--dsw-alias-label-secondary': 'label2',
      '--dsw-alias-state-success-primary': 'success',
      '--dsw-alias-state-warn-primary': 'warn',
      '--dsw-alias-state-idle-primary': 'idle',
    }

    function toRgb(color) {
      if (typeof color !== 'string') return null
      const text = color.trim()
      let match = /^#([0-9a-f]{3,8})$/i.exec(text)
      if (match) {
        const value = match[1]
        if (value.length === 3) {
          return ['0', '1', '2'].map((index) => parseInt(value[index] + value[index], 16))
        }
        if (value.length === 6 || value.length === 8) {
          return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16))
        }
        return null
      }
      match = /^rgba?\(([^)]+)\)$/i.exec(text)
      if (match) {
        const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number)
        if (parts.length >= 3 && parts.slice(0, 3).every((value) => Number.isFinite(value))) {
          return parts.slice(0, 3)
        }
      }
      return null
    }

    function inkOn(color) {
      const rgb = toRgb(color)
      if (!rgb) return '#ffffff'
      const channels = rgb.map((value) => {
        const channel = value / 255
        return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
      })
      const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
      return luminance > 0.55 ? '#101014' : '#ffffff'
    }

    function makePalette(tokens) {
      const source = tokens && typeof tokens === 'object' ? tokens : {}
      const pick = (name, fallback) => (typeof source[name] === 'string' && source[name] ? source[name] : fallback)
      const next = {
        base: pick('--dsw-alias-bg-base', '#101013'),
        layer1: pick('--dsw-alias-bg-layer-1', '#1a1a1f'),
        layer2: pick('--dsw-alias-bg-layer-2', '#232329'),
        overlay: pick('--dsw-alias-bg-overlay', '#1d1d22'),
        border1: pick('--dsw-alias-border-l1', '#33333b'),
        border2: pick('--dsw-alias-border-l2', '#45454f'),
        brand: pick('--dsw-alias-brand-primary', '#4f7cff'),
        label1: pick('--dsw-alias-label-primary', '#f2f2f4'),
        label2: pick('--dsw-alias-label-secondary', '#a2a2ac'),
        success: pick('--dsw-alias-state-success-primary', '#38b26a'),
        warn: pick('--dsw-alias-state-warn-primary', '#d9a13b'),
        idle: pick('--dsw-alias-state-idle-primary', '#8c8c96'),
      }
      next.onBrand = inkOn(next.brand)
      return next
    }

    function buildCss(palette) {
      const withInk = CSS.split('var(--dsw-tomato-on-brand)').join(palette.onBrand)
      return withInk.replace(/var\((--dsw-alias-[a-z0-9-]+)(?:,var\((--dsw-alias-[a-z0-9-]+)\))?\)/g,
        (match, token, fallback) => {
          const key = TOKEN_MAP[token]
          if (key && typeof palette[key] === 'string') return palette[key]
          const fallbackKey = fallback ? TOKEN_MAP[fallback] : undefined
          if (fallbackKey && typeof palette[fallbackKey] === 'string') return palette[fallbackKey]
          return match
        })
    }

    let palette = makePalette({})

    // ---------------------------------------------------------------- store --

    let endsAt = 0
    let saveTimer = 0

    const snapshot = {
      open: false,
      phase: 'focus',
      running: false,
      remainingMs: FOCUS_DEFAULT * 60000,
      totalMs: FOCUS_DEFAULT * 60000,
      focusMinutes: FOCUS_DEFAULT,
      breakMinutes: BREAK_DEFAULT,
      notice: null,
      completed: 0,
      themeRevision: 0,
      sessionId: undefined,
      sync: { status: 'loading', file: '', workspace: '' },
    }

    const listeners = new Set()

    function patch(next) {
      Object.assign(snapshot, next)
      for (const listener of listeners) {
        try {
          listener()
        } catch (error) {
          // A broken subscriber must not stop the timer loop.
        }
      }
    }

    function subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }

    // `patch` mutates one singleton, so subscribers must hand React a fresh
    // object; passing the singleton itself would make React bail out of the
    // re-render (Object.is equality) and the UI would freeze on first paint.
    function useStore() {
      const [value, setValue] = useState(() => Object.assign({}, snapshot))
      useEffect(() => {
        setValue(Object.assign({}, snapshot))
        return subscribe(() => setValue(Object.assign({}, snapshot)))
      }, [])
      return value
    }

    // -------------------------------------------------------------- helpers --

    function clampMinutes(value, min, max, fallback) {
      const numeric = typeof value === 'string' ? Number(value.trim()) : Number(value)
      if (!Number.isFinite(numeric)) return fallback
      return Math.min(max, Math.max(min, Math.round(numeric)))
    }

    function formatTime(ms) {
      const seconds = Math.max(0, Math.ceil(ms / 1000))
      const minutes = Math.floor(seconds / 60)
      const rest = seconds % 60
      return String(minutes).padStart(2, '0') + ':' + String(rest).padStart(2, '0')
    }

    function translate(t, key, params) {
      let text
      if (typeof t === 'function') {
        try {
          text = t(key, params)
        } catch (error) {
          text = undefined
        }
      }
      if (typeof text !== 'string' || text === key) text = ZH[key] || key
      if (!params) return text
      return text.replace(/\{(\w+)\}/g, (match, name) => (
        params[name] === undefined ? match : String(params[name])
      ))
    }

    function shortenPath(file) {
      if (typeof file !== 'string' || file.length === 0) return ''
      const parts = file.split(/[\\/]+/).filter(Boolean)
      return parts.length <= 3 ? parts.join('/') : '…/' + parts.slice(-3).join('/')
    }

    function chirp() {
      try {
        const AudioCtor = window.AudioContext || window.webkitAudioContext
        if (!AudioCtor) return
        const context = new AudioCtor()
        if (typeof context.resume === 'function') void context.resume()
        const now = context.currentTime
        ;[880, 1180].forEach((frequency, index) => {
          const start = now + index * 0.22
          const oscillator = context.createOscillator()
          const gain = context.createGain()
          oscillator.type = 'sine'
          oscillator.frequency.value = frequency
          gain.gain.setValueAtTime(0.0001, start)
          gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2)
          oscillator.connect(gain)
          gain.connect(context.destination)
          oscillator.start(start)
          oscillator.stop(start + 0.22)
        })
        window.setTimeout(() => {
          if (typeof context.close === 'function') void context.close()
        }, 900)
      } catch (error) {
        // Audio is a nicety: a blocked AudioContext must not break the timer.
      }
    }

    // ------------------------------------------------------------- the timer --

    function phaseTotalMs(state) {
      const minutes = state.phase === 'break' ? state.breakMinutes : state.focusMinutes
      return minutes * 60000
    }

    function startTimer() {
      if (snapshot.running) return
      const total = phaseTotalMs(snapshot)
      const remaining = snapshot.remainingMs > 0 && snapshot.remainingMs <= total
        ? snapshot.remainingMs
        : total
      endsAt = Date.now() + remaining
      patch({ running: true, totalMs: total, remainingMs: remaining })
    }

    function pauseTimer() {
      if (!snapshot.running) return
      const remaining = Math.max(0, endsAt - Date.now())
      endsAt = 0
      patch({ running: false, remainingMs: remaining })
    }

    function resetTimer() {
      endsAt = 0
      const total = phaseTotalMs({ phase: 'focus', focusMinutes: snapshot.focusMinutes })
      patch({
        running: false,
        phase: 'focus',
        totalMs: total,
        remainingMs: total,
        notice: null,
      })
    }

    function skipBreak() {
      if (snapshot.phase !== 'break') return
      endsAt = 0
      const total = snapshot.focusMinutes * 60000
      patch({
        running: false,
        phase: 'focus',
        totalMs: total,
        remainingMs: total,
        notice: { tone: 'info', key: 'break.skipped' },
      })
    }

    function tick() {
      if (!snapshot.running) return
      const now = Date.now()
      const remaining = endsAt - now
      if (remaining > 0) {
        if (Math.abs(remaining - snapshot.remainingMs) >= 250) patch({ remainingMs: remaining })
        return
      }
      if (snapshot.phase === 'focus') {
        const total = snapshot.breakMinutes * 60000
        endsAt = now + total
        patch({
          phase: 'break',
          running: true,
          totalMs: total,
          remainingMs: total,
          open: true,
          completed: snapshot.completed + 1,
          notice: { tone: 'focus', key: 'focus.done' },
        })
        chirp()
        return
      }
      endsAt = 0
      const total = snapshot.focusMinutes * 60000
      patch({
        phase: 'focus',
        running: false,
        totalMs: total,
        remainingMs: total,
        open: true,
        notice: { tone: 'break', key: 'break.done' },
      })
      chirp()
    }

    function setFocusMinutes(value) {
      const focusMinutes = clampMinutes(value, FOCUS_MIN, FOCUS_MAX, snapshot.focusMinutes)
      const next = { focusMinutes }
      if (snapshot.phase === 'focus' && !snapshot.running) {
        const total = focusMinutes * 60000
        next.totalMs = total
        next.remainingMs = total
      }
      patch(next)
      persist()
    }

    function setBreakMinutes(value) {
      const breakMinutes = clampMinutes(value, BREAK_MIN, BREAK_MAX, snapshot.breakMinutes)
      const next = { breakMinutes }
      if (snapshot.phase === 'break' && !snapshot.running) {
        const total = breakMinutes * 60000
        next.totalMs = total
        next.remainingMs = total
      }
      patch(next)
      persist()
    }

    // ------------------------------------------------------------ persistence --

    function applySettings(values, resetIdle) {
      const focusMinutes = clampMinutes(values.focusMinutes, FOCUS_MIN, FOCUS_MAX, FOCUS_DEFAULT)
      const breakMinutes = clampMinutes(values.breakMinutes, BREAK_MIN, BREAK_MAX, BREAK_DEFAULT)
      const next = { focusMinutes, breakMinutes }
      if (resetIdle && !snapshot.running) {
        const total = (snapshot.phase === 'break' ? breakMinutes : focusMinutes) * 60000
        next.totalMs = total
        next.remainingMs = total
      }
      patch(next)
    }

    function readLocalSettings() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return null
        return {
          focusMinutes: clampMinutes(parsed.focusMinutes, FOCUS_MIN, FOCUS_MAX, FOCUS_DEFAULT),
          breakMinutes: clampMinutes(parsed.breakMinutes, BREAK_MIN, BREAK_MAX, BREAK_DEFAULT),
        }
      } catch (error) {
        return null
      }
    }

    function persist() {
      if (saveTimer !== 0) window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => {
        saveTimer = 0
        const payload = {
          focusMinutes: snapshot.focusMinutes,
          breakMinutes: snapshot.breakMinutes,
        }
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
        } catch (error) {
          // Private mode or a full quota: the Host copy still carries the value.
        }
        patch({ sync: Object.assign({}, snapshot.sync, { status: 'saving' }) })
        void pushRemote(payload)
      }, 400)
    }

    async function request(method, body) {
      const url = new URL(API_ENDPOINT, document.baseURI)
      if (snapshot.sessionId) url.searchParams.set('session_id', snapshot.sessionId)
      const options = {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      }
      if (body !== undefined) {
        options.headers['content-type'] = 'application/json'
        options.body = JSON.stringify({ settings: body })
      }
      const response = await fetch(url.toString(), options)
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const payload = await response.json()
      if (!payload || payload.ok !== true || !payload.value) {
        const message = payload && payload.error && payload.error.message
        throw new Error(message || 'unexpected response')
      }
      return payload.value
    }

    async function pushRemote(payload) {
      try {
        const value = await request('POST', payload)
        patch({
          sync: {
            status: 'host',
            file: value.file || '',
            workspace: value.workspace || '',
          },
        })
      } catch (error) {
        patch({ sync: { status: 'local', file: '', workspace: '' } })
      }
    }

    async function loadSettings() {
      const local = readLocalSettings()
      if (local) applySettings(local, true)
      try {
        const value = await request('GET')
        if (value.settings) {
          applySettings(value.settings, true)
        } else if (local) {
          // First run for this workspace: seed the file with the browser copy.
          void pushRemote(local)
        }
        patch({
          sync: {
            status: 'host',
            file: value.file || '',
            workspace: value.workspace || '',
          },
        })
      } catch (error) {
        patch({ sync: { status: 'local', file: '', workspace: '' } })
      }
    }

    // -------------------------------------------------------------- components --

    function Ring(props) {
      const size = 148
      const stroke = 10
      const radius = (size - stroke) / 2
      const circumference = 2 * Math.PI * radius
      const dash = circumference * Math.max(0, Math.min(1, props.ratio))
      return h('div', { className: 'dsh-tomato-ring' }, [
        h('svg', {
          key: 'svg',
          width: size,
          height: size,
          viewBox: '0 0 ' + size + ' ' + size,
          'aria-hidden': 'true',
        }, [
          h('circle', {
            key: 'track',
            cx: size / 2,
            cy: size / 2,
            r: radius,
            fill: 'none',
            strokeWidth: stroke,
            style: { stroke: palette.border2 },
          }),
          h('circle', {
            key: 'value',
            cx: size / 2,
            cy: size / 2,
            r: radius,
            fill: 'none',
            strokeWidth: stroke,
            strokeLinecap: 'round',
            strokeDasharray: dash + ' ' + circumference,
            transform: 'rotate(-90 ' + (size / 2) + ' ' + (size / 2) + ')',
            style: { stroke: props.tone, transition: 'stroke-dasharray .25s linear' },
          }),
        ]),
        h('div', { key: 'center', className: 'dsh-tomato-center' }, [
          h('div', { key: 'time', className: 'dsh-tomato-time' }, props.time),
          h('div', { key: 'caption', className: 'dsh-tomato-caption' }, props.caption),
        ]),
      ])
    }

    function Stepper(props) {
      const [draft, setDraft] = useState(String(props.value))
      useEffect(() => {
        setDraft(String(props.value))
      }, [props.value])
      const commit = (raw) => {
        if (raw === '') return
        const numeric = Number(raw)
        if (!Number.isFinite(numeric)) return
        props.onChange(numeric)
      }
      return h('div', { className: 'dsh-tomato-field' }, [
        h('span', { key: 'label', className: 'dsh-tomato-field-label' }, props.label),
        h('div', { key: 'stepper', className: 'dsh-tomato-stepper' }, [
          h('button', {
            key: 'minus',
            type: 'button',
            className: 'dsh-tomato-step',
            'aria-label': translate(props.t, 'stepper.less'),
            onClick: () => props.onChange(props.value - 1),
          }, '−'),
          h('input', {
            key: 'input',
            className: 'dsh-tomato-num',
            type: 'number',
            min: props.min,
            max: props.max,
            value: draft,
            'aria-label': props.label,
            onChange: (event) => {
              setDraft(event.target.value)
              commit(event.target.value)
            },
            onBlur: () => setDraft(String(props.value)),
          }),
          h('button', {
            key: 'plus',
            type: 'button',
            className: 'dsh-tomato-step',
            'aria-label': translate(props.t, 'stepper.more'),
            onClick: () => props.onChange(props.value + 1),
          }, '+'),
          h('span', { key: 'unit', className: 'dsh-tomato-unit' }, translate(props.t, 'unit.minute')),
        ]),
      ])
    }

    function EntryView(props) {
      const t = props.t
      const state = useStore()
      useEffect(() => {
        if (props.sessionId && props.sessionId !== snapshot.sessionId) {
          patch({ sessionId: props.sessionId })
        }
      }, [props.sessionId])
      const active = state.running || state.phase === 'break'
      const children = [
        h('span', { key: 'dot', className: 'dsh-tomato-dot' }),
        h('span', { key: 'label' }, translate(t, 'entry.label')),
      ]
      if (active) {
        children.push(h('span', { key: 'time', className: 'dsh-tomato-chip-time' }, formatTime(state.remainingMs)))
      }
      return h('button', {
        type: 'button',
        className: 'dsh-tomato-chip',
        'data-active': active ? 'true' : 'false',
        title: translate(t, 'entry.title'),
        'aria-expanded': state.open ? 'true' : 'false',
        onClick: () => patch({ open: !snapshot.open }),
      }, children)
    }

    function PanelView(props) {
      const t = props.t
      const tr = (key, params) => translate(t, key, params)
      const state = useStore()
      useEffect(() => {
        if (props.sessionId && props.sessionId !== snapshot.sessionId) {
          patch({ sessionId: props.sessionId })
        }
      }, [props.sessionId])
      if (!state.open) return null

      const isBreak = state.phase === 'break'
      const ratio = state.totalMs > 0 ? state.remainingMs / state.totalMs : 0
      const tone = isBreak
        ? palette.success
        : palette.brand
      const phaseLabel = tr(isBreak ? 'phase.break' : 'phase.focus')
      const stateLabel = state.running
        ? tr('state.running')
        : (state.remainingMs < state.totalMs ? tr('state.paused') : tr('state.idle'))

      const header = h('div', { className: 'dsh-tomato-header' }, [
        h('span', { key: 'title', className: 'dsh-tomato-title' }, tr('panel.title')),
        h('button', {
          key: 'close',
          type: 'button',
          className: 'dsh-tomato-close',
          title: tr('panel.close'),
          'aria-label': tr('panel.close'),
          onClick: () => patch({ open: false }),
        }, '×'),
      ])

      const stage = h('div', { className: 'dsh-tomato-stage' }, h(Ring, {
        ratio,
        tone,
        time: formatTime(state.remainingMs),
        caption: phaseLabel + ' · ' + stateLabel,
      }))

      const notice = state.notice
        ? h('div', {
          className: 'dsh-tomato-notice',
          'data-tone': state.notice.tone,
          role: 'status',
          'aria-live': 'polite',
        }, h('span', { className: 'dsh-tomato-notice-text' }, tr(state.notice.key)))
        : null

      const controls = h('div', { className: 'dsh-tomato-controls' }, [
        state.running
          ? h('button', {
            key: 'pause',
            type: 'button',
            className: 'dsh-tomato-btn',
            onClick: pauseTimer,
          }, tr('action.pause'))
          : h('button', {
            key: 'start',
            type: 'button',
            className: 'dsh-tomato-btn',
            'data-variant': 'primary',
            onClick: startTimer,
          }, tr(state.remainingMs < state.totalMs ? 'action.resume' : 'action.start')),
        h('button', {
          key: 'reset',
          type: 'button',
          className: 'dsh-tomato-btn',
          'data-variant': 'ghost',
          onClick: resetTimer,
        }, tr('action.reset')),
        isBreak
          ? h('button', {
            key: 'skip',
            type: 'button',
            className: 'dsh-tomato-btn',
            'data-variant': 'ghost',
            onClick: skipBreak,
          }, tr('action.skipBreak'))
          : null,
      ])

      const settings = h('div', { className: 'dsh-tomato-settings' }, [
        h(Stepper, {
          key: 'focus',
          t,
          label: tr('settings.focus'),
          value: state.focusMinutes,
          min: FOCUS_MIN,
          max: FOCUS_MAX,
          onChange: setFocusMinutes,
        }),
        h(Stepper, {
          key: 'break',
          t,
          label: tr('settings.break'),
          value: state.breakMinutes,
          min: BREAK_MIN,
          max: BREAK_MAX,
          onChange: setBreakMinutes,
        }),
      ])

      const sync = state.sync || { status: 'loading', file: '' }
      const syncText = sync.status === 'host'
        ? tr('sync.host', { file: shortenPath(sync.file) })
        : sync.status === 'saving'
          ? tr('sync.saving')
          : sync.status === 'loading'
            ? tr('sync.loading')
            : tr('sync.local')

      const footer = h('div', { className: 'dsh-tomato-footer' }, [
        h('div', { key: 'rounds' }, tr('rounds', { count: state.completed })),
        h('div', { key: 'note' }, tr('close.note')),
        h('div', {
          key: 'sync',
          className: 'dsh-tomato-sync',
          'data-status': sync.status,
        }, syncText),
      ])

      return h('div', {
        className: 'dsh-tomato-panel',
        role: 'dialog',
        'aria-label': tr('panel.title'),
      }, [header, stage, notice, controls, settings, footer])
    }

    // ------------------------------------------------------------------- apply --

    function apply(ctx) {
      const disposers = []
      let t = null

      const locale = ctx.get('locale')
      if (locale && typeof locale.register === 'function' && typeof locale.bind === 'function') {
        try {
          disposers.push(locale.register(NS, 'zh', ZH))
          disposers.push(locale.register(NS, 'en', EN))
          t = locale.bind(NS)
        } catch (error) {
          t = null
        }
      }

      const slots = ctx.slots
      if (slots) {
        const EntryComponent = (props) => h(EntryView, Object.assign({}, props, { t }))
        const PanelComponent = (props) => h(PanelView, Object.assign({}, props, { t }))

        // The entry rides the ambient row under the composer card, so it never
        // covers the input or the send button.
        disposers.push(slots.inject('conversation.composer.dock', () => slots.register({
          name: 'conversation.composer.dock',
          id: 'tomato-entry',
          order: 20,
          label: () => translate(t, 'entry.label'),
        }, EntryComponent)))

        // The panel rides the click-through shell overlay; the panel itself opts
        // back into pointer events.
        disposers.push(slots.inject('shell.overlay', () => slots.register({
          name: 'shell.overlay',
          id: 'tomato-panel',
          order: 900,
        }, PanelComponent)))
      }

      const styleElement = document.createElement('style')
      styleElement.setAttribute('data-dsh-tomato-ui', '')
      document.head.appendChild(styleElement)
      disposers.push(() => styleElement.remove())

      const theme = ctx.get('theme')
      const syncTheme = (themeSnapshot) => {
        let tokens = {}
        try {
          const snapshotFromTheme = themeSnapshot
            || (theme && typeof theme.getTheme === 'function' ? theme.getTheme() : null)
          if (snapshotFromTheme && snapshotFromTheme.active && snapshotFromTheme.active.tokens) {
            tokens = snapshotFromTheme.active.tokens
          }
        } catch (error) {
          tokens = {}
        }
        palette = makePalette(tokens)
        styleElement.textContent = buildCss(palette)
        patch({ themeRevision: snapshot.themeRevision + 1 })
      }
      syncTheme(null)
      if (typeof ctx.on === 'function') {
        disposers.push(ctx.on('theme/change', syncTheme))
      }

      const intervalHandle = window.setInterval(tick, 250)
      disposers.push(() => window.clearInterval(intervalHandle))
      disposers.push(() => {
        if (saveTimer !== 0) {
          window.clearTimeout(saveTimer)
          saveTimer = 0
        }
      })

      void loadSettings()

      ctx.effect(() => () => {
        for (let index = disposers.length - 1; index >= 0; index -= 1) {
          try {
            disposers[index]()
          } catch (error) {
            // Unload keeps going even when one disposer throws.
          }
        }
      }, 'dsh-tomato-ui.client')
    }

    const module = { exports: {} }
    module.exports.apply = apply
    module.exports.inject = ['slots', 'locale']
    module.exports.name = 'dsh-tomato-ui-client'
    return module.exports
  },
})
