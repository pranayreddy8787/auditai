import os
from typing import Optional

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


def is_gemini_configured() -> bool:
    return bool(GEMINI_API_KEY)


def generate_with_gemini(system_instruction: str, user_prompt: str) -> Optional[str]:
    """
    Calls Google Gemini API when GEMINI_API_KEY is configured.
    Returns None when unconfigured so callers fall back to clearly-labeled Demo Mode.
    """
    if not GEMINI_API_KEY:
        return None
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=GEMINI_API_KEY)
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.15,
            ),
        )
        return response.text
    except Exception:
        return None
