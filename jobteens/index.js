const crypto = require("node:crypto");
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");

admin.initializeApp();

const AUTH0_DOMAIN = "dev-yvlegzq228y4jjem.uk.auth0.com";
const AUTH0_CLIENT_ID = "7RVrz4QVQnx5KYvWQgbFgAqpYrgmK19I";
const SESSION_COOKIE = "jt_session";
const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
const allowedOrigins = new Set([
  "https://jobteens.co.uk",
  "https://www.jobteens.co.uk",
  "https://employers.jobteens.co.uk",
  "https://admin.jobteens.co.uk",
]);

function shortenFloats(value) {
  if (Array.isArray(value)) return value.map(shortenFloats);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, shortenFloats(item)])
    );
  }
  if (typeof value === "number" && !Number.isInteger(value) && value % 1 === 0) {
    return Math.trunc(value);
  }
  return value;
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.keys(value).sort().reduce((result, key) => {
      result[key] = sortKeys(value[key]);
      return result;
    }, {});
  }
  return value;
}

exports.diditWebhook = onRequest({ cors: false }, async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  const signature = req.get("x-signature-v2") || "";
  const rawBody = req.rawBody ? req.rawBody.toString("utf8") : "";
  if (!rawBody || !signature) {
    res.status(400).send("Missing payload or cryptographic headers");
    return;
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    res.status(400).send("Invalid JSON payload");
    return;
  }

  const webhookSecret = process.env.DIDIT_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("DIDIT_WEBHOOK_SECRET is not configured");
    res.status(500).send("Internal Configuration Error");
    return;
  }

  const canonical = JSON.stringify(sortKeys(shortenFloats(payload)));
  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(canonical, "utf8")
    .digest("hex");
  const validSignature = signature.length === expectedSignature.length &&
    crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature));

  if (!validSignature) {
    res.status(401).send("bad sig");
    return;
  }

  const timestamp = Number(payload.timestamp);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) {
    res.status(401).send("stale");
    return;
  }

  if (!payload.event_id || typeof payload.vendor_data !== "string") {
    res.status(400).send("Missing event or user identifier");
    return;
  }

  const eventRef = admin.firestore()
    .collection("didit_processed_events")
    .doc(payload.event_id);

  try {
    const alreadyProcessed = await admin.firestore().runTransaction(async (transaction) => {
      const event = await transaction.get(eventRef);
      if (event.exists) return true;
      transaction.set(eventRef, {
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return false;
    });

    if (alreadyProcessed) {
      res.status(200).send("ok");
      return;
    }
  } catch (error) {
    console.error("Didit idempotency check failed:", error);
    res.status(500).send("Locking failure");
    return;
  }

  const claimValue = payload.status === "Approved"
    ? true
    : ["Declined", "Kyc Expired", "Abandoned"].includes(payload.status)
      ? false
      : undefined;

  if (claimValue === undefined) {
    res.status(200).send("ok");
    return;
  }

  try {
    await admin.auth().setCustomUserClaims(payload.vendor_data, { verified: claimValue });
    res.status(200).send("ok");
  } catch (error) {
    console.error("Failed updating Firebase verification claim:", error);
    res.status(500).send("Auth synchronisation module exception thrown");
  }
});

function readSessionCookie(req) {
  const cookies = String(req.headers.cookie || "").split(";");
  const sessionCookie = cookies.map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  return sessionCookie ? sessionCookie.slice(SESSION_COOKIE.length + 1) : "";
}

function sessionDocumentId(sessionId) {
  return crypto.createHash("sha256").update(sessionId).digest("hex");
}

function setSessionCookie(res, sessionId, maxAgeSeconds) {
  res.set(
    "Set-Cookie",
    `${SESSION_COOKIE}=${sessionId}; Max-Age=${maxAgeSeconds}; Domain=.jobteens.co.uk; Path=/; HttpOnly; Secure; SameSite=Lax`
  );
}

