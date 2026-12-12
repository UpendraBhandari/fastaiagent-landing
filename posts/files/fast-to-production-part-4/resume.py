"""Pick a run up where it stopped:   python resume.py refund-1042"""
import sys

from agent import agent
from shop import refunds

reply = agent.resume(sys.argv[1])
print("reply:  ", reply.output)
print("refunds:", refunds())
