# Changelog

## 1.1.2

- Prepare saved UCI routes in Settings without applying them to a custom file.
- Explicitly switch to generated routes even on a fresh installation or after
  upgrading an older disabled configuration. Empty and stale switches are refused.

## 1.1.1

- Protect unmanaged custom files from generated apply even when HAProxy is stopped.
- Return to previously enabled UCI routes through an explicit, revision-checked
  confirmation in Settings. Preserve manual edits made after disabling managed routes.
- Associate each address and port label with the correct input in grouped route dialogs.

## 1.1.0

- Import a HAProxy file into a shared visual and text draft. Browse frontends,
  listeners, server pools, and routing rules without rewriting unrelated lines.
- Add web routes or dedicated TCP services. Remove a domain from the draft,
  preview affected routes and unused pools, and undo the removal before apply.
- Review the diff before applying. Draft changes do not restart HAProxy.
- Inspect TCP connections, HTTP requests, and HTTP 5xx responses per frontend
  from the last 500 system log messages, without a collector or stored history.

## 1.0.0

- Edit the active HAProxy file through a visual service list and text editor
  sharing one draft. Exact HTTP Host and TLS SNI rules can be added or edited,
  with dedicated backend endpoints and default routes visible in Services.
- Select a destination from LuCI's known devices or enter an address manually.
- Review changes, validate and reject stale edits before taking a recovery point
  and applying the draft. Preserve advanced directives and ordering.
- Block generated apply from replacing an active custom file without an
  explicit revision. Save recovery settings in custom mode without restarting.
- Collect full diagnostics for failed WAN reconciliation and send optional
  notifications even when incident storage is unavailable.

## 0.6.1 - 2026-08-24

- Keep package removal possible when best-effort runtime cleanup is incomplete.
- Continue service recovery when incident storage is unavailable and avoid
  requiring a recovery point when only restarting an unchanged configuration.
- Store lightweight records for routine WAN address reconciliation while
  retaining full diagnostics for service and configuration failures.
- Report rejected recovery storage paths clearly and make webhook delivery use
  an available `uclient-fetch` or `wget` implementation without a hard package
  dependency.
- Use LuCI's native sortable-section ordering and avoid duplicate frontend
  rollback after the apply helper has already restored its recovery point.

## 0.6.0 - 2026-08-23

- Reconcile generated listeners after dynamic WAN address changes while keeping
  raw configurations untouched, and expose the active ownership mode in LuCI.
- Retain seven bounded recovery incidents with in-LuCI diagnostics and optional
  redacted webhook notifications.
- Make configuration replacement atomic, serialize apply/recovery/rollback,
  reject unsafe storage paths, and report failed service restoration honestly.
- Restore package-owned uHTTPd and firewall state during removal, stop active
  generated or raw HAProxy instances, and retain user configuration and reports.
- Add exact OpenWrt 24.10 and 25.12 install, upgrade, failure-injection,
  retention, and removal tests to GitHub Actions.
- Document first-run setup, multi-WAN behavior, monitoring, upgrades, removal,
  and emergency recovery.

## 0.5.4 - 2026-08-23

- Keep failed apply diagnostics visible instead of reloading the LuCI page and
  always restore the pre-change recovery point after helper failures.
- Apply drag-and-drop ordering reliably without restarting HAProxy when a user
  only sorts a table column for viewing.
- Preserve and restore the original uHTTPd listener addresses when HAProxy
  Manager takes or releases ownership of the LuCI bind configuration.
- Hold the apply lock through deferred uHTTPd and HAProxy service actions, fix
  firewall conflict commits, and bound recovery-point and incident retries.

## 0.5.3 - 2026-08-23

- Recover a managed HAProxy instance after network interfaces become ready,
  preventing a fixed-address bind race during router startup.
- Retry failed starts without disturbing a healthy process and serialize
  recovery against normal configuration apply operations.
- Preserve a recovery point and detailed router diagnostics before restarting;
  retain the seven latest incident reports and show the latest result in LuCI.
- Make the logical WAN interface configurable and recover only after that
  interface is ready, avoiding premature loopback or LAN startup attempts.

## 0.5.2 - 2026-08-21

- Replace rollback-protected `uci.apply()` with a package-scoped UCI commit to
  avoid rpcd code 5 failures on OpenWrt 25.12.
- Automatically validate and apply service additions, edits, removals, and
  reordering as one recoverable operation.
- Restore the previous UCI, HAProxy, firewall, and uHTTPd state when an apply
  fails, including failures that happen during generation or validation.
- Clean up owned firewall state when automation is disabled and correctly stop
  HAProxy when the managed service is disabled.
- Serialize apply operations, preserve the previous HAProxy runtime state during
  rollback, defer connection-affecting restore actions until after the RPC
  response, and close the raw-config validation race.
- Harden raw-config paths and backup identifiers, avoid same-second recovery
  point collisions, and support IPv6 listeners and backends.

## 0.5.1 - 2026-08-12

- Commit LuCI form changes before running HAProxy helper scripts.
- Treat non-zero helper exit codes as errors throughout the interface.
- Reload uHTTPd only when its bind addresses change and preserve the RPC response.
- Replace custom firewall marker options with supported rule-name prefixes.
- Tighten rpcd permissions, input validation, backup creation, and cache cleanup.

## 0.5.0 - 2026-08-11

- Adopt the native OpenWrt LuCI `luci.mk` packaging layout.
- Replace the custom browser-side JSON translator with standard LuCI `_()`
  translations and PO catalogs compatible with Weblate.
- Build standalone language packages from the same PO sources used upstream.

## 0.4.1 - 2026-08-11

- Mark the base package as architecture-independent in the OpenWrt package
  definition, producing one `all` IPK for every supported processor.
- Update GitHub artifact handling to its current Node.js 24 runtime.

## 0.4.0 - 2026-08-11

- Keep only the seven newest recovery points and prune older snapshots automatically.
- Build current OpenWrt 24.10 and 25.12 packages on x86_64, ARM64, and MIPS,
  with tagged GitHub Releases, language bundles, and checksums.
- Replace protocol records with service presets for Web, SSH, Remote Desktop,
  and custom TCP mappings.
- Combine HTTP and HTTPS into one Web service with separate backend ports.
- Migrate compatible legacy HTTP/HTTPS pairs without changing routing behavior.
- Add optional firewall rule synchronization and conflict detection.
- Replace backup paths with named recovery points and one-click restore.
- Clarify shared Web listeners versus per-service TCP listeners.
- Restyle the service filter and compact service table across LuCI themes.

## 0.3.0 - 2026-08-11

- Make routes the primary screen and move listener settings to a separate page.
- Replace the wide route table with compact endpoint and destination columns.
- Add route filtering and protocol-aware modal fields.
- Replace raw status output with a service summary and listener table.
- Show every HAProxy and uHTTPd TCP listener, including custom TCP routes.
- Add confirmation dialogs for rollback and raw configuration apply.
- Add theme-neutral responsive styles and repository checks.
- Reject duplicate HAProxy listener ports before generating a configuration.

## 0.2.0 - 2026-07-09

- Add HTTP Host, HTTPS SNI passthrough, combined HTTP/HTTPS, and plain TCP routes.
- Add separate Russian, Spanish, Korean, Japanese, and Simplified Chinese packages.
- Add OpenWrt `ipk` and `apk` build helpers.
