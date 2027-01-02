// 画面: 青空文庫の本文を窓いっぱいに縦書きで組み、玉モードで読む。設定と読みかけは localStorage に覚える。
(() => {
  const $ = (id) => document.getElementById(id);
  const SAMPLE = "羅生門\n芥川龍之介\n\n-------------------------------------------------------\n【テキスト中に現れる記号について】\n《》：ルビ\n｜：ルビの付く文字列の始まりを特定する記号\n［＃］：入力者注　主に外字の説明や、傍点の位置の指定\n-------------------------------------------------------\n\n　ある日の暮方の事である。一人の下人が、羅生門の下で雨やみを待っていた。\n\n　広い門の下には、この男のほかに誰もいない。ただ、所々丹塗の剥げた、大きな円柱に、蟋蟀が一匹とまっている。羅生門が、朱雀大路にある以上は、この男のほかにも、雨やみをする市女笠や揉烏帽子が、もう二三人はありそうなものである。それが、この男のほかには誰もいない。\n\n　何故かと云うと、この二三年、京都には、地震とか辻風とか火事とか饑饉とか云う災がつづいて起った。そこで洛中のさびれ方は一通りではない。旧記によると、仏像や仏具を打砕いて、その丹がついたり、金銀の箔がついたりした木を、路ばたにつみ重ねて、薪の料に売っていたと云う事である。洛中がその始末であるから、羅生門の修理などは、元より誰も捨てて顧る者がなかった。するとその荒れ果てたのをよい事にして、狐狸が棲む。盗人が棲む。とうとうしまいには、引取り手のない死人を、この門へ持って来て、棄てて行くと云う習慣さえ出来た。そこで、日の目が見えなくなると、誰でも気味を悪るがって、この門の近所へは足ぶみをしない事になってしまったのである。\n\n　その代りまた鴉がどこからか、たくさん集って来た。昼間見ると、その鴉が何羽となく輪を描いて、高い鴟尾のまわりを啼きながら、飛びまわっている。ことに門の上の空が、夕焼けであかくなる時には、それが胡麻をまいたようにはっきり見えた。鴉は、もちろん、門の上にある死人の肉を、啄みに来るのである。――もっとも今日は、刻限が遅いせいか、一羽も見えない。ただ、所々、崩れかかった、そうしてその崩れ目に長い草のはえた石段の上に、鴉の糞が、点々と白くこびりついているのが見える。下人は七段ある石段の一番上の段に、洗いざらした紺の襖の尻を据えて、右の頬に出来た、大きな面皰を気にしながら、ぼんやり、雨のふるのを眺めていた。\n\n　作者はさっき、「下人が雨やみを待っていた」と書いた。しかし、下人は雨がやんでも、格別どうしようと云う当てはない。ふだんなら、もちろん、主人の家へ帰る可き筈である。所がその主人からは、四五日前に暇を出された。前にも書いたように、当時京都の町は一通りならず衰微していた。今この下人が、永年、使われていた主人から、暇を出されたのも、実はこの衰微の小さな余波にほかならない。だから「下人が雨やみを待っていた」と云うよりも「雨にふりこめられた下人が、行き所がなくて、途方にくれていた」と云う方が、適当である。その上、今日の空模様も少なからず、この平安朝の下人の Sentimentalisme に影響した。申の刻下りからふり出した雨は、いまだに上がるけしきがない。そこで、下人は、何を措いても差当り明日の暮しをどうにかしようとして――云わばどうにもならない事を、どうにかしようとして、とりとめもない考えをたどりながら、さっきから朱雀大路にふる雨の音を、聞くともなく聞いていたのである。\n";
  const KEY = "aozora-orb-viewer";
  const CHECKS = ["keepTitle", "ruby", "tcy", "orbAll", "pastel", "dot", "preTurnUnmask", "orbBlurTwice", "orbChroma"];
  const NUMS = ["fontSize", "lineHeight", "margin", "ratio", "speed", "orbScale", "orbBlur", "pause", "turnPause", "unmaskSec", "otherLevel"];
  const STRS = ["font", "bg", "fg", "orbColor", "orbFill", "order", "hideSide", "maskColor", "theme", "orbBlurType", "orbAstig"];

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(KEY + "." + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(KEY + "." + k, JSON.stringify(v)); } catch {} },
  };

  let text = SAMPLE, name = "サンプル（羅生門 冒頭）", cfg, flows = [], inkFlows = [], greyFlows = [], pages = [], pageIndex = 0;
  let info = null, passes = [], haloFlows = [null, null], playing = false, time = 0, lastTick = 0, showMask = true;
  const stage = $("stage"), inkStage = $("inkstage"), inkclip = $("inkclip"), greyStage = $("greystage"), greyclip = $("greyclip");
  const mask = $("mask"), orbc = $("orbc"), top = $("top");

  // ---- 設定 ----
  function loadSettings() {
    const s = store.get("settings") || {};
    for (const id of CHECKS) if (typeof s[id] === "boolean") $(id).checked = s[id];
    for (const id of [...NUMS, ...STRS]) if (s[id] !== undefined) $(id).value = s[id];
    if (typeof s.showMask === "boolean") { showMask = s.showMask; $("showMask").checked = showMask; }
  }
  function saveSettings() {
    const s = { showMask };
    for (const id of CHECKS) s[id] = $(id).checked;
    for (const id of [...NUMS, ...STRS]) s[id] = $(id).value;
    store.set("settings", s);
  }
  // 配色: ライトは今までの色。ダークは黒地に白の文字。色の欄が反対の配色の既定のままなら、その配色の既定に替える（自分で選んだ色は残す）。
  const LIGHT = { bg: "#ffffff", fg: "#111111", orbColor: "#ff5000", maskColor: "#202020", orbFill: "#0000ff" };
  const DARK = { bg: "#000000", fg: "#ffffff", orbColor: "#ffffff", maskColor: "#3a3a3a", orbFill: "#000000" };
  const systemDark = matchMedia("(prefers-color-scheme: dark)");
  function applyTheme(force) {
    const dark = $("theme").value !== "light" && ($("theme").value !== "auto" || systemDark.matches);
    const [to, from] = dark ? [DARK, LIGHT] : [LIGHT, DARK];
    for (const k of Object.keys(LIGHT)) if (force || [from[k], to[k]].includes($(k).value.toLowerCase())) $(k).value = to[k];
    document.documentElement.classList.toggle("dark", dark);
    return dark;
  }
  systemDark.addEventListener("change", () => { if ($("theme").value === "auto") { applyTheme(false); rebuild(); } });
  $("theme").addEventListener("change", () => applyTheme(true));

  // 円盤（近眼）: 文字の写しを円の中にずらして同じ割合で重ねる。乱視では楕円にする。
  // 色収差: ぼかした文字の後ろに、赤と青の薄い縁を左右にずらして重ねる。
  function blurFilter(id, n, disc, chroma, axis) {
    const f = (v) => Number(v.toFixed(3));
    const ops = [];
    const put = (tag, attrs) => {
      const r = id + ops.length;
      ops.push("<" + tag + " " + attrs + ' result="' + r + '"/>');
      return r;
    };
    let out;
    if (disc) {
      const t = Number(axis || 0) * Math.PI / 180;
      let nodes = [];
      for (let i = 0; i < 12; i++) {
        const outer = i < 8;
        const a = outer ? (i + .5) * Math.PI / 4 : (i - 8) * Math.PI / 2;
        let x = Math.cos(a) * (outer ? 1 : .5), y = Math.sin(a) * (outer ? 1 : .5);
        if (axis !== "") {
          const u = x * 1.6, v = y * .4;
          x = u * Math.cos(t) - v * Math.sin(t);
          y = u * Math.sin(t) + v * Math.cos(t);
        }
        nodes.push({ r: put("feOffset", 'in="SourceGraphic" dx="' + f(x * n * 2) + '" dy="' + f(y * n * 2) + '"'), w: 1 });
      }
      while (nodes.length > 1) {
        const next = [];
        for (let i = 0; i < nodes.length; i += 2) {
          if (i + 1 === nodes.length) { next.push(nodes[i]); continue; }
          const a = nodes[i], b = nodes[i + 1], w = a.w + b.w;
          next.push({ r: put("feComposite", 'in="' + a.r + '" in2="' + b.r + '" operator="arithmetic" k2="' + f(a.w / w) + '" k3="' + f(b.w / w) + '"'), w });
        }
        nodes = next;
      }
      out = nodes[0].r;
    } else {
      out = put("feGaussianBlur", 'in="SourceGraphic" stdDeviation="' + f(n) + '"');
    }
    if (chroma) {
      const edges = [];
      for (const [color, side] of [["#ff3030", -1], ["#3060ff", 1]]) {
        const src = side > 0 ? put("feGaussianBlur", 'in="' + out + '" stdDeviation="' + f(n * .8) + '"') : out;
        const moved = put("feOffset", 'in="' + src + '" dx="' + f(side * n * .8) + '" dy="' + f(side * n * .25) + '"');
        const flood = put("feFlood", 'flood-color="' + color + '" flood-opacity=".45"');
        edges.push(put("feComposite", 'in="' + flood + '" in2="' + moved + '" operator="in"'));
      }
      ops.push("<feMerge>" + [...edges, out].map((r) => '<feMergeNode in="' + r + '"/>').join("") + "</feMerge>");
    }
    return '<filter id="' + id + '" filterUnits="userSpaceOnUse" x="-120" y="-120" width="' + (cfg.width + 240) + '" height="' + (cfg.height + 240) + '" color-interpolation-filters="sRGB">' + ops.join("") + "</filter>";
  }
  let blurDefsMarkup = "";

  const num = (id, d) => ($(id).value === "" ? d : Number($(id).value));
  function readCfg() {
    const D = Orb.DEFAULTS;
    cfg = { ...D, width: document.documentElement.clientWidth, height: document.documentElement.clientHeight,
      font: $("font").value, fontSize: num("fontSize", D.fontSize), lineHeight: num("lineHeight", D.lineHeight),
      margin: num("margin", D.margin), bg: $("bg").value, fg: $("fg").value, orbColor: $("orbColor").value, orbFill: $("orbFill").value,
      tcy: $("tcy").checked, keepTitle: $("keepTitle").checked, ruby: $("ruby").checked,
      orbAll: $("orbAll").checked, pastel: $("pastel").checked, dot: $("dot").checked, order: $("order").value, hideSide: $("hideSide").value,
      ratio: Math.max(50, Math.min(90, num("ratio", 50))), speed: num("speed", 190), orbScale: num("orbScale", 1.7),
      pause: num("pause", 0), turnPause: num("turnPause", 0), maskColor: $("maskColor").value };
    cfg.dark = document.documentElement.classList.contains("dark");
    cfg.orbBlur = Math.max(0, Math.min(5, num("orbBlur", 1.5)));
    cfg.orbBlurTwice = $("orbBlurTwice").checked;
    cfg.preTurnUnmask = $("preTurnUnmask").checked;
    cfg.unmaskSec = Math.max(0.5, Math.min(30, num("unmaskSec", 2)));
    const twice = cfg.orbBlurTwice && cfg.orbBlur > 0;
    const disc = $("orbBlurType").value === "disc", chroma = $("orbChroma").checked;
    const axis = disc && ["0", "45", "90", "135"].includes($("orbAstig").value) ? $("orbAstig").value : "";
    $("orbAstig").disabled = !disc;
    let defs = "";
    const filter = (id, n) => {
      if (cfg.orbBlur <= 0) return "";
      if (!disc && !chroma) return "blur(" + n + "px)";
      defs += blurFilter(id, n, disc, chroma, axis);
      return "url(#" + id + ")";
    };
    const blur = filter("blurBase", cfg.orbBlur * (twice ? 1.5 : 1));
    const haloBlur = twice ? filter("blurHalo", cfg.orbBlur * 3) : "";
    const markup = defs ? '<svg width="0" height="0"><defs>' + defs + "</defs></svg>" : "";
    if (markup !== blurDefsMarkup) {
      $("blurDefs").innerHTML = markup;
      blurDefsMarkup = markup;
    }
    inkStage.style.filter = greyStage.style.filter = blur;
    inkStage.style.opacity = greyStage.style.opacity = twice ? "0.45" : "";
    // 二回かける: 暗くぼかした文字と、さらに広くぼかした文字を重ねる。
    for (const id of ["inkhalo", "greyhalo"]) {
      $(id).style.display = twice ? "" : "none";
      $(id).style.filter = haloBlur;
    }
    // ほかの文: ダークは黒から白、ライトは白から黒へ。
    cfg.otherLevel = Math.max(0, Math.min(100, num("otherLevel", 40)));
    const level = cfg.dark ? cfg.otherLevel / 100 : 1 - cfg.otherLevel / 100;
    document.documentElement.style.setProperty("--dim", "#" + Math.round(255 * level).toString(16).padStart(2, "0").repeat(3));
    greyStage.style.visibility = $("greyhalo").style.visibility = cfg.otherLevel > 0 ? "" : "hidden";
    // 玉の下から透ける本文が、ほかの文の範囲に残らないようにする。
    const alpha = cfg.orbAlpha / 100;
    const cover = [1, 3, 5].map((k) => Math.round(parseInt(cfg.bg.slice(k, k + 2), 16) * (1 - alpha) + parseInt(cfg.orbFill.slice(k, k + 2), 16) * alpha));
    greyclip.style.background = "rgb(" + cover.join(",") + ")";
    document.body.style.background = cfg.bg;
    document.documentElement.style.setProperty("--ink", cfg.orbColor);
  }
  const saveWork = () => store.set("work", { text, name, page: pageIndex });

  // ---- 組版 ----
  async function rebuild() {
    readCfg();
    const chunks = Aozora.parse(text, cfg).chunks;
    flows = Layout.build(stage, chunks, cfg);
    inkFlows = Layout.build(inkStage, chunks, cfg);
    greyFlows = Layout.build(greyStage, chunks, cfg);
    await document.fonts.ready;
    pages = Layout.indexPages(Layout.paginate(stage, flows, cfg));
    Layout.paginate(inkStage, inkFlows, cfg);
    Layout.paginate(greyStage, greyFlows, cfg);
    fitCanvas();
    $("pages").textContent = "/ " + pages.length;
    $("page").max = pages.length;
    pageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
    time = 0;
    showPage();
  }
  function fitCanvas() {
    const dpr = devicePixelRatio || 1;
    for (const c of [mask, orbc, top]) {
      c.width = Math.round(cfg.width * dpr); c.height = Math.round(cfg.height * dpr);
      c.style.width = cfg.width + "px"; c.style.height = cfg.height + "px";
      c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  function showPage() {
    if (!pages.length) { info = null; passes = []; draw(); return; }
    info = Layout.show(stage, flows, pages[pageIndex], cfg);
    // きらめき用の写しは、表示中のページと同じ流れ・同じ位置・同じ切り抜きにする。
    const fi = flows.indexOf(pages[pageIndex].flow);
    for (const copy of [inkFlows, greyFlows]) copy.forEach((f, k) => { f.style.display = k === fi ? "" : "none"; f.style.transform = flows[k].style.transform; });
    inkStage.style.clipPath = greyStage.style.clipPath = stage.style.clipPath;
    [[inkStage, $("inkhalo"), inkFlows], [greyStage, $("greyhalo"), greyFlows]].forEach(([src, dst, list], k) => {
      if (!cfg.orbBlurTwice || cfg.orbBlur <= 0) {
        if (haloFlows[k]) dst.textContent = "";
        haloFlows[k] = null;
        return;
      }
      // 本文の写しは、同じ流れの間は作り直さない。
      if (haloFlows[k] !== list[fi]) {
        dst.textContent = "";
        dst.appendChild(list[fi].cloneNode(true));
        haloFlows[k] = list[fi];
      }
      dst.style.width = src.style.width;
      dst.style.height = src.style.height;
      dst.style.clipPath = src.style.clipPath;
      dst.children[0].style.transform = list[fi].style.transform;
    });
    info.sbands = null;
    info.bands = null;
    passes = Orb.buildPasses(info, cfg);
    $("page").value = pageIndex + 1;
    draw();
    saveWork();
  }
  const lastEnd = () => passes[passes.length - 1].t0 + passes[passes.length - 1].dur;
  const turnAt = () => lastEnd() + (cfg.pause + cfg.turnPause) / 1000;
  const pageLen = () => (!passes.length ? 1 : turnAt() + (cfg.preTurnUnmask ? cfg.unmaskSec : 0));
  // ページ送りの前にマスクを外す: いつもの待ち時間のあと、ページを送るまで。
  const unmasking = () => cfg.preTurnUnmask && passes.length > 0 && time >= turnAt();

  // ---- 描画 ----
  // 書き出した動画と同じ見た目を、canvas の図形と、きらめきの色にした本文の重ね合わせで作る。
  // 下から: 本文 → マスク → 玉の青 → きらめきの色の本文（玉の円で切り抜き）→ 玉の中の隠す部分 → 中心の点。
  function draw() {
    const mc = mask.getContext("2d"), oc = orbc.getContext("2d"), tc = top.getContext("2d");
    for (const c of [mc, oc, tc]) c.clearRect(0, 0, cfg.width, cfg.height);
    inkclip.style.display = "none";
    if (!info || !showMask || unmasking()) return;
    const cols = info.cols, bands = info.bands || (info.bands = Orb.bandsOf(info, cfg));
    const orb = Orb.orbAt(passes, time), frac = cfg.ratio / 100, flip = cfg.hideSide === "right";
    // 各列で隠す横の範囲（orb.js の compose と同じ決め方）
    const covered = cols.map((c) => {
      const { leftEnd, rightStart } = Orb.splits(c, frac);
      const leftPart = [c.left, leftEnd], rightPart = [rightStart, c.right];
      if (!orb) return [[c.left, c.right]];
      const s = orb.show.find((s) => s.c === c.k);
      if (!s) return cfg.orbAll ? [[c.left, c.right]] : [flip ? rightPart : leftPart];
      return cfg.orbAll ? [[c.left, c.right]] : [s.side === "left" ? rightPart : leftPart];
    });
    const paint = (g, ci) => {
      for (const band of bands[ci]) {
        g.fillStyle = band.color;
        for (const [x0, x1] of covered[ci]) g.fillRect(x0, band.top, x1 - x0, band.bottom - band.top);
      }
    };
    const circle = (g) => { g.beginPath(); g.arc(orb.cx, orb.y, orb.D / 2, 0, Math.PI * 2); };
    // 玉の中で見せる半分を、円の中だけ切り抜く
    const punch = (g) => {
      g.save(); circle(g); g.clip();
      g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000";
      for (const s of orb.show) {
        const c = cols[s.c], { leftEnd, rightStart } = Orb.splits(c, frac);
        if (s.side === "left") g.fillRect(c.left, 0, leftEnd - c.left, cfg.height);
        else g.fillRect(rightStart, 0, c.right - rightStart, cfg.height);
      }
      g.restore();
    };
    cols.forEach((c, ci) => paint(mc, ci));
    if (!orb) return;
    punch(mc);

    const [r, g, b] = [1, 3, 5].map((k) => parseInt(cfg.orbFill.slice(k, k + 2), 16));
    oc.fillStyle = `rgba(${r},${g},${b},${cfg.orbAlpha / 100})`;
    circle(oc); oc.fill();

    inkclip.style.display = "";
    inkclip.style.clipPath = `circle(${orb.D / 2}px at ${orb.cx}px ${orb.y}px)`;
    dimOthers(orb);

    cols.forEach((c, ci) => paint(tc, ci));
    punch(tc);
    if (cfg.dot) {
      tc.fillStyle = "#fff"; tc.beginPath(); tc.arc(orb.cx, orb.y, 3.5, 0, Math.PI * 2); tc.fill();
      tc.fillStyle = "#f00"; tc.beginPath(); tc.arc(orb.cx, orb.y, 2.5, 0, Math.PI * 2); tc.fill();
    }
  }

  // なぞっている文だけ玉の中の文字色にし、ほかの文は灰色の本文だけを表示する。
  let activeMaskMarkup = "";
  function dimOthers(orb) {
    const active = Orb.activeSent(info, orb), rects = [];
    if (active >= 0) (info.sbands || (info.sbands = Orb.sentBands(info))).forEach((bs, c) => {
      for (const b of bs) if (b.i !== active) rects.push([info.cols[c], b]);
    });
    greyclip.style.display = rects.length ? "" : "none";
    // 玉の中の文字色の層から、ほかの文の範囲を切り抜く。
    const holes = rects.map(([c, b]) => "M" + (c.left - 1) + " " + b.top + "h" + (c.right - c.left + 2) + "v" + (b.bottom - b.top) + "h-" + (c.right - c.left + 2) + "Z").join("");
    const markup = rects.length ? '<svg width="0" height="0"><mask id="activeMask" maskUnits="userSpaceOnUse" x="0" y="0" width="' + cfg.width + '" height="' + cfg.height + '" style="mask-type:luminance"><rect width="' + cfg.width + '" height="' + cfg.height + '" fill="white"/><path d="' + holes + '" fill="black"/></mask></svg>' : "";
    if (markup !== activeMaskMarkup) {
      $("otherDefs").innerHTML = markup;
      activeMaskMarkup = markup;
    }
    for (const el of [inkStage, $("inkhalo")]) el.style.maskImage = el.style.webkitMaskImage = rects.length ? "url(#activeMask)" : "";
    if (!rects.length) return;
    const layers = rects.map(() => "linear-gradient(#000 0 0)").join(",");
    greyclip.style.maskImage = greyclip.style.webkitMaskImage = layers;
    greyclip.style.maskSize = greyclip.style.webkitMaskSize = rects.map(([c, b]) => (c.right - c.left + 2) + "px " + (b.bottom - b.top) + "px").join(",");
    greyclip.style.maskPosition = greyclip.style.webkitMaskPosition = rects.map(([c, b]) => (c.left - 1) + "px " + b.top + "px").join(",");
    greyclip.style.maskRepeat = greyclip.style.webkitMaskRepeat = "no-repeat";
  }

  // ---- 再生 ----
  function tick(now) {
    if (!playing) return;
    time += (now - lastTick) / 1000; lastTick = now;
    if (time >= pageLen()) {
      if (pageIndex + 1 < pages.length) { pageIndex++; time = 0; showPage(); }
      else { time = pageLen(); setPlaying(false); }
    }
    draw();
    if (playing) requestAnimationFrame(tick);
  }
  function setPlaying(on) {
    playing = on;
    if (window.AozoraAndroid) AozoraAndroid.setPlaying(playing); // Android アプリ: 再生中は画面を消さない
    if (!playing) return;
    if (time >= pageLen() && pageIndex + 1 >= pages.length) { pageIndex = 0; time = 0; showPage(); }
    lastTick = performance.now(); requestAnimationFrame(tick);
  }
  const goPage = (i) => { pageIndex = Math.max(0, Math.min(pages.length - 1, i)); time = 0; showPage(); };

  $("page").onchange = () => goPage((Number($("page").value) || 1) - 1);
  $("showMask").onchange = () => { showMask = $("showMask").checked; saveSettings(); draw(); };

  addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Space") { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); goPage(pageIndex + 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); goPage(pageIndex - 1); }
  });
  // 本文を押したら再生・一時停止。パネルやボタンの上では切り替えない。
  let downAt = null;
  addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
  addEventListener("click", (e) => {
    if (e.target.closest("#panel, #menu, button, input, textarea, select, label")) return;
    if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 10) return;
    if (swiped) return;
    if (getSelection() && !getSelection().isCollapsed) return;
    // 文を押したら、その文の最初から読む。読んでいる文を再生中に押したら一時停止。文のないところは再生・一時停止。
    const i = info && showMask ? Orb.sentAt(info, e.clientX, e.clientY) : -1;
    if (i < 0) { setPlaying(!playing); return; }
    if (playing && i === Orb.activeSent(info, Orb.orbAt(passes, time))) { setPlaying(false); return; }
    time = Orb.sentStart(info, passes, i, cfg);
    const start = Orb.orbAt(passes, time);
    info.picked = start && start.sent === undefined ? { i, t0: start.t0 } : null;
    setPlaying(true);
    draw();
  });

  // 横に払うとページをめくる。縦書きは右から左へ読むので、左へ払うと次のページ（← キーと同じ向き）。
  let swipeFrom = null, swiped = false;
  addEventListener("pointerdown", (e) => {
    swiped = false;
    swipeFrom = e.isPrimary && !e.target.closest("#panel, #menu") ? [e.clientX, e.clientY] : null;
  });
  addEventListener("pointerup", (e) => {
    if (!swipeFrom) return;
    const dx = e.clientX - swipeFrom[0], dy = e.clientY - swipeFrom[1];
    swipeFrom = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
    swiped = true;
    goPage(pageIndex + (dx < 0 ? 1 : -1));
  });
  addEventListener("pointercancel", () => { swipeFrom = null; });

  // ---- パネル ----
  const panel = $("panel");
  $("menu").onclick = () => { panel.hidden = false; };
  $("close").onclick = () => { panel.hidden = true; };

  // ---- 青空文庫から探す ----
  let index = null;
  async function find(refresh = false, random = false) {
    const q = $("q").value.trim();
    $("results").textContent = "";
    if (!q && !refresh && !random) return;
    $("searchStatus").textContent = index && !refresh ? "" : "作品一覧を読み込んでいます…";
    try {
      if (!index || refresh) index = await AozoraSearch.loadIndex(refresh);
    } catch (e) { $("searchStatus").textContent = e.message; return; }
    if (!q && !random) { $("searchStatus").textContent = "作品一覧を更新しました（" + index.length + " 作品）"; return; }
    const hits = random ? AozoraSearch.randomWorks(index, 10) : AozoraSearch.search(index, q);
    $("searchStatus").textContent = random && hits.length ? index.length.toLocaleString("ja-JP") + " 作品からランダムに " + hits.length + " 件" : hits.length ? hits.length + " 件" + (hits.length >= 50 ? "まで表示" : "") : "見つかりませんでした";
    for (const w of hits) {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.textContent = w.title + "　" + w.author + (w.kana_type ? "（" + w.kana_type + "）" : "");
      b.onclick = () => openAozora(w);
      li.appendChild(b); $("results").appendChild(li);
    }
    $("results").scrollTop = 0;
  }
  async function openAozora(w) {
    $("searchStatus").textContent = "「" + w.title + "」を読み込んでいます…";
    try {
      const t = await AozoraSearch.fetchText(w.path);
      openText(t, w.title + "　" + w.author + "（青空文庫）");
      $("searchStatus").textContent = "";
      panel.hidden = true;
    } catch (e) { $("searchStatus").textContent = e.message; }
  }
  $("find").onclick = () => find();
  $("randomWorks").onclick = () => find(false, true);
  $("refreshIndex").onclick = () => find(true);
  $("q").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); find(); } };

  // ---- 読み込み ----
  async function inflateRaw(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function openText(t, n) {
    text = t; name = n; pageIndex = 0; time = 0;
    $("info").textContent = n;
    rebuild();
  }
  async function openFile(f) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const zip = /\.zip$/i.test(f.name) || (bytes[0] === 0x50 && bytes[1] === 0x4b);
      const r = zip ? await Aozora.unzipText(bytes, inflateRaw) : Aozora.decode(bytes);
      openText(r.text, f.name + "（" + r.encoding + "）");
    } catch (e) { $("info").textContent = "読めませんでした: " + e.message; panel.hidden = false; }
  }
  // Android アプリが「アプリで開く」「共有」で受け取ったファイルを渡す入口。
  window.aozoraOpenBytes = (name, b64) => {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return openFile(new File([bytes], name));
  };
  $("file").onchange = () => { if ($("file").files[0]) openFile($("file").files[0]); };
  $("loadText").onclick = () => { if ($("text").value.trim()) openText($("text").value, "貼り付けた本文"); };
  $("sample").onclick = () => { $("text").value = ""; openText(SAMPLE, "サンプル（羅生門 冒頭）"); };
  addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("drop"); });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("drop"); });
  addEventListener("drop", (e) => {
    e.preventDefault(); document.body.classList.remove("drop");
    if (e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]);
  });

  for (const el of document.querySelectorAll("#panel input, #panel select")) {
    if (["file", "text", "page", "showMask", "q"].includes(el.id)) continue;
    el.addEventListener("change", () => { saveSettings(); rebuild(); });
  }
  let resizeTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (devicePixelRatio) rebuild(); }, 150);
  });

  loadSettings();
  applyTheme(false);
  const work = store.get("work");
  if (work && typeof work.text === "string") { text = work.text; name = work.name || "前回の本文"; pageIndex = work.page || 0; }
  $("info").textContent = name;
  rebuild();

})();
