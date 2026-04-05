import os
import uuid
from qdrant_client import QdrantClient
from sentence_transformers import SentenceTransformer
from pypdf import PdfReader

# -----------------------
# CONFIG
# -----------------------
QDRANT_URL = "http://80.225.197.174:6333"
COLLECTION = "company_knowledge"
EMBED_MODEL = "BAAI/bge-small-en"

DOCUMENTS_PATH = "./documents"   # folder

# -----------------------
# INIT
# -----------------------
qdrant = QdrantClient(url=QDRANT_URL)
model = SentenceTransformer(EMBED_MODEL)

# -----------------------
# CREATE COLLECTION
# -----------------------
def create_collection():
    collections = [c.name for c in qdrant.get_collections().collections]

    if COLLECTION not in collections:
        qdrant.create_collection(
            collection_name=COLLECTION,
            vectors_config={
                "size": 384,
                "distance": "Cosine"
            }
        )
        print("? Collection created")
    else:
        print("? Using existing collection")

# -----------------------
# CHUNKING
# -----------------------
def chunk_text(text, chunk_size=500, overlap=100):
    chunks = []
    start = 0

    while start < len(text):
        chunk = text[start:start + chunk_size]
        chunks.append(chunk)
        start += chunk_size - overlap

    return chunks

# -----------------------
# LOADERS
# -----------------------
def load_txt(filepath):
    with open(filepath, "r", encoding="utf-8") as f:
        return f.read()

def load_pdf(filepath):
    reader = PdfReader(filepath)
    text = ""

    for page in reader.pages:
        text += page.extract_text() + "\n"

    return text

# -----------------------
# FILE PROCESSOR
# -----------------------
def process_file(filepath):
    print(f"\n?? Processing: {filepath}")

    ext = filepath.split(".")[-1].lower()

    if ext == "txt":
        text = load_txt(filepath)
    elif ext == "pdf":
        text = load_pdf(filepath)
    else:
        print(f"? Unsupported file: {filepath}")
        return []

    chunks = chunk_text(text)

    print(f"?? Chunks: {len(chunks)}")

    points = []

    for chunk in chunks:
        vector = model.encode(chunk).tolist()

        points.append({
            "id": str(uuid.uuid4()),
            "vector": vector,
            "payload": {
                "text": chunk,
                "source": os.path.basename(filepath),
                "app": detect_app(filepath)
            }
        })

    return points

# -----------------------
# OPTIONAL: APP DETECTION
# -----------------------
def detect_app(filepath):
    name = filepath.lower()

    if "catia" in name:
        return "catia"
    elif "nx" in name:
        return "nx"
    elif "solidworks" in name:
        return "solidworks"
    else:
        return "general"

# -----------------------
# INGEST ALL FILES
# -----------------------
def ingest_all():
    create_collection()

    all_points = []

    for root, dirs, files in os.walk(DOCUMENTS_PATH):
        for file in files:
            filepath = os.path.join(root, file)

            points = process_file(filepath)
            all_points.extend(points)

    print(f"\n?? Total chunks: {len(all_points)}")

    # Upload in batches (important for scale)
    batch_size = 100

    for i in range(0, len(all_points), batch_size):
        batch = all_points[i:i + batch_size]

        qdrant.upsert(
            collection_name=COLLECTION,
            points=batch
        )

        print(f"? Uploaded batch {i//batch_size + 1}")

    print("?? Ingestion completed")

# -----------------------
# RUN
# -----------------------
if __name__ == "__main__":
    ingest_all()