import { withMcpGuard } from '@/app/api/mcp/v1/_lib/guard'
import { mcpOk } from '@/app/api/mcp/v1/_lib/respond'
import { queryString } from '@/app/api/mcp/v1/_lib/query'
import { getCrmCampaignsStore } from '@/features/crm-campaigns/repositories/store'
import type { PoolStatus } from '@/features/crm-campaigns/types'
import { checkCrmMcpEnabled, CRM_READ_SCOPED, crmMcpError } from '../_scope'

export const GET = withMcpGuard(async (request) => {
  const disabled = checkCrmMcpEnabled()
  if (disabled) return disabled
  try {
    const status = (queryString(request, 'status') as PoolStatus | 'all' | undefined) || undefined
    const campaignTag = queryString(request, 'campaignTag') || undefined
    const items = await getCrmCampaignsStore().listPools({ status, campaignTag })
    return mcpOk({ items, total: items.length })
  } catch (err) {
    return crmMcpError(err)
  }
}, CRM_READ_SCOPED)
