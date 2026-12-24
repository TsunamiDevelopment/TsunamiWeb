# TsunamiWeb passkeys

TsunamiWeb uses Supabase Auth's native passkey APIs. The browser client opts into `auth.experimental.passkey: true`; no WebAuthn credential table or service-role key is used in the browser.

## Supabase dashboard configuration

In **Authentication → Configuration → Passkeys**:

- Enable Passkey Authentication.
- Set **Relying Party Display Name** to `Tsunami Development`.
- Set **Relying Party ID** to `tsunamidev.org`.
- Add the production origin `https://tsunamidev.org`.
- Add `https://www.tsunamidev.org` only if that hostname serves the app.
- Configure localhost separately for development; a single relying-party ID
  cannot cover both `localhost` and `tsunamidev.org`.

The production relying-party ID must be `tsunamidev.org`. Use HTTPS in
production. Passkeys registered on `localhost` are separate from passkeys
registered on `tsunamidev.org` and must be registered again in production.

## Deployment

1. Deploy the application with `@supabase/supabase-js` at version `2.105.0` or later (this repository currently uses `2.120.1`).
2. Apply no database migration for passkeys. Supabase Auth owns the credentials and lifecycle.
3. Enable passkeys in the Supabase dashboard before exposing the UI.
4. Deploy and test on each production origin. Browser/device support varies; password sign-in remains available as a fallback.

## Manual verification

- Register one passkey from customer Account settings and one from the administrator Security → Passkeys dialog.
- Add a second passkey, rename both, and remove one.
- Sign out and use **Sign in with a passkey** without entering an email.
- Cancel the device prompt and verify the page displays a recoverable message.
- Try an unsupported browser and verify password login remains available.
- Confirm a customer routes to `/portal` and an administrator or workspace-permitted staff account routes to `/admin`.
