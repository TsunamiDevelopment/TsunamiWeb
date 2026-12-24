import { notFound, redirect } from "next/navigation"
import {
  AdminProjectPage,
  type Customer,
  type ManagedProject,
  type PortalReviewSubmission,
} from "@/components/portal/admin-dashboard"
import type { AdminRole } from "@/components/portal/admin-role-types"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"

export default async function AdminProjectRoute({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const [{ projectId }, { from }] = await Promise.all([params, searchParams])
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/login")

  const [
    { data: isAdmin, error: roleError },
    { data: canViewWorkspace, error: workspacePermissionError },
    { data: canViewProjects, error: projectPermissionError },
    { data: canViewInvoices, error: invoicePermissionError },
  ] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.rpc("has_permission", { required_permission: "workspace.view" }),
    supabase.rpc("has_permission", { required_permission: "projects.view" }),
    supabase.rpc("has_permission", { required_permission: "invoices.view" }),
  ])

  if (
    roleError ||
    workspacePermissionError ||
    projectPermissionError ||
    invoicePermissionError
  ) {
    throw new Error("Unable to verify workspace permissions")
  }
  if (!isAdmin && !canViewProjects) redirect("/portal")

  const adminClient = createAdminServiceClient()
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select(
      "id,user_id,name,description,status,due_date,created_at,updated_at,workflow_stage,approval_status,assigned_team,review_attachment_path,review_attachment_name,customer_review_status,customer_review_reason",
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

  const { data: attachedInvoice, error: invoiceError } = await adminClient
    .from("invoices")
    .select("invoice_number,status,amount_cents")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (invoiceError) throw new Error("Unable to load the project invoice")

  const { data: reviewSubmissions, error: reviewError } = await adminClient
    .from("project_review_submissions")
    .select(
      "id,revision,status,submitted_at,decision_notes,decided_at,admin_response,admin_responded_at,project_review_files(id,storage_path,original_filename,mime_type,byte_size,display_order)",
    )
    .eq("project_id", projectId)
    .order("revision", { ascending: false })

  if (reviewError) {
    console.error("Unable to load project review history:", reviewError)
  }

  if (customerError || !customer || rolesError) {
    throw new Error("Unable to load the project management data")
  }

  return (
    <AdminProjectPage
      initialProject={project as ManagedProject}
      customer={customer as Customer}
      attachedInvoice={attachedInvoice}
      reviewSubmissions={(reviewError ? [] : (reviewSubmissions ?? [])).map((submission) => ({
        ...submission,
        project_review_files: submission.project_review_files ?? [],
      })) as PortalReviewSubmission[]}
      adminEmail={user.email ?? "Administrator"}
      adminUserId={user.id}
      isFullAdmin={Boolean(isAdmin)}
      canViewWorkspace={Boolean(canViewWorkspace)}
      canViewInvoices={Boolean(canViewInvoices)}
      backHref={`/admin?view=${from === "invoices" ? "invoices" : "projects"}`}
      roles={(roles ?? []).map((role) => ({
        ...role,
        permissions: [],
        memberCount: 0,
      })) as AdminRole[]}
    />
  )
}
