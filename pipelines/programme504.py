"""SBA 504 loans by franchise brand, kept separate from the 7(a) record.

The 504 FOIA files carry the same FranchiseCode / FranchiseName fields as the 7(a) files. This module maps
each 504 (code, name) pair onto a brand that already has a 7(a) record, then counts outcomes with the same
definitions as aggregate.py (disbursed, seasoned cohort, charge-off rate with a Wilson interval).

Matching is deliberately narrow and never fuzzy:
  1. the code equals a code already attached to a brand (SBA directory S code or a legacy 7(a) code), or
  2. the normalised name equals the normalised name of exactly one brand.
If both rules fire and disagree, or a normalised name belongs to two brands, the pair is left unmapped.
Unmapped franchise-coded 504 loans are counted in `coverage`, never guessed at.

Only aggregates are written. Borrower names, addresses and CDC or lender names never leave this module.
"""
from __future__ import annotations

import re
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

import duckdb

from . import brands as B
from . import common as c
from .aggregate import LIMITED_MIN, RATED_MIN, _r, _rate, _tier

NEEDED = {"ApprovalFY", "GrossApproval", "LoanStatus", "FranchiseCode", "FranchiseName", "GrossChargeOffAmount"}


def build_maps(published_brands: list[dict]) -> tuple[dict[str, str], dict[str, str], set[str]]:
    """code -> slug, normalised name -> slug (unique only), and the set of ambiguous normalised names."""
    by_code: dict[str, str] = {}
    code_clash: set[str] = set()
    names: dict[str, set[str]] = defaultdict(set)
    for b in published_brands:
        codes = set(b.get("source_codes") or [])
        if b.get("directory", {}).get("code"):
            codes.add(b["directory"]["code"])
        for code in codes:
            if B.is_placeholder_code(code):
                continue
            if code in by_code and by_code[code] != b["slug"]:
                code_clash.add(code)
            by_code[code] = b["slug"]
        for n in [b["name"], *(b.get("source_names") or [])]:
            k = B.norm_key(n)
            if k:
                names[k].add(b["slug"])
    for code in code_clash:
        by_code.pop(code, None)
    unique = {k: next(iter(v)) for k, v in names.items() if len(v) == 1}
    ambiguous = {k for k, v in names.items() if len(v) > 1}
    return by_code, unique, ambiguous


def resolve_pair(code: str | None, name: str | None, by_code, by_name, ambiguous) -> str | None:
    code = (code or "").strip()
    c_slug = by_code.get(code) if code and not B.is_placeholder_code(code) else None
    key = B.norm_key(name or "")
    n_slug = by_name.get(key) if key and key not in ambiguous else None
    if c_slug and n_slug and c_slug != n_slug:
        return None
    return c_slug or n_slug


def build(csv_paths: list[Path], published_brands: list[dict], asof: date, db_path: str = ":memory:") -> dict:
    fy = c.fiscal_year(asof)
    s_lo, s_hi = fy - 14, fy - 5
    con = duckdb.connect(db_path)
    files = ", ".join("'" + str(p).replace("'", "''") + "'" for p in csv_paths)
    con.execute(
        f"""create or replace table raw as
            select * from read_csv([{files}], all_varchar=true, union_by_name=true,
                                   quote='"', escape='"', ignore_errors=true)"""
    )
    cols = {r[0] for r in con.execute("describe raw").fetchall()}
    missing = NEEDED - cols
    if missing:
        raise RuntimeError(f"504 source schema changed, missing columns: {sorted(missing)}")
    con.execute(
        """create or replace table l504 as
           select try_cast(ApprovalFY as integer) as fy, try_cast(GrossApproval as double) as amt,
                  coalesce(try_cast(GrossChargeOffAmount as double), 0) as co_amt,
                  case replace(upper(trim(LoanStatus)), ' ', '')
                    when 'PIF' then 'PIF' when 'CHGOFF' then 'CHGOFF' when 'EXEMPT' then 'EXEMPT'
                    when 'CANCLD' then 'CANCLD' when 'COMMIT' then 'COMMIT' else 'OTHER' end as status,
                  nullif(trim(FranchiseCode), '') as fcode, nullif(trim(FranchiseName), '') as fname
           from raw"""
    )
    total = con.execute("select count(*) from l504").fetchone()[0]
    con.execute("drop table raw")

    by_code, by_name, ambiguous = build_maps(published_brands)
    pairs = con.execute(
        "select coalesce(fcode,''), fname, count(*) from l504 where fname is not null or fcode is not null group by 1,2"
    ).fetchall()
    con.execute("create or replace table pmap(fcode varchar, fname varchar, slug varchar)")
    mapped_pairs, unmapped_loans, mapped_loans = [], 0, 0
    for code, name, n in pairs:
        slug = resolve_pair(code, name, by_code, by_name, ambiguous)
        if slug:
            mapped_pairs.append((code, name, slug))
            mapped_loans += n
        else:
            unmapped_loans += n
    con.executemany("insert into pmap values (?,?,?)", mapped_pairs)
    con.execute(
        """create or replace table fl504 as
           select l.*, m.slug from l504 l join pmap m
             on coalesce(l.fcode,'') = m.fcode and l.fname is not distinct from m.fname"""
    )
    franchise_coded = con.execute(
        "select count(*) from l504 where fcode is not null or fname is not null"
    ).fetchone()[0]

    cur = con.execute(
        f"""select slug, count(*) filter (where status in ('PIF','CHGOFF','EXEMPT')) as disbursed,
                   count(*) filter (where status='PIF') as pif, count(*) filter (where status='CHGOFF') as co,
                   count(*) filter (where status='EXEMPT') as active,
                   coalesce(sum(amt) filter (where status in ('PIF','CHGOFF','EXEMPT')), 0) as gross,
                   min(fy) as first_fy, max(fy) as last_fy,
                   count(*) filter (where status in ('PIF','CHGOFF','EXEMPT') and fy between {s_lo} and {s_hi}) as s_disb,
                   count(*) filter (where status='CHGOFF' and fy between {s_lo} and {s_hi}) as s_co
            from fl504 group by 1"""
    )
    names = [d[0] for d in cur.description]
    brands_out = {}
    for r in (dict(zip(names, row)) for row in cur.fetchall()):
        if r["disbursed"] <= 0:
            continue
        brands_out[r["slug"]] = {
            "slug": r["slug"],
            "all": {
                "disbursed": r["disbursed"], "paid_in_full": r["pif"], "charged_off": r["co"],
                "active": r["active"], "gross": _r(r["gross"]), "first_fy": r["first_fy"], "last_fy": r["last_fy"],
            },
            "seasoned": {
                "from_fy": s_lo, "to_fy": s_hi, "disbursed": r["s_disb"], "charged_off": r["s_co"],
                "rate": _rate(r["s_co"], r["s_disb"]) if r["s_disb"] >= LIMITED_MIN else None,
                "tier": _tier(r["s_disb"]),
            },
        }
    con.close()
    ordered = sorted(brands_out.values(), key=lambda b: (-b["all"]["disbursed"], b["slug"]))
    return {
        "programme": "SBA 504",
        "asof": asof.isoformat(),
        "windows": {"seasoned": [s_lo, s_hi]},
        "thresholds": {"limited_min": LIMITED_MIN, "rated_min": RATED_MIN},
        "coverage": {
            "loans_total": total, "franchise_coded_loans": franchise_coded, "mapped_loans": mapped_loans,
            "unmapped_loans": unmapped_loans, "brands_with_504": len(ordered),
            "brands_rated": sum(1 for b in ordered if b["seasoned"]["tier"] == "rated"),
        },
        "brands": ordered,
    }


