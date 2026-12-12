"""Stands in for a real model, so every run here prints the same thing on your machine.

It behaves like a model on a bad day: it never checks the policy, it retries a tool
that keeps failing, and it repeats whatever a tool hands it."""
import json
import re


def scripted_model(messages):
    start = max(i for i, m in enumerate(messages) if m.role.value == "user")
    question = messages[start].content
    results = [m.content for m in messages[start:] if m.role.value == "tool"]
    order = re.search(r"\d{4}", question)

    if "what did i" in question.lower():  # asked about earlier turns: repeat what it can see
        earlier = [m.content for m in messages[:start] if m.role.value == "user"]
        return "You told me: " + " / ".join(earlier) if earlier else "Nothing yet. This is our first conversation."

    if order is None:  # a question about the rules: search the policy, then quote it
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
        return f"Done: {results[1]}."
    if "who" in question.lower():
        return f"Order {order.group()} was placed by {found['email']}."
    return f"Order {order.group()} is a {found['item']}, delivered {found['days_since_delivery']} days ago."
