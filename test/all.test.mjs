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
];
const chars = [];
for (const c of cols) for (let y = 60; y < 640; y += 32) chars.push({ left: c.left + 4, right: c.right - 4, top: y, bottom: y + 30, em: 32 });
const cfg = { ...O.DEFAULTS };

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
