import math

from app.constants import RIDER_SPEED_KMPH

EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def travel_minutes(distance_km: float) -> float:
    return distance_km / RIDER_SPEED_KMPH * 60


def delivery_eta_minutes(prep_minutes: int, distance_km: float) -> int:
    return math.ceil(prep_minutes + travel_minutes(distance_km))
