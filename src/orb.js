// 縦書きの玉モード: 文の区切り、玉の通り道（時間の並び）、1 コマの合成。プレビューと書き出しが同じものを使う。
// 座標は「列」で考える。列は右から左へ並び、1 列は上から下へ進む。PC 版 1.0.113 の横書きを 90 度回した形。
(() => {
  const PASTEL = ["#bcdcf7", "#c6ecc6", "#fbeab0", "#f8cdd9", "#dccff6"];
  const PASTEL_DARK = ["#2b4766", "#2c5236", "#5c5126", "#5e3444", "#463a66"];
  const DEFAULTS = {
    width: 1280, height: 720, fontSize: 32, lineHeight: 1.6, margin: 48,
    font: "serif", bg: "#ffffff", fg: "#111111", tcy: true, keepTitle: true,
    orbAll: true, keepRead: true, pastel: true, dot: true, order: "sentence", hideSide: "right",
    speed: 190, orbScale: 1.7, pause: 100, turnPause: 800, fps: 30, ratio: 50,
    orbFill: "#0000ff", orbAlpha: 80, orbColor: "#ff5000", maskColor: "#202020",
  };
  const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

  // ---- 文の区切り（PC 版 lines.js と同じ決め方）----
  // 。．！？!? で切る。「.」は、後ろが空白か文末で、前が「.」でないときだけ切る（1.0.111、3.14、... では切らない）。
  // 閉じ括弧などが続くときは、それも含めて文の終わり。
  const SENT_PUNCT = /[。．！？!?]/, SENT_TAIL = /[。．！？!?.」』）)\]】〕〉》”’"]/;
  function sentenceEnds(text) {
    const ends = [];
    for (let i = 0; i < text.length; i++) {
      const dot = text[i] === "." && (text[i + 1] === undefined || /\s/.test(text[i + 1])) && text[i - 1] !== ".";
      if (!SENT_PUNCT.test(text[i]) && !dot) continue;
      let j = i + 1;
      while (j < text.length && SENT_TAIL.test(text[j])) j++;
      ends.push(j);
      i = j - 1;
    }
    return ends;
  }
  // 文字列を文に分ける（試験用）。空白だけの部分は前の文にくっつける。
  function splitSentences(text) {
    const out = []; let start = 0;
    for (const end of sentenceEnds(text).concat([text.length])) {
      if (end > start && text.slice(start, end).trim()) out.push(text.slice(start, end));
      else if (out.length && end > start) out[out.length - 1] += text.slice(start, end);
      start = end;
    }
    return out;
  }

  // ---- 玉の通り道 ----
  // 列 cols は右から左の順。各列 { left, right, top, bottom }。
  // 位置 p は { a, b }。a は右の列、b は左の列（番号）。a = -1 なら列 b の左半分、b = -1 なら列 a の右半分。
  // sa・sb は、その列で玉が流れる縦の範囲（文単位のときだけ）。
  const median = (xs) => { const s = [...xs].sort((p, q) => p - q); return s[s.length >> 1]; };

  function sentSteps(ss) {           // ss: 文の切れ [{ c, top, bottom }] を右から左の順に
    const n = ss.length, st = [{ a: -1, b: ss[n - 1].c, sb: ss[n - 1] }];
    for (let i = n - 2; i >= 0; i--) st.push({ a: ss[i].c, b: ss[i + 1].c, sa: ss[i], sb: ss[i + 1] });
    st.push({ a: ss[0].c, b: -1, sa: ss[0] });
    return st;
  }

  // 長い空白: 字と字のあいだが 3em より空いていれば、そこは動かずに飛ぶ。
  function legsOf(chars, y0, y1) {
    const cs = chars.filter((c) => c.bottom > y0 && c.top < y1).sort((p, q) => p.top - q.top), legs = [];
    let cur = null, prev = null;
    for (const c of cs) {
      if (prev && c.top - prev.bottom > 3 * Math.max(prev.em, c.em)) { legs.push(cur); cur = null; }
      if (!cur) cur = { top: c.top, bottom: c.bottom }; else cur.bottom = Math.max(cur.bottom, c.bottom);
      prev = c;
    }
    if (cur) legs.push(cur);
    return legs.length ? legs : [{ top: y0, bottom: y1 }];
  }

  // page: { cols, chars, sents }  sents は文ごとの [{ c, top, bottom }]
  // 返すもの: パスの並び。各パス { t0, dur, cx, y0, y1, dir, legs, show: [{c, side}] }
  //   dir = 1 なら上から下、-1 なら下から上。show は玉の中で見せる列の半分。
  function buildPasses(page, cfg) {
    const cols = page.cols;
    if (!cols.length) return [];
    const frac = cfg.ratio / 100, passes = [];
    const half = (c, side) => ({ c, side });
    const add = (p) => {
      const A = p.a >= 0 ? cols[p.a] : null, B = p.b >= 0 ? cols[p.b] : null;
      let cx, show, e0, e1;
      if (p.a < 0) {                                   // 列 b の左半分
        if (!B) return;
        const x = B.baseRight - (B.baseRight - B.baseLeft) * frac;
        cx = (B.baseLeft + x) / 2; show = [half(p.b, "left")]; e0 = e1 = p.sb || B;
      } else if (p.b < 0) {                            // 列 a の右半分
        if (!A) return;
        const x = A.baseLeft + (A.baseRight - A.baseLeft) * frac;
        cx = (x + A.baseRight) / 2; show = [half(p.a, "right")]; e0 = e1 = p.sa || A;
      } else {                                         // 列 a と列 b のあいだ: 右の列の左半分と左の列の右半分
        if (!A || !B || B.baseRight > A.baseLeft + (A.baseRight - A.baseLeft) / 2) return;
        const xA = A.baseRight - (A.baseRight - A.baseLeft) * frac, xB = B.baseLeft + (B.baseRight - B.baseLeft) * frac;
        cx = (xA + xB) / 2; show = [half(p.a, "left"), half(p.b, "right")];
        const ta = p.sa || A, tb = p.sb || B;
        e0 = { top: Math.min(ta.top, tb.top), bottom: Math.max(ta.bottom, tb.bottom) };
        e1 = e0;
      }
      const top = Math.min(e0.top, e1.top), bottom = Math.max(e0.bottom, e1.bottom);
      const legs = legsOf(page.chars.filter((c) => show.some((s) => c.right > cols[s.c].left && c.left < cols[s.c].right)), top, bottom);
      passes.push({ cx, show, legs, top, bottom });
    };
    if (cfg.order === "sentence" && page.sents && page.sents.length) {
      for (const ss of page.sents) for (const p of sentSteps(ss)) add(p);
    } else {
      const n = cols.length;
      add({ a: 0, b: -1 });
      for (let r = 0; r + 1 < n; r++) add({ a: r, b: r + 1 });
      add({ a: -1, b: n - 1 });
    }
    const cw = median(cols.map((c) => c.baseRight - c.baseLeft));
    const D = (cw * 1.35 + 4) * cfg.orbScale, speed = Math.max(1, cfg.speed);
    let t = 0;
    const reverse = cfg.order === "sentence";
    return passes.map((p, i) => {
      const len = p.legs.reduce((s, l) => s + l.bottom - l.top, 0), dur = Math.max(0.3, len / speed);
      const out = { ...p, t0: t, dur, D, dir: reverse ? -1 : 1 };
      t += dur + (cfg.pause + (i + 1 === passes.length ? cfg.turnPause : 0)) / 1000;
      return out;
    });
  }
  const pageDuration = (passes) => (passes.length ? passes[passes.length - 1].t0 + passes[passes.length - 1].dur + 0 : 0);

  // 時刻 t の玉の状態。動いていなければ null（間・ページ送りの間）。
  function orbAt(passes, t, pauseAfter) {
    for (const p of passes) {
      if (t < p.t0 || t >= p.t0 + p.dur) continue;
      const len = p.legs.reduce((s, l) => s + l.bottom - l.top, 0);
      let d = ((t - p.t0) / p.dur) * len, y = p.legs[0].top;
      for (const l of p.legs) { const w = l.bottom - l.top; if (d <= w) { y = l.top + d; break; } d -= w; y = l.bottom; }
      if (p.dir < 0) {                                  // 下から上へ: 区間を下から数える
        let dd = ((t - p.t0) / p.dur) * len; y = p.legs[p.legs.length - 1].bottom;
        for (let k = p.legs.length - 1; k >= 0; k--) { const l = p.legs[k], w = l.bottom - l.top; if (dd <= w) { y = l.bottom - dd; break; } dd -= w; y = l.top; }
      }
      const u = (t - p.t0) / p.dur;
      const opacity = Math.min(1, u / 0.06, (1 - u) / 0.06);
      return { ...p, y, opacity };
    }
    return null;
  }

  // 玉が通った半分を残す範囲。時間だけで決めるので、最初からやり直せばまた隠れる。
  function revealed(page, passes, t, cfg) {
    const out = [];
    if (!cfg.keepRead) return out;
    const bands = page.bands || (page.bands = bandsOf(page, cfg)), frac = cfg.ratio / 100;
    for (const p of passes) {
      if (t <= p.t0) break;
      const done = t >= p.t0 + p.dur, orb = done ? null : orbAt([p], t);
      for (const s of p.show) {
        const c = page.cols[s.c], seg = (s.c === p.a ? p.sa : p.sb);
        let top = c.top, bottom = c.bottom;
        if (seg) {
          const mid = (seg.top + seg.bottom) / 2;
          const band = bands[s.c].find((b) => b.top <= mid && mid <= b.bottom);
          top = band ? band.top : seg.top; bottom = band ? band.bottom : seg.bottom;
        }
        if (orb) {
          if (p.dir < 0) top = Math.max(top, orb.y);
          else bottom = Math.min(bottom, orb.y);
        }
        if (bottom <= top) continue;
        const { leftEnd, rightStart } = splits(c, frac);
        out.push({ left: s.side === "left" ? c.left : rightStart, right: s.side === "left" ? leftEnd : c.right, top, bottom });
      }
    }
    return out;
  }
  const pageDone = (passes, t) => passes.length > 0 && t >= pageDuration(passes);

  // ---- 合成 ----
  // page: { base: RGBA, ink: RGBA（文字色を orbColor にしたもの）, w, h, cols, sents, sentOffset }
  // 列ごとに、文の切れ目で区切った帯を作り、帯の色を決める。文と文のあいだ・列の端までは、となりの文の色で埋める。
  function bandsOf(page, cfg) {
    const cols = page.cols, bands = cols.map(() => []);
    (page.sents || []).forEach((ss, i) => {
      const color = cfg.pastel && cfg.orbAll ? (cfg.dark ? PASTEL_DARK : PASTEL)[(i + (page.sentOffset || 0)) % 5] : cfg.maskColor;
      for (const s of ss) if (bands[s.c]) bands[s.c].push({ top: s.top, bottom: s.bottom, color });
    });
    return bands.map((bs, c) => {
      const col = cols[c];
      bs.sort((p, q) => p.top - q.top);
      if (!bs.length) return [{ top: col.top, bottom: col.bottom, color: cfg.maskColor }];
      const out = [];
      bs.forEach((b, k) => {
        const top = k ? (bs[k - 1].bottom + b.top) / 2 : Math.min(b.top, col.top);
        const bottom = k + 1 < bs.length ? (b.bottom + bs[k + 1].top) / 2 : Math.max(b.bottom, col.bottom);
        out.push({ top, bottom, color: b.color });
      });
      return out;
    });
  }

  // 半分の境目は本文の幅で決める。ルビは右側に含める。
  function splits(c, frac) {
    const w = c.baseRight - c.baseLeft;
    return { leftEnd: c.baseLeft + w * frac, rightStart: c.baseRight - w * frac };
  }
  // 隠す側の指定 hideSide: 最初の列で隠す側。PC 版と同じく、列をまたぐたびに見える半分が入れ替わるので、
  // ここでは「最初に隠す側」を選ぶ。既定 right（右半分を隠す＝左半分から）。
  function compose(page, passes, t, cfg, out) {
    const { w, h, base, ink, cols } = page;
    out.set(base);
    const bands = page.bands || (page.bands = bandsOf(page, cfg));
    const orb = orbAt(passes, t);
    const moving = !!orb;
    const put = (x0, y0, x1, y1, color, alpha = 1) => {
      x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(w, Math.round(x1)); y1 = Math.min(h, Math.round(y1));
      const [r, g, b] = rgb(color);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const k = (y * w + x) * 4;
        out[k] = r; out[k + 1] = g; out[k + 2] = b; out[k + 3] = 255;
      }
    };
    // 各列の、隠す範囲（横方向の区間）の並び。
    const frac = cfg.ratio / 100;
    const cuts = cols.map((c) => splits(c, frac));
    const shown = (x, s) => s.side === "left" ? x < cuts[s.c].leftEnd : x >= cuts[s.c].rightStart;
    const covered = cols.map((c, ci) => {
      const { leftEnd, rightStart } = cuts[ci], flip = cfg.hideSide === "right";
      const leftPart = [c.left, leftEnd], rightPart = [rightStart, c.right];
      if (!moving) return [[c.left, c.right]];                       // 間・止めているあいだは全行
      if (!orb.show.some((s) => cols[s.c] === c)) return cfg.orbAll ? [[c.left, c.right]] : [flip ? rightPart : leftPart];
      const s = orb.show.find((s) => cols[s.c] === c);
      // 見せる半分の反対側を隠す
      const hide = s.side === "left" ? rightPart : leftPart;
      return cfg.orbAll ? [[c.left, c.right]] : [hide];
    });
    // 玉の中では、見せる半分だけマスクを外す。
    const R = orb ? orb.D / 2 : 0;
    const inOrb = (x, y) => orb && (x - orb.cx) ** 2 + (y - orb.y) ** 2 <= R * R;
    cols.forEach((c, ci) => {
      for (const band of bands[ci]) {
        for (const [x0, x1] of covered[ci]) {
          const yA = Math.max(0, Math.floor(band.top)), yB = Math.min(h, Math.ceil(band.bottom));
          const xa = Math.max(0, Math.round(x0)), xb = Math.min(w, Math.round(x1));
          const [r, g, b] = rgb(band.color);
          for (let y = yA; y < yB; y++) for (let x = xa; x < xb; x++) {
            if (moving && orb.show.some((s) => s.c === ci) && inOrb(x + 0.5, y + 0.5)) {
              const s = orb.show.find((s) => s.c === ci);
              const visible = shown(x + 0.5, s);
              if (visible) continue;
            }
            const k = (y * w + x) * 4;
            out[k] = r; out[k + 1] = g; out[k + 2] = b; out[k + 3] = 255;
          }
        }
      }
    });
    // 玉が通ったところは、マスクを外して元の文字色で残す。
    if (cfg.keepRead) {
      if (pageDone(passes, t)) out.set(base);
      else for (const a of revealed(page, passes, t, cfg)) {
        for (let y = Math.max(0, Math.round(a.top)); y < Math.min(h, Math.round(a.bottom)); y++)
          for (let x = Math.max(0, Math.round(a.left)); x < Math.min(w, Math.round(a.right)); x++) {
            const k = (y * w + x) * 4;
            out.set(base.subarray(k, k + 4), k);
          }
      }
    }
    if (!orb) return out;
    // 玉（半透明の円）を重ね、円の中の見えている字をきらめきの色にし、中心に点を置く。
    const [fr, fg, fb] = rgb(cfg.orbFill), fa = (cfg.orbAlpha / 100) * orb.opacity;
    const yA = Math.max(0, Math.floor(orb.y - R)), yB = Math.min(h, Math.ceil(orb.y + R));
    const xA = Math.max(0, Math.floor(orb.cx - R)), xB = Math.min(w, Math.ceil(orb.cx + R));
    const masked = (x, y) => {
      for (let ci = 0; ci < cols.length; ci++) {
        const c = cols[ci];
        if (x < c.left || x >= c.right) continue;
        for (const [x0, x1] of covered[ci]) {
          if (x < x0 || x >= x1) continue;
          if (moving && orb.show.some((s) => s.c === ci) && inOrb(x, y)) {
            const s = orb.show.find((s) => s.c === ci);
            const visible = shown(x, s);
            if (visible) return false;
          }
          return true;
        }
        return false;
      }
      return false;
    };
    for (let y = yA; y < yB; y++) for (let x = xA; x < xB; x++) {
      const d = Math.hypot(x + 0.5 - orb.cx, y + 0.5 - orb.y);
      const cov = Math.max(0, Math.min(1, R - d + 0.5));
      if (cov <= 0) continue;
      const k = (y * w + x) * 4;
      const a = fa * cov, [r, g, b] = [fr, fg, fb];
      out[k] = out[k] * (1 - a) + r * a; out[k + 1] = out[k + 1] * (1 - a) + g * a; out[k + 2] = out[k + 2] * (1 - a) + b * a;
      out[k + 3] = Math.max(out[k + 3], Math.round(255 * a + out[k + 3] * (1 - a)));
      // きらめき: 円の中で、マスクされていない字
      if (ink && !masked(x + 0.5, y + 0.5)) {
        const diff = Math.abs(ink[k] - base[k]) + Math.abs(ink[k + 1] - base[k + 1]) + Math.abs(ink[k + 2] - base[k + 2]);
        if (diff > 0) {
          const a = Math.min(1, diff / 60) * orb.opacity * cov;
          for (let q = 0; q < 3; q++) out[k + q] = out[k + q] * (1 - a) + ink[k + q] * a;
        }
      }
    }
    if (cfg.dot) {
      const dr = 2.5;
      for (let y = Math.max(0, Math.floor(orb.y - dr - 1)); y < Math.min(h, Math.ceil(orb.y + dr + 1)); y++)
        for (let x = Math.max(0, Math.floor(orb.cx - dr - 1)); x < Math.min(w, Math.ceil(orb.cx + dr + 1)); x++) {
          const d = Math.hypot(x + 0.5 - orb.cx, y + 0.5 - orb.y), k = (y * w + x) * 4;
          const white = Math.max(0, Math.min(1, dr + 1 - d + 0.5)), red = Math.max(0, Math.min(1, dr - d + 0.5));
          const o = orb.opacity;
          for (let q = 0; q < 3; q++) out[k + q] = out[k + q] * (1 - white * o) + 255 * white * o;
          const rc = [255, 0, 0];
          for (let q = 0; q < 3; q++) out[k + q] = out[k + q] * (1 - red * o) + rc[q] * red * o;
        }
    }
    return out;
  }

  globalThis.Orb = { PASTEL, DEFAULTS, revealed, pageDone, sentenceEnds, splitSentences, buildPasses, pageDuration, orbAt, bandsOf, splits, compose };
})();
