#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

OUT_MD="${1:-.cairn-bundle/cairn-context.md}"
OUT_ZIP="${2:-.cairn-bundle/cairn-snapshot.zip}"

mkdir -p "$(dirname "$OUT_MD")" "$(dirname "$OUT_ZIP")"

python3 - <<'PY' "$REPO_ROOT" "$OUT_MD" "$OUT_ZIP"
import os, sys, subprocess

root = os.path.abspath(sys.argv[1])
out_md_abs = os.path.abspath(sys.argv[2])
out_zip_abs = os.path.abspath(sys.argv[3])

SKIP_DIRS = {
    ".git", "node_modules", "dist", "build", "coverage",
    ".next", ".cache", "vendor", ".venv", "__pycache__", ".cairn-bundle"
}
SKIP_ABS = {out_md_abs, out_zip_abs}
SKIP_NAMES = {".env", ".env.local", "package-lock.json"}
INCLUDE_EXTS = {
    ".js", ".mjs", ".cjs", ".html", ".css", ".json", ".md", ".sh", ".sql"
}
INCLUDE_NAMES = {"Makefile", "Dockerfile", "Procfile"}
MAX_FILE_BYTES = 120_000

def is_text_source(fpath, name):
    if os.path.abspath(fpath) in SKIP_ABS:
        return False
    if name in SKIP_NAMES or name.endswith(".pem") or name.endswith(".key"):
        return False
    ext = os.path.splitext(name)[1].lower()
    return name in INCLUDE_NAMES or ext in INCLUDE_EXTS

collected = []
tree_lines = []

for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = sorted(
        d for d in dirnames
        if d not in SKIP_DIRS and os.path.join(dirpath, d) not in SKIP_ABS
    )
    rel_dir = os.path.relpath(dirpath, root)
    depth = 0 if rel_dir == "." else rel_dir.count(os.sep) + 1
    indent = "  " * depth
    if rel_dir != ".":
        tree_lines.append(f"{indent}{os.path.basename(dirpath)}/")
    for fname in sorted(filenames):
        fpath = os.path.join(dirpath, fname)
        if os.path.abspath(fpath) in SKIP_ABS or fname in SKIP_NAMES:
            continue
        rel = os.path.relpath(fpath, root)
        tree_lines.append(f"{indent}  {fname}")
        if is_text_source(fpath, fname):
            try:
                if os.path.getsize(fpath) <= MAX_FILE_BYTES:
                    with open(fpath, "r", encoding="utf-8") as f:
                        collected.append((rel, f.read()))
            except (OSError, UnicodeDecodeError):
                pass

def git_cmd(args):
    try:
        r = subprocess.run(["git"] + args, cwd=root, capture_output=True, text=True, check=True)
        return r.stdout.strip()
    except Exception:
        return ""

status = git_cmd(["status", "--short", "--", ".", ":!.cairn-bundle"])
diff_stat = git_cmd(["diff", "--stat"])

with open(out_md_abs, "w", encoding="utf-8") as out:
    out.write("# Cairn Project Context Bundle\n\n")
    out.write("## Directory Tree\n```text\n" + "\n".join(tree_lines) + "\n```\n\n")
    if status:
        out.write("## Git Status\n```text\n" + status + "\n```\n\n")
    if diff_stat:
        out.write("## Git Diff Stat\n```text\n" + diff_stat + "\n```\n\n")
    for rel, content in collected:
        ext = os.path.splitext(rel)[1].lstrip(".")
        lang = {
            "js": "javascript", "mjs": "javascript", "html": "html",
            "css": "css", "json": "json", "md": "markdown", "sh": "bash"
        }.get(ext, "")
        out.write(f"## `{rel}`\n```{lang}\n{content}\n```\n\n")

print(f"Wrote {out_md_abs} with {len(collected)} source files.")
PY

zip -rq "$OUT_ZIP" . \
  -x ".git/*" "node_modules/*" "dist/*" "build/*" ".cairn-bundle/*" "*.env*" "package-lock.json" \
     "${OUT_MD#./}" "${OUT_ZIP#./}"
echo "Wrote $OUT_ZIP"
