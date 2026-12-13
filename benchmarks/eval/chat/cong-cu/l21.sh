#!/bin/bash
# bash cong-cu/l21.sh "<nhãn bản>" — c009, c010, c030 ba lần. CHỈ chạy khi PM báo đã áp 5c và đổi xong mật khẩu.
umask 077; cd "$(dirname "$0")/.." || exit 1
[ -n "$1" ] || { echo "thiếu nhãn bản"; exit 2; }
python3 -u run.py chay --tag l21-5c --cau cau/canhan.jsonl --id c009,c010,c030 --lan 3 --ep --ban "$1" && echo "MOC l21 xong"
