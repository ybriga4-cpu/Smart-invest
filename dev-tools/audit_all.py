import re, os

ROOT = r"C:\invdemo"

# All .html files in root
all_files = set(f for f in os.listdir(ROOT) if f.endswith(".html") and os.path.isfile(os.path.join(ROOT, f)))

# Also check admin subfolder
admin_dir = os.path.join(ROOT, "admin")
admin_files = set()
if os.path.isdir(admin_dir):
    admin_files = set("admin/" + f for f in os.listdir(admin_dir) if f.endswith(".html"))

all_files_full = all_files | admin_files

PATTERNS = [
    r'href=["\']([^"\'#]+\.html)["\']',
    r"navigateTo\(['\"]([^'\"]+\.html)['\"]",
    r"window\.location(?:\.href)?\s*=\s*['\"]([^'\"]+\.html)['\"]",
    r"open\(['\"]([^'\"]+\.html)['\"]",
    r"src=['\"]([^'\"]+\.html)['\"]",
]

broken_global = {}   # {target: [source_file, ...]}
ok_global = {}
orphans = set()
all_targets = set()

results = {}

for fname in sorted(all_files):
    fpath = os.path.join(ROOT, fname)
    try:
        with open(fpath, encoding="utf-8", errors="replace") as f:
            html = f.read()
    except:
        continue

    links = set()
    for p in PATTERNS:
        for m in re.findall(p, html):
            if not m.startswith("http") and not m.startswith("//") and not m.startswith("mailto"):
                links.add(m.strip())

    ok = []
    broken = []
    for l in sorted(links):
        all_targets.add(l)
        if l in all_files_full:
            ok.append(l)
        else:
            broken.append(l)
            if l not in broken_global:
                broken_global[l] = []
            broken_global[l].append(fname)

    results[fname] = {"ok": ok, "broken": broken}

# Orphans = pages that exist but are never linked to
linked_targets = set(t for t in all_targets if not t.startswith("http"))
for fname in all_files:
    if fname not in linked_targets and fname != "smart_invest_landing.html":
        orphans.add(fname)

# ── REPORT ──────────────────────────────────────────────────────
print("=" * 60)
print("  AUDIT COMPLET CONNECTIVITE - Smart-Invest agency")
print("=" * 60)
print(f"  Pages HTML trouvees : {len(all_files)}")
print(f"  Fichiers admin      : {len(admin_files)}")
print("=" * 60)

print("\n--- LIENS CASSES PAR PAGE ---")
total_broken = 0
for fname, data in results.items():
    if data["broken"]:
        print(f"\n[404] {fname} ({len(data['broken'])} lien(s) casse(s))")
        for l in data["broken"]:
            print(f"      -> {l}")
        total_broken += len(data["broken"])

if total_broken == 0:
    print("  Aucun lien casse detecte !")

print(f"\n--- PAGES ORPHELINES (jamais liees depuis aucune page) ---")
for f in sorted(orphans):
    print(f"  [ORPHELIN] {f}")

if not orphans:
    print("  Aucune page orpheline.")

print(f"\n--- RESUME ---")
print(f"  Liens casses total  : {total_broken}")
print(f"  Pages orphelines    : {len(orphans)}")
print(f"  Pages bien liees    : {len(all_files) - len(orphans)}")

# Write log
log_path = os.path.join(ROOT, "_audit_connectivite.txt")
lines = []
lines.append("AUDIT CONNECTIVITE - Smart-Invest agency")
lines.append("=" * 60)
for fname, data in results.items():
    if data["broken"]:
        lines.append(f"[404] {fname}")
        for l in data["broken"]:
            lines.append(f"      -> {l}")
lines.append("")
lines.append("ORPHELINS:")
for f in sorted(orphans):
    lines.append(f"  {f}")
lines.append(f"\nRESUME: {total_broken} liens casses, {len(orphans)} orphelins")

with open(log_path, "w", encoding="utf-8") as f:
    f.write("\n".join(lines))

print(f"  Log ecrit : {log_path}")
