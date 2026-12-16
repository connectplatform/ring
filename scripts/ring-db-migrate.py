#!/usr/bin/env python3
"""Ring release-bound PostgreSQL schema runner (zero external dependencies).

Runs identically on Forgejo act_runner (/tools/bin/python3, no Node) and on
developer laptops.

Contract:
  - Empty database: apply ring/web/data/schema.sql, then execute any non-snapshot
    pack/clone upgrades and record baseline-verified + executed rows in
    public.schema_migration_ledger.
  - Populated database: never replay schema.sql, *.down.sql, or replayForbidden
    historical files. Apply only expand-only upgrades from core, the selected
    pack (ring-presets/<pack>/MIGRATIONS.json), and the clone
    (ringdom-clones/<slug>/MIGRATIONS.json).
  - Read-only commands (status, plan, verify, state-sql, decide, verify-state)
    never execute DDL.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent

UNRESOLVED_TARGETS = [
    {
        "slug": "ring-petfriend-app",
        "lifecycle": "unresolved",
        "name": "ring_petfriend_app",
        "configuredHost": "ring-postgres-gis.ring-platform-org.svc.cluster.local",
        "dataHost": "postgres.ring-platform-org.svc.cluster.local",
        "blocker": (
            "App secret points at ring-postgres-gis, which has 0 replicas. "
            "A same-named database exists on the main ring-platform-org Postgres. "
            "Do not write until the app host is reconciled."
        ),
    }
]


def checksum(text: str) -> str:
    normalized = text.replace("\r\n", "\n")
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def strip_sql_comments(sql: str) -> str:
    out: list[str] = []
    i = 0
    n = len(sql)
    in_single = False
    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""
        if in_single:
            out.append(ch)
            if ch == "'" and nxt == "'":
                out.append(nxt)
                i += 2
                continue
            if ch == "'":
                in_single = False
            i += 1
            continue
        if ch == "'":
            in_single = True
            out.append(ch)
            i += 1
            continue
        if ch == "-" and nxt == "-":
            while i < n and sql[i] != "\n":
                i += 1
            continue
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (sql[i] == "*" and sql[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def assert_upgrade_file_safe(file_name: str, text: str) -> None:
    base = Path(file_name).name
    if base.endswith(".down.sql"):
        raise ValueError(f"Rollback file is not an upgrade: {base}")
    cleaned = strip_sql_comments(text)
    if re.search(r"\bDROP\s+(TABLE|SCHEMA|DATABASE|COLUMN|INDEX|TYPE|FUNCTION)\b", cleaned, re.I):
        raise ValueError(f"Expand-only upgrade contains destructive DROP: {base}")
    if re.search(r"\bTRUNCATE\b", cleaned, re.I) or re.search(r"\bDELETE\s+FROM\b", cleaned, re.I):
        raise ValueError(f"Expand-only upgrade mutates existing rows: {base}")


def resolve_postgres_namespace(host: str) -> str:
    match = re.match(r"^postgres\.([a-z0-9-]+)\.svc(?:\.cluster\.local)?$", str(host or ""))
    if not match:
        raise ValueError(f"Cannot derive Postgres namespace from host {host or '(empty)'}")
    return match.group(1)


def sql_quote(val: str) -> str:
    return "'" + str(val).replace("'", "''") + "'"


def normalize_column_ref(col_ref: str) -> tuple[str, str, str]:
    parts = col_ref.split(".")
    if len(parts) == 2:
        return ("public", parts[0], parts[1])
    if len(parts) == 3:
        return (parts[0], parts[1], parts[2])
    raise ValueError(f"Invalid column reference {col_ref} (expected [schema.]table.column)")


def load_scope(manifest_path: Path) -> dict[str, Any]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    forbidden = set(manifest.get("replayForbidden") or [])
    upgrades: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    base_dir = manifest_path.parent
    scope_name = manifest["scope"]
    for entry in manifest.get("upgrades") or []:
        rel_file = entry["file"]
        if Path(rel_file).name in forbidden:
            raise ValueError(f"{scope_name} lists forbidden file {rel_file}")
        file_path = (base_dir / rel_file).resolve()
        if not file_path.is_file():
            raise ValueError(f"Missing migration file {file_path}")
        text = file_path.read_text(encoding="utf-8")
        expand_only = entry.get("expandOnly", True) is not False
        if expand_only:
            assert_upgrade_file_safe(str(file_path), text)
        full_id = f"{scope_name}:{entry['id']}"
        if full_id in seen_ids:
            raise ValueError(f"Duplicate migration id {full_id}")
        seen_ids.add(full_id)
        upgrades.append(
            {
                **entry,
                "expandOnly": expand_only,
                "includedInSnapshot": bool(entry.get("includedInSnapshot", False)),
                "scope": scope_name,
                "fullId": full_id,
                "file": str(file_path),
                "text": text,
                "checksum": checksum(text),
                "requires": list(entry.get("requires") or []),
                "requiredColumns": list(entry.get("requiredColumns") or []),
                "legacyVersions": list(entry.get("legacyVersions") if "legacyVersions" in entry else [entry["id"]]),
                "objectsPresent": False,
                "columnsPresent": True,
                "grantsPresent": True,
            }
        )
    return {**manifest, "file": str(manifest_path), "upgrades": upgrades}


def kingdom_paths(kingdom: Path) -> dict[str, Any]:
    return {
        "coreManifest": kingdom / "ring/web/data/migrations/MANIFEST.json",
        "schema": kingdom / "ring/web/data/schema.sql",
        "registry": kingdom / "ringdom-clones/ring-platform-org/scripts/ci/clone-ci-registry.json",
        "packManifest": lambda pack: kingdom / "ring-presets" / pack / "MIGRATIONS.json",
        "cloneManifests": lambda slug: [
            kingdom / "ringdom-clones" / slug / "MIGRATIONS.json",
            kingdom / "ringdom-clones" / slug / "data/migrations/MANIFEST.json",
        ],
    }


def assemble_contract(
    kingdom: Path,
    slug: str | None = None,
    pack: str | None = None,
    core_manifest: str | None = None,
    pack_manifest: str | None = None,
    clone_manifest: str | None = None,
) -> dict[str, Any]:
    paths = kingdom_paths(kingdom)
    if core_manifest or pack_manifest or clone_manifest:
        scopes = [load_scope(Path(core_manifest) if core_manifest else paths["coreManifest"])]
        if pack_manifest:
            scopes.append(load_scope(Path(pack_manifest)))
        if clone_manifest:
            scopes.append(load_scope(Path(clone_manifest)))
        resolved_pack = pack or None
    else:
        scopes = [load_scope(paths["coreManifest"])]
        resolved_pack = pack or ""
        if not resolved_pack and slug:
            registry = json.loads(paths["registry"].read_text(encoding="utf-8"))
            clone = next((row for row in registry.get("clones", []) if row.get("slug") == slug), None)
            resolved_pack = (clone or {}).get("pack") or ""
            if resolved_pack in ("null", "none"):
                resolved_pack = ""
        if resolved_pack:
            pf = paths["packManifest"](resolved_pack)
            if pf.is_file():
                scopes.append(load_scope(pf))
        if slug:
            for cf in paths["cloneManifests"](slug):
                if cf.is_file():
                    scopes.append(load_scope(cf))
                    break
        resolved_pack = resolved_pack or None

    seen: set[str] = set()
    upgrades: list[dict[str, Any]] = []
    for scope in scopes:
        for upgrade in scope["upgrades"]:
            if upgrade["fullId"] in seen:
                raise ValueError(f"Duplicate migration id {upgrade['fullId']}")
            seen.add(upgrade["fullId"])
            upgrades.append(upgrade)
    return {
        "scopes": scopes,
        "upgrades": upgrades,
        "pack": resolved_pack,
        "schema": str(paths["schema"]),
    }


def registry_target(registry: dict[str, Any], slug: str) -> dict[str, Any]:
    clone = next((row for row in registry.get("clones", []) if row.get("slug") == slug), None)
    if not clone:
        raise ValueError(f"{slug} is not in the clone registry")
    db_cfg = clone.get("database") or {}
    b_def = clone.get("build_defaults") or {}
    b_pub = clone.get("build_public") or {}
    host = db_cfg.get("host") or b_def.get("DB_HOST") or ""
    name = db_cfg.get("name") or b_def.get("DB_NAME") or ""
    app_user = db_cfg.get("appUser") or b_pub.get("DB_USER") or b_def.get("DB_USER") or ""
    if not host or not name:
        raise ValueError(f"{slug} has no database host or name")
    pack = clone.get("pack")
    return {
        "slug": slug,
        "lifecycle": db_cfg.get("lifecycle") or ("active" if clone.get("enabled_deploy", True) else "inactive"),
        "host": host,
        "name": name,
        "appUser": app_user,
        "postgresNamespace": db_cfg.get("postgresNamespace") or resolve_postgres_namespace(host),
        "postgresDeploy": db_cfg.get("postgresDeploy") or "postgres",
        "pack": pack if pack and pack != "null" else None,
        "clusterMode": (clone.get("prod") or {}).get("mode") or "",
    }


def state_sql(upgrades: list[dict[str, Any]], app_user: str = "") -> str:
    relations = sorted({rel for u in upgrades for rel in (u.get("requires") or [])})
    columns = sorted({col for u in upgrades for col in (u.get("requiredColumns") or [])})
    rel_arr = ", ".join(sql_quote(r) for r in relations) if relations else "''"

    col_checks: list[str] = []
    for col in columns:
        sch, tbl, cname = normalize_column_ref(col)
        col_checks.append(
            f"SELECT 'col|' || {sql_quote(col)} WHERE EXISTS ("
            f"SELECT 1 FROM information_schema.columns "
            f"WHERE table_schema = {sql_quote(sch)} AND table_name = {sql_quote(tbl)} AND column_name = {sql_quote(cname)});"
        )

    parts = [
        "SELECT 'SELECT ''ledger|'' || scope || '':'' || migration_id || ''|'' || checksum FROM public.schema_migration_ledger;'",
        "WHERE to_regclass('public.schema_migration_ledger') IS NOT NULL \\gexec",
        "SELECT 'SELECT ''version|'' || version FROM public.schema_versions;'",
        "WHERE to_regclass('public.schema_versions') IS NOT NULL \\gexec",
        f"""SELECT 'rel|' || rel
