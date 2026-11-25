#!/usr/bin/env python3
"""Creates a shared review in Firestore for trying the iPhone app, shaped like src/core/shared.ts and modelled on
the made-up sample flat in src/app/sample.ts. Uses your gcloud login (it bypasses the rules, as an admin write does).
Usage: python3 ios/scripts/make-test-review.py [code]   Prints the code."""
import json, secrets, subprocess, sys, urllib.request
from datetime import datetime, timezone

PROJECT = "handover-hybrid-2026"
ABC = "abcdefghjkmnpqrstuvwxyz23456789"
code = sys.argv[1] if len(sys.argv) > 1 else "".join(secrets.choice(ABC) for _ in range(12))
now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

def line(key, room, item, mark, words, earlier, state):
    return {"key": key, "room": room, "item": item, "mark": mark, "words": words,
            "earlier": [{"source": s, "text": t} for s, t in earlier], "state": state}

lines = [
    line("2_1-0", "Front Door and Entrance Hall", "Walls", "scuff", "scuffing to wall by socket",
         [("2024 check-in, front door and entrance hall, walls", "Light marks throughout."),
          ("2024 report, entrance hall, walls", "Scuffing to wall by socket. 2x plug holes at high level.")],
         {"kind": "already", "source": "2024 report, entrance hall, walls", "quote": "Scuffing to wall by socket", "by": "on_device"}),
    line("2_1-1", "Front Door and Entrance Hall", "Walls", "fixing hole", "3x screw holes above skirting",
         [("2024 check-in, front door and entrance hall, walls", "Light marks throughout."),
          ("2024 report, entrance hall, walls", "Scuffing to wall by socket. 2x plug holes at high level.")],
         {"kind": "look", "reason": "an earlier record may cover it"}),
    line("4_1-0", "Kitchen", "Worktops", "burn", "burn mark to worktop right of hob",
         [("2024 check-in, kitchen, worktops", "Minor scratches beside sink."),
          ("2024 report, kitchen, worktops", "Minor scratches beside sink. Clean.")],
         {"kind": "new", "reason": "no earlier record mentions a burn", "by": "code"}),
    line("7_1-0", "Bedroom One (Front)", "Ceiling", "crack", "Crack to ceiling at corner above window",
         [("2024 check-in, bedroom one (front), ceiling", "Good."),
          ("2024 report, bedroom one, ceiling", "Hairline crack to ceiling at corner above window.")],
         {"kind": "already", "source": "2024 report, bedroom one, ceiling", "quote": "Hairline crack to ceiling at corner above window", "by": "on_device"}),
]

def shared_text(lines):  # sharedText() in src/core/shared.ts
    out = []
    for l in lines:
        parts = [f"{l['room']}, {l['item']}: {l['words']}"] + [f"  {r['source']}: {r['text']}" for r in l["earlier"]]
        if l["state"]["kind"] == "already":
            parts.append(f"  found: \"{l['state']['quote']}\" ({l['state']['source']})")
        out.append("\n".join(parts))
    return "\n".join(out)

doc = {"v": 1, "createdAt": now, "sharedBy": "landlord", "checkOutDate": "2026-09-18",
       "checkedAgainst": ["the 2024 report", "the check-in column"], "lines": lines,
       "stances": {}, "secondOpinions": {}, "signatures": {}, "ledger": [],
       "shared": {"chars": len(shared_text(lines)), "by": "landlord", "at": now}}

def typed(v):
    if v is None: return {"nullValue": None}
    if isinstance(v, bool): return {"booleanValue": v}
    if isinstance(v, int): return {"integerValue": str(v)}
    if isinstance(v, str): return {"stringValue": v}
    if isinstance(v, list): return {"arrayValue": {"values": [typed(x) for x in v]}}
    return {"mapValue": {"fields": {k: typed(x) for k, x in v.items()}}}

token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
url = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/reviews?documentId={code}"
req = urllib.request.Request(url, data=json.dumps({"fields": typed(doc)["mapValue"]["fields"]}).encode(), method="POST",
                             headers={"Authorization": f"Bearer {token}", "x-goog-user-project": PROJECT, "Content-Type": "application/json"})
urllib.request.urlopen(req).read()
print(code)
