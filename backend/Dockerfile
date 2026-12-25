# Agape API image: Django + gunicorn. Railway builds this automatically when it
# finds it (service root directory: backend/); Render and any Docker host work too.
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Dependencies first, so a code-only change reuses this layer.
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# Admin CSS/JS, hashed for WhiteNoise. DEBUG=True only for this build step:
# collecting static files needs no production secrets, and none are baked in.
RUN DEBUG=True DJANGO_ENV_FILE=/nonexistent python manage.py collectstatic --noinput \
 && useradd --system --uid 10001 --no-create-home app

USER app
EXPOSE 8000
CMD ["sh", "docker-entrypoint.sh"]
