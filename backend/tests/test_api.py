"""Run from backend/:  python -m unittest discover tests
Uses a temporary database and never calls the real Claude API."""
import json
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

os.environ["SAATHI_OFFLINE"] = "0"
os.environ["SAATHI_EMBEDDINGS"] = "off"

from app import accounts  # noqa: E402

accounts.DB_PATH = Path(tempfile.mkdtemp()) / "test.db"

from fastapi.testclient import TestClient  # noqa: E402

from app import config, security, voice  # noqa: E402
from app.domain import economics, match_schemes, profile_text  # noqa: E402
from app.llm import llm  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Numbers, Profile  # noqa: E402

client = TestClient(app, base_url="http://localhost")


class Stub:
    """Stands in for the Anthropic client and remembers what was sent."""

    def __init__(self, reply):
        self.sent = []

        def create(**kw):
            self.sent.append(kw)
            return SimpleNamespace(stop_reason="end_turn", model="stub", usage=SimpleNamespace(input_tokens=1, output_tokens=1),
                                   content=[SimpleNamespace(type="text", text=json.dumps(reply(kw)))])

        self.beta = SimpleNamespace(messages=SimpleNamespace(create=create))


def action_reply(**kw):
    return {"action": "none", "buyer": "", "item": "", "qty": None, "rate": None, "price": None, "mode": "set",
            "text": "", "note": "", "date": "", **kw}


class Base(unittest.TestCase):
    offline = False

    def setUp(self):
        patcher = mock.patch.object(config, "OFFLINE", self.offline)
        patcher.start()
        self.addCleanup(patcher.stop)

    def use(self, reply):
        stub = Stub(reply)
        llm._client = stub
        self.addCleanup(setattr, llm, "_client", None)
        return stub


class Numbers_(unittest.TestCase):
    def test_unit_economics_and_break_even_are_calculated_in_code(self):
        e = economics(Numbers(price=180, cost=95, units=120, fixed=3000, cap=200, reach=5000, rate=8, freq=6))
        self.assertEqual(e["contribution_per_unit"], 85)
        self.assertEqual(e["monthly_profit"], 7200)
        self.assertEqual(e["breakeven_units_per_month"], 36)
        self.assertEqual(e["reachable_market_value_per_year"], 432000)

    def test_no_break_even_when_price_is_below_cost(self):
        self.assertIsNone(economics(Numbers(price=50, cost=60, fixed=100))["breakeven_units_per_month"])

    def test_answers_from_the_interview_reach_the_ai_but_income_does_not(self):
        p = Profile(problem="Customers pay late", savings=20000, monthlySales=8000, income="under15")
        text = profile_text(p)
        self.assertIn("Customers pay late", text)
        self.assertIn("₹20,000", text)
        self.assertNotIn("income", text.lower())
        self.assertNotIn("under15", p.model_dump_json())

    def test_schemes_still_match(self):
        self.assertTrue(any(s["eligible"] for s in match_schemes(Profile(sector="food"), [])))


class WithoutKey(Base):
    offline = True

    def test_action_says_it_is_unavailable(self):
        self.assertEqual(client.post("/api/action", json={"text": "make a bill"}).status_code, 503)

    def test_answer_is_labelled_as_fallback_and_uses_the_chosen_language(self):
        r = client.post("/api/ask", json={"question": "How do I get Udyam registration?", "lang": "hi"}).json()
        self.assertTrue(r["llm_error"])
        self.assertEqual(r["reply_language"], "hi")

    def test_a_handoff_is_not_shown_as_an_ai_answer(self):
        r = client.post("/api/ask", json={"question": "zzqx blorp", "lang": "en"}).json()
        self.assertTrue(r["handoff"])
        self.assertTrue(r["llm_error"])

    def test_a_key_is_never_sent_to_the_browser(self):
        body = client.get("/api/health").text.lower()
        self.assertNotIn("api_key", body)
        self.assertNotIn("sk-ant", body)


