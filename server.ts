import "reflect-metadata";
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { createNestBackend } from "./apps/api/src/main.ts";

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === "production";

  const { server: nestExpressApp, shutdown } = await createNestBackend();
  const outerApp = express();
  outerApp.disable("x-powered-by");
  outerApp.set("trust proxy", 1);

  outerApp.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    next();
  });

  outerApp.use((req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/")) {
      return nestExpressApp(req, res, next);
    }
    return next();
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    outerApp.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    outerApp.use(express.static(distDir));
    outerApp.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        return next();
      }
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send("Build output missing. Run npm run build.");
    });
  }

  const httpServer = outerApp.listen(port, "0.0.0.0", () => {
    console.log(
      `RestroOS server running on http://0.0.0.0:${port} (${isProd ? "production" : "development"})`,
    );
  });

  const handleExit = async () => {
    httpServer.close();
    await shutdown();
    process.exit(0);
  };

  process.on("SIGINT", handleExit);
  process.on("SIGTERM", handleExit);
}

startServer().catch((err) => {
  console.error("Failed to start RestroOS server:", err);
  process.exit(1);
});
