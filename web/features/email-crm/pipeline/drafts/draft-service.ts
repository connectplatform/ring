/**
 * Email Draft Service
 * ===================
 * Manages AI-generated email response drafts with approval workflow
 * Reference: Email Automation Specialist skillset
 */

import { logger } from '@/lib/logger'
import { ResponseGenerationResult, ToolUsageRecord } from '../ai/response-generator'
import { JsonbDraftRepository } from '@/features/email-crm/repositories/jsonb-draft-repository'
import type {
  EmailDraft,
  DraftStatus,
  DraftCreateInput,
  DraftUpdateInput,
  DraftApprovalResult,
  AutoSendConfig,
  DraftRepository,
  DraftScopeFilter,
} from '@/features/email-crm/types/draft'

export type {
  EmailDraft,
  DraftStatus,
  DraftCreateInput,
  DraftUpdateInput,
  DraftApprovalResult,
  AutoSendConfig,
  DraftRepository,
} from '@/features/email-crm/types/draft'

const NEVER_AUTO_SEND_INTENTS = new Set([
  'newsletter_subscription',
  'vendor_offer_ring_relevant',
  'vendor_offer_irrelevant',
  'spam',
  'complaint',
  'enterprise_inquiry',
  'partnership',
  'billing_question',
  // future media-class intents (Wave 2+)
  'media_inquiry',
  'press_wire',
  'journalist_request',
])

const DEFAULT_AUTO_SEND_CONFIG: AutoSendConfig = {
  enabled: true,
  minConfidence: 0.90,
  allowedIntents: [
    'documentation_help',
    'getting_started',
    'general_inquiry',
    'feedback',
    'feature_request',
  ],
  maxDailyAutoSends: 50,
  requireSecurityPass: true,
  excludeNewContacts: true,
  excludeHighPriority: true,
};

/** Default per-member auto-send cap (per owner, per day, across all their mailboxes). */
export const DEFAULT_MEMBER_AUTO_SEND_DAILY_CAP = 20;

/**
 * Member auto-send daily cap from EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP.
 * Independent of the platform EMAIL_AUTO_SEND_ENABLED switch. 0 disables member auto-send.
 */
export function memberAutoSendDailyCap(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.EMAIL_CRM_MEMBER_AUTO_SEND_DAILY_CAP;
  if (raw === undefined || raw.trim() === '') return DEFAULT_MEMBER_AUTO_SEND_DAILY_CAP;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_MEMBER_AUTO_SEND_DAILY_CAP;
}

// Repository interface — types live in @/features/email-crm/types/draft

export class EmailDraftService {
  private config: AutoSendConfig;
  
  constructor(
    private repository: DraftRepository,
    config?: Partial<AutoSendConfig>
  ) {
    this.config = { ...DEFAULT_AUTO_SEND_CONFIG, ...config };
  }
  
  /**
   * Create draft from AI generation result
   */
  async createFromGeneration(
    messageId: string,
    threadId: string,
    result: ResponseGenerationResult,
    context: {
      intent: string;
      priority: string;
      isNewContact: boolean;
      securityPassed: boolean;
      /** Member owner of the thread (member channels). */
      ownerUserId?: string | null;
      channelId?: string | null;
      /**
       * Member channels: the member's per-channel opt-in. False forces review.
       * Undefined = platform channel (global config only).
       */
      memberAutoSendOptIn?: boolean;
    }
  ): Promise<DraftApprovalResult> {
    // Create the draft
    const draft = await this.repository.create({
      messageId,
      threadId,
      draftContent: result.draftContent,
      confidenceScore: result.confidenceScore,
      modelUsed: result.modelUsed,
      modelReasoning: result.reasoning,
      toolsUsed: result.toolsUsed,
      ownerUserId: context.ownerUserId ?? null,
      channelId: context.channelId ?? null,
    });
    
    // Check if auto-send is possible. Member channels need their own opt-in and
    // then pass the SAME safety rules (thresholds, intent allowlist, denylist).
    const autoSendResult =
      context.ownerUserId && context.memberAutoSendOptIn !== true
        ? { shouldAutoSend: false, requiresReview: true, warnings: ['Member auto-send is off'] }
        : await this.checkAutoSend(draft, context);
    
    logger.info('[EmailDraftService] Draft created', {
      draftId: draft.id,
      messageId,
      confidenceScore: result.confidenceScore,
      shouldAutoSend: autoSendResult.shouldAutoSend,
      requiresReview: autoSendResult.requiresReview,
    });
    
    return {
      draft,
      ...autoSendResult,
    };
  }
  
