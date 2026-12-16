#!/usr/bin/env python3
"""Bake core/outputs into compact JSON for the Cancer Transcriptomic
Intelligence Framework static site.

Usage:  python tools/build_data.py [--outputs core/outputs] [--dest web/data]
Reads only committed TSV/JSON outputs. Never touches nmf_runs/*.pkl.
"""
from __future__ import annotations
import argparse, ast, itertools, json
from pathlib import Path
import numpy as np, pandas as pd

# Cohorts are discovered from <outputs>/<COHORT>/ folders (names starting "_" are shared
# outputs, not cohorts). The paper's four keep their published order; any cohort added
# later follows alphabetically. To add one, run the pipeline for it, then give it a
# long name and a unique two-letter program code in COHORT_LONG and CODE below.
COHORT_ORDER = ["BRCA", "COAD", "PRAD", "LUAD"]


def discover_cohorts(outputs):
    found = sorted(p.name for p in Path(outputs).iterdir()
                   if p.is_dir() and not p.name.startswith((".", "_")) and (p / "subtypes.tsv").exists())
    return [c for c in COHORT_ORDER if c in found] + [c for c in found if c not in COHORT_ORDER]

COHORTS = list(COHORT_ORDER)   # set from the outputs folder at the start of build()
COHORT_LONG = {
    "BRCA": "Breast invasive carcinoma",
    "COAD": "Colon adenocarcinoma",
    "PRAD": "Prostate adenocarcinoma",
    "LUAD": "Lung adenocarcinoma",
}
CODE = {"BRCA": "BR", "COAD": "CO", "PRAD": "PR", "LUAD": "LU"}
TOP_GENES_CARD = 60      # genes shown per program card
JACCARD_N = 100          # gene-set size used by the published Jaccard matrix
ENDPOINTS = ["OS", "DSS", "DFI", "PFI"]


def r(x, nd=4):
    """Round for JSON, collapsing numpy types and NaN."""
    if x is None:
        return None
    try:
        v = float(x)
    except (TypeError, ValueError):
        return x
    if not np.isfinite(v):
        return None
    return round(v, nd)


def rs(x, sig=3):
    """Round to significant figures — p-values span 1e-263, so fixed decimals
    would flatten them to zero."""
    if x is None:
        return None
    try:
        v = float(x)
    except (TypeError, ValueError):
        return x
    if not np.isfinite(v):
        return None
    if v == 0:
        return 0.0
    return float(f"%.{sig}g" % v)


def lit(s):
    """Parse the Python-repr dicts stored in the clinical TSVs."""
    if not isinstance(s, str):
        return {}
    try:
        return ast.literal_eval(s)
    except (ValueError, SyntaxError):
        return {}


# TCGA clinical fields: a readable label, and a concept key so fields that encode
# the same thing collapse to one row. Where two fields share a concept the one
# assessed in more patients is kept and the other is recorded as merged.
CLINICAL = {
    "ER_Status_nature2012":                                  ("Estrogen receptor (ER)", "er"),
    "breast_carcinoma_estrogen_receptor_status":             ("Estrogen receptor (ER)", "er"),
    "PR_Status_nature2012":                                  ("Progesterone receptor (PR)", "pr"),
    "breast_carcinoma_progesterone_receptor_status":         ("Progesterone receptor (PR)", "pr"),
    "HER2_Final_Status_nature2012":                          ("HER2 status", "her2"),
    "lab_proc_her2_neu_immunohistochemistry_receptor_status":("HER2 status (IHC only)", "her2"),
    "PAM50Call_RNAseq":                        ("PAM50 subtype", "pam50"),
    "age_at_initial_pathologic_diagnosis":     ("Age at diagnosis", "age"),
    "gender":                                  ("Sex", "sex"),
    "histological_type":                       ("Histological type", "histology"),
    "menopause_status":                        ("Menopausal status", "menopause"),
    "pathologic_T":                            ("Tumor stage (T)", "t_stage"),
    "pathologic_N":                            ("Nodal stage (N)", "n_stage"),
    "pathologic_M":                            ("Metastasis stage (M)", "m_stage"),
    "pathologic_stage":                        ("Overall stage", "stage"),
    "clinical_stage":                          ("Overall stage (clinical)", "stage"),
    "anatomic_neoplasm_subdivision":           ("Tumor site", "site"),
    "microsatellite_instability":              ("Microsatellite instability", "msi"),
    "tobacco_smoking_history":                 ("Smoking history", "smoking"),
    "psa_value":                               ("PSA", "psa"),
    "residual_tumor":                          ("Residual tumor", "residual"),
    "radiation_therapy":                       ("Radiotherapy given", "radiation"),
    "race":                                    (None, None),      # never surfaced
    "ethnicity":                               (None, None),
}