FROM unnest(ARRAY[{rel_arr}]::text[]) AS rel
WHERE rel <> ''
  AND to_regclass(rel) IS NOT NULL
  AND (
    (SELECT relkind FROM pg_class WHERE oid = to_regclass(rel)) NOT IN ('i', 'I')
    OR EXISTS (SELECT 1 FROM pg_index WHERE indexrelid = to_regclass(rel) AND indisvalid)
  );""",
    ]
    parts.extend(col_checks)
    if app_user:
        parts.append(
            f"SELECT 'role_exists|1' WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = {sql_quote(app_user)});"
        )
        parts.append(
            f"""SELECT 'grant|' || rel
FROM unnest(ARRAY[{rel_arr}]::text[]) AS rel
WHERE rel <> ''
  AND to_regclass(rel) IS NOT NULL
  AND (
    (SELECT relkind FROM pg_class WHERE oid = to_regclass(rel)) NOT IN ('r', 'p')
    OR (
      EXISTS (SELECT 1 FROM pg_roles WHERE rolname = {sql_quote(app_user)})
      AND has_table_privilege({sql_quote(app_user)}, to_regclass(rel), 'SELECT')
      AND has_table_privilege({sql_quote(app_user)}, to_regclass(rel), 'INSERT')
      AND has_table_privilege({sql_quote(app_user)}, to_regclass(rel), 'UPDATE')
      AND has_table_privilege({sql_quote(app_user)}, to_regclass(rel), 'DELETE')
    )
  );"""
        )
    return "\n".join(parts) + "\n"


def parse_state(text: str, upgrades: list[dict[str, Any]], app_user: str = "") -> dict[str, dict[str, str]]:
    applied: dict[str, dict[str, str]] = {}
    present_rels: set[str] = set()
    present_cols: set[str] = set()
    granted_rels: set[str] = set()
    role_exists = False
    for raw in str(text or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("ledger|"):
            _, full_id, csum = line.split("|", 2)
            applied[full_id] = {"checksum": csum}
        elif line.startswith("version|"):
            applied[f"legacy:{line[len('version|'):]}"] = {"checksum": "legacy"}
        elif line.startswith("rel|"):
            present_rels.add(line[len("rel|"):])
        elif line.startswith("col|"):
            present_cols.add(line[len("col|"):])
        elif line.startswith("grant|"):
            granted_rels.add(line[len("grant|"):])
        elif line == "role_exists|1":
            role_exists = True

    for upgrade in upgrades:
        reqs = upgrade.get("requires") or []
        cols = upgrade.get("requiredColumns") or []
        upgrade["objectsPresent"] = all(r in present_rels for r in reqs)
        upgrade["columnsPresent"] = all(c in present_cols for c in cols)
        if app_user:
            upgrade["grantsPresent"] = role_exists and all(r in granted_rels for r in reqs)
        else:
            upgrade["grantsPresent"] = True
    return applied


def plan_upgrades(upgrades: list[dict[str, Any]], applied: dict[str, dict[str, str]], app_user: str = "") -> dict[str, list[dict[str, Any]]]:
    pending: list[dict[str, Any]] = []
    adopt: list[dict[str, Any]] = []
    current: list[dict[str, Any]] = []
    grant_repairs: list[dict[str, Any]] = []

    for upgrade in upgrades:
        row = applied.get(upgrade["fullId"])
        intact = bool(upgrade.get("objectsPresent", False) and upgrade.get("columnsPresent", True))
        if row is not None:
            if row["checksum"] != upgrade["checksum"]:
                raise ValueError(f"Checksum changed for applied migration {upgrade['fullId']}")
            if not intact:
                if not upgrade["expandOnly"]:
                    raise ValueError(f"Migration {upgrade['fullId']} is missing required objects and is not expand-only")
                pending.append(upgrade)
                continue
            current.append(upgrade)
            if app_user and not upgrade.get("grantsPresent", True):
                grant_repairs.append(upgrade)
            continue

        legacy_hit = any(f"legacy:{vid}" in applied for vid in (upgrade.get("legacyVersions") or []))
        if legacy_hit and intact:
            adopt.append(upgrade)
            continue

        if not upgrade["expandOnly"]:
            raise ValueError(
                f"Migration {upgrade['fullId']} is not expand-only; it needs a separate maintenance window"
            )
        pending.append(upgrade)

    return {
        "pending": pending,
        "adopt": adopt,
        "current": current,
        "grantRepairs": grant_repairs,
    }


def ledger_sql(upgrade: dict[str, Any], release: str, result: str, app_user: str = "") -> str:
    checks: list[str] = []
    if app_user:
        checks.append(
            f"IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = {sql_quote(app_user)}) THEN "
            f"RAISE EXCEPTION 'missing app role %', {sql_quote(app_user)}; END IF;"
        )
        checks.append(
            f"EXECUTE format('GRANT SELECT ON TABLE public.schema_migration_ledger TO %I', {sql_quote(app_user)});"
        )
        checks.append(
            f"IF to_regclass('public.schema_versions') IS NOT NULL THEN "
            f"EXECUTE format('GRANT SELECT ON TABLE public.schema_versions TO %I', {sql_quote(app_user)}); END IF;"
        )

    for rel in upgrade.get("requires") or []:
        qrel = sql_quote(rel)
        checks.append(f"v_oid := to_regclass({qrel});")
        checks.append(f"IF v_oid IS NULL THEN RAISE EXCEPTION 'missing relation %', {qrel}; END IF;")
        checks.append("SELECT relkind INTO v_kind FROM pg_class WHERE oid = v_oid;")
        checks.append(
            f"IF v_kind IN ('i', 'I') AND NOT EXISTS ("
            f"SELECT 1 FROM pg_index WHERE indexrelid = v_oid AND indisvalid"
            f") THEN RAISE EXCEPTION 'invalid index %', {qrel}; END IF;"
        )
        if app_user:
            quser = sql_quote(app_user)
            checks.append(
                f"IF v_kind IN ('r', 'p') THEN "
                f"EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO %I', v_oid::regclass, {quser}); "
                f"IF NOT ("
                f"has_table_privilege({quser}, v_oid, 'SELECT') AND "
                f"has_table_privilege({quser}, v_oid, 'INSERT') AND "
                f"has_table_privilege({quser}, v_oid, 'UPDATE') AND "
                f"has_table_privilege({quser}, v_oid, 'DELETE')"
                f") THEN "
                f"RAISE EXCEPTION 'role % lacks privileges on %', {quser}, {qrel}; END IF; "
                f"ELSIF v_kind = 'S' THEN "
                f"EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO %I', v_oid::regclass, {quser}); "
                f"END IF;"
            )

    for col in upgrade.get("requiredColumns") or []:
        sch, tbl, cname = normalize_column_ref(col)
        checks.append(
            f"IF NOT EXISTS (SELECT 1 FROM information_schema.columns "
            f"WHERE table_schema = {sql_quote(sch)} AND table_name = {sql_quote(tbl)} AND column_name = {sql_quote(cname)}) "
            f"THEN RAISE EXCEPTION 'missing column %', {sql_quote(col)}; END IF;"
        )

    check_body = "\n  ".join(checks) if checks else "NULL;"
    exec_body = upgrade["text"] if result == "executed" else ""
    upsert_result = "'executed'" if result == "executed" else sql_quote(result)

    return f"""
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
SELECT pg_advisory_xact_lock(hashtext('ring-schema:' || current_database()));
CREATE TABLE IF NOT EXISTS public.schema_migration_ledger (
  scope text NOT NULL,
  migration_id text NOT NULL,
  checksum text NOT NULL,
  release_id text,
  result text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, migration_id)
);
{exec_body}
DO $ring_verify$
DECLARE
  v_oid oid;
  v_kind "char";
