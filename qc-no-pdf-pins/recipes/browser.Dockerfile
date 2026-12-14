FROM mcr.microsoft.com/playwright@sha256:bc6ab0d6d44ff4826e4cb8c1e6d801e185bfc42bb0753f8e2a30efc70db054c7
USER root
WORKDIR /app
ENV CI=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY frontend/package.json ./frontend/package.json
RUN npm install --global --no-audit --no-fund pnpm@12.8.1 \
 && test "$(pnpm --version)" = 12.8.1 \
 && pnpm install --frozen-lockfile --filter frontend \
 && test "$(node -p 'require("./frontend/node_modules/@playwright/test/package.json").version')" = 1.63.0
WORKDIR /app/frontend
USER pwuser
