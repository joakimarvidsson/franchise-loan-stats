# [Franchise Loan Stats](https://franchiseloanstats.com/)

Before buying a franchise, how can you check what happened to other borrowers who financed the same brand? Search a brand to compare historical SBA 7(a) charge-offs, cohort sizes and lenders, or [inspect the methodology](https://franchiseloanstats.com/methodology/).

[![Tests](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/ci.yml/badge.svg)](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/ci.yml) [![Deploy](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/deploy.yml/badge.svg)](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/deploy.yml) [![Production health](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/health.yml/badge.svg)](https://github.com/joakimarvidsson/franchise-loan-stats/actions/workflows/health.yml)

[![Search and compare franchise outcomes](docs/home.png)](https://franchiseloanstats.com/)

[Engineering case study](docs/engineering.md) · [Example brand](https://franchiseloanstats.com/brands/subway/) · [Download the table](data/published/brands.csv)

Everything is computed by the code in this repository from two public-domain sources:

- [SBA 7(a) & 504 FOIA loan data](https://data.sba.gov/dataset/7a-504-foia) (7(a) files, quarterly)
- [SBA Franchise Directory](https://www.sba.gov/document/support-sba-franchise-directory)

This project is independent and is not affiliated with or endorsed by the U.S. Small Business Administration.

## How it works

```mermaid
flowchart LR
    A[SBA loan files and directory] --> B[Daily change detection]
    B --> C[Download and normalize]
    C --> D[Resolve brand identities]
    D --> E[DuckDB aggregation]
    E --> F[Validation gates]
    F --> G[Published JSON and CSV]
    G --> H[Astro and GitHub Pages]
    H --> I[Production checks]
```

The [December 4 snapshot](data/published/manifest.json) covers 1,976,761 approvals through September 2026. The site builds from checked-in aggregates. To preview it without downloading raw files, run the final command below with Node 22. For a full refresh use a fresh Python 3.12 environment.

## Run it yourself

```bash
pip install -r pipelines/requirements.txt pytest
python -m pipelines.run            # downloads ~900 MB into .cache/ and rebuilds data/published/
python -m pytest tests -q
cd site && npm ci && npm test && npm run build && npm run check:dist
```

## Corrections

Brand matching lives in [`pipelines/brand_aliases.csv`](pipelines/brand_aliases.csv). If two names are the
same franchise system, or two systems were wrongly joined, open an issue or email
franchiseloanstats@agentmail.to.

## Licence

Code: MIT. Derived data in `data/published/`: CC BY 4.0 (credit "Franchise Loan Stats" with a link).
Source data: U.S. Government works, public domain.
