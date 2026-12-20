import { LoginForm } from "@/components/portal/login-form"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams
  return <LoginForm notice={notice} />
}
