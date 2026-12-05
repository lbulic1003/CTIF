# Cancer Transcriptomic Intelligence Framework

**Explore the results in the interactive portal: [ctif-portal.netlify.app](https://ctif-portal.netlify.app)**

This repository contains the analytic code for the Cancer Transcriptomic Intelligence Framework project. It applies a single unsupervised pipeline — consensus non-negative matrix factorisation — identically, and without cancer-specific tuning, to four TCGA carcinoma cohorts: breast (BRCA), colon (COAD), prostate (PRAD) and lung adenocarcinoma (LUAD), 2,395 patients in total. Because every step is uniform across cohorts and the factorisation rank is the only cohort-specific quantity, the resulting transcriptional programmes can be compared directly across cancers rather than as four separate subtyping exercises.

The pipeline decomposes each cohort into a small set of transcriptional programmes, characterises them by gene signature and Hallmark enrichment, and tests them against clinical variables and survival endpoints. It then compares programmes across cohorts by gene overlap and enrichment similarity, separating a component shared by all four carcinomas from programmes private to each cancer's epithelial lineage. The programmes also recover each cancer's established subtype scheme without supervision, which the analysis treats as an internal control on the method.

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