# Variables derived from the same RNA-seq data the programs were factorised from.
# An association with these is expected rather than independent evidence.
SAME_ASSAY = {"pam50"}


def clin_label(raw):
    """Readable label and concept key; unmapped fields are prettified, not dropped."""
    if raw in CLINICAL:
        return CLINICAL[raw]
    pretty = raw.replace("_", " ").strip()
    return (pretty[:1].upper() + pretty[1:], "raw:" + raw)


def dedupe_clinical(rows):
    """Collapse fields encoding the same concept, keeping the best-powered one."""
    groups = {}
    for r in rows:
        label, concept = clin_label(r["variable"])
        if label is None:
            continue
        r = {**r, "label": label}
        g = groups.setdefault(concept, [])
        g.append(r)
    out = []
    for concept, g in groups.items():
        # most patients assessed wins; a tie goes to the smaller q
        g.sort(key=lambda r: (-r["n"], r["q"] if r["q"] is not None else 1))
        keep, rest = g[0], g[1:]
        keep = {**keep, "merged": [{"variable": o["variable"], "n": o["n"], "q": o["q"]} for o in rest],
                "same_assay": concept in SAME_ASSAY}
        out.append(keep)
    out.sort(key=lambda r: (r["q"] if r["q"] is not None else 1, -r["n"]))
    return out


STAGES = [
    {"id": "source", "title": "Source",
     "blurb": "TCGA expression from UCSC Xena",
     "detail": "Gene-level expression for each cohort, taken as log2(norm_count + 1) on the "
               "scale Xena publishes. No cohort is rescaled relative to another, and no batch "
               "correction is applied across cohorts, because each cohort is factorized on its own."},
    {"id": "filter", "title": "Filter",
     "blurb": "blocklists, then the most variable genes",
     "detail": "Two blocklists are removed from every cohort before selection: sex-specific "
               "expression markers (XIST, TSIX and Y-linked genes), and skeletal or cardiac muscle "
               "genes that otherwise form a factor in tissue with muscle contamination. What remains "
               "is ranked by variance and the top genes are kept. The rule is the same for every "
               "cohort, but because variance is ranked within each cohort, each cohort keeps a "
               "different set of genes, and the cross-cancer comparison accounts for that."},
    {"id": "nmf", "title": "Consensus NMF",
     "blurb": "many factorizations per rank",
     "detail": "At each rank, the expression matrix is factorized repeatedly from different random "
               "starts. How often two patients land in the same cluster across those runs becomes "
               "the consensus matrix, so a program only survives if it keeps reappearing rather "
               "than falling out of one lucky initialisation."},
    {"id": "rank", "title": "Rank selection",
     "blurb": "stability metrics, with a manual override",
     "detail": "Cophenetic correlation, dispersion and silhouette are computed per rank. All three "
               "peak at k = 2 in every cohort, which reflects that a two-way split is the most "
               "reproducible, not the most informative. The rank was therefore set by inspecting the "
               "curves and the consensus matrices, and by requiring every program to persist at the "
               "neighboring ranks. The chart shows where maximum cophenetic correlation lies against "
               "what was chosen."},
    {"id": "decompose", "title": "Decompose",
     "blurb": "X approximately equals W times H",
     "detail": "The factorization splits the expression matrix into a patient-by-program matrix "
               "W, giving each patient a loading on each program, and a program-by-gene matrix "
               "H, giving each gene a weight in each program. Everything else on this site is a "
               "view onto one of those two matrices."},
    {"id": "characterize", "title": "Characterize",
     "blurb": "pathways, clinical variables, survival",
     "detail": "Each program's top genes are tested for Hallmark enrichment against the cohort's "
               "1,500 genes. Patients "
               "are assigned a consensus subtype, which is then tested against clinical variables "
               "and survival endpoints with Benjamini-Hochberg correction. A sparse logistic "
               "classifier is also fitted to find how few genes are needed to recover the subtype "
               "assignment."},
    {"id": "compare", "title": "Compare",
     "blurb": "programs against each other across cohorts",
     "detail": "Programs from different cohorts are compared by top-gene overlap counted only "
               "within genes both cohorts retain, and by whether a program's genes still form a "
               "co-expressed module in the other cohort. Using the same pipeline removes one source "
               "of difference between cancers, but cohorts still differ in size, purity and gene "
               "universe, and shared bulk signals do not show a shared cell of origin."},
]


