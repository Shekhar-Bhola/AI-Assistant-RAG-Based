"use client"

import { useState } from "react"

export default function ChatPage() {
  const [input, setInput] = useState("")
  const [messages, setMessages] = useState<any[]>([])

  const sendMessage = async () => {
    if (!input) return

    const userMsg = { role: "user", content: input }
    setMessages(prev => [...prev, userMsg])
    setInput("")

    const res = await fetch("http://80.225.197.174:8000/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: [{ role: "user", content: input }]
      })
    })

    const data = await res.json()

    const aiMsg = data.choices?.[0]?.message || {
      role: "assistant",
      content: "Error"
    }

    setMessages(prev => [...prev, aiMsg])
  }

  return (
    <div className="w-full max-w-3xl mx-auto p-4 text-white">
      <div className="space-y-3 mb-4">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : "text-left"}>
            <div className="inline-block bg-gray-800 p-3 rounded-lg">
              {m.content}
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          className="flex-1 p-3 rounded bg-gray-800"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask something..."
        />
        <button
          onClick={sendMessage}
          className="bg-blue-600 px-4 rounded"
        >
          Send
        </button>
      </div>
    </div>
  )
}