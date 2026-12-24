import "server-only"

import type { User } from "@supabase/supabase-js"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"

type PendingProject = {
  name?: unknown
  description?: unknown
  requestId?: unknown
}

export async function createPendingProjectForUser(user: User) {
  const pendingProject = user.user_metadata?.pending_project as PendingProject | undefined
  if (!pendingProject || typeof pendingProject.name !== "string") return false

  const requestId = typeof pendingProject.requestId === "string" ? pendingProject.requestId : null
  const requestMarker = requestId ? `Contact request reference: ${requestId}` : null
  const description = [
    requestMarker,
    typeof pendingProject.description === "string" ? pendingProject.description : "",
  ].filter(Boolean).join("\n\n").slice(0, 1000)

  const admin = createAdminServiceClient()
  if (requestMarker) {
    const { data: existing, error: lookupError } = await admin
      .from("projects")
      .select("id")
      .eq("user_id", user.id)
      .eq("description", description)
      .limit(1)

    if (lookupError) throw lookupError
    if (existing?.length) {
      await admin.auth.admin.updateUserById(user.id, {
        user_metadata: { ...user.user_metadata, pending_project: null },
      })
      return false
    }
  }

  const { error: projectError } = await admin.from("projects").insert({
    user_id: user.id,
    name: pendingProject.name.slice(0, 160),
    description,
    status: "planning",
    due_date: null,
  })

  if (projectError) throw projectError

  await admin.auth.admin.updateUserById(user.id, {
    user_metadata: { ...user.user_metadata, pending_project: null },
  })
  return true
}
