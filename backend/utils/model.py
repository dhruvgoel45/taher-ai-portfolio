import os
from dotenv import load_dotenv

load_dotenv()

# litellm reads GEMINI_API_KEY for `gemini/...` models.
if os.getenv("GOOGLE_API_KEY") and not os.getenv("GEMINI_API_KEY"):
    os.environ["GEMINI_API_KEY"] = os.getenv("GOOGLE_API_KEY")

from crewai import LLM
# from langchain_google_genai import GoogleGenerativeAI
# import os

llm=LLM(
        model="gemini/gemini-3.5-flash-lite",
        temperature=0,
        verbose=True,    
        )
planner=LLM(
        model="gemini/gemini-3.5-flash-lite",
        temperature=0,
        verbose=True,    
        )

# llm_lang = GoogleGenerativeAI(
#     model="gemini-2.0-flash",
#     temperature=0,
#     google_api_key=os.getenv("GOOGLE_API_KEY_2"),
# )
