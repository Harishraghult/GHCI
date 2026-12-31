"""Fictional sample community for the demo, so every page has something in it on day one.

Runs once, only while SAATHI_DEMO=1. Sample people are flagged (users.sample=1), cannot log in, and are labelled in the UI.
"""
import json
import time

from .application import _fallback_feedback, rubric

DAY = 86400

# household income bands for the fictional sample founders
INCOME = {"shabnam": "to3", "sona": "under15", "selvi": "to3", "john": "under15", "meena": "under15", "imtiaz": "to8",
          "lakshmi": "over8", "arjun": "to8"}
ENTREPRENEURS = [
    # key, name, business, sector, city, state, area, gender, category, pwd, firstgen, track, stage, loan, turnover, invest, langs, needs, skills, idea
    ("shabnam", "Shabnam Ansari", "Rangrez Block Prints", "crafts", "Barabanki", "Uttar Pradesh", "rural", "female", "Minority", False, True,
     "existing", "revenue", 600000, 1800000, 250000, ["hi", "en"], ["digital marketing", "design", "loans"], ["production"],
     "Hand block-printed stoles and dupattas made by 9 women in one village, sold at fairs and to two boutiques"),
    ("sona", "Sona Murmu", "Sona Millet Snacks", "food", "Dumka", "Other", "rural", "female", "ST", False, True,
     "new", "early", 300000, 350000, 60000, ["hi"], ["packaging", "food safety", "sales"], ["recipes", "production"],
     "Ready-to-eat ragi and jowar snacks made by a self-help group, sold at weekly haats and school gates"),
    ("selvi", "Selvi Murugan", "Selvi Dairy Collective", "agri", "Theni", "Tamil Nadu", "rural", "female", "SC", False, True,
     "existing", "revenue", 1200000, 4200000, 900000, ["ta"], ["accounting", "loans", "distribution"], ["operations"],
     "Milk collection and paneer from 34 small farmers, sold to hotels in Theni and Madurai"),
    ("john", "John Lepcha", "Hill Honey Works", "agri", "Kalimpong", "West Bengal", "rural", "male", "ST", False, True,
     "new", "early", 200000, 240000, 80000, ["en", "hi"], ["packaging", "sales"], ["production"],
     "Single-origin forest honey from 12 beekeepers, bottled with the village name on every jar"),
    ("meena", "Meena Kumari", "Meena Tiffin Seva", "food", "Patna", "Bihar", "urban", "female", "OBC", True, True,
     "new", "idea", 100000, 0, 0, ["hi"], ["pricing", "sales", "food safety"], ["recipes"],
     "Low-oil home lunches for office workers and patients near two hospitals"),
    ("imtiaz", "Imtiaz Sheikh", "Fixwell Pump Repair", "services", "Beed", "Maharashtra", "rural", "male", "Minority", False, True,
     "existing", "growth", 900000, 5600000, 1100000, ["hi", "en"], ["accounting", "software"], ["operations"],
     "Doorstep repair of farm pumps and starters across 40 villages, with a spare-parts counter"),
    ("lakshmi", "Lakshmi Pandian", "Lakshmi Puja Stores", "retail", "Madurai", "Tamil Nadu", "urban", "female", "OBC", False, False,
     "existing", "growth", 1500000, 9500000, 700000, ["ta", "en"], ["software", "digital marketing"], ["sales"],
     "Puja goods shop running for 12 years, starting WhatsApp orders and temple-town delivery"),
    ("arjun", "Arjun Nair", "Karigar Cloud", "tech", "Kochi", "Kerala", "urban", "male", "General", False, False,
     "new", "early", 2500000, 900000, 300000, ["en"], ["sales", "legal"], ["software", "design"],
     "Order-tracking app for tailors and small workshops that works over SMS"),
]
SUPPORTERS = [
    # key, name, org, type, sectors, offers, min, max, stages, state, langs, about
    ("sahyog", "Ritu Malhotra", "Sahyog Women Angels", "investor", ["food", "crafts", "beauty"], ["loans", "sales", "pricing"],
     200000, 2500000, ["early", "revenue"], "Uttar Pradesh", ["hi", "en"], "Forty women who back first-time founders and stay on call after the money"),
    ("gramin", "Prakash Jadhav", "Gramin Growth Fund", "investor", ["agri", "food"], ["loans", "distribution", "accounting"],
     500000, 5000000, ["revenue", "growth"], "Maharashtra", ["hi", "en"], "Rural and farm-linked businesses with at least a year of sales"),
    ("kaveri", "Anitha Selvaraj", "Kaveri Impact Circle", "investor", ["food", "agri", "retail"], ["packaging", "distribution", "loans"],
     100000, 2000000, ["early", "revenue", "growth"], "Tamil Nadu", ["ta", "en"], "Small-ticket support for village enterprises in the Kaveri belt"),
    ("haat", "Farhan Qureshi", "Haat Bazaar Buyers", "buyer", ["crafts", "food"], ["sales", "digital marketing", "packaging"],
     0, 0, [], "Delhi", ["hi", "en"], "Places regular orders with craft and food makers for 60 city stores"),
    ("cama", "Vandana Iyer", "CA Volunteers Collective", "mentor", [], ["accounting", "gst", "loans", "legal"],
     0, 0, [], "Karnataka", ["en", "ta", "hi"], "Chartered accountants giving two free hours a week to small businesses"),
    ("design", "Joseph Fernandes", "Pack & Label Studio", "mentor", ["food", "crafts", "beauty"], ["packaging", "design", "food safety"],
     0, 0, ["idea", "early"], "Other", ["en", "hi"], "Label and packaging help for makers selling their first thousand units"),
]
FUNDS = [
    ("shabnam", "Two printing tables and a steam box for nine women printers", "loan", 250000, 21,
     "We turn away orders every wedding season because nine of us share three tables. Two boutiques in Lucknow have asked for double the stoles. "
     "With two more tables and a steam box we can take both orders and pay each printer for 22 days a month instead of 14.",
     "Tables ₹1,40,000, steam box ₹70,000, first month of fabric ₹40,000",
     [("sahyog", 100000, "Happy to talk repayment by season", 18), ("haat", 45000, "We will take the first 200 stoles", 9)],
     ["First table ordered from the carpenter. Fabric supplier has agreed to 30 days’ credit."]),
    ("sona", "A roasting machine so our millet snacks last 60 days", "donation", 120000, 12,
     "Our ragi snacks sell out at the haat, but they go soft in ten days, so shops say no. A small roaster and sealing machine gives us a shelf life "
     "of two months. Fourteen women from our group will share the work and the income.",
     "Roaster ₹85,000, sealing machine ₹20,000, lab test ₹15,000",
     [("kaveri", 40000, "", 10), ("design", 15000, "And free labels from our studio", 6), ("sahyog", 25000, "", 2)], []),
    ("selvi", "A 500-litre milk chiller for 34 farmers", "loan", 400000, 40,
     "In May we lost 90 litres in one week to the heat. A chiller at the collection point means the evening milk survives until the morning van, and "
     "farmers get paid for all of it.",
     "Chiller ₹3,20,000, wiring and shed ₹80,000",
     [("gramin", 250000, "Subject to a visit", 34), ("kaveri", 150000, "", 28)],
     ["Chiller installed on the 3rd. Zero litres lost since.", "Bank has agreed to top up the shed cost."]),
    ("john", "Pre-order the winter honey harvest", "preorder", 80000, 4,
     "Twelve beekeepers harvest once in winter. If we know the orders before the harvest, we can pay them on the day instead of two months later.",
     "Glass jars ₹30,000, paying beekeepers on harvest day ₹50,000",
     [("haat", 24000, "120 jars for our Delhi stores", 1)], []),
]
FORUM = [
    ("meena", "start", "hi", "घर से टिफ़िन शुरू करना है, पहला कदम क्या हो?", "मैं पटना में घर का कम तेल वाला खाना देना चाहती हूँ। पहले FSSAI लूँ या पहले 10 ग्राहक ढूँढूँ?", 6,
     [("cama", "दोनों साथ चल सकते हैं। FSSAI बेसिक रजिस्ट्रेशन लगभग ₹100 साल का है और ऑनलाइन होता है। तब तक पड़ोस के 5 लोगों से दाम पक्का कीजिए।", 5),
      ("sona", "हमने पहले हफ़्ते में सिर्फ़ 8 डिब्बे बनाए थे। छोटा शुरू करें, रोज़ लिखें किसने दोबारा माँगा।", 4)], ["sona", "lakshmi", "cama"]),
    ("shabnam", "sell", "en", "How do you price hand work when a machine copy costs half?", "A customer showed me a printed dupatta for ₹300. Mine takes four hours and I sell at ₹850. "
     "What do you say to people who compare?", 9,
     [("haat", "Show the time on the tag: 'four hours, one pair of hands, Barabanki'. In our stores that line sells more than any discount.", 8),
      ("design", "Add the printer's first name to the label. It is the one thing a machine cannot copy.", 7)], ["john", "sona", "haat", "arjun"]),
    ("selvi", "money", "ta", "வங்கி கடன் கேட்டபோது என்ன ஆவணங்கள் கேட்டார்கள்?", "பால் சேகரிப்புக்கு குளிர்விப்பான் வாங்க கடன் வேண்டும். உத்யம் பதிவு இருக்கிறது. வேறு என்ன தயார் செய்ய வேண்டும்?", 15,
     [("cama", "ஆறு மாத வங்கி கணக்கு அறிக்கை, இயந்திரத்தின் விலைப்பட்டியல், ஒரு பக்க திட்டம் ஆகியவற்றை எடுத்துச் செல்லுங்கள்.", 14)], ["lakshmi"]),
    ("imtiaz", "paper", "en", "GST notice for a late return. Is there a way to fix it myself?", "I filed two months late when my accountant left. The portal shows a late fee. Has anyone done this "
     "without paying an agent?", 3, [("cama", "Yes. File the pending returns in order, oldest first, and the portal adds the late fee itself. Ask here if a step gets stuck.", 2)], ["john"]),
    ("lakshmi", "wins", "en", "First ₹50,000 day, all from WhatsApp", "Twelve years in the shop and my first ₹50,000 day came from a broadcast list of 140 families before Karthigai. "
     "I only sent three photos and the prices.", 2, [], ["selvi", "meena", "shabnam", "sahyog", "john"]),
    ("sona", "women", "hi", "मेले में रात रुकना पड़े तो आप लोग क्या करती हैं?", "अगला मेला दो दिन का है और घर से 60 किमी दूर। समूह की दो बहनें साथ हैं। सुरक्षित ठहरने का इंतज़ाम कैसे करती हैं?", 1,
     [("shabnam", "आयोजक से लिखित में महिलाओं के ठहरने की जगह पूछिए, ज़्यादातर सरस मेलों में होती है। हम हमेशा तीन के समूह में जाते हैं।", 0.6)], ["meena"]),
]
DEMO_PROFILES = {
    "demo@saathi.in": {"name": "Kamla Devi", "bizName": "Kamla Achaar", "track": "new", "sector": "food", "city": "Lucknow", "state": "Uttar Pradesh",
                       "area": "rural", "gender": "female", "category": "OBC", "income": "to3", "firstgen": True, "boost": True, "age": 38, "loan": 150000, "turnover": 400000,
                       "invest": 40000, "skills": ["production", "recipes"], "needs": ["sales", "digital marketing", "packaging", "loans"], "hours": 30,
                       "langs": ["hi"], "stage": "idea", "idea": "Homemade mango, lime and mixed pickles in glass jars, sold to families in Lucknow and later online"},
    "supporter@saathi.in": {"name": "Nandini Rao", "org": "Nandini Rao, angel investor", "supType": "investor", "sectors": ["food", "crafts", "agri"],
                            "offers": ["sales", "digital marketing", "pricing", "loans"], "min": 50000, "max": 500000, "stages": ["idea", "early", "revenue"],
                            "state": "Uttar Pradesh", "city": "Lucknow", "langs": ["hi", "en"],
                            "about": "Former retail buyer. Backs food and craft makers with small sums and shop introductions"},
}
APPLICATION = {
    "name": "Meena Kumari", "email": "sample", "city": "Patna", "state": "Bihar", "company": "Meena Tiffin Seva", "sector": "food", "stage": "idea",
    "oneliner": "We sell low-oil home lunches to office workers and patients near two hospitals for ₹80 a meal.",
    "problem": "People caring for a patient eat oily canteen food for days. When my father was admitted for eleven days, I cooked and carried lunch, and four "
               "other families asked me to bring theirs too.",
    "customer": "Families of patients at two hospitals within 2 km, about 300 a week, and 40 office workers on my road.", "customers": 9, "revenue": 5200,
    "hours": 35, "hustle": "I ran the kitchen for our lane's wedding meals for three years and kept all the accounts in a notebook.",
    "why": "I have cooked for up to 120 people, I live eight minutes from both hospitals, and the ward staff already know me from those eleven days.",
    "working": "Six of nine customers ordered again in the first week.", "challenge": "I use a wheelchair, so delivery to upper floors needs a helper I can pay from day one."}


