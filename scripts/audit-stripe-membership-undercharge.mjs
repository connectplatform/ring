#!/usr/bin/env node
/**
 * READ-ONLY audit: list Stripe membership subscriptions that may have been
 * undercharged by the dollars-as-cents bug fixed in 59ecb430
 * (2026-10-17 13:15:53 +0300). Before that commit the Stripe provider sent
 * `unit_amount: input.amount` (major units) where Stripe expects minor units,
 * so a 10.00 USD membership became a 0.10 USD price (often below Stripe's
 * 0.50 USD minimum, so the first invoice may simply have failed while the
 * ledger row was still written as `active`).
 *
 * This script NEVER writes: it only runs a SELECT on subscription_ledger and
 * GET/list calls on Stripe. Nothing is cancelled, refunded or updated.
 *
 * Usage (per clone, with that clone's own credentials, run by a human):
 *   DATABASE_URL=postgres://...  STRIPE_SECRET_KEY=sk_live_... \
 *     node scripts/audit-stripe-membership-undercharge.mjs [--json]
 *
 * Optional:
 *   FIX_CUTOFF_ISO   default 2026-10-17T10:15:53Z (fix commit time). Rows after
 *                    the cutoff are still checked, because a clone may have run
 *                    a pre-fix image for days after the commit. The cutoff is
 *                    only used to label rows.
 *   ZERO_DECIMAL     comma list of zero-decimal currencies (default: Stripe's list)
 */
import pg from 'pg'
import Stripe from 'stripe'

const FIX_CUTOFF = new Date(process.env.FIX_CUTOFF_ISO || '2026-10-17T10:15:53Z')
const ZERO_DECIMAL = new Set(
  (process.env.ZERO_DECIMAL ||
    'bif,clp,djf,gnf,jpy,kmf,krw,mga,pyg,rwf,ugx,vnd,vuv,xaf,xof,xpf')
    .split(',')
    .map((c) => c.trim().toLowerCase()),
)
const asJson = process.argv.includes('--json')

function expectedMinor(amount, currency) {
  const n = Number(amount)
  if (!Number.isFinite(n)) return null
  return ZERO_DECIMAL.has(String(currency || '').toLowerCase()) ? Math.round(n) : Math.round(n * 100)
}

async function main() {
  if (!process.env.DATABASE_URL || !process.env.STRIPE_SECRET_KEY) {
    console.error('DATABASE_URL and STRIPE_SECRET_KEY are required (read-only use).')
    process.exit(2)
  }
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  // Read-only transaction: the server rejects any write in this session.
  await db.query('BEGIN TRANSACTION READ ONLY')
  const { rows } = await db.query(
    `SELECT id,
            created_at,
            data->>'user_id'                AS user_id,
            data->>'status'                 AS ledger_status,
            data->>'amount'                 AS amount,
            data->>'currency'               AS currency,
            data->>'stripe_subscription_id' AS stripe_subscription_id,
            data->>'total_paid'             AS total_paid
       FROM subscription_ledger
      WHERE data->>'provider' = 'stripe'
      ORDER BY created_at`,
  )
  await db.query('ROLLBACK')
  await db.end()

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
  const findings = []
  for (const row of rows) {
    const finding = {
      ledgerId: row.id,
      userId: row.user_id,
      createdAt: row.created_at,
      beforeFixCommit: new Date(row.created_at) < FIX_CUTOFF,
      ledgerStatus: row.ledger_status,
      ledgerAmount: row.amount,
      currency: row.currency,
      expectedUnitAmount: expectedMinor(row.amount, row.currency),
      stripeSubscriptionId: row.stripe_subscription_id,
      stripeStatus: null,
      stripeUnitAmount: null,
      paidInvoicesMinor: null,
      verdict: 'ok',
    }
    if (!row.stripe_subscription_id) {
      finding.verdict = 'no_stripe_reference'
      findings.push(finding)
      continue
    }
    try {
      const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id)
      const item = sub.items?.data?.[0]
      finding.stripeStatus = sub.status
      finding.stripeUnitAmount = item?.price?.unit_amount ?? null
      let paid = 0
      for await (const inv of stripe.invoices.list({ subscription: sub.id, status: 'paid', limit: 100 })) {
        paid += inv.amount_paid || 0
      }
      finding.paidInvoicesMinor = paid
      if (finding.expectedUnitAmount != null && finding.stripeUnitAmount != null) {
        if (finding.stripeUnitAmount * 50 < finding.expectedUnitAmount) finding.verdict = 'undercharged_x100'
        else if (finding.stripeUnitAmount < finding.expectedUnitAmount) finding.verdict = 'undercharged'
      }
      if (row.ledger_status === 'active' && !['active', 'trialing'].includes(sub.status)) {
        finding.verdict = finding.verdict === 'ok' ? 'ledger_active_but_stripe_' + sub.status : finding.verdict + '+stripe_' + sub.status
      }
    } catch (e) {
      finding.verdict = 'stripe_lookup_failed: ' + (e instanceof Error ? e.message : String(e))
    }
    findings.push(finding)
  }

  if (asJson) {
    console.log(JSON.stringify(findings, null, 2))
  } else {
    console.table(
      findings.map((f) => ({
        ledger: f.ledgerId,
        user: f.userId,
        created: new Date(f.createdAt).toISOString(),
        preFix: f.beforeFixCommit,
        ledger_st: f.ledgerStatus,
        stripe_st: f.stripeStatus,
        expected: f.expectedUnitAmount,
        stripe_unit: f.stripeUnitAmount,
        paid_minor: f.paidInvoicesMinor,
        verdict: f.verdict,
      })),
    )
    const flagged = findings.filter((f) => f.verdict !== 'ok')
    console.log(`\n${findings.length} stripe ledger rows, ${flagged.length} flagged. No changes were made.`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
