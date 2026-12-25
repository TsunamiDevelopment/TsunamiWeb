import { NextResponse } from "next/server"
import { authorizePermission, createAdminServiceClient } from "@/lib/supabase/admin-account-management"

export const dynamic = "force-dynamic"

export async function GET() {
  const authorization = await authorizePermission("inquiries.view")
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Sign in to continue." : "Administrator access is required." }, { status: authorization.status, headers: { "Cache-Control": "no-store" } })
  try {
    const admin = createAdminServiceClient()
    const { data, error } = await admin.from("inquiries").select("*").order("created_at", { ascending: false })
    if (error) throw error
    return NextResponse.json({ inquiries: data ?? [] }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Unable to load inquiries." }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
