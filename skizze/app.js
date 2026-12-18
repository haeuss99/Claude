"use strict";

// ---------- Konstanten ----------
const SIZES = { "1:1": [1024, 1024], "3:2": [1536, 1024], "2:3": [1024, 1536] };
const OPENAI_SIZES = { "1:1": "1024x1024", "3:2": "1536x1024", "2:3": "1024x1536" };
const DEFAULT_MODELS = { gemini: "gemini-2.5-flash-image", openai: "gpt-image-1", drawthings: "" };
const ON_MAC_SERVER = !location.hostname.endsWith("github.io");
const PROVIDER_HINTS = {
  gemini: "Schlüssel gibt es kostenlos unter aistudio.google.com → „Get API key“.",
  openai: "Schlüssel unter platform.openai.com → API keys (kostenpflichtig, Organisation muss verifiziert sein).",
  drawthings: "Rechnet lokal auf dem Mac, kein Schlüssel nötig. Die App muss dafür über server.py auf dem Mac geöffnet sein. " +
    "Modell leer lassen = das in Draw Things gewählte Modell (sowie dessen Schritte, Sampler usw.). " +
    "Was du gezeichnet hast, erkennt vorher ein Modell mit Bildverständnis: LM Studio oder Ollama (lokal auf dem Mac) oder Gemini Flash (Schlüssel nötig).",
};

const RECOGNIZE_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_OLLAMA_MODEL = "llama3.2-vision";

const DT_NEGATIVE =
  "drawing, sketch, lineart, line art, pencil, outline, cartoon, illustration, painting, anime, 3d render, " +
  "text, watermark, signature, border, frame, white background, blurry, lowres, deformed";

const BASE_PROMPT =
  "The attached image is a simple hand-drawn sketch made with a pencil on a tablet. " +
  "First recognize what the sketch depicts (for example a rose, a cat, a car, a house). " +
  "Then reply with one short German sentence naming what you recognized, starting with \"Erkannt:\". " +
  "Then generate a brand-new, real photograph of that subject, as a professional photographer would shoot it. " +
  "The output must look like a genuine camera photo: real materials, natural textures, realistic light and shadows, depth of field. " +
  "It must NOT look like a drawing: no sketch lines, no outlines, no pencil strokes, no paper, no white drawing background, no text, no watermark, no border. ";

const FIDELITY = {
  free: "Treat the sketch only as an idea of the subject. Choose an attractive, natural composition and background yourself.",
  layout: "Keep roughly the same composition: subject position, size, viewing angle and arrangement as in the sketch, but replace everything with real photographic content and a fitting real background.",
};

const STYLES = {
  photo: "Shot on a full-frame camera with a 35mm lens, natural light, high detail.",
  landscape: "Landscape photography, wide-angle lens, golden hour light, deep depth of field, rich natural colors.",
  portrait: "Portrait photography, 85mm lens at f/1.8, soft window light, shallow depth of field, natural skin texture.",
  product: "Studio product photography, softbox lighting, clean seamless background, crisp reflections, commercial quality.",
  architecture: "Architectural photography, tilt-shift lens, straight verticals, even daylight, sharp details.",
  macro: "Macro photography, 100mm macro lens, extremely shallow depth of field, fine textures.",
  night: "Night photography, long exposure on a tripod, light trails, deep blue hour sky, low noise.",
  bw: "Black-and-white film photography, Ilford HP5 grain, strong contrast, classic darkroom look.",
};

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $("sketch");
const ctx = canvas.getContext("2d");
const wrap = $("canvasWrap");

// ---------- Zustand ----------
const state = {
  tool: "pen",
  color: "#111111",
  size: 5,
  aspect: "3:2",
  strokes: [],
  redo: [],
  current: null,
  activePointer: null,
  results: [],
  activeResult: -1,
  busy: false,
};

// ---------- Einstellungen ----------
const settings = {
  get provider() { return localStorage.getItem("skizze.provider") || (ON_MAC_SERVER ? "drawthings" : "gemini"); },
  set provider(v) { localStorage.setItem("skizze.provider", v); },
  key(p) { return localStorage.getItem("skizze.key." + p) || ""; },
  setKey(p, v) { localStorage.setItem("skizze.key." + p, v); },
  model(p) { return localStorage.getItem("skizze.model." + p) || DEFAULT_MODELS[p]; },
  get recognizer() { return localStorage.getItem("skizze.recognizer") || "lmstudio"; },
  get lmstudioModel() { return localStorage.getItem("skizze.lmstudioModel") || ""; },
  set lmstudioModel(v) { localStorage.setItem("skizze.lmstudioModel", v); },
  set recognizer(v) { localStorage.setItem("skizze.recognizer", v); },
  get ollamaModel() { return localStorage.getItem("skizze.ollamaModel") || DEFAULT_OLLAMA_MODEL; },
  set ollamaModel(v) { localStorage.setItem("skizze.ollamaModel", v || DEFAULT_OLLAMA_MODEL); },
  setModel(p, v) { localStorage.setItem("skizze.model." + p, v || DEFAULT_MODELS[p]); },
};

