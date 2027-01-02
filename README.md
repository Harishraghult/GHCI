# Saathi: an always-on AI co-founder

GenAI for equitable entrepreneurship (AnitaB.org India hackathon, Problem Statement 1: Founder's Edge).

Saathi is a free startup accelerator that puts rural, women, low-income and first-time founders first. It gives them the four things the privileged already have:

| Missing advantage | Saathi's answer |
|---|---|
| A mentor | Co-founder agent (RAG + Claude), plus volunteer and paid human mentors |
| The network | Matchmaker: ranked co-founders, mentors and investors with a 0–100 compatibility score; contact details unlock step by step |
| Capital | Government scheme and subsidy matcher, public fundraisers backed by several supporters, verified investors |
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
API docs: set `SAATHI_DOCS=1` in `backend/.env`, restart, then open http://localhost:8000/docs.

On Windows you can also double-click `start.bat` after the first install.

**Credentials:** run `ant auth login` once (browser sign-in to a Claude Console account; the SDK picks it up automatically), or set `ANTHROPIC_API_KEY` in `backend/.env`.

**No key?** The app notices by itself. Chat still answers, straight from the knowledge-base source text, and the AI-only buttons are hidden until a key is set and the server restarted. `SAATHI_OFFLINE=1` forces this, for example when there is no internet. Opening `frontend/index.html` directly, with no server, runs the founder tools offline; fundraisers, forum, matches and review need the server.

## Talk to Saathi

- **Home** offers two paths, "I have an idea" and "I already run a business". Each asks six short questions, by voice or text, then shows what was understood for correction before saving.
- **Pressure-test:** Go, Change or Stop, three things that could sink the business, one cheap test for tomorrow, and the assumptions behind the estimates. All numbers are calculated in code.
- **Grant application:** drafted for a chosen scheme from the founder's own facts, in their language and English, editable and downloadable.
- **Actions in chat:** invoice, price, stock, customer message and reminder, always previewed and confirmed before saving.
- **Sources:** scheme and registration cards say when the official link was last opened. The rules themselves are not re-verified. Update `CHECKED` and `LINK_DOWN` in `frontend/js/cofounder.js` after checking again.

## Voice assistance, for people who do not read or write

Open `#voice`, or tap **Voice assistance** on the front page, in the log-in box, or in the top bar of any account. Every screen is read aloud and shows large pictures. People answer by speaking, tapping a picture or using the number pad.

- **Account:** a phone number and four pictures, in place of an email and password. The pictures are stored as a scrypt hash. Five wrong tries lock the account for a while. Entrepreneurs and investors can sign up this way. Reviewers log in with their email and password, then open it, because four pictures are too easy to guess for an account that decides on other people.
- **Entrepreneurs:** business questions, money in and out, scheme matches, orders, asking Saathi, asking a person, and the mock interview. Amounts are read back for a yes or no before saving.
- **Investors:** what they can give, founders who want to meet, businesses that fit, businesses raising money, promises, news and proof of identity. A reviewer must verify them before a promise or a meeting, as on the written pages.
- **Reviewers:** all six queues and the decision log. Applications stay blind, every "no" needs a spoken reason, and every decision is read back before it is saved. Proof numbers are read only on request, by the phone's own voice.
- **Voices:** uses the phone's own voice and speech recognition where it has them. With `ELEVENLABS_API_KEY` set, the server speaks all seven languages and turns recordings into text. Recordings go to ElevenLabs for this and Saathi does not keep them.
- **Nothing to say:** if someone says "nothing to do" or "wait", or stays silent, Saathi says "It's okay, I'll wait for your command". It keeps listening for a minute, then rests until the round button is tapped.
- **Front page:** a section promotes voice assistance and can be played aloud.
- **Limits:** phone numbers are not checked by SMS, and forgotten pictures cannot be reset in the app.

## Mock interview

Open `#mock`, or find it under More. Choose a bank officer, an investor or a program panel, then type or speak. The interviewer asks up to seven questions, follows up on vague answers, and ends with feedback. Claude plays the interviewer when a key is set; otherwise built-in questions are used, and the page says which. The answer count is calculated in code, and the interviewer never promises approval.

## Tests

```powershell
node --test tests/                                   # rules that read answers and chat requests
cd backend; .venv\Scripts\python -m unittest discover tests   # API, with and without a (stand-in) Claude
```

## Two sides, and new or returning people

Log in and sign up both ask "Entrepreneur or Investor". The account's role decides what opens, and the server refuses the other side's features.

| | First time | Coming back |
|---|---|---|
| Entrepreneur | One screen: "I have an idea" or "I already run a business", six questions, or skip | One next step (waiting orders and people first, then the roadmap) and their own numbers: sales, orders and money owed for a running shop; steps, schemes and application for an idea |
| Investor (also mentor, buyer, NGO) | Three questions: who you are, which businesses, what you can give, or skip | One next step, money promised, businesses backed, founders waiting for an answer, news on businesses backed or saved, best matches |

Home is picked by role and history only (`V.home`). A returning person who skipped the questions sees them as their next step, never the first-visit page.

Only entrepreneurs: funding schemes, grant application, prices and shop, paperwork, 12-week program, starting a fundraiser. Only investors: pledging, saving businesses, filters on fundraisers, portfolio.

The `users` table records it: `role`, `onboarded` (when the first setup was finished or skipped, 0 = still new), `visits`, `last_visit` and `prev_visit`. A log-in, or coming back after 30 minutes, counts as a visit. Accounts from before this was recorded count as returning. Investors' saved businesses are in `saved`.

## Public site, accounts and applications

Saathi works like an accelerator (think Y Combinator), minus its usual gaps:

| Usual accelerator gap | What Saathi does |
|---|---|
| About 1–2% get in; the rest get a form email | Every applicant gets a rubric score and written feedback |
| Fixed batch deadlines | Rolling applications, decision within 14 days |
| Takes equity | 0% equity |
| In person, in English | Online, in 7 languages; answers can be spoken |
| Pedigree and warm intros help | Blind first review: the form asks for no college, gender or caste; names and contacts hidden. Priority support is opt-in and changes the queue, never the score |
| Open messaging between strangers | Ranked matches, intro-note requests, contact unlocked only with consent |

- **Pages:** `#` landing page · `#login` · `#signup` · `#apply` (works before signing up; the draft is kept) · fundraisers, forum and impact are public · other dashboard pages need an account.
- **Accounts:** stored in `backend/data/saathi.db` (SQLite, gitignored). Passwords are scrypt hashes; sessions are httpOnly cookies; 5 failed logins in 15 minutes locks that email for a while. Voice accounts use a phone number and four pictures, with a daily limit on wrong tries as well.
- **Application scoring:** the published rubric in `backend/app/application.py`. Claude writes the feedback and per-answer coaching when credentials are set; otherwise rule-based feedback is used.
- **Without the server** (opening `frontend/index.html` directly), accounts and applications are kept in that browser only.

## Three roles, with a person in every decision

| Role | Demo login (password `saathi-demo`) | What they do |
|---|---|---|
| Entrepreneur | `demo@saathi.in` | Plan, find schemes, apply, raise money, ask to meet supporters |
| Investor (also mentor, buyer, NGO; stored as `supporter`) | `supporter@saathi.in` | See ranked founders, save and back businesses, follow a portfolio, answer introductions |
| Reviewer (admin) | `admin@saathi.in` | Verify both sides, decide on applications, fundraisers, introductions and reported posts, answer questions |

**Before putting this online:** set `SAATHI_DEMO=0` and your own `SAATHI_ADMIN_EMAIL` and `SAATHI_ADMIN_PASSWORD`. The demo passwords are public.

| Feature | How it works |
|---|---|
| Five tabs and a chat button | Home, Funding, People, Community, My business. "Ask Saathi" floats on every page, with voice input and "Ask a person" |
| Languages | English, Hindi, Tamil, Telugu, Kannada, Marathi and Gujarati, on every page, dialog and message. To add one: a file in `frontend/js/lang/`, a line in `LANGS` (`frontend/js/lang.js`), its words in `frontend/js/terms.js` and its code in `models.py` and `orchestrator.py`. Translations have not been checked by native speakers yet |
| 12-week program | A two-minute weekly check-in (sales, buyers, goal, what is stopping you), advice from fixed rules, a small founder group that sees growth but never rupees, interview practice, and a Demo Day page anyone can open |
| Online shop | A public shop link with stock and prices. Buyers send an order without an account; the owner accepts, calls or WhatsApps, and a delivered order goes into the ledger. Payment is made directly between buyer and seller |
| Daily running | Orders, prices, stock with reorder alerts, credit book, ready customer messages, invoices and paperwork dates |
| Verification | Founders and supporters send one proof (Udyam, FSSAI, GSTIN, artisan card, CIN and so on). The format is checked by code and a reviewer decides. Founders without papers can use a letter from a teacher, bank mitra or panchayat member. Aadhaar numbers are refused |
| Business size | Micro, small, medium or large, from the MSME limits in force since April 2025, with what each size can get and a PMEGP subsidy estimate |
| Priority support | Rural, women-led, low-income (household under ₹3 lakh a year, self-declared), disabled and first-generation founders can choose to be reviewed first. Others see a badge, never the reason. Scores don't change |
| Matching | Code computes a 0–100 score from need, sector, money, stage, language, place and track record. Claude explains a match on request. A reviewer reads each introduction, then the other side accepts or declines. Emails are shared only after a yes |
| Fundraisers | Several supporters can back one business. Goals, pledges and updates are public and appear in everyone's notifications |
| Track record | Built only from what happens on Saathi: verification, progress, goals reached, helpful answers. New people are shown as new |
| Forum | Ask and answer by topic and language, mark answers helpful, report posts. Translation uses Claude |
| Impact | Shares of women, rural, low-income and first-time founders. Groups that are too small are hidden |

A pledge is a promise. **No money moves through Saathi**, and it does not offer shares or returns.

## Layout

```
saathi/
├── frontend/index.html        Single-page app: public site, login, application, founder tools
├── frontend/js/community.js   Roles, navigation, chat button, matching, fundraisers, forum, impact, review desk
├── frontend/js/program.js     12-week program, interview practice, Demo Day
├── frontend/js/tools.js       Pressure-test extras, plan and pitch, paperwork dates, shop, orders, credit book
├── frontend/js/cofounder.js   First questions, pressure-test, grant application, actions in chat
├── frontend/js/interview.js   Mock interview
├── frontend/js/voicemode.js   Voice assistance: speaking, listening and the entrepreneur's screens
├── frontend/js/voiceroles.js  Voice assistance: the investor's and the reviewer's screens
├── frontend/js/logic.js       Reads spoken amounts, places, yes/no and phone numbers in seven languages
├── frontend/js/lang.js        Language loader: picks the file, translates text, writes sample names in the reader's script
├── frontend/js/i18n.js        Hindi and Tamil dictionaries
├── frontend/js/lang/          One file per language, loaded when chosen
├── frontend/js/terms.js       Business words in six Indian languages -> English search words (also used by the backend)
├── frontend/css/saathi.css    Styles (palette #164A41 · #4D774E · #9DC88D · #F1B24A · #FFFFFF)
├── frontend/css/app.css       Signed-in side: logo intro, floating menu, page headers, reveals
├── frontend/css/voice.css     Voice assistance and mock interview
└── backend/
    ├── app/
    │   ├── main.py            FastAPI routes; also serves the frontend
    │   ├── accounts.py        Sign-up, login, sessions, saved state, application endpoints
    │   ├── community.py       Verification, fundraisers, matching, introductions, forum, notifications, impact, admin
    │   ├── program.py         Weekly check-ins, founder groups, Demo Day, shops and orders
    │   ├── interview.py       Mock interviewer: next question and feedback
    │   ├── voice.py           ElevenLabs speech and listening
    │   ├── seed.py            Fictional sample community for the demo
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

1. **Route**: Claude (low effort) picks one of four agents (Co-founder, Secretary/Treasurer, Roadmap & schemes, Matchmaker), detects the reply language and rewrites the question as English search keywords, so a Hindi question finds English documents. If Claude is unreachable, a keyword router takes over, using `terms.js` to understand business words in Indian languages.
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
| POST | `/api/roadmap` | Personal milestone roadmap (in the chosen language) | yes |
| POST | `/api/mentor-brief` | Pre-session brief for a human mentor | yes |
| POST | `/api/economics` | Margin, profit, break-even, reachable market | |
| POST | `/api/schemes` | Eligibility for central and state schemes, with reasons | |
| POST | `/api/match` | Ranked co-founders, mentors or investors with score breakdowns | |
| POST | `/api/admin/reload-kb` | Reload the knowledge base after ingesting (reviewers only) | |
| GET, POST | `/api/fundraisers`, `/{id}/pledge`, `/{id}/update` | Public fundraisers, pledges and updates | |
| GET, POST | `/api/portfolio`, `/api/fundraisers/{id}/save` | An investor's pledges, totals and saved businesses (investors only) | |
| POST | `/api/auth/onboarded` | Marks the first setup as finished | |
| GET, POST | `/api/matches`, `/api/intros` | Ranked matches and introductions | `matches/why` only |
| GET, POST | `/api/forum`, `/{id}/reply`, `/vote`, `/report` | Open forum | |
| GET | `/api/feed`, `/api/impact`, `/api/ranking` | Notifications, impact numbers, track-record ranking | |
| POST | `/api/verification`, `/api/help` | Send a proof; ask a person | |
| GET, POST | `/api/program`, `/join`, `/checkin`, `/demo`, `/api/demoday` | Weekly check-ins, advice and Demo Day pitches | |
| GET, PUT, POST | `/api/shop`, `/api/shops/{id}`, `/{id}/order`, `/api/orders/{id}` | Shop, public shop page, orders | |
| POST | `/api/translate` | Translate a post | yes |
| GET, POST | `/api/admin/...` | Review queue and decisions (reviewers only) | |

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
| `SAATHI_DEMO` | `1` | `0` = no demo logins or sample community. Set before first start |
| `SAATHI_ADMIN_EMAIL`, `SAATHI_ADMIN_PASSWORD` | empty | Your own reviewer account |

## What's simulated

- Sample people, investors, competitor prices and ledger entries are fictional and labelled in the app.
- Verification checks the format of a number, then relies on the reviewer. It is not connected to government databases.
- Mentor payment and video calls are placeholders (production: Razorpay, an in-app video service).
- Accounts and data are in one SQLite file. Production: Postgres + pgvector, backups, and email or SMS for sign-in codes and notifications.
- Voice in and out over WhatsApp (Bhashini / Sarvam) is the next channel. The web app reads answers aloud.
- Scheme rules change. Every scheme card links to its official portal, and answers tell founders to confirm there before applying.

## Database and security

Data is kept in SQLite (`backend/data/saathi.db`), created on first start. A copy is saved to `backend/data/backups/` once a day and the last seven are kept. To restore, stop the server and copy a backup over `saathi.db` (delete `saathi.db-wal` and `saathi.db-shm` first).

Built in:

- Passwords hashed with scrypt; sessions are httpOnly cookies, stored only as hashes
- All database queries are parameterised
- Limits on sign-ups, password guessing, writes and AI calls, and on request size
- Content Security Policy and other browser security headers; requests from other websites are refused
- Only listed host names are answered; demo logins work only on this computer
- Failed logins and blocked requests are recorded in the `security_log` table for 30 days

No software can be promised to be unbreakable. Before hosting it for real people:

1. Set `SAATHI_DEMO=0`, `SAATHI_HOSTS` to your domain, and an admin password of 12 or more characters.
2. Serve it over HTTPS behind a reverse proxy (nginx, Caddy or your host's), which also absorbs traffic floods.
3. Keep the server and the Python packages updated, and copy backups to another machine.
4. The database file is not encrypted and holds phone numbers and emails, so use an encrypted disk.
5. Run a single server process: the limits are counted in memory.
6. Have it tested by someone other than its builder.

## Photo credits

Page photos in `frontend/img/` come from [Pexels](https://www.pexels.com/license/) (free to use, no attribution required):
[home-shop](https://www.pexels.com/photo/colorful-market-stall-in-chennai-india-30443336/) ·
[ask](https://www.pexels.com/photo/serious-ethnic-entrepreneur-talking-on-smartphone-while-working-on-laptop-5239710/) ·
[capital](https://www.pexels.com/photo/seven-indian-rupee-banknotes-hanging-from-clothesline-on-clothes-pegs-3521353/) ·
[paperwork](https://www.pexels.com/photo/a-woman-signing-the-documents-6517092/) ·
[grow](https://www.pexels.com/photo/woman-in-traditional-clothing-selling-pottery-18977427/) ·
[setup](https://www.pexels.com/photo/indian-lady-working-remotely-on-laptop-at-table-in-room-6392976/) ·
[sewing](https://www.pexels.com/photo/36739505/) ·
[field](https://www.pexels.com/photo/20223767/) ·
[farmer](https://www.pexels.com/photo/20445208/) ·
[weaver](https://www.pexels.com/photo/28382914/) ·
[loom](https://www.pexels.com/photo/31508152/) ·
[kirana](https://www.pexels.com/photo/36317181/) ·
[tailor](https://www.pexels.com/photo/37920153/).
`team-1.jpg` and `team-2.jpg` were supplied separately; confirm their licence before public use.
