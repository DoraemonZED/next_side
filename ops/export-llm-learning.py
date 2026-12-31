#!/usr/bin/env python3
"""Export only public reading pages and offline assets from the reviewed MiniMind book."""
import argparse
import hashlib
import json
import re
import shutil
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "public" / "llm-learning"
BASE = "https://offline.invalid/llm-learning/"
MARKER = "publication.json"


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def resolve_inside(root, relative):
    path = (root / relative).resolve(strict=True)
    if not path.is_file() or not path.is_relative_to(root.resolve()):
        raise ValueError(f"Unsafe or missing file: {relative}")
    return path


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Unexpected generated navigation: {old}")
    return text.replace(old, new, 1)


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.ids = set()
        self.images = []
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in {"base", "iframe", "object", "embed", "form"}:
            raise ValueError(f"Unexpected active element: {tag}")
        if any(key.lower().startswith("on") for key in attrs):
            raise ValueError("Unexpected inline event handler")
        if tag == "script":
            src = attrs.get("src")
            if src not in {"assets/js/reader.js", "../assets/js/reader.js"}:
                raise ValueError(f"Unexpected script: {src}")
            self.scripts.append(src)
        if tag == "img":
            self.images.append(attrs.get("src", ""))
        if "id" in attrs:
            if attrs["id"] in self.ids:
                raise ValueError(f"Duplicate ID: {attrs['id']}")
            self.ids.add(attrs["id"])
        for key in ("href", "src"):
            if key in attrs:
                self.links.append((tag, attrs[key]))

    handle_startendtag = handle_starttag


def article(text):
    return re.search(r'<article class="lesson"[^>]*>[\s\S]*?</article>', text).group()


