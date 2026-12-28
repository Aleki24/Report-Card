"""Historical RC3-only staging tool. Do not run to overwrite a newer release."""
import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

VERSION = "1.0.0-rc.3"
PIN = "cc9f1a2127b2cb70d7eae76ea67187fcf425d196ec43e6acc6f8a0073596fc7f"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


# Exact RC3 citation links. Never permit external embedded resources.
CITATIONS = {
    "https://commons.wikimedia.org/wiki/File:3-Tasten-Maus_Microsoft.jpg",
    "https://commons.wikimedia.org/wiki/File:5_Port_Gigabit_Netzwerk-Switch_TL-SG1005D_01.jpg",
    "https://commons.wikimedia.org/wiki/File:955ACORN.jpg",
    "https://commons.wikimedia.org/wiki/File:Babbages_difference_engine_1832.jpg",
    "https://commons.wikimedia.org/wiki/File:D23_integrated_circuit.jpg",
    "https://commons.wikimedia.org/wiki/File:Intel_i9-14900KF_CPU.jpg",
    "https://commons.wikimedia.org/wiki/File:Jacquard_loom.jpg",
    "https://commons.wikimedia.org/wiki/File:Napier_rods.jpg",
    "https://commons.wikimedia.org/wiki/File:Pascaline-CnAM_823-1-IMG_1506-white.jpg",
    "https://commons.wikimedia.org/wiki/File:Science_museum_030.jpg",
    "https://creativecommons.org/licenses/by-sa/2.5/",
    "https://creativecommons.org/licenses/by-sa/3.0/",
    "https://creativecommons.org/licenses/by-sa/3.0/fr/",
    "https://creativecommons.org/licenses/by-sa/4.0/",
    "https://creativecommons.org/licenses/by/4.0/",
    "https://creativecommons.org/publicdomain/zero/1.0/",
    "https://kicd.ac.ke/cbc-materials/curriculum-designs/senior-school-designs/",
    "https://www.computerhistory.org/babbage/engines/",
    "https://www.computerhistory.org/revolution/calculators/1/45",
    "https://www.computerhistory.org/revolution/digital-logic/12/intro",
    "https://www.computerhistory.org/revolution/supercomputers/10/23",
}


class Reader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.links = set()

    def handle_starttag(self, tag, attrs):
        require(tag not in {"script", "iframe", "object", "embed", "base", "form", "link"}, tag)
        for key, value in attrs:
            require(not key.startswith("on") and key not in {"srcdoc", "http-equiv"}, key)
            if tag == "a" and key == "href" and value in CITATIONS:
                continue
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
    expected = {"g10-core-mathematics": (14, 155), "g10-computer-studies": (17, 178)}
    allowed = {"manifest.json"} | {f"{slug}.{ext}" for slug in expected for ext in ("pdf", "html")}
    with ZipFile(BytesIO(raw)) as archive:
        require(len(archive.namelist()) == 5 and set(archive.namelist()) == allowed, "Unexpected entries")
        files = {name: archive.read(name) for name in allowed}
    manifest = json.loads(files["manifest.json"])
    require(manifest["download_access"] == "premium" and manifest["version"] == VERSION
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
    # Stage in a clean, isolated checkout only. Retain RC1 in Git history.
    import subprocess
    require(not subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"]), "Dirty checkout")
    root = Path("public/learning-resources")
    old = root / "1.0.0-rc.1"
    require(set(root.iterdir()) == {old} and not old.is_symlink(), "Unexpected release root")
    require({f.name for f in old.iterdir()} == {"online.json", *(slug+".html" for slug in expected)}, "Unexpected old files")
    pdfs = {b["id"]: b.pop("pdf") for b in manifest["books"]}
    online = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()
    require(len(online) < 16000 and b".pdf" not in online, "Unexpected reading catalog")
    digest = hashlib.sha256(online).hexdigest()
    edits = {}
    for name in [".gitignore", "next.config.ts", "src/lib/learner-release.mjs",
                 "src/pages/learning-resources.tsx", "scripts/verify-learning-build.mjs",
                 "mobile/lib/learningCatalog.ts", "mobile/tests/learning-resources.test.mjs",
                 "tests/learner-release.test.mjs"]:
        path = Path(name)
        text = path.read_text()
        require("1.0.0-rc.1" in text, name)
        edits[path] = text.replace("1.0.0-rc.1", VERSION).replace(
            "9a40cd554be5000a70fe5e0c6f0d5f96b9a352ab8d4e0ca2123e3e2df70c3616", digest
        ).replace("[[14, 123], [17, 155]]", "[[14, 155], [17, 178]]")
    gate = Path("src/lib/learning-pdf.ts")
    text = gate.read_text()
    for slug, meta in pdfs.items():
        marker = "['%s', { bytes: 0, sha256: '' }]" % slug
        require(marker in text, slug)
        text = text.replace(marker, "['%s', { bytes: %d, sha256: '%s' }]" % (slug, meta["bytes"], meta["sha256"]))
    edits[gate] = text
    # Move the previous readers outside the checkout, never overwrite a backup.
    backup = Path(sys.argv[2]).resolve()
    require(not backup.exists() and not backup.is_relative_to(Path.cwd()), "Choose an unused external backup directory")
    old.rename(backup)
    folder = root / VERSION
    folder.mkdir()
    for slug in expected:
        name = slug + ".html"
        (folder / name).write_bytes(files[name])
    (folder / "online.json").write_bytes(online)
    for path, text in edits.items():
        path.write_text(text)
    print("Staged online release and bound private PDF digests", digest)


if __name__ == "__main__":
    stage(Path(sys.argv[1]))
