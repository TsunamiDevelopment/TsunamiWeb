import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

export async function GET() {
  const supabase = await createClient()
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    return NextResponse.json({ error: "Your sign-in session is no longer valid." }, { status: 401, headers: { "Cache-Control": "no-store" } })
  }

  const [{ data: profile, error: profileError }, { data: isAdmin, error: adminError }, { data: canOpenWorkspace, error: permissionError }] = await Promise.all([
    supabase.from("profiles").select("disabled_at").eq("id", user.id).maybeSingle(),
    supabase.rpc("is_admin"),
    supabase.rpc("has_permission", { required_permission: "workspace.view" }),
  ])

  if (profileError || adminError || permissionError) {
    return NextResponse.json({ error: "Unable to verify account access." }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }

  const authBanActive = user.banned_until ? Date.parse(user.banned_until) > Date.now() : false
  if (!profile || profile.disabled_at || authBanActive) {
    await supabase.auth.signOut()
    return NextResponse.json({ error: "This account is currently disabled. Contact an administrator." }, { status: 403, headers: { "Cache-Control": "no-store" } })
  }

  return NextResponse.json({ redirectTo: isAdmin || canOpenWorkspace ? "/admin" : "/portal" }, { headers: { "Cache-Control": "no-store" } })
}
