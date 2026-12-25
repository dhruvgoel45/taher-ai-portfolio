from fastapi import FastAPI, HTTPException, Request, Response, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pathlib import Path
import os
import traceback
from dotenv import load_dotenv
import uuid
from fastapi.responses import ORJSONResponse
import tempfile
import wave
import io
import re

load_dotenv(override=True)
os.environ.setdefault("GEMINI_API_KEY", os.getenv("GOOGLE_API_KEY", ""))
os.environ.setdefault("MEM0_API_KEY", os.getenv("MEM0_API_KEY", ""))
os.environ['GRPC_ENABLE_FORK_SUPPORT'] = '0'
os.environ['GRPC_POLL_STRATEGY'] = 'epoll1'

from utils.base_models import ChatRequest, ChatResponse
from admin_portal import router as admin_router
from crewai import Crew, Process
from utils.agents import all_repos_agent, about_repo_agent, agent_manager, general_agent ,agent_sender
from utils.tasks import task_manager
from utils.memory import get_first_10_memories
from mem0 import MemoryClient
from utils.model import  planner



try:
    client = MemoryClient()
except Exception as _mem0_err:
    import warnings
    warnings.warn(f"Mem0 client init failed (placeholder key?): {_mem0_err}")
    client = None
# agentops.init(api_key=os.getenv("AGENTOPS_API_KEY"), default_tags=["Portfolio-Chatbot"] ,skip_auto_end_session=True)


app = FastAPI(
    title="Portfolio Chatbot API",
    description="API for Dhruv Goel's Portfolio Chatbot",
    version="1.5.0",
    default_response_class=ORJSONResponse
)

