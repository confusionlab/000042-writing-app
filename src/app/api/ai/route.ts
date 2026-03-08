import { NextResponse } from "next/server";

import { runServerAiTask } from "@/lib/ai/engine";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { payload: unknown; task: unknown };
    const result = await runServerAiTask(body.task, body.payload);

    return NextResponse.json(result);
  } catch (error) {
    return new NextResponse(
      error instanceof Error ? error.message : "AI route failed.",
      { status: 400 },
    );
  }
}
