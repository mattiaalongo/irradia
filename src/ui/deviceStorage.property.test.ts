import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { LEGACY_STORAGE_KEYS, forgetLegacyKeys } from './deviceStorage'

// L2 (tester, #94): la pulizia della memoria non deve MAI lanciare, qualunque cosa faccia il browser:
// removeItem che lancia valori qualsiasi (non solo Error), getter che lancia, oggetti senza removeItem,
// removeItem non funzione, Proxy che lancia a ogni accesso. E non deve mai scrivere in console.

describe('forgetLegacyKeys: nessuna eccezione, qualunque memoria', () => {
  it('removeItem che lancia valori arbitrari (anche non-Error): non lancia', () => {
    fc.assert(
      fc.property(fc.anything(), (lanciato) => {
        const storage = {
          removeItem() {
            throw lanciato
          },
        }
        expect(() => forgetLegacyKeys(storage)).not.toThrow()
      }),
      { numRuns: 100 },
    )
  })

  it('removeItem che non è una funzione (stringa, numero, null, oggetto): non lancia', () => {
    fc.assert(
      fc.property(fc.anything(), (valore) => {
        expect(() => forgetLegacyKeys({ removeItem: valore } as unknown as Pick<Storage, 'removeItem'>)).not.toThrow()
      }),
      { numRuns: 100 },
    )
  })

  it('getter di removeItem che lancia, e Proxy che lancia a ogni accesso: non lancia', () => {
    const conGetter = Object.defineProperty({}, 'removeItem', {
      get() {
        throw new DOMException('negato', 'SecurityError')
      },
    }) as Pick<Storage, 'removeItem'>
    expect(() => forgetLegacyKeys(conGetter)).not.toThrow()
    const proxy = new Proxy({}, {
      get() {
        throw new Error('ostile')
      },
    }) as Pick<Storage, 'removeItem'>
    expect(() => forgetLegacyKeys(proxy)).not.toThrow()
  })

  it('elenco di chiavi arbitrario (anche vuoto, con stringhe strane): ogni chiave è tentata una volta, nessuna console', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
    fc.assert(
      fc.property(fc.array(fc.string({ unit: 'binary' }), { maxLength: 20 }), fc.boolean(), (keys, fail) => {
        const visti: string[] = []
        const storage = {
          removeItem(k: string) {
            visti.push(k)
            if (fail) throw new DOMException('negato', 'SecurityError')
          },
        }
        expect(() => forgetLegacyKeys(storage, keys)).not.toThrow()
        expect(visti).toEqual(keys)
      }),
      { numRuns: 100 },
    )
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('l\'elenco vero non contiene prefissi né jolly (nomi esatti)', () => {
    for (const k of LEGACY_STORAGE_KEYS) expect(k).toMatch(/^[a-z]+\.[a-z]+$/)
  })
})
