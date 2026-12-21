"""Quote and quote-request routes. Storage and mailer are fakes; no live email."""
import os
import unittest
from unittest.mock import Mock, patch

from flask import Flask

from b2b_quote_routes import MemoryRateLimiter, StorageUnavailable, register_b2b_quote_routes


def valid_request(**overrides):
    body = {
        "organizationName": "North High School",
        "organizationType": "school",
        "contactName": "Alex Rivera",
        "contactEmail": "alex@example.invalid",
        "billingMethod": "invoice",
        "studentSeats": 10,
        "teacherAdminSeats": 2,
        "print": {"softcover": 0, "hardcover": 0, "kits": 0},
        "notes": "Need a fall invoice.",
        "consent": True,
        "website": "",
        "requestType": "quote",
    }
    body.update(overrides)
    return body


class FakeStore:
    def __init__(self, error=None):
        self.rows = []
        self.error = error

    def insert(self, row):
        if self.error:
            raise self.error
        self.rows.append(row)
        return row


class B2BQuoteRouteTests(unittest.TestCase):
    def setUp(self):
        self.store = FakeStore()
        self.mailer = Mock(return_value=True)
        self.limiter = MemoryRateLimiter(limit=1000, window_seconds=600)
        self.env = patch.dict(os.environ, {"B2B_NOTIFY_ENABLED": "", "B2B_NOTIFY_EMAIL": "staff@example.invalid"})
        self.env.start()
        self.addCleanup(self.env.stop)
        app = Flask(__name__)
        app.testing = True
        register_b2b_quote_routes(
            app,
            store=self.store,
            mailer=self.mailer,
            rate_limiter=self.limiter,
        )
        self.client = app.test_client()

    def test_quote_endpoint_returns_authoritative_cents(self):
        response = self.client.post(
            "/api/b2b/quote",
            json={
                "studentSeats": 100,
                "teacherAdminSeats": 6,
                "print": {"softcover": 100, "hardcover": 0, "kits": 0},
                "estimatedTotalCents": 1,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["line1"]["unitCents"], 1200)
        self.assertEqual(body["line1"]["totalCents"], 120000)
        self.assertEqual(body["teacherAdmin"], {"count": 6, "totalCents": 0})
        self.assertEqual(body["line2"][0]["totalCents"], 100000)
        self.assertEqual(body["estimatedTotalCents"], 220000)
        self.assertIsNone(body["shippingCents"])
        self.assertEqual(body["shipping"]["label"], body["shipping"]["note"])
        self.assertIn("Pass-through", body["shipping"]["label"])
        self.mailer.assert_not_called()
        self.assertEqual(self.store.rows, [])

    def test_quote_minimum_seats_and_invalid_input(self):
        nine = self.client.post("/api/b2b/quote", json={"studentSeats": 9})
        self.assertEqual(nine.status_code, 422)
        self.assertEqual(nine.get_json()["error"], "minimum_seats")

        ten = self.client.post("/api/b2b/quote", json={"studentSeats": 10})
        self.assertEqual(ten.status_code, 200)
        self.assertEqual(ten.get_json()["estimatedTotalCents"], 18000)

        for payload in (
            {"studentSeats": -3},
            {"studentSeats": 10.2},
            {"studentSeats": "10"},
            {"studentSeats": True},
            {"studentSeats": 100001},
            {"studentSeats": 10, "print": {"kits": -1}},
        ):
            with self.subTest(payload=payload):
                response = self.client.post("/api/b2b/quote", json=payload)
                self.assertIn(response.status_code, (400, 422))
                self.assertIn("error", response.get_json())

        huge = self.client.post("/api/b2b/quote", data="{" + ("\"a\":1," * 4000) + "\"studentSeats\":10}", content_type="application/json")
        self.assertEqual(huge.status_code, 413)

    def test_quote_request_stores_recomputed_quote_and_skips_email_by_default(self):
        response = self.client.post(
            "/api/b2b/quote-request",
            json=valid_request(
                studentSeats=60,
                teacherAdminSeats=4,
                print={"hardcover": 60, "kits": 25},
                estimatedTotalCents=1,
                shippingAddress={
                    "line1": "1 School Way",
                    "city": "Austin",
                    "state": "TX",
                    "zip": "78701",
                    "country": "US",
                },
            ),
        )
        self.assertEqual(response.status_code, 201)
        body = response.get_json()
        self.assertTrue(body["requestId"].startswith("b2b_"))
        self.assertEqual(body["status"], "received")
        self.assertEqual(body["quote"]["estimatedTotalCents"], 313000)
        self.assertEqual(len(self.store.rows), 1)
        stored = self.store.rows[0]
        self.assertEqual(stored["estimated_total_cents"], 313000)
        self.assertEqual(stored["quote"]["estimatedTotalCents"], 313000)
        self.assertEqual(stored["teacher_admin_seats"], 4)
        self.assertEqual(stored["contact_email"], "alex@example.invalid")
        self.mailer.assert_not_called()

    def test_quote_request_validation_errors(self):
        cases = [
            ({"organizationName": ""}, 400),
            ({"contactEmail": "not-an-email"}, 422),
            ({"billingMethod": "card"}, 422),
            ({"consent": False}, 422),
            ({"website": "http://spam.example"}, 400),
            ({"studentSeats": 9}, 422),
            ({"billingMethod": "po"}, 400),
            ({"print": {"softcover": 2}}, 422),
            ({"notes": "n" * 2001}, 422),
        ]
        for override, status in cases:
            with self.subTest(override=override):
                response = self.client.post("/api/b2b/quote-request", json=valid_request(**override))
                self.assertEqual(response.status_code, status)
                self.assertIn("error", response.get_json())
        self.assertEqual(self.store.rows, [])
        self.mailer.assert_not_called()

        po = self.client.post(
            "/api/b2b/quote-request",
            json=valid_request(billingMethod="po", poNumber="PO-100"),
        )
        self.assertEqual(po.status_code, 201)

        printed = self.client.post(
            "/api/b2b/quote-request",
            json=valid_request(
                print={"kits": 3},
                shippingAddress={
                    "line1": "1 School Way",
                    "city": "Austin",
                    "state": "TX",
                    "zip": "78701",
                    "country": "US",
                },
            ),
        )
        self.assertEqual(printed.status_code, 201)
        self.assertTrue(printed.get_json()["quote"]["line2"][0]["confirmedOnQuote"])

    def test_missing_table_is_handled_cleanly(self):
        app = Flask(__name__)
        app.testing = True
        store = FakeStore(StorageUnavailable("missing", missing_table=True))
        register_b2b_quote_routes(app, store=store, mailer=self.mailer, rate_limiter=MemoryRateLimiter())
        response = app.test_client().post("/api/b2b/quote-request", json=valid_request())
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json()["error"], "storage_unavailable")
        self.mailer.assert_not_called()

    def test_default_mailer_is_not_called_when_notify_flag_is_off(self):
        app = Flask(__name__)
        app.testing = True
        register_b2b_quote_routes(app, store=FakeStore(), rate_limiter=MemoryRateLimiter())
        with patch.dict(os.environ, {"B2B_NOTIFY_ENABLED": ""}), patch("mailer.send_email") as send_email:
            response = app.test_client().post("/api/b2b/quote-request", json=valid_request())
        self.assertEqual(response.status_code, 201)
        send_email.assert_not_called()

    def test_notify_flag_off_never_calls_mailer_and_on_does(self):
        self.mailer.reset_mock()
        off = self.client.post("/api/b2b/quote-request", json=valid_request())
        self.assertEqual(off.status_code, 201)
        self.mailer.assert_not_called()

        app = Flask(__name__)
        app.testing = True
        mailer = Mock(return_value=True)
        store = FakeStore()
        register_b2b_quote_routes(
            app,
            store=store,
            mailer=mailer,
            notify_enabled=True,
            rate_limiter=MemoryRateLimiter(),
        )
        on = app.test_client().post("/api/b2b/quote-request", json=valid_request())
        self.assertEqual(on.status_code, 201)
        mailer.assert_called_once()
        self.assertEqual(mailer.call_args.args[0], "staff@example.invalid")

    def test_canonical_and_web_form_payloads_with_print_succeed(self):
        shipping = {
            "line1": "1 School Way",
            "line2": "Room 12",
            "city": "Austin",
            "state": "TX",
            "zip": "78701",
            "country": "US",
        }
        print_items = {"softcover": 5, "hardcover": 0, "kits": 2}

        quote = self.client.post(
            "/api/b2b/quote",
            json={"studentSeats": 10, "print": print_items},
        )
        self.assertEqual(quote.status_code, 200)
        self.assertNotEqual(quote.status_code, 422)

        for method in ("invoice", "ach", "po"):
            with self.subTest(contract="canonical", billingMethod=method):
                payload = valid_request(
                    billingMethod=method,
                    poNumber="PO-100" if method == "po" else "",
                    print=print_items,
                    shippingAddress=shipping,
                )
                response = self.client.post("/api/b2b/quote-request", json=payload)
                self.assertEqual(response.status_code, 201)
                self.assertNotEqual(response.status_code, 422)
                self.assertEqual(self.store.rows[-1]["billing_method"], method)
                self.assertEqual(self.store.rows[-1]["shipping_address"]["line1"], "1 School Way")

        web_form_methods = (
            ("Direct Invoice", "invoice"),
            ("ACH", "ach"),
            ("Purchase Order (PO)", "po"),
        )
        for label, canonical in web_form_methods:
            with self.subTest(contract="web-form", billingMethod=label):
                payload = {
                    "organizationName": "North High School",
                    "organizationType": "School / District / University",
                    "studentSeats": 12,
                    "teacherAdminSeats": 2,
                    "print": print_items,
                    "billingMethod": label,
                    "poNumber": "PO-200" if canonical == "po" else "",
                    "contactName": "Alex Rivera",
                    "contactEmail": "alex@example.invalid",
                    "contactPhone": "",
                    "shipping": {**shipping, "country": "United States"},
                    "notes": "",
                    "requestType": "quote",
                    "consent": True,
                    "website": "",
                    "src": "night-studio-institutional",
                }
                response = self.client.post("/api/b2b/quote-request", json=payload)
                self.assertEqual(response.status_code, 201)
                self.assertNotEqual(response.status_code, 422)
                stored = self.store.rows[-1]
                self.assertEqual(stored["billing_method"], canonical)
                self.assertEqual(stored["organization_type"], "school")
                self.assertEqual(stored["print_softcover"], 5)
                self.assertEqual(stored["print_kits"], 2)
                self.assertEqual(stored["shipping_address"]["country"], "United States")
                self.assertTrue(response.get_json()["quote"]["line2"][0]["confirmedOnQuote"])

    def test_spoofed_forwarded_for_cannot_bypass_rate_limit(self):
        limiter = MemoryRateLimiter(limit=1, window_seconds=600)
        app = Flask(__name__)
        app.testing = True
        register_b2b_quote_routes(app, store=FakeStore(), mailer=self.mailer, rate_limiter=limiter)
        client = app.test_client()
        first = client.post(
            "/api/b2b/quote-request",
            json=valid_request(),
            headers={"X-Forwarded-For": "1.1.1.1, 9.9.9.9"},
        )
        spoofed = client.post(
            "/api/b2b/quote-request",
            json=valid_request(),
            headers={"X-Forwarded-For": "8.8.8.8, 9.9.9.9"},
        )
        other = client.post(
            "/api/b2b/quote-request",
            json=valid_request(),
            headers={"X-Forwarded-For": "8.8.8.8, 4.4.4.4"},
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(spoofed.status_code, 429)
        self.assertEqual(other.status_code, 201)

    def test_rate_limit_returns_429(self):
        limiter = MemoryRateLimiter(limit=2, window_seconds=600)
        app = Flask(__name__)
        app.testing = True
        register_b2b_quote_routes(app, store=FakeStore(), mailer=self.mailer, rate_limiter=limiter)
        client = app.test_client()
        self.assertEqual(client.post("/api/b2b/quote-request", json=valid_request()).status_code, 201)
        self.assertEqual(client.post("/api/b2b/quote-request", json=valid_request()).status_code, 201)
        limited = client.post("/api/b2b/quote-request", json=valid_request())
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.get_json()["error"], "rate_limited")

    def test_server_registers_b2b_quote_routes(self):
        from pathlib import Path

        source = Path(__file__).resolve().parents[1].joinpath("server.py").read_text()
        self.assertIn("from b2b_quote_routes import register_b2b_quote_routes", source)
        self.assertIn("register_b2b_quote_routes(", source)
        self.assertIn("supabase_url=SUPABASE_URL", source)
        self.assertIn("service_role_key=SUPABASE_SERVICE_ROLE_KEY", source)


class B2BSupabaseStoreTests(unittest.TestCase):
    def test_insert_uses_service_role_and_detects_missing_table(self):
        from b2b_quote_routes import SupabaseQuoteStore

        store = SupabaseQuoteStore("https://db.example.invalid", "service-fixture")
        missing = Mock(status_code=404, text='{"code":"PGRST205","message":"Could not find the table"}')
        with patch("b2b_quote_routes.requests.post", return_value=missing) as post:
            with self.assertRaises(StorageUnavailable) as raised:
                store.insert({"request_id": "b2b_" + ("a" * 24)})
        self.assertTrue(raised.exception.missing_table)
        self.assertEqual(post.call_args.args[0], "https://db.example.invalid/rest/v1/b2b_quote_requests")
        headers = post.call_args.kwargs["headers"]
        self.assertEqual(headers["apikey"], "service-fixture")
        self.assertEqual(headers["Authorization"], "Bearer service-fixture")

        ok = Mock(status_code=201, text="[{}]", **{"json.return_value": [{"request_id": "b2b_ok"}]})
        with patch("b2b_quote_routes.requests.post", return_value=ok):
            self.assertEqual(store.insert({"request_id": "b2b_ok"})["request_id"], "b2b_ok")
