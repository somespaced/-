#!/usr/bin/env python3
"""Single source of truth for the site cache-busting version.

The version lives in one place: CACHE = 'somespace-vN' in sw.js. Every `?v=N`
query string in the HTML, service worker asset list and README is kept in sync
with it.

Run from the site root:

    python tools/site_version.py            # print the current version
    python tools/site_version.py --check    # fail if anything drifted
    python tools/site_version.py --bump     # increment everywhere
    python tools/site_version.py --set 12   # pin everywhere
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
SW = SITE / "sw.js"
CACHE_RE = re.compile(r"somespace-v(\d+)")
QUERY_RE = re.compile(r"\?v=(\d+)")

TEXT_SUFFIXES = {".html", ".js", ".md"}


def versioned_files() -> list[Path]:
    files = [SW, SITE / "README.md"]
    files.extend(p for p in SITE.rglob("*") if p.is_file() and p.suffix in TEXT_SUFFIXES)
    return sorted(set(files))


def read() -> int:
    match = CACHE_RE.search(SW.read_text(encoding="utf-8"))
    if not match:
        raise SystemExit(f"Could not find CACHE version in {SW}")
    return int(match.group(1))


def found_versions() -> dict[Path, set[int]]:
    out: dict[Path, set[int]] = {}
    for path in versioned_files():
        text = path.read_text(encoding="utf-8")
        versions = {int(n) for n in QUERY_RE.findall(text)}
        versions |= {int(n) for n in CACHE_RE.findall(text)}
        if versions:
            out[path] = versions
    return out


def write_version(version: int) -> None:
    for path in versioned_files():
        text = path.read_text(encoding="utf-8")
        updated = QUERY_RE.sub(f"?v={version}", text)
        updated = CACHE_RE.sub(f"somespace-v{version}", updated)
        if updated != text:
            path.write_text(updated, encoding="utf-8")
            print(f"updated {path.relative_to(SITE)}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true", help="fail if versions drift")
    group.add_argument("--bump", action="store_true", help="increment the version")
    group.add_argument("--set", type=int, metavar="N", help="set an explicit version")
    args = parser.parse_args()

    current = read()

    if args.set is not None:
        write_version(args.set)
        print(f"version set to {args.set}")
        return 0

    if args.bump:
        write_version(current + 1)
        print(f"version bumped {current} -> {current + 1}")
        return 0

    stale = {
        path: sorted(versions)
        for path, versions in found_versions().items()
        if versions != {current}
    }

    if args.check:
        if stale:
            print(f"cache-busting version drift (sw.js says {current}):")
            for path, versions in stale.items():
                print(f"  {path.relative_to(SITE)}: {versions}")
            print("Run: python tools/site_version.py --bump")
            return 1
        print(f"cache-busting version {current} is consistent")
        return 0

    print(f"cache-busting version: {current}")
    if stale:
        print("drift:")
        for path, versions in stale.items():
            print(f"  {path.relative_to(SITE)}: {versions}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
