#!/usr/bin/env python3
"""Held-out accuracy of the portal's Projector.

Run from the repository root, on a machine with core/data/<COHORT>/nmf_input.tsv:

    python tools/evaluate_projector.py

For each cohort, 5-fold stratified cross-validation (folds stratified by consensus subtype):

  1. The programs are re-learned on the training folds exactly as notebook 02 learns them
     (50 NMF runs, random init, coordinate descent, Frobenius loss, seeds 42-91; element-wise
     median after aligning every run to the first), then matched to the published programs
     by cosine similarity. The match cosines say how reproducibly the programs re-emerge.
  2. Held-out patients, never seen by that fit, are projected by exact NNLS, as the browser
     does, and their dominant program is compared with their consensus subtype.
  3. The same held-out projection is repeated with only a random fraction of the genes
     present (one random subset per batch, as in an uploaded file), to show how much
     gene coverage the call needs.
  4. The sparse panel classifier is refitted on the training folds as notebook 05 fits it
     and scored on the held-out patients, also with a fraction of its genes missing and
     set to the training mean, as the browser does.

Writes core/outputs/_projector_eval/accuracy.json, which tools/build_data.py bakes into the
portal. Nothing is written if any cohort fails.
"""
import argparse, inspect, json, time
from datetime import date
from pathlib import Path

import numpy as np, pandas as pd
import sklearn
from joblib import Parallel, delayed
from scipy.optimize import linear_sum_assignment, nnls
from sklearn.decomposition import NMF
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

COHORT_ORDER = ["BRCA", "COAD", "PRAD", "LUAD"]
SEED = 42
FOLDS = 5
N_RUNS = 50                      # as notebook 02
MAX_ITER, TOL = 500, 1e-4        # as notebook 02
GENE_FRACTIONS = [1.0, 0.75, 0.5, 0.25, 0.1]
PANEL_FRACTIONS = [1.0, 0.95, 0.9, 0.8, 0.7, 0.5]
REPEATS = 5                      # random gene subsets per fold and fraction
SKV = tuple(int(x) for x in sklearn.__version__.split(".")[:2])


def discover_cohorts(outputs):
    found = sorted(p.name for p in Path(outputs).iterdir()
                   if p.is_dir() and not p.name.startswith((".", "_")) and (p / "subtypes.tsv").exists())
    return [c for c in COHORT_ORDER if c in found] + [c for c in found if c not in COHORT_ORDER]


# ---------- notebook 02, unchanged in substance ----------
def run_single_nmf(X, k, seed):
    m = NMF(n_components=k, init="random", solver="cd", beta_loss="frobenius",
            max_iter=MAX_ITER, tol=TOL, random_state=seed)
    W = m.fit_transform(X)
    return W, m.components_


def match_factors(H_ref, H_q):
    a = H_ref / (np.linalg.norm(H_ref, axis=1, keepdims=True) + 1e-12)
    b = H_q / (np.linalg.norm(H_q, axis=1, keepdims=True) + 1e-12)
    sim = a @ b.T
    _, col = linear_sum_assignment(-sim)
    return col, sim[np.arange(len(col)), col]


def aligned_median_H(runs):
    H_ref = runs[0][1]
    stack = [H_ref] + [H[match_factors(H_ref, H)[0]] for _, H in runs[1:]]
    return np.median(np.stack(stack), axis=0)


# ---------- notebook 05's panel model, as in export_browser_reference.py ----------
def l1_logistic(C):
    kw = dict(C=C, solver="saga", class_weight="balanced", max_iter=5000, tol=1e-3, random_state=SEED)
    if SKV >= (1, 8):
        kw["l1_ratio"] = 1.0
    else:
        kw["penalty"] = "l1"
    if "multi_class" in inspect.signature(LogisticRegression).parameters:
        kw["multi_class"] = "multinomial"
    return LogisticRegression(**kw)


# ---------- the browser's projection ----------
def project(X, H):
    """Exact NNLS of each row of X on the rows of H (what the Projector runs)."""
    return np.array([nnls(H.T, x)[0] for x in X])


def calls(W):
    return W.argmax(axis=1)


