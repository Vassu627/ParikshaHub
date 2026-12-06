FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/ingest ./services/ingest
RUN npm install -w @parikshahub/shared -w @parikshahub/ingest
RUN npm run build -w @parikshahub/shared
RUN npm run build -w @parikshahub/ingest

FROM node:20-alpine
WORKDIR /app/services/ingest
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/services/ingest /app/services/ingest
ENV NODE_ENV=production
EXPOSE 3003
CMD ["node", "dist/index.js"]