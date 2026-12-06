FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY workers/admit-cards ./workers/admit-cards
RUN npm install -w @parikshahub/shared -w @parikshahub/worker-admit-cards
RUN npm run build -w @parikshahub/shared
RUN cd workers/admit-cards && npx prisma generate
RUN npm run build -w @parikshahub/worker-admit-cards

FROM node:20-alpine
WORKDIR /app/workers/admit-cards
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/workers/admit-cards /app/workers/admit-cards
ENV DATABASE_URL=postgresql://pariksha:pariksha@postgres:5432/pariksha?schema=allocation
CMD ["node", "dist/index.js"]