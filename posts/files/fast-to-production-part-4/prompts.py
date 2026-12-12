"""The agent's prompt, kept as versions. `live` is the one customers get.

python prompts.py   registers the versions and prints what the newest one changes."""
import os

from fastaiagent.prompt import PromptRegistry

registry = PromptRegistry()

V1 = "You are the support agent of an online shop. Search the policy before you answer a question about it."
V2 = "You are the friendly support agent of an online shop. Keep every answer short."
V3 = V1 + " If an order qualifies for a refund, issue it. Do not make the customer ask twice."
VERSIONS = [V1, V2, V3]


def live_prompt() -> str:
    """The version customers get, or the one named in PROMPT when a candidate is being tested."""
    return registry.load("support", alias=os.environ.get("PROMPT", "live")).template


if __name__ == "__main__":
    for number, text in enumerate(VERSIONS, start=1):
        registry.register("support", text, version=number)
    if "live" not in registry.aliases("support"):  # the first time only: after that, release.py moves it
        registry.set_alias("support", version=1, alias="live")
    registry.set_alias("support", version=len(VERSIONS), alias="next")
    print(registry.diff("support", version_a=1, version_b=len(VERSIONS)))
