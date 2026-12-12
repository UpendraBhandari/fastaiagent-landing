"""Ask the agent one thing:   python ask.py "Refund my order 1042, please." """
import sys

from fastaiagent.guardrail import GuardrailBlockedError

from agent import agent
from shop import refunds


def answer(question: str, run_id: str | None = None) -> str:
    """What the customer gets back."""
    try:
        reply = agent.run(question, execution_id=run_id)
    except GuardrailBlockedError as block:
        return f"blocked: {block}"
    if reply.status == "paused":
        return f"waiting for {reply.pending_interrupt['reason']}"
    return reply.output


if __name__ == "__main__":
    print("reply:  ", answer(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
    print("refunds:", refunds())
