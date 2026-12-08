import { afterEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import {
  codePointLength,
  isAuthorized,
  isUsableSitePassword,
  MAX_AUTHORIZATION_LENGTH,
  MIN_PASSWORD_LENGTH,
  parseBasicAuthPassword,
  passwordMatches,
} from './basicAuth'

// Riferimento: RFC 7617 (HTTP Basic Authentication). Password di prova scritta solo nei test.
const PASSWORD = 'test-password-0123456789'

/** Intestazione Basic con `user:password` codificati in UTF-8 e base64 (RFC 7617 §2 e §2.1). */
function basic(credentials: string): string {
  const bytes = new TextEncoder().encode(credentials)
  return `Basic ${btoa(String.fromCharCode(...bytes))}`
}

/** Base64 di byte arbitrari (anche UTF-8 non valido). */
function base64(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parseBasicAuthPassword', () => {
  it('esempio di RFC 7617 §2: "Aladdin:open sesame" → "open sesame"', () => {
    // Valore pubblicato nell'RFC: Authorization: Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==
    expect(parseBasicAuthPassword('Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==')).toBe('open sesame')
  })

  it('esempio di RFC 7617 §2.1 con charset UTF-8: "test:123£" → "123£"', () => {
    // Valore pubblicato nell'RFC: dGVzdDoxMjPCow==
    expect(parseBasicAuthPassword('Basic dGVzdDoxMjPCow==')).toBe('123£')
  })

  it('schema senza distinzione di maiuscole e con più spazi (RFC 9110 §11.1)', () => {
    const token = basic(`u:${PASSWORD}`).slice('Basic '.length)
    for (const header of [`basic ${token}`, `BASIC ${token}`, `Basic   ${token}`]) {
      expect(parseBasicAuthPassword(header), header).toBe(PASSWORD)
    }
  })

  it('la password è ciò che segue il primo ":" (può contenere ":")', () => {
    expect(parseBasicAuthPassword(basic('u:a:b:c'))).toBe('a:b:c')
    expect(parseBasicAuthPassword(basic(':solo-password'))).toBe('solo-password')
    expect(parseBasicAuthPassword(basic('utente:'))).toBe('')
  })

  it('non ASCII corretto (UTF-8 valido, anche fuori dal piano base)', () => {
    expect(parseBasicAuthPassword(basic('ö:pässwörd-☀-𝄞'))).toBe('pässwörd-☀-𝄞')
  })

  it('intestazione assente, vuota o di un altro schema → undefined', () => {
    for (const header of [null, undefined, '', 'Basic', 'Basic ', 'Bearer abc', 'Digest username="a"', `Basic${basic('u:p').slice(6)}`]) {
      expect(parseBasicAuthPassword(header), String(header)).toBeUndefined()
    }
  })

  it('"Basic" senza ":" nelle credenziali → undefined', () => {
    expect(parseBasicAuthPassword(basic(PASSWORD))).toBeUndefined()
  })

  it('base64 non valido o non canonico → undefined', () => {
    for (const header of [
      'Basic ***',
      'Basic dTpw', // valido (u:p)… ma ricontrollato sotto
      'Basic dTpw=', // riempimento sbagliato
      'Basic dTp', // lunghezza non multipla di 4
      'Basic dT pw',
      'Basic dTpw\n',
      'Basic dTpw-_==', // alfabeto URL (RFC 4648 §5), non quello standard
      'Basic QR==', // bit finali non nulli: atob lo accetta come "A", la forma canonica è "QQ=="
      'Basic ====',
      ' Basic dTpw',
    ]) {
      if (header === 'Basic dTpw') {
        expect(parseBasicAuthPassword(header)).toBe('p')
        continue
      }
      expect(parseBasicAuthPassword(header), JSON.stringify(header)).toBeUndefined()
    }
  })

  it('UTF-8 non valido → undefined (niente carattere sostitutivo)', () => {
    const colon = 0x3a
    for (const bad of [
      [0x75, colon, 0xff], // byte mai valido
      [0x75, colon, 0xc3], // sequenza troncata
      [0x75, colon, 0xc0, 0xaf], // forma troppo lunga di "/"
      [0x75, colon, 0xed, 0xa0, 0x80], // surrogato codificato (U+D800)
    ]) {
      expect(parseBasicAuthPassword(`Basic ${base64(bad)}`), bad.join(',')).toBeUndefined()
    }
  })

  it('caratteri di controllo nelle credenziali (RFC 7617 §2) → undefined', () => {
    for (const credentials of [`u:${PASSWORD}\n`, `u\t:${PASSWORD}`, `u:\u0000${PASSWORD}`, `u:${PASSWORD}\u007f`]) {
      expect(parseBasicAuthPassword(basic(credentials)), JSON.stringify(credentials)).toBeUndefined()
    }
  })

  it(`intestazione più lunga di ${MAX_AUTHORIZATION_LENGTH} caratteri → undefined, anche se ben formata`, () => {
    // Prefisso "Basic " (6) + base64 (4 caratteri ogni 3 byte): si cerca la più lunga che sta nel limite.
    const fits = (n: number) => basic(`u:${'a'.repeat(n)}`).length <= MAX_AUTHORIZATION_LENGTH
    let n = 0
    while (fits(n + 1)) n++
    expect(basic(`u:${'a'.repeat(n)}`).length).toBeLessThanOrEqual(MAX_AUTHORIZATION_LENGTH)
    expect(parseBasicAuthPassword(basic(`u:${'a'.repeat(n)}`))).toBe('a'.repeat(n))
    const tooLong = basic(`u:${'a'.repeat(n + 3)}`)
    expect(tooLong.length).toBeGreaterThan(MAX_AUTHORIZATION_LENGTH)
    expect(parseBasicAuthPassword(tooLong)).toBeUndefined()
    expect(parseBasicAuthPassword(`Basic ${'A'.repeat(1_000_000)}`)).toBeUndefined()
  })

  it('proprietà: mai eccezioni, qualunque testo arrivi', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.string().map((s) => `Basic ${s}`)), (header) => {
        const result = parseBasicAuthPassword(header)
        expect(result === undefined || typeof result === 'string').toBe(true)
      }),
      { numRuns: 2000 },
    )
  })

  it('proprietà: andata e ritorno per credenziali senza caratteri di controllo', () => {
    // eslint-disable-next-line no-control-regex
    const noControl = fc.string({ unit: 'grapheme', maxLength: 40 }).filter((s) => !/[\u0000-\u001f\u007f]/.test(s))
    fc.assert(
      fc.property(noControl.filter((s) => !s.includes(':')), noControl, (user, password) => {
        const header = basic(`${user}:${password}`)
        fc.pre(header.length <= MAX_AUTHORIZATION_LENGTH)
        expect(parseBasicAuthPassword(header)).toBe(password)
      }),
      { numRuns: 500 },
    )
  })
})

