"""Tests for the SBA 504 per-brand aggregates (B-005)."""
from __future__ import annotations

import csv
from datetime import date
from pathlib import Path

import pytest

from pipelines import common, programme504 as p

ROOT = Path(__file__).resolve().parent.parent

BRANDS = [
    {"slug": "alpha-inn", "name": "Alpha Inn", "source_codes": ["11111", "S0001"], "source_names": ["ALPHA INN"],
     "directory": {"code": "S0001"}},
    {"slug": "beta-grill", "name": "Beta Grill", "source_codes": ["22222"], "source_names": ["BETA GRILL"],
     "directory": {"code": None}},
    {"slug": "twin-one", "name": "Twin Shop", "source_codes": ["33333"], "source_names": [], "directory": {"code": None}},
    {"slug": "twin-two", "name": "Twin Shop", "source_codes": ["44444"], "source_names": [], "directory": {"code": None}},
]


def maps():
    return p.build_maps(BRANDS)


def test_code_match_and_name_match():
    bc, bn, amb = maps()
    assert p.resolve_pair("11111", "Something Else", bc, bn, amb) == "alpha-inn"
    assert p.resolve_pair("", "Beta Grill, Inc.", bc, bn, amb) == "beta-grill"


def test_conflicting_code_and_name_is_left_unmapped():
    bc, bn, amb = maps()
    assert p.resolve_pair("11111", "Beta Grill", bc, bn, amb) is None


def test_ambiguous_name_and_placeholder_code_are_not_matched():
    bc, bn, amb = maps()
    assert p.resolve_pair("", "Twin Shop", bc, bn, amb) is None
    assert p.resolve_pair("00000", "Unknown Brand", bc, bn, amb) is None
    assert p.resolve_pair("99999", "Unknown Brand", bc, bn, amb) is None


HEADER = ["Program", "BorrName", "ApprovalFY", "GrossApproval", "LoanStatus", "FranchiseCode", "FranchiseName",
          "GrossChargeOffAmount"]


def _write(path: Path, rows: list[list[str]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(HEADER)
        w.writerows(rows)


def test_build_counts_and_sample_rules(tmp_path):
    rows = []
    # 12 disbursed seasoned (FY2014) Alpha Inn loans (9 paid, 2 charged off, 1 active) plus 1 cancelled
    rows += [["504", "SECRET BORROWER", "2014", "100000", "PIF", "11111", "ALPHA INN", "0"]] * 9
    rows += [["504", "SECRET BORROWER", "2014", "100000", "CHGOFF", "11111", "ALPHA INN", "40000"]] * 2
    rows += [["504", "SECRET BORROWER", "2014", "100000", "EXEMPT", "11111", "ALPHA INN", "0"]]
    rows += [["504", "SECRET BORROWER", "2014", "100000", "CANCLD", "11111", "ALPHA INN", "0"]]
    # 3 Beta Grill loans: below the minimum sample, so no rate
    rows += [["504", "SECRET BORROWER", "2012", "50000", "PIF", "22222", "BETA GRILL", "0"]] * 3
    rows += [["504", "SECRET BORROWER", "2012", "50000", "PIF", "55555", "NOT A KNOWN BRAND", "0"]] * 4
    rows += [["504", "SECRET BORROWER", "2012", "50000", "PIF", "", "", "0"]] * 5  # not franchise-coded
    f = tmp_path / "FOIA_504_test.csv"
    _write(f, rows)
    out = p.build([f], BRANDS, date(2026, 9, 30))
    by = {b["slug"]: b for b in out["brands"]}
    a = by["alpha-inn"]
    assert a["all"] == {"disbursed": 12, "paid_in_full": 9, "charged_off": 2, "active": 1, "gross": 1200000,
                        "first_fy": 2014, "last_fy": 2014}
    assert a["seasoned"]["disbursed"] == 12 and a["seasoned"]["charged_off"] == 2
    assert a["seasoned"]["tier"] == "limited" and a["seasoned"]["rate"]["pct"] == pytest.approx(16.7)
    assert by["beta-grill"]["seasoned"]["rate"] is None and by["beta-grill"]["seasoned"]["tier"] == "insufficient"
    cov = out["coverage"]
    assert cov["franchise_coded_loans"] == 20  # 13 Alpha + 3 Beta + 4 unknown; blank rows are not franchise-coded
    assert cov["mapped_loans"] == 16 and cov["unmapped_loans"] == 4
    assert "SECRET" not in str(out)


def test_published_504_file_passes_its_gates_and_holds_no_borrower_fields():
    f = common.PUBLISHED / "programme-504.json"
    if not f.exists():
        pytest.skip("programme-504.json not published yet")
    out = common.read_json(f)
    assert p.validate(out)
    slugs = {b["slug"] for b in common.read_json(common.PUBLISHED / "brands.json")}
    assert all(b["slug"] in slugs for b in out["brands"])
    keys = set()
    for b in out["brands"]:
        keys |= set(b) | set(b["all"]) | set(b["seasoned"])
    assert not keys & {"borrower", "name", "address", "lender", "cdc"}


def test_fingerprint_and_rebuild_rule():
    files = [{"name": "b.csv", "bytes": 2, "etag": "y"}, {"name": "a.csv", "bytes": 1, "etag": "x"}]
    fp = p.fingerprint(files, {"built_at": "2026-12-01T00:00:00Z"})
    assert fp["files"] == [["a.csv", 1, "x"], ["b.csv", 2, "y"]]  # order-independent
    assert not p.needs_build({"fingerprint": fp}, fp)
    assert p.needs_build(None, fp)                      # nothing published yet
    assert p.needs_build({"fingerprint": fp}, fp, force=True)
    assert p.needs_build({}, fp)                        # file written before fingerprints existed
    newer_brands = p.fingerprint(files, {"built_at": "2026-12-09T00:00:00Z"})
    assert p.needs_build({"fingerprint": fp}, newer_brands)  # 7(a) rebuilt, so remap
    changed_file = p.fingerprint([{**files[0], "etag": "z"}, files[1]], {"built_at": "2026-12-01T00:00:00Z"})
    assert p.needs_build({"fingerprint": fp}, changed_file)