def export(source, output):
    # Confirm the reviewed continuous HTML corresponds to current Markdown.
    source = source.resolve(strict=True)
    manifest = json.loads(resolve_inside(source, "html/manifest.json").read_text())
    report = json.loads(resolve_inside(source, "html/build-report.json").read_text())
    entries = manifest["lessons"]
    plan_file = resolve_inside(source, "scripts/curriculum.json")
    plan = json.loads(plan_file.read_text())
    count = plan["total_lessons"]
    stages = plan["stages"]
    if not isinstance(count, int) or count <= 0 or not stages:
        raise ValueError("Invalid reviewed curriculum.")
    cursor = 1
    for start, end, title, goal in stages:
        if start != cursor or not isinstance(end, int) or end < start or not title or not goal:
            raise ValueError("Non-contiguous curriculum stages.")
        cursor = end + 1
    if cursor != count + 1 or [e["number"] for e in entries] != list(range(1, count + 1)):
        raise ValueError(f"Expected exactly {count} sequential lessons.")
    if manifest.get("curriculum_sha256") != sha(plan_file) or manifest.get("stages") != stages or manifest.get("total_lessons") != count:
        raise ValueError("Stale or inconsistent curriculum manifest; rebuild local book first.")
    for entry in entries:
        stage = next((s for s in stages if s[0] <= entry["number"] <= s[1]), None)
        if stage is None or entry["stage"] != stage[2]:
            raise ValueError(f"Unexpected lesson stage: {entry['number']}")
    if report["lessons"] != len(entries) or report["math_errors"]:
        raise ValueError("Build report is incomplete or has math errors.")
    lesson_dir = output / "lessons"
    lesson_dir.mkdir(parents=True)

    # The local reading header is the single source. No site-specific back
    # link, blog link, branding, or extra navigation is injected.
    index = resolve_inside(source, "html/index.html").read_text()
    index = index.replace('href="../assets/', 'href="assets/').replace('src="../assets/', 'src="assets/')
    (output / "index.html").write_text(index)

    for entry in entries:
        md = resolve_inside(source, entry["source"])
        if sha(md) != entry["source_sha256"]:
            raise ValueError(f"Stale HTML: lesson {entry['number']}; rebuild local book first.")
        html = resolve_inside(source, entry["html"])
        if html.parent != (source / "html" / "lessons").resolve() or not html.name.startswith(f"{entry['number']:02d}-"):
            raise ValueError(f"Unexpected lesson path: {entry['html']}")
        original = html.read_text()
        text = original.replace('href="../../assets/', 'href="../assets/').replace('src="../../assets/', 'src="../assets/')
        expected = article(original).replace('href="../../assets/', 'href="../assets/').replace('src="../../assets/', 'src="../assets/')
        if article(text) != expected:
            raise ValueError(f"Lesson body changed unexpectedly: {html.name}")
        (lesson_dir / html.name).write_text(text)

    # Keep old shared lesson URLs after the Agent reorganization. Targets
    # must be canonical public lessons; no external redirects.
    aliases = manifest.get("aliases", {})
    canonical = {Path(e["html"]).name for e in entries}
    if not isinstance(aliases, dict):
        raise ValueError("Invalid lesson alias map")
    for old, new in aliases.items():
        if (Path(old).name != old or not re.fullmatch(r"\d{2,3}-.+\.html", old)
                or old in canonical or new not in canonical):
            raise ValueError(f"Unsafe or invalid lesson alias: {old}")
        href = quote(new, safe="")
        (lesson_dir / old).write_text(
            '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
            '<meta http-equiv="refresh" content="0;url='+href+'">'
            '<title>课时已重编 · 大模型学习</title></head><body>'
            '<p>此课已重新编排。<a href="'+href+'">打开新版课时</a>'
            ' · <a href="../index.html">全书目录</a></p></body></html>'
        )

    # Whitelist reading assets. Never copy Markdown, A4 samples, local process
    # notes, Java build libraries, or other arbitrary local files.
    public_assets = {"assets/css/tokens.css", "assets/css/reading.css", "assets/js/reader.js",
                     "assets/vendor/katex/katex.min.css", "assets/vendor/katex/LICENSE"}
    pages = {}
    for file in [output / "index.html", *sorted(lesson_dir.glob("*.html"))]:
        parsed = Page()
        parsed.feed(file.read_text())
        expected_scripts = 0 if file.name in aliases else 1
        if len(parsed.scripts) != expected_scripts:
            raise ValueError(f"Missing or unexpected reading script: {file.name}")
        relative = file.relative_to(output).as_posix()
        pages[relative] = parsed
        for image in parsed.images:
            url = urlsplit(urljoin(BASE + relative, image))
            asset = unquote(url.path).removeprefix("/llm-learning/")
            if url.netloc != "offline.invalid" or not asset.startswith("assets/images/") or Path(asset).suffix.lower() not in {".svg", ".jpg", ".jpeg", ".png", ".webp"}:
                raise ValueError(f"Unexpected image: {image}")
            public_assets.add(asset)

    css = resolve_inside(source, "assets/vendor/katex/katex.min.css").read_text()
    for url in re.findall(r'url\(([^)]+)\)', css):
        font = url.strip("'\"")
        if not font.startswith("fonts/"):
            raise ValueError(f"Unexpected KaTeX font URL: {font}")
        public_assets.add("assets/vendor/katex/" + font)

    for asset in sorted(public_assets):
        path = resolve_inside(source, asset)
        if path.suffix == ".svg":
            for element in ET.parse(path).iter():
                tag = element.tag.rsplit("}", 1)[-1]
                if tag.lower() in {"script", "foreignobject"} or any(k.lower().startswith("on") for k in element.attrib):
                    raise ValueError(f"Unexpected active SVG content: {asset}")
                for key, value in element.attrib.items():
                    if key.rsplit("}", 1)[-1] == "href" and not value.startswith("#"):
                        raise ValueError(f"Unexpected external SVG reference: {asset}")
        # Next.js trailingSlash redirects extensionless static paths; keep the
        # license bytes public under a .txt filename rather than a redirect loop.
        public_name = asset + ".txt" if asset == "assets/vendor/katex/LICENSE" else asset
        target = output / public_name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)

    # Resolve every local href, src and anchor using the final website URL.
    for relative, parsed in pages.items():
        for tag, href in parsed.links:
            url = urlsplit(urljoin(BASE + relative, href))
            if url.netloc != "offline.invalid":
                if tag != "a" or url.scheme not in {"http", "https", "mailto"}:
                    raise ValueError(f"Unexpected external resource: {relative}: {href}")
                continue
            if url.path in {"/", "/blog/", "/favicon.svg"}:
                continue
            if not url.path.startswith("/llm-learning/"):
                raise ValueError(f"Link escapes public reading pages: {relative}: {href}")
            target = unquote(url.path[len("/llm-learning/"):]) or "index.html"
            if not (output / target).is_file():
                raise ValueError(f"Broken link: {relative}: {href}")
            if url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
                raise ValueError(f"Broken anchor: {relative}: {href}")

    snapshot = {
        "edition": "MiniMind",
        "lessons": len(entries),
        "aliases": aliases,
        "figures": report["figures"],
        "math": report["math"],
        "code_blocks": report["code_blocks"],
        "files": {f.relative_to(output).as_posix(): sha(f)
                  for f in sorted(output.rglob("*")) if f.is_file()},
    }
    (output / MARKER).write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n")
    print(f"Exported {len(entries)} lessons, {len(public_assets)} reading assets.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, nargs="?", default=Path.home() / "Desktop" / "minimind学习")
    args = parser.parse_args()
    DEST.parent.mkdir(exist_ok=True)
    if DEST.exists() and (DEST.is_symlink() or not (DEST / MARKER).is_file()):
        raise ValueError("Existing target is not a managed reading snapshot; refusing to overwrite.")
    with tempfile.TemporaryDirectory(prefix=".llm-learning-export-", dir=DEST.parent) as temp:
        staging = Path(temp) / "new"
        staging.mkdir()
        export(args.source, staging)
        backup = Path(temp) / "previous"
        if DEST.exists():
            DEST.rename(backup)
        try:
            staging.rename(DEST)
        except Exception:
            if backup.exists():
                backup.rename(DEST)
            raise


if __name__ == "__main__":
    main()