// ---------- Canvas-Größe ----------
function setAspect(aspect) {
  state.aspect = aspect;
  const [w, h] = SIZES[aspect];
  canvas.width = w;
  canvas.height = h;
  fitCanvas();
  redraw();
}

function fitCanvas() {
  const [w, h] = SIZES[state.aspect];
  const maxW = wrap.parentElement.clientWidth - 24; // Padding der Pane
  const maxH = window.innerHeight * 0.62;
  const scale = Math.min(maxW / w, maxH / h);
  wrap.style.width = Math.floor(w * scale) + "px";
  wrap.style.height = Math.floor(h * scale) + "px";
  wrap.style.margin = "0 auto";
}

// ---------- Zeichnen ----------
function lineWidth(stroke, p) {
  if (stroke.tool === "eraser") return stroke.size * 3;
  return stroke.size * (0.3 + 1.0 * p);
}

function drawSegment(stroke, a, b) {
  ctx.strokeStyle = stroke.tool === "eraser" ? "#ffffff" : stroke.color;
  ctx.lineWidth = lineWidth(stroke, (a.p + b.p) / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawStroke(stroke) {
  const pts = stroke.points;
  if (pts.length === 1) {
    drawSegment(stroke, pts[0], pts[0]);
    return;
  }
  for (let i = 1; i < pts.length; i++) drawSegment(stroke, pts[i - 1], pts[i]);
}

function redraw() {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  state.strokes.forEach(drawStroke);
}

function toPoint(e) {
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) * canvas.width) / r.width;
  const y = ((e.clientY - r.top) * canvas.height) / r.height;
  // Maus/Finger liefern keinen echten Druck → mittlerer Wert
  const p = e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, p: Math.round(p * 100) / 100 };
}

canvas.addEventListener("pointerdown", (e) => {
  if ($("penOnly").checked && e.pointerType === "touch") return; // Handballen ignorieren
  if (state.activePointer !== null) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  state.activePointer = e.pointerId;
  const r = canvas.getBoundingClientRect();
  const unit = canvas.width / r.width; // CSS-Pixel → Canvas-Pixel
  state.current = {
    tool: state.tool,
    color: state.color,
    size: state.size * unit,
    points: [toPoint(e)],
  };
  drawStroke(state.current);
});

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== state.activePointer || !state.current) return;
  e.preventDefault();
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of events.length ? events : [e]) {
    const pts = state.current.points;
    const pt = toPoint(ev);
    const last = pts[pts.length - 1];
    if (Math.abs(pt.x - last.x) + Math.abs(pt.y - last.y) < 0.5) continue;
    pts.push(pt);
    drawSegment(state.current, last, pt);
  }
});

function endStroke(e) {
  if (e.pointerId !== state.activePointer) return;
  state.activePointer = null;
  if (state.current) {
    state.strokes.push(state.current);
    state.redo = [];
    state.current = null;
    saveSketch();
  }
}
canvas.addEventListener("pointerup", endStroke);
canvas.addEventListener("pointercancel", endStroke);

// Safari: Lupe/Scrollen bei langem Druck verhindern
canvas.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });

// ---------- Skizze lokal sichern ----------
function saveSketch() {
  try {
    localStorage.setItem("skizze.sketch", JSON.stringify({ aspect: state.aspect, strokes: state.strokes }));
  } catch (_) { /* Speicher voll – egal */ }
}

function loadSketch() {
  try {
    const data = JSON.parse(localStorage.getItem("skizze.sketch") || "null");
    if (data && SIZES[data.aspect]) {
      state.strokes = data.strokes || [];
      $("aspect").value = data.aspect;
      return data.aspect;
    }
  } catch (_) {}
  return $("aspect").value;
}

// ---------- Werkzeugleiste ----------
document.querySelectorAll(".tool").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tool").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.tool = btn.dataset.tool;
  })
);

document.querySelectorAll(".swatch").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".swatch").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.color = btn.dataset.color;
    document.querySelector('.tool[data-tool="pen"]').click();
  })
);

$("size").addEventListener("input", (e) => (state.size = Number(e.target.value)));

