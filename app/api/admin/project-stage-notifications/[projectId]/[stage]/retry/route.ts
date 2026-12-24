import { NextResponse } from "next/server"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"
import { authorizeAdmin, createAdminServiceClient, isSameOriginRequest } from "@/lib/supabase/admin-account-management"

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string; stage: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request is not allowed." }, { status: 403 })
  const authorization = await authorizeAdmin()
  if (!authorization.ok) return NextResponse.json({ error: "Administrator access is required." }, { status: authorization.status })
  const { projectId, stage } = await params
  const admin = createAdminServiceClient()
  const { data: notification } = await admin.from("project_stage_notifications").select("status").eq("project_id", projectId).eq("stage", stage).maybeSingle()
  if (!notification) return NextResponse.json({ error: "Notification attempt not found." }, { status: 404 })
  if (notification.status === "sent") return NextResponse.json({ status: "sent" })
  const result = await notifyProjectStageTransition({ projectId, previousStage: null, nextStage: stage, siteUrl: new URL(request.url).origin })
  return NextResponse.json(result)
}
