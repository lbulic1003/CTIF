# Cancer Transcriptomic Intelligence Framework

Static explorer for the fourteen transcriptional programs derived by consensus NMF
across four TCGA carcinoma cohorts (BRCA, COAD, PRAD, LUAD; n = 2,395).

Three panels:

- **Pipeline** (last tab) — the seven processing steps drawn as a pipe built from ring segments. Selecting a stage shows what
  it did; selecting a cohort re-reads every number for that cohort. Includes the rank-selection
  stability curves and the X ≈ W·H decomposition drawn with real dimensions.
- **Program atlas** — all fourteen programs, each with its gene signature,
  Hallmark enrichment, consensus-subtype clinical associations and survival summary.
- **Gene lookup** — one gene's H weight across every program in every cohort.
- **Gene-set query** — paste a gene list and test it for enrichment against every program.
  Hypergeometric, Benjamini–Hochberg corrected across all programs.
- **Projector** — upload an expression matrix and get each sample's loading on every program,
  the dominant program, percentiles against TCGA, and a CSV export. Runs entirely in the browser.
- **Cross-cancer** — gene overlap between programs of different cohorts (Jaccard of each
  program's top 100 genes among the genes both cohorts retain, Bonferroni-corrected
  hypergeometric p), coherence of each program's genes in every other cohort, the gene-level
  meta-programs, and Hallmark recurrence (notebook 06, Parts 7–8). The pathway-profile cosine
  view was removed in the revision.

## Layout

```
core/           the analysis: notebooks and their committed outputs (formerly "Stage 1")
web/            the site — plain HTML, CSS and ES modules, no dependencies
  index.html
  styles.css
  app.js
  data/*.json   baked from core/outputs (projector.json and map.json load lazily)
tools/
  build_data.py regenerates web/data from the committed analysis outputs
  export_browser_reference.py   one-off export that switches on panel mode (see Projector)
  calibrate_projector.py        reproduces the Projector's thresholds
  evaluate_projector.py         held-out accuracy of the Projector (see below)
  citation/     CITATION.cff and .zenodo.json with FILL-IN placeholders (see below)
docs/portal.md  this file
netlify.toml    publish = "web", no build command
```

## Regenerating the data

Run from the repository root after the notebooks change:

```bash
python tools/build_data.py            # defaults: --outputs core/outputs --dest web/data
```

Requires `pandas` and `numpy`. It reads only the committed TSV/JSON outputs and never
touches `nmf_runs/*.pkl`. It prints the reconstruction deviation of the Jaccard matrix
it rebuilds from the H matrices against the published one — that should stay at machine
epsilon; anything larger means the top-100 gene sets have drifted from the matrix in
`_cross_cohort/`.

## Running locally

Any static server works; ES modules need HTTP rather than `file://`:

```bash
python -m http.server 8000 --directory web
```

## Repository size

The `core/outputs/*/nmf_runs/*.pkl` files (~87 MB) are cloned during deploy but are
never published; only `web/` is served. If clone time becomes annoying, moving those
pickles to Zenodo or Git LFS would shrink the repository considerably.

## Notes on what is shown

- `Subtype_N` is the consensus-clustering label and corresponds to `Factor_N`.
  It agrees with the argmax of W in 88–93% of patients depending on cohort, so the
  subtype assignment is *not* simply the largest loading; the atlas labels these
  "consensus-subtype" associations accordingly.
- Survival q values are cohort-wide log-rank tests across all subtypes, not a test of
  any one subtype against the rest.
- A gene absent from a cohort was not among that cohort's 1,500 most variable genes.

Research use only. Nothing here is a validated clinical instrument.

## Deploying

Two routes.

**Git continuous deployment (recommended).** In the Netlify UI choose *Add new site →
Import an existing project*, pick `lbulic1003/CTIF`, and accept the settings it reads from
`netlify.toml` (publish directory `web`, no build command). Every push then redeploys.
This keeps the site and the analysis code in lockstep, which is the point of hosting it
from the same repository.

