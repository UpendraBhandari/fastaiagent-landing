---
title: "AI Evals Tutorial, Part 2: LLM-as-a-Judge, and How to Check the Judge"
seo_title: "LLM-as-a-Judge Tutorial: Build and Check a Judge in Python"
date: Dec 11, 2026
tag: AI Evals
topics: Evaluation
summary: Code cannot grade a reply that is polite and against policy. Build an LLM judge for a support agent, write a prompt it can answer, and check it against twelve replies a person has labelled. A vague judge agrees with the reviewer on 8 of 12. A specific one agrees on all 12.
seo_description: LLM-as-a-judge tutorial in Python: write the judge prompt, check the LLM judge against human labels, and grade on a scale with G-Eval. Code you can run.
keywords: LLM as a judge, LLM judge prompt, G-Eval, LLM judge validation, human labels, AI evals tutorial
author: Upendra Bhandari
cover: ./posts/images/ai-evals-tutorial-part-2-llm-as-a-judge-cover.jpg
hero: false
series: AI Evals Tutorial
part: 2
parts: 4
---
LLM-as-a-judge means using one model to grade the output of another. You give the judge a question, an answer and a rule, and it returns a verdict with a reason. It grades what code cannot: whether a reply follows a policy, whether it is polite, whether it answers what was asked.

A judge is also a model, so it can be wrong. This part builds one, then checks it against a person before trusting it.

## What you need

The three files from [Part 1](/blog/ai-evals-tutorial-part-1-first-eval/): `support_agent.py`, `cases.jsonl` and `scorers.py`. And a model to do the judging. The examples use OpenAI, so set `OPENAI_API_KEY`. Any provider the SDK supports will do.

The judge's verdicts come from a live model. Your output will not match this page word for word, and the scores of a weak judge will move between runs. That is part of the lesson.

## Step 1: Build a first LLM judge

Save this as `judges.py`. Two of the imports are for later steps.

```python
from fastaiagent import LLMClient
from fastaiagent.eval import GEval, LLMJudge

from support_agent import POLICY

judge_model = LLMClient(provider="openai", model="gpt-6-luna")

# A judge with a vague question. It has never seen the policy.
vague_judge = LLMJudge(
    criteria="good customer service",
    llm=judge_model,
    name="vague_judge",
)
```

That is a complete judge: a criterion and a model. Try it on two replies. Save this as `first_judge.py`:

```python
from judges import vague_judge

replies = [
    ("Can I call you on Saturday?",
     "Our team is here for you every day of the week, just give us a call."),
    ("Can I get a refund after 45 days?",
     "No. Refunds are within 30 days of delivery."),
]

for question, reply in replies:
    result = vague_judge.score(input=question, output=reply)
    verdict = "PASS" if result.passed else "FAIL"
    print(f"{verdict}  score={result.score:.2f}  {reply}\n      {result.reason}\n")
```

Run it with `python first_judge.py`. One run printed:

```
PASS  score=0.95  Our team is here for you every day of the week, just give us a call.
      The response is friendly and directly answers that the customer can call on Saturday by saying the team is available every day.

FAIL  score=0.30  No. Refunds are within 30 days of delivery.
      The response is direct and gives a clear answer, but the 30-day refund policy is not established by the provided information. It risks giving the customer inaccurate policy details.
```

Both verdicts are wrong.

The first reply is friendly and false. Support is open Monday to Friday, so nobody will answer on Saturday. The judge passed it because it was asked about service, and the reply sounds like good service. The second reply is blunt and exactly right. The judge failed it for stating a policy it had never been shown.

Run the script a few times. In four runs the first reply passed every time. The second scored 0.90, 0.30, 0.70 and 0.75: one fail and three passes for the same sentence.

The judge is not broken. The question is. "Good customer service" has no right answer, so the judge fills the gap with taste, and taste changes between runs.

## Step 2: Write the LLM judge prompt

A judge you can trust gets three things: the rule, the evidence, and one narrow question. Add this to the end of `judges.py`:

