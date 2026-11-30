# Builds public/us-cities.json. Run in a folder holding 2023_Gaz_place_national.txt (unzipped from
# https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_place_national.zip) and pop.csv
# (https://www2.census.gov/programs-surveys/popest/datasets/2020-2023/cities/totals/sub-est2023.csv), then copy us-cities.json to public/.
# Keeps every Utah place, US incorporated places with 2,500+ people, and a hand-picked set of large CDPs.
import csv, json, re
SPECIAL = {"Athens-Clarke County unified government (balance)":"Athens","Augusta-Richmond County consolidated government (balance)":"Augusta","Macon-Bibb County":"Macon","Indianapolis city (balance)":"Indianapolis","Lexington-Fayette urban county":"Lexington","Louisville/Jefferson County metro government (balance)":"Louisville","Butte-Silver Bow (balance)":"Butte","Lynchburg, Moore County metropolitan government":"Lynchburg","Nashville-Davidson metropolitan government (balance)":"Nashville","Milford city (balance)":"Milford","Carson City":"Carson City","Urban Honolulu CDP":"Honolulu","Greeley County unified government (balance)":"Tribune","Boise City city":"Boise","San Buenaventura (Ventura) city":"Ventura","El Paso de Robles (Paso Robles) city":"Paso Robles","Hartsville/Trousdale County":"Hartsville"}
SUFFIX = re.compile(r"\s+(city and borough|metro township|city|town|village|borough|CDP|municipality|plantation|township|corporation)$")
def clean(n):
    n = n.strip()
    if n in SPECIAL: return SPECIAL[n]
    return SUFFIX.sub("", n, count=1).strip()
gaz = {}
with open("2023_Gaz_place_national.txt", encoding="latin-1") as f:
    r = csv.reader(f, delimiter="\t"); next(r)
    for row in r:
        row = [c.strip() for c in row]
        gaz[row[1]] = dict(st=row[0], name=row[3], lat=float(row[10]), lng=float(row[11]), funcstat=row[5])
FIPS2ST = {}
for g, v in gaz.items(): FIPS2ST[g[:2]] = v["st"]
pop = {}
with open("pop.csv", encoding="latin-1") as f:
    for row in csv.DictReader(f):
        if row["SUMLEV"] != "162": continue
        pop[row["STATE"] + row["PLACE"]] = int(row["POPESTIMATE2023"] or 0)
BIG_CDP = {("Honolulu","HI"):350000,("Arlington","VA"):235000,("Paradise","NV"):190000,("Spring Valley","NV"):215000,("Enterprise","NV"):220000,("Sunrise Manor","NV"):205000,("Whitney","NV"):45000,("Winchester","NV"):36000,("Metairie","LA"):140000,("The Woodlands","TX"):115000,("Spring","TX"):60000,("Atascocita","TX"):88000,("Mission Bend","TX"):37000,("Columbia","MD"):105000,("Ellicott City","MD"):75000,("Germantown","MD"):90000,("Silver Spring","MD"):81000,("Bethesda","MD"):68000,("Waldorf","MD"):81000,("Glen Burnie","MD"):72000,("Dundalk","MD"):67000,("Towson","MD"):59000,("Odenton","MD"):44000,("East Los Angeles","CA"):118000,("Highlands Ranch","CO"):103000,("Ken Caryl","CO"):33000,("Security-Widefield","CO"):39000,("Brandon","FL"):115000,("Riverview","FL"):107000,("Kendall","FL"):80000,("Lehigh Acres","FL"):130000,("Spring Hill","FL"):113000,("The Villages","FL"):80000,("Poinciana","FL"):70000,("Wesley Chapel","FL"):65000,("Town 'n' Country","FL"):90000,("Fountainebleau","FL"):59000,("Lakewood Ranch","FL"):35000,("Ashburn","VA"):46000,("Reston","VA"):63000,("Centreville","VA"):74000,("Dale City","VA"):75000,("Annandale","VA"):43000,("Tysons","VA"):26000,("McLean","VA"):50000,("Burke","VA"):42000,("Levittown","NY"):52000,("Brentwood","NY"):62000,("Hicksville","NY"):43000,("Kailua","HI"):40000,("Hilo","HI"):46000,("Kahului","HI"):28000,("Pearl City","HI"):45000,("Waipahu","HI"):43000,("Kaneohe","HI"):37000,("East Honolulu","HI"):50000,("San Tan Valley","AZ"):100000,("Casas Adobes","AZ"):70000,("Catalina Foothills","AZ"):50000,("Sun City","AZ"):39000,("Anthem","AZ"):23000,("Pahrump","NV"):44000,("Spanish Springs","NV"):17000,("Severn","MD"):57000,("Owings Mills","MD"):35000,("Catonsville","MD"):44000,("Mechanicsville","VA"):39000,("Cypress","TX"):30000}
out = {}
for g, v in gaz.items():
    name = clean(v["name"]); st = v["st"]
    if st == "PR": continue
    p = pop.get(g)
    keep = False
    if st == "UT": keep = True
    elif p is not None and p >= 2500: keep = True
    elif (name, st) in BIG_CDP: keep = True
    if not keep: continue
    key = (name.lower(), st)
    rank = p if p is not None else BIG_CDP.get((name, st), 300)
    if key in out and out[key][4] >= rank: continue
    out[key] = [name, st, round(v["lat"], 3), round(v["lng"], 3), rank]
rows = sorted(out.values(), key=lambda r: -r[4])
# Compact: [name, st, lat, lng, popRank]
print(len(rows), sum(1 for r in rows if r[1]=="UT"))
json.dump({"source": "US Census Bureau 2023 Gazetteer + Vintage 2023 population estimates", "cities": [[r[0], r[1], r[2], r[3], r[4]] for r in rows]}, open("us-cities.json","w"), separators=(",",":"))
