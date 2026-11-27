"""Count activity log entries by status and by person.

Expected line format:  [HH:MM] <person> <STATUS>: <description>
"""
import json
import re
import sys
from collections import Counter, defaultdict

BUCKETS = {
    "completed": {"DONE", "MERGED", "DEPLOYED"},
    "in_progress": {"WIP", "IN PROGRESS", "REVIEW"},
    "blocked": {"BLOCKED", "FAILED", "INCIDENT"},
}
LINE = re.compile(r"^\[(?P<time>[^\]]+)\]\s+(?P<person>\S+)\s+(?P<status>[A-Z ]+?):\s*(?P<desc>.+)$")
HIGH = re.compile(r"\b(prod|outage|security|customer)\b", re.I)


def bucket(status: str) -> str:
    for name, values in BUCKETS.items():
        if status in values:
            return name
    return "other"


def main(path: str) -> None:
    totals: Counter = Counter()
    per_person: dict = defaultdict(Counter)
    high_priority = []
    unparsed = []
    with open(path, encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if not line:
                continue
            m = LINE.match(line)
            if not m:
                unparsed.append(line)
                continue
            b = bucket(m["status"].strip())
            totals[b] += 1
            per_person[m["person"]][b] += 1
            if HIGH.search(m["desc"]):
                high_priority.append(line)
    print(json.dumps({
        "totals": totals,
        "per_person": per_person,
        "high_priority": high_priority,
        "unparsed": unparsed,
    }, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
