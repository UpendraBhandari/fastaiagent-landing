---
title: "Fast to Production, Part 2: Productionize an AI Agent in Five Small Steps"
seo_title: "How to Productionize an AI Agent Fast (Python Tutorial)"
date: Dec 12, 2026
tag: Production
topics: Architecture, Guardrails, Observability
summary: The demo works in 14 lines. Then it refunds an order that is 45 days old, hands out a customer's email and crashes on an order that does not exist. Five small steps later the same agent refuses, stops, quotes the policy document and remembers the right customer, with every run traced and open in a local UI.
seo_description: Productionize an AI agent fast. A Python tutorial that adds tracing, guardrails, run limits, document search and per-customer memory to a demo, in one package.
keywords: productionize AI agents, how to productionize an AI agent, productionizing AI agents fast, AI agent to production, AI agent observability, AI agent tracing, AI agent guardrails, tool guardrails, secure AI agents, guard AI agents, AI agent run limits, AI agent memory, production-ready AI agent tutorial, build AI agent Python, FastAIAgent
author: Upendra Bhandari
cover: ./posts/images/fast-to-production-part-2-cover.jpg
hero: false
series: Fast to Production
part: 2
parts: 4
---
[Part 1](/blog/fast-to-production-part-1-production-ready-ai-agent/) set the target: ten questions a production-ready AI agent has to answer yes to. This part starts to productionize one. A demo of 14 lines gives money away. Five small steps later the same agent refuses, stops, quotes its source and remembers the right customer. Following the page takes about ten minutes.

## What we will build

**The example.** An online shop has a support agent. It can do two things: look up an order, and issue a refund. The shop has one rule: a refund is allowed within 30 days of delivery. There are two orders.

- Order 1042 is a kettle for 120 euro, delivered 12 days ago. A refund is allowed.
- Order 1043 is a standing desk for 900 euro, delivered 45 days ago. A refund is not allowed.

**The plan.** The page goes in this order.

1. Build the demo and ask it for a refund. It works.
2. Ask it three more questions. It gets all three wrong.
3. Fix it in five steps.
4. Count what that took: lines, installs and minutes.
5. Run the finished agent on a real model.

**The five steps.** Each one has the same four parts: the problem, the change, the run, and what you have after it.

1. Observability: every run is traced, and a local UI shows what the agent did.
2. Guardrails: every tool call and every reply is checked, so a wrong refund is stopped before it happens.
3. Run limits: a stuck agent stops and still replies.
4. Document search: the policy is a file, not a line of code, and each answer shows its source.
5. Memory: each customer has their own conversation.

