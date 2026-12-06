FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY workers/notifications ./workers/notifications
RUN npm install -w @parikshahub/shared -w @parikshahub/worker-notifications
RUN npm run build -w @parikshahub/shared
RUN npm run build -w @parikshahub/worker-notifications

FROM node:20-alpine
WORKDIR /app/workers/notifications
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/workers/notifications /app/workers/notifications
CMD ["node", "dist/index.js"]