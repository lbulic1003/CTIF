"""Over-representation analysis shared by notebooks 03 and 06.

Hypergeometric test of a program's top genes against a gene-set library, with the
background restricted to the cohort's own gene universe (the 1,500 variance-selected
genes the program was learned from).
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import hypergeom

MIN_SET_IN_UNIVERSE = 5  # a gene set needs at least this many genes in the universe to be tested


def load_gene_sets(path: Path) -> dict[str, set[str]]:
    """Enrichr text library: term <tab> description <tab> gene <tab> gene ..."""
    sets: dict[str, set[str]] = {}
    for line in Path(path).read_text().splitlines():
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        sets[parts[0]] = {g for g in parts[2:] if g}
    return sets


def bh_fdr(p) -> np.ndarray:
    """Benjamini–Hochberg adjusted p values."""
    p = np.asarray(p, dtype=float)
    n = len(p)
    if n == 0:
        return p
    order = np.argsort(p)
    ranked = p[order] * n / np.arange(1, n + 1)
    q = np.minimum.accumulate(ranked[::-1])[::-1]
    out = np.empty(n)
    out[order] = np.minimum(q, 1.0)
    return out


def ora_background(query, universe: set[str], gene_sets: dict[str, set[str]],
                   min_in_universe: int = MIN_SET_IN_UNIVERSE) -> pd.DataFrame:
    """Hypergeometric ORA of `query` against `gene_sets`, restricted to `universe`.

    Each set is intersected with the universe; sets with fewer than `min_in_universe`
    genes there are returned with tested=False. FDR is Benjamini–Hochberg across the
    tested sets.
    """
    qset = set(query) & universe
    N, n = len(universe), len(qset)
    rows = []
    for term, genes in gene_sets.items():
        in_u = genes & universe
        K = len(in_u)
        row = {"term": term, "set_size_total": len(genes), "set_size_in_universe": K}
        if K < min_in_universe:
            row.update(tested=False)
            rows.append(row)
            continue
        hits = sorted(qset & in_u)
        k = len(hits)
        a, b, c, d = k, n - k, K - k, N - K - n + k
        if min(a, b, c, d) == 0:  # Haldane–Anscombe correction for an empty cell
            a, b, c, d = a + 0.5, b + 0.5, c + 0.5, d + 0.5
        expected = n * K / N
        row.update(
            tested=True, n_hits=k, overlap=f"{k}/{K}", expected=expected,
            fold_enrichment=k / expected, odds_ratio=(a * d) / (b * c),
            pval=float(hypergeom.sf(k - 1, N, K, n)), overlap_genes=";".join(hits),
        )
        rows.append(row)
    df = pd.DataFrame(rows)
    df["adj_pval"] = np.nan
    tested = df["tested"].astype(bool)
    df.loc[tested, "adj_pval"] = bh_fdr(df.loc[tested, "pval"].to_numpy())
    return df
