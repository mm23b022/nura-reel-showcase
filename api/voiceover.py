import asyncio
import base64
import json
from http.server import BaseHTTPRequestHandler
import edge_tts


async def synth_mp3(text: str, voice: str, rate: str) -> bytes:
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    chunks = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio":
            chunks.append(chunk["data"])
    return b"".join(chunks)


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            body = json.loads(raw.decode("utf-8"))
            text = (body.get("text") or "").strip()
            voice = body.get("voice") or "en-IN-NeerjaExpressiveNeural"
            rate = body.get("rate") or "+6%"
            if not text:
                self._json(400, {"error": "Text is required"})
                return
            if len(text) > 3000:
                text = text[:3000]

            mp3_bytes = asyncio.run(synth_mp3(text, voice, rate))
            if not mp3_bytes:
                self._json(500, {"error": "No audio generated"})
                return

            b64 = base64.b64encode(mp3_bytes).decode("ascii")
            self._json(200, {
                "ok": True,
                "voice": voice,
                "rate": rate,
                "bytes": len(mp3_bytes),
                "audio_base64": b64,
                "mime": "audio/mpeg",
            })
        except Exception as e:
            self._json(500, {"error": str(e)})

    def _json(self, status: int, payload: dict):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
