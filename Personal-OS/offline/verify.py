from os import getenv
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

file = Path(__file__).resolve().parents[1] / "demo" / "Personal-OS-Works.html"
with TemporaryDirectory() as t, sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
    page = browser.new_page(viewport={"width": 1440,"height": 900}, accept_downloads=True)
    errors, remote = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    address = getenv("DEMO_URL", file.as_uri())
    page.on("request", lambda request: remote.append(request.url) if request.url.startswith(("http:", "https:")) and request.url != address else None)
    page.goto(address)
    expect(page.get_by_role("heading",name="Мой день",exact=True)).to_be_visible()
    expect(page.locator(".project-stat").first).to_be_visible()
    page.get_by_role("button",name="Помощник",exact=True).click()
    expect(page.get_by_role("dialog",name="Помощник")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog",name="Помощник")).not_to_be_visible()

    title="Проверка автономной задачи"
    page.get_by_role("button", name="Добавить задачу", exact=True).click()
    task=page.get_by_role("dialog",name="Новая задача")
    task.get_by_label("Название").fill(title)
    task.get_by_role("button",name="Сохранить",exact=True).click()
    row=page.locator(".task-row").filter(has_text=title)
    expect(row).to_be_visible()
    row.get_by_role("checkbox").click()
    expect(row).to_have_count(0)
    page.reload()
    page.get_by_role("button",name="Готово",exact=True).click()
    expect(row.get_by_role("checkbox")).to_be_checked()

    page.get_by_role("link",name="Планирование",exact=True).click()
    page.get_by_role("button",name="Событие",exact=True).click()
    form=page.get_by_role("dialog",name="Новое событие")
    event="Автономное событие"
    form.get_by_label("Название").fill(event)
    form.get_by_label("Время").fill("16:10")
    form.get_by_role("button",name="Сохранить",exact=True).click()
    expect(page.get_by_role("button",name=event,exact=False)).to_be_visible()

    page.get_by_role("button",name="Создать",exact=True).click()
    page.get_by_role("link",name="Проект",exact=True).click()
    editor=page.get_by_role("dialog",name="Новый проект")
    expect(editor).to_be_visible()
    project_title="Автономный проект"
    editor.get_by_label("Название").fill(project_title)
    editor.get_by_role("button",name="Сохранить",exact=True).click()
    opener=page.get_by_role("button", name=f"Открыть проект «{project_title}»")
    opener.click()
    card=page.locator("#project-detail")
    expect(card).to_be_visible()
    card.get_by_label("Название задачи").fill("Проверить материалы")
    card.get_by_role("button",name="Добавить",exact=True).click()
    expect(card.get_by_text("Проверить материалы",exact=True)).to_be_visible()
    card.get_by_role("button",name="Завершить",exact=True).click()
    expect(card.locator(".completed-time")).to_be_visible()
    card.get_by_role("button", name="Изменить", exact=True).click()
    editor = page.get_by_role("dialog", name="Редактировать проект")
    editor.get_by_label("Статус").select_option("done")
    editor.get_by_role("button", name="Сохранить", exact=True).click()
    card.get_by_role("button",name="В архив",exact=True).click()
    expect(card.get_by_role("button", name="Вернуть из архива")).to_be_visible()
    card.get_by_role("button", name="Закрыть", exact=True).click()
    page.get_by_role("button", name="Архив", exact=True).click()
    opener.click()
    expect(card.locator(".completed-time")).to_be_visible()
    page.once("dialog", lambda dialog: dialog.accept())
    card.get_by_role("button", name="Удалить проект").click()
    page.get_by_role("button", name="Удалённые", exact=True).click()
    page.reload()
    page.get_by_role("button", name="Удалённые", exact=True).click()
    page.get_by_role("button", name=f"Восстановить «{project_title}»").click()
    expect(page.get_by_text("Удалённых записей нет.")).to_be_visible()
    page.get_by_role("link", name="Personal OS", exact=False).click()
    expect(page.get_by_role("heading",name="Мой день",exact=True)).to_be_visible()

    with page.expect_download() as outcome:
        page.get_by_role("button",name="Скачать HTML",exact=True).click()
    downloaded=outcome.value
    assert downloaded.suggested_filename == "Personal-OS-Works.html"
    second=Path(t)/downloaded.suggested_filename
    downloaded.save_as(second)
    assert "Проверка автономной задачи" not in second.read_text()
    copy=browser.new_page(viewport={"width":390,"height":844})
    copy.on("pageerror",lambda error: errors.append(str(error)))
    if getenv("DEMO_URL"):
        copy.route(address, lambda route: route.fulfill(path=second, content_type="text/html"))
        copy.goto(address)
    else:
        copy.goto(second.as_uri())
    expect(copy.get_by_role("heading",name="Мой день",exact=True)).to_be_visible()
    expect(copy.locator(".project-stat").first).to_be_visible()
    assert not errors, errors
    assert not remote, remote
    print("Chromium: помощник, личная задача и сохранение после перезагрузки, событие, проект и его архив.")
    print("Кнопка скачала рабочий HTML. Внешних запросов нет.")
