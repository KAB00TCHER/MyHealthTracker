import "./style.css";

const tg = window.Telegram?.WebApp;
const app = document.querySelector("#app");
let me = null;
let page = "home";
let daily = {};
let dailyEntryDate = "";
let dailyDirty = false;

function suggestedDailyDate() {
  const date = new Date();

  // До 05:00 предлагаем заполнить отчёт за вчера.
  if (date.getHours() < 5) {
    date.setDate(date.getDate() - 1);
  }

  return localDate(date);
}

let historyData = {
  entries: [],
  events: [],
  medicationLogs: []
};
let events = [];
let medicationsData = { medications: [], logs: [] };

let medicationCalendarDate = new Date();
let medicationSelectedDate = "";


const labels = {
  sleep_depth: "Глубина сна", sleep_quality: "Качество сна",
  sleep_hours: "Продолжительность сна, часы", wakeups: "Пробуждения за ночь",
  morning_state: "Состояние после пробуждения", nightmares: "Кошмары",
  anxiety: "Тревога", anxiety_examples: "Как проявлялась тревога",
  anxiety_pattern: "Характер тревоги", mood: "Настроение",
  mood_changes: "Изменения настроения", appetite: "Аппетит",
  health: "Жалобы на здоровье", irritability: "Раздражительность",
  energy: "Силы и энергия", attention: "Внимание и память",
  sleepiness: "Дневная сонливость", extra: "Дополнительные заметки"
};
const sections = [
  { title: "Сон", items: [
    ["sleep_depth","select",["Поверхностный","Средний","Глубокий"]],
    ["sleep_quality","scale"], ["sleep_hours","number"], ["wakeups","number"],
    ["morning_state","select",["Разбитое состояние","Усталость","Нормальное","Бодрое"]],
    ["nightmares","textarea"]
  ]},
  { title: "Тревога", items: [
    ["anxiety","scale"], ["anxiety_examples","textarea"],
    ["anxiety_pattern","select",["Постоянная","Эпизодическая","Не было"]]
  ]},
  { title: "Настроение", items: [["mood","scale"],["mood_changes","textarea"]] },
  { title: "Аппетит и здоровье", items: [
    ["appetite","select",["Снижен","Обычный","Повышен","Отсутствовал"]],
    ["health","textarea"]
  ]},
  { title: "Общее самочувствие", items: [
    ["irritability","scale"], ["energy","scale"],
    ["attention","select",["Хорошее","Обычное","Сниженное","Сильно затруднено"]],
    ["sleepiness","select",["Нет","Небольшая","Умеренная","Сильная"]],
    ["extra","textarea"]
  ]}
];

function localDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Init-Data": tg.initData,
      ...(options.headers || {})
    }
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || "Ошибка запроса");
  return result;
}
function nav() {
  const items = [
    ["home","Главная"],
    ["daily","Анкета"],
    ["events","Отметки"],
    ["history","История"],
    ...(me.role === "user" ? [["medications","Лекарства"]] : []),
    ...(me.role === "admin" ? [["admin","Обзор"]] : [])
  ];

  return `<nav>${items.map(([id,title]) =>
    `<button class="${page === id ? "active" : ""}" data-page="${id}">${title}</button>`
  ).join("")}</nav>`;
}
function shell(content) {
  app.innerHTML = `
    <main class="wrap">
      <header class="top">
        <div><div class="eyebrow">ДНЕВНИК САМОЧУВСТВИЯ</div>
          <h1>${me.role === "admin" ? "Панель наблюдения" : `Здравствуйте, ${escapeHtml(me.firstName)}`}</h1>
          <p class="muted">${new Date().toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"})}</p>
        </div>
        <span class="role">${me.role === "admin" ? "Администратор · просмотр" : "Личный дневник"}</span>
      </header>
      ${nav()}
      <section class="content">${content}</section>
      <footer>Записи помогают отслеживать самочувствие и не являются медицинским диагнозом.</footer>
    </main>`;
  // Навигация работает и для вкладок, и для кнопок/карточек внутри страницы.
  app.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => go(button.dataset.page));
  });
}
async function go(nextPage) {
  page = nextPage;
  try {
    if (nextPage === "daily") {
  dailyEntryDate = suggestedDailyDate();

  const result = await api(`/api/daily?date=${dailyEntryDate}`);
  daily = result.entry?.answers || {};
  renderDaily();

    } else if (nextPage === "events") {
      const result = await api("/api/events");
      events = result.events || [];
      renderEvents();
    } else if (nextPage === "history" || nextPage === "admin") {
      const result = await api("/api/history");
      historyData = result;
      renderHistory(nextPage === "admin");
          } else if (nextPage === "medications") {
      const result = await api("/api/medications");
      medicationsData = result;
      renderMedications();
    } else renderHome();
  } catch (error) {
    shell(`<div class="notice error">Не удалось загрузить данные: ${escapeHtml(error.message)}. Проверь настройки и обнови приложение.</div>`);
  }
}
function renderHome() {
  const todayEntry = historyData.entries?.find(e => e.entry_date === localDate());

  shell(`
    <section class="hero">
      <div class="eyebrow">СЕГОДНЯ</div>
      <h2>${new Date().toLocaleDateString("ru-RU",{day:"numeric",month:"long"})}</h2>
      <p>Вечерняя анкета фиксирует общее впечатление о дне. Быстрые отметки сохраняются отдельно и имеют собственное время.</p>
      ${me.role === "user" ? `<button class="primary" data-page="daily">${todayEntry ? "Изменить анкету за сегодня" : "Заполнить анкету"}</button>` : ""}
    </section>

    <div class="cards">
      ${me.role === "user" ? `
        <button class="tile" data-page="events">
          <strong>Быстрая отметка</strong>
          <span>Записать эпизод в течение дня</span>
        </button>

        <button class="tile" data-page="medications">
          <strong>Лекарства</strong>
          <span>Расписание и напоминания о приёме</span>
        </button>
      ` : ""}

      <button class="tile" data-page="history">
        <strong>История</strong>
        <span>Ежедневные анкеты и отдельные события</span>
      </button>
    </div>

    <div class="notice">Можно пропускать любые вопросы. Не нужно подгонять ответы под ожидаемую картину — фиксируй то, что действительно было.</div>

    ${me.role === "admin" ? `<div class="notice">Режим администратора: доступен просмотр записей. Создавать или изменять записи Леры из этого аккаунта нельзя.</div>` : ""}
  `);
}
function renderField([key,type,options]) {
  const value = daily[key] ?? "";
  let input = "";
  if (type === "scale") {
    const n = value === "" ? 5 : Number(value);
    input = `<div class="scale"><span>0</span><input type="range" min="0" max="10" value="${n}" data-key="${key}"><b data-value="${key}">${value === "" ? "Не указано" : `${n}/10`}</b><span>10</span></div>`;
  } else if (type === "select") {
    input = `<select data-key="${key}"><option value="">Не указано</option>${options.map(option =>
      `<option value="${escapeHtml(option)}" ${value === option ? "selected" : ""}>${escapeHtml(option)}</option>`
    ).join("")}</select>`;
  } else if (type === "textarea") {
    input = `<textarea data-key="${key}" rows="3" maxlength="3000" placeholder="Можно оставить пустым">${escapeHtml(value)}</textarea>`;
  } else {
    input = `<input data-key="${key}" type="number" min="0" max="${key === "sleep_hours" ? "24" : "30"}" step="0.5" value="${escapeHtml(value)}">`;
  }
  return `<label class="field"><span>${labels[key]}</span>${input}</label>`;
}
function renderDaily() {
  const dateTitle = new Date(
    `${dailyEntryDate}T12:00:00`
  ).toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  dailyDirty = false;

  shell(`
    <div class="pagehead">
      <h2>Ежедневная анкета</h2>
      <p class="muted">
        Отчёт за ${dateTitle}.
        Оценки 0–10 — субъективные, где 0 означает отсутствие
        или минимальную выраженность, а 10 — максимальную.
      </p>
    </div>

    <article class="panel">
      <label class="field">
        <span>За какой день заполняем отчёт?</span>
        <input
          id="dailyDate"
          type="date"
          value="${dailyEntryDate}"
          max="${localDate()}"
        >
        <small class="muted">
          Можно выбрать предыдущую дату, если заполняешь анкету позже.
        </small>
      </label>
    </article>

    ${sections.map(section => `
      <article class="panel">
        <h3>${section.title}</h3>
        ${section.items.map(renderField).join("")}
      </article>
    `).join("")}

    <button class="primary full" id="saveDaily">
      Сохранить запись
    </button>
    <p id="saveMessage" class="muted"></p>
  `);

  // Выбор даты отчёта.
  document.querySelector("#dailyDate").addEventListener("change", async event => {
    const newDate = event.target.value;

    if (!newDate || newDate === dailyEntryDate) return;

    if (dailyDirty && !confirm(
      "Есть несохранённые ответы. При смене даты они будут потеряны. Продолжить?"
    )) {
      renderDaily();
      return;
    }

    dailyEntryDate = newDate;
    dailyDirty = false;

    try {
      const result = await api(`/api/daily?date=${dailyEntryDate}`);
      daily = result.entry?.answers || {};
      renderDaily();
    } catch (error) {
      document.querySelector("#saveMessage").textContent =
        `Не удалось загрузить запись: ${error.message}`;
    }
  });

  // Изменение ответов.
  app.querySelectorAll("[data-key]").forEach(element => {
    const update = () => {
      daily[element.dataset.key] =
        element.type === "range"
          ? Number(element.value)
          : element.value;

      dailyDirty = true;

      const output = app.querySelector(
        `[data-value="${element.dataset.key}"]`
      );

      if (output) {
        output.textContent = `${element.value}/10`;
      }
    };

    element.addEventListener("input", update);
    element.addEventListener("change", update);
  });

  // Сохранение отчёта именно за выбранную дату.
  document.querySelector("#saveDaily").addEventListener("click", async event => {
    const button = event.currentTarget;
    const message = document.querySelector("#saveMessage");

    button.disabled = true;
    message.textContent = "Сохраняем…";

    try {
      await api("/api/daily", {
        method: "POST",
        body: JSON.stringify({
          date: dailyEntryDate,
          answers: daily
        })
      });

      dailyDirty = false;
      message.textContent =
        `Запись за ${dateTitle} сохранена. Её можно изменить позже.`;
    } catch (error) {
      message.textContent =
        `Не удалось сохранить: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });
}
function renderEvents() {
  const names = { anxiety:"Тревога", mood:"Настроение", energy:"Энергия", irritability:"Раздражительность", other:"Другое" };
  shell(`
    <div class="pagehead"><h2>Быстрая отметка</h2><p class="muted">Фиксируй отдельные эпизоды по мере необходимости. Это не средняя оценка за день.</p></div>
    ${me.role === "user" ? `<article class="panel">
      <label class="field"><span>Что отмечаем</span><select id="eventType">${Object.entries(names).map(([v,n])=>`<option value="${v}">${n}</option>`).join("")}</select></label>
      <label class="field"><span>Выраженность: <b id="eventValue">5</b>/10</span><input id="eventScale" type="range" min="0" max="10" value="5"></label>
      <label class="field"><span>Комментарий (необязательно)</span><textarea id="eventNote" rows="3" maxlength="2000" placeholder="Контекст, обстоятельства, ощущения"></textarea></label>
      <button class="primary full" id="saveEvent">Сохранить отметку</button><p id="eventMessage" class="muted"></p>
    </article>` : ""}
    <h3>Последние события</h3>
    ${events.length ? events.map(event => `<article class="event"><b>${names[event.event_type] || "Событие"} · ${event.value ?? "—"}/10</b><p>${escapeHtml(event.note)}</p><small>${new Date(event.occurred_at).toLocaleString("ru-RU")}</small></article>`).join("") : `<div class="notice">Отметок пока нет.</div>`}
  `);
  const scale = document.querySelector("#eventScale");
  if (scale) {
    scale.addEventListener("input", () => document.querySelector("#eventValue").textContent = scale.value);
    document.querySelector("#saveEvent").addEventListener("click", async event => {
      const button = event.currentTarget;
      const message = document.querySelector("#eventMessage");
      button.disabled = true;
      try {
        await api("/api/events", { method:"POST", body:JSON.stringify({
          event_type:document.querySelector("#eventType").value,
          value:Number(scale.value),
          note:document.querySelector("#eventNote").value,
          occurred_at:new Date().toISOString()
        })});
        await go("events");
      } catch (error) {
        message.textContent = `Не удалось сохранить: ${error.message}`;
        button.disabled = false;
      }
    });
  }
}
function answerList(answers) {
  return Object.entries(answers || {})
    .filter(([,value]) => value !== "" && value !== null && value !== undefined)
    .map(([key,value]) => `<p><b>${escapeHtml(labels[key] || key)}:</b> ${escapeHtml(value)}</p>`).join("") || "<p>Ответы не заполнены.</p>";
}
function renderHistory(adminMode = false) {
  const entries = historyData.entries || [];
  const eventRows = historyData.events || [];

  // По умолчанию — предыдущая завершённая календарная неделя.
  const today = new Date();
  const thisMonday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  thisMonday.setDate(
    thisMonday.getDate() - ((thisMonday.getDay() + 6) % 7)
  );

  const defaultTo = new Date(thisMonday);
  defaultTo.setDate(defaultTo.getDate() - 1);

  const defaultFrom = new Date(defaultTo);
  defaultFrom.setDate(defaultFrom.getDate() - 6);

  const defaultFromKey = localDate(defaultFrom);
  const defaultToKey = localDate(defaultTo);
  const todayKey = localDate();

  shell(`
    <div class="pagehead"><h2>${adminMode ? "Записи Леры" : "История"}</h2><p class="muted">Ежедневные анкеты и внутридневные события показаны раздельно.</p></div>
    <div class="history-section"><h3>Ежедневные анкеты</h3>
      ${entries.length ? entries.map(entry => `<details class="history"><summary><b>${new Date(entry.entry_date+"T12:00:00").toLocaleDateString("ru-RU",{weekday:"short",day:"numeric",month:"long",year:"numeric"})}</b><span>Открыть</span></summary><div class="answers">${answerList(entry.answers)}</div></details>`).join("") : `<div class="notice">Ежедневных записей пока нет.</div>`}
    </div>
    <div class="history-section"><h3>Отметки в течение дня</h3>
      ${eventRows.length ? eventRows.map(event => `<article class="event"><b>${({anxiety:"Тревога",mood:"Настроение",energy:"Энергия",irritability:"Раздражительность",other:"Другое"})[event.event_type] || "Событие"} · ${event.value ?? "—"}/10</b><p>${escapeHtml(event.note)}</p><small>${new Date(event.occurred_at).toLocaleString("ru-RU")}</small></article>`).join("") : `<div class="notice">Внутридневных отметок пока нет.</div>`}
    </div>
        <article class="panel">
      <h3>Сформировать отчёт</h3>
      <p class="muted">
        Выбери любой период. В отчёт попадут ежедневные анкеты
        и внутридневные события за указанные даты.
      </p>

      <div class="report-range">
        <label class="field">
          <span>Начало периода</span>
          <input
            type="date"
            id="reportFrom"
            value="${defaultFromKey}"
            max="${todayKey}"
          >
        </label>

        <label class="field">
          <span>Конец периода</span>
          <input
            type="date"
            id="reportTo"
            value="${defaultToKey}"
            max="${todayKey}"
          >
        </label>
      </div>

      <button class="primary full" id="generateReport">
        Сформировать отчёт
      </button>
    </article>
  `);
    document.querySelector("#generateReport").addEventListener("click", () => {
    const from = document.querySelector("#reportFrom").value;
    const to = document.querySelector("#reportTo").value;

    if (!from || !to) {
      alert("Выбери обе даты.");
      return;
    }

    if (from > to) {
      alert("Начало периода не может быть позже его окончания.");
      return;
    }

    if (to > localDate()) {
      alert("Нельзя выбрать будущую дату.");
      return;
    }

    renderWeeklyReport(from, to);
  });
}


function renderWeeklyReport(from, to) {
  const entries = (historyData.entries || [])
    .filter(entry => entry.entry_date >= from && entry.entry_date <= to)
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date));

  const eventsInPeriod = (historyData.events || [])
    .filter(event => {
      const date = localDate(new Date(event.occurred_at));
      return date >= from && date <= to;
    })
    .sort((a, b) =>
      new Date(a.occurred_at) - new Date(b.occurred_at)
    );

  const medicationLogs = (historyData.medicationLogs || [])
    .filter(log => {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: log.timezone || "Europe/Moscow",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(new Date(log.scheduled_for));

      const get = type =>
        parts.find(part => part.type === type)?.value;

      const date =
        `${get("year")}-${get("month")}-${get("day")}`;

      return date >= from && date <= to;
    })
    .sort((a, b) =>
      new Date(a.scheduled_for) - new Date(b.scheduled_for)
    );

  function medicationDateKey(log) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: log.timezone || "Europe/Moscow",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date(log.scheduled_for));

    const get = type =>
      parts.find(part => part.type === type)?.value;

    return `${get("year")}-${get("month")}-${get("day")}`;
  }

  function medicationStatus(log) {
    if (log.status === "taken") return "Принято";
    if (log.status === "skipped") return "Не принято";

    if (new Date(log.scheduled_for).getTime() <= Date.now()) {
      return "Нет отметки";
    }

    return "Ожидает";
  }


  const names = {
    anxiety: "Тревога",
    mood: "Настроение",
    energy: "Энергия",
    irritability: "Раздражительность",
    other: "Другое"
  };

  const noteKeys = [
    "nightmares",
    "anxiety_examples",
    "mood_changes",
    "health",
    "extra"
  ];

  const formatDate = date => new Date(
    `${date}T12:00:00`
  ).toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  // Собираем все даты, за которые есть анкета или отметки.
  const dayKeys = [...new Set([
    ...entries.map(entry => entry.entry_date),
    ...eventsInPeriod.map(event =>
      localDate(new Date(event.occurred_at))
    ),
    ...medicationLogs.map(medicationDateKey)
  ])].sort();

  const daysHtml = dayKeys.map(date => {
    const entry = entries.find(item => item.entry_date === date);
    const answers = entry?.answers || {};

    const dayEvents = eventsInPeriod.filter(event =>
      localDate(new Date(event.occurred_at)) === date
    );

        const dayMedicationLogs = medicationLogs.filter(
      log => medicationDateKey(log) === date
    );

    const shortAnswers = Object.entries(answers).filter(
      ([key, value]) =>
        !noteKeys.includes(key) &&
        value !== "" &&
        value !== null &&
        value !== undefined
    );

    const dayNotes = Object.entries(answers).filter(
      ([key, value]) =>
        noteKeys.includes(key) &&
        String(value ?? "").trim() !== ""
    );

    return `
      <section class="report-day">
        <h2>${formatDate(date)}</h2>

                <div class="report-medications">
          <h3>Принимаемая терапия</h3>

          ${dayMedicationLogs.length
            ? dayMedicationLogs.map(log => {
                const time = new Date(
                  log.scheduled_for
                ).toLocaleTimeString("ru-RU", {
                  timeZone: log.timezone || "Europe/Moscow",
                  hour: "2-digit",
                  minute: "2-digit"
                });

                const dosage = log.dosage
                  ? escapeHtml(log.dosage)
                  : "Дозировка не зафиксирована";

                return `
                  <article class="report-medication">
                    <div>
                      <b>${escapeHtml(log.medication_name)}</b>
                      <span>${dosage}</span>
                    </div>
                    <div>
                      <span>${time}</span>
                      <span>${medicationStatus(log)}</span>
                    </div>
                  </article>
                `;
              }).join("")
            : `<p class="report-empty">Запланированных приёмов нет.</p>`
          }
        </div>

        <div class="report-answers">
          ${shortAnswers.length
            ? shortAnswers.map(([key, value]) => `
<div class="report-answer">
  <b>${escapeHtml(labels[key] || key)}:</b>
  ${escapeHtml(value)}${["anxiety", "mood", "irritability", "energy"].includes(key) ? "/10" : ""}
</div>
              `).join("")
            : `<p class="report-empty">Нет заполненных ответов анкеты.</p>`
          }
        </div>

        ${dayEvents.length ? `
          <div class="report-events">
            <h3>Отметки в течение дня</h3>
            ${dayEvents.map(event => {
              const time = new Date(event.occurred_at).toLocaleTimeString(
                "ru-RU",
                { hour: "2-digit", minute: "2-digit" }
              );

              return `
                <article class="report-event">
                  <div>
                    <b>${names[event.event_type] || "Событие"} · ${event.value ?? "—"}/10</b>
                    <span>${time}</span>
                  </div>
                  ${String(event.note || "").trim()
                    ? `<p>${escapeHtml(event.note)}</p>`
                    : ""}
                </article>
              `;
            }).join("")}
          </div>
        ` : ""}

        ${dayNotes.length ? `
          <div class="report-day-notes">
            <h3>Заметки за день</h3>
            ${dayNotes.map(([key, value]) => `
              <article class="report-note">
                <b>${escapeHtml(labels[key] || key)}</b>
                <p>${escapeHtml(value)}</p>
              </article>
            `).join("")}
          </div>
        ` : ""}
      </section>
    `;
  }).join("");

  const html = `
    <div class="print-report">
      <header class="report-cover">
        <h1>Отчёт о самочувствии</h1>
        <p>Период: ${formatDate(from)} — ${formatDate(to)}</p>
        <p>Дней с записями: ${dayKeys.length}</p>
      </header>

      ${daysHtml || "<p>За выбранный период записей нет.</p>"}


    </div>

<div class="report-actions">
<button class="primary full" id="downloadReportPDF">
  Отправить PDF в чат с ботом
</button>

  <button class="secondary full" id="printReportNow">
    Печать
  </button>

  <button class="secondary full" id="backToHistory">
    Вернуться к истории
  </button>
</div>
  `;

  shell(html);




document.querySelector("#downloadReportPDF").addEventListener(
  "click",
  async () => {
    const button = document.querySelector("#downloadReportPDF");
    const report = document.querySelector(".print-report");

    if (!window.html2pdf) {
      alert("Не удалось загрузить генератор PDF.");
      return;
    }

    button.disabled = true;
    button.textContent = "Подготовка PDF...";

    try {
      const formatFileDate = date =>
        new Date(`${date}T12:00:00`).toLocaleDateString("ru-RU", {
          day: "numeric",
          month: "long",
          year: "numeric"
        });

      const fileName =
        `Отчёт о самочувствии — ${formatFileDate(from)} — ${formatFileDate(to)}.pdf`;

      const options = {
        margin: [10, 10, 10, 10],

        image: {
          type: "jpeg",
          quality: 0.98
        },

        html2canvas: {
          scale: 2,
          useCORS: true,
          backgroundColor: "#ffffff",
          scrollY: 0,
          windowWidth: report.scrollWidth
        },

        jsPDF: {
          unit: "mm",
          format: "a4",
          orientation: "portrait",
          compress: true
        },
pagebreak: {
  mode: [],
  before: [".report-day + .report-day"]
}
      };

      const blob = await window.html2pdf()
        .set(options)
        .from(report)
        .outputPdf("blob");

      button.textContent = "Отправка в Telegram...";

      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
          resolve(reader.result.split(",")[1]);
        };

        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      await api("/api/report-pdf", {
        method: "POST",
        body: JSON.stringify({
          fileName,
          pdfBase64: base64
        })
      });

      if (tg?.showAlert) {
        tg.showAlert(
          "PDF отправлен в чат с ботом. Его можно сохранить или переслать."
        );
      } else {
        alert("PDF отправлен в чат с ботом.");
      }

    } catch (error) {
      console.error("Ошибка создания PDF:", error);
      alert("Не удалось создать или отправить PDF: " + error.message);

    } finally {
      button.disabled = false;
      button.textContent = "Отправить PDF в чат с ботом";
    }
  }
);




document.querySelector("#printReportNow").addEventListener(
  "click",
  () => window.print()
);

  document.querySelector("#backToHistory").addEventListener(
    "click",
    () => go("history")
  );
}



function renderMedications() {
  const medications = medicationsData.medications || [];
  const logs = medicationsData.logs || [];

  const pad = value => String(value).padStart(2, "0");

  // Для общего календаря используем часовой пояс первого препарата.
  const calendarTimezone =
    medications[0]?.timezone || "Europe/Moscow";

  function dateKeyInZone(value, timezone = calendarTimezone) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date(value));

    const get = type => parts.find(p => p.type === type)?.value;

    return `${get("year")}-${get("month")}-${get("day")}`;
  }

  function dateFromKey(key) {
    return new Date(`${key}T12:00:00`);
  }

  function monthKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  }

  function statusOf(log) {
    if (log.status === "taken") return "taken";
    if (log.status === "skipped") return "skipped";

    if (
      log.snoozed_until &&
      new Date(log.snoozed_until).getTime() > Date.now()
    ) {
      return "waiting";
    }

    if (new Date(log.scheduled_for).getTime() <= Date.now()) {
      return "unconfirmed";
    }

    return "waiting";
  }

  const statusNames = {
    taken: "Принято",
    skipped: "Не принято",
    waiting: "Ожидает",
    unconfirmed: "Нет отметки"
  };

  const statusClasses = {
    taken: "taken",
    skipped: "skipped",
    waiting: "waiting",
    unconfirmed: "unconfirmed"
  };

  const todayKey = dateKeyInZone(new Date());

  if (!medicationSelectedDate) {
    medicationSelectedDate = todayKey;
  }

  const selectedDate = dateFromKey(medicationSelectedDate);

  if (
    monthKey(medicationCalendarDate) !==
    monthKey(selectedDate)
  ) {
    medicationCalendarDate = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      1,
      12
    );
  }

  const year = medicationCalendarDate.getFullYear();
  const month = medicationCalendarDate.getMonth();
  const currentMonthKey = monthKey(medicationCalendarDate);

  const monthTitle = medicationCalendarDate.toLocaleDateString(
    "ru-RU",
    { month: "long", year: "numeric" }
  );

  const firstDay = new Date(year, month, 1, 12);
  const offset = (firstDay.getDay() + 6) % 7;

  const calendarDays = Array.from({ length: 42 }, (_, i) =>
    new Date(year, month, 1 - offset + i, 12)
  );

  const logsForMonth = logs.filter(log =>
    dateKeyInZone(log.scheduled_for) === currentMonthKey
  );

  const selectedLogs = logs
    .filter(log =>
      dateKeyInZone(log.scheduled_for) === medicationSelectedDate
    )
    .sort((a, b) =>
      new Date(a.scheduled_for) - new Date(b.scheduled_for)
    );

  function countStatuses(items) {
    const result = {
      taken: 0,
      skipped: 0,
      waiting: 0,
      unconfirmed: 0
    };

    items.forEach(log => {
      result[statusOf(log)]++;
    });

    return result;
  }

  const monthStats = countStatuses(logsForMonth);

  const selectedDateObj = dateFromKey(medicationSelectedDate);
  const weekStart = new Date(selectedDateObj);
  weekStart.setDate(
    weekStart.getDate() -
    ((weekStart.getDay() + 6) % 7)
  );

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const weekStartKey = localDate(weekStart);
  const weekEndKey = localDate(weekEnd);

  const weekLogs = logs.filter(log => {
    const key = dateKeyInZone(log.scheduled_for);
    return key >= weekStartKey && key <= weekEndKey;
  });

  const weekStats = countStatuses(weekLogs);

  function renderCalendarDay(date) {
    const key = localDate(date);
    const dayLogs = logs.filter(log =>
      dateKeyInZone(log.scheduled_for) === key
    );

    const statuses = [...new Set(dayLogs.map(statusOf))];

    const classes = [
      "med-calendar-day",
      date.getMonth() !== month ? "other-month" : "",
      key === medicationSelectedDate ? "selected" : "",
      key === todayKey ? "today" : ""
    ].filter(Boolean).join(" ");

    return `
      <button
        type="button"
        class="${classes}"
        data-med-day="${key}"
      >
        <span>${date.getDate()}</span>
        <span class="med-calendar-dots">
          ${statuses.map(status => `
            <i class="med-dot ${statusClasses[status]}"></i>
          `).join("")}
        </span>
      </button>
    `;
  }

  function formatLogTime(log) {
    return new Date(log.scheduled_for).toLocaleTimeString(
      "ru-RU",
      {
        timeZone: log.timezone || calendarTimezone,
        hour: "2-digit",
        minute: "2-digit"
      }
    );
  }

  function renderLog(log) {
    const status = statusOf(log);

    const actualTime = log.acted_at
      ? new Date(log.acted_at).toLocaleTimeString("ru-RU", {
          timeZone: log.timezone || calendarTimezone,
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";

    return `
      <article class="med-log-row">
        <div class="med-log-main">
          <div>
            <strong>${escapeHtml(log.medication_name)}</strong>
            <div class="muted">
              Запланировано: ${formatLogTime(log)}
              ${actualTime
                ? ` · Отмечено: ${actualTime}`
                : ""}
            </div>
          </div>

          <span class="med-status ${statusClasses[status]}">
            ${statusNames[status]}
          </span>
        </div>
      </article>
    `;
  }

  const selectedDateTitle = selectedDate.toLocaleDateString(
    "ru-RU",
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    }
  );

  const monthStatsHtml = `
    <div class="med-stats">
      <div class="med-stat">
        <strong>${monthStats.taken}</strong>
        <span>Принято</span>
      </div>
      <div class="med-stat">
        <strong>${monthStats.unconfirmed}</strong>
        <span>Нет отметки</span>
      </div>
      <div class="med-stat">
        <strong>${monthStats.skipped}</strong>
        <span>Не принято</span>
      </div>
    </div>
  `;

  const weekStatsHtml = `
    <div class="med-week-summary">
      <strong>За неделю</strong>
      <span>
        Принято: ${weekStats.taken} ·
        Нет отметки: ${weekStats.unconfirmed} ·
        Не принято: ${weekStats.skipped}
      </span>
    </div>
  `;

  const monthLogsForPrint = logsForMonth
    .slice()
    .sort((a, b) =>
      new Date(a.scheduled_for) - new Date(b.scheduled_for)
    );

  shell(`
    <div class="pagehead">
      <h2>Дневник лекарств</h2>
      <p class="muted">
        История отметок о приёме препаратов.
        Нажатие «Приняла» в Telegram фиксирует фактическое время.
      </p>
    </div>

    <article class="panel">
      <div class="med-calendar-header">
        <button class="secondary" id="medPrevMonth" type="button">‹</button>
        <strong>${escapeHtml(monthTitle)}</strong>
        <button class="secondary" id="medNextMonth" type="button">›</button>
      </div>

      <button class="med-today-button" id="medToday" type="button">
        Перейти к сегодняшнему дню
      </button>

      ${monthStatsHtml}

      <div class="med-calendar">
        ${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
          .map(day => `<div class="med-calendar-weekday">${day}</div>`)
          .join("")}

        ${calendarDays.map(renderCalendarDay).join("")}
      </div>

      <div class="med-legend">
        <span><i class="med-dot taken"></i> Принято</span>
        <span><i class="med-dot unconfirmed"></i> Нет отметки</span>
        <span><i class="med-dot skipped"></i> Не принято</span>
      </div>

      ${weekStatsHtml}
    </article>

    <div class="pagehead">
      <h3>${escapeHtml(selectedDateTitle)}</h3>
      <p class="muted">Записи за выбранный день</p>
    </div>

    ${selectedLogs.length
      ? selectedLogs.map(renderLog).join("")
      : `<div class="notice">
          На эту дату записей о напоминаниях нет.
          Новые записи появляются после наступления запланированного времени.
        </div>`
    }

    <button class="secondary full" id="printMedicationReport" type="button">
      Печать истории за месяц · PDF
    </button>

    <div class="pagehead">
      <h3>Мои препараты</h3>
      <p class="muted">Настройка расписаний и напоминаний.</p>
    </div>

    ${medications.length ? medications.map(m => `
      <article class="panel">
        <div class="medication-head">
          <div>
            <h3>${escapeHtml(m.name)}</h3>
            <p class="muted">
              ${escapeHtml(m.instructions || "Без дополнительных инструкций")}
            </p>
            <p class="medication-dosage">
              <b>Дозировка:</b>
              ${escapeHtml(m.dosage || "Не указана")}
            </p>
          </div>
          <span class="role">${m.active ? "Активно" : "Отключено"}</span>
        </div>

        <p><b>Время:</b> ${m.times.map(escapeHtml).join(", ")}</p>
        <p class="muted">Часовой пояс: ${escapeHtml(m.timezone)}</p>

        <div class="medication-actions">

                  <button class="secondary"
            data-med-dosage="${m.id}">
            Изменить дозировку
          </button>

          <button class="secondary"
            data-med-toggle="${m.id}"
            data-active="${m.active}">
            ${m.active ? "Отключить" : "Включить"}
          </button>

          <button class="secondary"
            data-med-delete="${m.id}">
            Удалить
          </button>
        </div>
      </article>
    `).join("") : `
      <div class="notice">Пока нет добавленных лекарств.</div>
    `}

    <article class="panel">
      <h3>Добавить лекарство</h3>

      <form id="medForm">
        <label class="field">
          <span>Название препарата</span>
          <input id="medName" maxlength="120"
            placeholder="Название лекарства" required>
        </label>

        <label class="field">
          <span>Инструкция (необязательно)</span>
          <textarea id="medInstructions" maxlength="300"
            rows="2" placeholder="Например, после еды"></textarea>
        </label>

                <label class="field">
          <span>Дозировка</span>
          <input
            id="medDosage"
            maxlength="120"
            placeholder="Например, 25 мг"
          >
        </label>

        <label class="field">
          <span>Время приёма</span>
          <input id="medTimes"
            placeholder="09:00, 21:00" required>
          <small class="muted">
            Если приёмов несколько, перечисли время через запятую.
          </small>
        </label>

        <label class="field">
          <span>Часовой пояс</span>
          <select id="medTimezone">
            <option value="Europe/Moscow">Москва</option>
            <option value="Europe/Amsterdam">Амстердам</option>
            <option value="Europe/Berlin">Берлин</option>
            <option value="UTC">UTC</option>
          </select>
        </label>

        <button class="primary full" type="submit">
          Добавить расписание
        </button>
        <p id="medMessage" class="muted"></p>
      </form>
    </article>

    <div class="notice">
      «Нет отметки» означает, что время напоминания прошло,
      но подтверждение приёма не поступило. Это не означает,
      что препарат точно не был принят.
    </div>
  `);

  // Переключение месяца.
  document.querySelector("#medPrevMonth").addEventListener("click", () => {
    medicationCalendarDate = new Date(year, month - 1, 1, 12);
    medicationSelectedDate = localDate(medicationCalendarDate);
    renderMedications();
  });

  document.querySelector("#medNextMonth").addEventListener("click", () => {
    medicationCalendarDate = new Date(year, month + 1, 1, 12);
    medicationSelectedDate = localDate(medicationCalendarDate);
    renderMedications();
  });

  document.querySelector("#medToday").addEventListener("click", () => {
    medicationSelectedDate = todayKey;
    medicationCalendarDate = dateFromKey(todayKey);
    renderMedications();
  });

  // Выбор дня календаря.
  app.querySelectorAll("[data-med-day]").forEach(button => {
    button.addEventListener("click", () => {
      medicationSelectedDate = button.dataset.medDay;
      medicationCalendarDate = dateFromKey(medicationSelectedDate);
      renderMedications();
    });
  });

  // Формирование PDF за выбранный месяц.
  document.querySelector("#printMedicationReport").addEventListener(
    "click",
    () => {
      const rows = monthLogsForPrint.map(log => {
        const status = statusOf(log);
        const date = dateKeyInZone(log.scheduled_for);
        const time = formatLogTime(log);

        const actualTime = log.acted_at
          ? new Date(log.acted_at).toLocaleTimeString("ru-RU", {
              timeZone: log.timezone || calendarTimezone,
              hour: "2-digit",
              minute: "2-digit"
            })
          : "—";

        return `
          <tr>
            <td>${escapeHtml(date)}</td>
            <td>${escapeHtml(time)}</td>
            <td>${escapeHtml(log.medication_name)}</td>
            <td>${escapeHtml(statusNames[status])}</td>
            <td>${escapeHtml(actualTime)}</td>
          </tr>
        `;
      }).join("");

      const html = `
        <!doctype html>
        <html lang="ru">
        <head>
          <meta charset="utf-8">
          <title>Дневник лекарств — ${escapeHtml(monthTitle)}</title>
          <style>
            body{font:14px Arial,sans-serif;color:#222;margin:30px;line-height:1.5}
            h1{font-size:22px}
            table{width:100%;border-collapse:collapse;margin-top:20px}
            th,td{border:1px solid #ddd;padding:9px;text-align:left}
            th{background:#f3f3f3}
            .muted{color:#777;font-size:12px}
            @media print{button{display:none}body{margin:12mm}}
          </style>
        </head>
        <body>
          <h1>Дневник приёма лекарств</h1>
          <p>${escapeHtml(monthTitle)}</p>
          <p class="muted">
            Отчёт содержит только записи, созданные системой напоминаний
            и отметки пользователя. Отсутствие отметки не доказывает
            отсутствие приёма.
          </p>
          <table>
            <thead>
              <tr>
                <th>Дата</th>
                <th>Время</th>
                <th>Препарат</th>
                <th>Статус</th>
                <th>Отмечено</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="5">Записей за месяц нет.</td></tr>`}
            </tbody>
          </table>
          <p class="muted">Документ сформирован из личного дневника.</p>
          <button onclick="window.print()">Печать / Сохранить в PDF</button>
        </body>
        </html>
      `;

      const w = window.open("", "_blank");

      if (!w) {
        alert("Разреши всплывающее окно для формирования PDF.");
        return;
      }

      w.document.open();
      w.document.write(html);
      w.document.close();
    }
  );

  // Добавление препарата.
  document.querySelector("#medForm").addEventListener("submit", async event => {
    event.preventDefault();

    const button = event.currentTarget.querySelector("button[type=submit]");
    const message = document.querySelector("#medMessage");

    const times = document.querySelector("#medTimes").value
      .split(",")
      .map(value => value.trim())
      .filter(Boolean);

    const payload = {
      name: document.querySelector("#medName").value.trim(),
      instructions: document.querySelector("#medInstructions").value.trim(),
      dosage: document.querySelector("#medDosage").value.trim(),
      times,
      timezone: document.querySelector("#medTimezone").value
    };

    button.disabled = true;
    message.textContent = "Сохраняем…";

    try {
      await api("/api/medications", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      await go("medications");
    } catch (error) {
      message.textContent = `Ошибка: ${error.message}`;
      button.disabled = false;
    }
  });



    // Изменение дозировки без пересоздания препарата.
  app.querySelectorAll("[data-med-dosage]").forEach(button => {
    button.addEventListener("click", async () => {
      const medication = medications.find(
        item => item.id === button.dataset.medDosage
      );

      if (!medication) return;

      const dosage = prompt(
        `Новая дозировка для препарата «${medication.name}»:`,
        medication.dosage || ""
      );

      if (dosage === null) return;

      button.disabled = true;

      try {
        await api("/api/medications", {
          method: "PATCH",
          body: JSON.stringify({
            id: medication.id,
            dosage: dosage.trim()
          })
        });

        await go("medications");
      } catch (error) {
        alert(`Не удалось изменить дозировку: ${error.message}`);
        button.disabled = false;
      }
    });
  });

  // Включение и отключение расписания.
  app.querySelectorAll("[data-med-toggle]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;

      try {
        await api("/api/medications", {
          method: "PATCH",
          body: JSON.stringify({
            id: button.dataset.medToggle,
            active: button.dataset.active !== "true"
          })
        });

        await go("medications");
      } catch (error) {
        alert(`Не удалось изменить расписание: ${error.message}`);
        button.disabled = false;
      }
    });
  });

  // Мягкое отключение расписания. История сохраняется.
  app.querySelectorAll("[data-med-delete]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Отключить это расписание?")) return;

      button.disabled = true;

      try {
        await api("/api/medications", {
          method: "DELETE",
          body: JSON.stringify({ id: button.dataset.medDelete })
        });

        await go("medications");
      } catch (error) {
        alert(`Ошибка: ${error.message}`);
        button.disabled = false;
      }
    });
  });
}


async function start() {
  if (!tg?.initData) {
    app.innerHTML = `<div class="screen"><h2>Открой дневник через Telegram</h2><p>Авторизация доступна только внутри Telegram Mini App.</p></div>`;
    return;
  }
  tg.ready(); tg.expand();
  app.innerHTML = `<div class="screen"><p>Проверяем доступ…</p></div>`;
  try {
    const response = await fetch("/api/me", {
      method:"POST",
      headers:{"Content-Type":"application/json","X-Telegram-Init-Data":tg.initData},
      body:"{}"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "AUTHENTICATION_FAILED");
    me = result.user;
    await go("home");
  } catch (error) {
    app.innerHTML = `<div class="screen"><h2>Не удалось открыть дневник</h2><p>${escapeHtml(error.message)}</p></div>`;
  }
}
start();
