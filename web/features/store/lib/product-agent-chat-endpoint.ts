/** Client-safe agent-chat endpoint + scope helpers. */

export type ProductAgentChatScope = 'product' | 'store' | 'home'

export function productAgentChatEndpoint(
  scope: ProductAgentChatScope,
  productId = '',
): string {
  if (scope === 'home') return '/api/home/agent-chat'
  if (scope === 'store') return '/api/store/agent-chat'
  return `/api/store/products/${productId}/agent-chat`
}

export function isListingAgentChatScope(scope: ProductAgentChatScope): boolean {
  return scope === 'store' || scope === 'home'
}
