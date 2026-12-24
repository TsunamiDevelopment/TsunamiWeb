import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"

type Context = { params: Promise<{ projectId: string }> }

export async function POST(request: Request, { params }: Context) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: "Sign in to respond to the review." }, { status: 401 })
  }

  const { projectId } = await params
  const body = await request.json().catch(() => null) as {
    decision?: unknown
    reason?: unknown
    submissionId?: unknown
  } | null
  const decision = body?.decision === "approved" || body?.decision === "declined" || body?.decision === "needs_details"
    ? body.decision
    : null
  const submissionId = typeof body?.submissionId === "string" ? body.submissionId : null
  const reason = typeof body?.reason === "string" ? body.reason.trim() : ""

  if (!decision) {
    return NextResponse.json({ error: "Choose whether to approve or decline the materials." }, { status: 400 })
  }
  if (decision !== "approved" && !reason) {
    return NextResponse.json({ error: "Enter notes before requesting details or denying the materials." }, { status: 400 })
  }
  if (reason.length > 2000) {
    return NextResponse.json({ error: "Keep the reason under 2,000 characters." }, { status: 400 })
  }

  const admin = createAdminServiceClient()
  const { data: project } = await admin
    .from("projects")
    .select("id,workflow_stage,status,customer_review_status")
    .eq("id", projectId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 })
  if (project.status === "complete" || project.workflow_stage === "finished") {
    return NextResponse.json({ error: "Communication is closed because this project is complete." }, { status: 409 })
  }
  if (project.workflow_stage !== "review") {
    return NextResponse.json({ error: "This project is not waiting for a review decision." }, { status: 409 })
  }
  if (project.customer_review_status !== "pending") {
    if (!submissionId) {
      return NextResponse.json({ error: "This review has already been answered." }, { status: 409 })
    }
  }

  if (submissionId) {
    const { error: decisionError } = await admin.rpc("record_project_review_decision", {
      p_submission_id: submissionId,
      p_decision: decision,
      p_notes: reason,
      p_decision_by: user.id,
    })
    if (decisionError) {
      const isConflict = /already|closed|access|not found/i.test(decisionError.message)
      return NextResponse.json(
        { error: isConflict ? decisionError.message : "The review decision could not be saved." },
        { status: isConflict ? 409 : 503 },
      )
    }
    return NextResponse.json({ success: true })
  }

  const { error: projectError } = await admin
    .from("projects")
    .update({
      customer_review_status: decision,
      customer_review_reason: decision === "approved" ? null : reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", projectId)
    .eq("user_id", user.id)

  if (projectError) return NextResponse.json({ error: "The review decision could not be saved." }, { status: 503 })

  const { error: updateError } = await admin.from("project_updates").insert({
    project_id: projectId,
    actor_user_id: user.id,
    update_type: "customer_review_response",
    title: decision === "approved"
      ? "Customer approved the review materials"
      : decision === "needs_details"
        ? "Customer requested more details"
        : "Customer denied the review materials",
    message: decision === "approved" ? (reason || "The customer approved the submitted materials.") : reason,
  })

  if (updateError) {
    return NextResponse.json({ error: "The decision was saved, but its activity could not be recorded." }, { status: 503 })
  }

  return NextResponse.json({ success: true })
}
