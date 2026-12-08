// Titolare e contatto del sito (fase 6, PR 3, issue #77; decisioni D6, D6a, D6b del PO).
//
// È l'UNICO punto del codice in cui stanno il nome del titolare e l'email di contatto:
// informativa, piè di pagina e pagina delle licenze li leggono da qui, così non possono
// divergere. L'unica altra copia dell'email è in `.github/SECURITY.md` (testo per GitHub,
// non codice): un test controlla che sia identica.
//
// Il PO modifica questo file dall'editor web di GitHub. Finché restano i segnaposto tra
// parentesi quadre, i test `contact.test.ts` e `src/test/contactConsistency.test.ts`
// falliscono di proposito: la PR non si può unire con i segnaposto.
//
// Modulo senza dipendenze, come gli altri di `src/shared`.

// ↓↓↓ Sostituisci solo il testo tra apici (lascia gli apici e il punto e virgola). ↓↓↓
export const CONTROLLER_NAME = 'Mattia Longo'
export const CONTACT_EMAIL = 'mattialongo.lab@protonmail.com'
// ↑↑↑ Ricorda di scrivere la stessa email anche in .github/SECURITY.md. ↑↑↑
