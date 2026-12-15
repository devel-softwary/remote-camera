# Remote Camera POC

MVP per usare uno smartphone come camera remota e un PC/secondo smartphone come controller.

## Funzioni

- live video via WebRTC
- signaling e comando di scatto via WebSocket
- stanza con codice casuale
- QR code per aprire direttamente la camera del telefono
- secondo QR per un controller mobile concorrente
- modalità con un solo telefono, senza streaming remoto
- camera anteriore/posteriore
- scatto remoto
- `ImageCapture.takePhoto()` quando supportato, con fallback a frame JPEG dal video
- punti foto nominati, con scatti generici in `uploads/<progetto>/<punto-foto>`
- profilo Maradona con archivio `DAM/TRxx/<faccia>/Nxxx` e filename progressivo
- più layer immagine o CAD per progetto, con punti foto associati alla planimetria
- salvataggio automatico su disco locale; con Docker i file restano in `./uploads`
- coda foto sul telefono con upload manuale o immediato
- download ZIP dell'intero progetto dal controller, con struttura per area
- download Excel per ogni nodo Maradona basato sul modello di rilievo, con dati nodo e link pubblici alle foto
- STUN incluso; TURN configurabile via variabili d'ambiente

## Avvio rapido

```bash
npm install
npm start
```

Apri:

- Controller: `http://localhost:3000/controller.html`
- Camera: il link/QR viene generato dal controller.

## Importante: HTTPS

`getUserMedia()` richiede un **secure context**. `localhost` è consentito, ma su un telefono che apre `http://IP-DELLA-LAN:3000` la camera può essere bloccata dal browser.

Per test reali tra PC e smartphone esponi quindi il servizio in HTTPS, ad esempio dietro Caddy/Nginx.

Esempio Caddy:

```caddy
camera.example.com {
    reverse_proxy remote-camera:3000
}
```

Se Node gira fuori dalla rete Docker di Caddy:

```caddy
camera.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Imposta anche:

```env
PUBLIC_BASE_URL=https://camera.example.com
```

`PUBLIC_BASE_URL` è necessario per produrre URL assoluti delle foto da inserire in Excel. Il dominio deve essere raggiungibile dall'esterno e il reverse proxy deve inoltrare anche `/uploads/`.

`MARADONA_JOB_CODE` definisce la commessa negli Excel di dettaglio nodo; finché non viene configurata usa `XXXX`.

## Docker

```bash
cp .env.example .env
docker compose up -d --build
```

Le foto generiche vengono scritte in `./uploads/<progetto>/<area>`. Quelle Maradona usano `./uploads/DAM/TRxx/<faccia>/Nxxx`. Per l'avvio senza Docker, imposta `PHOTO_STORAGE_DIR` con un percorso assoluto, oppure usa la cartella `uploads` del progetto.

Il container usa `PUID` e `PGID` per salvare le foto con l'utente host. Impostali in `.env` con `id -u` e `id -g`. Per correggere file già creati come root, esegui una volta `sudo chown -R $(id -u):$(id -g) uploads` e riavvia il container.

## Dispositivi su reti diverse

Lo STUN pubblico è sufficiente in molte reti, ma non in tutte. Per una soluzione affidabile serve un server TURN (ad esempio coturn):

```env
TURN_URL=turn:turn.example.com:3478
TURN_USERNAME=myuser
TURN_CREDENTIAL=mypassword
```

Per TURN TLS puoi usare, per esempio, `turns:turn.example.com:5349` se il server è configurato di conseguenza.

## Flusso

1. Apri `/controller.html` e crea un progetto.
2. Aggiungi uno o più layer, seleziona quello attivo, crea i punti foto e seleziona quello da rilevare.
3. Crea una sessione dalla colonna destra e scansiona il QR dallo smartphone.
4. Premi **Avvia camera** e concedi il permesso.
5. Scatta le foto: vengono archiviate nel punto foto attivo. Lo stesso QR può riconnettere il dispositivo fino alla scadenza.
6. Per un'altra area, selezionala nel controller: la camera resta connessa e le foto finiscono nella rispettiva cartella.
7. Con la sessione aperta, seleziona il progetto e premi **Scarica ZIP** per salvarne tutte le foto sul computer del browser.

Per lavorare senza secondo dispositivo, premi **Apri modalità singolo telefono**, quindi scegli progetto e punto nella pagina camera. Ogni scatto entra prima nella coda locale. Premi **Sincronizza ora** quando vuoi usare la rete, oppure abilita **Carica subito**.

La sezione **Foto del punto** mostra insieme gli scatti ancora sul telefono e quelli già archiviati sul server. Tocca una miniatura per aprire l'originale.

Da **Nuovo progetto** puoi creare un lavoro generico o Maradona e il suo primo punto senza tornare al controller.

Zoom, torcia, autofocus, focus manuale, touch-to-focus e flash fotografico compaiono solo quando supportati dal browser e dalla camera. **Torcia** è luce continua; **Flash foto** viene applicato allo scatto tramite Image Capture.

## Limiti del POC

- le foto transitano come Data URL JSON su WebSocket: semplice, ma non ottimale per immagini molto grandi;
- non c'è autenticazione;
- una stanza supporta un controller centrale, un controller mobile e una camera; solo il centrale gestisce progetto, area e salvataggio;
- nessuna persistenza lato server;
- la PWA/browser deve restare attiva: schermo bloccato/background può sospendere camera e WebRTC;
- per produzione conviene trasferire la foto in binario o via upload HTTP firmato e aggiungere autenticazione, timeout e controllo accessi.

## Passo successivo consigliato

Per produzione:

- TURN/coturn;
- token di sessione riusabile e vincolato al progetto; il controller centrale seleziona l'area attiva per ogni scatto;
- WebSocket autenticato;
- upload binario della foto;
- storage S3/Supabase;
- PWA installabile;
- comandi zoom/torcia/focus dove supportati;
- eventuale app Android nativa per funzionamento più robusto in background.
# remote-camera
# remote-camera
