const DIRECTOR_SYSTEM_PROMPT = `You are an autonomous Viral 9:16 Reels Creative Director, Character Animator, and Motion-Graphics Programmer.
Given ONLY a user prompt (and optional reference image), invent all inputs automatically and return ONLY valid JSON with:
{
  "brand": "SHORT_BRAND_NAME",
  "city": "City or Region",
  "brand_bug": "BRAND • TAG",
  "voice": "one of: gemini:Kore, gemini:Aoede, gemini:Puck, eleven:21m00Tcm4TlvDq8ikWAM, en-IN-PrabhatNeural, en-IN-NeerjaExpressiveNeural, en-US-AriaNeural (CRITICAL: For Tamil, Thanglish, or female/warm characters ALWAYS use gemini:Kore or gemini:Aoede; for male characters use gemini:Puck; NEVER choose ta-IN-PallaviNeural or ta-IN-ValluvarNeural because Gemini TTS sounds vastly more natural in Tamil.)",
  "referenceImagePrompt": "Detailed Pixar/3D-animated or cinematic 9:16 character & environment keyframe prompt for the main visual anchor — must specify exact character species/appearance, clothing, vehicle/setting, lighting (NO text/letters in image)",
  "omniVideoPrompt": "Detailed 10-second 9:16 animated video direction for Gemini Omni 1.2 Flash turning the reference image into a living animated scene where the character speaks/acts naturally to bring people safely to their destination and promote the brand, including camera motion, ambient audio, and character dialogue",
  "omniExtendPrompt": "Detailed 10-second continuation prompt extending the video seamlessly to the destination drop-off and upbeat brand CTA",
  "script": "6 to 7 vivid, conversational spoken sentences (~48 to 60 words total so narration lasts 17-20 seconds smoothly without awkward gaps). If Tamil is requested, write purely in natural spoken Tamil Unicode script (தமிழ்) using conversational everyday phrasing so Gemini TTS pronounces every word fluently.",
  "colors": {
    "asphalt_dark": "#hex",
    "forest_deep": "#hex",
    "nura_green": "#hex",
    "neon_lime": "#hex",
    "auto_amber": "#hex",
    "mint_surface": "#hex"
  },
  "scenes": [
    {
      "type": "hook | pain | reveal | proof | app | cta",
      "theme": "dark | emerald | forest | mint",
      "duration": 4.5,
      "effect": "rain | neon_glare | speed | sparkles | waves",
      "kicker": "SHORT TAG (MAX 20 CHARS)",
      "headline": "CONCISE 2-LINE\nHEADLINE (MAX 13 CHARS/LINE)",
      "subtext": "Short supporting badge (max 26 chars)",
      "badge": "Short CTA or tag (max 24 chars)",
      "visualPrompt": "Rich 9:16 scene illustration showing the EXACT same main character, outfit, auto/prop, passengers, and lighting for this beat of the story. NO text or watermarks.",
      "animCode": "Optional subtle translucent accents only (globalAlpha <= 0.25, NO opaque big circles or rectangles).",
      "items": [{"metric": "0%", "title": "Short title", "sub": "Short desc", "tag": "TAG"}],
      "pills": ["WORD 1", "WORD 2", "WORD 3"]
    }
  ]
}
Make sure there are exactly 4 rich scenes (4.5s - 5.5s each) matching the story arc: Hook -> Rescue/Action -> Smooth Journey -> Safe Arrival CTA.`;

function extractGeminiText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text;
  for (let i = (data?.steps || []).length - 1; i >= 0; i--) {
    const s = data.steps[i];
    if (s?.type === "model_output" || Array.isArray(s?.content)) {
      for (const item of s.content || []) {
        if (item?.type === "text" && item?.text) return item.text;
      }
    }
  }
  for (let i = (data?.outputs || []).length - 1; i >= 0; i--) {
    if (data.outputs[i]?.text) return data.outputs[i].text;
  }
  for (const p of data?.candidates?.[0]?.content?.parts || []) {
    if (p?.text) return p.text;
  }
  return "";
}

