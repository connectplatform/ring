'use client'

import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { Bot, KeyRound, Mail, Plug, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'

export type CrmSettingsAccess = 'ok' | 'membership_required' | 'feature_disabled'

type AiSettings = {
  autoDraft: boolean
  autoSend: boolean
  persona: string
  tone: string
  instructions: string
}

type MemberChannel = {
  id: string
  ownerUserId: string
  name: string
  enabled: boolean
  imapHost: string
  imapPort: number
  imapUser: string
  mailbox: string
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpFrom: string | null
  hasImapPassword: boolean
  hasSmtpPassword: boolean
  ai: AiSettings
  status: { lastPollAt?: string | null; lastError?: string | null; billingPaused?: boolean }
}

type AgentKey = {
  id: string
  prefix: string
  label: string
  channelIds: string[]
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

type Billing = {
  balance?: string
  spend30d?: { credits: number; calls: number }
  markup: number
  pausedChannelIds?: string[]
  platform?: boolean
}

type FormState = {
  name: string
  imapHost: string
  imapPort: string
  imapUser: string
  imapPassword: string
  mailbox: string
  smtpHost: string
  smtpPort: string
  smtpUser: string
  smtpPassword: string
  smtpFrom: string
} & AiSettings

const EMPTY_FORM: FormState = {
  name: '',
  imapHost: '',
  imapPort: '993',
  imapUser: '',
  imapPassword: '',
  mailbox: 'INBOX',
  smtpHost: '',
  smtpPort: '587',
  smtpUser: '',
  smtpPassword: '',
  smtpFrom: '',
  autoDraft: true,
  autoSend: false,
  persona: '',
  tone: '',
  instructions: '',
}

function formFromChannel(ch: MemberChannel): FormState {
  return {
    name: ch.name,
    imapHost: ch.imapHost,
    imapPort: String(ch.imapPort),
    imapUser: ch.imapUser,
    imapPassword: '',
    mailbox: ch.mailbox,
    smtpHost: ch.smtpHost,
    smtpPort: String(ch.smtpPort),
    smtpUser: ch.smtpUser,
    smtpPassword: '',
    smtpFrom: ch.smtpFrom ?? '',
    ...ch.ai,
  }
}

function payloadFromForm(f: FormState) {
  return {
    name: f.name,
    imap: {
      host: f.imapHost,
      port: Number(f.imapPort) || 993,
      user: f.imapUser,
      password: f.imapPassword || undefined,
      mailbox: f.mailbox || 'INBOX',
    },
    smtp: {
      host: f.smtpHost || undefined,
      port: Number(f.smtpPort) || 587,
      user: f.smtpUser || undefined,
      password: f.smtpPassword || undefined,
      from: f.smtpFrom || null,
    },
    ai: {
      autoDraft: f.autoDraft,
      autoSend: f.autoSend,
      persona: f.persona,
      tone: f.tone,
      instructions: f.instructions,
    },
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const json = await res.json()
    return String(json?.error || res.status)
  } catch {
    return String(res.status)
  }
}

export function CrmSettingsClient({
  access,
  isPlatformAdmin,
}: {
  access: CrmSettingsAccess
  isPlatformAdmin: boolean
}) {
  const locale = (useLocale() as Locale) || 'en'
  const t = useTranslations('modules.admin.emailCrm.settings')

  const [channels, setChannels] = useState<MemberChannel[]>([])
  const [keys, setKeys] = useState<AgentKey[]>([])
  const [billing, setBilling] = useState<Billing | null>(null)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<Record<string, string>>({})
  const [newKeyLabel, setNewKeyLabel] = useState('')
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (access !== 'ok') return
    setError(null)
    try {
      const [chRes, keyRes, billRes] = await Promise.all([
        fetch('/api/admin/email/channels', { cache: 'no-store' }),
        fetch('/api/admin/email/mcp-keys', { cache: 'no-store' }),
        fetch('/api/admin/email/billing', { cache: 'no-store' }),
      ])
      if (chRes.ok) setChannels((await chRes.json()).memberChannels ?? [])
      if (keyRes.ok) setKeys((await keyRes.json()).keys ?? [])
      if (billRes.ok) setBilling(await billRes.json())
    } catch (err) {
      setError(t('error', { error: (err as Error).message }))
    }
  }, [access, t])

  useEffect(() => {
    void load()
  }, [load])

  if (access === 'feature_disabled') {
    return (
      <Alert>
        <AlertTitle>{t('title')}</AlertTitle>
        <AlertDescription>{t('featureDisabled')}</AlertDescription>
      </Alert>
    )
  }

  if (access === 'membership_required') {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardHeader>
          <CardTitle>{t('membershipRequiredTitle')}</CardTitle>
          <CardDescription>{t('membershipRequiredBody')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href={ROUTES.MEMBERSHIP(locale)}>{t('membershipCta')}</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const startEdit = (ch?: MemberChannel) => {
    setNotice(null)
    setError(null)
    setEditing(ch ? ch.id : 'new')
    setForm(ch ? formFromChannel(ch) : EMPTY_FORM)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const isNew = editing === 'new'
      const res = await fetch(isNew ? '/api/admin/email/channels' : `/api/admin/email/channels/${editing}`, {
        method: isNew ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadFromForm(form)),
      })
      if (!res.ok) throw new Error(await readError(res))
      setEditing(null)
      setNotice(t('saved'))
      await load()
    } catch (err) {
      setError(t('error', { error: (err as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async (id: string) => {
    if (!window.confirm(t('disconnectConfirm'))) return
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/email/channels/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(await readError(res))
      await load()
    } catch (err) {
      setError(t('error', { error: (err as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  const testConnection = async (id: string) => {
    setTestResult((prev) => ({ ...prev, [id]: t('testing') }))
    try {
      const res = await fetch(`/api/admin/email/channels/${id}/test`, { method: 'POST' })
      if (!res.ok) throw new Error(await readError(res))
      const json = await res.json()
      const failed = !json.imap?.ok ? json.imap?.error : !json.smtp?.ok ? json.smtp?.error : null
      setTestResult((prev) => ({ ...prev, [id]: failed ? t('testFailed', { error: failed }) : t('testOk') }))
    } catch (err) {
      setTestResult((prev) => ({ ...prev, [id]: t('testFailed', { error: (err as Error).message }) }))
    }
  }

  const resumeAi = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/email/billing', { method: 'POST' })
      if (!res.ok) throw new Error(await readError(res))
      await load()
    } catch (err) {
      setError(t('error', { error: (err as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  const createKey = async () => {
    setBusy(true)
    setCreatedToken(null)
    try {
      const res = await fetch('/api/admin/email/mcp-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: newKeyLabel || undefined }),
      })
      if (!res.ok) throw new Error(await readError(res))
      const json = await res.json()
      setCreatedToken(String(json.token))
      setNewKeyLabel('')
      await load()
    } catch (err) {
      setError(t('error', { error: (err as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  const revokeKey = async (id: string) => {
    setBusy(true)
    try {
      const res = await fetch(`/api/admin/email/mcp-keys/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(await readError(res))
      await load()
    } catch (err) {
      setError(t('error', { error: (err as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof FormState, label: string, opts: { type?: string; placeholder?: string } = {}) => (
    <div className="space-y-1">
      <Label htmlFor={`crm-${key}`}>{label}</Label>
      <Input
        id={`crm-${key}`}
        type={opts.type || 'text'}
        autoComplete={opts.type === 'password' ? 'new-password' : 'off'}
        placeholder={opts.placeholder}
        value={String(form[key] ?? '')}
        onChange={(e) => set(key, e.target.value as never)}
      />
    </div>
  )

  const isEditingExisting = editing !== null && editing !== 'new'
  const formatTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleString(locale) : t('never'))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Bot className="h-7 w-7 text-violet-600" />
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>

      {notice ? <p className="text-sm text-green-600">{notice}</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {/* Mailboxes */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            {t('mailboxesTitle')}
          </CardTitle>
          {!isPlatformAdmin && editing === null ? (
            <Button size="sm" onClick={() => startEdit()}>
              <Plug className="mr-1 h-4 w-4" />
              {t('addMailbox')}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {channels.length === 0 && editing === null ? (
            <p className="text-sm text-muted-foreground">{t('noMailboxes')}</p>
          ) : null}

          {channels
            .filter((ch) => ch.enabled)
            .map((ch) => (
              <div key={ch.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{ch.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {ch.imapUser} @ {ch.imapHost}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t('lastPoll', { time: formatTime(ch.status?.lastPollAt) })}
                    </p>
                    {ch.status?.lastError ? (
                      <p className="text-xs text-red-600">{t('statusError', { error: ch.status.lastError })}</p>
                    ) : null}
                    {ch.status?.billingPaused ? (
                      <p className="text-xs font-medium text-amber-600">{t('paused')}</p>
                    ) : null}
                    {testResult[ch.id] ? <p className="text-xs">{testResult[ch.id]}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => testConnection(ch.id)} disabled={busy}>
                      {t('test')}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => startEdit(ch)} disabled={busy}>
                      {t('edit')}
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => disconnect(ch.id)} disabled={busy}>
                      {t('disconnect')}
                    </Button>
                  </div>
                </div>
              </div>
            ))}

          {editing !== null ? (
            <div className="space-y-6 rounded-lg border p-4">
              <div className="grid gap-3 md:grid-cols-2">
                {field('name', t('name'))}
                {field('mailbox', t('mailbox'))}
                {field('imapHost', t('imapHost'), { placeholder: 'imap.example.com' })}
                {field('imapPort', t('imapPort'))}
                {field('imapUser', t('imapUser'))}
                {field('imapPassword', t('imapPassword'), {
                  type: 'password',
                  placeholder: isEditingExisting ? t('passwordKeep') : undefined,
                })}
              </div>
              <p className="text-xs text-muted-foreground">{t('smtpHint')}</p>
              <div className="grid gap-3 md:grid-cols-2">
                {field('smtpHost', t('smtpHost'), { placeholder: 'smtp.example.com' })}
                {field('smtpPort', t('smtpPort'))}
                {field('smtpUser', t('smtpUser'))}
                {field('smtpPassword', t('smtpPassword'), {
                  type: 'password',
                  placeholder: isEditingExisting ? t('passwordKeep') : undefined,
                })}
                {field('smtpFrom', t('smtpFrom'))}
              </div>

              {/* AI consultant */}
              <div className="space-y-3 border-t pt-4">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Bot className="h-4 w-4" />
                  {t('consultantTitle')}
                </h3>
                <div className="space-y-1">
                  <Label htmlFor="crm-persona">{t('persona')}</Label>
                  <Input
                    id="crm-persona"
                    value={form.persona}
                    placeholder={t('personaHint')}
                    onChange={(e) => set('persona', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="crm-tone">{t('tone')}</Label>
                  <Input
                    id="crm-tone"
                    value={form.tone}
                    placeholder={t('toneHint')}
                    onChange={(e) => set('tone', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="crm-instructions">{t('instructions')}</Label>
                  <Textarea
                    id="crm-instructions"
                    rows={4}
                    value={form.instructions}
                    placeholder={t('instructionsHint')}
                    onChange={(e) => set('instructions', e.target.value)}
                  />
                </div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Label htmlFor="crm-autodraft">{t('autoDraft')}</Label>
                    <p className="text-xs text-muted-foreground">{t('autoDraftHint')}</p>
                  </div>
                  <Switch
                    id="crm-autodraft"
                    checked={form.autoDraft}
                    onCheckedChange={(v) => set('autoDraft', Boolean(v))}
                  />
                </div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Label htmlFor="crm-autosend">{t('autoSend')}</Label>
                    <p className="text-xs text-muted-foreground">{t('autoSendHint')}</p>
                  </div>
                  <Switch
                    id="crm-autosend"
                    checked={form.autoSend}
                    onCheckedChange={(v) => set('autoSend', Boolean(v))}
                  />
                </div>
                {form.autoSend ? (
                  <Alert variant="destructive">
                    <AlertDescription>{t('autoSendWarning')}</AlertDescription>
                  </Alert>
                ) : null}
              </div>

              <div className="flex gap-2">
                <Button onClick={save} disabled={busy}>
                  {t('save')}
                </Button>
                <Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>
                  {t('cancel')}
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Billing */}
      {billing && !billing.platform ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5" />
              {t('billingTitle')}
            </CardTitle>
            <CardDescription>{t('billingBody', { markup: billing.markup })}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{t('balance', { amount: billing.balance ?? '0' })}</p>
            <p>
              {t('spend30d', {
                credits: (billing.spend30d?.credits ?? 0).toFixed(4),
                calls: billing.spend30d?.calls ?? 0,
              })}
            </p>
            <div className="flex gap-2 pt-2">
              <Button asChild size="sm" variant="outline">
                <Link href={ROUTES.WALLET(locale)}>{t('topUp')}</Link>
              </Button>
              {billing.pausedChannelIds && billing.pausedChannelIds.length > 0 ? (
                <Button size="sm" onClick={resumeAi} disabled={busy}>
                  {t('resume')}
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Agent keys */}
      {!isPlatformAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              {t('keysTitle')}
            </CardTitle>
            <CardDescription>{t('keysBody')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {createdToken ? (
              <Alert>
                <AlertTitle>{t('keyCreated')}</AlertTitle>
                <AlertDescription>
                  <code className="break-all text-xs">{createdToken}</code>
                </AlertDescription>
              </Alert>
            ) : null}
            {keys.filter((k) => !k.revokedAt).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('noKeys')}</p>
            ) : null}
            {keys
              .filter((k) => !k.revokedAt)
              .map((k) => (
                <div key={k.id} className="flex items-center justify-between rounded border p-2 text-sm">
                  <div>
                    <p className="font-medium">{k.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {k.prefix}... {t('lastUsed', { time: formatTime(k.lastUsedAt) })}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => revokeKey(k.id)} disabled={busy}>
                    {t('revoke')}
                  </Button>
                </div>
              ))}
            <div className="flex gap-2">
              <Input
                value={newKeyLabel}
                placeholder={t('keyLabel')}
                onChange={(e) => setNewKeyLabel(e.target.value)}
              />
              <Button onClick={createKey} disabled={busy}>
                {t('createKey')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
