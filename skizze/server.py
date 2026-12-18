#!/usr/bin/env python3
"""Skizze → Foto: lokaler Server für den Mac.

Liefert die Web-App ans iPad aus und reicht Bildanfragen an den
API-Server von Draw Things weiter (gleicher Mac).

Start im Terminal:   python3 server.py
Danach auf dem iPad die angezeigte Adresse in Safari öffnen.

Optionen (Umgebungsvariablen):
  PORT=8000                               Port dieser App
  DRAW_THINGS_URL=http://127.0.0.1:7860   Adresse des Draw-Things-API-Servers
  LMSTUDIO_URL=http://127.0.0.1:1234      Adresse des LM-Studio-Servers (zum Erkennen der Skizze)
  OLLAMA_URL=http://127.0.0.1:11434       Adresse von Ollama (optional, zum Erkennen der Skizze)
"""

import http.server
import json
import os
import socket
import threading
import urllib.error
import urllib.request

PORT = int(os.environ.get("PORT", "8000"))
DRAW_THINGS_URL = os.environ.get("DRAW_THINGS_URL", "http://127.0.0.1:7860").rstrip("/")
LMSTUDIO_URL = os.environ.get("LMSTUDIO_URL", "http://127.0.0.1:1234").rstrip("/")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
APP_DIR = os.path.dirname(os.path.abspath(__file__))
KEEPALIVE_SECONDS = 10  # hält die Verbindung offen, während Draw Things rechnet


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=APP_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.path.startswith("/sdapi/"):
            target, name, hint = DRAW_THINGS_URL + self.path, "Draw Things", (
                "Läuft Draw Things und ist der API-Server (HTTP) eingeschaltet?")
            base = DRAW_THINGS_URL
        elif self.path.startswith("/lmstudio/"):
            target, name, hint = LMSTUDIO_URL + self.path[len("/lmstudio"):], "LM Studio", (
                "Ist LM Studio geöffnet und der Server gestartet (Developer → Start Server)?")
            base = LMSTUDIO_URL
        elif self.path.startswith("/ollama/"):
            target, name, hint = OLLAMA_URL + self.path[len("/ollama"):], "Ollama", (
                "Ist Ollama installiert und gestartet?")
            base = OLLAMA_URL
        else:
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length)

        result = {}

        def call_draw_things():
            req = urllib.request.Request(
                target,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=900) as res:
                    result["body"] = res.read()
            except urllib.error.HTTPError as err:
                detail = err.read().decode("utf-8", "replace")[:500]
                result["error"] = f"{name} meldet HTTP {err.code}: {detail}"
            except urllib.error.URLError as err:
                result["error"] = f"{name} nicht erreichbar unter {base} ({err.reason}). {hint}"
            except Exception as err:  # noqa: BLE001
                result["error"] = f"Fehler bei {name}: {err}"

        worker = threading.Thread(target=call_draw_things, daemon=True)
        worker.start()

        # Antwort sofort beginnen und Leerzeichen senden, bis das Bild fertig ist.
        # So bricht Safari bei langen Rechenzeiten nicht ab (JSON erlaubt führende Leerzeichen).
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            while worker.is_alive():
                worker.join(KEEPALIVE_SECONDS)
                if worker.is_alive():
                    self.wfile.write(b" ")
                    self.wfile.flush()
            if "error" in result:
                self.wfile.write(json.dumps({"error": result["error"]}).encode())
            else:
                self.wfile.write(result["body"])
        except (BrokenPipeError, ConnectionResetError):
            pass  # iPad hat die Verbindung geschlossen
        self.close_connection = True

    def log_message(self, fmt, *args):
        if self.command == "POST":
            print("Bildanfrage:", fmt % args)


def local_addresses():
    names = []
    host = socket.gethostname()
    if host:
        names.append(host.split(".")[0] + ".local")  # z. B. Mac-Studio.fritz.box → Mac-Studio.local
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # sendet nichts, ermittelt nur die WLAN-IP
        names.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return names


def main():
    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print("Skizze → Foto läuft.")
    print(f"Draw Things wird erwartet unter: {DRAW_THINGS_URL}")
    print(f"LM Studio wird erwartet unter: {LMSTUDIO_URL}")
    print(f"Ollama (optional) wird erwartet unter: {OLLAMA_URL}")
    print("Auf dem iPad in Safari öffnen (gleiches WLAN):")
    for addr in local_addresses():
        print(f"   http://{addr}:{PORT}")
    print("Beenden mit Ctrl+C.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBeendet.")


if __name__ == "__main__":
    main()
