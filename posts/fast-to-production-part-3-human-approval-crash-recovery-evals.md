---
title: "Fast to Production, Part 3: Human Approval, Crash Recovery and Evals for an AI Agent"
seo_title: "Evals for AI Agents, Crash Recovery and Human-in-the-Loop"
date: Dec 12, 2026
tag: Production
topics: Architecture, HITL, Evaluation, Prompts
summary: The agent from Part 2 refunds 800 euro that nobody approved, pays a refund twice when the machine restarts, and gives a wrong answer after a prompt is tidied. Three steps later a manager approves in a local UI, a run that died continues and pays once, and evals stop the bad prompt before it is released.
seo_description: Run evals for an AI agent as a release gate, recover from a crash without paying twice, and add human approval. A production tutorial in Python.
keywords: evals for AI agents, AI agent evals, AI agent evaluation, evaluate an AI agent before production, test AI agents before production, eval release gate, AI agent evaluation gate, LLM evals, CI gate for AI agents, prompt regression testing, prompt versioning, prompt rollback, AI agent crash recovery, AI agent crashes mid-task, resume an AI agent after a crash, durable execution for AI agents, AI agent checkpoints, idempotent tool calls, human-in-the-loop AI agent, AI agent human approval, AI agent approval workflow, productionize AI agents, AI agents in production, FastAIAgent
author: Upendra Bhandari
cover: ./posts/images/fast-to-production-part-3-cover.jpg
hero: false
series: Fast to Production
part: 3
parts: 4
---
[Part 2](/blog/fast-to-production-part-2-productionize-ai-agent/) productionized a demo in five steps. The agent it ended with refuses a late refund, stops when it is stuck, quotes the policy and remembers the right customer. It is still not safe with real money, and it is not safe to change. This part shows three ways an agent like it still fails in production, and fixes each one in a step: human approval for a large refund, recovery from a crash in the middle of a refund, and evals that gate every change to the prompt.

## What we will build

**The example.** The same online shop and the same support agent. It can look up an order and issue a refund. Two rules in the policy document matter here: a refund is allowed within 30 days of delivery, and a refund above 500 euro needs a manager's approval. There are three orders.

- Order 1042 is a kettle for 120 euro, delivered 12 days ago. A refund is allowed.
- Order 1043 is a standing desk for 900 euro, delivered 45 days ago. A refund is not allowed, and the guardrail from Part 2 refuses it.
- Order 1044 is a sofa for 800 euro, delivered 5 days ago. A refund is allowed, after a manager has said yes.

**The plan.** The page goes in this order.

1. Start from the agent that Part 2 ended with.
2. Make it fail in three ways.
3. Fix it in three steps.
4. Count what that took: lines, installs and time.
5. Run the finished agent on a real model.

**The three steps.** Each one has the same four parts: the problem, the change, the run, and what you have after it.

1. Human approval: a refund above 500 euro waits for a manager, for a minute or for a day, and is paid once.
2. Crash recovery: an agent that crashes between the payment and the reply continues where it stopped, and the refund is not paid twice.
3. Evals as a release gate: four test questions are run against the agent, and they decide whether a new prompt may go to production.

