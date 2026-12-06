FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/allocation ./services/allocation
RUN npm install -w @parikshahub/shared -w @parikshahub/allocation
RUN npm run build -w @parikshahub/shared
RUN npm run build -w @parikshahub/allocation

FROM node:20-alpine
WORKDIR /app/services/allocation
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages/shared /app/packages/shared
COPY --from=build /repo/services/allocation /app/services/allocation
ENV NODE_ENV=production
EXPOSE 3002
CMD ["node", "dist/index.js"]