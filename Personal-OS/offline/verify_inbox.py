from os import getenv
from datetime import datetime, timezone
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

file = Path(__file__).resolve().parents[1] / "demo" / "Personal-OS-Works.html"
content = file.read_text(encoding="utf-8").casefold()
assert not re.search(r"сценарий защиты|кэндли|kndli|портфолио|учебн|вымышленн|доск[аиуе]|иллюстрац|творческ|выставк", content)
assert "personal-os-standalone-v1" not in content

from contextlib import ExitStack
from tempfile import TemporaryDirectory
import sys

server = "--server" in sys.argv
with ExitStack() as stack, sync_playwright() as pw:
    address = getenv("DEMO_URL", file.as_uri())
    if server:
        sys.path.insert(0, str(file.parents[1]))
        from verify import running_as_process
        db = Path(stack.enter_context(TemporaryDirectory())) / "browser.db"
        process = stack.enter_context(ExitStack())
        address, pid = process.enter_context(running_as_process(db))
    browser = pw.chromium.launch(executable_path=getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
    page = browser.new_page(viewport={"width":1440,"height":900})
    page.clock.set_fixed_time(datetime(2027, 1, 13, 12, tzinfo=timezone.utc))
    errors, remote = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: remote.append(request.url) if request.url.startswith(("http:", "https:")) and not (request.url.startswith(address+"/") if server else request.url == address) else None)
    page.goto(address)
    expect(page.get_by_role("heading",name="Мой день",exact=True)).to_be_visible()
    profile = page.get_by_role("link",name="Личный кабинет",exact=True)
    expect(profile.locator("svg")).to_be_visible()
    profile.click()
    expect(page.get_by_role("heading",name="Личный кабинет",exact=True)).to_be_visible()
    page.get_by_role("link",name="Главная",exact=True).click()
    page.locator('[data-widget="sources"]').get_by_role("link",name="Почта",exact=True).click()
    expect(page.get_by_role("heading",name="Почта",exact=True)).to_be_visible()

    def add_source(noun, subject, url=None):
        page.get_by_role("button",name=f"Добавить {noun}",exact=True).click()
        form = page.get_by_role("dialog",name=f"Добавить {noun}")
        form.get_by_label("Тема").fill(subject)
        form.get_by_label("Отправитель").fill("Отдел расписания")
        form.get_by_label("Текст").fill("Проверь материалы перед встречей.\n<script>throw new Error('input')</script>")
        if url:
            form.get_by_label("Ссылка на оригинал").fill("javascript:alert(1)")
            form.get_by_role("button",name="Сохранить",exact=True).click()
            expect(form.get_by_role("status")).to_contain_text("https://")
            form.get_by_label("Ссылка на оригинал").fill(url)
        form.get_by_role("button",name="Сохранить",exact=True).click()
        source = page.get_by_role("dialog",name=subject)
        expect(source).to_contain_text("Отдел расписания")
        expect(source).to_contain_text("<script>")
        if url:
            expect(source.get_by_role("link",name="Открыть оригинал")).to_have_attribute("href",url)
        source.get_by_role("button",name="Создать задачу",exact=True).click()
        task = page.get_by_role("dialog",name="Новая задача")
        expect(task.get_by_label("Название")).to_have_value(subject)
        expect(task.get_by_label("Срок")).to_have_value("")
        expect(task).to_contain_text("Источник")
        task.get_by_label("Заметки к задаче").fill("Проверить детали · " + subject)
        task.get_by_role("button",name="Сохранить",exact=True).click()
        expect(task).not_to_be_visible()

    mail = "Проверить материалы"
    message = "Уточнить время встречи"
    add_source("письмо",mail,"https://example.com/mail/42")
    page.get_by_role("link",name="Входящие",exact=True).click()
    add_source("сообщение",message)
    if server:
        process.close()
        address, new_pid = stack.enter_context(running_as_process(db))
        assert pid != new_pid
        page.goto(address + "/#inbox")
    else:
        page.reload()
    expect(page.get_by_role("heading",name="Входящие",exact=True)).to_be_visible()
    page.get_by_role("button",name=mail,exact=False).click()
    source = page.get_by_role("dialog",name=mail)
    source.get_by_role("button",name="Открыть задачу",exact=True).click()
    task = page.get_by_role("dialog",name="Личная задача")
    expect(task.get_by_label("Название")).to_have_value(mail)
    task.get_by_role("button",name=mail,exact=True).click()
    expect(source.get_by_role("link",name="Открыть оригинал")).to_have_attribute("href","https://example.com/mail/42")
    page.keyboard.press("Escape")

    page.get_by_role("link",name="Планирование",exact=True).click()
    page.locator('[data-action="filter:fresh"]').click()
    expect(page.locator(".task-row .fresh-task")).to_have_count(2)
    expect(page.locator(".task-lines small").filter(has_text=mail)).to_have_text("Заметка · " + "Проверить детали · " + mail)
    row = page.locator(".task-row").filter(has_text=message)
    expect(row).to_have_count(1)
    row.get_by_role("checkbox").click()
    expect(row).to_have_count(0)
    page.get_by_role("button",name="Готово",exact=True).click()
    expect(row.get_by_role("checkbox")).to_be_checked()

    grid = page.get_by_role("grid")
    day = lambda value: grid.locator(f'[data-date="2027-01-{value:02}"]')
    day(13).click()
    day(14).click()
    expect(grid.locator(".calendar-link")).to_have_count(0)
    page.get_by_role("button",name="Сбросить выбор",exact=True).click()
    day(14).click()
    start, end = [day(value).bounding_box() for value in (11,13)]
    page.mouse.move(start["x"]+start["width"]/2,start["y"]+start["height"]/2)
    page.mouse.down()
    page.mouse.move(end["x"]+end["width"]/2,end["y"]+end["height"]/2)
    page.mouse.up()
    expect(grid.locator(".calendar-link")).to_have_count(2)
    page.get_by_label("Цвет выделения",exact=True).click()
    page.get_by_role("button",name="Мятный",exact=True).click()
    page.reload()
    expect(grid.locator('.calendar-link[data-color="mint"]')).to_have_count(2)
    expect(day(14)).to_have_attribute("data-color","lavender")

    mobile = browser.new_page(viewport={"width":390,"height":844})
    mobile.goto(address+("/#inbox" if server else "#inbox"))
    expect(mobile.get_by_role("button",name="Добавить письмо",exact=True)).to_be_visible()
    assert mobile.evaluate("document.documentElement.scrollWidth") == 390
    assert not errors, errors
    assert not remote, remote
    print("Оба источника сохраняются, создают задачи и открываются из них после перезагрузки. Календарь и мобильная версия проверены.")
