# Pubblicazione su Cloudflare Workers: istruzioni per il Project Owner

Queste istruzioni servono **una volta sola**, prima della prima pubblicazione. Dopo, ogni
unione su `main` con la CI verde pubblica il sito da sola (decisione D3, issue #77).
Finché non le hai eseguite, il job `Deploy (Cloudflare)` della CI **salta in verde** con la
nota "Deploy saltato": `main` non diventa rosso.

Cosa verrà pubblicato: l'app dietro **una password condivisa** (D13), non indicizzabile
(D15), senza cookie e senza log (D4), su un indirizzo `https://irradia.<tuo-sottodominio>.workers.dev`
(D1). Tutto il codice sta in questo repository; su Cloudflare non carichi nulla a mano.

> **Chi può conoscere il sito.** Fino all'unione della PR 3 della fase 6 (#86: informativa sulla
> privacy, nuovo piè di pagina, pagina delle licenze, email di contatto) indirizzo e password non
> si davano a nessuno (decisione del PO del 07/12/2026, issue #77). Dopo l'unione e la verifica del
> passo 6.4 il sito **si può far conoscere a chi chiede l'accesso** (il contatto è in
> `.github/SECURITY.md` e nel piè di pagina): indirizzo e password si danno a una persona alla
> volta, in privato. La password resta: il sito è dimostrativo e non indicizzato (D15). Il nome
> del sito non è segreto (D21: lo vedono OpenStreetMap nel Referer e PVGIS nell'intestazione
> `CF-Worker`), la protezione è solo la password.

> Regola generale: **nessun segreto va scritto nel repository, in una issue, in una PR o in
> una chat.** Si inseriscono solo nei campi protetti indicati sotto. Le impostazioni di sicurezza
> (account, token, ambiente GitHub) le fai tu: né la sessione né gli agenti le toccano.

## 1. Account Cloudflare

1. Crea l'account su <https://dash.cloudflare.com/sign-up> con **l'email dedicata** al progetto
   (non quella personale: l'indirizzo di registrazione compare nei messaggi di Cloudflare).
   *Motivo: separare questo servizio dai tuoi account personali e poterlo cedere o chiudere senza effetti altrove.*
2. **Non inserire nessuna carta**: il piano gratuito ("Workers Free") non la richiede per
   pubblicare un Worker. Se Cloudflare te la chiedesse in un passo, fermati e scrivi al Technical
   Leader. *Motivo: senza carta non è possibile spendere per errore; superata la quota gratuita
   il sito risponde con un errore invece di costare.*
3. **Attiva l'autenticazione a due fattori** (profilo → *Authentication* → *Two-factor
   authentication*, meglio con un'app di autenticazione; conserva i codici di recupero nel tuo
   gestore di password). *Motivo: chi entra nell'account può cambiare il codice pubblicato.*
4. **Sottodominio `workers.dev`**: menu a sinistra *Compute* → *Workers e Pages*; nella colonna di
   destra, riquadro **«Dettagli account»** → riga **«Sottodominio»** → **icona a matita**
   (pannello in inglese: *Account details* → *Subdomain*). Cloudflare ne assegna uno da solo, che
   può somigliare all'email di registrazione (così è successo l'08/12/2026): **cambialo** con un
   nome **neutro, senza nome, cognome o iniziali** e non legato a un solo progetto (es. due parole
   e qualche carattere casuale). *Motivo: l'indirizzo è `irradia.<sottodominio>.workers.dev` e
   finisce nelle barre dei browser e in ogni link inoltrato; il sottodominio vale per tutti i
   Worker dell'account, anche quelli futuri. È una scelta di privacy: le condizioni della
   Developer Platform di Cloudflare (Service-Specific Terms, versione del 28/09/2026) vietano
   sottodomini con termini ingannevoli o offensivi o con nomi di **altre** aziende,
   organizzazioni o persone, non il proprio nome.* Meglio farlo prima del primo deploy, quando
   nessun indirizzo è in uso; se lo cambi dopo, aggiorna anche il segreto `DEPLOY_URL` (sezione 4)
   e l'indirizzo vecchio smette di funzionare.

