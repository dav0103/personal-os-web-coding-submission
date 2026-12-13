const $ = (selector) => document.querySelector(selector)
const dialog = $('dialog'),
  form = $('form'),
  fields = form.elements
const key = 'personal-os-v1'
let items = JSON.parse(localStorage.getItem(key) || '[]')
let day = new Date(),
  mode = 'today',
  selected = null,
  editing
const iso = (date) => date.toLocaleDateString('sv-SE')
const format = (date, options) => date.toLocaleDateString('ru', options)
const shift = (n) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + n, 12)
const projectName = (id) => items.find((x) => x.id === id)?.title
const task = 'Задача',
  eventKind = 'Событие',
  project = 'Проект'

function element(parent, tag, text, action) {
  const node = document.createElement(tag)
  node.textContent = text
  if (action) node.onclick = action
  parent.append(node)
  return node
}
function show(next, id = null) {
  mode = next
  selected = id
  render()
}
$('#today').onclick = () => {
  day = new Date()
  show('today')
}
$('#all').onclick = () => show('all')
$('#projects').onclick = () => show('projects')
$('#add').onclick = () => edit(mode === 'projects' ? project : task)
$('#cancel').onclick = () => dialog.close()

function render() {
  const daily = mode === 'today'
  const list = items
    .filter((x) =>
      daily ? x.date === iso(day) : selected ? x.project === selected : true,
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const tasks = list.filter((x) => x.kind === task)
  for (const button of document.querySelectorAll('nav button')) {
    button.classList.toggle(
      'active',
      button.id === (selected ? 'projects' : mode),
    )
  }
  $('h1').textContent = daily
    ? iso(day) === iso(new Date())
      ? 'Сегодня'
      : format(day, { day: 'numeric', month: 'long' })
    : selected
      ? projectName(selected)
      : $('#' + mode).textContent
  $('#subtitle').textContent =
    mode === 'projects'
      ? 'Проектов: ' + items.filter((x) => x.kind === project).length
      : (daily
          ? format(day, { weekday: 'long', day: 'numeric', month: 'long' }) +
            ' · '
          : '') +
        'Выполнено ' +
        tasks.filter((x) => x.done).length +
        ' из ' +
        tasks.length
  const week = $('#week')
  week.hidden = !daily
  week.replaceChildren()
  function move(n) {
    day = shift(n)
    render()
  }
  element(week, 'button', '‹', () => move(-7)).ariaLabel = 'Предыдущая неделя'
  for (let i = 0; i < 7; i++) {
    const offset = i - ((day.getDay() + 6) % 7)
    const date = shift(offset)
    const b = element(week, 'button', '', () => move(offset))
    element(b, 'small', format(date, { weekday: 'short' }))
    b.append(date.getDate())
    if (!offset) b.className = 'active'
  }
  element(week, 'button', '›', () => move(7)).ariaLabel = 'Следующая неделя'
  const content = $('#content')
  content.replaceChildren()
  for (const kind of mode === 'projects' ? [project] : [task, eventKind]) {
    const rows = list.filter((x) => x.kind === kind)
    const card = element(content, 'article', '')
    const heading = element(
      card,
      'h2',
      kind === task ? 'Задачи' : kind === project ? 'Мои проекты' : 'События',
    )
    element(heading, 'span', rows.length)
    element(heading, 'button', '＋', () => edit(kind)).ariaLabel =
      'Добавить · ' + kind
    if (!rows.length)
      element(
        card,
        'p',
        kind === task
          ? 'Задач пока нет'
          : kind === project
            ? 'Создайте первый проект'
            : 'Нет запланированных событий',
      )
    for (const x of rows) {
      const row = element(card, 'div', '')
      row.className = 'row'
      if (kind === task) {
        const check = element(row, 'input', '')
        check.type = 'checkbox'
        check.checked = x.done
        check.ariaLabel = x.title
        check.onchange = () =>
          save(items.map((y) => (y === x ? { ...x, done: check.checked } : y)))
      }
      if (kind === eventKind) element(row, 'time', x.time)
      const title = element(row, 'button', x.title, () =>
        kind === project ? show('detail', x.id) : edit(kind, x),
      )
      if (kind === project) {
        element(row, 'button', 'Изменить', () => edit(kind, x))
      } else {
        const details = [
          !daily && x.date.split('-').reverse().join('.'),
          kind === task && x.time,
          projectName(x.project),
        ].filter(Boolean)
        if (details.length) element(title, 'small', details.join(' · '))
      }
    }
  }
}
function updateFields() {
  const isProject = fields.kind.value === project
  $('fieldset').hidden = $('fieldset').disabled = isProject
  fields.time.required = fields.kind.value === eventKind
}
fields.kind.onchange = updateFields
function edit(kind, x) {
  editing = x
  form.reset()
  $('dialog h2').textContent = x ? 'Изменить запись' : 'Добавить'
  $('#remove').hidden = !x
  fields.kind.disabled = !!x
  fields.kind.value = kind
  fields.title.value = x?.title || ''
  fields.date.value = x?.date || iso(day)
  fields.time.value = x?.time || ''
  fields.project.replaceChildren(new Option('Без проекта', ''))
  for (const p of items.filter((y) => y.kind === project))
    fields.project.add(new Option(p.title, p.id))
  fields.project.value = x?.project || selected || ''
  updateFields()
  dialog.showModal()
}
function save(next) {
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    alert('Не удалось сохранить данные в браузере')
    render()
    return false
  }
  items = next
  render()
  return true
}
form.onsubmit = (e) => {
  e.preventDefault()
  const kind = fields.kind.value
  const entry = {
    id: editing?.id || crypto.randomUUID(),
    kind,
    title: fields.title.value.trim(),
  }
  if (kind !== project)
    Object.assign(entry, {
      date: fields.date.value,
      time: fields.time.value,
      project: fields.project.value,
      done: editing?.done || false,
    })
  if (
    save(
      editing
        ? items.map((x) => (x === editing ? entry : x))
        : [...items, entry],
    )
  ) {
    dialog.close()
    if (kind === project) show('projects')
    else if (mode === 'today' || mode === 'projects') {
      day = new Date(entry.date + 'T12:00')
      show('today')
    } else if (selected && entry.project !== selected) show('all')
  }
}
$('#remove').onclick = () => {
  if (
    confirm(
      editing.kind === project
        ? 'Удалить проект? Задачи и события сохранятся.'
        : 'Удалить запись?',
    )
  ) {
    if (
      save(
        items
          .filter((x) => x !== editing)
          .map((x) => (x.project === editing.id ? { ...x, project: '' } : x)),
      )
    )
      dialog.close()
  }
}
render()
