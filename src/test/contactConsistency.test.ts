import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ALLOWED_COMMIT_EMAILS } from '../../scripts/check-commit-emails.ts'
import { CONTACT_EMAIL } from '../shared/contact'

/**
 * Coerenza dei dati di contatto con il resto del repository (issue #77, D6). Sta in `src/test`
 * (tipi di Node, `tsconfig.node.json`) e non accanto a `src/shared/contact.ts`, perché in
 * `src/shared` i moduli di Node sono vietati (ESLint e `tsconfig.server.json`).
 * Questi test FALLISCONO finché restano i segnaposto: è voluto.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))

// Segnaposto composti a pezzi: così questo file non contiene le stringhe che cerca e non serve
// escluderlo dalla scansione.
const PLACEHOLDERS = ['NOME', 'EMAIL DEDICATA', 'DATA DI APPROVAZIONE'].map((p) => `[${p}]`)

/** File versionati più quelli nuovi non ignorati (una modifica locale non ancora aggiunta). */
function repositoryFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  return [...new Set(out.split('\0').filter((f) => f.length > 0))]
}

describe('dati di contatto nel repository', () => {
  it('nessun file contiene ancora un segnaposto', () => {
    const files = repositoryFiles()
    // Rifiuta un verde falso: se git non elenca nulla la scansione non proverebbe niente.
    expect(files, 'git non ha elencato i file del repository').toContain('src/shared/contact.ts')
    const found: string[] = []
    for (const file of files) {
      let text: string
      try {
        text = readFileSync(`${ROOT}/${file}`, 'latin1')
      } catch {
        continue // file cancellato ma non ancora tolto dall'indice
      }
      for (const p of PLACEHOLDERS) {
        if (text.includes(p)) found.push(`${file} (${p})`)
      }
    }
    // Il messaggio dice solo file e segnaposto, mai il contenuto del file.
    expect(found, `Segnaposto ancora presenti: sostituiscili dall'editor web di GitHub in ${found.join(', ')}`).toEqual([])
  })

  it('.github/SECURITY.md riporta la stessa email di src/shared/contact.ts', () => {
    const security = readFileSync(`${ROOT}/.github/SECURITY.md`, 'utf8')
    // Ogni indirizzo email scritto nel file (anche dentro `…` o <…>) deve essere CONTACT_EMAIL.
    const emails = security.match(/[^\s`<>()[\]*]+@[^\s`<>()[\]*]+/g) ?? []
    expect(emails.length, ".github/SECURITY.md non contiene l'email di contatto: scrivila uguale a CONTACT_EMAIL di src/shared/contact.ts").toBeGreaterThan(0)
    for (const e of emails) {
      expect(e.replace(/[.,;:]+$/, ''), '.github/SECURITY.md contiene un\'email diversa da CONTACT_EMAIL di src/shared/contact.ts: le due devono essere identiche').toBe(CONTACT_EMAIL)
    }
  })

  it("l'email di contatto non è un indirizzo usato per i commit", () => {
    // Gli indirizzi di ALLOWED_COMMIT_EMAILS firmano i commit (noreply): non ricevono posta.
    const lower = CONTACT_EMAIL.toLowerCase()
    expect(
      ALLOWED_COMMIT_EMAILS.some((a) => a.toLowerCase() === lower),
      "CONTACT_EMAIL è uno degli indirizzi dei commit (scripts/check-commit-emails.ts), che non ricevono posta: usa l'email dedicata in src/shared/contact.ts",
    ).toBe(false)
  })
})
