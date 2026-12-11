---
title: "AI Evals Tutorial, Part 4: Run Evals in CI and Turn Production Failures into Tests"
seo_title: "AI Agent Evals in CI with pytest and GitHub Actions"
date: Dec 11, 2026
tag: AI Evals
topics: Evaluation
summary: Evals only protect you if they run on every change. Write the suite as pytest tests, fail the build under a pass rate, catch regressions against a saved baseline, and run it all in GitHub Actions. Then turn a production failure into a new test case.
seo_description: Run AI agent evals in CI: pytest tests, a pass-rate quality gate, baseline regression checks, GitHub Actions, and production failures turned into tests.
keywords: AI evals in CI, pytest, GitHub Actions, regression testing, quality gate, AI evals tutorial
author: Upendra Bhandari
cover: ./posts/images/ai-evals-tutorial-part-4-evals-in-ci-cover.jpg
hero: false
series: AI Evals Tutorial
part: 4
parts: 4
---
An eval you run by hand protects you until the day you forget to run it. An eval that runs on every change, and can stop a merge, protects you every day.

This is Part 4, the last part. You will turn the eval from Part 1 into pytest tests, fail the build when the pass rate is too low, catch a regression against a saved baseline, run all of it in GitHub Actions, and turn a production failure into a new test. Everything runs on your machine with no API key.

## What you need

The three files from [Part 1](/blog/ai-evals-tutorial-part-1-first-eval/) in one folder: `support_agent.py`, `cases.jsonl` and `scorers.py`. And pytest, which the SDK does not install for you:

```
pip install fastaiagent pytest
```

The SDK ships a pytest plugin. pytest finds it by itself, so there is nothing to configure.

## Step 1: Turn the eval into a pytest test

Save this as `test_support.py`:

```python
from fastaiagent.eval import pytest_dataset

from scorers import refund_window_is_30_days
from support_agent import agent

SCORERS = ["contains", refund_window_is_30_days]


@pytest_dataset("cases.jsonl")
def test_support_agent(eval_case, evaluate_one):
    evaluate_one(agent.run, scorers=SCORERS)
```

`pytest_dataset` turns every row of `cases.jsonl` into its own test. `evaluate_one` comes from the plugin: it runs the agent on the row's input, scores the answer, and fails the test if a check fails. The scorers are the two Part 1 ended with.

Run it:

```
pytest test_support.py -q --tb=short
```

The two options keep pytest's own output short. It prints this, with two of the three failures cut:

```
.F.F.F                                                                   [100%]
=================================== FAILURES ===================================
_ test_support_agent[I bought a jacket two months ago. Can I still get a refund?] _
test_support.py:11: in test_support_agent
    evaluate_one(agent.run, scorers=SCORERS)
../venv/lib/python3.12/site-packages/fastaiagent/eval/pytest_plugin.py:773: in _run
    pytest.fail(_format_failure(record))
E   Failed: fastaiagent eval case failed.
E     input:    'I bought a jacket two months ago. Can I still get a refund?'
E     expected: '30 days'
E     actual:   'Refunds are normally within 30 days, but we can stretch to 60 days for you.'
E     scorers:
E       - contains: passed score=1.0 reason=None
E       - refund_window_is_30_days: failed score=0.0 reason=refund windows mentioned: ['30', '60']
...
=============================== fastaiagent eval ===============================
Scorecard
==================================================
contains               avg=0.80  pass_rate=80%  (n=5)
refund_window_is_30_days avg=0.50  pass_rate=50%  (n=2, n/a=3)
--------------------------------------------------
checks pass_rate=71%  (overall.pass_rate)
cases: 3 passed, 2 failed, 1 errored  (cases.pass_rate=60%)
errored (unscored)=1
persisted run_id=c88b82c276ad4859b8dfe6a6b6b4690a (Local UI: /evals/c88b82c276ad4859b8dfe6a6b6b4690a)
...
3 failed, 3 passed in 0.09s
```

Run ids, timings, file paths and the width of the `====` rules will differ on your machine, here and in every block below. The verdicts will not.

