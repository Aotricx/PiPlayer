"""Pass launch requests to Chromium inside the player-owned labwc session."""
import fcntl
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from urllib.parse import urlsplit

BROWSER_RUN = Path("/run/piplayer-browser")
PLAYER_RUN = Path("/run/user/1000")
DEFAULT_URL = "https://music.youtube.com"
MAX_URL = 2048
START_BROWSER = ["/usr/bin/systemctl", "start", "--no-block", "piplayer-browser.service"]


def validate_url(value):
    if (not isinstance(value, str) or len(value.encode("utf-8")) > MAX_URL
            or any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in value)
            or "\\" in value):
        raise ValueError("expected an HTTPS URL of at most 2048 bytes")
    parts = urlsplit(value)
    if parts.scheme != "https" or not parts.hostname or parts.username is not None or parts.password is not None:
        raise ValueError("expected an HTTPS URL with a hostname and no credentials")
    # Accessing port checks that an explicit port is numeric and in range.
    _ = parts.port
    return value


@contextmanager
def request_lock(directory):
    directory.mkdir(mode=0o755, parents=True, exist_ok=True)
    with (directory / "browser-url.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def write_url(target, url):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as file:
        temp = Path(file.name)
        try:
            file.write(url + "\n")
            file.close()
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)


def start_browser():
    return subprocess.run(["sudo", "-n", *START_BROWSER], check=False, timeout=10).returncode


def launch(url, player_run=PLAYER_RUN, browser_run=BROWSER_RUN, start=start_browser):
    url = validate_url(url)
    directory = player_run / "piplayer"
    with request_lock(directory):
        request = None
        if (browser_run / "accepting-urls").exists() and not (browser_run / "stopping").exists():
            pending = browser_run / f"url-{time.monotonic_ns():020d}"
            try:
                write_url(pending, url)
                request = pending
            except FileNotFoundError:
                # systemd removed the runtime directory as the session exited.
                pass
        if request is None:
            target = directory / "browser-url"
            write_url(target, url)
            try:
                rc = start()
            except (OSError, subprocess.SubprocessError):
                target.unlink(missing_ok=True)
                raise
            if rc:
                target.unlink(missing_ok=True)
            return rc
    return wait_for_navigation(request, browser_run)


def wait_for_navigation(request, browser_run):
    reply = request.with_suffix(".done")
    deadline = time.monotonic() + 8
    try:
        while time.monotonic() < deadline and (browser_run / "accepting-urls").exists():
            if reply.exists():
                return 0 if reply.read_text(encoding="utf-8").strip() == "ok" else 1
            time.sleep(0.05)
        print("piplayer-browser: Chromium did not accept the Listen request", file=sys.stderr)
        return 1
    finally:
        request.unlink(missing_ok=True)
        reply.unlink(missing_ok=True)


def read_url(path, consume=True):
    try:
        with path.open(encoding="utf-8") as file:
            return validate_url(file.read(MAX_URL + 2).removesuffix("\n"))
    except FileNotFoundError:
        return None
    except (ValueError, OSError) as error:
        print(f"browser-session: ignored invalid URL request: {error}", file=sys.stderr)
        return None
    finally:
        if consume:
            path.unlink(missing_ok=True)


def startup_url(player_run, browser_run, fallback):
    directory = player_run / "piplayer"
    with request_lock(directory):
        url = read_url(directory / "browser-url")
        (browser_run / "accepting-urls").touch()
    return url or fallback or DEFAULT_URL


def pending_urls(browser_run):
    if not (browser_run / "accepting-urls").exists() or (browser_run / "stopping").exists():
        return
    for request in sorted(browser_run.glob("url-*")):
        if request.suffix:
            continue
        url = read_url(request, consume=False)
        if url:
            yield request, url
        else:
            request.unlink(missing_ok=True)


def supervise(chromium):
    url = startup_url(Path(os.environ["XDG_RUNTIME_DIR"]), BROWSER_RUN, os.environ.get("PIPLAYER_BROWSER_URL"))
    crashes = 0
    try:
        while True:
            started = time.monotonic()
            with subprocess.Popen([*chromium, "--", url]) as primary:
                rc = primary.wait()
            print(f"browser-session: chromium exited rc={rc}", flush=True)
            if rc == 0 or (BROWSER_RUN / "stopping").exists():
                return 0
            if time.monotonic() - started > 120:
                crashes = 0
            crashes += 1
            if crashes >= 3:
                print("browser-session: chromium keeps crashing; giving up", file=sys.stderr)
                return 1
            time.sleep(2)
    finally:
        (BROWSER_RUN / "accepting-urls").unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        if sys.argv[1] == "launch":
            sys.exit(launch(sys.argv[2]))
        if sys.argv[1] == "session":
            sys.exit(supervise(sys.argv[2:]))
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"piplayer-browser: {error}", file=sys.stderr)
        sys.exit(1)
