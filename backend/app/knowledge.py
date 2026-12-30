"""Knowledge base and hybrid retrieval.

Each chunk lives in one collection (playbook, regulation, scheme, template) and carries
sector / state / stage tags. Search = BM25 keywords (exact scheme names and form numbers)
+ optional multilingual embeddings (Hindi question -> English document), then a metadata
boost so a Tamil Nadu founder isn't shown Uttar Pradesh schemes.
"""
import json
import logging
import math
import re
from dataclasses import dataclass, field

from . import config

log = logging.getLogger("saathi.kb")

STOP = set(
    "the a an and or of to in for is are i my me how what do does can should with on at be it this that "
    "from by your you we our will which when where much need get any about am was "
    "के का की है में से को और क्या कैसे मैं मेरा मेरी मेरे लिए पर भी यह हैं कर करें करूँ कितना चाहिए हो".split()
)
WORD = re.compile(r"[\w\u0900-\u0dff\u200c\u200d]+", re.UNICODE)  # Indic vowel signs are not \w


def _terms() -> dict[str, tuple[str, ...]]:
    """Business words in Indian languages -> English search words, shared with the frontend."""
    try:
        src = (config.FRONTEND_DIR / "js" / "terms.js").read_text(encoding="utf-8")
        return {k: tuple(v) for k, v in json.loads(src[src.index("{"):src.rindex("}") + 1]).items()}
    except (OSError, ValueError):
        log.warning("terms.js not found: questions in Indian languages match Hindi keywords only")
        return {}


TERMS = _terms()


def expand(q: str) -> str:
    """The question plus the English words for any business terms in it: 'నాకు లోన్ కావాలి' -> '... loan'."""
    words = [w + "$" for w in WORD.findall(q.lower())]  # "$" lets a stem ask for the whole word
    return " ".join([q, *(en for en, stems in TERMS.items() if any(w.startswith(stems) for w in words))])


def stem(w: str) -> str:
    return re.sub(r"(ations?|ing|ed|es|s)$", "", w) if len(w) > 4 else w


def tokens(text: str) -> list[str]:
    return [stem(w) for w in WORD.findall(text.lower()) if len(w) > 1 and w not in STOP]


@dataclass
class Chunk:
    id: str
    collection: str
    title: str
    source: str
    text_en: str
    text_hi: str = ""
    url: str = ""
    sector: str | None = None
    state: str | None = None
    stage: str | None = None
    keywords: str = ""

    def text(self, lang: str) -> str:
        return self.text_hi if lang == "hi" and self.text_hi else self.text_en


@dataclass
class Hit:
    chunk: Chunk
    score: float  # final ranking score
    relevance: float  # 0..1, how well the text itself matches (used for the confidence gate)
    parts: dict = field(default_factory=dict)


class KnowledgeBase:
    def __init__(self):
        self.chunks: list[Chunk] = []
        self._embedder = None
        self._vecs = None
        self.reload()

    # ---------- loading ----------
    def reload(self) -> None:
        raw = json.loads((config.DATA_DIR / "kb.json").read_text(encoding="utf-8"))
        extra = config.DATA_DIR / "kb_extra.jsonl"
        if extra.exists():
            raw += [json.loads(line) for line in extra.read_text(encoding="utf-8").splitlines() if line.strip()]
        self.chunks = [Chunk(**c) for c in raw]
        self._index_bm25()
        self._index_vectors()
        log.info("Knowledge base: %d chunks, embeddings=%s", len(self.chunks), self.embeddings_on)

    def _index_bm25(self) -> None:
        self._tf, self._len = [], []
        df: dict[str, int] = {}
        for c in self.chunks:
            toks = tokens(" ".join([c.title, c.keywords, c.keywords, c.text_en, c.text_hi]))
            tf: dict[str, int] = {}
            for t in toks:
                tf[t] = tf.get(t, 0) + 1
            for t in tf:
                df[t] = df.get(t, 0) + 1
            self._tf.append(tf)
            self._len.append(len(toks))
        self._df = df
        self._avg = sum(self._len) / max(1, len(self._len))

    def _index_vectors(self) -> None:
        self._vecs = None
        if config.USE_EMBEDDINGS == "off":
            return
        try:
            from sentence_transformers import SentenceTransformer  # optional dependency
        except ImportError:
            if config.USE_EMBEDDINGS == "on":
                raise
            return
        if self._embedder is None:
            self._embedder = SentenceTransformer(config.EMBED_MODEL)
        texts = [f"{c.title}. {c.text_en}" for c in self.chunks]
        self._vecs = self._embedder.encode(texts, normalize_embeddings=True)

    @property
    def embeddings_on(self) -> bool:
        return self._vecs is not None

    def embed(self, texts: list[str]):
        """Normalised embeddings, or None when no embedding model is installed."""
        if self._embedder is None:
            return None
        return self._embedder.encode(texts, normalize_embeddings=True)

    def get(self, chunk_id: str) -> Chunk | None:
        return next((c for c in self.chunks if c.id == chunk_id), None)

    # ---------- search ----------
    def _bm25(self, query: str) -> list[float]:
        n = len(self.chunks)
        q = set(tokens(query))
        out = []
        for tf, ln in zip(self._tf, self._len):
            s = 0.0
            for t in q:
                f = tf.get(t)
                if not f:
                    continue
                idf = math.log(1 + (n - self._df[t] + 0.5) / (self._df[t] + 0.5))
                s += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * ln / self._avg))
            out.append(s)
        return out

    def search(
        self,
        query: str,
        *,
        profile=None,
        boost_collections: tuple[str, ...] = (),
        k: int = 4,
    ) -> list[Hit]:
        bm = self._bm25(query)
        dense = [0.0] * len(self.chunks)
        if self._vecs is not None:
            qv = self.embed([query])[0]
            dense = [float(x) for x in self._vecs @ qv]
        hits = []
        for c, b, d in zip(self.chunks, bm, dense):
            rel = max(min(1.0, b / 5), max(0.0, (d - 0.3) / 0.4) if self._vecs is not None else 0.0)
            if rel <= 0:
                continue
            score = rel
            if c.collection in boost_collections:
                score *= 1.5
            elif c.collection == "scheme":
                score *= 0.6
            if profile is not None:
                if c.sector and c.sector != profile.sector:
                    score *= 0.5
                if c.state and c.state != profile.state:
                    score *= 0.3
                if c.stage and c.stage == profile.stage:
                    score *= 1.2
            hits.append(Hit(c, score, rel, {"bm25": round(b, 3), "dense": round(d, 3)}))
        hits.sort(key=lambda h: h.score, reverse=True)
        return hits[:k]


kb = KnowledgeBase()