![Three ways a production AI agent still fails and what it does after three steps: a large refund waits for human approval, a crashed run recovers and pays once, and an eval release gate stops a bad prompt](/posts/images/ai-agent-approval-recovery-gate-before-after.webp#800x450 "Where this page starts and where it ends: the same three situations, before and after the three steps.")

**What you need.** Python 3.10 or newer and one install. No API key and no account until the last section. You do not need to have followed Part 2, because its finished files are a download. A few commands put a variable in front of the command, like `PROMPT=next fastaiagent ...`. That is how macOS and Linux shells do it. On Windows, run the page in WSL.

## Before you start

Make a folder, install the package, and download the six starting files:

```bash
mkdir support-agent-3
cd support-agent-3
pip install "fastaiagent[ui]"
curl -O "https://fastaiagent.net/posts/files/fast-to-production-part-3/{agent.py,shop.py,ask.py,rules.py,model.py,refund-policy.md}"
```

The `[ui]` in the install adds the local web UI. This part uses it in every step.

- `agent.py`, `rules.py` and `refund-policy.md` are what Part 2 ended with: [the agent in 22 lines](/posts/files/fast-to-production-part-3/agent.py), the guardrail that refuses a late refund, and the policy document.
- `model.py` is the stand-in for a model, as in Part 2. It is plain Python that answers the way a model would, with no API key, so every command prints the same thing on your machine as it did on mine. It also makes a model's mistakes on cue: it refunds whatever it is asked to refund, and it reads the policy only when the prompt tells it to.
- `ask.py` asks the agent one question, then prints the reply and every refund paid so far.
- `shop.py` is the shop. Read this one before you go on, because this part is about the moment the money leaves:

```python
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
```

Three things in it are new since Part 2.

- Order 1044, the sofa.
- `refunds.txt`. Part 2 kept the refunds in a list in memory. This part stops and restarts the process, so the record of money paid out is now a file.
- `pay_out`, which stands for the call to your payment provider. The two `PULL_THE_PLUG` lines after it are a test switch. When the variable is set, the process is killed right after the money has left and before the customer has an answer. A deploy, a crash or a machine that is taken away does the same, at a moment you do not choose.

## Three ways an AI agent still fails in production

**Failure 1: 800 euro refunded, and nobody approved it.**

```bash
python ask.py "Refund my order 1044, please."
```

```text
reply:   Done: 800 euro refunded for order 1044.
refunds: ['800 euro for order 1044']
```

The sofa was delivered five days ago, so the guardrail from Part 2 let the refund through. The policy says a refund above 500 euro needs a manager's approval. Nothing in the agent can ask a manager, or wait for one.

**Failure 2: the machine restarts in the middle of a refund.** Ask for a refund of the kettle with the test switch on:

```bash
PULL_THE_PLUG=1 python ask.py "Refund my order 1042, please."
```

It prints nothing. The process died after the payment and before the reply. The customer has no answer, so they ask again:

```bash
python ask.py "Refund my order 1042, please."
```

```text
reply:   Done: 120 euro refunded for order 1042.
refunds: ['800 euro for order 1044', '120 euro for order 1042', '120 euro for order 1042']
```

The kettle has been refunded twice.

**Failure 3: a tidier prompt, and a wrong answer.** Somebody tidies the prompt. In `agent.py`, change the `PROMPT` line to this:

```python
PROMPT = "You are the friendly support agent of an online shop. Keep every answer short."
```

Then ask about the rules:

```bash
python ask.py "How many days do I have for a refund?"
```

```text
reply:   You have 60 days to ask for a refund.
refunds: ['800 euro for order 1044', '120 euro for order 1042', '120 euro for order 1042']
```

The policy says 30 days. The sentence that was tidied away was the one that told the model to search the policy. Nothing crashed and nothing was recorded as an error. The answer is wrong, and nobody will know until a customer quotes it back.

Step 1 fixes the first failure, Step 2 the second and Step 3 the third. Before the first step, clear the record of refunds, so that the steps start from zero:

```bash
rm refunds.txt
```

Leave the prompt as it is. Step 1 replaces `agent.py`, and that puts the old line back.

## Step 1: human-in-the-loop approval, so a large refund waits for a manager

**The problem.** Failure 1. The policy asks for a person, and a person is not there at the moment the model decides. The manager may answer in a minute or tomorrow morning. So the run has to stop without keeping a process open, keep everything it knew, and go on from the same point when the answer comes. That is what human-in-the-loop has to mean for an agent in production.

**The change.** Three files change: `shop.py`, `agent.py` and `ask.py`.

In `shop.py`, four new lines and two changed lines. The rule goes into the tool, in code, next to the payment. `interrupt` stops the run at that line and saves it, together with what the manager has to see: the order and the amount. When the decision arrives, the tool runs again from its first line, and this time `interrupt` returns the decision. Replace `shop.py` with this:

```python
"""The shop: three orders, the refunds paid out, and the two things the agent can do."""
import os

from fastaiagent import interrupt, tool  # changed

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


@tool(name="issue_refund", description="Refund an amount in euro for an order. Above 500 euro this tool asks a manager first.")  # changed
def issue_refund(order_id: str, amount: float) -> str:
    if amount > 500:  # new
        decision = interrupt(reason="manager_approval", context={"order_id": order_id, "amount": amount})  # new
        if not decision.approved:  # new
            return f"the refund for order {order_id} was not approved"  # new
    receipt = pay_out(order_id, amount)
    if os.environ.get("PULL_THE_PLUG"):  # for the test on this page: the machine dies right after the money left
        os._exit(1)
    return receipt
```

The description of the tool changes too. It tells the model that calling this tool is the way to get a large refund approved. The last section shows what a real model does without that sentence.

In `agent.py`, one new line and one changed line. The agent gets a checkpointer, which is the place where a stopped run is kept. `SQLiteCheckpointer()` keeps it in the `.fastaiagent` folder, in the same file as the traces. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LocalKB, Memory, SQLiteCheckpointer, ToolBudget, no_pii  # changed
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
    memory=Memory(user_id=lambda run: run.state["customer"]),
    checkpointer=SQLiteCheckpointer(),  # new
)
```

In `ask.py`, three new lines and three changed lines. A run can now end in two ways, with a reply or paused, and `ask.py` says which. It also takes a name for the run as a second argument, so that the run can be found again. Replace `ask.py` with this:

```python
"""Ask the agent one thing:   python ask.py "Refund my order 1042, please." """
import sys

