FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/results ./services/results
RUN npm install -w @parikshahub/shared -w @parikshahub/results
RUN npm run build -w @parikshahub/shared
RUN npm run build -w @parikshahub/results

FROM node:20-alpine
WORKDIR /app/services/results
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/services/results /app/services/results
EXPOSE 3005
CMD ["node", "dist/index.js"]