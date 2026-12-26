#!/usr/bin/env python3
"""Construit data/morocco_electricity.json depuis le jeu de données énergie d'OWID.

Source : Our World in Data, jeu de données « Energy » (catalogue OWID),
https://catalog.ourworldindata.org/energy/owid_energy/owid_energy.csv
Le fichier téléchargé est daté (ETag + Last-Modified) et enregistré dans les
métadonnées du JSON, pour que chaque chiffre du tableau de bord puisse être
rattaché à une version précise du jeu de données.

Usage :
    python3 scripts/build_data.py                  # télécharge la version courante
    python3 scripts/build_data.py --csv chemin.csv # utilise un fichier local
"""
from __future__ import annotations

import argparse
import csv
import json
import pathlib
import sys
import tempfile
import urllib.request
from datetime import date, datetime, timezone

SOURCE_URL = "https://catalog.ourworldindata.org/energy/owid_energy/owid_energy.csv"
DATASET_PAGE = "https://ourworldindata.org/datasets/energy/owid-energy"
CITATION = (
    "Energy Institute - Statistical Review of World Energy (2026) and other sources, "
    "with major processing by Our World in Data"
)
COUNTRY = "Morocco"
ISO = "MAR"

FUELS = [
    ("coal", "Charbon", "coal_electricity_twh"),
    ("gas", "Gaz", "gas_electricity_twh"),
    ("oil", "Fioul", "oil_electricity_twh"),
    ("hydro", "Hydraulique", "hydro_electricity_twh"),
    ("wind", "Éolien", "wind_electricity_twh"),
    ("solar", "Solaire", "solar_electricity_twh"),
    ("bioenergy", "Bioénergie", "bioenergy_electricity_twh"),
    ("other", "Autres renouvelables", "other_renewables_excluding_bioenergy_electricity_twh"),
    ("nuclear", "Nucléaire", "nuclear_electricity_twh"),
]

EXTRACT_COLUMNS = [
    ("year", "year"),
    ("production_twh", "electricity_generation_twh"),
    ("demand_twh", "electricity_demand_twh"),
    ("net_imports_twh", "electricity_net_imports_twh"),
    ("coal_twh", "coal_electricity_twh"),
    ("gas_twh", "gas_electricity_twh"),
    ("oil_twh", "oil_electricity_twh"),
    ("hydro_twh", "hydro_electricity_twh"),
    ("wind_twh", "wind_electricity_twh"),
    ("solar_twh", "solar_electricity_twh"),
    ("bioenergy_twh", "bioenergy_electricity_twh"),
    ("other_renewables_twh", "other_renewables_excluding_bioenergy_electricity_twh"),
    ("nuclear_twh", "nuclear_electricity_twh"),
    ("renewables_share_pct", "renewables_electricity_share_pct"),
    ("low_carbon_share_pct", "low_carbon_electricity_share_pct"),
    ("demand_per_capita_kwh", "electricity_demand_per_capita_kwh"),
    ("carbon_intensity_gco2eq_per_kwh", "electricity_carbon_intensity_gco2eq_per_kwh"),
    ("emissions_mtco2eq", "electricity_emissions_mtco2eq"),
    ("population", "population"),
]


def num(value):
    if value is None:
        return None
    value = value.strip()
    if value == "":
        return None
    try:
        return float(value)
    except ValueError:
        return None


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "maroc-elec-dashboard/1.0"})
    with urllib.request.urlopen(req, timeout=90) as resp:
        body = resp.read()
        meta = {
            "etag": resp.headers.get("ETag"),
            "last_modified": resp.headers.get("Last-Modified"),
            "content_length": resp.headers.get("Content-Length"),
        }
    return body, meta