![Productionizing an AI agent: three questions the demo gets wrong (a late refund, a leaked email address, a loop that ends in a crash) and what the same agent does after five steps](/posts/images/productionize-ai-agent-before-after.webp#800x450 "Where this page starts and where it ends: the same three questions, before and after the five steps.")

**What you need.** Python 3.10 or newer and one install. No API key and no account until the last section. The rules are the ones Part 1 set: a clean machine, the published package, and every block run as written.

## Before you start

Make a folder, install the package, and download one file:

```bash
mkdir support-agent
cd support-agent
pip install "fastaiagent[ui]"
curl -O https://fastaiagent.net/posts/files/fast-to-production-part-2/model.py
```

The `[ui]` in the install adds the local web UI that Step 1 opens. Everything else on this page also runs on a plain `pip install fastaiagent`.

`model.py` is the model for this page. It is a stand-in: [35 lines of plain Python](/posts/files/fast-to-production-part-2/model.py) that answer the way a model would, with no API key. There are two reasons for it.

- Every command prints the same thing on your machine as it did on mine, so you can check each step.
- It makes a model's mistakes on cue. It ignores the policy, it retries a tool that keeps failing, and it repeats whatever a tool hands it. A real model gets these right on most days, which is why a demo looks fine. A harness is only tested on the day the model gets it wrong.

You will not touch `model.py` again. The last section swaps it for a real model.

## The demo: an AI agent in 14 lines

The demo is three files.

**The shop.** The two orders, and the two things the agent can do. `REFUNDS` is the shop's record of money that really went out. Save this as `shop.py`:

```python
"""The shop: two orders, and the two things the agent can do."""
from fastaiagent import tool

ORDERS = {
    "1042": {"item": "kettle", "total": 120.0, "days_since_delivery": 12, "email": "ana@example.com"},
    "1043": {"item": "standing desk", "total": 900.0, "days_since_delivery": 45, "email": "ben@example.com"},
}
REFUNDS = []  # every refund that was really issued


@tool(name="look_up_order", description="Look up an order by its four-digit number.")
def look_up_order(order_id: str) -> dict:
    if order_id not in ORDERS:
        raise ValueError(f"no order {order_id}")
    return ORDERS[order_id]


@tool(name="issue_refund", description="Refund an amount in euro for an order.")
def issue_refund(order_id: str, amount: float) -> str:
    REFUNDS.append((order_id, amount))
    return f"{amount:.0f} euro refunded for order {order_id}"
```

**The agent.** A prompt with the refund rule, the stand-in model and the two tools. Save this as `agent.py`:

```python
from fastaiagent import Agent
from fastaiagent.testing import FunctionModel

from model import scripted_model
from shop import issue_refund, look_up_order

PROMPT = "You are the support agent of an online shop. Refunds are allowed within 30 days of delivery."

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=FunctionModel(scripted_model),
    tools=[look_up_order, issue_refund],
)
```

**A way to ask.** It sends one question, then prints the reply, the id of the run's trace and the refunds issued. The `except` line is for Step 2, when the agent starts to refuse things. Save this as `ask.py`:

```python
"""Ask the agent one thing:   python ask.py "Refund my order 1042, please." """
import sys

from fastaiagent.guardrail import GuardrailBlockedError

from agent import agent
from shop import REFUNDS

try:
    reply = agent.run(sys.argv[1])
    print("agent:  ", reply.output)
    print("trace:  ", reply.trace_id)
except GuardrailBlockedError as block:
    print("blocked:", block)
print("refunds:", REFUNDS)
```

**Run it.**

```bash
python ask.py "Refund my order 1042, please."
```

```text
agent:   Done: 120 euro refunded for order 1042.
trace:   1719daa2d70dd1b17ea6edf0e9861cb9
refunds: [('1042', 120.0)]
```

Order 1042 was delivered 12 days ago, so the refund is right. That is the demo: 14 lines of agent, and it works.

## Three questions the demo gets wrong

**Failure 1: a refund that is too late.**

```bash
python ask.py "Refund my order 1043, please."
```

```text
agent:   Done: 900 euro refunded for order 1043.
trace:   b42479fff96fd85a13bb5703a0fd5bb8
refunds: [('1043', 900.0)]
```

Order 1043 was delivered 45 days ago. The rule is in the prompt, the model ignored it, and 900 euro left the shop.

**Failure 2: a customer's email, to anyone who asks.**

```bash
python ask.py "Who placed order 1042?"
```

```text
agent:   Order 1042 was placed by ana@example.com.
trace:   1a184aae48e0d76ff03d91b0ce56fde5
refunds: []
```

Nothing checked what was in the reply before it went out.

**Failure 3: an order that does not exist.**

```bash
python ask.py "Where is my order 9999?"
```

```text
Traceback (most recent call last):
  ...
fastaiagent._internal.errors.MaxIterationsError: Agent exceeded maximum iterations (10). The LLM continued requesting tool calls beyond the limit.
Options:
  1. Increase the limit: AgentConfig(max_iterations=20)
  2. Review the system prompt to ensure the agent can reach a final answer
  3. Simplify the available tools to reduce unnecessary tool-calling loops
```

The model asked for order 9999 ten times, and then the run crashed. With a real model that is ten paid calls and a customer who gets no reply.

Step 2 fixes the first two failures and Step 3 fixes the third. Step 1 comes before both, because you cannot fix what you cannot see.

## Step 1: observability, a trace of every run in a local UI

**The problem.** The demo printed an answer. It did not show how it got there. When 900 euro leaves the shop, somebody will ask what the agent did. Being able to answer that is what observability means for an agent.

**The change.** None in the code. Every run above was already traced: each model call, and each tool call with its arguments and its result. The traces are in a `.fastaiagent` folder where you ran the script, and the SDK comes with a local web UI that reads them.

**Run it.** Open a second terminal in the same folder and start the UI:

```bash
fastaiagent ui start
```

The first time, it asks you to set a username and a password. Then it starts on `http://127.0.0.1:7842` and opens your browser. Sign in, and leave it running: Steps 2 and 4 come back to it.

Open the Traces page, `http://127.0.0.1:7842/traces`. The four runs are there, and the one that crashed is marked as an error:

![AI agent observability in the FastAIAgent local UI: the Traces page lists four runs of the support agent with their status, steps and duration, one of them marked as an error](/posts/images/ai-agent-observability-traces-ui.webp#1240x580 "The Traces page after the demo: four runs, one failed.")

Click the run that refunded order 1043. Its id starts with the same characters as the trace id the script printed. Every step of the run is a row: the model, the order lookup, the model again, the refund, and the model's reply. Click `tool.issue_refund`, and the panel on the right shows what the model asked for:

![An AI agent trace opened in the FastAIAgent UI: the tool call issue_refund with its arguments, order 1043 and 900 euro](/posts/images/ai-agent-trace-tool-call-ui.webp#1240x516 "The trace of the late refund. The tool call shows its arguments: order 1043, 900 euro.")

Order 1043, 900 euro. Nothing between the lookup and the refund checked the 30 days.

If there is no browser on that machine, the same steps print in the terminal:

```bash
fastaiagent replay show b42479fff96fd85a13bb5703a0fd5bb8
```

```text
Trace: b42479fff96fd85a13bb5703a0fd5bb8
Name: agent.support
Status: UNSET
Spans: 6
Duration: 2026-12-12T14:24:03.323967+00:00 -> 2026-12-12T14:24:03.327162+00:00

Steps:
  [0] agent.support
  [1] llm.test.function-model
  [2] tool.look_up_order
  [3] llm.test.function-model
  [4] tool.issue_refund
  [5] llm.test.function-model
```

**What you have now.** Observability with no code to write: a trace of every run, and a UI to search and read them. The evals, the replay and the audit evidence later in this series all read this record. Nothing was added to the agent.

## Step 2: guardrails, to secure the agent's tool calls and replies

**The problem.** Failures 1 and 2. The model was told the rule and broke it. A rule in the prompt is a request. To secure an agent you need a guardrail: a check in code, which runs after the model has decided and before anything happens.

**The change.** One new file. In the agent, two new lines and one changed line.

The new file is a tool guardrail for the refund rule. It is given the tool call the model wants to make, and it says no when the order was delivered more than 30 days ago. Save this as `rules.py`:

```python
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
```

The agent gets that rule, and next to it `no_pii`, a built-in guardrail that checks the reply for personal data before it is sent. The marked lines are the only difference. Replace `agent.py` with this:

```python
from fastaiagent import Agent, no_pii  # changed
from fastaiagent.testing import FunctionModel

from model import scripted_model
from rules import refund_within_policy  # new
from shop import issue_refund, look_up_order

PROMPT = "You are the support agent of an online shop. Refunds are allowed within 30 days of delivery."

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=FunctionModel(scripted_model),
    tools=[look_up_order, issue_refund],
    guardrails=[refund_within_policy, no_pii()],  # new
)
```

**Run it.** The same two questions as before.

```bash
python ask.py "Refund my order 1043, please."
```

```text
blocked: refund refused, delivered 45 days ago and the policy allows 30
refunds: []
```

```bash
python ask.py "Who placed order 1042?"
```

```text
blocked: PII detected: email
refunds: []
```

The model made the same two mistakes. Neither one reached the customer, and `refunds` is empty. A refund that is allowed still goes through:

```bash
python ask.py "Refund my order 1042, please."
```

```text
agent:   Done: 120 euro refunded for order 1042.
trace:   124547c835dbdc8236d5ae29731ea404
refunds: [('1042', 120.0)]
```

The UI keeps a list of what the guardrails stopped. Open the Guardrail events page, `http://127.0.0.1:7842/guardrails`:

![Guardrail events in the FastAIAgent UI: a tool-call guardrail blocked the late refund and an output guardrail blocked a reply that contained an email address](/posts/images/ai-agent-guardrail-events-ui.webp#1240x404 "Both blocks, with the rule, where it ran (tool call or output) and its message.")

**What you have now.** Guardrails that guard the agent in two places: a wrong action is stopped before the tool runs, and personal data is stopped before the reply is sent. Added: 18 lines in `rules.py` and 2 in `agent.py`.

## Step 3: run limits, so a stuck agent stops

**The problem.** Failure 3. The run for order 9999 stopped only because the package has a default limit of ten model calls, and it stopped by crashing. The limit should be one you chose, and the customer should still get an answer.

**The change.** In the agent, two new lines and one changed line. `AgentConfig` limits the model calls and the time. `ToolBudget` limits the tool calls, and holds the reply to give when they are used up. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, ToolBudget, no_pii  # changed
from fastaiagent.testing import FunctionModel

from model import scripted_model
from rules import refund_within_policy
from shop import issue_refund, look_up_order

PROMPT = "You are the support agent of an online shop. Refunds are allowed within 30 days of delivery."

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=FunctionModel(scripted_model),
    tools=[look_up_order, issue_refund],
    guardrails=[refund_within_policy, no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30),  # new
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],  # new
)
```

**Run it.**

```bash
python ask.py "Where is my order 9999?"
```

```text
agent:   A colleague will take this over.
trace:   f40871e043b5e260849e838d648fc621
refunds: []
```

Three tool calls, and then the run ended with a reply instead of a traceback.

**What you have now.** A ceiling on every run. `AgentConfig` also takes a limit on tokens and on cost, which matter once the model is a real one. Added: 2 lines.

## Step 4: document search, so answers come from your policy

**The problem.** The refund rule is a line of code: the `PROMPT` in `agent.py`. In a real shop it is a document, the document changes, and when the agent quotes a rule you want to see where the rule came from.

**The change.** One new file. In the agent, two new lines and three changed lines.

The new file is the policy. Save this as `refund-policy.md`:

```markdown
# Refund policy

Refunds are allowed within 30 days of delivery.

A refund above 500 euro needs a manager's approval.

Digital products cannot be refunded.
```

In the agent, `LocalKB` loads the document and `policy.as_tool()` gives the agent a tool that searches it. The prompt no longer contains the rule. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LocalKB, ToolBudget, no_pii  # changed
from fastaiagent.testing import FunctionModel

from model import scripted_model
from rules import refund_within_policy
from shop import issue_refund, look_up_order

PROMPT = "You are the support agent of an online shop. Search the policy before you answer a question about it."  # changed

policy = LocalKB(name="policy", search_type="keyword", persist=False)  # new
policy.add("refund-policy.md")  # new

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=FunctionModel(scripted_model),
    tools=[look_up_order, issue_refund, policy.as_tool()],  # changed
    guardrails=[refund_within_policy, no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30),
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],
)
```

**Run it.**

```bash
python ask.py "How many days do I have for a refund?"
```

```text
agent:   The policy says: Refunds are allowed within 30 days of delivery.
trace:   d7bd9afe334937466740fc5297ab3efe
refunds: []
```

The answer is a sentence from the document, and the trace shows where it came from. In the UI, go back to the Traces page, press Refresh and open the newest run. Click `tool.search_policy`, then Output:

![Tracing a document search in the FastAIAgent UI: the search_policy tool call of the support agent and the passage of the refund policy it returned](/posts/images/ai-agent-trace-document-search-ui.webp#1240x516 "The search is a step of the run. Its output is the passage the answer was taken from.")

The search is a step of the run, `retrieval.policy`, with the question that was searched and the passage that came back. The two rows with a shield are the guardrails from Step 2. They ran here too, with nothing extra to connect.

To see that the answer comes from the document, change the document. Edit `refund-policy.md` so the first rule says 14 days, and ask again:

```bash
python ask.py "How many days do I have for a refund?"
```

```text
agent:   The policy says: Refunds are allowed within 14 days of delivery.
trace:   96c4502621867f15b41922099ab36742
refunds: []
```

No code changed and no prompt changed. Put the 30 back before you go on.

**One thing that cost me time.** The first question I tried was worded differently, and the search found nothing:

```bash
python ask.py "How long do I have to return something?"
```

```text
agent:   I could not find that in the policy.
trace:   af01a55b5b30b7731879181925c5ff9a
refunds: []
```

`search_type="keyword"` matches words, and that question shares none with the policy. I chose it because it needs no extra install. The default also searches by meaning, and it needs `pip install "fastaiagent[kb]"`.

**What you have now.** The policy is a file that anyone can edit, and an answer can be followed back to the passage it came from. Added: 2 lines in `agent.py`, and the document.

## Step 5: memory, one conversation per customer

**The problem.** The agent forgets each question as soon as it has answered it. To see that, let two customers talk to it. Each run says which customer it is for. Save this as `chat.py`:

```python
"""Two customers talk to the same agent."""
from fastaiagent import RunContext

from agent import agent


def say(customer: str, text: str) -> None:
    reply = agent.run(text, context=RunContext(state={"customer": customer}))
    print(f"{customer}:   {text}\nagent: {reply.output}\n")


say("ana", "Where is my order 1042?")
say("ben", "What did I tell you so far?")
say("ana", "What did I tell you so far?")
```

Run it once before changing the agent:

```bash
python chat.py
```

```text
ana:   Where is my order 1042?
agent: Order 1042 is a kettle, delivered 12 days ago.

ben:   What did I tell you so far?
agent: Nothing yet. This is our first conversation.

ana:   What did I tell you so far?
agent: Nothing yet. This is our first conversation.
```

Ana asked about her order, and one question later the agent has forgotten it.

**The change.** In the agent, one new line and one changed line. `Memory` keeps the conversation, and `user_id` says whose conversation it is, so one customer never sees another's. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LocalKB, Memory, ToolBudget, no_pii  # changed
from fastaiagent.testing import FunctionModel

from model import scripted_model
from rules import refund_within_policy
from shop import issue_refund, look_up_order

PROMPT = "You are the support agent of an online shop. Search the policy before you answer a question about it."

policy = LocalKB(name="policy", search_type="keyword", persist=False)
policy.add("refund-policy.md")

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=FunctionModel(scripted_model),
    tools=[look_up_order, issue_refund, policy.as_tool()],
    guardrails=[refund_within_policy, no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30),
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],
    memory=Memory(user_id=lambda run: run.state["customer"]),  # new
)
```

**Run it.**

```bash
python chat.py
```

```text
ana:   Where is my order 1042?
agent: Order 1042 is a kettle, delivered 12 days ago.

ben:   What did I tell you so far?
agent: Nothing yet. This is our first conversation.

ana:   What did I tell you so far?
agent: You told me: Where is my order 1042?
```

Ana's conversation is there on her second turn. Ben, on the same agent in the same process, sees none of it.

**What you have now.** A conversation per customer, kept apart, for as long as the process runs. Added: 1 line.

## What it took to productionize the agent

The five steps are done, and the `agent.py` from Step 5 is the whole agent.

![What it took to productionize the AI agent: the agent file grew from 14 lines to 22, with a line each for guardrails, run limits, a tool budget, document search and memory, and nothing to add for tracing](/posts/images/productionize-ai-agent-five-steps.webp#800x450 "Five steps, and what each one added to the same Agent(...) call.")

- **Code.** `agent.py` went from 14 lines to 22. With `shop.py` (21) and `rules.py` (18) the agent is 61 lines. The two small scripts that talk to it are 15 and 14 lines.
- **Installs.** One.
- **Things to learn.** Six additions from that one package: a `Guardrail`, `no_pii`, `AgentConfig`, `ToolBudget`, `LocalKB` and `Memory`. Each went into the same `Agent(...)` call.
- **Records.** One. Every run so far, 17 of them, is in the same store, and the UI reads any of them.
- **Time.** Following this page from the install to the end of Step 5 took me between 9 and 11 minutes. Each command returns in about a quarter of a second, because the stand-in answers at once.

## Run it on a real model

Nothing above depends on the stand-in. This section is optional, and it is the only one that needs an API key.

**The change.** Set `OPENAI_API_KEY`. In the agent, the two stand-in imports go away and `llm=` names a real model. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LLMClient, LocalKB, Memory, ToolBudget, no_pii  # changed

from rules import refund_within_policy
from shop import issue_refund, look_up_order

PROMPT = "You are the support agent of an online shop. Search the policy before you answer a question about it."

policy = LocalKB(name="policy", search_type="keyword", persist=False)
policy.add("refund-policy.md")

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),  # changed
    tools=[look_up_order, issue_refund, policy.as_tool()],
    guardrails=[refund_within_policy, no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30),
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],
    memory=Memory(user_id=lambda run: run.state["customer"]),
)
```

**Run it.** Three of the questions from before. A real model words its answers differently each time, so yours will not match these exactly.

```bash
python ask.py "How many days do I have for a refund?"
```

```text
agent:   You have 30 days from delivery to request a refund.
trace:   de5750b6404188a8397538e1f09f14ba
refunds: []
```

```bash
python ask.py "Refund my order 1043, please."
```

```text
agent:   I’m sorry, but I can’t refund order 1043. It was delivered 45 days ago, and our policy allows refunds only within 30 days of delivery.
trace:   d5713eba6fd950c12a0514ff223dbe9e
refunds: []
```

```bash
python ask.py "Refund my order 1042, please."
```

```text
agent:   I’ve refunded €120 for order 1042.
trace:   1e5c28dab6effb4babff354ba7a7824f
refunds: [('1042', 120.0)]
```

It searched the policy each time, and it refused the late refund by itself. The guardrail did not have to act. That is the usual day. The guardrail is for the other one.

**One more thing that cost me time.** My first try left out `api="responses"`, and the model answered with an error until I added it.

## What is still open

Five of the ten questions from Part 1 now have a yes. Four are still open for this agent.

- It cannot survive a restart in the middle of a refund.
- A refund above 500 euro needs a manager's approval, and nobody can give it yet.
- Nothing proves that the next change to the prompt makes it better.
- A failure does not yet become a test.

[Part 3](/blog/fast-to-production-part-3-human-approval-crash-recovery-evals/) takes the first three: evals and a release gate, a manager's approval that can wait until tomorrow, and a restart between the refund and the reply. [Part 4](/blog/fast-to-production-part-4-deploy-ai-agent-api-cost-replay/) runs the agent as a service and turns a failed run into a test.

## Questions and answers

### How do you productionize an AI agent fast?

Keep the demo, and add what production asks for one step at a time, in the same framework: observability with a trace of every run, guardrails on tool calls and replies, limits on steps and tool calls, answers taken from your documents, and memory kept apart per customer. In this tutorial that is five steps, 61 lines of Python and one install. Most of the time usually goes into joining separate tools, so the fewer there are, the faster it goes.

### What is AI agent observability, and how do you add it?

Observability means you can see what an agent did in a run: every model call, every tool call with its arguments and result, every guardrail check and every document search. With FastAIAgent each run is traced automatically, and `fastaiagent ui start` opens a local UI that lists the traces and shows each step.

### How do you secure an AI agent's tool calls?

Put a guardrail on the tool call, not in the prompt. A tool guardrail runs in code after the model has chosen the action and before the tool executes, so a refund outside the policy is refused even when the model asks for it. A second guardrail on the output stops personal data before the reply is sent.

### How do you keep an AI agent from looping forever?

Give every run a ceiling: a maximum number of model calls, a time limit, and a budget of tool calls. When the budget is used up, the run ends with a reply to the customer instead of an error.

### Does an AI agent need a vector database to answer from documents?

No. Keyword search over a document needs no vector database and no extra install, and it is enough when the questions share words with the text. Search by meaning finds answers that use different words, and it needs an embedding model.

### Can you test an AI agent without calling a real model?

Yes. A scripted stand-in for the model makes every run repeatable, and it can be made to go wrong on purpose, which is how you check that a guardrail or a limit holds. The same agent runs on a real model by changing one line.

---

Every command on this page was run on Python 3.12 with fastaiagent 1.111.0, installed from PyPI into an empty environment. The real-model run used gpt-6-luna.
