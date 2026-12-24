# Supabase email callback configuration

TsunamiWeb uses a server-side Next.js callback. The callback can safely validate either a PKCE `code` with `exchangeCodeForSession()` or an app-facing `token_hash` and `type` with `verifyOtp()`. It cannot read access tokens placed in a URL fragment by an implicit-flow callback because URL fragments are never sent to the server.

## Required templates

In **Supabase Dashboard → Authentication → Email Templates**, update both templates to send the token hash directly to TsunamiWeb.

### Confirm signup

Use the callback URL for the current Site URL:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup">
  Confirm your email address
</a>
```

### Magic Link and email sign-in code

The same Supabase **Magic Link** template supports both passwordless methods. Include
both a token-hash link and the visible token. Use `type=email` because the login form
calls `signInWithOtp()` and verifies manually entered codes with the email OTP type:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/portal">
  Sign in to Tsunami Development
</a>
<p>Or enter this sign-in code:</p>
<p>Your Tsunami Development sign-in code is:</p>
<p style="font-size: 28px; font-weight: 700; letter-spacing: 0.2em;">{{ .Token }}</p>
<p>This code expires according to the Supabase email OTP expiration setting.</p>
```

The current Supabase project sends **8-digit** email OTPs. The login form uses `signInWithOtp()` and verifies the submitted code with
`verifyOtp({ email, token, type: "email" })`. Clicking the link reaches
`/auth/callback`, where the server verifies the same token hash with
`verifyOtp({ token_hash, type: "email" })` and persists the SSR session.

### Invite user

Use the same callback, route invited users to account setup after verification, and render the optional message supplied by the administrator:

```html
{{ if .Data.invitation_message }}
<div style="margin: 24px 0; padding: 16px 18px; border-left: 3px solid #2563eb; background: #eff6ff; color: #334155;">
  <strong>A message from your Tsunami team</strong>
  <p style="white-space: pre-wrap; margin: 8px 0 0;">{{ .Data.invitation_message }}</p>
</div>
{{ end }}

<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/account/setup">
  Accept your Tsunami invitation
</a>
```

The application sends the administrator's message as `data.invitation_message` in `inviteUserByEmail()`, which Supabase exposes to this template as `{{ .Data.invitation_message }}`. The same verified metadata is shown on the account setup page. Do not log or render the token anywhere except the link URL.

The application passes `redirectTo` as the absolute `/auth/callback?next=/account/setup` URL so Supabase can validate the redirect allow-list. The explicit Invite user template above is required for the server-side token-hash flow used by this app. Do not replace it with `{{ .ConfirmationURL }}`: that variable points to Supabase's `/auth/v1/verify` endpoint and uses the provider-first flow instead of sending `token_hash` to the Next.js callback.

The application also fails closed if `SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_URL` point to different origins. Configure both to the same Supabase project in every deployment; do not let the server invitation API and browser session use different projects.

## URL configuration

Configure the exact values in **Authentication → URL Configuration**:

- Production Site URL: `https://tsunamidev.org`.
- Redirect URLs: `https://tsunamidev.org/auth/callback`.
- Add `https://www.tsunamidev.org/auth/callback` only if the `www` hostname
  serves the app.
- For local development, set the Site URL to `http://localhost:3000` while testing local email links, or use a separate Supabase project/environment. Do not expect a production Site URL to generate localhost links.

Password reset and email-change templates should use the same callback pattern with their own Supabase types (`recovery`, `email_change`, `email_change_current`, or `email_change_new`) when those flows are enabled. The callback retains support for PKCE `code` links as well.

## Sign-in code delivery limits

The login form does not add an application-level cooldown. It disables the send action only while the request is in flight, and applies a countdown only when Supabase returns a rate-limit response with a parseable wait time. Supabase remains the authority for abuse prevention.

In Supabase Dashboard, review **Authentication → Rate Limits**. The built-in email provider has a project-wide email delivery limit, while custom SMTP allows a higher configurable limit. The per-user minimum interval for OTP or magic-link email is controlled by `smtp_max_frequency`; keep a reasonable value rather than disabling protection entirely. The existing Zoho SMTP configuration should be enabled if production users need more than the built-in provider quota.

The TsunamiWeb Supabase project is configured for a **15-minute** email OTP expiration. Keep the client countdown in sync with that setting. This setting is in **Authentication → Sign In / Providers → Auth Providers → Email → Email OTP expiration**, and it also affects magic links, confirmations, password recovery, email changes, and invitations. Do not exceed 24 hours.
