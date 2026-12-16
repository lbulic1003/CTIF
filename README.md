# Cancer Transcriptomic Intelligence Framework

**Explore the results in the interactive portal: [ctif-portal.netlify.app](https://ctif-portal.netlify.app)**

This repository contains the analytic code for the Cancer Transcriptomic Intelligence Framework (CTIF). It applies one unsupervised pipeline — consensus non-negative matrix factorization — with the same settings, separately to each of four TCGA carcinoma cohorts: breast (BRCA), colon (COAD), prostate (PRAD) and lung adenocarcinoma (LUAD), 2,395 patients in total. Two quantities are chosen per cohort: the 1,500 most variable genes and the factorization rank (from stability metrics and the persistence of programs at neighboring ranks).

The pipeline decomposes each cohort into a small set of transcriptional programs, characterizes them by gene signature and Hallmark enrichment (against each cohort's 1,500 genes), compares them with published classifications (PAM50, CMS, the TCGA prostate mRNA clusters, the lung adenocarcinoma expression subtypes) and tests them against clinical variables and survival endpoints. It then compares programs across cohorts by top-gene overlap counted within the genes both cohorts retain and by co-expression coherence in the other cohorts: stromal and inflammatory programs are shared across cancers more often than epithelial differentiation programs. Robustness to restarts, neighboring ranks, the gene filter and the blocklists is checked in notebooks 10 and 11.

The results reported in the revised manuscript (npj Systems Biology and Applications) correspond to the release tag `paper-1-r1`.

## Repository layout

| Folder | Contents |
|---|---|
| `core/` | The analysis: notebooks `00`–`08` and their committed outputs, one folder per cohort plus the cross-cohort results. |
| `web/` | An interactive web portal for exploring the programmes (see below). |
| `tools/` | Scripts that rebuild the portal's data from `core/outputs`. |
| `docs/portal.md` | How the portal is built, deployed and extended. |

## Web portal

`web/` is a static site for browsing the results, live at [ctif-portal.netlify.app](https://ctif-portal.netlify.app): a programme atlas with gene signatures, Hallmark enrichment, clinical and survival associations and patient maps; gene and gene-set lookup; cross-cancer comparisons; an interactive view of the pipeline; and a projector that scores new expression samples against the programmes in the browser. Uploaded data never leaves the user's machine.

Its data are baked directly from `core/outputs` by `tools/build_data.py`, so the portal always reflects the committed analysis. To run it locally:

```bash
python -m http.server 8000 --directory web
```

Further detail is in [`docs/portal.md`](docs/portal.md). The portal is for research use only and is not a validated clinical instrument.

---

© 2026 Luka Bulić. All rights reserved.