describe('passwordMatches (confronto a tempo costante)', () => {
  it('uguali → vero; diverse, anche per un solo carattere o per la lunghezza → falso', async () => {
    expect(await passwordMatches(PASSWORD, PASSWORD)).toBe(true)
    expect(await passwordMatches(`${PASSWORD.slice(0, -1)}8`, PASSWORD)).toBe(false)
    expect(await passwordMatches(`${PASSWORD}x`, PASSWORD)).toBe(false)
    expect(await passwordMatches(PASSWORD.slice(0, -1), PASSWORD)).toBe(false)
    expect(await passwordMatches('', PASSWORD)).toBe(false)
  })

  it('stessa password in forma Unicode composta e scomposta → vero (NFC, RFC 7617 §2.1)', async () => {
    const composed = 'caff\u00e8-password-0123456789'
    const decomposed = 'caffe\u0300-password-0123456789'
    expect(composed).not.toBe(decomposed)
    expect(await passwordMatches(decomposed, composed)).toBe(true)
  })

  it('confronta sempre i SHA-256 di entrambe le password (32 byte, indipendenti dalla lunghezza)', async () => {
    const digest = vi.spyOn(crypto.subtle, 'digest')
    await passwordMatches('x', PASSWORD)
    await passwordMatches('y'.repeat(500), PASSWORD)
    expect(digest).toHaveBeenCalledTimes(4)
    for (const call of digest.mock.calls) expect(call[0]).toBe('SHA-256')
  })

  it('verifica strutturale: nessun confronto diretto delle password, XOR accumulato senza uscite anticipate', () => {
    // `Function.prototype.toString` restituisce il codice compilato (commenti esclusi): si
    // controlla che il confronto sia quello a tempo costante e non un `===`/`!==` sulle stringhe,
    // che si fermerebbe al primo carattere diverso. Non dimostra l'assenza di canali laterali
    // (il motore JavaScript resta fuori controllo), ma impedisce che una modifica futura torni
    // al confronto diretto senza far fallire un test.
    const source = passwordMatches.toString()
    expect(source).toMatch(/\^/)
    expect(source).toMatch(/\|=/)
    expect(source).not.toMatch(/\b(received|expected)\s*[!=]==?/)
    expect(source).not.toMatch(/[!=]==?\s*(received|expected)\b/)
    expect(source).not.toMatch(/\b(return|break)\b[^;]*;[\s\S]*\bfor\b/) // nessun return prima del ciclo
    expect(source).not.toMatch(/\bbreak\b/)
    expect(source).not.toMatch(/timingSafeEqual/)
    // Nel ciclo: nessuna uscita anticipata.
    const loop = /for\s*\([^)]*\)\s*([^\n]*)/.exec(source)?.[1] ?? ''
    expect(loop).not.toMatch(/return|break|if\s*\(/)
  })
})

