# Pulse

<img src="brand/pulse-avatar-512.png" width="84" alt="Pulse black-and-white mark">

**A minimal uptime dashboard for the web and Telegram.** Pulse monitors approved public HTTPS endpoints on Telegram Serverless, with a monochrome interface, recent-check history, measured 24-hour availability, incident history and owner-only management.

This is an experimental, single-owner project, not a public monitoring service. The standalone web page is an interactive synthetic demo; it never probes destinations. Live monitoring requires a separate private Telegram Serverless configuration. The project name is a working title; unrelated projects also use the name Pulse.

## Run the website locally

Requirements: Node.js 20+; no npm dependencies and no accounts needed.

```sh
npm run build
npm test
npm run dev
```

Open <http://127.0.0.1:18782> on the same computer. Add a synthetic site, pause/resume, and run a simulated check. Demo state resets after reload. The built `public/` directory can be served by an ordinary static web host, including from a subdirectory. A regular web page does not load the Telegram SDK or request an external monitored URL; no API keys or live status are embedded. For access to a private Telegram deployment, use that bot's Main App.

The responsive UI distinguishes successful, failed and unknown check slots by solid, patterned and dim bars, rather than relying solely on color. Check intervals and the actual measured-sample uptime are shown alongside each service. The logo source and 512/1024 px avatar PNGs are in [`brand/`](brand/).

## What is actually measured

- Exact operator-approved public HTTPS URL, HEAD only, no redirects. Up to 10 monitors; 5/15/30/60-minute intervals.
- Two consecutive recorded failures open an incident; a successful response closes it.
- Delayed or skipped ticks are unknown; they are not retried as backfill or counted as success/failure. An unknown gap breaks a sequence of failures. The 24-hour percentage is measured-sample uptime, not continuous availability.
- Incidents show the duration observed from the first failed check to recovery, not exact downtime between probes.
- Retains up to 288 samples and 30 resolved incidents per monitor. Long pause periods are not measured; resuming starts a new health observation rather than automatically claiming recovery.
- Atomic KV compare-and-swap prevents duplicate monitor registration and lost updates during probe/pause conflicts. Telegram delivery is **at-most-once attempted**, not guaranteed exactly-once: a send attempt is persisted before issuing the API call, so an ambiguous acknowledgement is never blindly retried. Last attempted alert status is available in the private dashboard endpoint. A crash or uncertain send can require manual reconciliation.

## Telegram Serverless (private integration only)

Based on [official Telegram Serverless docs](https://core.telegram.org/bots/serverless/). The runtime is plain JS with the SDK's KV, endpoints, handlers, schedules and static hosting. No credentials in the repository. The shipped defaults are fail-closed: schedule disabled, owner ID 0, liveEnabled false, networkReviewed false, exact allowlist empty.

Use a separate test bot, not one of your working production bots. Confirm Serverless is available in BotFather. The CLI uses a separate token; do not paste it into source, messages, logs or Git. Install the official CLI, run `npx tgcloud login`, confirm the intended bot identity and inspect `npx tgcloud status` / `npx tgcloud diff`. Then build and deploy ONLY to the confirmed private test bot with the schedule disabled. Obtain the Mini App URL from CLI output; configure the bot's Mini App in BotFather. Set the numeric owner ID and returned app URL privately in the deployment copy of `tgcloud/lib/config.js`; do not commit real owner IDs, app IDs, target URLs or deployment credentials to a public repo.

Before enabling the scheduler, separately verify the actual SDK redirect handling, public DNS/egress policy and timeouts with an operator-controlled disposable public canary. The SDK docs describe fetch-like semantics but do not establish DNS/SSRF blocking or a specific timeout; this code must not be used as an arbitrary URL monitoring service. Restrict exact URLs to endpoints the operator owns/controls, with known public-only DNS and no redirects. Do not monitor networks without permission. Do not enable `networkReviewed` until these controls are verified for the test. Then set the exact approved URLs, owner ID, app URL, `liveEnabled` and `networkReviewed` to true in the deployment copy; enable only the private test `probe` schedule in `tgcloud.jsonc`. Do not push this live config to Git. The deployment target must remain one distinct test bot.

`tgcloud run` executes on the platform and can change the real bot's data / send real messages; it is not an offline test or proof of cron execution. Normal local tests inject a fake KV/fetcher/notifier. The scheduled job only accepts the logical cron context for `probe`; intentionally supplying a fake context to CLI would not validate real cron.

## Private acceptance test

See [TESTING.md](TESTING.md) for a controlled outage/recovery test, no production outage and no public deployment. The local automated tests cover loopback-independent core, store races, monotonic slots, stale/unknown samples, duplicate notifications, pause during in-flight result, and storage bounds. An independent private prototype completed a short scheduled HTTPS check run; the controlled outage/recovery alert test, actual platform redirect/egress guarantees and physical phone WebView are not established for general use. Treat the shipped defaults as an offline demo and fail-closed private integration; see the requirements above.

Domain expiry, TLS expiry, multi-region checks, pricing, arbitrary user-supplied outbound destinations and commercial multi-tenant use are deliberately out of scope.
