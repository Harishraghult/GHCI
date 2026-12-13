"""Add documents to the knowledge base: ingest -> clean -> chunk by section -> tag -> store.

    python -m app.ingest docs/pmegp-guidelines.pdf --collection scheme --title "PMEGP guidelines" \
        --source "KVIC, kviconline.gov.in" --url https://www.kviconline.gov.in
    python -m app.ingest docs/tn-msme.txt --collection scheme --state "Tamil Nadu"

Writes to data/kb_extra.jsonl. Restart the server, or POST /api/admin/reload-kb.
PDF needs `pip install pypdf`; .txt and .md work out of the box.
"""
import argparse
import json
import re
from pathlib import Path

from . import config

MAX_CHARS = 900


def read_text(path: Path) -> str:
    if path.suffix.lower() == ".pdf":
        from pypdf import PdfReader  # optional dependency

        return "\n\n".join(page.extract_text() or "" for page in PdfReader(str(path)).pages)
    return path.read_text(encoding="utf-8", errors="ignore")


def clean(text: str) -> str:
    text = text.replace("\r", "")
    text = re.sub(r"-\n(\w)", r"\1", text)  # re-join hyphenated line breaks
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def chunk(text: str) -> list[str]:
    """Split on blank lines (sections/paragraphs), then pack paragraphs up to MAX_CHARS."""
    out, cur = [], ""
    for para in (p.strip() for p in text.split("\n\n")):
        if not para:
            continue
        while len(para) > MAX_CHARS:  # very long paragraph: cut at a sentence end
            cut = para.rfind(". ", 0, MAX_CHARS) + 1 or MAX_CHARS
            out.append(para[:cut].strip())
            para = para[cut:].strip()
        if len(cur) + len(para) + 1 > MAX_CHARS and cur:
            out.append(cur)
            cur = para
        else:
            cur = f"{cur}\n{para}".strip()
    if cur:
        out.append(cur)
    return [c for c in out if len(c) > 60]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+", type=Path)
    ap.add_argument("--collection", required=True, choices=["playbook", "regulation", "scheme", "template"])
    ap.add_argument("--title", help="Defaults to the file name")
    ap.add_argument("--source", default="", help="Shown to founders as the citation")
    ap.add_argument("--url", default="")
    ap.add_argument("--sector", help="food, crafts, retail, services, agri, beauty, tech")
    ap.add_argument("--state", help='e.g. "Tamil Nadu"; leave out for national content')
    ap.add_argument("--stage", choices=["idea", "early", "revenue", "growth"])
    ap.add_argument("--keywords", default="", help="Extra search words, including Hindi/Tamil terms")
    args = ap.parse_args()

    dest = config.DATA_DIR / "kb_extra.jsonl"
    n = 0
    with dest.open("a", encoding="utf-8") as f:
        for path in args.files:
            title = args.title or path.stem.replace("-", " ").replace("_", " ").title()
            slug = re.sub(r"[^a-z0-9]+", "-", path.stem.lower()).strip("-")
            for i, text in enumerate(chunk(clean(read_text(path))), 1):
                rec = {"id": f"x-{slug}-{i}", "collection": args.collection, "title": f"{title} ({i})",
                       "source": args.source or title, "url": args.url, "text_en": text, "text_hi": "",
                       "sector": args.sector, "state": args.state, "stage": args.stage, "keywords": args.keywords}
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
                n += 1
    print(f"Added {n} chunks to {dest}")


if __name__ == "__main__":
    main()
