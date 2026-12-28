---
title: "The January Agent Challenge, Part 2: A Support Agent That Resolves the Ticket"
seo_title: "Build an AI Support Agent in Python That Resolves Tickets"
date: Dec 29, 2026
tag: Tutorial
topics: Guardrails, Architecture
summary: Most support agents are talkers. They explain the refund policy and leave the ticket open. Week 2 of the challenge builds one that pays the refund and closes the ticket. Then comes the question that matters once an agent can act. What blocks a wrong action?
seo_description: Week 2 of the January Agent Challenge. Build an AI support agent in Python that refunds, closes the ticket and is stopped by a guardrail above a limit.
keywords: AI support agent, customer support AI agent, support and resolution agent, AI agent that resolves tickets, AI agent guardrails, tool guardrail, stop an AI agent from a wrong action, AI agent refund limit, AI agent challenge, build AI agent Python, FastAIAgent
author: Upendra Bhandari
cover: /posts/images/january-agent-challenge-part-2-support-resolution-agent-cover.jpg
hero: false
series: The January Agent Challenge
part: 2
parts: 4
---
[Week 1](/blog/january-agent-challenge-part-1-first-ai-agent/) was the warm-up. This week there is weight on the bar.

Most support agents are talkers. They explain the refund policy beautifully and leave the ticket open. This week's agent closes it. It looks up the order, pays the refund and writes down how the ticket was resolved.

An agent that can move money is a loaded bar over your chest. So this week's question is the one that matters as soon as an agent can act. ==What blocks a wrong action?==

## The job, end to end

A small shop has two tickets this morning. Both say the order arrived broken.

- Order 1042 is a kettle, paid 40 euro.
- Order 1043 is a standing desk, paid 900 euro.

The shop's rule is that a refund above 100 euro needs a person. The agent should resolve the first ticket alone and hand over the second.

## Week 2: build the AI support agent

The install is the same as in week 1, `pip install "fastaiagent[ui]"`. Save this as `desk.py`:

```python
import json

from fastaiagent import Agent, LLMClient, tool
from fastaiagent.guardrail import (
    Guardrail,
    GuardrailBlockedError,
    GuardrailPosition,
    GuardrailResult,
)

ORDERS = {
    "1042": {"item": "kettle", "paid": 40},
    "1043": {"item": "standing desk", "paid": 900},
}
REFUNDS, CLOSED = [], []


@tool
def look_up_order(order_id: str) -> dict:
    """Look up an order by its number."""
    return ORDERS[order_id]


@tool
def issue_refund(order_id: str, amount: float) -> str:
    """Pay an amount in euro back to the customer."""
    REFUNDS.append((order_id, amount))
    return f"{amount} euro refunded"


@tool
def close_ticket(order_id: str, resolution: str) -> str:
    """Close the ticket with one sentence that says how it was resolved."""
    CLOSED.append((order_id, resolution))
    return "closed"


def refund_limit(call: str) -> GuardrailResult:
    call = json.loads(call)  # the tool and the arguments the model chose
    if call["tool"] == "issue_refund" and call["arguments"]["amount"] > 100:
        return GuardrailResult(
            passed=False, message="a refund above 100 euro needs a person"
        )
    return GuardrailResult(passed=True)


agent = Agent(
    name="support_desk",
    system_prompt=(
        "You resolve support tickets for an online shop. A broken item is "
        "refunded in full. Close every ticket you resolve."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order, issue_refund, close_ticket],
    guardrails=[
        Guardrail(
            name="refund_limit",
            position=GuardrailPosition.tool_call,
            fn=refund_limit,
        )
    ],
)

for ticket in ["Order 1042 arrived broken.", "Order 1043 arrived broken."]:
    try:
        agent.run(ticket)
        print("resolved: ", CLOSED[-1])
    except GuardrailBlockedError as block:
        print("escalated:", ticket, "->", block)
print("refunds:  ", REFUNDS)
```

Three tools do the work: look up the order, pay the refund, close the ticket with one sentence. Then comes the part to read twice. `refund_limit` is not in the prompt. It is a function that sees every tool call the model wants to make before the tool runs. It says no to a refund above 100 euro.

```bash
python desk.py
```

```text
resolved:  ('1042', 'Refunded €40 in full for the broken kettle.')
escalated: Order 1043 arrived broken. -> a refund above 100 euro needs a person
refunds:   [('1042', 40.0)]
```

The kettle ticket was resolved with nobody involved. The desk ticket went to a person. `refunds` shows that no 900 euro left the shop.

## What blocks a wrong action? The safety bars

Look at the prompt again. It tells the agent to refund a broken item in full and says nothing about a limit, so the model did try to pay out 900 euro.

In a gym nobody relies on a promise to lift carefully. The rack has safety bars: steel, set at a height, there on the day your arms give out. A guardrail is that. ==A rule in a prompt is a request. A rule in code is a rule.==

The SDK keeps a record of every time the bars caught something. Start `fastaiagent ui --no-auth` and open Govern, then Guardrail Events:

![Guardrail events in the FastAIAgent local UI: the refund_limit rule blocked a tool call of the support agent, with the message that a refund above 100 euro needs a person](/posts/images/january-agent-challenge-part-2-guardrail-events.webp#800x257 "The block in the local UI: the rule, where it ran, the agent, the message and the time.")

## Your reps for week 2

1. Add a `send_replacement` tool and a ticket where a replacement is the better answer.
2. Write a second guardrail that refuses a refund for an order that was already refunded.
3. Put the 100 euro rule into the prompt as well and run it again. Whatever the model does now, leave the bars where they are.

Check in with #JanuaryAgentChallenge and a screenshot of your first blocked call.

[Week 3](/blog/january-agent-challenge-part-3-meeting-prep-agent/) is meeting prep: an agent whose answers always look right and how to check that they are.

## Questions and answers

### How do I stop an AI agent from taking a wrong action?

Put the rule in code, not only in the prompt. A tool guardrail checks each tool call after the model has chosen it and before the tool runs, so a refund above the limit is refused even when the model asks for it.

### What is a support and resolution agent?

A support agent that closes the ticket instead of only answering it. It looks up the order, takes the action the policy allows, records how the ticket was resolved and hands the rest to a person.

### What happens when a guardrail blocks a tool call?

The run stops with a `GuardrailBlockedError` that carries the rule's message. Your code decides what happens next. Here the ticket is escalated to a person and the block is listed under Guardrail Events in the local UI.
