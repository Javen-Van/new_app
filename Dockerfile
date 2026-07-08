FROM node:20-bookworm

WORKDIR /app
ENV CI=true
ENV ELECTRON_DISABLE_SANDBOX=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    xvfb \
    libgtk-3-0 \
    libnss3 \
    libasound2 \
    libxss1 \
    libx11-xcb1 \
    libgbm1 \
    libdrm2 \
    libxkbcommon0 \
  && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && pnpm smoke

CMD ["xvfb-run", "-a", "pnpm", "start"]
