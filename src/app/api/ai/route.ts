import { handleAi } from "@/server/ai/handler";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = (request: Request) => handleAi(request);
export const POST = (request: Request) => handleAi(request);
