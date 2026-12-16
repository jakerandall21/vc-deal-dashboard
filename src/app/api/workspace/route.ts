import { handleWorkspace, pilotPath, store } from "../../../server/workspace";

async function workspace(req: Request) {
  const host =
    process.env.VERCEL === "1" && process.env.VERCEL_ENV === "preview"
      ? process.env.ATLAS_PILOT_HOST
      : undefined;
  return handleWorkspace(req, host, store(pilotPath));
}
export { workspace as GET, workspace as POST };
