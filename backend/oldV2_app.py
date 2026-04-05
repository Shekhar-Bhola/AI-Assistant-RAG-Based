from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pymongo import MongoClient
from qdrant_client import QdrantClient
from sentence_transformers import SentenceTransformer, CrossEncoder
import requests
import time
import json
import os
import logging

# -----------------------
# LOGGING
# -----------------------
logging.basicConfig(level=logging.INFO)

# -----------------------
# INIT
# -----------------------
app = FastAPI()

# -----------------------
# CORS
# -----------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://80.225.197.174:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -----------------------
# CONFIG
# -----------------------
OLLAMA_URL = "http://localhost:11434/api/generate"
MONGO_URI = "mongodb://localhost:27017"
COLLECTION = "company_knowledge"

# -----------------------
# CONNECTIONS
# -----------------------
try:
    mongo = MongoClient(MONGO_URI)
    db = mongo["rag_db"]
    logging.info("MongoDB connected")
except Exception as e:
    logging.error(f"Mongo error: {e}")

try:
    qdrant = QdrantClient(
        url="http://80.225.197.174:6333"
    )
    logging.info("Qdrant connected (URL mode)")
except Exception as e:
    logging.error(f"Qdrant error: {e}")

# -----------------------
# MODELS
# -----------------------
model = SentenceTransformer("all-MiniLM-L6-v2")

try:
    reranker = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")
    logging.info("Reranker loaded")
except:
    reranker = None
    logging.warning("Reranker disabled")

# -----------------------
# ?? LOGIN API (NEW)
# -----------------------
@app.post("/login")
def login(req: dict):
    username = req.get("username")
    password = req.get("password")

    if not username or not password:
        return {"success": False, "message": "Missing credentials"}

    user = db.users.find_one({
        "username": username,
        "password": password
    })

    if not user:
        return {"success": False, "message": "Invalid credentials"}

    return {
        "success": True,
        "user_id": str(user.get("user_id", username)),
        "username": user["username"]
    }

# -----------------------
# RETRIEVE CONTEXT
# -----------------------
def retrieve_context(query):
    try:
        query_vector = model.encode(query).tolist()

        response = qdrant.query_points(
            collection_name=COLLECTION,
            query=query_vector,
            limit=5
        )

        results = response.points if hasattr(response, "points") else []

        if not results:
            return ""

        chunks = []
        for r in results:
            payload = r.payload or {}
            text = payload.get("text", "")
            source = payload.get("source", "unknown")
            chunks.append(f"[Source: {source}]\n{text}")

        return "\n\n".join(chunks)

    except Exception as e:
        print("? Retrieval error:", e)
        return ""

# -----------------------
# CHAT HISTORY
# -----------------------
def get_recent_history(user_id, limit=3):
    try:
        chats = list(
            db.chats.find({"user_id": user_id}, {"_id": 0})
            .sort("timestamp", -1)
            .limit(limit)
        )

        history = ""
        for chat in reversed(chats):
            history += f"User: {chat['user_message']}\n"
            history += f"Assistant: {chat['assistant_message']}\n"

        return history

    except:
        return ""

# -----------------------
# GENERATE ANSWER
# -----------------------
def generate_answer(question, user_id):
    try:
        context = retrieve_context(question)

        if not context:
            return "I don't know based on available data."

        history = get_recent_history(user_id)

        prompt = f"""
You are a helpful AI assistant.

Use the context below to answer the user's question.
Do not use outside knowledge.

Conversation History:
{history}

Context:
{context}

Question:
{question}

Answer:
"""

        res = requests.post(
            OLLAMA_URL,
            json={
                "model": "mistral",
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0}
            },
            timeout=180
        )

        data = res.json()

        answer = (
            data.get("response") or
            data.get("message", {}).get("content") or
            ""
        ).strip()

        return answer or "I don't know based on available data."

    except Exception as e:
        logging.error(f"Generation error: {e}")
        return "Error generating response"

# -----------------------
# History API
# -----------------------

@app.get("/history/{user_id}")
def get_history(user_id: str):
    try:
        chats = list(
            db.chats.find({"user_id": user_id}, {"_id": 0})
            .sort("timestamp", -1)
        )

        grouped = {}

        for chat in chats:
            key = chat.get("session_id", "default")

            if key not in grouped:
                grouped[key] = []

            grouped[key].append(chat)

        result = []

        for session_id, msgs in grouped.items():
            title = msgs[0].get("title", msgs[0].get("user_message", "New Chat"))

            result.append({
                "session_id": session_id,
                "messages": msgs[::-1],
                "title": title   # ✅ ADD THIS
            })

        return {"history": result}

    except Exception as e:
        return {"history": []}

# -----------------------
# Delete API
# -----------------------

@app.delete("/delete/{user_id}/{session_id}")
def delete_chat(user_id: str, session_id: str):
    try:
        db.chats.delete_many({
            "user_id": user_id,
            "session_id": session_id
        })
        return {"status": "deleted"}
    except Exception as e:
        return {"error": str(e)}

# -----------------------
# Rename API
# -----------------------

@app.post("/rename")
def rename_chat(req: dict):
    try:
        user_id = req.get("user_id")
        session_id = req.get("session_id")
        title = req.get("title")

        db.chats.update_many(
            {"user_id": user_id, "session_id": session_id},
            {"$set": {"title": title}}
        )

        return {"status": "renamed"}

    except Exception as e:
        return {"error": str(e)}


# -----------------------
# CHAT API
# -----------------------
@app.post("/v1/chat/completions")
def chat(req: dict):
    print("?? USER_ID RECEIVED:", req.get("user_id")) 
    try:
        messages = req.get("messages", [])
        user_id = req.get("user_id", "default_user")
        stream = req.get("stream", False)

        if not messages:
            raise HTTPException(status_code=400, detail="No message")

        question = messages[-1]["content"]

        answer = generate_answer(question, user_id)

        # Save chat
        
        session_id = req.get("session_id", "default")

        # 🧠 check if this is first message of session
        existing = db.chats.find_one({
            "user_id": user_id,
            "session_id": session_id
        })

        title = existing.get("title") if existing else question  # first message = title

        db.chats.insert_one({
            "user_id": user_id,
            "session_id": session_id,
            "user_message": question,
            "assistant_message": answer,
            "timestamp": time.time(),
            "title": title   # ✅ NEW FIELD
        })

        if stream:
            def generator():
                for word in answer.split(" "):
                    yield f"data: {json.dumps({'choices':[{'delta':{'content':word + ' '}}]})}\n\n"
                    time.sleep(0.01)
                yield "data: [DONE]\n\n"

            return StreamingResponse(generator(), media_type="text/event-stream")

        return JSONResponse({
            "choices": [{
                "message": {"role": "assistant", "content": answer}
            }]
        })

    except Exception as e:
        logging.error(f"API error: {e}")
        raise HTTPException(status_code=500, detail="Internal error")