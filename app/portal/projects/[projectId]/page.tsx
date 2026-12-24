import { notFound, redirect } from "next/navigation"
import {
  CustomerProjectPage,
  type PortalInvoice,
  type PortalProject,
  type PortalReviewSubmission,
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

  const [profileResult, projectResult, invoiceResult, reviewResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,email,display_name,company_name")
      .eq("id", user.id)
      .single(),
    supabase
      .from("projects")
      .select(
        "id,name,description,status,due_date,updated_at,completed_at,workflow_stage,approval_status,assigned_team,review_attachment_path,review_attachment_name,customer_review_status,customer_review_reason",
      )
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("invoices")
      .select("id,project_id,invoice_number,description,amount_cents,status,due_date,created_at")
      .eq("project_id", projectId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("project_review_submissions")
      .select(
        "id,revision,status,submitted_at,decision_notes,decided_at,admin_response,admin_responded_at,project_review_files(id,storage_path,original_filename,mime_type,byte_size,display_order)",
      )
      .eq("project_id", projectId)
      .order("revision", { ascending: false }),
  ])

  if (profileResult.error || !profileResult.data) {
    redirect("/login?notice=account")
  }

  if (projectResult.error) {
    throw new Error("Unable to load the project")
  }
  if (invoiceResult.error) {
    throw new Error("Unable to load the project invoice")
  }
  if (reviewResult.error) {
    console.error("Unable to load project review submissions:", reviewResult.error)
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
      projectInvoice={(invoiceResult.data as PortalInvoice | null) ?? null}
      reviewSubmissions={(reviewResult.error ? [] : (reviewResult.data ?? [])).map((submission) => ({
        ...submission,
        project_review_files: submission.project_review_files ?? [],
      })) as PortalReviewSubmission[]}
    />
  )
}
