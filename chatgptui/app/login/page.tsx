"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

export default function LoginPage() {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)   // ? added
  const router = useRouter()

  const handleLogin = async () => {

    // ? 1. Prevent empty login
    if (!username || !password) {
      alert("Enter username & password")
      return
    }

    setLoading(true) // ? added

    try {
      const res = await fetch("http://80.225.197.174:8000/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username, password })
      })

      const data = await res.json()

      console.log("LOGIN RESPONSE:", data)

      // ? 2. SIMPLIFIED + CORRECT CHECK
      if (data.success === true) {

        // ? 3. Use backend values (important)
        localStorage.setItem("username", data.username || username)

        if (data.user_id) {
          localStorage.setItem("user_id", data.user_id)
        }

        router.push("/")
      } else {
        alert(data.message || "Invalid credentials")
      }

    } catch (err) {
      console.error(err)
      alert("Server error. Check backend.")
    }

    setLoading(false) // ? added
  }

  return (
    <div className="h-screen flex items-center justify-center bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600">

      <div className="w-[900px] h-[500px] bg-white/10 backdrop-blur-xl rounded-2xl shadow-2xl flex overflow-hidden">

        {/* LEFT SIDE */}
        <div className="w-1/2 p-10 flex flex-col justify-center text-white relative">
          <h1 className="text-4xl font-bold mb-4">
            Welcome to AI Assistant
          </h1>

          <p className="text-sm text-white/80 leading-relaxed">
            Ask anything, get instant answers, and boost your productivity.
          </p>
        </div>

        {/* RIGHT SIDE */}
        <div className="w-1/2 bg-white flex flex-col justify-center px-10">

          <h2 className="text-2xl font-semibold mb-6 text-gray-700">
            User Login
          </h2>

          <input
            className="mb-4 p-3 rounded-full bg-gray-100 text-black placeholder-gray-500 outline-none focus:ring-2 focus:ring-purple-500"
            placeholder="Username"
            value={username}
            onChange={e => setUsername(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleLogin()}
          />

          <input
            type="password"
            className="mb-6 p-3 rounded-full bg-gray-100 text-black placeholder-gray-500 outline-none focus:ring-2 focus:ring-purple-500"
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleLogin()}
          />

          <button
            onClick={handleLogin}
            disabled={loading}
            className="bg-gradient-to-r from-purple-500 to-pink-500 text-white py-3 rounded-full hover:opacity-90 transition-all disabled:opacity-50"
          >
            {loading ? "Logging in..." : "LOGIN"}   {/* ? improved */}
          </button>

        </div>
      </div>
    </div>
  )
}