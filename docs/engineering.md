# How one brand can have several loan histories

A prospective buyer searching for a franchise by name can miss years of loans. The SBA changed identifiers around FY2018. A spelling change can split a single chain, while an aggressive match can give one chain another’s charge-offs.

[![Example showing the denominator, uncertainty and comparison cohort](subway.png)](https://franchiseloanstats.com/brands/subway/)

## Resolve identity before computing rates

[The matcher](../pipelines/brands.py) anchors entities on directory S codes, links legacy codes by exact normalized names, applies [reviewed aliases](../pipelines/brand_aliases.csv) and permits a unique match after stripping generic suffixes. Remaining legacy names form their own groups. Each match carries a reason. Ambiguous cases can still fragment a brand, so corrections belong in the versioned alias table.

The main comparison uses disbursed loans approved in FY2012–21 for the September 2026 snapshot. Newer cohorts have had less time to experience a charge-off. Even within the older group, observation lengths differ. The 95% Wilson interval shows how sample size affects precision. It cannot correct for correlated outcomes, lender selection or economic cycles. Only SBA-financed businesses appear here. A charge-off measures a loan outcome and cannot tell us how often a franchise closes.

## What a refresh costs

[Source monitoring](../pipelines/sources.py) compares fingerprints before downloading roughly 909 MB of loan CSVs. DuckDB handles the joins and aggregations in a batch job. Static pages keep database queries off the request path. Larger files will put pressure on runner disk and memory, while additional page dimensions increase rebuild time. Measure those stages separately before splitting the build.

| Measurement | Observation |
| --- | --- |
| [Source cutoff and build](../data/published/manifest.json) | 30 September 2026 data, processed 4 December 2026 UTC |
| Approvals / franchise records | 1,976,761 / 157,028 |
| Brand pages / brands rated | 1,342 / 330 |
| Local Astro build on 12 December 2026 | 1,933 pages in 2.77 s, excluding installs and ingestion |
| Distribution check | 92,918 internal links checked, 5 redirects |
| [Scheduled checks](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/refresh.yml) | 10 of 10 latest runs through 11 December UTC succeeded, including checks where nothing changed |

[Validation](../pipelines/validate.py) rejects implausible volumes, excessive parsing failures, duplicate slugs and inconsistent intervals before publication. A failed refresh can leave the previous snapshot online, so check the source date separately from the health badge. No billing measurement is available.

## Product questions

Buyers can compare a shortlisted brand with its peers. Advisers can download the table to check several brands at once. A next experiment would be to ask repeat users whether change alerts or a versioned data feed would save them manual research. Demand and willingness to pay remain open questions.