**Netlify CLI.** From the repository root:

```bash
npx netlify login
npx netlify deploy          # draft — returns a preview URL, does not go live
npx netlify deploy --prod   # publish to the site's live address
```

Both routes write `.netlify/state.json`; the repository's `.gitignore` already excludes it.

If you later connect Git CD to a site you first deployed by hand, note that the next push
to the production branch silently replaces the hand-shipped deploy.

## Logo

`web/logo.svg` is the mark on its own; `web/logo-lockup.svg` is the mark with the wordmark,
for the README, slides or the paper. Both are plain SVG with no external dependencies.

The mark is an expression matrix with one transcriptional program factored out of it —
the twelve cells carry varying opacity like a heatmap, and the solid column to their right
is the recovered factor. It is an original design, drawn from the method rather than from
any existing mark. The header copy is inlined so it follows the theme; the two files carry
an explicit brand fill so they render correctly when dropped into a document as an image.


## Gene-set query — what it does

For each program the test asks whether your genes are over-represented among that
program's top-N genes by H weight (N selectable, default 100).

- **Background** is that cohort's 1,500 variance-selected genes, not the transcriptome.
  Your list is filtered to the background before testing, and the panel reports how many
  genes survived per cohort. Genes outside the background cannot contribute.
- **Test** is hypergeometric, P(X ≥ k), computed from log-factorials. The implementation is
  validated against `scipy.stats.hypergeom.sf` to a relative error of 1e-11.
- **Correction** is Benjamini–Hochberg across all programs. The programs are not disjoint —
  a gene can rank highly in several — so the tests are correlated and BH is conservative here.
- **"Low power"** marks a program that returned null on fewer than ten of your genes. There a
  null means too little was testable, not that the program is unrelated. It is deliberately
  not shown on significant hits, which demonstrate their own power.

Sanity checks that informed the design, using textbook marker sets rather than genes drawn
from the programs themselves:

| Query | Top hit | Overlap | q |
|---|---|---|---|
| Luminal / ER markers | CTIF-BR3 luminal/ER | 8/9 | 3.6e-08 |
| Goblet / mucinous markers | CTIF-CO2 goblet/intestinal | 6/6 | 1.1e-06 |
| Surfactant / alveolar markers | CTIF-LU3 TRU/alveolar | 7/7 | 6.7e-08 |
| Basal / squamous keratins | CTIF-BR2 basal, CTIF-PR2 basal/AR-low | 5/9 | 8.5e-04 |
| Cytotoxic immune markers | none significant | 2/4 | 0.18 |

The immune case is the useful one: only one to five of its eleven genes survive the
variance-selected background in any cohort, so the test has no power. That is the behavior
the "low power" flag exists to make visible rather than hide.


## Pipeline card

The pipe is a single inline SVG, no images. Each stage is a barrel with a collar ring at each
end; the selected stage takes the cohort color and owns the rings at both its ends, so it reads
as an isolated section rather than a lopsided one. Cylindrical shading comes from two reusable
gradient overlays (`#tube`, `#collar`) painted over whatever base color the state calls for,
which is why it works unchanged in light and dark. The open bore at the inlet and the terminal
ellipse at the outlet both tint with their adjacent stage. Circuit traces are one tiled SVG `<pattern>` in user space, so the runs continue
unbroken across segment joins instead of restarting at each barrel; opacity alone separates an
inactive barrel from a lit one. The lit section also carries a blurred halo, bright LED bands in
its two collars, and a faster centerline flow — the dashed flow line animates along the bore and
stops under `prefers-reduced-motion`. All of the decoration is hidden under `forced-colors`.

Segments are keyboard reachable with arrow-key traversal, and the rail scrolls the selected ring
into view, with an edge fade when it overflows. Selecting a stage does **not** move the page:
focus stays on the pipe (with `preventScroll`) so arrow keys keep working, and the stage change
is announced through the live region instead.

