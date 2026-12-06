FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY services/gateway ./services/gateway
RUN npm install -w @parikshahub/gateway
RUN npm run build -w @parikshahub/gateway

FROM node:20-alpine
WORKDIR /app/services/gateway
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/services/gateway /app/services/gateway
EXPOSE 3000
CMD ["node", "dist/index.js"]