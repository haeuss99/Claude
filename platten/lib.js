// Reine Hilfsfunktionen ohne Oberfläche (getestet in test/lib.test.mjs).

/** "Queen (2)" -> "Queen": Discogs nummeriert gleichnamige Künstler durch. */
export const cleanName = (s) => String(s || "").replace(/\s\(\d+\)(?=$|\s|,)/g, "").trim();

export function artistText(artists) {
  return (artists || [])
    .map((a, i, all) => {
      const name = cleanName(a.anv || a.name);
      if (i === all.length - 1) return name;
      const join = (a.join || ",").trim();
      return name + (join === "," ? ", " : ` ${join} `);
    })
    .join("");
}

export const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").toLowerCase();

export const sortName = (s) => fold(s).replace(/^(the|die|der|das)\s+/, "").replace(/^[^a-z0-9]+/, "");

export function kindsOf(formats) {
  const names = (formats || []).map((f) => (typeof f === "string" ? f : f.name) || "");
  const kinds = [];
  if (names.some((n) => /vinyl|shellac|acetate|flexi|lathe/i.test(n))) kinds.push("lp");
  if (names.some((n) => /^(cd|cdr|sacd|cdv|hybrid)\b/i.test(n))) kinds.push("cd");
  return kinds;
}

export const kindLabel = (kinds) => kinds.map((k) => k.toUpperCase()).join(" + ") || "Andere";

export function formatText(formats) {
  return (formats || [])
    .map((f) => [(Number(f.qty) > 1 ? f.qty + " × " : "") + f.name, ...(f.descriptions || []), f.text].filter(Boolean).join(", "))
    .join(" + ");
}

