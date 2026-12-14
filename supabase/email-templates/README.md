# Supabase email templates

Paste these into Supabase: **Authentication > Emails** (older dashboards: Email Templates).

| Template in Supabase | File | Subject line |
|---|---|---|
| Magic Link | `magic-link.html` | Your CAT Tracker magic link |
| Confirm signup | `confirm-signup.html` | Confirm your email for CAT Tracker |

Steps for each: open the template, set the subject, replace the message body with the file's HTML, save.
Keep the `{{ .ConfirmationURL }}` placeholders exactly as they are.

The sender name and address ("Supabase Auth", noreply@mail.app.supabase.io) can only be changed by setting up your own
SMTP provider under Authentication > SMTP Settings. Supabase's built-in sender is also rate limited.
