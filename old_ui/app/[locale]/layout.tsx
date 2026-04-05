import { ReactNode } from "react"
import { useRouter } from "next/navigation"

interface Props {
  children: ReactNode
  params: {
    locale: string
    workspaceid: string
  }
}

export default function WorkspaceLayout({ children }: Props) {
  // ✅ Supabase removed completely
  const isAuthenticated = true // TEMP: bypass auth

  // Optional redirect logic
  // const router = useRouter()
  // if (!isAuthenticated) router.push("/login")

  return <>{children}</>
}