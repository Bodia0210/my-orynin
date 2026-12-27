# My Orynin — cloud chat pilot

- The public website uses chat.html, chat.js, chat.css and chat-config.js.
- Database migration: supabase/migrations/20261226080700_community.sql. The owner applied it in SQL Editor.
- The public API key is intentionally browser-visible. Keep database passwords, secret keys and user exports private.
- In Supabase Authentication → URL Configuration, set Site URL to https://bodia0210.github.io/my-orynin/chat.html and add Redirect URL https://bodia0210.github.io/my-orynin/chat.html.
- Keep email confirmation enabled. Default SMTP only sends to organization-team addresses and is rate limited; use admin-created confirmed pilot accounts or configure a proper mail provider before general signup. Never make an end user a Supabase organization administrator merely to authorize email.
- Use a verified Google account or an email-confirmed test account. With migration 20261227083500_auto_membership.sql applied, a new profile is approved automatically; existing membership statuses are unchanged. Suspended revokes chat access. In orynin_messages, hidden=true hides a message. Only dashboard/database administrators can make these changes.
- Messages refresh every 10 seconds while the tab is visible. Chat displays 100 latest messages; the database retains older records. Other community features remain demos. A user's old local demo chat is not imported automatically.
- Before public opening, test two real approved accounts, pending/suspended and anonymous permissions, configure authentication emails and password reset, perform an actual export and restore of the database and file storage; create a privacy policy and moderation process.
- Migration: export PostgreSQL including auth schema, data and RLS, plus file storage and auth settings; verify restore. Update URL/key in chat-config.js and project domain in chat.html CSP. Preserve the same frontend URL. Do not commit database backups or credentials to GitHub.
