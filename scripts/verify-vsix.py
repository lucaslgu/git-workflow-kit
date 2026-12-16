"""Check versions, privacy and required assets in a release package."""
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
expected = json.loads((root / "package.json").read_text())
archive = Path(sys.argv[1])
required = {
    "extension.vsixmanifest", "extension/LICENSE.txt", "extension/readme.md",
    "extension/changelog.md", "extension/package.json",
    "extension/package.nls.json", "extension/package.nls.pt-br.json",
    "extension/out/extension.js", "extension/media/icon.png",
    "extension/docs/revisao-de-pr.png", "extension/docs/prompt-de-ia.png",
}

with ZipFile(archive) as package:
    corrupt = package.testzip()
    if corrupt:
        raise SystemExit(f"Invalid VSIX entry: {corrupt}")
    names = set(package.namelist())
    missing = required - names
    if missing:
        raise SystemExit(f"Missing VSIX entries: {sorted(missing)}")
    forbidden = {
        name for name in names
        if name.startswith(("extension/.git/", "extension/.github/", "extension/.specs/",
                            "extension/.vscode/", "extension/src/", "extension/test/"))
        or name.split("/")[-1] == ".env"
    }
    if forbidden:
        raise SystemExit(f"Unexpected VSIX entries: {sorted(forbidden)}")
    manifest = json.loads(package.read("extension/package.json"))
    for key in ("name", "publisher", "version", "license"):
        if manifest[key] != expected[key]:
            raise SystemExit(f"VSIX manifest mismatch: {key}")
    notes = package.read("extension/changelog.md").decode()
    if not re.search(rf"^## {re.escape(expected['version'])}\b", notes, re.M):
        raise SystemExit("VSIX changelog omits the packaged version.")
    readme = package.read("extension/readme.md").decode()
    for name in ("revisao-de-pr.png", "prompt-de-ia.png"):
        if not re.search(rf"!\[[^\]]+\]\(https://[^\s)]+/{name}\)", readme):
            raise SystemExit(f"Missing Marketplace-ready screenshot URL: {name}")

print(f"Verified {archive.name} for {expected['publisher']}.{expected['name']}")
