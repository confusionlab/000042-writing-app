import "server-only";

import { z } from "zod";

import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";

type Message = {
  content: string;
  role: "system" | "user";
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
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    body: JSON.stringify({
      messages: [
        {
          content: config.prompt,
          role: "system",
        },
        ...messages,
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

  return config.schema.parse(JSON.parse(rawContent));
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
