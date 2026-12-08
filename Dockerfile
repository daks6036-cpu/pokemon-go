# ---------- build stage: compile the React frontend ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm --prefix frontend ci
COPY frontend ./frontend
RUN npm --prefix frontend run build

# ---------- runtime stage: Node API + built frontend ----------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix server ci --omit=dev
COPY server ./server
COPY --from=build /app/frontend/dist ./frontend/dist
EXPOSE 3000
CMD ["npm", "--prefix", "server", "start"]
