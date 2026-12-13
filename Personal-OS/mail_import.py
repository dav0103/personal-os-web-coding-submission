"""Parse local email files into plain-text inbox records."""
from datetime import date
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
import re
from uuid import NAMESPACE_URL, uuid5


LIMIT = 1024 * 1024
TEXT_LIMIT = 8000


class MailText(HTMLParser):
    breaks = {"br", "div", "p", "li", "tr", "hr", "h1", "h2", "h3", "blockquote"}
    hidden_tags = {"script", "style", "head", "template"}

    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = []

    def handle_starttag(self, tag, attrs):
        if tag in self.hidden_tags:
            self.hidden.append(tag)
        elif tag in self.breaks and not self.hidden:
            self.parts.append("\n")

    def handle_startendtag(self, tag, attrs):
        if tag in self.breaks and not self.hidden:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if self.hidden and self.hidden[-1] == tag:
            self.hidden.pop()
        elif tag in self.breaks and not self.hidden:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)

    def text(self):
        lines = (re.sub(r"[^\S\n]+", " ", line).strip() for line in "".join(self.parts).splitlines())
        return "\n".join(line for line in lines if line)


def parse_message(raw):
    if not raw or len(raw) > LIMIT:
        raise ValueError("Выбери письмо объёмом до 1 МБ.")
    try:
        message = BytesParser(policy=policy.default).parsebytes(raw)
        if not any(message.get(name) for name in ("Subject", "From", "Date", "Message-ID")):
            raise ValueError("В файле нет заголовков письма.")
        part = message.get_body(preferencelist=("plain", "html"))
        text = part.get_content().strip() if part else ""
        if part and part.get_content_type() == "text/html":
            html = MailText()
            html.feed(text)
            html.close()
            text = html.text()
        title = str(message.get("Subject", "")).strip() or "Без темы"
        sent = getattr(message.get("Date"), "datetime", None)
        mid = str(message.get("Message-ID", "")).strip().strip("<>")
        fallback = text if title.startswith("[Работа]") else "|".join(
            (title, str(message.get("From", "")), str(message.get("Date", "")), text)
        )
    except (LookupError, RecursionError, TypeError, UnicodeError) as error:
        raise ValueError("Не удалось прочитать формат письма.") from error
    if "\x00" in title or "\x00" in text:
        raise ValueError("Письмо содержит недопустимые символы.")
    if not text:
        raise ValueError("В письме нет текста для импорта.")
    if len(text) > TEXT_LIMIT:
        raise ValueError("Текст письма должен содержать до 8000 символов.")
    # Retain the namespace of earlier Gmail imports so Message-ID remains stable after upgrading.
    key = str(uuid5(NAMESPACE_URL, "gmail-demo:" + (mid or fallback)))
    return dict(id=key, title=title[:160], text=text, sent_day=(sent.date() if sent else date.today()).isoformat())


def store_message(db, item, author):
    cursor = db.execute("""INSERT INTO inbox(id,kind,title,author,text,sent_day)
        VALUES (:id,'mail',:title,:author,:text,:sent_day) ON CONFLICT(id) DO NOTHING""",
        {**item, "author": author})
    return {"id": item["id"], "imported": cursor.rowcount == 1}
