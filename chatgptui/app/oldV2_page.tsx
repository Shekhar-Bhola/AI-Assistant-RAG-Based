"use client"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"

export default function Home() {
  const router = useRouter()
  const [input, setInput] = useState("")
  const [messages, setMessages] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  const [history, setHistory] = useState<any[]>([])
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)

  const [sessionId, setSessionId] = useState<string | null>(null)

  const [username, setUsername] = useState("User")

  const bottomRef = useRef<HTMLDivElement>(null)

  // 🔐 Redirect if not logged in
  useEffect(() => {
    const user = localStorage.getItem("user_id")
    if (!user) {
      router.push("/login")
    }
  }, [])

  // ✅ Load history + username
  useEffect(() => {
    const loadHistory = async () => {
      const user_id = localStorage.getItem("user_id")
      if (!user_id) return

      try {
        const res = await fetch(
          `http://80.225.197.174:8000/history/${user_id}`
        )
        const data = await res.json()
        setHistory(data.history || [])
      } catch (err) {
        console.error("History load failed", err)
      }
    }

    const user = localStorage.getItem("username")
    if (user) setUsername(user)

    loadHistory()
  }, [])

  // ✅ Auto scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  // 🧠 IDLE LOGOUT (10 min)
  useEffect(() => {
    let timer: any

    const logout = () => {
      alert("Session expired. Login again.")
      localStorage.clear()
      window.location.href = "/login"
    }

    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(logout, 10 * 60 * 1000)
    }

    window.addEventListener("mousemove", resetTimer)
    window.addEventListener("keydown", resetTimer)
    window.addEventListener("click", resetTimer)

    resetTimer()

    return () => {
      clearTimeout(timer)
      window.removeEventListener("mousemove", resetTimer)
      window.removeEventListener("keydown", resetTimer)
      window.removeEventListener("click", resetTimer)
    }
  }, [])

  // ✅ SEND MESSAGE
  const sendMessage = async () => {
    if (!input.trim()) return

    const userText = input
    const newMessages = [...messages, { role: "user", content: userText }]

    setMessages(newMessages)
    setInput("")
    setLoading(true)

    const user_id = localStorage.getItem("user_id")

    let activeSession = sessionId
    if (!activeSession) {
      activeSession = "chat_" + Date.now()
      setSessionId(activeSession)
    }

    try {
      const res = await fetch(
        "http://80.225.197.174:8000/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            messages: newMessages,
            user_id: user_id,
            session_id: activeSession,
            stream: true
          })
        }
      )

      const reader = res.body?.getReader()
      const decoder = new TextDecoder("utf-8")

      let aiMessage = ""

      setMessages(prev => [...prev, { role: "assistant", content: "" }])

      while (true) {
        const { done, value } = await reader!.read()
        if (done) break

        const chunk = decoder.decode(value)
        const lines = chunk.split("\n")

        for (let line of lines) {
          if (line.startsWith("data: ")) {
            const jsonStr = line.replace("data: ", "").trim()

            if (jsonStr === "[DONE]") {
              setLoading(false)
              return
            }

            try {
              const parsed = JSON.parse(jsonStr)
              const content = parsed.choices?.[0]?.delta?.content || ""

              aiMessage += content

              setMessages(prev => {
                const updated = [...prev]
                updated[updated.length - 1] = {
                  role: "assistant",
                  content: aiMessage
                }
                return [...updated]
              })
            } catch {}
          }
        }
      }
    } catch (err) {
      console.error(err)
      setLoading(false)

      setMessages(prev => [
        ...prev,
        { role: "assistant", content: "❌ Backend error" }
      ])
    }
  }

  return (
    <div className="flex h-screen bg-gradient-to-br from-[#020617] to-[#0f172a] text-white">

      {/* SIDEBAR */}
      <div className="w-64 bg-[#020617] border-r border-gray-800 p-4 flex flex-col">

        <button
          onClick={() => {
            const newSession = "chat_" + Date.now()
            setSessionId(newSession)
            setMessages([])
            setCurrentChatId(newSession)
          }}
          className="w-full bg-blue-600 hover:bg-blue-700 transition-all p-2 rounded-lg mb-4 font-medium"
        >
          + New Chat
        </button>

        <div className="flex-1 overflow-y-auto space-y-2">
          {history.map((h, i) => (
            <div
              key={i}
              onClick={() => {
                const formatted: { role: string; content: string }[] = []

                h.messages.forEach((msg: any) => {
                  formatted.push({
                    role: "user",
                    content: msg.user_message
                  })

                  formatted.push({
                    role: "assistant",
                    content: msg.assistant_message
                  })
                })

                setMessages(formatted)
                setCurrentChatId(h.session_id)
                setSessionId(h.session_id)
              }}
              className="p-2 rounded-lg hover:bg-gray-800 transition-all cursor-pointer text-sm text-gray-300"
            >
              {h.messages[0]?.user_message}
            </div>
          ))}
        </div>
      </div>

      {/* MAIN */}
      <div className="flex-1 flex flex-col">

        {/* HEADER */}
        <div className="flex items-center justify-between px-6 py-3 border-b border-gray-800 bg-[#020617]">

          <div className="w-1/3"></div>

          <div className="w-1/3 flex justify-center items-center gap-3">
            <img src="/logo.png" className="h-8 w-8 object-contain" />
            <h1 className="text-lg font-semibold tracking-wide">AI Assistant</h1>
          </div>

          <div className="w-1/3 flex justify-end items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center">
              {username.charAt(0).toUpperCase()}
            </div>
            <span className="text-sm text-gray-300">{username}</span>
          </div>
        </div>

        {/* CHAT */}
        <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">

          {messages.map((m, i) => (
            <div
              key={i}
              className={`flex ${
                m.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`px-4 py-3 rounded-2xl max-w-[70%] text-sm shadow-md ${
                  m.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-900 border border-gray-700 text-gray-200"
                }`}
              >
                <div style={{ whiteSpace: "pre-wrap", lineHeight: "1.6" }}>
                  {m.content}
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-gray-400 animate-pulse text-sm italic">
              🤖 Thinking...
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* INPUT */}
        <div className="p-4 border-t border-gray-800">
          <div className="flex gap-2 bg-[#020617] border border-gray-800 p-2 rounded-xl shadow-inner">

            <input
              className="flex-1 bg-transparent outline-none text-white px-3 text-sm"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask anything..."
              onKeyDown={e => e.key === "Enter" && sendMessage()}
            />

            <button
              onClick={sendMessage}
              className="bg-blue-600 hover:bg-blue-700 transition-all px-4 py-2 rounded-lg text-sm font-medium"
            >
              Send
            </button>
          </div>
        </div>

      </div>
    </div>
  )
}