"""Request bodies. Field names match the frontend's state so it can post its objects as-is."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Lang = Literal["en", "hi", "ta", "te", "kn", "mr", "gu"]
View = Literal["home", "ask", "capital", "paperwork", "network", "mentors", "grow", "setup"]


SAFE = ConfigDict(extra="ignore", str_max_length=8000, allow_inf_nan=False)  # nothing unbounded reaches the model


def _blank(cls, v, info):
    """A number the person has not filled in yet arrives as "". It counts as not given, never as an error."""
    return cls.model_fields[info.field_name].default if v in ("", None) else v


class Profile(BaseModel):
    model_config = SAFE
    name: str = "Founder"
    bizName: str = "My business"
    track: Literal["new", "existing"] = "new"
    idea: str = ""
    vision: str = ""
    sector: str = "food"
    state: str = "Uttar Pradesh"
    city: str = ""
    gender: str = "female"
    category: str = "General"
    age: int = 30
    loan: int = 0
    turnover: int = 0
    invest: int = 0
    area: str = ""
    outside: bool = False
    premises: bool = False
    skills: list[str] = Field(default_factory=list)
    needs: list[str] = Field(default_factory=list)
    hours: int = 20
    langs: list[str] = Field(default_factory=lambda: ["hi"])
    stage: Literal["idea", "early", "revenue", "growth"] = "idea"
    dpiit: bool = False
    problem: str = ""
    savings: int = 0
    monthlySales: int = 0

    _unfilled = field_validator("age", "loan", "turnover", "invest", "hours", "savings", "monthlySales", mode="before")(classmethod(_blank))


class Numbers(BaseModel):
    model_config = SAFE
    price: float = 0
    cost: float = 0
    units: float = 0
    fixed: float = 0
    cap: float = 0
    reach: float = 0
    rate: float = 0
    freq: float = 0

    _unfilled = field_validator("*", mode="before")(classmethod(_blank))


class Turn(BaseModel):
    model_config = SAFE
    role: Literal["user", "assistant"]
    content: str


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    lang: Lang = "en"
    profile: Profile = Field(default_factory=Profile)
    numbers: Numbers = Field(default_factory=Numbers)
    done: list[str] = Field(default_factory=list, max_length=200)
    history: list[Turn] = Field(default_factory=list, max_length=60)


class FounderContext(BaseModel):
    lang: Lang = "en"
    profile: Profile = Field(default_factory=Profile)
    numbers: Numbers = Field(default_factory=Numbers)
    done: list[str] = Field(default_factory=list)


class PlanRequest(FounderContext):
    kind: Literal["plan", "pitch", "grant"] = "plan"
    sales_recorded: float = 0
    shortlist: list[str] = Field(default_factory=list)
    scheme: str = Field(default="", max_length=40)
    facts: str = Field(default="", max_length=6000)


class BriefRequest(FounderContext):
    mentor: str
    slot: str = ""
    questions: list[str] = Field(default_factory=list)


class MatchRequest(BaseModel):
    profile: Profile = Field(default_factory=Profile)
    kind: Literal["cofounder", "mentor", "investor"] = "cofounder"
