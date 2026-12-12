---
title: "Fast to Production, Part 1: What Makes an AI Agent Production-Ready?"
seo_title: "What Makes an AI Agent Production-Ready? A Checklist"
date: Dec 12, 2026
tag: Production
topics: Architecture
summary: Every framework is fast to a demo. The time goes into what comes after it. Ten questions a production-ready AI agent has to answer yes to, where the months between demo and production actually go, and what the "fast" in FastAIAgent means.
seo_description: A 10-question checklist for a production-ready AI agent, where the time between prototype and production goes, and how one framework shortens it.
keywords: production-ready AI agent, productionize AI agents, AI agent production checklist, AI agent prototype to production, generative AI agent in production, agent harness, FastAIAgent
author: Upendra Bhandari
cover: ./posts/images/fast-to-production-part-1-cover.jpg
hero: false
series: Fast to Production
part: 1
parts: 4
---
People ask what the "fast" in FastAIAgent stands for. It is not the model. It is not how quickly you get to a demo either: every framework gets you to a demo in an afternoon.

It stands for the distance between that demo and an agent you would let touch a customer's money. In most teams, that distance is where the project goes to wait.

![The distance between an AI agent demo and a production-ready AI agent: the demo takes one afternoon, ten questions sit between it and production](/posts/images/ai-agent-demo-to-production.webp#800x450 "The demo is one afternoon. Production is ten questions further on.")

This is Part 1 of a four-part series, Fast to Production. This part sets the target: ten questions a production-ready AI agent has to answer yes to, and where the time between the demo and that list actually goes. Parts 2 to 4 build one agent that passes it, with a clock running.

## The demo is the fast part everywhere

Take a support agent for an online shop. It answers questions about orders and it can issue a refund. The demo is a model, a system prompt holding the refund policy, and two tools: look up an order, issue a refund. It works on the first afternoon, and it works in the meeting.

Then someone asks the questions the demo never had to answer. What happens when it refunds the wrong order? Who approved the 900 euro one? Why did it tell a customer the return window was 60 days? Will it do that again tomorrow?

![An AI agent demo, a support agent built from a model, a refund policy prompt and two tools, beside the production questions the demo never had to answer](/posts/images/ai-agent-demo-vs-production-questions.webp#800x450 "The demo on the left. On the right, what production asks of it.")

None of these is about the model. All of them are about what surrounds it. That surrounding is the harness, and [a framework that builds the agent does not give it to you](/blog/agent-framework-is-not-a-harness/).

## The production-ready AI agent checklist

An AI agent is production-ready when you can answer yes to these ten. They are written as questions on purpose: you can put them to any agent, built with anything.

![Production-ready AI agent checklist: see what it did, stop it before it acts, put a ceiling on every run, survive a restart, let a person approve later, remember the right things, answer from your documents, prove a change is better, turn a failure into a test, prove it to someone else](/posts/images/production-ready-ai-agent-checklist.webp#800x600 "The production-ready AI agent checklist, in short. Each item is a question below.")

**1. Can you see what it did?** For one conversation: every model call, tool call and retrieval, in order, with what each cost. When a customer says the agent promised a refund, you open that run and find the step. A log of the final answer is not this. ([What a full trace looks like](/blog/see-everything-your-agent-does/).)

**2. Can it be stopped before it acts?** A check that runs before the refund tool fires and before the reply is sent, and that blocks. A check that reports afterwards is a dashboard. ([Guardrails that actually block](/blog/guardrails-that-actually-block/).)

**3. Is there a ceiling on every run?** A limit on steps, on tool calls and on time, so a confused agent stops instead of retrying a failing tool until the bill arrives.

**4. Does it survive a restart?** The process dies after the refund is issued and before the customer is told. On restart the agent continues from that point, and the refund is not issued twice. ([Your agent needs transactions](/blog/your-agent-needs-transactions/).)

**5. Can a person approve the risky step, tomorrow?** The 900 euro refund waits for a manager. The agent pauses without holding a process open, and resumes on another machine when the answer comes. ([Keeping a human in command](/blog/your-agent-shouldnt-decide-alone/).)

**6. Does it remember the right things about the right customer?** What this customer said last week, and nothing another customer said. ([Memory that won't lie to you](/blog/give-your-agent-memory/).)

**7. Does it answer from your documents, and can you see which ones?** The refund policy lives in a document that changes. When the agent quotes it, you can see the passage it was given. ([The agent was right, the data was wrong](/blog/agent-was-right-data-was-wrong/).)

**8. Do you know a change made it better before it ships?** Test cases, scorers, and a gate in CI that fails the build when the pass rate drops. Prompts are versioned, so "what changed" has an answer and a rollback. ([The AI Evals Tutorial](/blog/topic/ai-evals-tutorial/) builds this in four parts.)

**9. Does a production failure become a test?** The bad run can be replayed without repeating what it did, fixed, and kept as a test case so it cannot ship twice. ([Every production failure should become a test](/blog/every-production-failure-becomes-a-test/).)

**10. Can you prove all of this to someone else?** An auditor, a customer's security team, your own risk function. They want the record that the control ran, produced by the system, not a document saying the control exists. ([Evidence, not attestation](/blog/evidence-not-attestation/).)

## Where the time goes between prototype and production

No item on that list is hard. Each one has a good product behind it: a tracing platform, a guardrails library, a workflow engine for the restarts, an approvals tool, a vector store, an eval framework, a prompt manager.

The time goes into the seams between them. Each product is chosen, installed and learned separately. Each has its own words for the same things: a run, a step, a session, a trace. Each keeps its own copy of what the agent did. And the agent's code is wired to all of them, and has to stay wired while each one changes on its own schedule.

Follow one failure through that stack. The agent promised a refund outside the policy. You find the conversation in the tracing tool. You copy its input into the eval tool to make a test. You fix the prompt in the prompt manager. You rerun the eval and paste the result into the pull request. Four tools, four logins, three copy-and-paste steps, and nothing ties the fix back to the conversation that caused it.

That is the cost. It is not lines of code. It is the number of things one engineer has to hold in their head, and the number of times a day they switch between them.

It is also why the end of the checklist is usually the part that is missing. Replaying a run, turning a failure into a test, producing evidence: each needs one system that both runs the agent and records what it did.

## What "fast" means

Fast is the time from the first working agent to an agent that answers yes to the checklist: how quickly you can productionize it.

FastAIAgent shortens that time in one way: nine of the ten are already in the package you installed for the demo.

```bash
pip install fastaiagent
```

Here is the checklist again, with what that one install gives you for each item. The names in code font are what you import.

1. **See what it did.** Every run is recorded as a trace on your own machine, with no tracing code to write. `TraceStore` is how you search and read those traces.
2. **Stop it before it acts.** `no_pii` blocks personal data. `responsible_ai` is a ready set of guardrails for personal data, prompt injection and leaked secrets.
3. **Put a ceiling on every run.** `AgentConfig` caps steps, time, tokens and cost. `ToolBudget` caps tool calls.
4. **Survive a restart.** `SQLiteCheckpointer` saves the run as it goes. A function marked `idempotent` returns its saved result when the run resumes, instead of acting a second time.
5. **Let a person approve later.** `interrupt` pauses the run for a person. `Resume` carries their answer back in.
6. **Remember the right things.** `Memory`, scoped to one user.
7. **Answer from your documents.** `LocalKB` indexes your documents and searches them by meaning and by keyword.
8. **Prove a change is better.** `evaluate` runs the agent against a set of test cases and scores it. `PromptRegistry` keeps every version of a prompt.
9. **Turn a failure into a test.** `Replay` opens a recorded run and runs it again with a change, with the tools that act switched off.

A list is a claim, not a demonstration. Parts 2 to 4 use every item on it, on the support agent from this article, with the code and what it printed.

What it means for the engineer is three things. One install. One set of ideas: the agent you declare is the same object that gets traced, checked, paused, tested and replayed. And one record of each run, which every one of those features reads.

The tenth item is different. Evidence for an auditor comes from the [Enterprise control plane](/enterprise.html), which reads those same runs. It is a separate product, not part of the open-source SDK.

Three limits, so the claim stays the size it is:

- It is not about tokens per second. The model decides that, and you bring your own.
- It is not about the demo. Other frameworks get there just as quickly.
- It does not ask for a rewrite. If your agents are already built in LangChain or CrewAI, [keep them](/blog/frameworks-on-the-plane/) and add the tracing and the governance.

## How the rest of the series will show it

Parts 2 to 4 build the support agent from this article until it answers yes to the checklist. Three rules apply to all of them:

- A clean machine and the published package. Nothing installed from source.
- Every code block is run as written, and the output shown is the output it produced.
- A clock and a line count for each step, including the steps that were slow.

**[Part 2](/blog/fast-to-production-part-2-productionize-ai-agent/)** builds it: tools, memory, the policy documents, guardrails, limits, and the trace of a run. **[Part 3](/blog/fast-to-production-part-3-human-approval-crash-recovery-evals/)** makes it safe to change: evals, a release gate, a manager's approval, and a restart in the middle of a refund. **[Part 4](/blog/fast-to-production-part-4-deploy-ai-agent-api-cost-replay/)** runs it: serving it, watching what it costs, replaying a failure into a test, and the final tally of time and code.

## Questions and answers

### What makes an AI agent production-ready?

An AI agent is production-ready when you can see what it did, stop it before it acts, cap what a run can spend, restart it without repeating an action, pause it for a person's approval, and prove a change made it better before it ships. A demo needs none of these. The checklist in this article has ten such questions.

### How do you take an AI agent from prototype to production?

To productionize an agent, add what the prototype never needed: tracing, guardrails that block, run limits, crash recovery, human approval, scoped memory, visible retrieval, evals with a release gate, and a way to turn a production failure into a test. Most of the time goes into connecting separate products for each of these, not into writing the agent.

### What is the difference between an AI agent demo and an AI agent in production?

A demo is a model, a prompt and a few tools, and it only has to work once, in the meeting. An agent in production also has to be seen, stopped, limited, restarted, approved, tested and proven. None of that is about the model. It is the harness around it.

### What does the "fast" in FastAIAgent mean?

It means the time from a working demo to a production-ready agent, not the speed of the model. Nine of the ten things a production agent needs come in the same package as the agent, so there is one install and one set of ideas to learn.

### Do I need separate tools for tracing, guardrails and evals?

No. Separate tools work, but each has its own setup, its own vocabulary and its own copy of what the agent did. In FastAIAgent they are parts of one package and read one record of each run, which is what makes replaying a run and turning a failure into a test possible.

---

The names in this article were checked against fastaiagent 1.111.0, installed from PyPI into an empty environment.
