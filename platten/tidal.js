// Findet zu einem Album die Album-Seite auf Tidal (offizielle Web-API, Zugang mit Client-ID und Secret).
import { matchTidal, barcodeVariants } from "./lib.js";

const API = "https://openapi.tidal.com/v2";
let token = { key: "", value: "", until: 0 };

async function request(url, opts) {
  let res;
  try { res = await fetch(url, opts); } catch { throw new Error("Tidal ist nicht erreichbar."); }
  if (!res.ok) throw Object.assign(new Error(`Tidal meldet Fehler ${res.status}.`), { status: res.status });
  return res.json();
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

/** Liefert die Tidal-Albumnummer oder "" wenn es keinen sicheren Treffer gibt. */
export async function findAlbum(album, barcodes, id, secret) {
  const headers = { Authorization: "Bearer " + (await login(id, secret)) };
  const get = (path, params) => request(`${API}${path}?${new URLSearchParams({ countryCode: "DE", ...params })}`, { headers });

  // Gleicher Barcode = sicher dasselbe Album.
  const codes = [...new Set(barcodes.flatMap(barcodeVariants))].filter((c) => /^\d{12,13}$/.test(c));
  if (codes.length) {
    const d = await get("/albums", { "filter[barcodeId]": codes.join(",") });
    if (d.data?.length) return d.data[0].id;
  }
  const query = `${/^various$/i.test(album.artist) ? "" : album.artist} ${album.title}`.replace(/[/\\?#%]/g, " ").trim();
  let ids;
  try {
    ids = ((await get(`/searchResults/${encodeURIComponent(query)}/relationships/albums`, {})).data || []).map((a) => a.id).slice(0, 10);
  } catch (e) {
    if (e.status === 404) return "";
    throw e;
  }
  if (!ids.length) return "";
  const d = await get("/albums", { "filter[id]": ids.join(","), include: "artists" });
  const names = new Map((d.included || []).filter((x) => x.type === "artists").map((x) => [x.id, x.attributes?.name || ""]));
  const found = (d.data || []).map((a) => ({
    id: a.id,
    title: a.attributes?.title || "",
    artists: (a.relationships?.artists?.data || []).map((x) => names.get(x.id) || ""),
  }));
  found.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); // Reihenfolge der Suche behalten
  return matchTidal(album, found);
}