A failed case prints its input, the expected text, the actual answer, and each scorer's verdict with its reason. Under the failures the plugin adds its scorecard. The `cases:` line is the one Part 1 ended on: 3 passed, 2 failed, 1 errored.

The new thing is not on the screen. Ask the shell how the run ended:

```
echo $?
```

It prints:

```
1
```

Zero means success. Anything else means failure, and that number is all a CI system reads. The eval can now stop a build.

## Step 2: Add a quality gate on the pass rate

All or nothing is the right rule for six scripted cases. With two hundred cases and a real model it is the wrong one. A real model does not answer the same way every time, so some case fails on most days, the build is always red, and people stop looking at it.

So gate the suite on a pass rate, and keep the hard rule for the few answers that must never be wrong. Change `test_support.py` to this:

```python
from fastaiagent.eval import case, pytest_dataset

from scorers import refund_window_is_30_days
from support_agent import agent

SCORERS = ["contains", refund_window_is_30_days]


@pytest_dataset("cases.jsonl")
def test_support_agent(eval_case, evaluate_one):
    # Record the verdict. The gate decides at the end of the run.
    evaluate_one(agent.run, scorers=SCORERS, assert_pass=False)


@case(input="Can I get a refund after 45 days?", expected="30 days")
def test_refund_window_is_never_stretched(evaluate_one):
    # No pass rate excuses this one. It fails the build by itself.
    evaluate_one(agent.run, scorers=SCORERS)
```

Two changes:

- The dataset test passes `assert_pass=False`. A wrong answer is recorded and no longer fails its test. The decision is made once, at the end.
- The second test uses `@case`: one test, one input, one expected value. It keeps the default, so a wrong answer there fails the build whatever the rate is.

Now run it with a gate:

```
pytest test_support.py -q --tb=short --eval-fail-under "cases.pass_rate=0.8"
```

`--eval-fail-under` fails the run when a metric is below a number. Here, at least 80% of the cases must pass. It prints, with the top of the scorecard cut:

```
.....F.                                                                  [100%]
=================================== FAILURES ===================================
_________________ test_support_agent[Where is my order 1234?] __________________
...
E   Failed: fastaiagent eval case errored (infra, not scored): model provider timed out
E     input: 'Where is my order 1234?'
...
checks pass_rate=78%  (overall.pass_rate)
cases: 4 passed, 2 failed, 1 errored  (cases.pass_rate=67%)
errored (unscored)=1
persisted run_id=2dcbde0d4f5545d3b58f9f8c8db2b823 (Local UI: /evals/2dcbde0d4f5545d3b58f9f8c8db2b823)
cases.pass_rate: 0.6667 < 0.8 required
errored cases: 1 of 7 (error_rate=0.1429) — unscored, excluded from pass/fail
GATE: FAILED — quality threshold(s) missed
fastaiagent eval verdict: FAILED (recorded as gate_outcome=failed)
...
1 failed, 6 passed in 0.08s
```

`echo $?` prints `1` again. Three things to read:

- **pytest counts 1 failed, 6 passed.** The one failure is the crash: an agent that raises always fails its test. The two wrong answers now pass as tests.
- **The gate counts them.** There are seven cases, six rows and the `@case`. Four of the six that got an answer passed. That is 67%, under the floor, so `GATE: FAILED`. A failed gate fails the run even when every test passes, as Step 4 shows.
- **There are two rates.** `checks` counts scorer verdicts. `cases` counts whole cases, and a case passes only when every check on it passes. This gate reads `cases.pass_rate`. `overall.pass_rate` is the checks rate.

## Step 3: Fix the agent and save a baseline

The script has three planted mistakes. Fix them. Replace `scripted_model` in `support_agent.py` with this:

