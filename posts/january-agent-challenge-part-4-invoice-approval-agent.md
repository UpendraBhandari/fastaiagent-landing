---
title: "The January Agent Challenge, Part 4: An Invoice Agent That Waits for a Human"
seo_title: "Human-in-the-Loop AI Agent in Python: Invoice Approval"
date: Dec 29, 2026
tag: Tutorial
topics: HITL, Architecture
summary: Week 4. The January crowd has gone home, so if you are reading this you are already ahead. The last agent pays invoices. At 180 euro that is fine. At 12,400 euro somebody has to put their name on it, which is this week's question. Who approved it?
seo_description: Week 4 of the January Agent Challenge. Build an invoice approval AI agent in Python that pauses for a human above a limit and records who approved.
keywords: human-in-the-loop AI agent, AI agent human approval, invoice approval AI agent, accounts payable AI agent, AI agent approval workflow, pause and resume an AI agent, AI agent checkpoint, who approved an AI agent action, AI agent challenge, build AI agent Python, FastAIAgent
author: Upendra Bhandari
cover: /posts/images/january-agent-challenge-part-4-invoice-approval-agent-cover.jpg
hero: false
series: The January Agent Challenge
part: 4
parts: 4
---
Week 4. The January crowd has gone home, so if you are reading this you are already ahead. (Weeks [1](/blog/january-agent-challenge-part-1-first-ai-agent/), [2](/blog/january-agent-challenge-part-2-support-resolution-agent/) and [3](/blog/january-agent-challenge-part-3-meeting-prep-agent/) are here.)

The last agent pays invoices. It reads the invoice, checks the amount against the purchase order and pays. At 180 euro that is fine. At 12,400 euro somebody has to put their name on it, which is this week's question. ==Who approved it?==

## The job, end to end

Two invoices came in.

- INV-17 from Paper & Co, 180 euro, against purchase order PO-88.
- INV-18 from Steel Works, 12,400 euro, against purchase order PO-91.

The rule is that above 1,000 euro a manager decides. The agent pays the first one by itself. For the second it does all the checking, then stops and waits, for a minute or for the weekend.

## Week 4: build the invoice approval agent

The install is the same, `pip install "fastaiagent[ui]"`. Save this as `pay.py`:

```python
import sys

from fastaiagent import Agent, LLMClient, SQLiteCheckpointer, interrupt, tool

INVOICES = {
    "INV-17": {"vendor": "Paper & Co", "amount": 180.0, "purchase_order": "PO-88"},
    "INV-18": {"vendor": "Steel Works", "amount": 12400.0, "purchase_order": "PO-91"},
}
PURCHASE_ORDERS = {"PO-88": 180.0, "PO-91": 12400.0}  # what was agreed with the vendor


@tool
def read_invoice(invoice_id: str) -> dict:
    """Read an invoice: the vendor, the amount in euro and its purchase order."""
    return INVOICES[invoice_id]


@tool
def agreed_amount(purchase_order: str) -> float:
    """The amount in euro that was agreed on a purchase order."""
    return PURCHASE_ORDERS[purchase_order]


@tool(
    name="pay_invoice",
    description="Pay an invoice in euro. Above 1000 euro this tool asks a manager first.",
)
def pay_invoice(invoice_id: str, amount: float) -> str:
    if amount > 1000:
        decision = interrupt(
            reason="manager_approval",
            context={"invoice": invoice_id, "amount": amount},
        )
        if not decision.approved:
            return f"{invoice_id} was not approved"
    with open("paid.txt", "a") as ledger:
        ledger.write(f"{invoice_id}: {amount:.0f} euro\n")
    return f"{invoice_id} paid"


agent = Agent(
    name="invoice_desk",
    system_prompt=(
        "You pay invoices. Read the invoice, check that its amount matches "
        "the purchase order, then pay it. One sentence of plain text."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[read_invoice, agreed_amount, pay_invoice],
    checkpointer=SQLiteCheckpointer(),
)

if __name__ == "__main__":
    invoice = sys.argv[1]
    result = agent.run(f"Pay invoice {invoice}.", execution_id=invoice)
    if result.status == "paused":
        waiting = result.pending_interrupt
        print("waiting for:", waiting["reason"], waiting["context"])
    else:
        print("agent:", result.output)
```

Two lines carry the week. `interrupt(...)` inside `pay_invoice` stops the run at that point and saves it, together with what the manager has to see. `checkpointer=SQLiteCheckpointer()` is where the stopped run is kept, on disk, so it survives a closed terminal and a restart.

```bash
python pay.py INV-17
python pay.py INV-18
cat paid.txt
```

```text
agent: Invoice INV-17 for Paper & Co was paid for €180; the amount matched
       purchase order PO-88.
waiting for: manager_approval {'invoice': 'INV-18', 'amount': 12400.0}
INV-17: 180 euro
```

The small invoice is paid. The large one is checked and waiting. The program has exited. Nothing is running.

## Who approved it? The spotter

In the gym you do not try a personal best alone. Somebody stands behind the bar and the lift happens when they say so. Start the local UI and give it the agent, so that it can finish the run:

```bash
fastaiagent ui --agent pay.py:agent
```

The first time it asks you to set a username and password. Sign in, go to Govern, then Approvals and open INV-18. You see the invoice and the amount as they were when the agent stopped. Write a reason and press Approve.

![An approved run in the FastAIAgent local UI: the invoice agent's payment was approved by the signed-in user, with the time, the reason, the final output and the paused and resumed runs](/posts/images/january-agent-challenge-part-4-approval-record.webp#800x381 "The record after the approval: who, when and why, plus the run that paused and resumed.")

The run continues from the tool call where it stopped, pays and finishes. `paid.txt` now has a second line, `INV-18: 12400 euro`. The record says who approved, when and why.

## Your reps for week 4

1. Run INV-18 again in a fresh folder and press Reject. Check that `paid.txt` has one line.
2. Add an invoice whose amount does not match its purchase order and see what the agent does before anyone is asked.
3. Add a second level: above 50,000 euro, two people.

Check in with #JanuaryAgentChallenge and your approval record.

## You finished January

Four agents: one you can explain, one that cannot overpay, one you can check and one that waits for a signature. ==The agent was never the hard part. The engineering around it is.== You have now done that part four times, with one install. Most resolutions ended in week two.

For one agent taken all the way to production, read [Fast to Production](/blog/fast-to-production-part-1-production-ready-ai-agent/).

## Questions and answers

### How do I add human approval to an AI agent?

Call `interrupt()` inside the tool that needs a decision and give the agent a checkpointer. The run stops at that line and is saved. When a person approves, the run continues from that tool call with the decision.

### What happens to a paused AI agent run if the program stops?

Nothing is lost. The checkpointer keeps the paused run on disk with its state, so it can be approved and resumed later from another process, after a restart or the next day.

### How do I know who approved an AI agent's action?

Approve it in the local UI while signed in. The run's page then shows the user who decided, the time and the reason they wrote, next to the run that paused and the run that resumed.
