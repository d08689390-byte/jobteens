const SESSION_COOKIE = "jt_session";
const SESSION_LIFETIME_SECONDS = 8 * 60 * 60;
const allowedOrigins = new Set([
  "https://jobteens.co.uk",
  "https://www.jobteens.co.uk",
  "https://employers.jobteens.co.uk",
  "https://admin.jobteens.co.uk",
]);
const encoder = new TextEncoder();

function jsonResponse(body, status, origin, extraHeaders = {}) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin",
    ...extraHeaders,
  });
  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

async function getSigningKey(secret) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function createSessionToken(user, secret) {
  const payload = encodeBase64Url(encoder.encode(JSON.stringify({
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS,
  })));
  const key = await getSigningKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function readSessionToken(token, secret) {
  try {
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra) return null;
    const key = await getSigningKey(secret);
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeBase64Url(signature),
      encoder.encode(payload)
    );
    if (!isValid) return null;

    const session = JSON.parse(new TextDecoder().decode(decodeBase64Url(payload)));
    if (typeof session.sub !== "string" || !Number.isFinite(session.exp) ||
        session.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      sub: session.sub,
      email: typeof session.email === "string" ? session.email : "",
      name: typeof session.name === "string" ? session.name : "",
    };
  } catch {
    return null;
  }
}

function getSessionCookie(request) {
  const prefix = `${SESSION_COOKIE}=`;
  const cookie = (request.headers.get("Cookie") || "")
    .split(";")
    .map(value => value.trim())
    .find(value => value.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : "";
}

function sessionCookie(value, maxAge) {
  return `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Domain=jobteens.co.uk; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function isValidEmail(email) {
  return typeof email === "string" && email.length <= 320 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function createUserSession(auth0User, env, origin) {
  if (typeof auth0User.sub !== "string" || auth0User.sub.length > 255) {
    return jsonResponse({ error: "Unable to verify this account. Please try again." }, 502, origin);
  }

  const user = {
    sub: auth0User.sub,
    email: typeof auth0User.email === "string" ? auth0User.email.slice(0, 320) : "",
    name: typeof auth0User.name === "string" ? auth0User.name.slice(0, 200) : "",
  };
  const token = await createSessionToken(user, env.SESSION_SECRET);
  return jsonResponse({ user }, 200, origin, {
    "Set-Cookie": sessionCookie(token, SESSION_LIFETIME_SECONDS),
  });
}

async function getAuth0User(accessToken, env) {
  const userResponse = await fetch(`https://${env.AUTH0_DOMAIN}/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!userResponse.ok) return null;
  return userResponse.json();
}

async function handleLogin(request, env, origin) {
  let credentials;
  try {
    credentials = await request.json();
  } catch {
    return jsonResponse({ error: "Enter a valid email address and password." }, 400, origin);
  }

  const { email, password } = credentials || {};
  if (!isValidEmail(email) || typeof password !== "string" ||
      password.length < 1 || password.length > 1024) {
    return jsonResponse({ error: "Enter a valid email address and password." }, 400, origin);
  }
  if (!env.AUTH0_DOMAIN || !env.AUTH0_CLIENT_ID) {
    console.error("Auth0 Worker variables are not configured.");
    return jsonResponse({ error: "Authentication is temporarily unavailable." }, 503, origin);
  }

  try {
    const tokenResponse = await fetch(`https://${env.AUTH0_DOMAIN}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "http://auth0.com/oauth/grant-type/password-realm",
        realm: "Username-Password-Authentication",
        username: email.trim(),
        password,
        client_id: env.AUTH0_CLIENT_ID,
        scope: "openid profile email",
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!tokenResponse.ok) {
      return jsonResponse({ error: "Email or password is incorrect." }, 401, origin);
    }

    const tokens = await tokenResponse.json();
    if (typeof tokens.access_token !== "string") {
      console.error("Auth0 token response did not contain an access token.");
      return jsonResponse({ error: "Unable to verify this account. Please try again." }, 502, origin);
    }

    const auth0User = await getAuth0User(tokens.access_token, env);
    if (!auth0User) {
      return jsonResponse({ error: "Unable to verify this account. Please try again." }, 502, origin);
    }
    return await createUserSession(auth0User, env, origin);
  } catch (error) {
    console.error("JobTeens authentication request failed:", error);
    return jsonResponse({ error: "Authentication is temporarily unavailable." }, 503, origin);
  }
}

async function handleSocialLogin(request, env, origin) {
  let credentials;
  try {
    credentials = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid authentication response." }, 400, origin);
  }

  const accessToken = credentials?.accessToken;
  if (typeof accessToken !== "string" || accessToken.length < 1 || accessToken.length > 8192) {
    return jsonResponse({ error: "Invalid authentication response." }, 400, origin);
  }
  if (!env.AUTH0_DOMAIN) {
    console.error("Auth0 Worker variables are not configured.");
    return jsonResponse({ error: "Authentication is temporarily unavailable." }, 503, origin);
  }

  try {
    const auth0User = await getAuth0User(accessToken, env);
    if (!auth0User) {
      return jsonResponse({ error: "Unable to verify this account. Please sign in again." }, 401, origin);
    }
    return await createUserSession(auth0User, env, origin);
  } catch (error) {
    console.error("JobTeens social authentication request failed:", error);
    return jsonResponse({ error: "Authentication is temporarily unavailable." }, 503, origin);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (!origin || !allowedOrigins.has(origin)) {
      return jsonResponse({ error: "Origin is not allowed." }, 403, null);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Cache-Control": "no-store",
          "Vary": "Origin",
        },
      });
    }

    if (url.pathname === "/auth/login" && request.method === "POST") {
      if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
        return jsonResponse({ error: "Content-Type must be application/json." }, 415, origin);
      }
      return handleLogin(request, env, origin);
    }

    if (url.pathname === "/auth/social" && request.method === "POST") {
      if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
        return jsonResponse({ error: "Content-Type must be application/json." }, 415, origin);
      }
      return handleSocialLogin(request, env, origin);
    }

    if (url.pathname === "/auth/session" && request.method === "GET") {
      const token = getSessionCookie(request);
      const user = token ? await readSessionToken(token, env.SESSION_SECRET) : null;
      if (!user) {
        return jsonResponse({ error: "Not signed in." }, 401, origin, {
          "Set-Cookie": sessionCookie("", 0),
        });
      }
      return jsonResponse({ user }, 200, origin);
    }

    if (url.pathname === "/auth/logout" && request.method === "POST") {
      return jsonResponse({ success: true }, 200, origin, {
        "Set-Cookie": sessionCookie("", 0),
      });
    }

    if (["/auth/login", "/auth/social", "/auth/session", "/auth/logout"].includes(url.pathname)) {
      return jsonResponse({ error: "Method not allowed." }, 405, origin, {
        Allow: url.pathname === "/auth/session" ? "GET, OPTIONS" : "POST, OPTIONS",
      });
    }

    return jsonResponse({ error: "Not found." }, 404, origin);
  },
};
