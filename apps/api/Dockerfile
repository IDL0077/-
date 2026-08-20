FROM python:3.12-slim

WORKDIR /app
COPY apps/api/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY apps/api /app
COPY packages /packages
RUN sed -i 's/\r$//' /app/entrypoint.sh && chmod +x /app/entrypoint.sh

ENV PYTHONPATH=/app:/packages
EXPOSE 8000
CMD ["/app/entrypoint.sh"]
