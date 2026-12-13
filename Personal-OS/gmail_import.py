"""Read selected Gmail messages into the same local database as Personal OS."""
import argparse
import getpass
import imaplib
from pathlib import Path
import ssl
import threading
import webbrowser

from app import DEFAULT_DB, Server, connect, migrate
from mail_import import LIMIT, parse_message, store_message


def fetch_messages(address, password, only_work):
    with imaplib.IMAP4_SSL("imap.gmail.com", 993, ssl_context=ssl.create_default_context(), timeout=12) as client:
        client.login(address, password)
        if client.select("INBOX", readonly=True)[0] != "OK":
            raise ValueError("Не удалось открыть Входящие.")
        if only_work:
            client.literal = "[Работа]".encode("utf-8")
            status, result = client.uid("SEARCH", "CHARSET", "UTF-8", "SUBJECT")
        else:
            status, result = client.uid("SEARCH", "ALL")
        if status != "OK":
            raise ValueError("Не удалось получить список писем.")
        messages = []
        for uid in (result[0] or b"").split()[-10:]:
            status, result = client.uid("FETCH", uid, f"(BODY.PEEK[]<0.{LIMIT + 1}>)")
            if status == "OK" and result and isinstance(result[0], tuple):
                messages.append(result[0][1])
        return messages


def store(path, raw, author="Gmail"):
    item = parse_message(raw)
    with connect(path) as db:
        return store_message(db, item, author)


def summarize_import(path, messages, author):
    imported = duplicates = skipped = 0
    for raw in messages:
        try:
            if store(path, raw, author)["imported"]:
                imported += 1
            else:
                duplicates += 1
        except ValueError:
            skipped += 1
    print(f"Загружено {imported}. Уже были {duplicates}. Пропущено {skipped}.")
    print("Обнови «Входящие» в браузере.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    migrate(args.db)
    # The import command can add mail while the normal app is already open.
    try:
        local_server = Server(args.db, args.port)
    except OSError:
        local_server = None
        print("Открой «Входящие» в работающем Personal OS. Импорт использует выбранную локальную базу.")
    if local_server:
        threading.Thread(target=local_server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{local_server.server_port}/#inbox/mail"
        print("Personal OS", url, flush=True)
        webbrowser.open(url)
    try:
        while True:
            print("\n1 — Импортировать до 10 последних входящих из Gmail")
            print("2 — Импортировать файл .eml")
            choice = input("Выбери 1 или 2. Для выхода введи 0: ").strip()
            if choice == "0":
                break
            try:
                if choice == "1":
                    only_work = input("Только письма с [Работа] в теме? [Д/н]: ").strip().lower() not in {"н", "нет", "n", "no"}
                    address = input("Адрес Gmail: ").strip()
                    password = getpass.getpass("Пароль приложения Google (ввод скрыт): ").replace(" ", "")
                    try:
                        messages = fetch_messages(address, password, only_work)
                    finally:
                        del password
                    summarize_import(args.db, messages, "Gmail")
                elif choice == "2":
                    file = Path(input("Перетащи файл .eml сюда и нажми Enter: ").strip().strip('"'))
                    if file.suffix.lower() != ".eml":
                        raise ValueError("Нужен файл .eml.")
                    with file.open("rb") as stream:
                        summarize_import(args.db, [stream.read(LIMIT+1)], "Импорт .eml")
            except (imaplib.IMAP4.error, OSError, UnicodeError):
                print("Нет доступа к Gmail или файлу. Проверь подключение или выбери .eml.")
            except ValueError as error:
                print(error)
    finally:
        if local_server:
            local_server.shutdown()
            local_server.server_close()


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        pass
