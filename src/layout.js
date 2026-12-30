// 縦書きの組版と、ページ分け、列・字・文の位置の測定。プレビューと書き出しが同じものを使う。
(() => {
  const FONTS = {
    serif: '"Noto Serif CJK JP", "Noto Serif JP", "Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "BIZ UDPMincho", serif',
    sans: '"Noto Sans CJK JP", "Noto Sans JP", "Yu Gothic", "YuGothic", "Hiragino Sans", "Meiryo", sans-serif',
  };

  // 舞台（stage）に、縦書きの本文を組む。chunks は改ページで分けた HTML。
  function build(stage, chunks, cfg) {
    stage.textContent = "";
    Object.assign(stage.style, { position: "relative", overflow: "hidden", width: cfg.width + "px", height: cfg.height + "px", background: cfg.bg, color: cfg.fg });
    const flows = chunks.map((html) => {
      const f = document.createElement("div");
      f.className = "flow";
      f.innerHTML = html;
      Object.assign(f.style, {
        writingMode: "vertical-rl", position: "absolute", top: cfg.margin + "px", right: cfg.margin + "px",
        height: cfg.height - 2 * cfg.margin + "px", width: "max-content",
        fontSize: cfg.fontSize + "px", lineHeight: String(cfg.lineHeight), fontFamily: FONTS[cfg.font] || FONTS.serif,
      });
      stage.appendChild(f);
      return f;
    });
    return flows;
  }

  const charsOf = (text) => [...text];
  // 画面では舞台を縮めて見せることがあるので、見た目の座標を舞台の中の座標に直す。
  const scaleOf = (stage) => stage.getBoundingClientRect().width / stage.offsetWidth || 1;

  // 1 つの流れの中の字を集める。文の番号も付ける。
  function scan(flow) {
    const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT), chars = [], range = document.createRange();
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement.closest("rt")) nodes.push(n);
    // 文の区切り: 本文の文字列（ルビを除く）をつないで決める。
    let all = "", owner = [];
    for (const n of nodes) { owner.push({ n, start: all.length }); all += n.nodeValue; }
    const ends = Orb.sentenceEnds(all);
    let sent = 0, ei = 0;
    for (const { n, start } of owner) {
      const text = n.nodeValue;
      let off = 0;
      for (const ch of charsOf(text)) {
        const at = start + off;
        while (ei < ends.length && ends[ei] <= at) { ei++; sent++; }
        off += ch.length;
        if (!/\S/.test(ch)) continue;
        range.setStart(n, off - ch.length); range.setEnd(n, off);
        const r = range.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        chars.push({ ch, left: r.left, right: r.right, top: r.top, bottom: r.bottom, sent, ruby: false, node: n, s: off - ch.length, e: off });
      }
    }
    // ルビは親文字の文に入れ、位置も集める。
    for (const rt of flow.querySelectorAll("rt")) {
      const ruby = rt.parentElement, base = [...ruby.childNodes].find((c) => c.nodeType === 3);
      const host = base && chars.find((c) => c.node === base);
      const w = document.createTreeWalker(rt, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        let off = 0;
        for (const ch of charsOf(n.nodeValue)) {
          range.setStart(n, off); off += ch.length; range.setEnd(n, off);
          const r = range.getBoundingClientRect();
          if (!/\S/.test(ch) || r.width <= 0 || r.height <= 0) continue;
          chars.push({ ch, left: r.left, right: r.right, top: r.top, bottom: r.bottom, sent: host ? host.sent : 0, ruby: true });
        }
      }
    }
    return chars;
  }

  // 列に分ける: 親文字の中心の横位置が近い字を同じ列にする。
  function columns(chars, fontSize) {
    const bases = chars.filter((c) => !c.ruby).sort((a, b) => (b.left + b.right) - (a.left + a.right));
    const cols = [];
    for (const c of bases) {
      const cx = (c.left + c.right) / 2, col = cols[cols.length - 1];
      if (col && Math.abs(col.cx - cx) < fontSize * 0.5) { col.items.push(c); col.cx = (col.cx * (col.items.length - 1) + cx) / col.items.length; }
      else cols.push({ cx, items: [c] });
    }
    for (const c of chars) if (c.ruby) {          // ルビは、いちばん近い列へ
      let best = null;
      for (const col of cols) if (!best || Math.abs(col.cx - (c.left + c.right) / 2) < Math.abs(best.cx - (c.left + c.right) / 2)) best = col;
      if (best) best.items.push(c);
    }
    // left・right はルビも含めた全体（隠す範囲・ページ分け用）。baseLeft・baseRight は本文だけの範囲（中心用）。
    return cols.map((col) => {
      const base = col.items.filter((c) => !c.ruby);
      return {
        cx: col.cx, items: col.items,
        left: Math.min(...col.items.map((c) => c.left)), right: Math.max(...col.items.map((c) => c.right)),
        baseLeft: Math.min(...base.map((c) => c.left)), baseRight: Math.max(...base.map((c) => c.right)),
        top: Math.min(...col.items.map((c) => c.top)), bottom: Math.max(...col.items.map((c) => c.bottom)),
      };
    });
  }

  // ページに分ける。列は右から左へ、本文の幅に入るだけ入れる。列の途中では切らない。
  function paginate(stage, flows, cfg) {
    const pages = [], contentW = cfg.width - 2 * cfg.margin;
    flows.forEach((flow) => {
      flows.forEach((f) => { f.style.display = f === flow ? "" : "none"; f.style.transform = ""; });
      const sr = stage.getBoundingClientRect(), k = scaleOf(stage);
      const chars = scan(flow).map((c) => ({ ...c, left: (c.left - sr.left) / k, right: (c.right - sr.left) / k, top: (c.top - sr.top) / k, bottom: (c.bottom - sr.top) / k }));
      const em = cfg.fontSize;
      chars.forEach((c) => { c.em = em; });
      const cols = columns(chars, em);
      let i = 0;
      while (i < cols.length) {
        const right = cols[i].right;
        let j = i;
        while (j + 1 < cols.length && right - cols[j + 1].left <= contentW + 0.5) j++;
        pages.push({ flow, cols: cols.slice(i, j + 1), shift: cfg.width - cfg.margin - right });
        i = j + 1;
      }
    });
    flows.forEach((f) => { f.style.display = "none"; });
    return pages;
  }

  // ページを舞台に出し、そのページの列・字・文の位置（舞台の座標）を返す。
  function show(stage, flows, page, cfg) {
    flows.forEach((f) => { f.style.display = f === page.flow ? "" : "none"; });
    // このページの列だけ見せる。右は最初の列の右端、左は最後の列と次の列のあいだで切る。
    const all = colMap.get(page.flow), i = page.index, j = i + page.cols.length - 1;
    const right = all[i].right + page.shift, left = all[j].left + page.shift;
    const cutR = i > 0 ? (all[i - 1].left + all[i].right) / 2 + page.shift : cfg.width;
    const cutL = j + 1 < all.length ? (all[j].left + all[j + 1].right) / 2 + page.shift : 0;
    stage.style.clipPath = `inset(0 ${Math.max(0, cfg.width - cutR)}px 0 ${Math.max(0, cutL)}px)`;
    page.flow.style.transform = `translateX(${page.shift}px)`;
    const sr = stage.getBoundingClientRect(), k = scaleOf(stage);
    const cols = page.cols.map((c) => {
      const r = c.items[0].node ? null : null;
      return { ...c };
    });
    // 位置は流れと一緒に動くので、最初の測定からのずれを、実際の列の位置で測り直す。
    const chars = scan(page.flow).map((c) => ({ ...c, left: (c.left - sr.left) / k, right: (c.right - sr.left) / k, top: (c.top - sr.top) / k, bottom: (c.bottom - sr.top) / k, em: cfg.fontSize }));
    const now = columns(chars, cfg.fontSize);
    // ページの列は、右端の位置で対応づける（同じ流れの中で順番は変わらない）。
    const first = page.cols[0], idx = colsIndex(page);
    const picked = now.slice(idx, idx + page.cols.length);
    const out = picked.map((c, k) => ({ left: c.left, right: c.right, baseLeft: c.baseLeft, baseRight: c.baseRight, top: c.top, bottom: c.bottom, k }));
    const inCol = (ch) => { let best = -1, bd = Infinity; out.forEach((c, k) => { const left = ch.ruby ? c.left : c.baseLeft, right = ch.ruby ? c.right : c.baseRight; const d = ch.right <= left || ch.left >= right ? Math.min(Math.abs(ch.right - left), Math.abs(ch.left - right)) + 1e3 : 0; const dd = d + Math.abs((left + right) / 2 - (ch.left + ch.right) / 2) * 0.001; if (dd < bd) { bd = dd; best = k; } }); return best; };
    const pageChars = [];
    const sentMap = new Map();
    for (const ch of chars) {
      const k = inCol(ch);
      if (k < 0 || ch.right <= 0 || ch.left >= cfg.width) continue;
      // ページの外（次のページの先頭など）の字は、いちばん近い列に吸われて文の区切りを狂わせるので入れない。
      const cc = out[k], mid = (ch.left + ch.right) / 2;
      if (mid < (ch.ruby ? cc.left : cc.baseLeft) - 1 || mid > (ch.ruby ? cc.right : cc.baseRight) + 1) continue;
      pageChars.push({ left: ch.left, right: ch.right, top: ch.top, bottom: ch.bottom, em: ch.em });
      if (ch.ruby) continue;
      if (!sentMap.has(ch.sent)) sentMap.set(ch.sent, new Map());
      const m = sentMap.get(ch.sent), s = m.get(k);
      if (s) { s.top = Math.min(s.top, ch.top); s.bottom = Math.max(s.bottom, ch.bottom); }
      else m.set(k, { c: k, top: ch.top, bottom: ch.bottom });
    }
    const ids = [...sentMap.keys()].sort((a, b) => a - b);
    const sents = ids.map((id) => [...sentMap.get(id).values()].sort((a, b) => a.c - b.c));
    return { cols: out, chars: pageChars, sents, sentOffset: ids.length ? ids[0] : 0 };
  }
  const colsIndex = (page) => page.index || 0;

  // ページごとに、流れの中での列の番号を付ける。
  const colMap = new Map();
  function indexPages(pages) {
    let flow = null, n = 0;
    for (const p of pages) {
      if (p.flow !== flow) { flow = p.flow; n = 0; colMap.clear(); }
      p.index = n; n += p.cols.length;
      colMap.set(flow, (colMap.get(flow) || []).concat(p.cols));
    }
    return pages;
  }

  globalThis.Layout = { build, paginate, show, indexPages, FONTS };
})();
