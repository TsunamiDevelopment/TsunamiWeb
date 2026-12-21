import { notFound, redirect } from "next/navigation"
import {
  AdminProjectPage,
  type Customer,
  type ManagedProject,
} from "@/components/portal/admin-dashboard"
import type { AdminRole } from "@/components/portal/admin-role-types"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"

export default async function AdminProjectRoute({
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

  const [{ data: isAdmin }, { data: canViewProjects }] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.rpc("has_permission", { required_permission: "projects.view" }),
  ])

  if (!isAdmin && !canViewProjects) redirect("/portal")

  const adminClient = createAdminServiceClient()
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select(
      "id,user_id,name,description,status,due_date,created_at,updated_at,workflow_stage,approval_status,assigned_team",
    )
    .eq("id", projectId)
    .maybeSingle()

  if (projectError) throw new Error("Unable to load the project")
  if (!project) notFound()

  const [{ data: customer, error: customerError }, { data: roles, error: rolesError }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id,email,display_name,company_name,created_at")
        .eq("id", project.user_id)
        .single(),
      adminClient.from("roles").select("id,name,description").order("name"),
    ])

  if (customerError || !customer || rolesError) {
    throw new Error("Unable to load the project management data")
  }

  return (
    <AdminProjectPage
      initialProject={project as ManagedProject}
      customer={customer as Customer}
      adminUserId={user.id}
      roles={(roles ?? []).map((role) => ({
        ...role,
        permissions: [],
        memberCount: 0,
      })) as AdminRole[]}
    />
  )
}
