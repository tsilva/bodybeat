#!/usr/bin/env python3
"""Read-only Git/privacy preflight; never reads or uploads capture contents."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys


def git(repo: Path, *args: str, input_data: bytes | None = None) -> bytes:
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        input=input_data,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if result.returncode not in (0, 1) or (
        result.returncode and args[0] != "check-ignore"
    ):
        raise ValueError("Git preflight failed; run from a usable repository checkout.")
    return result.stdout


def reject_symlinks(repo: Path, path: Path) -> None:
    for part in (path, *path.parents):
        if part == repo:
            break
        if part.is_symlink():
            raise ValueError("Capture storage must not contain or traverse symlinks.")


def audit(repo: Path, capture: str | None = None) -> dict:
    repo = repo.resolve()
    storage = repo / "work" / "tracking"
    reject_symlinks(repo, storage)
    if git(repo, "ls-files", "-z", "--", "work/tracking"):
        raise ValueError("Capture artifacts are tracked or staged. Keep them local and untracked.")

    paths = [storage / ".tracking-qa-ignore-probe.webm"]
    files: list[Path] = []
    if capture is not None:
        target = Path(os.path.abspath(repo / capture))
        if target == storage or not target.is_relative_to(storage):
            raise ValueError("Choose a capture directory beneath work/tracking/.")
        reject_symlinks(repo, target)
        if not target.is_dir():
            raise ValueError("The local capture directory does not exist.")
        for path in target.rglob("*"):
            reject_symlinks(repo, path)
            if path.is_file():
                files.append(path)
            elif not path.is_dir():
                raise ValueError("Capture storage may contain only regular files and directories.")
        for name in ("recording.webm", "baseline.json"):
            required = target / name
            if not required.is_file() or required.stat().st_size == 0:
                raise ValueError("Replay requires nonempty recording.webm and baseline.json.")
        paths.extend(files)

    relative = [os.fsencode(path.relative_to(repo)) for path in paths]
    ignored = git(
        repo, "check-ignore", "--no-index", "-z", "--stdin",
        input_data=b"\0".join(relative) + b"\0",
    ).split(b"\0")
    if not set(relative).issubset(ignored):
        raise ValueError("Capture storage includes an unignored path; fix ignore rules first.")
    return {
        "privacy_check": "passed",
        "tracked_capture_files": 0,
        "checked_capture_files": len(files),
        "capture_bytes": sum(path.stat().st_size for path in files),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", nargs="?", help="Local directory under work/tracking/")
    args = parser.parse_args()
    try:
        root = Path(__file__).resolve().parents[4]
        repo = Path(os.fsdecode(git(root, "rev-parse", "--show-toplevel")).strip())
        print(json.dumps(audit(repo, args.capture)))
        return 0
    except (ValueError, OSError) as error:
        # Do not print provider errors, private filenames, or capture contents.
        print("Privacy check failed.", file=sys.stderr)
        # Validation errors above contain only fixed, non-personal instructions.
        if isinstance(error, ValueError):
            print(str(error), file=sys.stderr)
        else:
            print("Cannot inspect local capture storage; check permissions.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
