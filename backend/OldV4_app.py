from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pymongo import MongoClient
from qdrant_client import QdrantClient
from sentence_transformers import SentenceTransformer, CrossEncoder
from concurrent.futures import ThreadPoolExecutor
import requests
import time
import json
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
    qdrant = QdrantClient(url="http://80.225.197.174:6333")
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
# LOGIN API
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
# Reduced limit from 5 to 3 - smaller prompt = faster generation
# -----------------------
def retrieve_context(query):
    try:
        query_vector = model.encode(query).tolist()

        response = qdrant.query_points(
            collection_name=COLLECTION,
            query=query_vector,
            limit=3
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
        logging.error(f"Retrieval error: {e}")
        return ""

# -----------------------
# CHAT HISTORY
# Reduced limit from 3 to 2 - smaller prompt = faster generation
# -----------------------
def get_recent_history(user_id, limit=2):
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
# BUILD PROMPT
# Shared helper used by both streaming and non-streaming paths
# -----------------------
def build_prompt(question, context, history):
    return f"""You are a helpful AI assistant.

Use the context below to answer the user's question.
Do not use outside knowledge.

Conversation History:
{history}

Context:
{context}

Question:
{question}

Answer:"""

# -----------------------
# GENERATE ANSWER - NON-STREAMING
# Parallel retrieval + history fetch using ThreadPoolExecutor
# -----------------------
def generate_answer(question, user_id):
    try:
        with ThreadPoolExecutor() as executor:
            f_context = executor.submit(retrieve_context, question)
            f_history = executor.submit(get_recent_history, user_id)
            context = f_context.result()
            history = f_history.result()

        if not context:
            return "I don't know based on available data."

        prompt = build_prompt(question, context, history)

        res = requests.post(
            OLLAMA_URL,
            json={
                "model": "llama3.2:3b",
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
# GENERATE ANSWER - STREAMING
# True token-by-token streaming from Ollama
# Users see first word in ~1 second instead of waiting for full response
# -----------------------
def generate_answer_stream(question, user_id):
    try:
        with ThreadPoolExecutor() as executor:
            f_context = executor.submit(retrieve_context, question)
            f_history = executor.submit(get_recent_history, user_id)
            context = f_context.result()
            history = f_history.result()

        if not context:
            yield "I don't know based on available data."
            return

        prompt = build_prompt(question, context, history)

        res = requests.post(
            OLLAMA_URL,
            json={
                "model": "mistral",
                "prompt": prompt,
                "stream": True,
                "options": {"temperature": 0}
            },
            stream=True,
            timeout=180
        )

        for line in res.iter_lines():
            if line:
                try:
                    data = json.loads(line)
                    token = data.get("response", "")
                    yield token
                    if data.get("done"):
                        break
                except json.JSONDecodeError:
                    continue

    except Exception as e:
        logging.error(f"Streaming generation error: {e}")
        yield "Error generating response"

# -----------------------
# HISTORY API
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
                "title": title
            })

        return {"history": result}

    except Exception as e:
        return {"history": []}

# -----------------------
# DELETE API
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
# RENAME API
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
# True streaming path using generate_answer_stream()
# DB save happens after full response is assembled
# -----------------------
@app.post("/v1/chat/completions")
def chat(req: dict):
    logging.info(f"USER_ID RECEIVED: {req.get('user_id')}")
    try:
        messages = req.get("messages", [])
        user_id = req.get("user_id", "default_user")
        stream = req.get("stream", False)
        session_id = req.get("session_id", "default")

        if not messages:
            raise HTTPException(status_code=400, detail="No message")

        question = messages[-1]["content"]

        existing = db.chats.find_one({
            "user_id": user_id,
            "session_id": session_id
        })
        title = existing.get("title") if existing else question

        # STREAMING PATH
        if stream:
            def streaming_generator():
                full_answer_parts = []

                for token in generate_answer_stream(question, user_id):
                    full_answer_parts.append(token)
                    yield f"data: {json.dumps({'choices': [{'delta': {'content': token}}]})}\n\n"

                yield "data: [DONE]\n\n"

                full_answer = "".join(full_answer_parts)
                try:
                    db.chats.insert_one({
                        "user_id": user_id,
                        "session_id": session_id,
                        "user_message": question,
                        "assistant_message": full_answer,
                        "timestamp": time.time(),
                        "title": title
                    })
                except Exception as db_err:
                    logging.error(f"DB save error after stream: {db_err}")

            return StreamingResponse(streaming_generator(), media_type="text/event-stream")

        # NON-STREAMING PATH
        answer = generate_answer(question, user_id)

        db.chats.insert_one({
            "user_id": user_id,
            "session_id": session_id,
            "user_message": question,
            "assistant_message": answer,
            "timestamp": time.time(),
            "title": title
        })

        return JSONResponse({
            "choices": [{
                "message": {"role": "assistant", "content": answer}
            }]
        })

    except Exception as e:
        logging.error(f"API error: {e}")
        raise HTTPException(status_code=500, detail="Internal error")






























































































































































































































































































































































































































