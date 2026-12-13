"""Browser acceptance checks for Personal OS against a temporary SQLite backend."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import subprocess
import sys
import tempfile
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
VIEWPORTS = [(1920,1080), (1440,900), (1366,768), (1280,720), (1200,680), (1024,768), (390,844)]


class Backend:
    def __init__(self, path):
        self.path = path
        self.port = 0
        self.process = None

    def start(self, seed=False):
        command = [sys.executable, "app.py", "--db", str(self.path), "serve", "--port", str(self.port)]
        if seed:
            from app import migrate
            from verification.fixtures_data import seed_dashboard
            migrate(self.path)
            seed_dashboard(self.path)
        self.process = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, text=True)
        address = self.process.stdout.readline().strip()
        if not address.startswith("http://127.0.0.1:"):
            raise RuntimeError("Backend did not start.")
        self.port = int(address.rsplit(":", 1)[1])
        return address

    def stop(self):
        if self.process is None:
            return
        self.process.terminate()
        self.process.wait(timeout=5)
        self.process.stdout.close()
        self.process = None


def ready(page):
    expect(page.locator(".project-stat").first).to_be_visible()
    expect(page.locator("[data-data='tasks']")).not_to_contain_text("Загружаем задачи…")
    expect(page.locator(".event-list")).not_to_contain_text("Загружаем…")


def viewport_checks(browser, url, evidence=None):
    for w,h in VIEWPORTS:
        page = browser.new_page(viewport={"width":w,"height":h}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        ready(page)
        metrics = page.evaluate("""() => ({
            w:document.documentElement.scrollWidth,
            h:document.documentElement.scrollHeight,
            font:document.fonts.check("14px Golos"),
            motion:getComputedStyle(document.querySelector(".progress-value")).transitionDuration,
        })""")
        assert metrics["w"] == w, (w,h,metrics)
        assert w < 1200 or metrics["h"] <= h, (w,h,metrics)
        assert metrics["font"] and metrics["motion"] == "0s", metrics
        if evidence:
            page.screenshot(path=evidence / f"after-{w}x{h}.png", full_page=True)
        page.get_by_role("button", name="Тема оформления").click()
        page.get_by_label("Выбрать тему").select_option("dark")
        page.keyboard.press("Escape")
        page.reload()
        ready(page)
        expect(page.locator("html")).to_have_attribute("data-theme","dark")
        if evidence and w == 1440:
            page.screenshot(path=evidence / "after-dark-1440x900.png", full_page=True)
        if w == 1440:
            page.get_by_role("button",name="Свернуть навигацию").click()
            page.reload()
            expect(page.get_by_role("button",name="Развернуть навигацию")).to_have_attribute("aria-expanded","false")
        if w == 390:
            page.get_by_role("button", name="Меню", exact=True).click()
            page.get_by_role("link", name="Моя жизнь", exact=True).click()
            expect(page.get_by_role("heading",name="Моя жизнь",exact=True)).to_be_visible()
        assert not errors, errors
        page.close()
        print(f"Viewport {w}×{h}: светлая и тёмная темы, ширина {metrics['w']}, высота {metrics['h']}, reduced motion.")


def task_and_event_checks(page, url, backend, evidence):
    page.goto(url)
    ready(page)
    page.get_by_role("button",name="Добавить задачу",exact=True).click()
    dialog = page.get_by_role("dialog")
    title = "Проверка задачи из браузера"
    dialog.get_by_label("Название").fill(title)
    backend.stop()
    dialog.get_by_role("button",name="Сохранить",exact=True).click()
    expect(dialog.locator(".form-status")).to_contain_text("Сервер недоступен")
    expect(dialog.get_by_label("Название")).to_have_value(title)
    backend.start()
    dialog.get_by_role("button",name="Сохранить",exact=True).click()
    expect(dialog).not_to_be_visible()
    row = page.locator(".task-row").filter(has_text=title)
    expect(row).to_be_visible()
    assert any(task["title"] == title for task in page.request.get(url + "/api/personal-tasks").json())
    row.get_by_role("checkbox").click()
    expect(row).to_have_count(0)
    page.get_by_role("button",name="Готово",exact=True).click()
    expect(row.get_by_role("checkbox")).to_be_checked()
    row.get_by_role("button",name=title).click()
    dialog.get_by_label("Описание").fill("Изменение из боковой панели")
    if evidence:
        page.screenshot(path=evidence/"after-task-drawer.png")
    dialog.get_by_role("button",name="Сохранить",exact=True).click()
    expect(dialog).not_to_be_visible()
    page.locator(".calendar-agenda").get_by_role("button",name="Добавить событие").click()
    dialog.get_by_label("Название").fill("Проверка события")
    dialog.get_by_label("Время").fill("16:20")
    dialog.get_by_role("button",name="Сохранить").click()
    expect(dialog).not_to_be_visible()
    page.get_by_role("link",name="Планирование",exact=True).click()
    expect(page.get_by_role("button",name="Список",exact=True)).to_have_attribute("aria-pressed","true")
    event = page.get_by_role("button",name="Проверка события",exact=False)
    expect(event).to_be_visible()
    event.click()
    expect(dialog.get_by_label("Время")).to_have_value("16:20")
    page.keyboard.press("Escape")
    # Keep one data feed unavailable while the other routes still respond.
    event_api = url + "/api/events"
    page.route(event_api, lambda route: route.abort())
    page.reload()
    expect(page.locator(".offline")).to_contain_text("календарь")
    expect(page.locator(".calendar-agenda")).to_contain_text("Календарь недоступен")
    expect(page.locator(".task-row").first).to_be_visible()
    page.unroute(event_api)
    page.get_by_role("button",name="Повторить",exact=True).click()
    expect(event).to_be_visible()
    assert any(task["title"] == title and task["done"] == 1 for task in page.request.get(url + "/api/personal-tasks").json())
    print("Браузер: реальная остановка backend, ввод сохранён, повтор прошёл; личная задача, выполнение, правка и новое событие.")


def calendar_checks(browser, url, evidence):
    page = browser.new_page(viewport={"width":1440,"height":900})
    page.clock.set_fixed_time(datetime(2027,1,13,12,tzinfo=timezone.utc))
    page.goto(url)
    ready(page)
    grid = page.get_by_role("grid")
    day = lambda value: grid.locator(f'[data-date="2027-01-{value:02}"]')
    selected = lambda: grid.locator('[aria-selected="true"]').evaluate_all("nodes => nodes.map(n => n.dataset.date)")
    reset = page.get_by_role("button",name="Сбросить выбор")
    for value in (13,14,21,29):
        day(value).click()
    expect(grid.locator(".calendar-link")).to_have_count(0)
    assert selected() == [f"2027-01-{n:02}" for n in (13,14,21,29)]

    def center(date_number):
        box = day(date_number).bounding_box()
        return (box["x"]+box["width"]/2, box["y"]+box["height"]/2)

    def gesture(*dates):
        page.mouse.move(*center(dates[0]))
        page.mouse.down()
        for value in dates[1:]:
            page.mouse.move(*center(value), steps=2)
        page.mouse.up()

    reset.click()
    day(14).click()
    gesture(13,29,13)
    assert selected() == [f"2027-01-{n:02}" for n in (13,14,21,29)], selected()
    expect(grid.locator(".calendar-link")).to_have_count(2)
    palette = page.get_by_label("Цвет выделения", exact=True)
    palette.click()
    page.get_by_role("button",name="Мятный").click()
    expect(day(13)).to_have_attribute("data-color","mint")
    expect(day(14)).to_have_attribute("data-color","lavender")
    assert grid.locator('.calendar-link[data-color="mint"]').count() == 2
    palette.click()
    page.get_by_label("Какое выделение перекрасить").select_option(index=0)
    page.get_by_role("button",name="Розовый").click()
    page.reload()
    expect(day(14)).to_have_attribute("data-color","rose")
    expect(day(21)).to_have_attribute("data-color","mint")
    expect(grid.locator('.calendar-link[data-color="mint"]')).to_have_count(2)
    if evidence:
        page.screenshot(path=evidence/"after-calendar-diagonal.png")
    day(21).click()
    expect(grid.locator(".calendar-link")).to_have_count(0)
    assert selected() == [f"2027-01-{n:02}" for n in (13,14,29)]
    reset.click()
    gesture(11,14,28,21)
    assert selected() == [f"2027-01-{n:02}" for n in (11,12,13,14,21,28)], selected()
    reset.click()
    day(13).click()
    page.mouse.move(*center(13))
    page.mouse.down()
    page.mouse.move(*center(29), steps=4)
    grid.dispatch_event("pointercancel", {"pointerId":1, "pointerType":"mouse"})
    page.mouse.up()
    assert selected() == ["2027-01-13"], selected()
    day(13).press("ArrowDown")
    expect(day(20)).to_be_focused()
    page.keyboard.press("Space")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    assert selected() == ["2027-01-13","2027-01-20","2027-01-21"]
    page.get_by_role("button",name="Уведомления").click()
    page.keyboard.press("Escape")
    assert selected() == ["2027-01-13","2027-01-20","2027-01-21"]
    page.reload()
    expect(day(21)).to_have_attribute("aria-selected","true")
    page.evaluate("""() => {
        const key = "personal-os.2.3";
        const saved = JSON.parse(localStorage.getItem(key));
        delete saved.calendarSelection;
        localStorage.setItem(key, JSON.stringify(saved));
    }""")
    page.reload()
    expect(day(21)).to_have_attribute("aria-selected","true")
    assert selected() == ["2027-01-13","2027-01-20","2027-01-21"]
    expect(grid.locator(".calendar-link")).to_have_count(0)
    page.close()
    print("Календарь: отдельные клики, перетаскивание, цвета, снятие середины, отмена жеста, клавиатура, перезагрузка и старые настройки.")


def project_workflow_checks(page, url, backend, evidence):
    title = "Работы за неделю"
    task = "Проверить список работ"
    event = "Проверка списка работ"
    description = "Сверить список и отметить готовые работы."
    page.goto(url)
    ready(page)
    done_counter = page.locator('a.project-stat[href="/projects#stage-done"] strong')
    initial_done = int(done_counter.inner_text())
    page.get_by_role("button", name="Создать", exact=True).click()
    page.get_by_role("link", name="Проект", exact=True).click()
    editor = page.get_by_role("dialog", name="Новый проект")
    editor.get_by_label("Название").fill(title)
    editor.get_by_label("Описание").fill(description)
    editor.get_by_label("Статус").select_option("active")
    editor.get_by_role("button", name="Сохранить", exact=True).click()

    opener = page.get_by_role("button", name=f"Открыть проект «{title}»")
    row = page.get_by_role("row").filter(has=opener)
    expect(row).to_be_visible()
    project_id = row.get_attribute("id")
    project_url = url + "/projects#" + project_id
    project_api = url + "/api/projects/" + project_id.removeprefix("project-")
    opener.click()
    card = page.locator("#project-detail")
    expect(card).to_contain_text(description)
    expect(card.get_by_role("button", name="В архив", exact=True)).to_have_count(0)

    card.get_by_label("Название задачи").fill(task)
    card.get_by_label("Приоритет новой задачи").select_option("high")
    card.get_by_role("button", name="Добавить", exact=True).click()
    expect(card.get_by_text(task, exact=True)).to_be_visible()
    expect(card.get_by_label(f"Приоритет задачи «{task}»")).to_have_value("high")

    page.goto(url + "/#planning")
    page.get_by_role("button", name="Событие", exact=True).click()
    event_form = page.get_by_role("dialog", name="Новое событие")
    date = event_form.get_by_label("Дата").input_value()
    event_form.get_by_label("Название").fill(event)
    event_form.get_by_label("Время").fill("15:00")
    event_form.get_by_role("button", name="Сохранить", exact=True).click()
    expect(page.get_by_role("button", name=event, exact=False)).to_be_visible()

    page.goto(project_url)
    expect(card.get_by_text(task, exact=True)).to_be_visible()
    card.get_by_role("button", name="Завершить", exact=True).click()
    expect(card.get_by_text("Задачи: 1 из 1", exact=True)).to_be_visible()
    expect(card.locator(".completed-time")).to_be_visible()
    completed_title = "Работы за неделю · итоги"
    card.get_by_role("button", name="Изменить", exact=True).click()
    editor = page.get_by_role("dialog", name="Редактировать проект")
    editor.get_by_label("Название").fill(completed_title)
    editor.get_by_label("Статус").select_option("done")
    editor.get_by_role("button", name="Сохранить", exact=True).click()
    expect(card.get_by_role("heading", name=completed_title, exact=True)).to_be_visible()
    if evidence:
        page.screenshot(path=evidence / "course-project-completed.png", animations="disabled")

    backend.stop()
    backend.start()
    page.goto(url)
    expect(done_counter).to_have_text(str(initial_done + 1))
    saved = page.request.get(project_api).json()
    assert (saved["title"], saved["status"], saved["tasks"][0]["done"]) == (completed_title, "done", 1)
    assert saved["tasks"][0]["completed_at"]
    assert any((item["title"], item["event_date"], item["event_time"]) == (event, date, "15:00")
               for item in page.request.get(url + "/api/events").json())

    page.goto(project_url)
    expect(card.locator(".completed-time")).to_be_visible()
    card.get_by_role("button", name="В архив", exact=True).click()
    expect(page.locator("#" + project_id)).to_have_count(0)
    card.get_by_role("button", name="Закрыть", exact=True).click()
    page.get_by_role("button", name="Архив", exact=True).click()
    page.get_by_role("button", name=f"Открыть проект «{completed_title}»").click()
    expect(card.get_by_role("heading", name=completed_title, exact=True)).to_be_visible()
    expect(card.locator(".completed-time")).to_be_visible()
    assert page.request.get(project_api).json()["archived"] == 1
    print("Проекты: задача, событие, завершение и метрика, сохранность после перезапуска и архив.")




def mail_import_checks(browser, url):
    from verify_security import email_bytes

    page = browser.new_page(viewport={"width": 390, "height": 844})
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    page.goto(url + "/#inbox/mail")
    opener = page.get_by_role("button", name="Импорт .eml", exact=True)
    title = "Письмо для проверки"
    for _ in range(2):
        opener.click()
        panel = page.get_by_role("dialog", name="Импорт письма")
        panel.get_by_label("Файл письма").set_input_files({
            "name": "verification.eml", "mimeType": "message/rfc822",
            "buffer": email_bytes(kind="html"),
        })
        panel.get_by_role("button", name="Импортировать").click()
        expect(panel).not_to_be_visible()
        expect(page.locator(".inbox-entry")).to_have_count(1)
    page.get_by_role("button", name=title, exact=False).click()
    mail = page.get_by_role("dialog", name=title)
    expect(mail.get_by_text("Проверь документ завтра.")).to_be_visible()
    expect(mail.get_by_role("button", name="Открыть задачу")).to_be_visible()
    assert all(request.startswith(url) for request in requests), requests
    assert page.evaluate("document.documentElement.scrollWidth") == 390
    page.close()
    print("Почта: загрузка .eml с телефона, повтор без дубля, HTML как обычный текст, задача из письма.")


def projects_volume_checks(browser, url, evidence):
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    projects = url + "/api/projects"
    for index in range(1, 13):
        response = page.request.post(projects, data={"title": f"Проект {index:02} · список", "status": "active"})
        assert response.ok
    project_id = response.json()["id"]
    task_endpoint = f"{projects}/{project_id}/tasks"
    for index in range(1, 51):
        assert page.request.post(task_endpoint, data={"title": f"Задача {index:02}"}).ok

    page.goto(url + "/projects")
    expect(page.get_by_role("heading", name="Сводка по проектам")).to_be_visible()
    if evidence:
        page.screenshot(path=evidence / "projects-summary.png")
    page.get_by_role("button", name="Список проектов", exact=True).click()
    listing = page.locator("#projects")
    expect(listing.get_by_role("row")).to_have_count(11)
    page.get_by_label("Сортировка проектов").select_option("name")
    expect(listing.get_by_role("row").nth(1)).to_contain_text("Проект 01")
    page.get_by_role("button", name="Карточки", exact=True).click()
    expect(listing.get_by_role("article")).to_have_count(10)
    page.get_by_role("button", name="Таблица", exact=True).click()
    page.locator("#project-pages").get_by_role("button", name="Следующая страница").click()
    expect(listing).to_contain_text("Проект 12")
    page.get_by_label("Найти проект").fill("Проект 12")
    open_project = page.get_by_role("button", name="Открыть проект «Проект 12 · список»")
    open_project.click()
    detail = page.locator("#project-detail")
    expect(detail.locator(".tasks li")).to_have_count(10)
    task_pages = detail.get_by_label("Страницы задач")
    for start in range(11, 42, 10):
        task_pages.get_by_role("button", name="Следующая страница").click()
        expect(task_pages).to_contain_text(f"{start}–{start + 9} из 50")
    expect(detail.get_by_text("Задача 50", exact=True)).to_be_visible()
    detail.get_by_label("Найти задачу").fill("задача 42")
    expect(detail.locator(".tasks li")).to_have_count(1)
    if evidence:
        page.screenshot(path=evidence / "projects-tasks.png")
    page.once("dialog", lambda dialog: dialog.accept())
    detail.get_by_role("button", name="Удалить задачу «Задача 42»").click()
    expect(detail.get_by_text("Задачи: 0 из 49")).to_be_visible()
    detail.get_by_role("button", name="Закрыть", exact=True).click()
    page.get_by_role("button", name="Удалённые", exact=True).click()
    page.get_by_role("button", name="Восстановить «Задача 42»").click()
    expect(page.get_by_text("Удалённых записей нет.")).to_be_visible()
    page.get_by_role("button", name="Список проектов", exact=True).click()
    open_project.click()
    expect(detail.get_by_text("Задачи: 0 из 50")).to_be_visible()
    page.once("dialog", lambda dialog: dialog.accept())
    detail.get_by_role("button", name="Удалить проект").click()
    expect(detail).not_to_be_visible()
    page.get_by_role("button", name="Удалённые", exact=True).click()
    page.get_by_role("button", name="Восстановить «Проект 12 · список»").click()
    expect(page.get_by_text("Удалённых записей нет.")).to_be_visible()
    page.get_by_role("button", name="Список проектов", exact=True).click()
    page.set_viewport_size({"width": 390, "height": 844})
    assert page.evaluate("document.documentElement.scrollWidth") == 390
    open_project.click()
    expect(detail.get_by_text("Задачи: 0 из 50")).to_be_visible()
    assert detail.evaluate("node => node.scrollWidth <= node.clientWidth")
    page.close()
    print("Мои проекты: таблица, карточки, сортировка, 50 задач, поиск, удаление и восстановление, мобильный размер.")


def board_and_spaces_checks(page, url):
    page.goto(url)
    ready(page)
    page.get_by_role("button",name="Настроить экран").click()
    expect(page.get_by_role("button",name="Добавить виджет")).to_be_visible()
    page.locator('[data-widget="sources"]').get_by_role("button",name="Убрать").click()
    page.get_by_role("button",name="Отмена",exact=True).click()
    expect(page.locator('[data-widget="sources"]')).to_be_visible()
    page.get_by_role("button",name="Настроить экран").click()
    page.locator('[data-widget="sources"]').get_by_role("button",name="Убрать").click()
    page.get_by_label("Размер · Ритм дня").select_option("medium")
    page.get_by_role("button",name="Выше · Ритм дня").click()
    page.get_by_role("button",name="Сохранить",exact=True).click()
    page.reload()
    ready(page)
    expect(page.locator('[data-widget="sources"]')).to_have_count(0)
    expect(page.locator('[data-widget="progress"]')).to_have_attribute("data-size","medium")
    page.get_by_role("button",name="Настроить экран").click()
    page.get_by_role("button",name="Добавить виджет").click()
    page.locator(".widget-option").filter(has_text="Входящие").get_by_role("button",name="Добавить").click()
    page.locator('[data-widget="progress"] .drag-handle').drag_to(page.locator('[data-widget="tasks"] .widget-title'))
    expect(page.locator("[data-widget]").first).to_have_attribute("data-widget","progress")
    page.get_by_role("button",name="Сбросить",exact=True).click()
    page.get_by_role("button",name="Сохранить",exact=True).click()
    expect(page.locator('[data-widget="sources"]')).to_be_visible()
    page.get_by_role("link",name="Моя жизнь",exact=True).click()
    page.get_by_role("button",name="Добавить пространство").click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_label("Название").fill("Проверка пространства")
    dialog.get_by_label("Подразделы по одному на строку").fill("Первый\nВторой")
    dialog.get_by_label("Закрепить в меню").check()
    dialog.get_by_role("button",name="Сохранить").click()
    space = page.locator(".space-card").filter(has_text="Проверка пространства")
    expect(space).to_be_visible()
    space.get_by_role("button",name="Настроить").click()
    dialog.get_by_label("Скрыть пространство").check()
    dialog.get_by_role("button",name="Сохранить").click()
    expect(space).to_have_count(0)
    page.get_by_role("button",name="Показать скрытые").click()
    space.get_by_role("button",name="Вернуть").click()
    expect(space.get_by_role("link",name="Открыть")).to_be_visible()
    page.goto(url)
    ready(page)
    page.get_by_role("button",name="Проектные",exact=True).click()
    projected = page.locator(".task-row").filter(has_text="Проверить документы")
    projected.get_by_role("checkbox").click()
    expect(projected.get_by_role("checkbox")).to_be_checked()
    expect(projected.get_by_role("checkbox")).to_be_disabled()
    projects = page.request.get(url + "/api/projects").json()
    assert any(task["title"] == "Проверить документы" and task["done"]
               for project in projects for task in project["tasks"])
    page.locator(".project-item a").first.click()
    expect(page.get_by_role("heading",name="Список проектов",exact=True)).to_be_visible()
    expect(page.locator("#project-detail")).to_be_visible()
    page.locator("#project-detail").get_by_role("button", name="Закрыть", exact=True).click()
    page.get_by_role("link",name="Personal OS",exact=False).click()
    ready(page)
    expect(page.get_by_role("heading",name="Мой день",exact=True)).to_be_visible()
    print("Доска: каталог, отмена, размер, перестановка кнопкой и перетаскиванием, сохранение, сброс. Пространства: добавление, закрепление, скрытие, возврат. Связь со старой доской.")


def volume_checks(browser, base):
    page = browser.new_page(viewport={"width":1366,"height":768})
    page.goto(base)
    long_title = "Очень длинное русскоязычное название для проверки читаемости " * 2
    for target in (0,5,20,100):
        saved = page.request.get(base+"/api/personal-tasks").json()
        for i in range(len(saved),target):
            response = page.request.post(base+"/api/personal-tasks", data={"id":str(uuid4()),"title":f"{i} {long_title}"})
            assert response.status == 201
        page.reload()
        ready(page)
        expect(page.locator(".task-row")).to_have_count(target)
        width = page.evaluate("document.documentElement.scrollWidth")
        assert width == 1366, width
    page.close()
    print("Список задач: 0, 5, 20 и 100 записей с длинными названиями; горизонтального переполнения нет.")


def header_checks(browser, url, evidence=None):
    page = browser.new_page(viewport={"width":1440,"height":900})
    page.goto(url)
    ready(page)
    study = page.get_by_role("link",name="Учёба",exact=True)
    expect(study).to_have_text("Учёба")
    page.get_by_role("button",name="Свернуть навигацию").click()
    study.hover()
    tip = page.get_by_role("tooltip")
    expect(tip).to_be_visible()
    expect(tip).to_contain_text("Учёба, курсы и навыки")
    if evidence:
        page.screenshot(path=evidence/"after-sidebar-tooltip.png")
    page.keyboard.press("Escape")
    expect(tip).not_to_be_visible()
    page.get_by_role("link",name="Главная",exact=True).focus()
    for _ in range(5):
        page.keyboard.press("Tab")
    expect(study).to_be_focused()
    expect(tip).to_be_visible()
    page.reload()
    ready(page)
    expand = page.get_by_role("button",name="Развернуть навигацию")
    expect(expand).to_have_attribute("aria-expanded","false")
    expand.click()
    expect(study.locator("span").last).to_be_visible()

    assistant = page.get_by_role("button",name="Помощник",exact=True)
    assistant.click()
    dialog = page.get_by_role("dialog",name="Помощник")
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("button",name="Задачи на сегодня",exact=False)).to_be_visible()
    expect(dialog.get_by_role("heading",name="Ближайшее событие")).to_be_visible()
    if evidence:
        page.screenshot(path=evidence/"after-assistant.png",animations="disabled")
    page.keyboard.press("Escape")
    expect(assistant).to_be_focused()
    assistant.click()
    dialog.get_by_role("button",name="Задачи на сегодня",exact=False).click()
    expect(page.get_by_role("heading",name="Планирование",exact=True)).to_be_visible()
    expect(page.get_by_role("button",name="Сегодня",exact=True)).to_have_attribute("aria-pressed","true")
    page.goto(url)
    page.set_viewport_size({"width":736,"height":800})
    assert page.evaluate("document.documentElement.scrollWidth") == 736
    page.close()

    clock_page = browser.new_page(timezone_id="Asia/Kolkata")
    clock_page.clock.install(time=datetime(2027,1,13,6,29,45,tzinfo=timezone.utc))
    clock_page.clock.pause_at(datetime(2027,1,13,6,29,50,tzinfo=timezone.utc))
    row_id = str(uuid4())
    endpoint = url+"/api/personal-tasks"
    created = clock_page.request.post(endpoint,data={"id":row_id,"title":"Данные графика","due_date":"2027-01-13"})
    assert created.status == 201
    try:
        clock_page.goto(url)
        ready(clock_page)
        expect(clock_page.locator("#hero-time")).to_have_text("11:59")
        expect(clock_page.locator("#hero-offset")).to_have_text("UTC+05:30")
        expect(clock_page.get_by_role("img",name="13 янв.: 0 из 1 задач выполнено")).to_be_visible()
        clock_page.locator(".task-row").filter(has_text="Данные графика").get_by_role("checkbox").click()
        expect(clock_page.get_by_role("img",name="13 янв.: 1 из 1 задач выполнено")).to_be_visible()
        clock_page.clock.run_for(12000)
        expect(clock_page.locator("#hero-time")).to_have_text("12:00")
    finally:
        clock_page.request.delete(f"{endpoint}/{row_id}",data={})
        clock_page.close()
    print("Шапка: короткие названия, подсказки при наведении и фокусе, сворачивание, местные часы, живые данные графика, помощник и переход к задачам.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Необязательный путь к локальному Chromium")
    parser.add_argument("--evidence", type=Path)
    args = parser.parse_args()
    if args.evidence:
        args.evidence.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        demo = Backend(Path(tmp)/"demo.db")
        empty = Backend(Path(tmp)/"volume.db")
        try:
            url = demo.start(seed=True)
            viewport_checks(browser,url,args.evidence)
            header_checks(browser,url,args.evidence)
            page = browser.new_page(viewport={"width":1440,"height":900})
            board_and_spaces_checks(page,url)
            calendar_checks(browser,url,args.evidence)
            task_and_event_checks(page,url,demo,args.evidence)
            project_workflow_checks(page,url,demo,args.evidence)
            volume_url = empty.start()
            volume_checks(browser,volume_url)
            projects_volume_checks(browser,volume_url,args.evidence)
            mail_import_checks(browser,volume_url)
        finally:
            demo.stop()
            empty.stop()
            browser.close()


if __name__ == "__main__":
    main()
