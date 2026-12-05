FROM python:3.12-slim
RUN pip install --no-cache-dir "mcp>=1.12,<2" uvicorn
WORKDIR /app
COPY server.py /app/
COPY web /app/web
COPY data-seed /app/data-seed
ENV SHAIKER_DATA=/data
USER 1000:1000
EXPOSE 8000
CMD ["python","server.py"]