$("undoBtn").addEventListener("click", () => {
  if (!state.strokes.length) return;
  state.redo.push(state.strokes.pop());
  redraw();
  saveSketch();
});
$("redoBtn").addEventListener("click", () => {
  if (!state.redo.length) return;
  state.strokes.push(state.redo.pop());
  redraw();
  saveSketch();
});
$("clearBtn").addEventListener("click", () => {
  if (!state.strokes.length || !confirm("Ganze Skizze löschen?")) return;
  state.strokes = [];
  state.redo = [];
  redraw();
  saveSketch();
});

$("aspect").addEventListener("change", (e) => {
  if (state.strokes.length && !confirm("Beim Formatwechsel wird die Skizze gelöscht. Fortfahren?")) {
    e.target.value = state.aspect;
    return;
  }
  state.strokes = [];
  state.redo = [];
  setAspect(e.target.value);
  saveSketch();
});

window.addEventListener("resize", fitCanvas);

// ---------- Bildgenerierung ----------
function buildPrompt() {
  const desc = $("prompt").value.trim();
  let text = BASE_PROMPT + FIDELITY[$("fidelity").value] + " " + STYLES[$("style").value];
  if (desc) text += " Additional wishes from the user (in German), follow them: " + desc;
  return text;
}

function sketchBase64() {
  return canvas.toDataURL("image/png").split(",")[1];
}

async function generateGemini(key, model, prompt, b64) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/png", data: b64 } }] }],
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: state.aspect },
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  const cand = data.candidates?.[0];
  const parts = cand?.content?.parts || [];
  const text = parts.map((p) => p.text).filter(Boolean).join(" ").trim();
  for (const part of parts) {
    const img = part.inlineData || part.inline_data;
    if (img?.data) return { img: `data:${img.mimeType || img.mime_type || "image/png"};base64,${img.data}`, text };
  }
  throw new Error(text || `Kein Bild erhalten (${cand?.finishReason || data.promptFeedback?.blockReason || "unbekannt"})`);
}

async function generateOpenAI(key, model, prompt, b64) {
  const blob = await (await fetch("data:image/png;base64," + b64)).blob();
  const form = new FormData();
  form.append("model", model);
  form.append("prompt", prompt);
  form.append("image", blob, "sketch.png");
  form.append("size", OPENAI_SIZES[state.aspect]);
  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  const b = data.data?.[0]?.b64_json;
  if (!b) throw new Error("Kein Bild erhalten");
  return { img: "data:image/png;base64," + b, text: "" };
}

// ---------- Bildverständnis (LM Studio / Ollama / Gemini) ----------
const SKETCH_INTRO = "This is a rough hand-drawn sketch made on a tablet. Identify which real-world subject it depicts. ";

// Direkt aus der Skizze ein englischer Prompt (wenn das Textfeld leer ist)
const PROMPT_FROM_SKETCH =
  SKETCH_INTRO +
  "Answer with ONLY a short English prompt for a photo generator (max 30 words): the subject, its likely real colors " +
  "and materials, and a fitting real setting. Never mention sketch, drawing, lines or outline. No preamble, no quotes.";

// Knopf „Erkennen“: deutsche Beschreibung zum Lesen und Ergänzen
function describeGermanPrompt(notes) {
  let t =
    SKETCH_INTRO +
    "Describe in German, in one or two sentences, the real photo that should be made of it: the subject, its plausible " +
    "real colors and materials, and a fitting real setting and light. Never mention sketch, drawing, lines or outline. " +
    "Answer with ONLY the description, no preamble, no quotes.";
  if (notes) t += ` Keep these notes from the user: "${notes}".`;
  return t;
}

// „Foto erzeugen“ mit Text im Feld: in einen englischen Prompt übersetzen
function translatePrompt(text) {
  return (
    "Turn the following image description (usually German) into a short English prompt for a photo generator " +
    "(max 60 words). Keep every detail the user wrote. Answer with ONLY the prompt, no preamble, no quotes.\n\n" + text
  );
}

