// src の HTML・CSS・JS を 1 つの HTML にまとめる。
import fs from "node:fs";
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
let html = read("src/index.html");
html = html.replace("/*CSS*/", () => read("src/style.css").trim());
html = html.replace("/*JS*/", () => ["aozora.js", "search.js", "orb.js", "layout.js", "app.js"].map((f) => read("src/" + f).trim()).join("\n"));
fs.writeFileSync(new URL("aozora-orb-viewer.html", import.meta.url), html);
console.log("aozora-orb-viewer.html", html.length, "bytes");