def run(con) -> None:
    now = time.time()
    if con.execute("SELECT 1 FROM users WHERE sample=1").fetchone():
        return
    ids: dict[str, int] = {}

    def person(key, name, role, prof, status="approved", doc=("udyam", "UDYAM-XX-00-0000000")):
        cur = con.execute("INSERT INTO users(email,name,pw,role,sample,created,onboarded,visits) VALUES(?,?,?,?,1,?,?,1)",
                          (f"{key}@sample.invalid", name, "!", role, now - 60 * DAY, now - 60 * DAY))
        ids[key] = uid = cur.lastrowid
        con.execute("INSERT INTO profiles VALUES(?,?,?)", (uid, json.dumps(prof, ensure_ascii=False), now))
        con.execute("INSERT INTO verifications(user_id,status,doc_type,doc_ref,note,submitted,reviewed) VALUES(?,?,?,?,?,?,?)",
                    (uid, status, *doc, "", now - 30 * DAY, None if status == "pending" else now - 29 * DAY))

    cols = ("sector", "city", "state", "area", "gender", "category", "pwd", "firstgen", "track", "stage", "loan", "turnover", "invest", "langs", "needs", "skills", "idea")
    for key, name, biz, *rest in ENTREPRENEURS:
        prof = {"name": name, "bizName": biz, "boost": key != "arjun", "income": INCOME[key], **dict(zip(cols, rest))}
        if key == "meena":  # one person waiting, so the review desk has a real decision to make
            person(key, name, "entrepreneur", prof, "pending", ("voucher", "Letter from ward member, Kankarbagh, Patna"))
        else:
            person(key, name, "entrepreneur", prof)
    for key, name, org, typ, secs, offers, lo, hi, stages, state, langs, about in SUPPORTERS:
        person(key, name, "supporter", {"name": name, "org": org, "supType": typ, "sectors": secs, "offers": offers, "min": lo, "max": hi,
                                        "stages": stages, "state": state, "langs": langs, "about": about}, doc=("cin", "sample"))
    for email, prof in DEMO_PROFILES.items():
        r = con.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        if r:
            con.execute("INSERT OR IGNORE INTO profiles VALUES(?,?,?)", (r["id"], json.dumps(prof, ensure_ascii=False), now))
            con.execute("INSERT OR IGNORE INTO verifications(user_id,status,doc_type,doc_ref,note,submitted,reviewed) VALUES(?,?,?,?,?,?,?)",
                        (r["id"], "approved", "voucher" if email == "demo@saathi.in" else "employer", "Demo account", "", now - 9 * DAY, now - 8 * DAY))

    def ev(uid, kind, when, **p):
        con.execute("INSERT INTO events(user_id,kind,params,created) VALUES(?,?,?,?)", (uid, kind, json.dumps(p, ensure_ascii=False), when))

    biz = {e[0]: e[2] for e in ENTREPRENEURS} | {s[0]: s[2] for s in SUPPORTERS}
    for key, title, kind, goal, age, story, use, pledges, updates in FUNDS:
        total = sum(p[1] for p in pledges)
        t0 = now - age * DAY
        fid = con.execute("INSERT INTO fundraisers(user_id,title,story,use,kind,goal,status,created,reviewed) VALUES(?,?,?,?,?,?,?,?,?)",
                          (ids[key], title, story, use, kind, goal, "funded" if total >= goal else "live", t0, t0 + DAY / 2)).lastrowid
        ev(None, "fund_live", t0 + DAY / 2, id=fid, biz=biz[key], title=title, goal=goal)
        for n, (who, amt, note, ago) in enumerate(pledges, 1):
            con.execute("INSERT INTO pledges(fundraiser_id,user_id,amount,note,received,created) VALUES(?,?,?,?,?,?)",
                        (fid, ids[who], amt, note, int(ago > 8), now - ago * DAY))
            ev(None, "pledge", now - ago * DAY, id=fid, who=biz[who], biz=biz[key], amount=amt, n=n)
        if total >= goal:
            ev(None, "funded", now - pledges[-1][3] * DAY + 60, id=fid, biz=biz[key], goal=goal, n=len(pledges))
        for i, text in enumerate(updates):
            con.execute("INSERT INTO fund_updates(fundraiser_id,text,created) VALUES(?,?,?)", (fid, text, now - (7 - i * 3) * DAY))
    # One fundraiser and one question waiting for a reviewer.
    con.execute("INSERT INTO fundraisers(user_id,title,story,use,kind,goal,status,created) VALUES(?,?,?,?,?,?,'pending',?)",
                (ids["imtiaz"], "A second repair van for 40 more villages",
                 "Pumps fail when the crop needs water. Today one van covers 40 villages and people wait three days. A second van halves the wait.",
                 "Used van ₹3,50,000, tools ₹60,000", "loan", 410000, now - DAY))
    con.execute("INSERT INTO tickets(user_id,question,status,created) VALUES(?,?,'open',?)",
                (ids["john"], "Do I need an FSSAI licence to sell honey if I only bottle it and do not process it?", now - DAY / 2))
    for who, cat, lang, title, body, ago, replies, votes in FORUM:
        pid = con.execute("INSERT INTO posts(user_id,title,body,cat,lang,created) VALUES(?,?,?,?,?,?)", (ids[who], title, body, cat, lang, now - ago * DAY)).lastrowid
        for rwho, text, rago in replies:
            con.execute("INSERT INTO posts(parent_id,user_id,body,created) VALUES(?,?,?,?)", (pid, ids[rwho], text, now - rago * DAY))
        con.executemany("INSERT OR IGNORE INTO votes VALUES(?,?)", [(pid, ids[v]) for v in votes])
    spam = con.execute("INSERT INTO posts(parent_id,user_id,body,created) SELECT id,?,?,? FROM posts WHERE cat='money' LIMIT 1",
                       (ids["arjun"], "Message me for a loan with guaranteed approval in 10 minutes, small fee first.", now - DAY)).lastrowid
    con.execute("INSERT INTO reports VALUES(?,?,?)", (spam, ids["selvi"], "Asks for money up front"))
    sc = rubric(APPLICATION)
    con.execute("INSERT OR IGNORE INTO applications VALUES(?,?,?,?,?,?,?)",
                (ids["meena"], json.dumps(APPLICATION, ensure_ascii=False), "in_review", now - 2 * DAY, json.dumps(sc), json.dumps(_fallback_feedback(sc)), now))
    con.execute("INSERT OR IGNORE INTO intros(ent_id,sup_id,from_id,score,note,status,created) VALUES(?,?,?,?,?,'review',?)",
                (ids["shabnam"], ids["haat"], ids["shabnam"], 82, "We print stoles by hand in Barabanki and can supply 60 pieces a month. May I send you three samples?", now - DAY / 3))


