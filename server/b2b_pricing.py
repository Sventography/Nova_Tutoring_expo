"""Authoritative Night Studio institutional quote math.

All money is integer cents. Client-sent totals are ignored. Teacher and admin
seats are always free and never added to the student seat count. Print tiers
are chosen from each item's own unit quantity.
"""
from __future__ import annotations

from typing import Any


MIN_STUDENT_SEATS = 10
MAX_STUDENT_SEATS = 100_000
MAX_TEACHER_ADMIN_SEATS = 100_000
MAX_PRINT_UNITS = 100_000

SEAT_RATES = (
    (49, 1800, "10-49", "Baseline"),
    (99, 1500, "50-99", "17% off"),
    (249, 1200, "100-249", "33% off"),
    (MAX_STUDENT_SEATS, 1000, "250+", "44% off"),
)

PRINT_ITEMS = ("softcover", "hardcover", "kits")

# 1-9 units use the 10-49 rate and are flagged confirmedOnQuote.
PRINT_RATES = {
    "softcover": ((49, 1400, "10-49"), (99, 1200, "50-99"), (MAX_PRINT_UNITS, 1000, "100+")),
    "hardcover": ((49, 3200, "10-49"), (99, 2800, "50-99"), (MAX_PRINT_UNITS, 2400, "100+")),
    "kits": ((49, 2200, "10-49"), (99, 1900, "50-99"), (MAX_PRINT_UNITS, 1600, "100+")),
}

SHIPPING_NOTE = "Pass-through: actual carrier cost, quoted separately"
LINE1_LABEL = "Per-seat annual software license"


class QuoteError(ValueError):
    def __init__(self, error: str, message: str, *, field: str | None = None, status: int = 422):
        super().__init__(message)
        self.error = error
        self.message = message
        self.field = field
        self.status = status

    def as_dict(self) -> dict[str, Any]:
        payload = {"error": self.error, "message": self.message}
        if self.field:
            payload["field"] = self.field
        return payload


def _require_int(value: Any, field: str, *, minimum: int, maximum: int) -> int:
    if type(value) is bool or type(value) is not int:
        raise QuoteError(
            "invalid_integer",
            f"{field} must be an integer.",
            field=field,
            status=400,
        )
    if value < minimum or value > maximum:
        raise QuoteError(
            "out_of_range",
            f"{field} must be between {minimum} and {maximum}.",
            field=field,
            status=422,
        )
    return value


def _optional_int(payload: dict, field: str, *, default: int, minimum: int, maximum: int) -> int:
    if field not in payload or payload[field] is None:
        return default
    return _require_int(payload[field], field, minimum=minimum, maximum=maximum)


def seat_rate(student_seats: int) -> tuple[int, str, str]:
    for ceiling, rate, tier, discount in SEAT_RATES:
        if student_seats <= ceiling:
            return rate, tier, discount
    raise QuoteError("out_of_range", "studentSeats is too large.", field="studentSeats")


def print_rate(item: str, quantity: int) -> tuple[int, str, bool]:
    if quantity <= 0:
        raise QuoteError("out_of_range", f"{item} quantity must be positive.", field=item)
    confirmed = 1 <= quantity <= 9
    lookup_qty = 10 if confirmed else quantity
    for ceiling, rate, tier in PRINT_RATES[item]:
        if lookup_qty <= ceiling:
            return rate, ("1-9" if confirmed else tier), confirmed
    raise QuoteError("out_of_range", f"{item} quantity is too large.", field=item)


def _print_counts(payload: dict) -> dict[str, int]:
    raw = payload.get("print")
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise QuoteError("invalid_print", "print must be an object.", field="print", status=400)
    counts = {}
    for item in PRINT_ITEMS:
        if item not in raw or raw[item] is None:
            counts[item] = 0
            continue
        counts[item] = _require_int(raw[item], item, minimum=0, maximum=MAX_PRINT_UNITS)
    return counts


def compute_quote(payload: dict | None) -> dict[str, Any]:
    """Return the authoritative quote. Client totals on payload are ignored."""
    if not isinstance(payload, dict):
        raise QuoteError("invalid_json", "Request body must be a JSON object.", status=400)

    if "studentSeats" not in payload or payload["studentSeats"] is None:
        raise QuoteError(
            "missing_field",
            "studentSeats is required.",
            field="studentSeats",
            status=400,
        )

    student_seats = payload["studentSeats"]
    if type(student_seats) is bool or type(student_seats) is not int:
        raise QuoteError(
            "invalid_integer",
            "studentSeats must be an integer.",
            field="studentSeats",
            status=400,
        )
    if student_seats < 0:
        raise QuoteError(
            "out_of_range",
            "studentSeats must be a non-negative integer.",
            field="studentSeats",
            status=422,
        )
    if student_seats < MIN_STUDENT_SEATS:
        raise QuoteError(
            "minimum_seats",
            "Institutional licensing starts at 10 student seats.",
            field="studentSeats",
            status=422,
        )
    if student_seats > MAX_STUDENT_SEATS:
        raise QuoteError(
            "out_of_range",
            f"studentSeats must be between {MIN_STUDENT_SEATS} and {MAX_STUDENT_SEATS}.",
            field="studentSeats",
            status=422,
        )

    teacher_admin_seats = _optional_int(
        payload,
        "teacherAdminSeats",
        default=0,
        minimum=0,
        maximum=MAX_TEACHER_ADMIN_SEATS,
    )
    print_counts = _print_counts(payload)

    unit_cents, tier, discount_label = seat_rate(student_seats)
    line1_cents = student_seats * unit_cents

    line2 = []
    line2_cents = 0
    for item in PRINT_ITEMS:
        qty = print_counts[item]
        if qty == 0:
            continue
        rate, print_tier, confirmed = print_rate(item, qty)
        total = qty * rate
        line2.append(
            {
                "item": item,
                "qty": qty,
                "unitCents": rate,
                "tier": print_tier,
                "totalCents": total,
                "confirmedOnQuote": confirmed,
            }
        )
        line2_cents += total

    estimated_total = line1_cents + line2_cents
    return {
        "currency": "USD",
        "line1": {
            "label": LINE1_LABEL,
            "seats": student_seats,
            "unitCents": unit_cents,
            "tier": tier,
            "discountLabel": discount_label,
            "totalCents": line1_cents,
        },
        "line1Cents": line1_cents,
        "teacherAdmin": {"count": teacher_admin_seats, "totalCents": 0},
        "line2": line2,
        "line2Cents": line2_cents,
        "shipping": {
            "mode": "pass_through",
            "cents": None,
            "label": SHIPPING_NOTE,
            "note": SHIPPING_NOTE,
        },
        "shippingCents": None,
        "estimatedTotalCents": estimated_total,
        "excludes": ["shipping", "tax"],
    }