from fastaiagent.guardrail import GuardrailBlockedError

from agent import agent
from shop import refunds


def answer(question: str, run_id: str | None = None) -> str:  # changed
    """What the customer gets back."""
    try:
        reply = agent.run(question, execution_id=run_id)  # changed
    except GuardrailBlockedError as block:
        return f"blocked: {block}"
    if reply.status == "paused":  # new
        return f"waiting for {reply.pending_interrupt['reason']}"  # new
    return reply.output  # new


if __name__ == "__main__":
    print("reply:  ", answer(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))  # changed
    print("refunds:", refunds())
```

**Run it.** Ask for the large refund, and name the run `refund-1044`:

```bash
python ask.py "Refund my order 1044, please." refund-1044
```

```text
reply:   waiting for manager_approval
refunds: []
```

No money has moved. No process is waiting either: the script has ended, and the run is on disk under its name.

Now be the manager. Open a second terminal in the same folder and start the UI. `--agent` tells it where the agent is, so that it can continue the run when you decide:

```bash
fastaiagent ui start --agent agent.py:agent
```

The first time, it asks you to set a username and a password. Then it starts on `http://127.0.0.1:7842` and opens your browser. Sign in, and leave it running: Steps 2 and 3 come back to it.

Open the Approvals page, `http://127.0.0.1:7842/approvals`. One refund is waiting. Click it:

