from fastaiagent import Agent, AgentConfig, LocalKB, Memory, ToolBudget, no_pii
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
)
