import { NextResponse } from "next/server"
import { authorizeAdmin, loadAdminAccountData } from "@/lib/supabase/admin-account-management"

export const dynamic = "force-dynamic"

export async function GET() {
  const authorization = await authorizeAdmin()
  if (!authorization.ok) {
    const message = authorization.status === 401 ? "Sign in to continue." : authorization.status === 403 ? "Administrator access is required." : "Account access is temporarily unavailable."
    return NextResponse.json({ error: message }, { status: authorization.status, headers: { "Cache-Control": "no-store" } })
  }

  try {
    return NextResponse.json(await loadAdminAccountData(), { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Unable to load account management data." }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