class Voice(Base):
    def setUp(self):
        super().setUp()
        for name, value in (("CACHE", Path(tempfile.mkdtemp())),):
            p = mock.patch.object(voice, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.sent = []

        def post(url, **kw):
            self.sent.append((url, kw))
            return SimpleNamespace(status_code=200, content=b"ID3audio", text="")

        p = mock.patch.object(voice.httpx, "post", post)
        p.start()
        self.addCleanup(p.stop)

    def key(self, value):
        p = mock.patch.object(config, "ELEVEN_KEY", value)
        p.start()
        self.addCleanup(p.stop)

    def test_every_app_language_is_sent_with_its_code_and_paid_for_once(self):
        self.key("test-voice-key")
        for lang in ("en", "hi", "ta", "te", "kn", "mr", "gu"):
            for _ in range(2):
                r = client.post("/api/speak", json={"text": "hello", "lang": lang})
                self.assertEqual((r.status_code, r.content), (200, b"ID3audio"))
        self.assertEqual([kw["json"]["language_code"] for _, kw in self.sent], ["en", "hi", "ta", "te", "kn", "mr", "gu"])
        self.assertEqual(self.sent[0][1]["json"]["model_id"], "eleven_v3")

    def test_without_a_key_nothing_is_sent(self):
        self.key("")
        self.assertEqual(client.post("/api/speak", json={"text": "hello"}).status_code, 503)
        self.assertEqual(self.sent, [])

    def test_the_voice_key_never_reaches_the_browser(self):
        self.key("test-voice-key")
        self.assertNotIn("test-voice-key", client.get("/api/health").text)

    def test_long_text_is_refused(self):
        self.assertEqual(client.post("/api/speak", json={"text": "a" * 1501}).status_code, 422)


class NewAndReturning(Base):
    """The database, not the browser, knows who is new."""
    n = 0

    def join(self, role="entrepreneur"):
        NewAndReturning.n += 1
        c = TestClient(app, base_url="http://localhost")
        who = {"email": f"visitor{self.n}@example.com", "password": "Str0ng!pass-77"}
        r = c.post("/api/auth/signup", json={**who, "name": "Asha", "role": role})
        self.assertEqual(r.status_code, 200, r.text)
        return c, who, r.json()["user"]

    def row(self, who):
        with accounts.db() as con:
            return dict(con.execute("SELECT * FROM users WHERE email=?", (who["email"],)).fetchone())

    def test_a_new_account_stays_new_until_setup_is_finished(self):
        for role in ("entrepreneur", "supporter"):
            c, who, u = self.join(role)
            self.assertEqual((u["status"], u["visits"], u["prevVisit"]), ("new", 1, 0))
            self.assertEqual(c.post("/api/auth/login", json=who).json()["user"]["status"], "new")
            self.assertEqual(self.row(who)["onboarded"], 0)
            self.assertEqual(c.post("/api/auth/onboarded").json()["user"]["status"], "returning")
            first = self.row(who)["onboarded"]
            self.assertGreater(first, 0)
            c.post("/api/auth/onboarded")
            self.assertEqual(self.row(who)["onboarded"], first, "the first time is kept")
            self.assertEqual(c.get("/api/auth/me").json()["user"]["status"], "returning")

    def test_visits_are_counted_and_the_last_one_is_remembered(self):
        c, who, _ = self.join()
        self.assertEqual(c.get("/api/auth/me").json()["user"]["visits"], 1, "a reload is not another visit")
        with accounts.db() as con:
            con.execute("UPDATE users SET last_visit=last_visit-7200 WHERE email=?", (who["email"],))
        before = self.row(who)["last_visit"]
        u = c.get("/api/auth/me").json()["user"]
        self.assertEqual((u["visits"], u["prevVisit"]), (2, before))
        self.assertEqual(c.post("/api/auth/login", json=who).json()["user"]["visits"], 3)

    def test_only_a_signed_in_person_can_finish_setup(self):
        self.assertEqual(TestClient(app, base_url="http://localhost").post("/api/auth/onboarded").status_code, 401)

    def test_accounts_from_before_this_was_recorded_are_returning(self):
        old = Path(tempfile.mkdtemp()) / "old.db"
        con = sqlite3.connect(old)
        con.execute("CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pw TEXT NOT NULL, "
                    "lang TEXT DEFAULT 'en', created REAL NOT NULL)")
        con.execute("INSERT INTO users(email,name,pw,created) VALUES('old@example.com','Old','x',1000)")
        con.commit()
        con.close()
        with mock.patch.object(accounts, "DB_PATH", old):
            accounts.init()
            accounts.init()
            with accounts.db() as con:
                u = accounts._public(con.execute("SELECT * FROM users WHERE email='old@example.com'").fetchone())
        self.assertEqual((u["status"], u["visits"]), ("returning", 1))


class TwoSides(Base):
    """Entrepreneurs and investors have different features, and the server checks it."""

    def side(self, who):
        c = TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000))  # demo accounts are local only
        r = c.post("/api/auth/login", json={"email": f"{who}@saathi.in", "password": "saathi-demo"})
        self.assertEqual(r.status_code, 200, r.text)
        return c, r.json()["user"]

    def test_each_side_is_refused_the_other_sides_features(self):
        (ent, e), (inv, i) = self.side("demo"), self.side("supporter")
        self.assertEqual((e["role"], i["role"], e["status"], i["status"]), ("entrepreneur", "supporter", "returning", "returning"))
        fid = next(f["id"] for f in inv.get("/api/fundraisers").json()["items"] if f["status"] == "live")
        self.assertEqual(ent.get("/api/portfolio").status_code, 403)
        self.assertEqual(ent.post(f"/api/fundraisers/{fid}/save").status_code, 403)
        self.assertEqual(ent.post(f"/api/fundraisers/{fid}/pledge", json={"amount": 500}).status_code, 403)
        self.assertEqual(inv.get("/api/program").status_code, 403)
        self.assertEqual(inv.get("/api/shop").status_code, 403)
        self.assertEqual(inv.post("/api/application/submit", json={"data": {}}).status_code, 403)
        self.assertEqual(TestClient(app, base_url="http://localhost").get("/api/portfolio").status_code, 401)

    def test_portfolio_adds_up_and_saving_can_be_undone(self):
        inv, _ = self.side("supporter")
        f = next(f for f in inv.get("/api/fundraisers").json()["items"] if f["status"] == "live" and f["goal"] - f["raised"] > 3000)
        before = inv.get("/api/portfolio").json()
        for amount in (700, 800):
            self.assertEqual(inv.post(f"/api/fundraisers/{f['id']}/pledge", json={"amount": amount}).status_code, 200)
        after = inv.get("/api/portfolio").json()
        self.assertEqual(after["promised"] - before["promised"], 1500)
        self.assertEqual(after["received"], before["received"], "only the founder can confirm money")
        self.assertEqual(after["promised"], sum(x["amount"] for x in after["items"]))
        self.assertEqual(inv.post(f"/api/fundraisers/{f['id']}/save").json(), {"saved": True})
        self.assertEqual([x["id"] for x in inv.get("/api/portfolio").json()["saved"]], [f["id"]])
        self.assertEqual(inv.post(f"/api/fundraisers/{f['id']}/save").json(), {"saved": False})
        self.assertEqual(inv.get("/api/portfolio").json()["saved"], [])

    def test_a_signed_in_person_gets_their_notifications(self):
        for who in ("demo", "supporter"):
            c, _ = self.side(who)
            self.assertEqual(c.get("/api/feed").status_code, 200)


