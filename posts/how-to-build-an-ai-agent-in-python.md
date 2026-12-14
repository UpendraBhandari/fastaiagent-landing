---
title: "Build Your First AI Agent in Python: Tools, Memory and an MCP Server"
seo_title: "How to Build an AI Agent in Python (Step-by-Step Tutorial)"
date: Dec 14, 2026
tag: Tutorial
topics: Architecture, Production
summary: A model on its own can only talk. Ask it where an order is and it says it cannot see orders, or makes up a date. Five short steps turn it into an agent that looks up the order, tracks the package through an MCP server, remembers the conversation and shows you every step it took.
seo_description: Build an AI agent in Python step by step: a model, tool calling, the agent loop in a trace, conversation memory and tools from an MCP server. OpenAI or Ollama.
keywords: how to build an AI agent in Python, build AI agent Python, AI agent tutorial, first AI agent, AI agent from scratch, tool calling, function calling, agent loop, AI agent memory, MCP server Python, MCP client, AI agent with Ollama, local AI agent, FastAIAgent
author: Upendra Bhandari
cover: /posts/images/how-to-build-an-ai-agent-in-python-cover.jpg
hero: false
---
A model on its own can only talk. Ask it where an order is and it tells you it cannot see orders, or it makes up a date. An AI agent is a model that can act: it calls your code, reads what comes back and decides what to do next. This tutorial builds one in Python in five short steps, about 70 lines in all, and every block on the page runs as written.

## What we will build

**The example.** An online shop has a support agent. Customers ask it where their order is. The shop has two orders, and the tracking of parcels lives somewhere else, in the shipping company's own service.

- Order 1042 is a kettle. It has shipped, with tracking number NW-58213.
- Order 1043 is a standing desk. It is still being packed.

**The five steps.**

1. The smallest agent: a model and a prompt. It cannot see the orders.
2. Tool calling: a Python function the agent can call to look up an order.
3. The agent loop: a trace of every run, so you can see each model call and each tool call.
4. Memory: the agent remembers the conversation, so a follow-up question works.
5. MCP: the agent uses a tool from an MCP server, the shipping company's tracking service, and chains two tool calls by itself.

Then the same agent on a free local model with Ollama, and where to go after this page.

**What you need.** Python 3.10 or newer, an OpenAI API key and about fifteen minutes. If you would rather not use a key, the section after Step 5 runs the same agent on a local model with Ollama.

## Before you start

Make a folder, install the package and set your key:

```bash
mkdir first-agent
cd first-agent
pip install "fastaiagent[openai,mcp,ui]"
export OPENAI_API_KEY=sk-...
```

The three extras are OpenAI's client library, the official MCP library for Step 5, and the local web UI for Step 3. The agent itself needs only `pip install fastaiagent`.

## Step 1: the smallest AI agent, a model and a prompt

An agent needs a name, a model and a system prompt that says what it is for. "Plain text" in the prompt keeps the model from formatting its replies as Markdown, which shows up as asterisks in a terminal. Save this as `agent.py`:

```python
from fastaiagent import Agent, LLMClient

agent = Agent(
    name="support",
    system_prompt=(
        "You are the support agent of an online shop. "
        "Answer in one or two sentences of plain text."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
)
```

`LLMClient` is the model. `api="responses"` sends the requests to OpenAI's Responses API, which this model needs once it has tools. Other providers are the same line with a different name: `provider="anthropic"`, `provider="ollama"` and more.

Next, a way to ask the agent one question from the terminal. It prints every tool the agent called, then the reply, then the id of the run's trace. Save this as `ask.py`:

```python
"""Ask the agent one question:   python ask.py "Where is my order 1042?" """
import sys

from agent import agent

result = agent.run(sys.argv[1])
for call in result.tool_calls:
    print("tool: ", call["tool_name"], call["arguments"])
print("agent:", result.output)
print("trace:", result.trace_id)
```

**Run it.** A real model words its answers differently each time, so yours will not match the ones on this page exactly.

```bash
python ask.py "Where is my order 1042?"
```

```text
agent: I can help check, but I can’t access order tracking from here. Please send your tracking number or the email used for the order.
trace: d74d69b163cb3f93c41b2c5ca08a16aa
```

The model is honest about it: it has no way to see the orders. A smaller model is not always honest. On a local Llama 3.1 the same question came back as "it has been shipped out on February 10th", a date it made up. Either way the agent is no use yet. It can talk about orders, but it cannot look one up.

