from base64 import b64encode
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT
STATIC = PROJECT / "static"

def read(name):
    return (STATIC / name).read_text(encoding="utf-8")

def body(name):
    return read(name).split("<body>", 1)[1].split("</body>", 1)[0]

def boot(js):
    assert not re.search(r"</script",js,re.IGNORECASE)
    return '<script>\ndocument.addEventListener("DOMContentLoaded", () => {\n' + js + '\n});\n</script>'

def local_request(js, next_function):
    start = js.index("async function request(")
    end = js.index("\nfunction " + next_function, start) if next_function == "action" else js.index("\nasync function " + next_function, start)
    return js[:start] + 'function request(path, method = "GET", data = {}) {\n  return window.offlineRequest(path,method,data);\n}\n' + js[end:]

seed = {"projects": [], "personalTasks": [], "events": [], "inbox": [], "nextProject": 1, "nextTask": 1}

personal = local_request(read("personal.js"),"loadFeed")
personal = personal.replace('"/projects" + (id ? "#project-" + id : "")', '"#projects" + (id ? "/project-" + id : "")')
personal = personal.replace('"/projects"', '"#projects"').replace('/projects#', '#projects/')
personal = personal.replace('const layoutKey = "personal-os.2.3"', 'const layoutKey = "personal-os-works-layout-v1"')
personal = personal.replace('''  if (panel.open) clearPanel();
  render();
  byId("main").focus({preventScroll:true});''','''  if (panel.open) clearPanel();
  if (window.offlineProjectsRoute()) return;
  render();
  load();
  byId("main").focus({preventScroll:true});''')
personal = personal.replace('applyRail();\nrender();\nload();','applyRail();\nif (!window.offlineProjectsRoute()) render();\nload();')

board = local_request(read("board.js"),"action")
dashboard = read("dashboard.js")

font_data = b64encode((STATIC / "golos.woff").read_bytes()).decode()
icon_data = b64encode((STATIC / "app-icon.svg").read_bytes()).decode()
theme_css = read("theme.css").replace("url(/golos.woff)", "url(data:font/woff;base64," + font_data + ")")
main_css = read("personal.css") + '''
.offline-banner {
  display:flex; justify-content:flex-end; align-items:center; gap:8px;
  padding:6px 18px; color:var(--muted); background:var(--surface); border-bottom:1px solid var(--line);
  font-size:12px
}
.offline-banner button {
  flex:none; border:1px solid var(--line); border-radius:8px; background:var(--surface);
  color:var(--primary); font:inherit; font-weight:650; padding:4px 8px; cursor:pointer
}
@media(max-width:540px) { .offline-banner { padding-inline:10px } }
'''
main_css += (STATIC / "organizer.css").read_text(encoding="utf-8")
personal_body=body("personal.html").replace('/app-icon.svg',"data:image/svg+xml;base64,"+icon_data)
personal_body=personal_body.replace('      <main id="main"', '''      <div class="offline-banner">
        <span id="offline-storage-note" hidden></span>
        <button id="offline-download" type="button">Скачать HTML</button>
      </div>
      <main id="main"''')
project_body=body("index.html").replace('class="personal-home-link" href="/"','class="personal-home-link" href="#home"')
project_body=project_body.replace('/app-icon.svg',"data:image/svg+xml;base64,"+icon_data)
seed_json=json.dumps(seed,ensure_ascii=False,separators=(",",":")).replace("<",r"\u003c")
source_chunks = [
    '<!doctype html>\n<html lang="ru" data-theme="light"><head>',
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Personal OS</title><link rel="icon" href="data:image/svg+xml;base64,' + icon_data + '">',
    '<style>' + theme_css + '</style>',
    '<style id="offline-home-style">' + main_css + '</style>',
    '<style id="offline-project-style" media="not all">' + read("style.css") + '</style></head><body>',
    '<div id="offline-home">' + personal_body + '</div>',
    '<div id="offline-projects" hidden>' + project_body + '</div>',
    '<script type="application/json" id="offline-seed">' + seed_json + '</script>',
    '<script>\n' + (ROOT / "offline" / "store.js").read_text() + '\n</script>',
    boot(read("spaces.js") + "\n" + read("calendar.js") + "\n" + (STATIC / "organizer.js").read_text(encoding="utf-8") + "\n" + personal),
    boot(dashboard + "\n" + board),
    '</body></html>\n',
]
out = ROOT / "demo" / "Personal-OS-Works.html"
out.parent.mkdir(exist_ok=True)
out.write_text("\n".join(source_chunks),encoding="utf-8")
print(out, out.stat().st_size)
