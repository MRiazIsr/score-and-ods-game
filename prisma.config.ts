import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma 7 no longer reads .env itself.
if (existsSync(".env")) process.loadEnvFile();

export default defineConfig({
    schema: "prisma/schema.prisma",
    // Not `env()`: it throws without the variable, and `prisma generate` runs without one in the Docker build.
    datasource: { url: process.env.DATABASE_URL },
});