`tools/build_data.py` writes `web/data/pipeline.json` by reading parameters out of the notebooks
and outputs rather than restating them: `TOP_N_GENES` and the two blocklists from
`01_preprocess.ipynb`, `N_RUNS` and `K_RANGE` from `02_nmf.ipynb`, the stability curves and chosen
rank from each cohort's `chosen_k.json`, and classifier figures from `classifier_performance.tsv`
and `classifier_gene_panel.tsv`. Change a notebook constant and rerun the baker, and the card
follows; nothing needs editing by hand.

The rank-selection chart plots all three stability metrics on a shared 0–1 axis. That is
deliberate: it shows cophenetic correlation pinned near 1.00 at every rank, which is the reason
the automated rule degenerates to k = 2 in all four cohorts and why `MANUAL_K` exists. The chart
marks both the rank the automated rule would pick and the rank actually chosen.

Its three series use hues deliberately outside the four cohort colors, so a reader never reads
"blue" in that chart as BRCA. Both sets are validated for color-vision deficiency in light and
dark.


## Clinical variable naming and deduplication

`tools/build_data.py` holds a `CLINICAL` map from each raw TCGA field to a readable label and a
*concept* key. Fields sharing a concept collapse to one row, keeping the member assessed in more
patients (ties broken by the smaller q). Unmapped fields are prettified rather than dropped, so a
new field appears in readable form without silently disappearing. `race` and `ethnicity` are
mapped to `None` and never surfaced.

In BRCA three pairs collapse, each measuring the same thing twice:

| Concept | Kept | n | Merged | n |
|---|---|---|---|---|
| ER | `breast_carcinoma_estrogen_receptor_status` | 1045 | `ER_Status_nature2012` | 780 |
| PR | `breast_carcinoma_progesterone_receptor_status` | 1042 | `PR_Status_nature2012` | 777 |
| HER2 | `HER2_Final_Status_nature2012` | 766 | `lab_proc_her2_neu_immunohistochemistry_receptor_status` | 726 |

That takes BRCA from 14 rows to 11. The larger-n rule picks the clinical data element for ER and
PR, and the curated 2012 call for HER2 — which is also the better variable clinically, since Final
Status resolves equivocal IHC with FISH.

Nothing is hidden: the row carries a `+n field` marker, the hover names the merged field and its
patient count, and the association table has both a *TCGA field* and a *Merged fields* column. The
raw name stays in the data as `variable`; the readable one is added as `label`.

All significant associations are listed, not a truncated head of them, with the table expansion
below. The q value is the cohort-wide test of the variable against all subtypes, so it is shared
by every program in a cohort; what differs per program is that subtype's own value.


## Spelling

User-facing text, source comments and this document use US English. The convention is enforced
across `web/` and `tools/`, including identifiers that carry the word — the data file is
`data/programs.json`, the metadata key is `n_programs`, and the pipeline stage id is
`characterize`.

Three classes of string are deliberately left exactly as their source writes them, because they
are identifiers rather than prose: TCGA clinical field names (`breast_carcinoma_estrogen_receptor_status`),
MSigDB Hallmark term names, and HGNC gene symbols. The readable labels mapped on top of the TCGA
fields do follow the convention — the field stays `pathologic_T`, the label reads "Tumor stage (T)".


## Projector

### What it computes

For each uploaded sample *x* and the chosen cohort's basis *H* (k × 1,500), the loadings *w* solve
min ‖x − wH‖² subject to w ≥ 0. With k ≤ 4 there are at most 15 possible supports, so the solver
enumerates them and solves each in k-space through the Gram matrix — **exact**, with no iteration or
convergence tolerance. Against `scipy.optimize.nnls` across 123 cases (exact, noisy, gene dropout,
off-model, sparse and all-zero inputs) the worst loading error is 3 × 10⁻¹⁴.

The comparison with TCGA is legitimate because notebook 02's NMF is unregularized (Frobenius loss,
coordinate descent, no `alpha` penalties): at convergence each TCGA loading is itself the NNLS fit
against *H*, so new samples projected this way share the scale of the TCGA distribution.