def build(csv_path, meta):
    with csv_path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        header = reader.fieldnames or []
        missing = [src for _, src in EXTRACT_COLUMNS if src not in header]
        missing += [src for _, _, src in FUELS if src not in header]
        if missing:
            raise SystemExit(f"colonnes absentes du fichier source : {sorted(set(missing))}")
        rows = [r for r in reader if r.get("iso_code") == ISO or r.get("country") == COUNTRY]

    years = []
    extract = []
    for r in rows:
        year = int(r["year"])
        production = num(r["electricity_generation_twh"])
        if production is None:
            continue
        raw_mix = {key: num(r[col]) for key, _label, col in FUELS}
        total_mix = sum(v for v in raw_mix.values() if v is not None)
        # La répartition par filière n'existe pas avant 2000 dans la série OWID :
        # on ne la complète pas par des zéros, on la marque absente.
        mix_available = (
            all(raw_mix[k] is not None for k in ("coal", "gas", "oil"))
            and abs(total_mix - production) <= max(0.15, 0.01 * production)
        )
        mix = {k: (v or 0.0) for k, v in raw_mix.items()} if mix_available else {}
        mix_share = (
            {k: (v / total_mix * 100) for k, v in mix.items()} if mix_available and total_mix else {}
        )
        record = {
            "year": year,
            "production_twh": production,
            "demand_twh": num(r["electricity_demand_twh"]),
            "net_imports_twh": num(r["electricity_net_imports_twh"]),
            "mix_available": mix_available,
            "mix_twh": {k: round(v, 3) for k, v in mix.items()} if mix_available else None,
            "mix_share_pct": {k: round(v, 3) for k, v in mix_share.items()} if mix_available else None,
            "renewables_twh": num(r["renewables_electricity_twh"]),
            "renewables_share_pct": num(r["renewables_electricity_share_pct"]),
            "low_carbon_share_pct": num(r["low_carbon_electricity_share_pct"]),
            "demand_per_capita_kwh": num(r["electricity_demand_per_capita_kwh"]),
            "carbon_intensity_gco2eq_per_kwh": num(r["electricity_carbon_intensity_gco2eq_per_kwh"]),
            "emissions_mtco2eq": num(r["electricity_emissions_mtco2eq"]),
            "population": num(r["population"]),
        }
        if record["renewables_twh"] is None and mix_available:
            record["renewables_twh"] = round(
                mix["hydro"] + mix["wind"] + mix["solar"] + mix["bioenergy"] + mix["other"], 3
            )
        years.append(record)

        line = {"year": year}
        for name, col in EXTRACT_COLUMNS[1:]:
            line[name] = num(r[col])
        extract.append(line)

    years.sort(key=lambda x: x["year"])
    extract.sort(key=lambda x: x["year"])
    if not years:
        raise SystemExit("aucune année avec production électrique pour le Maroc")

    payload = {
        "meta": {
            "country": COUNTRY,
            "iso_code": ISO,
            "source": "Our World in Data - jeu de données Energy",
            "source_url": SOURCE_URL,
            "dataset_page": DATASET_PAGE,
            "citation": CITATION,
            "unit": "TWh",
            "coverage": {"from": years[0]["year"], "to": years[-1]["year"], "count": len(years)},
            "dataset_etag": meta.get("etag"),
            "dataset_last_modified": meta.get("last_modified"),
            "downloaded_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "built_on": date.today().isoformat(),
            "fuel_order": [k for k, _, _ in FUELS],
            "fuel_labels": {k: label for k, label, _ in FUELS},
        },
        "years": years,
    }
    return payload, extract


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", type=pathlib.Path, help="fichier CSV OWID déjà téléchargé")
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("data"))
    ap.add_argument("--etag", help="ETag de la version utilisée (si --csv est fourni)")
    ap.add_argument("--last-modified", help="Last-Modified de la version utilisée")
    args = ap.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    if args.csv:
        csv_path = args.csv
        meta = {"etag": args.etag, "last_modified": args.last_modified, "content_length": None}
        print(f"source locale : {csv_path}")
    else:
        print(f"téléchargement : {SOURCE_URL}")
        body, meta = fetch(SOURCE_URL)
        tmp = pathlib.Path(tempfile.gettempdir()) / "owid_energy_source.csv"
        tmp.write_bytes(body)
        csv_path = tmp
        print(f"  {len(body)/1e6:.1f} Mo, ETag {meta['etag']}, Last-Modified {meta['last_modified']}")

    payload, extract = build(csv_path, meta)

    json_path = args.out / "morocco_electricity.json"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")

    csv_out = args.out / "morocco_owid_energy.csv"
    with csv_out.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=[n for n, _ in EXTRACT_COLUMNS])
        writer.writeheader()
        for row in extract:
            writer.writerow({k: ("" if v is None else v) for k, v in row.items()})

    first, last = payload["years"][0], payload["years"][-1]
    print(f"écrit {json_path} : {payload['meta']['coverage']['count']} années "
          f"({first['year']}–{last['year']})")
    print(f"écrit {csv_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
