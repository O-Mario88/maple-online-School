FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml ./
COPY maple_intelligence ./maple_intelligence
ENV INTELLIGENCE_HOST=0.0.0.0
ENV INTELLIGENCE_PORT=8091
EXPOSE 8091
CMD ["python3", "-m", "maple_intelligence.server"]
