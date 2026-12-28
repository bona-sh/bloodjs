#!/usr/bin/env bash
# Print only the executable path on stdout, for D8=$(bash benchmarks/install-d8.sh).
set -euo pipefail
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'd8 provision requires Linux x64' >&2; exit 1; }
cd "$(mktemp -d "${TMPDIR:-/tmp}/bloodjs-d8.XXXXXXXX")"
archive=${D8_ARCHIVE:-"$PWD/v8.zip"}
if [[ ! -f "$archive" ]]; then
  curl -fsSL --retry 3 https://storage.googleapis.com/chromium-v8/official/canary/v8-linux64-rel-15.8.62.zip -o "$archive"
fi
echo "83eb46c640c379f6b07be32a69cd4fab26c108fc6b501ffcdef14e165a995126  $archive" | sha256sum -c - >&2
python3 -I -m zipfile -e "$archive" dist
chmod +x dist/d8
test -s dist/snapshot_blob.bin
test -s dist/icudtl.dat
[[ $(dist/d8 -e 'print(version())') == 15.8.62 ]]
echo "$PWD/dist/d8"
