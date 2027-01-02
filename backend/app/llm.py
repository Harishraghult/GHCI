"""Thin wrapper around the Anthropic SDK: one place for model, effort, structured output and errors."""
import json
import logging

import anthropic

from . import config

log = logging.getLogger("saathi.llm")


NOT_CONNECTED = "The AI helper is not connected right now. Everything else still works."
TRY_AGAIN = "The AI helper could not finish this. Please try again in a minute."


class LLMUnavailable(RuntimeError):
    """Claude could not produce a usable answer (no credentials, network, refusal, truncation).
    The message is for the person using the app, so it never names keys or settings; the cause goes to the log."""

    def __init__(self, cause: str, message: str = TRY_AGAIN):
        super().__init__(message)
        log.warning("Claude unavailable: %s", cause)


class LLM:
    def __init__(self, model: str = config.MODEL):
        self.model = model
        self._client: anthropic.Anthropic | None = None

    @property
    def client(self) -> anthropic.Anthropic:
        # Zero-arg client: uses ANTHROPIC_API_KEY, or an `ant auth login` profile.
        if self._client is None:
            self._client = anthropic.Anthropic()
        return self._client

    def ready(self) -> bool:
        """False when offline mode is on, or when there is no key and no `ant auth login` profile to call Claude with.
        The app then hides the buttons that only Claude can answer."""
        if config.OFFLINE:
            return False
        try:
            return any(getattr(self.client, k, None) for k in ("api_key", "auth_token", "credentials", "_token_cache"))
        except Exception as e:  # a broken profile file must not stop the app from starting
            log.warning("Claude credentials could not be read: %s", type(e).__name__)
            return False

    def json(
        self,
        *,
        system: str,
        messages: list[dict],
        schema: dict,
        effort: str = "medium",
        max_tokens: int = 16000,
    ) -> dict:
        """Call Claude and return JSON that is guaranteed to match `schema`."""
        if config.OFFLINE:
            raise LLMUnavailable("offline mode (SAATHI_OFFLINE=1)", NOT_CONNECTED)
        try:
            resp = self.client.beta.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=messages,
                output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
                # If a safety classifier declines, the API re-runs the request on a fallback model.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except TypeError as e:
            # The SDK raises TypeError when it finds no API key or `ant auth login` profile at all.
            if "authentication" not in str(e).lower():
                raise
            raise LLMUnavailable("no credentials: set ANTHROPIC_API_KEY or run `ant auth login`", NOT_CONNECTED) from e
        except anthropic.AuthenticationError as e:
            raise LLMUnavailable("the key was refused: check ANTHROPIC_API_KEY", NOT_CONNECTED) from e
        except anthropic.RateLimitError as e:
            raise LLMUnavailable("rate limited") from e
        except anthropic.APIStatusError as e:
            log.error("Claude API error %s: %s", e.status_code, e.message)
            raise LLMUnavailable(f"Claude API error ({e.status_code}).") from e
        except anthropic.APIConnectionError as e:
            raise LLMUnavailable("no connection to the API", NOT_CONNECTED) from e

        if resp.stop_reason == "refusal":
            raise LLMUnavailable("The model declined this request.")
        if resp.stop_reason == "max_tokens":
            raise LLMUnavailable("The answer was cut off (max_tokens).")
        text = next((b.text for b in resp.content if b.type == "text"), None)
        if text is None:
            raise LLMUnavailable("Empty response from the model.")
        log.info("claude %s in=%s out=%s", resp.model, resp.usage.input_tokens, resp.usage.output_tokens)
        return json.loads(text)


llm = LLM()
