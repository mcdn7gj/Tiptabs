# Tiptabs Deployment and Runtime Plan

**Planning basis:** `feature/refactor-forex-retrieval` (commit `e3c457b`, checked out in this workspace)
**Status:** proposed operating plan; deployment changes are not included in this document.

## 1. Service profile

Tiptabs is a Flask web application with a React frontend built into the Flask static directory. It retrieves daily reference exchange rates from the Frankfurter REST API. These are reference rates, not live trading prices. The provider needs outbound HTTPS access; Frankfurter does not require a credential.

The current deployment shape is one container and one application process. Forex rates are held in a process-local in-memory cache. Redis is not part of the current Compose configuration and would not make this cache shared without application changes. Restarting the process clears rates, and the next provider fetch repopulates them asynchronously.

## 2. Recommended initial deployment

Use a single Linux container instance behind a managed TLS-terminating ingress or reverse proxy. Keep the instance count at one until provider/cache lifecycle is safe under multiple workers and replicas. Expose only the web port through the ingress; do not publish an administrative interface. Persist no application data because the current service has no durable state.

Build from the branch's Dockerfile, which builds the React assets with Node 22 and packages them into a Python 3.11 image. Set the `APP_COMMIT` build argument to the full source revision so the main page can display the image's source hash. Promote immutable image tags between environments. Run the application as a non-root user, pin frontend dependencies with `npm ci`, and use a supported production WSGI server after the runtime lifecycle changes in section 8 are addressed. The current `tiptabs` command calls Flask's built-in development server and is suitable for local use, not production traffic.

For a first internal or low traffic release, Docker Compose can provide the host mapping and restart policy already present in `docker-compose.yml`. A production platform should supply TLS, secret/environment injection, restart management, resource limits, and log collection. Do not add Redis unless the application is changed to use it.

## 3. Environment and configuration

Inject configuration through the deployment environment. `.env.example` documents local values; never bake `.env` into an image or commit credentials. Current settings:

| Variable | Current default | Runtime use |
| --- | --- | --- |
| `FRANKFURTER_ENDPOINT` | `https://api.frankfurter.dev/v2/` | Provider API base URL; appends `rates`. |
| `STARTING_RATE` | `EUR` | Base currency requested on provider refresh and initial UI base. |
| `FOREX_REFRESH_SECONDS` | `3600` | Interval between provider fetches. Must be a positive integer. |
| `FOREX_FRESHNESS_SECONDS` | `172800` | Age after which a cached quote is stale. Must be a positive integer. |
| `APP_HOST` | `0.0.0.0` | Bind address used by the current direct runner. |
| `APP_PORT` | `5000` | Port used by the current direct runner and Compose container. |
| `LOG_LEVEL` | `INFO` | Python logging level passed to `basicConfig`. |

Suggested production starting point: retain the defaults, monitor rate age, and tune refresh only when product freshness requirements and provider policy are confirmed. Keep freshness larger than refresh interval so normal scheduling jitter does not mark healthy rates stale.

## 4. Startup and request lifecycle

1. Container starts and reads environment configuration.
2. App constructs the in-memory cache and `ForexService`.
3. `ForexRefresh.start()` starts the Frankfurter provider thread; its first HTTP request occurs asynchronously. The request timeout is 10 seconds.
4. Flask begins accepting traffic while the first fetch may still be running.
5. `/` serves the built React app when `Tiptabs/static/index.html` exists, otherwise it serves the legacy template. `/api/currencies` and `/api/rates` return `503` while no rates are cached.
6. The provider fetches again every configured refresh interval. A provider failure is logged and leaves any prior cached data in place; cache contents are lost at process restart.
7. On direct-runner shutdown, a `finally` block stops the refresh/provider loops. The refresh thread waits up to one second when joining its own thread.

Deployment should allow egress to the configured HTTPS endpoint and should not block startup on provider availability. The app can serve the page before rates are ready; the client must tolerate the temporary API `503` and retry.

## 5. Health, readiness, and monitoring

The current `GET /health` returns HTTP 200 with `{"status":"healthy","service":"Tiptabs"}` regardless of provider connectivity or whether any rates are cached. Use it only as a basic process/HTTP liveness probe. It is not a readiness or forex freshness check.

