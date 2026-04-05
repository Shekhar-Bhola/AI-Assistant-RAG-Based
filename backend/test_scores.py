from qdrant_client import QdrantClient
from sentence_transformers import SentenceTransformer

model = SentenceTransformer("all-MiniLM-L6-v2")
qdrant = QdrantClient(url="http://80.225.197.174:6333")

queries = [
    "How to install catia?",
    "How to install NX?",
    "Hello"
]

for query in queries:
    vector = model.encode(query).tolist()
    results = qdrant.query_points(
        collection_name="company_knowledge",
        query=vector,
        limit=3
    )
    print(f"Query: '{query}'")
    for r in results.points:
        print(f"  Score: {r.score:.3f} | Text: {r.payload.get('text','')[:80]}")
    print()
