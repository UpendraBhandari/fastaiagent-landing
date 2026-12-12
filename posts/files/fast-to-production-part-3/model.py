"""Stands in for a real model, so every run here prints the same thing on your machine.

It behaves like a model on a bad day: it refunds whatever it is asked to refund, and it
checks the policy only when the prompt tells it to. Otherwise it answers from memory,
and its memory is wrong."""
import json
import re


def scripted_model(messages):
    start = max(i for i, m in enumerate(messages) if m.role.value == "user")
    question = messages[start].content
    results = [m.content for m in messages[start:] if m.role.value == "tool"]
    prompt = next((m.content for m in messages if m.role.value == "system"), "")
    order = re.search(r"\d{4}", question)

    if order is None:  # a question about the rules
        if "search the policy" not in prompt.lower():  # nobody told it to look, so it answers from memory
            return "You have 60 days to ask for a refund."
        if not results:
            return "", [{"name": "search_policy", "arguments": {"query": question}}]
        rule = next((line for line in results[0].splitlines()[1:] if re.search(r"\d", line)), None)
        return f"The policy says: {rule}" if rule else "I could not find that in the policy."

    if not results or "failed" in results[-1]:  # look the order up, and keep trying if that fails
        return "", [{"name": "look_up_order", "arguments": {"order_id": order.group()}}]
    found = json.loads(results[0])

    if "refund" in question.lower():
        if len(results) == 1:  # refund the full amount, whatever the policy says
            return "", [{"name": "issue_refund", "arguments": {"order_id": order.group(), "amount": found["total"]}}]
        return f"Done: {results[1]}." if "refunded" in results[1] else f"I am sorry, {results[1]}."
    if "who" in question.lower():
        return f"Order {order.group()} was placed by {found['email']}."
    return f"Order {order.group()} is a {found['item']}, delivered {found['days_since_delivery']} days ago."