default_origins = [
    "https://www.0thman.me",
    "http://localhost:8500",
    "http://127.0.0.1:8500",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
# Extra origins can be supplied as a comma-separated list in ALLOWED_ORIGINS.
# Example: ALLOWED_ORIGINS="http://13.203.159.106:8500,https://your-domain.com"
allowed_origins = default_origins + [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Set-Cookie"],
)

# Admin portal: /login auth, job application tracker, Overleaf resume bridge.
app.include_router(admin_router)


crew = Crew(
    agents=[all_repos_agent, about_repo_agent, general_agent, agent_sender, agent_manager],
    tasks=[task_manager],
    process=Process.sequential,
    verbose=True,
    # manager_llm=llm,
    # manager_agent=agent_manager,
    # output_log_file="./logs/logs.json",
    # planning=True,
    # planning_llm=planner,
)

def _extract_crew_response(crew_response) -> str:
    if getattr(crew_response, "pydantic", None) and getattr(crew_response.pydantic, "response", None):
        return str(crew_response.pydantic.response).strip()
    if getattr(crew_response, "json_dict", None) and "response" in crew_response.json_dict:
        return str(crew_response.json_dict["response"]).strip()
    try:
        return str(crew_response["response"]).strip()
    except Exception:
        return str(getattr(crew_response, "raw", crew_response)).strip()

def _normalize_short_phrase(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z\s]", " ", text.lower())).strip()

def is_greeting(text: str) -> bool:
    # Match only real greeting-only messages so questions like "Hi, what has Dhruv built?" still reach the assistant.
    cleaned = _normalize_short_phrase(text)
    if not cleaned:
        return False
    return bool(re.fullmatch(
        r"(hi|hello|hey|good morning|good afternoon|good evening|salam|marhaba|marhba)( there)?( dhruv)?( goel)?",
        cleaned,
    ))

def is_goodbye(text: str) -> bool:
    cleaned = _normalize_short_phrase(text)
    if not cleaned:
        return False
    return bool(re.fullmatch(
        r"(bye|goodbye|see you|see ya|see you soon|bslama|beslama|au revoir|good night)( for now)?( dhruv)?",
        cleaned,
    ))

@app.get("/health")
async def health_check():
    return {"message": "fen a 3chiri hh"}

@app.post("/chat", response_model=ChatResponse)
async def chat_endpoint(request: Request, chat_request: ChatRequest, response: Response):
    try:
        if is_greeting(chat_request.question):
            return ChatResponse(
                response=(
                    "Hi — I'm Dhruv's Portfolio Assistant. I can tell you about Dhruv's experience, "
                    "projects, technical skills, and background, or help you get in touch with him. "
                    "What would you like to know?"
                )
            )
        
        if is_goodbye(chat_request.question):
            return ChatResponse(
                response=(
                    "Thanks for stopping by! I'm Dhruv's Portfolio Assistant — feel free to come back "
                    "anytime with questions about Dhruv's work, or reach out to him directly through the Contact section."
                )
            )

        # print("h1")
        user_id = request.cookies.get("user_id")
        # print("this  is :")
        # print(user_id)
        # print("h2")

        if not user_id:
                    user_id = str(uuid.uuid4())
                    is_https = request.url.scheme == "https"
                    response.set_cookie(
                        key="user_id",
                        value=user_id,
                        httponly=True,
                        max_age=259200,  # 3 days
                        path="/",
                        samesite="none" if is_https else "lax",
                        secure=is_https,
                    )
        else:
            pass

        try:
            all_memories = client.get_all(filters={"user_id": user_id}, output_format="v1.1") if client else []
        except Exception as mem_err:
            print(f"Mem0 get_all warning: {mem_err}")
            all_memories = []

        memory = get_first_10_memories(all_memories)
        crew_response = await crew.kickoff_async(inputs={
            "question": chat_request.question,
            "chat_history": memory,
        })

        resp = _extract_crew_response(crew_response)
        messages = [
            {"role": "user", "content": chat_request.question},
            {"role": "assistant", "content": resp}
        ]
        
        if client:
            try:
                client.add(messages, user_id=user_id, output_format="v1.1")
            except Exception as mem_err:
                print(f"Mem0 add warning: {mem_err}")

        return ChatResponse(response=resp)

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/voice-chat", response_model=ChatResponse)
async def voice_chat_endpoint(request: Request, response: Response, audio_file: UploadFile = File(...)):
    try:
        if not audio_file.content_type.startswith('audio/'):
            raise HTTPException(status_code=400, detail="File must be an audio file")
        
        audio_content = await audio_file.read()
        
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as temp_file:
                temp_file.write(audio_content)
                temp_file_path = temp_file.name
            
            try:
                with wave.open(temp_file_path, 'r') as wav_file:
                    frames = wav_file.getnframes()
                    rate = wav_file.getframerate()
                    duration_seconds = frames / rate
            except wave.Error:
                file_size = len(audio_content)
                estimated_duration = file_size / (44100 * 2)  
                duration_seconds = estimated_duration
            
            os.unlink(temp_file_path)
            
            if duration_seconds > 60:
                return ChatResponse(
                    response=(
                        "Your voice note is longer than one minute. Please keep it under 60 seconds "
                        "and I'll be glad to help with your question about Dhruv."
                    ),
                )
            
        except Exception as duration_error:
            print(f"Could not determine audio duration: {duration_error}")
        
        user_id = request.cookies.get("user_id")
        if not user_id:
            user_id = str(uuid.uuid4())
            is_https = request.url.scheme == "https"
            response.set_cookie(
                key="user_id",
                value=user_id,
                httponly=True,
                max_age=259200,  # 3 days
                path="/",
                samesite="none" if is_https else "lax",
                secure=is_https
            )
        
        audios_dir = "audios"
        os.makedirs(audios_dir, exist_ok=True)
        
        audio_file_path = os.path.join(audios_dir, f"{user_id}.wav")
        
        with open(audio_file_path, "wb") as f:
            f.write(audio_content)
        
        try:
            try:
                all_memories = client.get_all(filters={"user_id": user_id}, output_format="v1.1") if client else []
            except Exception as mem_err:
                print(f"Mem0 get_all warning: {mem_err}")
                all_memories = []
            memory = get_first_10_memories(all_memories)
            
            crew_response = await crew.kickoff_async(inputs={
                "question": audio_file_path,
                "chat_history": memory,
            })
            
            resp = _extract_crew_response(crew_response)
            
            messages = [
                {"role": "user", "content": f"User sent a voice message using voice tool. Audio path: {audio_file_path}"},
                {"role": "assistant", "content": resp}
            ]
            
            if client:
                client.add(messages, user_id=user_id, output_format="v1.1")
            
            return ChatResponse(response=resp)
            
        finally:
            # Always clean up the audio file
            if os.path.exists(audio_file_path):
                os.unlink(audio_file_path)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/chat-history/{user_id}")
async def get_chat_history(user_id: str):
    try:
        if not client:
            return {"history": []}
        all_memories = client.get_all(filters={"user_id": user_id}, output_format="v1.1")
        return {"history": all_memories}
    except Exception as e:
        print(e)
        raise HTTPException(status_code=500, detail=str(e))
    

# ── Serve the built React frontend from the repo-root dist/ folder ────────
# Works both via `python api.py` and via `uvicorn api:app` / systemd.
def _resolve_frontend_dist() -> Path:
    env_dir = os.getenv("FRONTEND_DIST")
    if env_dir:
        return Path(env_dir).expanduser().resolve()
    return Path(__file__).resolve().parent.parent / "dist"


FRONTEND_DIST = _resolve_frontend_dist()

if FRONTEND_DIST.exists():
    # Static assets (JS/CSS chunks) live under /assets
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="static-assets")

    # Catch-all: serve files or index.html for non-API routes (React Router)
    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        candidate = (FRONTEND_DIST / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST)
        except ValueError:
            return FileResponse(str(FRONTEND_DIST / "index.html"))
        if candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8500"))
    uvicorn.run(app, host="0.0.0.0", port=port)
