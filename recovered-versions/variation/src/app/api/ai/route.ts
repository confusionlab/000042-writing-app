import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";

import { api } from "../../../../convex/_generated/api";
import { runServerAiTask } from "@/lib/ai/engine";
import {
  outlineInputSchema,
  refreshLabelsInputSchema,
  reviewInputSchema,
  rewriteInputSchema,
  structureInputSchema,
} from "@/lib/ai/schemas";
import { publicEnv } from "@/lib/env";
import { serverServiceState } from "@/lib/server-env";

async function runConvexAiTask(task: unknown, payload: unknown) {
  const deploymentUrl = publicEnv.NEXT_PUBLIC_CONVEX_URL;

  if (!deploymentUrl) {
    throw new Error("AI is not configured. Add OPENROUTER_API_KEY locally or connect Convex.");
  }

  const client = new ConvexHttpClient(deploymentUrl);

  switch (task) {
    case "outline":
      return client.action(api.ai.generateOutline, outlineInputSchema.parse(payload));
    case "rewriteSelection":
      return client.action(api.ai.rewriteSelection, rewriteInputSchema.parse(payload));
    case "reviewDocument":
      return client.action(api.ai.reviewDocument, reviewInputSchema.parse(payload));
    case "structureDocument":
      return client.action(api.ai.structureDocument, structureInputSchema.parse(payload));
    case "refreshLabels":
      return client.action(api.ai.refreshLabels, refreshLabelsInputSchema.parse(payload));
    default:
      throw new Error("Unknown AI task.");
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { payload: unknown; task: unknown };
    const result = serverServiceState.ai
      ? await runServerAiTask(body.task, body.payload)
      : await runConvexAiTask(body.task, body.payload);

    return NextResponse.json(result);
  } catch (error) {
    return new NextResponse(
      error instanceof Error ? error.message : "AI route failed.",
      { status: 400 },
    );
  }
}
