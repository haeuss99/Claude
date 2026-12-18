# Claude
## Apps

- `/` – Muskelschmerz-Tracking
- `/skizze/` – **Skizze → Foto**: mit dem Apple Pencil skizzieren, KI erkennt das Motiv (z. B. eine Rose) und erzeugt ein echtes Foto davon (Google Gemini oder OpenAI, eigener API-Schlüssel nötig).

### Skizze → Foto mit Draw Things (lokal auf dem Mac)

1. In Draw Things den API-Server (HTTP, Port 7860) einschalten.
2. Im Terminal auf dem Mac: `python3 skizze/server.py`
3. Auf dem iPad (gleiches WLAN) die angezeigte Adresse öffnen, z. B. `http://Mac-Studio.local:8000`.
4. In LM Studio ein Modell mit Bildverständnis (Vision) laden und den Server starten (Port 1234). Alternativ in ⚙︎ Ollama oder Gemini Flash wählen.
5. Skizze zeichnen, „Foto erzeugen“ – das Motiv wird automatisch erkannt.
