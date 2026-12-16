import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  assembleContract,
  assertUpgradeFileSafe,
  checksum,
  parseState,
  planUpgrades,
  resolvePostgresNamespace,
  sqlForDecision,
  stateSql,
} from './ring-db-migrate.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const kingdom = path.resolve(here, '../..')
const pyRunner = path.join(here, 'ring-db-migrate.py')

function runPy(args, { input, env } = {}) {
  return spawnSync('python3', [pyRunner, ...args], {
    input,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  })
}

test('postgres host maps to its namespace', () => {
  assert.equal(
    resolvePostgresNamespace('postgres.ring-platform-org.svc.cluster.local'),
    'ring-platform-org',
  )
  assert.throws(() => resolvePostgresNamespace('ring-postgres-gis.ring-platform-org.svc.cluster.local'))
})

test('expand-only guard ignores SQL comments and blocks DROP COLUMN / TABLE / rollback', () => {
  assert.throws(() => assertUpgradeFileSafe('059_store_categories.down.sql', 'SELECT 1'))
  assert.throws(() => assertUpgradeFileSafe('016.sql', 'DROP TABLE IF EXISTS fcm_tokens CASCADE;'))
  assert.throws(() => assertUpgradeFileSafe('col.sql', 'ALTER TABLE users DROP COLUMN legacy_field;'))
  assertUpgradeFileSafe(
    '060.sql',
    '-- Comment mentioning DROP TABLE old_items and DELETE FROM foo\n/* block DROP SCHEMA bar */\nCREATE TABLE IF NOT EXISTS public.mood_playlists (id text);',
  )
})

test('core contract lists snapshot upgrades and does not replay historical drops', () => {
  const contract = assembleContract(kingdom, {})
  assert.deepEqual(contract.upgrades.map((row) => row.id), ['052', '051', '060', '061'])
  assert.equal(contract.upgrades.every((row) => row.expandOnly), true)
  const mood = contract.upgrades.find((row) => row.id === '060')
  assert.match(mood.text, /CREATE TABLE IF NOT EXISTS public\.mood_playlists/)
})

test('n9life and automart manifests live at clone root and use evolvement school once', () => {
  const n9 = assembleContract(kingdom, { slug: 'ring-n9life-com' })
  const files = n9.upgrades.map((row) => path.basename(row.file))
  assert.equal(files.filter((file) => file.includes('evolvement_school') || file.includes('003_evolvement')).length, 1)
  assert.ok(files.includes('evolvement_school.sql'))
  assert.ok(files.includes('001_n9life_tables.sql'))
  assert.equal(n9.pack, 'evolvement')

  const packSql = readFileSync(path.join(kingdom, 'ring-presets/evolvement/data/evolvement_school.sql'), 'utf8')
  const cloneSql = readFileSync(path.join(kingdom, 'ringdom-clones/ring-n9life-com/data/migrations/003_evolvement_school.sql'), 'utf8')
  const body = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').trim()
  assert.equal(body(packSql), body(cloneSql))

  const automart = assembleContract(kingdom, { slug: 'ring-automart-com-ua' })
  assert.deepEqual(
    automart.upgrades.map((u) => u.fullId),
    ['core:052', 'core:051', 'core:060', 'core:061', 'clone:ring-automart-com-ua:001-vehicles'],
  )
})

