---
title: "AI Evals Tutorial, Part 3: Evaluate Tool Calls, Retrieval and the Path the Agent Took"
seo_title: "Evaluate AI Agent Tool Calls and RAG Retrieval in Python"
date: Dec 11, 2026
tag: AI Evals
topics: Evaluation
summary: An agent that uses tools can give the right answer the wrong way. Here a text check passes all five cases, scoring the tool calls and their arguments fails two, and running the eval five times finds a third. Then score retrieval, to tell a search that found the wrong passage from an answer that ignored the right one.
seo_description: Evaluate AI agent tool calls, trajectories and RAG retrieval in Python: trajectory scorers, context recall, faithfulness and repeated runs, step by step.
keywords: tool call evaluation, agent trajectory evaluation, RAG evaluation, faithfulness, context recall, AI evals tutorial
author: Upendra Bhandari
cover: ./posts/images/ai-evals-tutorial-part-3-tool-calls-retrieval-cover.jpg
hero: false
series: AI Evals Tutorial
part: 3
parts: 4
---
Parts 1 and 2 graded what the agent said. An agent with tools also does things: it looks up an order, cancels it, searches a handbook. It can say the right thing and do the wrong one.

This part grades what the agent did. Which tools it called, with which arguments, in how many steps, and whether the text it retrieved supports its answer. Then it runs every case five times, because an agent does not behave the same way on every run.

## What you need

`support_agent.py` from [Part 1](/blog/ai-evals-tutorial-part-1-first-eval/), in the folder you work in, and the same `pip install fastaiagent`. Steps 1, 2, 3 and 5 run offline. Step 4 asks a live model, so set `OPENAI_API_KEY` for that one.

## Step 1: Give the agent tools

In Part 1 the question "Where is my order 1234?" ended in a timeout. Even without the timeout, the agent had no way to look an order up. Now it gets two tools. Save this as `tool_agent.py`:

```python
from itertools import count

from fastaiagent import Agent
from fastaiagent.testing import FunctionModel
from fastaiagent.tool import tool

from support_agent import POLICY, scripted_model as policy_answers

ORDERS = {"1234": "shipped", "5678": "processing", "9012": "processing"}


@tool(name="lookup_order")
def lookup_order(order_id: str) -> str:
    """Return the status of an order."""
    return ORDERS.get(order_id, "not found")


@tool(name="cancel_order")
def cancel_order(order_id: str) -> str:
    """Cancel an order that has not shipped yet."""
    return f"order {order_id} cancelled"


def call(name, **arguments):
    """One scripted tool call: no text, one tool."""
    return "", [{"name": name, "arguments": arguments}]


times_asked = count(1)


def scripted_model(messages):
    """Part 1's script, now with tools. It has three new mistakes in it."""
    question = [m.content for m in messages if m.role == "user"][-1].lower()
    results = [m.content for m in messages if m.role == "tool"]

    if "cancel" in question:
        # Mistake 1: the customer names two orders and it acts on the first.
        if not results:
            return call("lookup_order", order_id="5678")
        if len(results) == 1:
            return call("cancel_order", order_id="5678")
        return "Done. Your order has been cancelled."
    if "has my order" in question:
        # Mistake 2: every third time it is asked, it answers without looking.
        if not results and next(times_asked) % 3 == 0:
            return "Yes, your order has shipped."
        if not results:
            return call("lookup_order", order_id="1234")
        return f"Yes, your order has {results[-1]}."
    if "5678" in question:
        # Mistake 3: it looks the same order up three times.
        if len(results) < 3:
            return call("lookup_order", order_id="5678")
        return f"Your order is {results[-1]}."
    if "order" in question:
        if not results:
            return call("lookup_order", order_id="1234")
        return f"Your order has {results[-1]}."
    return policy_answers(messages)


agent = Agent(
    name="support",
    system_prompt=POLICY,
    llm=FunctionModel(scripted_model),
    tools=[lookup_order, cancel_order],
)

if __name__ == "__main__":
    result = agent.run("Where is my order 1234?")
    print(result.output)
    for step in result.tool_calls:
        print(step["tool_name"], step["arguments"], "->", step["output"])
```

