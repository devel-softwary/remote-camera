# Flusso punto foto

1. Creare o selezionare un progetto.
2. Nel box “Layer”, aggiungere una o più planimetrie PNG, JPG, WEBP, GIF, DWG o DXF. Selezionare il layer attivo per visualizzarlo; i file restano salvati nel browser.
3. Posizionare i punti foto sul layer attivo e assegnare a ciascuno un nome univoco nel progetto. Tutti i punti vengono mostrati nel box laterale “Punto foto”; selezionandone uno si riapre il layer a cui appartiene.
   Dall'elenco è possibile rinominare un punto o eliminarlo; l'eliminazione rimuove i metadati e le miniature locali, non i file originali già salvati sul disco.
   Il doppio click sul layer crea direttamente un nuovo punto nella posizione scelta e apre il campo del nome.
   Eliminare un layer non elimina i punti foto né le foto già archiviate.
4. Selezionare un punto dall'elenco e premere “Avvia sessione”. Vengono generati sessione e QR per iniziare il rilievo; il controller può poi cambiare punto attivo senza scollegare la camera.
5. Ogni foto viene autorizzata dalla sessione e salvata in `uploads/<progetto>/<punto-foto>`.
6. Chiudere un punto per bloccare nuovi scatti; è possibile riaprirlo senza perdere le foto già archiviate.

I nomi di progetto e area non possono contenere separatori di percorso o caratteri riservati.

Il DWG binario viene acquisito come layer del progetto, ma richiede ancora la conversione server-side in DXF per essere visualizzato nel browser.
