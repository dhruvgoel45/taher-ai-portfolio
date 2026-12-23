import json
import os
import warnings
from pathlib import Path
from dotenv import load_dotenv
from pydantic import Field
from crewai.tools import tool

# Load environment variables
load_dotenv(override=True)

url = os.getenv("QDRANT_URL")
api_key = os.getenv("QDRANT_API_KEY")
google_api_key = os.getenv("GOOGLE_API_KEY")

_retriever_ready = False
retriever = None
_KNOWLEDGE_DIR = Path(__file__).resolve().parent.parent / "knowledge"


def _init_retriever():
    global _retriever_ready, retriever
    if _retriever_ready and retriever is not None:
        return True
    if not all([url, api_key, google_api_key]):
        return False
    try:
        from langchain_qdrant import QdrantVectorStore
        from langchain_google_genai import GoogleGenerativeAIEmbeddings
        from qdrant_client import QdrantClient

        embeddings = GoogleGenerativeAIEmbeddings(
            model="models/gemini-embedding-001",
            task_type="semantic_similarity",
            google_api_key=google_api_key,
        )
        qdrant_client = QdrantClient(
            url=url,
            api_key=api_key,
            prefer_grpc=False,
            check_compatibility=False,
            timeout=15,
        )
        vector_store = QdrantVectorStore(
            client=qdrant_client,
            collection_name="portfolio_data",
            embedding=embeddings,
        )
        retriever = vector_store.as_retriever(search_kwargs={"k": 8})
        _retriever_ready = True
        return True
    except Exception as e:
        warnings.warn(f"Retriever initialisation failed: {e}", stacklevel=2)
        return False


def _local_knowledge_fallback(query: str) -> str:
    """Search local JSON knowledge files when Qdrant is unreachable."""
    sections = []
    q_terms = {w.lower() for w in query.split() if len(w) > 2}

    for filename in ("general_data.json", "experiences.json", "projects.json"):
        path = _KNOWLEDGE_DIR / filename
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue

        if filename == "projects.json" and "projects" in data:
            items = [
                f"- {p.get('serviceName')}: Tools={', '.join(p.get('tools', []))}, Link={p.get('link')}"
                for p in data["projects"]
            ]
            sections.append("Projects:\n" + "\n".join(items))
        elif filename == "experiences.json" and "experiences" in data:
            items = [
                f"- {e.get('position')} at {e.get('company')} ({e.get('duration')}): {e.get('description')} Tools: {', '.join(e.get('tools', []))}"
                for e in data["experiences"]
            ]
            sections.append("Experiences:\n" + "\n".join(items))
        elif filename == "general_data.json":
            if any(t in q_terms for t in ("project", "projects", "work", "repo", "repos")):
                continue
            sections.append("General Info:\n" + json.dumps(data, indent=2))

    if not sections:
        for filename in ("general_data.json", "experiences.json", "projects.json"):
            path = _KNOWLEDGE_DIR / filename
            if path.exists():
                sections.append(f"{filename}:\n" + path.read_text(encoding="utf-8"))

    return "\n\n".join(sections) if sections else "No portfolio knowledge files found."


# Attempt eager init on startup, but never block boot if Qdrant is sleeping
_init_retriever()


@tool
def general_info_retriever(query: str = Field(
    description="A query about general information about Dhruv Goel (use affirmative form, e.g., 'Dhruv's work experience' instead of 'What is Dhruv's work experience?')"
)) -> str:
    """
    Uses semantic search to retrieve responses for static questions about general information about Dhruv Goel.

    Args:
        query (str): The query to perform. Use the affirmative form rather than a question.

    Returns:
        str: A string containing retrieved document snippets and metadata relevant to the query.
    """
    if not query or not isinstance(query, str):
        raise ValueError("Query must be a non-empty string")

    if _init_retriever() and retriever is not None:
        try:
            docs = retriever.invoke(query)
            if docs:
                result = "\nAccurate documents:\n"
                for i, doc in enumerate(docs, 1):
                    result += f"\n===== Document {i} =====\n"
                    result += f"Content: {doc.page_content}\n"
                    result += f"Metadata: {doc.metadata}\n"
                return result
        except Exception as e:
            warnings.warn(f"Qdrant retrieval failed, using local fallback: {e}", stacklevel=2)

    return _local_knowledge_fallback(query)
