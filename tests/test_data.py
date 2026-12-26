"""Contrôles sur l'extrait OWID et les chiffres ONEE du tableau de bord.

Lancer depuis la racine du dépôt :
    python3 -m unittest discover -s tests -v
"""
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "morocco_electricity.json"
ONEE = ROOT / "data" / "onee.json"

FUELS = ["coal", "gas", "oil", "hydro", "wind", "solar", "bioenergy", "other", "nuclear"]


class OwidExtract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads(DATA.read_text(encoding="utf-8"))
        cls.years = cls.payload["years"]
        cls.by_year = {r["year"]: r for r in cls.years}

    def test_coverage(self):
        self.assertEqual(self.years[0]["year"], 1985)
        self.assertEqual(self.years[-1]["year"], 2025)
        self.assertEqual(len(self.years), 41)
        self.assertEqual(self.payload["meta"]["coverage"]["count"], 41)

    def test_dataset_version_is_recorded(self):
        meta = self.payload["meta"]
        self.assertTrue(meta["dataset_etag"], "ETag du jeu de données manquant")
        self.assertTrue(meta["dataset_last_modified"], "date de publication manquante")
        self.assertIn("ourworldindata.org", meta["source_url"])

    def test_mix_starts_in_2000(self):
        with_mix = [r["year"] for r in self.years if r["mix_available"]]
        self.assertEqual(min(with_mix), 2000)
        self.assertEqual(max(with_mix), 2025)
        for r in self.years:
            if r["year"] < 2000:
                self.assertFalse(r["mix_available"])
                self.assertIsNone(r["mix_twh"])

    def test_2025_headline_values(self):
        r = self.by_year[2025]
        self.assertAlmostEqual(r["production_twh"], 44.50, places=2)
        self.assertAlmostEqual(r["demand_twh"], 48.23, places=2)
        self.assertAlmostEqual(r["renewables_share_pct"], 23.955, places=3)

    def test_mix_sums_to_production(self):
        for r in self.years:
            if not r["mix_available"]:
                continue
            total = sum(r["mix_twh"][k] for k in FUELS)
            self.assertLessEqual(
                abs(total - r["production_twh"]), 0.15,
                f"{r['year']} : somme des filières {total:.3f} contre production {r['production_twh']:.3f}",
            )

    def test_balance_identity(self):
        for r in self.years:
            if r["demand_twh"] is None or r["net_imports_twh"] is None:
                continue
            gap = r["production_twh"] + r["net_imports_twh"] - r["demand_twh"]
            self.assertLessEqual(abs(gap), 0.02, f"{r['year']} : écart de bilan {gap:+.4f} TWh")

    def test_shares_sum_to_100(self):
        for r in self.years:
            if not r["mix_available"]:
                continue
            total = sum(r["mix_share_pct"][k] for k in FUELS)
            self.assertAlmostEqual(total, 100.0, delta=0.1, msg=f"{r['year']} : {total:.3f} %")

    def test_no_negative_fuel_values(self):
        for r in self.years:
            if not r["mix_available"]:
                continue
            for k in FUELS:
                self.assertGreaterEqual(r["mix_twh"][k], 0.0)


class OneeRecords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads(ONEE.read_text(encoding="utf-8"))
        cls.by_year = {r["year"]: r for r in cls.payload["records"]}

    def test_two_published_years(self):
        self.assertEqual(sorted(self.by_year), [2024, 2025])

    def test_2024_communique(self):
        r = self.by_year[2024]
        self.assertAlmostEqual(r["demand_twh"], 45.713, places=3)
        self.assertEqual(r["demand_as_published"], "45 713 GWh")
        self.assertEqual(r["peak_mw"], 7580)
        self.assertEqual(r["installed_capacity_mw"], 12017)
        self.assertAlmostEqual(r["renewables_capacity_share_pct"], 45.4, places=1)

    def test_2025_communique(self):
        r = self.by_year[2025]
        self.assertAlmostEqual(r["demand_twh"], 49.0, places=1)
        self.assertTrue(r["demand_rounded"])
        self.assertEqual(r["peak_mw"], 7990)
        self.assertEqual(r["installed_capacity_mw"], 12314)
        self.assertAlmostEqual(r["renewables_capacity_share_pct"], 46.1, places=1)

    def test_peak_record(self):
        pr = self.payload["peak_record"]
        self.assertEqual(pr["peak_mw"], 8400)
        self.assertEqual(pr["increase_mw"], 410)

    def test_sources_are_onee(self):
        for r in self.payload["records"]:
            self.assertTrue(r["url"].startswith("https://www.onee.ma/"))
            self.assertTrue(r["communique"])


class SiteFiles(unittest.TestCase):
    def test_dashboard_files_exist(self):
        for name in ("index.html", "app.js", "style.css"):
            self.assertTrue((ROOT / name).is_file(), f"{name} manquant")

    def test_html_loads_the_data_files(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn("app.js", html)
        js = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("data/morocco_electricity.json", js)
        self.assertIn("data/onee.json", js)

    def test_no_realtime_claim(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        lowered = html.lower()
        self.assertIn("aucune donnée en temps réel", lowered)
        self.assertIn("sans lien avec l'onee", lowered)


if __name__ == "__main__":
    unittest.main()
