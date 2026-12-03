#!/usr/bin/env python3
"""Validate the Backend 2 bundle manifest and Blogger/Gateway action contract.\n\nFail closed when a frontend action is not explicitly allowlisted."""
from __future__ import annotations
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "gas" / "db"
BUNDLE = ROOT / "gas" / "MN_PPTANSAIGON_TEST_BUNDLE.gs"
RUNNERS = ROOT / "gas" / "MN_PPTANSAIGON_TEST_RUNNERS.gs"
GATEWAY = DB / "06_ApiGateway.gs"
CLIENT = ROOT / "api.js"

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

sources = sorted(DB.rglob("*.gs"), key=order) + [RUNNERS]
gateway_text = GATEWAY.read_text(encoding="utf-8")
client_text = CLIENT.read_text(encoding="utf-8")
bundle_text = BUNDLE.read_text(encoding="utf-8")

routes = re.findall(r"^\s{4}(mn[A-Za-z0-9_]+):\{method:'POST',handler:'(AUTH|BUSINESS)'\}", gateway_text, re.M)
route_names = {name for name, _ in routes}
auth_count = sum(1 for _, kind in routes if kind == "AUTH")
business_count = sum(1 for _, kind in routes if kind == "BUSINESS")
client_actions = set(re.findall(r"mnBackend2(?:Staff)?Request\(\s*['\"]([^'\"]+)['\"]", client_text))
missing = sorted(client_actions - route_names)
markers = re.findall(r"/\* ================= SOURCE: (.+?) ================= \*/", bundle_text)
expected_markers = [p.relative_to(ROOT).as_posix() for p in sources]

digest = hashlib.sha256()
for path in sources:
    digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
    digest.update(b"\\0")
    digest.update(path.read_bytes())
    digest.update(b"\\0")
digest_match = re.search(r"Source SHA-256: ([0-9a-f]{64})", bundle_text)

errors = []
if len(routes) != 97 or auth_count != 5 or business_count != 92:
    errors.append(f"Unexpected Gateway routes: total={len(routes)}, auth={auth_count}, business={business_count}")
if missing:
    errors.append("Blogger Backend 2 actions absent from Gateway: " + ", ".join(missing))
if markers != expected_markers:
    errors.append("Bundle source markers do not exactly match the current modular source manifest")
if any(p.startswith("gas/src/") for p in markers):
    errors.append("Frozen Backend 1 source was found in the Backend 2 bundle")
if not digest_match or digest_match.group(1) != digest.hexdigest():
    errors.append("Bundle source SHA-256 does not match current source files")
if "const retrySafe = method === 'GET' || method === 'HEAD' || action === 'mnAuthMe';" not in client_text:
    errors.append("Blogger API client retry-safety guard is missing")

if errors:
    for error in errors:
        print("ERROR:", error)
    raise SystemExit(1)

print(f"Backend 2 contract OK: {len(routes)} routes ({auth_count} auth + {business_count} business/admin)")
print(f"Blogger Backend 2 helper actions: {len(client_actions)}; all are allowlisted")
print(f"Bundle manifest OK: {len(markers)} source files; Backend 1 excluded; SHA-256 verified")
