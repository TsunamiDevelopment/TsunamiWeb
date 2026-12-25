# Public inquiry spam protection

The public contact form uses Cloudflare Turnstile when both deployment variables are configured:

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` — the site key used by the browser widget.
- `TURNSTILE_SECRET_KEY` — the server-only key used by `/pages/api/contact.js` to verify the token.

Apply the migration before deploying the API change:

```sh
npx supabase db push --remote
```

The API also applies server-side email, project-type, and message validation; an inaccessible honeypot; an atomic one-hour IP/email limiter; and a 24-hour duplicate fingerprint. Suspicious rows remain in `inquiries`, are marked for review, and are shown with a **Review** badge in the administrator dashboard. Suspicious inquiries do not receive an automatic customer confirmation email.
