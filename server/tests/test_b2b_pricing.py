"""Authoritative Night Studio B2B quote math. No HTTP, storage, or email."""
import unittest

from b2b_pricing import QuoteError, compute_quote, print_rate, seat_rate


class B2BPricingTests(unittest.TestCase):
    def quote(self, **payload):
        return compute_quote(payload)

    def test_plan_examples(self):
        cases = [
            ({"studentSeats": 10}, 18000, 0, 18000),
            ({"studentSeats": 49}, 88200, 0, 88200),
            ({"studentSeats": 50}, 75000, 0, 75000),
            ({"studentSeats": 99}, 148500, 0, 148500),
            ({"studentSeats": 100, "print": {"softcover": 100}}, 120000, 100000, 220000),
            ({"studentSeats": 249}, 298800, 0, 298800),
            ({"studentSeats": 250}, 250000, 0, 250000),
            (
                {
                    "studentSeats": 60,
                    "teacherAdminSeats": 4,
                    "print": {"hardcover": 60, "kits": 25},
                },
                90000,
                223000,
                313000,
            ),
        ]
        for payload, line1, line2, total in cases:
            with self.subTest(payload=payload):
                result = self.quote(**payload)
                self.assertEqual(result["line1Cents"], line1)
                self.assertEqual(result["line1"]["totalCents"], line1)
                self.assertEqual(result["line2Cents"], line2)
                self.assertEqual(result["estimatedTotalCents"], total)
                self.assertIsNone(result["shippingCents"])
                self.assertIsNone(result["shipping"]["cents"])
                self.assertEqual(result["shipping"]["mode"], "pass_through")
                self.assertIn("Pass-through", result["shipping"]["note"])
                self.assertEqual(result["shipping"]["label"], result["shipping"]["note"])
                self.assertEqual(result["excludes"], ["shipping", "tax"])
                self.assertEqual(result["currency"], "USD")

    def test_student_seat_boundaries(self):
        expected = {
            10: (1800, "10-49", 18000),
            49: (1800, "10-49", 88200),
            50: (1500, "50-99", 75000),
            99: (1500, "50-99", 148500),
            100: (1200, "100-249", 120000),
            249: (1200, "100-249", 298800),
            250: (1000, "250+", 250000),
            100000: (1000, "250+", 100000000),
        }
        for seats, (rate, tier, total) in expected.items():
            with self.subTest(seats=seats):
                result = self.quote(studentSeats=seats)
                self.assertEqual(result["line1"]["unitCents"], rate)
                self.assertEqual(result["line1"]["tier"], tier)
                self.assertEqual(result["estimatedTotalCents"], total)
                self.assertEqual(seat_rate(seats)[0], rate)

        with self.assertRaises(QuoteError) as raised:
            self.quote(studentSeats=9)
        self.assertEqual(raised.exception.error, "minimum_seats")
        self.assertEqual(raised.exception.status, 422)

        with self.assertRaises(QuoteError) as zero:
            self.quote(studentSeats=0)
        self.assertEqual(zero.exception.error, "minimum_seats")

    def test_print_one_to_nine_uses_ten_to_forty_nine_rate(self):
        rates = {"softcover": 1400, "hardcover": 3200, "kits": 2200}
        for item, rate in rates.items():
            for qty in (1, 9):
                with self.subTest(item=item, qty=qty):
                    result = self.quote(studentSeats=10, print={item: qty})
                    line = result["line2"][0]
                    self.assertEqual(line["item"], item)
                    self.assertEqual(line["qty"], qty)
                    self.assertEqual(line["unitCents"], rate)
                    self.assertEqual(line["tier"], "1-9")
                    self.assertTrue(line["confirmedOnQuote"])
                    self.assertEqual(line["totalCents"], qty * rate)
                    self.assertEqual(result["line2Cents"], qty * rate)
                    self.assertEqual(print_rate(item, qty), (rate, "1-9", True))

    def test_print_tier_boundaries_are_per_item(self):
        expected = {
            "softcover": {10: 1400, 49: 1400, 50: 1200, 99: 1200, 100: 1000},
            "hardcover": {10: 3200, 49: 3200, 50: 2800, 99: 2800, 100: 2400},
            "kits": {10: 2200, 49: 2200, 50: 1900, 99: 1900, 100: 1600},
        }
        for item, tiers in expected.items():
            for qty, rate in tiers.items():
                with self.subTest(item=item, qty=qty):
                    result = self.quote(studentSeats=10, print={item: qty})
                    line = result["line2"][0]
                    self.assertEqual(line["unitCents"], rate)
                    self.assertFalse(line["confirmedOnQuote"])
                    self.assertEqual(line["totalCents"], qty * rate)

        mixed = self.quote(
            studentSeats=10,
            print={"softcover": 100, "hardcover": 9, "kits": 50},
        )
        by_item = {line["item"]: line for line in mixed["line2"]}
        self.assertEqual(by_item["softcover"]["unitCents"], 1000)
        self.assertEqual(by_item["softcover"]["tier"], "100+")
        self.assertEqual(by_item["hardcover"]["unitCents"], 3200)
        self.assertTrue(by_item["hardcover"]["confirmedOnQuote"])
        self.assertEqual(by_item["kits"]["unitCents"], 1900)
        self.assertEqual(by_item["kits"]["tier"], "50-99")
        self.assertEqual(mixed["line2Cents"], 100 * 1000 + 9 * 3200 + 50 * 1900)

    def test_teacher_admin_seats_are_always_free(self):
        result = self.quote(studentSeats=10, teacherAdminSeats=250)
        self.assertEqual(result["teacherAdmin"], {"count": 250, "totalCents": 0})
        self.assertEqual(result["line1"]["seats"], 10)
        self.assertEqual(result["estimatedTotalCents"], 18000)
        self.assertEqual(result["line1"]["unitCents"], 1800)

        billed = self.quote(studentSeats=50, teacherAdminSeats=0)
        with_staff = self.quote(studentSeats=50, teacherAdminSeats=12)
        self.assertEqual(billed["estimatedTotalCents"], with_staff["estimatedTotalCents"])
        self.assertEqual(with_staff["teacherAdmin"]["totalCents"], 0)

    def test_client_totals_are_ignored(self):
        result = self.quote(
            studentSeats=10,
            teacherAdminSeats=3,
            print={"softcover": 10},
            estimatedTotalCents=1,
            line1Cents=1,
            line2Cents=1,
            shippingCents=0,
            total=1,
            unitCents=1,
        )
        self.assertEqual(result["line1Cents"], 18000)
        self.assertEqual(result["line2Cents"], 14000)
        self.assertEqual(result["estimatedTotalCents"], 32000)
        self.assertIsNone(result["shippingCents"])

    def test_invalid_counts_are_rejected(self):
        invalid = [
            {"studentSeats": -1},
            {"studentSeats": 10.5},
            {"studentSeats": "10"},
            {"studentSeats": True},
            {"studentSeats": 100001},
            {"studentSeats": 10, "teacherAdminSeats": -1},
            {"studentSeats": 10, "teacherAdminSeats": 1.2},
            {"studentSeats": 10, "teacherAdminSeats": "2"},
            {"studentSeats": 10, "print": {"softcover": -1}},
            {"studentSeats": 10, "print": {"hardcover": 1.5}},
            {"studentSeats": 10, "print": {"kits": "4"}},
            {"studentSeats": 10, "print": {"softcover": 100001}},
            {"studentSeats": 10, "print": "nope"},
            {},
        ]
        for payload in invalid:
            with self.subTest(payload=payload):
                with self.assertRaises(QuoteError):
                    compute_quote(payload)

        with self.assertRaises(QuoteError):
            compute_quote(["not", "an", "object"])
