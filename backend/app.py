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

# Minimum relevance score to use retrieved context.
# Below this threshold, the query is treated as general conversation.
SCORE_THRESHOLD = 0.3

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
model = SentenceTransformer("BAAI/bge-small-en")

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
# Only returns context if similarity score is above SCORE_THRESHOLD.
# This prevents irrelevant chunks from polluting general conversation.
# -----------------------
def retrieve_context(query):
    try:
        query_vector = model.encode(query).tolist()

        response = qdrant.query_points(
            collection_name=COLLECTION,
            query=query_vector,
            limit=3,
            with_payload=True,
            score_threshold=SCORE_THRESHOLD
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
# BUILD PROMPT - WITH CONTEXT (Company knowledge query)
# Instructs the model to answer using retrieved company data.
# -----------------------
def build_rag_prompt(question, context, history):
    return f"""You are a smart, friendly and professional AI assistant for a company.
Your job is to help employees by answering their questions using the company knowledge base.

Guidelines:
- Be conversational, warm and helpful like a real assistant
- Give clear, well structured answers
- Use bullet points or numbered steps when explaining processes
- Keep answers concise but complete
- ONLY use information from the Company Knowledge Context below
- If the answer is not in the context, say: "I don't have that information in my knowledge base right now. Please contact your IT team or check the company portal."
- Never use outside knowledge or make up steps

Conversation History:
{history}

Company Knowledge Context:
{context}

User Question: {question}

Answer:"""

# -----------------------
# BUILD PROMPT - WITHOUT CONTEXT (General conversation)
# Used when no relevant company knowledge is found.
# The model responds naturally like a helpful assistant.
# -----------------------
def build_general_prompt(question, history):
    return f"""You are a smart, friendly and professional AI assistant for a company.
You help employees with their questions and day to day needs.

Guidelines:
- Be warm, natural and conversational like a real person
- Greet users back when they greet you
- For small talk, respond in a friendly and human way
- If someone asks something outside your company knowledge, let them know politely
- Keep responses short and natural for casual conversation
- Never be robotic or overly formal

Conversation History:
{history}

User: {question}
Answer:"""

# -----------------------
# GENERATE ANSWER - NON-STREAMING
# Decides which prompt to use based on whether context was found.
# -----------------------
def generate_answer(question, user_id):
    try:
        with ThreadPoolExecutor() as executor:
            f_context = executor.submit(retrieve_context, question)
            f_history = executor.submit(get_recent_history, user_id)
            context = f_context.result()
            history = f_history.result()

        if context:
            prompt = build_rag_prompt(question, context, history)
            temperature = 0
        else:
            prompt = build_general_prompt(question, history)
            temperature = 0.7

        res = requests.post(
            OLLAMA_URL,
            json={
                "model": "llama3.2:3b",
                "prompt": prompt,
                "stream": False,
                "options": {
                    "temperature": temperature,
                    "num_predict": 400,
                    "num_ctx": 2048,
                    "repeat_penalty": 1.1
                }
            },
            timeout=180
        )

        data = res.json()

        answer = (
            data.get("response") or
            data.get("message", {}).get("content") or
            ""
        ).strip()

        return answer or "I'm not sure about that. Could you rephrase your question?"

    except Exception as e:
        logging.error(f"Generation error: {e}")
        return "Sorry, I ran into an issue. Please try again."

# -----------------------
# GENERATE ANSWER - STREAMING
# Streams tokens to client immediately for fast perceived response.
# -----------------------
def generate_answer_stream(question, user_id):
    try:
        with ThreadPoolExecutor() as executor:
            f_context = executor.submit(retrieve_context, question)
            f_history = executor.submit(get_recent_history, user_id)
            context = f_context.result()
            history = f_history.result()

        if context:
            prompt = build_rag_prompt(question, context, history)
            temperature = 0
        else:
            prompt = build_general_prompt(question, history)
            temperature = 0.7

        res = requests.post(
            OLLAMA_URL,
            json={
                "model": "llama3.2:3b",
                "prompt": prompt,
                "stream": True,
                "options": {
                    "temperature": temperature,
                    "num_predict": 400,
                    "num_ctx": 2048,
                    "repeat_penalty": 1.1
                }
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
        yield "Sorry, I ran into an issue. Please try again."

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