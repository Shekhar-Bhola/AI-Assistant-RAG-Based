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

  useEffect(() => {
    const user = localStorage.getItem("user_id")
    if (!user) router.push("/login")
  }, [])

  useEffect(() => {
    const loadHistory = async () => {
      const user_id = localStorage.getItem("user_id")
      if (!user_id) return
      try {
        const res = await fetch(`http://80.225.197.174:8000/history/${user_id}`)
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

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

  const handleLogout = () => {
    localStorage.clear()
    window.location.href = "/login"
  }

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
      setHistory(prev => [
        { session_id: activeSession, messages: [{ user_message: userText }], title: userText },
        ...prev
      ])
    }

    try {
      const res = await fetch("http://80.225.197.174:8000/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages, user_id, session_id: activeSession, stream: true })
      })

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
            if (jsonStr === "[DONE]") { setLoading(false); return }
            try {
              const parsed = JSON.parse(jsonStr)
              const content = parsed.choices?.[0]?.delta?.content || ""
              aiMessage += content
              setMessages(prev => {
                const updated = [...prev]
                updated[updated.length - 1] = { role: "assistant", content: aiMessage }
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

  const renameChat = async (id: string) => {
    const name = prompt("Enter new name")
    if (!name) return
    const user_id = localStorage.getItem("user_id")
    await fetch("http://80.225.197.174:8000/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id, session_id: id, title: name })
    })
    setHistory(prev => prev.map(h => h.session_id === id ? { ...h, title: name } : h))
  }

  const deleteChat = async (id: string) => {
    const user_id = localStorage.getItem("user_id")
    await fetch(`http://80.225.197.174:8000/delete/${user_id}/${id}`, { method: "DELETE" })
    setHistory(prev => prev.filter(h => h.session_id !== id))
    if (id === currentChatId) { setMessages([]); setSessionId(null) }
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;500;600;700&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;1,9..40,300&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --bg-base: #070a0f;
          --bg-surface: #0c1017;
          --bg-elevated: #111822;
          --bg-hover: #161f2e;
          --bg-active: #1a2535;
          --border: rgba(255,255,255,0.06);
          --border-bright: rgba(255,255,255,0.12);
          --accent: #3b7cff;
          --accent-glow: rgba(59,124,255,0.25);
          --accent-dim: rgba(59,124,255,0.12);
          --text-primary: #e8ecf2;
          --text-secondary: #7a8799;
          --text-muted: #3d4d5e;
          --danger: #e05151;
          --danger-dim: rgba(224,81,81,0.12);
          --radius-sm: 8px;
          --radius-md: 12px;
          --radius-lg: 18px;
          --radius-xl: 24px;
          --font-display: 'Syne', sans-serif;
          --font-body: 'DM Sans', sans-serif;
        }

        body {
          font-family: var(--font-body);
          background: var(--bg-base);
          color: var(--text-primary);
          overflow: hidden;
        }

        /* Scrollbar */
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: var(--border-bright); border-radius: 99px; }
        ::-webkit-scrollbar-thumb:hover { background: var(--text-muted); }

        /* Layout */
        .shell {
          display: flex;
          height: 100vh;
          width: 100vw;
          position: relative;
          overflow: hidden;
        }

        /* Ambient bg glow */
        .shell::before {
          content: '';
          position: fixed;
          top: -200px;
          left: -200px;
          width: 600px;
          height: 600px;
          background: radial-gradient(circle, rgba(59,124,255,0.07) 0%, transparent 70%);
          pointer-events: none;
          z-index: 0;
        }

        /* ── SIDEBAR ── */
        .sidebar {
          width: 260px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          background: var(--bg-surface);
          border-right: 1px solid var(--border);
          padding: 16px 12px;
          gap: 12px;
          z-index: 10;
          position: relative;
        }

        .sidebar-logo {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 6px 12px;
          border-bottom: 1px solid var(--border);
          margin-bottom: 4px;
        }

        .sidebar-logo img {
          width: 28px;
          height: 28px;
          border-radius: 8px;
        }

        .sidebar-logo-text {
          font-family: var(--font-display);
          font-size: 15px;
          font-weight: 700;
          letter-spacing: -0.02em;
          color: var(--text-primary);
        }

        .btn-new {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          width: 100%;
          padding: 10px 14px;
          background: var(--accent-dim);
          border: 1px solid rgba(59,124,255,0.2);
          border-radius: var(--radius-md);
          color: var(--accent);
          font-family: var(--font-body);
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.18s ease;
          letter-spacing: 0.01em;
        }

        .btn-new:hover {
          background: rgba(59,124,255,0.2);
          border-color: rgba(59,124,255,0.4);
          transform: translateY(-1px);
          box-shadow: 0 4px 20px var(--accent-glow);
        }

        .btn-new:active { transform: translateY(0); }

        .sidebar-section-label {
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--text-muted);
          padding: 0 6px;
        }

        .history-list {
          flex: 1;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .history-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 9px 10px;
          border-radius: var(--radius-sm);
          cursor: pointer;
          transition: all 0.15s ease;
          border: 1px solid transparent;
          position: relative;
        }

        .history-item:hover {
          background: var(--bg-hover);
          border-color: var(--border);
        }

        .history-item.active {
          background: var(--accent-dim);
          border-color: rgba(59,124,255,0.2);
        }

        .history-item.active .history-title {
          color: #a8c3ff;
        }

        .history-title {
          font-size: 12.5px;
          font-weight: 400;
          color: var(--text-secondary);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          flex: 1;
          line-height: 1.4;
        }

        .history-actions {
          display: none;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
          margin-left: 6px;
        }

        .history-item:hover .history-actions { display: flex; }

        .history-btn {
          background: none;
          border: none;
          cursor: pointer;
          width: 24px;
          height: 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 6px;
          font-size: 12px;
          transition: background 0.15s;
          color: var(--text-secondary);
        }

        .history-btn:hover { background: var(--bg-active); }
        .history-btn.del:hover { background: var(--danger-dim); color: var(--danger); }

        /* ── MAIN ── */
        .main {
          flex: 1;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          position: relative;
          z-index: 1;
        }

        /* ── HEADER ── */
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 28px;
          height: 58px;
          flex-shrink: 0;
          background: rgba(7,10,15,0.8);
          backdrop-filter: blur(20px);
          border-bottom: 1px solid var(--border);
          position: relative;
          z-index: 5;
        }

        .header-left { width: 200px; }

        .header-center {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .header-title {
          font-family: var(--font-display);
          font-size: 15px;
          font-weight: 600;
          letter-spacing: -0.02em;
          color: var(--text-primary);
        }

        .header-badge {
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.08em;
          color: var(--accent);
          background: var(--accent-dim);
          border: 1px solid rgba(59,124,255,0.25);
          padding: 2px 8px;
          border-radius: 99px;
          text-transform: uppercase;
        }

        .header-right {
          width: 200px;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 10px;
        }

        .user-pill {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 5px 10px 5px 5px;
          background: var(--bg-elevated);
          border: 1px solid var(--border);
          border-radius: 99px;
        }

        .user-avatar {
          width: 26px;
          height: 26px;
          background: linear-gradient(135deg, #3b7cff, #6f42ff);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: var(--font-display);
          font-size: 11px;
          font-weight: 700;
          color: #fff;
          flex-shrink: 0;
        }

        .user-name {
          font-size: 12.5px;
          font-weight: 500;
          color: var(--text-secondary);
          max-width: 80px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .btn-logout {
          display: flex;
          align-items: center;
          gap: 5px;
          padding: 6px 12px;
          background: var(--danger-dim);
          border: 1px solid rgba(224,81,81,0.2);
          border-radius: var(--radius-sm);
          color: var(--danger);
          font-family: var(--font-body);
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .btn-logout:hover {
          background: rgba(224,81,81,0.22);
          border-color: rgba(224,81,81,0.4);
        }

        /* ── CHAT AREA ── */
        .chat-area {
          flex: 1;
          overflow-y: auto;
          padding: 32px 28px;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        /* Empty state */
        .empty-state {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 16px;
          opacity: 0.4;
          pointer-events: none;
          user-select: none;
        }

        .empty-icon {
          width: 56px;
          height: 56px;
          border-radius: 18px;
          background: var(--bg-elevated);
          border: 1px solid var(--border);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 24px;
        }

        .empty-text {
          font-family: var(--font-display);
          font-size: 16px;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .empty-sub {
          font-size: 13px;
          color: var(--text-muted);
        }

        /* Message rows */
        .msg-row {
          display: flex;
          animation: msgIn 0.22s ease;
        }

        .msg-row.user { justify-content: flex-end; }
        .msg-row.assistant { justify-content: flex-start; }

        @keyframes msgIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        /* Bubbles */
        .bubble {
          max-width: 68%;
          border-radius: var(--radius-lg);
          padding: 13px 18px;
          font-size: 14px;
          line-height: 1.65;
          font-weight: 400;
        }

        .bubble.user {
          background: linear-gradient(135deg, #3b7cff, #2563eb);
          color: #fff;
          border-bottom-right-radius: 5px;
          box-shadow: 0 4px 20px rgba(59,124,255,0.3);
        }

        .bubble.assistant {
          background: var(--bg-elevated);
          border: 1px solid var(--border);
          color: var(--text-primary);
          border-bottom-left-radius: 5px;
        }

        /* Typing indicator */
        .typing {
          display: flex;
          align-items: center;
          gap: 5px;
          padding: 14px 18px;
          background: var(--bg-elevated);
          border: 1px solid var(--border);
          border-radius: var(--radius-lg);
          border-bottom-left-radius: 5px;
          width: fit-content;
        }

        .dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--text-muted);
          animation: pulse 1.2s ease-in-out infinite;
        }

        .dot:nth-child(2) { animation-delay: 0.15s; }
        .dot:nth-child(3) { animation-delay: 0.3s; }

        @keyframes pulse {
          0%, 80%, 100% { transform: scale(0.75); opacity: 0.4; }
          40% { transform: scale(1); opacity: 1; }
        }

        /* ── INPUT BAR ── */
        .input-bar {
          padding: 16px 28px 20px;
          border-top: 1px solid var(--border);
          background: rgba(7,10,15,0.7);
          backdrop-filter: blur(20px);
          flex-shrink: 0;
        }

        .input-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
          background: var(--bg-elevated);
          border: 1px solid var(--border-bright);
          border-radius: var(--radius-xl);
          padding: 8px 8px 8px 20px;
          transition: border-color 0.2s, box-shadow 0.2s;
        }

        .input-wrap:focus-within {
          border-color: rgba(59,124,255,0.4);
          box-shadow: 0 0 0 3px rgba(59,124,255,0.08), 0 4px 24px rgba(0,0,0,0.3);
        }

        .input-field {
          flex: 1;
          background: transparent;
          border: none;
          outline: none;
          font-family: var(--font-body);
          font-size: 14px;
          font-weight: 400;
          color: var(--text-primary);
          caret-color: var(--accent);
        }

        .input-field::placeholder { color: var(--text-muted); }

        .btn-send {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 38px;
          height: 38px;
          background: linear-gradient(135deg, #3b7cff, #2563eb);
          border: none;
          border-radius: var(--radius-md);
          cursor: pointer;
          transition: all 0.18s ease;
          flex-shrink: 0;
          box-shadow: 0 2px 12px rgba(59,124,255,0.3);
        }

        .btn-send:hover {
          transform: scale(1.06);
          box-shadow: 0 4px 20px rgba(59,124,255,0.5);
        }

        .btn-send:active { transform: scale(0.97); }

        .btn-send svg { display: block; }

        .input-hint {
          text-align: center;
          font-size: 11px;
          color: var(--text-muted);
          margin-top: 8px;
          letter-spacing: 0.02em;
        }

        .kbd {
          display: inline-block;
          background: var(--bg-hover);
          border: 1px solid var(--border);
          border-radius: 4px;
          padding: 1px 5px;
          font-size: 10px;
          font-family: monospace;
          color: var(--text-muted);
        }
      `}</style>

      <div className="shell">

        {/* SIDEBAR */}
        <aside className="sidebar">
          <div className="sidebar-logo">
            <img src="/logo.png" alt="logo" onError={(e: any) => { e.target.style.display='none' }} />
            <span className="sidebar-logo-text">AI Assistant</span>
          </div>

          <button
            className="btn-new"
            onClick={() => {
              const id = "chat_" + Date.now()
              setSessionId(id)
              setMessages([])
              setCurrentChatId(id)
            }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
            </svg>
            New Conversation
          </button>

          {history.length > 0 && (
            <span className="sidebar-section-label">Recent</span>
          )}

          <div className="history-list">
            {history.map((h, i) => (
              <div
                key={i}
                className={`history-item ${currentChatId === h.session_id ? "active" : ""}`}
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
                <span className="history-title">
                  {h.title || h.messages[0]?.user_message}
                </span>
                <div className="history-actions">
                  <button
                    className="history-btn"
                    title="Rename"
                    onClick={e => { e.stopPropagation(); renameChat(h.session_id) }}
                  >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                      <path d="M8.5 1.5a1.414 1.414 0 012 2L3.5 10.5l-2.5.5.5-2.5L8.5 1.5z" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                  <button
                    className="history-btn del"
                    title="Delete"
                    onClick={e => { e.stopPropagation(); deleteChat(h.session_id) }}
                  >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                      <path d="M2 3h8M5 3V2h2v1M4.5 3v6m3-6v6M3 3l.5 7h5L9 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* MAIN */}
        <main className="main">

          {/* HEADER */}
          <header className="header">
            <div className="header-left" />

            <div className="header-center">
              <span className="header-title">AI Assistant</span>
              <span className="header-badge">Pro</span>
            </div>

            <div className="header-right">
              <div className="user-pill">
                <div className="user-avatar">{username.charAt(0).toUpperCase()}</div>
                <span className="user-name">{username}</span>
              </div>

              <button className="btn-logout" onClick={handleLogout}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M4.5 2H2a1 1 0 00-1 1v6a1 1 0 001 1h2.5M8 8.5L11 6l-3-2.5M11 6H4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                Logout
              </button>
            </div>
          </header>

          {/* CHAT */}
          <div className="chat-area">
            {messages.length === 0 && !loading && (
              <div className="empty-state">
                <div className="empty-icon">✦</div>
                <span className="empty-text">Start a conversation</span>
                <span className="empty-sub">Type a message below to begin</span>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`msg-row ${m.role}`}>
                <div className={`bubble ${m.role}`}>
                  <div style={{ whiteSpace: "pre-wrap" }}>{m.content}</div>
                </div>
              </div>
            ))}

            {loading && (
              <div className="msg-row assistant">
                <div className="typing">
                  <div className="dot" />
                  <div className="dot" />
                  <div className="dot" />
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* INPUT */}
          <div className="input-bar">
            <div className="input-wrap">
              <input
                className="input-field"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Ask anything..."
                onKeyDown={e => e.key === "Enter" && sendMessage()}
              />
              <button className="btn-send" onClick={sendMessage} aria-label="Send">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M14 8L2 2l2.5 6L2 14l12-6z" fill="white"/>
                </svg>
              </button>
            </div>
            <p className="input-hint">
              Press <span className="kbd">Enter</span> to send
            </p>
          </div>

        </main>
      </div>
    </>
  )
}