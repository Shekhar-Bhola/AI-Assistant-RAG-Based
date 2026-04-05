"use client"

import { ChatbotUIContext } from "@/context/context"
import { FC, useState } from "react"

interface GlobalStateProps {
  children: React.ReactNode
}

export const GlobalState: FC<GlobalStateProps> = ({ children }) => {
  // ✅ Minimal working state
  const [chatMessages, setChatMessages] = useState<any[]>([])
  const [userInput, setUserInput] = useState("")

  return (
    <ChatbotUIContext.Provider
      value={{
        chatMessages,
        setChatMessages,
        userInput,
        setUserInput
      }}
    >
      {children}
    </ChatbotUIContext.Provider>
  )
}