  /**
   * Check if draft qualifies for auto-send
   */
  private async checkAutoSend(
    draft: EmailDraft,
    context: {
      intent: string;
      priority: string;
      isNewContact: boolean;
      securityPassed: boolean;
      ownerUserId?: string | null;
    }
  ): Promise<{
    shouldAutoSend: boolean;
    requiresReview: boolean;
    warnings: string[];
  }> {
    const warnings: string[] = [];
    
    // Check if auto-send is enabled
    if (!this.config.enabled) {
      return { shouldAutoSend: false, requiresReview: true, warnings: ['Auto-send disabled'] };
    }
    
    // Check confidence threshold
    if (draft.confidenceScore < this.config.minConfidence) {
      warnings.push(`Confidence ${draft.confidenceScore} below threshold ${this.config.minConfidence}`);
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }
    
    // Check allowed intents
    if (!this.config.allowedIntents.includes(context.intent)) {
      warnings.push(`Intent "${context.intent}" not in auto-send list`);
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }

    // Hard denylist (defense in depth — vendor/media/newsletter never auto-send)
    if (NEVER_AUTO_SEND_INTENTS.has(context.intent)) {
      warnings.push(`Intent "${context.intent}" is permanently excluded from auto-send`);
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }
    
    // Check security requirement
    if (this.config.requireSecurityPass && !context.securityPassed) {
      warnings.push('Security check did not pass');
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }
    
    // Check new contact exclusion
    if (this.config.excludeNewContacts && context.isNewContact) {
      warnings.push('New contact - excluded from auto-send');
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }
    
    // Check high priority exclusion
    if (this.config.excludeHighPriority && ['high', 'urgent'].includes(context.priority)) {
      warnings.push('High priority - requires review');
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }
    
    // Check daily rate limit. Members: own cap counted per owner per day.
    // Platform: the platform-wide cap on platform-owned drafts.
    const dailyCap = context.ownerUserId ? memberAutoSendDailyCap() : this.config.maxDailyAutoSends;
    const todayCount = await this.repository.countTodayAutoSends(context.ownerUserId ?? null);
    if (todayCount >= dailyCap) {
      warnings.push(`Daily auto-send limit (${dailyCap}) reached`);
      return { shouldAutoSend: false, requiresReview: true, warnings };
    }
    
    // All checks passed - can auto-send
    return { shouldAutoSend: true, requiresReview: false, warnings: [] };
  }
  
  /**
   * Get pending drafts for review
   */
  async getPendingDrafts(limit = 50, filter: DraftScopeFilter = {}): Promise<EmailDraft[]> {
    return this.repository.findPending(limit, filter);
  }
  
  /**
   * Get draft by ID
   */
  async getDraft(id: string): Promise<EmailDraft | null> {
    return this.repository.findById(id);
  }
  
  /**
   * Get drafts for a thread
   */
  async getThreadDrafts(threadId: string): Promise<EmailDraft[]> {
    return this.repository.findByThreadId(threadId);
  }
  
  /**
   * Approve draft for sending
   */
  async approveDraft(id: string, reviewerId: string): Promise<EmailDraft> {
    // Reviewer (owner or platform admin) is persisted for the audit trail.
    const draft = await this.repository.update(id, {
      status: 'approved',
      reviewedBy: reviewerId,
      reviewedAt: new Date(),
    });
    
    logger.info('[EmailDraftService] Draft approved', {
      draftId: id,
      reviewerId,
    });
    
    return draft;
  }
  
  /**
   * Edit and approve draft
   */
  async editAndApproveDraft(
    id: string,
    newContent: string,
    reviewerId: string,
    editNotes?: string
  ): Promise<EmailDraft> {
    const draft = await this.repository.update(id, {
      draftContent: newContent,
      status: 'edited',
      editNotes,
    });
    
    logger.info('[EmailDraftService] Draft edited and approved', {
      draftId: id,
      reviewerId,
      hasEditNotes: !!editNotes,
    });
    
    return draft;
  }
  
  /**
   * Reject draft
   */
  async rejectDraft(id: string, reviewerId: string, reason?: string): Promise<EmailDraft> {
    const draft = await this.repository.update(id, {
      status: 'rejected',
      editNotes: reason,
    });
    
    logger.info('[EmailDraftService] Draft rejected', {
      draftId: id,
      reviewerId,
      reason,
    });
    
    return draft;
  }
  
  /**
   * Mark draft as sent
   */
  async markSent(
    id: string,
    sentMessageId: string,
    wasAutoSent = false,
    sentBy: string | null = null,
  ): Promise<EmailDraft> {
    const status: DraftStatus = wasAutoSent ? 'auto_sent' : 'sent';
    
    // First update status
    await this.repository.update(id, { status });
    
    // Then mark sent with message ID
    const draft = await this.repository.markSent(id, sentMessageId, wasAutoSent ? null : sentBy);
    
    logger.info('[EmailDraftService] Draft marked as sent', {
      draftId: id,
      sentMessageId,
      wasAutoSent,
      sentBy: wasAutoSent ? null : sentBy,
    });
    
    return draft;
  }
  
