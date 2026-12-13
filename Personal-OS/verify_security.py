"""Defensive checks for the local API and email ingestion on disposable data."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from email.message import EmailMessage
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from gmail_import import fetch_messages
from app import backup
from mail_import import LIMIT
from mail_rules import analyze
from verify import call, running_as_process


def email_bytes(name="Письмо для проверки", kind="plain", message_id="<local-check@example.invalid>"):
    mail = EmailMessage()
    mail["Subject"] = name
    mail["From"] = "Verification <verification@example.invalid>"
    mail["Date"] = "Tue, 01 Dec 2026 12:00:00 +0000"
    if message_id:
        mail["Message-ID"] = message_id
    content = "Проверь документ завтра."
    if kind == "html":
        content = "<p>Проверь <b>документ</b> завтра.</p><img src='https://example.invalid/image.png'>"
    mail.set_content(content, subtype=kind)
    return mail.as_bytes()


def import_file(base, body, content_type="message/rfc822", headers=None):
    request = Request(base + "/api/inbox/import", body, {"Content-Type": content_type, **(headers or {})})
    try:
        return urlopen(request, timeout=6)
    except HTTPError as error:
        return error


class PersonalSecurityChecks(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "personal.db"

    def test_clean_start(self):
        for _ in range(2):
            with running_as_process(self.path) as (base, _):
                for collection in ("projects", "personal-tasks", "events", "inbox"):
                    self.assertEqual(call(base, f"/api/{collection}"), (200, []))
                self.assertEqual(call(base, "/api/trash"), (200, {"projects": [], "tasks": []}))
        if os.name == "posix":
            copy = self.path.with_name("copy.db")
            backup(self.path, copy)
            for path in (self.path, copy):
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_local_origin_for_reads_and_writes(self):
        with running_as_process(self.path) as (base, _):
            for origin in ("https://example.invalid", "null", base.replace("127.0.0.1", "localhost")):
                self.assertEqual(call(base, "/api/inbox", headers={"Origin": origin})[0], 403)
                with import_file(base, email_bytes(), headers={"Origin": origin}) as result:
                    self.assertEqual(result.code, 403)
            self.assertEqual(call(base, "/api/trash", headers={"Sec-Fetch-Site": "cross-site"})[0], 403)
            self.assertEqual(call(base, "/api/inbox", headers={"Origin": base}), (200, []))

    def test_response_headers_and_private_files(self):
        with running_as_process(self.path) as (base, _):
            with urlopen(base + "/api/inbox", timeout=6) as result:
                self.assertEqual(result.headers["Cache-Control"], "no-store")
                self.assertEqual(result.headers["X-Content-Type-Options"], "nosniff")
                self.assertEqual(result.headers["Cross-Origin-Resource-Policy"], "same-origin")
                self.assertEqual(result.headers["Referrer-Policy"], "no-referrer")
                self.assertIn("frame-ancestors 'none'", result.headers["Content-Security-Policy"])
            for path in ("/data/personal-os.db", "/verification/fixtures/example.eml", "/app.py", "/.env"):
                self.assertEqual(call(base, path)[0], 404)

    def test_mail_size_type_and_shape(self):
        with running_as_process(self.path) as (base, _):
            for raw, mime, expected in (
                (b"", "message/rfc822", 400),
                (b"plain unrelated file", "message/rfc822", 400),
                (email_bytes(), "text/plain", 415),
            ):
                with import_file(base, raw, mime) as result:
                    self.assertEqual(result.code, expected)
            with import_file(base, b"x", headers={"Content-Length": str(LIMIT+1)}) as result:
                self.assertEqual(result.code, 413)
            self.assertEqual(call(base, "/api/inbox"), (200, []))

    def test_html_import_retries_and_relation(self):
        raw = email_bytes(kind="html")
        with running_as_process(self.path) as (base, _), ThreadPoolExecutor(max_workers=2) as pool:
            def upload(_):
                with import_file(base, raw) as result:
                    return result.code

            self.assertEqual(sorted(pool.map(upload, range(2))), [200, 201])
            [item] = call(base, "/api/inbox")[1]
            self.assertEqual(item["text"], "Проверь документ завтра.")
            self.assertEqual(call(base, "/api/personal-tasks"), (200, []))
            route = f"/api/inbox/{item['id']}/open"
            first = call(base, route, "POST")[1]
            self.assertEqual(call(base, route, "POST")[1]["taskId"], first["taskId"])
            [task] = call(base, "/api/personal-tasks")[1]
            self.assertEqual((task["id"], task["source_id"], task["due_date"]),
                             (first["taskId"], item["id"], "2026-12-02"))
        with running_as_process(self.path) as (base, _):
            self.assertEqual(len(call(base, "/api/inbox")[1]), 1)
            self.assertEqual(len(call(base, "/api/personal-tasks")[1]), 1)

    def test_distinct_mail_without_message_id(self):
        with running_as_process(self.path) as (base, _):
            for title in ("Обновление заказа", "Обновление встречи"):
                with import_file(base, email_bytes(name=title, message_id=None)) as result:
                    self.assertEqual(result.code, 201)
            self.assertEqual(len(call(base, "/api/inbox")[1]), 2)

    def test_out_of_range_deadline_does_not_block_opening(self):
        self.assertEqual(analyze("Проверь документ завтра.", date.max),
                         ("Проверить документ", None, "normal"))

    def test_gmail_reads_only_recent_messages(self):
        with patch("gmail_import.imaplib.IMAP4_SSL") as imap:
            client = MagicMock()
            imap.return_value.__enter__.return_value = client
            client.select.return_value = ("OK", [b"12"])
            client.uid.side_effect = [("OK", [b"1 2 3 4 5 6 7 8 9 10 11 12"])] + [
                ("OK", [(b"BODY[]", b"message")])
            ] * 10
            self.assertEqual(len(fetch_messages("mail@example.invalid", "local-test-only", False)), 10)
            client.select.assert_called_once_with("INBOX", readonly=True)
            self.assertEqual(client.uid.call_args_list[0].args, ("SEARCH", "ALL"))
            for uid, request in zip(range(3, 13), client.uid.call_args_list[1:]):
                self.assertEqual(request.args, ("FETCH", str(uid).encode(), f"(BODY.PEEK[]<0.{LIMIT+1}>)"))
            self.assertEqual(imap.call_args.args, ("imap.gmail.com", 993))
            self.assertTrue(imap.call_args.kwargs["ssl_context"].check_hostname)


if __name__ == "__main__":
    unittest.main()
