#!/usr/bin/env python3
"""Reproduce the projector's calibration constants from the committed H and W.

Usage:  python tools/calibrate_projector.py --outputs core/outputs

Prints three tables, which set PROJ_THRESHOLDS and PROJ_ERROR_CURVE in build_data.py:
  1. gene coverage x noise  -> dominant-call agreement and loading error
  2. top/second loading margin -> dominant-call stability under stress
  3. total-loading spread   -> how well a batch-scale check catches mis-scaled input
Synthetic input is x = w.H with multiplicative noise and randomly missing genes,
where w is a real TCGA loading profile. Real missingness may not be random.
"""
import argparse
import numpy as np, pandas as pd
from scipy.optimize import nnls

COH = ["BRCA", "COAD", "PRAD", "LUAD"]


def load(out, c):
    H = pd.read_csv(f"{out}/{c}/H.tsv", sep="\t", index_col=0).values
    W = pd.read_csv(f"{out}/{c}/W.tsv", sep="\t", index_col=0).values
    return H, W


def project(H, W, s, cover, noise, rng):
    keep = rng.random(H.shape[1]) < cover
    if keep.sum() <= H.shape[0]:
        keep[rng.choice(H.shape[1], H.shape[0] + 1, replace=False)] = True
    Hm = H[:, keep]
    x = np.clip((W[s] @ Hm) * (1 + rng.normal(0, noise, keep.sum())), 0, None)
    return nnls(Hm.T, x)[0]


def coverage(out):
    rng = np.random.default_rng(3)
    print("1. coverage x noise (worst cohort)\n")
    for noise in (.10, .20, .30):
        print(f"   noise {noise:.0%}:  coverage  agree  p95 max rel err")
        for cov in (1.0, .8, .6, .5, .4, .3, .2, .1, .05):
            worst_a, worst_e = 1, 0
            for c in COH:
                H, W = load(out, c)
                a, e = [], []
                for s in rng.choice(len(W), 150, replace=False):
                    wh = project(H, W, s, cov, noise, rng)
                    a.append(wh.argmax() == W[s].argmax())
                    e.append(np.abs(wh - W[s]).max() / W[s].max())
                worst_a, worst_e = min(worst_a, np.mean(a)), max(worst_e, np.percentile(e, 95))
            print(f"              {cov:>8.0%} {worst_a:6.1%} {worst_e:9.1%}")
        print()


def margin(out):
    rng = np.random.default_rng(9)
    print("2. dominant-call stability by top/second margin\n")
    for noise, cov in ((.2, 1.), (.3, 1.), (.3, .3), (.3, .1)):
        r = []
        for c in COH:
            H, W = load(out, c)
            for s in rng.choice(len(W), min(len(W), 300), replace=False):
                wh = project(H, W, s, cov, noise, rng)
                t = np.sort(wh)[::-1]
                r.append((t[0] / max(t[1], 1e-9), wh.argmax() == W[s].argmax()))
        r = np.array(r)
        cells = "  ".join(f">={t}: {r[r[:,0] >= t, 1].mean():.1%}" for t in (1.10, 1.15, 1.25))
        print(f"   noise {noise:.0%}, coverage {cov:.0%}:  {cells}")
    print()


def scale(out):
    print("3. total-loading spread (batch-scale check)\n")
    for c in COH:
        _, W = load(out, c)
        s = W.sum(1)
        print(f"   {c}: median {np.median(s):.2f}, CV {s.std() / s.mean():.1%}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--outputs", default="core/outputs")
    a = ap.parse_args()
    coverage(a.outputs); margin(a.outputs); scale(a.outputs)
