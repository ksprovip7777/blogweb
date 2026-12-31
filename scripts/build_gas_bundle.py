#!/usr/bin/env python3
"""Build the standalone MN_PPTANSAIGON Backend 2 Apps Script bundle.

Includes every GAS source under gas/db plus gas/MN_PPTANSAIGON_TEST_RUNNERS.gs
in deterministic dependency order. Fails closed if any duplicate top-level
function declarations or frozen Backend 1 files are detected.
"""
from __future__ import annotations
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "gas" / "db"
OUTPUT = ROOT / "gas" / "MN_PPTANSAIGON_TEST_BUNDLE.gs"
RUNNERS = ROOT / "gas" / "MN_PPTANSAIGON_TEST_RUNNERS.gs"


def order(path: Path) -> tuple[int, str]:
    rel = path.relative_to(ROOT).as_posix()
    if rel == "gas/db/00_Config.gs":
        return (0, rel)
    if rel == "gas/db/01_SchemaRegistry.gs":
        return (1, rel)
    if rel == "gas/db/02_Database.gs":
        return (2, rel)
    if rel == "gas/db/03_Migrations.gs":
        return (3, rel)
    if rel.startswith("gas/db/schema/"):
        return (10, rel)
    if rel == "gas/db/04_BusinessTables.gs":
        return (20, rel)
    if rel == "gas/db/05_SchemaTests.gs":
        return (21, rel)
    if rel == "gas/db/06_ApiGateway.gs":
        return (22, rel)
    if rel.startswith("gas/db/services/"):
        return (30, rel)
    return (90, rel)


def main() -> None:
    sources = sorted(DB.rglob("*.gs"), key=order)
    if not sources or not (DB / "06_ApiGateway.gs").is_file():
        raise SystemExit("ERROR: Backend 2 sources or API Gateway are missing")
    if not RUNNERS.is_file():
        raise SystemExit("ERROR: TEST runner source is missing")

    all_sources = sources + [RUNNERS]

    # Fail closed on duplicate top-level function declarations across bundle sources.
    seen_funcs: dict[str, str] = {}
    duplicates: list[str] = []
    for path in all_sources:
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith("gas/src/"):
            raise SystemExit(f"ERROR: Frozen Backend 1 file must not enter bundle: {rel}")
        text = path.read_text(encoding="utf-8")
        for match in re.finditer(r"^function\s+([A-Za-z0-9_]+)\s*\(", text, re.M):
            fn = match.group(1)
            if fn in seen_funcs:
                duplicates.append(f"{fn} ({seen_funcs[fn]} & {rel})")
            else:
                seen_funcs[fn] = rel

    if duplicates:
        raise SystemExit("ERROR: Duplicate top-level functions in bundle: " + "; ".join(duplicates))

    digest = hashlib.sha256()
    for path in all_sources:
        digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
        digest.update(b"\0")

    header = """/**
 * MN_PPTANSAIGON TEST BUNDLE
 * GENERATED FILE — DO NOT EDIT BY HAND.
 * Source of truth: all Google Apps Script files under gas/db.
 * Includes TEST runners from gas/MN_PPTANSAIGON_TEST_RUNNERS.gs.
 * Backend 1 (gas/src/) is intentionally excluded.
 * Generated deterministically by scripts/build_gas_bundle.py.
 * Paste this entire file into a NEW standalone Google Apps Script project.
"""
    header += f" * Source SHA-256: {digest.hexdigest()}\n */\n\n"
    parts = [header]
    for path in all_sources:
        rel = path.relative_to(ROOT).as_posix()
        content = path.read_text(encoding="utf-8").rstrip()
        parts.append(f"/* ================= SOURCE: {rel} ================= */\n\n{content}\n")

    OUTPUT.write_text("\n".join(parts), encoding="utf-8", newline="\n")
    print(f"Built {OUTPUT.relative_to(ROOT)} from {len(all_sources)} source files ({OUTPUT.stat().st_size} bytes)")
    print(f"Top-level functions: {len(seen_funcs)} (0 duplicates)")
    print(f"Source SHA-256: {digest.hexdigest()}")


if __name__ == "__main__":
    main()
