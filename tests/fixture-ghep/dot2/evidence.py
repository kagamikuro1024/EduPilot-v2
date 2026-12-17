import json
import sys
from pathlib import Path


def receipt(text, cell, boundary, width, rc):
    lines = text.splitlines()
    if len(lines) != 1:
        raise ValueError('DOT2_REPORT_COUNT')
    row = json.loads(lines[0], object_pairs_hook=unique)
    scope = {'cell': cell, 'boundary': boundary, 'width': int(width)}
    extra = {'ATT-window': {'flags'}, 'ATT-60': {'attMs'}, 'DUE-clock': {'visibility'}}.get(cell, set())
    if not isinstance(row, dict) or any(row.get(k) != v for k, v in scope.items()):
        raise ValueError('DOT2_REPORT_SCOPE')
    required = set(scope) | {'status', 'ms'}
    if row.get('status') in ('FAIL', 'INFRA'):
        required.add('diagnostic')
        d = row.get('diagnostic')
        if (type(d) is not dict or set(d) != {'stage', 'kind', 'file', 'line'}
                or d['stage'] not in ('UNKNOWN', 'CONTEXT', 'SESSION', 'NOTICE', 'CASE', 'ROSTER', 'ATT', 'ARCHIVED', 'ACTIVE', 'CLOCK')
                or d['kind'] not in ('TIMEOUT', 'BODY_UNAVAILABLE', 'STRICT', 'ASSERT', 'NETWORK', 'OTHER')
                or d['file'] not in ('UNKNOWN', 'RIG', 'SPEC') or type(d['line']) is not int
                or not 0 <= d['line'] <= 999 or (d['file'] == 'UNKNOWN') != (d['line'] == 0)):
            raise ValueError('DOT2_DIAGNOSTIC')
    if not required <= row.keys() <= required | extra or type(row['ms']) is not int or not 0 <= row['ms'] <= 135000:
        raise ValueError('DOT2_REPORT_SHAPE')
    status = row['status']
    if status not in {'PASS', 'FAIL', 'NOT_RUN', 'UI_ONLY', 'INFRA'} or (status in ('FAIL','INFRA')) != (rc != 0):
        raise ValueError('DOT2_REPORT_STATUS')
    if status == 'INFRA' and (cell != 'ATT-window' or row.get('flags') is not None):
        raise ValueError('DOT2_REPORT_INFRA')
    if status == 'PASS' and cell == 'DUE-clock' or status == 'UI_ONLY' and cell != 'DUE-clock':
        raise ValueError('DOT2_REPORT_BOUNDARY')
    if 'flags' in row and row['flags'] not in (None, 'gateway=true;course=true'):
        raise ValueError('DOT2_REPORT_FLAG')
    if cell == 'ATT-window' and status in ('PASS','NOT_RUN') and row.get('flags') != 'gateway=true;course=true':
        raise ValueError('DOT2_REPORT_FLAG')
    if 'attMs' in row and (type(row['attMs']) is not int or not 0 <= row['attMs'] <= 135000):
        raise ValueError('DOT2_REPORT_CLOCK')
    if cell == 'ATT-60' and status == 'PASS' and not (0 < row.get('attMs', 0) < 60_000):
        raise ValueError('DOT2_REPORT_CLOCK')
    if 'visibility' in row and row['visibility'] not in ('OBSERVED','NOT_RUN'):
        raise ValueError('DOT2_REPORT_VISIBILITY')
    if status == 'UI_ONLY' and row.get('visibility') not in ('OBSERVED','NOT_RUN'):
        raise ValueError('DOT2_REPORT_VISIBILITY')
    return row


def unique(items):
    out = dict(items)
    if len(out) != len(items):
        raise ValueError('DOT2_REPORT_DUPLICATE')
    return out


if __name__ == '__main__':
    path, cell, boundary, width, raw_rc = sys.argv[1:]
    file = Path(path)
    if file.stat().st_size > 4096:
        raise SystemExit(1)
    print(json.dumps(receipt(file.read_text(), cell, boundary, width, int(raw_rc)), ensure_ascii=True, sort_keys=True))