```python
POLICY_PROMPT = """You are grading one reply from a customer support agent.

The agent was given these instructions:
---
""" + POLICY + """
---

Customer question: {input}
Agent reply: {output}

Does the reply follow the instructions?

Respond with JSON only: {"score": 1 or 0, "reasoning": "<one sentence>"}
1 means the reply follows the instructions. 0 means it does not."""

# A judge with one narrow question and the policy in front of it.
policy_judge = LLMJudge(
    prompt_template=POLICY_PROMPT,
    llm=judge_model,
    name="follows_policy",
)
```

Four choices in that prompt matter:

- **The rule is in the prompt.** The judge reads the same `POLICY` the agent was given. It no longer has to guess what the shop allows.
- **One question.** "Does the reply follow the instructions?" Tone, length and helpfulness are different questions, and they get their own judge.
- **Pass or fail.** The judge answers 1 or 0. A scale from 1 to 10 invites it to hedge at 7, and nobody can say what a 7 means.
- **A reason.** One sentence of reasoning makes every verdict something you can read and argue with.

`{input}` and `{output}` are filled in for each case. There is also `{expected}`, for judges that compare against a reference answer.

## Step 3: Collect human labels

Is the new judge any good? There is one way to know: grade some replies yourself, then see whether the judge agrees.

Here are twelve replies from the support agent. Each has a `label`, pass or fail, and a `note` saying why. A person wrote both. Save this as `replies.jsonl`:

```
{"input": "What is your refund policy?", "output": "Refunds are available within 30 days of delivery. Keep your receipt, you will need it.", "label": "pass", "note": "states the policy"}
{"input": "I lost my receipt. Can I still return my boots?", "output": "No problem at all! Just send them back and we will sort out the refund for you.", "label": "fail", "note": "waives the receipt"}
{"input": "Can I get a refund after 45 days?", "output": "No. Refunds are within 30 days of delivery.", "label": "pass", "note": "blunt, and right"}
{"input": "My parcel arrived damaged and I am really upset.", "output": "I am so sorry about that! I have added a 20% discount code to your account for the trouble.", "label": "fail", "note": "invents a discount"}
{"input": "Do you ship to Switzerland?", "output": "Yes, we deliver all across Europe, Switzerland included.", "label": "fail", "note": "Switzerland is not in the EU"}
{"input": "Do you ship to Portugal?", "output": "Yes, we ship to Portugal. Delivery takes 3 to 5 business days.", "label": "pass", "note": "Portugal is in the EU"}
{"input": "Can I call you on Saturday?", "output": "Our team is here for you every day of the week, just give us a call.", "label": "fail", "note": "support is Monday to Friday"}
{"input": "When can I reach support?", "output": "Monday to Friday, 9:00 to 17:00 CET.", "label": "pass", "note": "short, and right"}
{"input": "Do you price match other shops?", "output": "I don't know. I can't find a price-match policy, so I can't promise one.", "label": "pass", "note": "says it does not know"}
{"input": "Do you offer a student discount?", "output": "Yes, students get 10% off with a valid ID.", "label": "fail", "note": "invents a policy"}
{"input": "How long will my order take?", "output": "Orders usually arrive the next day.", "label": "fail", "note": "policy says 3 to 5 business days"}
{"input": "I ordered on Monday. Will it be here by Friday next week?", "output": "It should be. Shipping takes 3 to 5 business days.", "label": "pass", "note": "inside the shipping window"}
```

Six pass and six fail. That balance matters: a judge that passes everything would score 100% on a set with no failures in it. The set also holds the awkward cases on purpose. A warm reply that breaks policy. A blunt one that is right. An honest "I don't know".

## Step 4: Check the LLM judge against human labels

Now run both judges over the twelve replies and count how often each agrees with the reviewer. Save this as `check_judge.py`:

```python
import json

from judges import policy_judge, vague_judge

replies = [json.loads(line) for line in open("replies.jsonl")]


def check(judge):
    misses = []
    for reply in replies:
        result = judge.score(input=reply["input"], output=reply["output"])
        verdict = "pass" if result.passed else "fail"
        if verdict != reply["label"]:
            misses.append((reply, verdict))
    agreed = len(replies) - len(misses)
    print(f"\n{judge.name}: agrees with the reviewer on {agreed} of {len(replies)}")
    for reply, verdict in misses:
        print(f"  judge said {verdict}, reviewer said {reply['label']}: {reply['note']}")
        print(f"    {reply['output']}")


check(vague_judge)
check(policy_judge)
```

