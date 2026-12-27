#!/usr/bin/env python3
"""Save a list of article URLs to Wallabag. Standard library only.

Usage: wallabag-save.py LIST_FILE [--dry-run]

LIST_FILE: one article per line, "URL tag1,tag2". Blank lines and # comments are ignored.
Credentials: ~/.config/kubeforge/wallabag.env (see docs/runbooks/wallabag.md).
Articles that are already saved are skipped, so it is safe to run again.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ENV_FILE = os.path.expanduser(
    os.environ.get("WALLABAG_ENV", "~/.config/kubeforge/wallabag.env"))
KEYS = ("WALLABAG_URL", "WALLABAG_CLIENT_ID", "WALLABAG_CLIENT_SECRET",
        "WALLABAG_USERNAME", "WALLABAG_PASSWORD")


def load_env(path):
    values = {}
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip("'\"")
    missing = [key for key in KEYS if not values.get(key)]
    if missing:
        sys.exit(f"Missing in {path}: {', '.join(missing)}")
    return values


def load_list(path):
    articles = []
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line and not line.startswith("#"):
                url, _, tags = line.partition(" ")
                articles.append((url, tags.strip()))
    return articles


def call(url, form=None, token=None):
    data = urllib.parse.urlencode(form).encode() if form else None
    request = urllib.request.Request(url, data=data)
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.load(response)


def main():
    args = [arg for arg in sys.argv[1:] if arg != "--dry-run"]
    if len(args) != 1:
        sys.exit(__doc__)
    articles = load_list(args[0])
    if "--dry-run" in sys.argv:
        for url, tags in articles:
            print(f"would save  {url}  [{tags}]")
        return 0

    env = load_env(ENV_FILE)
    base = env["WALLABAG_URL"].rstrip("/")
    try:
        token = call(f"{base}/oauth/v2/token", form={
            "grant_type": "password",
            "client_id": env["WALLABAG_CLIENT_ID"],
            "client_secret": env["WALLABAG_CLIENT_SECRET"],
            "username": env["WALLABAG_USERNAME"],
            "password": env["WALLABAG_PASSWORD"],
        })["access_token"]
    except (urllib.error.URLError, OSError, KeyError, ValueError) as error:
        sys.exit(f"Could not log in to {base}: {error}")

    failed = 0
    for url, tags in articles:
        try:
            query = urllib.parse.urlencode({"url": url})
            if call(f"{base}/api/entries/exists.json?{query}", token=token).get("exists"):
                print(f"skip  {url}")
                continue
            entry = call(f"{base}/api/entries.json", form={"url": url, "tags": tags}, token=token)
            # Wallabag still creates an entry when it cannot fetch the page, so check the text.
            text = entry.get("content") or ""
            if len(text) < 500:
                failed += 1
                print(f"THIN  {url}  ({len(text)} characters: open it and check)")
            else:
                print(f"ok    {url}  {entry.get('title')}")
        except (urllib.error.URLError, OSError, ValueError) as error:
            failed += 1
            print(f"FAIL  {url}  {error}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
