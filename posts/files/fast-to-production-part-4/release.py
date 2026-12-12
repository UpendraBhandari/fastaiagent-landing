"""Point `live` at a version of the prompt. A release and a rollback are the same command:   python release.py 3"""
import sys

from prompts import registry

registry.set_alias("support", version=int(sys.argv[1]), alias="live")
print(f"live is now version {sys.argv[1]} of the prompt")
