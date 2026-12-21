/**
 * Visitor-safe Ring Platform knowledge used when Admin Wiki has no
 * published visitor pages yet. Keep this public: no secrets, no Order Lab env.
 */

export type VisitorKnowledgeDoc = {
  title: string
  slug: string
  tags: string[]
  body: string
}

export const VISITOR_KNOWLEDGE_CORPUS: VisitorKnowledgeDoc[] = [
  {
    title: 'Ring Platform overview',
    slug: 'visitor-ring-overview',
    tags: ['visitor', 'public', 'overview'],
    body: `Ring Platform is a free, open-source white-label collaboration stack.
It ships Next.js, React 19, Auth.js, PostgreSQL, entities, opportunities, a multi-vendor store, messaging, news, wallet/Web3, and AI matching.
Community source: https://github.com/connectplatform/ring
Community portal and docs: https://ring-platform.org
Clone the repo with: git clone https://github.com/connectplatform/ring
Self-host on your own infrastructure, or use Ringdom hosting at https://ringdom.org when you want managed operations.
Keywords: clone клон клонувати клонировать огляд overview.`,
  },
  {
    title: 'Getting started and self-hosting',
    slug: 'visitor-getting-started',
    tags: ['visitor', 'public', 'docs', 'self-host'],
    body: `Visitors can browse the public Ring site, read documentation, inspect the GitHub repository, and clone Ring Platform at no cost.
Self-hosting is free forever. Typical path: clone the repository, configure environment variables, apply the PostgreSQL schema, and run the Next.js app.
Docs live at /docs. GitHub issues and pull requests are the community contribution path.
Ringdom.org offers managed hosting, calculator quotes, and Order Lab fulfillment for teams that want outcomes instead of DIY infrastructure.
Keywords: clone клонувати клонировать self-host самостійно самостоятельно install install.sh docs документація документация getting started.`,
  },
  {
    title: 'What ships in a Ring clone',
    slug: 'visitor-modules',
    tags: ['visitor', 'public', 'modules', 'store', 'entities', 'opportunities'],
    body: `A Ring clone includes:
- Entities: organization profiles with public to confidential visibility tiers
- Opportunities: jobs, projects, volunteering, and AI matcher recommendations
- Store: multi-vendor catalog, cart, checkout, vendor tools, and settlements
- Messenger: real-time user, group, and agent conversations
- News, membership, wallet, staking, NFT market, and ERP inventory modules
- Admin Wiki: Obsidian-like Markdown vault used by operators and agents
Public visitors can explore entities, opportunities, store, and docs without running infrastructure.
Keywords: store магазин entities сутності opportunities можливості modules модулі.`,
  },
  {
    title: 'Accounts, visitors, and the home assistant',
    slug: 'visitor-accounts',
    tags: ['visitor', 'public', 'auth', 'chat'],
    body: `Logged-out visitors can ask the home assistant a limited number of questions.
Sign in to save chat history and continue the conversation in Ring Messenger.
The assistant answers from visitor-safe Admin Wiki pages and public Ring Platform knowledge.
It does not place orders, change carts, reveal secrets, or read private project vaults.
Keywords: chat чат assistant помічник помощник sign in увійти.`,
  },
  {
    title: 'Support the open-source project',
    slug: 'visitor-support',
    tags: ['visitor', 'public', 'support'],
    body: `Ring Platform is free and open source. Supporters can star and contribute on GitHub, self-host, join the community, or donate on the /support page when that page is enabled for the clone.
Managed hosting and paid Ringdom services live on https://ringdom.org, including the project calculator.
Keywords: support підтримка поддержка donate донат.`,
  },
]