BEGIN
  {check_body}
END
$ring_verify$;
INSERT INTO public.schema_migration_ledger (scope, migration_id, checksum, release_id, result)
VALUES ({sql_quote(upgrade['scope'])}, {sql_quote(upgrade['id'])}, {sql_quote(upgrade['checksum'])}, {sql_quote(release)}, {upsert_result})
ON CONFLICT (scope, migration_id) DO UPDATE
  SET checksum = EXCLUDED.checksum,
      release_id = EXCLUDED.release_id,
      result = CASE WHEN schema_migration_ledger.result = 'executed' THEN 'executed' ELSE EXCLUDED.result END,
      applied_at = now()
  WHERE schema_migration_ledger.checksum = EXCLUDED.checksum;
DO $ring_csum$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.schema_migration_ledger
    WHERE scope = {sql_quote(upgrade['scope'])}
      AND migration_id = {sql_quote(upgrade['id'])}
      AND checksum = {sql_quote(upgrade['checksum'])}
  ) THEN
    RAISE EXCEPTION 'checksum mismatch in schema_migration_ledger for %:%', {sql_quote(upgrade['scope'])}, {sql_quote(upgrade['id'])};
  END IF;
END
$ring_csum$;
COMMIT;
"""


def sql_for_decision(decision: dict[str, list[dict[str, Any]]], release: str, app_user: str = "") -> str:
    chunks: list[str] = []
    for u in decision.get("adopt", []):
        chunks.append(ledger_sql(u, release, "baseline-verified", app_user))
    for u in decision.get("grantRepairs", []):
        chunks.append(ledger_sql(u, release, "grant-verified", app_user))
    for u in decision.get("pending", []):
        chunks.append(ledger_sql(u, release, "executed", app_user))
    return "\n".join(chunks)


def verify_contract_state(
    upgrades: list[dict[str, Any]],
    decision: dict[str, list[dict[str, Any]]],
    require_ledger: bool = False,
    app_user: str = "",
) -> None:
    missing_objs = [u["fullId"] for u in upgrades if not u.get("objectsPresent", False)]
    missing_cols = [u["fullId"] for u in upgrades if not u.get("columnsPresent", True)]
    missing_grants = [u["fullId"] for u in upgrades if app_user and not u.get("grantsPresent", True)]
    pending = [u["fullId"] for u in decision["pending"]]
    unrecorded = [u["fullId"] for u in decision["adopt"]] if require_ledger else []
    if missing_objs or missing_cols or missing_grants or pending or unrecorded:
        raise ValueError(
            "Schema contract failed: "
            f"missing={','.join(missing_objs) or '-'} "
            f"columns={','.join(missing_cols) or '-'} "
            f"grants={','.join(missing_grants) or '-'} "
            f"pending={','.join(pending) or '-'} "
            f"unrecorded={','.join(unrecorded) or '-'}"
        )


def run_psql(conn: str | None, sql: str | None = None, file_path: str | None = None, tuples_only: bool = False) -> str:
    cmd = ["psql"]
    if conn:
        cmd.append(conn)
    cmd.extend(["-v", "ON_ERROR_STOP=1"])
    if tuples_only:
        cmd.append("-At")
    cmd.extend(["-f", file_path if file_path else "-"])
    proc = subprocess.run(
        cmd,
        input=None if file_path else (sql or ""),
        text=True,
        capture_output=True,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "psql failed").strip()
        raise RuntimeError(err)
    return (proc.stdout or "").strip()


def read_live_state(conn: str | None, upgrades: list[dict[str, Any]], app_user: str = "") -> dict[str, dict[str, str]]:
    out = run_psql(conn, sql=state_sql(upgrades, app_user), tuples_only=True)
    return parse_state(out, upgrades, app_user)


def parse_cli_args(argv: list[str]) -> dict[str, Any]:
    out: dict[str, Any] = {"_": []}
    i = 0
    while i < len(argv):
        tok = argv[i]
        if not tok.startswith("--"):
            out["_"].append(tok)
            i += 1
            continue
        key = tok[2:]
        nxt = argv[i + 1] if i + 1 < len(argv) else None
        if nxt is None or nxt.startswith("--"):
            out[key] = True
            i += 1
        else:
            out[key] = nxt
            i += 2
    return out


def resolve_connection(args: dict[str, Any]) -> str | None:
    url = args.get("database-url") or os.environ.get("DATABASE_URL")
    if url and isinstance(url, str):
        return url
    if args.get("use-pg-env") or os.environ.get("PGDATABASE"):
        return None
    raise ValueError("Set DATABASE_URL, --database-url, or PGDATABASE/--use-pg-env")


def main(argv: list[str] | None = None) -> int:
    args = parse_cli_args(argv if argv is not None else sys.argv[1:])
    command = (args["_"][0] if args["_"] else "status")
    kingdom = Path(args.get("kingdom") or (HERE.parent.parent)).resolve()
    paths = kingdom_paths(kingdom)

    if command == "target":
        slug = args.get("slug")
        if not slug or not isinstance(slug, str):
            raise ValueError("--slug required for target")
        reg_file = Path(args["registry"]) if args.get("registry") else paths["registry"]
        registry = json.loads(reg_file.read_text(encoding="utf-8"))
        target = registry_target(registry, slug)
        print(
            "|".join(
                [
                    target["postgresNamespace"],
                    target["name"],
                    target["postgresDeploy"],
                    target["lifecycle"],
                    target["appUser"],
                ]
            )
        )
        return 0

    if command == "inventory":
        reg_file = Path(args["registry"]) if args.get("registry") else paths["registry"]
        registry = json.loads(reg_file.read_text(encoding="utf-8"))
        targets = []
        for clone in registry.get("clones", []):
            slug = clone.get("slug", "")
            try:
                targets.append(registry_target(registry, slug))
            except Exception as exc:
                targets.append({"slug": slug, "lifecycle": "blocker", "blocker": str(exc)})
        print(json.dumps({"active": targets, "unresolved": UNRESOLVED_TARGETS}, indent=2))
        return 0

    app_user = str(args.get("app-user") or "") if args.get("app-user") is not True else ""
    release = str(args.get("release") or "") if args.get("release") is not True else ""
    contract = assemble_contract(
        kingdom,
        slug=args.get("slug") if isinstance(args.get("slug"), str) else None,
        pack=args.get("pack") if isinstance(args.get("pack"), str) else None,
        core_manifest=args.get("core-manifest") if isinstance(args.get("core-manifest"), str) else None,
        pack_manifest=args.get("pack-manifest") if isinstance(args.get("pack-manifest"), str) else None,
        clone_manifest=args.get("clone-manifest") if isinstance(args.get("clone-manifest"), str) else None,
    )
    upgrades = contract["upgrades"]

    if command == "relations":
        rels = sorted({rel for u in upgrades for rel in (u.get("requires") or [])})
        print("\n".join(rels))
        return 0

    if command == "state-sql":
        sys.stdout.write(state_sql(upgrades, app_user))
        return 0

    if command == "decide":
        applied = parse_state(sys.stdin.read(), upgrades, app_user)
        decision = plan_upgrades(upgrades, applied, app_user)
        sys.stdout.write(sql_for_decision(decision, release, app_user))
        return 0

    if command == "verify-state":
        applied = parse_state(sys.stdin.read(), upgrades, app_user)
        decision = plan_upgrades(upgrades, applied, app_user)
        verify_contract_state(
            upgrades,
            decision,
            require_ledger=bool(args.get("require-ledger")),
            app_user=app_user,
        )
        print(json.dumps({"ok": True, "migrations": len(upgrades)}))
        return 0

    has_db = bool(args.get("database-url") or os.environ.get("DATABASE_URL") or args.get("use-pg-env") or os.environ.get("PGDATABASE"))
    if command == "plan" and not has_db:
        print(
            json.dumps(
                {
                    "pack": contract["pack"],
                    "pending": [
                        {
                            "id": u["fullId"],
                            "file": os.path.relpath(u["file"], kingdom),
                            "checksum": u["checksum"],
                        }
                        for u in upgrades
                    ],
                },
                indent=2,
            )
        )
        return 0

    conn = resolve_connection(args)

    if command == "bootstrap":
        table_count = int(
            run_psql(
                conn,
                sql="SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename <> 'spatial_ref_sys';",
                tuples_only=True,
            )
        )
        if table_count > 0:
            raise ValueError(f"Refusing bootstrap: database already has {table_count} tables. Use apply.")
        run_psql(conn, file_path=contract["schema"])
        applied = read_live_state(conn, upgrades, app_user)
        decision = plan_upgrades(upgrades, applied, app_user)
        # Snapshot-included items whose objects exist are baseline-verified; remaining pending items (e.g. pack/clone) execute!
        baseline_items = list(decision["adopt"])
        remaining_pending: list[dict[str, Any]] = []
        for u in decision["pending"]:
            if u.get("includedInSnapshot") and u.get("objectsPresent") and u.get("columnsPresent", True):
                baseline_items.append(u)
            else:
                remaining_pending.append(u)
        boot_decision = {
            "adopt": baseline_items,
            "grantRepairs": decision["grantRepairs"],
            "pending": remaining_pending,
            "current": decision["current"],
        }
        sql = sql_for_decision(boot_decision, release, app_user)
        if sql.strip():
            run_psql(conn, sql=sql)
        applied_after = read_live_state(conn, upgrades, app_user)
        decision_after = plan_upgrades(upgrades, applied_after, app_user)
        verify_contract_state(upgrades, decision_after, require_ledger=True, app_user=app_user)
        print(
            json.dumps(
                {
                    "bootstrapped": True,
                    "recorded": len(upgrades),
                    "executed": [u["fullId"] for u in remaining_pending],
                }
            )
        )
        return 0

    applied = read_live_state(conn, upgrades, app_user)
    decision = plan_upgrades(upgrades, applied, app_user)

    if command in ("plan", "status"):
        print(
            json.dumps(
                {
                    "pending": [u["fullId"] for u in decision["pending"]],
                    "adopt": [u["fullId"] for u in decision["adopt"]],
                    "grantRepairs": [u["fullId"] for u in decision["grantRepairs"]],
                    "current": [u["fullId"] for u in decision["current"]],
                },
                indent=2,
            )
        )
        return 0

    if command == "render":
        sys.stdout.write(sql_for_decision(decision, release, app_user))
        return 0

    if command == "apply":
        sql = sql_for_decision(decision, release, app_user)
        if sql.strip():
            run_psql(conn, sql=sql)
        applied_after = read_live_state(conn, upgrades, app_user)
        decision_after = plan_upgrades(upgrades, applied_after, app_user)
        verify_contract_state(upgrades, decision_after, require_ledger=True, app_user=app_user)
        print(
            json.dumps(
                {
                    "applied": [u["fullId"] for u in decision["pending"]],
                    "adopted": [u["fullId"] for u in decision["adopt"]],
                    "grantRepairs": [u["fullId"] for u in decision["grantRepairs"]],
                }
            )
        )
        return 0

    if command == "verify":
        verify_contract_state(
            upgrades,
            decision,
            require_ledger=bool(args.get("require-ledger")),
            app_user=app_user,
        )
        print(json.dumps({"ok": True, "migrations": len(upgrades)}))
        return 0

    raise ValueError(f"Unknown command {command}")


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as err:
        print(str(err), file=sys.stderr)
        raise SystemExit(1)
