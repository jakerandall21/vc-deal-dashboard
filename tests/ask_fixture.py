from atlas_browser import fixture


def research_fixture():
    src=fixture()
    src["meta.json"]["stages"]=[dict(id="angel", name="Pre-Seed & Angel"),dict(id="seed",name="Seed")]
    for deal in src["deals.json"]:
        deal["series"]=["Series A1","Series A",None][int(deal["companyId"][1:])]
        deal["type"]="Seed Round" if deal["stage"]==1 else "Angel (individual)"
        if deal["companyId"]=="c0":
            deal["desc"]="Vertical software for insurance companies automating risk assessment."
        if deal["id"]=="d82-0":
            deal["size"]+=1250
            for cube in src["cubes.json"].values():
                cube["cap"][82*4]+=1250
    return src
