# proxy.py
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
import httpx

app = FastAPI()

# Key: allow your frontend page origin to make cross-origin requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # During development, allow all; change to specific origin in production
    allow_methods=["*"],
    allow_headers=["*"],
)

NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"

@app.post("/proxy/vision")
async def proxy_vision(request: Request):
    body = await request.json()
    # The frontend passes the API key in the request body (or you can read it from an environment variable)
    api_key = body.pop("_api_key", None)

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(NVIDIA_URL, json=body, headers=headers)

    return resp.json()
