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
