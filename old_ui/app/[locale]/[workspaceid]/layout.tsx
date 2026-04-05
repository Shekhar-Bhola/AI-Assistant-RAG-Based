import { ReactNode } from "react"

interface Props {
  children: ReactNode
  params: {
    locale: string
    workspaceid: string
  }
}

export default function WorkspaceLayout({ children }: Props) {
  // ✅ Auth disabled (no Supabase)
  const isAuthenticated = true

  return <>{children}</>
}