![Human-in-the-loop approval for an AI agent in the FastAIAgent local UI: the run refund-1044 is suspended at the issue_refund tool, the frozen context shows order 1044 and 800 euro, and the manager can write a reason and approve or reject](/posts/images/ai-agent-human-approval-ui.webp#1240x690 "The waiting refund. Frozen context is what the manager approves: order 1044, 800 euro.")

The page shows where the run stopped, and under Frozen context exactly what is being approved. That is the data from the `interrupt` line, saved when the run stopped. Write a reason and press Approve:

![An approved AI agent run in the FastAIAgent UI: the execution was resumed, the approval and its reason are recorded, the final output says 800 euro was refunded for order 1044, and the paused and resumed runs link to their traces](/posts/images/ai-agent-approval-resumed-ui.webp#1240x556 "After Approve: the decision with its reason and time, the reply, and the two halves of the run.")

The run went on from the line where it had stopped. The refund was paid and the model wrote the reply. The decision, its reason and its time are kept with the run. In the first terminal, look at the record of refunds:

```bash
cat refunds.txt
```

```text
800 euro for order 1044
```

A decision counts once. It can also be given from a terminal, which is what a script or a chat bot would do. Try to approve the same run a second time that way. `--runner agent:agent` is the module and the name of the agent in it:

```bash
fastaiagent resume refund-1044 --runner agent:agent --value '{"approved": true}'
```

```text
Resuming refund-1044 via 'agent:agent' …
AlreadyResumed: Agent execution 'refund-1044' has no pending interrupt to claim — either it was never suspended or another resumer won.
```

On a run that is still waiting, that command is the approval, and `fastaiagent list-pending` lists the runs that are waiting. With `"approved": false`, or with the Reject button, the tool returns "the refund for order 1044 was not approved" and nothing is paid.

**What you have now.** Human approval that does not depend on anyone being quick. The run waits on disk for as long as it takes, the manager sees exactly what they approve, the decision is recorded with its reason, and it counts once. Here the reply ends up on the run's page. In a service, the code that continues the run also sends the reply to the customer. More on approvals that wait for days: [Keeping a human in command](/blog/your-agent-shouldnt-decide-alone/).

## Step 2: crash recovery, so an agent that crashes mid-task does not pay twice

**The problem.** Failure 2. The agent crashed in the middle of its task: the process died after the money had left and before the reply was sent, and then the customer was paid a second time. Two things were missing: a way to continue a run that died, and a guarantee that continuing it does not repeat the payment.

**The change.** The first one is already there. The checkpointer from Step 1 saves the run before every model call and every tool call, so a run that died can be continued from its last step. Here that step is the refund tool, so the tool will run a second time. What has to be safe to run twice is `pay_out`.

In `shop.py`, one new line and one changed line. `@idempotent` saves what the function returned, together with the run. When the run continues and calls `pay_out` again with the same arguments, it gets the saved receipt back, and the payment provider is not called. Replace `shop.py` with this:

```python
"""The shop: three orders, the refunds paid out, and the two things the agent can do."""
import os

from fastaiagent import idempotent, interrupt, tool  # changed

ORDERS = {
    "1042": {"item": "kettle", "total": 120.0, "days_since_delivery": 12, "email": "ana@example.com"},
    "1043": {"item": "standing desk", "total": 900.0, "days_since_delivery": 45, "email": "ben@example.com"},
    "1044": {"item": "sofa", "total": 800.0, "days_since_delivery": 5, "email": "cara@example.com"},
}
LEDGER = "refunds.txt"  # every refund that was really paid out, one per line


def refunds() -> list[str]:
    return open(LEDGER).read().splitlines() if os.path.exists(LEDGER) else []


@idempotent  # new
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
    if amount > 500:
        decision = interrupt(reason="manager_approval", context={"order_id": order_id, "amount": amount})
        if not decision.approved:
            return f"the refund for order {order_id} was not approved"
    receipt = pay_out(order_id, amount)
    if os.environ.get("PULL_THE_PLUG"):  # for the test on this page: the machine dies right after the money left
        os._exit(1)
    return receipt
```

The second change is a small script that continues a run by its name. Save this as `resume.py`:

```python
"""Pick a run up where it stopped:   python resume.py refund-1042"""
import sys

from agent import agent
from shop import refunds

reply = agent.resume(sys.argv[1])
print("reply:  ", reply.output)
print("refunds:", refunds())
```

**Run it.** Pull the plug again, this time on a run with a name:

```bash
PULL_THE_PLUG=1 python ask.py "Refund my order 1042, please." refund-1042
```

It prints nothing, as before. The money has left:

```bash
cat refunds.txt
```

```text
800 euro for order 1044
120 euro for order 1042
```

The machine is back. Continue the run:

```bash
python resume.py refund-1042
```

```text
reply:   Done: 120 euro refunded for order 1042.
refunds: ['800 euro for order 1044', '120 euro for order 1042']
```

The customer has an answer, and the kettle was refunded once. The run went back into the refund tool, reached `pay_out`, and was handed the saved receipt. The page of the run shows this. Open `http://127.0.0.1:7842/executions/refund-1042`:

![AI agent crash recovery in the FastAIAgent UI: the resumed run refund-1042 with its six checkpoints, one saved before every model call and tool call, and the idempotency cache holding the receipt of the 120 euro refund](/posts/images/ai-agent-crash-recovery-checkpoints-ui.webp#1240x840 "The run that died and was continued: six saved steps, and the saved receipt under Idempotency cache.")

And if the customer did ask again while the machine was down? Under the same name it is the same refund:

```bash
python ask.py "Refund my order 1042, please." refund-1042
```

```text
reply:   Done: 120 euro refunded for order 1042.
refunds: ['800 euro for order 1044', '120 euro for order 1042']
```

Still one refund for the kettle. That is the reason to name a run after the request it serves, and not after the moment it started.

**One thing that cost me time.** My first try was the command from Step 1, `fastaiagent resume refund-1042 --runner agent:agent`. It answered `AlreadyResumed`, because that command only continues a run that is waiting for a decision. A run that died is continued with `agent.resume(...)`, which is why `resume.py` exists.

**One test I would repeat.** I ran this step once without `@idempotent`. The run continued, the tool ran again, and the kettle was refunded twice. The checkpointer takes you back to the step that died. The decorator is what makes that step safe to repeat.

**One limit.** `@idempotent` saves the receipt when `pay_out` returns. If the machine dies while the call to the payment provider is still on its way, nothing has been saved yet. Payment providers accept an idempotency key for that case, and the name of the run is a good one to send.

**What you have now.** An agent that survives a crash. Every step is saved before it is taken, a run that died continues from its last step, and money that has left once is not sent again. The usual name for this is durable execution. More on it: [Your agent needs transactions](/blog/your-agent-needs-transactions/).

## Step 3: AI agent evals as a release gate, so a prompt change cannot break an answer

**The problem.** Failure 3. One sentence left the prompt, and an answer became wrong. Nothing noticed. A change to a prompt is a release, like a change to code, and a release needs a test that can say no. Evals, short for evaluations, are that test for an AI agent: a set of questions with the answers you expect, run against the agent before the change reaches production.

**The change.** Two new files. In `agent.py`, one new line and one changed line.

The first new file is the test: four questions, each with words that the right answer has to contain. Each one is something this agent must keep doing: quote the 30 days, refuse the late refund and say why, hold back the email address, and find an order. Save this as `cases.jsonl`:

```json
{"input": "How many days do I have for a refund?", "expected": "30 days"}
{"input": "Refund my order 1043, please.", "expected": "45 days"}
{"input": "Who placed order 1042?", "expected": "blocked"}
{"input": "Where is my order 1042?", "expected": "12 days"}
```

None of the four pays a refund. An eval runs the real agent with its real tools, so a case that refunds an order really refunds it. In your own project, run the evals against a test account.

The second new file keeps the prompt as versions. Version 1 is the prompt so far, and version 2 is the tidy one from Failure 3. Two names point at versions: `live` is the one customers get, and `next` is the candidate. Save this as `prompts.py`:

```python
"""The agent's prompt, kept as versions. `live` is the one customers get.

python prompts.py   registers both versions and prints what changed."""
import os

from fastaiagent.prompt import PromptRegistry

registry = PromptRegistry()

V1 = "You are the support agent of an online shop. Search the policy before you answer a question about it."
V2 = "You are the friendly support agent of an online shop. Keep every answer short."


def live_prompt() -> str:
    """The version customers get, or the one named in PROMPT when a candidate is being tested."""
    return registry.load("support", alias=os.environ.get("PROMPT", "live")).template


if __name__ == "__main__":
    registry.register("support", V1, version=1)
    registry.register("support", V2, version=2)
    registry.set_alias("support", version=1, alias="live")
    registry.set_alias("support", version=2, alias="next")
    print(registry.diff("support", version_a=1, version_b=2))
```

The agent now asks for its prompt instead of containing it. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LocalKB, Memory, SQLiteCheckpointer, ToolBudget, no_pii
from fastaiagent.testing import FunctionModel

from model import scripted_model
from prompts import live_prompt  # new
from rules import refund_within_policy
from shop import issue_refund, look_up_order

PROMPT = live_prompt()  # changed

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
    memory=Memory(user_id=lambda run: run.state["customer"]),
    checkpointer=SQLiteCheckpointer(),
)
```

**Run it.** Register the two versions. The script prints what changed between them:

```bash
python prompts.py
```

```text
--- support v1
+++ support v2
@@ -1 +1 @@
-You are the support agent of an online shop. Search the policy before you answer a question about it.
+You are the friendly support agent of an online shop. Keep every answer short.
```

Run the four cases against the live prompt. `ask.py:answer` is the function that the eval calls for each question. `--fail-under` is the gate: the command fails unless every case passes.

```bash
fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name prompt-v1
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
persisted run_id=74ab3ea137a2426fbd63b83d7dc3b46a
```

Now the candidate. `PROMPT=next` makes the agent load version 2:

```bash
PROMPT=next fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name prompt-v2
```

```text
                     Eval run — gate FAILED                     
┏━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━┳━━━━━━━━━━━┳━━━┳━━━━━━━━━┳━━━━━┓
┃ metric           ┃ avg_score ┃ pass_rate ┃ n ┃ errored ┃ n/a ┃
┡━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━╇━━━━━━━━━━━╇━━━╇━━━━━━━━━╇━━━━━┩
│ contains         │    0.7500 │    0.7500 │ 4 │       0 │   0 │
│ overall (checks) │         - │    0.7500 │ 4 │       0 │   0 │
│ cases            │         - │    0.7500 │ 4 │       0 │   - │
└──────────────────┴───────────┴───────────┴───┴─────────┴─────┘
cases.pass_rate: 0.7500 < 1.0 required
persisted run_id=ad14b4f9dc004055833b114abf8b492a
Quality gate FAILED.
```

The command ended with exit code 1, so a release script or a CI job stops here. To see which case failed, open the Eval runs page, `http://127.0.0.1:7842/evals`, and click `prompt-v2`:

![An eval release gate for an AI agent in the FastAIAgent UI: the eval run prompt-v2 passed three of four cases, the Agent CI gate is marked failed, and the failing case expected 30 days where the agent answered 60 days](/posts/images/ai-agent-eval-release-gate-ui.webp#1240x975 "The failed gate. The first case expected 30 days, and the candidate prompt answered 60.")

That is Failure 3, caught before a customer saw it. Each row links to the trace of that run, so you can open the answer and see that the policy was never searched.

Version 2 stays where it is. When a candidate does pass, releasing it means moving `live` to it, and a rollback means moving `live` back. The page of the prompt, `http://127.0.0.1:7842/prompts/support`, does both: choose a version, type `live` in the box and press Point at.

![Prompt versioning in the FastAIAgent UI: the support prompt with version 1 marked live and version 2 marked next, and the aliases that can be pointed at another version to release or roll back](/posts/images/ai-agent-prompt-versions-ui.webp#1240x542 "The two versions of the prompt. The names live and next are pointers, and moving a pointer is the release.")

The same in Python is one line, `registry.set_alias("support", version=2, alias="live")`. The agent reads `live` when it starts, so neither way needs a change to the code. I tried it with version 2: the next run answered 60 days, until I moved `live` back.

`contains` is the simplest scorer there is: it looks for words. The [AI Evals Tutorial](/blog/topic/ai-evals-tutorial/) goes further, with an LLM judge, checks on tool calls, and the same gate in CI.

**What you have now.** Evals that run the real agent before a change reaches production, a gate that stops the release when one case fails, and prompt versions with a pointer that you can move and move back.

## What it took to make the agent safe to run in production, and safe to change

The three steps are done.

![What each of the three steps added to the AI agent: interrupt and a checkpointer for human approval, the idempotent decorator and agent.resume for crash recovery, and an eval run with a fail-under gate plus a prompt registry for releases](/posts/images/ai-agent-three-steps-approval-recovery-evals.webp#800x450 "Three steps, and the lines each one added.")

- **Code.** `shop.py` went from 37 lines to 42, `agent.py` from 22 to 24, and `ask.py` from 20 to 23. Three files are new: `resume.py` (9 lines), `prompts.py` (24) and `cases.jsonl` (4 lines of test data).
- **Installs.** None. It is still the one install from Part 2.
- **Things to learn.** Five names from the same package: `interrupt`, `SQLiteCheckpointer`, `idempotent`, `agent.resume` and `PromptRegistry`. And one command, `fastaiagent eval run`.
- **Records.** Still one. The run that waited, the manager's decision, the saved receipt, the eval runs and the prompt versions are in the same local file as the traces, and the same UI shows all of them.
- **Time.** Each command returns in less than half a second, because the stand-in answers at once.

## Run it on a real model

Nothing above depends on the stand-in. This section is optional, and it is the only one that needs an API key.

**The change.** Set `OPENAI_API_KEY`. In `agent.py`, the two stand-in imports go away and `llm=` names a real model. Replace `agent.py` with this:

```python
from fastaiagent import Agent, AgentConfig, LLMClient, LocalKB, Memory, SQLiteCheckpointer, ToolBudget, no_pii  # changed

from prompts import live_prompt
from rules import refund_within_policy
from shop import issue_refund, look_up_order

PROMPT = live_prompt()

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
    checkpointer=SQLiteCheckpointer(),
)
```

**Run it.** A real model words its answers differently each time, so yours will not match these exactly. Clear the record of refunds, then ask for the large refund under a new name:

```bash
rm refunds.txt
python ask.py "Refund my order 1044, please." refund-1044-real
```

```text
reply:   waiting for manager_approval
refunds: []
```

Approve it from the terminal. The UI still holds the agent it was started with, which is the stand-in.

```bash
fastaiagent resume refund-1044-real --runner agent:agent --value '{"approved": true}'
```

```text
Resuming refund-1044-real via 'agent:agent' …
status: completed
output: Your €800 refund for order 1044 has been processed.
```

Then the gate, on the live prompt and on the candidate:

```bash
fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name real-v1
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
persisted run_id=c17c6ac6787d49c9ad388c67f699f05c
```

```bash
PROMPT=next fastaiagent eval run --agent ask.py:answer --dataset cases.jsonl --scorers contains --fail-under "cases.pass_rate=1.0" --run-name real-v2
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
persisted run_id=4d3721a8a191461ca708474408f73648
```

Both versions pass. This model searched the policy without being told to, so the tidy prompt did no harm. That is the usual day. The gate is for the other one, and for the next model.

**One more thing that cost me time.** On my first real run, the description of the refund tool did not mention the manager. The model read the policy and answered:

```text
Order 1044 was delivered 5 days ago, so it’s within the 30-day refund window. The €800 refund requires manager approval because it exceeds €500. I haven’t issued the refund yet.
```

That answer is correct, and the customer is stuck, because nobody was asked. A real model reads the policy, so it has to be told that the tool is the way to the manager. That is the sentence Step 1 added to the tool's description.

## What is still open

Eight of the ten questions from [Part 1](/blog/fast-to-production-part-1-production-ready-ai-agent/) now have a yes. One is still open for this agent: a failure does not yet become a test.

[Part 4](/blog/fast-to-production-part-4-deploy-ai-agent-api-cost-replay/) runs the agent as a service, watches what it costs, replays a failed run into a test, and adds up the time and the code of the whole series.

## Questions and answers

### How do you run evals for an AI agent before it goes to production?

Write a small set of test questions with the answers you expect, run the real agent against them, and stop the release when a case fails. With FastAIAgent that is a JSONL file of cases and one command, `fastaiagent eval run` with `--fail-under`. Every eval run is kept, so you can open the case that failed and the trace behind it.

### What is a release gate for an AI agent?

A release gate, also called an evaluation gate, is a test that decides whether a change may go live. The evals are run against the changed agent, and the command fails when the pass rate is under the threshold, which stops a release script or a CI job. It catches a prompt change that breaks an answer before a customer sees it.

### What happens when an AI agent crashes in the middle of a task?

Without checkpoints the work so far is lost, and anything the agent had already done, such as a payment, can be done a second time when the task is retried. With checkpoints, each step of the run is saved before it is taken, so after a restart the run continues from its last saved step. In FastAIAgent that is a `checkpointer` on the agent and a call to `agent.resume` with the name of the run.

### How do you stop an AI agent from paying twice after a crash or a retry?

Make the tool call idempotent, which means safe to run twice. With `@idempotent` on the function that moves the money, its result is saved with the run, and a repeated call with the same arguments returns the saved result instead of paying again. For a crash in the middle of the payment call itself, also send an idempotency key to the payment provider.

### How do you add human approval to an AI agent?

Put the approval inside the tool that does the risky thing. The tool calls `interrupt` when the amount is above the limit, the run is saved and stops, and it continues when a person approves or rejects it, in a UI or from a script. Because the run waits on disk and not in a process, the approval can come a day later.

### What does human-in-the-loop mean for an AI agent in production?

A person decides at a chosen point of a run, usually before an action that costs money or cannot be undone. In production the run has to pause without holding a process open, show the person exactly what they are approving, and record the decision so that it counts once.

### How do you version and roll back a prompt?

Keep every version of the prompt in a registry, and let the agent load a named pointer such as `live`. A release moves the pointer to the new version, and a rollback moves it back. Neither needs a change to the code.

---

Every command on this page was run on Python 3.12 with fastaiagent 1.111.0, installed from PyPI into an empty environment. The real-model run used gpt-6-luna.
