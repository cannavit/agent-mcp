FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN --mount=type=secret,id=GH_TOKEN \
    if [ ! -f /run/secrets/GH_TOKEN ]; then echo "ERROR: secret not found"; exit 1; fi && \
    echo "@tredops:registry=https://npm.pkg.github.com" > .npmrc && \
    echo "//npm.pkg.github.com/:_authToken=$(cat /run/secrets/GH_TOKEN)" >> .npmrc && \
    npm install --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN --mount=type=secret,id=GH_TOKEN \
    if [ ! -f /run/secrets/GH_TOKEN ]; then echo "ERROR: secret not found"; exit 1; fi && \
    echo "@tredops:registry=https://npm.pkg.github.com" > .npmrc && \
    echo "//npm.pkg.github.com/:_authToken=$(cat /run/secrets/GH_TOKEN)" >> .npmrc && \
    npm install --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=builder /app/dist ./dist

EXPOSE 5010

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:5010/health || exit 1

USER node

CMD ["npm", "start"]
