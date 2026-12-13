import { handleHealth, sendJson, type HttpReq, type HttpRes } from "./_backend.js";

export default async function handler(req: HttpReq, res: HttpRes): Promise<void> {
  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }
  await handleHealth(req, res);
}
