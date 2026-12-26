#!/usr/bin/env python3
"""Génère les figures du README à partir de data/morocco_electricity.json."""
import json
import pathlib

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = pathlib.Path(__file__).resolve().parent.parent
payload = json.loads((ROOT / "data" / "morocco_electricity.json").read_text(encoding="utf-8"))
onee = json.loads((ROOT / "data" / "onee.json").read_text(encoding="utf-8"))
years = payload["years"]
mix = [r for r in years if r["mix_available"]]
order = payload["meta"]["fuel_order"]
labels = payload["meta"]["fuel_labels"]
colors = {
    "coal": "#3f4a56", "gas": "#d08a1e", "oil": "#a8492f", "hydro": "#2f6fb0",
    "wind": "#2b9e8f", "solar": "#d9a908", "bioenergy": "#5f8f3a", "other": "#7a6bb5",
    "nuclear": "#b0487a",
}
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": "#9aa8b4"})

# 1. production par filière
fig, ax = plt.subplots(figsize=(8.2, 3.4), dpi=200)
xs = [r["year"] for r in mix]
stack = [0] * len(mix)
series = []
for key in order:
    vals = [r["mix_twh"][key] for r in mix]
    if max(vals) <= 0:
        continue
    series.append((key, vals))
labels_order = []
for key, vals in series:
    ax.fill_between(xs, stack, [a + b for a, b in zip(stack, vals)],
                    color=colors[key], linewidth=0, label=labels[key])
    labels_order.append(labels[key])
    stack = [a + b for a, b in zip(stack, vals)]
early = [r for r in years if r["year"] <= 2000]
ax.plot([r["year"] for r in early], [r["production_twh"] for r in early],
        color="#14202b", lw=1.2, ls=(0, (4, 3)))
ax.annotate("production totale\n(avant 2000)", xy=(1990, 10.2), xytext=(1986.5, 4.0),
            fontsize=7.5, color="#5b6b7a")
ax.set_xlim(1985, 2025.6)
ax.set_ylim(0, 50)
ax.set_ylabel("TWh")
ax.grid(axis="y", color="#e7edf2")
ax.set_axisbelow(True)
for spine in ("top", "right"):
    ax.spines[spine].set_visible(False)
ax.legend(loc="upper left", frameon=False, ncol=3, fontsize=7.6)
ax.set_title("Production électrique du Maroc par filière, 2000-2025 (OWID)", fontsize=9.5, loc="left")
fig.tight_layout()
fig.savefig(ROOT / "figures" / "production-filieres.png")
plt.close(fig)

# 2. demande OWID et ONEE
fig, ax = plt.subplots(figsize=(6.4, 3.2), dpi=200)
recs = onee["records"]
owid = {r["year"]: r["demand_twh"] for r in years}
xs = [r["year"] for r in recs]
ow = [owid[r["year"]] for r in recs]
on = [r["demand_twh"] for r in recs]
w = 0.32
ax.bar([x - w / 2 for x in xs], ow, width=w, color="#0f6fb5", label="OWID, série Energy")
ax.bar([x + w / 2 for x in xs], on, width=w, color="#7a3ea1", label="ONEE, communiqué du conseil")
for x, v in zip(xs, ow):
    ax.text(x - w / 2, v + 0.6, f"{v:.2f}".replace(".", ","), ha="center", fontsize=8)
for x, v in zip(xs, on):
    ax.text(x + w / 2, v + 0.6, f"{v:.2f}".replace(".", ","), ha="center", fontsize=8)
ax.set_xticks(xs)
ax.set_ylim(0, 56)
ax.set_ylabel("TWh")
ax.grid(axis="y", color="#e7edf2")
ax.set_axisbelow(True)
for spine in ("top", "right"):
    ax.spines[spine].set_visible(False)
ax.legend(frameon=False, fontsize=7.8, loc="lower right")
ax.set_title("Demande annuelle : deux séries, deux périmètres", fontsize=9.5, loc="left")
fig.tight_layout()
fig.savefig(ROOT / "figures" / "demande-owid-onee.png")
plt.close(fig)
print("figures écrites")
