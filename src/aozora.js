// 青空文庫テキストの読み込み: 文字コード判定、zip の展開、記法（ルビ・注記）の HTML 化。ブラウザと Node の両方で使う。
(() => {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const KANJI = /[\u3005\u3006\u3007\u303B\u3400-\u9FFF\uF900-\uFAFF\u{20000}-\u{3FFFF}]/u;

  // UTF-8（BOM つきも）として読めたら UTF-8、だめなら Shift_JIS。
  function decode(bytes) {
    bytes = new Uint8Array(bytes);
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "UTF-8" }; }
    catch { return { text: new TextDecoder("shift_jis").decode(bytes), encoding: "Shift_JIS" }; }
  }

  // zip から最初の .txt を取り出す（無圧縮と deflate だけ）。inflate は呼び出し側の環境のものを渡す。
  async function unzipText(bytes, inflateRaw) {
    const b = new Uint8Array(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("zip として読めません");
    const count = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true), first = null;
    for (let k = 0; k < count; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true);
      const extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
      const nameBytes = b.subarray(p + 46, p + 46 + nameLen), utf8 = v.getUint16(p + 8, true) & 0x800;
      const name = utf8 ? new TextDecoder().decode(nameBytes) : decode(nameBytes).text;
      p += 46 + nameLen + extraLen + commentLen;
      if (!/\.txt$/i.test(name) || name.startsWith("__MACOSX")) continue;
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = b.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new Error("対応していない圧縮方式です");
      const raw = method === 0 ? data : await inflateRaw(data);
      first = { name, ...decode(raw) };
      break;
    }
    if (!first) throw new Error("zip の中に .txt がありません");
    return first;
  }

  // ヘッダー（--- の区切りに挟まれた凡例）とフッター（底本：から）を外す。題と作者はヘッダーの前にある。
  function splitMeta(text) {
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    let title = "", author = "", body = text;
    const lines = text.split("\n");
    const sep = lines.map((l, i) => (/^-{10,}\s*$/.test(l) ? i : -1)).filter((i) => i >= 0);
    if (sep.length >= 2 && sep[0] <= 6) {
      const head = lines.slice(0, sep[0]).map((l) => l.trim()).filter(Boolean);
      title = head[0] || ""; author = head[1] || "";
      body = lines.slice(sep[1] + 1).join("\n");
    }
    const foot = body.search(/^\s*底本[：:]/m);
    if (foot >= 0) body = body.slice(0, foot);
    return { title, author, body: body.replace(/^\n+/, "").replace(/\s+$/, "") };
  }

  // 本文の記法を HTML にする。breaks は改ページの位置。
  function toHtml(body, opt = {}) {
    const tcy = opt.tcy !== false;
    let s = body;
    // 外字: ※［＃「…」…］ は説明の文字で置き換え、ほかの注記は外す。
    s = s.replace(/※［＃「([^」]+)」[^］]*］/g, "$1");
    s = s.replace(/［＃(?:改ページ|改丁|改段|ページの左右中央)］/g, "\u0000");
    s = s.replace(/［＃[^］]*］/g, "");
    s = s.replace(/※［＃[^］]*］/g, "");
    s = esc(s);
    // ルビ: ｜親文字《ルビ》 と 漢字《ルビ》
    // ルビを表示しないときは、親文字だけを置く。
    const ruby = opt.ruby !== false ? (base, rt) => `<ruby>${base}<rt>${rt}</rt></ruby>` : (base) => base;
    s = s.replace(/｜([^｜《\n]+?)《([^《》\n]+)》/g, (_, b, r) => ruby(b, r));
    s = s.replace(/([\u3005\u3006\u3007\u303B\u3400-\u9FFF\uF900-\uFAFF\uD840-\uD87F][\uDC00-\uDFFF]?|[\u3005-\u303B])+《([^《》\n]+)》/gu, (m, _, r) => {
      const base = m.slice(0, m.indexOf("《"));
      return [...base].every((ch) => KANJI.test(ch)) ? ruby(base, r) : m;
    });
    s = s.replace(/《([^《》\n]+)》/g, "$1");   // 残った 《》 は外す
    if (tcy) s = s.replace(/(<[^>]+>)|(?<![0-9.])(\d{2})(?![0-9])/g, (m, tag, d) => tag || `<span class="tcy">${d}</span>`);
    // 段落: 空行はそのまま空け、行頭の字下げは残す。
    const paras = s.split("\n").map((line) => (line.trim() === "" ? "<p class=\"blank\"><br></p>" : `<p>${line.replace(/^[\u3000 ]+/, (w) => w)}</p>`));
    return paras.join("\n").split("\u0000").join('<span class="pb"></span>');
  }

  function parse(text, opt = {}) {
    const meta = splitMeta(text);
    const head = opt.keepTitle !== false && (meta.title || meta.author)
      ? `<p class="title">${esc(meta.title)}</p>${meta.author ? `<p class="author">${esc(meta.author)}</p>` : ""}<p class="blank"><br></p>` : "";
    const chunks = toHtml(meta.body, opt).split('<span class="pb"></span>');
    return { title: meta.title, author: meta.author, chunks: chunks.map((c, i) => (i === 0 ? head + c : c)) };
  }

  globalThis.Aozora = { decode, unzipText, splitMeta, toHtml, parse };
})();