class WithStubbedClaude(Base):
    def test_chat_request_becomes_fields_and_nothing_is_saved(self):
        stub = self.use(lambda kw: action_reply(action="invoice", buyer="Gupta Store", item="Mango pickle 400 g", qty=20, rate=-5))
        r = client.post("/api/action", json={"text": "bill Gupta Store", "lang": "hi", "items": ["Mango pickle 400 g"], "today": "2026-12-30"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["buyer"], "Gupta Store")
        self.assertIsNone(r.json()["rate"], "a negative number is dropped, not passed on")
        self.assertIn("Hindi", stub.sent[0]["system"])

    def test_grant_uses_the_chosen_scheme_and_only_given_facts(self):
        stub = self.use(lambda kw: {"title": "t", "sections": [{"heading": "h", "body": "b"}]})
        r = client.post("/api/plan", json={"kind": "grant", "scheme": "mudra", "facts": "Customers: students", "lang": "en"})
        self.assertEqual(r.status_code, 200)
        sent = stub.sent[0]["messages"][0]["content"]
        self.assertIn("PM Mudra Yojana", sent)
        self.assertIn("Customers: students", sent)
        self.assertIn("[missing", sent)

    def test_reply_language_is_the_one_chosen_in_the_app(self):
        def reply(kw):
            if "agent" in kw["output_config"]["format"]["schema"]["properties"]:
                return {"agent": "secretary", "reply_language": "en", "search_query": "udyam registration"}
            return {"grounded": True, "answer": "ठीक है", "for_you": "", "next_step": {"label": "", "view": "ask"},
                    "cited_ids": ["reg-udyam"]}

        self.use(reply)
        r = client.post("/api/ask", json={"question": "Udyam registration", "lang": "hi"}).json()
        self.assertEqual(r["reply_language"], "hi")
        self.assertIsNone(r["llm_error"])

    def test_text_that_is_too_long_is_refused(self):
        self.assertEqual(client.post("/api/action", json={"text": "a" * 601}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
