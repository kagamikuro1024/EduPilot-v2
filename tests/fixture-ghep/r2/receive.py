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
    from r2_fe_app_ro_accept import accept, validate_pins

    pins = json.loads((workspace / "overlay/.github/r3-fe-app-ro-accept-pins.json").read_text())
    validate_pins(pins)
    if (pins["rollback_sha"] != "1316396521834e3ac8e1ec3de437eae7318d0557"
            or pins["target_sha"] == "92b73b0c8f7cee6c173806ac93cc6ed0194e9156"
            or pins["pair_sha256"] == "sha256:622430f838ee2599e718b285ff1d341ffb02e5907d6171c4784bcac7b5e4d3bc"):
        raise ValueError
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
