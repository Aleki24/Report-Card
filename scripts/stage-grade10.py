"""Stage only the pinned learner ZIP in a clean local build tree."""
import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

VERSION = "1.0.0-rc.1"
PIN = "84c4eb9693db72d4985cff7c8eec717204a7eb7facb0cb19818f08863a27ebc8"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


class Reader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = set()

    def handle_starttag(self, tag, attrs):
        require(tag not in {"script", "iframe", "object", "embed", "base", "form", "link"}, tag)
        for key, value in attrs:
            require(not key.startswith("on") and key not in {"srcdoc", "http-equiv"}, key)
            if key in {"href", "xlink:href", "src"}:
                require(value.startswith(("#", "data:image/")), "non-local URL")
            if key == "id":
                require(value not in self.ids, "duplicate ID")
                self.ids.add(value)
            if tag == "a" and key == "href":
                self.links.add(value[1:])


def stage(source):
    raw = source.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == PIN, "Unexpected learner ZIP hash")
    expected = {"g10-core-mathematics": (14, 123), "g10-computer-studies": (17, 155)}
    allowed = {"manifest.json"} | {f"{slug}.{ext}" for slug in expected for ext in ("pdf", "html")}
    with ZipFile(BytesIO(raw)) as archive:
        require(len(archive.namelist()) == 5 and set(archive.namelist()) == allowed, "Unexpected entries")
        files = {name: archive.read(name) for name in allowed}
    manifest = json.loads(files["manifest.json"])
    require(manifest["schema"] == "skulbase.static-books.v1" and manifest["version"] == VERSION
            and manifest["grade"] == 10 and manifest["access"] == "free", "Unexpected catalog")
    require([b["id"] for b in manifest["books"]] == list(expected), "Unexpected subjects")
    for book in manifest["books"]:
        slug = book["id"]
        count, pages = expected[slug]
        require(len(book["chapters"]) == count and book["pages"] == pages, slug)
        for ext in ("pdf", "html"):
            record = book[ext]
            name = f"{slug}.{ext}"
            data = files[name]
            digest = hashlib.sha256(data).hexdigest()
            require(record == dict(path=name, bytes=len(data), sha256=digest), name)
            print(name, len(data), digest)
        reader = Reader()
        html = files[slug + ".html"].decode()
        require(not re.search(r"@import|url\((?!data:font/otf;base64,)", html, re.I), "remote styles")
        reader.feed(html)
        reader.close()
        require(reader.links <= reader.ids, "Broken internal links")
        chapters = []
        for number, chapter in enumerate(book["chapters"], 1):
            anchor = chapter["anchor"]
            require(anchor in reader.links and number == chapter["number"], anchor)
            chapters.append(dict(anchor=anchor, title=chapter["title"]))
        require(len({ch["anchor"] for ch in chapters}) == count, "Repeated chapter")
    root = Path("public/learning-resources")
    require(not root.exists(), "Use a clean build tree")
    folder = root / VERSION
    folder.mkdir(parents=True)
    for name, data in files.items():
        (folder / name).write_bytes(data)
    print("Verified and staged", folder)


if __name__ == "__main__":
    stage(Path(sys.argv[1]))
