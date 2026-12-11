import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Posizione del dispositivo (#99): la geolocalizzazione si chiede una volta, solo al tocco di
 * «Usa posizione corrente» (`ui/useDeviceLocation.ts`). Mai tracciamento continuo né domande sullo
 * stato del permesso all'apertura: lo dicono il piano approvato dal PO e l'informativa.
 */
describe('nel codice dell\'app (test esclusi)', () => {
  const SRC = join(__dirname, '..')
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n: string) => {
      const p = join(dir, n)
      if (statSync(p).isDirectory()) return n === '__fixtures__' ? [] : files(p)
      return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []
    })

  // Senza commenti: la documentazione può nominare ciò che il codice non deve fare.
  const code = (f: string) =>
    readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

  it('mai watchPosition né navigator.permissions (criterio 1)', () => {
    const all = files(SRC)
    expect(all.length).toBeGreaterThan(30)
    for (const f of all) {
      expect(code(f), f).not.toMatch(/watchPosition/)
      expect(code(f), f).not.toMatch(/permissions\s*\.\s*query/)
    }
  })

  it('getCurrentPosition chiamata solo da useDeviceLocation.ts', () => {
    for (const f of files(SRC)) {
      if (f.endsWith('useDeviceLocation.ts')) continue
      expect(code(f), f).not.toMatch(/getCurrentPosition/)
    }
  })
})