def build_pipeline(out_dir: Path, nb_dir: Path, dest: Path) -> dict:
    """Pipeline parameters read from the notebooks and outputs, never retyped."""
    import ast, re

    def nb_src(name):
        f = nb_dir / f"{name}.ipynb"
        if not f.exists():
            return ""
        d = json.loads(f.read_text())
        return "\n".join("".join(c["source"]) for c in d["cells"] if c["cell_type"] == "code")

    pre, nmf = nb_src("01_preprocess"), nb_src("02_nmf")

    def const(src, name, cast=int):
        m = re.search(rf"^{name}\s*=\s*([0-9]+)", src, re.M)
        return cast(m.group(1)) if m else None

    def gene_set(src, name):
        m = re.search(name + r"\s*=\s*(\{.*?\})", src, re.S)
        return ast.literal_eval(m.group(1)) if m else set()

    sex = gene_set(pre, "SEX_GENE_BLOCKLIST")
    muscle = gene_set(pre, "MUSCLE_GENE_BLOCKLIST")
    kr = re.search(r"K_RANGE\s*=\s*list\(range\((\d+),\s*(\d+)\)\)", nmf)
    k_lo, k_hi = (int(kr.group(1)), int(kr.group(2)) - 1) if kr else (None, None)

    params = {
        "top_n_genes": const(pre, "TOP_N_GENES"),
        "n_runs": const(nmf, "N_RUNS"),
        "k_min": k_lo, "k_max": k_hi,
        "blocklist": {"sex": len(sex), "muscle": len(muscle), "total": len(sex | muscle)},
    }

    per = {}
    for c in COHORTS:
        chosen = json.loads((out_dir / c / "chosen_k.json").read_text())
        perf = pd.read_csv(out_dir / c / "classifier_performance.tsv", sep="\t")
        panel = pd.read_csv(out_dir / c / "classifier_gene_panel.tsv", sep="\t")
        enr = pd.read_csv(out_dir / c / "enrichment_hallmark.tsv", sep="\t")
        W = pd.read_csv(out_dir / c / "W.tsv", sep="\t", index_col=0)
        H = pd.read_csv(out_dir / c / "H.tsv", sep="\t", index_col=0)
        auto_k = max(chosen["all_metrics"], key=lambda m: m["cophenetic"])["k"]
        per[c] = {
            "n": int(len(W)), "n_genes": int(H.shape[1]), "k": int(chosen["k"]),
            "rule": chosen.get("rule", ""), "auto_k": int(auto_k),
            "metrics": [{"k": int(m["k"]), "cophenetic": r(m["cophenetic"], 6),
                         "dispersion": r(m["dispersion"], 6),
                         "silhouette": r(m["silhouette"], 6)} for m in chosen["all_metrics"]],
            "panel_genes": int(len(panel)),
            "macro_auc": rs(float(perf["macro_ovr_auc"].iloc[0]), 4),
            "balanced_acc": rs(float(perf["balanced_accuracy_overall"].iloc[0]), 4),
            "hallmark_sig": int((enr["adj_pval"] < 0.05).sum()),
            "fits": (params["n_runs"] or 0) * ((k_hi - k_lo + 1) if k_lo else 0),
        }

    out = {"stages": STAGES, "params": params, "cohorts": per}
    (dest / "pipeline.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


# ---------------------------------------------------------------------------
# Projector reference data. Calibration constants below come from
# tools/calibrate_projector.py, run against the committed H and W matrices;
# rerun it if the factorisation changes.
# ---------------------------------------------------------------------------
PROJ_THRESHOLDS = {
    "min_genes": 150,      # below this, worst-case loading error exceeds ~25%: refuse
    "warn_genes": 750,     # below this, precision visibly degrades: warn
    "mixed_ratio": 1.25,   # top/second loading below this: call is "mixed"
    "batch_scale_lo": 0.80,  # batch median total loading vs TCGA median
    "batch_scale_hi": 1.25,
}
PANEL_TOLERANCE = 0.03     # accuracy points a partial panel may lose before no call is made
# coverage fraction -> 95th-percentile worst-cohort max relative loading error,
# at 20% multiplicative noise with randomly missing genes
PROJ_ERROR_CURVE = [[1.0, .059], [.8, .065], [.6, .075], [.5, .077], [.4, .088],
                    [.3, .096], [.2, .120], [.1, .186], [.05, .276]]


def build_projector(out_dir: Path, dest: Path) -> dict:
    rng = np.random.default_rng(2026)
    qs = np.linspace(0, 100, 201)
    out = {"thresholds": PROJ_THRESHOLDS, "error_curve": PROJ_ERROR_CURVE, "cohorts": {}}
    for c in COHORTS:
        H = pd.read_csv(out_dir / c / "H.tsv", sep="\t", index_col=0)
        W = pd.read_csv(out_dir / c / "W.tsv", sep="\t", index_col=0)
        k = H.shape[0]
        sums = W.values.sum(1)
        # demo: real loading profiles (no sample IDs), two clear per program plus mixed ones
        order = np.sort(W.values, axis=1)[:, ::-1]
        ratio = order[:, 0] / np.maximum(order[:, 1], 1e-9)
        dom = W.values.argmax(1)
        demo = []
        for f in range(k):
            clear = np.where((dom == f) & (ratio >= 2.0))[0]
            demo += list(rng.choice(clear, min(2, len(clear)), replace=False))
        mixed = np.where(ratio < 1.25)[0]
        demo += list(rng.choice(mixed, min(12 - len(demo), len(mixed)), replace=False))
        out["cohorts"][c] = {
            "genes": list(H.columns),
            "H": [[float(f"{v:.5g}") for v in row] for row in H.values],
            "wq": [[round(float(v), 5) for v in np.percentile(W.values[:, f], qs)] for f in range(k)],
            "sq": [round(float(v), 5) for v in np.percentile(sums, qs)],
            "sum_median": round(float(np.median(sums)), 5),
            "demo_w": [[round(float(v), 5) for v in W.values[i]] for i in demo],
        }
        # present only after tools/export_browser_reference.py has been run on the TCGA data
        ref = out_dir / c / "browser_reference.json"
        if ref.exists():
            r = json.loads(ref.read_text())
            out["cohorts"][c]["panel"] = {k: r[k] for k in
                                          ("classes", "genes", "mean", "scale", "coef", "intercept")}
            out["cohorts"][c]["fit_q"] = r["fit_r2_q"]
    # held-out accuracy, present only after tools/evaluate_projector.py has been run on the TCGA data
    acc_path = out_dir / "_projector_eval" / "accuracy.json"
    if acc_path.exists():
        acc = json.loads(acc_path.read_text())
        out["accuracy"] = acc
        # Panel cut-off, calibrated: the smallest share of panel genes at which every cohort's
        # held-out accuracy stays within PANEL_TOLERANCE of its accuracy with the full panel.
        fracs = sorted({x["fraction"] for r in acc["cohorts"].values() for x in r["panel"]["coverage"]})
        ok = [f for f in fracs if all(
            next(x for x in r["panel"]["coverage"] if x["fraction"] == f)["accuracy"]
            >= r["panel"]["heldout_accuracy"] - PANEL_TOLERANCE for r in acc["cohorts"].values())]
        # require every larger fraction to pass too, so the cut-off is a clean threshold
        cut = 1.0
        for f in sorted(fracs, reverse=True):
            if f in ok: cut = f
            else: break
        out["thresholds"] = {**out["thresholds"], "panel_min": cut, "panel_tolerance": PANEL_TOLERANCE}
    (dest / "projector.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


def build_map(out_dir: Path, dest: Path) -> dict:
    """Every TCGA patient's program composition, for the patient map.

    Composition is each program's share of the patient's total loading, w / sum(w),
    matching the Projector. Raw loadings are the frame notebook 02 defines subtypes
    in (KMeans on W rows; subtype i = factor with the highest mean W), so the largest
    share always agrees with the dominant-program call. Colour is the consensus
    subtype, so the ~7-12% of patients where it differs from the dominant program
    stay visible. No sample IDs."""
    out = {}
    for c in COHORTS:
        H = pd.read_csv(out_dir / c / "H.tsv", sep="\t", index_col=0)
        W = pd.read_csv(out_dir / c / "W.tsv", sep="\t", index_col=0)
        S = pd.read_csv(out_dir / c / "subtypes.tsv", sep="\t", index_col=0)
        tot = W.values.sum(axis=1, keepdims=True)
        share = np.divide(W.values, tot, out=np.zeros_like(W.values), where=tot > 0)
        sub = S.loc[W.index, "subtype"].str.replace("Subtype_", "").astype(int).values - 1
        out[c] = {"k": int(H.shape[0]),
                  "pts": [[round(float(v), 3) for v in row] + [int(su)] for row, su in zip(share, sub)]}
    (dest / "map.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


def build(out_dir: Path, dest: Path) -> dict:
    dest.mkdir(parents=True, exist_ok=True)
    global COHORTS
    COHORTS = discover_cohorts(out_dir)
    missing = [c for c in COHORTS if c not in COHORT_LONG or c not in CODE]
    if missing:
        raise SystemExit(f"Give {missing} a long name and a program code in COHORT_LONG and CODE (tools/build_data.py)")
    if len({CODE[c] for c in COHORTS}) != len(COHORTS):
        raise SystemExit("Program codes in CODE must be unique across cohorts")
    H, W, SUB, CHOSEN = {}, {}, {}, {}
    for c in COHORTS:
        H[c] = pd.read_csv(out_dir / c / "H.tsv", sep="\t", index_col=0)
        W[c] = pd.read_csv(out_dir / c / "W.tsv", sep="\t", index_col=0)
        SUB[c] = pd.read_csv(out_dir / c / "subtypes.tsv", sep="\t", index_col=0)
        CHOSEN[c] = json.loads((out_dir / c / "chosen_k.json").read_text())

    legend = pd.read_csv(out_dir / "_cross_cohort/factor_legend.tsv", sep="\t", index_col=0)

    # ---------- programs ----------
    programs, order = [], []
    for c in COHORTS:
        enr = pd.read_csv(out_dir / c / "enrichment_hallmark.tsv", sep="\t")
        cat = pd.read_csv(out_dir / c / "clinical_categorical.tsv", sep="\t")
        con = pd.read_csv(out_dir / c / "clinical_continuous.tsv", sep="\t")
        surv_p = out_dir / c / "clinical_survival.tsv"
        surv = pd.read_csv(surv_p, sep="\t") if surv_p.exists() else pd.DataFrame()

        for i, fac in enumerate(H[c].index, start=1):
            fid = f"{c}_{fac}"
            pid = f"CTIF-{CODE[c]}{i}"
            order.append(fid)
            row = H[c].loc[fac].sort_values(ascending=False)
            sub_label = f"Subtype_{i}"
            members = SUB[c].index[SUB[c]["subtype"] == sub_label]
            load = W[c][fac]

            e = enr[enr["factor"] == fac].sort_values("adj_pval").head(12)
            hallmarks = [
                {"term": t.term, "overlap": t.overlap, "q": rs(t.adj_pval),
                 "score": r(t.odds_ratio, 1),
                 "genes": str(t.overlap_genes).split(";") if pd.notna(t.overlap_genes) else []}
                for t in e.itertuples()
            ]

            clinical = []
            for df, kind in ((cat, "categorical"), (con, "continuous")):
                if df.empty:
                    continue
                for t in df[df.get("significant_fdr_05", False) == True].itertuples():
                    med = lit(getattr(t, "median_per_subtype", None))
                    clinical.append({
                        "variable": t.variable, "kind": kind, "test": t.test,
                        "q": rs(t.pval_fdr), "n": int(t.n),
                        "value": r(med.get(sub_label)) if med else None,
                    })

            survival = []
            for t in surv.itertuples() if not surv.empty else []:
                s5 = lit(getattr(t, "surv_5yr_per_subtype", None))
                md = lit(getattr(t, "median_per_subtype", None))
                survival.append({
                    "endpoint": t.endpoint, "q": rs(t.pval_fdr),
                    "significant": bool(t.significant_fdr_05), "n": int(t.n),
                    "surv5yr": r(s5.get(sub_label)), "median_days": r(md.get(sub_label), 0),
                })

            programs.append({
                "id": fid, "code": pid, "cohort": c, "factor": fac, "index": i,
                "label": legend.loc[fid, "curated_label"],
                "top10": [g.strip() for g in str(legend.loc[fid, "top10_genes"]).split(",")],
                "genes": [{"gene": g, "w": r(v, 4)} for g, v in row.head(TOP_GENES_CARD).items()],
                "hallmarks": hallmarks,
                "clinical": dedupe_clinical(clinical),
                "survival": survival,
                "n_members": int(len(members)),
                "member_frac": r(len(members) / len(SUB[c]), 3),
                "loading": {
                    "q": [r(float(np.quantile(load, p)), 3) for p in (0, .25, .5, .75, 1)],
                    "mean": r(float(load.mean()), 3),
                    "hist": np.histogram(load, bins=24, range=(0, float(load.max())))[0].tolist(),
                    "max": r(float(load.max()), 3),
                    "zero_frac": r(float((load == 0).mean()), 3),
                },
            })

    # ---------- genes ----------
    genes: dict[str, dict] = {}
    for c in COHORTS:
        hc = H[c]
        rank_in_factor = hc.rank(axis=1, ascending=False, method="min")  # gene rank within factor
        for g in hc.columns:
            vals = hc[g].values
            genes.setdefault(g, {})[c] = {
                "w": [r(float(v), 3) for v in vals],
                "r": [int(x) for x in rank_in_factor[g].values],
            }
    gene_index = sorted(genes)

    # ---------- cross-cohort ----------
    # Revision (npj SBA): overlap is counted only within genes both cohorts retain
    # (notebook 06, Part 8); coherence of each program's genes in every cohort (Part 7);
    # gene-level meta-programs (Part 8). Hallmark-profile cosine is no longer shown.
    jac = pd.read_csv(out_dir / "_cross_cohort/factor_gene_jaccard.tsv", sep="\t", index_col=0)
    pairs = pd.read_csv(out_dir / "_cross_cohort/meta_program_pairs.tsv", sep="\t")
    coh = pd.read_csv(out_dir / "_cross_cohort/cross_projection.tsv", sep="\t")
    metap = pd.read_csv(out_dir / "_cross_cohort/meta_programs.tsv", sep="\t")
    rec = pd.read_csv(out_dir / "_cross_cohort/hallmark_recurrence.tsv", sep="\t")
    labels = list(jac.index)
    code = {"BRCA": "BR", "COAD": "CO", "PRAD": "PR", "LUAD": "LU"}
    short = {l: code[l.split("_")[0]] + l.split("_")[-1] for l in labels}
    by_short = {v: k for k, v in short.items()}

    topsets = {}
    for c in COHORTS:
        for fac in H[c].index:
            topsets[f"{c}_{fac}"] = list(H[c].loc[fac].nlargest(JACCARD_N).index)
    universe = {c: set(H[c].columns) for c in COHORTS}

    hall_by_factor = {}
    for c in COHORTS:
        enr = pd.read_csv(out_dir / c / "enrichment_hallmark.tsv", sep="\t")
        for fac in H[c].index:
            sig = enr[(enr["factor"] == fac) & (enr["adj_pval"] < 0.05)]
            hall_by_factor[f"{c}_{fac}"] = list(sig["term"])

    n = len(labels)
    jm = [[None] * n for _ in range(n)]
    pm = [[None] * n for _ in range(n)]
    shared, max_dev = {}, 0.0
    for t in pairs.itertuples():
        a, b = by_short[t.program_a], by_short[t.program_b]
        i, j = labels.index(a), labels.index(b)
        jm[i][j] = jm[j][i] = r(float(t.jaccard), 4)
        pm[i][j] = pm[j][i] = float(f"{t.p_bonf:.3g}")
        ca, cb = a.split("_", 1), b.split("_", 1)
        U = sorted(universe[ca[0]] & universe[cb[0]])
        # each program's 100 highest-loading genes among the genes both cohorts retain (nb06 Part 8)
        A = list(H[ca[0]].loc[ca[1], U].nlargest(JACCARD_N).index)
        B = set(H[cb[0]].loc[cb[1], U].nlargest(JACCARD_N).index)
        max_dev = max(max_dev, abs(len(set(A) & B) / len(set(A) | B) - float(t.jaccard)))
        key = f"{a}|{b}" if i < j else f"{b}|{a}"
        hi = [x for x in hall_by_factor[a] if x in set(hall_by_factor[b])]
        shared[key] = {"genes": [g for g in A if g in B], "hallmarks": hi, "universe": len(U)}

    coherence = [{"program": t["source_program"], "target": t["target_cohort"], "self": bool(t["self"]),
                  "z": r(float(t["z_vs_null"]), 2), "p": float(f"{t['p_empirical']:.3g}"),
                  "coherent": bool(t["coherent_in_target"]), "cls": t["class"]}
                 for _, t in coh.iterrows()]
    meta_programs = [{"program": by_short[t.program], "meta": t.meta_program, "members": t.members,
                      "support": t.support} for t in metap.itertuples()]

    cross = {
        "labels": labels,
        "jaccard": jm,
        "jaccard_p": pm,
        "shared": shared,
        "coherence": coherence,
        "meta_programs": meta_programs,
        "recurrence": [
            {"hallmark": t.hallmark, "n_cohorts": int(t.n_cohorts), "n_factors": int(t.n_factors),
             "cohorts": str(t.cohorts).split(","), "factors": str(t.factors).split(",")}
            for t in rec.itertuples()
        ],
        "jaccard_n": JACCARD_N,
        "reconstruction_max_dev": r(max_dev, 8),
    }

    # ---------- meta ----------
    concord = {}
    for c in COHORTS:
        j = W[c].join(SUB[c])
        am = j[W[c].columns].values.argmax(1) + 1
        st = j["subtype"].str.replace("Subtype_", "").astype(int).values
        concord[c] = r(float((am == st).mean()), 3)

    meta = {
        "built": pd.Timestamp.now("UTC").strftime("%Y-%m-%d"),
        "n_samples_total": int(sum(len(W[c]) for c in COHORTS)),
        "n_programs": len(programs),
        "gene_count": len(gene_index),
        "cohorts": [{
            "id": c, "name": COHORT_LONG[c], "code": CODE[c],
            "k": int(CHOSEN[c]["k"]), "rule": CHOSEN[c].get("rule", ""),
            "n": int(len(W[c])), "n_genes": int(H[c].shape[1]),
            "argmax_concordance": concord[c],
            "endpoints": [e for e in ENDPOINTS
                          if (out_dir / c / f"cox_hazard_ratios_{e}.tsv").exists()],
        } for c in COHORTS],
        "order": order,
    }

    (dest / "meta.json").write_text(json.dumps(meta, separators=(",", ":")))
    (dest / "programs.json").write_text(json.dumps(programs, separators=(",", ":")))
    (dest / "genes.json").write_text(json.dumps(
        {"index": gene_index, "data": genes}, separators=(",", ":")))
    (dest / "cross.json").write_text(json.dumps(cross, separators=(",", ":")))

    pipe = build_pipeline(out_dir, out_dir.parent / "notebooks", dest)
    build_projector(out_dir, dest)
    build_map(out_dir, dest)

    return {"meta": meta, "max_dev": max_dev, "pipe": pipe,
            "sizes": {p.name: p.stat().st_size for p in sorted(dest.glob("*.json"))}}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--outputs", default="core/outputs")
    ap.add_argument("--dest", default="web/data")
    a = ap.parse_args()
    info = build(Path(a.outputs), Path(a.dest))
    print(f"programs: {info['meta']['n_programs']}  genes: {info['meta']['gene_count']}  "
          f"samples: {info['meta']['n_samples_total']}")
    print(f"jaccard reconstruction max deviation: {info['max_dev']:.2e}")
    pp = info["pipe"]["params"]
    print(f"pipeline: top {pp['top_n_genes']} genes, {pp['n_runs']} runs per rank, "
          f"k {pp['k_min']}-{pp['k_max']}, {pp['blocklist']['total']} blocklisted "
          f"({pp['blocklist']['sex']} sex + {pp['blocklist']['muscle']} muscle)")
    for n, s in info["sizes"].items():
        print(f"  {n:18s} {s/1024:8.1f} KB")
