#!/usr/bin/env python3
"""Validate the Backend 2 bundle manifest, Blogger/Gateway contract, and XML themes.

Fail closed when:
- Any frontend Backend 2 action is not explicitly allowlisted in the Gateway
- Any Gateway BUSINESS route lacks a switch case or its handler function is missing
- Duplicate top-level functions appear in the generated GAS bundle
- Bundle SHA-256 or source markers drift from modular gas/db sources
- Frozen Backend 1 (gas/src/) leaks into the bundle
- Any Blogger XML theme fails strict XML 1.0 parsing or namespace/mode checks
- api.js and assets/js/api.js drift out of sync
"""
from __future__ import annotations
import hashlib
import re
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "gas" / "db"
BUNDLE = ROOT / "gas" / "MN_PPTANSAIGON_TEST_BUNDLE.gs"
RUNNERS = ROOT / "gas" / "MN_PPTANSAIGON_TEST_RUNNERS.gs"
GATEWAY = DB / "06_ApiGateway.gs"
CLIENT = ROOT / "api.js"
ASSETS_CLIENT = ROOT / "assets" / "js" / "api.js"
PORTAL = ROOT / "assets" / "mn-platform" / "mn-portal.js"
THEMES = [
    ("theme.xml", None),
    ("theme-customer.xml", "customer"),
    ("theme-internal.xml", "staff"),
]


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
    sources = sorted(DB.rglob("*.gs"), key=order) + [RUNNERS]
    gateway_text = GATEWAY.read_text(encoding="utf-8")
    client_text = CLIENT.read_text(encoding="utf-8")
    portal_text = PORTAL.read_text(encoding="utf-8")
    bundle_text = BUNDLE.read_text(encoding="utf-8")

    routes = re.findall(
        r"^\s{4}(mn[A-Za-z0-9_]+):\{method:'POST',handler:'(AUTH|PUBLIC|BUSINESS)'\}",
        gateway_text,
        re.M,
    )
    route_names = {name for name, _ in routes}
    auth_routes = {name for name, kind in routes if kind == "AUTH"}
    public_routes = {name for name, kind in routes if kind == "PUBLIC"}
    business_routes = {name for name, kind in routes if kind == "BUSINESS"}
    switch_cases = set(re.findall(r"case '(mn[A-Za-z0-9_]+)':", gateway_text))

    defined_fns: set[str] = set()
    dup_fns: list[str] = []
    for m in re.finditer(r"^function\s+([A-Za-z0-9_]+)\s*\(", bundle_text, re.M):
        fn = m.group(1)
        if fn in defined_fns:
            dup_fns.append(fn)
        defined_fns.add(fn)

    called_handlers = set(re.findall(r"return\s+(mn[A-Za-z0-9_]+)\s*\(", gateway_text))
    missing_handlers = sorted(called_handlers - defined_fns)

    client_actions = set(
        re.findall(r"mnBackend2(?:Staff)?Request\(\s*['\"]([^'\"]+)['\"]", client_text)
    ) | set(
        re.findall(r"mnBackend2(?:Staff)?Request\(\s*['\"]([^'\"]+)['\"]", portal_text)
    )
    missing_actions = sorted(client_actions - route_names)

    markers = re.findall(r"/\* ================= SOURCE: (.+?) ================= \*/", bundle_text)
    expected_markers = [p.relative_to(ROOT).as_posix() for p in sources]

    digest = hashlib.sha256()
    for path in sources:
        digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
        digest.update(b"\0")
    digest_match = re.search(r"Source SHA-256: ([0-9a-f]{64})", bundle_text)

    errors: list[str] = []
    if len(routes) != 157 or len(auth_routes) != 5 or len(public_routes) != 4 or len(business_routes) != 148:
        errors.append(
            f"Unexpected Gateway routes: total={len(routes)}, auth={len(auth_routes)}, public={len(public_routes)}, business={len(business_routes)}"
        )
    if business_routes != switch_cases:
        errors.append(
            f"Gateway BUSINESS routes vs switch cases mismatch: missing_cases={sorted(business_routes - switch_cases)}, extra_cases={sorted(switch_cases - business_routes)}"
        )
    if missing_handlers:
        errors.append("Gateway handlers missing from bundle: " + ", ".join(missing_handlers))
    if dup_fns:
        errors.append("Duplicate top-level functions in bundle: " + ", ".join(sorted(set(dup_fns))))
    if missing_actions:
        errors.append("Blogger Backend 2 actions absent from Gateway: " + ", ".join(missing_actions))
    if markers != expected_markers:
        errors.append("Bundle source markers do not exactly match the current modular source manifest")
    if any(p.startswith("gas/src/") for p in markers):
        errors.append("Frozen Backend 1 source was found in the Backend 2 bundle")
    if not digest_match or digest_match.group(1) != digest.hexdigest():
        errors.append("Bundle source SHA-256 does not match current source files")
    if "const retrySafe = method === 'GET' || method === 'HEAD' || action === 'mnAuthMe';" not in client_text:
        errors.append("Blogger API client retry-safety guard is missing")
    if (ASSETS_CLIENT.is_file() and ASSETS_CLIENT.read_bytes() != CLIENT.read_bytes()):
        errors.append("assets/js/api.js has drifted from root api.js")

    # Enforce 1:1 bulk action parity between GAS Gateway and Cloudflare Worker proxy
    worker_text = (ROOT / "workers" / "backend2-proxy.js").read_text(encoding="utf-8")
    gw_bulk_m = re.search(r"BULK_ACTIONS:Object\.freeze\(\[(.*?)\]\)", gateway_text, re.S)
    wk_bulk_m = re.search(r"const BULK_ADMIN_ACTIONS = new Set\(\[(.*?)\]\);", worker_text, re.S)
    if not gw_bulk_m:
        errors.append("06_ApiGateway.gs is missing MN_API.BULK_ACTIONS")
    if not wk_bulk_m:
        errors.append("workers/backend2-proxy.js is missing BULK_ADMIN_ACTIONS")
    if gw_bulk_m and wk_bulk_m:
        gw_bulk = set(re.findall(r"'(mn[A-Za-z0-9_]+)'", gw_bulk_m.group(1)))
        wk_bulk = set(re.findall(r"'(mn[A-Za-z0-9_]+)'", wk_bulk_m.group(1)))
        unknown_gw_bulk = sorted(gw_bulk - route_names)
        unknown_wk_bulk = sorted(wk_bulk - route_names)
        if unknown_gw_bulk:
            errors.append("MN_API.BULK_ACTIONS contains unknown routes: " + ", ".join(unknown_gw_bulk))
        if unknown_wk_bulk:
            errors.append("Worker BULK_ADMIN_ACTIONS contains unknown routes: " + ", ".join(unknown_wk_bulk))
        if gw_bulk != wk_bulk:
            errors.append(
                f"Worker BULK_ADMIN_ACTIONS != Gateway BULK_ACTIONS: "
                f"missing_in_worker={sorted(gw_bulk - wk_bulk)}, extra_in_worker={sorted(wk_bulk - gw_bulk)}"
            )

    # Validate Blogger XML themes
    for theme_name, expected_mode in THEMES:
        theme_path = ROOT / theme_name
        if not theme_path.is_file():
            errors.append(f"Missing Blogger theme file: {theme_name}")
            continue
        theme_text = theme_path.read_text(encoding="utf-8")
        try:
            ET.fromstring(theme_text)
        except ET.ParseError as exc:
            errors.append(f"{theme_name} is not valid XML: {exc}")
            continue
        for ns in (
            "http://www.google.com/2005/gml/b",
            "http://www.google.com/2005/gml/data",
            "http://www.google.com/2005/gml/expr",
        ):
            if ns not in theme_text:
                errors.append(f"{theme_name} is missing Blogger namespace: {ns}")
        if expected_mode and f"data-portal-mode='{expected_mode}'" not in theme_text and f'data-portal-mode="{expected_mode}"' not in theme_text:
            errors.append(f"{theme_name} is missing data-portal-mode='{expected_mode}'")

        # Enforce official Blogger alphanumeric section IDs on modern portal themes
        if expected_mode:
            root_el = ET.fromstring(theme_text)
            for sec_el in root_el.findall(".//{http://www.google.com/2005/gml/b}section"):
                sec_id = sec_el.attrib.get("id", "")
                if not re.match(r"^[A-Za-z][A-Za-z0-9]*$", sec_id):
                    errors.append(f"{theme_name} <b:section id='{sec_id}'> must be alphanumeric per official Blogger spec")

        # Mirror Google Blogger's server-side SkinVariables XML compiler (prevents InvalidVariableException)
        skin_match = re.search(r"<b:skin><!\[CDATA\[(.*?)\]\]></b:skin>", theme_text, re.S)
        if skin_match:
            skin_body = skin_match.group(1)
            skin_fragments = re.findall(r"<Group\b.*?</Group>|<Variable\b[^>]*/>", skin_body, re.S)
            # Only parse top-level Group blocks and standalone Variable tags
            stripped_groups = re.sub(r"<Group\b.*?</Group>", "", skin_body, flags=re.S)
            groups = re.findall(r"<Group\b.*?</Group>", skin_body, re.S)
            standalone_vars = re.findall(r"<Variable\b[^>]*/>", stripped_groups, re.S)
            if groups or standalone_vars:
                skin_xml = "<SkinVariables>" + "\n".join(groups + standalone_vars) + "</SkinVariables>"
                try:
                    skin_root = ET.fromstring(skin_xml)
                except ET.ParseError as exc:
                    errors.append(f"{theme_name} <b:skin> variables are not well-formed XML (Blogger InvalidVariableException): {exc}")
                else:
                    for var_el in skin_root.iter("Variable"):
                        vname = var_el.attrib.get("name", "<unnamed>")
                        vtype = var_el.attrib.get("type", "")
                        vdef = var_el.attrib.get("default")
                        vval = var_el.attrib.get("value")
                        if not vdef or not vval:
                            errors.append(f"{theme_name} <Variable name='{vname}'> must define both default and value")
                        if vtype == "font" and vdef and not re.match(r"^(normal|italic)\s+(normal|bold)\s+\d+(px|em|rem)\s+.+", vdef):
                            errors.append(f"{theme_name} <Variable name='{vname}' type='font'> has non-standard Blogger font format: {vdef}")
                        if vtype == "length" and vdef and not re.match(r"^\d+(px|em|rem|%)$", vdef):
                            errors.append(f"{theme_name} <Variable name='{vname}' type='length'> must include valid CSS unit: {vdef}")
        if (ROOT / ".git").exists():
            cdn_refs = re.findall(
                r"https://cdn\.jsdelivr\.net/gh/[^/\"']+/[^/@\"']+@([0-9a-f]{40})/([^\s\"'<>]+)",
                theme_text,
            )
            if theme_name in ("theme-customer.xml", "theme-internal.xml") and len(cdn_refs) < 3:
                errors.append(f"{theme_name} expected at least 3 immutable 40-char jsDelivr CDN pins, found {len(cdn_refs)}")
            for sha, asset_rel in cdn_refs:
                chk = subprocess.run(
                    ["git", "cat-file", "-e", f"{sha}^{{commit}}"],
                    cwd=ROOT,
                    capture_output=True,
                    text=True,
                )
                if chk.returncode != 0:
                    errors.append(f"{theme_name} pins non-existent git commit SHA: {sha}")
                else:
                    blob_chk = subprocess.run(
                        ["git", "cat-file", "-e", f"{sha}:{asset_rel}"],
                        cwd=ROOT,
                        capture_output=True,
                        text=True,
                    )
                    if blob_chk.returncode != 0:
                        errors.append(f"{theme_name} pins missing asset '{asset_rel}' at commit {sha}")

    # Validate UI/UX Pro Max 3-layer design tokens & WCAG 2.2 AA contrast guardrails
    tokens_path = ROOT / "assets" / "mn-platform" / "mn-tokens.json"
    portal_css_path = ROOT / "assets" / "mn-platform" / "mn-portal.css"
    if not tokens_path.is_file():
        errors.append("Missing 3-layer design token specification: assets/mn-platform/mn-tokens.json")
    else:
        import json as _json
        tok = _json.loads(tokens_path.read_text(encoding="utf-8"))
        for layer in ("primitive", "semantic", "component"):
            if layer not in tok:
                errors.append(f"mn-tokens.json is missing required token layer '{layer}'")
        def _rel_lum(hex_str: str) -> float:
            h = hex_str.lstrip("#")
            rgb = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
            lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
            return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
        for role, meta in (tok.get("semantic", {}).get("color") or {}).items():
            if role in ("surface", "bg", "line") or meta.get("decorativeOrLargeOnly"):
                continue
            val = meta.get("$value", "")
            if re.match(r"^#[0-9a-fA-F]{6}$", val):
                lum = _rel_lum(val)
                contrast = (1.0 + 0.05) / (lum + 0.05)
                if contrast < 4.5:
                    errors.append(f"mn-tokens.json semantic.color.{role} ({val}) fails WCAG AA 4.5:1 on white ({contrast:.2f}:1)")
    if portal_css_path.is_file():
        pcss = portal_css_path.read_text(encoding="utf-8")
        if "z-index: 9999" in pcss:
            errors.append("mn-portal.css contains arbitrary z-index: 9999; use --mn-z-* scale tokens")
        if "aspect-ratio: 4 / 3" in pcss:
            errors.append("mn-portal.css uses aspect-ratio: 4 / 3 on product cards (crops 1:1 studio glass images)")

    if errors:
        for error in errors:
            print("ERROR:", error)
        raise SystemExit(1)

    print(f"Backend 2 contract OK: {len(routes)} routes ({len(auth_routes)} auth + {len(public_routes)} public + {len(business_routes)} business/admin)")
    print(f"Blogger Backend 2 helper actions: {len(client_actions)}; all are allowlisted")
    print(f"Bundle manifest OK: {len(markers)} source files; {len(defined_fns)} functions (0 duplicates); Backend 1 excluded; SHA-256 verified")
    print(f"Blogger XML themes OK: {', '.join(name for name, _ in THEMES)}")


if __name__ == "__main__":
    main()
