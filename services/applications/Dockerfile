FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY services/applications ./services/applications
RUN npm install -w @parikshahub/shared -w @parikshahub/applications
RUN npm run build -w @parikshahub/shared
RUN npm run build -w @parikshahub/applications

FROM node:20-alpine
WORKDIR /app
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/packages/shared ./packages/shared
COPY --from=build /repo/services/applications ./services/applications
WORKDIR /app/services/applications
ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "dist/index.js"]