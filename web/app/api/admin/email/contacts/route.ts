import { NextRequest, NextResponse, connection } from 'next/server'
import { requireCrmScope } from '@/features/email-crm/lib/admin-auth'
import { crmAuthErrorResponse } from '@/features/email-crm/lib/crm-route-helpers'
import { getEmailContactService } from '@/features/email-crm/pipeline/crm/email-contact-service'

// GET: contacts in the caller's scope (owner filter in SQL).
export async function GET(req: NextRequest) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const url = new URL(req.url)
  const contacts = await getEmailContactService().searchContacts({
    email: url.searchParams.get('email') ?? undefined,
    name: url.searchParams.get('name') ?? undefined,
    company: url.searchParams.get('company') ?? undefined,
    type: (url.searchParams.get('type') as never) ?? undefined,
    ownerUserId: authResult.scope.kind === 'owner' ? authResult.scope.ownerUserId : undefined,
    limit: 100,
  })

  return NextResponse.json({ contacts })
}

// POST: get or create a contact. Members create inside their own namespace.
export async function POST(req: NextRequest) {
  await connection()

  const authResult = await requireCrmScope()
  if ('error' in authResult) return crmAuthErrorResponse(authResult)

  const body = await req.json().catch(() => null)
  if (!body?.email) {
    return NextResponse.json({ error: 'email required' }, { status: 400 })
  }

  const contact = await getEmailContactService().getOrCreateContact(String(body.email), {
    name: body.name,
    company: body.company,
    type: body.type,
    ownerUserId: authResult.scope.kind === 'owner' ? authResult.scope.ownerUserId : null,
  })

  return NextResponse.json({ contact })
}
