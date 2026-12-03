#!/usr/bin/env python3
"""Build the standalone MN_PPTANSAIGON Backend 2 Apps Script bundle.

Source of truth: gas/db/**/*.gs. Backend 1 (gas/src) is never included.
The output is deterministic so CI can detect stale bundles reliably.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "gas" / "db"
OUTPUT = ROOT / "gas" / "MN_PPTANSAIGON_TEST_BUNDLE.gs"
RUNNERS = ROOT / "gas" / "MN_PPTANSAIGON_TEST_RUNNERS.gs"


def order(path: Path) -> tuple[int, str]:
    rel = path.relative_to(ROOT).as_posix()
    if rel == "gas/db/00_Config.gs": return (0, rel)
    if rel == "gas/db/01_SchemaRegistry.gs": return (1, rel)
    if rel == "gas/db/02_Database.gs": return (2, rel)
    if rel == "gas/db/03_Migrations.gs": return (3, rel)
    if rel.startswith("gas/db/schema/"): return (10, rel)
    if rel == "gas/db/04_BusinessTables.gs": return (20, rel)
    if rel == "gas/db/05_SchemaTests.gs": return (21, rel)
    if rel == "gas/db/06_ApiGateway.gs": return (22, rel)
    if rel.startswith("gas/db/services/"): return (30, rel)
    return (90, rel)


sources = sorted(DB.rglob("*.gs"), key=order)
if not sources:
    raise SystemExit("ERROR: no gas/db/**/*.gs sources found")
if not (DB / "06_ApiGateway.gs").is_file():
    raise SystemExit("ERROR: Backend 2 API Gateway is missing")
if not RUNNERS.is_file():
    raise SystemExit("ERROR: test runner source is missing")

if any("gas/src/" in p.as_posix() for p in sources):
    raise SystemExit("ERROR: Backend 1 source must never enter the bundle")

all_sources = sources + [RUNNERS]
digest = hashlib.sha256()
for path in all_sources:
    digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
    digest.update(b"\\0")
    digest.update(path.read_bytes())
    digest.update(b"\\0")

header = """/**
 * MN_PPTANSAIGON TEST BUNDLE
 * GENERATED FILE — DO NOT EDIT BY HAND.
 * Source of truth: gas/db/**/*.gs.
 * Includes the TEST runner source gas/MN_PPTANSAIGON_TEST_RUNNERS.gs.
 * Backend 1 (gas/src/) is intentionally excluded.
 * Generated deterministically by scripts/build_gas_bundle.py.
 * Paste this entire file into a NEW standalone Google Apps Script project.
"""
header += f" * Source SHA-256: {digest.hexdigest()}\\n */\\n\\n"
parts = [header]
for path in all_sources:
    rel = path.relative_to(ROOT).as_posix()
    content = path.read_text(encoding="utf-8").rstrip()
    parts.append(f"/* ================= SOURCE: {rel} ================= */\\n\\n{content}\\n")
OUTPUT.write_text("\\n".join(parts), encoding="utf-8")
print(f"Built {OUTPUT.relative_to(ROOT)} from {len(all_sources)} source files ({OUTPUT.stat().st_size} bytes)")
print(f"Source SHA-256: {digest.hexdigest()}")
