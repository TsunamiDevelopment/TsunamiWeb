import { NextResponse } from "next/server"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"
import { authorizePermission, createAdminServiceClient, isSameOriginRequest } from "@/lib/supabase/admin-account-management"

const stages = new Set(["request_created", "needs_details", "approved", "team_assigned", "in_progress", "review", "payment", "finished"])
const jsonError = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } })

export async function PATCH(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  if (!isSameOriginRequest(request)) return jsonError("This request is not allowed.", 403)
  const authorization = await authorizePermission("projects.workflow")
  if (!authorization.ok) return jsonError("Administrator access is required.", authorization.status)
  const body = await request.json().catch(() => null) as { workflowStage?: unknown; assignedTeam?: unknown; targetDate?: unknown; reason?: unknown } | null
  const workflowStage = typeof body?.workflowStage === "string" ? body.workflowStage : ""
  const assignedTeam = typeof body?.assignedTeam === "string" && body.assignedTeam.trim() ? body.assignedTeam.trim() : null
  const hasTargetDate = Object.prototype.hasOwnProperty.call(body ?? {}, "targetDate")
  const targetDate = typeof body?.targetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.targetDate)
    ? body.targetDate
    : body?.targetDate === null
      ? null
      : undefined
  const workflowReason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 1000) : ""
  if (!stages.has(workflowStage)) return jsonError("Choose a valid project workflow stage.", 400)
  if (hasTargetDate && targetDate === undefined) return jsonError("Choose a valid target date.", 400)

  const { projectId } = await params
  console.info("Admin workflow endpoint called", { projectId, nextStage: workflowStage })
  const admin = createAdminServiceClient()
  const { data: current, error: currentError } = await admin.from("projects").select("id,workflow_stage,status,approval_status,assigned_team,due_date").eq("id", projectId).maybeSingle()
  if (currentError) return jsonError("Unable to load the project.", 503)
  if (!current) return jsonError("Project not found.", 404)

  const status = workflowStage === "needs_details" ? "on_hold" : workflowStage === "in_progress" ? "in_progress" : workflowStage === "review" || workflowStage === "payment" ? "review" : workflowStage === "finished" ? "complete" : "planning"
  const approvalStatus = workflowStage === "needs_details" ? "needs_details" : workflowStage === "request_created" ? "pending" : "approved"
  const updatedAt = new Date().toISOString()
  const updateValues: Record<string, string | null> = {
    workflow_stage: workflowStage,
    approval_status: approvalStatus,
    assigned_team: assignedTeam,
    status,
    updated_at: updatedAt,
  }
  if (workflowStage === "approved" && hasTargetDate) updateValues.due_date = targetDate ?? null
  const { data: project, error } = await admin.from("projects").update(updateValues).eq("id", projectId).select("id,workflow_stage,approval_status,assigned_team,status,due_date,updated_at").maybeSingle()
  if (error || !project) return jsonError("The project workflow could not be updated.", 503)

  let notification: { status: string; error?: string }
  try {
    notification = await notifyProjectStageTransition({
      projectId,
      previousStage: current.workflow_stage,
      nextStage: workflowStage,
      siteUrl: new URL(request.url).origin,
      dateChange: workflowStage === "approved" && hasTargetDate
        ? { previousDate: current.due_date ?? null, nextDate: targetDate ?? null }
        : undefined,
      workflowReason,
    })
  } catch (error) {
    console.error("Project workflow updated but notification integration failed", {
      projectId,
      previousStage: current.workflow_stage,
      nextStage: workflowStage,
      error: error instanceof Error ? error.message : "Unknown notification error",
    })
    notification = { status: "failed", error: "The workflow changed, but the client notification could not be recorded." }
  }
  return NextResponse.json({
    project,
    notification,
    dateChange: workflowStage === "approved" && hasTargetDate
      ? {
          previousDate: current.due_date ?? null,
          nextDate: targetDate ?? null,
          changed: (current.due_date ?? null) !== (targetDate ?? null),
        }
      : null,
  }, { headers: { "Cache-Control": "no-store" } })
}
