#!/usr/bin/env python3
# 青空文庫の「公開中 作品一覧（拡充版）」CSV と、本文ミラーにあるファイルの一覧から、検索用の作品一覧 index.tsv.gz を作る。
# 使い方:
#   curl -O https://www.aozora.gr.jp/index_pages/list_person_all_extended_utf8.zip && unzip -o list_person_all_extended_utf8.zip
#   git clone --depth 1 --filter=blob:none --no-checkout https://github.com/aozorahack/aozorabunko_text.git
#   git -C aozorabunko_text ls-tree -r --name-only HEAD > mirror-files.txt
#   python3 tools/make-index.py list_person_all_extended_utf8.csv mirror-files.txt index.tsv.gz
import csv, gzip, re, sys

csv_path, files_path, out_path = sys.argv[1:4]
mirror = set(line.strip() for line in open(files_path, encoding="utf-8"))
works = {}
for row in csv.DictReader(open(csv_path, encoding="utf-8-sig")):
    works.setdefault(row["作品ID"], []).append(row)

def names(people, key):
    return " ".join(" ".join(filter(None, (p["姓" + key], p["名" + key]))) for p in people)

lines = []
for rows in works.values():
    r = rows[0]
    m = re.fullmatch(r"https://www\.aozora\.gr\.jp/cards/(\d+)/files/(.+)\.zip", r["テキストファイルURL"])
    # 本文の zip が青空文庫にある、著作権が切れた作品で、本文ミラーにあるものだけ。
    if not m or r["作品著作権フラグ"] != "なし":
        continue
    if f"cards/{m.group(1)}/files/{m.group(2)}/{m.group(2)}.txt" not in mirror:
        continue
    authors = [p for p in rows if p["役割フラグ"] == "著者"]
    translators = [p for p in rows if p["役割フラグ"] == "翻訳者"]
    author = names(authors, "") + ("　訳 " + names(translators, "") if translators else "")
    kana = " ".join(filter(None, (names(authors, "読み"), names(translators, "読み"))))
    title = r["作品名"] + (" " + r["副題"] if r["副題"] else "")
    reading = " ".join(filter(None, (r["作品名読み"], r["副題読み"] if r["副題"] else "")))
    path = m.group(1).lstrip("0") + "/" + m.group(2)
    cols = [title, "" if reading == title else reading, author, "" if kana == author else kana, path, r["文字遣い種別"]]
    lines.append("\t".join(c.replace("\t", " ") for c in cols))

data = ("\n".join(lines) + "\n").encode("utf-8")
with open(out_path, "wb") as f:
    f.write(gzip.compress(data, 9, mtime=0))
print(len(lines), "works,", len(data), "bytes ->", out_path)
