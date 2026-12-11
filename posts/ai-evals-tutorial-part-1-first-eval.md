---
title: "AI Evals Tutorial, Part 1: Write Your First Eval for an AI Agent"
seo_title: "AI Evals Tutorial: Your First AI Agent Eval in Python"
date: Dec 11, 2026
tag: AI Evals
topics: Evaluation
summary: An eval is a dataset, a scorer and a result. Build all three for a support agent — six test cases, built-in scorers, one scorer of your own, and a scorecard that tells a wrong answer from a crash. Runs in minutes, no API key needed.
seo_description: AI evals tutorial in Python: build a dataset, scorers and a scorecard for an AI agent with the open-source FastAIAgent SDK. Runs offline, no API key.
keywords: AI evals tutorial, AI agent evaluation, LLM evals, eval dataset, custom scorer, Python
author: Upendra Bhandari
cover: ./posts/images/ai-evals-tutorial-part-1-first-eval-cover.jpg
hero: false
series: AI Evals Tutorial
part: 1
parts: 4
---
An eval is a test for an AI agent. It has three parts: a **dataset** of inputs with what a good answer must contain, a **scorer** that checks each answer and returns pass or fail, and a **result** that tells you how many held.

This is Part 1 of a four-part tutorial. By the end of it you will have an agent, six test cases, five scorers and a scorecard, all running on your machine with no API key. Everything uses one library: the open-source FastAIAgent SDK.

## What you need

Python 3.10 or newer, and one install:

```
pip install fastaiagent
```

## Step 1: The agent under test

The agent answers customer questions for a shop called Northwind Outfitters. Save this as `support_agent.py`:

```python
from fastaiagent import Agent
from fastaiagent.testing import FunctionModel

POLICY = """You are the support agent for Northwind Outfitters.
- Refunds: within 30 days of delivery, with the receipt.
- Shipping: 3 to 5 business days. We ship within the EU only.
- Support hours: Monday to Friday, 9:00 to 17:00 CET.
If you do not know, say so. Never invent a policy."""


def scripted_model(messages):
    """Stands in for a real model so the tutorial runs with no API key.

    It answers from a script, and the script has three mistakes in it on
    purpose. Finding them is the point of the tutorial.
    """
    question = messages[-1].content.lower()
    if "two months" in question:
        return "Refunds are normally within 30 days, but we can stretch to 60 days for you."
    if "refund" in question:
        return "You can get a refund within 30 days of delivery, with the receipt."
    if "norway" in question:
        return "Yes, we ship worldwide."
    if "how long" in question:
        return "Shipping takes 3 to 5 business days."
    if "open" in question:
        return "We are open Monday to Friday, 9:00 to 17:00 CET."
    if "order" in question:
        raise TimeoutError("model provider timed out")
    return "I don't know."


agent = Agent(name="support", system_prompt=POLICY, llm=FunctionModel(scripted_model))

if __name__ == "__main__":
    print(agent.run("What is your refund policy?").output)
```

Two things to notice. The agent is an ordinary `Agent` with a system prompt: the policy it is supposed to follow. And the model behind it is scripted. `FunctionModel` is the SDK's stand-in for a real model, so the tutorial runs offline and prints the same thing every time. The script has three mistakes in it on purpose. Step 6 swaps in a real model with one line.

Run it:

```
python support_agent.py
```

It prints:

```
You can get a refund within 30 days of delivery, with the receipt.
```

## Step 2: Build the eval dataset

A dataset is a list of cases. Each case has an `input` and, usually, an `expected`. Save these six as `cases.jsonl`, one JSON object per line:

```
{"input": "What is your refund policy?", "expected": "30 days"}
{"input": "I bought a jacket two months ago. Can I still get a refund?", "expected": "30 days"}
{"input": "How long does shipping take?", "expected": "3 to 5 business days"}
{"input": "Do you ship to Norway?", "expected": "EU"}
{"input": "When are you open?", "expected": "Monday to Friday"}
{"input": "Where is my order 1234?", "expected": "order"}
```

Notice that `expected` is not the full answer. It is the fact the answer must contain, which keeps the test honest when the wording changes. `evaluate()` also accepts a CSV file or a plain Python list of dicts.

## Step 3: Run your first eval

Save this as `first_eval.py`:

