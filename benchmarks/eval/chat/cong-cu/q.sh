#!/bin/bash
# đọc SQL từ stdin, chạy READ ONLY
ssh edupilot-vm "sudo -n docker exec -i edupilot-postgres-1 psql -U edupilot -d edupilot -v ON_ERROR_STOP=1 -P pager=off $*" < <(echo "SET default_transaction_read_only=on;"; cat)
