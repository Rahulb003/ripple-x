FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -r -u 10001 ripple
COPY . .
RUN mkdir -p /app/data && chown ripple:ripple /app/data
USER ripple
ENV RIPPLE_DB=/app/data/workspace.sqlite3
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:3000/health',timeout=4)"
CMD ["python","-m","uvicorn","app.server:app","--host","0.0.0.0","--port","3000"]
