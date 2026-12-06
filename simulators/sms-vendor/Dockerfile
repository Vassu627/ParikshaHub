FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY simulators/sms-vendor ./simulators/sms-vendor
RUN npm install -w @parikshahub/sms-sim
RUN npm run build -w @parikshahub/sms-sim

FROM node:20-alpine
WORKDIR /app/simulators/sms-vendor
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/simulators/sms-vendor /app/simulators/sms-vendor
EXPOSE 3102
CMD ["node", "dist/index.js"]