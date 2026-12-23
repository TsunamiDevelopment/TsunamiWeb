import { NextResponse } from "next/server"
import {
  authorizeAdmin,
  createAdminServiceClient,
  isSameOriginRequest,
} from "@/lib/supabase/admin-account-management"

const error = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } })

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; submissionId: string }> },
) {
  if (!isSameOriginRequest(request)) return error("This request is not allowed.", 403)
  const authorization = await authorizeAdmin()
  if (!authorization.ok) {
    return error("Administrator access is required.", authorization.status === 401 ? 401 : authorization.status === 403 ? 403 : 503)
  }

  const { projectId, submissionId } = await params
  const body = await request.json().catch(() => null) as { message?: unknown } | null
  const message = typeof body?.message === "string" ? body.message.trim() : ""
  if (!message || message.length > 2000) return error("Enter a response up to 2,000 characters.", 400)

  const admin = createAdminServiceClient()
  const { data: submission, error: submissionError } = await admin
    .from("project_review_submissions")
    .select("id,project_id")
    .eq("id", submissionId)
    .eq("project_id", projectId)
    .maybeSingle()
  if (submissionError) return error("Unable to load the review submission.", 503)
  if (!submission) return error("Review submission not found.", 404)

  const { error: responseError } = await admin.rpc("record_project_review_admin_response", {
    p_submission_id: submissionId,
    p_message: message,
    p_admin_id: authorization.user.id,
  })
  if (responseError) {
    const isConflict = /already|closed|not found|waiting/i.test(responseError.message)
    return error(isConflict ? responseError.message : "The administrator response could not be saved.", isConflict ? 409 : 503)
  }

  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } })
}
