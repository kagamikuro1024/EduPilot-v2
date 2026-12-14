#!/usr/bin/env bash
set -euo pipefail
: "${QC_NO_PDF_PINSET_SHA256:?}" "${GITHUB_SHA:?}" "${GITHUB_EVENT_PATH:?}" "${GITHUB_WORKSPACE:?}"
cd "$GITHUB_WORKSPACE"
[[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
jq -e --arg sha "$GITHUB_SHA" --arg ref "$GITHUB_REF" \
  '.repository.private==false and .repository.full_name=="kagamikuro1024/EduPilot-v2" and .after==$sha and .ref==$ref' \
  "$GITHUB_EVENT_PATH" >/dev/null
pins=qc-no-pdf-pins
fixture=tests/fixture-luong
[[ $QC_NO_PDF_PINSET_SHA256 =~ ^[a-f0-9]{64}$ && -d $pins && ! -L $pins && -f $pins/SHA256SUMS && ! -L $pins/SHA256SUMS ]]
[[ $(sha256sum "$pins/SHA256SUMS" | cut -d' ' -f1) == "$QC_NO_PDF_PINSET_SHA256" ]]
extra=()
if [[ $GITHUB_REF == refs/tags/qc-no-pdf-measure-11.5-r2 ]]; then
  extra=("$pins/measure-plan.json" "$fixture/no_pdf_disk.py" "$fixture/stage-no-pdf-measure.sh")
fi
for file in "$pins"/{accept-r2.json,no-pdf-sources.json,recipes/browser.Dockerfile,contexts/{gateway,worker,browser}.tar} \
  "$fixture"/{stage-no-pdf-images.sh,no-pdf-images.mjs,no-pdf-context.py,no-pdf-space.py,no-pdf-db-controller.py,no-pdf-db-mailbox.mjs,verify-no-pdf-pins.sh,no-pdf-runner.py,chat-replay.json,no-pdf-cases.json} \
  "$fixture"/{guard-pdf.mjs,run-luong.sh,compose.luong.yml,Caddyfile.pdf,seed.sql,rig.ts,no-pdf-f1-expiry.sql,no-pdf-f1.spec.ts,no-pdf-f14.spec.ts,no-pdf-chat-threads.spec.ts,no-pdf-case.ts,no-pdf.config.ts,no-pdf-report.ts,archive-evidence.mjs} "${extra[@]}"; do
  [[ -f $file && ! -L $file && $(realpath -e -- "$file") == "$PWD/$file" ]]
  grep -Fqx -- "$(sha256sum "$file")" "$pins/SHA256SUMS"
done
sha256sum --strict -c "$pins/SHA256SUMS" >/dev/null