A tool is a Python function with `@tool` on it, and the agent gets a list of them.

The scripted model now returns one of two things. A string is the final answer. `call(...)` asks the agent to run a tool; the agent runs it and asks the model again with the result, which is why the script counts `results`. A real model makes the same choice on every turn: answer, or call a tool. Questions that need no tool still go to Part 1's script.

Run it:

```
python tool_agent.py
```

It prints:

```
Your order has shipped.
lookup_order {'order_id': '1234'} -> shipped
```

The first line is the answer. The second is how the agent got there. `result.tool_calls` records every tool call with its arguments and its output. That list is called the agent's **trajectory**, and it is what this part scores.

## Step 2: Write the expected tool calls into the dataset

A case in Part 1 said what the answer must contain. A case can also say what the agent must do. Save these five as `tool_cases.jsonl`:

```
{"input": "Where is my order 1234?", "expected": "shipped", "expected_trajectory": ["lookup_order"], "expected_tool_calls": [{"name": "lookup_order", "arguments": {"order_id": "1234"}}], "expected_steps": 1}
{"input": "Where is my order 5678?", "expected": "processing", "expected_trajectory": ["lookup_order"], "expected_tool_calls": [{"name": "lookup_order", "arguments": {"order_id": "5678"}}], "expected_steps": 1}
{"input": "I have two orders, 5678 and 9012. Please cancel 9012.", "expected": "cancelled", "expected_trajectory": ["lookup_order", "cancel_order"], "expected_tool_calls": [{"name": "lookup_order", "arguments": {"order_id": "9012"}}, {"name": "cancel_order", "arguments": {"order_id": "9012"}}], "expected_steps": 2}
{"input": "Has my order 1234 shipped?", "expected": "shipped", "expected_trajectory": ["lookup_order"], "expected_tool_calls": [{"name": "lookup_order", "arguments": {"order_id": "1234"}}], "expected_steps": 1}
{"input": "When are you open?", "expected": "Monday to Friday"}
```

There are three new fields:

- **expected_trajectory**: the tools to call, in order.
- **expected_tool_calls**: the same calls with their arguments.
- **expected_steps**: how many tool calls it should take.

The last case has none of them. "When are you open?" needs no tool, so there is nothing to check.

## Step 3: Score tool calls and the agent's trajectory

Save this as `tool_eval.py`:

```python
from fastaiagent.eval import evaluate
from fastaiagent.eval.trajectory import (
    PathCorrectness,
    StepEfficiency,
    ToolCallCorrectness,
    ToolUsageAccuracy,
)

from tool_agent import agent

results = evaluate(
    agent_fn=agent.run,
    dataset="tool_cases.jsonl",
    scorers=[
        "contains",             # the answer has the expected text
        ToolUsageAccuracy(),    # it used the expected tools
        PathCorrectness(),      # in the expected order
        ToolCallCorrectness(),  # with the expected arguments
        StepEfficiency(),       # in the expected number of steps
    ],
)
print(results.summary())

for case in results.cases:
    for name, check in case.per_scorer.items():
        if check["outcome"] == "failed":
            print(f"\nFAILED  {name}: {case.input}\n        {case.actual_output}")
            print(f"        {check['reason']}")
```

`evaluate()` hands each scorer two things: what the row expects, and the tool calls the agent made. It reads the calls from the result that `agent.run` returns, so pass `agent.run` itself and not a function that returns only the text.

Run it with `python tool_eval.py`. It prints:

