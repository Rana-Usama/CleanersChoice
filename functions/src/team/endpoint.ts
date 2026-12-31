import * as admin from "firebase-admin";
import {onRequest} from "firebase-functions/v2/https";
import {executeTeamOperation} from "./operations";
import {TeamError} from "./model";

const STATUS: Record<string, number> = {
  "invalid-argument": 400,
  "permission-denied": 403,
  "not-found": 404,
  "resource-exhausted": 429,
};

// Same contract as workSessionOperation: POST, Bearer ID token, {result} or {error: {code, message}}.
export const teamOperation = onRequest({region: "us-central1", cors: false}, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.set("Allow", "POST");
    res.status(405).json({error: {code: "invalid-argument", message: "Use POST."}});
    return;
  }
  const match = /^Bearer (.+)$/.exec(req.get("Authorization") || "");
  if (!match) {
    res.status(401).json({error: {code: "unauthenticated", message: "Please sign in again."}});
    return;
  }
  let uid: string;
  let callerEmail: string | null;
  try {
    const token = await admin.auth().verifyIdToken(match[1], true);
    uid = token.uid;
    callerEmail = token.email ?? null;
  } catch {
    res.status(401).json({error: {
      code: "unauthenticated", message: "Your sign-in has expired. Please sign in again.",
    }});
    return;
  }
  try {
    const result = await executeTeamOperation(admin.firestore(), uid, req.body, {callerEmail});
    res.status(200).json({result});
  } catch (error) {
    if (error instanceof TeamError) {
      res.status(STATUS[error.code] ?? 409).json({error: {code: error.code, message: error.message}});
    } else {
      console.error("Team operation failed", error);
      res.status(500).json({error: {code: "internal", message: "Could not update your team. Try again."}});
    }
  }
});
