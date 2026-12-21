import { notFound, redirect } from "next/navigation"
import {
  CustomerProjectPage,
  type PortalProject,
} from "@/components/portal/customer-dashboard"
import { createClient } from "@/lib/supabase/server"

export default async function PortalProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/login")

  const { data: isAdmin } = await supabase.rpc("is_admin")
  if (isAdmin) redirect("/admin")

  const [profileResult, projectResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,email,display_name,company_name")
      .eq("id", user.id)
      .single(),
    supabase
      .from("projects")
      .select(
        "id,name,description,status,due_date,updated_at,workflow_stage,approval_status,assigned_team",
      )
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ])

  if (profileResult.error || !profileResult.data) {
    redirect("/login?notice=account")
  }

  if (projectResult.error) {
    throw new Error("Unable to load the project")
  }

  if (!projectResult.data) notFound()

  const project = projectResult.data as PortalProject
  const clientProject = {
    ...project,
    status:
      project.workflow_stage === "approved" ||
      project.workflow_stage === "team_assigned" ||
      project.workflow_stage === "payment"
        ? project.workflow_stage
        : project.workflow_stage === "needs_details"
          ? "on_hold"
          : project.status,
  }

  return (
    <CustomerProjectPage
      profile={{
        ...profileResult.data,
        email: profileResult.data.email ?? user.email ?? null,
      }}
      project={clientProject}
    />
  )
}
