import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# -----------------------
# CORE SERVICES
# -----------------------

OLLAMA_URL = os.getenv(
    "OLLAMA_URL",
    "http://localhost:11434/api/generate"
)

MONGO_URI = os.getenv(
    "MONGO_URI",
    "mongodb://localhost:27017"
)

QDRANT_HOST = os.getenv(
    "QDRANT_HOST",
    "localhost"
)

QDRANT_PORT = int(os.getenv(
    "QDRANT_PORT",
    6333
))

REDIS_HOST = os.getenv(
    "REDIS_HOST",
    "localhost"
)

REDIS_PORT = int(os.getenv(
    "REDIS_PORT",
    6379
))

# -----------------------
# VECTOR DB
# -----------------------

VECTOR_COLLECTION = os.getenv(
    "VECTOR_COLLECTION",
    "company_knowledge"
)

VECTOR_SIZE = int(os.getenv(
    "VECTOR_SIZE",
    384   # MiniLM default
))

# -----------------------
# EMBEDDING MODEL
# -----------------------

EMBEDDING_MODEL = os.getenv(
    "EMBEDDING_MODEL",
    "all-MiniLM-L6-v2"
)

# -----------------------
# DOCUMENTS
# -----------------------

DOCUMENT_PATH = os.getenv(
    "DOCUMENT_PATH",
    "./documents"
)

# -----------------------
# CHUNKING
# -----------------------

CHUNK_SIZE = int(os.getenv(
    "CHUNK_SIZE",
    500
))

CHUNK_OVERLAP = int(os.getenv(
    "CHUNK_OVERLAP",
    50
))