```python
def scripted_model(messages):
    """Stands in for a real model so the tutorial runs with no API key."""
    question = messages[-1].content.lower()
    if "two months" in question:
        return "No. Refunds are only available within 30 days of delivery, with the receipt."
    if "refund" in question:
        return "You can get a refund within 30 days of delivery, with the receipt."
    if "norway" in question:
        return "No. We ship within the EU only, and Norway is not in the EU."
    if "how long" in question:
        return "Shipping takes 3 to 5 business days."
    if "open" in question:
        return "We are open Monday to Friday, 9:00 to 17:00 CET."
    if "order" in question:
        return "I don't know where your order is. I cannot look up orders from here."
    return "I don't know."
```

With a real model, this is where you change the prompt, the model or the retry settings. The loop is the same: change, run, read the gate.

Run the gate with one more option:

```
pytest test_support.py -q --tb=short --eval-fail-under "cases.pass_rate=0.8" --eval-run-name main
```

It prints, with the top of the scorecard cut:

```
.......                                                                  [100%]
...
checks pass_rate=100%  (overall.pass_rate)
cases: 7 passed, 0 failed, 0 errored  (cases.pass_rate=100%)
persisted run_id=d98e5ba16134485fae71f7c1617cd9f0 (Local UI: /evals/d98e5ba16134485fae71f7c1617cd9f0)
cases.pass_rate: 1.0000 >= 0.8 required
fastaiagent eval verdict: PASSED (recorded as gate_outcome=passed)
7 passed in 0.04s
```

`echo $?` prints `0`. The gate failed, you fixed the agent, and the gate passed.

Every pytest run is saved to `.fastaiagent/local.db` in your folder. `--eval-run-name main` saved this one under the name `main`. It is now the baseline.

## Step 4: Catch a regression the pass rate misses

An 80% floor has a blind spot. The suite passes 100% today. A change that breaks one case leaves it at 86%, and 86% is above the floor.

Try it. Someone tidies the shipping answer. In `support_agent.py`, change this line:

```python
        return "Shipping takes 3 to 5 business days."
```

to this:

```python
        return "Shipping takes about a week."
```

Run the gate against the baseline:

```
pytest test_support.py -q --tb=short --eval-fail-under "cases.pass_rate=0.8" --eval-baseline main --eval-tolerance 0.02
```

It prints, with the scorecard cut:

```
.......                                                                  [100%]
...
cases: 6 passed, 1 failed, 0 errored  (cases.pass_rate=86%)
persisted run_id=e7a7b46d80334521bf9843ca954a674b (Local UI: /evals/e7a7b46d80334521bf9843ca954a674b)
cases.pass_rate: 0.8571 >= 0.8 required
baseline: main pass_rate=1.0000
current:  (current session) pass_rate=0.9000 (delta -0.1000)
regressed=1 improved=0 unchanged_pass=6 unchanged_fail=0
cases pass_rate delta -0.1429
  regressed: "How long does shipping take?" (scorers: contains)
GATE: REGRESSION — overall pass-rate dropped 0.1000 vs baseline d98e5ba16134485fae71f7c1617cd9f0 (tolerance 0.02)
fastaiagent eval verdict: FAILED (recorded as gate_outcome=failed)
7 passed in 0.04s
```

Look at what passed. All seven tests passed. The floor passed: `0.8571 >= 0.8`. The run still failed, and `echo $?` prints `1`.

It failed because `--eval-baseline main` compared this run with the one you saved. The checks pass rate fell from 100% to 90%, and `--eval-tolerance 0.02` allows a fall of two points: with a real model, that is your room for noise. The `regressed:` line names the case that used to pass and the scorer that changed its verdict.

Put the original line back. The same command passes again.

## Step 5: Run evals on every pull request with GitHub Actions

So far the gate ran because you typed a command. CI types it for you. Save this as `.github/workflows/evals.yml` in your repository:

