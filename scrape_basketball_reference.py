#!/usr/bin/env python3
"""Conservative Basketball-Reference position enrichment for NBA Prediction App.

Reads data/players.csv.gz, matches names to Basketball-Reference season tables,
writes an audit CSV. By default does NOT modify the application data.
Respect robots.txt and site access restrictions. Do not bypass 403/429 responses.
"""
import argparse
import csv
import gzip
import io
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from collections import defaultdict
from pathlib import Path

BASE = "https://www.basketball-reference.com"
UA = "NBA-Prediction-App-Research/1.0 (respectful data verification)"
FIELDS = ["nba_id", "player_name", "position", "bref_id", "source_url", "match_status"]


def normalize(value):
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", value.casefold())


def fetch(url, robots):
    if not robots.can_fetch(UA, url):
        raise RuntimeError("Disallowed by robots.txt: " + url)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            return response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 429):
            raise RuntimeError("Access denied/rate limited; stopping without bypass: " + str(exc.code)) from exc
        raise


def load_players(path):
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        players = list(reader)
    if not players:
        raise RuntimeError("No player rows in " + str(path))
    id_col = next((k for k in ("player_id", "person_id", "nba_id") if k in players[0]), None)
    name_col = next((k for k in ("player_name", "name", "full_name", "display_name") if k in players[0]), None)
    if not id_col or not name_col:
        raise RuntimeError("Could not locate player ID and name columns")
    return players, id_col, name_col


def parse_season(html):
    # Standard-library HTML parser avoids brittle pandas table guessing.
    from html.parser import HTMLParser

    class PlayerTable(HTMLParser):
        def __init__(self):
            super().__init__()
            self.rows = []
            self.in_table = False
            self.in_row = False
            self.cell = None
            self.current = {}
            self.text = []
            self.href = None

        def handle_starttag(self, tag, attrs):
            a = dict(attrs)
            if tag == "table" and a.get("id") in ("per_game_stats", "per_game"):
                self.in_table = True
            elif self.in_table and tag == "tr":
                self.in_row = True
                self.current = {}
            elif self.in_row and tag in ("td", "th"):
                self.cell = a.get("data-stat")
                self.text = []
                self.href = None
            elif self.cell and tag == "a" and a.get("href", "").startswith("/players/"):
                self.href = a["href"]

        def handle_data(self, data):
            if self.cell:
                self.text.append(data)

        def handle_endtag(self, tag):
            if tag in ("td", "th") and self.cell:
                self.current[self.cell] = "".join(self.text).strip()
                if self.href:
                    self.current["player_href"] = self.href
                self.cell = None
            elif tag == "tr" and self.in_row:
                if self.current.get("player_href"):
                    self.rows.append(self.current)
                self.in_row = False
            elif tag == "table" and self.in_table:
                self.in_table = False

    parser = PlayerTable()
    parser.feed(html)
    return parser.rows


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--players", default="data/players.csv.gz")
    p.add_argument("--start", type=int, default=2011, help="Ending year (2011 = 2010-11)")
    p.add_argument("--end", type=int, default=2026)
    p.add_argument("--delay", type=float, default=5.0, help="Seconds between requests; min 5")
    p.add_argument("--output", default="output/bref_position_audit.csv")
    args = p.parse_args()
    if args.start > args.end or args.delay < 5:
        p.error("Start must be <= end and delay must be at least 5 seconds")
    players, id_col, name_col = load_players(Path(args.players))
    robots = urllib.robotparser.RobotFileParser()
    robots.set_url(BASE + "/robots.txt")
    try:
        robots.read()
    except Exception as exc:
        raise RuntimeError("Cannot check robots.txt; refusing to scrape") from exc
    found = defaultdict(dict)
    for year in range(args.start, args.end + 1):
        url = f"{BASE}/leagues/NBA_{year}_per_game.html"
        print("Reading", url, flush=True)
        rows = parse_season(fetch(url, robots))
        if not rows:
            print("No recognized table; check page structure. Skipping", year)
        for row in rows:
            name = row.get("name_display") or row.get("player") or ""
            href = row.get("player_href", "")
            pos = row.get("pos") or row.get("position") or ""
            if not (name and href and pos):
                continue
            found[normalize(name)][href] = {"name": name, "pos": pos, "href": href}
        if year != args.end:
            time.sleep(args.delay)
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        for player in players:
            name = player.get(name_col, "")
            matches = list(found.get(normalize(name), {}).values())
            status = "matched_by_name_review_required" if len(matches) == 1 else ("ambiguous" if matches else "not_found")
            item = matches[0] if len(matches) == 1 else {}
            writer.writerow({
                "nba_id": player.get(id_col, ""),
                "player_name": name,
                "position": item.get("pos", ""),
                "bref_id": item.get("href", "").rsplit("/", 1)[-1].removesuffix(".html"),
                "source_url": BASE + item["href"] if item else "",
                "match_status": status,
            })
    print("Wrote", output, "— review matches before importing; NBA IDs are NOT verified by name alone.")


if __name__ == "__main__":
    main()
