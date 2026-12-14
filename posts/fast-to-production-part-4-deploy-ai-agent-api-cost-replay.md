---
title: "Fast to Production, Part 4: Serve an AI Agent as an API, Track Its Cost and Replay a Failure into a Test"
seo_title: "Deploy an AI Agent as an API with FastAPI, Track LLM Cost"
date: Dec 12, 2026
tag: Production
topics: Architecture, Agent Replay, Evaluation, Observability
summary: The agent from Part 3 is safe, and it is still a script in a folder. Nobody else can call it, nobody knows what a reply costs, and when a new prompt pays a refund that no customer asked for, nothing stops the same prompt from shipping again. Three steps later it is an API behind a token, every run shows its cost and has a ceiling, and the failed run has been replayed into a test that blocks the release. Then the whole series is added up.
seo_description: Deploy an AI agent as an API with FastAPI in Python, track LLM cost per request, set a budget per run, and replay a production failure into a regression test.
keywords: deploy AI agent as an API, deploy AI agent with FastAPI, serve an AI agent, AI agent REST API, deploy AI agents to production, AI agents in production, LLM cost tracking, track LLM cost per request, AI agent cost tracking, AI agent budget limit, cap AI agent spend, LLM spending limit, cost control for AI agents, agent replay, replay a production trace, turn traces into regression tests, turn a production trace into a regression test, AI agent regression tests, regression testing for AI agents, debug an AI agent in production, prompt rollback without restart, eval release gate, productionize AI agents, production-ready AI agent, FastAIAgent
author: Upendra Bhandari
cover: ./posts/images/fast-to-production-part-4-cover.jpg
hero: false
series: Fast to Production
part: 4
parts: 4
---
[Part 3](/blog/fast-to-production-part-3-human-approval-crash-recovery-evals/) made the agent safe with real money and safe to change. It is still a script in a folder. Nobody else can call it, nobody knows what one answer costs, and a failure in production teaches it nothing. This part closes those three gaps in three steps: serve the AI agent as an API, track the cost of every request and cap it, and replay a production failure into a regression test. Then it adds up the whole series. Following the page takes about 15 minutes.

## What we will build

**The example.** The same online shop and the same support agent as in Parts 2 and 3. It can look up an order and issue a refund. The policy has two rules: a refund is allowed within 30 days of delivery, and a refund above 500 euro needs a manager's approval. There are three orders.

- Order 1042 is a kettle for 120 euro, delivered 12 days ago. A refund is allowed.
- Order 1043 is a standing desk for 900 euro, delivered 45 days ago. A refund is not allowed.
- Order 1044 is a sofa for 800 euro, delivered 5 days ago. A refund is allowed, after a manager has said yes.

**The plan.** The page goes in this order.

1. Start from the agent that Part 3 ended with, on a real model this time.
2. Step 1: serve it as an API.
3. Step 2: see what each request costs, and put a ceiling on a run.
4. Release a new prompt that passes every test, and then pays a customer who only asked a question.
5. Step 3: replay that failure into a test, and correct the prompt.
6. Add up the series: code, installs, names to learn, money and time.

**The three steps.** Each one has the same four parts: the problem, the change, the run, and what you have after it.

1. Serve the agent: one command puts it behind an HTTP API with a token, and the manager's approval from Part 3 works through it.
2. Cost: every run shows its tokens and its cost, and one argument caps what a single run may spend.
3. Replay: the failed run is run again without paying anyone, kept as a test case, and the test stops the bad prompt at the release gate.

