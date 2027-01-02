import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import zlib from "node:zlib";
const require = createRequire(import.meta.url);
require("../src/aozora.js");
require("../src/orb.js");
const A = globalThis.Aozora, O = globalThis.Orb;

test("青空文庫: ヘッダーとフッターを外し、題と作者を取る", () => {
  const t = "羅生門\n芥川龍之介\n\n----------\n凡例\n----------\n\n本文。\n\n底本：「羅生門」\n入力：誰か\n";
  const m = A.splitMeta(t);
  assert.equal(m.title, "羅生門");
  assert.equal(m.author, "芥川龍之介");
  assert.equal(m.body, "本文。");
});

test("青空文庫: ルビ・注記・改ページ・縦中横", () => {
  const p = A.parse("題\n作者\n\n----------\n凡例\n----------\n\n｜暮方《くれがた》と漢字《かんじ》。12年と3.14。［＃「ママ」］\n［＃改ページ］\n次※［＃「口＋世」、第3水準1-15-23］");
  assert.equal(p.chunks.length, 2);
  assert.match(p.chunks[0], /<ruby>暮方<rt>くれがた<\/rt><\/ruby>/);
  assert.match(p.chunks[0], /<ruby>漢字<rt>かんじ<\/rt><\/ruby>/);
  assert.match(p.chunks[0], /<span class="tcy">12<\/span>/);
  assert.doesNotMatch(p.chunks[0], /tcy">14/);
  assert.doesNotMatch(p.chunks[0], /ママ/);
  assert.match(p.chunks[1], /口＋世/);
  assert.doesNotMatch(A.parse("12", { tcy: false }).chunks[0], /tcy/);
});

test("青空文庫: Shift_JIS と UTF-8 を見分ける", () => {
  assert.equal(A.decode(Buffer.from("あ", "utf8")).encoding, "UTF-8");
  assert.equal(A.decode(Uint8Array.from([0x82, 0xa0])).text, "あ");
});

test("青空文庫: zip の中の txt", async () => {
  const data = Buffer.from("蜘蛛の糸\n", "utf8");
  const comp = zlib.deflateRawSync(data);
  const name = Buffer.from("kumo.txt");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const cd = Buffer.concat([central, name]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(30 + name.length + comp.length, 16);
  const zip = Buffer.concat([local, name, comp, cd, eocd]);
  const r = await A.unzipText(zip, async (d) => zlib.inflateRawSync(d));
  assert.equal(r.text, "蜘蛛の糸\n");
});

test("文の区切り: 数字のピリオドや ... では切らない", () => {
  assert.deepEqual(O.splitSentences("これは1.0.111です。次は3.14だ！"), ["これは1.0.111です。", "次は3.14だ！"]);
  assert.deepEqual(O.splitSentences("えっ？ そう。「はい。」おわり"), ["えっ？", " そう。", "「はい。」", "おわり"]);
  assert.deepEqual(O.splitSentences("Wait. Go."), ["Wait.", " Go."]);
  assert.deepEqual(O.splitSentences("そして... 終わり"), ["そして... 終わり"]);
});

const cols = [
  { left: 300, right: 340, top: 50, bottom: 650 },
  { left: 240, right: 280, top: 50, bottom: 650 },
  { left: 180, right: 220, top: 50, bottom: 650 },
].map((c) => ({ ...c, baseLeft: c.left, baseRight: c.right }));
const chars = [];
for (const c of cols) for (let y = 60; y < 640; y += 32) chars.push({ left: c.left + 4, right: c.right - 4, top: y, bottom: y + 30, em: 32 });
const cfg = { ...O.DEFAULTS, order: "sentence" };

test("玉の通り道: 文単位で逆は、文の終わりの列の下から上へ", () => {
  const page = { cols, chars, sents: [[{ c: 0, top: 60, bottom: 300 }, { c: 1, top: 50, bottom: 200 }], [{ c: 1, top: 210, bottom: 640 }, { c: 2, top: 50, bottom: 400 }]] };
  const passes = O.buildPasses(page, cfg);
  // 文 1: 列 1 の左半分、列 0 と列 1 のあいだ、列 0 の右半分
  assert.deepEqual(passes.slice(0, 3).map((p) => p.show), [
    [{ c: 1, side: "left" }],
    [{ c: 0, side: "left" }, { c: 1, side: "right" }],
    [{ c: 0, side: "right" }],
  ]);
  assert.ok(passes.every((p) => p.dir === -1));
  const p = passes[0];
  const a = O.orbAt(passes, p.t0 + p.dur * 0.2), b = O.orbAt(passes, p.t0 + p.dur * 0.8);
  assert.ok(a.y > b.y, "下から上へ動く");
  // パスのあいだの間は玉がない
  assert.equal(O.orbAt(passes, p.t0 + p.dur + 0.01), null);
});

test("玉の通り道: 普通は右の列から、上から下へ", () => {
  const passes = O.buildPasses({ cols, chars, sents: [] }, { ...cfg, order: "normal" });
  assert.deepEqual(passes[0].show, [{ c: 0, side: "right" }]);
  assert.deepEqual(passes[passes.length - 1].show, [{ c: 2, side: "left" }]);
  const p = passes[1];
  assert.ok(O.orbAt(passes, p.t0 + p.dur * 0.2).y < O.orbAt(passes, p.t0 + p.dur * 0.8).y);
});

test("長い空白は飛ばす", () => {
  const c = cols[0];
  const sparse = [{ left: 304, right: 336, top: 60, bottom: 90, em: 32 }, { left: 304, right: 336, top: 500, bottom: 530, em: 32 }];
  const dense = [];
  for (let y = 60; y < 530; y += 32) dense.push({ left: 304, right: 336, top: y, bottom: y + 30, em: 32 });
  const one = { cols: [c], sents: [] };
  const a = O.buildPasses({ ...one, chars: sparse }, { ...cfg, order: "normal" });
  const b = O.buildPasses({ ...one, chars: dense }, { ...cfg, order: "normal" });
  assert.equal(a[0].legs.length, 2);
  assert.ok(a[0].dur < b[0].dur);
});

test("合成: 止まっているあいだは全行を隠し、玉の中は半分だけ見せる", () => {
  const w = 400, h = 700;
  const base = new Uint8ClampedArray(w * h * 4).fill(255);
  const page = { cols, chars, sents: cols.map((c, i) => [{ c: i, top: 50, bottom: 650 }]), base, ink: null, w, h };
  const out = new Uint8ClampedArray(w * h * 4);
  const passes = O.buildPasses(page, cfg);
  const px = (x, y) => [...out.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];
  const p0 = passes[0];
  O.compose(page, passes, p0.t0 + p0.dur + 0.01, cfg, out);
  assert.deepEqual(px(320, 300), [188, 220, 247]);          // 間は全部パステル（1 文目は空色）
  const t = p0.t0 + p0.dur * 0.5, orb = O.orbAt(passes, t);
  page.bands = null;
  O.compose(page, passes, t, cfg, out);
  const c = cols[p0.show[0].c];
  const y = Math.round(orb.y) + 20;                          // 点を避ける
  const left = px(Math.round(c.left + 5), y), right = px(Math.round(c.right - 5), y);
  // 見せる側は白（青が重なる）、隠す側はパステルに青
  assert.notDeepEqual(left, right);
  assert.deepEqual(px(Math.round(cols[2].left + 5), 300), [251, 234, 176]);  // 玉の外は全行隠し（3 文目は黄）
});

require("../src/search.js");
const S = globalThis.AozoraSearch;
const zlib2 = zlib;
test("作品一覧: 読み込みと題名・作者・かなでの検索", async () => {
  const fs = require("node:fs");
  const tsv = zlib2.gunzipSync(fs.readFileSync(new URL("../index.tsv.gz", import.meta.url))).toString("utf8");
  const list = S.parseIndex(tsv);
  assert.ok(list.length > 16000);
  assert.ok(list.every((w) => /^\d+\/\w+$/.test(w.path)));
  const r1 = S.search(list, "羅生門");
  assert.ok(r1.some((w) => w.author === "芥川 竜之介"));
  assert.equal(r1[0].title, "羅生門");
  assert.ok(S.search(list, "らしょうもん").some((w) => w.title === "羅生門"));
  assert.ok(S.search(list, "ラショウモン").some((w) => w.title === "羅生門"));
  const r2 = S.search(list, "ぎんがてつどうのよる");
  assert.ok(r2.length >= 3 && r2.every((w) => w.title.includes("銀河鉄道の夜")));
  assert.ok(S.search(list, "銀河鉄道 宮沢").every((w) => w.author.includes("宮沢")));
  assert.ok(S.search(list, "みやざわけんじ").some((w) => w.author === "宮沢 賢治"));
  assert.equal(S.search(list, "   ").length, 0);
  assert.equal(S.search(list, "存在しない題名xyzzy").length, 0);
  assert.equal(S.textUrl("879/127_ruby_150"), "https://raw.githubusercontent.com/aozorahack/aozorabunko_text/master/cards/000879/files/127_ruby_150/127_ruby_150.txt");
});

test("ルビのある列: 境目と玉は本文の中心、ルビは右半分と一緒に隠す・見せる", () => {
  require("../src/layout.js");
  const L = globalThis.Layout;
  const saved = { document: globalThis.document, NodeFilter: globalThis.NodeFilter };

  // 2 列の本文。右の列はすべてルビ付き。
  function flowFor(withRuby) {
    const root = { nodeType: 1, style: {}, closest: () => null };
    const textNode = (value, left, right, top, parent = root) => ({ nodeType: 3, nodeValue: value, parentElement: parent, rect: { left, right, top, bottom: top + 40, width: right - left, height: 40 } });
    const nodes = [], rts = [];
    for (let i = 0; i < 5; i++) {
      const top = 50 + i * 40;
      if (withRuby) {
        const ruby = { nodeType: 1, childNodes: [], closest: (q) => q === "ruby" ? ruby : null };
        const base = textNode("蜘蛛"[i % 2], 300, 340, top, ruby);
        const rt = { nodeType: 1, parentElement: ruby, closest: (q) => q === "rt" || q === "ruby" ? rt : null };
        const reading = textNode("く", 340, 360, top, rt);
        rt.nodes = [reading]; ruby.childNodes = [base, rt];
        nodes.push(base, reading); rts.push(rt);
      } else nodes.push(textNode("あ", 300, 340, top));
    }
    nodes.push(...[0, 1, 2, 3, 4].map((i) => textNode("い", 220, 260, 50 + i * 40)));
    root.nodes = nodes;
    root.querySelectorAll = () => rts;
    return root;
  }
  const stage = { style: {}, offsetWidth: 400, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400 }) };
  try {
    globalThis.NodeFilter = { SHOW_TEXT: 4 };
    globalThis.document = {
      createTreeWalker(root) { let i = 0; return { nextNode: () => root.nodes[i++] || null }; },
      createRange() { let n; return { setStart(node) { n = node; }, setEnd() {}, getBoundingClientRect() { return n.rect; } }; },
    };
    const c = { ...cfg, width: 400, height: 300, margin: 0, fontSize: 40, order: "normal", dot: false, orbAlpha: 0 };
    const measure = (withRuby, opts = c) => {
      const flow = flowFor(withRuby);
      const pages = L.indexPages(L.paginate(stage, [flow], opts));
      return { pages, info: L.show(stage, [flow], pages[0], opts) };
    };
    const { pages, info } = measure(true);
    const rubyCol = info.cols[0], plainCol = info.cols[1];
    assert.equal(info.cols.length, 2);
    assert.deepEqual([rubyCol.baseLeft, rubyCol.baseRight, rubyCol.left, rubyCol.right], [300, 340, 300, 360]);
    assert.deepEqual([plainCol.baseLeft, plainCol.baseRight, plainCol.left, plainCol.right], [220, 260, 220, 260]);
    assert.equal(pages[0].shift, 400 - 360);                 // ルビまでページに入れる
    assert.deepEqual(info.sents[0].map((s) => [s.c, s.top, s.bottom]), [[0, 50, 250], [1, 50, 250]]);
    assert.equal(measure(true, { ...c, width: 135 }).pages.length, 2);   // 140 必要（ルビ込み）
    assert.equal(measure(false, { ...c, width: 135 }).pages.length, 1);

    const passes = O.buildPasses(info, c);
    assert.deepEqual(passes.map((p) => p.cx), [330, 280, 230]);
    assert.equal(passes[0].D, O.buildPasses(measure(false).info, c)[0].D);
    assert.deepEqual(O.splits(rubyCol, 0.5), { leftEnd: 320, rightStart: 320 });

    const w = 400, h = 300, out = new Uint8ClampedArray(w * h * 4);
    const base = new Uint8ClampedArray(w * h * 4).fill(255);
    const page = { ...info, base, ink: null, w, h };
    const px = (x, y = 160) => [...out.slice((y * w + x) * 4, (y * w + x) * 4 + 3)];
    const white = [255, 255, 255], pastel = [188, 220, 247];
    // 玉を対象の列の中央に固定して、左半分・右半分をそれぞれ見せる
    for (const orbAll of [true, false]) {
      for (const side of ["left", "right"]) {
        passes[0] = { ...passes[0], cx: 320, show: [{ c: 0, side }] };
        page.bands = null;
        const mask = orbAll ? pastel : [32, 32, 32];
        O.compose(page, passes, passes[0].dur / 2, { ...c, orbAll }, out);
        if (side === "left") {
          assert.deepEqual([px(319), px(320), px(350)], [white, mask, mask]);
        } else {
          assert.deepEqual([px(319), px(320), px(350)], [mask, white, white]);
        }
        if (orbAll || side === "left") assert.deepEqual(px(350, 240), mask);   // 玉の外のルビも隠す
      }
    }
    page.bands = null;
    O.compose(page, passes, passes[0].dur + 0.01, c, out);
    assert.deepEqual([px(300), px(320), px(359)], [pastel, pastel, pastel]);
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  }
});