## 2. Token API per la CI (permessi minimi)

La CI ha bisogno di un "token API" e dell'"ID account" per pubblicare.

1. *Manage account* → *Account API tokens* (<https://dash.cloudflare.com/?to=/:account/api-tokens>)
   → *Create Token*. (Oppure *Create Custom Token*, se il modello non compare.)
2. Permessi: **un solo permesso**, `Account` → `Workers Scripts` → **Edit**. Nient'altro:
   niente KV, R2, DNS, zone, `Create Additional Tokens`. Il modello di Cloudflare *"Edit Cloudflare
   Workers"* ne aggiunge molti altri (rotte, KV, R2, lettura di profilo e iscrizioni): **non usarlo**.
   *Motivo: se il token venisse rubato, potrebbe solo sostituire il codice di questo Worker.*
   (Fonte: documentazione Cloudflare "Deploy Workers with GitHub Actions" e "API token
   templates", letta il 07/12/2026; il modello "solo Workers Scripts" è quello indicato lì come
   "Workers scripts only".)
3. *Account Resources*: **Include → solo il tuo account** (non "All accounts").
4. (Consigliato) *TTL*: imposta una scadenza, es. 12 mesi, e mettiti un promemoria per rifarlo.
   Non impostare filtri per indirizzo IP: i server di GitHub cambiano indirizzo.
5. *Continue to summary* → *Create Token*. **Il token compare una volta sola**: copialo subito
   nel passo 4 (non in un file, non in chat).
6. **Se il primo deploy fallisce** con un errore di permessi, l'errore dice quale permesso manca
   (verosimilmente `Account Settings: Read`): aggiungi **solo quello** e riprova. Non si può
   provare dal cloud senza un account, per questo il permesso minimo va confermato al primo uso.

**ID account**: *Account home* → premi `Ctrl+K` → scrivi `Copy account ID` → invio. È un
identificativo, non un segreto, ma lo teniamo comunque tra i segreti di GitHub.

## 3. Password del sito (`SITE_PASSWORD`)

È la password che dovrai dare a chi vuoi far entrare (D13: **almeno 20 caratteri**; il Worker
rifiuta con "servizio non disponibile" una password più corta, quindi un errore qui non lascia
il sito aperto).

1. Genera una password casuale (sul tuo PC, con Node installato):

   ```
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```

   Stampa 32 caratteri. *Motivo: una password scelta a mano è più facile da indovinare; il
   sito è su Internet e chiunque può provare.* Salvala nel gestore di password.
2. Impostala **sul Worker** (non su GitHub: la CI non deve mai conoscerla), **prima** di unire la
   PR che pubblica. Non serve la cartella del progetto: si indica il nome del Worker. In
   **PowerShell** su Windows usa `npx.cmd` (PowerShell blocca lo script `npx.ps1`; meglio non
   cambiare la sua *Execution Policy*, che abbasserebbe la protezione di tutto il PC); su macOS e
   Linux usa `npx` e, al posto della prima riga, `export WRANGLER_SEND_METRICS=false`. Un comando
   alla volta:

   ```
   $env:WRANGLER_SEND_METRICS="false"
   npx.cmd wrangler@4.166.0 login
   npx.cmd wrangler@4.166.0 secret put SITE_PASSWORD --name irradia
   npx.cmd wrangler@4.166.0 logout
   ```

   - La prima riga spegne l'invio di statistiche d'uso di wrangler (vale solo per quella finestra).
   - `@4.166.0` è la stessa versione fissata in `package.json` e controllata: senza numero `npx`
     scaricherebbe l'ultima, non verificata. Alla prima esecuzione chiede di installarla: rispondi `y`.
   - `login` apre il browser sulla pagina «Wrangler wants to access your account» di Cloudflare:
     controlla che l'account in alto a destra sia quello dedicato e premi *Authorize* (accetti
     l'informativa privacy di wrangler). Chiede circa 30 permessi: è normale, per questo subito
     dopo si fa `logout`.
   - `secret put` chiede se creare il Worker `irradia` (rispondi sì) e poi il valore in un campo
     nascosto: incollalo lì, non sulla riga del comando.
   - `logout` toglie al PC l'accesso ampio dato con `login`. Poi controlla in *My Profile* →
     *Access Management* → *Connected Applications* che wrangler non compaia più.

   *Motivo dell'ordine: `wrangler.jsonc` richiede il segreto (`secrets.required`): il deploy
   si ferma se manca, così il sito non può mai partire senza password.* Procedura provata dal PO
   l'08/12/2026.
3. Per cambiare la password in futuro ripeti `login`, `secret put` e `logout` come sopra.
   Il valore non si può rileggere da nessuna parte, solo sostituire.

Il browser chiede utente e password: **l'utente può essere qualsiasi** (anche vuoto), conta
solo la password.

## 4. GitHub: ambiente `production`

1. Repository → *Settings* → *Environments* → *New environment* → nome esatto **`production`**.
2. In *Deployment branches and tags* scegli **Selected branches and tags** e aggiungi **`main`**.
   *Motivo: nessun altro ramo, nemmeno per errore, potrà leggere i segreti.*
3. *Environment secrets* → *Add secret*:
   - `CLOUDFLARE_API_TOKEN` = il token del passo 2;
   - `CLOUDFLARE_ACCOUNT_ID` = l'ID account;
   - `DEPLOY_URL` = `https://irradia.<tuo-sottodominio>.workers.dev` (senza `/` finale). La
     usa la prova di funzionamento. **Deve essere un segreto, non una variabile**: non dà accesso
     a nulla, ma i log della CI sono pubblici e GitHub scrive in chiaro le variabili di un passo
     prima di eseguirlo (al primo deploy, l'08/12/2026, l'indirizzo è comparso così nel log, poi
     cancellato). I segreti sono oscurati ovunque. Se esiste anche una *variabile* `DEPLOY_URL`,
     il deploy si ferma con un errore finché non la cancelli; se il segreto manca, si ferma prima
     di pubblicare.
4. *Environment variables* → *Add variable*:
   - (facoltativa) `TILE_URL` = indirizzo delle tessere della mappa, solo se un giorno non si
     userà più OpenStreetMap standard: `https://…/{z}/{x}/{y}.png`. Vuota = OpenStreetMap. Un
     valore non valido **ferma la pubblicazione** senza toccare il sito online. Cambiarla =
     nuova pubblicazione (si rilancia il job `Deploy`), senza modificare il codice.
5. Non aggiungere "Required reviewers": sei l'unico umano e il deploy partirebbe solo dopo un
   tuo clic in più. Il controllo vero è la CI verde prima dell'unione.

Quando l'ambiente ha i due segreti, la prossima unione su `main` pubblica. Per pubblicare
subito: *Actions* → l'ultima esecuzione su `main` → *Re-run all jobs*.

## 5. Cosa spegnere nel pannello Cloudflare

`wrangler.jsonc` imposta già: nessun log né traccia (*observability* spenta), nessun indirizzo
di anteprima per versione (`preview_urls: false`). Dopo il primo deploy, in *Workers & Pages* →
`irradia` → *Settings* controlla (i nomi dei menu possono cambiare):

- **Observability / Workers Logs / Logpush / Tail**: tutto *spento* (D4: il piè di pagina
  promette di non registrare nulla);
- **Domains & Routes**: attivo solo `workers.dev`; **Preview URLs / Version URLs** spenti;
- **Web Analytics** e qualunque opzione che *inserisce uno script* o un cookie: spenti.
  *Motivo: il sito dichiara "niente cookie" e una CSP che vieta script esterni; uno script
  iniettato rompe entrambe le promesse.* **Rocket Loader**, **Email Address Obfuscation** e
  **Auto Minify** sono impostazioni di una *zona* (dominio tuo): su `workers.dev` non si
  applicano; se un giorno userai un dominio proprio vanno spente lì.
- **Cloudflare Access / WAF**: non richiesti.

## 6. Come verificare

1. Dopo il deploy, il job `Deploy (Cloudflare)` esegue da solo `scripts/check-deploy.ts`: senza
   password la pagina e i file statici rispondono **401** con `WWW-Authenticate`, `X-Robots-Tag:
   noindex`, CSP, nessun `Set-Cookie`; `/robots.txt` risponde **200** con `Disallow: /`. Se il
   job è verde, queste promesse sono verificate sull'indirizzo vero.
2. A mano, dal tuo PC (sostituisci l'indirizzo):

   ```
   curl -si https://irradia.<tuo-sottodominio>.workers.dev/ | head -20
   curl -s  https://irradia.<tuo-sottodominio>.workers.dev/robots.txt
   ```

   La prima deve mostrare `HTTP/2 401`. Poi apri l'indirizzo nel browser: chiede la password;
   dopo averla inserita deve comparire l'app, con la mappa e il calcolo (che scarica i dati da
   PVGIS attraverso il Worker).
3. Controlla in *Workers & Pages* → `irradia` che non compaiano log di richieste.
4. **Pagine documento, dopo il primo deploy che le contiene (PR 3 della fase 6)**, a mano:
   - nel browser, con la password: dal piè di pagina apri **«Informativa sulla privacy»** e
     **«Licenze»**. Ognuna deve aprirsi **in una nuova scheda** (l'app resta aperta con i valori
     inseriti), con l'aspetto dell'app (intestazione sul cielo, carattere Figtree; #97), il nome del titolare e l'email di contatto
     scritti per intero (nessun testo tra `%`), e la pagina delle licenze deve elencare React,
     React DOM, scheduler, Leaflet, Vite, Rolldown e i caratteri;
   - senza password (sostituisci l'indirizzo):

     ```
     curl -si https://irradia.<tuo-sottodominio>.workers.dev/informativa | head -20
     curl -si https://irradia.<tuo-sottodominio>.workers.dev/licenze | head -20
     ```

     entrambe devono rispondere `HTTP/2 401`, come la pagina principale;
   - il vecchio indirizzo con l'estensione deve **reindirizzare** all'indirizzo senza
     estensione mantenendo le nostre intestazioni. Con la password (scritta nella finestra, non
     sulla riga del comando: `-u x` la chiede senza mostrarla):

     ```
     curl -si -u x https://irradia.<tuo-sottodominio>.workers.dev/informativa.html | head -20
     ```

     deve mostrare un codice 3xx con `Location` che termina con `/informativa`, e anche `X-Robots-Tag: noindex`
     e `Content-Security-Policy`. Se mancano, il reindirizzamento non passa dal Worker: fermati
     e scrivi al Technical Leader.

## Limiti e promemoria

- **Quota gratuita**: 100.000 richieste al giorno e 10 ms di CPU per richiesta (documentazione
  Cloudflare "Limits", letta il 07/12/2026). Con `run_worker_first` **anche ogni file statico
  conta come richiesta**: una visita ne fa circa una dozzina (pagina, script, stile, caratteri,
  dati), quindi il tetto equivale a circa 8.000 visite al giorno. Superato, il sito risponde con
  un errore fino al giorno dopo (l'app mostra "dati non disponibili").
- **Il token e la password scadono o si perdono**: rifai il passo 2 o 3. Non serve toccare il codice.
- **Aggiornare `wrangler`**: lo fa Dependabot (versione esatta in `package.json`). Con ogni
  aggiornamento controlla che il job `Deploy` resti verde; se compare un avviso su
  `compatibility_date`, si aggiorna a mano in `wrangler.jsonc` (con una PR).
- **Nessun limite ai tentativi di password**: la protezione è la password casuale di almeno 20 caratteri (circa 119 bit), che nessuno può indovinare provando. Per questo va generata come al passo 3, non scelta a mano.
