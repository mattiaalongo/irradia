import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LEGACY_STORAGE_KEYS, browserStorage, forgetLegacyKeys, type DeviceStorage } from './deviceStorage'

/** Memoria finta: una mappa; `failRemove` dice per quali chiavi `removeItem` lancia. */
function fakeStorage(initial: Record<string, string> = {}, failRemove: (key: string) => boolean = () => false) {
  const data = new Map(Object.entries(initial))
  const removed: string[] = []
  const storage: DeviceStorage = {
    getItem: () => {
      throw new Error('forgetLegacyKeys non deve leggere i valori')
    },
    setItem: () => {
      throw new Error('forgetLegacyKeys non deve scrivere')
    },
    removeItem(key) {
      removed.push(key)
      if (failRemove(key)) throw new DOMException('negato', 'SecurityError')
      data.delete(key)
    },
  }
  return { storage, data, removed }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('LEGACY_STORAGE_KEYS', () => {
  it('è esattamente l\'elenco delle voci delle versioni precedenti (#94, decisione D1 del PO)', () => {
    expect(LEGACY_STORAGE_KEYS).toEqual(['irradia.look'])
  })
})

describe('browserStorage', () => {
  it('senza browser (Node) restituisce null invece di lanciare', () => {
    expect(browserStorage()).toBeNull()
  })

  it('restituisce window.localStorage quando esiste', () => {
    const { storage } = fakeStorage()
    vi.stubGlobal('window', { localStorage: storage })
    expect(browserStorage()).toBe(storage)
  })

  it('restituisce null se il solo accesso alla proprietà lancia (dati del sito bloccati)', () => {
    const win = {}
    Object.defineProperty(win, 'localStorage', {
      get() {
        throw new DOMException('negato', 'SecurityError')
      },
    })
    vi.stubGlobal('window', win)
    expect(browserStorage()).toBeNull()
  })
})

describe('forgetLegacyKeys', () => {
  it('con memoria null o undefined non fa nulla e non lancia', () => {
    expect(() => forgetLegacyKeys(null)).not.toThrow()
    expect(() => forgetLegacyKeys(undefined)).not.toThrow()
  })

  it('toglie solo le voci dell\'elenco e lascia tutte le altre, senza leggerle', () => {
    const { storage, data, removed } = fakeStorage({
      'irradia.look': 'b',
      'irradia.theme': 'dark',
      'irradia.looks': 'x',
      'altro': '1',
    })
    forgetLegacyKeys(storage)
    expect(removed).toEqual([...LEGACY_STORAGE_KEYS])
    expect(Object.fromEntries(data)).toEqual({ 'irradia.theme': 'dark', 'irradia.looks': 'x', altro: '1' })
  })

  it('se la voce non c\'è non succede nulla', () => {
    const { storage, data } = fakeStorage({ altro: '1' })
    forgetLegacyKeys(storage)
    expect(Object.fromEntries(data)).toEqual({ altro: '1' })
  })

  it('se removeItem lancia non lancia e non scrive in console', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
    const { storage } = fakeStorage({ 'irradia.look': 'a' }, () => true)
    expect(() => forgetLegacyKeys(storage)).not.toThrow()
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })

  it('se removeItem lancia sulla prima voce, le altre si tentano comunque', () => {
    // L'elenco vero oggi ha una voce sola: il ciclo si prova con un elenco più lungo.
    const keys = ['irradia.look', 'k2', 'k3']
    const { storage, data, removed } = fakeStorage({ 'irradia.look': 'b', k2: '2', k3: '3', altro: '1' }, (key) => key === keys[0])
    expect(() => forgetLegacyKeys(storage, keys)).not.toThrow()
    expect(removed).toEqual(keys)
    expect(Object.fromEntries(data)).toEqual({ 'irradia.look': 'b', altro: '1' })
  })

  it('se removeItem lancia su ogni voce, tutte sono comunque tentate', () => {
    const keys = ['a', 'b', 'c']
    const { storage, removed } = fakeStorage({}, () => true)
    expect(() => forgetLegacyKeys(storage, keys)).not.toThrow()
    expect(removed).toEqual(keys)
  })

  it('proprietà: le chiavi che non sono nell\'elenco non vengono mai toccate', () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.string().filter((k) => !(LEGACY_STORAGE_KEYS as readonly string[]).includes(k)),
          fc.string(),
        ),
        fc.boolean(),
        (others, withLegacy) => {
          const initial: Record<string, string> = { ...others }
          if (withLegacy) initial['irradia.look'] = 'b'
          const { storage, data, removed } = fakeStorage(initial)
          forgetLegacyKeys(storage)
          expect(Object.fromEntries(data)).toEqual(others)
          expect(removed).toEqual([...LEGACY_STORAGE_KEYS])
        },
      ),
      { numRuns: 200 },
    )
  })
})
