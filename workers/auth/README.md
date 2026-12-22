# JobTeens authentication Worker

This Worker serves the login API at `https://auth.jobteens.co.uk/auth`. It exchanges password or verified Auth0 social-login credentials and issues an eight-hour, signed, HttpOnly cookie shared by the JobTeens subdomains.

## Deploy

1. Add `jobteens.co.uk` to the Cloudflare account and configure the `auth.jobteens.co.uk` custom domain for this Worker.
2. In the Auth0 application, enable the `Username-Password-Authentication` password-realm grant. Keep the application as a public client; do not add a client secret to this Worker.
3. From the repository root, authenticate Wrangler, set a private signing secret, and deploy:

   ```sh
   npx wrangler login
   npx wrangler secret put SESSION_SECRET --config workers/auth/wrangler.toml
   npx wrangler deploy --config workers/auth/wrangler.toml
   ```

   Use a randomly generated secret with at least 32 characters. Keep it private and do not commit it.
4. Configure a Cloudflare rate-limiting rule for `POST /auth/login` to limit repeated password attempts.

The site calls this Worker from the main, employer, and staff subdomains. Update `allowedOrigins` in `index.mjs` if those site origins change.