# ---------- the 12-week program ----------
# key: (days since joining, [(sales, buyers, talked, goal for next week, blocker)])
PROGRAM = {
    "shabnam": (61, [(9000, 6, 5, 10000, "customers"), (10200, 7, 6, 11500, "price"), (11900, 9, 5, 13000, "none"), (12800, 9, 4, 14000, "making"),
                     (14600, 11, 7, 16000, "making"), (16900, 13, 6, 18500, "none"), (18200, 14, 5, 20000, "money"), (20400, 16, 6, 22500, "none")]),
    "sona": (47, [(1200, 10, 8, 1500, "papers"), (1700, 14, 9, 2000, "papers"), (2100, 17, 7, 2400, "none"), (2000, 16, 3, 2400, "making"),
                  (2700, 21, 8, 3000, "none"), (3300, 26, 9, 3700, "customers")]),
    "selvi": (33, [(78000, 5, 3, 82000, "money"), (81000, 5, 4, 88000, "money"), (86500, 6, 5, 94000, "none"), (95000, 7, 5, 102000, "time")]),
    "john": (26, [(2400, 4, 6, 3000, "customers"), (2300, 4, 2, 3000, "customers"), (3100, 6, 7, 3500, "none")]),
}
KAMLA = (37, [(2100, 14, 6, 2400, "papers"), (2400, 16, 7, 2700, "price"), (2550, 17, 4, 2900, "customers"), (3000, 20, 8, 3300, "customers"),
              (3450, 23, 6, 3800, "making")])
