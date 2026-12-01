"""Refresh the same-version Japanese Riot Data Dragon documents."""
import concurrent.futures
import datetime
import json
import pathlib
import urllib.request

base = "https://ddragon.leagueoflegends.com"
def get(path):
    with urllib.request.urlopen(f"{base}/{path}", timeout=30) as response:
        return json.load(response)

version = get("api/versions.json")[0]
def fetch(name):
    return get(f"cdn/{version}/data/ja_JP/{name}.json")

with concurrent.futures.ThreadPoolExecutor() as executor:
    champions, items, runes, spells = executor.map(fetch, [
        "champion", "item", "runesReforged", "summoner"
    ])
english = get(f"cdn/{version}/data/en_US/champion.json")["data"]
for champ_id, champion in champions["data"].items():
    champion["englishName"] = english[champ_id]["name"]
result = dict(version=version, fetchedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),
              champions=champions["data"], items=items["data"], runes=runes, spells=spells["data"])
target = pathlib.Path(__file__).resolve().parents[1] / "data" / "riot.json"
temporary = target.with_suffix(".tmp")
temporary.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
temporary.replace(target)
print(version)
