"""Thin wrapper around the Anthropic SDK: one place for model, effort, structured output and errors."""
import json
import logging

import anthropic

from . import config

log = logging.getLogger("saathi.llm")


class LLMUnavailable(RuntimeError):
    """Claude could not produce a usable answer (no credentials, network, refusal, truncation)."""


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
            raise LLMUnavailable("Offline mode (SAATHI_OFFLINE=1)")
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
            raise LLMUnavailable("No Claude credentials. Set ANTHROPIC_API_KEY or run `ant auth login`.") from e
        except anthropic.AuthenticationError as e:
            raise LLMUnavailable("No valid Claude credentials. Set ANTHROPIC_API_KEY or run `ant auth login`.") from e
        except anthropic.RateLimitError as e:
            raise LLMUnavailable("Claude is rate limited. Try again in a minute.") from e
        except anthropic.APIStatusError as e:
            log.error("Claude API error %s: %s", e.status_code, e.message)
            raise LLMUnavailable(f"Claude API error ({e.status_code}).") from e
        except anthropic.APIConnectionError as e:
            raise LLMUnavailable("Cannot reach the Claude API. Check the internet connection.") from e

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