DEMOS = {
    "shabnam": ("Hand block-printed stoles from one village, sold direct to city buyers at ₹900",
                "Village printers get ₹120 for a stole that sells for ₹1,200 in the city. Buyers never learn who made it.",
                "16 buyers last week. 5 shops have ordered again. 9 women now earn every month.",
                "₹6 lakh for two printing tables and cloth, and an introduction to three boutiques"),
    "sona": ("Ready-to-eat millet snacks for school children, ₹10 a packet",
             "Children buy fried packets at the school gate because nothing healthier is as cheap or as easy.",
             "26 regular buyers in 6 weeks. Two schools let us sell at the gate.",
             "₹3 lakh for a roaster and packing machine, and help with packaging"),
    "john": ("Forest honey with the beekeeper’s village on every jar, ₹450",
             "Buyers cannot tell real honey from sugar syrup, so honest beekeepers are paid the same as cheats.",
             "12 beekeepers have joined. Every jar sold carries a lab test result.",
             "₹2 lakh for bottles and lab tests, and one shop in Kolkata to stock us"),
}
SHOP_ITEMS = [{"n": "Mango pickle 400 g", "p": 180, "q": 18}, {"n": "Lime pickle 400 g", "p": 170, "q": 6}, {"n": "Mixed pickle 250 g", "p": 120, "q": 22}]


