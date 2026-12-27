# Private acceptance checklist

Goal: prove that a private Telegram Serverless bot actually schedules checks, detects a controlled outage and sends one recovery message **while the Mini App, Mac preview and Horizon are not needed**.

## Preflight

1. Fresh test bot only; confirm it is not attached to an existing production webhook or other project. Enable Serverless in BotFather if available. Use official CLI with its dedicated token; keep credentials in ignored local state.
2. Run `npm run build` and `npm test`. Review the module diff and static build; never use full push on an existing bot because full deploy mirrors the local module set, including removals and schedules.
3. Deploy with schedule disabled, owner gate configured, no live fetching. Confirm the correct bot, Telegram Mini App URL and that the owner's dashboard loads. A different account must receive a forbidden response. The app without signed Telegram init data must not expose monitoring data.
4. Prepare an isolated disposable HTTPS endpoint owned by the operator. Its HEAD response must be switchable between HTTP 200 and 503 without touching production. No credentials in the URL or body. Use only its stable, known public DNS name. Verify the SDK does not follow a controlled public-to-public redirect (check both fixture logs); verify the network and timeout behavior on controlled public test endpoints. Never probe private or metadata hosts. The exact URL allowlist alone is not a DNS rebinding defense; do not open arbitrary URL submission to customers.
5. Once network response behavior is established, set exact fixture URL in allowlist, owner ID, app URL and both live gates; enable the five-minute schedule in the private deployment copy. Verify CLI status and deployed schedule. No live config in public Git.

## Evidence sequence

| Scheduled check | Fixture response | Expected result |
|---|---|---|
| A | 200 | Operational, observed slot and actual timestamp |
| B | 503 | Degraded, no Telegram alert |
| C | 503 | Incident opened; one DOWN message |
| D | 503 | Incident remains open; no duplicate |
| E | 200 | One recovery message; one incident history row |

Close the Mini App before check A. Keep the fixture response stable until its observation is actually recorded. The scheduled UTC slot and actual timestamp may differ because Telegram cron starts within a minute. Don't use CLI direct invocation as cron evidence. Confirm two Telegram messages, corresponding history row and actual fixture HEAD access logs. Record timestamps and observed duration; do not claim exact downtime.

Also verify:
- Pause before a scheduled check. No fixture request after pause is committed (an already in-flight request may finish, but its result must not overwrite pause).
- Resume, return 200; no fabricated past successful checks or fabricated recovery while paused.
- If a cron slot was skipped, next observation must show a missing/unknown point, not failure or success. No catch-up requests.
- Simultaneous endpoints/probe updates should preserve authoritative state. Alert status may show attempted/unconfirmed; don't manually resend without checking chat first.
- Remove the disposable canary from monitoring and disable both live flags/schedule at test end. Verify the next scheduled run does not fetch. Keep bot disabled until production controls are reviewed.

Real tests are currently **not executed**. These are instructions for an approved private smoke test and do not claim production readiness, free hosting guarantees or Telegram's SLA.
