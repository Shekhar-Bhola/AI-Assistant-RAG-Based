"use client"

import { useState } from "react"

export default function ChatPage() {
  const [messages, setMessages] = useState<any[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)

  const sendMessage = async () => {
    if (!input) return

    const userMessage = { role: "user", content: input }
    setMessages(prev => [...prev, userMessage])
    setInput("")
    setLoading(true)

    try {
      const res = await fetch("http://80.225.197.174:8000/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messages: [...messages, userMessage],
          stream: false
        })
      })

      const data = await res.json()

      const aiMessage = data.choices?.[0]?.message || {
        role: "assistant",
        content: "No response"
      }

      setMessages(prev => [...prev, aiMessage])
    } catch (err) {
      console.error(err)
    }

    setLoading(false)
  }

  return (
    <div className="flex flex-col h-screen bg-black text-white">

      {/* Header */}
      <div className="p-4 border-b border-gray-800 text-lg font-semibold">
        AI Assistant
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${
              msg.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div className="max-w-xl px-4 py-2 rounded-lg bg-gray-800">
              {msg.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="text-gray-400">Thinking...</div>
        )}
      </div>

      {/* Input */}
      <div className="p-4 border-t border-gray-800 flex gap-2">
        <input
          className="flex-1 p-3 rounded bg-gray-900 border border-gray-700"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask something..."
          onKeyDown={e => e.key === "Enter" && sendMessage()}
        />

        <button
          onClick={sendMessage}
          className="bg-blue-600 px-4 rounded hover:bg-blue-500"
        >
          Send
        </button>
      </div>

    </div>
  )
}