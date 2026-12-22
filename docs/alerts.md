# Alerts: hearing about trouble before students do

What the free Cloudflare plan can tell you, and how to set it up. Checked against Cloudflare's docs in December 2026
(https://developers.cloudflare.com/notifications/). Plans and beta features change, so check there if a menu below
has moved.

## 1. Cloudflare incidents (every plan, email)

1. Cloudflare dashboard, your account, **Notifications**, **Add**.
2. Pick **Incident Alerts**. Filter the impact to major and critical, and the components to Workers, D1, R2 and
   Workers AI if the form offers them.
3. Add your email address and **Save**.
4. Press **Test** on its row to check the email arrives.

**Maintenance Notification** is also on every plan, if you want to hear about planned work in a data centre.

## 2. Errors in the Worker: Workers Issues (open beta)

`wrangler.jsonc` turns Issues on (`observability.issues.enabled`). It groups repeated exceptions, 5xx answers and
`console.error` lines into issues.

1. Deploy once so the setting takes effect.
2. Workers & Pages, `coursemateai`, the **Issues** tab, **Create automation**.
3. Send it to a webhook or a chat tool: a Discord channel webhook or a Slack incoming webhook works. Cloudflare's docs
   don't mention email for Issues, so use one of those.
4. Trigger: when an issue passes a number of occurrences (start with 10), and when one comes back after a quiet spell.
5. A webhook URL is a password for that channel: keep it in the dashboard only, never in this repository, and keep the
   channel to the people who run the app.

The server's error log, Better Auth's included, goes through `src/server/log.ts`, which removes emails, keys, tokens
and a failed query's parameters before anything is written. That is what Issues and its automations see.

## 3. Custom alerts on Worker data (beta, if your plan has it)

Notifications, **Add**, pick the Workers dataset (or a custom query), and set a threshold, for example more than 20
errors in 5 minutes, with a webhook as the destination. Cloudflare's docs don't say which plans include custom alerts.
If the free plan doesn't offer them, section 2 covers errors.

## 4. What the free plan cannot alert on

- **Usage and billing alerts** need a Pay-as-you-go account. On the free plan a Worker stops answering when it reaches
  the daily request limit; check Workers & Pages, the Worker, **Metrics** now and then.
- **D1 and R2** have no alert types. Their usage is on each one's page in the dashboard.
- **Backups:** nothing alerts when the weekly export is missed. Put it in your calendar (`docs/data-recovery.md`).
