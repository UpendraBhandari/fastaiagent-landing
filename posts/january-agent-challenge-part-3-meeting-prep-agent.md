---
title: "The January Agent Challenge, Part 3: A Meeting Prep Agent You Can Check"
seo_title: "Build a Meeting Prep AI Agent in Python and Evaluate It"
date: Dec 29, 2026
tag: Tutorial
topics: Evaluation, Architecture
summary: Week 3 is where gym memberships go quiet. It is also the most useful agent of the challenge, because you will use it yourself. It writes the brief before a customer call from your notes and open tickets. A brief always looks right, so this week's question is whether it is.
seo_description: Week 3 of the January Agent Challenge. Build a meeting prep AI agent in Python with document search and structured output, then check it with an eval.
keywords: meeting prep AI agent, AI agent for meeting preparation, customer call brief AI, AI agent structured output, Pydantic output AI agent, AI agent document search, how to evaluate an AI agent, AI agent evals, AI agent challenge, build AI agent Python, FastAIAgent
author: Upendra Bhandari
cover: /posts/images/january-agent-challenge-part-3-meeting-prep-agent-cover.jpg
hero: false
series: The January Agent Challenge
part: 3
parts: 4
---
Week 3 is where gym memberships go quiet. The novelty is gone and nobody is watching. It is also the most useful agent of the challenge, because you will use it yourself. ([Week 1](/blog/january-agent-challenge-part-1-first-ai-agent/) and [week 2](/blog/january-agent-challenge-part-2-support-resolution-agent/) are here.)

Ten minutes before a customer call you are searching old notes for what was promised and which tickets are still open. This week's agent writes that brief for you.

A brief has a problem the first two agents did not have. It always looks right: tidy sections, confident sentences, a ticket number here and there. So this week's question is ==is the answer right?==

## The job, end to end

Tomorrow you have a call with a customer, Lumen Cycles. You have three notes from earlier calls and two open support tickets. The agent searches the notes, reads the tickets and returns a brief with the same six sections every time.

## Week 3: build the meeting prep agent

The install is the same, `pip install "fastaiagent[ui]"`. Save this as `prep.py`:

```python
import re

from pydantic import BaseModel

from fastaiagent import Agent, LLMClient, LocalKB, tool
from fastaiagent.eval import Scorer, ScorerResult, evaluate

notes = LocalKB(name="notes", search_type="keyword", persist=False)
notes.add(
    "Oct 2 kickoff with Lumen Cycles. 40 users on the Team plan. "
    "Renewal is on Feb 1."
)
notes.add(
    "Nov 12 call with Lumen Cycles. Maria is unhappy about the export bug. "
    "We promised a fix by Dec 15."
)
notes.add(
    "Dec 3 call with Lumen Cycles. Maria wants single sign-on before she "
    "adds 200 users."
)
TICKETS = {
    "Lumen Cycles": [
        "#481 CSV export drops rows, open since Nov 10",
        "#502 single sign-on setup, open",
    ]
}


@tool
def open_tickets(customer: str) -> list[str]:
    """The support tickets this customer still has open."""
    return TICKETS[customer]


class Brief(BaseModel, extra="forbid"):
    customer: str
    renewal: str
    what_they_want: list[str]
    what_we_promised: list[str]
    open_tickets: list[str]
    questions_to_ask: list[str]


agent = Agent(
    name="meeting_prep",
    system_prompt=(
        "Prepare a brief for a customer call. Search the notes and read the "
        "open tickets. Use only what you find there."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[notes.as_tool(), open_tickets],
    output_type=Brief,
)


@Scorer.code("only_real_tickets")
def only_real_tickets(input, output, expected=None):
    """Every ticket number in the brief has to be a ticket that exists."""
    real = set(re.findall(r"#\d+", str(TICKETS)))
    named = set(re.findall(r"#\d+", output))
    ok = bool(named) and named <= real
    return ScorerResult(
        score=1.0 if ok else 0.0, passed=ok, reason=f"tickets named: {sorted(named)}"
    )


if __name__ == "__main__":
    ask = "Prepare me for tomorrow's call with Lumen Cycles."
    for field, value in agent.run(ask).parsed.model_dump().items():
        print(f"{field}: {value}")
    results = evaluate(
        agent_fn=agent.run,
        dataset=[{"input": ask, "expected": ticket} for ticket in ("#481", "#502")],
        scorers=["contains", only_real_tickets],
    )
    print(results.summary())
```

Three things are new. `LocalKB` holds the notes and `notes.as_tool()` lets the agent search them. `output_type=Brief` makes the agent answer in the shape of that class, so every brief has the same sections (`extra="forbid"` is what OpenAI asks of such a class). The last block is the check.

```bash
python prep.py
```

```text
customer: Lumen Cycles
renewal: February 1
what_they_want: ['Maria wants single sign-on set up before adding 200 users.',
  'Maria is unhappy about the CSV export bug, which drops rows.']
what_we_promised: ['We promised a fix for the export bug by December 15.']
open_tickets: ['#481 — CSV export drops rows (open since November 10).',
  '#502 — Single sign-on setup.']
questions_to_ask: ['Is single sign-on still a prerequisite to adding 200 users?',
  'Has the export issue been resolved to your satisfaction?',
  'Are there any remaining needs or blockers for the single sign-on setup?']
Evaluation Results
==================================================
contains: avg=1.00 pass_rate=100% (2 scored)
only_real_tickets: avg=1.00 pass_rate=100% (2 scored)
cases: 2 passed, 0 failed, 0 errored (pass_rate=100%)
```

## Is the answer right? The form check

It reads well. So does every brief. In the gym a lift that feels right proves nothing, which is why there are mirrors. An eval is the mirror: a small set of checks you run again after every change.

This one has two. `contains` checks that each open ticket is named in the brief. `only_real_tickets` is a few lines of your own Python and checks the other direction: every ticket number in the brief has to be a ticket that exists, so an invented one fails. The last three lines of the output are the result.

The run is kept in the local UI too. Start `fastaiagent ui --no-auth` and open Evaluate, then Eval Runs:

![An eval run in the FastAIAgent local UI: two cases for the meeting prep agent, both passed by the contains scorer and by the custom only_real_tickets scorer](/posts/images/january-agent-challenge-part-3-eval-run.webp#800x483 "The eval run in the local UI: each case, what was expected and what each check said.")

## Your reps for week 3

1. Add a check that the brief names the renewal date. In one of my runs the model wrote "February 1" where the note says "Feb 1" and a check for "Feb 1" failed. The brief was right and the test was wrong. Decide which of the two you fix.
2. Ask for a shorter brief in the prompt and run the checks again. Did a ticket drop out?
3. Add a second customer with its own notes and make sure the two never mix.

Check in with #JanuaryAgentChallenge and your eval result, pass or fail.

[Week 4](/blog/january-agent-challenge-part-4-invoice-approval-agent/) is the heavy one: an agent that pays invoices and waits for a human.

## Questions and answers

### How do I know if an AI agent's answer is right?

Not by reading it. Write an eval: a few inputs with the facts a right answer has to contain, plus checks in code for what it must never do. Run it after every change.

### What is a meeting prep agent?

An agent that prepares the brief for a call. It searches your notes, reads the open tickets and returns the same sections every time: the renewal date, what the customer wants, what was promised, the open tickets and the questions to ask.

### What is structured output in an AI agent?

The agent answers in a shape you define instead of free text. With FastAIAgent you pass a Pydantic class as `output_type` and read the result from `result.parsed`.
