"""Keep the verified seven-file envelope for this run; never unpack app.tar here."""

import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from urllib.error import URLError


def receive(workspace):
    output = workspace / "fe-artifact"
    if sys.version_info < (3, 12) or output.exists() or output.is_symlink():
        raise ValueError
    sys.path.insert(0, str(workspace / "fe-producer/.github/scripts"))
    from r2_fe_app_ro_accept import accept

    pins = json.loads((workspace / "overlay/.github/r2-fe-app-ro-accept-pins.json").read_text())
    token = os.environ.pop("GH_TOKEN")
    if not token:
        raise ValueError
    with TemporaryDirectory(prefix="r2-app-accept-", dir=workspace) as tmp:
        scratch = Path(tmp)
        accept(pins, scratch, token)
        (scratch / "bundle").rename(output)
    with Path(os.environ["GITHUB_OUTPUT"]).open("a") as stream:
        for key in ("rollback_sha", "target_sha", "pair_sha256"):
            print(f"{key}={pins[key]}", file=stream)


if __name__ == "__main__":
    try:
        receive(Path(sys.argv[1]).resolve(strict=True))
    except (URLError, TimeoutError, ConnectionError):
        raise SystemExit("R2_APP_RO_ACCEPT_NETWORK_ERROR") from None
    except Exception:
        # Do not emit verifier exceptions: redirect errors can contain signed URLs.
        raise SystemExit("R2_APP_RO_ACCEPT_INVALID") from None
