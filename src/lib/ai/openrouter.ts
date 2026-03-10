import "server-only";

import { z } from "zod";

import { publicEnv } from "@/lib/env";
import {
  buildStructuredOutputRetryMessage,
  formatStructuredOutputError,
  STRUCTURED_OUTPUT_MAX_ATTEMPTS,
} from "@/lib/ai/structured-output";
import { serverEnv } from "@/lib/server-env";

type Message = {
  content: string;
  role: "assistant" | "system" | "user";
};

type TaskConfig<TSchema extends z.ZodType> = {
  name: string;
  prompt: string;
  schema: TSchema;
};

async function callOpenRouter<TSchema extends z.ZodType>(
  config: TaskConfig<TSchema>,
  messages: Message[],
): Promise<z.infer<TSchema>> {
  const conversation = [...messages];

  for (let attempt = 1; attempt <= STRUCTURED_OUTPUT_MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      body: JSON.stringify({
        messages: [
          {
            content: config.prompt,
            role: "system",
          },
          ...conversation,
        ],
        model: serverEnv.OPENROUTER_MODEL,
        response_format: {
          json_schema: {
            name: config.name,
            schema: z.toJSONSchema(config.schema),
            strict: true,
          },
          type: "json_schema",
        },
      }),
      headers: {
        Authorization: `Bearer ${serverEnv.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": publicEnv.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
        "X-Title": serverEnv.OPENROUTER_APP_NAME,
      },
      method: "POST",
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`OpenRouter request failed (${response.status}): ${details}`);
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content;

    if (!rawContent) {
      throw new Error("OpenRouter returned an empty response.");
    }

    try {
      return config.schema.parse(JSON.parse(rawContent));
    } catch (error) {
      if (attempt >= STRUCTURED_OUTPUT_MAX_ATTEMPTS) {
        throw new Error(
          `Structured AI output failed validation after ${STRUCTURED_OUTPUT_MAX_ATTEMPTS} attempts:\n${formatStructuredOutputError(error)}`,
        );
      }

      conversation.push(
        { content: rawContent, role: "assistant" },
        { content: buildStructuredOutputRetryMessage(error, attempt), role: "user" },
      );
    }
  }

  throw new Error("Structured AI output retry loop exited unexpectedly.");
}

export async function callStructuredAi<TSchema extends z.ZodType>(
  config: TaskConfig<TSchema>,
  input: unknown,
) {
  return callOpenRouter(config, [
    {
      content: JSON.stringify(input),
      role: "user",
    },
  ]);
}
