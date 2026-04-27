import { z } from "zod";

/**
 * Validación zod de envs en arranque del proceso server.
 * Si una crítica falla, el proceso se cae con mensaje claro.
 * Las "críticas" son las que romperían el cableado del kit.
 */
const schema = z.object({
  // Anthropic
  ANTHROPIC_API_KEY: z.string().min(1, "Falta ANTHROPIC_API_KEY (cerebro principal)").optional().or(z.literal("")),
  ANTHROPIC_MODEL_PRIMARY: z.string().default("claude-sonnet-4-6"),
  ANTHROPIC_MODEL_FAST: z.string().default("claude-haiku-4-5-20251001"),

  // OpenAI / OpenRouter
  APP_OPENAI_API_KEY: z.string().optional().or(z.literal("")),
  APP_OPENAI_API_KEY_ALT: z.string().optional().or(z.literal("")),
  APP_OPENAI_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  APP_OPENAI_MODEL: z.string().default("google/gemini-2.5-flash"),
  APP_OPENAI_TEMPERATURE: z.coerce.number().default(0.2),
  // z.coerce.boolean() convierte "false" en true (string truthy). Parseamos a mano.
  APP_OPENAI_FALLBACK_ENABLED: z
    .enum(["true", "false", "1", "0"])
    .default("false")
    .transform((v) => v === "true" || v === "1"),

  // Deepgram
  APP_DEEPGRAM_API_KEY: z.string().optional().or(z.literal("")),
  APP_DEEPGRAM_MODEL: z.string().default("nova-2"),
  APP_DEEPGRAM_LANGUAGE: z.string().default("es"),

  // ElevenLabs
  APP_ELEVENLABS_API_KEY: z.string().optional().or(z.literal("")),
  APP_ELEVENLABS_VOICE_ID: z.string().optional().or(z.literal("")),
  APP_ELEVENLABS_MODEL_ID: z.string().default("eleven_turbo_v2_5"),

  // DB (crítico — sin esto la web no arranca)
  DATABASE_URL: z.string().url("DATABASE_URL inválida o vacía"),

  // Agent
  AGENT_URL: z.string().url().default("http://localhost:8000"),
  NEXT_PUBLIC_AGENT_URL: z.string().url().default("http://localhost:8000"),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error("\n❌ Variables de entorno inválidas:");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
    }
    console.error("\nRevisa .env contra .env.example.\n");
    throw new Error("Invalid env");
  }
  return parsed.data;
}

export const env = load();

/** Helper: ¿la key X está configurada y lista para usarse? */
export const has = {
  anthropic: () => Boolean(env.ANTHROPIC_API_KEY),
  openai: () => Boolean(env.APP_OPENAI_API_KEY || env.APP_OPENAI_API_KEY_ALT),
  deepgram: () => Boolean(env.APP_DEEPGRAM_API_KEY),
  elevenlabs: () => Boolean(env.APP_ELEVENLABS_API_KEY && env.APP_ELEVENLABS_VOICE_ID),
};
