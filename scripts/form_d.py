"""Build a reproducible public Form D index from the SEC's quarterly bulk files.
Run from repo root with python3 scripts/form_d.py /path/to/quarterly-zips.
No private data, network access or third-party packages needed.
"""
import csv
import gzip
import hashlib
import io
import json
import re
import sys
import zipfile
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path


def iso(value):
    value = value.strip()
    if re.match(r"^\d{4}-", value):
        return date.fromisoformat(value[:10]).isoformat()
    return datetime.strptime(value, "%d-%b-%Y").date().isoformat()


def rows(z, name):
    file, = [s for s in z.namelist() if s.upper().split("/")[-1] == name + ".TSV"]
    with z.open(file) as raw:
        # EDGAR files contain literal embedded quotes.
        table = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", errors="replace"),
                               delimiter="\t", quoting=csv.QUOTE_NONE)
        for row in table:
            yield row["ACCESSIONNUMBER"], row


def amount(value):
    if value and re.fullmatch(r"\d+(\.\d+)?", value.strip()):
        return float(Decimal(value.strip()) / 1_000_000)
    return None


def collect(z):
    issuers = {k: v for k, v in rows(z, "ISSUERS") if v["IS_PRIMARYISSUER_FLAG"] == "YES"}
    filings = {k: v for k, v in rows(z, "FORMDSUBMISSION") if v["TESTORLIVE"] == "LIVE"}
    for accession, row in rows(z, "OFFERING"):
        if accession not in issuers or accession not in filings:
            continue
        sub = filings[accession]
        issuer = issuers[accession]
        if (row["ISPOOLEDINVESTMENTFUNDTYPE"] == "true" or row["INDUSTRYGROUPTYPE"] == "Pooled Investment Fund"
                or sub["SUBMISSIONTYPE"] not in ("D", "D/A")):
            continue
        cik = str(int(issuer["CIK"]))
        number = sub["FILE_NUM"].strip()
        if not re.fullmatch(r"\d{10}-\d\d-\d{6}", accession) or not number:
            raise ValueError("Missing identifier")
        name = issuer["ENTITYNAME"].strip()
        sale = row["SALE_DATE"].strip()
        kind = [key.title() for key in ("EQUITY", "DEBT", "OPTIONTOACQUIRE", "OTHER")
                if row["IS" + key + "TYPE"] == "true"]
        yield dict(cik=cik, number=number, accession=accession, name=name,
                   city=issuer["CITY"].strip(), filed=iso(sub["FILING_DATE"]),
                   sale=iso(sale) if sale else None, amendment=sub["SUBMISSIONTYPE"] == "D/A",
                   kind=[x.replace("Optiontoacquire", "Option") for x in kind],
                   sold=amount(row["TOTALAMOUNTSOLD"]), offered=amount(row["TOTALOFFERINGAMOUNT"]))


def build(folder, end="2026q3"):
    sources, families = {}, {}
    for year in range(2019, int(end[:4])+1):
        for q in range(1, 5):
            quarter = f"{year}q{q}"
            if quarter > end:
                break
            path = folder / (quarter + "_d.zip")
            sources[quarter] = hashlib.sha256(path.read_bytes()).hexdigest()
            with zipfile.ZipFile(path) as z:
                for row in collect(z):
                    key = (row["cik"], row["number"])
                    families.setdefault(key, []).append(row)
    records = []
    for versions in families.values():
        versions.sort(key=lambda v: (v["filed"], v["accession"]))
        entry = versions[-1]
        # Use only the last observation per SEC file, never sum amendments.
        if (not entry["sale"] or entry["sale"] < "2018-10-01" or
                max(entry["sold"] or 0, entry["offered"] or 0) < 25):
            continue
        entry["first"] = versions[0]["accession"]
        entry["versions"] = len(versions)
        records.append(entry)
    records.sort(key=lambda x: x["accession"])
    payload = dict(through=end, filings=records)
    root=Path("research")
    root.mkdir(exist_ok=True)
    data=gzip.compress(json.dumps(payload,separators=(",",":")).encode(), compresslevel=9, mtime=0)
    (root/"form-d.json.gz").write_bytes(data)
    receipt = dict(source="https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets",
                   through=end, archives=sources, offerings=len(records),
                   sha256=hashlib.sha256(data).hexdigest())
    (root/"form-d-manifest.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(len(sources), "quarters,", len(records), "offerings,", len(data), "compressed bytes")


if __name__ == "__main__":
    build(Path(sys.argv[1]), *sys.argv[2:])
