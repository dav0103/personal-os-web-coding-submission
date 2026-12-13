from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page()
    page.set_default_timeout(2500)
    page.on("pageerror", lambda error: print(error))
    page.goto("http://localhost:8080")
    for width in [1280, 360]:
        page.set_viewport_size({"width":width,"height":800})
        page.click("#projects")
        page.click("#add")
        page.fill("[name=title]", "Тест")
        page.click("footer .primary")
        page.click(".row button:first-child")
        for index in range(2):
            page.locator("article h2 button").nth(index).click()
            page.fill("[name=title]", f"Запись {index}")
            if index:
                page.fill("[name=time]", "12:30")
            page.click("footer .primary")
        page.check(".row input")
        page.reload()
        assert page.is_checked(".row input")
        assert page.inner_text("time") == "12:30"
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        page.click("#week button:last-child")
        assert not page.locator(".row").count()
        page.click("#all")
        page.click("time + button")
        page.fill("[name=title]", "Встреча")
        page.click("footer .primary")
        page.get_by_text("Встреча").click()
        page.once("dialog", lambda d: d.accept())
        page.click("#remove")
        assert page.locator(".row").count()==1
        page.evaluate("localStorage.clear()")
        page.reload()
        print(width, "OK")