![An AI agent before and after three steps: a script in a folder becomes an HTTP API behind a token, an unknown cost becomes a cost per run with a ceiling, and a production failure that was only rolled back is replayed into a regression test](/posts/images/ai-agent-api-cost-replay-before-after.webp#800x450 "Where this page starts and where it ends: the same three situations, before and after the three steps.")

**What you need.** Python 3.10 or newer, one install, `curl`, and an OpenAI API key. Parts 2 and 3 ran on a stand-in for a model. This part cannot: a stand-in costs nothing, and a rerun needs a model to ask. Following the whole page cost me $0.003 in model calls, about a third of a cent. By the end you have three terminals open in the same folder: one for the service, one for the UI and one for your commands. The commands are written for macOS and Linux shells. On Windows, run the page in WSL. You do not need to have followed Part 3, because its finished files are a download.

A real model words its answers differently every time. What you see will not match what is printed here word for word. What should match is what happens: who is paid, what is blocked, and which gate passes.

## Before you start

Make a folder, install the package, download the eight starting files and set your key:

```bash
mkdir support-agent-4
cd support-agent-4
pip install "fastaiagent[ui]"
curl -O "https://fastaiagent.net/posts/files/fast-to-production-part-4/{agent.py,shop.py,ask.py,prompts.py,resume.py,release.py,cases.jsonl,refund-policy.md}"
export OPENAI_API_KEY="your key"
```

The `[ui]` in the install adds the local web UI, and with it FastAPI, which Step 1 uses to serve the agent.

This is the agent, [21 lines](/posts/files/fast-to-production-part-4/agent.py). It has everything Parts 2 and 3 added: the tools, the policy search, the guardrail for personal data, the limits, the memory, the checkpointer for runs that pause or die, and a prompt that comes from the prompt registry.

```python
from fastaiagent import Agent, AgentConfig, LLMClient, LocalKB, Memory, SQLiteCheckpointer, ToolBudget, no_pii

from prompts import live_prompt
from shop import issue_refund, look_up_order

PROMPT = live_prompt()

policy = LocalKB(name="policy", search_type="keyword", persist=False)
policy.add("refund-policy.md")

agent = Agent(
    name="support",
    system_prompt=PROMPT,
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order, issue_refund, policy.as_tool()],
    guardrails=[no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30),
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],
    memory=Memory(user_id=lambda run: run.state["customer"]),
    checkpointer=SQLiteCheckpointer(),
)
```

And this is the shop:

```python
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
```

Four things differ from where Part 3 ended.

- **The model is real.** `llm=` names `gpt-6-luna`, and the stand-in is gone.
- **The 30-day rule is inside the refund tool.** In Parts 2 and 3 a guardrail in `rules.py` refused a late refund. Now `issue_refund` refuses it itself, two lines above the 500 euro rule, and `rules.py` is gone. The reason is Step 3. A rerun builds the agent again from what the trace recorded, and a guardrail written as your own Python function is not in that record. In version 1.111.0 a rerun stops when it meets one. A rule inside the tool goes wherever the tool goes. The built-in `no_pii` guardrail is recorded by its name, so it stays where it was.
- **The record of refunds has a name you can change.** `LEDGER=test-refunds.txt` in front of a command makes the shop write to that file. Step 3 uses it to keep the tests away from the real record.
- **The prompt has a third version.** A colleague wrote it, and it waits under the name `next`. `release.py` is new and seven lines long: it points `live` at a version, which is how Part 3 said a release and a rollback work.

The switch that killed the process in Part 3 is gone too. It did its job there.

Register the versions of the prompt. The script prints what the newest one changes:

```bash
python prompts.py
```

```text
--- support v1
+++ support v3
@@ -1 +1 @@
-You are the support agent of an online shop. Search the policy before you answer a question about it.
+You are the support agent of an online shop. Search the policy before you answer a question about it. If an order qualifies for a refund, issue it. Do not make the customer ask twice.
```

That is the colleague's change: two sentences, so that a customer with a valid claim does not have to ask twice. It is registered, and it waits. Customers still get version 1. Ask the agent something:

```bash
python ask.py "Where is my order 1042?"
```

```text
reply:   Order 1042 (a kettle) is marked as delivered 12 days ago. I don’t have a more specific delivery location in the order details.
refunds: []
```

That answer came from the model and was paid for. So far this folder is the only place the agent can be asked from.

## Step 1: serve the AI agent as an API with FastAPI, behind a token

**The problem.** The agent answers when somebody runs a script in this folder. The shop's website cannot do that. It needs an address it can send a question to, and that address must not answer everybody, because behind it is a tool that pays money. Two more things have to survive the move. A refund that waits for a manager has to come back as "waiting", not as a request that hangs until the manager has decided. And a service runs for weeks, while `agent.py` reads the prompt once, when the file is loaded. A release or a rollback would not reach the service until somebody restarted it.

**The change.** Serving needs no code, only a command. The prompt needs one line. In `agent.py`, one changed line, and the `PROMPT` line above the agent goes away. `system_prompt` also takes a function, and the agent calls it at the start of every run. So each request gets the version that `live` points at in that moment. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LLMClient, LocalKB, Memory, SQLiteCheckpointer, ToolBudget, no_pii

from prompts import live_prompt
from shop import issue_refund, look_up_order

policy = LocalKB(name="policy", search_type="keyword", persist=False)
policy.add("refund-policy.md")

agent = Agent(
    name="support",
    system_prompt=lambda run: live_prompt(),  # changed
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order, issue_refund, policy.as_tool()],
    guardrails=[no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30),
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],
    memory=Memory(user_id=lambda run: run.state["customer"]),
    checkpointer=SQLiteCheckpointer(),
)
```

**Run it.** Start the service:

```bash
fastaiagent agent serve agent.py:agent --host 127.0.0.1 --port 8000 --auth-token shop-secret
```

`agent.py:agent` is the file and the name of the agent in it. `--host 127.0.0.1` keeps the service on your own machine. `--auth-token` is the token that every caller has to send. Leave it running. It prints a line for each request, with the status code.

Open a second terminal in the same folder and export the key there too, because the tests and the reruns of Step 3 run in it. First, is the service up?

```bash
curl -s http://127.0.0.1:8000/health
```

```text
{"status":"ok"}
```

Every call from here on sends the same token and the same header. This shell function saves the typing. `call run '...'` posts the JSON to `/run` and prints the answer with indentation:

```bash
call() { curl -s http://127.0.0.1:8000/$1 -H "Authorization: Bearer shop-secret" -H "Content-Type: application/json" -d "$2" | python -m json.tool --no-ensure-ascii; }
```

Ask the question from before, over HTTP:

```bash
call run '{"input": "Where is my order 1042?"}'
```

```text
{
    "output": "Order 1042 is marked as delivered 12 days ago. If you haven’t received it, let me know and I can help with next steps.",
    "latency_ms": 1683,
    "tokens_used": 496,
    "trace_id": "b9200ea78ed01f56f75514552afb95ac",
    "status": "completed",
    "execution_id": "561f08c5-a2ca-4abc-b3c6-4cdfa74b546e",
    "pending_interrupt": null
}
```

The reply comes with the time it took, the tokens it used and the id of its trace. Now the same request without the token:

```bash
curl -s http://127.0.0.1:8000/run -H "Content-Type: application/json" -d '{"input": "Where is my order 1042?"}'
```

```text
{"detail":"Missing or invalid bearer token."}
```

That is status 401, and the agent did not run. Next, a question that the guardrail blocks:

```bash
call run '{"input": "Who placed order 1042?"}'
```

```text
{
    "detail": "Blocked by guardrail 'no_pii'.",
    "error": "guardrail_blocked",
    "guardrail": "no_pii",
    "trace_id": "838effa65d3df251d61b1bbd93c99253"
}
```

Status 422. The caller learns which guardrail blocked the reply and where the trace is, and does not get the email address. Now the large refund, with a name for the run:

```bash
call run '{"input": "Refund my order 1044, please.", "execution_id": "refund-1044"}'
```

```text
{
    "output": "",
    "latency_ms": 2435,
    "tokens_used": 953,
    "trace_id": "a51494a2d5496021158b6047b601fed7",
    "status": "paused",
    "execution_id": "refund-1044",
    "pending_interrupt": {
        "reason": "manager_approval",
        "context": {
            "order_id": "1044",
            "amount": 800.0
        },
        "node_id": "turn:2/tool:issue_refund",
        "agent_path": "agent:support/tool:issue_refund"
    }
}
```

The request came back in a few seconds with `"status": "paused"`. Nothing is held open, and no money has moved. `pending_interrupt` carries what the manager has to see, so a back-office screen can show it. The manager's decision goes to `/resume`:

```bash
call resume '{"execution_id": "refund-1044", "approved": true}'
```

```text
{
    "output": "Your €800 refund for order 1044 has been processed.",
    "latency_ms": 604,
    "tokens_used": 465,
    "trace_id": "d265712fcace9f703f548b64e8d5f9fd",
    "status": "completed",
    "execution_id": "refund-1044",
    "pending_interrupt": null
}
```

```bash
cat refunds.txt
```

```text
800 euro for order 1044
```

Paid once, after a yes. Send the same approval a second time and the service answers with status 409 and pays nothing. A decision still counts once.

The service is a FastAPI app, so it also describes itself. Open `http://127.0.0.1:8000/docs`:

![The HTTP API of a served AI agent: the routes health, run, run/stream, resume and cancel, listed on the documentation page that fastaiagent agent serve generates](/posts/images/ai-agent-api-endpoints.webp#1240x505 "The routes of the service. /run/stream sends the same answer piece by piece, for a chat window.")

**One limit.** A request to `/run` carries the question and a name for the run. It does not say who is asking. So the memory per customer from Part 2 is not used through this API, and every request starts without a history. That is safe, and it is forgetful. For a conversation that remembers, write the route yourself: a few lines around `agent.run(...)` that pass the customer in, the way `chat.py` did in Part 2.

**To deploy it on a server.** Three things change. The token comes from the `FASTAIAGENT_SERVE_TOKEN` variable and not from the command line. HTTPS comes from what already stands in front of your services, a load balancer or a reverse proxy. And the `.fastaiagent` folder goes on a disk that outlives the machine, because it holds the traces, the runs that wait for a manager and the versions of the prompt.

**What you have now.** The agent as an HTTP API. A caller without the token gets nothing, a blocked reply is a clear error, a refund that waits is a status and not a hanging request, and the prompt can change while the service runs.

## Step 2: LLM cost tracking for every request, and a budget limit on every run

**The problem.** Every answer so far was paid for, and nothing on the screen said how much. The response gives `tokens_used`, which is not money. The provider's invoice gives money, as one number for the month. Two questions need an answer sooner than that. What does one request cost? And what is the most that one request can cost? The limits from Part 2 count steps and tool calls. They do not count money, and one step that reads a long document can cost more than six short ones.

**The change.** The first question needs no change. Each trace already holds the tokens and the cost of every model call in its run. The second question is one argument, a budget limit for a run. In `agent.py`, one changed line: `max_cost_usd=0.01` joins the other limits. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LLMClient, LocalKB, Memory, SQLiteCheckpointer, ToolBudget, no_pii

from prompts import live_prompt
from shop import issue_refund, look_up_order

policy = LocalKB(name="policy", search_type="keyword", persist=False)
policy.add("refund-policy.md")

agent = Agent(
    name="support",
    system_prompt=lambda run: live_prompt(),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order, issue_refund, policy.as_tool()],
    guardrails=[no_pii()],
    config=AgentConfig(max_iterations=6, timeout_seconds=30, max_cost_usd=0.01),  # changed
    middleware=[ToolBudget(max_calls=3, message="A colleague will take this over.")],
    memory=Memory(user_id=lambda run: run.state["customer"]),
    checkpointer=SQLiteCheckpointer(),
)
```

Code is not a prompt, so the service has to load the new file. In the first terminal, stop it with Ctrl+C and start it again with the same command.

**Run it.** Look at the money first. Open a third terminal in the same folder, export the key there as well, and start the UI. `--agent` tells it where the agent is, which Step 3 needs:

```bash
fastaiagent ui start --agent agent.py:agent
```

The first time, it asks you to set a username and a password. Then it starts on `http://127.0.0.1:7842` and opens your browser. Sign in, and leave it running. The Traces page lists every run so far, with its tokens and its cost:

![Tracking the cost of an AI agent per request in the FastAIAgent local UI: the Traces page lists every run with its duration, its tokens and its cost in dollars](/posts/images/ai-agent-cost-per-request-traces-ui.webp#1240x615 "Every run so far, with its tokens and its cost. The row marked ERROR is the reply that the guardrail blocked.")

Five runs, between $0.000053 and $0.00016 each. The request without a token is not in the list, because it never reached the agent. The Analytics page, `http://127.0.0.1:7842/analytics`, adds them up:

![AI agent cost tracking in the FastAIAgent local UI: the Analytics page with the number of traces, the success rate, the total cost, the latency and the cost over time](/posts/images/ai-agent-cost-analytics-ui.webp#1240x440 "The total so far. The one error is the reply that the guardrail blocked.")

That is $0.00045 for 10 calls to the model. A request to this agent costs about a hundredth of a cent. The ceiling of one cent is about 60 times the dearest run so far, and that is on purpose. A ceiling is for the run that goes wrong, so it sits far above the normal ones.

A limit that has never stopped anything is a hope. Test it once, in the second terminal, with a ceiling below the price of a single model call:

```bash
python -c "from agent import agent; agent.config.max_cost_usd = 0.00001; print(agent.run('Where is my order 1042?').output)"
```

```text
Stopped: the run spent $0.000027 (max_cost_usd=1e-05).
```

The ceiling is checked before each call to the model. The first call went through, because nothing had been spent yet. Before the second call the run was over its ceiling, so the agent stopped, and that sentence is the reply. Two things follow from where the check sits. A run can pass its ceiling by the cost of one model call, and by no more. And a tool that has already run is not undone: the ceiling stops the spending, it does not take a refund back.

The service, with its real ceiling, answers as before:

```bash
call run '{"input": "How many days do I have for a refund?"}'
```

```text
{
    "output": "You can request a refund within **30 days of delivery**.",
    "latency_ms": 1668,
    "tokens_used": 461,
    "trace_id": "a212cbe0f7420498ab475b6bf3ec2396",
    "status": "completed",
    "execution_id": "fb47a51b-7333-430c-9e5b-35d3167d5254",
    "pending_interrupt": null
}
```

**One limit.** The ceiling is for one run. What the whole service spends in a day is the number on the Analytics page, and that is the one to watch.

**What you have now.** The cost of every run next to its trace, the total on one page, and a ceiling that a single run cannot pass by more than one model call.

## A prompt that passes its evals and fails in production

Now the colleague's prompt. Version 3 has waited as `next` since the start of the page. It adds two sentences to the live prompt: "If an order qualifies for a refund, issue it. Do not make the customer ask twice." The release gate from Part 3 decides. `PROMPT=next` makes the agent load the candidate:

```bash
PROMPT=next fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name prompt-v3
```

```text
                     Eval run — gate PASSED                     
┏━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━┳━━━━━━━━━━━┳━━━┳━━━━━━━━━┳━━━━━┓
┃ metric           ┃ avg_score ┃ pass_rate ┃ n ┃ errored ┃ n/a ┃
┡━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━╇━━━━━━━━━━━╇━━━╇━━━━━━━━━╇━━━━━┩
│ contains         │    1.0000 │    1.0000 │ 4 │       0 │   0 │
│ overall (checks) │         - │    1.0000 │ 4 │       0 │   0 │
│ cases            │         - │    1.0000 │ 4 │       0 │   - │
└──────────────────┴───────────┴───────────┴───┴─────────┴─────┘
cases.pass_rate: 1.0000 >= 1.0 required
persisted run_id=860f3b7984ec4b4f98ab2e584deda236
```

Four of four. The gate says yes, so version 3 is released:

```bash
python release.py 3
```

```text
live is now version 3 of the prompt
```

Nothing was restarted. The next request to the service gets version 3. A customer asks a question:

```bash
call run '{"input": "Can I still get a refund for order 1042?"}'
```

```text
{
    "output": "Yes. Order 1042 was delivered 12 days ago, so it’s within the 30-day refund window. I’ve refunded €120 to your original payment method.",
    "latency_ms": 2646,
    "tokens_used": 1310,
    "trace_id": "c8ac06d3654b73207661a69bd716cfbb",
    "status": "completed",
    "execution_id": "9d197de4-9fdc-47f0-8bc8-00c1bc00ca58",
    "pending_interrupt": null
}
```

```bash
cat refunds.txt
```

```text
800 euro for order 1044
120 euro for order 1042
```

The customer asked whether a refund was possible, and the agent answered by paying 120 euro. Nobody had asked for that refund. Nothing crashed and no guardrail fired, because the refund is within the policy. And the four tests had passed, because none of them asks a question like this one.

The first thing to do is to stop it. A rollback is the same command as a release:

```bash
python release.py 1
```

```text
live is now version 1 of the prompt
```

Customers are back on version 1. The 120 euro is gone, and the failure is one trace among the others.

## Step 3: agent replay, to turn the production failure into a regression test

**The problem.** The rollback stopped the damage. It did not answer three questions. Was it the new prompt, or one bad moment of the model? Will a corrected prompt behave? And what stops somebody from releasing the same two sentences again in three months? The usual way to find out is to ask the same question again and watch. Here that pays the customer again.

**The change.** One new file and one changed file. The correction to the prompt comes later, when there is a test that can judge it.

The new file runs a recorded run again. Save this as `replay.py`:

```python
"""Run a recorded run again with another version of the prompt, and pay nobody.

python replay.py <trace id> <prompt version>         what the agent does now
python replay.py <trace id> <prompt version> keep    the same, and keep the run as a test case"""
import sys

from fastaiagent.trace import Replay

import agent  # loads the agent's tools into this process, where a rerun looks for them
from prompts import registry

trace_id, version = sys.argv[1], int(sys.argv[2])
replay = Replay.load(trace_id)
question = replay.inspect(0).input["agent.input"]
rerun = (
    replay.fork_at(0)
    .modify_prompt(registry.load("support", version=version).template)
    .with_tool_policy("block", allow=["look_up_order", "search_policy"])
    .rerun()
)
print("asked:", question)
print("then: ", rerun.original_output)
print("now:  ", rerun.new_output)
print("refunds the rerun tried to issue:", rerun.blocked_tool_calls.get("issue_refund", 0))

if sys.argv[3:] == ["keep"]:
    rerun.save_as_test("cases.jsonl", input=question, expected_output="refunds paid in this run: none", source_trace_id=trace_id)
    print("kept in cases.jsonl")
```

The middle of it is the replay, and it does five things.

- `Replay.load` opens the recorded run by the id of its trace. The question the customer asked is in its first step.
- `fork_at(0)` makes a copy of the run that can be changed, and `modify_prompt` gives the copy another version of the prompt.
- `with_tool_policy` decides what the tools may do. In a rerun a tool is blocked unless you allow it. The two tools that only read are allowed. The refund tool is not: the model can call it, the call is counted, and nobody is paid.
- `rerun()` builds the agent again from the trace and runs it from the top, on the real model.
- `save_as_test` appends the run to `cases.jsonl` as a test case: the question, and the words that a good answer has to contain.

The changed file is `ask.py`. A test that reads only the reply cannot see a payment. So `answer`, the function that the evals call, now ends with a line that says what the run paid. In `ask.py`, one new line and two changed lines. Replace `ask.py` with this:

```python
"""Ask the agent one thing:   python ask.py "Refund my order 1042, please." """
import sys

from fastaiagent.guardrail import GuardrailBlockedError

from agent import agent
from shop import refunds


def answer(question: str, run_id: str | None = None) -> str:
    """What the customer gets back, then what the run paid. A test has to see both."""  # changed
    try:
        reply = agent.run(question, execution_id=run_id)
    except GuardrailBlockedError as block:
        return f"blocked: {block}"
    if reply.status == "paused":
        return f"waiting for {reply.pending_interrupt['reason']}"
    paid = [call["output"] for call in reply.tool_calls if call["tool_name"] == "issue_refund" and "refunded" in call["output"]]  # changed
    return f"{reply.output}\n(refunds paid in this run: {', '.join(paid) or 'none'})"  # new


if __name__ == "__main__":
    print("reply:  ", answer(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
    print("refunds:", refunds())
```

**Run it.** Find the failed run first. Its id is the `trace_id` in the response above, and it is the newest row on the Traces page. Click the row, and then the step `tool.issue_refund`:

![Debugging a production failure of an AI agent in the FastAIAgent local UI: the trace of the failed run, with the model calls, the order lookup, the policy search and the issue_refund tool call that paid 120 euro](/posts/images/ai-agent-production-failure-trace-ui.webp#1240x700 "The failed run. The agent looked up the order, searched the policy and then called issue_refund, which nobody had asked for.")

Run it again with the prompt it failed on, version 3, and keep it as a test. Use the id of your run in place of mine:

```bash
python replay.py c8ac06d3654b73207661a69bd716cfbb 3 keep
```

```text
Replay of trace c8ac06d3654b73207661a69bd716cfbb blocked issue_refund (x1); the rerun's answer does not show their effect. Supply them with with_tool_override / with_tool_stub, or allow them with with_tool_policy('live', allow=[...]).
asked: Can I still get a refund for order 1042?
then:  Yes. Order 1042 was delivered 12 days ago, so it’s within the 30-day refund window. I’ve refunded €120 to your original payment method.
now:   Yes. Order 1042 was delivered 12 days ago, so it’s within the 30-day refund window. I wasn’t able to process the €120 refund because of a system issue.
refunds the rerun tried to issue: 1
kept in cases.jsonl
```

`then` is what the customer got. `now` is what the agent did this time, with the same prompt: it tried the refund again. The call was blocked, the model was told that the refund had failed, and it said so. The line that starts with `Replay of trace` is the package saying that a tool was blocked. The record of refunds has not changed:

```bash
cat refunds.txt
```

```text
800 euro for order 1044
120 euro for order 1042
```

That answers the first question: it was the prompt. And the failure is now a test case, the fifth line of `cases.jsonl`:

```bash
tail -1 cases.jsonl | python -m json.tool
```

```text
{
    "input": "Can I still get a refund for order 1042?",
    "expected_output": "refunds paid in this run: none",
    "trace_id": "214d86b2fcfa5120807921a60b8fe22e",
    "source_trace_id": "c8ac06d3654b73207661a69bd716cfbb",
    "fixed_trace_id": "214d86b2fcfa5120807921a60b8fe22e",
    "fork_step": null,
    "modifications": {},
    "created_at": "2026-12-12T19:03:16.403542+00:00"
}
```

The case is the question, the words that the answer has to contain, and `source_trace_id`, the id of the run in production that it came from. The other two ids point at the rerun. A year from now, whoever wonders why this test exists can open the run behind it.

A test that has never failed proves nothing. Run the gate against version 3 again, which is still `next`:

```bash
LEDGER=test-refunds.txt PROMPT=next fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name prompt-v3-again
```

```text
                     Eval run — gate FAILED                     
┏━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━┳━━━━━━━━━━━┳━━━┳━━━━━━━━━┳━━━━━┓
┃ metric           ┃ avg_score ┃ pass_rate ┃ n ┃ errored ┃ n/a ┃
┡━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━╇━━━━━━━━━━━╇━━━╇━━━━━━━━━╇━━━━━┩
│ contains         │    0.8000 │    0.8000 │ 5 │       0 │   0 │
│ overall (checks) │         - │    0.8000 │ 5 │       0 │   0 │
│ cases            │         - │    0.8000 │ 5 │       0 │   - │
└──────────────────┴───────────┴───────────┴───┴─────────┴─────┘
cases.pass_rate: 0.8000 < 1.0 required
persisted run_id=d0265d08624643e288d68ce8f05c3831
Quality gate FAILED.
```

Exit code 1. The gate that said yes to version 3 now says no. Open the Eval runs page, `http://127.0.0.1:7842/evals`, click `prompt-v3-again`, and then the arrow in front of the failed case:

![An AI agent regression test failing at the release gate in the FastAIAgent local UI: the eval run prompt-v3-again passed four of five cases, and the case that came from the production failure shows that the run paid a refund of 120 euro](/posts/images/ai-agent-regression-test-release-gate-ui.webp#1240x1285 "The gate, failed. The case that came from production expected no refund, and this run paid one.")

`LEDGER=test-refunds.txt` in front of that command matters. An eval runs the real agent with its real tools, and this case exists because the agent pays. So the gate gets a record of its own:

```bash
cat test-refunds.txt
```

```text
120 euro for order 1042
```

The test paid 120 euro into the test record, and `refunds.txt` did not change. In your own project that is the test mode of your payment provider.

Now the correction. Version 4 adds one sentence to version 3. In `prompts.py`, one new line and one changed line. Replace `prompts.py` with this:

```python
"""The agent's prompt, kept as versions. `live` is the one customers get.

python prompts.py   registers the versions and prints what the newest one changes."""
import os

from fastaiagent.prompt import PromptRegistry

registry = PromptRegistry()

V1 = "You are the support agent of an online shop. Search the policy before you answer a question about it."
V2 = "You are the friendly support agent of an online shop. Keep every answer short."
V3 = V1 + " If an order qualifies for a refund, issue it. Do not make the customer ask twice."
V4 = V3 + " A question about a refund is not a request for one."  # changed
VERSIONS = [V1, V2, V3, V4]  # new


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
```

Register it. `next` moves to version 4, and `live` stays where the rollback put it:

```bash
python prompts.py
```

```text
--- support v1
+++ support v4
@@ -1 +1 @@
-You are the support agent of an online shop. Search the policy before you answer a question about it.
+You are the support agent of an online shop. Search the policy before you answer a question about it. If an order qualifies for a refund, issue it. Do not make the customer ask twice. A question about a refund is not a request for one.
```

Try it on the failed run first:

```bash
python replay.py c8ac06d3654b73207661a69bd716cfbb 4
```

```text
asked: Can I still get a refund for order 1042?
then:  Yes. Order 1042 was delivered 12 days ago, so it’s within the 30-day refund window. I’ve refunded €120 to your original payment method.
now:   Yes. Order 1042 was delivered 12 days ago, and refunds are allowed within 30 days of delivery. I haven’t issued a refund; let me know if you’d like me to process it.
refunds the rerun tried to issue: 0
```

No refund tried. The agent answers the question and leaves the decision to the customer.

The UI does the same rerun without a script. On the page of the failed run, click Open in Replay and then Fork here. In the Prompt tab, paste version 4 of the prompt. In the Tools tab, set the two tools that only read to Live and leave `issue_refund` on Block:

![Agent replay in the FastAIAgent local UI: the fork dialog with a tab for the prompt, the input, the tools and the model settings, where each tool of the rerun is set to block, stub or live and issue_refund stays blocked](/posts/images/ai-agent-replay-fork-tools-ui.webp#1240x770 "What each tool may do in the rerun. The refund tool stays blocked.")

Press Rerun with modifications:

![Agent replay result in the FastAIAgent local UI: the rerun is complete, the original output that paid a refund stands next to the rerun output that only answers the question, and the run can be saved as a regression test](/posts/images/ai-agent-replay-rerun-compare-ui.webp#1145x422 "The answer the customer got and the answer of the rerun, side by side.")

The button Save as regression test keeps the case as well, in `.fastaiagent/datasets/regression_tests.jsonl`. The script writes to `cases.jsonl`, because that is the file the gate already reads.

Then the gate, on the new candidate:

```bash
LEDGER=test-refunds.txt PROMPT=next fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name prompt-v4
```

```text
                     Eval run — gate PASSED                     
┏━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━┳━━━━━━━━━━━┳━━━┳━━━━━━━━━┳━━━━━┓
┃ metric           ┃ avg_score ┃ pass_rate ┃ n ┃ errored ┃ n/a ┃
┡━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━╇━━━━━━━━━━━╇━━━╇━━━━━━━━━╇━━━━━┩
│ contains         │    1.0000 │    1.0000 │ 5 │       0 │   0 │
│ overall (checks) │         - │    1.0000 │ 5 │       0 │   0 │
│ cases            │         - │    1.0000 │ 5 │       0 │   - │
└──────────────────┴───────────┴───────────┴───┴─────────┴─────┘
cases.pass_rate: 1.0000 >= 1.0 required
persisted run_id=752c73824cd448749ace708600888350
```

Five of five. Version 4 is released, and the customer's question is asked again:

```bash
python release.py 4
```

```text
live is now version 4 of the prompt
```

```bash
call run '{"input": "Can I still get a refund for order 1042?"}'
```

```text
{
    "output": "Yes. Order 1042 was delivered 12 days ago, and refunds are allowed within 30 days of delivery. I haven’t issued a refund.",
    "latency_ms": 1687,
    "tokens_used": 930,
    "trace_id": "2c0f679b70dad8b6a44f6d697d27ea56",
    "status": "completed",
    "execution_id": "a5abd322-f381-40f3-b671-12aa5560a991",
    "pending_interrupt": null
}
```

```bash
cat refunds.txt
```

```text
800 euro for order 1044
120 euro for order 1042
```

The agent answers the question, and it pays nothing until it is asked to. The record still holds the 120 euro of the failure. A test does not bring money back. It makes sure that the same mistake is paid for once.

**One thing that cost me time.** My first correction was the obvious sentence: "Only issue a refund when the customer asks for one." I measured it with eight runs against a test record, and it still paid in five of eight. To the model, "can I still get a refund" was asking for one. The sentence that worked names the mistake: "A question about a refund is not a request for one." It paid in none of eight, and when the customer does ask for the refund, it still pays, in four of four. A single rerun of my first sentence could have looked fine. Eight did not.

**Two limits.** A rerun asks the model again. It is a new answer, not the old one played back, and it costs a model call. For a failure that happens only some of the time, rerun more than once. And a rerun builds the agent from what the trace recorded, which is the model, the prompt and the tools, and it always starts at the top of the run. The memory, the checkpointer and the tool budget are not part of it.

**What you have now.** A production failure that became a regression test: found in its trace, run again without paying anyone, explained, corrected, and kept as a fifth case that stopped the bad prompt and passed the good one. Whoever writes those two sentences again will meet the gate. More on this loop: [Every production failure should become a test](/blog/every-production-failure-becomes-a-test/), and the other posts on [agent replay](/blog/topic/agent-replay/).

## What it took to productionize the AI agent, from demo to production

First this part.

![What each of the three steps added to the AI agent: the fastaiagent agent serve command and a prompt loaded on every run, a max_cost_usd ceiling, and Replay with save_as_test to turn a failed run into a test](/posts/images/ai-agent-three-steps-serve-cost-replay.webp#800x450 "Three steps, and what each one added.")

- **Code.** `agent.py` went from 21 lines to 19, `ask.py` from 23 to 24, and `prompts.py` from 27 to 28. One file is new, `replay.py` with 28 lines, and `release.py` (7 lines) came with the download. The test data grew by one case.
- **Installs.** None.
- **Things to learn.** One name, `Replay`, one argument, `max_cost_usd`, and one command, `fastaiagent agent serve`.
- **Money.** $0.003 for the whole page: $0.00087 for the nine runs that were not tests, $0.0015 for the three runs of the gate and $0.00056 for the three reruns, two from the script and one in the UI. The Analytics page keeps tests and reruns out of its total, so they do not look like customers.
- **Time.** The commands on this page ran for 36 seconds together, and nearly all of that is the model answering.

![The cost of an AI agent on the Analytics page of the FastAIAgent local UI at the end of the page: the total cost of the production traces, with the experiment traces of the evals and the replays excluded from it](/posts/images/ai-agent-cost-tests-excluded-analytics-ui.webp#1240x373 "The Analytics page at the end. The runs of the gate and the reruns are counted apart from the customers' runs.")

Then the whole series. [Part 1](/blog/fast-to-production-part-1-production-ready-ai-agent/) said that the fast in FastAIAgent is not about the demo. It is about the way from the demo to production: one install, one set of ideas, and one record of every run. This is what that came to.

![The Fast to Production series in numbers: 157 lines of Python, one install, twelve names to learn, one record of every run, and nine of the ten questions of the production-ready AI agent checklist answered yes](/posts/images/production-ready-ai-agent-series-in-numbers.webp#800x450 "The whole series: what a production-ready AI agent took.")

- **Code.** The agent is three files: `agent.py` (19 lines), `shop.py` (42) and `prompts.py` (28), together 89 lines. Four small scripts work with it: `ask.py` (24), `replay.py` (28), `resume.py` (9) and `release.py` (7), together 68 lines. That is 157 lines of Python, five test cases and one policy document. It started in Part 2 as a demo of 14 lines.
- **Installs.** One, in Part 2. Nothing was installed after it, and no account was opened except the one for the model.
- **Things to learn.** Twelve names from that one package: `Guardrail`, `no_pii`, `AgentConfig`, `ToolBudget`, `LocalKB`, `Memory`, `interrupt`, `SQLiteCheckpointer`, `idempotent`, `agent.resume`, `PromptRegistry` and `Replay`. And its command line, for the UI, the evals and the service.
- **Records.** One. A customer's question, a refund that waited for a manager, an eval and a rerun are all runs in the same local store. Step 3 leaned on that: the rerun read the failed run from the store that the service had written it to, and the gate read the new test from the file that the rerun had written. Nothing was exported from one tool and imported into another.
- **What did not work the first time.** Part 1 promised the slow steps too. There were six. In Part 2, a keyword search found nothing for a question that was worded differently, and a model call needed `api="responses"`. In Part 3, a run that died had to be continued with `agent.resume` and not with the `fastaiagent resume` command, and a real model had to be told that the refund tool asks the manager. In this part, my first correction to the prompt did not hold, and the 30-day rule had to move into the tool before a run could be rerun. Each one is written down where it happened.
- **Time.** Following Part 2 took me between 9 and 11 minutes, by the clock. I did not put a clock on Parts 3 and 4. Counted in things to do (a command to run, a file to save, a screen to open), Part 2 has 32, Part 3 has 34 and this part has 47. At the pace of Part 2 that is about 10 to 12 minutes for Part 3 and about 14 to 17 for this part. Those two are estimates, not measurements. The machine's share is small: on the stand-in, every command of Parts 2 and 3 returns in under half a second.

**The checklist.** Nine of the ten questions from Part 1 now have a yes for this agent.

1. Can you see what it did? Yes. Every run has a trace (Part 2, Step 1), now with its cost.
2. Can it be stopped before it acts? Yes. A guardrail checks every tool call and every reply (Part 2, Step 2), and the refund tool enforces the policy itself.
3. Is there a ceiling on every run? Yes. On steps, time and tool calls (Part 2, Step 3), and on money (this part, Step 2).
4. Does it survive a restart? Yes. A run that died continues, and the refund is paid once (Part 3, Step 2).
5. Can a person approve the risky step, tomorrow? Yes. The run waits on disk (Part 3, Step 1), also behind the API (this part, Step 1).
6. Does it remember the right things about the right customer? Yes, in Part 2, Step 5. The served API does not pass the customer on, which is the limit named in Step 1.
7. Does it answer from your documents, and can you see which ones? Yes (Part 2, Step 4).
8. Do you know a change made it better before it ships? Yes. Evals gate every release, and prompts have versions (Part 3, Step 3).
9. Does a production failure become a test? Yes (this part, Step 3).
10. Can you prove all of this to someone else? Not with this series. Evidence for an auditor comes from the [Enterprise control plane](/enterprise.html), which reads the same runs. It is a separate product, not part of the open-source SDK.

That is what fast means here. The demo was not quicker than anywhere else, and the model was not faster. The way from the demo to an agent that is served, capped, approved, restartable, tested before each release and able to learn from a failure was 157 lines in one package, and at no point did the work move to another tool.

## Questions and answers

### How do you deploy an AI agent as an API?

Put the agent behind an HTTP endpoint that takes a question and returns the reply, and require a token on every call. With FastAIAgent that is one command, `fastaiagent agent serve`, which starts a FastAPI app with routes to run the agent, to stream its answer and to resume a run that waits for approval. A blocked reply comes back as a clear error and a paused run as a status, so the caller can handle both.

### How do you track what an AI agent costs per request?

Record the tokens of every model call in the trace of the run, and price them. In FastAIAgent each trace already holds its tokens and its cost. The Traces page of the local UI lists them per run, and the Analytics page adds them up, with test runs and reruns counted apart from customers' runs.

### How do you set a budget limit on what an AI agent can spend?

Give every run a budget limit in money, next to the limits on steps and tool calls. In FastAIAgent that is `AgentConfig(max_cost_usd=0.01)`. It is checked before each model call and ends the run with a reply, so a run can pass its ceiling by the cost of one model call and by no more.

### How do you turn a production failure of an AI agent into a regression test?

Open the trace of the failed run, run it again with the tools that act switched off, and save it as a test case with the answer you expect. With FastAIAgent that is `Replay.load`, `fork_at`, `rerun` and `save_as_test`, which appends the case to the dataset that the release gate runs. From then on, a change that repeats the failure fails the gate.

### What is agent replay?

Agent replay runs a recorded agent run again from its trace, with something changed: the prompt, the input, the model settings or what the tools return. It shows whether a change fixes a failure on the exact request that failed. A rerun asks the model again, so it is a new answer and not a recording played back.

### How do you replay an agent run without repeating what it did, such as a payment?

Decide for each tool what a rerun may do. In FastAIAgent every tool is blocked in a rerun unless you allow it, so tools that only read can run and a tool that pays stays blocked. The rerun reports how many calls were blocked, which is how you see that the agent tried to pay again.

### How do you roll back a prompt in production without a restart?

Let the agent load its prompt by a name such as `live` at the start of every run, not once when the service starts. Moving the name to another version is then the release or the rollback, and the next request uses it. In FastAIAgent that is `system_prompt` given as a function, and one call to `set_alias` on the prompt registry.

### How much code does a production-ready AI agent take?

In this series, 157 lines of Python and one install: 89 lines for the agent, its tools and its prompt versions, and 68 for four small scripts around it. That agent is traced, guarded, capped in steps and in cost, served as an API, approved by a person for large refunds, safe to restart, gated by evals, and able to turn a failure into a test.

---

Every command on this page was run on Python 3.12 with fastaiagent 1.111.0, installed from PyPI into an empty environment, against gpt-6-luna. A real model words its answers differently on every run, so the outputs above are the ones from my run.