def run_program(con) -> None:
    """Runs once, after run(). Uses the sample people that run() created."""
    now = time.time()
    if con.execute("SELECT 1 FROM programs").fetchone():
        return

    def join(uid, days, rows):
        t0 = now - days * DAY
        con.execute("INSERT OR IGNORE INTO programs VALUES(?,?)", (uid, t0))
        for i, (sales, buyers, talked, goal, blocker) in enumerate(rows, 1):
            con.execute("INSERT OR IGNORE INTO checkins(user_id,week,sales,buyers,talked,goal,blocker,learned,created) VALUES(?,?,?,?,?,?,?,'',?)",
                        (uid, i, sales, buyers, talked, goal, blocker, t0 + (i * 7 - 1) * DAY))

    for key, (days, rows) in PROGRAM.items():
        r = con.execute("SELECT id FROM users WHERE email=? AND sample=1", (f"{key}@sample.invalid",)).fetchone()
        if not r:
            continue
        join(r["id"], days, rows)
        if key in DEMOS:
            con.execute("INSERT OR IGNORE INTO demos VALUES(?,?,?,?,?,1,?)", (r["id"], *DEMOS[key], now - 2 * DAY))
    k = con.execute("SELECT id FROM users WHERE email='demo@saathi.in'").fetchone()
    if k:
        join(k["id"], *KAMLA)
        con.execute("INSERT OR IGNORE INTO shops VALUES(?,1,?,?)", (k["id"], json.dumps(SHOP_ITEMS), now))
        for name, place, items, ago in (("Sample buyer: Rekha", "Aminabad, Lucknow", [(0, 2)], .2), ("Sample buyer: Salim", "Aliganj, Lucknow", [(0, 1), (2, 2)], .6)):
            lines = [{"n": SHOP_ITEMS[i]["n"], "p": SHOP_ITEMS[i]["p"], "q": q} for i, q in items]
            con.execute("INSERT INTO orders(shop_id,name,phone,place,items,total,created) VALUES(?,?,?,?,?,?,?)",
                        (k["id"], name, "5550100000", place, json.dumps(lines), sum(x["p"] * x["q"] for x in lines), now - ago * DAY))


def fill_income(con) -> None:
    """Demo databases made before income was asked get it added to the sample and demo founders."""
    known = {f"{k}@sample.invalid": v for k, v in INCOME.items()} | {"demo@saathi.in": "to3"}
    for email, band in known.items():
        con.execute("UPDATE profiles SET json=json_set(json,'$.income',?) WHERE json_extract(json,'$.income') IS NULL "
                    "AND user_id=(SELECT id FROM users WHERE email=?)", (band, email))