def evaluate(cohort, project_dir, rng_seed=SEED):
    out = project_dir / "outputs" / cohort
    X = pd.read_csv(project_dir / "data" / cohort / "nmf_input.tsv", sep="\t", index_col=0)
    subs = pd.read_csv(out / "subtypes.tsv", sep="\t", index_col=0)
    H_pub = pd.read_csv(out / "H.tsv", sep="\t", index_col=0)
    X = X.loc[subs.index, H_pub.columns]
    y = subs["subtype"].str.replace("Subtype_", "").astype(int).values - 1
    k = H_pub.shape[0]
    Xv, Hp = X.values.astype(np.float64), H_pub.values
    C = json.load(open(out / "browser_reference.json"))["C"]

    insample = float(accuracy_score(y, calls(project(Xv, Hp))))
    skf = StratifiedKFold(FOLDS, shuffle=True, random_state=SEED)
    rng = np.random.default_rng(rng_seed)
    held_call, held_true = np.empty(len(y), int), y.copy()
    cosines = []
    cov = {f: {"stab": [], "cons": []} for f in GENE_FRACTIONS}
    panel_pred = np.empty(len(y), int)
    panel_cov = {f: [] for f in PANEL_FRACTIONS}
    panel_sizes = []

    for fold, (tr, te) in enumerate(skf.split(Xv, y)):
        t0 = time.time()
        runs = Parallel(n_jobs=-1)(delayed(run_single_nmf)(Xv[tr].astype(np.float32), k, s)
                                   for s in range(SEED, SEED + N_RUNS))
        H_f = aligned_median_H(runs).astype(np.float64)
        perm, cos = match_factors(Hp, H_f)
        H_f = H_f[perm]                       # row i now corresponds to published program i
        cosines.append(cos.tolist())

        W_te = project(Xv[te], H_f)
        full = calls(W_te)
        held_call[te] = full
        for f in GENE_FRACTIONS:
            for _ in range(REPEATS if f < 1 else 1):
                keep = np.sort(rng.choice(Xv.shape[1], int(round(f * Xv.shape[1])), replace=False))
                c = calls(project(Xv[te][:, keep], H_f[:, keep]))
                cov[f]["stab"].append(float((c == full).mean()))
                cov[f]["cons"].append(float((c == y[te]).mean()))

        model = Pipeline([("scale", StandardScaler()), ("clf", l1_logistic(C))]).fit(Xv[tr], y[tr])
        panel_pred[te] = model.predict(Xv[te])
        coef = model.named_steps["clf"].coef_
        pg = np.where(np.any(coef != 0, axis=0))[0]
        panel_sizes.append(len(pg))
        mu = model.named_steps["scale"].mean_
        for f in PANEL_FRACTIONS:
            for _ in range(REPEATS if f < 1 else 1):
                Xm = Xv[te].copy()
                drop = rng.choice(pg, len(pg) - int(round(f * len(pg))), replace=False)
                Xm[:, drop] = mu[drop]            # browser: missing panel genes -> TCGA mean
                panel_cov[f].append(float(accuracy_score(y[te], model.predict(Xm))))
        print(f"  {cohort} fold {fold + 1}/{FOLDS}: programs re-matched at cosine "
              f"{min(cos):.3f}-{max(cos):.3f}, held-out agreement {(full == y[te]).mean():.3f} "
              f"({time.time() - t0:.0f}s)")

    cos = np.array(cosines)
    res = {
        "k": k, "n": int(len(y)), "genes": int(Xv.shape[1]),
        "insample_agreement": round(insample, 4),
        "heldout_agreement": round(float(accuracy_score(held_true, held_call)), 4),
        "heldout_balanced": round(float(balanced_accuracy_score(held_true, held_call)), 4),
        "program_cosine_min": round(float(cos.min()), 4),
        "program_cosine_median": round(float(np.median(cos)), 4),
        "program_cosine_min_by_program": [round(float(v), 4) for v in cos.min(axis=0)],
        "coverage": [{"fraction": f, "genes": int(round(f * Xv.shape[1])),
                      "stability": round(float(np.mean(cov[f]["stab"])), 4),
                      "stability_min": round(float(np.min(cov[f]["stab"])), 4),
                      "agreement": round(float(np.mean(cov[f]["cons"])), 4)} for f in GENE_FRACTIONS],
        "panel": {
            "C": C,
            "size_range": [int(min(panel_sizes)), int(max(panel_sizes))],
            "heldout_accuracy": round(float(accuracy_score(y, panel_pred)), 4),
            "heldout_balanced": round(float(balanced_accuracy_score(y, panel_pred)), 4),
            "coverage": [{"fraction": f, "accuracy": round(float(np.mean(panel_cov[f])), 4),
                          "accuracy_min": round(float(np.min(panel_cov[f])), 4)} for f in PANEL_FRACTIONS],
        },
    }
    return res


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--project", default="core")
    args = ap.parse_args()
    project_dir = Path(args.project)
    results = {}
    for c in discover_cohorts(project_dir / "outputs"):
        print(f"=== {c}")
        results[c] = evaluate(c, project_dir)
        r = results[c]
        print(f"  {c}: held-out agreement {r['heldout_agreement']:.3f} (in-sample {r['insample_agreement']:.3f}); "
              f"panel {r['panel']['heldout_accuracy']:.3f}")
    meta = {"date": date.today().isoformat(), "folds": FOLDS, "runs_per_fold": N_RUNS, "repeats": REPEATS,
            "seed": SEED, "sklearn": sklearn.__version__,
            "method": "5-fold stratified CV; programs re-learned on training folds as in notebook 02, "
                      "held-out patients projected by exact NNLS; panel refitted as in notebook 05"}
    dest = project_dir / "outputs" / "_projector_eval"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "accuracy.json").write_text(json.dumps({"meta": meta, "cohorts": results}, indent=1))
    print(f"wrote {dest / 'accuracy.json'}")


if __name__ == "__main__":
    main()
