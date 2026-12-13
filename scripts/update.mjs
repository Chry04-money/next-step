// Aggiorna site/data.js: prezzi (Yahoo Finance) e notizie (feed RSS ANSA).
// Gira su GitHub Actions ogni 30 minuti. Nessuna chiave necessaria.
import fs from "node:fs";
const FILE = new URL("../site/data.js", import.meta.url);
const raw = fs.readFileSync(FILE, "utf8").trim();
const PM = JSON.parse(raw.slice(raw.indexOf("=") + 1).replace(/;\s*$/, ""));
const UA = { "User-Agent": "Mozilla/5.0 (compatible; PiazzaMercati/1.0)" };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, type = "json") {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
      if (r.ok) return type === "json" ? await r.json() : await r.text();
    } catch (_) {}
    await sleep(1500 * (i + 1));
  }
  return null;
}
const bars = res => {
  const q = res?.indicators?.quote?.[0]; if (!q || !res.timestamp) return [];
  const r4 = v => Math.round(v * 1e6) / 1e6;
  return res.timestamp.map((t, i) => [t, q.open[i], q.high[i], q.low[i], q.close[i]])
    .filter(b => b.slice(1).every(v => v != null)).map(b => [b[0], ...b.slice(1).map(r4)]);
};
let okP = 0;
for (const sym of Object.keys(PM.OH)) {
  const base = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}`;
  const [h, d] = [await get(base + "?range=5d&interval=1h"), await get(base + "?range=6mo&interval=1d")];
  const hb = bars(h?.chart?.result?.[0]), db = bars(d?.chart?.result?.[0]);
  if (hb.length > 5 && db.length > 20) { PM.OH[sym] = { h: hb.slice(-120), d: db.slice(-180) }; okP++; }
  else console.log("prezzi non aggiornati per", sym);
  await sleep(300);
}
// --- notizie ---
const rss = xml => [...(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
  const g = t => (m[1].match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)) || [])[1]?.trim() || "";
  return { t: g("title").replace(/^>>>ANSA\/\s*/, ""), d: g("description"), u: g("link"), p: new Date(g("pubDate")) };
}).filter(x => x.t && /^https:\/\//.test(x.u) && !isNaN(x.p));
const eco = rss(await get("https://www.ansa.it/sito/notizie/economia/economia_rss.xml", "text"));
const mondo = rss(await get("https://www.ansa.it/sito/notizie/mondo/mondo_rss.xml", "text"));
const rome = (d, o) => d.toLocaleString("it-IT", { timeZone: "Europe/Rome", ...o });
const isoRome = d => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const uniq = L => { const s = new Set(); return L.filter(x => { const k = x.t.toLowerCase().replace(/[^a-z]/g, "").slice(0, 28); if (s.has(k)) return false; s.add(k); return true; }); };
if (eco.length) PM.ECO = uniq(eco).sort((a, b) => b.p - a.p).map(x => [x.t, x.d, x.u, rome(x.p, { day: "2-digit", month: "2-digit" }) + "\n" + rome(x.p, { hour: "2-digit", minute: "2-digit" })]);
if (mondo.length) PM.MONDO = uniq(mondo).sort((a, b) => b.p - a.p).map(x => ({ t: x.t, d: x.d, u: x.u, ts: x.p.getTime() }));
const CAT = [["crypto", /bitcoin|cripto|crypto|ethereum|blockchain/i], ["energia", /petrolio|brent|\bgas\b|energi|opec|carburant/i], ["italia", /piazza affari|borsa.*milano|milano|ftse|\bbtp\b|spread/i], ["mercati", /borsa|borse|wall street|\bfed\b|\bbce\b|tass|inflazion|dollaro|\boro\b|mercati|nasdaq|nvidia/i]];
const GEO = /guerra|iran|israel|ucrain|russi|\bcina\b|trump|hormuz|nato|attacc|tregua|missil|dazi/i;
const imp = s => /\bfed\b|\bbce\b|tassi|inflazion|guerra|hormuz|crollo|tregua|dazi|recession/i.test(s) ? 3 : /borsa|borse|spread|wall street|\boro\b|bitcoin|petrolio|pil\b/i.test(s) ? 2 : 1;
const cand = [];
for (const x of uniq(eco)) { const s = x.t + " " + x.d; const c = CAT.find(([, r]) => r.test(s)); if (c) cand.push({ ...x, c: c[0] }); }
let ng = 0;
for (const x of uniq(mondo).sort((a, b) => b.p - a.p)) { const s = x.t + " " + x.d; if (GEO.test(s) && ng < 6) { cand.push({ ...x, c: "geopolitica" }); ng++; } }
cand.sort((a, b) => b.p - a.p);
const meta = (html, p) => (html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']+)`, "i")) || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${p}["']`, "i")) || [])[1];
const news = [];
for (const x of cand.slice(0, 20)) {
  const html = (await get(x.u, "text")) || "";
  const img = meta(html, "og:image");
  const s = x.t + " " + x.d;
  news.push({ c: x.c, t: x.t, s: "ANSA", u: x.u, ts: isoRome(x.p), d: x.d, i: imp(s), ...(img && /^https:\/\/.+\.(jpe?g|png|webp)(\?|$)/i.test(img) ? { img } : {}) });
  await sleep(250);
}
if (news.length >= 6) PM.NEWS = news;
else PM.NEWS = [...news, ...PM.NEWS.filter(n => !news.some(m => m.u === n.u))].slice(0, 24);
PM.at = Math.floor(Date.now() / 1000);
fs.writeFileSync(FILE, "window.PM=" + JSON.stringify(PM) + ";\n");
console.log(`prezzi aggiornati: ${okP}/${Object.keys(PM.OH).length}, notizie: ${news.length}, eco: ${PM.ECO.length}, mondo: ${PM.MONDO.length}`);
if (okP === 0 && !eco.length) process.exit(1);
