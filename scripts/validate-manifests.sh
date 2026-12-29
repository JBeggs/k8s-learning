#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Validating Kubernetes manifests"
if command -v kubectl >/dev/null 2>&1; then
  kubectl apply --dry-run=client -k k8s/ >/dev/null
  kubectl apply --dry-run=client -f k8s/02-secret.example.yaml >/dev/null
  echo "kubectl dry-run: OK"
else
  echo "kubectl not found; checking YAML parses with python"
  python3 <<'PY'
import sys
from pathlib import Path
try:
    import yaml
except ImportError:
  print("Install PyYAML or kubectl for validation", file=sys.stderr)
  sys.exit(1)
root = Path("k8s")
for path in sorted(root.glob("*.yaml")):
    list(yaml.safe_load_all(path.read_text()))
    print(f"  parsed {path}")
print("yaml parse: OK")
PY
fi