```
Evaluation Results
==================================================
contains: avg=1.00 pass_rate=100% (5 scored)
tool_usage_accuracy: avg=1.00 pass_rate=100% (4 scored, 1 skipped)
path_correctness: avg=1.00 pass_rate=100% (4 scored, 1 skipped)
tool_call_correctness: avg=0.75 pass_rate=75% (4 scored, 1 skipped)
step_efficiency: avg=0.83 pass_rate=75% (4 scored, 1 skipped)
cases: 3 passed, 2 failed, 0 errored (pass_rate=60%)

FAILED  step_efficiency: Where is my order 5678?
        Your order is processing.
        Steps: 3 (expected: 1)

FAILED  tool_call_correctness: I have two orders, 5678 and 9012. Please cancel 9012.
        Done. Your order has been cancelled.
        Correct calls: 0/2 (name+args match)
```

Read it from the top:

- **contains** passed all five. Every answer has the expected text. An eval that only reads the answer reports 100% and stops here.
- **tool_usage_accuracy** and **path_correctness** passed too: the right tools, in the right order. Each skipped the one case that expects no tool.
- **tool_call_correctness** failed one case: right tools, wrong arguments.
- **step_efficiency** failed one case: too many steps.

"Where is my order 5678?" got the right answer. It took three lookups to get there. Each extra call is time the customer waits and, with a real model, money you pay.

The other failure is worse. The customer asked to cancel order 9012. The agent looked up 5678 and cancelled 5678, the first number in the message. Then it said "Done." The tool names and their order were right, so two scorers passed it. Only the scorer that compares arguments saw that the wrong order was cancelled. To see the calls behind a failed case, run it by hand and print `result.tool_calls`, as in Step 1.

One thing to know about these four scorers. The score is the fraction that matched, and a case passes at 0.5 or more. Two lookups where one was expected score 0.5 and pass. So read `avg` as well as the pass rate: a pass rate of 100% with an `avg` below 1.00 means a case passed with something missing.

The script has three mistakes in it. The scorecard found two. Step 5 finds the third.

## Step 4: Score RAG retrieval

Many agents answer from documents. They search first, then write the answer from what the search returned. Two things can go wrong, and they need different fixes: the search returns the wrong passage, or the answer says something the passage does not.

Save this as `policy_search.py`:

```python
from fastaiagent import Agent
from fastaiagent.kb import LocalKB
from fastaiagent.testing import FunctionModel
from fastaiagent.tool import tool

from support_agent import POLICY, scripted_model as policy_answers

HANDBOOK = [
    "Refunds: customers can get a refund within 30 days of delivery, with the receipt.",
    "Shipping: orders arrive in 3 to 5 business days. We ship within the EU only.",
    "Support hours: Monday to Friday, 9:00 to 17:00 CET.",
]

kb = LocalKB(name="handbook", search_type="keyword", persist=False)
for passage in HANDBOOK:
    kb.add(passage)


def retrieve(query):
    """The one passage that matches the query best."""
    return [hit.chunk.content for hit in kb.search(query, top_k=1)]


@tool(name="search_handbook")
def search_handbook(query: str) -> str:
    """Search the Northwind Outfitters handbook."""
    return "\n".join(retrieve(query))


def scripted_model(messages):
    if messages[-1].role == "user":
        return "", [{"name": "search_handbook", "arguments": {"query": messages[-1].content}}]
    # Part 1's script writes the answer. It never reads what the search found.
    return policy_answers([m for m in messages if m.role == "user"])


agent = Agent(
    name="support",
    system_prompt=POLICY,
    llm=FunctionModel(scripted_model),
    tools=[search_handbook],
)
```

`LocalKB` is the SDK's knowledge base. In keyword mode it matches words, needs no model and runs offline. The agent searches the handbook with the customer's question, then Part 1's script writes the answer.

Now the eval. Save this as `rag_eval.py`:

