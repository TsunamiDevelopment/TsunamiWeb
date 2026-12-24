export type AdminAccount = {
  id: string
  email: string | null
  displayName: string
  companyName: string
  createdAt: string
  lastSignInAt: string | null
  emailConfirmedAt: string | null
  hasProfile: boolean
  isAdmin: boolean
  isDisabled: boolean
  deletionDaysRemaining: number | null
  projectCount: number
  invoiceCount: number
  roles: { id: string; name: string }[]
  invitationStatus: "none" | "pending" | "active" | "expired" | "failed"
  invitationSentAt: string | null
  invitationAcceptedAt: string | null
  invitationExpiresAt: string | null
}

export type AdminAccountEvent = {
  id: string
  actor_user_id: string | null
  target_user_id: string | null
  event_type: "role_assigned" | "role_removed" | "email_manually_approved" | "account_disabled" | "account_enabled" | "account_deleted"
  status: "started" | "succeeded" | "failed"
  created_at: string
  completed_at: string | null
  details: { targetEmail?: string | null }
  actor_email?: string | null
  target_email?: string | null
}

export type AdminAccountData = {
  accounts: AdminAccount[]
  events: AdminAccountEvent[]
  roles: import("@/components/portal/admin-role-types").AdminRole[]
}
