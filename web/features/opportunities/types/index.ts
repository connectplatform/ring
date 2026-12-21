// /features/opportunities/types/index.ts
import type { Timestamp, FieldValue } from 'firebase/firestore';

export type OpportunityType = 
  // REVOLUTIONARY TECHNICAL EXCELLENCE (Shown in UI now)
  | 'ring_customization'      // 🔥 Legiox-powered Ring Platform cloning & customization
  | 'ai_instructor'           // 🎓 AI instructors teach product owners how to guide Legiox
  // FUTURE UI ADDITIONS (Implemented but hidden until Phase 2)
  | 'collective_need'         // 🌐 Unsolved collective problems seeking Ring solutions  
  | 'platform_mentorship'     // ⚡ Experienced Ring deployers mentor newcomers
  | 'regional_deployment'     // 🌍 Deploy Ring in technology-deficit regions
  | 'language_localization'   // 🗣️ Translate Ring to new languages
  | 'ring_certification'      // 📚 Become certified Ring developer
  | 'ecosystem_contribution'  // 🎯 Contribute to Ring core/modules
  | 'success_story'           // 💎 Share Ring deployment case studies
  // LEGACY TYPES (Keep for backward compatibility)
  | 'offer'                   // Technology/job offers
  | 'request'                 // Technology/service requests
  | 'partnership'             // 🤝 Strategic partnerships
  | 'volunteer'               // 💚 Volunteer opportunities
  | 'mentorship'              // 🎓 Mentorship programs
  | 'resource'                // 🔧 Resource sharing
  | 'event'                   // 📅 Events and workshops
  | 'cv'                      // Developer CV listings
  | 'program'                 // Institution programs / investments → email-CRM
  // PUBLIC / SUBSCRIBER SPECIALIZATIONS (Ring Opportunity Upgrade)
  | 'scheduled_services'      // Calendar-slot service offers
  | 'collective_order'        // Groupon-style N prepaid slots
  | 'bounty'                  // Prize for deliverable
  | 'tender'                  // Buyer RFQ / reverse ask
  | 'asset_rental'            // Asset rental by period
  | 'job'                     // Employment / hire listing
  // NON-TANGIBLE MARKETPLACE (mvm-nontangible pack — software / MCPaaS / API)
  | 'subscription'            // Subscription-bound access (MCPaaS/SaaS plan)
  | 'time_bound_license'      // Time-bound license (term access)
  | 'eternal_license'         // Eternal license (one-time, forever)
  | 'nft_resellable_key'      // NFT-gated access key — resellable (secondary market)
  | 'nft_soulbound_key'       // NFT-gated access key — soulbound (non-transferable)
  | 'skillset_pack'           // Skillset / truth-lens pack
  | 'mcpaas_plan'             // MCP-as-a-Service hosted plan
  | 'api_access'              // API access / quota

export type OpportunityVisibility = 'public' | 'subscriber' | 'member' | 'confidential' | 'entity';
export type OpportunityPriority = 'urgent' | 'normal' | 'low';

/** Public-safe creator fields attached to feed rows. Username is set only when the profile is public. */
export interface OpportunityCreatorSummary {
  id: string
  name: string
  username?: string
  avatar?: string
}

export interface OpportunityViewerFlags {
  liked: boolean
  saved: boolean
  hidden: boolean
}

export interface Attachment {
  url: string;
  name: string;
}

export interface Opportunity {
  id: string;
  type: OpportunityType | (string & {});
  title: string;
  isConfidential: boolean;
  /** Confidential-role identity mask on member/subscriber pools. Independent of isConfidential. */
  anonymousPoster?: boolean;
  briefDescription: string;
  fullDescription?: string;
  createdBy: string;
  organizationId: string;
  dateCreated: Timestamp | FieldValue;
  dateUpdated: Timestamp | FieldValue;
  expirationDate: Timestamp | FieldValue;
  applicationDeadline?: Timestamp | FieldValue;
  status: 'draft' | 'pending' | 'active' | 'closed' | 'expired' | 'archived';
  category: string;
  tags: string[];
  location: string;
  budget?: {
    min?: number;
    max: number;
    currency?: string;
  };
  requiredSkills: string[];
  requiredDocuments: string[];
  attachments: Attachment[];
  visibility: OpportunityVisibility;
  contactInfo: {
    linkedEntity: string;
    contactAccount: string;
  };
  // New tracking fields
  applicantCount: number;
  /** User ids who applied / booked interest */
  applicants?: string[];
  maxApplicants?: number;
  priority?: OpportunityPriority;
  // Logic: Offers require linkedEntity, requests can have isPrivate=true for individual posts
  isPrivate?: boolean;
  /** Type-specific JSONB bag (program, collective_order, scheduled_services, …) */
  metadata?: Record<string, unknown>;
}

// Serialized version for client components (dates as ISO strings)
export interface SerializedOpportunity {
  id: string;
  type: OpportunityType | (string & {});
  title: string;
  isConfidential: boolean;
  /** Confidential-role identity mask on member/subscriber pools. Independent of isConfidential. */
  anonymousPoster?: boolean;
  briefDescription: string;
  fullDescription?: string;
  createdBy: string;
  organizationId: string;
  /** Public-safe creator snapshot for list cards (resolved at query time). */
  creator?: OpportunityCreatorSummary;
  /** Viewer's like/save/hide flags for this opportunity (resolved at query time). */
  viewer?: OpportunityViewerFlags;
  /** Denormalized like count stored on the opportunity JSONB row. */
  likes?: number;
  dateCreated: string;
  dateUpdated: string;
  expirationDate: string;
  applicationDeadline?: string;
  status: 'draft' | 'pending' | 'active' | 'closed' | 'expired' | 'archived';
  category: string;
  tags: string[];
  location: string;
  budget?: {
    min?: number;
    max: number;
    currency?: string;
  };
  requiredSkills: string[];
  requiredDocuments: string[];
  attachments: Attachment[];
  visibility: OpportunityVisibility;
  contactInfo: {
    linkedEntity: string;
    contactAccount: string;
  };
  // New tracking fields
  applicantCount: number;
  /** User ids who applied / booked interest */
  applicants?: string[];
  maxApplicants?: number;
  priority?: OpportunityPriority;
  // Logic: Offers require linkedEntity, requests can have isPrivate=true for individual posts
  isPrivate?: boolean;
  /** Type-specific JSONB bag (program, collective_order, scheduled_services, …) */
  metadata?: Record<string, unknown>;
}

export type OpportunitySubmenuTab = 'all' | 'saved' | 'applied' | 'posted' | 'drafts' | 'expired'

export interface OpportunitySubmenuCounts {
  all: number
  saved: number
  applied: number
  posted: number
  drafts: number
  expired: number
  /** Lifecycle tab counts (My Opportunities) */
  pending?: number
  active?: number
  archived?: number
}

export interface OpportunityFormData {
  type: OpportunityType | (string & {});
  title: string;
  category: string;
  tags: string[];
  location: string;
  budget?: {
    min?: number;
    max: number;
    currency?: string;
  };
  requiredSkills: string[];
  expirationDate: Date;
  applicationDeadline?: Date;
  visibility: OpportunityVisibility;
  anonymousPoster?: boolean;
  fullDescription: string;
  requirements: string;
  attachments: Attachment[];
  contactInfo: {
    linkedEntity: string;
    contactAccount: string;
  };
  // New tracking fields
  maxApplicants?: number;
  priority?: OpportunityPriority;
  // Logic: Offers require linkedEntity, requests can have isPrivate=true for individual posts
  isPrivate?: boolean;
}
