import { handleAnalyze, sendJson, type HttpReq, type HttpRes } from "./_backend.js";

export default async function handler(req: HttpReq, res: HttpRes): Promise<void> {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }
  await handleAnalyze(req, res);
}