function clearSessionCookie(res) {
  setSessionCookie(res, "", 0);
}

function sendJson(res, status, value) {
  res.status(status).set("Cache-Control", "no-store").json(value);
}

exports.authApi = onRequest({ cors: false }, async (req, res) => {
  const origin = req.get("origin");
  if (!origin || !allowedOrigins.has(origin)) {
    sendJson(res, 403, { error: "Origin is not allowed." });
    return;
  }

  res.set("Access-Control-Allow-Origin", origin);
  res.set("Access-Control-Allow-Credentials", "true");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  res.set("Vary", "Origin");
  res.set("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  const route = req.path.replace(/\/+$/, "");
  const sessions = admin.firestore().collection("auth_sessions");

  if (route === "/auth/login" && req.method === "POST") {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof password !== "string" || password.length < 1 || password.length > 1024) {
      sendJson(res, 400, { error: "Enter a valid email address and password." });
      return;
    }

    try {
      const tokenResponse = await fetch(`https://${AUTH0_DOMAIN}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "http://auth0.com/oauth/grant-type/password-realm",
          realm: "Username-Password-Authentication",
          username: email.trim(),
          password,
          client_id: AUTH0_CLIENT_ID,
          scope: "openid profile email",
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!tokenResponse.ok) {
        sendJson(res, 401, { error: "Email or password is incorrect." });
        return;
      }

      const tokens = await tokenResponse.json();
      const userResponse = await fetch(`https://${AUTH0_DOMAIN}/userinfo`, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!userResponse.ok) {
        sendJson(res, 401, { error: "Unable to verify this account. Please try again." });
        return;
      }

      const auth0User = await userResponse.json();
      if (typeof auth0User.sub !== "string") {
        sendJson(res, 401, { error: "Unable to verify this account. Please try again." });
        return;
      }

      const sessionId = crypto.randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + SESSION_LIFETIME_MS;
      const user = {
        sub: auth0User.sub,
        email: typeof auth0User.email === "string" ? auth0User.email : "",
        name: typeof auth0User.name === "string" ? auth0User.name : "",
      };
      await sessions.doc(sessionDocumentId(sessionId)).set({
        user,
        expiresAt: admin.firestore.Timestamp.fromMillis(expiresAt),
      });
      setSessionCookie(res, sessionId, Math.floor(SESSION_LIFETIME_MS / 1000));
      sendJson(res, 200, { user });
    } catch (error) {
      console.error("JobTeens authentication request failed:", error);
      sendJson(res, 503, { error: "Authentication is temporarily unavailable." });
    }
    return;
  }

  if (route === "/auth/session" && req.method === "GET") {
    const sessionId = readSessionCookie(req);
    if (!sessionId) {
      sendJson(res, 401, { error: "Not signed in." });
      return;
    }

    try {
      const sessionRef = sessions.doc(sessionDocumentId(sessionId));
      const snapshot = await sessionRef.get();
      const session = snapshot.data();
      if (!snapshot.exists || !session || session.expiresAt.toMillis() <= Date.now()) {
        if (snapshot.exists) await sessionRef.delete();
        clearSessionCookie(res);
        sendJson(res, 401, { error: "Not signed in." });
        return;
      }

      sendJson(res, 200, { user: session.user });
    } catch (error) {
      console.error("JobTeens session check failed:", error);
      sendJson(res, 503, { error: "Authentication is temporarily unavailable." });
    }
    return;
  }

  if (route === "/auth/logout" && req.method === "POST") {
    const sessionId = readSessionCookie(req);
    try {
      if (sessionId) await sessions.doc(sessionDocumentId(sessionId)).delete();
      clearSessionCookie(res);
      sendJson(res, 200, { success: true });
    } catch (error) {
      console.error("JobTeens logout failed:", error);
      sendJson(res, 503, { error: "Unable to log out right now." });
    }
    return;
  }

  sendJson(res, 404, { error: "Not found." });
});
