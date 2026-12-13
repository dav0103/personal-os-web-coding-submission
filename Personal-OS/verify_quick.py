from tempfile import TemporaryDirectory
from pathlib import Path
import os
from playwright.sync_api import sync_playwright, expect
from verification.fixtures_mail import prepare
from verify import running_as_process, call

with TemporaryDirectory() as folder, sync_playwright() as pw:
    path = Path(folder) / "session.db"
    prepare(path)
    with running_as_process(path) as (base, _):
        page = pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE")).new_page()
        page.set_default_timeout(3500)
        page.on("pageerror", lambda err: print(err))
        page.goto(base + "/#inbox/mail")
        expect(page.locator(".inbox-entry")).to_have_count(3)
        page.locator(".inbox-entry").filter(has_text="Презентация").click()
        page.get_by_text("Создать задачу", exact=True).click()
        assert call(base, "/api/personal-tasks")[1] == []
        dialog = page.get_by_role("dialog")
        expect(dialog.get_by_label("Название")).to_have_value("Проверить ссылки в презентации")
        dialog.get_by_label("Заметки к задаче").fill("Последний слайд")
        dialog.get_by_text("Сохранить", exact=True).click()
        expect(page.locator(".task-row")).to_have_count(1)
        expect(page.locator(".task-row")).to_contain_text("Последний слайд")
        page.locator(".task-copy").click()
        dialog.locator(".task-source button").click()
        expect(dialog).to_contain_text("Срочно")
        dialog.get_by_text("Открыть задачу", exact=True).click()
        expect(dialog.get_by_label("Заметки к задаче")).to_have_value("Последний слайд")
        page.keyboard.press("Escape")
        page.locator(".task-check input").click()
        expect(page.locator(".task-row")).to_have_count(0)
        page.get_by_role("link", name="Главная",exact=True).click()
        expect(page.locator(".project-item")).to_contain_text("1 из 1")
        page.locator(".project-item a").click()
        project = page.locator("#project-detail")
        task_title = "Проверить ссылки в презентации"
        expect(project.get_by_text("Задачи: 1 из 1")).to_be_visible()
        page.once("dialog", lambda dialog: dialog.accept())
        project.get_by_role("button", name=f"Удалить задачу «{task_title}»").click()
        expect(project.get_by_text("Задачи: 0 из 0")).to_be_visible()
        assert len(call(base, "/api/inbox")[1]) == 3
        assert not call(base, "/api/personal-tasks")[1]
        project.get_by_role("button", name="Закрыть", exact=True).click()
        page.get_by_role("button", name="Удалённые", exact=True).click()
        page.get_by_role("button", name=f"Восстановить «{task_title}»").click()
        expect(page.get_by_text("Удалённых записей нет.")).to_be_visible()
        assert call(base, "/api/personal-tasks")[1][0]["title"] == task_title
        page.get_by_role("button", name="Список проектов", exact=True).click()
        page.get_by_role("button", name="Открыть проект «Работы»").click()
        expect(project.get_by_text("Задачи: 1 из 1")).to_be_visible()
        print("OK")
