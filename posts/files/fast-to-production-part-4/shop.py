"""The shop: three orders, the refunds paid out, and the two things the agent can do."""
import os

from fastaiagent import idempotent, interrupt, tool

ORDERS = {
    "1042": {"item": "kettle", "total": 120.0, "days_since_delivery": 12, "email": "ana@example.com"},
    "1043": {"item": "standing desk", "total": 900.0, "days_since_delivery": 45, "email": "ben@example.com"},
    "1044": {"item": "sofa", "total": 800.0, "days_since_delivery": 5, "email": "cara@example.com"},
}
LEDGER = os.environ.get("LEDGER", "refunds.txt")  # every refund that was really paid out, one per line


def refunds() -> list[str]:
    return open(LEDGER).read().splitlines() if os.path.exists(LEDGER) else []


@idempotent
def pay_out(order_id: str, amount: float) -> str:
    """The call to the payment provider. This is where the money leaves."""
    with open(LEDGER, "a") as ledger:
        ledger.write(f"{amount:.0f} euro for order {order_id}\n")
    return f"{amount:.0f} euro refunded for order {order_id}"


@tool(name="look_up_order", description="Look up an order by its four-digit number.")
def look_up_order(order_id: str) -> dict:
    if order_id not in ORDERS:
        raise ValueError(f"no order {order_id}")
    return ORDERS[order_id]


@tool(name="issue_refund", description="Refund an amount in euro for an order. Above 500 euro this tool asks a manager first.")
def issue_refund(order_id: str, amount: float) -> str:
    days = ORDERS[order_id]["days_since_delivery"]
    if days > 30:
        return f"refund refused: order {order_id} was delivered {days} days ago and the policy allows 30"
    if amount > 500:
        decision = interrupt(reason="manager_approval", context={"order_id": order_id, "amount": amount})
        if not decision.approved:
            return f"the refund for order {order_id} was not approved"
    return pay_out(order_id, amount)
