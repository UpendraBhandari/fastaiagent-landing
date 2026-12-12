"""Ask the agent one thing:   python ask.py "Refund my order 1042, please." """
import sys

from fastaiagent.guardrail import GuardrailBlockedError

from agent import agent
from shop import refunds


def answer(question: str) -> str:
    """What the customer gets back."""
    try:
        return agent.run(question).output
    except GuardrailBlockedError as block:
        return f"blocked: {block}"


if __name__ == "__main__":
    print("reply:  ", answer(sys.argv[1]))
    print("refunds:", refunds())