test("ルビ: ルビを表示しないときは親文字だけ、表示するときは今までどおり", () => {
  const t = "題\n作者\n\n----------\n凡例\n----------\n\n｜暮方《くれがた》と漢字《かんじ》。";
  const off = A.parse(t, { ruby: false }).chunks[0];
  assert.doesNotMatch(off, /<ruby>|<rt>/);
  assert.match(off, /暮方と漢字。/);
  assert.match(A.parse(t, { ruby: true }).chunks[0], /<ruby>暮方<rt>くれがた<\/rt><\/ruby>/);
  assert.match(A.parse(t).chunks[0], /<rt>/);
});

test("既定: 速さ 190、最初に隠す側は右、進み方は文単位で逆", () => {
  assert.equal(O.DEFAULTS.speed, 190);
  assert.equal(O.DEFAULTS.hideSide, "right");
  assert.equal(O.DEFAULTS.order, "sentence");
  const passes = O.buildPasses({ cols, chars, sents: [[{ c: 0, top: 60, bottom: 300 }, { c: 1, top: 50, bottom: 200 }]] }, { ...O.DEFAULTS });
  // 文単位で逆は、隣り合う列の半分をまとめて見せる。文の終わりの列の左半分から始まる
  assert.deepEqual(passes.map((p) => p.show), [
    [{ c: 1, side: "left" }],
    [{ c: 0, side: "left" }, { c: 1, side: "right" }],
    [{ c: 0, side: "right" }],
  ]);
  assert.ok(passes.every((p) => p.dir === -1));
});

test("ダークの配色: パステルは暗い 5 色になる", () => {
  const page = { cols, chars, sents: cols.map((c, i) => [{ c: i, top: 50, bottom: 650 }]) };
  const light = O.bandsOf(page, { ...cfg, dark: false }).map((b) => b[0].color);
  const dark = O.bandsOf(page, { ...cfg, dark: true }).map((b) => b[0].color);
  assert.deepEqual(light, O.PASTEL.slice(0, 3));
  assert.equal(new Set(dark).size, 3);
  for (const c of dark) {
    assert.ok(!O.PASTEL.includes(c));
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
    assert.ok(r + g + b < 300, c);
  }
});

