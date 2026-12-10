import type { Trainer } from "@/types";

/** Specialist inbox: who needs to write next. */
export type SpecialistInquiryTurn = "yours" | "theirs";

export interface SpecialistLead {
  id: string;
  name: string;
  intent: string;
  receivedAt: string;
  /** Unread for the specialist inbox badge — includes local “read later” flags */
  unread: boolean;
  clientEmail: string;
  actionLabel: string;
  topicLabels: string[];
  /**
   * `yours` when the client wrote last (specialist should reply).
   * `theirs` when the specialist wrote last.
   * SMOAC team threads leave this unset so the inbox shows no turn chip.
   */
  replyTurn?: SpecialistInquiryTurn;
  /** Short line for list subtitle / notification */
  messagePreview: string;
  /** Full inquiry body for portal detail / demo thread seed */
  messageBody: string;
  /** Client photo when available; empty shows initials */
  avatarUrl: string;
  /** Auth user id for the client who sent this inquiry */
  clientUserId: string;
}

export interface SpecialistSubscription {
  plan: string;
  status: string;
  renewsOn: string;
  /** Full analytics + visibility insights (SMOAC Pro) */
  isPremium: boolean;
}

export interface SpecialistDashboardRanking {
  rank: number;
  listingTitle: string;
}

export interface SpecialistDashboardData {
  trainer: Trainer | undefined;
  ranking: SpecialistDashboardRanking | null;
  newLeads: SpecialistLead[];
  subscription: SpecialistSubscription;
}

/** Reserved slot IDs for upcoming specialist dashboard modules */
export const SPECIALIST_DASHBOARD_SLOTS = {
  premiumMemberships: "premium-memberships",
  boostedProfiles: "boosted-profiles",
  messaging: "messaging",
  bookingManagement: "booking-management",
  analyticsGraphs: "analytics-graphs",
  notifications: "notifications",
} as const;

export type SpecialistDashboardSlot =
  (typeof SPECIALIST_DASHBOARD_SLOTS)[keyof typeof SPECIALIST_DASHBOARD_SLOTS];
