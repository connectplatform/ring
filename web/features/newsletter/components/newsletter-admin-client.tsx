'use client'

import React, { useCallback, useEffect, useState } from 'react'

type List = { id: string; slug: string; name: string; kind: string; channels: string[]; enabled: boolean; activeSubscribers: number; senderChannelId?: string | null }
type Sub = { id: string; email?: string | null; telegramId?: string | null; locale: string; status: string; listIds: string[]; source: string; consent?: { method: string }; createdAt: string }
type Camp = { id: string; type: string; listId: string; channel: string; status: string; senderChannelId: string; content: Record<string, { subject: string; html?: string }>; stats?: { sent: number; failed: number; skipped: number }; createdAt: string; approvedBy?: string | null; lastError?: string | null }
type Cfg = { senderChannelId: string; excludedChannelIds: string[]; weeklyDigest: { enabled: boolean; cronUtc: string; autoSend: boolean; maxArticles: number }; telegram: { enabled: boolean } }

const box = 'rounded-lg border bg-card p-4'
const input = 'rounded-md border bg-background px-2 py-1 text-sm'
const btn = 'rounded-md border px-3 py-1 text-sm hover:bg-muted disabled:opacity-50'
const primary = 'rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50'

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', headers: { 'content-type': 'application/json' }, ...init })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as { error?: string }).error || 'HTTP ' + res.status)
  return body as T
}

