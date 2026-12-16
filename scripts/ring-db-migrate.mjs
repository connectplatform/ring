#!/usr/bin/env node
/**
 * Node facade + library exports for Ring release-bound schema runner.
 *
 * Canonical CLI runtime is ring/scripts/ring-db-migrate.py (zero-dep Python 3,
 * because Forgejo act_runner on k3s-3 ships python3 and no Node). When invoked
 * as a CLI, this file delegates directly to ring-db-migrate.py so Node and
 * CI callers execute identical logic.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PY_RUNNER = path.join(HERE, 'ring-db-migrate.py')

export function checksum(text) {
  const normalized = String(text).replace(/\r\n/g, '\n')
  return createHash('sha256').update(normalized).digest('hex')
}

export function stripSqlComments(sql) {
  let out = ''
  let i = 0
  let inSingle = false
  while (i < sql.length) {
    const ch = sql[i]
    const nxt = i + 1 < sql.length ? sql[i + 1] : ''
    if (inSingle) {
      out += ch
      if (ch === "'" && nxt === "'") {
        out += nxt
        i += 2
        continue
      }
      if (ch === "'") inSingle = false
      i += 1
      continue
    }
    if (ch === "'") {
      inSingle = true
      out += ch
      i += 1
      continue
    }
    if (ch === '-' && nxt === '-') {
      while (i < sql.length && sql[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && nxt === '*') {
      i += 2
      while (i + 1 < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1
      i += 2
      continue
    }
    out += ch
    i += 1
  }
  return out
}

export function resolvePostgresNamespace(host) {
  const match = String(host || '').match(/^postgres\.([a-z0-9-]+)\.svc(?:\.cluster\.local)?$/)
  if (!match) {
    throw new Error(`Cannot derive Postgres namespace from host ${host || '(empty)'}`)
  }
  return match[1]
}

export function assertUpgradeFileSafe(fileName, text) {
  const base = path.basename(fileName)
  if (base.endsWith('.down.sql')) {
    throw new Error(`Rollback file is not an upgrade: ${base}`)
  }
  const cleaned = stripSqlComments(String(text || ''))
  if (/\bDROP\s+(TABLE|SCHEMA|DATABASE|COLUMN|INDEX|TYPE|FUNCTION)\b/i.test(cleaned)) {
    throw new Error(`Expand-only upgrade contains destructive DROP: ${base}`)
  }
  if (/\bTRUNCATE\b/i.test(cleaned) || /\bDELETE\s+FROM\b/i.test(cleaned)) {
    throw new Error(`Expand-only upgrade mutates existing rows: ${base}`)
  }
}

export function planUpgrades(upgrades, applied, appUser = '') {
  const pending = []
  const adopt = []
  const current = []
  const grantRepairs = []
  for (const upgrade of upgrades) {
    const row = applied.get(upgrade.fullId)
    const intact = Boolean(upgrade.objectsPresent && upgrade.columnsPresent !== false)
    if (row) {
      if (row.checksum !== upgrade.checksum) {
        throw new Error(`Checksum changed for applied migration ${upgrade.fullId}`)
      }
      if (!intact) {
        if (!upgrade.expandOnly) {
          throw new Error(`Migration ${upgrade.fullId} is missing required objects and is not expand-only`)
        }
        pending.push(upgrade)
        continue
      }
      current.push(upgrade)
      if (appUser && upgrade.grantsPresent === false) {
        grantRepairs.push(upgrade)
      }
      continue
    }
    const legacyHit = (upgrade.legacyVersions || []).some((id) => applied.has(`legacy:${id}`))
    if (legacyHit && intact) {
      adopt.push(upgrade)
      continue
    }
    if (!upgrade.expandOnly) {
      throw new Error(`Migration ${upgrade.fullId} is not expand-only; it needs a separate maintenance window`)
    }
    pending.push(upgrade)
  }
  return { pending, adopt, current, grantRepairs }
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function sqlQuote(val) {
  return `'${String(val).replace(/'/g, "''")}'`
}

function loadUpgrade(manifest, entry) {
  const file = path.resolve(path.dirname(manifest.file), entry.file)
  if (!existsSync(file)) throw new Error(`Missing migration file ${file}`)
  const text = readFileSync(file, 'utf8')
  if (entry.expandOnly !== false) assertUpgradeFileSafe(file, text)
  return {
    ...entry,
    expandOnly: entry.expandOnly !== false,
    includedInSnapshot: Boolean(entry.includedInSnapshot),
    scope: manifest.scope,
    fullId: `${manifest.scope}:${entry.id}`,
    file,
    text,
    checksum: checksum(text),
    requires: entry.requires || [],
    requiredColumns: entry.requiredColumns || [],
    legacyVersions: entry.legacyVersions || [entry.id],
    objectsPresent: false,
    columnsPresent: true,
    grantsPresent: true,
  }
}

export function loadScope(manifestPath) {
  const manifest = readJson(manifestPath)
  manifest.file = manifestPath
  const forbidden = new Set(manifest.replayForbidden || [])
  const upgrades = (manifest.upgrades || []).map((entry) => {
    if (forbidden.has(path.basename(entry.file))) {
      throw new Error(`${manifest.scope} lists forbidden file ${entry.file}`)
    }
    return loadUpgrade(manifest, entry)
  })
  const ids = new Set()
  for (const upgrade of upgrades) {
    if (ids.has(upgrade.fullId)) throw new Error(`Duplicate migration id ${upgrade.fullId}`)
    ids.add(upgrade.fullId)
  }
  return { ...manifest, upgrades }
}

export function kingdomPaths(kingdom) {
  return {
    coreManifest: path.join(kingdom, 'ring/web/data/migrations/MANIFEST.json'),
    schema: path.join(kingdom, 'ring/web/data/schema.sql'),
    registry: path.join(kingdom, 'ringdom-clones/ring-platform-org/scripts/ci/clone-ci-registry.json'),
    packManifest: (pack) => path.join(kingdom, 'ring-presets', pack, 'MIGRATIONS.json'),
    cloneManifests: (slug) => [
      path.join(kingdom, 'ringdom-clones', slug, 'MIGRATIONS.json'),
      path.join(kingdom, 'ringdom-clones', slug, 'data/migrations/MANIFEST.json'),
    ],
  }
}

export function assembleContract(kingdom, { slug, pack, coreManifest, packManifest, cloneManifest } = {}) {
  const paths = kingdomPaths(kingdom)
  let scopes
  let resolvedPack = pack || ''
  if (coreManifest || packManifest || cloneManifest) {
    scopes = [loadScope(coreManifest || paths.coreManifest)]
    if (packManifest) scopes.push(loadScope(packManifest))
    if (cloneManifest) scopes.push(loadScope(cloneManifest))
  } else {
    scopes = [loadScope(paths.coreManifest)]
    if (!resolvedPack && slug) {
      const registry = readJson(paths.registry)
      const clone = (registry.clones || []).find((row) => row.slug === slug)
      resolvedPack = clone?.pack || ''
      if (resolvedPack === 'null' || resolvedPack === 'none') resolvedPack = ''
    }
    if (resolvedPack) {
      const packFile = paths.packManifest(resolvedPack)
      if (existsSync(packFile)) scopes.push(loadScope(packFile))
    }
    if (slug) {
      const cloneFile = paths.cloneManifests(slug).find((file) => existsSync(file))
      if (cloneFile) scopes.push(loadScope(cloneFile))
    }
  }
  const seen = new Set()
  const upgrades = []
  for (const scope of scopes) {
    for (const upgrade of scope.upgrades) {
      if (seen.has(upgrade.fullId)) throw new Error(`Duplicate migration id ${upgrade.fullId}`)
      seen.add(upgrade.fullId)
      upgrades.push(upgrade)
    }
  }
  return { scopes, upgrades, pack: resolvedPack || null, schema: paths.schema }
}

export function registryTarget(registry, slug) {
  const clone = (registry.clones || []).find((row) => row.slug === slug)
  if (!clone) throw new Error(`${slug} is not in the clone registry`)
  const host = clone.database?.host || clone.build_defaults?.DB_HOST || ''
  const name = clone.database?.name || clone.build_defaults?.DB_NAME || ''
  const appUser = clone.database?.appUser || clone.build_public?.DB_USER || clone.build_defaults?.DB_USER || ''
  if (!host || !name) throw new Error(`${slug} has no database host or name`)
  return {
    slug,
    lifecycle: clone.database?.lifecycle || (clone.enabled_deploy ? 'active' : 'inactive'),
    host,
    name,
    appUser,
    postgresNamespace: clone.database?.postgresNamespace || resolvePostgresNamespace(host),
    postgresDeploy: clone.database?.postgresDeploy || 'postgres',
    pack: clone.pack && clone.pack !== 'null' ? clone.pack : null,
    clusterMode: clone.prod?.mode || '',
  }
}

export const UNRESOLVED_TARGETS = [
  {
    slug: 'ring-petfriend-app',
    lifecycle: 'unresolved',
    name: 'ring_petfriend_app',
    configuredHost: 'ring-postgres-gis.ring-platform-org.svc.cluster.local',
    dataHost: 'postgres.ring-platform-org.svc.cluster.local',
    blocker: 'App secret points at ring-postgres-gis, which has 0 replicas. A same-named database exists on the main ring-platform-org Postgres. Do not write until the app host is reconciled.',
  },
]

function ledgerSql(upgrade, release, result, appUser = '') {
  const checks = []
  if (appUser) {
    const quser = sqlQuote(appUser)
    checks.push(`IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${quser}) THEN RAISE EXCEPTION 'missing app role %', ${quser}; END IF;`)
    checks.push(`EXECUTE format('GRANT SELECT ON TABLE public.schema_migration_ledger TO %I', ${quser});`)
    checks.push(`IF to_regclass('public.schema_versions') IS NOT NULL THEN EXECUTE format('GRANT SELECT ON TABLE public.schema_versions TO %I', ${quser}); END IF;`)
  }
  for (const rel of upgrade.requires || []) {
    const qrel = sqlQuote(rel)
    checks.push(`v_oid := to_regclass(${qrel});`)
    checks.push(`IF v_oid IS NULL THEN RAISE EXCEPTION 'missing relation %', ${qrel}; END IF;`)
    checks.push(`SELECT relkind INTO v_kind FROM pg_class WHERE oid = v_oid;`)
    checks.push(`IF v_kind IN ('i', 'I') AND NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid = v_oid AND indisvalid) THEN RAISE EXCEPTION 'invalid index %', ${qrel}; END IF;`)
    if (appUser) {
      const quser = sqlQuote(appUser)
      checks.push(`IF v_kind IN ('r', 'p') THEN EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO %I', v_oid::regclass, ${quser}); IF NOT (has_table_privilege(${quser}, v_oid, 'SELECT') AND has_table_privilege(${quser}, v_oid, 'INSERT') AND has_table_privilege(${quser}, v_oid, 'UPDATE') AND has_table_privilege(${quser}, v_oid, 'DELETE')) THEN RAISE EXCEPTION 'role % lacks privileges on %', ${quser}, ${qrel}; END IF; ELSIF v_kind = 'S' THEN EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO %I', v_oid::regclass, ${quser}); END IF;`)
    }
  }
  const upsertResult = result === 'executed' ? "'executed'" : sqlQuote(result)
  return `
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
${result === 'executed' ? upgrade.text : ''}
DO $ring_verify$
DECLARE
  v_oid oid;
  v_kind "char";
BEGIN
  ${checks.join('\n  ') || 'NULL;'}
END
$ring_verify$;
INSERT INTO public.schema_migration_ledger (scope, migration_id, checksum, release_id, result)
VALUES (${sqlQuote(upgrade.scope)}, ${sqlQuote(upgrade.id)}, ${sqlQuote(upgrade.checksum)}, ${sqlQuote(release || '')}, ${upsertResult})
ON CONFLICT (scope, migration_id) DO UPDATE
  SET checksum = EXCLUDED.checksum,
      release_id = EXCLUDED.release_id,
      result = CASE WHEN schema_migration_ledger.result = 'executed' THEN 'executed' ELSE EXCLUDED.result END,
      applied_at = now()
  WHERE schema_migration_ledger.checksum = EXCLUDED.checksum;
COMMIT;
`
}

export function parseState(text, upgrades, appUser = '') {
  const applied = new Map()
  const present = new Set()
  const presentCols = new Set()
  const granted = new Set()
  let roleExists = false
  for (const line of String(text || '').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('ledger|')) {
      const [, fullId, sum] = trimmed.split('|')
      applied.set(fullId, { checksum: sum })
    } else if (trimmed.startsWith('version|')) {
      applied.set(`legacy:${trimmed.slice('version|'.length)}`, { checksum: 'legacy' })
    } else if (trimmed.startsWith('rel|')) {
      present.add(trimmed.slice('rel|'.length))
    } else if (trimmed.startsWith('col|')) {
      presentCols.add(trimmed.slice('col|'.length))
    } else if (trimmed.startsWith('grant|')) {
      granted.add(trimmed.slice('grant|'.length))
    } else if (trimmed === 'role_exists|1') {
      roleExists = true
    }
  }
  for (const upgrade of upgrades) {
    upgrade.objectsPresent = (upgrade.requires || []).every((relation) => present.has(relation))
    upgrade.columnsPresent = (upgrade.requiredColumns || []).every((col) => presentCols.has(col))
    upgrade.grantsPresent = appUser
      ? roleExists && (upgrade.requires || []).every((relation) => granted.has(relation))
      : true
  }
  return applied
}

export function sqlForDecision(decision, release, appUser = '') {
  return [
    ...(decision.adopt || []).map((u) => ledgerSql(u, release, 'baseline-verified', appUser)),
    ...(decision.grantRepairs || []).map((u) => ledgerSql(u, release, 'grant-verified', appUser)),
    ...(decision.pending || []).map((u) => ledgerSql(u, release, 'executed', appUser)),
  ].join('\n')
}

export function stateSql(upgrades, appUser = '') {
  const relations = [...new Set(upgrades.flatMap((upgrade) => upgrade.requires || []))].sort()
  const array = relations.map((relation) => sqlQuote(relation)).join(', ') || "''"
  const lines = [
    "SELECT 'SELECT ''ledger|'' || scope || '':'' || migration_id || ''|'' || checksum FROM public.schema_migration_ledger;'",
    "WHERE to_regclass('public.schema_migration_ledger') IS NOT NULL \\gexec",
    "SELECT 'SELECT ''version|'' || version FROM public.schema_versions;'",
    "WHERE to_regclass('public.schema_versions') IS NOT NULL \\gexec",
    `SELECT 'rel|' || rel FROM unnest(ARRAY[${array}]::text[]) AS rel WHERE rel <> '' AND to_regclass(rel) IS NOT NULL AND ((SELECT relkind FROM pg_class WHERE oid = to_regclass(rel)) NOT IN ('i', 'I') OR EXISTS (SELECT 1 FROM pg_index WHERE indexrelid = to_regclass(rel) AND indisvalid));`,
  ]
  if (appUser) {
    lines.push(`SELECT 'role_exists|1' WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${sqlQuote(appUser)});`)
    lines.push(`SELECT 'grant|' || rel FROM unnest(ARRAY[${array}]::text[]) AS rel WHERE rel <> '' AND to_regclass(rel) IS NOT NULL AND ((SELECT relkind FROM pg_class WHERE oid = to_regclass(rel)) NOT IN ('r', 'p') OR (EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${sqlQuote(appUser)}) AND has_table_privilege(${sqlQuote(appUser)}, to_regclass(rel), 'SELECT') AND has_table_privilege(${sqlQuote(appUser)}, to_regclass(rel), 'INSERT') AND has_table_privilege(${sqlQuote(appUser)}, to_regclass(rel), 'UPDATE') AND has_table_privilege(${sqlQuote(appUser)}, to_regclass(rel), 'DELETE')));`)
  }
  return `${lines.join('\n')}\n`
}

export function listForwardSql(dir) {
  return readdirSync(dir).filter((name) => name.endsWith('.sql') && !name.endsWith('.down.sql'))
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const res = spawnSync('python3', [PY_RUNNER, ...process.argv.slice(2)], { stdio: 'inherit' })
  process.exit(res.status ?? 1)
}
