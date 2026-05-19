// ============================================================
// Курсы валют ЦБ РФ → Google Таблица
// API: https://www.cbr-xml-daily.ru/daily_json.js
// Триггер: пункт меню «Курсы валют → Обновить курсы»
//          + автоматически каждый день в 9:00 (по расписанию)
// ============================================================

const API_URL = "https://www.cbr-xml-daily.ru/daily_json.js";
const SHEET_NAME = "Курсы валют";
const STATUS_CELL = "H1"; // ячейка для статуса последнего запроса
const CURRENCIES = ["USD", "EUR", "CNY", "GBP", "JPY", "CHF", "KZT", "TRY"];

// ------------------------------------------------------------
// Создаём пункт меню при открытии таблицы
// ------------------------------------------------------------
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Курсы валют")
    .addItem("Обновить курсы", "fetchAndWriteRates")
    .addItem("Очистить таблицу", "clearRates")
    .addToUi();
}

// ------------------------------------------------------------
// Основная функция: запрос к API, обработка, запись в таблицу
// ------------------------------------------------------------
function fetchAndWriteRates() {
  const sheet = getOrCreateSheet();
  const statusCell = sheet.getRange(STATUS_CELL);

  // Отмечаем начало выполнения
  statusCell.setValue("⏳ Загрузка...").setFontColor("#888888");

  // 1. Запрос к API
  let raw;
  try {
    const response = UrlFetchApp.fetch(API_URL, { muteHttpExceptions: true });
    const code = response.getResponseCode();

    if (code !== 200) {
      throw new Error("HTTP " + code);
    }

    raw = JSON.parse(response.getContentText());
  } catch (e) {
    // Записываем ошибку в статусную ячейку и выходим
    statusCell
      .setValue("❌ Ошибка запроса: " + e.message)
      .setFontColor("#cc0000");
    return;
  }

  // 2. Проверяем структуру ответа
  if (!raw || !raw.Valute || !raw.Date) {
    statusCell
      .setValue("❌ Неожиданный формат ответа API")
      .setFontColor("#cc0000");
    return;
  }

  // 3. Обрабатываем данные
  const date = new Date(raw.Date);
  const rows = [];

  for (const code of CURRENCIES) {
    const v = raw.Valute[code];
    if (!v) continue;

    const nominal   = v.Nominal;
    const rate      = v.Value;
    const prev      = v.Previous;

    // Курс за 1 единицу валюты
    const ratePerUnit = rate / nominal;
    const prevPerUnit = prev / nominal;

    // Абсолютное и процентное изменение
    const absChange = ratePerUnit - prevPerUnit;
    const pctChange = (absChange / prevPerUnit) * 100;

    // Стрелка тренда
    const trend = absChange > 0 ? "↑" : absChange < 0 ? "↓" : "→";

    rows.push([
      code,                          // A: Код
      v.Name,                        // B: Название
      nominal,                       // C: Номинал
      rate,                          // D: Курс (оригинал)
      ratePerUnit.toFixed(4),        // E: Курс за 1 единицу
      absChange.toFixed(4),          // F: Изм. абс.
      pctChange.toFixed(4) + "%",    // G: Изм. %
      trend                          // H: Тренд
    ]);
  }

  // 4. Записываем заголовки
  writeHeaders(sheet, date);

  // 5. Записываем данные начиная со строки 3
  if (rows.length > 0) {
    sheet.getRange(3, 1, rows.length, 8).setValues(rows);

    // Выравнивание числовых колонок
    sheet.getRange(3, 3, rows.length, 5).setHorizontalAlignment("right");
    sheet.getRange(3, 8, rows.length, 1).setHorizontalAlignment("center");

    // Подсветка: рост — зелёный, падение — красный
    for (let i = 0; i < rows.length; i++) {
      const absVal = parseFloat(rows[i][5]);
      const color  = absVal > 0 ? "#d9ead3" : absVal < 0 ? "#fce8e6" : "#ffffff";
      sheet.getRange(3 + i, 1, 1, 8).setBackground(color);
    }
  }

  // 6. Обновляем статус
  const now = Utilities.formatDate(new Date(), "Europe/Moscow", "dd.MM.yyyy HH:mm");
  statusCell
    .setValue("✅ Обновлено: " + now)
    .setFontColor("#38761d");
}

// ------------------------------------------------------------
// Вспомогательная: записывает заголовки таблицы
// ------------------------------------------------------------
function writeHeaders(sheet, date) {
  // Строка 1 — дата курса
  const dateStr = Utilities.formatDate(date, "Europe/Moscow", "dd.MM.yyyy");
  sheet.getRange("A1").setValue("Курсы ЦБ РФ на " + dateStr)
    .setFontWeight("bold").setFontSize(12);

  // Строка 2 — названия столбцов
  const headers = [
    "Код", "Валюта", "Номинал", "Курс (ЦБ)",
    "Курс за 1 ед.", "Изм. (₽)", "Изм. (%)", "Тренд"
  ];
  const headerRange = sheet.getRange(2, 1, 1, headers.length);
  headerRange
    .setValues([headers])
    .setFontWeight("bold")
    .setBackground("#4a86e8")
    .setFontColor("#ffffff")
    .setHorizontalAlignment("center");

  // Ширина столбцов
  sheet.setColumnWidth(1, 60);
  sheet.setColumnWidth(2, 200);
  sheet.setColumnWidth(3, 80);
  sheet.setColumnWidth(4, 100);
  sheet.setColumnWidth(5, 120);
  sheet.setColumnWidth(6, 90);
  sheet.setColumnWidth(7, 90);
  sheet.setColumnWidth(8, 70);
}

// ------------------------------------------------------------
// Вспомогательная: получает или создаёт лист
// ------------------------------------------------------------
function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  return sheet;
}

// ------------------------------------------------------------
// Очистка таблицы (пункт меню)
// ------------------------------------------------------------
function clearRates() {
  const sheet = getOrCreateSheet();
  sheet.clearContents();
  sheet.clearFormats();
}

// ------------------------------------------------------------
// Установка триггера по расписанию (запустить один раз вручную)
// Создаёт триггер: каждый день в 9:00 по МСК
// ------------------------------------------------------------
function createDailyTrigger() {
  // Удаляем старые триггеры на эту функцию, чтобы не дублировать
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === "fetchAndWriteRates") {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger("fetchAndWriteRates")
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .create();

  SpreadsheetApp.getUi().alert("Триггер установлен: обновление каждый день в 9:00");
}
