// Start: node --test platten/test/lib.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../lib.js";

test("Künstlernamen", () => {
  assert.equal(L.cleanName("Queen (2)"), "Queen");
  assert.equal(L.cleanName("Genesis (1970)x"), "Genesis (1970)x");
  assert.equal(L.artistText([{ name: "Simon (5)", join: "&" }, { name: "Garfunkel" }]), "Simon & Garfunkel");
  assert.equal(L.artistText([{ name: "A", join: "," }, { name: "B" }]), "A, B");
});
test("Formate", () => {
  assert.deepEqual(L.kindsOf([{ name: "Vinyl" }]), ["lp"]);
  assert.deepEqual(L.kindsOf(["SACD", "Album"]), ["cd"]);
  assert.deepEqual(L.kindsOf([{ name: "Box Set" }, { name: "CD" }, { name: "Vinyl" }]), ["lp", "cd"]);
  assert.deepEqual(L.kindsOf([{ name: "Cassette" }]), []);
});
test("Barcodes", () => {
  assert.deepEqual(L.barcodeVariants("0077774644020"), ["077774644020", "0077774644020"]);
  assert.deepEqual(L.barcodeVariants("5 099902 894225"), ["5099902894225"]);
  assert.ok(L.isBarcode("5 099902 894225"));
  assert.ok(!L.isBarcode("1984"));
});
test("Filtern und Sortieren", () => {
  const mk = (artist, title, year, kinds) => ({ artist, title, year, kinds, genres: ["Rock"], label: "", format: "", added: "2020-01-0" + (year % 9 + 1) });
  const all = [mk("The Who", "Tommy", 1969, ["lp"]), mk("Ärzte", "Debil", 1984, ["cd"]), mk("Motörhead", "Bomber", 1979, ["lp"])];
  assert.deepEqual(L.filterItems(all, {}).map((a) => a.artist), ["Ärzte", "Motörhead", "The Who"]);
  assert.equal(L.filterItems(all, { q: "motorhead 79" }).length, 1);
  assert.equal(L.filterItems(all, { kind: "lp" }).length, 2);
  assert.equal(L.groupOf(all[0], "artist"), "W");
  assert.equal(L.groupOf(all[1], "artist"), "A");
  assert.equal(L.groupOf(all[0], "year"), "1960er");
});
test("Nach Wert sortieren: teuerste zuerst, ohne Preis ans Ende", () => {
  const mk = (id, artist) => ({ id, artist, title: "x", year: 1980, kinds: [], genres: [] });
  const p = { 1: 5, 3: 40.5 };
  const out = L.filterItems([mk(1, "A"), mk(2, "B"), mk(3, "C")], { sort: "value", priceOf: (a) => p[a.id] || 0 });
  assert.deepEqual(out.map((a) => a.id), [3, 1, 2]);
  assert.equal(L.groupOf(out[0], "value"), "");
});
test("Serienmodus fügt nur Eindeutiges hinzu", () => {
  const a = { id: 1, master_id: 9 }, b = { id: 2, master_id: 9 }, c = { id: 3, master_id: 8 }, d = { id: 4, master_id: 0 };
  assert.equal(L.autoPick([], true), null);
  assert.equal(L.autoPick([a], false), a);
  assert.equal(L.autoPick([a, b], false), null);
  assert.equal(L.autoPick([a, b], true), a);
  assert.equal(L.autoPick([a, c], true), null);
  assert.equal(L.autoPick([d, { ...d, id: 5 }], true), null);
});
test("Songsuche", () => {
  const jazz = { artist: "Queen", title: "Jazz", year: 1978, kinds: [], genres: [] };
  const tracks = L.trackTitles({ tracklist: [{ type_: "heading", title: "Seite A" }, { type_: "track", title: "Mustapha" },
    { type_: "index", title: "Suite", sub_tracks: [{ type_: "track", title: "Déjà Vu" }] }] });
  assert.deepEqual(tracks, ["Mustapha", "Suite", "Déjà Vu"]);
  const hit = (q) => L.searchHit(jazz, L.searchWords(q), tracks);
  assert.equal(hit("jazz"), "");
  assert.equal(hit("deja"), "Déjà Vu");
  assert.equal(hit("queen mustapha"), "Mustapha");
  assert.equal(hit("mustapha suite"), null);
  assert.equal(L.filterItems([jazz], { q: "mustapha", tracksOf: () => tracks }).length, 1);
  assert.equal(L.filterItems([jazz], { q: "mustapha" }).length, 0);
});
test("Alben pro Zeile", () => {
  assert.equal(L.colsFor(358, 0), 2);
  assert.equal(L.colsFor(1138, 0), 6);
  assert.equal(L.colsFor(358, 358 / 4), 4);
  assert.equal(L.colsFor(358, 358), 1);
  assert.equal(L.colsFor(358, 1), 5);
});
test("Links", () => {
  assert.equal(L.tidalUrl({ artist: "AC/DC", title: "Back & Black" }), "https://tidal.com/search?q=AC%2FDC%20Back%20%26%20Black");
  assert.equal(L.tidalUrl({ artist: "Various", title: "X" }), "https://tidal.com/search?q=X");
});
test("Tidal-Treffer", () => {
  const f = (id, title, ...artists) => ({ id, title, artists });
  const jazz = { artist: "Queen", title: "Jazz" };
  assert.equal(L.matchTidal(jazz, [f("1", "Jazz", "Andere"), f("2", "Jazz (2011 Remaster)", "Queen"), f("3", "Jazz", "Queen")]), "3");
  assert.equal(L.matchTidal(jazz, [f("1", "Jazz Hits", "Queen"), f("2", "Jazz (Deluxe Edition)", "Queen")]), "2");
  assert.equal(L.matchTidal(jazz, [f("1", "Jazz", "Queens Of Jazz")]), "");
  assert.equal(L.matchTidal({ artist: "The Beatles", title: "Abbey Road" }, [f("7", "Abbey Road - 2019 Remaster", "Beatles")]), "7");
  assert.equal(L.matchTidal({ artist: "Simon & Garfunkel", title: "Bookends" }, [f("8", "Bookends", "Simon and Garfunkel")]), "8");
  assert.equal(L.matchTidal({ artist: "初音", title: "初音" }, [f("9", "別", "別")]), "");
});
test("Mac erkennen", () => {
  assert.ok(L.isMac({ platform: "MacIntel", maxTouchPoints: 0 }));
  assert.ok(!L.isMac({ platform: "MacIntel", maxTouchPoints: 5 })); // iPad
  assert.ok(!L.isMac({ platform: "iPhone", maxTouchPoints: 5 }));
  assert.equal(L.tidalAppUrl("42"), "tidal://album/42");
});
test("Bildersuche auswerten", () => {
  const r = L.webHints({ bestGuessLabels: [{ label: "neu lp" }], webEntities: [{ description: "Neu!" }, {}],
    pagesWithMatchingImages: [{ url: "https://www.discogs.com/de/release/123-Neu-Neu", pageTitle: "<b>Neu!</b> - Neu!" },
      { url: "https://www.discogs.com/Neu-Neu/master/45?x=1" }, { url: "https://discogs.com/artist/9" }, { url: "https://www.discogs.com/release/123" }] });
  assert.deepEqual(r.discogs, [{ type: "release", id: "123", sure: false }, { type: "master", id: "45", sure: false }]);
  assert.deepEqual(r.hints, ["neu lp", "Neu! - Neu!", "Neu!"]);
  assert.deepEqual(L.webHints(undefined), { discogs: [], hints: [], guess: "", pages: 0 });
});
test("Bildersuche schlägt falschen Vorschlag", () => {
  const list = [{ artist: "Queen", title: "Jazz" }, { artist: "Der Plan", title: "Geri Reig" }];
  const hints = ["der plan geri reig", "Der Plan - Geri Reig (Vinyl)", "Jazz Musik"];
  assert.deepEqual(L.rankAlbums(list, hints).map((a) => [a.title, a.score]), [["Geri Reig", 2], ["Jazz", 0]]);
  assert.equal(L.rankAlbums(list, [])[0].title, "Jazz");
  assert.equal(L.guessQuery("Neu! 75 Vinyl LP album cover"), "neu 75");
});
test("Discogs-Bild schlägt Discogs-Seite", () => {
  const path = btoa("s3://discogs-database-images/R-777-1562.jpeg").replace(/=+$/, "").match(/.{1,16}/g).join("/");
  const url = `https://i.discogs.com/Sig-nature_x/rs:fit/g:sm/q:40/h:150/w:150/${path}.jpeg`;
  assert.equal(L.releaseOfImage(url), "777");
  assert.equal(L.releaseOfImage("https://img.discogs.com/abc=/fit-in/300x300/discogs-images/R-42-123.jpeg.jpg"), "42");
  assert.equal(L.releaseOfImage("https://img.discogs.com/discogs-images/A-42-123.jpeg.jpg"), "");
  assert.equal(L.releaseOfImage("https://example.com/R-42-1.jpg"), "");
  const r = L.webHints({ pagesWithMatchingImages: [{ url: "https://www.discogs.com/release/9-Hot-Snakes-Peel-Sessions", pageTitle: "Hot Snakes - Peel Sessions", partialMatchingImages: [{ url }] }] });
  assert.deepEqual(r.discogs, [{ type: "release", id: "777", sure: true }]);
  const ranked = L.rankAlbums([{ artist: "Hot Snakes", title: "Peel Sessions", sure: false }, { artist: "RFTC", title: "Fire", sure: true }], r.hints);
  assert.deepEqual(ranked.map((a) => [a.artist, a.score]), [["RFTC", 100], ["Hot Snakes", 0]]);
});
test("Format bevorzugen", () => {
  const cd = { id: 1, format: ["CD", "Album"] }, lp = { id: 2, format: ["Vinyl", "LP"] }, sacd = { id: 3, format: ["SACD"] };
  assert.deepEqual(L.preferFormat([lp, cd, sacd], "CD"), [cd]);
  assert.deepEqual(L.preferFormat([lp, cd, sacd], "CD", (r) => r.id === 3), [cd, sacd]);
  assert.deepEqual(L.preferFormat([lp, sacd], "CD"), [lp, sacd]);
  assert.deepEqual(L.preferFormat([lp, cd], ""), [lp, cd]);
});
test("Cover-Ausschnitt", () => {
  const b = L.coverBox([168, 61, 852, 967]);
  assert.ok(Math.abs(b.w - 0.906) < 1e-9 && Math.abs(b.h - 0.684) < 1e-9);
  for (const bad of [null, [1, 2, 3], [0, 0, 1000, 1000], [500, 500, 600, 600], [900, 0, 100, 1000], ["a", 0, 1, 2]]) assert.equal(L.coverBox(bad), null);
});
test("Cover-Antwort lesen", () => {
  const r = L.readCoverAnswer('```json\n{"text":["NEU!",5],"catno":"","albums":[{"artist":"Neu!","title":"Neu! 75"},{"artist":"NEU","title":"neu 75"},{"artist":"","title":""}]}\n```');
  assert.deepEqual(r, { text: ["NEU!"], catno: "", box: null, albums: [{ artist: "Neu!", title: "Neu! 75" }] });
  assert.deepEqual(L.readCoverAnswer("keine Ahnung"), { text: [], catno: "", box: null, albums: [] });
});
test("Gemini-Modellwahl", () => {
  const m = (n) => ({ name: "models/" + n, supportedGenerationMethods: ["generateContent"] });
  assert.deepEqual(L.pickFlashModels([m("gemini-2.5-flash"), m("gemini-3.5-flash-lite"), m("gemini-3.8-flash"), m("gemini-3.1-flash-image"), m("gemini-3-flash-preview")]),
    ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-3.5-flash-lite"]);
});
test("Anmerkungen", () => assert.equal(L.plainNotes("Von [a=Queen] [url=http://x]hier[/url] [b]fett[/b]"), "Von Queen hier fett"));
