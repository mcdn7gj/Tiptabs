FROM node:22-alpine AS frontend
WORKDIR /app/Tiptabs/Angular/TiptabsJS
COPY Tiptabs/Angular/TiptabsJS/package.json ./package.json
RUN npm install
COPY Tiptabs/Angular/TiptabsJS/ ./
RUN npm run build

FROM python:3.11-slim
ARG APP_COMMIT=unknown
ENV APP_COMMIT=${APP_COMMIT}
LABEL name="tiptabs" description="Currency reference rate converter"
WORKDIR /app
COPY . .
COPY --from=frontend /app/Tiptabs/static/ /app/Tiptabs/static/
RUN pip install --no-cache-dir -e .
EXPOSE 5000
CMD ["tiptabs"]
