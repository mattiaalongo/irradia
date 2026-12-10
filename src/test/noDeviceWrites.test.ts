import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Irradia non scrive nulla sul dispositivo (#94, #96, decisione D1 del PO del 10/12/2026): piè di pagina
 * e informativa lo dicono. Se il codice dell'app (test esclusi) usasse una di queste memorie, la
 * dichiarazione diventerebbe falsa senza che nessun'altra prova se ne accorga.
 * `deviceStorage.ts` può solo CANCELLARE (`removeItem`) e leggere l'accessore.
 */
const SRC = join(__dirname, '..')

function sorgenti(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return n === '__fixtures__' ? [] : sorgenti(p)
    return /\.(ts|tsx)$/.test(n) && !/\.(test|property\.test)\.tsx?$/.test(n) ? [p] : []
  })
}

const senzaCommenti = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const VIETATI: [string, RegExp][] = [
  ['localStorage.setItem', /localStorage\s*(\.\s*setItem|\[\s*['"]setItem)/],
  ['storage.setItem', /\.setItem\s*\(/],
  ['sessionStorage', /sessionStorage/],
  ['document.cookie', /document\s*\.\s*cookie/],
  ['indexedDB', /indexedDB/i],
  ['cookieStore', /cookieStore/],
  ['Cache API', /\bcaches\s*\.\s*(open|put)/],
]

describe('nessuna scrittura sul dispositivo', () => {
  const files = sorgenti(SRC)
  it('trova i sorgenti da controllare', () => expect(files.length).toBeGreaterThan(30))
  for (const [nome, re] of VIETATI) {
    it(`il codice dell'app non usa ${nome}`, () => {
      for (const f of files) expect(senzaCommenti(readFileSync(f, 'utf8')), f).not.toMatch(re)
    })
  }
})