### Input handling

- Genes as rows or columns, detected by which axis matches more basis symbols.
- Tab, semicolon, comma or whitespace delimited; optional header; `NA`/`NaN`/blank as missing.
  Semicolon files with decimal commas (`5,13`) — what Excel writes in most European locales —
  are read as such; decimal commas are converted whenever the delimiter isn't a comma.
- `SYMBOL|EntrezID` (TCGA legacy) is split to the symbol, except unnamed genes such as
  `?|652919`, which keep the full identifier because that is how they appear in the basis.
- Symbols match case-insensitively (`C1orf116`, `psiTPTE22`).
- Duplicated gene rows are averaged; missing values are dropped per sample, so each sample uses
  its own set of genes (reported as `genes_used`).
- Input scale: log2(x+1), ln(x+1), log10(x+1) or linear. Until someone picks one, the scale is
  inferred per dataset — linear if the 99th percentile exceeds 30, otherwise log2 — so an
  automatic switch to linear never carries over to the next file. Once picked, the choice is kept
  until *Clear*; if the data then look linear on a log setting, a warning offers *Rerun as linear values*.
- Samples are skipped, never guessed, when they have fewer than 150 usable genes
  (`not_projected_too_few_genes`) or zero loading on every program (`not_projected_no_signal`,
  e.g. an all-zero column). Before this, an all-zero sample was called program 1.

### Guards, and the evidence for each threshold

All thresholds come from `tools/calibrate_projector.py`, run on the committed *H* and *W*.
Synthetic samples are real TCGA loading profiles × *H* with multiplicative noise and randomly
missing genes; real missingness may not be random.

| Check | Rule | Evidence |
|---|---|---|
| Too few genes | refuse below 150 basis genes | worst-case 95th-pct loading error exceeds 25% below ~10% coverage |
| Reduced coverage | warn below 750 | error rises from ~6% to ~8–12% below half coverage |
| Mixed call | top/second loading < 1.25× | above 1.25×, dominant calls held at ≥ 98.5% even at 10% coverage and 30% noise; every misassigned call in the 20%-noise sweep had a margin under 1.1× |
| Batch scale | warn if median total loading is outside 0.80–1.25× TCGA's | TCGA totals vary only 9–14%; log10 input is caught every time, ln input reliably at batch level, and the tool names the likely cause with a one-click rerun |
| Negative values | refuse if > 1% negative | z-scored or log-ratio data can't be un-centered |
| Ensembl IDs | refuse with a conversion hint | — |

Sample identifiers from uploaded files are always escaped before display.

### Panel mode and the tissue-fit check

Both are live (since 7 December 2026). They need numbers that only exist where the TCGA input
matrices live, exported once into `core/outputs/<COHORT>/browser_reference.json`:

- **Panel mode** needs the classifier's StandardScaler means and SDs and its intercepts.
  `classifier_gene_panel.tsv` holds only coefficients, which can't be applied to new samples alone.
- **The tissue-fit check** needs the distribution of fit (uncentered R²) for real TCGA samples
  projected onto *H*, so the tool can tell when uploaded samples fit worse than 99% of real tumors —
  its guard against samples from the wrong tissue.

To regenerate them (e.g. after adding a cohort), run from the repository root on a machine with
`core/data/<COHORT>/nmf_input.tsv` (produced by notebook 01; not committed):

```bash
python tools/export_browser_reference.py     # default --project core
python tools/build_data.py
```

The export refits the panel classifier exactly as notebook 05 does and **refuses to write anything
unless the refit reproduces the committed `classifier_gene_panel.tsv`** — so the browser model is
provably the published one. It is all-or-nothing across cohorts. Once the reference files exist,
the baker includes them and the Projector shows panel calls and the fit check on its own; a cohort
without one shows a note instead.

The committed export reproduced all four published panels (BRCA 136, COAD 102, PRAD 89, LUAD 80
genes). Median TCGA fit R²: BRCA 0.885, COAD 0.905, PRAD 0.926, LUAD 0.872.

