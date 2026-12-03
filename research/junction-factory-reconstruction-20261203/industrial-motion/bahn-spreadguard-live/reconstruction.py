"""Independent, offline reconstruction of SpreadGuard's pure planning rules."""
DAY = 1440
UNKNOWN_ROAD_MINUTES = 420

def road_index(map_data):
    return {(e["from"], e["to"]): e["minutes"] for e in map_data.get("roads", [])
            if isinstance(e.get("minutes"), int) and not isinstance(e.get("minutes"), bool)
            and e["minutes"] >= 0}

def round_up_div(a, b):
    return (a + b - 1) // b

def open_at(place, earliest, latest, window, trade_in_customer_pickup=False):
    start = max(earliest, window["from"])
    end = latest if trade_in_customer_pickup else min(latest, window["to"])
    if start > end: return None
    hours = place.get("hours")
    if place.get("privateAddress") or hours is None: return start
    for day in range(start // DAY, end // DAY + 1):
        weekday = day % 7
        if weekday <= 4 and weekday in hours.get("weekdays", []):
            opens, closes = hours["opens"], hours["closes"]
        elif weekday == 5 and hours.get("saturday") is not None:
            opens, closes = hours["saturday"]["opens"], hours["saturday"]["closes"]
        else: continue
        candidate = max(start, day * DAY + opens)
        if candidate <= min(end, day * DAY + closes): return candidate
    return None

def remaining_fee_budget(price_cents, urgent, expenses, committed, cars, open_legs):
    if not isinstance(price_cents, int) or isinstance(price_cents, bool) or price_cents <= 0: return 1
    allowed = price_cents * (102 if urgent else 85) // 100
    available = max(0, allowed - expenses - committed)
    return max(1, available * cars // max(cars, open_legs))
