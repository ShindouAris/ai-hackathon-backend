import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import "dotenv/config";
import { aiModule } from "./module/ai";

const PORT = Number(process.env.PORT ?? 3001);

const app = new Elysia()
  .use(
    cors({
      origin: true,
      credentials: true,
    })
  )
  .get("/", () => ({
    name: "GalaxyLearn AI Backend",
    version: "1.0.0",
    endpoints: ["/ai/question", "/ai/explain", "/ai/hint", "/ai/chat"],
  }))
  .get("/health", () => ({ ok: true, ts: Date.now() }))
  .use(aiModule)
  .listen(PORT);

console.log(
  `🚀 GalaxyLearn AI Backend running at http://${app.server?.hostname}:${app.server?.port}`
);
