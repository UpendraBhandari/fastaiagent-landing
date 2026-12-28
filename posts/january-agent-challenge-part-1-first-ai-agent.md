---
title: "The January Agent Challenge, Part 1: A Resolution That Outlasts Your Gym Membership"
seo_title: "AI Agent Challenge 2027: Build Your First Agent in Python"
date: Dec 29, 2026
tag: Tutorial
topics: Architecture, Observability
summary: Every January the gym is full. By February you can have any treadmill you like. AI agents have the same season. Here is a resolution made to outlast it. Four small agents in January, each finished end to end, starting with a first agent in Python and its trace.
seo_description: A New Year's resolution for AI engineers. Build four small AI agents in January, each end to end. Week 1 is a first AI agent in Python and its trace.
keywords: AI agent challenge, New Year's resolution for AI engineers, build your first AI agent, first AI agent in Python, AI agent tutorial, AI agent projects, AI agent use cases, end-to-end AI agent, tool calling, AI agent trace, AI agent tracing, open-source AI agent SDK, FastAIAgent
author: Upendra Bhandari
cover: /posts/images/january-agent-challenge-part-1-first-ai-agent-cover.jpg
hero: false
series: The January Agent Challenge
part: 1
parts: 4
---
Every January the gym is full. By February you can have any treadmill you like.

AI agents have the same season. The demo gets built in a burst of January energy, it works once in front of the team and then it sits in a repo like the membership card in your wallet. Nobody cancels it. Nobody uses it.

So here is a resolution for AI engineers that is built to outlast the gym. ==Finish four small agents in January, one a week, each one end to end.==

## The rules of this gym

An AI agent counts as finished when three things are true:

1. It runs on your machine from one file.
2. It does a whole job, from the request to the result.
3. You can answer one hard question about it.

Rule 3 is the one people skip, like leg day. A working agent does not tell you why it answered as it did, what blocks a wrong action, whether the answer is right or who approved it. Each week of the challenge closes one of those four.

## The four-week program

- **Week 1, the warm-up.** A first agent and its trace. Why did it say that?
- **[Week 2, support and resolution](/blog/january-agent-challenge-part-2-support-resolution-agent/).** An agent that closes the ticket instead of only answering it. What blocks a wrong action?
- **[Week 3, meeting prep](/blog/january-agent-challenge-part-3-meeting-prep-agent/).** A one-page brief before a customer call. Is the answer right?
- **[Week 4, invoice approval](/blog/january-agent-challenge-part-4-invoice-approval-agent/).** An agent that waits for a human above a limit. Who approved it?

All four use one open-source Python package, the FastAIAgent SDK, so what you learn in week 1 is what you still use in week 4.

## Week 1: build your first AI agent in Python

No gym starts you on the heavy bar. The warm-up is a gym buddy that checks your plan against your visits and tells you the truth. You need Python 3.10 or newer and an OpenAI API key.

```bash
pip install "fastaiagent[ui]"
export OPENAI_API_KEY=sk-...
```

Save this as `buddy.py`. The first line is the only import you need:

```python
from fastaiagent import Agent, LLMClient, tool

PLAN = {"sam": 3}  # visits a week
VISITS = {"sam": ["Jan 2", "Jan 4", "Jan 6", "Jan 9", "Jan 11", "Jan 18"]}


@tool
def get_plan(member: str) -> int:
    """How many gym visits a week this member signed up for."""
    return PLAN[member]


@tool
def get_visits(member: str) -> list[str]:
    """The dates this member checked in at the gym this month."""
    return VISITS[member]


agent = Agent(
    name="gym_buddy",
    system_prompt=(
        "You are a blunt gym buddy. Read the member's plan and visits "
        "before you answer. Two sentences of plain text."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[get_plan, get_visits],
)

result = agent.run("I am sam. It is January 28. Am I still on track?")
for call in result.tool_calls:
    print("tool: ", call["tool_name"], call["arguments"])
print("buddy:", result.output)
print("trace:", result.trace_id)
```

`@tool` turns a Python function into something the model can call. The model picks the tools, the SDK runs them and the results go back to the model.

```bash
python buddy.py
```

```text
tool:  get_plan {'member': 'sam'}
tool:  get_visits {'member': 'sam'}
buddy: No—you signed up for 3 visits a week, and you’ve only checked in 6 times
       by Jan 28. You’re well behind pace; get back in the gym this week.
trace: 2ee6eb0e4321800759d29513f357c60c
```

A real model words its answer differently each time, so yours will not match this one exactly.

## Why did it say that? Open the trace

Sam will argue. "Where did you get six visits?" has an answer, because the SDK records a trace of every run with nothing to switch on. Open the local UI:

```bash
fastaiagent ui --no-auth
```

It opens `http://127.0.0.1:7842` in your browser. Go to Observe, then Traces, open the run and click `tool.get_visits`:

![The trace of one AI agent run in the FastAIAgent local UI: a model call, two tool calls and a second model call, with the six gym visits the tool returned](/posts/images/january-agent-challenge-part-1-trace.webp#800x407 "The run in the local UI. The six dates on the right are what the agent read before it answered.")

Five steps: the agent, a model call, two tool calls and a second model call. The six dates are what the model read before it answered. That is rule 3 for this week. When the agent says something surprising, you can see where it came from.

## Your reps for week 1

1. Add a third tool called `get_last_visit` and ask how long Sam has been away.
2. Make `get_visits` raise an error and find that error in the trace.
3. Swap the model for the one you use at work and run it again.

Then check in. Post a screenshot of your trace with #JanuaryAgentChallenge. ==Most resolutions die quietly. This one has witnesses.==

[Week 2](/blog/january-agent-challenge-part-2-support-resolution-agent/) puts weight on the bar: a support agent that resolves the ticket.

## Questions and answers

### What is the January Agent Challenge?

A New Year's resolution for AI engineers: build four small AI agents in January, one a week, each finished end to end. The four are a warm-up agent, a support and resolution agent, a meeting prep agent and an invoice approval agent.

### What do I need to build my first AI agent?

Python 3.10 or newer, an API key for a model and one install, `pip install "fastaiagent[ui]"`. The FastAIAgent SDK is open source and free. The first agent on this page is one file of 33 lines.

### What does end to end mean for an AI agent?

It runs from one file, it does a whole job from the request to the result and you can answer one hard question about it, such as why it gave an answer or what blocks a wrong action.
