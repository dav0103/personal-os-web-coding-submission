"""Disposable classroom session, independent of the user's data directory."""
from pathlib import Path
from tempfile import TemporaryDirectory
import webbrowser

from app import Handler, Server, migrate
from gmail_import import store
from verification.fixtures_data import seed_dashboard


class ReviewHandler(Handler):
    def send_body(self, status, content_type, data):
        if content_type.startswith("text/html"):
            notice = ("<aside role='note'>Общая учебная доска · Вымышленные данные · "
                      "У всех одинаковые права. Используйте только учебные письма.</aside>")
            data = data.replace(b"<body>", b"<body>" + notice.encode(), 1)
        super().send_body(status, content_type, data)


def review_server(path):
    server = Server(path)
    server.RequestHandlerClass = ReviewHandler
    return server


def prepare(path):
    migrate(path)
    seed_dashboard(path)
    for name in ("example.eml", "example2.eml", "example3.eml"):
        store(path, (Path(__file__).parent / "verification" / "fixtures" / name).read_bytes(), "Учебное письмо")


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        path = Path(folder) / "review.db"
        prepare(path)
        with review_server(path) as server:
            url = f"http://127.0.0.1:{server.server_port}/#inbox/mail"
            print("Personal OS", url, "  Ctrl+C — завершить проверку", flush=True)
            webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
