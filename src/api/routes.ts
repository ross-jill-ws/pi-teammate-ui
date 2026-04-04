import { listTeams, getTeamData, getAgents, getMessages } from "./db";
import { existsSync } from "fs";

export function handleApiTeams(): Response {
  return Response.json(listTeams());
}

export function handleApiTeamData(req: Request): Response {
  const url = new URL(req.url);
  const team = url.searchParams.get("team");
  if (!team) return Response.json({ error: "team param required" }, { status: 400 });
  try {
    return Response.json(getTeamData(team));
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function handleApiFileContent(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const filePath = url.searchParams.get("path");
  if (!filePath) return Response.json({ error: "path param required" }, { status: 400 });
  try {
    if (!existsSync(filePath)) {
      return Response.json({ error: "File not found", path: filePath }, { status: 404 });
    }
    const file = Bun.file(filePath);
    const size = file.size;
    // Limit to 500KB
    if (size > 500 * 1024) {
      const partial = await file.slice(0, 500 * 1024).text();
      return Response.json({ path: filePath, size, truncated: true, content: partial });
    }
    const content = await file.text();
    return Response.json({ path: filePath, size, truncated: false, content });
  } catch (e: any) {
    return Response.json({ error: e.message, path: filePath }, { status: 500 });
  }
}
