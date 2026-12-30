// 青空文庫の作品一覧（index.tsv.gz）を読み、題名・作者（かなの読みも）で探す。
(() => {
  // 作品一覧と本文は、青空文庫の GitHub ミラー（CORS 可）から取る。公式サイト www.aozora.gr.jp は CORS を許可していない。
  const INDEX_URL = "https://raw.githubusercontent.com/zmlworks/aozora-orb-viewer/main/index.tsv.gz";
  const TEXT_BASE = "https://raw.githubusercontent.com/aozorahack/aozorabunko_text/master/cards/";
  const CACHE = "aozora-orb-viewer-index";

  function parseIndex(tsv) {
    return tsv.split("\n").filter(Boolean).map((line) => {
      const [title, reading, author, kana, path, kana_type] = line.split("\t");
      return { title, reading, author, kana, path, kana_type };
    });
  }
  const textUrl = (path) => {
    const [person, file] = path.split("/");
    return TEXT_BASE + person.padStart(6, "0") + "/files/" + file + "/" + file + ".txt";
  };

  // 比べるための形: 全角半角をそろえ、カタカナはひらがなにし、空白と記号を除く。
  const norm = (s) => (s || "").normalize("NFKC").toLowerCase().replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s\u3000・=＝]/g, "");

  // 空白で区切った語がすべて、題名か作者（読みを含む）のどこかにあれば一致。題名がそのままの語で始まるものを先に出す。
  function search(list, query, limit = 50) {
    const words = query.normalize("NFKC").split(/[\s\u3000]+/).map(norm).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const w of list) {
      if (!w.key) w.key = [w.title, w.reading, w.author, w.kana].map(norm);
      if (!words.every((q) => w.key.some((k) => k.includes(q)))) continue;
      const rank = w.key[0] === words[0] ? 0 : w.key[0].startsWith(words[0]) ? 1 : 2;
      hits.push([rank, w]);
    }
    return hits.sort((a, b) => a[0] - b[0]).slice(0, limit).map((h) => h[1]);
  }

  // 全作品から重複なしで選ぶ。
  function randomWorks(list, count = 10) {
    const picked = [], n = Math.min(count, list.length), seen = new Set();
    while (picked.length < n) {
      const i = Math.floor(Math.random() * list.length);
      if (!seen.has(i)) { seen.add(i); picked.push(list[i]); }
    }
    return picked;
  }

  let memory = null;   // Cache API が使えないときの控え（この画面を開いているあいだだけ）
  async function gunzip(buf) {
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  // 作品一覧を返す。一度取ったらブラウザに保存し、refresh のときだけ取り直す。
  async function loadIndex(refresh) {
    let cache = null;
    try { cache = await caches.open(CACHE); } catch {}
    if (!refresh) {
      if (memory) return memory;
      try { const hit = cache && await cache.match(INDEX_URL); if (hit) return (memory = parseIndex(await hit.text())); } catch {}
    }
    let buf;
    try {
      const res = await fetch(INDEX_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      buf = await res.arrayBuffer();
    } catch {
      throw new Error("作品一覧を取得できませんでした。インターネット接続を確かめてください。");
    }
    const tsv = await gunzip(buf);
    memory = parseIndex(tsv);
    try { if (cache) await cache.put(INDEX_URL, new Response(tsv)); } catch {}
    return memory;
  }
  async function fetchText(path) {
    let res;
    try { res = await fetch(textUrl(path)); }
    catch { throw new Error("本文を取得できませんでした。インターネット接続を確かめてください。"); }
    if (!res.ok) throw new Error("本文を取得できませんでした（HTTP " + res.status + "）。");
    // ミラーの本文は Shift_JIS。文字コードは既存の読み込みと同じように見分ける。
    return Aozora.decode(await res.arrayBuffer()).text;
  }

  globalThis.AozoraSearch = { INDEX_URL, parseIndex, textUrl, norm, search, randomWorks, loadIndex, fetchText };
})();
