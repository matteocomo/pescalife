const DATA_PATH = "data/maps/optimized/";

(async () => {
    const mapElement = document.getElementById("preview-map");
    if (!mapElement) return;

    // Mappa, stili e tessere arrivano da servizi esterni: attendi il consenso
    // raccolto dal banner iniziale prima di contattarli.
    function waitForConsent() {
        const consent = window.PescaLifeConsent;
        if (!consent || consent.isGranted()) return Promise.resolve();
        return new Promise(resolve => consent.whenGranted(resolve));
    }

    function loadMapLibreStyles() {
        const url = "https://unpkg.com/maplibre-gl@6.17.0/dist/maplibre-gl.css";
        if (document.querySelector(`link[rel="stylesheet"][href="${url}"]`)) return Promise.resolve();
        return new Promise(resolve => {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = url;
            link.addEventListener("load", resolve, { once: true });
            link.addEventListener("error", resolve, { once: true });
            document.head.append(link);
        });
    }

    await waitForConsent();

    const status = document.getElementById("map-status");
    const locationButton = document.getElementById("map-location");
    const searchInput = document.getElementById("map-search");
    const searchForm = document.getElementById("map-search-form");
    const searchResults = document.getElementById("map-search-results");
    const currentControlsLabel = document.getElementById("map-controls-current");
    const layerInputs = [...document.querySelectorAll("[data-map-layer]")];
    const styleInputs = [...document.querySelectorAll('input[name="map-style"]')];
    const terrain3dInput = document.getElementById("map-terrain-3d");
    const terrain3dSettings = document.getElementById("map-terrain-3d-settings");
    const terrainExaggerationInput = document.getElementById("map-terrain-exaggeration");
    const terrainExaggerationValue = document.getElementById("map-terrain-exaggeration-value");
    const guideDialog = document.getElementById("map-guide");
    const guideOpenButton = document.getElementById("map-guide-open");
    const mapPanel = document.querySelector(".preview-map-panel");
    const mapExpandButton = document.getElementById("map-expand");
    const mapCollapseButton = document.getElementById("map-collapse");
    const gestureHint = document.getElementById("map-gesture-hint");
    const gestureHintText = document.getElementById("map-gesture-hint-text");
    const gestureHintExpandButton = document.getElementById("map-gesture-hint-expand");
    const mapLoading = document.getElementById("map-loading");
    const coarsePointer = window.matchMedia("(pointer: coarse)");
    const isMacPlatform = navigator.userAgent.includes("Mac");
    const guideCount = document.getElementById("map-guide-count");
    const guideProgress = document.getElementById("map-guide-progress");
    const guideStepText = document.getElementById("map-guide-step-text");
    const guideBackButton = document.getElementById("map-guide-back");
    const guideNextButton = document.getElementById("map-guide-next");
    const guideSteps = [
        "Cerca un comune o un luogo usando il campo di ricerca.",
        "Apri “Aspetto e informazioni” per scegliere lo stile, attivare il terreno 3D o mostrare i livelli.",
        "Avvicinati e tocca un corso d’acqua per leggerne il nome e la tipologia."
    ];
    // Limite massimo di navigazione: i 18 comuni del progetto più un piccolo margine
    // (circa 5%). Tenere la mappa su quest'area evita di caricare tessere inutili e di
    // poter vagare sul resto del mondo, dove non c'è nulla da leggere.
    const areaBounds = [[10.44425, 42.94528], [11.21812, 43.5109]];
    // Cartografia tematica CTR disponibile in data/maps/optimized (idrografia, specchi
    // d'acqua, aree viarie, toponimi): lon 10,4479–11,0824, lat 43,1490–43,4490.
    // La vista iniziale si ferma qui, dove ci sono i dati da leggere.
    const dataBounds = [[10.4479, 43.149], [11.08239, 43.44902]];
    const definitions = {
        waterways: { file: "hydrography.geojson", source: "waterways-source" },
        waterbodies: { file: "water-bodies.geojson", source: "waterbodies-source" },
        roads: { file: "roads.geojson", source: "roads-source" },
        places: { file: "place-labels.geojson", source: "places-source" },
        communes: { file: "communes.geojson", source: "communes-source" }
    };
    const terrainSourceId = "terrain-dem";
    const terrainHillshadeSourceId = "terrain-dem-hillshade";
    const terrainHillshadeLayerId = "terrain-hillshade";
    const layerIds = {
        waterbodies: ["waterbodies-fill", "waterbodies-outline"],
        roads: ["roads-fill"],
        communes: ["communes-boundaries"],
        waterways: [
            "waterways-hitbox-rank1", "waterways-hitbox-rank2", "waterways-hitbox-rank3", "waterways-hitbox-minor",
            "waterways-rank1-casing", "waterways-rank1-line",
            "waterways-rank2-casing", "waterways-rank2-line", "waterways-rank3-casing",
            "waterways-rank3-line", "waterways-minor-casing", "waterways-minor-line",
            "waterways-rank1-labels", "waterways-rank2-labels", "waterways-rank3-labels",
            "waterways-highlight-casing", "waterways-highlight-line"
        ],
        places: ["places-water-labels", "places-detail-labels"]
    };
    const mapStyles = {
        liberty: "https://tiles.openfreemap.org/styles/liberty",
        bright: "https://tiles.openfreemap.org/styles/bright",
        positron: "https://tiles.openfreemap.org/styles/positron",
        terrain: {
            version: 8,
            glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            sources: {
                "base-terrain": {
                    type: "raster",
                    tiles: [
                        "https://a.tile.opentopomap.org/{z}/{x}/{y}.png",
                        "https://b.tile.opentopomap.org/{z}/{x}/{y}.png",
                        "https://c.tile.opentopomap.org/{z}/{x}/{y}.png"
                    ],
                    tileSize: 256,
                    maxzoom: 17,
                    attribution: 'Kartendaten: &copy; <a href="https://openstreetmap.org/copyright">OpenStreetMap-Mitwirkende</a>, SRTM | Kartendarstellung: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)'
                }
            },
            layers: [{ id: "base-terrain-layer", type: "raster", source: "base-terrain" }]
        }
    };
    const dataPromises = new Map();
    const loadedCounts = new Map();
    const registeredLayerEvents = new Set();
    const layerLegendLabels = {
        waterbodies: "Specchi d’acqua",
        places: "Nomi cartografici",
        communes: "Confini comunali",
        roads: "Aree viarie"
    };
    let map;
    let selectedMarker;
    let activePopup;
    let searchIndex = [];
    let hydrographyData;
    let mapReady;
    let initialStyleLoaded = false;
    let styleChangePending = false;
    let baseMapErrorShown = false;
    let statusIsError = false;
    let guideStep = 0;
    let guideShown = false;
    let placesIndexPromise;
    let gestureHintTimeout;

    function normalizeWaterwayName(name) {
        return String(name || "").trim().toLocaleUpperCase("it-IT");
    }

    function loadPlacesIndex() {
        if (!placesIndexPromise) {
            placesIndexPromise = fetch(new URL("data/luoghi/index.json?v=luoghi-2", document.baseURI))
                .then(response => {
                    if (!response.ok) throw new Error(`indice luoghi: HTTP ${response.status}`);
                    return response.json();
                })
                .then(data => {
                    if (!Array.isArray(data)) throw new Error("indice luoghi: formato non valido");
                    return data;
                })
                .catch(error => {
                    placesIndexPromise = null;
                    throw error;
                });
        }
        return placesIndexPromise;
    }

    function placeMatchesName(place, name) {
        return Array.isArray(place.mapNames) && place.mapNames.some(item => normalizeWaterwayName(item) === name);
    }

    function placeMatchesFeature(place, feature) {
        return placeMatchesName(place, normalizeWaterwayName(feature.properties?.name))
            && (!Array.isArray(place.mapSections) || place.mapSections.includes(String(feature.properties?.section)));
    }

    function reportPlacesIndexError(error) {
        console.error("Impossibile caricare l'indice dei luoghi:", error);
        setStatus(`Impossibile caricare l'indice dei luoghi: ${error.message}`, true);
    }

    function setStatus(message, isError = false) {
        status.textContent = message;
        status.classList.toggle("is-error", isError);
        statusIsError = isError;
    }

    function disableMapControls() {
        [...layerInputs, ...styleInputs, terrain3dInput, terrainExaggerationInput, searchInput, locationButton, mapExpandButton].forEach(input => { input.disabled = true; });
        searchForm.querySelector('button[type="submit"]').disabled = true;
    }

    function setMapExpanded(expanded) {
        mapPanel.classList.toggle("is-expanded", expanded);
        document.body.classList.toggle("map-expanded", expanded);
        mapExpandButton.hidden = expanded;
        mapExpandButton.setAttribute("aria-pressed", String(expanded));
        mapCollapseButton.hidden = !expanded;
        updateCooperativeGestures();

        if (expanded) {
            hideGestureHint();
            mapCollapseButton.focus();
        } else {
            mapExpandButton.focus();
        }

        requestAnimationFrame(() => map.resize());
    }

    function updateCooperativeGestures() {
        if (!map) return;
        if (mapPanel.classList.contains("is-expanded")) {
            map.cooperativeGestures.disable();
            map.scrollZoom.enable();
        } else {
            map.cooperativeGestures.enable();
        }
    }

    function updateGestureHintText() {
        gestureHintText.textContent = coarsePointer.matches
            ? "Usa due dita per spostare e ingrandire la mappa"
            : `Usa ${isMacPlatform ? "⌘" : "Ctrl"} e la rotellina per ingrandire la mappa`;
    }

    function hideGestureHint() {
        clearTimeout(gestureHintTimeout);
        gestureHint.classList.remove("is-visible");
        gestureHint.setAttribute("aria-hidden", "true");
    }

    function showGestureHint() {
        if (mapPanel.classList.contains("is-expanded")) return;
        updateGestureHintText();
        gestureHint.classList.add("is-visible");
        gestureHint.setAttribute("aria-hidden", "false");
        clearTimeout(gestureHintTimeout);
        gestureHintTimeout = setTimeout(hideGestureHint, 4000);
    }

    gestureHint.addEventListener("pointerenter", () => clearTimeout(gestureHintTimeout));
    gestureHint.addEventListener("pointerleave", () => {
        if (gestureHint.classList.contains("is-visible")) {
            gestureHintTimeout = setTimeout(hideGestureHint, 2000);
        }
    });
    gestureHint.addEventListener("focusin", () => clearTimeout(gestureHintTimeout));
    gestureHint.addEventListener("focusout", () => {
        if (gestureHint.classList.contains("is-visible")) {
            gestureHintTimeout = setTimeout(hideGestureHint, 2000);
        }
    });
    gestureHintExpandButton.addEventListener("click", () => {
        hideGestureHint();
        mapExpandButton.click();
    });

    coarsePointer.addEventListener("change", () => {
        updateCooperativeGestures();
        updateGestureHintText();
    });

    mapExpandButton.addEventListener("click", async () => {
        if (!coarsePointer.matches) {
            setMapExpanded(true);
            return;
        }

        if (!mapPanel.requestFullscreen) {
            setMapExpanded(true);
            return;
        }

        try {
            await mapPanel.requestFullscreen();
            setMapExpanded(true);
        } catch (error) {
            console.error("Impossibile aprire la mappa a schermo intero:", error);
            setMapExpanded(true);
        }
    });
    mapCollapseButton.addEventListener("click", async () => {
        if (document.fullscreenElement === mapPanel) {
            try {
                await document.exitFullscreen();
            } catch (error) {
                console.error("Impossibile chiudere la mappa a schermo intero:", error);
                setStatus("Impossibile chiudere lo schermo intero. Premi Esc per uscire.", true);
            }
        } else {
            setMapExpanded(false);
        }
    });
    document.addEventListener("fullscreenchange", () => {
        if (!coarsePointer.matches) return;
        const expanded = document.fullscreenElement === mapPanel;
        if (mapPanel.classList.contains("is-expanded") !== expanded) {
            setMapExpanded(expanded);
        }
    });
    document.addEventListener("keydown", event => {
        if (!mapPanel.classList.contains("is-expanded") || guideDialog.open) return;
        if (event.key === "Escape") {
            event.preventDefault();
            if (document.fullscreenElement === mapPanel) {
                document.exitFullscreen().catch(error => {
                    console.error("Impossibile chiudere la mappa a schermo intero:", error);
                    setStatus("Impossibile chiudere lo schermo intero. Usa il pulsante ×.", true);
                });
            } else {
                setMapExpanded(false);
            }
            return;
        }
        if (event.key === "Tab") {
            const focusable = [...mapPanel.querySelectorAll('a[href], button:not([disabled]):not([hidden]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')]
                .filter(element => element.getClientRects().length > 0);
            const first = focusable[0];
            const last = focusable.at(-1);
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    });

    function setLayerVisibility(key, visibility) {
        layerIds[key].forEach(id => {
            if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility);
        });
        if (key === "places") updatePlaceLayerVisibility();
        updateLegend();
    }

    function updateControlSummaries() {
        const selectedStyle = styleInputs.find(input => input.checked);
        const styleNames = { liberty: "Standard", bright: "Stradale", positron: "Chiara", terrain: "Rilievi" };
        const enabledLayers = layerInputs.filter(input => input.checked).length;
        if (selectedStyle) {
            const terrainLabel = terrain3dInput.checked ? ` · 3D ${terrainExaggerationInput.value}×` : "";
            currentControlsLabel.textContent = `${styleNames[selectedStyle.value]}${terrainLabel} · ${enabledLayers} ${enabledLayers === 1 ? "attiva" : "attive"}`;
        }
    }

    function updateTerrainExaggerationLabel() {
        terrainExaggerationValue.value = `${Number(terrainExaggerationInput.value).toLocaleString("it-IT")}×`;
    }

    function addTerrainSource(sourceId) {
        map.addSource(sourceId, {
            type: "raster-dem",
            tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 15,
            encoding: "terrarium",
            ...(sourceId === terrainSourceId
                ? { attribution: 'Elevation: <a href="https://github.com/tilezen/joerd">Mapzen Terrain Tiles</a>' }
                : {})
        });
    }

    function applyTerrain3d(updateCamera = true) {
        if (!map || !initialStyleLoaded) return;

        try {
            if (terrain3dInput.checked) {
                if (!map.getSource(terrainSourceId)) addTerrainSource(terrainSourceId);
                if (!map.getSource(terrainHillshadeSourceId)) addTerrainSource(terrainHillshadeSourceId);
                if (!map.getLayer(terrainHillshadeLayerId)) {
                    const firstSymbolLayer = map.getStyle().layers.find(layer => layer.type === "symbol");
                    const hillshade = {
                        id: terrainHillshadeLayerId,
                        type: "hillshade",
                        source: terrainHillshadeSourceId,
                        paint: {
                            "hillshade-exaggeration": 0.35,
                            "hillshade-shadow-color": "#53645d",
                            "hillshade-highlight-color": "#fffdf3"
                        }
                    };
                    if (firstSymbolLayer) map.addLayer(hillshade, firstSymbolLayer.id);
                    else map.addLayer(hillshade);
                }
                map.setTerrain({
                    source: terrainSourceId,
                    exaggeration: Number(terrainExaggerationInput.value)
                });
            } else {
                map.setTerrain(null);
                if (map.getLayer(terrainHillshadeLayerId)) map.removeLayer(terrainHillshadeLayerId);
                if (map.getSource(terrainSourceId)) map.removeSource(terrainSourceId);
                if (map.getSource(terrainHillshadeSourceId)) map.removeSource(terrainHillshadeSourceId);
            }
            terrain3dSettings.hidden = !terrain3dInput.checked;
            if (updateCamera) map.easeTo({ pitch: terrain3dInput.checked ? 60 : 0, duration: 500 });
            updateControlSummaries();
        } catch (error) {
            console.error("Impossibile attivare il terreno 3D:", error);
            terrain3dInput.checked = false;
            terrain3dSettings.hidden = true;
            map.setTerrain(null);
            if (map.getLayer(terrainHillshadeLayerId)) map.removeLayer(terrainHillshadeLayerId);
            if (map.getSource(terrainSourceId)) map.removeSource(terrainSourceId);
            if (map.getSource(terrainHillshadeSourceId)) map.removeSource(terrainHillshadeSourceId);
            setStatus("Terreno 3D non disponibile. Controlla la connessione e riprova.", true);
            updateControlSummaries();
        }
    }

    function titleCase(value) {
        const particles = new Set(["di", "del", "della", "dei", "delle", "da", "la", "il", "le", "lo"]);
        return String(value || "").trim().toLocaleLowerCase("it-IT").split(/(\s+)/).map((part, index) => {
            if (/^\s+$/.test(part) || !part) return part;
            if (index > 0 && particles.has(part)) return part;
            return part.charAt(0).toLocaleUpperCase("it-IT") + part.slice(1);
        }).join("");
    }

    function rankWaterway(name) {
        const normalized = String(name || "").trim().toLocaleUpperCase("it-IT");
        if (normalized.startsWith("FIUME")) return 1;
        if (normalized.startsWith("TORRENTE")) return 2;
        if (/^(?:IL RIO|BOTRO|FOSSO|RIO)\b/.test(normalized)) return 3;
        return normalized ? 4 : 5;
    }

    function updatePlaceLayerVisibility() {
        if (!map || !map.getLayer("places-detail-labels") || !map.getLayer("places-water-labels")) return;
        const placesEnabled = layerInputs.find(input => input.dataset.mapLayer === "places")?.checked;
        const isTerrain = styleInputs.find(input => input.checked)?.value === "terrain";
        map.setLayoutProperty("places-detail-labels", "visibility", placesEnabled && !isTerrain ? "visible" : "none");
        map.setLayoutProperty("places-water-labels", "visibility", placesEnabled ? "visible" : "none");
    }

    function addLegendItem(parent, label, swatchClass) {
        const item = document.createElement("span");
        item.className = "map-legend-item";
        const swatch = document.createElement("span");
        swatch.className = `map-legend-key ${swatchClass}`;
        swatch.setAttribute("aria-hidden", "true");
        const text = document.createElement("span");
        text.textContent = label;
        item.append(swatch, text);
        parent.append(item);
    }

    function updateLegend() {
        const legend = document.getElementById("map-legend");
        if (!legend) return;
        legend.replaceChildren();
        const zoom = map ? map.getZoom() : 0;
        layerInputs.filter(input => input.checked).forEach(input => {
            const key = input.dataset.mapLayer;
            if (key === "waterways") {
                [
                    [8, "Fiumi principali", "map-legend-river"],
                    [10, "Torrenti", "map-legend-stream"],
                    [12, "Botri e fossi", "map-legend-small-water"]
                ].filter(([minimumZoom]) => zoom >= minimumZoom)
                    .forEach(([, label, swatch]) => addLegendItem(legend, label, swatch));
                if (zoom >= 13) addLegendItem(legend, "Altri corsi d’acqua", "map-legend-small-water");
            } else if (key === "waterbodies") {
                addLegendItem(legend, layerLegendLabels[key], "map-legend-waterbody");
            } else if (key === "places") {
                const isTerrain = styleInputs.find(style => style.checked)?.value === "terrain";
                addLegendItem(legend, isTerrain ? "Nomi idrografici" : layerLegendLabels[key], "map-legend-place");
            } else if (key === "communes") {
                addLegendItem(legend, layerLegendLabels[key], "map-legend-boundary");
            } else if (key === "roads") {
                addLegendItem(legend, layerLegendLabels[key], "map-legend-road");
            }
        });
    }

    function updateMapGuidance() {
        updateLegend();
        if (statusIsError || styleChangePending) return;
        if (layerInputs.some(input => input.checked && !loadedCounts.has(input.dataset.mapLayer))) {
            setStatus("Carico i corsi d’acqua…");
            return;
        }
        const waterwaysEnabled = layerInputs.some(input => input.dataset.mapLayer === "waterways" && input.checked);
        if (waterwaysEnabled) {
            const zoom = map.getZoom();
            if (zoom < 8) {
                setStatus("Avvicinati per vedere i fiumi principali.");
                return;
            }
            if (zoom < 10) {
                setStatus("Avvicinati per vedere i torrenti.");
                return;
            }
            if (zoom < 12) {
                setStatus("Avvicinati per vedere botri e fossi.");
                return;
            }
            if (zoom < 13) {
                setStatus("Avvicinati per vedere gli altri corsi d’acqua.");
                return;
            }
        }
        const placesEnabled = layerInputs.some(input => input.dataset.mapLayer === "places" && input.checked);
        if (placesEnabled && map.getZoom() < 11.5) {
            setStatus("Avvicinati per leggere i nomi idrografici.");
            return;
        }
        if (placesEnabled && map.getZoom() < 13.5) {
            setStatus("Avvicinati per leggere i toponimi locali.");
            return;
        }
        setStatus("Mappa aggiornata. Tocca un corso d’acqua per saperne di più.");
    }

    let maplibregl;
    await loadMapLibreStyles();
    try {
        maplibregl = await import("https://unpkg.com/maplibre-gl@6.17.0/dist/maplibre-gl.mjs");
    } catch (error) {
        console.error("Impossibile caricare MapLibre GL JS:", error);
        setStatus("Mappa non disponibile: controlla la connessione e ricarica la pagina.", true);
        disableMapControls();
        return;
    }

    function fetchLayerData(key) {
        if (dataPromises.has(key)) return dataPromises.get(key);
        const definition = definitions[key];
        const promise = fetch(new URL(`${DATA_PATH}${definition.file}`, document.baseURI))
            .then(response => {
                if (!response.ok) throw new Error(`${definition.file}: HTTP ${response.status}`);
                return response.json();
            })
            .then(data => {
                if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
                    throw new Error(`${definition.file}: formato GeoJSON non valido`);
                }
                if (key === "places") {
                    const seen = new Set();
                    data.features = data.features.filter(feature => {
                        const properties = feature.properties || {};
                        const label = String(properties.label || "").trim();
                        const code = String(properties.code || "");
                        const dedupeKey = `${label.toLocaleLowerCase("it-IT")}\u0000${code}`;
                        if (seen.has(dedupeKey)) return false;
                        seen.add(dedupeKey);
                        if (label) properties.label = titleCase(label);
                        feature.properties = properties;
                        return true;
                    });
                } else if (key === "communes") {
                    data.features.forEach(feature => {
                        const properties = feature.properties || {};
                        if (properties.name) properties.name = titleCase(properties.name);
                        feature.properties = properties;
                    });
                } else if (key === "waterways") {
                    data.features.forEach(feature => {
                        const properties = feature.properties || {};
                        properties.rank = rankWaterway(properties.name);
                        properties.display_name = titleCase(properties.name);
                        feature.properties = properties;
                    });
                    hydrographyData = data;
                }
                return data;
            })
            .catch(error => {
                dataPromises.delete(key);
                throw error;
            });
        dataPromises.set(key, promise);
        return promise;
    }

    function nextLayerFor(key) {
        const ordered = {
            waterbodies: ["roads-fill", "communes-boundaries", "waterways-hitbox-rank1", "waterways-rank1-casing", "places-water-labels", "places-detail-labels"],
            roads: ["communes-boundaries", "waterways-hitbox-rank1", "waterways-rank1-casing", "places-water-labels", "places-detail-labels"],
            communes: ["waterways-hitbox-rank1", "waterways-rank1-casing", "places-water-labels", "places-detail-labels"],
            waterways: ["places-water-labels", "places-detail-labels"],
            places: []
        };
        return ordered[key].find(id => map.getLayer(id));
    }

    function addLayer(key, layer) {
        const before = nextLayerFor(key);
        if (before) map.addLayer(layer, before);
        else map.addLayer(layer);
    }

    function waterwayAtPoint(point) {
        const hitboxLayers = ["rank1", "rank2", "rank3", "minor"]
            .map(group => `waterways-hitbox-${group}`)
            .filter(id => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none");
        return hitboxLayers.length > 0 && map.queryRenderedFeatures(point, { layers: hitboxLayers }).length > 0;
    }

    function attachLayerEvents(key) {
        const interactiveLayers = key === "waterways"
            ? [
                ["waterways-hitbox-rank1", "waterways"],
                ["waterways-hitbox-rank2", "waterways"],
                ["waterways-hitbox-rank3", "waterways"],
                ["waterways-hitbox-minor", "waterways"]
            ]
            : {
                waterbodies: [["waterbodies-fill", "Specchio d’acqua", "Elemento areale della cartografia CTR."]],
                roads: [["roads-fill", "Viabilità", "Area viaria CTR; non è un percorso né un'indicazione di accesso."]],
                communes: [["communes-boundaries", "Confine comunale", "Confine amministrativo ISTAT generalizzato 2026."]]
            }[key] || [];

        interactiveLayers.forEach(([layerId, kind, sourceDescription]) => {
            if (registeredLayerEvents.has(layerId)) return;
            registeredLayerEvents.add(layerId);
            map.on("click", layerId, event => {
                const feature = event.features && event.features[0];
                if (!feature) return;
                const properties = feature.properties || {};
                if (kind === "waterways") {
                    showWaterwayPopup(feature, event.lngLat);
                    return;
                }
                if (waterwayAtPoint(event.point)) return;
                if (activePopup) activePopup.remove();
                const content = document.createElement("div");
                const heading = document.createElement("strong");
                heading.textContent = titleCase(properties.name || properties.label || kind);
                content.append(heading);
                const detail = document.createElement("p");
                detail.textContent = `${sourceDescription} La cartografia non conferma accessibilità o pescabilità.`;
                content.append(detail);
                activePopup = new maplibregl.Popup({ closeButton: true, maxWidth: "300px" })
                    .setLngLat(event.lngLat)
                    .setDOMContent(content)
                    .addTo(map);
            });
            map.on("mouseenter", layerId, () => { map.getCanvas().style.cursor = "pointer"; });
            map.on("mouseleave", layerId, () => { map.getCanvas().style.cursor = ""; });
        });
    }

    function clearWaterwayHighlight() {
        const source = map.getSource("waterways-highlight-source");
        if (source) source.setData({ type: "FeatureCollection", features: [] });
    }

    function showWaterwayPopup(feature, coordinates, place = null) {
        const properties = feature.properties || {};
        const name = String(properties.name || "").trim();
        const normalized = normalizeWaterwayName(name);
        const type = normalized.startsWith("FIUME") ? "Fiume"
            : normalized.startsWith("TORRENTE") ? "Torrente"
                : normalized.startsWith("BOTRO") ? "Botro"
                    : normalized.startsWith("FOSSO") ? "Fosso"
                        : /^(?:IL RIO|RIO)\b/.test(normalized) ? "Rio"
                            : name ? "Corso d’acqua" : "Corso d’acqua senza nome";
        const displayName = name ? titleCase(name) : "Corso d’acqua senza nome";
        if (activePopup) activePopup.remove();
        const highlightSource = map.getSource("waterways-highlight-source");
        if (highlightSource && name && hydrographyData) {
            const matchingFeatures = hydrographyData.features.filter(item =>
                place ? placeMatchesFeature(place, item)
                    : normalizeWaterwayName(item.properties?.name) === normalized);
            highlightSource.setData({ type: "FeatureCollection", features: matchingFeatures });
        } else {
            clearWaterwayHighlight();
        }
        const content = document.createElement("div");
        const heading = document.createElement("strong");
        heading.textContent = place ? place.nome : displayName;
        const typeLine = document.createElement("div");
        typeLine.className = "map-place-popup-type";
        typeLine.textContent = place?.tipologia || type;
        content.append(heading, typeLine);
        if (place?.lunghezzaKm != null) {
            const lengthLine = document.createElement("div");
            lengthLine.className = "map-place-popup-length";
            const lengthValue = document.createElement("span");
            lengthValue.textContent = place.lunghezzaKm.toLocaleString("it-IT", {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1
            });
            const lengthUnit = document.createElement("small");
            lengthUnit.textContent = "km";
            lengthLine.append(lengthValue, lengthUnit);
            content.append(lengthLine);
        }
        const popup = new maplibregl.Popup({ closeButton: true, maxWidth: "300px" })
            .setLngLat(coordinates)
            .setDOMContent(content)
            .addTo(map);
        popup.addClassName("map-place-popup");
        popup.getElement().querySelector(".maplibregl-popup-close-button").setAttribute("aria-label", "Chiudi");
        activePopup = popup;
        function addPlaceLink(matchingPlace) {
            if (!matchingPlace || activePopup !== popup) return;
            popup.addClassName("map-place-popup");
            popup.getElement().querySelector(".maplibregl-popup-close-button").setAttribute("aria-label", "Chiudi");
            heading.textContent = matchingPlace.nome;
            typeLine.textContent = matchingPlace.tipologia || type;
            let lengthLine = content.querySelector(".map-place-popup-length");
            if (matchingPlace.lunghezzaKm != null && !lengthLine) {
                lengthLine = document.createElement("div");
                lengthLine.className = "map-place-popup-length";
                const lengthValue = document.createElement("span");
                lengthValue.textContent = matchingPlace.lunghezzaKm.toLocaleString("it-IT", {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1
                });
                const lengthUnit = document.createElement("small");
                lengthUnit.textContent = "km";
                lengthLine.append(lengthValue, lengthUnit);
            }
            const link = document.createElement("a");
            link.href = matchingPlace.url;
            link.className = "btn btn-primary map-place-popup-button";
            link.textContent = "Dettagli";
            link.setAttribute("aria-label", `Dettagli di ${matchingPlace.nome}`);
            const actions = document.createElement("div");
            actions.className = "map-place-popup-actions";
            if (lengthLine) actions.append(lengthLine);
            actions.append(link);
            content.append(actions);
        }
        if (place) addPlaceLink(place);
        else if (normalized) {
            loadPlacesIndex()
                .then(places => {
                    if (activePopup !== popup) return;
                    const matchingPlace = places.find(item => placeMatchesFeature(item, feature));
                    if (matchingPlace && highlightSource && hydrographyData) {
                        highlightSource.setData({
                            type: "FeatureCollection",
                            features: hydrographyData.features.filter(item => placeMatchesFeature(matchingPlace, item))
                        });
                    } else if (places.some(item => placeMatchesName(item, normalized)) && highlightSource && hydrographyData) {
                        highlightSource.setData({
                            type: "FeatureCollection",
                            features: hydrographyData.features.filter(item =>
                                normalizeWaterwayName(item.properties?.name) === normalized
                                && !places.some(place => placeMatchesFeature(place, item)))
                        });
                    }
                    addPlaceLink(matchingPlace);
                })
                .catch(reportPlacesIndexError);
        }
        popup.on("close", () => {
            activePopup = null;
            clearWaterwayHighlight();
        });
    }

    function addLayerGroup(key, data) {
        const { source } = definitions[key];
        if (map.getSource(source)) return;
        map.addSource(source, { type: "geojson", data });

        if (key === "waterbodies") {
            addLayer(key, { id: "waterbodies-fill", type: "fill", source, paint: { "fill-color": "#75c5d2", "fill-opacity": 0.72 } });
            addLayer(key, { id: "waterbodies-outline", type: "line", source, paint: { "line-color": "#368fa0", "line-width": 0.8, "line-opacity": 0.8 } });
        } else if (key === "roads") {
            addLayer(key, { id: "roads-fill", type: "fill", source, paint: { "fill-color": "#89999b", "fill-opacity": 0.55 } });
        } else if (key === "communes") {
            addLayer(key, {
                id: "communes-boundaries", type: "line", source,
                paint: {
                    "line-color": "#446a79",
                    "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 12, 1.3],
                    "line-opacity": 0.65,
                    "line-dasharray": [2, 1.5]
                }
            });
        } else if (key === "waterways") {
            const groups = [
                { id: "rank1", rank: 1, minzoom: 8, labelMinzoom: 8, color: "#176f96", core: [2.2, 3.8], casing: [3.8, 6] },
                { id: "rank2", rank: 2, minzoom: 10, labelMinzoom: 10, color: "#268ea2", core: [1.8, 3], casing: [3.1, 4.5] },
                { id: "rank3", rank: 3, minzoom: 12, labelMinzoom: 12, color: "#459daf", core: [1.2, 1.8], casing: [2.3, 3.2] },
                { id: "minor", rank: [4, 5], minzoom: 13, color: "#83bdc8", core: [1, 1.4], casing: [2, 2.6], opacity: 0.5 }
            ];
            groups.forEach(group => {
                const filter = Array.isArray(group.rank)
                    ? ["any", ...group.rank.map(rank => ["==", ["get", "rank"], rank])]
                    : ["==", ["get", "rank"], group.rank];
                const hitboxId = `waterways-hitbox-${group.id}`;
                map.addLayer({
                    id: hitboxId, type: "line", source, minzoom: group.minzoom, filter,
                    paint: { "line-color": "#000000", "line-opacity": 0.01, "line-width": 14 }
                });
                map.addLayer({
                    id: `waterways-${group.id}-casing`, type: "line", source, minzoom: group.minzoom, filter,
                    paint: {
                        "line-color": "#f7fbf8",
                        "line-width": ["interpolate", ["linear"], ["zoom"], group.minzoom, group.casing[0], 15, group.casing[1]],
                        "line-opacity": group.opacity || 0.95
                    }
                });
                map.addLayer({
                    id: `waterways-${group.id}-line`, type: "line", source, minzoom: group.minzoom, filter,
                    paint: {
                        "line-color": group.color,
                        "line-width": ["interpolate", ["linear"], ["zoom"], group.minzoom, group.core[0], 15, group.core[1]],
                        "line-opacity": group.opacity || 0.9
                    }
                });
                if (group.labelMinzoom) {
                    map.addLayer({
                        id: `waterways-${group.id}-labels`, type: "symbol", source,
                        minzoom: group.labelMinzoom,
                        filter: ["all", filter, ["!=", ["get", "display_name"], ""]],
                        layout: {
                            "symbol-placement": "line",
                            "symbol-spacing": 400,
                            "text-field": ["get", "display_name"],
                            "text-font": ["Noto Sans Regular"],
                            "text-size": ["interpolate", ["linear"], ["zoom"], group.labelMinzoom, 10, 15, 13],
                            "text-max-width": 10,
                            "text-optional": true,
                            "text-keep-upright": true
                        },
                        paint: { "text-color": group.color, "text-halo-color": "#f7fbf8", "text-halo-width": 1.4 }
                    });
                }
            });
            map.addSource("waterways-highlight-source", {
                type: "geojson",
                data: { type: "FeatureCollection", features: [] }
            });
            map.addLayer({
                id: "waterways-highlight-casing", type: "line", source: "waterways-highlight-source",
                paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 5, 15, 9] }
            });
            map.addLayer({
                id: "waterways-highlight-line", type: "line", source: "waterways-highlight-source",
                paint: { "line-color": "#e87025", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 2.5, 15, 5] }
            });
        } else if (key === "places") {
            addLayer(key, {
                id: "places-water-labels", type: "symbol", source, minzoom: 11.5,
                filter: ["match", ["get", "code"], ["1010", "1011"], true, false],
                layout: {
                    "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"],
                    "text-size": 11, "text-max-width": 9, "text-padding": 2, "text-optional": true
                },
                paint: { "text-color": "#176b7c", "text-halo-color": "#f7fbf8", "text-halo-width": 1.4 }
            });
            addLayer(key, {
                id: "places-detail-labels", type: "symbol", source, minzoom: 13.5,
                filter: ["match", ["get", "code"], ["1002", "1003"], true, false],
                layout: {
                    "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"],
                    "text-size": 9, "text-max-width": 8, "text-padding": 2, "text-optional": true
                },
                paint: { "text-color": "#405568", "text-halo-color": "#f7fbf8", "text-halo-width": 1.2 }
            });
        }

        loadedCounts.set(key, data.features.length);
        const input = layerInputs.find(item => item.dataset.mapLayer === key);
        setLayerVisibility(key, input && !input.checked ? "none" : "visible");
        if (key === "places") updatePlaceLayerVisibility();
        attachLayerEvents(key);
    }

    function updateLoadedStatus() {
        updateMapGuidance();
    }

    async function ensureLayer(key) {
        const dataPromise = fetchLayerData(key);
        await mapReady;
        if (map.getSource(definitions[key].source)) {
            setLayerVisibility(key, "visible");
            if (!loadedCounts.has(key)) loadedCounts.set(key, 0);
            return;
        }
        if (key === "waterways") setStatus("Carico i corsi d’acqua…");
        addLayerGroup(key, await dataPromise);
        updateLoadedStatus();
    }

    function featureCenter(feature) {
        const bounds = [Infinity, Infinity, -Infinity, -Infinity];
        let count = 0;
        (function visit(value) {
            if (Array.isArray(value) && typeof value[0] === "number" && typeof value[1] === "number") {
                bounds[0] = Math.min(bounds[0], value[0]);
                bounds[1] = Math.min(bounds[1], value[1]);
                bounds[2] = Math.max(bounds[2], value[0]);
                bounds[3] = Math.max(bounds[3], value[1]);
                count++;
            } else if (Array.isArray(value)) {
                value.forEach(visit);
            }
        })(feature.geometry.coordinates);
        if (!count) return null;
        return [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
    }

    function fitFeature(feature) {
        const featureBounds = [Infinity, Infinity, -Infinity, -Infinity];
        let count = 0;
        (function visit(value) {
            if (Array.isArray(value) && typeof value[0] === "number" && typeof value[1] === "number") {
                featureBounds[0] = Math.min(featureBounds[0], value[0]);
                featureBounds[1] = Math.min(featureBounds[1], value[1]);
                featureBounds[2] = Math.max(featureBounds[2], value[0]);
                featureBounds[3] = Math.max(featureBounds[3], value[1]);
                count++;
            } else if (Array.isArray(value)) {
                value.forEach(visit);
            }
        })(feature.geometry.coordinates);
        if (!count) return;
        const mapBounds = [[featureBounds[0], featureBounds[1]], [featureBounds[2], featureBounds[3]]];
        if (featureBounds[0] === featureBounds[2] && featureBounds[1] === featureBounds[3]) {
            map.flyTo({ center: mapBounds[0], zoom: 13, duration: 700 });
        } else {
            map.fitBounds(mapBounds, { padding: 70, maxZoom: 13, duration: 700 });
        }
    }

    function createSearchMarkerElement(label) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const marker = document.createElement("div");
        marker.className = "map-search-marker";
        marker.title = `Risultato cartografico: ${label}`;

        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("viewBox", "0 0 48 54");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");

        const pin = document.createElementNS(svgNamespace, "path");
        pin.setAttribute("d", "M24 2C13.5 2 5 10.5 5 21c0 14 19 31 19 31s19-17 19-31C43 10.5 34.5 2 24 2Z");
        pin.setAttribute("fill", "#087c91");
        pin.setAttribute("stroke", "#fff");
        pin.setAttribute("stroke-width", "3");
        pin.setAttribute("stroke-linejoin", "round");

        const center = document.createElementNS(svgNamespace, "circle");
        center.setAttribute("cx", "24");
        center.setAttribute("cy", "20");
        center.setAttribute("r", "9");
        center.setAttribute("fill", "#fff");

        svg.append(pin, center);
        marker.append(svg);
        return marker;
    }

    function selectSearchItem(item) {
        searchInput.value = item.label;
        searchResults.hidden = true;
        searchInput.setAttribute("aria-expanded", "false");
        if (selectedMarker) selectedMarker.remove();
        selectedMarker = new maplibregl.Marker({ element: createSearchMarkerElement(item.label), anchor: "bottom" })
            .setLngLat(item.center)
            .setPopup(new maplibregl.Popup({ offset: 30 }).setText(`${item.label} · risultato cartografico, non spot verificato`))
            .addTo(map);
        if (item.feature) fitFeature(item.feature);
        else map.flyTo({ center: item.center, zoom: 13, duration: 700 });
        setStatus(`Risultato cercato: ${item.label}. Non è uno spot di pesca verificato.`);
    }

    async function applyPlaceLink() {
        // Collegamento futuro dagli spot: ?luogo=<id>&lat=<lat>&lon=<lon>&nome=<nome>.
        const params = new URLSearchParams(window.location.search);
        const placeId = params.get("luogo");
        const latitudeValue = params.get("lat");
        const longitudeValue = params.get("lon");
        const latitude = Number(latitudeValue);
        const longitude = Number(longitudeValue);
        if (!params.has("luogo") && !params.has("lat") && !params.has("lon")) return;

        if (placeId && !params.has("lat") && !params.has("lon")) {
            try {
                const places = await loadPlacesIndex();
                const place = places.find(item => item.slug === placeId);
                if (!place) {
                    setStatus("Luogo non presente nell'indice cartografico.", true);
                    return;
                }
                const input = layerInputs.find(item => item.dataset.mapLayer === "waterways");
                input.checked = true;
                try {
                    await ensureLayer("waterways");
                } catch (error) {
                    input.checked = false;
                    throw error;
                }
                updateControlSummaries();
                const features = hydrographyData.features.filter(item =>
                    placeMatchesFeature(place, item));
                if (!features.length) {
                    setStatus(`Nessun tratto cartografico trovato per ${place.nome}.`, true);
                    return;
                }
                const combined = { geometry: { coordinates: features.map(item => item.geometry?.coordinates) } };
                const center = featureCenter(combined);
                if (!center) {
                    setStatus(`Geometrie cartografiche non disponibili per ${place.nome}.`, true);
                    return;
                }
                fitFeature(combined);
                showWaterwayPopup(features[0], center, place);
            } catch (error) {
                console.error("Impossibile aprire il luogo sulla mappa:", error);
                setStatus(`Impossibile aprire il luogo sulla mappa: ${error.message}`, true);
            }
            return;
        }

        if (!placeId || !/^[a-z0-9_-]{1,80}$/i.test(placeId)
            || !latitudeValue?.trim() || !longitudeValue?.trim()
            || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
            || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
            setStatus("Collegamento al luogo non valido: mancano un identificativo o coordinate valide.", true);
            return;
        }

        const label = (params.get("nome") || "").trim().slice(0, 100) || placeId;
        const center = [longitude, latitude];
        if (!isInsideArea(center)) {
            setStatus(`La posizione indicata per ${label} è fuori dall'area coperta dalla mappa.`, true);
            return;
        }
        searchInput.value = label;
        if (selectedMarker) selectedMarker.remove();
        selectedMarker = new maplibregl.Marker({ element: createSearchMarkerElement(label), anchor: "bottom" })
            .setLngLat(center)
            .setPopup(new maplibregl.Popup({ offset: 30 }).setText(
                `${label} · posizione indicativa; accesso e pescabilità non verificati`
            ))
            .addTo(map)
            .togglePopup();
        map.flyTo({ center, zoom: 13, duration: 700 });
        map.once("moveend", () => {
            setStatus(`Mappa centrata su ${label}. La posizione non conferma accesso o pescabilità.`);
        });
    }

    function renderSearchResults(query) {
        searchResults.replaceChildren();
        const normalized = query.trim().toLocaleLowerCase("it-IT");
        if (normalized.length < 2) {
            searchResults.hidden = true;
            searchInput.setAttribute("aria-expanded", "false");
            return;
        }
        const matches = searchIndex.filter(item => item.label.toLocaleLowerCase("it-IT").includes(normalized)).slice(0, 8);
        if (!matches.length) {
            const empty = document.createElement("li");
            empty.textContent = "Nessun comune o toponimo trovato nei dati locali.";
            empty.className = "map-search-empty";
            searchResults.append(empty);
        } else {
            matches.forEach(item => {
                const li = document.createElement("li");
                const button = document.createElement("button");
                button.type = "button";
                button.setAttribute("role", "option");
                button.textContent = item.label;
                const detail = document.createElement("small");
                detail.textContent = item.kind;
                button.append(detail);
                button.addEventListener("click", () => selectSearchItem(item));
                li.append(button);
                searchResults.append(li);
            });
        }
        searchResults.hidden = false;
        searchInput.setAttribute("aria-expanded", "true");
    }

    async function loadSearchIndex() {
        const [places, communes] = await Promise.all([fetchLayerData("places"), fetchLayerData("communes")]);
        const index = new Map();
        communes.features.forEach(feature => {
            const label = feature.properties && feature.properties.name;
            if (!label || !feature.geometry) return;
            const center = featureCenter(feature);
            if (center) index.set(`comune:${label}`, { label, kind: "Comune", center, feature });
        });
        places.features.forEach(feature => {
            const properties = feature.properties || {};
            if (!["1001", "1010", "1011"].includes(properties.code) || !properties.label) return;
            if (!feature.geometry || feature.geometry.type !== "Point") return;
            const kind = properties.code === "1001" ? "Località" : "Nome idrografico";
            const key = `${kind}:${properties.label.toLocaleLowerCase("it-IT")}`;
            if (!index.has(key)) {
                index.set(key, { label: properties.label, kind, center: feature.geometry.coordinates, feature });
            }
        });
        searchIndex = [...index.values()].sort((a, b) => a.label.localeCompare(b.label, "it"));
    }

    function renderGuideStep() {
        guideCount.textContent = `Passo ${guideStep + 1} di ${guideSteps.length}`;
        guideProgress.max = guideSteps.length;
        guideProgress.value = guideStep + 1;
        guideStepText.textContent = guideSteps[guideStep];
        guideBackButton.hidden = guideStep === 0;
        guideNextButton.textContent = guideStep === guideSteps.length - 1 ? "Esplora" : "Avanti";
    }

    function openGuide() {
        guideStep = 0;
        guideShown = true;
        renderGuideStep();
        if (!guideDialog.open) guideDialog.showModal();
        guideNextButton.focus();
    }

    function showGuideOnFirstVisit() {
        if (guideShown) return;
        try {
            if (localStorage.getItem("pescalife-map-guide-seen") === "true") return;
        } catch (error) {
            console.warn("Impossibile leggere lo stato della guida della mappa:", error);
        }
        openGuide();
    }

    function finishGuide() {
        if (guideDialog.open) guideDialog.close();
    }

    guideOpenButton.addEventListener("click", openGuide);
    document.getElementById("map-guide-skip").addEventListener("click", finishGuide);
    guideBackButton.addEventListener("click", () => {
        if (guideStep > 0) guideStep--;
        renderGuideStep();
    });
    guideNextButton.addEventListener("click", () => {
        if (guideStep === guideSteps.length - 1) {
            finishGuide();
            return;
        }
        guideStep++;
        renderGuideStep();
    });
    guideDialog.addEventListener("cancel", event => {
        event.preventDefault();
        finishGuide();
    });
    guideDialog.addEventListener("close", () => {
        try {
            localStorage.setItem("pescalife-map-guide-seen", "true");
        } catch (error) {
            console.warn("Impossibile salvare lo stato della guida della mappa:", error);
        }
    });
    const entryDialog = document.getElementById("entry-dialog");
    if (entryDialog.hidden) {
        showGuideOnFirstVisit();
    } else {
        document.getElementById("entry-accept").addEventListener("click", () => {
            window.setTimeout(showGuideOnFirstVisit, 0);
        }, { once: true });
    }

    // I collegamenti con coordinate e la geolocalizzazione devono restare nell'area coperta.
    function isInsideArea(center) {
        const [[west, south], [east, north]] = areaBounds;
        return center[0] >= west && center[0] <= east && center[1] >= south && center[1] <= north;
    }

    try {
        map = new maplibregl.Map({
            container: mapElement,
            style: mapStyles.positron,
            center: [10.7651, 43.299],
            zoom: 10,
            // Il limite effettivo di zoom-out è dato da maxBounds; questo resta un minimo di sicurezza.
            minZoom: 8,
            maxZoom: 17,
            maxBounds: areaBounds,
            renderWorldCopies: false,
            cooperativeGestures: true,
            attributionControl: { compact: false },
            locale: {
                "AttributionControl.ToggleAttribution": "Mostra le attribuzioni",
                "NavigationControl.ZoomIn": "Ingrandisci",
                "NavigationControl.ZoomOut": "Riduci",
                "NavigationControl.ResetBearing": "Ripristina l’orientamento a nord",
                "CooperativeGesturesHandler.WindowsHelpText": "Usa Ctrl e la rotellina per ingrandire la mappa",
                "CooperativeGesturesHandler.MacHelpText": "Usa ⌘ e la rotellina per ingrandire la mappa",
                "CooperativeGesturesHandler.MobileHelpText": "Usa due dita per spostare e ingrandire la mappa"
            }
        });
    } catch (error) {
        console.error("Impossibile inizializzare la mappa:", error);
        setStatus("Mappa non disponibile in questo browser. Verifica il supporto WebGL e ricarica la pagina.", true);
        disableMapControls();
        return;
    }

    mapExpandButton.disabled = false;
    mapReady = new Promise(resolve => map.once("style.load", resolve));
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-left");
    // Riallinea la camera ai limiti dopo un cambio di dimensione (es. mappa espansa).
    map.on("resize", () => map.setMaxBounds(areaBounds));

    const hideMapLoading = () => {
        if (!mapLoading) return;
        mapLoading.setAttribute("aria-hidden", "true");
        mapLoading.hidden = true;
    };
    map.once("idle", hideMapLoading);

    map.on("click", event => {
        if (!waterwayAtPoint(event.point) && activePopup) {
            activePopup.remove();
            activePopup = null;
            clearWaterwayHighlight();
        }
    });
    map.on("zoomend", updateMapGuidance);
    map.on("cooperativegestureprevented", showGestureHint);

    map.on("style.load", () => {
        map.once("idle", hideMapLoading);
        if (!initialStyleLoaded) {
            initialStyleLoaded = true;
            if (terrain3dInput.checked) applyTerrain3d();
            map.fitBounds(dataBounds, { padding: 24, duration: 0 });
            const initialKeys = layerInputs.filter(input => input.checked).map(input => input.dataset.mapLayer);
            Promise.allSettled(initialKeys.map(key => ensureLayer(key))).then(results => {
                const errors = results.filter(result => result.status === "rejected")
                    .map(result => result.reason instanceof Error ? result.reason.message : String(result.reason));
                if (errors.length) {
                    console.error("Impossibile caricare alcuni livelli cartografici:", errors);
                    setStatus(`Errore nel caricamento dei dati: ${errors.join("; ")}`, true);
                } else {
                    updateMapGuidance();
                }
                applyPlaceLink();
            });
            updateLegend();
            loadSearchIndex().catch(error => {
                console.error("Impossibile preparare la ricerca locale:", error);
                setStatus(`Ricerca non disponibile: ${error.message}`, true);
            });
            return;
        }
        if (terrain3dInput.checked) applyTerrain3d();
        const enabledLayers = layerInputs
            .filter(input => input.checked)
            .map(input => input.dataset.mapLayer);
        Promise.allSettled(enabledLayers.map(async key => {
            const data = await fetchLayerData(key);
            addLayerGroup(key, data);
        })).then(results => {
            styleChangePending = false;
            styleInputs.forEach(input => { input.disabled = false; });
            layerInputs.forEach(input => { input.disabled = false; });
            terrain3dInput.disabled = false;
            terrainExaggerationInput.disabled = false;
            const errors = results
                .filter(result => result.status === "rejected")
                .map(result => result.reason instanceof Error ? result.reason.message : String(result.reason));
            if (errors.length) {
                console.error("Impossibile ripristinare alcuni livelli cartografici:", errors);
                setStatus(`Errore nel ripristino dei livelli: ${errors.join("; ")}`, true);
                return;
            }
            updateControlSummaries();
            updateLoadedStatus();
        });
    });

    map.on("error", event => {
        if (!event.error || baseMapErrorShown) return;
        baseMapErrorShown = true;
        console.error("Errore MapLibre:", event.error);
        setStatus("Errore nel caricamento della mappa di base o nel rendering. Controlla la connessione.", true);
    });

    layerInputs.forEach(input => {
        input.addEventListener("change", () => {
            updateControlSummaries();
            const key = input.dataset.mapLayer;
            if (!input.checked) {
                setLayerVisibility(key, "none");
                if (key === "waterways" && activePopup) {
                    activePopup.remove();
                    activePopup = null;
                    clearWaterwayHighlight();
                }
                updateMapGuidance();
                return;
            }
            ensureLayer(key).catch(error => {
                console.error(`Impossibile caricare il livello ${key}:`, error);
                input.checked = false;
                updateControlSummaries();
                updateLegend();
                setStatus(`Impossibile caricare ${definitions[key].file}: ${error.message}`, true);
            });
            updateMapGuidance();
        });
    });

    styleInputs.forEach(input => {
        input.addEventListener("change", () => {
            if (!input.checked || styleChangePending) return;
            updateControlSummaries();
            styleChangePending = true;
            styleInputs.forEach(styleInput => { styleInput.disabled = true; });
            layerInputs.forEach(layerInput => { layerInput.disabled = true; });
            terrain3dInput.disabled = true;
            terrainExaggerationInput.disabled = true;
            if (activePopup) {
                activePopup.remove();
                activePopup = null;
            }
            setStatus(`Caricamento stile ${input.value}…`);
            if (mapLoading) {
                mapLoading.hidden = false;
                mapLoading.removeAttribute("aria-hidden");
            }
            map.setStyle(mapStyles[input.value]);
        });
    });
    terrain3dInput.addEventListener("change", applyTerrain3d);
    terrainExaggerationInput.addEventListener("input", () => {
        updateTerrainExaggerationLabel();
        if (terrain3dInput.checked) applyTerrain3d(false);
    });
    updateTerrainExaggerationLabel();
    updateControlSummaries();

    searchInput.addEventListener("input", () => renderSearchResults(searchInput.value));
    searchForm.addEventListener("submit", event => {
        event.preventDefault();
        const query = searchInput.value.trim().toLocaleLowerCase("it-IT");
        if (!query) {
            searchInput.focus();
            return;
        }
        const exactMatch = searchIndex.find(item => item.label.toLocaleLowerCase("it-IT") === query);
        const firstMatch = exactMatch || searchIndex.find(item => item.label.toLocaleLowerCase("it-IT").includes(query));
        if (firstMatch) selectSearchItem(firstMatch);
        else {
            renderSearchResults(searchInput.value);
            if (searchResults.hidden) setStatus("Nessun comune o toponimo trovato nei dati locali.", true);
        }
    });
    searchInput.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            searchResults.hidden = true;
            searchInput.setAttribute("aria-expanded", "false");
        }
    });
    document.addEventListener("click", event => {
        if (!searchForm.contains(event.target)) {
            searchResults.hidden = true;
            searchInput.setAttribute("aria-expanded", "false");
        }
    });

    locationButton.addEventListener("click", () => {
        if (!navigator.geolocation) {
            setStatus("Questo browser non supporta la geolocalizzazione.", true);
            return;
        }
        locationButton.disabled = true;
        setStatus("Richiesta della posizione…");
        navigator.geolocation.getCurrentPosition(
            position => {
                const center = [position.coords.longitude, position.coords.latitude];
                if (!isInsideArea(center)) {
                    setStatus("La tua posizione è fuori dall'area coperta dalla mappa, limitata alla Val di Cecina.", true);
                    locationButton.disabled = false;
                    return;
                }
                map.flyTo({ center, zoom: 13, duration: 700 });
                if (selectedMarker) selectedMarker.remove();
                selectedMarker = new maplibregl.Marker({ color: "#287a49" })
                    .setLngLat(center)
                    .setPopup(new maplibregl.Popup({ offset: 24 }).setText("La tua posizione, rilevata su richiesta"))
                    .addTo(map);
                setStatus("Mappa centrata sulla tua posizione, che potrebbe non essere precisa al 100%. La posizione non viene salvata.");
                locationButton.disabled = false;
            },
            error => {
                const message = error.code === error.PERMISSION_DENIED
                    ? "Posizione non condivisa: autorizza la geolocalizzazione se vuoi usare questa funzione."
                    : error.code === error.POSITION_UNAVAILABLE
                        ? "Posizione non disponibile in questo momento."
                        : "Richiesta della posizione scaduta. Riprova.";
                setStatus(message, true);
                locationButton.disabled = false;
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
    });
})();