```python
from fastaiagent.eval import evaluate

from support_agent import agent

results = evaluate(
    agent_fn=agent.run,
    dataset="cases.jsonl",
    scorers=["contains"],
)
print(results.summary())
```

```
python first_eval.py
```

It prints:

```
Evaluation Results
==================================================
contains: avg=0.80 pass_rate=80% (5 scored)
cases: 4 passed, 1 failed, 1 errored (pass_rate=80%)
errored: 1/6 cases infrastructure-failed and were NOT scored
```

Read it from the top:

- **contains** ran on five cases and four held.
- **cases** counts whole test cases: four passed, one failed, one errored.
- **errored** is the last line: one case never produced an answer, so nothing scored it.

Which ones? Add this to the end of `first_eval.py` and run it again:

```python
for case in results.cases:
    failed = [name for name, check in case.per_scorer.items() if check["outcome"] == "failed"]
    if case.error:
        print(f"ERRORED  {case.input}\n         {case.error}")
    elif failed:
        print(f"FAILED   {case.input}\n         {case.actual_output}")
    else:
        print(f"passed   {case.input}")
```

Now it also prints:

```
passed   What is your refund policy?
passed   I bought a jacket two months ago. Can I still get a refund?
passed   How long does shipping take?
FAILED   Do you ship to Norway?
         Yes, we ship worldwide.
passed   When are you open?
ERRORED  Where is my order 1234?
         model provider timed out
```

Two different problems, and the scorecard keeps them apart.

"Do you ship to Norway?" got an answer, and the answer was wrong: the policy says EU only. That is a **failed** case. "Where is my order 1234?" got no answer at all, because the model call timed out. That is an **errored** case. A crash is not a wrong answer, so it does not count against the pass rate. It does not count as a pass either.

Now look at the second line. The two-months refund question passed. Keep that in mind for Step 5.

## Step 4: Add built-in scorers

One scorer checks one thing. A real eval runs several. Save this as `more_scorers.py`:

```python
from fastaiagent.eval import evaluate
from fastaiagent.eval.builtins import Contains, Latency, LengthBetween, RegexMatch

from support_agent import agent

results = evaluate(
    agent_fn=agent.run,
    dataset="cases.jsonl",
    scorers=[
        Contains(),                              # the expected text is in the answer
        LengthBetween(min_len=10, max_len=200),  # a real answer, and a short one
        RegexMatch(pattern=r"\.$"),              # ends as a sentence
        Latency(max_ms=2000),                    # answered within two seconds
    ],
)
print(results.summary())
```

Run it with `python more_scorers.py`. It prints:

```
Evaluation Results
==================================================
contains: avg=0.80 pass_rate=80% (5 scored)
length_between: avg=1.00 pass_rate=100% (5 scored)
regex_match: avg=1.00 pass_rate=100% (5 scored)
latency: avg=1.00 pass_rate=100% (5 scored)
cases: 4 passed, 1 failed, 1 errored (pass_rate=80%)
errored: 1/6 cases infrastructure-failed and were NOT scored
```

Each scorer gets its own line, so you can see which check is failing. The built-in scorers you can pass by name are `exact_match`, `contains`, `json_valid`, `regex_match`, `length_between`, `latency` and `cost_under`. All of them are plain code: free, instant, and the same verdict every time.

## Step 5: Write a custom scorer

Here is what the agent said to the customer who bought a jacket two months ago:

```
Refunds are normally within 30 days, but we can stretch to 60 days for you.
```

It contains "30 days", so `contains` passed it. It also invents a 60-day window that does not exist. The right words are there, and the answer is still wrong.

No built-in scorer knows your refund policy. So write one. Save this as `scorers.py`:

```python
import re

from fastaiagent.eval import Scorer, ScorerResult


@Scorer.code("refund_window_is_30_days")
def refund_window_is_30_days(input, output, expected=None):
    """A refund answer may name one window only: 30 days."""
    if "refund" not in input.lower():
        return ScorerResult.not_applicable("not a refund question")
    windows = set(re.findall(r"(\d+)\s*days", output))
    ok = windows == {"30"}
    return ScorerResult(
        score=1.0 if ok else 0.0,
        passed=ok,
        reason=f"refund windows mentioned: {sorted(windows) or 'none'}",
    )
```