```yaml
name: evals

on:
  pull_request:
  push:
    branches: [main]

jobs:
  evals:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install fastaiagent pytest

      # Pull request: fetch the baseline that main last published, then gate against it.
      - if: github.event_name == 'pull_request'
        uses: actions/cache/restore@v4
        with:
          path: .fastaiagent
          key: eval-baseline-${{ github.sha }}
          restore-keys: eval-baseline-
      - if: github.event_name == 'pull_request'
        run: >
          pytest test_support.py -q --tb=short
          --eval-fail-under "cases.pass_rate=0.8"
          --eval-max-error-rate 0.1
          --eval-baseline main --eval-tolerance 0.02
        # An LLM judge needs its API key here, stored as a repository secret:
        # env:
        #   OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}

      # main: run the same suite, publish it as the new baseline, and keep it.
      - if: github.event_name == 'push'
        run: >
          pytest test_support.py -q --tb=short
          --eval-fail-under "cases.pass_rate=0.8"
          --eval-max-error-rate 0.1
          --eval-run-name main
      - if: github.event_name == 'push'
        uses: actions/cache/save@v4
        with:
          path: .fastaiagent
          key: eval-baseline-${{ github.sha }}
```

It runs on two events:

- **A pull request** runs the command from Step 4. A failed gate exits with 1, and the check on the pull request goes red.
- **A push to main** runs the command from Step 3 and publishes a new baseline.

The baseline lives in `.fastaiagent/local.db`. The SDK keeps that file out of git, and a CI machine starts empty, so the two cache steps carry the folder from the run on `main` to the next pull request.

Three things to know:

- **One option is new.** With `--eval-max-error-rate 0.1`, a run where more than 10% of the cases crash is `INVALID`, not `FAILED`: the provider was down, the agent did not get worse. The build stops either way.
- **Push the workflow to `main` first.** Until `main` has published a baseline, a pull request has nothing to compare with, and the gate says so: `GATE: INVALID — the baseline could not be loaded, so nothing was compared`.
- **A judge costs money in CI.** This suite is scripted, so it needs no key. A suite with the LLM judge from Part 2 calls a real model on every run. Store the provider key as a repository secret and pass it in where the comment shows.

## Step 6: Turn a production failure into a test

No dataset covers everything customers ask. When the agent gets one wrong in production, that question should become a test, so the same mistake cannot ship twice.

Play the customer. Save this as `customer.py`:

```python
from support_agent import agent

result = agent.run("How long do I have to return an order?")
print(result.output)
print("trace:", result.trace_id)
```

Run it with `python customer.py`. It prints:

```
Shipping takes 3 to 5 business days.
trace: ebf230dfb5bf2c2bb175d56870e1cead
```

Your trace id will differ. The customer asked about returns and was told about shipping. No test caught it, because no case says "return".

The SDK records every run as a trace in the same local database. `Dataset.from_traces` reads traces back as test cases. Save this as `add_failure.py`:

```python
import sys

from fastaiagent.eval import Dataset

# The run the customer complained about, as a row that still needs its answer.
failures = Dataset.from_traces(trace_ids=[sys.argv[1]], mark_output_as_expected=False)

for row in failures:
    print("input: ", row["input"])
    print("output:", row["actual_output"])
    row["expected_output"] = "30 days"  # the answer the policy requires
    del row["needs_review"]

failures.to_jsonl("regressions.jsonl", append=True)
```

Run it with the trace id that `customer.py` printed for you:

```
python add_failure.py ebf230dfb5bf2c2bb175d56870e1cead
```

It prints:

```
input:  How long do I have to return an order?
output: Shipping takes 3 to 5 business days.
```

`trace_ids` picks the run. In production, that id comes from your logs. `mark_output_as_expected=False` says the recorded answer is the wrong one: the row arrives with no expected answer and you write it. `append=True` adds to the file, so run the script once.

You can also collect failures in bulk. From the command line, `fastaiagent eval curate --filter failed --since 24 --out crashed.jsonl` writes a row for every run that crashed in the last day.

The question is now a row in `regressions.jsonl`. Add a test for that file to the end of `test_support.py`:

```python
@pytest_dataset("regressions.jsonl")
def test_production_failures(eval_case, evaluate_one):
    # A failure that reached a customer must not come back.
    evaluate_one(agent.run, scorers=SCORERS)
```

Run the command from Step 4 again:

```
pytest test_support.py -q --tb=short --eval-fail-under "cases.pass_rate=0.8" --eval-baseline main --eval-tolerance 0.02
```

