import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { type NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module.ts";
import { sanitizeObjectInPlace } from "./common/security.ts";
import { stopEmbeddedMongo } from "./database/database.module.ts";

export async function createNestBackend() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["error", "warn"],
  });
  app.useBodyParser("json", { limit: "5mb" });
  app.useBodyParser("urlencoded", { extended: true, limit: "5mb" });

  const server = app.getHttpAdapter().getInstance();
  server.disable("x-powered-by");
  server.set("trust proxy", 1);

  server.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    if (req.body && typeof req.body === "object") {
      sanitizeObjectInPlace(req.body);
    }
    if (req.query && typeof req.query === "object") {
      sanitizeObjectInPlace(req.query);
    }
    if (req.params && typeof req.params === "object") {
      sanitizeObjectInPlace(req.params);
    }
    next();
  });

  await app.init();

  const shutdown = async () => {
    await app.close();
    await stopEmbeddedMongo();
  };

  return { app, server, shutdown };
}