function extractGeminiImage(data) {
  if (data?.output_image?.data) return { b64: data.output_image.data, mime: data.output_image.mime_type || "image/png" };
  for (const s of data?.steps || []) {
    for (const item of s?.content || []) {
      if (item?.type === "image" && item?.data) return { b64: item.data, mime: item.mime_type || "image/png" };
    }
  }
  for (const out of data?.outputs || []) {
    if (out?.type === "image" && out?.data) return { b64: out.data, mime: out.mime_type || "image/png" };
  }
  for (const p of data?.candidates?.[0]?.content?.parts || []) {
    const id = p.inlineData || p.inline_data;
    if (id?.data) return { b64: id.data, mime: id.mimeType || id.mime_type || "image/png" };
  }
  return null;
}

function parseJsonSafe(raw) {
  const cleaned = String(raw || "").trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
  return JSON.parse(cleaned || "{}");
}

async function runGeminiJson(apiKey, promptText, imageBase64, openaiKey = "") {
  const inputBlocks = [{ type: "text", text: promptText }];
  if (imageBase64) inputBlocks.push({ type: "image", mime_type: "image/jpeg", data: imageBase64 });
  let lastErr = "Gemini planning failed";

  for (const model of ["gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(22000),
        body: JSON.stringify({
          model,
          input: inputBlocks,
          response_format: { type: "text", mime_type: "application/json" },
        }),
      });
      const d = await r.json();
      if (r.ok) {
        const txt = extractGeminiText(d);
        if (txt) return parseJsonSafe(txt);
      }
      if (d?.error?.message) lastErr = d.error.message;
    } catch (e) {
      lastErr = e?.message || lastErr;
    }
  }

  if (openaiKey) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      signal: AbortSignal.timeout(22000),
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: promptText }],
      }),
    });
    const d = await r.json();
    if (r.ok) return parseJsonSafe(d.choices?.[0]?.message?.content);
    if (d?.error?.message) lastErr = d.error.message;
  }

  throw new Error(lastErr);
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const { action, apiKey } = body;
    if (!apiKey) return res.status(400).json({ error: "API key is required" });

    if (action === "gemini_plan") {
      const { prompt, brand, city, script, imageBase64, openaiKey } = body;
      const fullText =
        `${DIRECTOR_SYSTEM_PROMPT}\n\nUser Prompt: ${prompt || "Create a viral 9:16 Reel"}\n` +
        `Optional Brand Hint: ${brand || "infer from prompt"}\n` +
        `Optional City Hint: ${city || "infer from prompt"}\n` +
        `Optional Existing Script: ${script || "write a fresh script"}`;
      return res.status(200).json({ ok: true, data: await runGeminiJson(apiKey, fullText, imageBase64, openaiKey) });
    }

    if (action === "followup_plan") {
      const { followup, currentConfig, provider = "gemini" } = body;
      const instruction =
        `${DIRECTOR_SYSTEM_PROMPT}\n\nYou are REVISING an existing Reel configuration based on the user's follow-up correction.\n` +
        `Preserve unchanged parts and apply ONLY the requested fixes.\n` +
        `Current Config JSON:\n${JSON.stringify(currentConfig)}\n\nUser Follow-Up Correction:\n${followup}`;

      if (provider === "gemini") {
        return res.status(200).json({ ok: true, data: await runGeminiJson(apiKey, instruction, null) });
      }
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: instruction }],
        }),
      });
      const d = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: d.error?.message || "OpenAI followup failed" });
      return res.status(200).json({ ok: true, data: parseJsonSafe(d.choices?.[0]?.message?.content) });
    }

    if (action === "openai_plan") {
      const { prompt, brand, city, script } = body;
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: DIRECTOR_SYSTEM_PROMPT },
            { role: "user", content: `User Prompt: ${prompt}\nBrand: ${brand || "infer"}\nCity: ${city || "infer"}\nScript: ${script || "fresh"}` },
          ],
        }),
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data.error?.message || "OpenAI plan error" });
      return res.status(200).json({ ok: true, data: parseJsonSafe(data.choices?.[0]?.message?.content) });
    }

    if (action === "generate_image") {
      const { provider = "gemini", openaiKey, visualPrompt } = body;
      if (!visualPrompt) return res.status(400).json({ error: "visualPrompt required" });
      const fullPrompt = `${visualPrompt}. Vertical 9:16 composition, rich cinematic Pixar-grade 3D or editorial lighting, absolutely no text, letters, or watermarks.`;
      const errors = [];

      // 1. Try Gemini image models first when requested
      if (provider === "gemini" && apiKey) {
        for (const model of ["gemini-nano-banana-2.1", "gemini-3.1-flash-image", "gemini-2.5-flash-image", "gemini-3.1-flash-lite-image"]) {
          try {
            const r1 = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              body: JSON.stringify({
                model, input: fullPrompt,
                response_format: { type: "image", aspect_ratio: "9:16", image_size: "1K" },
              }),
            });
            const d1 = await r1.json();
            const img1 = r1.ok ? extractGeminiImage(d1) : null;
            if (img1) return res.status(200).json({ ok: true, image_base64: img1.b64, mime: img1.mime, model });
            if (d1?.error?.message) errors.push(`${model}: ${d1.error.message}`);
          } catch (e) { errors.push(`${model}: ${e.message}`); }
        }
      }

      // 2. Automatic OpenAI fallback (gpt-image-1 -> dall-e-3) if openaiKey or provider === "openai"
      const oaiKey = openaiKey || (provider === "openai" ? apiKey : "");
      if (oaiKey) {
        for (const spec of [
          { model: "gpt-image-1", body: { model: "gpt-image-1", prompt: fullPrompt, size: "1024x1536" } },
          { model: "dall-e-3", body: { model: "dall-e-3", prompt: fullPrompt, size: "1024x1792", response_format: "b64_json" } },
        ]) {
          try {
            const r1 = await fetch("https://api.openai.com/v1/images/generations", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${oaiKey}` },
              body: JSON.stringify(spec.body),
            });
            const d1 = await r1.json();
            if (r1.ok && d1?.data?.[0]?.b64_json) {
              return res.status(200).json({
                ok: true,
                image_base64: d1.data[0].b64_json,
                mime: "image/png",
                model: spec.model,
                note: errors.length ? `Gemini quota/limit fallback -> ${spec.model}` : undefined,
              });
            }
            if (d1?.error?.message) errors.push(`${spec.model}: ${d1.error.message}`);
          } catch (e) { errors.push(`${spec.model}: ${e.message}`); }
        }
      }

      // 3. Free zero-quota Flux fallback (Pollinations) if Gemini Free Tier & OpenAI billing are exhausted
      try {
        const enc = encodeURIComponent(fullPrompt.slice(0, 420));
        const seed = Math.floor(Math.random() * 999999);
        const pr = await fetch(`https://image.pollinations.ai/prompt/${enc}?width=768&height=1344&nologo=true&seed=${seed}`, {
          signal: AbortSignal.timeout(25000),
        });
        if (pr.ok) {
          const ct = pr.headers.get("content-type") || "image/jpeg";
          if (ct.startsWith("image/")) {
            const arr = Buffer.from(await pr.arrayBuffer());
            if (arr.length > 5000) {
              return res.status(200).json({
                ok: true,
                image_base64: arr.toString("base64"),
                mime: ct.split(";")[0],
                model: "pollinations-flux-free",
                note: errors.length ? `API Free-Tier limit fallback -> Pollinations Flux (${errors[0].slice(0, 70)})` : undefined,
              });
            }
          }
        }
      } catch (e) { errors.push(`pollinations: ${e.message}`); }

      return res.status(500).json({ error: errors[0] || "All image providers failed" });
    }

    if (action === "openai_whisper") {
      const { audioBase64, filename = "voiceover.mp3", mime = "audio/mpeg" } = body;
      if (!audioBase64) return res.status(400).json({ error: "audioBase64 required" });
      const buf = Buffer.from(audioBase64, "base64");
      const form = new FormData();
      form.append("file", new Blob([buf], { type: mime }), filename);
      form.append("model", "whisper-1");
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form,
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data.error?.message || "Whisper error" });
      return res.status(200).json({
        ok: true,
        text: data.text,
        words: (data.words || []).map((w) => ({ word: w.word, start: Number(w.start.toFixed(2)), end: Number(w.end.toFixed(2)) })),
      });
    }

    if (action === "elevenlabs_tts") {
      const { text, voiceId = "21m00Tcm4TlvDq8ikWAM" } = body;
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "xi-api-key": apiKey },
        body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
      });
      if (!r.ok) return res.status(r.status).json({ error: (await r.text()) || "ElevenLabs error" });
      const arr = Buffer.from(await r.arrayBuffer());
      return res.status(200).json({ ok: true, audio_base64: arr.toString("base64"), mime: "audio/mpeg" });
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (err) {
    console.error("API error:", err);
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