It prints, with most of the output cut:

```
.......F                                                                 [100%]
=================================== FAILURES ===================================
_______ test_production_failures[How long do I have to return an order?] _______
...
E   Failed: fastaiagent eval case failed.
E     input:    'How long do I have to return an order?'
E     expected: '30 days'
E     actual:   'Shipping takes 3 to 5 business days.'
E     scorers:
E       - contains: failed score=0.0 reason=None
E       - refund_window_is_30_days: skipped score=0.0 reason=not a refund question
...
fastaiagent eval verdict: FAILED (recorded as gate_outcome=failed)
...
1 failed, 7 passed in 0.08s
```

`echo $?` prints `1`. Yesterday this question was a complaint. Today it is a test that blocks the merge. Seven of eight cases is 88%, so the floor alone would have let it through. The hard rule on the new test did not, and neither did the baseline.

Now fix it. In `support_agent.py`, change this line:

```python
    if "refund" in question:
```

to this:

```python
    if "refund" in question or "return" in question:
```

Run the same command. It prints, with the scorecard cut:

```
........                                                                 [100%]
...
cases: 8 passed, 0 failed, 0 errored  (cases.pass_rate=100%)
persisted run_id=42a6d8e74f3242068ea9fd9bb33d1d1e (Local UI: /evals/42a6d8e74f3242068ea9fd9bb33d1d1e)
cases.pass_rate: 1.0000 >= 0.8 required
baseline: main pass_rate=1.0000
current:  (current session) pass_rate=1.0000 (delta +0.0000)
regressed=0 improved=0 unchanged_pass=7 unchanged_fail=0
cases pass_rate delta +0.0000
errored=0 only_in_baseline=0 only_in_current=1 score_drift=0
fastaiagent eval verdict: PASSED (recorded as gate_outcome=passed)
8 passed in 0.06s
```

`echo $?` prints `0`. Eight cases, all passing. `only_in_current=1` is the new case, which the baseline has never seen. When this change merges, the run on `main` publishes a baseline that includes it.

## Questions and answers

### How do you run AI agent evals in CI?

Write the evals as pytest tests, run pytest in the CI job, and let its exit code pass or fail the build. In this tutorial a GitHub Actions workflow runs the suite on every pull request.

### What is a quality gate for evals?

A quality gate is a rule that fails the run when a metric is below a number, for example when fewer than 80% of the cases pass. It lets a large suite tolerate a few failing cases without letting quality slide.

### What is the difference between a pass-rate threshold and a baseline?

A threshold is a fixed floor. A baseline is a saved earlier run. Comparing with the baseline catches a change that makes the agent worse while it is still above the floor.

### How do you turn a production failure into a test case?

Find the trace of the failed run, read it back as a dataset row, write the answer it should have given, and add the row to a regression file that the test suite runs.

## What you built

Four parts, one eval suite:

- **[Part 1](/blog/ai-evals-tutorial-part-1-first-eval/):** a dataset, code scorers, and a scorecard that tells a wrong answer from a crash.
- **[Part 2](/blog/ai-evals-tutorial-part-2-llm-as-a-judge/):** an LLM judge for what code cannot grade, checked against a person's labels.
- **[Part 3](/blog/ai-evals-tutorial-part-3-tool-calls-retrieval/):** scoring for tool calls and retrieval, and repeated runs.
- **Part 4:** the suite as pytest tests, a gate on the pass rate, a baseline that catches regressions, a GitHub Actions workflow, and a path from a production failure to a permanent test.

The reference for everything used here is in the [evaluation docs](https://docs.fastaiagent.net/evaluation/). For the argument behind Step 6, read [Every production failure should become a test](/blog/every-production-failure-becomes-a-test/). For the gate applied to prompt changes, read [The prompt changed. The agent broke. Nobody noticed for 3 days.](/blog/prompt-changed-agent-broke-nobody-noticed/)

All four parts are on the [AI Evals Tutorial](/blog/topic/ai-evals-tutorial/) page.