export function NewsletterAdminClient() {
  const [tab, setTab] = useState<'lists' | 'subscribers' | 'campaigns'>('lists')
  const [msg, setMsg] = useState<string | null>(null)
  const [lists, setLists] = useState<List[]>([])
  const [cfg, setCfg] = useState<Cfg | null>(null)

  const loadLists = useCallback(async () => {
    const r = await api<{ lists: List[]; config: Cfg }>('/api/admin/newsletter/lists')
    setLists(r.lists)
    setCfg(r.config)
  }, [])
  useEffect(() => {
    loadLists().catch((e) => setMsg(String(e.message)))
  }, [loadLists])

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(['lists', 'subscribers', 'campaigns'] as const).map((t) => (
          <button key={t} className={tab === t ? primary : btn} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
      {tab === 'lists' && <ListsView lists={lists} cfg={cfg} />}
      {tab === 'subscribers' && <SubscribersView lists={lists} onMsg={setMsg} onChange={loadLists} />}
      {tab === 'campaigns' && <CampaignsView lists={lists} onMsg={setMsg} />}
    </div>
  )
}

function ListsView({ lists, cfg }: { lists: List[]; cfg: Cfg | null }) {
  return (
    <div className="space-y-3">
      {cfg && (
        <div className={box + ' text-sm'}>
          <div>Sender channel: <b>{cfg.senderChannelId}</b> · excluded from bulk: {cfg.excludedChannelIds.join(', ') || 'none'}</div>
          <div>
            Weekly /news digest: {cfg.weeklyDigest.enabled ? 'on' : 'off'} · cron {cfg.weeklyDigest.cronUtc} UTC ·{' '}
            {cfg.weeklyDigest.autoSend ? 'auto-send' : 'draft for approval'} · max {cfg.weeklyDigest.maxArticles} articles · Telegram{' '}
            {cfg.telegram.enabled ? 'on' : 'off'}
          </div>
        </div>
      )}
      <table className="w-full text-sm">
        <thead><tr className="text-left text-muted-foreground"><th>List</th><th>Kind</th><th>Channels</th><th>Active</th><th>Enabled</th></tr></thead>
        <tbody>
          {lists.map((l) => (
            <tr key={l.id} className="border-t"><td className="py-1">{l.name} <code>{l.slug}</code></td><td>{l.kind}</td><td>{l.channels.join(', ')}</td><td>{l.activeSubscribers}</td><td>{l.enabled ? 'yes' : 'no'}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SubscribersView({ lists, onMsg, onChange }: { lists: List[]; onMsg: (m: string) => void; onChange: () => void }) {
  const [rows, setRows] = useState<Sub[]>([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [list, setList] = useState('weekly-news')
  const [email, setEmail] = useState('')
  const [locale, setLocale] = useState('en')
  const [attest, setAttest] = useState(false)
  const [note, setNote] = useState('')
  const [csv, setCsv] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const p = new URLSearchParams({ limit: '200' })
    if (q) p.set('q', q)
    if (status) p.set('status', status)
    const r = await api<{ subscribers: Sub[] }>('/api/admin/newsletter/subscribers?' + p.toString())
    setRows(r.subscribers)
  }, [q, status])
  useEffect(() => {
    load().catch((e) => onMsg(String(e.message)))
  }, [load, onMsg])

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    try {
      onMsg(await fn())
      await load()
      onChange()
    } catch (e) {
      onMsg(e instanceof Error ? e.message : 'failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className={box + ' space-y-2'}>
        <div className="flex flex-wrap gap-2">
          <select className={input} value={list} onChange={(e) => setList(e.target.value)}>
            {lists.map((l) => <option key={l.id} value={l.slug}>{l.name}</option>)}
          </select>
          <input className={input} placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className={input} value={locale} onChange={(e) => setLocale(e.target.value)}>
            {['en', 'uk', 'ru', 'de', 'es'].map((l) => <option key={l}>{l}</option>)}
          </select>
          <input className={input} placeholder="consent source / note" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className={primary} disabled={busy || !email} onClick={() => run(async () => {
            await api('/api/admin/newsletter/subscribers', { method: 'POST', body: JSON.stringify({ email, list, locale, consentAttested: attest, consentNote: note }) })
            setEmail('')
            return 'Subscriber saved'
          })}>Add</button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} />
          I attest these people consented to receive this list (otherwise they are added as pending and get no mail)
        </label>
        <textarea className={input + ' h-28 w-full font-mono'} placeholder={'email,locale,name\nanna@example.org,uk,Anna'} value={csv} onChange={(e) => setCsv(e.target.value)} />
        <div className="flex gap-2">
          <button className={btn} disabled={busy || !csv.trim()} onClick={() => run(async () => {
            const r = await api<{ result: Record<string, number> }>('/api/admin/newsletter/subscribers/import', { method: 'POST', body: JSON.stringify({ csv, list, defaultLocale: locale, consentAttested: attest, consentNote: note }) })
            setCsv('')
            return 'Import: ' + Object.entries(r.result).map(([k, v]) => k + ' ' + v).join(', ')
          })}>Import CSV</button>
          <a className={btn} href={'/api/admin/newsletter/subscribers/export' + (status ? '?status=' + status : '')}>Export CSV</a>
        </div>
      </div>
      <div className="flex gap-2">
        <input className={input} placeholder="search" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">all</option>
          {['active', 'pending', 'unsubscribed', 'bounced'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-muted-foreground"><th>Email / Telegram</th><th>Locale</th><th>Status</th><th>Lists</th><th>Consent</th><th /></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="border-t">
              <td className="py-1">{s.email || 'tg:' + s.telegramId}</td><td>{s.locale}</td><td>{s.status}</td><td>{s.listIds.join(', ')}</td><td>{s.consent?.method}</td>
              <td>{s.status !== 'unsubscribed' && (
                <button className={btn} disabled={busy} onClick={() => run(async () => {
                  await api('/api/admin/newsletter/subscribers', { method: 'PATCH', body: JSON.stringify({ id: s.id, status: 'unsubscribed' }) })
                  return 'Unsubscribed'
                })}>Unsubscribe</button>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CampaignsView({ lists, onMsg }: { lists: List[]; onMsg: (m: string) => void }) {
  const [rows, setRows] = useState<Camp[]>([])
  const [list, setList] = useState('monthly')
  const [channel, setChannel] = useState('email')
  const [bodies, setBodies] = useState<Record<string, { subject: string; body: string }>>({ en: { subject: '', body: '' }, uk: { subject: '', body: '' } })
  const [preview, setPreview] = useState<Camp | null>(null)
  const [previewLocale, setPreviewLocale] = useState('en')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setRows((await api<{ campaigns: Camp[] }>('/api/admin/newsletter/campaigns')).campaigns)
  }, [])
  useEffect(() => {
    load().catch((e) => onMsg(String(e.message)))
  }, [load, onMsg])

  const act = async (id: string, action: 'approve' | 'cancel' | 'send') => {
    if (action === 'send' && !window.confirm('Send this campaign to every active subscriber of its list now?')) return
    setBusy(true)
    try {
      await api('/api/admin/newsletter/campaigns/' + encodeURIComponent(id), { method: 'POST', body: JSON.stringify({ action }) })
      onMsg('Campaign ' + action + ' done')
      await load()
    } catch (e) {
      onMsg(e instanceof Error ? e.message : 'failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className={box + ' space-y-2'}>
        <div className="flex gap-2">
          <select className={input} value={list} onChange={(e) => setList(e.target.value)}>
            {lists.map((l) => <option key={l.id} value={l.slug}>{l.name}</option>)}
          </select>
          <select className={input} value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="email">email</option><option value="telegram">telegram</option><option value="both">both</option>
          </select>
        </div>
        {Object.keys(bodies).map((loc) => (
          <div key={loc} className="space-y-1">
            <input className={input + ' w-full'} placeholder={loc + ' subject'} value={bodies[loc].subject}
              onChange={(e) => setBodies({ ...bodies, [loc]: { ...bodies[loc], subject: e.target.value } })} />
            <textarea className={input + ' h-24 w-full'} placeholder={loc + ' body (blank line = new paragraph)'} value={bodies[loc].body}
              onChange={(e) => setBodies({ ...bodies, [loc]: { ...bodies[loc], body: e.target.value } })} />
          </div>
        ))}
        <button className={primary} disabled={busy} onClick={async () => {
          setBusy(true)
          try {
            await api('/api/admin/newsletter/campaigns', { method: 'POST', body: JSON.stringify({ type: 'monthly', list, channel, bodies }) })
            onMsg('Draft created')
            await load()
          } catch (e) {
            onMsg(e instanceof Error ? e.message : 'failed')
          } finally {
            setBusy(false)
          }
        }}>Create draft</button>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-muted-foreground"><th>Campaign</th><th>List</th><th>Status</th><th>Sent / failed / skipped</th><th /></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="border-t">
              <td className="py-1">{Object.values(c.content)[0]?.subject} <code className="text-xs">{c.id}</code>{c.lastError ? <div className="text-xs text-red-600">{c.lastError}</div> : null}</td>
              <td>{c.listId} · {c.channel} · {c.senderChannelId}</td>
              <td>{c.status}</td>
              <td>{c.stats ? c.stats.sent + ' / ' + c.stats.failed + ' / ' + c.stats.skipped : '-'}</td>
              <td className="space-x-1 whitespace-nowrap">
                <button className={btn} onClick={async () => {
                  const r = await api<{ campaign: Camp }>('/api/admin/newsletter/campaigns/' + encodeURIComponent(c.id))
                  setPreview(r.campaign)
                  setPreviewLocale(Object.keys(r.campaign.content)[0] || 'en')
                }}>Preview</button>
                {c.status === 'draft' && <button className={btn} disabled={busy} onClick={() => act(c.id, 'approve')}>Approve</button>}
                {(c.status === 'draft' || c.status === 'approved' || c.status === 'sending') && <button className={primary} disabled={busy} onClick={() => act(c.id, 'send')}>Send</button>}
                {c.status !== 'sent' && c.status !== 'cancelled' && <button className={btn} disabled={busy} onClick={() => act(c.id, 'cancel')}>Cancel</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {preview && (
        <div className={box + ' space-y-2'}>
          <div className="flex gap-2">
            {Object.keys(preview.content).map((l) => (
              <button key={l} className={l === previewLocale ? primary : btn} onClick={() => setPreviewLocale(l)}>{l}</button>
            ))}
            <button className={btn} onClick={() => setPreview(null)}>Close</button>
          </div>
          <div className="text-sm font-medium">{preview.content[previewLocale]?.subject}</div>
          <iframe title="preview" sandbox="" className="h-[480px] w-full rounded border bg-white" srcDoc={preview.content[previewLocale]?.html || ''} />
        </div>
      )}
    </div>
  )
}
