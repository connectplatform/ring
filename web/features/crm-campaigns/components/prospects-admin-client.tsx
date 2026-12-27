'use client'

import React, { useCallback, useEffect, useState } from 'react'
import type {
  CrmProspect,
  CrmProspectMessage,
  CrmProspectPool,
  CsvImportReport,
  MessageChannel,
  ProspectKind,
  ProspectStatus,
} from '../types'

interface EntitySuggestion {
  id: string
  name: string
  website?: string
  type?: string
  score: number
}

const STATUS_OPTIONS: ProspectStatus[] = [
  'new',
  'prepared',
  'contacted',
  'replied',
  'qualified',
  'converted',
  'skipped',
]

export function ProspectsAdminClient() {
  const [pools, setPools] = useState<CrmProspectPool[]>([])
  const [prospects, setProspects] = useState<CrmProspect[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Filters
  const [poolId, setPoolId] = useState('')
  const [kind, setKind] = useState<'' | ProspectKind>('')
  const [status, setStatus] = useState<'' | ProspectStatus>('')
  const [hasEmail, setHasEmail] = useState<'' | 'true' | 'false'>('')
  const [q, setQ] = useState('')

  // Selected prospect drawer
  const [selected, setSelected] = useState<CrmProspect | null>(null)
  const [selectedMessages, setSelectedMessages] = useState<CrmProspectMessage[]>([])
  const [entitySuggestions, setEntitySuggestions] = useState<EntitySuggestion[]>([])

  // Modals
  const [showNewPool, setShowNewPool] = useState(false)
  const [newPoolName, setNewPoolName] = useState('')
  const [newPoolSlug, setNewPoolSlug] = useState('')
  const [newPoolTag, setNewPoolTag] = useState('')

  const [showNewProspect, setShowNewProspect] = useState(false)
  const [npKind, setNpKind] = useState<ProspectKind>('entity')
  const [npOrg, setNpOrg] = useState('')
  const [npName, setNpName] = useState('')
  const [npEmail, setNpEmail] = useState('')
  const [npWebsite, setNpWebsite] = useState('')
  const [npFormUrl, setNpFormUrl] = useState('')
  const [npNotes, setNpNotes] = useState('')

  const [showImport, setShowImport] = useState(false)
  const [importPoolSlug, setImportPoolSlug] = useState('global-adoption-top100')
  const [importCsvText, setImportCsvText] = useState('')
  const [importReport, setImportReport] = useState<CsvImportReport | null>(null)
  const [importing, setImporting] = useState(false)

  // Inline message logger
  const [msgMode, setMsgMode] = useState<'draft' | 'logged'>('logged')
  const [msgChannel, setMsgChannel] = useState<MessageChannel>('website_form')
  const [msgSubject, setMsgSubject] = useState('')
  const [msgBody, setMsgBody] = useState('')

  const loadPools = useCallback(async () => {
    const res = await fetch('/api/admin/crm/pools')
    if (res.ok) {
      const data = await res.json()
      setPools(data.items || [])
    }
  }, [])

  const loadProspects = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (poolId) params.set('poolId', poolId)
      if (kind) params.set('kind', kind)
      if (status) params.set('status', status)
      if (hasEmail) params.set('hasEmail', hasEmail)
      if (q.trim()) params.set('q', q.trim())
      params.set('limit', '200')
      const res = await fetch(`/api/admin/crm/prospects?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Failed to load prospects')
        return
      }
      setProspects(data.items || [])
      setTotal(data.total || 0)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load prospects')
    } finally {
      setLoading(false)
    }
  }, [poolId, kind, status, hasEmail, q])

  useEffect(() => {
    loadPools()
  }, [loadPools])

  useEffect(() => {
    loadProspects()
  }, [loadProspects])

  const selectProspect = async (p: CrmProspect) => {
    setSelected(p)
    setEntitySuggestions([])
    setMsgChannel(p.email ? 'email' : 'website_form')
    setMsgSubject('')
    setMsgBody('')
    const res = await fetch(`/api/admin/crm/prospects/${encodeURIComponent(p.id)}`)
    if (res.ok) {
      const data = await res.json()
      setSelected(data.item)
      setSelectedMessages(data.messages || [])
    }
  }

  const handleSuggestEntities = async (p: CrmProspect) => {
    const params = new URLSearchParams()
    if (p.organization) params.set('q', p.organization)
    if (p.website || p.contactFormUrl) params.set('website', p.website || p.contactFormUrl || '')
    const res = await fetch(`/api/admin/crm/prospects/suggest-entities?${params.toString()}`)
    if (res.ok) {
      const data = await res.json()
      setEntitySuggestions(data.items || [])
    }
  }

  const handleLinkEntity = async (prospectId: string, linkedEntityId: string) => {
    const res = await fetch(`/api/admin/crm/prospects/${encodeURIComponent(prospectId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ linkedEntityId }),
    })
    if (res.ok) {
      const data = await res.json()
      setSelected(data.item)
      setNotice(`Linked to entity ${linkedEntityId}`)
      loadProspects()
    }
  }

  const handleStatusChange = async (prospectId: string, nextStatus: ProspectStatus) => {
    const res = await fetch(`/api/admin/crm/prospects/${encodeURIComponent(prospectId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    })
    if (res.ok) {
      const data = await res.json()
      if (selected?.id === prospectId) setSelected(data.item)
      loadProspects()
    }
  }

  const handleCreatePool = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/crm/pools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newPoolName,
        slug: newPoolSlug || undefined,
        campaignTag: newPoolTag || undefined,
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Failed to create pool')
      return
    }
    setShowNewPool(false)
    setNewPoolName('')
    setNewPoolSlug('')
    setNewPoolTag('')
    setNotice(`Created pool "${data.item.name}"`)
    await loadPools()
    setPoolId(data.item.id)
  }

  const handleCreateProspect = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch(`/api/admin/crm/prospect/${npKind}/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization: npOrg,
        name: npName || npOrg,
        email: npEmail || undefined,
        website: npWebsite || undefined,
        contactFormUrl: npFormUrl || undefined,
        notes: npNotes || undefined,
        poolIds: poolId ? [poolId] : [],
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Failed to add prospect')
      return
    }
    setShowNewProspect(false)
    setNpOrg('')
    setNpName('')
    setNpEmail('')
    setNpWebsite('')
    setNpFormUrl('')
    setNpNotes('')
    setNotice(`Added prospect "${data.item.organization}"`)
    loadProspects()
  }

  const runImport = async (dryRun: boolean) => {
    setImporting(true)
    setError(null)
    try {
      const targetPool = pools.find((p) => p.id === poolId)
      const res = await fetch(`/api/admin/crm/prospects/import?dryRun=${dryRun ? '1' : '0'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poolId: targetPool?.id || `cpool_${importPoolSlug.replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}`,
          poolSlug: targetPool?.slug || importPoolSlug,
          csvText: importCsvText,
          dryRun,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Import failed')
        return
      }
      setImportReport(data.report)
      if (!dryRun) {
        setNotice(`Imported ${data.report.toCreate} new, ${data.report.toUpdate} updated, ${data.report.messagesLogged} messages logged.`)
        await loadPools()
        await loadProspects()
      }
    } finally {
      setImporting(false)
    }
  }

  const handleLogMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    const res = await fetch(`/api/admin/crm/prospect/${selected.kind}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prospectId: selected.id,
        poolId: selected.poolIds[0],
        deliveryMode: msgMode,
        channel: msgChannel,
        subject: msgSubject || `Outreach to ${selected.organization}`,
        body: msgBody,
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Failed to save message')
      return
    }
    setMsgSubject('')
    setMsgBody('')
    setNotice(msgMode === 'draft' ? 'Created draft in Outreach Queue.' : 'Logged outreach message.')
    selectProspect(selected)
    loadProspects()
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportCsvText(reader.result)
        setImportReport(null)
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">CRM Prospects &amp; Campaign Pools</h1>
          <p className="text-sm text-muted-foreground">
            Unified person and organization prospects (email, website forms, manual). Total matching: {total}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowNewPool((v) => !v)}
            className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted"
          >
            New Pool
          </button>
          <button
            type="button"
            onClick={() => setShowNewProspect((v) => !v)}
            className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted"
          >
            Add Prospect
          </button>
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Import CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {showNewPool && (
        <form onSubmit={handleCreatePool} className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-4">
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Pool name (e.g. Global Adoption Top 100)"
            value={newPoolName}
            onChange={(e) => setNewPoolName(e.target.value)}
            required
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Slug (optional)"
            value={newPoolSlug}
            onChange={(e) => setNewPoolSlug(e.target.value)}
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Campaign tag (optional)"
            value={newPoolTag}
            onChange={(e) => setNewPoolTag(e.target.value)}
          />
          <button
            type="submit"
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Create Pool
          </button>
        </form>
      )}

      {showNewProspect && (
        <form onSubmit={handleCreateProspect} className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-3">
          <select
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            value={npKind}
            onChange={(e) => setNpKind(e.target.value as ProspectKind)}
          >
            <option value="entity">Organization / Entity</option>
            <option value="person">Person</option>
          </select>
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Organization"
            value={npOrg}
            onChange={(e) => setNpOrg(e.target.value)}
            required
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Contact name (optional)"
            value={npName}
            onChange={(e) => setNpName(e.target.value)}
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Email (optional for form/manual)"
            value={npEmail}
            onChange={(e) => setNpEmail(e.target.value)}
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Website URL"
            value={npWebsite}
            onChange={(e) => setNpWebsite(e.target.value)}
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm"
            placeholder="Contact form URL"
            value={npFormUrl}
            onChange={(e) => setNpFormUrl(e.target.value)}
          />
          <input
            className="rounded-md border bg-background px-3 py-1.5 text-sm md:col-span-2"
            placeholder="Notes"
            value={npNotes}
            onChange={(e) => setNpNotes(e.target.value)}
          />
          <button
            type="submit"
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Save Prospect
          </button>
        </form>
      )}

      {showImport && (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">CSV Importer (Idempotent, Dry-Run First)</h2>
            <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="text-xs" />
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <input
              className="rounded-md border bg-background px-3 py-1.5 text-sm"
              placeholder="Target pool slug (e.g. global-adoption-top100)"
              value={importPoolSlug}
              onChange={(e) => setImportPoolSlug(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={importing || !importCsvText.trim()}
                onClick={() => runImport(true)}
                className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
              >
                Dry Run Preview
              </button>
              <button
                type="button"
                disabled={importing || !importCsvText.trim()}
                onClick={() => runImport(false)}
                className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                Confirm Import
              </button>
            </div>
          </div>
          <textarea
            rows={5}
            className="w-full rounded-md border bg-background p-2 font-mono text-xs"
            placeholder="Paste outreach-tracker.csv or domain-seller/outreach-tracker.csv here..."
            value={importCsvText}
            onChange={(e) => {
              setImportCsvText(e.target.value)
              setImportReport(null)
            }}
          />
          {importReport && (
            <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
              <div className="font-semibold">
                {importReport.dryRun ? 'Dry-Run Report' : 'Import Complete'} (Pool: {importReport.poolId})
              </div>
              <div className="flex flex-wrap gap-4">
                <span>Rows: {importReport.totalRows}</span>
                <span>Create: {importReport.toCreate}</span>
                <span>Update: {importReport.toUpdate}</span>
                <span>Duplicates merged: {importReport.duplicatesMerged}</span>
                <span>Messages logged: {importReport.messagesLogged}</span>
                <span>No email: {importReport.missingEmailCount}</span>
              </div>
              {importReport.unmappedStatuses.length > 0 && (
                <div className="text-amber-600">
                  Unmapped statuses: {importReport.unmappedStatuses.join(', ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
          value={poolId}
          onChange={(e) => setPoolId(e.target.value)}
        >
          <option value="">All Pools ({pools.length})</option>
          {pools.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.slug})
            </option>
          ))}
        </select>
        <select
          className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
          value={kind}
          onChange={(e) => setKind(e.target.value as '' | ProspectKind)}
        >
          <option value="">All Types</option>
          <option value="entity">Organizations</option>
          <option value="person">People</option>
        </select>
        <select
          className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value as '' | ProspectStatus)}
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <select
          className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
          value={hasEmail}
          onChange={(e) => setHasEmail(e.target.value as '' | 'true' | 'false')}
        >
          <option value="">Email + Form</option>
          <option value="true">Has Email</option>
          <option value="false">No Email (Form/Manual)</option>
        </select>
        <input
          className="min-w-[220px] flex-1 rounded-md border bg-background px-3 py-1.5 text-sm"
          placeholder="Search org, name, email, domain..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {/* Main Split View */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-lg border bg-card lg:col-span-2">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Organization / Contact</th>
                <th className="px-3 py-2">Channel</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Msgs</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                    Loading prospects...
                  </td>
                </tr>
              ) : prospects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                    No prospects match the current filters.
                  </td>
                </tr>
              ) : (
                prospects.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => selectProspect(p)}
                    className={`cursor-pointer hover:bg-muted/40 ${selected?.id === p.id ? 'bg-muted/60' : ''}`}
                  >
                    <td className="px-3 py-2 text-xs text-muted-foreground">{p.rank ?? '-'}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{p.organization}</div>
                      <div className="text-xs text-muted-foreground">
                        {p.email || p.contactFormUrl || p.website || 'No contact endpoint'}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {p.email ? 'email' : p.contactFormUrl ? 'form' : 'manual'}
                      {p.bounced && (
                        <span className="ml-1 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] text-destructive">
                          bounced
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={p.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => handleStatusChange(p.id, e.target.value as ProspectStatus)}
                        className="rounded border bg-background px-1.5 py-0.5 text-xs"
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{p.totalMessages || 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Detail Drawer */}
        <div className="space-y-4 rounded-lg border bg-card p-4">
          {!selected ? (
            <p className="text-sm text-muted-foreground">
              Select a prospect to inspect details, link a same-clone Entity, or log a message / draft.
            </p>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold">{selected.organization}</h2>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">{selected.kind}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {selected.email || 'No email (form/manual)'} {selected.domain ? `· ${selected.domain}` : ''}
                </p>
                {selected.contactFormUrl && (
                  <a
                    href={selected.contactFormUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 block truncate text-xs text-primary underline"
                  >
                    {selected.contactFormUrl}
                  </a>
                )}
                {selected.notes && (
                  <p className="mt-2 rounded bg-muted/40 p-2 text-xs">{selected.notes}</p>
                )}
              </div>

              {/* Same-clone Entity Linker */}
              <div className="space-y-2 border-t pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">Same-Clone Entity Link</span>
                  <button
                    type="button"
                    onClick={() => handleSuggestEntities(selected)}
                    className="text-xs text-primary underline"
                  >
                    Auto-suggest
                  </button>
                </div>
                <div className="text-xs text-muted-foreground">
                  {selected.linkedEntityId ? `Linked: ${selected.linkedEntityId}` : 'Not linked'}
                </div>
                {entitySuggestions.length > 0 && (
                  <div className="space-y-1">
                    {entitySuggestions.map((ent) => (
                      <div key={ent.id} className="flex items-center justify-between rounded border px-2 py-1 text-xs">
                        <span className="truncate">{ent.name}</span>
                        <button
                          type="button"
                          onClick={() => handleLinkEntity(selected.id, ent.id)}
                          className="ml-2 text-primary underline"
                        >
                          Link
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Inline Message Logger / Draft Creator */}
              <form onSubmit={handleLogMessage} className="space-y-2 border-t pt-3">
                <div className="text-xs font-medium">Log Outreach or Create Draft</div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    className="rounded border bg-background px-2 py-1 text-xs"
                    value={msgMode}
                    onChange={(e) => setMsgMode(e.target.value as 'draft' | 'logged')}
                  >
                    <option value="logged">Log Completed</option>
                    <option value="draft">Push Draft to Queue</option>
                  </select>
                  <select
                    className="rounded border bg-background px-2 py-1 text-xs"
                    value={msgChannel}
                    onChange={(e) => setMsgChannel(e.target.value as MessageChannel)}
                  >
                    <option value="email">email</option>
                    <option value="website_form">website_form</option>
                    <option value="linkedin">linkedin</option>
                    <option value="x">x</option>
                    <option value="telegram">telegram</option>
                    <option value="manual">manual</option>
                  </select>
                </div>
                <input
                  className="w-full rounded border bg-background px-2 py-1 text-xs"
                  placeholder="Subject"
                  value={msgSubject}
                  onChange={(e) => setMsgSubject(e.target.value)}
                  required
                />
                <textarea
                  rows={3}
                  className="w-full rounded border bg-background p-2 text-xs"
                  placeholder="Message body or notes..."
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  className="w-full rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                >
                  {msgMode === 'draft' ? 'Create Outreach Draft' : 'Log Message'}
                </button>
              </form>

              {/* Message History */}
              <div className="space-y-2 border-t pt-3">
                <div className="text-xs font-medium">Messages ({selectedMessages.length})</div>
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {selectedMessages.map((m) => (
                    <div key={m.id} className="rounded border p-2 text-xs">
                      <div className="flex items-center justify-between font-medium">
                        <span>
                          {m.direction === 'inbound' ? 'IN' : 'OUT'} · {m.channel} · {m.status}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {(m.sentAt || m.replyAt || m.updatedAt).slice(0, 10)}
                        </span>
                      </div>
                      <div className="truncate text-muted-foreground">{m.subject}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
