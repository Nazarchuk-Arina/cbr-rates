# ── Базовый образ: лёгкий Python 3.12 Alpine ──────────────────────────────────
FROM python:3.12-slim

# Метаданные
LABEL maintainer="cbr-rates-demo"
LABEL description="Скрипт курсов валют ЦБ РФ"

# Рабочая директория внутри контейнера
WORKDIR /app

# Копируем зависимости первыми — слой кешируется при неизменённом requirements.txt
COPY requirements.txt .

# Устанавливаем зависимости (без кеша pip — уменьшаем размер образа)
RUN pip install --no-cache-dir -r requirements.txt

# Копируем исходник
COPY main.py .

# Создаём директорию для выходных файлов (CSV, JSON)
RUN mkdir -p /app/output

# По умолчанию запускаем скрипт
CMD ["python", "main.py"]
