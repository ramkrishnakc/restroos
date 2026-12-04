import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { type NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.ts";
import { stopEmbeddedMongo } from "./database/database.module.ts";

export async function createNestBackend() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ["error", "warn"],
  });
  app.useBodyParser("json", { limit: "5mb" });
  app.useBodyParser("urlencoded", { extended: true, limit: "5mb" });

  const server = app.getHttpAdapter().getInstance();
  server.set("trust proxy", 1);

  await app.init();

  const shutdown = async () => {
    await app.close();
    await stopEmbeddedMongo();
  };

  return { app, server, shutdown };
}