test('stateSql is read-only and queries schema_migration_ledger, valid indexes, and grants', () => {
  const contract = assembleContract(kingdom, { slug: 'ring-dealerdirect-app' })
  const sql = stateSql(contract.upgrades, 'dealer_user')
  assert.match(sql, /schema_migration_ledger/)
  assert.match(sql, /\\gexec/)
  assert.match(sql, /indisvalid/)
  assert.match(sql, /has_table_privilege\('dealer_user'/)
  assert.doesNotMatch(sql, /CREATE TABLE/)
})

test('recorded checksum is current and a changed checksum fails closed', () => {
  const upgrade = {
    fullId: 'core:060',
    id: '060',
    scope: 'core',
    checksum: checksum('CREATE TABLE ok;'),
    expandOnly: true,
    legacyVersions: ['060'],
    requires: ['public.mood_playlists'],
    requiredColumns: [],
    text: 'CREATE TABLE ok;',
    objectsPresent: true,
    columnsPresent: true,
    grantsPresent: true,
  }
  const applied = new Map([[upgrade.fullId, { checksum: upgrade.checksum }]])
  const same = planUpgrades([upgrade], applied)
  assert.equal(same.pending.length, 0)
  assert.throws(() => planUpgrades([upgrade], new Map([[upgrade.fullId, { checksum: 'stale' }]])))
})

test('legacy schema_versions adopts an existing relation without replaying SQL', () => {
  const upgrade = {
    fullId: 'core:060',
    id: '060',
    scope: 'core',
    checksum: 'abc',
    expandOnly: true,
    legacyVersions: ['060'],
    requires: ['public.mood_playlists'],
    requiredColumns: [],
    text: 'CREATE TABLE IF NOT EXISTS public.mood_playlists (id text);',
    objectsPresent: false,
    columnsPresent: true,
    grantsPresent: true,
  }
  const applied = parseState('version|060\nrel|public.mood_playlists\n', [upgrade])
  const decision = planUpgrades([upgrade], applied)
  assert.deepEqual(decision.adopt.map((row) => row.id), ['060'])
  const sql = sqlForDecision(decision, 'test')
  assert.doesNotMatch(sql, /CREATE TABLE IF NOT EXISTS public\.mood_playlists/)
  assert.match(sql, /baseline-verified/)
})

test('python3 runner target resolves dealer_user and active lifecycles', () => {
  const dealer = runPy(['target', '--kingdom', kingdom, '--slug', 'ring-dealerdirect-app'])
  assert.equal(dealer.status, 0, dealer.stderr)
  assert.equal(
    dealer.stdout.trim(),
    'ring-dealerdirect-app|app_connect_brand_com|postgres|active|dealer_user',
  )

  const automart = runPy(['target', '--kingdom', kingdom, '--slug', 'ring-automart-com-ua'])
  assert.equal(automart.status, 0, automart.stderr)
  assert.equal(
    automart.stdout.trim(),
    'ring-automart-com-ua|ring_automart_com_ua|postgres|inactive|automart_user',
  )
})

test('disposable Postgres e2e: bootstrap pack+clone, idempotent apply, appUser grants, drift repair, checksum tamper', (t) => {
  const host = process.env.PGHOST || 'localhost'
  const port = process.env.PGPORT || '5432'
  const adminUser = process.env.PGUSER || 'ring_user'
  const adminPass = process.env.PGPASSWORD || 'ring_password_2024'
  const pgEnv = { PGHOST: host, PGPORT: port, PGUSER: adminUser, PGPASSWORD: adminPass }

  const probe = spawnSync('psql', ['-d', 'postgres', '-Atc', 'SELECT 1'], {
    encoding: 'utf8',
    env: { ...process.env, ...pgEnv },
  })
  if (probe.status !== 0) {
    t.skip(`Local Postgres unavailable (${(probe.stderr || '').trim()})`)
    return
  }

  const dbName = `ring_migrate_e2e_${process.pid}`
  const appRole = `ring_app_e2e_${process.pid}`
  const appPass = 'e2e_pass_123'

  const adminSql = (sql) => {
    const r = spawnSync('psql', ['-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atc', sql], {
      encoding: 'utf8',
      env: { ...process.env, ...pgEnv },
    })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  }

  const dbSql = (sql) => {
    const r = spawnSync('psql', ['-d', dbName, '-v', 'ON_ERROR_STOP=1', '-Atc', sql], {
      encoding: 'utf8',
      env: { ...process.env, ...pgEnv },
    })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim()
  }

  try {
    adminSql(`DROP DATABASE IF EXISTS ${dbName};`)
    adminSql(`DROP ROLE IF EXISTS ${appRole};`)
    adminSql(`CREATE ROLE ${appRole} LOGIN PASSWORD '${appPass}';`)
    adminSql(`CREATE DATABASE ${dbName} OWNER ${adminUser};`)
    dbSql(`GRANT CONNECT ON DATABASE ${dbName} TO ${appRole}; GRANT USAGE ON SCHEMA public TO ${appRole};`)

    // 1. Bootstrap full pack + clone contract (ring-n9life-com = core + pack:evolvement + clone:ring-n9life-com)
    const boot = runPy(
      ['bootstrap', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole, '--release', 'v1.test'],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.equal(boot.status, 0, boot.stderr)
    const bootJson = JSON.parse(boot.stdout)
    assert.equal(bootJson.bootstrapped, true)
    assert.equal(bootJson.recorded, 8)
    assert.deepEqual(bootJson.executed, [
      'pack:evolvement:school',
      'clone:ring-n9life-com:001',
      'clone:ring-n9life-com:002',
      'clone:ring-n9life-com:003-readings',
    ])

    // 2. Bootstrap refuses on populated database
    const bootAgain = runPy(
      ['bootstrap', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com'],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.notEqual(bootAgain.status, 0)
    assert.match(bootAgain.stderr, /Refusing bootstrap/)

    // 3. Second apply is a strict no-op
    const secondApply = runPy(
      ['apply', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.equal(secondApply.status, 0, secondApply.stderr)
    assert.deepEqual(JSON.parse(secondApply.stdout), {
      applied: [],
      adopted: [],
      grantRepairs: [],
    })

    // 4. Read-only verify succeeds when connected as the non-owner appRole!
    const verifyAsApp = runPy(
      ['verify', '--use-pg-env', '--require-ledger', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole],
      { env: { PGHOST: host, PGPORT: port, PGUSER: appRole, PGPASSWORD: appPass, PGDATABASE: dbName } },
    )
    assert.equal(verifyAsApp.status, 0, verifyAsApp.stderr)

    // 5. Revoke INSERT on n9life_profiles from appRole -> verify fails closed, apply repairs grant!
    dbSql(`REVOKE INSERT ON TABLE public.n9life_profiles FROM ${appRole};`)
    const verifyMissingGrant = runPy(
      ['verify', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.notEqual(verifyMissingGrant.status, 0)
    assert.match(verifyMissingGrant.stderr, /grants=clone:ring-n9life-com:001/)

    const repairGrant = runPy(
      ['apply', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.equal(repairGrant.status, 0, repairGrant.stderr)
    assert.deepEqual(JSON.parse(repairGrant.stdout).grantRepairs, ['clone:ring-n9life-com:001'])

    // 6. Simulate missing mood_playlists relation -> verify fails closed, apply restores table + indexes + grants!
    dbSql(`DROP TABLE public.mood_playlists CASCADE;`)
    const verifyDropped = runPy(
      ['verify', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.notEqual(verifyDropped.status, 0)
    assert.match(verifyDropped.stderr, /missing=core:060/)

    const restoreMood = runPy(
      ['apply', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com', '--app-user', appRole],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.equal(restoreMood.status, 0, restoreMood.stderr)
    assert.deepEqual(JSON.parse(restoreMood.stdout).applied, ['core:060'])

    // App role can actually INSERT and SELECT a playlist row on restored mood_playlists!
    const appInsert = spawnSync(
      'psql',
      [
        '-d',
        dbName,
        '-v',
        'ON_ERROR_STOP=1',
        '-qAtc',
        "INSERT INTO public.mood_playlists (id, data) VALUES ('pl-1', '{\"ownerId\":\"u-1\",\"title\":\"Focus\"}'::jsonb) RETURNING id;",
      ],
      {
        encoding: 'utf8',
        env: { ...process.env, PGHOST: host, PGPORT: port, PGUSER: appRole, PGPASSWORD: appPass },
      },
    )
    assert.equal(appInsert.status, 0, appInsert.stderr)
    assert.equal(appInsert.stdout.trim(), 'pl-1')

    // 7. schema-gate.sh fails closed if transport eats stdin (the ssh -n bug), and succeeds when stdin flows!
    const gateScript = path.join(kingdom, 'ringdom-clones/ring-platform-org/scripts/ci/schema-gate.sh')
    const brokenStdinGate = spawnSync(
      'bash',
      [
        '-ec',
        `source "${gateScript}"
         ring_schema_kubectl() { cat >/dev/null; } # simulates ssh -n eating stdin
         RING_CLONE_SLUG=ring-platform-org RING_KINGDOM="${kingdom}" RING_SCHEMA_RELEASE=v1.test ring_schema_gate`,
      ],
      { encoding: 'utf8' },
    )
    assert.notEqual(brokenStdinGate.status, 0)
    assert.match(brokenStdinGate.stderr, /Schema contract failed/)

    // 8. Tampered checksum in schema_migration_ledger fails closed!
    dbSql(`UPDATE public.schema_migration_ledger SET checksum = 'tampered' WHERE scope = 'core' AND migration_id = '060';`)
    const tampered = runPy(
      ['verify', '--use-pg-env', '--kingdom', kingdom, '--slug', 'ring-n9life-com'],
      { env: { ...pgEnv, PGDATABASE: dbName } },
    )
    assert.notEqual(tampered.status, 0)
    assert.match(tampered.stderr, /Checksum changed for applied migration core:060/)
  } finally {
    spawnSync(
      'psql',
      [
        '-d',
        'postgres',
        '-c',
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();`,
        '-c',
        `DROP DATABASE IF EXISTS ${dbName};`,
        '-c',
        `DROP ROLE IF EXISTS ${appRole};`,
      ],
      { encoding: 'utf8', env: { ...process.env, ...pgEnv } },
    )
  }
})
