"use client"

import { useState } from "react"

export default function Home() {
  const [input, setInput] = useState("")
  const [messages, setMessages] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  const sendMessage = async () => {
    if (!input.trim()) return

    const userText = input

    const userMsg = { role: "user", content: userText }
    setMessages(prev => [...prev, userMsg])
    setInput("")
    setLoading(true)

    try {
      const res = await fetch(
        "http://80.225.197.174:8000/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            messages: [{ role: "user", content: userText }]
          })
        }
      )

      console.log("STATUS:", res.status)

      if (!res.ok) {
        throw new Error("API error")
      }

      const data = await res.json()
      console.log("RESPONSE:", data)

      const aiMsg = data?.choices?.[0]?.message || {
        role: "assistant",
        content: "No response from API"
      }

      setMessages(prev => [...prev, aiMsg])
    } catch (err: any) {
      console.error("ERROR:", err)

      setMessages(prev => [
        ...prev,
        {
          role: "assistant",
          content: "❌ Backend connection failed"
        }
      ])
    }

    setLoading(false)
  }

  return (
    <div className="bg-black text-white min-h-screen flex flex-col items-center p-6">
      
      {/* Title */}
      <h1 className="text-3xl font-bold mb-6">CAD User Assistant</h1>

      {/* Chat Messages */}
      <div className="w-full max-w-2xl flex-1 overflow-y-auto space-y-4 mb-4">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex ${
              m.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`px-4 py-2 rounded-lg max-w-[70%] ${
                m.role === "user"
                  ? "bg-blue-600"
                  : "bg-gray-800 border border-gray-600"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="text-gray-400 text-sm">Thinking...</div>
        )}
      </div>

      {/* Input */}
      <div className="w-full max-w-2xl flex gap-2">
        <input
          className="flex-1 p-3 bg-gray-800 text-white border border-gray-600 rounded outline-none"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask something..."
          onKeyDown={e => e.key === "Enter" && sendMessage()}
        />

        <button
          onClick={sendMessage}
          className="bg-blue-600 px-5 rounded hover:bg-blue-700"
        >
          Send
        </button>
      </div>
    </div>
  )
}