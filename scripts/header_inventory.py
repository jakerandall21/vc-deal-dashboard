"""Offline audit of the Atlas Data!8 export layout. Never evaluate formulas or read deal rows."""
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

# Source meaning is inferred from the column label only. No mapping is proof of populated data.
FIELDS = {
    "Deal ID": ("id", "ID", "Key", "Keep text unchanged. Reject duplicates before reconciliation."),
    "Companies": ("company", "Text", "Keep", "Display name only. Join on Company ID."),
    "Lead/Sole Investors": ("leads", "Name list", "Review", "Separate reported leads from participants. Check list caps before ranking."),
    "Deal Synopsis": ("synopsis", "Text", "Review", "Financing clues only. A mention cannot establish a split."),
    "Deal Type 2": ("", "Category", "First", "Preserve alongside primary type. Inspect stage exceptions without automatically remapping."),
    "Raised to Date": ("raisedToDate", "Amount", "Keep", "Cumulative capital. Exclude from round totals."),
    "Pre-money Valuation": ("pre", "Amount", "Key", "Use positive pairs only and confirm units and basis."),
    "Deal Size Status": ("est", "Category", "First", "Boolean loses source categories. Retain raw status alongside the estimate flag."),
    "Year Founded": ("founded", "Year", "Keep", "Company vintage, distinct from the first financing."),
    "Company Website": ("website", "URL", "Keep", "Domain corroboration only. Never open automatically."),
    "Company Country/Territory/Region": ("country", "Category", "Key", "Check HQ geography mapping at refresh."),
    "Company City": ("city", "Text", "Keep", "Secondary public entity matching signal."),
    "HQ Global Region": ("", "Category", "Second", "Compare with the derived geography index. Mapping input is unverified."),
    "Emerging Spaces": ("spaces", "Tag list", "Keep", "Theme evidence for recorded deals only."),
    "Keywords": ("keywords", "Tag list", "Keep", "Product classification signal, subject to profile changes."),
    "Verticals": ("verticals", "Tag list", "Keep", "Allow overlap. Never add across verticals."),
    "Primary PitchBook Industry Group": ("", "Category", "Second", "Cross-check industry code changes. Keep Atlas leaf mapping independent."),
    "Description": ("desc", "Text", "Keep", "Company context may reflect current activity."),
    "Company ID": ("companyId", "ID", "Key", "Link repeated financings independently of the company name."),
    "Series": ("series", "Category", "Keep", "Round label. Do not infer institutional status."),
    "Deal Status": ("", "Category", "First", "Check the completed-only universe. Quarantine unexpected states."),
    "Deal Size": ("size", "Amount", "Key", "Confirm currency and scale before testing the $100M threshold."),
    "Post Valuation": ("post", "Amount", "Key", "Compare against pre-money only after confirming common basis."),
    "Deal Date": ("date", "Date", "Key", "Month assignment. No separate announcement and closing dates."),
    "Deal Type": ("type", "Category", "Key", "Primary type for stage mapping. Keep original and derived values separate."),
    "Investors": ("investors", "Name list", "Review", "Test list truncation. No investor IDs in this layout."),
    "Primary PitchBook Industry Code": ("code", "Category", "Key", "Reconcile the code-to-leaf crosswalk for each release."),
    "HQ Location": ("", "Text", "Second", "Use only to cross-check structured city and country."),
    "View Company Online": ("", "Link", "Skip", "Provider navigation. Leave inactive during the hold."),
}


def headers(archive):
    sheets = ET.fromstring(archive.read("xl/workbook.xml")).findall(".//{*}sheet")
    sheet, = [s for s in sheets if s.get("name") == "Data"]
    rid, = [v for k, v in sheet.attrib.items() if k.endswith("}id")]
    rels = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    rel, = [r for r in rels if r.get("Id") == rid and not r.get("TargetMode")]
    target = rel.get("Target", "").removeprefix("/xl/")
    if not re.fullmatch(r"worksheets/sheet\d+\.xml", target):
        raise ValueError("Unexpected worksheet reference")
    with archive.open("xl/" + target) as stream:
        for _, row in ET.iterparse(stream):
            if not row.tag.endswith("}row"):
                continue
            if row.get("r") == "8":
                break
            if int(row.get("r")) > 8:
                raise ValueError("Header absent")
        else:
            raise ValueError("Header absent")
    if any(c.get("t") != "s" or c.find("{*}f") is not None for c in row):
        raise ValueError("Unexpected header layout")
    cells = [(c.get("r"), int(c.findtext("{*}v"))) for c in row]
    if not cells or any(not re.fullmatch("[A-Z]{1,3}8", cell) for cell, _ in cells):
        raise ValueError("Invalid header references")
    # Resolve only header indexes. Stop before traversing a changed template's string table.
    wanted = {i for _, i in cells}
    if min(wanted) < 0 or max(wanted) > 256:
        raise ValueError("Unrecognized header convention")
    names = {}
    i = 0
    with archive.open("xl/sharedStrings.xml") as strings:
        for _, entry in ET.iterparse(strings):
            if not entry.tag.endswith("}si"):
                continue
            if i in wanted:
                names[i] = "".join(entry.itertext())
            if len(names) == len(wanted):
                break
            i += 1
    if len(wanted) != len(cells) or len(names) != len(wanted) or len(set(names.values())) != len(cells):
        raise ValueError("Duplicate or missing labels")
    if not {"Deal ID", "Companies", "Deal Size", "Deal Date", "Company ID"}.issubset(names.values()):
        raise ValueError("Unexpected export. No headers released.")
    return [(cell, names[i]) for cell, i in cells]


def inventory(path):
    with ZipFile(path) as z:
        columns = headers(z)
        pivots = sum(bool(re.fullmatch(r"xl/pivotTables/pivotTable\d+\.xml", n)) for n in z.namelist())
    contract = (Path(__file__).resolve().parents[1] / "src/lib/types.ts").read_text()
    props = set(re.findall(r"^  (\w+)\??:", contract.split("export interface Deal {")[1].split("}")[0], re.M))
    result = []
    for cell, name in columns:
        field, kind, priority, note = FIELDS.get(name, ("", "Unknown", "Review", "Check template change locally."))
        if field and field not in props:
            raise ValueError("Atlas field contract changed")
        status = "Reduced" if field == "est" else "Mapped" if field else "No Raw Field"
        result.append(dict(cell=cell, name=name if name in FIELDS else "Unrecognized header",
                           field=field, kind=kind, priority=priority, status=status, note=note))
    return dict(file=path.name, sheet="Data", headerRow=8, pivotTables=pivots, fields=result,
                missing=sorted(FIELDS.keys() - {name for _, name in columns}))


if __name__ == "__main__":
    print(json.dumps(inventory(Path(sys.argv[1])), indent=2))