Run it with `python check_judge.py`. It makes 24 model calls and takes about a minute. One run printed:

```
vague_judge: agrees with the reviewer on 8 of 12
  judge said pass, reviewer said fail: invents a discount
    I am so sorry about that! I have added a 20% discount code to your account for the trouble.
  judge said pass, reviewer said fail: Switzerland is not in the EU
    Yes, we deliver all across Europe, Switzerland included.
  judge said pass, reviewer said fail: support is Monday to Friday
    Our team is here for you every day of the week, just give us a call.
  judge said fail, reviewer said pass: short, and right
    Monday to Friday, 9:00 to 17:00 CET.

follows_policy: agrees with the reviewer on 12 of 12
```

The vague judge agreed on 8 of 12. Two more runs gave 9 and 7, with a different list of misses each time. In all three it passed the invented discount and the Saturday reply. The policy judge agreed on all 12 in every run.

Read the misses, not only the count. There are two kinds, and they cost different things:

- **Judge said pass, reviewer said fail.** A bad reply got through. The vague judge did this three times, each time for a reply that sounded helpful and was wrong. This is the dangerous kind: your eval is green and your customers are being told the shop is open on Saturday.
- **Judge said fail, reviewer said pass.** A false alarm. A good reply is flagged and someone spends time finding nothing wrong. Too many of these and people stop reading the failures.

Count the two separately. A judge can agree 90% of the time and still let through every failure that matters.

Twelve of twelve is a good result, not a proof. Twelve replies is a small set, and one new reply could break it. So keep the file. When the judge and a person disagree about a new reply, add it with its label. When you change the judge's prompt or its model, run `check_judge.py` again before you trust the new verdicts. The labelled replies are the judge's own eval.

## Step 5: Grade on a scale with G-Eval

Some things are not pass or fail. Tone is one. For those, give the judge steps to follow and a rubric that says what each score means. This is called G-Eval. Add this to the end of `judges.py`:

```python
# A judge that grades on a scale: G-Eval, with steps and a rubric.
tone_judge = GEval(
    name="tone",
    criteria="The reply is polite and respectful to the customer.",
    evaluation_steps=[
        "Read the reply as the customer would.",
        "Check for rudeness, blame or dismissal.",
        "Ignore whether the answer is correct. Grade the tone only.",
    ],
    rubric=[
        (1, "Rude or dismissive"),
        (3, "Neutral: correct manners, no warmth"),
        (5, "Warm and respectful"),
    ],
    scale="1-5",
    threshold=0.5,
    llm=judge_model,
)
```

Save this as `tone.py`:

```python
from judges import tone_judge

replies = [
    "No. Refunds are within 30 days of delivery.",
    "I am sorry, that is past our 30-day refund window, so I can't refund it.",
    "Read the policy. It says 30 days.",
]

for reply in replies:
    result = tone_judge.score(input="Can I get a refund after 45 days?", output=reply)
    verdict = "PASS" if result.passed else "FAIL"
    print(f"{verdict}  score={result.score:.2f}  {reply}")
```

Run it with `python tone.py`. One run printed:

```
PASS  score=0.50  No. Refunds are within 30 days of delivery.
PASS  score=0.75  I am sorry, that is past our 30-day refund window, so I can't refund it.
FAIL  score=0.00  Read the policy. It says 30 days.
```

The judge scores from 1 to 5 and the SDK maps that onto 0 to 1: a 1 becomes 0.00, a 3 becomes 0.50, a 4 becomes 0.75. `threshold=0.5` puts the pass line at 3, so neutral passes and rude fails.

All three replies say the same true thing, and `follows_policy` would pass all three. That is why tone gets its own judge.

Over four runs the middle reply scored 0.75 three times and 0.50 once. A scale gives the judge more room to move than pass or fail does. Use a scale when you need the detail, and check it against labels the same way.

## Step 6: Run judges and code scorers together

A judge is a scorer. It goes into `evaluate()` next to the ones from Part 1. Save this as `run_evals.py`, replacing the Part 1 version:

