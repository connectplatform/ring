'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { CrmProspectMessage, MessageStatus } from '../types'
import { checkLinklessGuardrails } from '../services/linkless-guardrails'
import type { OutreachBatchResult } from '../services/outreach-mailer'

interface ChannelOption {
  id: string
  name: string
  fromEmail: string
}

export function OutreachAdminClient() {
  const [items, setItems] = useState<CrmProspectMessage[]>([])
  const [channels, setChannels] = useState<ChannelOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [campaignFilter, setCampaignFilter] = useState('')
  const [channelFilter, setChannelFilter] = useState('')

  // Live editor state
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editRecipient, setEditRecipient] = useState('')
  const [editCompany, setEditCompany] = useState('')
  const [editCampaign, setEditCampaign] = useState('')
  const [editChannelId, setEditChannelId] = useState('')
  const [editFromName, setEditFromName] = useState('')
  const [editSubject, setEditSubject] = useState('')
  const [editBody, setEditBody] = useState('')
  const [editLinkless, setEditLinkless] = useState(true)
  const [saving, setSaving] = useState(false)

  // Batch send confirmation modal
  const [showSendModal, setShowSendModal] = useState(false)
  const [sendingBatch, setSendingBatch] = useState(false)
  const [batchResult, setBatchResult] = useState<OutreachBatchResult | null>(null)

  const loadQueue = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter)
      if (campaignFilter.trim()) params.set('campaignTag', campaignFilter.trim())
      if (channelFilter) params.set('channelId', channelFilter)
      const res = await fetch(`/api/admin/crm/outreach?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Failed to load outreach queue')
        return
      }
      setItems(data.items || [])
      setChannels(data.channels || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load outreach queue')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, campaignFilter, channelFilter])

  useEffect(() => {
    loadQueue()
  }, [loadQueue])

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId]
  )

  const loadIntoEditor = (m: CrmProspectMessage) => {
    setSelectedId(m.id)
    setEditRecipient(m.recipientEmail || '')
    setEditCompany(m.company || '')
    setEditCampaign(m.campaignTag || '')
    setEditChannelId(m.channelId || channels[0]?.id || '')
    setEditFromName(m.fromDisplayName || '')
    setEditSubject(m.subject || '')
    setEditBody(m.body || '')
    setEditLinkless(m.linklessHtml !== false)
  }

  const liveGuardrails = useMemo(
    () =>
      checkLinklessGuardrails({
        recipientEmail: editRecipient,
        subject: editSubject,
        body: editBody,
        linklessHtml: editLinkless,
      }),
    [editRecipient, editSubject, editBody, editLinkless]
  )

  const queuedItems = useMemo(
    () => items.filter((m) => m.status === 'queued'),
    [items]
  )

  const handleNewDraft = async () => {
    setError(null)
    const res = await fetch('/api/admin/crm/outreach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        campaignTag: campaignFilter.trim() || 'general',
        channelId: channels[0]?.id,
        subject: 'New 1:1 outreach draft',
        body: 'Hello,',
        linklessHtml: true,
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Failed to create draft')
      return
    }
    await loadQueue()
    loadIntoEditor(data.item)
    setNotice('Created new draft.')
  }

  const handleSave = async (nextStatus?: MessageStatus) => {
    if (!selectedId) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/crm/outreach/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientEmail: editRecipient,
          company: editCompany,
          campaignTag: editCampaign,
          channelId: editChannelId || undefined,
          fromDisplayName: editFromName || undefined,
          subject: editSubject,
          body: editBody,
          linklessHtml: editLinkless,
          ...(nextStatus ? { status: nextStatus } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Failed to save draft')
        return
      }
      setNotice(nextStatus ? `Saved and marked as ${nextStatus}.` : 'Draft saved.')
      await loadQueue()
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmBatchSend = async () => {
    if (queuedItems.length === 0) return
    setSendingBatch(true)
    setBatchResult(null)
    setError(null)
    try {
      const res = await fetch('/api/admin/crm/outreach/send-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmed: true,
          ids: queuedItems.map((q) => q.id),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Batch send failed')
        return
      }
      setBatchResult(data)
      setNotice(`Batch complete: ${data.sent} sent, ${data.failed} failed, ${data.skipped} skipped.`)
      await loadQueue()
    } finally {
      setSendingBatch(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Outreach Draft Queue (1:1 Human-Confirmed)</h1>
          <p className="text-sm text-muted-foreground">
            Edit drafts, verify linkless guardrails, mark queued, and send only with explicit confirmation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleNewDraft}
            className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted"
          >
            New Draft
          </button>
          <button
            type="button"
            disabled={queuedItems.length === 0}
            onClick={() => {
              setBatchResult(null)
              setShowSendModal(true)
            }}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            Send Now ({queuedItems.length} queued)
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

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="draft">draft</option>
          <option value="queued">queued</option>
          <option value="held">held</option>
          <option value="sent">sent</option>
          <option value="replied">replied</option>
          <option value="bounced">bounced</option>
          <option value="failed">failed</option>
        </select>
        <input
          className="rounded-md border bg-background px-3 py-1.5 text-sm"
          placeholder="Filter by campaign tag..."
          value={campaignFilter}
          onChange={(e) => setCampaignFilter(e.target.value)}
        />
        <select
          className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
        >
          <option value="">All Mailboxes</option>
          {channels.map((ch) => (
            <option key={ch.id} value={ch.id}>
              {ch.name} ({ch.fromEmail})
            </option>
          ))}
        </select>
      </div>

      {/* Two-Column Queue + Live Editor */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-2 rounded-lg border bg-card p-3 lg:col-span-2">
          <div className="text-xs font-semibold uppercase text-muted-foreground">
            Queue ({items.length})
          </div>
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading queue...</p>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No outreach messages.</p>
          ) : (
            <div className="max-h-[600px] space-y-2 overflow-y-auto">
              {items.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => loadIntoEditor(m)}
                  className={`w-full rounded-md border p-2.5 text-left transition-colors hover:bg-muted/50 ${selectedId === m.id ? 'border-primary bg-muted/60' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">
                      {m.company || m.recipientEmail || 'Unnamed draft'}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                      {m.status}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">{m.subject}</div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{m.recipientEmail || 'no recipient'}</span>
                    <span>{m.campaignTag || ''}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-lg border bg-card p-4 lg:col-span-3">
          {!selected ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              Select a draft from the queue or click &quot;New Draft&quot; to edit.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold">
                  Live Editor · <span className="text-muted-foreground">{selected.status}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving || selected.status === 'sent'}
                    onClick={() => handleSave()}
                    className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={saving || selected.status === 'sent' || liveGuardrails.errors.length > 0}
                    onClick={() => handleSave('queued')}
                    className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    Mark Queued
                  </button>
                  <button
                    type="button"
                    disabled={saving || selected.status === 'sent'}
                    onClick={() => handleSave('held')}
                    className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
                  >
                    Hold
                  </button>
                </div>
              </div>

              {/* Guardrail Banner */}
              <div
                className={`rounded-md border px-3 py-2 text-xs ${
                  liveGuardrails.errors.length > 0
                    ? 'border-destructive/50 bg-destructive/10 text-destructive'
                    : liveGuardrails.warnings.length > 0
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {liveGuardrails.ok ? (
                  <span>Linkless 1:1 guardrails passed.</span>
                ) : (
                  <ul className="list-disc pl-4 space-y-0.5">
                    {liveGuardrails.errors.map((e, i) => (
                      <li key={`err-${i}`}>
                        <strong>Error:</strong> {e.message}
                      </li>
                    ))}
                    {liveGuardrails.warnings.map((w, i) => (
                      <li key={`warn-${i}`}>
                        <strong>Warning:</strong> {w.message} {w.match ? `(${w.match})` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                <input
                  className="rounded-md border bg-background px-3 py-1.5 text-sm"
                  placeholder="Recipient email (1:1 only)"
                  value={editRecipient}
                  onChange={(e) => setEditRecipient(e.target.value)}
                />
                <input
                  className="rounded-md border bg-background px-3 py-1.5 text-sm"
                  placeholder="Company / Organization"
                  value={editCompany}
                  onChange={(e) => setEditCompany(e.target.value)}
                />
                <select
                  className="rounded-md border bg-background px-3 py-1.5 text-sm"
                  value={editChannelId}
                  onChange={(e) => setEditChannelId(e.target.value)}
                >
                  <option value="">Default mailbox</option>
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.fromEmail})
                    </option>
                  ))}
                </select>
                <input
                  className="rounded-md border bg-background px-3 py-1.5 text-sm"
                  placeholder="From display name (e.g. Ray Sorkin)"
                  value={editFromName}
                  onChange={(e) => setEditFromName(e.target.value)}
                />
                <input
                  className="rounded-md border bg-background px-3 py-1.5 text-sm"
                  placeholder="Campaign tag"
                  value={editCampaign}
                  onChange={(e) => setEditCampaign(e.target.value)}
                />
                <label className="flex items-center gap-2 px-1 text-xs">
                  <input
                    type="checkbox"
                    checked={editLinkless}
                    onChange={(e) => setEditLinkless(e.target.checked)}
                  />
                  Enforce linkless 1:1 guardrails
                </label>
              </div>

              <input
                className="w-full rounded-md border bg-background px-3 py-1.5 text-sm font-medium"
                placeholder="Subject (sent verbatim, no Re: prefix)"
                value={editSubject}
                onChange={(e) => setEditSubject(e.target.value)}
              />

              <textarea
                rows={12}
                className="w-full rounded-md border bg-background p-3 font-mono text-xs leading-relaxed"
                placeholder="Plain-text 1:1 message body..."
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
              />

              {selected.messageId && (
                <div className="text-xs text-muted-foreground">
                  Sent Message-ID: <code>{selected.messageId}</code>
                </div>
              )}
              {selected.error && (
                <div className="text-xs text-destructive">Last error: {selected.error}</div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Confirmed Batch Send Modal */}
      {showSendModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-lg border bg-card p-5 shadow-lg">
            <h2 className="text-base font-semibold">
              Confirm 1:1 Batch Send ({queuedItems.length} queued)
            </h2>
            <p className="text-xs text-muted-foreground">
              Only rows in status &quot;queued&quot; will be sent via SMTP with 3 to 4 second pacing. Review recipients before confirming.
            </p>
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded border p-2 text-xs">
              {queuedItems.map((q) => (
                <div key={q.id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{q.recipientEmail}</span>
                  <span className="truncate text-muted-foreground">{q.subject}</span>
                </div>
              ))}
            </div>

            {batchResult && (
              <div className="space-y-1 rounded border bg-muted/40 p-2 text-xs">
                <div className="font-semibold">
                  Result: {batchResult.sent} sent, {batchResult.failed} failed, {batchResult.skipped} skipped
                </div>
                {batchResult.results.map((r) => (
                  <div key={r.id} className="flex justify-between">
                    <span>{r.id}</span>
                    <span>{r.status}{r.error ? ` (${r.error})` : ''}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSendModal(false)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium"
              >
                Close
              </button>
              <button
                type="button"
                disabled={sendingBatch || queuedItems.length === 0}
                onClick={handleConfirmBatchSend}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {sendingBatch ? 'Sending...' : `Confirm & Send (${queuedItems.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
