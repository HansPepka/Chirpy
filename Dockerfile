FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx tsc

EXPOSE 8080
CMD ["node", "dist/index.js"]