test("文の区切り: 」』）の直後で切れ、会話の中の。でも切れる", () => {
  assert.deepEqual(O.splitSentences("「いや、いや、命のあるものに違いない。可哀そうだ。」と、こう思い返した。次。"),
    ["「いや、いや、命のあるものに違いない。", "可哀そうだ。」", "と、こう思い返した。", "次。"]);
  assert.deepEqual(O.splitSentences("彼は言った。「行くぞ！」そして走った。（終わり。）"),
    ["彼は言った。", "「行くぞ！」", "そして走った。", "（終わり。）"]);
});

test("文の位置: ページの外（次のページ）の字を、ページの端の列に入れない", () => {
  require("../src/layout.js");
  const L = globalThis.Layout;
  const saved = { document: globalThis.document, NodeFilter: globalThis.NodeFilter };
  // 縦 5 字ずつの列を右から並べる。列の横位置は 300 から 60 ずつ左へ。
  const columnsText = ["あいうえお。", "かきくけこ。", "さしすせそ。", "たちつてと。", "なにぬねの。", "はひふへほ。"];
  const root = { nodeType: 1, style: {}, closest: () => null, querySelectorAll: () => [] };
  root.nodes = [];
  columnsText.forEach((text, c) => [...text].forEach((ch, i) => {
    const left = 340 - c * 60;
    root.nodes.push({ nodeType: 3, nodeValue: ch, parentElement: root, rect: { left, right: left + 40, top: 50 + i * 40, bottom: 90 + i * 40, width: 40, height: 40 } });
  }));
  const stage = { style: {}, offsetWidth: 400, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400 }) };
  try {
    globalThis.NodeFilter = { SHOW_TEXT: 4 };
    globalThis.document = {
      createTreeWalker(r) { let i = 0; return { nextNode: () => r.nodes[i++] || null }; },
      createRange() { let n; return { setStart(node) { n = node; }, setEnd() {}, getBoundingClientRect() { const dx = Number((/translateX\(([-\d.]+)px\)/.exec(root.style.transform || "") || [0, 0])[1]); return { ...n.rect, left: n.rect.left + dx, right: n.rect.right + dx }; } }; },
    };
    // 幅 126: 1 ページに 2 列ずつ。次のページの最初の列が、左の余白に少しだけ入る。
    const c = { width: 126, height: 300, margin: 4, fontSize: 40 };
    const pages = L.indexPages(L.paginate(stage, [root], c));
    assert.equal(pages.length, 3);
    const p0 = L.show(stage, [root], pages[0], c);
    assert.equal(p0.cols.length, 2);
    // 1 文 = 1 列。次のページの列の文が、左端の列に混ざらない。
    assert.deepEqual(p0.sents.map((ss) => ss.map((s) => s.c)), [[0], [1]]);
    const p1 = L.show(stage, [root], pages[1], c);
    assert.deepEqual(p1.sents.map((ss) => ss.map((s) => s.c)), [[0], [1]]);
    assert.equal(p1.sentOffset, 2);
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  }
});

test("文の区切り: ルビ・注記・見出し・字下げを含む青空文庫の本文", () => {
  const t = "題\n作者\n\n----------\n凡例\n----------\n\n［＃３字下げ］一、午后《ごご》の授業［＃「一、午后の授業」は中見出し］\n\n「ではみなさんは、そういうふうに川だと云《い》われたり、乳の流れたあとだと云われたりしていたこのぼんやりと白いものがほんとうは何かご承知ですか。」先生は、みんなに問《とい》をかけました。\n　カムパネルラが手をあげました。それから四五人手をあげました。\n「あの、牛乳が僕《ぼく》※［＃小書き平仮名ん、168-12］とこへ来なかったんです。」ジョバンニが｜勢《いきおい》よく云いました。";
  const html = A.parse(t, { ruby: true }).chunks.join("");
  const plain = html.replace(/<rt>[^<]*<\/rt>/g, "").replace(/<[^>]+>/g, "").replace(/\n/g, "");
  assert.deepEqual(O.splitSentences(plain), [
    "題作者一、午后の授業「ではみなさんは、そういうふうに川だと云われたり、乳の流れたあとだと云われたりしていたこのぼんやりと白いものがほんとうは何かご承知ですか。」",
    "先生は、みんなに問をかけました。",
    "　カムパネルラが手をあげました。",
    "それから四五人手をあげました。",
    "「あの、牛乳が僕※とこへ来なかったんです。」",
    "ジョバンニが勢よく云いました。",
  ]);
});

