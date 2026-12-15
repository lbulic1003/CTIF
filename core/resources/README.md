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