On real data, 60 TCGA samples per cohort uploaded through the Projector gave panel probabilities
identical to the exported model in Python (to 5 × 10⁻⁷, the CSV's rounding), the same call for every
sample, and passed every input check. These are training samples, so their agreement with the
consensus subtypes (95–100%) says the browser reproduces the model, not how well it generalizes.

Before the real export, the browser side was validated on a synthetic project with the real layout:
panel probabilities match `predict_proba` to 5 × 10⁻⁷, every call matches, the fit R² matches SciPy,
and the fit check fires on off-model input while staying quiet on in-distribution batches (it
escalates only when poor fits clearly exceed the ~1% that chance produces).

### Held-out accuracy

`tools/evaluate_projector.py` (needs `core/data/`; about 5 minutes on two cores) measures how well the
Projector does on patients the programs were not learned from, and writes
`core/outputs/_projector_eval/accuracy.json`, which the baker includes. The Projector tab shows it under
*How accurate is the projection?*, and the run checks quote it.

Method: 5-fold cross-validation stratified by consensus subtype (seed 42). In each fold the programs are
re-learned on the training patients exactly as notebook 02 learns them (50 NMF runs, random init,
coordinate descent, Frobenius, seeds 42–91, aligned element-wise median) and matched to the published
programs by cosine similarity; held-out patients are projected by exact NNLS, as in the browser. Gene
coverage is tested by projecting the held-out patients with a random subset of genes (5 subsets per fold
and level). The panel is refitted per fold as in notebook 05 and scored on held-out patients, with
missing panel genes set to the training mean, as in the browser.

Results (7 Dec 2026):

| Cohort | Held-out: dominant = consensus | In-sample | Lowest program cosine | Panel, held-out | Call unchanged at 750 / 150 genes |
|---|---|---|---|---|---|
| BRCA | 91.0% | 90.6% | 0.999 | 93.5% | 97.8% / 91.6% |
| COAD | 89.2% | 89.9% | 0.996 | 87.8% | 97.3% / 89.8% |
| PRAD | 92.6% | 93.2% | 0.999 | 90.7% | 96.5% / 90.1% |
| LUAD | 87.8% | 87.4% | 0.974 | 91.6% | 97.5% / 90.5% |

Held-out agreement equals in-sample agreement, so the projection generalizes to new TCGA patients;
the ~7–12% disagreement is the share of patients whose consensus subtype differs from their largest
program, which is a property of the subtypes rather than an error of projection. All patients are TCGA:
this says nothing yet about other platforms or cohorts.

Two small sources of optimism, both inherited from the original analysis rather than added here: the
consensus subtypes that held-out patients are scored against were derived from all patients, and the
panel's regularization strength C was chosen (from three values) by cross-validation on all patients.
Neither uses a held-out patient's expression to learn the programs or the panel weights.

**Panel cut-off, now calibrated.** The Projector makes no panel call below a share of panel genes
present. That was a judgement (90%); it is now the smallest share at which every cohort's held-out
accuracy stays within 3 points of the full panel (`PANEL_TOLERANCE` in `tools/build_data.py`): 80%.

### scikit-learn compatibility

Notebook 05 passes `multi_class="multinomial"` to `LogisticRegression`. scikit-learn has since
removed that argument (multinomial is now the default for multiclass), so the notebook will fail on
a current install. The export script builds its arguments from whatever the installed version
accepts — `multi_class` only where it still exists, and `l1_ratio=1` instead of the deprecated
`penalty="l1"` from scikit-learn 1.8 on (byte-identical output under 1.9.1). Its coefficient check is
what guarantees the model is unchanged.


## Deep links

Every view has a stable address, so a link in a paper, slide or email opens exactly that view.

| Link | Opens |
|---|---|
| `#atlas`, `#genes`, `#geneset`, `#projector`, `#cross-cancer`, `#pipeline` | that tab |
| `#ctif-br3` (any program code, any case) | the atlas with that program's detail open |
| `#gene-ESR1` (case-insensitive symbol) | Gene lookup with that gene shown |
| `#pipeline-<stage>` | the pipeline with that stage selected |

Unknown hashes fall back to the atlas. Back/forward work because each change is a real hash change.

## Downloads

Every table on the site has *Download CSV* and *Copy* (tab-separated, pastes into Excel or
Sheets as columns). Inside the Claude viewer downloads go through the artifact's `downloads`
capability; on a plain host (Netlify) they fall back to a browser Blob download, so nothing
changes when the site moves.

## Patient map

*Patient map* in each atlas cohort header, and *Where your samples sit* in Projector results,
place every TCGA patient by composition: each program's share of the patient's total loading,
w / Σw. Raw loadings are the frame notebook 02 defines subtypes in (KMeans on W rows; subtype i is
the factor with the highest mean W), so a patient's largest share always matches the Projector's
dominant-program call. (An earlier draft weighted by Σ H; because Σ H differs 10–36% between
programs, that disagreed with the call for 2–13% of patients.)

Each patient sits at the share-weighted average of the program corners. With three programs
(COAD, PRAD, LUAD) that is an exact ternary plot. With four (BRCA) no flat layout is exact —
opposite corners cancel, so the center mixes evenly-split patients with ones split between two
opposite programs — and the caption says so. Dots are colored by consensus subtype, not by
largest program, so the 6–12% of patients where those differ stay visible. `map.json` holds
compositions and subtype indices only; no sample IDs. Uploaded samples are drawn as rings
(first 500) with per-sample tooltips.

## PAM50 marker

In BRCA's clinical associations the PAM50 row carries a *same RNA-seq* flag: PAM50 calls in
TCGA were made from the same expression data the programs come from, so that association is
partly circular and is not independent clinical validation. Fields flagged this way are listed in
`SAME_ASSAY` in `tools/build_data.py`.

## Citation files

`tools/citation/` holds `CITATION.cff` (GitHub's "Cite this repository") and `.zenodo.json`
(DOI per release). Both validate (cffconvert, schema 1.2.0) but contain `FILL-IN` placeholders:
given name, ORCID, co-authors and licence. The repository has no LICENSE yet, and without one
others have no legal permission to reuse the code. Fill the placeholders, add a LICENSE, then move
both files to the repo root. Add `preferred-citation` once the paper is accepted.

## Adding a cancer type

The site reads its cohort list from the data, so most of an extension is the analysis itself.

1. Run the notebooks in `core/notebooks/` for the new cohort so that `core/outputs/<COHORT>/`
   holds the same files as the existing four (`H.tsv`, `W.tsv`, `subtypes.tsv`, …), then rerun
   the cross-cohort notebook so `_cross_cohort/` covers it.
2. In `tools/build_data.py`, give the cohort a long name in `COHORT_LONG` and a unique two-letter
   program code in `CODE`. The script refuses to run until both are there.
3. `python tools/build_data.py`, then check the site locally.

Cohorts are discovered from `core/outputs/` (folders starting with `_` are shared outputs).
The paper's four keep their order; new cohorts follow alphabetically. Counts in the text
("four cohorts", "fourteen programs") follow the data; the `<meta name="description">` in
`web/index.html` does not, so update it by hand.

Two design limits to settle before the fifth cohort, not after:

- **Color.** Cohorts use categorical slots 1–4 and the programs inside a cohort use slots 5–8
  of one validated palette. A fifth cohort would take slot 5, which programs already use.
  The likely fix is to color programs only within their own cohort's views and give cohorts
  their own palette; rerun the palette validator either way.
- **Programs per cohort.** The patient map and program colors assume k ≤ 4. A cohort with
  k = 5 renders, but the map becomes a looser projection and program colors need a fifth slot.

Tag the repository (e.g. `paper-1`) before adding cohorts, so the four-cohort version the
paper describes stays retrievable exactly as published.
