# Saathi: an always-on AI co-founder

GenAI for equitable entrepreneurship (AnitaB.org India hackathon, Problem Statement 1: Founder's Edge).

Saathi gives first-time, women and small-town founders the four things the privileged already have:

| Missing advantage | Saathi's answer |
|---|---|
| A mentor | Co-founder agent (RAG + Claude), plus volunteer and paid human mentors |
| The network | Matchmaker: ranked co-founders, mentors and investors with a 0–100 compatibility score; contact details unlock step by step |
| Capital | Government scheme matcher and investor dashboard |
| Paperwork | Secretary/Treasurer agent: Udyam, FSSAI, GST, labels, invoices, ledger |

## Run it

You need Python 3.10+ and Claude credentials.

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env        # then put your key in .env
.venv\Scripts\uvicorn app.main:app --reload
```

Open http://localhost:8000. To check the backend is live, open http://localhost:8000/api/health.
API docs: http://localhost:8000/docs.

On Windows you can also double-click `start.bat` after the first install.

**Credentials:** run `ant auth login` once (browser sign-in to a Claude Console account; the SDK picks it up automatically), or set `ANTHROPIC_API_KEY` in `backend/.env`.

**No key or no internet?** Set `SAATHI_OFFLINE=1`. Chat still answers, straight from the knowledge-base source text, and the AI-only buttons are hidden. Opening `frontend/index.html` directly, with no server, runs the full offline demo.

## Public site, accounts and applications

Saathi works like an accelerator (think Y Combinator), minus its usual gaps:

| Usual accelerator gap | What Saathi does |
|---|---|
| About 1–2% get in; the rest get a form email | Every applicant gets a rubric score and written feedback |
| Fixed batch deadlines | Rolling applications, decision within 14 days |
| Takes equity | 0% equity |
| In person, in English | Online, in English, Hindi and Tamil; answers can be spoken |
| Pedigree and warm intros help | Blind first review: no college, gender or caste asked; names and contacts hidden |
| Open messaging between strangers | Ranked matches, intro-note requests, contact unlocked only with consent |

- **Pages:** `#` landing page · `#login` · `#signup` · `#apply` (works before signing up; the draft is kept) · dashboard pages need an account.
- **Demo account:** `demo@saathi.in` / `saathi-demo`, or the "Explore with the demo account" button.
- **Accounts:** stored in `backend/data/saathi.db` (SQLite, gitignored). Passwords are scrypt hashes; sessions are httpOnly cookies; 5 failed logins in 15 minutes locks that email for a while.
- **Application scoring:** the published rubric in `backend/app/application.py`. Claude writes the feedback and per-answer coaching when credentials are set; otherwise rule-based feedback is used.
- **Without the server** (opening `frontend/index.html` directly), accounts and applications are kept in that browser only.

## Layout

```
saathi/
├── frontend/index.html        Single-page app: public site, login, application, dashboard (English · Hindi · Tamil)
├── frontend/css/saathi.css    Styles (palette #164A41 · #4D774E · #9DC88D · #F1B24A · #FFFFFF)
└── backend/
    ├── app/
    │   ├── main.py            FastAPI routes; also serves the frontend
    │   ├── accounts.py        Sign-up, login, sessions, saved state, application endpoints
    │   ├── application.py     Application rubric, blind view, feedback and answer coaching
    │   ├── orchestrator.py    LangGraph: route → retrieve → specialist agent → guard (or human handoff)
    │   ├── generators.py      Business plan / pitch / grant, pressure-test review, roadmap, mentor brief
    │   ├── knowledge.py       Knowledge base + hybrid retrieval (BM25 + optional embeddings + metadata boost)
    │   ├── domain.py          Deterministic logic: unit economics, scheme eligibility, compatibility scores
    │   ├── llm.py             Claude wrapper: structured JSON output, effort, refusal fallback, errors
    │   ├── ingest.py          Add PDFs / text to the knowledge base
    │   ├── models.py          Request schemas
    │   └── config.py          Settings from env / .env
    └── data/
        ├── kb.json            Knowledge base (playbooks, regulations, schemes, templates; English + Hindi)
        └── people.json        Sample mentors, co-founders, investors (fictional)
```

## How "Ask Saathi" works

```
question ─► route ─► retrieve ─┬─► specialist agent ─► guard ─► answer + citations
                               └─► handoff to a human mentor (no reliable source)
```

1. **Route**: Claude (low effort) picks one of four agents (Co-founder, Secretary/Treasurer, Roadmap & schemes, Matchmaker), detects the reply language and rewrites the question as English search keywords, so a Hindi question finds English documents. If Claude is unreachable, a keyword router takes over.
2. **Retrieve**: hybrid search over that agent's collections. BM25 matches scheme names and form numbers exactly. Embeddings add cross-language meaning (optional). Chunks tagged for another sector or state are pushed down, so a Lucknow pickle maker gets FSSAI and Uttar Pradesh answers.
3. **Answer**: the specialist agent answers only from the retrieved sources, personalised with the founder's profile and pre-computed numbers. The output is schema-checked JSON: answer, "for you" line, next step and cited source ids.
4. **Guard**: any citation that wasn't retrieved is removed. An answer with no grounded citation becomes a handoff to a human mentor.

Numbers are never left to the model. Margin, break-even, scheme eligibility and match scores are computed in `domain.py` and passed to Claude as facts.

## API

| Method | Path | What it does | Uses Claude |
|---|---|---|---|
| GET | `/api/health` | Model, knowledge-base size, embeddings on/off | |
| POST | `/api/ask` | Orchestrated, cited answer | yes |
| POST | `/api/plan` | Business plan, pitch outline or grant application (`kind`) in the founder's language | yes |
| POST | `/api/pressure-test` | Fatal flaws, fixes and demand experiments, plus computed numbers | yes |
| POST | `/api/roadmap` | Personal milestone roadmap (English / Hindi / Tamil) | yes |
| POST | `/api/mentor-brief` | Pre-session brief for a human mentor | yes |
| POST | `/api/economics` | Margin, profit, break-even, reachable market | |
| POST | `/api/schemes` | Eligibility for 8 central and state schemes, with reasons | |
| POST | `/api/match` | Ranked co-founders, mentors or investors with score breakdowns | |
| POST | `/api/admin/reload-kb` | Reload the knowledge base after ingesting | |

## Adding knowledge

```powershell
cd backend
.venv\Scripts\pip install pypdf
.venv\Scripts\python -m app.ingest docs\pmegp-guidelines.pdf --collection scheme --title "PMEGP guidelines" --source "KVIC, kviconline.gov.in" --url https://www.kviconline.gov.in
.venv\Scripts\python -m app.ingest docs\tn-policy.txt --collection scheme --state "Tamil Nadu" --keywords "தமிழ்நாடு சலுகை"
```

The ingest pipeline: read (PDF/text) → clean → chunk by section → tag (collection, sector, state, stage) → `data/kb_extra.jsonl`. Then restart, or `POST /api/admin/reload-kb`.

For cross-language semantic search, also install `sentence-transformers`. It downloads a multilingual model on first start and switches on hybrid search and embedding-based goal alignment in matching.

## Settings (`backend/.env`)

| Variable | Default | |
|---|---|---|
| `SAATHI_MODEL` | `claude-opus-5-5` | Model for every agent |
| `SAATHI_OFFLINE` | `0` | `1` = never call Claude |
| `SAATHI_EMBEDDINGS` | `auto` | `auto` / `on` / `off` |
| `SAATHI_MIN_RELEVANCE` | `0.25` | Below this, hand off to a human instead of answering |

## What's simulated

- People, investors, competitor prices and ledger entries are fictional samples.
- Mentor payment and video calls are placeholders (production: Razorpay, an in-app video service).
- Founder data lives in the browser's storage. Production: Postgres + pgvector, a graph database for the network, and auth.
- Voice in and out over WhatsApp (Bhashini / Sarvam) is the next channel. The web app reads answers aloud.
- Scheme rules change. Every scheme card links to its official portal, and answers tell founders to confirm there before applying.

## Photo credits

Page photos in `frontend/img/` come from [Pexels](https://www.pexels.com/license/) (free to use, no attribution required):
[home-shop](https://www.pexels.com/photo/colorful-market-stall-in-chennai-india-30443336/) ·
[ask](https://www.pexels.com/photo/serious-ethnic-entrepreneur-talking-on-smartphone-while-working-on-laptop-5239710/) ·
[capital](https://www.pexels.com/photo/seven-indian-rupee-banknotes-hanging-from-clothesline-on-clothes-pegs-3521353/) ·
[paperwork](https://www.pexels.com/photo/a-woman-signing-the-documents-6517092/) ·
[grow](https://www.pexels.com/photo/woman-in-traditional-clothing-selling-pottery-18977427/) ·
[setup](https://www.pexels.com/photo/indian-lady-working-remotely-on-laptop-at-table-in-room-6392976/).
`team-1.jpg` and `team-2.jpg` were supplied separately; confirm their licence before public use.