Operational checks for the initial release:

- Liveness: request `/health`; restart only if the process is unresponsive or returns a failure.
- Functional readiness: request `/api/currencies`; `503` means initial rates are not yet available. Allow a startup grace period for the provider request.
- Freshness: periodically inspect `/api/rates?base=<configured-base>` and alert when `stale` is true, the endpoint returns `503`, or the provider has been failing long enough to exceed the freshness window.
- Logs: collect stdout/stderr centrally. Watch for `Frankfurter forex provider unavailable` and `Forex refresh observed provider error` messages. Avoid logging secrets or full environment dumps.
- Availability: monitor HTTP error rate, response latency, container restarts, and memory/CPU. The service has no metrics endpoint today.

Before production rollout, add an explicit readiness endpoint or define the orchestrator probe contract using current endpoints. A readiness probe must not restart the process merely because Frankfurter is temporarily down; it should remove the instance from traffic only if the product requires rates for successful requests.

## 6. Release and rollback procedure

1. Build the image from the intended branch commit; record commit SHA and image digest.
2. Run the existing deterministic unit suite and build the frontend in CI before publishing the image.
3. Start the candidate in a staging environment with production-like environment values and outbound provider access.
4. Confirm `/health` returns 200, the page loads, `/api/currencies` becomes available after initial fetch, and `/api/rates?base=EUR` reports rates and a date.
5. Promote the same image digest to production. Keep one instance and watch rate freshness, provider errors, HTTP errors, and restarts through at least one refresh cycle.
6. Roll back by redeploying the previous image digest if the UI/API fails, rates remain unavailable beyond the agreed startup window, or error/freshness thresholds are exceeded.

There is no database migration or persistent state migration in this release model. A restart or rollback clears the in-memory cache and triggers a new fetch, so allow a warm-up period after each deploy.

## 7. Incident response

**No rates after startup:** check outbound DNS/TLS/connectivity to `FRANKFURTER_ENDPOINT`, provider response validity, application logs, `STARTING_RATE`, and the configured startup grace period. The provider request has a 10-second timeout and retries on its normal refresh interval.

**Rates stale:** verify provider errors and refresh interval, compare cache age to `FOREX_FRESHNESS_SECONDS`, and check whether the upstream reference rates have published a new date. Existing cached values may continue to be served during outages; surface their stale status to operators and users.

**App fails to start:** validate positive integer refresh/freshness settings and a valid base currency, inspect container logs, then roll back to the last known image if needed.

## 8. Production readiness work

Complete these items before treating the current image as production-ready:

1. **Use a production WSGI server.** The current `tiptabs` command calls Flask's built-in development server and is suitable for local use, not production traffic. Add a supported WSGI server and a Flask app factory/WSGI entry point that owns forex startup and orderly shutdown. Avoid starting a separate provider thread in every worker. Prefer a single worker process initially, or move provider/cache ownership to a dedicated service before scaling workers.
2. **Define probe semantics.** Add readiness behavior that distinguishes process liveness from available rate data; set startup grace and outage policy explicitly.
3. **Harden image build.** Replace `npm install` with lockfile-driven `npm ci`, run as non-root, and consider immutable base image versions/digests and vulnerability scanning.
4. **Set resource and shutdown limits.** Configure CPU/memory requests/limits and graceful termination longer than the HTTP timeout and thread-stop path. Verify provider thread shutdown and WSGI signal handling.
5. **Review cache semantics.** Confirm the stale-rate policy is acceptable, document cache loss at restart, and decide whether persistent/shared caching is actually required. If scaling beyond one process, implement shared state or a dedicated rate ingestion service before doing so.
6. **Reconcile documentation.** `docs/forex-user-guide.md` describes a Massive WebSocket provider and API key, which does not match this branch's Frankfurter REST implementation. Update it before using that guide as an operator runbook.

## 9. Initial operating decisions to confirm

This plan assumes one application process, one replica, Frankfurter as the only rate source, reference-rate use, and a short warm-up window during deployments. Before launch, the service owner should set the acceptable initial-rate wait, maximum stale age shown to users, alert thresholds, and the hosting platform's TLS and backup/rollback procedures.
