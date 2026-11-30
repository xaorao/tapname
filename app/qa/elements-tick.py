# Ticks off the element inventory (notes/elements.jsonl): every button, link and box on every screen, matched to the
# journey or live QA step that used it. Elements are counted once per screen kind (light and dark are the same
# controls). Writes notes/elements-coverage.json and prints what no journey names.
import json, re, glob, collections

INV = "/Users/prateektripathi/hak/qa-evidence/2026-11-29/notes/elements.jsonl"
OUT = "/Users/prateektripathi/hak/qa-evidence/2026-11-30/notes/elements-coverage.json"
sources = {}
for f in glob.glob("/Users/prateektripathi/hak/app/e2e/*.spec.ts") + glob.glob("/Users/prateektripathi/hak/app/qa/*.mjs"):
    sources[f.split("/")[-1]] = open(f).read()

def norm(s):
    return re.sub(r"\s+", " ", s).strip()

def candidates(label):
    # the visible words of a control, and its leading phrase (cards carry extra text after the title)
    words = norm(label)
    out = {words}
    for cut in (60, 40, 25, 15):
        if len(words) > cut: out.add(words[:cut].rsplit(" ", 1)[0])
    m = re.match(r"^\$?\d+(\.\d+)?$", words)
    return [c for c in out if len(c) >= 2]

rows = [json.loads(l) for l in open(INV)]
distinct = collections.OrderedDict()
for r in rows:
    screen = re.sub(r"\s*\((light|dark)\)", "", r["where"]).strip()
    for e in r["els"]:
        kind, _, label = e.partition(" | ")
        distinct.setdefault((screen, kind, norm(label)), r["path"])

result = []
for (screen, kind, label), path in distinct.items():
    used = []
    for c in candidates(label):
        esc = re.escape(c)
        for f, src in sources.items():
            if re.search(esc, src, re.I) and f not in used:
                used.append(f)
        if used: break
    result.append({"screen": screen, "kind": kind, "label": label, "path": path, "used_in": used[:3]})

json.dump(result, open(OUT, "w"), ensure_ascii=False, indent=0)
done = sum(1 for r in result if r["used_in"])
print(f"{len(result)} distinct controls; named by a journey or live step: {done}; not named: {len(result) - done}")
c = collections.Counter((r["screen"]) for r in result if not r["used_in"])
print(c.most_common(40))
