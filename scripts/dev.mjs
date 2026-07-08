import { spawn } from "node:child_process";
import http from "node:http";

const isWindows = process.platform === "win32";
const command = (name) => (isWindows ? `${name}.cmd` : name);
const devServerUrl = "http://127.0.0.1:5173";

function waitForServer(url, timeoutMs = 30000) {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const attempt = () => {
      const request = http.get(url, () => resolve());
      request.on("error", () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

const vite = spawn(command("vite"), ["--host", "127.0.0.1"], {
  stdio: "inherit",
  shell: isWindows
});

try {
  await waitForServer(devServerUrl);
} catch (error) {
  vite.kill();
  throw error;
}

const electron = spawn(command("electron"), ["."], {
  stdio: "inherit",
  shell: isWindows,
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: devServerUrl
  }
});

function shutdown() {
  electron.kill();
  vite.kill();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

electron.on("exit", (code) => {
  vite.kill();
  process.exit(code ?? 0);
});

