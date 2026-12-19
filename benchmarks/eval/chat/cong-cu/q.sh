#!/bin/bash
# đọc SQL từ stdin, chạy READ ONLY
if [[ ${EVAL_API:-} != https://edupilotvn.app/api/v1 || ${EVAL_SEED_FILE+x} ]]; then
    echo 'DỪNG: đặt EVAL_API của web, không dùng tệp seed B' >&2
    exit 2
fi
ssh edupilot-vm "sudo -n docker exec -i edupilot-postgres-1 psql -U edupilot -d edupilot -v ON_ERROR_STOP=1 -P pager=off $*" < <(echo "SET default_transaction_read_only=on;"; cat)