const validImage = (u) => (/^https:\/\//.test(u || "") && !/spacer\.gif/.test(u) ? u : "");

/** Eintrag aus der Discogs-Sammlung oder aus /releases/{id} in unser kleines Format bringen. */
export function toItem(info, entry = {}) {
  const img = (info.images || []).find((i) => i.type === "primary") || (info.images || [])[0] || {};
  return {
    id: info.id,
    instance: entry.instance_id,
    folder: entry.folder_id ?? 1,
    added: entry.date_added || new Date().toISOString(),
    master: info.master_id || 0,
    artist: artistText(info.artists) || "Unbekannt",
    title: info.title || "Ohne Titel",
    year: info.year || 0,
    cover: validImage(info.cover_image) || validImage(img.uri) || validImage(info.thumb),
    kinds: kindsOf(info.formats),
    format: formatText(info.formats),
    label: [...new Set((info.labels || []).map((l) => cleanName(l.name)))].join(", "),
    genres: [...new Set([...(info.genres || []), ...(info.styles || [])])],
  };
}

// Suchtexte einmal vorbereiten und merken, sonst wird Tippen bei großen Sammlungen zäh.
const memo = (make) => { const seen = new WeakMap(); return (o) => seen.get(o) ?? (seen.set(o, make(o)), seen.get(o)); };
const haystack = memo((a) => fold([a.artist, a.title, a.label, a.year || "", a.format, ...a.genres].join(" ")));
const foldedTracks = memo((tracks) => tracks.map(fold));
export const searchWords = (q) => fold(q).split(/\s+/).filter(Boolean);

/** Songtitel aus einer Discogs-Ausgabe, ohne Zwischenüberschriften. */
export const trackTitles = (r) =>
  (r.tracklist || []).flatMap((t) => [t, ...(t.sub_tracks || [])]).filter((t) => t.type_ !== "heading" && t.title).map((t) => t.title);

/**
 * Passt das Album zur Suche? null = nein, "" = über Künstler, Album usw.,
 * sonst der gefundene Song. "queen mustapha" darf Künstler und Song mischen.
 */
export function searchHit(a, words, tracks = []) {
  const hay = haystack(a);
  const rest = words.filter((w) => !hay.includes(w));
  if (!rest.length) return "";
  const i = foldedTracks(tracks).findIndex((f) => rest.every((w) => f.includes(w)));
  return i < 0 ? null : tracks[i];
}

const collator = new Intl.Collator("de");
const artistKey = memo((a) => sortName(a.artist));

export function filterItems(items, { q = "", kind = "", genre = "", sort = "artist", priceOf = () => 0, tracksOf = () => [] }) {
  const words = searchWords(q);
  const out = items.filter((a) => {
    if (kind && !a.kinds.includes(kind)) return false;
    if (genre && !a.genres.includes(genre)) return false;
    return !words.length || searchHit(a, words, tracksOf(a)) !== null;
  });
  const byArtist = (a, b) =>
    collator.compare(artistKey(a), artistKey(b)) || (a.year || 9999) - (b.year || 9999) || collator.compare(a.title, b.title);
  if (sort === "year") return out.sort((a, b) => (a.year || 9999) - (b.year || 9999) || byArtist(a, b));
  if (sort === "added") return out.sort((a, b) => Date.parse(b.added) - Date.parse(a.added));
  // Teuerste zuerst; ohne bekannten Preis (0) ans Ende.
  if (sort === "value") return out.sort((a, b) => priceOf(b) - priceOf(a) || byArtist(a, b));
  return out.sort(byArtist);
}

/** Überschrift der Trennkarte, unter der ein Album steht. */
export function groupOf(a, sort) {
  if (sort === "added" || sort === "value") return "";
  if (sort === "year") return a.year ? Math.floor(a.year / 10) * 10 + "er" : "Ohne Jahr";
  const c = sortName(a.artist)[0] || "#";
  return /[a-z]/.test(c) ? c.toUpperCase() : "#";
}

export const euro = (v) => v.toLocaleString("de", { style: "currency", currency: "EUR" });

/** Alben pro Zeile bei dieser Breite; tile ist die gewünschte Cover-Breite (0 = Standard). */
export const maxCols = (width) => Math.max(3, Math.floor(width / 62));
export function colsFor(width, tile) {
  const cols = tile ? Math.round(width / tile) : Math.floor((width + 18) / 176);
  return Math.min(maxCols(width), Math.max(tile ? 1 : 2, cols));
}

/** UPC (12-stellig) und EAN (13-stellig, führende 0) sind derselbe Code. */
export function barcodeVariants(code) {
  const d = String(code).replace(/\D/g, "");
  if (d.length === 13 && d[0] === "0") return [d.slice(1), d];
  if (d.length === 12) return [d, "0" + d];
  return [d];
}

export const isBarcode = (s) => /^[\d\s-]+$/.test(s) && s.replace(/\D/g, "").length >= 8;

/** Pressungen aus Deutschland und Europa zuerst, sonst Reihenfolge von Discogs. */
export function rankResults(results) {
  const score = (r) => (/germany/i.test(r.country) ? 0 : /europe/i.test(r.country) ? 1 : 2);
  return results.map((r, i) => [score(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

/** Treffer im gewünschten Format; gibt es keine, lieber alle. keep: bleibt immer dabei (schon vorhandene). */
export function preferFormat(results, format, keep = () => false) {
  const fits = (r) => !format || (r.format || []).includes(format);
  return results.some(fits) ? results.filter((r) => fits(r) || keep(r)) : results;
}

/**
 * Welcher Treffer darf ohne Nachfrage in die Sammlung? Nur ein einziger,
 * oder mit anyPressing der erste, wenn alle zum selben Album (master_id) gehören.
 */
export function autoPick(ranked, anyPressing) {
  if (ranked.length === 1) return ranked[0];
  const master = ranked[0]?.master_id;
  return anyPressing && master && ranked.every((r) => r.master_id === master) ? ranked[0] : null;
}

export const tidalUrl = (a) =>
  "https://tidal.com/search?q=" + encodeURIComponent((/^various$/i.test(a.artist) ? "" : a.artist + " ") + a.title);
export const tidalAlbumUrl = (id) => "https://tidal.com/album/" + encodeURIComponent(id);

export const tidalAppUrl = (id) => "tidal://album/" + encodeURIComponent(id);
/** iPads geben sich als Mac aus, haben aber einen Touchscreen. */
export const isMac = (nav) => /^Mac/.test(nav.platform || "") && !nav.maxTouchPoints;

const words = (s) => fold(s).replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
/** Zusätze wie "(2011 Remaster)" oder "[Deluxe Edition]" weglassen. */
const baseTitle = (s) => words(String(s).replace(/\s*[([][^)\]]*[)\]]/g, "").replace(/\s+-\s+.*(remaster|edition|version|deluxe).*$/i, "")) || words(s);

/** Nur ein Treffer mit gleichem Titel und gleichem Künstler zählt; sonst lieber die Suche öffnen. */
export function matchTidal(album, found) {
  const who = words(sortName(album.artist));
  const various = /^various$/i.test(album.artist);
  const sameArtist = (f) => various || f.artists.some((n) => {
    const x = words(sortName(n));
    return x && ` ${who} `.includes(` ${x} `);
  });
  const ok = found.filter((f) => baseTitle(f.title) && baseTitle(f.title) === baseTitle(album.title) && sameArtist(f));
  return (ok.find((f) => words(f.title) === words(album.title)) || ok[0])?.id || "";
}

export const discogsUrl = (id) => "https://www.discogs.com/release/" + Number(id);

/** Discogs-Textauszeichnung wie [a=Name], [url=…]Text[/url], [b] entfernen. */
export const plainNotes = (s) =>
  String(s || "")
    .replace(/\[(?:a|l|m|r)=([^\]]+)\]/gi, "$1")
    .replace(/\[(?:a|l|m|r)\d+\]/gi, "")
    .replace(/\[\/?(?:url|b|i|u)(?:=[^\]]*)?\]/gi, "")
    .trim();

/**
 * Zu welcher Ausgabe gehört ein Discogs-Bild? Der Dateiname enthält die Nummer ("R-12345-…"),
 * bei neuen Adressen base64-kodiert und mit "/" in Stücke geteilt. "" = keine Ausgabe (z. B. Künstlerfoto).
 */
export function releaseOfImage(url) {
  let u = String(url || "");
  if (!/^https?:\/\/[^/]*discogs\.com\//.test(u)) return "";
  const at = u.indexOf("/czM6");
  if (at >= 0) {
    try { u = atob(u.slice(at).replace(/\.\w+(\?.*)?$/, "").replace(/\//g, "").replace(/-/g, "+").replace(/_/g, "/")); } catch { return ""; }
  }
  return /(?:^|\/)R-(\d+)-/.exec(u)?.[1] || "";
}

/**
 * Brauchbares aus der Google-Bildersuche. Auf einer Discogs-Seite kann das Cover auch nur als
 * Empfehlung für ein anderes Album stehen; sicher ist deshalb das gefundene Bild, nicht die Seite.
 */
export function webHints(web) {
  const pages = web?.pagesWithMatchingImages || [];
  const images = [web, ...pages].flatMap((x) => [...(x?.fullMatchingImages || []), ...(x?.partialMatchingImages || [])]);
  const count = new Map();
  for (const id of images.map((x) => releaseOfImage(x.url)).filter(Boolean)) count.set(id, (count.get(id) || 0) + 1);
  const discogs = [...count].sort((a, b) => b[1] - a[1]).map(([id]) => ({ type: "release", id, sure: true }));
  if (!discogs.length) {
    for (const p of pages) {
      const m = /discogs\.com\/(?:[^?#]*\/)?(release|master)\/(?:view\/)?(\d+)/.exec(p.url || "");
      if (m && !discogs.some((d) => d.id === m[2])) discogs.push({ type: m[1], id: m[2], sure: false });
    }
  }
  const plain = (s) => String(s || "").replace(/<[^>]*>/g, "").trim();
  const hints = [
    ...(web?.bestGuessLabels || []).map((l) => plain(l.label)),
    ...pages.slice(0, 20).map((p) => plain(p.pageTitle)),
    ...(web?.webEntities || []).slice(0, 8).map((e) => plain(e.description)),
  ].filter(Boolean);
  return { discogs, hints: [...new Set(hints)], guess: plain(web?.bestGuessLabels?.[0]?.label), pages: pages.length };
}

/** Antwort der KI in eine saubere Form bringen, auch wenn sie in ```json … ``` steckt. */
export function readCoverAnswer(text) {
  let d = {};
  try { d = JSON.parse(/[{[][\s\S]*[}\]]/.exec(text)?.[0] || "{}"); } catch { /* leer lassen */ }
  if (Array.isArray(d)) d = d[0] || {};
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  return {
    text: (Array.isArray(d.text) ? d.text : []).map(str).filter(Boolean),
    catno: str(d.catno),
    box: coverBox(d.box),
    albums: uniqueAlbums((Array.isArray(d.albums) ? d.albums : []).map((a) => ({ artist: str(a?.artist), title: str(a?.title) }))),
  };
}

/** Lage des Covers im Foto, [oben, links, unten, rechts] von 0 bis 1000, als Anteile. null = unbrauchbar. */
export function coverBox(b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => Number.isFinite(v) && v >= 0 && v <= 1000)) return null;
  const [top, left, bottom, right] = b.map((v) => v / 1000);
  const w = right - left, h = bottom - top;
  if (w < 0.25 || h < 0.25 || (w > 0.97 && h > 0.97)) return null; // zu klein, oder es gibt nichts abzuschneiden
  return { left, top, w, h };
}

export function uniqueAlbums(list) {
  const seen = new Set();
  return list.filter((a) => {
    const key = words(a.artist) + "|" + words(a.title);
    if (key === "|" || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Was die Bildersuche am häufigsten bestätigt, kommt nach vorn; sonst bleibt die Reihenfolge. */
export function rankAlbums(albums, hints) {
  const pages = hints.map((x) => ` ${words(x)} `);
  const has = (page, s) => words(s) && page.includes(` ${words(s)} `);
  const score = (a) => {
    const n = pages.filter((p) => has(p, baseTitle(a.title)) && (!a.artist || has(p, sortName(a.artist)))).length;
    // Eine bloße Discogs-Seite nennt sich immer selbst; das zählt nicht als Bestätigung.
    return a.sure ? 100 + n : a.sure === false ? Math.max(0, n - 1) : n;
  };
  return albums.map((a, i) => [score(a), i, a]).sort((x, y) => y[0] - x[0] || x[1] - y[1]).map(([n, , a]) => ({ ...a, score: n }));
}

/** Googles Kurzbeschreibung ("neu 75 vinyl lp") als Suchtext für Discogs. */
export const guessQuery = (label) =>
  words(label).split(" ").filter((w) => !/^(album|albums|cover|covers|vinyl|lp|cd|record|schallplatte|musik|music)$/.test(w)).join(" ");

/** Discogs-Suchen für einen Albumvorschlag, von streng nach locker. */
export const albumQueries = ({ artist, title }) =>
  artist && title ? [{ artist, release_title: title }, { q: `${artist} ${title}` }, { q: `${artist} ${baseTitle(title)}` }]
    : [{ q: artist || title }];

/** Neueste stabile Flash-Modelle zuerst; so bleibt die App benutzbar, wenn Google alte abschaltet. */
export function pickFlashModels(models) {
  return (models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => /^models\/(gemini-(\d+(?:\.\d+)?)-flash(-lite)?)$/.exec(m.name || ""))
    .filter(Boolean)
    .sort((a, b) => !!a[3] - !!b[3] || parseFloat(b[2]) - parseFloat(a[2]))
    .map((m) => m[1]);
}