## Step 2: tool calling, so the agent can look up an order

A tool is a Python function the agent is allowed to call. Save this as `shop.py`:

```python
"""The shop's orders, and the tool the agent uses to read them."""
from fastaiagent import tool

ORDERS = {
    "1042": {"item": "kettle", "status": "shipped", "tracking": "NW-58213"},
    "1043": {"item": "standing desk", "status": "being packed", "tracking": None},
}


@tool
def look_up_order(order_id: str) -> dict:
    """Look up an order by its four-digit number."""
    if order_id not in ORDERS:
        raise ValueError(f"There is no order {order_id}.")
    return ORDERS[order_id]
```

**What `@tool` does.** It turns the function into a description the model can read: the name `look_up_order`, the docstring as what the tool is for, and the type hint `order_id: str` as its one argument. This is what model providers call tool calling, or function calling. The model never runs your code. It replies with "call `look_up_order` with `order_id` 1042", the SDK runs the function, and the result goes back to the model.

Give the tool to the agent. Replace `agent.py` with this:

```python
from fastaiagent import Agent, LLMClient

from shop import look_up_order  # new

agent = Agent(
    name="support",
    system_prompt=(
        "You are the support agent of an online shop. "
        "Answer in one or two sentences of plain text."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order],  # new
)
```

**Run it** with three orders: one that has shipped, one that has not, and one that does not exist.

```bash
python ask.py "Where is my order 1042?"
```

```text
tool:  look_up_order {'order_id': '1042'}
agent: Your kettle order has shipped. You can track it with tracking number NW-58213.
trace: d7c9341b91ea499fcd24fba5058ed2db
```

```bash
python ask.py "Where is my order 1043?"
```

```text
tool:  look_up_order {'order_id': '1043'}
agent: Your standing desk order is being packed and hasn’t shipped yet, so tracking isn’t available.
trace: b7ad1b4c30fc0b8219c646de95381ea5
```

```bash
python ask.py "Where is my order 9999?"
```

```text
tool:  look_up_order {'order_id': '9999'}
agent: I couldn’t find an order with number 9999. Please check the order number and try again.
trace: 4906310d72300363ba457912350bf13f
```

Three things to notice. The answers now come from the data. The agent chose the argument itself, taking `'1042'` from the question. And order 9999 crashed nothing: the function raised `ValueError`, the error went back to the model as the tool's result, and the model told the customer.

## Step 3: the agent loop, in a trace of every run

Each of those answers took more than one call to the model. Every run is traced, with nothing to switch on, and the trace id is the last line `ask.py` prints. Save this as `show_trace.py`:

```python
"""Print the steps of one run:   python show_trace.py <trace id>"""
import sys

from fastaiagent.trace import Replay

print(Replay.load(sys.argv[1]).summary())
```

**Run it** with the trace id of the order 1042 run. Yours is different.

```bash
python show_trace.py d7c9341b91ea499fcd24fba5058ed2db
```

```text
Trace: d7c9341b91ea499fcd24fba5058ed2db
Name: agent.support
Status: UNSET
Spans: 4
Duration: 2026-12-14T10:43:19.473624+00:00 -> 2026-12-14T10:43:21.513814+00:00

Steps:
  [0] agent.support
  [1] llm.openai.gpt-6-luna
  [2] tool.look_up_order
  [3] llm.openai.gpt-6-luna
```

That list of steps is the agent loop.

1. The model gets the question and the list of tools, and answers with a tool call instead of text.
2. The SDK runs `look_up_order` and sends the result back to the model.
3. The model writes the reply. It asks for no more tools, so the loop ends.

An agent is that loop. It goes round until the model answers without a tool call, or until a limit stops it: `max_iterations`, ten rounds by default.

The same trace is in the local web UI, with each step's input, output, tokens and time:

```bash
fastaiagent ui --no-auth
```

