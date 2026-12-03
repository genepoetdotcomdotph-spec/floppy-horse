# For Railway, Fly.io or any host that runs containers.
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=3000 DB_PATH=/data/leaderboard.db
EXPOSE 3000
CMD ["node", "server/index.js"]
