import { describe, expect, it, vi } from 'vitest'
import { applyTheme, createThemeStore, DARK_QUERY, type ThemeWindow } from './theme'

function fakeWindow(dark: boolean) {
  const handlers = new Set<() => void>()
  const mq = {
    matches: dark,
    addEventListener: (_: string, h: () => void) => void handlers.add(h),
    removeEventListener: (_: string, h: () => void) => void handlers.delete(h),
  }
  const win: ThemeWindow = { matchMedia: vi.fn(() => mq as never) }
  return { win, mq, handlers, flip: (v: boolean) => { mq.matches = v; handlers.forEach((h) => h()) } }
}
const fakeRoot = () => ({ attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v } })

describe('tema', () => {
  it('applyTheme imposta data-theme', () => {
    const root = fakeRoot()
    applyTheme(root, 'dark')
    expect(root.attrs).toEqual({ 'data-theme': 'dark' })
  })

  it('all\'apertura segue il sistema e non tocca l\'elemento radice', () => {
    for (const dark of [false, true]) {
      const f = fakeWindow(dark)
      const root = fakeRoot()
      const store = createThemeStore(f.win, root)
      expect(f.win.matchMedia).toHaveBeenCalledWith(DARK_QUERY)
      expect(store.getSnapshot()).toBe(dark ? 'dark' : 'light')
      expect(root.attrs).toEqual({})
    }
  })

  it('finché non si sceglie segue i cambi del sistema e avvisa gli ascoltatori', () => {
    const f = fakeWindow(false)
    const store = createThemeStore(f.win, fakeRoot())
    const cb = vi.fn()
    store.subscribe(cb)
    f.flip(true)
    expect(cb).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot()).toBe('dark')
  })

  it('una scelta forza il tema, imposta l\'attributo e vince sui cambi del sistema', () => {
    const f = fakeWindow(false)
    const root = fakeRoot()
    const store = createThemeStore(f.win, root)
    const cb = vi.fn()
    store.subscribe(cb)
    store.choose('dark')
    expect(root.attrs['data-theme']).toBe('dark')
    expect(store.getSnapshot()).toBe('dark')
    expect(cb).toHaveBeenCalledTimes(1)
    f.flip(true)
    f.flip(false)
    expect(store.getSnapshot()).toBe('dark')
    store.choose('light')
    expect(root.attrs['data-theme']).toBe('light')
    expect(store.getSnapshot()).toBe('light')
  })

  it('l\'annullamento dell\'iscrizione toglie l\'ascoltatore', () => {
    const f = fakeWindow(false)
    const store = createThemeStore(f.win, fakeRoot())
    const off = store.subscribe(() => {})
    expect(f.handlers.size).toBe(1)
    off()
    expect(f.handlers.size).toBe(0)
  })

  it('senza matchMedia: chiaro, senza errori', () => {
    const store = createThemeStore({}, fakeRoot())
    expect(store.getSnapshot()).toBe('light')
    store.subscribe(() => {})()
  })

  it('toggle inverte il tema in uso, anche senza scelta precedente, e avvisa gli ascoltatori', () => {
    for (const dark of [false, true]) {
      const f = fakeWindow(dark)
      const root = fakeRoot()
      const store = createThemeStore(f.win, root)
      const onChange = vi.fn()
      store.subscribe(onChange)
      store.toggle()
      expect(store.getSnapshot()).toBe(dark ? 'light' : 'dark')
      expect(root.attrs).toEqual({ 'data-theme': dark ? 'light' : 'dark' })
      expect(onChange).toHaveBeenCalledTimes(1)
      store.toggle()
      expect(store.getSnapshot()).toBe(dark ? 'dark' : 'light')
      expect(onChange).toHaveBeenCalledTimes(2)
    }
  })

  it('toggle senza matchMedia parte dal chiaro; dopo un toggle il sistema non conta più', () => {
    const store = createThemeStore({}, fakeRoot())
    store.toggle()
    expect(store.getSnapshot()).toBe('dark')
    const f = fakeWindow(false)
    const s2 = createThemeStore(f.win, fakeRoot())
    s2.toggle()
    f.flip(false)
    f.flip(true)
    expect(s2.getSnapshot()).toBe('dark')
  })
})
