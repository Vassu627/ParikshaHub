FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY simulators/whatsapp-vendor ./simulators/whatsapp-vendor
RUN npm install -w @parikshahub/whatsapp-sim
RUN npm run build -w @parikshahub/whatsapp-sim

FROM node:20-alpine
WORKDIR /app/simulators/whatsapp-vendor
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/simulators/whatsapp-vendor /app/simulators/whatsapp-vendor
EXPOSE 3103
CMD ["node", "dist/index.js"]