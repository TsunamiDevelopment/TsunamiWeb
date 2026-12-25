import { NextResponse } from "next/server"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"
import { authorizePermission, createAdminServiceClient, isSameOriginRequest } from "@/lib/supabase/admin-account-management"

export async function PATCH(request: Request, { params }: { params: Promise<{ invoiceId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request is not allowed." }, { status: 403 })
  const authorization = await authorizePermission("invoices.edit")
  if (!authorization.ok) return NextResponse.json({ error: "Administrator access is required." }, { status: authorization.status })
  const body = await request.json().catch(() => null) as { status?: unknown } | null
  const status = typeof body?.status === "string" ? body.status : ""
  if (!["draft", "sent", "paid", "overdue", "cancelled"].includes(status)) return NextResponse.json({ error: "Choose a valid invoice status." }, { status: 400 })
  const { invoiceId } = await params
  const admin = createAdminServiceClient()
  const { data: invoice, error: invoiceError } = await admin.from("invoices").select("id,project_id,status").eq("id", invoiceId).maybeSingle()
  if (invoiceError || !invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 })
  const { data: updated, error } = await admin.from("invoices").update({ status, updated_at: new Date().toISOString() }).eq("id", invoiceId).select("id,status,updated_at").maybeSingle()
  if (error || !updated) return NextResponse.json({ error: "Invoice status was not updated." }, { status: 503 })

  let notification: { status: string } = { status: "skipped" }
  if (status === "paid" && invoice.status !== "paid" && invoice.project_id) {
    notification = await notifyProjectStageTransition({ projectId: invoice.project_id, previousStage: null, nextStage: "finished", siteUrl: new URL(request.url).origin })
  }
  return NextResponse.json({ invoice: updated, notification }, { headers: { "Cache-Control": "no-store" } })
}
