#!/usr/bin/env python3
"""Export what the browser needs for panel mode and the tissue-fit check.

Run from the repository root, on the machine that has the TCGA input data:

    python tools/export_browser_reference.py --project core

For each cohort it writes outputs/<COHORT>/browser_reference.json holding
  * the 136-gene-style L1 panel classifier as a usable model: per-gene scaling
    (StandardScaler mean_/scale_), coefficients, intercepts, class order;
  * quantiles of each TCGA sample's fit (uncentred R^2) when projected onto H by
    exact NNLS — the same computation the browser runs on uploaded samples.

It refits the classifier exactly as notebooks/05_predictive.ipynb does and refuses
to write anything unless the refit reproduces the committed
classifier_gene_panel.tsv, so the exported model is provably the published one.
Then rerun tools/build_data.py and the Projector gains panel mode and the check.
"""
import argparse, inspect, json
from pathlib import Path
import numpy as np, pandas as pd
from scipy.optimize import nnls
import sklearn
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

# Cohorts are discovered from <outputs>/<COHORT>/ folders (names starting "_" are shared
# outputs, not cohorts). The paper's four keep their published order; any cohort added
# later follows alphabetically.
COHORT_ORDER = ["BRCA", "COAD", "PRAD", "LUAD"]


def discover_cohorts(outputs):
    found = sorted(p.name for p in Path(outputs).iterdir()
                   if p.is_dir() and not p.name.startswith((".", "_")) and (p / "subtypes.tsv").exists())
    return [c for c in COHORT_ORDER if c in found] + [c for c in found if c not in COHORT_ORDER]
sklearn_version = tuple(int(x) for x in sklearn.__version__.split(".")[:2])
SEED = 42                      # as in 05_predictive.ipynb


def l1_logistic(C):
    """The notebook's L1 model, built for whichever scikit-learn is installed.
    `multi_class` was removed in recent releases, where multinomial is already the
    default for multiclass problems; the coefficient check below is what proves
    the refit is the same model either way."""
    kw = dict(C=C, solver="saga", class_weight="balanced",
              max_iter=5000, tol=1e-3, random_state=SEED)
    params = inspect.signature(LogisticRegression).parameters
    # scikit-learn 1.8 deprecated `penalty` in favour of `l1_ratio` (removed in 1.10);
    # l1_ratio=1 is the same pure-L1 objective
    if sklearn_version >= (1, 8):
        kw["l1_ratio"] = 1.0
    else:
        kw["penalty"] = "l1"
    if "multi_class" in params:
        kw["multi_class"] = "multinomial"
    return LogisticRegression(**kw)


def export(project: Path):
    data, out = project / "data", project / "outputs"
    refs = {}                     # verify every cohort before writing any file
    for cohort in discover_cohorts(out):
        X = pd.read_csv(data / cohort / "nmf_input.tsv", sep="\t", index_col=0)
        subs = pd.read_csv(out / cohort / "subtypes.tsv", sep="\t", index_col=0)
        common = X.index.intersection(subs.index)
        X, y = X.loc[common], subs.loc[common, "subtype"].values

        panel = pd.read_csv(out / cohort / "classifier_gene_panel.tsv", sep="\t", index_col=0)
        C = float(panel["chosen_C"].iloc[0])
        coef_cols = [c for c in panel.columns if c.startswith("coef_")]

        pipe = Pipeline([("scale", StandardScaler()), ("clf", l1_logistic(C))])
        pipe.fit(X.values, y)
        sc, clf = pipe.named_steps["scale"], pipe.named_steps["clf"]

        genes = list(panel.index)
        cols = list(X.columns)
        gi = [cols.index(g) for g in genes]
        coef = clf.coef_[:, gi]

        # --- the refit must BE the published panel ---
        classes = [str(c) for c in clf.classes_]
        if [f"coef_{c}" for c in classes] != coef_cols:
            raise SystemExit(f"{cohort}: class order {classes} does not match columns {coef_cols}")
        committed = panel[coef_cols].values.T
        if not np.allclose(coef, committed, rtol=1e-6, atol=1e-9):
            raise SystemExit(f"{cohort}: refit does not reproduce classifier_gene_panel.tsv "
                             f"(max diff {np.abs(coef - committed).max():.2e}) — nothing written")
        others = np.setdiff1d(np.arange(len(cols)), gi)
        if np.abs(clf.coef_[:, others]).max(initial=0) > 0:
            raise SystemExit(f"{cohort}: a gene outside the panel has a nonzero coefficient")

        # --- TCGA fit reference, computed exactly as the browser does ---
        H = pd.read_csv(out / cohort / "H.tsv", sep="\t", index_col=0)
        Xh = X[H.columns].values
        r2 = np.array([1 - nnls(H.values.T, x)[1] ** 2 / (x @ x) for x in Xh])

        ref = {
            "cohort": cohort, "classes": classes, "C": C, "genes": genes,
            "mean": sc.mean_[gi].tolist(), "scale": sc.scale_[gi].tolist(),
            "coef": coef.tolist(), "intercept": clf.intercept_.tolist(),
            "fit_r2_q": np.percentile(r2, np.linspace(0, 100, 201)).round(6).tolist(),
        }
        refs[cohort] = ref
        print(f"{cohort}: panel of {len(genes)} genes reproduces the committed coefficients; "
              f"TCGA fit R² median {np.median(r2):.4f}, 1st percentile {np.percentile(r2, 1):.4f}")

    for cohort, ref in refs.items():
        (out / cohort / "browser_reference.json").write_text(json.dumps(ref))
    print(f"all {len(refs)} cohorts verified — browser_reference.json written for each")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", default="core")
    export(Path(ap.parse_args().project))
