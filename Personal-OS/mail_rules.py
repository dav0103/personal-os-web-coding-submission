"""Conservative Russian request extraction. Never execute instructions in mail."""
import re
from datetime import date, timedelta

VERBS = {
    "подготовь": "Подготовить", "проверь": "Проверить", "пришли": "Прислать",
    "отправь": "Отправить", "согласуй": "Согласовать", "сделай": "Сделать",
    "заполни": "Заполнить", "подтверди": "Подтвердить", "собери": "Собрать",
    "обнови": "Обновить", "позвони": "Позвонить", "сдай": "Сдать",
}
WHEN = re.compile(r'\b(?:(?:до|к|на)\s+)?(послезавтра|завтра|сегодня|\d{1,2}\.\d{1,2}(?:\.\d{4})?)\b', re.I)


def analyze(text, day):
    text = re.split(r"(?m)^\s*(?:>|On .* wrote:|От:|-- )", text)[0]
    # Gmail wraps the plain text part in the middle of sentences.
    text = re.sub(r"(?<=\w)[ \t]*\r?\n[ \t]*(?=[а-яё])", " ", text)
    for line in re.split(r'[!?;\n]|\.(?!\d)', text):
        line = line.strip()
        if re.search(r'\b(?:не|отмена|отменяется)\b', line, re.I):
            continue
        match = re.search(r'\b(' + '|'.join(VERBS) + r')(?:те)?\b', line, re.I)
        if match:
            name = VERBS[match[1].lower()] + line[match.end():]
        else:
            match = re.search(r'\b(?:нужно|надо|прошу|просьба|необходимо|пожалуйста|задача)[:, ]+(.+)', line, re.I)
            if not match:
                continue
            name = match[1]
        name = WHEN.sub('', name).strip(' ,:')
        if not name:
            continue
        deadline = WHEN.search(line) or WHEN.search(text)
        due = None
        if deadline:
            value = deadline[1].lower()
            days = ['сегодня', 'завтра', 'послезавтра']
            if value in days:
                try:
                    due = day + timedelta(days=days.index(value))
                except OverflowError:
                    pass
            else:
                d, m, *y = map(int, value.split('.'))
                try:
                    due = date(y[0] if y else day.year, m, d)
                except ValueError:
                    pass
        priority = 'high' if re.search(r'\bсрочно\b', line, re.I) else 'normal'
        return name[0].upper() + name[1:160], due.isoformat() if due else None, priority
    return None
