# Claude
## Apps

- `/` – Muskelschmerz-Tracking
- `/skizze/` – **Skizze → Foto**: mit dem Apple Pencil skizzieren, KI erkennt das Motiv (z. B. eine Rose) und erzeugt ein echtes Foto davon (Google Gemini oder OpenAI, eigener API-Schlüssel nötig).
- `/platten/` – **Plattenregal**: CDs und LPs als Bibliothek, Hinzufügen per Barcode- oder Cover-Scan, Links zu Discogs und Tidal.

### Skizze → Foto mit Draw Things (lokal auf dem Mac)

1. In Draw Things den API-Server (HTTP, Port 7860) einschalten.
2. Im Terminal auf dem Mac: `python3 skizze/server.py`
3. Auf dem iPad (gleiches WLAN) die angezeigte Adresse öffnen, z. B. `http://Mac-Studio.local:8000`.
4. In LM Studio ein Modell mit Bildverständnis (Vision) laden und den Server starten (Port 1234). Alternativ in ⚙︎ Ollama oder Gemini Flash wählen.
5. Skizze zeichnen, „Foto erzeugen“ – das Motiv wird automatisch erkannt.

### Plattenregal einrichten

1. Auf [discogs.com/settings/developers](https://www.discogs.com/settings/developers) einen persönlichen Token erzeugen und in der App eintragen (einmal pro Gerät).
2. Für den Cover-Scan in den Einstellungen der App einen Gemini-Schlüssel von [aistudio.google.com](https://aistudio.google.com/apikey) eintragen. Für deutlich mehr Treffer zusätzlich einen Schlüssel für die Google Cloud Vision API (Bildersuche).
3. Optional: Client-ID und Secret von [developer.tidal.com](https://developer.tidal.com/dashboard) eintragen, dann öffnet der Tidal-Link direkt das Album.

Die Alben liegen in der Sammlung des Discogs-Kontos, dadurch sind alle Geräte synchron. Token und Schlüssel bleiben auf dem Gerät. Tests: `node --test platten/test/lib.test.mjs`
