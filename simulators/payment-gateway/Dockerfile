FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* tsconfig.base.json ./
COPY simulators/payment-gateway ./simulators/payment-gateway
RUN npm install -w @parikshahub/payment-sim
RUN npm run build -w @parikshahub/payment-sim

FROM node:20-alpine
WORKDIR /app/simulators/payment-gateway
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/simulators/payment-gateway /app/simulators/payment-gateway
EXPOSE 3101
CMD ["node", "dist/index.js"]