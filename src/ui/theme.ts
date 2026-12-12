/**
 * Tema chiaro/scuro scelto dall'utente (#96, decisione D1 del PO del 10/12/2026).
 *
 * Due soli stati: `light` (sole) e `dark` (luna). All'apertura NESSUN attributo sull'elemento radice:
 * la palette (`palette.css`, `color-scheme: light dark`) segue il tema del dispositivo e l'interruttore
 * mostra quello in uso; finché l'utente non sceglie, i cambi del sistema si seguono da soli. Una scelta
 * mette `data-theme="light|dark"` su <html> fino alla chiusura o al ricaricamento della pagina:
 * la scelta NON è ricordata e questo modulo non scrive nulla sul dispositivo (lo garantisce
 * `src/test/noDeviceWrites.test.ts`).
 *
 * TypeScript puro (la finestra e l'elemento radice arrivano come parametri, sostituibili nei test).
 */

export type Theme = 'light' | 'dark'

/** Preferenza del sistema per il tema scuro. */
export const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Forza il tema sull'elemento radice. */
export function applyTheme(root: Pick<HTMLElement, 'setAttribute'>, theme: Theme): void {
  root.setAttribute('data-theme', theme)
}

/** Le sole parti di `window` che servono (`matchMedia` può mancare: ambienti senza browser). */
export type ThemeWindow = { matchMedia?: (query: string) => Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'> }

/** Negozio per `useSyncExternalStore`: `getSnapshot` dà il tema in uso (scelto, altrimenti del sistema). */
export type ThemeStore = {
  subscribe: (onChange: () => void) => () => void
  getSnapshot: () => Theme
  choose: (theme: Theme) => void
  /** Inverte il tema in uso (chiaro ↔ scuro), anche se non è mai stato scelto (#115). */
  toggle: () => void
}

export function createThemeStore(win: ThemeWindow, root: Pick<HTMLElement, 'setAttribute'>): ThemeStore {
  const mq = win.matchMedia?.(DARK_QUERY)
  const listeners = new Set<() => void>()
  let chosen: Theme | null = null
  const current = (): Theme => chosen ?? (mq?.matches ? 'dark' : 'light')
  const store: ThemeStore = {
    getSnapshot: current,
    subscribe(onChange) {
      listeners.add(onChange)
      mq?.addEventListener('change', onChange)
      return () => {
        listeners.delete(onChange)
        mq?.removeEventListener('change', onChange)
      }
    },
    choose(theme) {
      chosen = theme
      applyTheme(root, theme)
      listeners.forEach((l) => l())
    },
    toggle: () => store.choose(current() === 'dark' ? 'light' : 'dark'),
  }
  return store
}

let browserStore: ThemeStore | null = null
/** Negozio della pagina vera (uno solo: la scelta vale per tutta la pagina). */
export function getBrowserThemeStore(): ThemeStore {
  return (browserStore ??= createThemeStore(window, document.documentElement))
}

/** Testo dell'interruttore. */
/** Nome accessibile FISSO dell'interruttore (#115): lo stato lo dice `aria-checked`, non il nome. */
export const THEME_SWITCH_LABEL = 'Tema scuro'
