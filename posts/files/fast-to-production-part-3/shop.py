"""The shop: three orders, the refunds paid out, and the two things the agent can do."""
import os

from fastaiagent import tool

ORDERS = {
    "1042": {"item": "kettle", "total": 120.0, "days_since_delivery": 12, "email": "ana@example.com"},
    "1043": {"item": "standing desk", "total": 900.0, "days_since_delivery": 45, "email": "ben@example.com"},
    "1044": {"item": "sofa", "total": 800.0, "days_since_delivery": 5, "email": "cara@example.com"},
}
LEDGER = "refunds.txt"  # every refund that was really paid out, one per line


def refunds() -> list[str]:
    return open(LEDGER).read().splitlines() if os.path.exists(LEDGER) else []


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


@tool(name="issue_refund", description="Refund an amount in euro for an order.")
def issue_refund(order_id: str, amount: float) -> str:
    receipt = pay_out(order_id, amount)
    if os.environ.get("PULL_THE_PLUG"):  # for the test on this page: the machine dies right after the money left
        os._exit(1)
    return receipt