  /**
   * Get draft statistics
   */
  async getStatistics(): Promise<{
    totalDrafts: number;
    byStatus: Record<DraftStatus, number>;
    avgConfidence: number;
    autoSendRate: number;
    todayAutoSends: number;
  }> {
    // Get all drafts (in production would use aggregation query)
    const pending = await this.repository.findPending(10000);
    const allDrafts: EmailDraft[] = pending; // Simplified - in prod would query all
    
    const byStatus: Record<DraftStatus, number> = {
      pending: 0,
      approved: 0,
      edited: 0,
      sent: 0,
      rejected: 0,
      auto_sent: 0,
    };
    
    let totalConfidence = 0;
    let autoSentCount = 0;
    let sentCount = 0;
    
    for (const draft of allDrafts) {
      byStatus[draft.status]++;
      totalConfidence += draft.confidenceScore;
      if (draft.status === 'auto_sent') autoSentCount++;
      if (draft.status === 'sent' || draft.status === 'auto_sent') sentCount++;
    }
    
    const avgConfidence = allDrafts.length > 0 
      ? Math.round(totalConfidence / allDrafts.length * 100) / 100
      : 0;
    
    const autoSendRate = sentCount > 0 
      ? Math.round(autoSentCount / sentCount * 100) / 100
      : 0;
    
    const todayAutoSends = await this.repository.countTodayAutoSends();
    
    return {
      totalDrafts: allDrafts.length,
      byStatus,
      avgConfidence,
      autoSendRate,
      todayAutoSends,
    };
  }
  
  /**
   * Update auto-send configuration
   */
  updateConfig(updates: Partial<AutoSendConfig>): void {
    this.config = { ...this.config, ...updates };
    
    logger.info('[EmailDraftService] Config updated', {
      enabled: this.config.enabled,
      minConfidence: this.config.minConfidence,
      maxDailyAutoSends: this.config.maxDailyAutoSends,
    });
  }
  
  /**
   * Get current configuration
   */
  getConfig(): AutoSendConfig {
    return { ...this.config };
  }
}

// In-memory repository
export class InMemoryDraftRepository implements DraftRepository {
  private drafts: Map<string, EmailDraft> = new Map();
  private counter = 0;
  
  async findById(id: string): Promise<EmailDraft | null> {
    return this.drafts.get(id) || null;
  }
  
  async findByMessageId(messageId: string): Promise<EmailDraft | null> {
    for (const draft of this.drafts.values()) {
      if (draft.messageId === messageId) {
        return draft;
      }
    }
    return null;
  }
  
  async findByThreadId(threadId: string): Promise<EmailDraft[]> {
    return Array.from(this.drafts.values()).filter(d => d.threadId === threadId);
  }
  
  async findPending(limit = 50, filter: DraftScopeFilter = {}): Promise<EmailDraft[]> {
    return Array.from(this.drafts.values())
      .filter(d => d.status === 'pending')
      .filter(d => !filter.ownerUserId || d.ownerUserId === filter.ownerUserId)
      .filter(d => !filter.channelIds?.length || (d.channelId != null && filter.channelIds.includes(d.channelId)))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
  
  async create(input: DraftCreateInput): Promise<EmailDraft> {
    const id = `draft_${++this.counter}`;
    const draft: EmailDraft = {
      id,
      messageId: input.messageId,
      threadId: input.threadId,
      draftContent: input.draftContent,
      draftHtml: input.draftHtml || null,
      confidenceScore: input.confidenceScore,
      modelUsed: input.modelUsed,
      modelReasoning: input.modelReasoning || null,
      toolsUsed: input.toolsUsed || [],
      status: 'pending',
      reviewedBy: null,
      reviewedAt: null,
      editNotes: null,
      sentAt: null,
      sentMessageId: null,
      createdAt: new Date(),
      ownerUserId: input.ownerUserId ?? null,
      channelId: input.channelId ?? null,
    };
    
    this.drafts.set(id, draft);
    return draft;
  }
  
  async update(id: string, input: DraftUpdateInput): Promise<EmailDraft> {
    const draft = this.drafts.get(id);
    if (!draft) throw new Error('Draft not found');
    
    const updated: EmailDraft = {
      ...draft,
      ...input,
    };
    
    this.drafts.set(id, updated);
    return updated;
  }
  
  async markSent(id: string, sentMessageId: string, sentBy?: string | null): Promise<EmailDraft> {
    const draft = this.drafts.get(id);
    if (!draft) throw new Error('Draft not found');
    
    const updated: EmailDraft = {
      ...draft,
      sentAt: new Date(),
      sentMessageId,
      sentBy: sentBy ?? null,
    };
    
    this.drafts.set(id, updated);
    return updated;
  }
  
  async countTodayAutoSends(ownerUserId?: string | null): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    let count = 0;
    for (const draft of this.drafts.values()) {
      if (
        (draft.ownerUserId ?? null) === (ownerUserId ?? null) &&
        draft.status === 'auto_sent' &&
        draft.sentAt &&
        draft.sentAt >= today
      ) {
        count++;
      }
    }
    
    return count;
  }
}

// Singleton
let serviceInstance: EmailDraftService | null = null;

function createDraftRepository(): DraftRepository {
  if (process.env.EMAIL_CRM_PERSISTENCE === 'memory') {
    return new InMemoryDraftRepository()
  }
  return new JsonbDraftRepository()
}

export function getEmailDraftService(): EmailDraftService {
  if (!serviceInstance) {
    serviceInstance = new EmailDraftService(createDraftRepository());
  }
  return serviceInstance;
}

export default EmailDraftService;
