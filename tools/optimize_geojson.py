#!/usr/bin/env python3
"""Prepara i GeoJSON distribuiti alla mappa in data/maps/optimized.

Le coordinate vengono arrotondate a 5 decimali (circa un metro, sufficiente per la
CTR 1:10.000 su web) e le proprietà che js/map-preview.js non legge vengono rimosse,
così il download e il parsing della mappa restano leggeri. I file in data/maps
restano la copia integrale di riferimento.
"""
import json
from pathlib import Path


# Proprietà effettivamente usate da js/map-preview.js (popup, filtri e ricerca locale).
KEEP_PROPERTIES = {
    "hydrography.geojson": ("name", "section"),
    "water-bodies.geojson": ("name",),
    "roads.geojson": ("name",),
    "place-labels.geojson": ("label", "code"),
    "communes.geojson": ("name", "code"),
}
COORDINATE_DECIMALS = 5
SOURCE_DIR = Path(__file__).resolve().parent.parent / "data" / "maps"
OUTPUT_DIR = SOURCE_DIR / "optimized"


def round_coordinates(coordinates, decimals=COORDINATE_DECIMALS):
    if not isinstance(coordinates, list):
        return
    if len(coordinates) >= 2 and all(
        isinstance(value, (int, float)) and not isinstance(value, bool)
        for value in coordinates[:2]
    ):
        coordinates[0] = round(coordinates[0], decimals)
        coordinates[1] = round(coordinates[1], decimals)
        return
    for item in coordinates:
        round_coordinates(item, decimals)


def optimize_geometry(geometry):
    if not isinstance(geometry, dict):
        return
    if "coordinates" in geometry:
        round_coordinates(geometry["coordinates"])
    for child in geometry.get("geometries", []):
        optimize_geometry(child)


def prune_properties(feature, keep):
    properties = feature.get("properties") or {}
    pruned = {key: properties[key] for key in keep if key in properties}
    if pruned:
        feature["properties"] = pruned
    else:
        feature.pop("properties", None)


def update_bbox(coordinates, box):
    if not isinstance(coordinates, list):
        return
    if len(coordinates) >= 2 and all(
        isinstance(value, (int, float)) and not isinstance(value, bool)
        for value in coordinates[:2]
    ):
        box[0] = min(box[0], coordinates[0])
        box[1] = min(box[1], coordinates[1])
        box[2] = max(box[2], coordinates[0])
        box[3] = max(box[3], coordinates[1])
        return
    for item in coordinates:
        update_bbox(item, box)


def collection_bbox(features):
    """Ricalcola il bbox sulle geometrie arrotondate, così resta coerente."""
    box = [float("inf"), float("inf"), float("-inf"), float("-inf")]
    for feature in features:
        geometry = feature.get("geometry") or {}
        if "coordinates" in geometry:
            update_bbox(geometry["coordinates"], box)
        for child in geometry.get("geometries", []):
            update_bbox(child.get("coordinates"), box)
    if box[0] == float("inf"):
        return None
    return [round(value, COORDINATE_DECIMALS) for value in box]


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    total_before = 0
    total_after = 0
    for filename, keep in KEEP_PROPERTIES.items():
        source_path = SOURCE_DIR / filename
        output_path = OUTPUT_DIR / filename
        source_bytes = source_path.read_bytes()
        data = json.loads(source_bytes)
        features_before = len(data["features"])

        for feature in data["features"]:
            optimize_geometry(feature.get("geometry"))
            prune_properties(feature, keep)

        bbox = collection_bbox(data["features"])
        if bbox:
            data["bbox"] = bbox
        else:
            data.pop("bbox", None)

        with output_path.open("w", encoding="utf-8", newline="") as output_file:
            json.dump(data, output_file, ensure_ascii=False, separators=(",", ":"))

        features_after = len(data["features"])
        if features_before != features_after:
            raise RuntimeError(
                f"{filename}: conteggio feature cambiato "
                f"({features_before} -> {features_after})"
            )

        output_bytes = output_path.stat().st_size
        total_before += len(source_bytes)
        total_after += output_bytes
        print(
            f"{filename}: {len(source_bytes)} -> {output_bytes} byte; "
            f"{features_before} -> {features_after} feature"
        )

    print(f"Totale: {total_before} -> {total_after} byte")


if __name__ == "__main__":
    main()
