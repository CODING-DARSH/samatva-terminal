# EQUORA Google sign-in

Google Identity Services authenticates users. The Worker verifies the Google signature, audience, issuer, expiry and browser nonce. Successful authentication creates an eight-hour, signed, Secure and HttpOnly session cookie. Sign-out clears the browser session cookie. EQUORA uses the Google subject as the identity. It keeps the name in the session to display the account state.

## Configuration

1. In Google Cloud Console, choose the project that should own EQUORA’s authentication. Configure Google Auth Platform branding and audience.
2. Create a Web application OAuth client. Add `https://equora-research.equora-public.workers.dev` as an authorized JavaScript origin if Google accepts that origin for the project. Use an approved custom HTTPS origin if ownership verification requires one. This popup flow has no redirect URI.
3. Configure the public client ID as `GOOGLE_CLIENT_ID` in the Worker. Store a cryptographically random 32-byte value, encoded as 64 hex characters, in the Worker secret `EQUORA_AUTH_KEY`. The Google OAuth client secret is unnecessary for this flow. Keep the Worker secret out of source and chat.
4. With release approval, test on the authorized origin with a Google account enabled for the configured audience. Exercise sign-in, reload and sign-out before inviting users.

The sign-in control appears only when the two Worker settings are present. The existing workspaces remain available to guests. Sign-in does not sync browser-stored workspaces, and this release does not gate research routes or implement a server-side invite list. The local test uses an isolated test signing key. Live Google and production browser checks require a configured project.

[Google Identity Services setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) · [Google ID token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