// 画面の設定処理を、簡単な DOM の代わりで動かす。
import fs from "node:fs";
import vm from "node:vm";
async function viewer(saved = null, systemDark = false, custom = null) {
  const read = (f) => fs.readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
  const html = read("index.html"), els = {};
  const element = () => {
    const e = {
      value: "", checked: false, hidden: false, textContent: "", children: [], listeners: {}, ops: [],
      style: { setProperty(k, v) { this[k] = v; } },
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
      closest() { return null; },
      appendChild(c) { this.children.push(c); },
      getContext() { return this.ctx; },
    };
    e.cloneNode = () => {
      const c = element();
      for (const [k, v] of Object.entries(e.style)) if (typeof v !== "function") c.style[k] = v;
      return c;
    };
    e.ctx = new Proxy({}, {
      get(target, k) {
        if (k in target) return target[k];
        return (...args) => { e.ops.push({ op: k, args, fill: target.fillStyle }); };
      },
      set(target, k, v) { target[k] = v; return true; },
    });
    return e;
  };
  for (const m of html.matchAll(/<(input|select|button|div|canvas|ul|textarea|span)\b[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const e = els[m[2]] = element();
    e.id = m[2];
    let text = "";
    Object.defineProperty(e, "textContent", { get() { return text; }, set(v) { text = v; if (v === "") e.children = []; } });
    e.type = (m[0].match(/\btype="([^"]+)"/) || [])[1] || "";
    e.value = (m[0].match(/\bvalue="([^"]*)"/) || [])[1] || "";
    e.checked = /\bchecked\b/.test(m[0]);
    if (m[1] === "select") {
      const rest = html.slice(m.index, html.indexOf("</select>", m.index));
      const opts = [...rest.matchAll(/<option\b[^>]*>/g)].map((o) => o[0]);
      const chosen = opts.find((o) => /\bselected\b/.test(o)) || opts[0];
      e.value = chosen.match(/\bvalue="([^"]*)"/)[1];
    }
  }
  const storage = new Map();
  if (saved) storage.set("aozora-orb-viewer.settings", JSON.stringify(saved));
  const dark = new Set();
  let currentCfg;
  const layout = { indexPages: (p) => p };
  let frames = [], now = 0;
  const events = {};
  const catalog = Array.from({ length: 30 }, (_, i) => ({ title: "作品" + i, reading: "", author: "作者", kana: "", path: "1/" + i, kana_type: "" }));
  let loads = 0;
  const document = {
    getElementById: (id) => els[id],
    createElement: element,
    querySelectorAll: () => Object.values(els),
    fonts: { ready: Promise.resolve() },
    body: { style: {}, classList: { add() {}, remove() {} } },
    documentElement: { clientWidth: 400, clientHeight: 800, style: { setProperty(k, v) { this[k] = v; } },
      classList: { toggle(k, on) { if (on) dark.add(k); else dark.delete(k); }, contains: (k) => dark.has(k) } },
  };
  const context = {
    document, window: {}, Aozora: A, getSelection: () => null, Orb: O, console, setTimeout, clearTimeout,
    devicePixelRatio: 1, addEventListener(type, fn) { (events[type] ||= []).push(fn); }, matchMedia: () => ({ matches: systemDark, addEventListener() {} }),
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    requestAnimationFrame: (fn) => { frames.push(fn); },
    performance: { now: () => now },
    Layout: layout,
  };
  // 表示するページの flow を返す
  layout.build = (stage, chunks, c) => {
    currentCfg = c; stage.style.background = c.bg; stage.style.color = c.fg;
    const f = element(); return [f];
  };
  layout.paginate = (stage, fs) => [0, 1].map(() => ({ flow: fs[0] }));
  layout.show = () => custom ? { ...custom } : ({ cols, chars, sents: cols.map((c, i) => [{ c: i, top: 50, bottom: 650 }]) });
  vm.createContext(context);
  vm.runInContext(read("search.js"), context);
  const searchApi = context.AozoraSearch;
  context.AozoraSearch = { ...searchApi, loadIndex: async () => { loads++; return catalog; } };
  vm.runInContext(read("app.js"), context);
  const settle = async () => { await new Promise((r) => setImmediate(r)); };
  await settle();
  return {
    els, dark, storage, document, frames: () => frames.length,
    cfg: () => currentCfg,
    loads: () => loads,
    async change(id, value) {
      if (typeof value === "boolean") els[id].checked = value; else els[id].value = value;
      for (const fn of els[id].listeners.change || []) fn();
      await settle();
    },
    event(type, e = {}) {
      for (const fn of events[type] || []) fn({ preventDefault() {}, isPrimary: true, target: els.stage, ...e });
    },
    async seek(t) {
      els.page.value = String(els.page.value || 1);
      els.page.onchange();
      this.event("keydown", { code: "Space" });
      now += t * 1000;
      const fs = frames; frames = [];
      for (const f of fs) f(now);
      this.event("keydown", { code: "Space" });
    },
  };
}

test("既定のダーク: 黒い玉に白い文字、玉の外はマスクのまま", async () => {
  const v = await viewer(null, false);
  assert.equal(v.els.theme.value, "dark");
  assert.ok(v.dark.has("dark"));
  const c = v.cfg();
  assert.deepEqual([c.bg, c.fg, c.orbFill, c.orbColor, c.orbAll], ["#000000", "#ffffff", "#000000", "#ffffff", true]);
  assert.equal(v.els.stage.style.background, "#000000");
  assert.equal(v.els.stage.style.color, "#ffffff");
  assert.equal(v.els.keepRead, undefined);
  assert.equal(v.storage.has("aozora-orb-viewer.settings"), false);

  const w = 400, h = 800;
  const base = new Uint8ClampedArray(w * h * 4);
  for (let k = 3; k < base.length; k += 4) base[k] = 255;
  const page = { cols, chars, sents: cols.map((c, i) => [{ c: i, top: 50, bottom: 650 }]), base, ink: null, w, h };
  const passes = O.buildPasses(page, { ...c, order: "normal" }), p = passes.find((p) => p.show.length === 2);
  const t = p.t0 + p.dur / 2, orb = O.orbAt(passes, t);
  const y = Math.round(orb.y) + 12;
  const right = cols[p.show[0].c];
  const x = Math.round(right.left) + 5;
  const out = new Uint8ClampedArray(w * h * 4);
  const px = (xx, yy) => [...out.slice((yy * w + xx) * 4, (yy * w + xx) * 4 + 3)];
  O.compose(page, passes, t, c, out);
  assert.deepEqual(px(x, y), [0, 0, 0]);                    // 玉の中で見せる部分は黒地
  const masked = [0x2b, 0x47, 0x66];
  assert.deepEqual(px(x, 620), masked);                     // 玉の外は隠す

  const end = O.pageDuration(passes);
  await v.seek(t);
  assert.ok(v.els.orbc.ops.some((o) => o.op === "fill" && o.fill === "rgba(0,0,0,0.8)"));
  assert.equal(v.els.inkclip.style.display, "");
  assert.equal(v.document.documentElement.style["--ink"], "#ffffff");
  assert.equal(v.els.top.ops.at(-1).op, "fill");            // 最後に中心の点を描く
  assert.ok(v.els.top.ops.some((o) => o.op === "fillRect" && o.fill === "#2b4766"));
  await v.seek(end + 0.05);
  assert.equal(v.els.mask.ops.at(-1).op, "fillRect");
  assert.equal(v.els.inkclip.style.display, "none");
  O.compose(page, passes, end + 0.05, c, out);
  assert.deepEqual(px(x, y), masked);

  const previous = await viewer({ theme: "dark", bg: "#000000", fg: "#ffffff", orbColor: "#ffffff", maskColor: "#3a3a3a", orbFill: "#3566cc", keepRead: true });
  assert.equal(previous.cfg().orbFill, "#3566cc");          // 保存した色は残す
  await previous.seek(end + 0.05);
  assert.equal(previous.els.mask.ops.at(-1).op, "fillRect");
  await previous.change("theme", "light");
  await previous.change("theme", "dark");
  assert.equal(previous.cfg().orbFill, "#000000");
});

test("玉の色: ダークとライトの両方で変更でき、保存した色は残る", async () => {
  const v = await viewer();
  assert.equal(v.els.orbFill.type, "color");
  for (const theme of ["dark", "light"]) {
    await v.change("theme", theme);
    assert.equal(v.cfg().orbFill, theme === "dark" ? "#000000" : "#0000ff");
    await v.change("orbFill", "#198754");
    assert.equal(v.cfg().orbFill, "#198754");
    const p = O.buildPasses({ cols, chars, sents: cols.map((c, i) => [{ c: i, top: 50, bottom: 650 }]) }, v.cfg())[0];
    await v.seek(p.t0 + p.dur / 2);
    assert.ok(v.els.orbc.ops.some((o) => o.op === "fill" && o.fill === "rgba(25,135,84,0.8)"));
  }
  const saved = JSON.parse(v.storage.get("aozora-orb-viewer.settings"));
  assert.equal(saved.orbFill, "#198754");
  assert.equal((await viewer(saved)).cfg().orbFill, "#198754");

  const old = await viewer({ theme: "light", bg: "#ffffff", fg: "#222222", orbColor: "#ff5000", maskColor: "#202020" });
  assert.deepEqual([old.els.theme.value, old.cfg().bg, old.cfg().fg, old.cfg().orbFill],
    ["light", "#ffffff", "#222222", "#0000ff"]);
  const oldDark = await viewer({ theme: "dark", bg: "#000000", fg: "#ffffff", orbColor: "#ffb000", maskColor: "#3a3a3a" });
  assert.equal(oldDark.cfg().orbColor, "#ffb000");
});

test("作品一覧: 全作品から重複なしでランダムに10件選ぶ", () => {
  const list = S.parseIndex(zlib.gunzipSync(fs.readFileSync(new URL("../index.tsv.gz", import.meta.url))).toString());
  const picked = S.randomWorks(list);
  assert.equal(picked.length, 10);
  assert.equal(new Set(picked.map((w) => w.path)).size, 10);
  assert.ok(picked.every((w) => list.includes(w)));
  const small = Array.from({ length: 30 }, (_, i) => ({ title: String(i) }));
  const copy = [...small];
  assert.deepEqual(S.randomWorks(small, 50).sort((a, b) => Number(a.title) - Number(b.title)), small);
  assert.deepEqual(small, copy);
  assert.deepEqual(S.randomWorks([]), []);
  // 一覧の最初と最後からも選ばれる
  const original = Math.random;
  try {
    let values = [0, 0.999999];
    Math.random = () => values.shift();
    assert.deepEqual(S.randomWorks(list, 2), [list[0], list[list.length - 1]]);
  } finally { Math.random = original; }
});

test("ランダムに10件: 検索語に関係なく全作品から表示し直す", async () => {
  const v = await viewer();
  v.els.q.value = "存在しない検索語";
  await v.els.randomWorks.onclick();
  assert.equal(v.els.results.children.length, 10);
  assert.match(v.els.searchStatus.textContent, /30 作品からランダムに 10 件/);
  await v.els.randomWorks.onclick();
  assert.equal(v.els.results.children.length, 10);
  assert.equal(v.loads(), 1);
});

test("blur: 既定で玉の中の文字だけをぼかし、0 で解除、変更は保存される", async () => {
  const html = fs.readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
  const row = html.split("</div>").find((l) => l.includes('id="orbBlur"'));
  assert.ok(row.includes('<label>blur px <input type="number" id="orbBlur"'));
  assert.ok(row.includes('<label><input type="checkbox" id="orbBlurTwice"> 二回かける</label>'));
  assert.ok(row.includes("0 ではっきり表示"));
  assert.ok(!html.includes("すりガラス"));
  const v = await viewer({ theme: "dark", speed: "150", orbFill: "#000000" });
  assert.equal(v.els.orbBlur.value, "1.5");
  assert.equal(v.cfg().orbBlur, 1.5);
  assert.equal(v.cfg().speed, 150);
  assert.equal(v.els.inkstage.style.filter, "blur(1.5px)");
  assert.equal(v.els.stage.style.filter, undefined);

  await v.change("orbBlur", "0");
  assert.equal(v.cfg().orbBlur, 0);
  assert.equal(v.els.inkstage.style.filter, "");
  const saved = JSON.parse(v.storage.get("aozora-orb-viewer.settings"));
  assert.equal(saved.orbBlur, "0");
  const again = await viewer(saved);
  assert.equal(again.els.inkstage.style.filter, "");
  assert.equal(again.els.orbBlur.value, "0");

  await again.change("orbBlur", "3");
  assert.equal(again.els.inkstage.style.filter, "blur(3px)");
  assert.equal(JSON.parse(again.storage.get("aozora-orb-viewer.settings")).orbBlur, "3");
  await again.change("orbBlur", "9");
  assert.equal(again.cfg().orbBlur, 5);
  await again.change("orbBlur", "-1");
  assert.equal(again.cfg().orbBlur, 0);
});

test("設定パネル: 下部に戻るとページ移動だけを固定し、再生と移動はキーとスワイプで行う", async () => {
  const html = fs.readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  const footer = html.slice(html.indexOf('<div class="bar">'), html.indexOf("<script>"));
  assert.deepEqual([...footer.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]), ["close", "page", "pages"]);
  assert.match(footer, /<button id="close">戻る<\/button>/);
  const orbSettings = html.slice(html.indexOf("<legend>玉モード</legend>"));
  assert.ok(orbSettings.indexOf('id="showMask"') < orbSettings.indexOf("</fieldset>"));
  assert.ok(orbSettings.includes('id="showMask"'));
  assert.match(css, /#panel \{[^}]*flex-direction: column/);
  assert.match(css, /#panelBody \{[^}]*min-height: 0; overflow-y: auto/);
  assert.match(css, /\.bar \{ flex: none;/);

  const v = await viewer();
  for (const id of ["play", "restart", "next", "prev"]) assert.equal(v.els[id], undefined);
  v.els.menu.onclick();
  assert.equal(v.els.panel.hidden, false);
  await v.change("page", "2");
  v.els.page.onchange();
  v.els.close.onclick();
  assert.equal(v.els.panel.hidden, true);
  assert.equal(v.els.page.value, 2);

  v.event("keydown", { key: "ArrowRight" });
  assert.equal(v.els.page.value, 1);
  v.event("keydown", { key: "ArrowLeft" });
  assert.equal(v.els.page.value, 2);
  v.event("pointerdown", { clientX: 100, clientY: 100 });
  v.event("pointerup", { clientX: 200, clientY: 100 });
  assert.equal(v.els.page.value, 1);
  v.event("pointerdown", { clientX: 200, clientY: 100 });
  v.event("pointerup", { clientX: 100, clientY: 100 });
  assert.equal(v.els.page.value, 2);

  assert.equal(v.frames(), 0);
  v.event("pointerdown", { clientX: 100, clientY: 100 });
  v.event("pointerup", { clientX: 100, clientY: 100 });
  v.event("click", { clientX: 100, clientY: 100 });
  assert.equal(v.frames(), 1);
});

// ---- 1.3.6 ----
const twoSents = () => ({ cols, chars, sents: [[{ c: 0, top: 60, bottom: 300 }, { c: 1, top: 50, bottom: 200 }], [{ c: 1, top: 210, bottom: 640 }, { c: 2, top: 50, bottom: 400 }]] });

test("なぞっている文: 文単位で逆はそのパスの文、普通は玉の高さにある文。ほかの文は灰色にする範囲", () => {
  const page = twoSents();
  const bands = O.sentBands(page);
  assert.deepEqual(bands.map((bs) => bs.map((b) => b.i)), [[0], [0, 1], [1]]);
  assert.equal(bands[1][0].bottom, 205);
  assert.equal(bands[1][1].top, 205);

  const sp = O.buildPasses(page, cfg);
  for (const p of sp) {
    const o = O.orbAt(sp, p.t0 + p.dur / 2);
    assert.equal(O.activeSent(page, o), p.sent);
  }
  assert.deepEqual([...new Set(sp.map((p) => p.sent))], [0, 1]);
  assert.equal(O.activeSent(page, null), -1);

  const np = O.buildPasses(page, { ...cfg, order: "normal" });
  // 列 1 と列 2 のあいだのパス: 上のほうは列 1 の文 0、下のほうは文 1
  const mid = np.find((p) => p.show.length === 2 && p.show[0].c === 1);
  assert.equal(O.activeSent(page, O.orbAt(np, mid.t0 + mid.dur * 0.1)), 0);
  assert.equal(O.activeSent(page, O.orbAt(np, mid.t0 + mid.dur * 0.9)), 1);
  assert.ok(np.every((p) => p.sent === undefined));

  // 画面: 灰色の本文は、なぞっている文以外の帯だけに重ねる
  return (async () => {
    const v = await viewer();
    assert.equal(v.document.documentElement.style["--dim"], "#666666");
    const p1 = sp.find((p) => p.sent === 1 && p.show.length === 2);
    await v.seek(p1.t0 + p1.dur / 2);
    assert.equal(v.els.greyclip.style.display, "");
    assert.match(v.els.greyclip.style.maskImage, /linear-gradient/);
    assert.equal(v.els.greyclip.style.maskSize.split(",").length, 2);   // 文 0 の列 0 と列 1
    assert.equal(v.els.greystage.style.filter, "blur(1.5px)");
    await v.change("theme", "light");
    assert.equal(v.document.documentElement.style["--dim"], "#999999");
  })();
});

test("文を押す: 押した位置の文と、その文の最初の時刻（両方の進み方）", async () => {
  const page = twoSents();
  assert.equal(O.sentAt(page, 320, 100), 0);
  assert.equal(O.sentAt(page, 260, 100), 0);
  assert.equal(O.sentAt(page, 260, 400), 1);
  assert.equal(O.sentAt(page, 200, 100), 1);
  assert.equal(O.sentAt(page, 290, 300), 0);     // 列と列のあいだは近い列
  assert.equal(O.sentAt(page, 395, 100), -1);    // 右の余白
  assert.equal(O.sentAt(page, 20, 100), -1);     // 左の余白

  const sp = O.buildPasses(page, cfg);
  assert.equal(O.sentStart(page, sp, 0, cfg), 0);
  assert.equal(O.sentStart(page, sp, 1, cfg), sp.find((p) => p.sent === 1).t0);

  const nc = { ...cfg, order: "normal" }, np = O.buildPasses(page, nc);
  assert.equal(O.sentStart(page, np, 0, nc), 0);
  const right1 = np.find((p) => p.show.some((s) => s.c === 1 && s.side === "right"));
  const t1 = O.sentStart(page, np, 1, nc);
  assert.ok(t1 >= right1.t0 && t1 < right1.t0 + right1.dur);
  assert.ok(Math.abs(O.orbAt(np, t1 + 1e-6).y + right1.D / 2 - 210) < 0.01, "文 1 の上端に玉の下端が来る");

  // 画面での押し方
  const v = await viewer();
  const tap = (x, y) => {
    v.event("pointerdown", { clientX: x, clientY: y });
    v.event("pointerup", { clientX: x, clientY: y });
    v.event("click", { clientX: x, clientY: y });
  };
  tap(395, 100);
  assert.equal(v.frames(), 1);                   // 余白: 再生
  tap(395, 100);
  assert.equal(v.frames(), 1);                   // 余白: 一時停止
  tap(200, 100);
  assert.equal(v.frames(), 2);                   // 止まっているときに文 1 を押す: そこから再生
  tap(200, 100);
  assert.equal(v.frames(), 2);                   // 再生中に読んでいる文を押す: 一時停止
  tap(200, 100);
  assert.equal(v.frames(), 3);
  // スワイプのあとの click では何もしない
  v.event("pointerdown", { clientX: 250, clientY: 300 });
  v.event("pointerup", { clientX: 100, clientY: 300 });
  v.event("click", { clientX: 100, clientY: 300 });
  assert.equal(v.frames(), 3);
  assert.equal(v.els.page.value, 2);
});

test("ページ送りの前にマスクを外す: 既定はオフ、オンならいつもの待ち時間のあと指定の秒数だけマスクを外してから次のページへ", async () => {
  const v = await viewer();
  assert.equal(v.els.preTurnUnmask.checked, false);
  assert.equal(v.els.unmaskSec.value, "2");
  assert.equal(v.cfg().preTurnUnmask, false);
  const passes = O.buildPasses({ cols, chars, sents: cols.map((c, i) => [{ c: i, top: 50, bottom: 650 }]) }, v.cfg());
  const last = passes[passes.length - 1], end = last.t0 + last.dur;
  const masked = () => { const ops = v.els.mask.ops; return ops.slice(ops.map((o) => o.op).lastIndexOf("clearRect")).some((o) => o.op === "fillRect"); };

  const seekFirst = async (t) => { v.els.page.value = "1"; await v.seek(t); };
  await seekFirst(end + 0.3);
  assert.equal(masked(), true);                  // オフなら今までどおりマスクのまま待つ

  const delay = (v.cfg().pause + v.cfg().turnPause) / 1000;
  assert.equal(delay, .9);
  await seekFirst(end + delay - .1);
  assert.equal(masked(), true);
  assert.equal(v.els.page.value, 1);
  await seekFirst(end + delay + .1);
  assert.equal(v.els.page.value, 2);            // オフなら待ち時間の直後に次のページへ

  await v.change("preTurnUnmask", true);
  assert.equal(v.cfg().unmaskSec, 2);
  for (const id of ["turnPause", "unmaskSec", "preTurnUnmask"]) assert.ok(!v.els[id].disabled, id);
  await seekFirst(end - 0.2);
  assert.equal(masked(), true);
  await seekFirst(end + 0.3);
  assert.equal(masked(), true);
  await seekFirst(end + delay - .1);
  assert.equal(masked(), true);
  assert.equal(v.els.inkclip.style.display, "none");
  assert.equal(v.els.page.value, 1);
  await seekFirst(end + delay + .01);
  assert.equal(masked(), false);
  assert.equal(v.els.inkclip.style.display, "none");
  assert.equal(v.els.page.value, 1);
  await seekFirst(end + delay + 1.9);
  assert.equal(masked(), false);
  assert.equal(v.els.page.value, 1);
  await seekFirst(end + delay + 2.1);
  assert.equal(v.els.page.value, 2);
  assert.equal(masked(), true);

  await v.change("unmaskSec", "4");
  await v.change("turnPause", "1500");
  const longer = (v.cfg().pause + 1500) / 1000;
  await seekFirst(end + longer - .1);
  assert.equal(masked(), true);
  await seekFirst(end + longer + 3.5);
  assert.equal(masked(), false);
  assert.equal(v.els.page.value, 1);
  await seekFirst(end + longer + 4.1);
  assert.equal(v.els.page.value, 2);

  await v.change("pause", "0");
  await v.change("turnPause", "0");
  await seekFirst(end + .01);
  assert.equal(masked(), false);                 // 待ち時間が 0 ならすぐマスクを外す
  assert.equal(v.els.page.value, 1);
  await seekFirst(end + 4.1);
  assert.equal(v.els.page.value, 2);
  const saved = JSON.parse(v.storage.get("aozora-orb-viewer.settings"));
  assert.equal(saved.preTurnUnmask, true);
  assert.equal(saved.unmaskSec, "4");
  const again = await viewer(saved);
  assert.equal(again.cfg().preTurnUnmask, true);
  assert.equal(again.cfg().unmaskSec, 4);
  assert.equal(again.cfg().turnPause, 0);
  await again.change("preTurnUnmask", false);
  assert.equal(again.els.turnPause.value, "0");
  assert.equal(again.els.unmaskSec.value, "4");
  for (const id of ["turnPause", "unmaskSec"]) assert.ok(!again.els[id].disabled, id);
  await again.change("unmaskSec", "99");
  assert.equal(again.cfg().unmaskSec, 30);
});

test("玉は文字の外側から入り、反対側の外側まで動く（両方向・2列・長い空白）", () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + " != " + b);
  const page = twoSents();
  for (const order of ["sentence", "normal"]) {
    const c = { ...cfg, order };
    const passes = O.buildPasses(page, c);
    for (const p of passes) {
      const R = p.D / 2;
      const relevant = page.chars.filter((ch) => p.show.some((s) => ch.right > cols[s.c].left && ch.left < cols[s.c].right) && ch.bottom > p.top && ch.top < p.bottom);
      const top = Math.min(...relevant.map((ch) => ch.top));
      const bottom = Math.max(...relevant.map((ch) => ch.bottom));
      const a = O.orbAt(passes, p.t0), z = O.orbAt(passes, p.t0 + p.dur - 1e-7);
      assert.ok(O.activeSent(page, a) >= 0);
      assert.ok(O.activeSent(page, z) >= 0);
      if (order === "sentence") {
        close(a.y - R, bottom);
        close(z.y + R, top);
        assert.equal(O.activeSent(page, a), p.sent);
        assert.equal(O.activeSent(page, z), p.sent);
      } else {
        close(a.y + R, top);
        close(z.y - R, bottom);
      }
      close(p.dur, Math.max(0.3, (bottom - top + p.D) / c.speed));
    }
    close(O.pageDuration(passes), passes.at(-1).t0 + passes.at(-1).dur);
  }

  const one = { cols: [cols[0]], sents: [[{ c: 0, top: 60, bottom: 90 }], [{ c: 0, top: 500, bottom: 530 }]],
    chars: [{ left: 304, right: 336, top: 60, bottom: 90, em: 32 }, { left: 304, right: 336, top: 500, bottom: 530, em: 32 }] };
  for (const order of ["sentence", "normal"]) {
    const passes = O.buildPasses(one, { ...cfg, order });
    for (const p of passes) {
      const R = p.D / 2;
      const a = O.orbAt(passes, p.t0);
      if (p.legs.length === 2) {
        assert.deepEqual(p.legs, [{ top: 60 - R, bottom: 90 + R }, { top: 500 - R, bottom: 530 + R }]);
        close(p.dur, (60 + 2 * p.D) / cfg.speed);
        const jump = O.orbAt(passes, p.t0 + p.dur / 2);
        if (order === "normal") close(jump.y + R, 500);
        else close(jump.y - R, 90);
      } else {
        const seg = one.sents[p.sent][0];
        close(a.y - R, seg.bottom);
        close(O.orbAt(passes, p.t0 + p.dur - 1e-7).y + R, seg.top);
      }
      assert.ok(O.activeSent(one, a) >= 0);
    }
  }
  // 玉が大きいとき、隣り合う区間の広がりが重なれば続けて進み、戻らない。
  const near = { cols: [cols[0]], sents: [], chars: [
    { left: 304, right: 336, top: 60, bottom: 90, em: 32 },
    { left: 304, right: 336, top: 200, bottom: 230, em: 32 }] };
  const big = O.buildPasses(near, { ...cfg, order: "normal", orbScale: 3 })[0];
  assert.deepEqual(big.legs, [{ top: 60 - big.D / 2, bottom: 230 + big.D / 2 }]);
});

test("文の入口・出口でもその文を選び、押した文は玉の端が触れるところから始まる", async () => {
  const page = twoSents();
  const nc = { ...cfg, order: "normal" };
  const np = O.buildPasses(page, nc);
  const col1 = np.find((p) => p.show.length === 2 && p.show[0].c === 1);
  const R = col1.D / 2;
  const at = (y) => ({ ...col1, y });
  assert.equal(O.activeSent(page, O.orbAt(np, col1.t0)), 0);
  assert.equal(O.activeSent(page, at(210 - R - 10)), 0);
  assert.equal(O.activeSent(page, at(210 - R)), 1);
  assert.equal(O.activeSent(page, O.orbAt(np, col1.t0 + col1.dur - 1e-6)), 1);

  for (const i of [0, 1]) {
    const t = O.sentStart(page, np, i, nc), o = O.orbAt(np, t);
    const expected = page.sents[i][0].top - o.D / 2;
    assert.ok(Math.abs(o.y - expected) < 0.001, "文 " + i + ": " + o.y + " / " + expected);
    assert.equal(O.activeSent({ ...page, picked: { i, t0: o.t0 } }, o), i);
  }
  // 最初の空白を飛ばした後の文も、玉の端がその文に触れる時刻から始まる。
  const gap = { cols: [cols[0]],
    sents: [[{ c: 0, top: 60, bottom: 90 }], [{ c: 0, top: 500, bottom: 530 }]],
    chars: [{ left: 304, right: 336, top: 60, bottom: 90, em: 32 }, { left: 304, right: 336, top: 500, bottom: 530, em: 32 }] };
  const gp = O.buildPasses(gap, nc);
  const go = O.orbAt(gp, O.sentStart(gap, gp, 1, nc));
  assert.ok(Math.abs(go.y + go.D / 2 - 500) < 0.001);
  assert.equal(O.activeSent(gap, go), 1);



  // 普通の順の画面でも、押した文を白くし、その文をもう一度押すと止まる。
  const v = await viewer(null, false, twoSents());
  await v.change("order", "normal");
  const tap = (x, y) => {
    v.event("pointerdown", { clientX: x, clientY: y });
    v.event("pointerup", { clientX: x, clientY: y });
    v.event("click", { clientX: x, clientY: y });
  };
  tap(260, 400);
  const passes = O.buildPasses(page, v.cfg());
  const orb = O.orbAt(passes, O.sentStart(page, passes, 1, v.cfg()));
  assert.equal(v.els.inkclip.style.clipPath, `circle(${orb.D / 2}px at ${orb.cx}px ${orb.y}px)`);
  assert.equal(v.els.inkclip.style.opacity, undefined);
  const expectedBands = O.sentBands(page).flatMap((bs, c) => bs.filter((b) => b.i !== 1).map((b) => (cols[c].right - cols[c].left + 2) + "px " + (b.bottom - b.top) + "px")).join(",");
  assert.equal(v.els.greyclip.style.maskSize, expectedBands);
  const frames = v.frames();
  tap(200, 100);
  assert.equal(v.frames(), frames);
  tap(200, 100);
  assert.equal(v.frames(), frames + 1);
});

test("二回かける: 既定はオフ、オンで薄い文字と強くぼかした文字を重ね、0 では無効、設定を保存する", async () => {
  const v = await viewer({ theme: "dark", orbBlur: "2" }, false, twoSents());
  assert.equal(v.els.orbBlurTwice.checked, false);
  assert.equal(v.cfg().orbBlurTwice, false);
  assert.equal(v.els.orbBlur.value, "2");
  const pairs = [["inkstage", "inkhalo"], ["greystage", "greyhalo"]];
  for (const [base, halo] of pairs) {
    assert.equal(v.els[base].style.filter, "blur(2px)");
    assert.equal(v.els[base].style.opacity, "");
    assert.equal(v.els[halo].style.display, "none");
    assert.equal(v.els[halo].children.length, 0);
  }

  await v.change("orbBlurTwice", true);
  const sp = O.buildPasses(twoSents(), v.cfg());
  const p = sp.find((p) => p.sent === 1 && p.show.length === 2);
  await v.seek(p.t0 + p.dur / 2);
  assert.equal(v.els.greyclip.style.display, "");
  const copies = [];
  for (const [base, halo] of pairs) {
    const b = v.els[base], h = v.els[halo];
    assert.equal(b.style.filter, "blur(3px)");
    assert.equal(b.style.opacity, "0.45");
    assert.equal(h.style.display, "");
    assert.equal(h.style.filter, "blur(6px)");
    assert.equal(h.children.length, 1);
    assert.notEqual(h.children[0], b.children[0]);
    assert.equal(h.style.clipPath, b.style.clipPath);
    copies.push(h.children[0]);
  }
  await v.seek(0); // ページを切り替えても写しを再利用する
  v.els.page.value = "2"; v.els.page.onchange();
  pairs.forEach(([base, halo], k) => {
    assert.equal(v.els[halo].children[0], copies[k]);
    assert.equal(v.els[halo].style.clipPath, v.els.stage.style.clipPath);
  });

  const saved = JSON.parse(v.storage.get("aozora-orb-viewer.settings"));
  assert.equal(saved.orbBlurTwice, true);
  assert.equal(saved.orbBlur, "2");
  const again = await viewer(saved);
  assert.equal(again.els.orbBlurTwice.checked, true);
  assert.equal(again.els.inkhalo.style.filter, "blur(6px)");
  for (const [base] of pairs) assert.equal(again.els[base].style.filter, "blur(3px)");
  assert.equal(again.els.orbBlur.value, "2");

  await again.change("orbBlur", "0");
  for (const [base, halo] of pairs) {
    assert.equal(again.els[base].style.filter, "");
    assert.equal(again.els[base].style.opacity, "");
    assert.equal(again.els[halo].style.display, "none");
    assert.equal(again.els[halo].children.length, 0);
  }
  await again.change("orbBlur", "1.5");
  assert.equal(again.els.inkhalo.style.filter, "blur(4.5px)");
  assert.equal(again.els.greyhalo.style.filter, "blur(4.5px)");
  for (const [base, halo] of pairs) {
    for (const id of [base, halo]) assert.match(again.els[id].style.filter, /^blur\(([1-9][0-9.]*)px\)$/);
    assert.equal(again.els[base].style.filter, "blur(2.25px)");
  }
  const css = fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(css, /#inkclip \.halo \{ overflow: hidden; opacity: \.7; \}/);
  await again.change("orbBlurTwice", false);
  for (const [base, halo] of pairs) {
    assert.equal(again.els[base].style.filter, "blur(1.5px)");
    assert.equal(again.els[base].style.opacity, "");
    assert.equal(again.els[halo].style.display, "none");
  }
  assert.equal(JSON.parse(again.storage.get("aozora-orb-viewer.settings")).orbBlurTwice, false);
});


test("blur の種類・色収差・乱視: 以前の設定では今までどおり、選んだ効果を保存する", async () => {
  const old = { theme: "dark", orbBlur: "2", orbBlurTwice: false, speed: "150", orbColor: "#eeeeee" };
  const v = await viewer(old, false, twoSents());
  assert.equal(v.els.orbBlurType.value, "gaussian");
  assert.equal(v.els.orbChroma.checked, false);
  assert.equal(v.els.orbAstig.value, "");
  assert.equal(v.els.orbAstig.disabled, true);
  assert.equal(v.els.inkstage.style.filter, "blur(2px)");
  assert.equal(v.els.greystage.style.filter, "blur(2px)");
  assert.equal(v.els.blurDefs.innerHTML, undefined);
  assert.deepEqual(JSON.parse(v.storage.get("aozora-orb-viewer.settings")), old);

  const offsets = (markup, id) => {
    const f = markup.match(new RegExp('<filter id="' + id + '"[\\s\\S]*?</filter>'))[0];
    return [...f.matchAll(/<feOffset in="SourceGraphic" dx="([^"]+)" dy="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  };
  await v.change("orbBlurType", "disc");
  assert.equal(v.els.orbAstig.disabled, false);
  let m = v.els.blurDefs.innerHTML;
  const disc = offsets(m, "blurBase");
  assert.equal(disc.length, 12);
  assert.ok(disc.every(([x, y]) => Math.hypot(x, y) > 0 && Math.hypot(x, y) <= 4.001));
  assert.ok(Math.abs(disc.reduce((s, p) => s + p[0], 0)) < .01);
  assert.ok(Math.abs(disc.reduce((s, p) => s + p[1], 0)) < .01);
  assert.equal((m.match(/operator="arithmetic"/g) || []).length, 11);
  assert.ok(!m.includes("feGaussianBlur"));
  assert.equal(v.els.inkstage.style.filter, "url(#blurBase)");
  assert.equal(v.els.greystage.style.filter, "url(#blurBase)");

  const extent = (pts, k) => Math.max(...pts.map((p) => Math.abs(p[k])));
  for (const axis of ["0", "45", "90", "135"]) {
    await v.change("orbAstig", axis);
    const pts = offsets(v.els.blurDefs.innerHTML, "blurBase");
    const t = Number(axis) * Math.PI / 180;
    const along = pts.map(([x, y]) => Math.abs(x * Math.cos(t) + y * Math.sin(t)));
    const across = pts.map(([x, y]) => Math.abs(-x * Math.sin(t) + y * Math.cos(t)));
    assert.ok(Math.max(...along) > 5.5 && Math.max(...across) <= 1.601, axis);
    if (axis === "0") assert.ok(extent(pts, 0) > extent(pts, 1));
    if (axis === "90") assert.ok(extent(pts, 1) > extent(pts, 0));
  }

  await v.change("orbChroma", true);
  m = v.els.blurDefs.innerHTML;
  assert.match(m, /flood-color="#ff3030"/);
  assert.match(m, /flood-color="#3060ff"/);
  await v.change("orbBlurTwice", true);
  m = v.els.blurDefs.innerHTML;
  assert.equal((m.match(/<filter /g) || []).length, 2);
  assert.ok(Math.abs(extent(offsets(m, "blurBase"), 0) / extent(offsets(m, "blurHalo"), 0) - .5) < .001);
  for (const id of ["inkstage", "greystage"]) {
    assert.equal(v.els[id].style.filter, "url(#blurBase)");
    assert.equal(v.els[id].style.opacity, "0.45");
  }
  for (const id of ["inkhalo", "greyhalo"]) {
    assert.equal(v.els[id].style.filter, "url(#blurHalo)");
    assert.equal(v.els[id].children.length, 1);
  }

  const saved = JSON.parse(v.storage.get("aozora-orb-viewer.settings"));
  for (const [k, val] of Object.entries({ ...old, orbBlurTwice: true, orbBlurType: "disc", orbChroma: true, orbAstig: "135" })) assert.equal(saved[k], val, k);
  const again = await viewer(saved);
  assert.equal(again.els.orbBlurType.value, "disc");
  assert.equal(again.els.orbChroma.checked, true);
  assert.equal(again.els.orbAstig.value, "135");
  assert.equal(again.els.orbAstig.disabled, false);

  // ガウスでも色収差だけを使える。乱視の選択は保存したまま、円盤に戻ると再び使う。
  await again.change("orbBlurTwice", false);
  await again.change("orbBlurType", "gaussian");
  assert.equal(again.els.orbAstig.disabled, true);
  assert.equal(offsets(again.els.blurDefs.innerHTML, "blurBase").length, 0);
  assert.match(again.els.blurDefs.innerHTML, /<feGaussianBlur in="SourceGraphic" stdDeviation="2"/);
  assert.match(again.els.blurDefs.innerHTML, /feFlood/);
  await again.change("orbBlurType", "disc");
  assert.equal(again.els.orbAstig.value, "135");

  await again.change("orbBlur", "0");
  for (const id of ["inkstage", "greystage", "inkhalo", "greyhalo"]) assert.equal(again.els[id].style.filter, "");
  assert.equal(again.els.blurDefs.innerHTML, "");

  await again.change("orbBlur", "1.5");
  await again.change("orbBlurType", "gaussian");
  await again.change("orbChroma", false);
  assert.equal(again.els.inkstage.style.filter, "blur(1.5px)");
  assert.equal(again.els.greystage.style.filter, "blur(1.5px)");
  assert.equal(again.els.blurDefs.innerHTML, "");
});

test("ほかの文の濃さ: 既定は 40%、両方の配色で無彩色になり、保存される", async () => {
  const old = { theme: "dark", orbBlur: "2", speed: "150" };
  const v = await viewer(old);
  const dim = () => v.document.documentElement.style["--dim"];
  assert.equal(v.els.otherLevel.value, "40");
  assert.equal(dim(), "#666666");
  assert.deepEqual(JSON.parse(v.storage.get("aozora-orb-viewer.settings")), old);

  const check = async (value, expected, visible = true) => {
    await v.change("otherLevel", value);
    assert.equal(dim(), expected);
    for (const id of ["greystage", "greyhalo"]) assert.equal(v.els[id].style.visibility, visible ? "" : "hidden");
  };
  await check("0", "#000000", false);
  await check("100", "#ffffff");
  await check("60", "#999999");
  await v.change("orbFill", "#ff0000");
  await v.change("orbColor", "#00ff00");
  assert.equal(dim(), "#999999");

  await v.change("theme", "light");
  await check("40", "#999999");
  await check("0", "#ffffff", false);
  await check("100", "#000000");
  assert.equal(v.document.documentElement.style["--ink"], "#ff5000");

  await v.change("otherLevel", "-5");
  assert.equal(v.cfg().otherLevel, 0);
  await v.change("otherLevel", "150");
  assert.equal(v.cfg().otherLevel, 100);
  await v.change("otherLevel", "");
  assert.equal(v.cfg().otherLevel, 40);
  await v.change("otherLevel", "25");
  const saved = JSON.parse(v.storage.get("aozora-orb-viewer.settings"));
  assert.equal(saved.otherLevel, "25");
  assert.equal(saved.orbBlur, "2");
  assert.equal(saved.speed, "150");
  const again = await viewer(saved);
  assert.equal(again.els.otherLevel.value, "25");
  assert.equal(again.document.documentElement.style["--dim"], dim());

  const html = fs.readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
  assert.ok(html.includes('<input type="number" id="otherLevel" min="0" max="100" step="5" value="40">'));
});

test("ほかの文: 玉の中の文字色の層からほかの文を切り抜き、0% でも元の文字を隠す", async () => {
  const page = twoSents();
  const v = await viewer({ theme: "dark", orbBlurTwice: true }, false, page);
  const sp = O.buildPasses(page, v.cfg());
  const p1 = sp.find((p) => p.sent === 1 && p.show.length === 2);
  await v.seek(p1.t0 + p1.dur / 2);
  for (const id of ["inkstage", "inkhalo"]) assert.equal(v.els[id].style.maskImage, "url(#activeMask)");
  const markup = v.els.otherDefs.innerHTML;
  assert.match(markup, /<mask id="activeMask"/);
  const holes = markup.match(/<path d="([^"]*)" fill="black"/)[1].split("Z").filter(Boolean);
  assert.equal(holes.length, v.els.greyclip.style.maskSize.split(",").length);
  assert.equal(v.els.greyclip.style.background, "rgb(0,0,0)");

  await v.change("otherLevel", "0");
  await v.seek(p1.t0 + p1.dur / 2);
  assert.equal(v.els.greyclip.style.display, "");
  assert.equal(v.els.inkstage.style.maskImage, "url(#activeMask)");
  assert.equal(v.els.greystage.style.visibility, "hidden");
  assert.equal(v.els.greyhalo.style.visibility, "hidden");

  await v.change("theme", "light");
  assert.equal(v.els.greyclip.style.background, "rgb(51,51,255)");
});
