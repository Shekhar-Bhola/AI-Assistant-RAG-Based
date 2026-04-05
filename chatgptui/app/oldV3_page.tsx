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
    if (!user) router.push("/login")
  }, [])

  // ✅ Load history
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
        console.error(err)
      }
    }

    const user = localStorage.getItem("username")
    if (user) setUsername(user)

    loadHistory()
  }, [])

  // auto scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  // idle logout
  useEffect(() => {
    let timer: any

    const logout = () => {
      alert("Session expired")
      localStorage.clear()
      window.location.href = "/login"
    }

    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(logout, 10 * 60 * 1000)
    }

    window.addEventListener("mousemove", reset)
    window.addEventListener("keydown", reset)
    window.addEventListener("click", reset)

    reset()

    return () => {
      clearTimeout(timer)
      window.removeEventListener("mousemove", reset)
      window.removeEventListener("keydown", reset)
      window.removeEventListener("click", reset)
    }
  }, [])
  //logout

  const handleLogout = () => {
    localStorage.clear()
    window.location.href = "/login"
  }

  // 🚀 SEND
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
      setCurrentChatId(activeSession)

      // auto add to sidebar
      setHistory(prev => [
        {
          session_id: activeSession,
          messages: [{ user_message: userText }],
          title: userText
        },
        ...prev
      ])
    }

    try {
      const res = await fetch(
        "http://80.225.197.174:8000/v1/chat/completions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: newMessages,
            user_id,
            session_id: activeSession,
            stream: true
          })
        }
      )

      const reader = res.body?.getReader()
      const decoder = new TextDecoder()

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
                return updated
              })
            } catch {}
          }
        }
      }
    } catch {
      setLoading(false)
    }
  }

  // ✏️ rename
  const renameChat = async (id: string) => {
    const name = prompt("Enter new name")
    if (!name) return

    const user_id = localStorage.getItem("user_id")

    await fetch("http://80.225.197.174:8000/rename", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id,
        session_id: id,
        title: name
      })
    })

    // update UI
    setHistory(prev =>
      prev.map(h =>
        h.session_id === id ? { ...h, title: name } : h
      )
    )
  }

  // 🗑 delete
  const deleteChat = async (id: string) => {
    const user_id = localStorage.getItem("user_id")

    await fetch(`http://80.225.197.174:8000/delete/${user_id}/${id}`, {
      method: "DELETE"
    })

    // remove from screen
    setHistory(prev => prev.filter(h => h.session_id !== id))

    if (id === currentChatId) {
      setMessages([])
      setSessionId(null)
    }
  }

  return (
    <div className="flex h-screen bg-gradient-to-br from-[#020617] to-[#0f172a] text-white">

      {/* SIDEBAR */}
      <div className="w-64 bg-white/5 backdrop-blur-lg border-r border-gray-800 p-4 flex flex-col">

        <button
          onClick={() => {
            const id = "chat_" + Date.now()
            setSessionId(id)
            setMessages([])
            setCurrentChatId(id)
          }}
          className="w-full bg-blue-600 hover:bg-blue-700 transition-all p-2 rounded-lg mb-4"
        >
          + New Chat
        </button>

        <div className="flex-1 overflow-y-auto space-y-2">

          {history.map((h, i) => (
            <div
              key={i}
              className={`group flex justify-between items-center p-2 rounded-lg cursor-pointer transition-all ${
                currentChatId === h.session_id
                  ? "bg-blue-600"
                  : "hover:bg-gray-800"
              }`}
              onClick={() => {
                const formatted: any[] = []

                h.messages.forEach((msg: any) => {
                  formatted.push({ role: "user", content: msg.user_message })
                  formatted.push({ role: "assistant", content: msg.assistant_message })
                })

                setMessages(formatted)
                setSessionId(h.session_id)
                setCurrentChatId(h.session_id)
              }}
            >
              <span className="text-sm truncate">
                {h.title || h.messages[0]?.user_message}
              </span>

              {/* actions */}
              <div className="hidden group-hover:flex gap-2">
                <button onClick={(e) => { e.stopPropagation(); renameChat(h.session_id) }}>
                  ✏️
                </button>
                <button onClick={(e) => { e.stopPropagation(); deleteChat(h.session_id) }}>
                  🗑
                </button>
              </div>
            </div>
          ))}

        </div>
      </div>

      {/* MAIN */}
      <div className="flex-1 flex flex-col">

        {/* HEADER */}
        <div className="flex items-center justify-between px-6 py-3 border-b border-gray-800 bg-white/5 backdrop-blur-lg">

          <div className="w-1/3"></div>

          <div className="w-1/3 flex justify-center items-center gap-3">
            <img src="/logo.png" className="h-8 w-8" />
            <h1 className="text-lg font-semibold">AI Assistant</h1>
          </div>

          <div className="w-1/3 flex justify-end items-center gap-3">

            {/* user icon */}
            <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center">
              {username.charAt(0).toUpperCase()}
            </div>

            {/* username */}
            <span className="text-sm text-gray-300">{username}</span>

            {/* logout button */}
            <button
              onClick={handleLogout}
              className="bg-red-500 hover:bg-red-600 px-3 py-1 rounded-lg text-xs"
            >
              Logout
            </button>

        </div>

        </div>

        {/* CHAT */}
        <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">

          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`px-4 py-3 rounded-2xl max-w-[70%] shadow ${
                m.role === "user"
                  ? "bg-blue-600"
                  : "bg-white/10 backdrop-blur-md border border-gray-700 p-4"
              }`}>

                <div className="whitespace-pre-wrap leading-relaxed text-sm">
                    {m.content}
                </div>

              </div>
            </div>
          ))}

          {loading && (
            <div className="flex gap-1">
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-100"></div>
              <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-200"></div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* INPUT */}
        <div className="p-4 border-t border-gray-800 bg-white/5 backdrop-blur-lg">
          <div className="flex gap-2 bg-black/30 p-2 rounded-xl">

            <input
              className="flex-1 bg-transparent outline-none px-2"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask anything..."
              onKeyDown={e => e.key === "Enter" && sendMessage()}
            />

            <button
              onClick={sendMessage}
              className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg"
            >
              Send
            </button>

          </div>
        </div>

      </div>
    </div>
  )
}