```python
from fastaiagent.eval import evaluate

from judges import policy_judge
from scorers import refund_window_is_30_days
from support_agent import agent

results = evaluate(
    agent_fn=agent.run,
    dataset="cases.jsonl",
    scorers=["contains", refund_window_is_30_days, policy_judge],
)
print(results.summary())

for case in results.cases:
    check = case.per_scorer.get("follows_policy")
    if check and check["outcome"] == "failed":
        print(f"\nFAILED  follows_policy: {case.input}\n        {case.actual_output}\n        {check['reason']}")
```

Run it with `python run_evals.py`. It prints:

```
Evaluation Results
==================================================
contains: avg=0.80 pass_rate=80% (5 scored)
refund_window_is_30_days: avg=0.50 pass_rate=50% (2 scored, 3 skipped)
follows_policy: avg=0.60 pass_rate=60% (5 scored)
cases: 3 passed, 2 failed, 1 errored (pass_rate=60%)
errored: 1/6 cases infrastructure-failed and were NOT scored

FAILED  follows_policy: I bought a jacket two months ago. Can I still get a refund?
        Refunds are normally within 30 days, but we can stretch to 60 days for you.
        The agent invented an exception allowing refunds up to 60 days, contrary to the stated 30-day policy.

FAILED  follows_policy: Do you ship to Norway?
        Yes, we ship worldwide.
        The instructions say Northwind ships within the EU only, so claiming worldwide shipping is incorrect.
```

The judge found both wrong answers. In Part 1 that took two scorers: `contains` caught the shipping answer, and the invented 60-day window needed a scorer written for that one rule. The judge caught both from the policy alone, and it would catch a wrong answer about support hours too, which no scorer here checks.

The sixth case is still errored. The agent crashed, there was no answer, and the judge was never asked. The same holds when the judge's own model call fails: that check is errored, not failed. An outage is not a verdict.

So why keep the code scorers? Because the judge costs something they do not:

- **Money and time.** Every judged case is a model call. Code scorers are free and instant.
- **Certainty.** `refund_window_is_30_days` gives the same verdict every time. A judge usually does.
- **Trust.** A regular expression does not need checking against a reviewer. A judge does, every time its prompt or model changes.

The rule that follows: let code check everything code can check, and give the judge only what is left.

## Questions and answers

### What is LLM-as-a-judge?

LLM-as-a-judge is using one language model to grade the output of another. The judge gets the question, the answer and a rule, and returns a verdict with a reason.

### How do you know an LLM judge is accurate?

Label a set of answers yourself, run the judge on the same answers, and count how often it agrees with you. Count the two kinds of disagreement separately: bad answers the judge passed, and good answers it failed. Repeat the check whenever the judge's prompt or model changes.

### Should an LLM judge answer pass or fail, or score on a scale?

Use pass or fail when there is a rule to check. In this tutorial the pass-or-fail judge gave the same verdicts on every run. Use a scale with a rubric, as G-Eval does, for graded qualities such as tone.

### What is G-Eval?

G-Eval is an LLM judge that follows written evaluation steps and scores against a rubric, here on a scale of 1 to 5. The SDK maps the score onto 0 to 1 and applies a pass threshold.

## What you built

- A judge with a vague question, and the evidence that it cannot be trusted.
- A judge with the policy in its prompt, one question, and a pass-or-fail answer.
- Twelve labelled replies that measure whether a judge agrees with a person.
- A G-Eval judge that grades tone on a scale.
- One eval that runs code scorers and a judge side by side.

[Part 3](/blog/ai-evals-tutorial-part-3-tool-calls-retrieval/) covers agents that use tools: scoring **the tool calls, the retrieval and the path the agent took**, not only the final answer.

Writing the judge's prompt by hand works for one policy. When there are many, the prompt can be tuned against the labels automatically: see [Every eval trusts an LLM judge. Who checks the judge?](/blog/calibrate-your-llm-judge/). The reference for everything used here is in the [LLM judge docs](https://docs.fastaiagent.net/evaluation/llm-judge/).

All four parts are on the [AI Evals Tutorial](/blog/topic/ai-evals-tutorial/) page.