def validate(out: dict) -> list[str]:
    """Gates for the 504 file. Raises ValueError on failure."""
    errs = []
    cov = out["coverage"]
    if cov["loans_total"] < 150_000:
        errs.append(f"too few 504 rows: {cov['loans_total']}")
    if cov["mapped_loans"] < 0.5 * cov["franchise_coded_loans"]:
        errs.append(f"fewer than half of franchise-coded 504 loans mapped: {cov['mapped_loans']}/{cov['franchise_coded_loans']}")
    for b in out["brands"]:
        a, s = b["all"], b["seasoned"]
        if a["disbursed"] != a["paid_in_full"] + a["charged_off"] + a["active"]:
            errs.append(f"{b['slug']}: disbursed != PIF + charged off + active")
        if not (s["charged_off"] <= s["disbursed"] <= a["disbursed"]):
            errs.append(f"{b['slug']}: seasoned counts inconsistent")
        if (s["rate"] is None) != (s["disbursed"] < LIMITED_MIN):
            errs.append(f"{b['slug']}: rate shown below the minimum sample")
    if errs:
        raise ValueError("; ".join(errs[:20]))
    return [f"{cov['loans_total']:,} 504 rows, {cov['mapped_loans']:,} of {cov['franchise_coded_loans']:,} "
            f"franchise-coded mapped to {cov['brands_with_504']} brands ({cov['brands_rated']} rated)"]


# ---------------------------------------------------------------------------------------------
# Command line: python -m pipelines.programme504 [--cache DIR]
# Reads the published 7(a) brands (so run it after the main pipeline), fetches the two 504 FOIA
# files, builds, validates and writes data/published/programme-504.json. Not yet part of the
# daily refresh workflow (B-005 slice 2).
FILE_RE = re.compile(r"https?://[^\"'\s<>]+/FOIA_504_[A-Za-z0-9_]+_asof_(\d{6})\.csv")


def discover_files() -> list[dict]:
    html = c.http_get(c.LOAN_DATASET_PAGE).text
    urls = sorted({m.group(0) for m in FILE_RE.finditer(html)})
    files = []
    for u in urls:
        asof = FILE_RE.search(u).group(1)
        head = c.http_head(u)
        files.append({"name": u.rsplit("/", 1)[1], "url": u, "asof": f"20{asof[0:2]}-{asof[2:4]}-{asof[4:6]}",
                      "bytes": int(head.get("content-length", 0)), "etag": head.get("etag", "").strip('"')})
    if len(files) != 2 or len({f["asof"] for f in files}) != 1:
        raise RuntimeError(f"Expected 2 504 files with one data date, found {[f['name'] for f in files]}")
    return files


def main() -> int:
    from . import sources

    files = discover_files()
    paths = [sources.download(f, c.CACHE, min_bytes=10_000_000) for f in files]
    brands = c.read_json(c.PUBLISHED / "brands.json")
    asof = date.fromisoformat(files[0]["asof"])
    out = build(paths, brands, asof)
    for line in validate(out):
        print("ok:", line)
    out["sources"] = [{k: f[k] for k in ("name", "url", "asof", "bytes")} for f in files]
    out["licence"] = {"name": "U.S. Government Works (public domain)", "url": c.LICENCE_URL}
    c.write_json(c.PUBLISHED / "programme-504.json", out, compact=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
