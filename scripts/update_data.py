#!/usr/bin/env python3
"""Refresh data/prices.json with real gold & silver prices (no API keys).

Sources
 [1] World Bank Commodity Price Data (Pink Sheet), monthly averages, 1960+  (gold, silver)
 [2] datasets/gold-prices on GitHub, monthly gold, 1833+ (used only before 1960)
 [3] Yahoo Finance chart data, COMEX front-month futures GC=F / SI=F, daily closes, 2000+
 [4] gold-api.com live spot (also fetched live in the browser)
 [5] USD/CAD: FRED DEXCAUS if available, otherwise World Bank PA.NUS.FCRF (annual from 1960)
     plus Bank of Canada FXUSDCAD (daily from 2017). Values are Canadian dollars per 1 USD.
If a source fails, the previous values in prices.json are kept.
"""
import csv, io, json, os, re, sys, time, datetime as dt, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "prices.json")
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) gold-tracker-pwa data refresh"}

def get(url, timeout=60):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def load_old():
    try:
        with open(OUT) as f:
            return json.load(f)
    except Exception:
        return {}

def worldbank_monthly():
    import openpyxl
    page = get("https://www.worldbank.org/en/research/commodity-markets").decode("utf-8", "ignore")
    m = re.search(r'https://thedocs\.worldbank\.org[^"\']*CMO-Historical-Data-Monthly\.xlsx', page)
    if not m:
        raise RuntimeError("World Bank monthly xlsx link not found")
    url = m.group(0)
    wb = openpyxl.load_workbook(io.BytesIO(get(url, 120)), read_only=True, data_only=True)
    rows = list(wb["Monthly Prices"].iter_rows(values_only=True))
    hdr_i = next(i for i, r in enumerate(rows) if r and "Gold" in r and "Silver" in r)
    hdr = rows[hdr_i]
    gi, si = hdr.index("Gold"), hdr.index("Silver")
    gold, silver = [], []
    for r in rows[hdr_i + 1:]:
        if not r or not isinstance(r[0], str) or not re.match(r"^\d{4}M\d{2}$", r[0]):
            continue
        d = r[0][:4] + "-" + r[0][5:7] + "-15"
        for col, arr in ((gi, gold), (si, silver)):
            v = r[col]
            if isinstance(v, (int, float)) and v > 0:
                arr.append([d, round(float(v), 3)])
    return gold, silver, url

def gold_pre1960():
    txt = get("https://raw.githubusercontent.com/datasets/gold-prices/main/data/monthly.csv").decode()
    out = []
    for row in csv.DictReader(io.StringIO(txt)):
        y, m = row["Date"][:4], row["Date"][5:7]
        if int(y) < 1960 and row["Price"]:
            out.append([f"{y}-{m}-15", round(float(row["Price"]), 3)])
    return out

def yahoo_daily(symbol):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1=0&period2={int(time.time())+86400}&interval=1d"
    d = json.loads(get(url))["chart"]["result"][0]
    meta = d["meta"]
    closes = d["indicators"]["quote"][0]["close"]
    series = []
    for ts, c in zip(d["timestamp"], closes):
        if c is None:
            continue
        day = dt.datetime.fromtimestamp(ts + meta.get("gmtoffset", 0), dt.timezone.utc).strftime("%Y-%m-%d")
        if series and series[-1][0] == day:
            series[-1][1] = round(c, 3)
        else:
            series.append([day, round(c, 3)])
    # Is the last bar still an in-progress session?
    # COMEX (CME Globex) session for trade date D runs 18:00 ET on D-1 to 17:00 ET on D.
    from zoneinfo import ZoneInfo
    et = dt.datetime.now(ZoneInfo("America/New_York"))
    wd, h = et.weekday(), et.hour  # Mon=0
    if wd == 5 or (wd == 6 and h < 18) or (wd == 4 and h >= 17) or h == 17:
        session = None
    elif h >= 18:
        nxt = et + dt.timedelta(days=1)
        session = nxt.strftime("%Y-%m-%d")
    else:
        session = et.strftime("%Y-%m-%d")
    in_progress = session is not None and series[-1][0] == session
    return series, meta, in_progress

def spot(symbol):
    j = json.loads(get(f"https://api.gold-api.com/price/{symbol}"))
    return float(j["price"]), j.get("updatedAt")

def fred_cad():
    txt = get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DEXCAUS", timeout=40).decode()
    rows = []
    for row in csv.DictReader(io.StringIO(txt)):
        d, v = row.get("observation_date"), (row.get("DEXCAUS") or "").strip()
        if d and v and v != ".":
            rows.append([d, round(float(v), 6)])
    if len(rows) < 100:
        raise RuntimeError("FRED DEXCAUS too short")
    return rows, "FRED DEXCAUS (CAD per 1 USD)", "https://fred.stlouisfed.org/series/DEXCAUS"

