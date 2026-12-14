#!/bin/bash
set -euo pipefail
exec python3 -I "$(dirname -- "$(realpath -- "$0")")/pilot_disk.py" "$@"
