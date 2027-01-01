// Findet zu einem Album die Album-Seite auf Tidal (offizielle Web-API, Zugang mit Client-ID und Secret).
import { matchTidal, barcodeVariants } from "./lib.js";

const API = "https://openapi.tidal.com/v2";
let token = { key: "", value: "", until: 0 };

async function request(url, opts) {
  let res;
  try { res = await fetch(url, opts); } catch { throw new Error("Tidal ist nicht erreichbar."); }
  if (!res.ok) throw Object.assign(new Error(`Tidal meldet Fehler ${res.status}${await reason(res)}.`), { status: res.status, login: url.startsWith("https://auth.") });
  return res.json();
}

/** Kurzer Fehlercode aus der Antwort, z. B. " (INVALID_RESOURCE_ID)". */
async function reason(res) {
  const d = await res.json().catch(() => null);
  const code = d?.errors?.[0]?.code || d?.error;
  return typeof code === "string" ? ` (${code})` : "";
}

/** Zugangsdaten prüfen und Token holen; Fehler 400/401 = ID oder Secret falsch. */
export async function login(id, secret) {
  const key = `${id}:${secret}`;
  if (token.key === key && Date.now() < token.until) return token.value;
  const d = await request("https://auth.tidal.com/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(key), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  token = { key, value: d.access_token, until: Date.now() + (d.expires_in - 60) * 1000 };
  return token.value;
}

/**
 * Sucht das Album. Ergebnis: { id, note }; ohne sicheren Treffer ist id leer und note nennt den Grund.
 * Wirft nur, wenn die Suche selbst fehlschlägt.
 */
export async function findAlbum(album, barcodes, id, secret) {
  const headers = { Authorization: "Bearer " + (await login(id, secret)) };
  const get = (path, params) => {
    const q = new URLSearchParams({ countryCode: "DE", ...params }).toString().replace(/\+/g, "%20");
    return request(`${API}${path}?${q}`, { headers });
  };

  // Gleicher Barcode = sicher dasselbe Album. Klappt das nicht, hilft noch die Suche.
  const codes = [...new Set(barcodes.flatMap(barcodeVariants))].filter((c) => /^\d{12,13}$/.test(c));
  if (codes.length) {
    const d = await get("/albums", { "filter[barcodeId]": codes.join(",") }).catch(() => null);
    if (d?.data?.length) return { id: d.data[0].id, note: "" };
  }
  const query = `${/^various$/i.test(album.artist) ? "" : album.artist} ${album.title}`.trim();
  const s = await get("/searchResults", { "filter[query]": query, include: "albums" });
  const result = Array.isArray(s.data) ? s.data[0] : s.data;
  const ids = (result?.relationships?.albums?.data || []).map((a) => a.id).slice(0, 10);
  if (!ids.length) return { id: "", note: "Tidal findet dazu kein Album." };

  const d = await get("/albums", { "filter[id]": ids.join(","), include: "artists" });
  const names = new Map((d.included || []).filter((x) => x.type === "artists").map((x) => [x.id, x.attributes?.name || ""]));
  const found = (d.data || []).map((a) => ({
    id: a.id,
    title: a.attributes?.title || "",
    artists: (a.relationships?.artists?.data || []).map((x) => names.get(x.id) || ""),
  }));
  found.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); // Reihenfolge der Suche behalten
  const match = matchTidal(album, found);
  const best = found[0];
  return { id: match, note: match ? "" : `Kein sicherer Treffer auf Tidal. Am nächsten: ${best ? `${best.artists.join(", ") || "unbekannter Künstler"} – ${best.title}` : "nichts"}` };
}
