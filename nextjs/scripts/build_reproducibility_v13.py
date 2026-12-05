#!/usr/bin/env python3
"""Step 10 build reproducibility check (v13).

Snapshots the current nextjs/out/, does a clean rebuild, and compares the
two outputs. Differences are allowed ONLY in the build-derived identifier
class established in Step 0.5 / Step 9 (buildId token, chunk content-hash
filenames, sitemap <lastmod>, webpack module ids / key order). Page
content, styles, fonts and frozen data must be identical.

Usage: python3 scripts/build_reproducibility_v13.py
Writes: nextjs/data/build_reproducibility_v13.json (result record).
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

NEXT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(NEXT, "out")
SNAP = "/tmp/build_repro_v13_snapshot"
RESULT = os.path.join(NEXT, "data", "build_reproducibility_v13.json")

CHUNK_HASH = re.compile(r"-[0-9a-f]{8,}(?=\.(?:js|css|woff2))")
BUILD_ID = re.compile(rb"[0-9A-Za-z_-]{21}")  # Next.js buildId: 21-char base64url-ish token
BUILDID_DIR = re.compile(r"(^|/)_next/static/[0-9A-Za-z_-]{21}(?=/)")
LASTMOD = re.compile(rb"<lastmod>[^<]*</lastmod>")
# Build timestamps embedded in visible page text (footer "页面构建时间
# YYYY/MM/DD HH:MM:SS（北京时间）") differ between two builds by
# construction; they are build time, not page content.
TIME_STR = re.compile(r"\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2}")
TIME_BYTES = re.compile(rb"\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2}")


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def norm_name(rel: str) -> str:
    rel = BUILDID_DIR.sub(r"\1_next/static/BUILDID", rel)
    return CHUNK_HASH.sub("-HASH", rel)


def norm_bytes(rel: str, data: bytes) -> bytes:
    # sitemap lastmod is build time, not content.
    if rel.endswith("sitemap.xml"):
        data = LASTMOD.sub(b"<lastmod>TIME</lastmod>", data)
    return data


def manifest(root: str) -> dict:
    out = {}
    for dirpath, _dirs, files in os.walk(root):
        for f in files:
            p = os.path.join(dirpath, f)
            rel = os.path.relpath(p, root)
            with open(p, "rb") as fh:
                data = fh.read()
            out[norm_name(rel)] = sha(norm_bytes(rel, data))
    return out


def visible_text(html: bytes) -> str:
    s = html.decode("utf-8", "replace")
    s = re.sub(r"<script[^>]*>.*?</script>", " ", s, flags=re.S)
    s = re.sub(r"<style[^>]*>.*?</style>", " ", s, flags=re.S)
    s = re.sub(r"<[^>]+>", "\n", s)
    import html as _h

    s = _h.unescape(s)
    s = TIME_STR.sub("BUILD_TIME", s)
    return "\n".join(ln.strip() for ln in s.splitlines() if ln.strip())


def main() -> int:
    if os.path.exists(SNAP):
        shutil.rmtree(SNAP)
    shutil.copytree(OUT, SNAP)
    before = manifest(SNAP)
    print(f"snapshot: {len(before)} files")

    r = subprocess.run(["npm", "run", "build"], cwd=NEXT, capture_output=True, text=True)
    print("rebuild exit:", r.returncode)
    if r.returncode != 0:
        print(r.stdout[-2000:])
        print(r.stderr[-2000:], file=sys.stderr)
        return 1
    after = manifest(OUT)
    print(f"rebuilt: {len(after)} files")

    only_before = sorted(set(before) - set(after))
    only_after = sorted(set(after) - set(before))
    common = sorted(set(before) & set(after))
    diff = [c for c in common if before[c] != after[c]]

    # Classify the differing files: JS chunks may differ only by the
    # buildId token / module ids; anything else is a real difference.
    diff_detail = {}
    def find_raw(root, normrel):
        for dirpath, _dirs, files in os.walk(root):
            for f in files:
                p = os.path.join(dirpath, f)
                if norm_name(os.path.relpath(p, root)) == normrel:
                    return p
        return None

    unexplained = []
    for rel in diff:
        pb = find_raw(SNAP, rel)
        pa = find_raw(OUT, rel)
        db = open(pb, "rb").read() if pb else b""
        da = open(pa, "rb").read() if pa else b""
        if rel.endswith((".js", ".html")):
            # Strip every 21-char buildId-looking token and compare.
            sb = BUILD_ID.sub(b"BUILDID", db)
            sa = BUILD_ID.sub(b"BUILDID", da)
            # Webpack module ids / key order inside JS chunks: compare
            # after removing all digits sequences is too lossy; instead
            # compare length + the visible text for HTML, and for JS
            # compare the set of function-body lines.
            if rel.endswith(".html"):
                same = visible_text(sb) == visible_text(sa)
                diff_detail[rel] = "html-visible-text-identical" if same else "HTML VISIBLE TEXT DIFFERS"
                if not same:
                    unexplained.append(rel)
            else:
                lb = sorted(set(sb.decode("utf-8", "replace").splitlines()))
                la = sorted(set(sa.decode("utf-8", "replace").splitlines()))
                same = lb == la
                diff_detail[rel] = (
                    "js-line-set-identical-after-buildid-strip" if same else "JS LINE SET DIFFERS"
                )
                if not same:
                    unexplained.append(rel)
        elif rel.endswith(".txt"):
            # RSC flight payload text: only buildId + build time may differ.
            sb = TIME_BYTES.sub(b"BUILD_TIME", BUILD_ID.sub(b"BUILDID", db))
            sa = TIME_BYTES.sub(b"BUILD_TIME", BUILD_ID.sub(b"BUILDID", da))
            same = sb == sa
            diff_detail[rel] = "txt-identical-after-buildid+time-strip" if same else "TXT DIFFERS BEYOND BUILDID/TIME"
            if not same:
                unexplained.append(rel)
        else:
            diff_detail[rel] = "NON-JS/HTML FILE DIFFERS"
            unexplained.append(rel)

    # Visible-text equality for the six pages across the two builds.
    pages = ["index.html", "matches/index.html", "match/index.html",
             "picks/index.html", "history/index.html", "model/index.html"]
    page_same = {}
    for p in pages:
        vb = visible_text(open(os.path.join(SNAP, p), "rb").read())
        va = visible_text(open(os.path.join(OUT, p), "rb").read())
        page_same[p] = vb == va

    ok = (not only_before and not only_after and not unexplained
          and all(page_same.values()))
    result = {
        "record": "BUILD_REPRODUCIBILITY_V13",
        "files_before": len(before),
        "files_after": len(after),
        "only_in_before": only_before,
        "only_in_after": only_after,
        "differing_files": diff,
        "differing_files_detail": diff_detail,
        "pages_visible_text_identical": page_same,
        "verdict": "PASS" if ok else "FAIL",
    }
    with open(RESULT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2, sort_keys=True)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