function cleanAnswer(text) {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, "") // Überlegungen denkender Modelle (z. B. Qwen)
    .replace(/^["'„“]+|["'“”]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function askGemini(prompt, b64) {
  const key = settings.key("gemini");
  if (!key) throw new Error("Für die Erkennung bitte in den Einstellungen (⚙︎) einen Gemini-Schlüssel eintragen – oder LM Studio wählen.");
  const parts = [{ text: prompt }];
  if (b64) parts.push({ inline_data: { mime_type: "image/png", data: b64 } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${RECOGNIZE_GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { thinkingConfig: { thinkingBudget: 0 } } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error("Gemini: " + (data.error?.message || `HTTP ${res.status}`));
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text).filter(Boolean).join(" ");
}

async function askLMStudio(prompt, b64) {
  const content = [{ type: "text", text: prompt }];
  if (b64) content.push({ type: "image_url", image_url: { url: "data:image/png;base64," + b64 } });
  const body = { messages: [{ role: "user", content }], temperature: 0.2, max_tokens: 1500 };
  if (settings.lmstudioModel) body.model = settings.lmstudioModel;
  const res = await fetch("/lmstudio/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = JSON.parse(await res.text()); } catch (_) {}
  if (!res.ok || data.error) {
    const msg = typeof data.error === "string" ? data.error : data.error?.message;
    throw new Error("LM Studio: " + (msg || `HTTP ${res.status}`) +
      " – Ist in LM Studio ein Modell mit Bildverständnis (Vision) geladen und der Server gestartet?");
  }
  return data.choices?.[0]?.message?.content || "";
}

async function askOllama(prompt, b64) {
  const body = { model: settings.ollamaModel, prompt, stream: false };
  if (b64) body.images = [b64];
  const res = await fetch("/ollama/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = JSON.parse(await res.text()); } catch (_) {}
  if (!res.ok || data.error) throw new Error("Ollama: " + (data.error || `HTTP ${res.status}`));
  return data.response || "";
}

async function ask(prompt, b64 = null) {
  const fn = { ollama: askOllama, lmstudio: askLMStudio }[settings.recognizer] || askGemini;
  const text = cleanAnswer(await fn(prompt, b64));
  if (!text) throw new Error("Das Modell hat keine Antwort geliefert.");
  return text;
}

// Knopf „Erkennen“
async function describeSketch() {
  if (state.busy) return;
  if (!state.strokes.length) {
    setStatus("Die Skizze ist noch leer.", true);
    return;
  }
  setBusy(true);
  setStatus("Skizze wird erkannt …");
  try {
    const notes = $("prompt").value.trim();
    $("prompt").value = await ask(describeGermanPrompt(notes), sketchBase64());
    setStatus("Beschreibung ergänzen oder ändern, dann „Foto erzeugen“.");
  } catch (err) {
    setStatus("Fehler: " + err.message, true);
  } finally {
    setBusy(false);
  }
}

async function generateDrawThings(_key, model, _prompt, b64) {
  if (!ON_MAC_SERVER) {
    throw new Error("Draw Things funktioniert nur, wenn die App über server.py auf dem Mac geöffnet ist (http://<Mac>.local:8000).");
  }
  const text = $("prompt").value.trim();
  let subject;
  if (text) {
    setStatus("Beschreibung wird übersetzt …");
    subject = await ask(translatePrompt(text));
  } else {
    setStatus("Skizze wird erkannt …");
    subject = await ask(PROMPT_FROM_SKETCH, b64);
  }
  const label = text ? "Prompt" : "Erkannt";
  setStatus(`${label}: ${subject} – Foto wird in Draw Things erzeugt …`);
  const [width, height] = SIZES[state.aspect];
  const body = {
    prompt: `${subject}, professional photograph, photorealistic, real photo, highly detailed, sharp focus. ${STYLES[$("style").value]}`,
    negative_prompt: DT_NEGATIVE,
    width,
    height,
    seed: -1,
  };
  // „nur als Idee“: Foto nur aus der erkannten Beschreibung (txt2img).
  // „Bildaufbau übernehmen“: Skizze als Vorlage (img2img), aber stark verändern,
  // sonst kommt wieder eine Strichzeichnung heraus.
  const useSketch = $("fidelity").value === "layout";
  if (useSketch) {
    body.init_images = [b64];
    body.strength = 0.93; // Draw Things
    body.denoising_strength = 0.93; // A1111-Schreibweise
  } else {
    body.strength = 1; // reine Bilderzeugung, falls Draw Things noch eine Vorlage im Canvas hat
  }
  if (model) body.model = model;
  const res = await fetch(useSketch ? "/sdapi/v1/img2img" : "/sdapi/v1/txt2img", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let data = {};
  try { data = JSON.parse(raw); } catch (_) {}
  if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
  const b = data.images?.[0];
  if (!b) throw new Error("Draw Things hat kein Bild geliefert.");
  return { img: b.startsWith("data:") ? b : "data:image/png;base64," + b, text: `${label}: ${subject}` };
}

function setStatus(msg, isError = false) {
  $("status").textContent = msg;
  $("status").classList.toggle("error", isError);
}

function setBusy(busy) {
  state.busy = busy;
  $("spinner").hidden = !busy;
  $("generateBtn").disabled = busy;
  $("recognizeBtn").disabled = busy;
  $("againBtn").disabled = busy || state.results.length === 0;
}

async function generate() {
  if (state.busy) return;
  const provider = settings.provider;
  const key = settings.key(provider);
  if (!key && provider !== "drawthings") {
    setStatus("Bitte zuerst einen API-Schlüssel in den Einstellungen (⚙︎) eintragen.", true);
    openSettings();
    return;
  }
  if (!state.strokes.length) {
    setStatus("Die Skizze ist noch leer.", true);
    return;
  }
  setBusy(true);
  setStatus("");
  const t0 = performance.now();
  try {
    const fn = { openai: generateOpenAI, drawthings: generateDrawThings }[provider] || generateGemini;
    const { img, text } = await fn(key, settings.model(provider), buildPrompt(), sketchBase64());
    state.results.unshift(img);
    showResult(0);
    renderHistory();
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    const recognized = (text.match(/(Erkannt|Prompt):[^\n]*/) || [""])[0];
    setStatus(recognized ? `${recognized} (${secs} s)` : `Fertig in ${secs} s`);
  } catch (err) {
    setStatus("Fehler: " + err.message, true);
  } finally {
    setBusy(false);
  }
}

function showResult(i) {
  state.activeResult = i;
  $("resultImg").src = state.results[i];
  $("resultImg").hidden = false;
  $("placeholder").hidden = true;
  $("saveBtn").disabled = false;
  $("againBtn").disabled = state.busy;
  document.querySelectorAll(".history img").forEach((el, j) => el.classList.toggle("active", j === i));
}

function renderHistory() {
  const h = $("history");
  h.innerHTML = "";
  state.results.forEach((src, i) => {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Ergebnis " + (i + 1);
    img.addEventListener("click", () => showResult(i));
    h.appendChild(img);
  });
  document.querySelectorAll(".history img").forEach((el, j) => el.classList.toggle("active", j === state.activeResult));
}

async function saveResult() {
  const src = state.results[state.activeResult];
  if (!src) return;
  const blob = await (await fetch(src)).blob();
  const ext = blob.type === "image/jpeg" ? "jpg" : "png";
  const name = `skizze-foto-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.${ext}`;
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] }); // iPad: „Bild sichern“ → Fotos
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

$("generateBtn").addEventListener("click", generate);
$("recognizeBtn").addEventListener("click", describeSketch);
$("againBtn").addEventListener("click", generate);
$("saveBtn").addEventListener("click", saveResult);

// ---------- Einstellungsdialog ----------
function fillSettings(provider) {
  $("provider").value = provider;
  $("apiKey").value = settings.key(provider);
  $("model").value = settings.model(provider);
  $("providerHint").textContent = PROVIDER_HINTS[provider];
  const dt = provider === "drawthings";
  $("apiKeyLabel").hidden = dt;
  $("dtOptions").hidden = !dt;
  $("recognizer").value = settings.recognizer;
  $("recogKey").value = settings.key("gemini");
  $("ollamaModel").value = settings.ollamaModel;
  $("lmstudioModel").value = settings.lmstudioModel;
  updateRecognizerFields();
}

function updateRecognizerFields() {
  const r = $("recognizer").value;
  $("recogKeyLabel").hidden = r !== "gemini";
  $("ollamaModelLabel").hidden = r !== "ollama";
  $("lmstudioModelLabel").hidden = r !== "lmstudio";
}
$("recognizer").addEventListener("change", updateRecognizerFields);

function openSettings() {
  fillSettings(settings.provider);
  $("settings").showModal();
}

$("settingsBtn").addEventListener("click", openSettings);
$("provider").addEventListener("change", (e) => fillSettings(e.target.value));
$("settings").addEventListener("close", () => {
  if ($("settings").returnValue !== "ok") return;
  const p = $("provider").value;
  settings.provider = p;
  if (p === "drawthings") {
    settings.recognizer = $("recognizer").value;
    settings.setKey("gemini", $("recogKey").value.trim());
    settings.ollamaModel = $("ollamaModel").value.trim();
    settings.lmstudioModel = $("lmstudioModel").value.trim();
  } else {
    settings.setKey(p, $("apiKey").value.trim());
  }
  settings.setModel(p, $("model").value.trim());
  setStatus("Einstellungen gespeichert (" + ({ openai: "OpenAI", drawthings: "Draw Things" }[p] || "Gemini") + ").");
});

function updateRecognizeButton() {
  $("recognizeBtn").hidden = settings.provider !== "drawthings";
}
$("settings").addEventListener("close", updateRecognizeButton);

// ---------- Start ----------
setAspect(loadSketch());
updateRecognizeButton();
