"""Build Atlas reference data from cached public bulk files. No deal input."""
import argparse
import calendar
import gzip
import hashlib
import json
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile

from form_d import iso, rows


def digest(data):
    return hashlib.sha256(data).hexdigest()


def compact(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--through", required=True, help="Last complete month, YYYY-MM")
    parser.add_argument("--check", action="store_true", help="Offline byte verification")
    parser.add_argument("--fetch", metavar="USER_AGENT", help="Contact name + email for public SEC and Treasury downloads")
    args = parser.parse_args()
    end = date.fromisoformat(args.through + "-01")
    root = Path("research")
    receipt = json.loads((root / "form-d-manifest.json").read_text())
    archives = {}
    if args.fetch and (args.check or "@" not in args.fetch):
        parser.error("Use --fetch with contact information, separately from --check")

    def read(key, url, refresh=False):
        path = args.cache / key
        if args.fetch and (not path.exists() or refresh):
            path.parent.mkdir(parents=True, exist_ok=True)
            request = urllib.request.Request(url, headers={"User-Agent": args.fetch})
            with urllib.request.urlopen(request, timeout=90) as response:
                data = response.read()
            tmp = path.with_suffix(".part")
            tmp.write_bytes(data)
            if path.suffix == ".zip":
                with ZipFile(tmp) as z:
                    if z.testzip():
                        raise ValueError(key)
            else:
                ET.parse(tmp)
            tmp.replace(path)
            time.sleep(0.5)
        archives[key] = dict(url=url, sha256=digest(path.read_bytes()))
        return path

    rates, series, entities, registrations = {}, {}, {}, {}
    for year in range(2018, end.year + 1):
        path = read(f"treasury/{year}.xml",
                    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"
                    f"?data=daily_treasury_yield_curve&field_tdr_date_value={year}", year == end.year)
        for row in ET.parse(path).findall(".//{*}properties"):
            day = row.findtext("{*}NEW_DATE")[:10]
            month = day[:7]
            if not ("2018-12" <= month <= args.through):
                continue
            pair = [int(Decimal(row.findtext("{*}BC_" + term + "YEAR")) * 100) for term in ("2", "10")]
            if month not in rates or day > rates[month][0]:
                rates[month] = [day, *pair]
    for month, (day, two, ten) in sorted(rates.items()):
        dt = date.fromisoformat(day)
        if calendar.monthrange(dt.year, dt.month)[1] - dt.day > 4:
            raise ValueError("Incomplete Treasury month " + month)
        series[month] = dict(day=day, two=two, ten=ten)
    expected = (end.year - 2019) * 12 + end.month + 1
    if len(series) != expected:
        raise ValueError("Missing Treasury months")

    notices, forms = Counter(), Counter()
    seen, primary = set(), set()
    for year in range(2019, end.year + 1):
        for q in range(1, 5):
            key = f"{year}q{q}"
            if key > receipt["through"]:
                break
            months = [f"{year}-{m:02}" for m in range(3*q-2, 3*q+1)]
            source = args.cache / "sec" / (key + "_d.zip")
            if digest(source.read_bytes()) != receipt["archives"][key]:
                raise ValueError("Form D archive changed " + key)
            with ZipFile(source) as z:
                subs = {k: iso(v["FILING_DATE"]) for k, v in rows(z, "FORMDSUBMISSION")
                        if v["TESTORLIVE"] == "LIVE" and v["SUBMISSIONTYPE"] == "D"}
                issuers = {k: v for k, v in rows(z, "ISSUERS") if v["IS_PRIMARYISSUER_FLAG"] == "YES"}
                for acc, row in rows(z, "OFFERING"):
                    if acc not in subs:
                        continue
                    day = subs[acc]
                    if acc in seen or day[:7] not in months:
                        raise ValueError("Duplicate or out-of-quarter D " + acc)
                    seen.add(acc)
                    if row["INDUSTRYGROUPTYPE"] == "Pooled Investment Fund" or row["ISPOOLEDINVESTMENTFUNDTYPE"] == "true":
                        if row["INVESTMENTFUNDTYPE"] == "Venture Capital Fund":
                            notices[day[:7]] += 1
                        continue
                    issuer = issuers[acc]
                    identity = (str(int(issuer["CIK"])), issuer["ENTITYNAME"].strip(), issuer["CITY"].strip())
                    if all(identity) and "\ufffd" not in "".join(identity):
                        entities[identity] = min(entities.get(identity, (day, acc)), (day, acc))

            path = read(f"edgar/{key}.zip", f"https://www.sec.gov/Archives/edgar/full-index/{year}/QTR{q}/master.zip")
            with ZipFile(path) as z:
                for line in z.read("master.idx").splitlines():
                    if b"|S-1|" not in line and b"|F-1|" not in line:
                        continue
                    cik, _, form, day, file = line.decode("latin1").split("|")
                    acc = file.split("/")[-1].removesuffix(".txt")
                    if day[:7] not in months or not re.fullmatch(r"\d{10}-\d{2}-\d{6}", acc):
                        raise ValueError("Invalid registration " + acc)
                    if acc in primary:
                        continue
                    primary.add(acc)
                    forms[day[:7]] += 1
                    cik = str(int(cik))
                    registrations[cik] = min(registrations.get(cik, (day, form, acc)), (day, form, acc))
            for m in months:
                if not notices[m] or not forms[m]:
                    raise ValueError("Check SEC source coverage " + m)
                series[m].update(funds=notices[m], registrations=forms[m])

    through = receipt["through"]
    records = [[*k, *v] for k, v in sorted(entities.items())]
    ids = {r[0] for r in records}
    registry = dict(version=1, through=through, records=records,
                    registrations={k: registrations[k] for k in sorted(ids.intersection(registrations))})
    packed = gzip.compress(compact(registry), compresslevel=9, mtime=0)
    if len(packed) > 4_300_000:
        raise ValueError("Split the issuer reference file before publishing")
    monthly = dict(version=1, through=through, ratesThrough=args.through, issuers=len(ids),
                   keys=len(records), series=series)
    output = {root / "issuers.json.gz": packed, Path("src/lib/contextData.json"): json.dumps(monthly, indent=2).encode()+b"\n"}
    manifest = dict(version=1, through=through, ratesThrough=args.through,
                    formD=digest((root/"form-d-manifest.json").read_bytes()), inputs=archives,
                    outputs={str(p): digest(b) for p, b in output.items()})
    output[root / "context-manifest.json"] = json.dumps(manifest, indent=2).encode()+b"\n"
    for path, data in output.items():
        if args.check:
            if path.read_bytes() != data:
                raise ValueError(f"Stale output {path}")
        else:
            path.write_bytes(data)
    print(len(ids), "issuers", len(records), "aliases", len(packed), "bytes", sum(notices.values()),
          "VC fund notices", sum(forms.values()), "registrations", len(series), "rate months")


if __name__ == "__main__":
    main()
