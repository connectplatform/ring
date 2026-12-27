import { isCrmCampaignsEnabled } from '@/lib/ring-config-core'
import { mcpError } from '@/app/api/mcp/v1/_lib/respond'
import { isMissingTableError } from '@/features/crm-campaigns/lib/admin-route'

export const CRM_READ_SCOPED = { allowScoped: ['crm:read'] }
export const CRM_WRITE_SCOPED = { allowScoped: ['crm:write'] }

export function checkCrmMcpEnabled() {
  if (!isCrmCampaignsEnabled()) {
    return mcpError('CRM Campaign Tracker is not enabled on this platform', 404)
  }
  return null
}

export function crmMcpError(err: unknown) {
  if (isMissingTableError(err)) {
    return mcpError('CRM campaign tables not initialized (migration 063 pending)', 503)
  }
  return mcpError(err instanceof Error ? err.message : String(err), 500)
}
