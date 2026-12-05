"""The browser must be allowed to send Idempotency-Key cross-origin.

The frontend (Vercel) and the API (Railway) are different origins, so every POST that carries a
custom header is preceded by a CORS preflight. If the preflight does not list `idempotency-key`,
the browser refuses to send the POST at all: no payment or expense could ever be recorded from
the bursar's screen, while every API test (which skips the browser) still passed. Found in the
2026-12-06 browser check of the record-payment screen.
"""
import pytest
from rest_framework.test import APIClient

ORIGIN = "http://localhost:3000"  # a default CORS_ALLOWED_ORIGINS entry


@pytest.mark.parametrize("url", ["/api/finance/payments/", "/api/finance/expenses/"])
def test_preflight_allows_the_idempotency_key_header(db, url):
    res = APIClient().options(
        url,
        HTTP_ORIGIN=ORIGIN,
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type,idempotency-key",
    )
    assert res["Access-Control-Allow-Origin"] == ORIGIN
    allowed = {h.strip().lower() for h in res["Access-Control-Allow-Headers"].split(",")}
    assert {"authorization", "content-type", "idempotency-key"} <= allowed


def test_preflight_still_refuses_an_unknown_origin(db):
    res = APIClient().options(
        "/api/finance/payments/",
        HTTP_ORIGIN="https://evil.example",
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="idempotency-key",
    )
    assert "Access-Control-Allow-Origin" not in res
