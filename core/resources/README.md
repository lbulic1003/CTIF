# Reference resources

## MSigDB_Hallmark_2020.txt

The 50 MSigDB Hallmark gene sets as served by Enrichr under the library name
`MSigDB_Hallmark_2020` (human, HGNC gene symbols). This is the library notebook 03 used
through the Enrichr web API before the revision; it is now read locally so that enrichment
can be tested against each cohort's 1,500-gene background.

| Field | Value |
|---|---|
| Source | Enrichr, `https://maayanlab.cloud/Enrichr/geneSetLibrary?mode=text&libraryName=MSigDB_Hallmark_2020` |
| Retrieved | 15 December 2026 |
| Format | Enrichr text library: term, empty description, then one gene symbol per tab-separated field |
| Gene sets | 50 (4,383 distinct genes) |
| SHA-256 | `4275592957a1587652092bb398cf77216fde5b8daa2aedaa0e016f7d10bbdb81` |

The file was checked against the live library set by set (size and an order-independent
hash of each set's genes): all 50 sets matched. Term names are kept exactly as Enrichr writes
them, including its spellings `Pperoxisome` and `PI3K/AKT/mTOR  Signaling` (two spaces),
because downstream tables key on them.

## Reference taxonomies (notebook 09, revision task A6)

Not redistributed; place in `core/data/_reference/` before running `09_reference_concordance.ipynb`.

| File | Source | SHA-256 |
|---|---|---|
| `cms_labels_public_all.txt` | CRC Subtyping Consortium, Synapse syn2623706 → `data/mergedPhenotype` (syn4978511); free Synapse sign-in required | `9ab613c855f0e31dfdcf417fd5c6f4dfb064cb482132855025e7e3eae7a881b1` |
| `TCGA_PRAD_2015_Table_S1.xlsx` | TCGA Research Network, Cell 2015 (prostate), Supplementary Table S1, GDC publication page `prad_2015` (open access) | `17bb35c9b9a23b6bfb6ffa289c28af0bf99fc8b2e3af35577881b407c090f9b3` |

PAM50 (BRCA) and Wilkerson expression classes (LUAD, `Expression_Subtype`: Bronchioid = TRU,
Magnoid = PP, Squamoid = PI) are read from the Xena clinical matrices already in `core/data/`.
CMS is matched on the 12-character patient barcode; the PRAD table on the 15-character sample barcode.
