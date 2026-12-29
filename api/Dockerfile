# syntax=docker/dockerfile:1

FROM python:3.12-alpine AS test
WORKDIR /app
ENV DJANGO_SETTINGS_MODULE=config.settings
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN python manage.py test lab --verbosity=1

FROM python:3.12-alpine AS runtime
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
ENV PYTHONUNBUFFERED=1
ENV DJANGO_SETTINGS_MODULE=config.settings
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=test /app .
USER app
EXPOSE 8000
# Kubernetes probes hit /healthz and /readyz; for docker run:
# HEALTHCHECK CMD wget -qO- http://127.0.0.1:8000/healthz || exit 1
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2", "--threads", "2", "--access-logfile", "-", "--error-logfile", "-"]