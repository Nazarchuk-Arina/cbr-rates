"""
Скрипт для получения и анализа курсов валют ЦБ РФ.
API: https://www.cbr-xml-daily.ru/ (неофициальный JSON-прокси ЦБ РФ)
"""

import requests
import json
import csv
import sys
from datetime import datetime

API_URL = "https://www.cbr-xml-daily.ru/daily_json.js"

# Валюты, которые нас интересуют
TARGET_CURRENCIES = ["USD", "EUR", "CNY", "GBP", "JPY", "CHF", "BYR", "KZT", "TRY"]

# Пороги для пометки «сильных» изменений (в процентах)
CHANGE_THRESHOLD_PCT = 0.5


def fetch_rates(url: str) -> dict:
    """Загружает данные с API ЦБ РФ."""
    try:
        response = requests.get(url, timeout=10)
        response.raise_for_status()
    except requests.exceptions.ConnectionError:
        print("❌  Ошибка: не удалось подключиться к API. Проверьте интернет-соединение.")
        sys.exit(1)
    except requests.exceptions.Timeout:
        print("❌  Ошибка: превышено время ожидания ответа от API.")
        sys.exit(1)
    except requests.exceptions.HTTPError as e:
        print(f"❌  HTTP-ошибка: {e}")
        sys.exit(1)

    try:
        data = response.json()
    except ValueError:
        print("❌  Ошибка: не удалось разобрать JSON-ответ от API.")
        sys.exit(1)

    if "Valute" not in data or "Date" not in data:
        print("❌  Ошибка: неожиданный формат ответа API (отсутствуют ключи 'Valute' / 'Date').")
        sys.exit(1)

    return data


def process_rates(data: dict) -> list[dict]:
    """
    Обрабатывает сырые данные:
      - фильтрует только нужные валюты
      - рассчитывает курс за 1 единицу (некоторые валюты котируются за 100/1000 единиц)
      - рассчитывает изменение к предыдущему курсу (абсолютное и процентное)
      - сортирует по убыванию процентного изменения
    """
    valutes = data["Valute"]
    processed = []

    for code in TARGET_CURRENCIES:
        v = valutes.get(code)
        if v is None:
            continue  # валюта не найдена в ответе — пропускаем

        nominal = v.get("Nominal", 1)
        value = v.get("Value")
        previous = v.get("Previous")

        if value is None or previous is None:
            continue  # неполные данные — пропускаем

        # Курс за 1 единицу валюты
        rate_per_unit = round(value / nominal, 4)
        prev_per_unit = round(previous / nominal, 4)

        abs_change = round(rate_per_unit - prev_per_unit, 4)
        pct_change = round((abs_change / prev_per_unit) * 100, 4) if prev_per_unit else 0

        processed.append({
            "code": code,
            "name": v.get("Name", ""),
            "nominal": nominal,
            "rate": value,
            "rate_per_unit": rate_per_unit,
            "prev_rate_per_unit": prev_per_unit,
            "abs_change": abs_change,
            "pct_change": pct_change,
            "trend": "↑" if abs_change > 0 else ("↓" if abs_change < 0 else "→"),
            "alert": abs(pct_change) >= CHANGE_THRESHOLD_PCT,
        })

    # Сортировка: сначала самые сильные изменения (по модулю)
    processed.sort(key=lambda x: abs(x["pct_change"]), reverse=True)
    return processed


def print_report(rates: list[dict], date_str: str) -> None:
    """Выводит красиво отформатированный отчёт в консоль."""
    dt = datetime.fromisoformat(date_str)
    print()
    print("=" * 62)
    print(f"  📊  Курсы валют ЦБ РФ на {dt.strftime('%d.%m.%Y')}")
    print("=" * 62)
    header = f"{'Код':<5} {'Валюта':<22} {'Курс (₽/1)':>11} {'Изм., ₽':>9} {'Изм., %':>9}  "
    print(header)
    print("-" * 62)

    for r in rates:
        alert_mark = " ⚠️ " if r["alert"] else "   "
        line = (
            f"{r['trend']} {r['code']:<4} "
            f"{r['name']:<22} "
            f"{r['rate_per_unit']:>11.4f} "
            f"{r['abs_change']:>+9.4f} "
            f"{r['pct_change']:>+8.4f}%"
            f"{alert_mark}"
        )
        print(line)

    print("-" * 62)

    # Агрегированная статистика
    gains = [r for r in rates if r["abs_change"] > 0]
    losses = [r for r in rates if r["abs_change"] < 0]
    print(f"\n  Валют выросло : {len(gains)}  |  Упало: {len(losses)}")
    if rates:
        best = max(rates, key=lambda x: x["pct_change"])
        worst = min(rates, key=lambda x: x["pct_change"])
        print(f"  Лидер роста   : {best['code']} ({best['pct_change']:+.4f}%)")
        print(f"  Лидер падения : {worst['code']} ({worst['pct_change']:+.4f}%)")
    print(f"\n  ⚠️  — изменение ≥ {CHANGE_THRESHOLD_PCT}% (значимое движение)")
    print("=" * 62)
    print()


def save_csv(rates: list[dict], date_str: str, filepath: str = "rates.csv") -> None:
    """Сохраняет результаты в CSV-файл."""
    fields = ["code", "name", "nominal", "rate", "rate_per_unit",
              "prev_rate_per_unit", "abs_change", "pct_change", "trend", "alert"]
    dt = datetime.fromisoformat(date_str)
    filename = f"rates_{dt.strftime('%Y%m%d')}.csv"

    with open(filename, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for r in rates:
            writer.writerow({k: r[k] for k in fields})

    print(f"  💾  Результаты сохранены в файл: {filename}")


def main():
    print("  🔄  Загружаем данные с API ЦБ РФ...")
    data = fetch_rates(API_URL)

    rates = process_rates(data)

    print_report(rates, data["Date"])
    save_csv(rates, data["Date"])

    # Также сохраняем полный ответ API в JSON для наглядности
    with open("raw_response.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"  💾  Сырой ответ API сохранён в: raw_response.json\n")


if __name__ == "__main__":
    main()
