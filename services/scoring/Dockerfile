FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/scoring ./services/scoring
RUN npm install -w @parikshahub/shared -w @parikshahub/scoring
RUN npm run build -w @parikshahub/shared
RUN npm run build -w @parikshahub/scoring

FROM node:20-alpine
WORKDIR /app/services/scoring
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/services/scoring /app/services/scoring
ENV NODE_ENV=production
EXPOSE 3004
CMD ["node", "dist/index.js"]