FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/scoring/prisma ./services/scoring/prisma
COPY workers/scoring ./workers/scoring
RUN npm install -w @parikshahub/shared -w @parikshahub/worker-scoring
RUN npm run build -w @parikshahub/shared
RUN cd services/scoring && npx prisma generate
RUN npm run build -w @parikshahub/worker-scoring

FROM node:20-alpine
WORKDIR /app/workers/scoring
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/services/scoring/prisma /app/services/scoring/prisma
COPY --from=build /repo/services/scoring/generated /app/services/scoring/generated
COPY --from=build /repo/workers/scoring /app/workers/scoring
CMD ["node", "dist/index.js"]