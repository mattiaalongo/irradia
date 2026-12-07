/**
 * Protezione del sito dimostrativo con una password condivisa (fase 6, issue #77, decisioni del PO
 * del 07/12/2026): HTTP Basic Authentication, RFC 7617 (https://www.rfc-editor.org/rfc/rfc7617).
 *
 * Il nome utente è **ignorato** (D12): conta solo la password, uguale per tutti.
 * Funzioni pure, solo API web standard (`atob`, `btoa`, `TextDecoder`, `crypto.subtle`):
 * nessuna eccezione verso chi chiama, qualunque cosa arrivi nell'intestazione.
 */

/**
 * Lunghezza minima della password del sito, in caratteri Unicode (D13).
 *
 * Motivo: la password è l'unico fattore, la condividono più persone e non c'è alcun limite ai
 * tentativi (scartato dal PO il 07/12/2026, issue #77): tutta la protezione sta nell'entropia.
 * Una password casuale di 20 caratteri vale 20 · log2 64 = 120 bit se base64url (64 simboli),
 * 20 · log2 62 ≈ 119 bit se alfanumerica. Anche a un miliardo di tentativi al secondo, ben oltre
 * ciò che una funzione via rete regge, servirebbero in media ~2^89 s (oltre 10^19 anni).
 * Il minimo vale solo se la password è generata a caso (`docs/pubblicazione.md`), non scelta a mano.
 * Con un segreto più corto la funzione risponde 503 a tutto invece di esporre il sito.
 */
export const MIN_PASSWORD_LENGTH = 20

/**
 * Lunghezza massima dell'intestazione `Authorization` accettata, in caratteri (1 kB). Una
 * password di 20-100 caratteri sta molto sotto; oltre non si decodifica nulla (niente lavoro
 * inutile su intestazioni enormi).
 */
export const MAX_AUTHORIZATION_LENGTH = 1024

/** Numero di caratteri Unicode (punti di codice, non unità UTF-16) di un testo. */
export function codePointLength(text: string): number {
  return Array.from(text).length
}

/** Vero se la password configurata è abbastanza lunga da proteggere il sito. */
export function isUsableSitePassword(password: string | undefined): password is string {
  return typeof password === 'string' && codePointLength(password) >= MIN_PASSWORD_LENGTH
}

// Schema "Basic" (maiuscole indifferenti, RFC 7617 §2 e RFC 9110 §11.1), uno o più spazi, poi le
// credenziali in base64 standard (RFC 4648 §4) con il riempimento obbligatorio.
const BASIC_PATTERN = /^basic +([A-Za-z0-9+/]+={0,2})$/i

// Caratteri di controllo (CTL, RFC 5234 B.1): RFC 7617 §2 li esclude da nome utente e password.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/**
 * Password contenuta in un'intestazione `Authorization: Basic …`, oppure `undefined` se
 * l'intestazione manca, è più lunga di `MAX_AUTHORIZATION_LENGTH`, non è "Basic", non è base64
 * canonico, non è UTF-8 valido, non contiene `:` o contiene caratteri di controllo.
 * La password è ciò che segue il **primo** `:` (RFC 7617 §2: il nome utente non può contenerlo,
 * la password sì). Mai eccezioni.
 */
export function parseBasicAuthPassword(header: string | null | undefined): string | undefined {
  if (typeof header !== 'string' || header.length > MAX_AUTHORIZATION_LENGTH) return undefined
  const match = BASIC_PATTERN.exec(header)
  if (match === null) return undefined
  const encoded = match[1]
  if (encoded.length % 4 !== 0) return undefined

  let binary: string
  try {
    binary = atob(encoded)
    // `atob` è tollerante (bit finali non nulli, es. "QR==" = "QQ=="): si accetta solo la forma
    // canonica, quella che ricodificata torna identica.
    if (btoa(binary) !== encoded) return undefined
  } catch {
    return undefined
  }

  let decoded: string
  try {
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    // `fatal`: una sequenza UTF-8 non valida è un errore, non un carattere sostitutivo (RFC 7617
    // §2.1, charset="UTF-8"). `ignoreBOM`: i byte restano quelli inviati.
    decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return undefined
  }

  const colon = decoded.indexOf(':')
  if (colon < 0 || CONTROL_CHARS.test(decoded)) return undefined
  return decoded.slice(colon + 1)
}

/** SHA-256 del testo in UTF-8, dopo la normalizzazione NFC. */
async function sha256(text: string): Promise<Uint8Array> {
  // NFC: RFC 7617 §2.1 chiede di normalizzare le credenziali UTF-8 (forma Net-Unicode, RFC 5198,
  // cioè NFC), così la stessa password scritta su sistemi diversi (es. "è" composto o scomposto)
  // dà gli stessi byte.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.normalize('NFC')))
  return new Uint8Array(digest)
}

/**
 * Confronto della password ricevuta con quella attesa **a tempo costante**: si confrontano i
 * SHA-256 delle due (sempre 32 byte, qualunque sia la lunghezza delle password, che quindi non
 * trapela dal tempo) con un OR accumulato degli XOR byte per byte, senza uscite anticipate.
 * Niente `===` sulle stringhe (si fermerebbe al primo carattere diverso) e niente
 * `crypto.subtle.timingSafeEqual` (esiste solo su Cloudflare, non in Node né nei test).
 * Riferimento: OWASP, "Authentication Cheat Sheet" (confronto delle credenziali a tempo costante).
 */
export async function passwordMatches(received: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(received), sha256(expected)])
  let diff = a.length ^ b.length
  for (let i = 0; i < 32; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

/**
 * Vero solo se `header` è un'intestazione Basic valida con la password `expected` (nome utente
 * qualsiasi). Mai eccezioni.
 */
export async function isAuthorized(header: string | null | undefined, expected: string): Promise<boolean> {
  const password = parseBasicAuthPassword(header)
  if (password === undefined) return false
  try {
    return await passwordMatches(password, expected)
  } catch {
    return false
  }
}