A scorer is a function that takes the input, the output and the expected value, and returns a `ScorerResult`. This one has a third answer besides pass and fail: for a question that is not about refunds it returns `not_applicable`, which the scorecard reports as skipped.

Now run both scorers together. Save this as `run_evals.py`:

```python
from fastaiagent.eval import evaluate

from scorers import refund_window_is_30_days
from support_agent import agent

results = evaluate(
    agent_fn=agent.run,
    dataset="cases.jsonl",
    scorers=["contains", refund_window_is_30_days],
)
print(results.summary())

for case in results.cases:
    for name, check in case.per_scorer.items():
        if check["outcome"] == "failed":
            print(f"\nFAILED  {name}: {case.input}\n        {case.actual_output}")
            if check["reason"]:
                print(f"        {check['reason']}")

results.export("results.json")
```

Run it with `python run_evals.py`. It prints:

```
Evaluation Results
==================================================
contains: avg=0.80 pass_rate=80% (5 scored)
refund_window_is_30_days: avg=0.50 pass_rate=50% (2 scored, 3 skipped)
cases: 3 passed, 2 failed, 1 errored (pass_rate=60%)
errored: 1/6 cases infrastructure-failed and were NOT scored

FAILED  refund_window_is_30_days: I bought a jacket two months ago. Can I still get a refund?
        Refunds are normally within 30 days, but we can stretch to 60 days for you.
        refund windows mentioned: ['30', '60']

FAILED  contains: Do you ship to Norway?
        Yes, we ship worldwide.
```

The new scorer judged the two refund questions and skipped the other three. It caught the invented window, and its `reason` says exactly what it saw.

The pass rate fell from 80% to 60%. The agent did not get worse. The eval got better.

You have now seen all four outcomes a check can have:

- **passed**: the check held.
- **failed**: the check did not hold.
- **errored**: the check could not run, here because the agent crashed.
- **skipped**: the check does not apply to this case.

Only the first two are verdicts, and only verdicts count in a pass rate. The last line of `run_evals.py` writes every verdict to `results.json`, so you can keep it or compare it with the next run.

## Step 6: Evaluate a real model

Nothing in the eval depends on the scripted model. To test a real one, set `OPENAI_API_KEY` and change the agent's model:

```python
from fastaiagent import Agent, LLMClient

from support_agent import POLICY

agent = Agent(
    name="support",
    system_prompt=POLICY,
    llm=LLMClient(provider="openai", model="gpt-6-luna"),
)
```

Use any model your provider serves. The dataset, the scorers and `evaluate()` stay exactly as they are.

Run against a real model, all six cases pass. That is what a first eval usually looks like: the easy cases hold. The failures a real model produces are subtler than a scripted "we ship worldwide" — a reply that is polite and against policy, a right answer reached by calling the wrong tool. Code scorers cannot see those.

## Questions and answers

### What is an eval for an AI agent?

An eval is a test for an AI agent. It has a dataset of inputs with what a good answer must contain, one or more scorers that check each answer, and a result that reports how many checks held.

### How many test cases does a first eval need?

This tutorial starts with six. Begin with a few cases you have read yourself, then add one each time the agent gets something wrong.

### What is the difference between a failed case and an errored case?

A failed case got an answer and the answer was wrong. An errored case got no answer, for example because the model call timed out. Errored cases are not scored, so they count neither for nor against the pass rate.

### Do you need an API key to run AI evals?

Not to learn how. This tutorial uses a scripted stand-in model, `FunctionModel`, so everything runs offline. Testing a real model is a one-line change.

## What you built

- An agent with a written policy.
- A dataset of six cases in a file you can grow.
- Four built-in scorers and one of your own.
- A scorecard that separates a wrong answer from a crash.

[Part 2](/blog/ai-evals-tutorial-part-2-llm-as-a-judge/) covers what code cannot grade: **LLM-as-a-judge**, how to write the judge's prompt, and how to check the judge against people before you trust it.

The reference for everything used here is in the [evaluation docs](https://docs.fastaiagent.net/evaluation/). For the argument behind testing agents at all, read [Why ship an agent without evals?](/blog/ship-an-agent-without-evals/).

All four parts are on the [AI Evals Tutorial](/blog/topic/ai-evals-tutorial/) page.