def boc_and_worldbank_cad():
    wb = json.loads(get("https://api.worldbank.org/v2/country/CAN/indicator/PA.NUS.FCRF?format=json&per_page=200&date=1960:2026", timeout=30))
    annual = []
    for row in (wb[1] or []):
        if row.get("value") is None:
            continue
        annual.append([f"{row['date']}-07-01", round(float(row["value"]), 6)])
    annual.sort()
    boc = json.loads(get("https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?start_date=2017-01-01", timeout=30))
    daily = []
    for o in boc.get("observations") or []:
        v = (o.get("FXUSDCAD") or {}).get("v")
        if v:
            daily.append([o["d"], round(float(v), 6)])
    if not daily and not annual:
        raise RuntimeError("no USD/CAD observations")
    cut = daily[0][0] if daily else "9999"
    rows, seen = [], set()
    for d, v in [r for r in annual if r[0] < cut] + daily:
        if d in seen:
            continue
        seen.add(d)
        rows.append([d, v])
    src = "World Bank PA.NUS.FCRF (annual official CAD per USD, 1960–2016) and Bank of Canada FXUSDCAD (daily from 2017)"
    return rows, src, "https://www.bankofcanada.ca/valet/docs"

def fetch_fx(old):
    # FRED first (40s timeout); fall back to World Bank annual + Bank of Canada daily.
    try:
        rows, src, url = fred_cad()
    except Exception as e:
        rows, src, url = boc_and_worldbank_cad()
    return {
        "cadPerUsd": rows,
        "source": src,
        "sourceUrl": url,
        "start": rows[0][0],
        "end": rows[-1][0],
        "updatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def main():
    old = load_old()
    out = {"generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "unit": "USD per troy ounce", "gramsPerTroyOunce": 31.1034768,
           "sources": old.get("sources", {}), "metals": old.get("metals", {})}
    errors = []
    try:
        wb_gold, wb_silver, wb_url = worldbank_monthly()
        out["sources"]["worldbank"] = wb_url
    except Exception as e:
        errors.append(f"worldbank: {e}"); wb_gold = wb_silver = None
    try:
        pre = gold_pre1960()
    except Exception as e:
        errors.append(f"gold-prices dataset: {e}"); pre = None

    for key, ysym, ssym, wb in (("gold", "GC=F", "XAU", wb_gold), ("silver", "SI=F", "XAG", wb_silver)):
        m = out["metals"].setdefault(key, {})
        if wb:
            monthly = (pre if key == "gold" and pre else [p for p in m.get("monthly", []) if p[0] < "1960"]) + wb if key == "gold" else wb
            m["monthly"] = monthly
        try:
            daily, meta, in_progress = yahoo_daily(ysym)
            m["daily"] = daily
            last_done = daily[-2] if in_progress and len(daily) > 1 else daily[-1]
            fut_now = float(meta.get("regularMarketPrice") or daily[-1][1])
            m["futuresNow"] = round(fut_now, 3)
            m["futuresRefClose"] = {"date": last_done[0], "price": last_done[1]}
        except Exception as e:
            errors.append(f"yahoo {ysym}: {e}")
        try:
            sp, upd = spot(ssym)
            m["spot"] = {"price": round(sp, 3), "updatedAt": upd}
            # Prior close expressed in spot terms: futures close x (spot / futures) basis at fetch time.
            if m.get("futuresRefClose") and m.get("futuresNow"):
                basis = sp / m["futuresNow"]
                rc = m["futuresRefClose"]
                m["refClose"] = {"date": rc["date"], "price": round(rc["price"] * basis, 3),
                                 "method": "COMEX settle x spot/futures basis"}
        except Exception as e:
            errors.append(f"gold-api {ssym}: {e}")

    try:
        out["fx"] = fetch_fx(old)
    except Exception as e:
        errors.append(f"usd/cad fx: {e}")
        if old.get("fx"):
            out["fx"] = old["fx"]
    out["errors"] = errors
    for k, m in out["metals"].items():
        if not m.get("monthly") or not m.get("daily"):
            print("missing series for", k, file=sys.stderr)
            if not old:
                sys.exit(1)
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    for k, m in out["metals"].items():
        print(k, "monthly", m["monthly"][0][0], "->", m["monthly"][-1][0], len(m["monthly"]),
              "| daily", m["daily"][0][0], "->", m["daily"][-1][0], len(m["daily"]), "| spot", m.get("spot"), "| refClose", m.get("refClose"))
    if errors:
        print("errors:", errors, file=sys.stderr)

if __name__ == "__main__":
    main()
