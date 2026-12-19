import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:5173")
});

export const env = envSchema.parse(process.env);

export const parseAllowedOrigins = (rawCorsOrigin = env.CORS_ORIGIN) =>
  String(rawCorsOrigin)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

export const buildCorsOptions = (rawCorsOrigin = env.CORS_ORIGIN) => {
  const allowedOrigins = parseAllowedOrigins(rawCorsOrigin);

  if (allowedOrigins.includes("*")) {
    return {
      origin: "*",
      credentials: false
    };
  }

  return {
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true
  };
};