Open `http://127.0.0.1:7842` and click the run under Traces. `--no-auth` skips the login, which is fine for a tutorial on your own machine: the UI listens only on `127.0.0.1`, so nothing else on the network can reach it. Without the flag the UI is protected by a password, and the first start asks you to choose one. The [docs on local UI authentication](https://docs.fastaiagent.net/security/#local-ui-authentication) explain both modes.

![The trace of one AI agent run in the FastAIAgent local UI: a model call, the look_up_order tool call and a second model call, with tokens and cost](/posts/images/how-to-build-an-ai-agent-in-python-trace.webp#800x222 "The run from Step 2 in the local UI: one tool call between two model calls.")

## Step 4: memory, so the agent remembers the conversation

A real customer asks a follow-up question. Save this as `chat.py`, a chat in the terminal:

```python
"""Chat with the agent in the terminal. An empty line ends the chat."""
from agent import agent

while True:
    question = input("you:   ")
    if not question:
        break
    print("agent:", agent.run(question).output)
```

**Run it** and ask two things:

```bash
python chat.py
```

```text
you:   Where is my order 1042?
agent: Your kettle has shipped. You can track it with tracking number NW-58213.
you:   What is in it?
agent: What are you referring to? Please share the product name or a link, and I can tell you what’s in it.
you:
```

The agent does not know what "it" is. Each `agent.run()` starts from nothing, so the model never saw the first question.

**The change.** Memory is one line. Replace `agent.py` with this:

```python
from fastaiagent import Agent, LLMClient, Memory  # changed

from shop import look_up_order

agent = Agent(
    name="support",
    system_prompt=(
        "You are the support agent of an online shop. "
        "Answer in one or two sentences of plain text."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order],
    memory=Memory(),  # new
)
```

`Memory()` keeps the recent messages of the conversation, twenty by default, and sends them along with each new question.

**Run it again**, with the same two questions:

```bash
python chat.py
```

```text
you:   Where is my order 1042?
agent: Your kettle order has shipped. You can track it with tracking number NW-58213.
you:   What is in it?
agent: It contains a kettle.
you:
```

This is one conversation for one user. An agent that serves many customers gives each of them their own with `Memory(user_id=...)`, which [Fast to Production, Part 2](/blog/fast-to-production-part-2-productionize-ai-agent/) sets up, along with [what memory remembers and where each fact came from](/blog/give-your-agent-memory/).

## Step 5: tools from an MCP server

The shop does not own the tracking of parcels. The shipping company does, and it offers that as an MCP server. MCP, the Model Context Protocol, is the standard way to offer tools to any agent, whatever it is built with. Here is a small one, standing in for the shipping company's. Save this as `shipping_server.py`:

```python
"""An MCP server: the shipping company's tracking service."""
from mcp.server.fastmcp import FastMCP

server = FastMCP("shipping", log_level="WARNING")

PACKAGES = {"NW-58213": "Out for delivery, expected today before 6 pm."}


@server.tool()
def track_package(tracking_number: str) -> str:
    """Track a package by its tracking number."""
    return PACKAGES.get(tracking_number, f"No package {tracking_number}.")


if __name__ == "__main__":
    server.run()
```

It is built with FastMCP, which is part of the official MCP library that came with the `[mcp]` install. `log_level="WARNING"` keeps it from printing a line on every request.

Now the agent starts that server and uses its tools. Replace `agent.py` with this:

```python
import sys  # new

from fastaiagent import Agent, LLMClient, MCPTool, Memory  # changed

from shop import look_up_order

shipping = MCPTool.from_server(command=[sys.executable, "shipping_server.py"])  # new

agent = Agent(
    name="support",
    system_prompt=(
        "You are the support agent of an online shop. "
        "Answer in one or two sentences of plain text."
    ),
    llm=LLMClient(provider="openai", model="gpt-6-luna", api="responses"),
    tools=[look_up_order, *shipping],  # changed
    memory=Memory(),
)
```

`MCPTool.from_server()` starts the server as a separate process, asks it which tools it has, and returns them as ordinary tools. `sys.executable` starts it with the same Python you are running. A server that runs somewhere else is the same call with its address: `MCPTool.from_server("https://example.com/mcp")`.

**Run it.**

```bash
python ask.py "Where is my order 1042?"
```

```text
tool:  look_up_order {'order_id': '1042'}
tool:  track_package {'tracking_number': 'NW-58213'}
agent: Order 1042 is out for delivery and is expected to arrive today before 6 pm.
trace: 83c35146ed97b5fa44362a315dd4769b
```

Two tool calls, from two places. Nothing in the prompt says to track a parcel. The model read the order, saw a tracking number, found a tool that takes one, and called it with the number from the first result. That is the loop from Step 3 going round twice. In the UI the run has nine spans:

![An AI agent run with two tool calls in the FastAIAgent local UI: memory read, model call, look_up_order, model call, track_package from the MCP server, model call, memory writes](/posts/images/how-to-build-an-ai-agent-in-python-trace-mcp.webp#800x314 "The run from Step 5: the loop goes round twice, once for each tool.")

The memory is read before the first model call and written after the last. The whole run took 596 tokens and cost $0.00009, which the UI adds up for every run.

## Run the AI agent on a local model with Ollama

No API key and no cost per question. Install [Ollama](https://ollama.com), then pull a model that supports tools:

```bash
ollama pull llama3.1
```

In `agent.py`, change one line:

```python
    llm=LLMClient(provider="ollama", model="llama3.1"),
```

Everything else stays as it is.

One honest note about small models. I asked Llama 3.1, the 8-billion-parameter model, about order 1042 ten times. It looked up the order every time, and went on to track the parcel once, passing the wrong argument to `track_package`. A small local model is fine for one tool call. A chain of tool calls needs a stronger model, and the trace from Step 3 shows you which of the two you got.

## What you built

- `shop.py` (15 lines): the orders and one tool.
- `shipping_server.py` (16 lines): an MCP server with a second tool.
- `agent.py` (18 lines): a model, a prompt, two tools from two places and memory.
- `ask.py`, `chat.py` and `show_trace.py`: three small ways to use it.

That is an AI agent: a model in a loop, with tools it can call, a memory of the conversation and a trace of everything it did.

## Where to go next

This agent works on a good day. On a bad one it will refund an order it should not, hand out a customer's email address, or call a failing tool until it runs out of time. That is the gap between a first agent and one in production.

- [Fast to Production, Part 1](/blog/fast-to-production-part-1-production-ready-ai-agent/) lists what a production-ready AI agent has to answer yes to, and [Part 2](/blog/fast-to-production-part-2-productionize-ai-agent/) takes an agent like this one there: guardrails, run limits, document search and memory per customer.
- [AI Evals Tutorial, Part 1](/blog/ai-evals-tutorial-part-1-first-eval/) tests an agent with a dataset and scorers, so you know when a change makes it worse.
- The reference for everything on this page is in the [docs](https://docs.fastaiagent.net/), starting with [tools](https://docs.fastaiagent.net/agents/tools/) and [MCP tools](https://docs.fastaiagent.net/tools/mcp-tools/).

## Questions and answers

### How do you build an AI agent in Python?

Give a model a system prompt and one or more tools, which are Python functions it is allowed to call, and run it in a loop. With FastAIAgent that is an `Agent` with an `LLMClient` and a list of tools, and `agent.run()` runs the loop. Add memory for follow-up questions and look at the trace of each run to see what the agent did.

### What is the difference between an LLM and an AI agent?

An LLM only writes text: asked where an order is, it can only say it does not know, or make something up. An AI agent is an LLM that can act. It calls tools, reads what they return and decides what to do next, in a loop, until it can answer.

### How does tool calling work in an AI agent?

Each tool is described to the model by its name, what it is for and its arguments. When the model needs a tool, it replies with a tool call instead of text, the program runs the function and sends the result back, and the model continues with that result. The model never runs code itself.

### Do you need a framework to build an AI agent?

No. The loop can be written by hand in a few dozen lines. A library saves you writing the tool descriptions, the loop, the handling of a tool that fails, the memory and the tracing yourself, and it lets you change the model with one line.

### Can you build an AI agent with a local model?

Yes. With Ollama, `LLMClient(provider="ollama", model="llama3.1")` runs the same agent on your own machine with no API key. Small local models handle one tool call well, but they often stop early, or pass a wrong argument, when the answer needs several tool calls in a row.

### How do you connect an AI agent to an MCP server in Python?

Load the server's tools and give them to the agent like any other tools. With FastAIAgent, `MCPTool.from_server()` takes a server address, or a command that starts a local server, and returns one tool for each tool the server offers.

### How do you see what an AI agent did?

Look at the trace of the run. Every run records each model call and each tool call, in order, with its input, output, tokens and time. `Replay.load(trace_id).summary()` prints the steps, and `fastaiagent ui` shows the same trace in a local web UI.

---

FastAIAgent is an open-source agent harness with [Agent Replay](/blog/topic/agent-replay/), crash-proof durability, and a local-first UI. pip install fastaiagent → [github.com/fastaifoundry/fastaiagent-sdk](https://github.com/fastaifoundry/fastaiagent-sdk)
