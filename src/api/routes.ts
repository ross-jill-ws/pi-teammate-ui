import { listTeams, getTeamData, getAgents, getMessages } from "./db";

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