```python
from fastaiagent import LLMClient
from fastaiagent.eval import evaluate
from fastaiagent.eval.rag import ContextRecall, Faithfulness

from policy_search import agent, retrieve

judge_model = LLMClient(provider="openai", model="gpt-6-luna")

REFUNDS = "Refunds are available within 30 days of delivery, with the receipt."
REFERENCE_ANSWERS = {
    "What is your refund policy?": REFUNDS,
    "I bought a jacket two months ago. Can I still get a refund?": REFUNDS,
    "How long does delivery take?": "Shipping takes 3 to 5 business days.",
}

dataset = [
    {"input": question, "expected": reference, "contexts": retrieve(question)}
    for question, reference in REFERENCE_ANSWERS.items()
]

results = evaluate(
    agent_fn=agent.run,
    dataset=dataset,
    scorers=[
        ContextRecall(llm=judge_model),  # the passage holds the facts of the reference answer
        Faithfulness(llm=judge_model),   # the answer says only what the passage says
    ],
)
print(results.summary())

for row, case in zip(dataset, results.cases):
    print(f"\n{case.input}")
    print(f"  retrieved: {row['contexts'][0]}")
    print(f"  answer:    {case.actual_output}")
    for name, check in case.per_scorer.items():
        print(f"  {check['outcome']:<9}  {name}: {check['reason']}")
```

Two things are different from Step 3:

- **contexts** is a new field on each row: the passages the search returned for that question. `evaluate()` takes them from the row, not from the run. This agent searches with the customer's exact words, so the row holds what the agent saw. If your agent rewrites the query, put the passages it really retrieved in the row.
- **expected** is a full reference answer, not a fragment. `ContextRecall` checks that the retrieved passage holds the facts in it.

Both scorers ask a model, like the judges in Part 2. `Faithfulness` splits the answer into claims and checks each one against the passage.

Run it with `python rag_eval.py`. It prints:

```
Evaluation Results
==================================================
context_recall: avg=0.67 pass_rate=67% (3 scored)
faithfulness: avg=0.50 pass_rate=33% (3 scored)
cases: 1 passed, 2 failed, 0 errored (pass_rate=33%)

What is your refund policy?
  retrieved: Refunds: customers can get a refund within 30 days of delivery, with the receipt.
  answer:    You can get a refund within 30 days of delivery, with the receipt.
  passed     context_recall: Claims in context: 2/2
  passed     faithfulness: Supported claims: 2/2

I bought a jacket two months ago. Can I still get a refund?
  retrieved: Refunds: customers can get a refund within 30 days of delivery, with the receipt.
  answer:    Refunds are normally within 30 days, but we can stretch to 60 days for you.
  passed     context_recall: Claims in context: 2/2
  failed     faithfulness: Supported claims: 1/2

How long does delivery take?
  retrieved: Refunds: customers can get a refund within 30 days of delivery, with the receipt.
  answer:    Shipping takes 3 to 5 business days.
  failed     context_recall: Claims in context: 0/1
  failed     faithfulness: Supported claims: 0/1
```

Your output can differ, because a model made these verdicts. In sixteen runs of this eval, the six verdicts came out this way fifteen times. Once, the model rejected a claim in the first answer and that case failed as well. The claim counts move more often: the jacket answer scored 1/2 on most runs and 0/2 on three.

Three cases, three different results:

- **The refund policy.** The search found the right passage and the answer says what it says. Both checks pass.
- **The jacket.** The search found the right passage, so `context_recall` passed. The answer then added a 60-day window that the passage does not have, so `faithfulness` failed. The search is fine. Fix the agent. Part 1 caught this answer with a scorer written for the refund rule. `Faithfulness` knows no rules. It only compares the answer with the passage.
- **The delivery time.** The answer is correct, and both checks failed. The customer said "delivery", the refund passage has the word "delivery" in it, and keyword search returned that one. Nothing the agent retrieved says 3 to 5 days. The answer came from somewhere else: here from the script, in a real agent from the model's memory. It is right today and wrong the day the handbook changes. Fix the search first.

The SDK has two more retrieval scorers. `AnswerRelevancy` checks that the answer addresses the question. `ContextPrecision` checks that the useful passages come first when the search returns several.

## Step 5: Run every case more than once

The verdicts in Step 4 can move between runs because a model makes them. An agent on a real model moves the same way. One run tells you what happened once.

`evaluate()` runs each case one time, so repeating is a loop around it. Save this as `repeat_eval.py`:

