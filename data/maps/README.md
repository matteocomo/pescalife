# Dati cartografici PescaLife

Questi file alimentano la mappa delle acque interne in `mappa.html`, raggiungibile da `luoghi.html`. Sono dati cartografici di riferimento, non un inventario di luoghi pescabili, accessi, parcheggi o postazioni.

## Layer

| File | Contenuto | Fonte e versione | Limiti principali |
|---|---|---|---|
| `hydrography.geojson` | Idrografia lineare | Regione Toscana, CTR 1:10.000, edizioni selezionate con volo/edizione 2010 | Non è il reticolo vigente D.C.R. 24/2025; alcune geometrie non hanno un nome leggibile. |
| `water-bodies.geojson` | Idrografia areale e specchi d'acqua | Regione Toscana, CTR 1:10.000, edizioni selezionate con volo/edizione 2010 | La presenza di un poligono non prova che si tratti di un bacino accessibile o pescabile. |
| `roads.geojson` | Aree viarie CTR | Regione Toscana, CTR 1:10.000, edizioni selezionate con volo/edizione 2010 | Sono poligoni, non un grafo stradale; non calcolano percorsi né attestano accessi. |
| `place-labels.geojson` | Toponimi e nomi di elementi idrografici | Regione Toscana, CTR 1:10.000, edizioni selezionate con volo/edizione 2010 | Etichette puntuali; non tutte le denominazioni composte sono rappresentate come un'unica stringa. |
| `communes.geojson` | Confini amministrativi di 18 comuni | ISTAT, limiti generalizzati al 1° gennaio 2026 | Non rappresenta il bacino idrografico; la generalizzazione non è adatta a delimitazioni catastali. |

I dati CTR derivano da 42 sezioni pertinenti all'area di lavoro, trasformate da EPSG:6707 a WGS84 (EPSG:4326) e ritagliate alla selezione dei 18 comuni con un buffer. Le geometrie sono state selezionate dai layer CTR `LIG`, `LMF`, `AIG`, `ASA`, `AVI` e `TTP`; i toponimi altimetrici e le etichette stradali non utili alla lettura sono stati esclusi dal layer dei nomi. I confini comunali sono una selezione amministrativa distinta dal perimetro del bacino.

I conteggi, le dimensioni, la data di acquisizione e gli hash SHA-256 dei file distribuiti sono registrati in [`dataset-registry.csv`](./dataset-registry.csv).

### File ottimizzati per la mappa

La cartella `optimized/` contiene la versione usata da `mappa.html`, generata con `tools/optimize_geojson.py`: le coordinate sono arrotondate a 5 decimali (circa un metro, sufficiente alla scala 1:10.000 su web) e restano solo le proprietà lette dalla mappa (`name`, `section`, `label`, `code`). Il bbox viene ricalcolato sulle geometrie arrotondate. I file in `data/maps/` restano la copia integrale di riferimento; per rigenerare gli ottimizzati eseguire `python3 tools/optimize_geojson.py`.

Le schede dei luoghi collegate alla mappa sono registrate in [`../luoghi/index.json`](../luoghi/index.json): `mapNames` identifica i nomi delle linee CTR e, quando occorre distinguere corsi omonimi, `mapSections` limita la selezione alle sezioni cartografiche elencate. Lo Sterza del bacino del Cecina usa questo filtro per escludere l'omonimo più a nord. L'evidenziazione mostra soltanto le linee nominate nei dati CTR disponibili, non garantisce la copertura integrale del corso e non indica divieti o accessi.

## Fonti e licenze

- Regione Toscana, [Cartografia Tecnica Regionale](https://www.regione.toscana.it/cartografia-tecnica-regionale) e [Geoscopio](https://www.regione.toscana.it/-/geoscopio-wms). Le fonti esaminate riportano indicazioni non concordi: la pagina/risposta di download indica **CC BY 3.0 Italia**, mentre i PDF presenti negli archivi indicano **CC BY 4.0**. La licenza applicabile a queste edizioni deve essere confermata dalla Regione prima della distribuzione o della pubblicazione dei layer.
- ISTAT, [Confini delle unità amministrative](https://www.istat.it/it/archivio/222527), limiti al 1° gennaio 2026. Il pacchetto generalizzato acquisito non include una licenza specifica; verificare le condizioni di riuso ISTAT prima della pubblicazione.
- MapLibre GL JS 6.17.0 è caricato come modulo dalla CDN di unpkg. I glifi tipografici delle etichette sono richiesti a [OpenFreeMap](https://openfreemap.org/). I dati tematici sono locali; le mappe di base sono caricate dai servizi esterni indicati sotto.

### Mappa `mappa.html`

La mappa offre tre stili vettoriali di [OpenFreeMap](https://openfreemap.org/quick_start/) (Liberty, Bright e Positron), una mappa topografica di [OpenTopoMap](https://www.opentopomap.org/about#verwendung) e, su richiesta, un terreno 3D ricavato dalle [Mapzen Terrain Tiles](https://github.com/tilezen/joerd) in formato Terrarium, ospitate nel bucket pubblico AWS `elevation-tiles-prod`. Le tessere altimetriche, basate su SRTM e altre fonti aperte secondo la zona, vengono richieste solo quando il terreno 3D è attivo; l'attribuzione viene mostrata sulla mappa. L'utente può regolare l'enfasi verticale per rendere più leggibili i rilievi, ma ciò non aumenta la precisione delle quote. Il modello è indicativo e non è adatto a misurazioni o navigazione di precisione. Rispettare le condizioni d'uso e i limiti dei servizi e verificare le attribuzioni/licenze dei dati sorgente prima della pubblicazione. In particolare, verificare la compatibilità della licenza CC BY-SA di OpenTopoMap con il prodotto finale. La modalità satellitare non è inclusa finché non viene individuato un servizio e una licenza adatti.

La ricerca usa i GeoJSON locali e non invia il testo cercato a un geocoder. Se l'utente sceglie la geolocalizzazione, la posizione è richiesta dal browser su sua iniziativa e non viene salvata da PescaLife; il caricamento delle tessere sull'area risultante comporta comunque richieste ai servizi cartografici esterni.

L'area navigabile è limitata ai 18 comuni del progetto con un piccolo margine (circa longitudine 10,44–11,22, latitudine 42,95–43,51), mentre la vista iniziale si ferma all'estensione dei dati CTR (circa longitudine 10,45–11,08, latitudine 43,15–43,45): la mappa non permette di allontanarsi fuori dal territorio di lavoro e non carica tessere del resto del mondo. Le posizioni richieste al di fuori di quest'area (geolocalizzazione o collegamenti con coordinate) vengono segnalate senza spostare la mappa.

Il reticolo ufficiale regionale approvato con D.C.R. 24/2025 non è incluso in questi layer: la trasformazione da EPSG:3003 non è stata validata per l'uso web. Non usare la CTR come sostituto della rete aggiornata.

## Avvertenze d'uso

- Le geometrie CTR descrivono la cartografia dell'edizione indicata e possono non riflettere le condizioni attuali.
- La presenza di un corso d'acqua o di uno specchio d'acqua non prova accessibilità, diritto di accesso, pescabilità o presenza di specie.
- I confini ISTAT sono amministrativi; non vanno interpretati come confini idrografici.
- Non usare questi dati per indicare coordinate precise di accessi o postazioni.
- Prima di pubblicare i layer, chiarire le licenze CTR e ISTAT con gli enti titolari.
