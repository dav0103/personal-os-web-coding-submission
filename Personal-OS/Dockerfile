FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY app.py mail_rules.py mail_import.py ./
COPY static/ ./static/
COPY migrations/ ./migrations/
COPY licenses/ ./licenses/
RUN chmod 644 /app/*.py && chmod -R a+rX /app/static /app/migrations /app/licenses && mkdir -p /app/data && touch /app/data/.volume && chown -R 10001:10001 /app/data

USER 10001:10001
EXPOSE 8765
CMD ["python", "app.py", "--db", "/app/data/personal-os.db", "serve", "--bind", "0.0.0.0", "--port", "8765"]