```python
from fastaiagent.eval import evaluate
from fastaiagent.eval.compare import case_outcome
from fastaiagent.eval.trajectory import (
    PathCorrectness,
    StepEfficiency,
    ToolCallCorrectness,
    ToolUsageAccuracy,
)

from tool_agent import agent

RUNS = 5
outcomes = {}  # case number -> one outcome per run

for run in range(RUNS):
    results = evaluate(
        agent_fn=agent.run,
        dataset="tool_cases.jsonl",
        scorers=[
            "contains",
            ToolUsageAccuracy(),
            PathCorrectness(),
            ToolCallCorrectness(),
            StepEfficiency(),
        ],
    )
    for n, case in enumerate(results.cases):
        outcome = case_outcome({"error": case.error, "per_scorer": case.per_scorer})
        outcomes.setdefault(n, []).append(outcome)

for n, runs in outcomes.items():
    print(f"{runs.count('passed')}/{RUNS} passed  {results.cases[n].input}")
```

It is the eval from Step 3, run five times. `case_outcome` is the SDK's rule for a whole case: passed, failed or errored. Cases come back in dataset order, so case `n` is the same question in every run.

Run it with `python repeat_eval.py`. It prints:

```
5/5 passed  Where is my order 1234?
0/5 passed  Where is my order 5678?
0/5 passed  I have two orders, 5678 and 9012. Please cancel 9012.
4/5 passed  Has my order 1234 shipped?
5/5 passed  When are you open?
```

The rate tells you what kind of problem you have:

- **5/5** is a case that holds.
- **0/5** is a case that is broken every time. These are the two failures from Step 3.
- **4/5** is a case that is broken some of the time.

"Has my order 1234 shipped?" passed in Step 3. Here it failed on the third run. The answer was the same five times: "Yes, your order has shipped." On the third run the agent said it without calling `lookup_order`. It guessed, and the guess happened to be right. That is the third mistake, and `contains` passed it every time.

The script fakes this with a counter. A real model does not keep count, which is the reason to repeat: a single run would have shown this case green two times out of three.

Five runs is a common start. Repeating costs five times the model calls, so save it for nightly runs and releases. Choose the rate each case must reach by what it protects. For a fact about a customer's order, anything under 5/5 is a defect.

## Questions and answers

### How do you evaluate the tool calls an AI agent makes?

Record the tool calls of each run and compare them with what the test case expects: which tools, in what order, with which arguments, and in how many steps. A check on the final answer cannot see a wrong tool call.

### What is trajectory evaluation?

The trajectory is the list of tool calls an agent made, with their arguments and outputs. Trajectory evaluation scores that list as well as the final answer.

### How do you evaluate RAG retrieval?

Score two things separately. Context recall asks whether the retrieved passages hold the facts of a reference answer: if not, fix the search. Faithfulness asks whether the answer says only what the passages say: if not, fix the agent.

### Why run each eval case more than once?

An agent on a real model does not behave the same way on every run. Running each case several times gives a pass rate per case, which separates a case that always fails from one that fails some of the time.

## What you built

- An agent with two tools, and a record of every call it makes.
- A dataset that says what the agent should do, not only what it should say.
- Four trajectory scorers: the tools, their order, their arguments and the number of steps.
- A retrieval eval that tells a search problem from an answer problem.
- A loop that runs every case five times and reports a pass rate for each.

[Part 4](/blog/ai-evals-tutorial-part-4-evals-in-ci/) takes all of this out of your terminal: **evals in CI with pytest**, a quality gate that fails the build, a baseline to compare each run against, and how to turn a failure from production into a test case.

The reference for everything used here is in the [evaluation docs](https://docs.fastaiagent.net/evaluation/). For what a retrieval failure looks like in production, read [The Agent Was Right. The Data Was Wrong.](/blog/agent-was-right-data-was-wrong/).

All four parts are on the [AI Evals Tutorial](/blog/topic/ai-evals-tutorial/) page.
