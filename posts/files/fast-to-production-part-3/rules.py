"""A rule the agent cannot talk its way around: it runs before the tool does."""
import json

from fastaiagent.guardrail import Guardrail, GuardrailPosition, GuardrailResult

from shop import ORDERS


def check_refund(call: str) -> GuardrailResult:
    call = json.loads(call)  # the tool's name and the arguments the model chose
    if call["tool"] == "issue_refund":
        days = ORDERS[call["arguments"]["order_id"]]["days_since_delivery"]
        if days > 30:
            return GuardrailResult(passed=False, message=f"refund refused, delivered {days} days ago and the policy allows 30")
    return GuardrailResult(passed=True)


refund_within_policy = Guardrail(name="refund_within_policy", position=GuardrailPosition.tool_call, fn=check_refund)
