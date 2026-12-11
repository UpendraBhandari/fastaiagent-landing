---
title: What the EU AI Act Requires of Your AI Agents
seo_title: EU AI Act Requirements for AI Agents: What to Log and Prove
date: Dec 10, 2026
updated: Dec 11, 2026
tag: Compliance
summary: The Act never uses the word agent, and it applies to them anyway. Which of your agents are high-risk, what Articles 12, 14 and 26 ask for while the agent runs, and where the deadlines stand after the 2026 delay.
seo_description: What the EU AI Act requires of AI agents: which agents are high-risk, what Articles 12, 14 and 26 ask for at runtime, and the deadlines after the 2026 delay.
keywords: EU AI Act AI agents, high-risk AI systems, Article 12 logging, Article 14 human oversight, Article 26 deployer obligations, AI compliance
author: Upendra Bhandari
cover: ./posts/images/eu-ai-act-requirements-for-ai-agents-cover.jpg
hero: false
---
Does the EU AI Act apply to AI agents? Yes. The Act never uses the word "agent". It regulates AI systems by what they are used for, and an agent is an AI system that also acts. An agent that screens job applicants is high-risk. An agent that answers delivery questions is not — but it still has to tell people they are talking to a machine.

What makes agents different is where the proof lives. Most of what the Act asks of a high-risk system — logs, human oversight, monitoring — is something the system does while it runs, not something you write about it afterwards.

This is a builder's reading of the Regulation, not legal advice. Here is what it asks for, by when, and what the evidence looks like.

## The dates, after the 2026 delay

The timeline moved this year. Regulation (EU) 2026/1744 — the Digital Omnibus on AI — was published on 24 July 2026 and pushed the high-risk obligations back. Where things stand:

- **2 February 2025** — prohibited practices are banned. Already in force.
- **2 August 2026** — the Article 50 transparency duties, including telling people they are interacting with an AI. Already in force.
- **2 December 2027** — the obligations for high-risk systems listed in Annex III. Before the delay this was 2 August 2026.
- **2 August 2028** — high-risk AI built into regulated products, under Annex I.

Deferred is not cancelled. The obligations did not get lighter. You got sixteen months.

## First question: is this agent high-risk?

Risk follows use, not technology. Annex III lists the high-risk uses: employment and worker management, education, access to essential services such as credit and insurance, critical infrastructure, biometrics, law enforcement, migration, and the administration of justice.

Three things are specific to agents:

- **The tools decide the class.** A model that drafts text is one thing. The same model holding a tool that rejects a loan application is another. Classify the agent by what it is allowed to do.
- **The class can change without a release.** Add a tool, or point the agent at a new use, and yesterday's classification is wrong.
- **You may be the provider.** If you build the agent, you are its provider. If you only use one, you are a deployer — until you put your name on it, change its intended purpose or substantially modify it. Then Article 25 hands you the provider's obligations.

## What a high-risk agent has to be able to show

The articles are short. Read for an agent, they come to this:

