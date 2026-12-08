import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL, CONTROLLER_NAME } from './contact'

/**
 * Guardia sui dati di contatto (issue #77, D6). Questi test FALLISCONO finché in
 * `src/shared/contact.ts` restano i segnaposto: è voluto, la PR non deve essere unita così.
 * I controlli che leggono file del repository (segnaposto rimasti altrove, copia in
 * `.github/SECURITY.md`, indirizzi dei commit) sono in `src/test/contactConsistency.test.ts`,
 * perché qui (codice di `src/shared`) i moduli di Node sono vietati.
 */
const FILE = 'src/shared/contact.ts'
const HINT = `modificalo in ${FILE} dall'editor web di GitHub (solo il testo tra apici)`

describe('dati di contatto', () => {
  it('nome del titolare compilato', () => {
    expect(CONTROLLER_NAME.includes('[') || CONTROLLER_NAME.includes(']'), `CONTROLLER_NAME contiene ancora un segnaposto tra parentesi quadre: ${HINT}`).toBe(false)
    expect(CONTROLLER_NAME.trim().length, `CONTROLLER_NAME è vuoto: ${HINT}`).toBeGreaterThan(0)
    expect(CONTROLLER_NAME, `CONTROLLER_NAME ha spazi all'inizio o alla fine: ${HINT}`).toBe(CONTROLLER_NAME.trim())
    // 2-100 caratteri: un nome e cognome (o una denominazione) sta comodamente in questo intervallo.
    expect(CONTROLLER_NAME.length >= 2 && CONTROLLER_NAME.length <= 100, `CONTROLLER_NAME deve avere da 2 a 100 caratteri: ${HINT}`).toBe(true)
    expect(/[\p{Cc}<>]/u.test(CONTROLLER_NAME), `CONTROLLER_NAME contiene caratteri non ammessi (< > o caratteri di controllo): ${HINT}`).toBe(false)
  })

  it('email di contatto compilata e ben formata', () => {
    expect(CONTACT_EMAIL.includes('[') || CONTACT_EMAIL.includes(']'), `CONTACT_EMAIL contiene ancora un segnaposto tra parentesi quadre: ${HINT}`).toBe(false)
    expect(/^mailto:/i.test(CONTACT_EMAIL), `CONTACT_EMAIL non deve iniziare con "mailto:": ${HINT}`).toBe(false)
    expect(/[\s<>]/.test(CONTACT_EMAIL), `CONTACT_EMAIL non deve contenere spazi né < >: ${HINT}`).toBe(false)
    const parts = CONTACT_EMAIL.split('@')
    expect(parts.length, `CONTACT_EMAIL deve contenere esattamente una @: ${HINT}`).toBe(2)
    const [local, domain] = parts
    expect(local.length, `CONTACT_EMAIL: manca la parte prima della @: ${HINT}`).toBeGreaterThan(0)
    // Dominio: etichette di lettere, cifre e trattini separate da punti, almeno un punto.
    expect(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain), `CONTACT_EMAIL: il dominio dopo la @ non è valido (serve almeno un punto): ${HINT}`).toBe(true)
  })

  it("l'email di contatto non è un indirizzo noreply", () => {
    // Un indirizzo noreply non riceve posta: chi scrive per la privacy o una vulnerabilità
    // non avrebbe risposta. L'elenco degli indirizzi dei commit è controllato a parte.
    expect(/no-?reply/i.test(CONTACT_EMAIL), `CONTACT_EMAIL è un indirizzo noreply, che non riceve posta: usa l'email dedicata, ${HINT}`).toBe(false)
    expect(/users\.noreply\.github\.com$/i.test(CONTACT_EMAIL), `CONTACT_EMAIL è un indirizzo noreply di GitHub: ${HINT}`).toBe(false)
  })
})