describe('isAuthorized', () => {
  it('password giusta con qualunque nome utente (D12) → vero', async () => {
    for (const user of ['', 'admin', 'mario', 'ö ☀', 'x'.repeat(100)]) {
      expect(await isAuthorized(basic(`${user}:${PASSWORD}`), PASSWORD), user).toBe(true)
    }
  })

  it('password sbagliata, assente o intestazione malformata → falso (mai eccezioni)', async () => {
    for (const header of [
      null,
      undefined,
      '',
      basic('admin:sbagliata-0123456789-0000'),
      basic(`admin:${PASSWORD} `),
      basic(PASSWORD),
      `Basic ${PASSWORD}`,
      `Bearer ${PASSWORD}`,
      `Basic ${base64([0x75, 0x3a, 0xff])}`,
      basic(`u:${'a'.repeat(2000)}`),
    ]) {
      expect(await isAuthorized(header, PASSWORD), String(header).slice(0, 40)).toBe(false)
    }
  })

  it('se il calcolo dell\'impronta fallisce → falso, nessuna eccezione', async () => {
    vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('guasto'))
    expect(await isAuthorized(basic(`u:${PASSWORD}`), PASSWORD)).toBe(false)
  })
})

describe('MIN_PASSWORD_LENGTH e isUsableSitePassword', () => {
  it('limite di 20 caratteri (D13), contati come caratteri Unicode', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(20)
    expect(isUsableSitePassword(undefined)).toBe(false)
    expect(isUsableSitePassword('')).toBe(false)
    expect(isUsableSitePassword('a'.repeat(19))).toBe(false)
    expect(isUsableSitePassword('a'.repeat(20))).toBe(true)
    expect(isUsableSitePassword(PASSWORD)).toBe(true)
    // 10 caratteri fuori dal piano base = 20 unità UTF-16 ma solo 10 caratteri: troppo corta.
    const tenEmoji = '😀'.repeat(10)
    expect(tenEmoji.length).toBe(20)
    expect(codePointLength(tenEmoji)).toBe(10)
    expect(isUsableSitePassword(tenEmoji)).toBe(false)
  })
})
