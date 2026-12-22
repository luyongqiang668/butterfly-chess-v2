FROM node:22-alpine

WORKDIR /app

# Copy package manifests first for layer caching
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

# Copy project source and build H5 + MiniGame + Node 22 Server bundle
COPY . .
RUN npm run build && mkdir -p /app/server/data

ENV NODE_ENV=production
ENV PORT=3200
ENV HOST=0.0.0.0
ENV DB_PATH=/app/server/data/butterfly_chess.sqlite

EXPOSE 3200

VOLUME ["/app/server/data"]

CMD ["node", "dist/server/index.mjs"]