- **Article 9, risk management.** A continuous process across the system's life, not a document signed at launch. For an agent: an evaluation that re-runs every time the prompt, the model or the tools change.
- **Article 12, record-keeping.** The system must record events automatically while it operates. For an agent: every model call, every tool call and its arguments, every retrieval, every [guardrail](https://docs.fastaiagent.net/guardrails/) verdict — tied to the prompt and model version that produced it.
- **Article 13, transparency to deployers.** Whoever uses the system must be told what it can do, what it cannot, and how to read its output.
- **Article 14, human oversight.** A person must be able to understand the system, override it and stop it. For an agent that acts, that means a named person approving the consequential action before it happens, and a record that they did.
- **Article 15, accuracy, robustness and cybersecurity.** Consistent performance through the lifecycle, and resistance to manipulation. For an agent: evaluation evidence, and guardrails that hold against prompt injection.
- **Articles 72 and 73, after release.** Providers monitor the system in production and report serious incidents.
- **Article 26, if you are the deployer.** Use the system as instructed, put competent people in charge of oversight, monitor it, and keep the logs it generates for at least six months.

Miss these and the ceiling is €15 million or 3% of worldwide turnover. For a prohibited practice it is €35 million or 7%.

One precision about Article 12: it asks for logs, not for cryptography. Nothing in the text requires a hash chain. But a log that anyone can edit is a log your auditor has to take on trust.

## If your agent is not high-risk

Most agents are not. Article 50 still applies: someone interacting with your agent has to be told it is an AI, unless that is obvious. That duty is already in force.

And if an agent works in an Annex III area but you conclude it is not high-risk, Article 6 expects that assessment to be documented. "We decided it was fine" is not a classification.

## Why a document does not answer this

Record-keeping, human oversight and monitoring are runtime properties. You cannot document human oversight into existence: either a run paused, a named person decided, and there is a record of it — or it did not happen.

Most compliance programmes keep the evidence in documents and spreadsheets while the agents run somewhere else. That gap is the subject of [Evidence, not attestation](/blog/evidence-not-attestation/) and [Everyone in the room said yes](/blog/everyone-in-the-room-said-yes/).

## How FastAIAgent produces the evidence

FastAIAgent Enterprise is a control plane. Your agents run in your environment; the plane receives their telemetry and never sits in the request path. Compliance is built from that telemetry, in six steps:

1. **Register.** An AI system is a named group of the agents and chains that actually run. An agent belongs to exactly one system.
2. **Classify.** A deterministic rule engine — keyword matching and a five-question assessment, no model — assigns the risk tier and stores its reasoning, so it gives the same answer in front of a regulator.
3. **Derive the obligations.** The tier and your role, provider or deployer, decide which controls apply.
4. **Attach the evidence.** Traces, guardrail checks, evaluation runs, prompt approvals and human approvals are attached to the obligation they back, as a snapshot frozen at that moment. Deleting a record that backs an obligation is refused.
5. **Watch for breaches.** A sweep every fifteen minutes raises a finding when a guardrail errored while traffic passed, when a system has no passing evaluation evidence, or when a registered agent has gone dark.
6. **Keep a verifiable record.** Every compliance act is appended to a SHA-256 hash chain in the same transaction as the act itself, and the chain can be re-verified on demand.

![Obligations and the runtime records attached to them in the FastAIAgent console](/posts/images/evidence-4.webp "Obligations on the right, each backed by the actual run — Article 14 by a real human approval.")

Set against the articles above:

- **Article 12** — every run lands as a trace: each model call, tool call, retrieval and guardrail verdict, in order.
- **Article 14** — approval policies decide which tool calls wait for a person, and every request and answer goes into an append-only approval record.
- **Articles 9 and 15** — an evaluation gate on every change, online evaluation of live traffic, and guardrails enforced inside your own runtime.
- **Article 72** — the findings sweep, and a live view of which agents are registered, reporting or dark.

![Compliance findings raised automatically in the FastAIAgent console](/posts/images/evidence-5.webp "Two findings, neither filed by a person, each naming its system, article and control.")

## What it does not do

It does not decide that you comply. A compliance lead records the verdict on each obligation; the plane supplies the evidence behind it. Human judgement stays human.

The classification is a reasoned starting point, not a legal opinion. The ledger is tamper-evident, not tamper-proof: nothing stops a database administrator editing a row, the chain is what makes it impossible to do undetected. And the controls that are organisational — a quality management system, a fundamental-rights assessment — still need people to do them.

## Five questions to answer before December 2027

1. Which of our agents touch an Annex III use — and who decided, on what reasoning?
2. For each one, are we the provider or the deployer?
3. Can we produce the full record of one specific run from six months ago?
4. Can we show who approved a consequential action, and when?
5. Would we know, without anyone looking, that a control had stopped working?

If you can answer all five from a system rather than from memory, you are ahead of most.

To see it against a real agent: [Which of your AI agents would fail an EU AI Act audit today?](/blog/which-agents-would-fail-an-eu-ai-act-audit/) and [Can you prove that control actually operated?](/blog/prove-the-control-was-operating/). The [Enterprise page](/enterprise.html) covers the governance layer in full.

## Questions and answers

### Does the EU AI Act apply to AI agents?

Yes: the Act never uses the word agent, but it regulates AI systems by what they are used for, and an agent is an AI system that also acts. An agent that screens job applicants is high-risk. One that answers delivery questions is not, but it still has to tell people they are talking to a machine.

### Which AI agents are high-risk under the EU AI Act?

Risk follows what the agent is used for, not the technology. Annex III lists the high-risk uses, including employment, education, access to essential services such as credit and insurance, and law enforcement. Classify an agent by what its tools allow it to do, and again when a tool or a new use is added.

### What does the EU AI Act require a high-risk AI agent to log?

Article 12 requires a high-risk system to record events automatically while it operates. Read for an agent, that comes to every model call, every tool call and its arguments, every retrieval and every guardrail verdict, tied to the prompt and model version that produced it. Under Article 26, a deployer keeps those logs for at least six months.

### When do the EU AI Act rules for high-risk AI systems apply?

The obligations for high-risk systems listed in Annex III apply from 2 December 2027. Before the Digital Omnibus on AI, Regulation (EU) 2026/1744, that date was 2 August 2026. High-risk AI built into regulated products under Annex I follows on 2 August 2028.
