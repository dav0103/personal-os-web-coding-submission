from tempfile import TemporaryDirectory
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from gmail_import import store
from verification.fixtures_mail import FIXTURES
from app import migrate
from verify import rows, running_as_process
import os

with TemporaryDirectory() as folder, sync_playwright() as pw:
    path = Path(folder) / "gmail.db"
    migrate(path)
    for _ in range(2):
        for file in sorted(FIXTURES.glob("example*.eml")):
            print(store(path, file.read_bytes()))
    assert not rows(path, "SELECT id FROM personal_tasks")
    with running_as_process(path) as (base, _):
        browser = pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
        page = browser.new_page()
        page.goto(base + "/#inbox/mail")
        page.locator('[data-action="inbox-filter:fresh"]').click()
        expect(page.locator(".inbox-entry")).to_have_count(3)
        expect(page.locator(".inbox-entry strong").first).to_have_css("font-weight","700")
        for n in range(3):
            page.locator(".inbox-entry").first.click()
            expect(page.get_by_role("button", name="Открыть задачу")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.locator(".inbox-entry")).to_have_count(2-n)
            assert len(rows(path, "SELECT id FROM personal_tasks")) == n+1
        page.reload()
        expect(page.locator(".inbox-entry")).to_have_count(3)
        expect(page.locator(".inbox-entry strong").first).to_have_css("font-weight","400")
        page.locator(".inbox-entry").first.click()
        page.get_by_role("button", name="Открыть задачу").click()
        note = "Добавить адрес зала\nПроверить время"
        page.get_by_label("Заметки к задаче").fill(note)
        page.get_by_role("button",name="Сохранить",exact=True).click()
        expect(page.get_by_role("dialog")).not_to_be_visible()
        page.reload()
        page.locator(".inbox-entry").first.click()
        expect(page.locator(".mail-note")).to_have_text(note)
        page.keyboard.press("Escape")
        tasks = rows(path, "SELECT title, due_date, priority FROM personal_tasks ORDER BY due_date")
        print(tasks)
        assert len(tasks) == 3
        assert [r[1] for r in tasks] == [str(date.today()+timedelta(days=n)) for n in (0,1,2)]
        assert tasks[0][2] == "high"
        page.goto(base + "/#planning")
        page.locator('[data-action="filter:fresh"]').click()
        expect(page.locator(".task-row")).to_have_count(3)
        expect(page.locator(".event-row")).to_have_count(3)
        expect(page.locator(".task-row .fresh-task")).to_have_count(3)
        expect(page.locator(".task-lines small")).to_have_text("Заметка · " + note)
        page.locator(".event-row").first.click()
        expect(page.get_by_role("dialog")).to_contain_text("Источник")
        page.locator('textarea[name="description"]').fill("Проверить последний слайд")
        page.get_by_role("button", name="Сохранить", exact=True).click()
        page.locator('[data-action="filter:open"]').click()
        expect(page.locator(".task-lines small").filter(has_text="Проверить последний слайд")).to_have_count(1)
        page.reload()
        expect(page.locator(".fresh-task")).to_have_count(2)
        page.goto(base + "/#inbox/mail")
        expect(page.locator(".mail-summary")).to_contain_text("Разобрано: 3")
        expect(page.locator(".inbox-entry")).to_have_count(3)
        page.goto(base + "/#planning")
        cells = page.locator(".day-cell")
        def drag(a, b):
            cells.nth(a).hover()
            page.mouse.down()
            cells.nth(b).hover()
            page.mouse.up()
        cells.nth(7).click()
        drag(7, 10)
        drag(10, 12)
        links = page.locator(".calendar-link")
        expect(links).to_have_count(5)
        cells.nth(12).click()
        expect(links).to_have_count(4)
        cells.nth(9).click()
        expect(links).to_have_count(0)
        expect(page.locator('.day-cell[aria-selected="true"]')).to_have_count(4)
        page.get_by_label("Цвет выделения", exact=True).click()
        page.get_by_role("button",name="Мятный").click()
        expect(page.locator('.day-cell[data-color="mint"]')).to_have_count(1)
        print("OK")
