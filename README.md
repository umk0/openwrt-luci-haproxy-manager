# LuCI HAProxy Manager

[![Build and release packages](https://github.com/umk0/openwrt-luci-haproxy-manager/actions/workflows/build.yml/badge.svg)](https://github.com/umk0/openwrt-luci-haproxy-manager/actions/workflows/build.yml)
[![Latest release](https://img.shields.io/github/v/release/umk0/openwrt-luci-haproxy-manager)](https://github.com/umk0/openwrt-luci-haproxy-manager/releases/latest)

LuCI application for publishing Web and TCP services through HAProxy on
OpenWrt. The interface uses service presets while retaining an expert editor
for `/etc/haproxy.cfg`.

## Features

- One Web service publishes HTTP Host and HTTPS SNI together, with separate
  backend ports.
- SSH and Remote Desktop presets with sensible port defaults.
- Custom TCP services with multiple `public:destination` port mappings.
- Optional WAN firewall rule synchronization and conflict detection.
- Generated services are validated on save. With a custom HAProxy file, both
  the Services list and raw editor work on the same draft for review and apply.
- Destination host fields offer known devices from LuCI and accept manual
  addresses or hostnames.
- HAProxy is recovered after networking becomes ready if an early fixed-address
  bind fails during router startup, and generated listeners are reconciled after
  a dynamic WAN address change.
- Syntax validation before HAProxy restarts.
- Named recovery points with one-click restore for HAProxy, firewall, and
  uHTTPd state.
- Seven bounded incident reports with in-LuCI diagnostics and optional redacted
  webhook notifications. Routine WAN changes use lightweight reports.
- Optional uHTTPd binding to the LAN address so HAProxy can own WAN ports 80/443.
- Responsive LuCI views built from standard theme classes.
- English base package with optional Russian, Spanish, Korean, Japanese, and
  Simplified Chinese packages.
- Native LuCI packaging and PO catalogs compatible with the official
  `openwrt/luci` build system and Weblate.

HAProxy does not proxy UDP. Continue to use OpenWrt firewall redirects for UDP
port forwarding.

## Supported OpenWrt versions

| OpenWrt series | Package manager | Package format | CI targets |
| --- | --- | --- | --- |
| 24.10 | `opkg` | `.ipk` | x86_64, ARM64, MIPS |
| 25.12 | `apk` | `.apk` | x86_64, ARM64, MIPS |

The application package is architecture-independent. SDK builds still need to
target the same OpenWrt release as the router so package metadata and
dependencies match. GitHub Actions resolves the newest patch release in both
maintained series directly from the official OpenWrt download index. End-of-life
OpenWrt releases are not part of the compatibility matrix.

## Install

Copy the base package and, optionally, one language package to `/tmp`.

OpenWrt 24.10:

```sh
opkg update
opkg install /tmp/luci-app-haproxy-manager_*.ipk
opkg install /tmp/luci-i18n-haproxy-manager-ru_*.ipk
/etc/init.d/rpcd restart
```

OpenWrt 25.12 and newer:

```sh
apk add --no-network --allow-untrusted /tmp/luci-app-haproxy-manager-*.apk
apk add --no-network --allow-untrusted /tmp/luci-i18n-haproxy-manager-ru-*.apk
/etc/init.d/rpcd restart
```

Local packages are unsigned, which is why `--allow-untrusted` is required for
`apk`. Packages from a signed repository should be installed without that flag.

The application appears under `Services -> HAProxy`. The Services page is the
default screen.

## Routing modes

| Service | Public match | Backend |
| --- | --- | --- |
| Web | One domain on shared HTTP and HTTPS ports | Host with separate HTTP and HTTPS ports |
| SSH | Dedicated public TCP port | Host and SSH port |
| Remote Desktop | Dedicated public TCP port | Host and RDP port |
| Custom TCP | One or more dedicated public TCP ports | Host and mapped ports |

Each public TCP port must be unique. The generator rejects conflicts with the
shared Web listeners and with other TCP services. Firewall automation manages
only rules marked as owned by HAProxy Manager. Existing redirects are reported
or disabled during apply according to the selected conflict policy.

With an active custom file, Services reads `/etc/haproxy.cfg` directly. Exact
HTTP Host and TLS SNI matches can be edited in place. Matching HTTP/HTTPS
rules are grouped, and default routes, shared backends, and rejection rules are
visible. Use Raw Config for advanced rules and review the draft before applying.

Add Service offers a Web domain on compatible existing inputs, or a dedicated
TCP listener with explicit local and destination addresses and ports. TCP does
not require a Web frontend. Adding it appends a single `listen` section; it
does not open a firewall port. The editor checks the file for conflicting binds,
not sockets held by other processes. A straightforward dedicated listener can
be edited without rewriting surrounding sections.

Services opens a searchable workspace with a route overview and a section list
for listeners, ordered rules, ACLs, pools and servers. Jump from a rule to its
pool, follow references back to listeners, or open a section's source in place.
The workspace can change the target of an unambiguous
rule within the same mode, edit literal Host, SNI and Path values, add a server,
edit server addresses and supported health-check flags and weights, and select
common balancing algorithms. It changes the same draft as Services and Raw
Config. The page header exposes validation and change review. Status separates
listeners, incident causes and recovery points. Diagnostic sections expand
individually. Settings enables saving when the form changes and lets you
discard it. In Raw Config, a reported draft line number selects the invalid
line; validation and review never apply a file.
Unsupported conditions and options remain visible as source text;
conditional blocks and ambiguous names are not edited visually.

In custom-file mode, **Import configuration** previews a local UTF-8 file
(under 256 KiB) and opens it in Services as a draft. It does not upload,
validate or apply anything until a separate action. Raw Config can download
the current draft. Include files, certificates and maps are not imported.
For literal domain routes or a standalone TCP service, **Delete** shows the
affected listeners and changes only the draft. A shared multi-domain rule can
keep its other domains. Unreferenced ordinary pools can optionally be removed;
shared pools, custom error handlers and default routes are kept. Deleting a
domain is not a deny rule: the default backend may still receive the request.
Undo the removal to return to the preceding draft, or review it before applying.
The section list uses display labels, HAProxy descriptions, or inferred names
based on unambiguous routing rules. A display-name edit writes only a
`# hm-label:` comment; technical identifiers and references do not change.
Plain IP listeners and existing simple connection limits and timeouts also
have form controls. Other directives remain accessible in the section source.

## Build

Run source checks and build architecture-independent `.ipk` files:

```sh
python3 scripts/check.py
python3 scripts/build-ipk.py
python3 scripts/check.py --dist
```

Build through an extracted OpenWrt SDK:

```sh
sh scripts/build-openwrt-sdk.sh /path/to/openwrt-sdk
```

On Windows with Docker Desktop:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-openwrt-sdk-docker.ps1 `
  -SdkArchive .\openwrt-sdk-25.12.5-mediatek-mt7622_gcc-14.3.0_musl.Linux-x86_64.tar.zst
```

Build outputs are copied to `dist/`. GitHub Actions validates the latest 24.10
and 25.12 SDKs on x86_64, ARM64, and MIPS for pushes, pull requests, manual runs,
and a weekly schedule. It also installs the x86_64 artifacts into the matching
official OpenWrt root filesystems and exercises apply, raw mode, WAN address
changes, forced restart failure, rollback, retention, and removal cleanup. Tags
matching `v*` create a GitHub Release containing:

- individual base and language packages;
- separate IPK and APK ZIP bundles;
- installation instructions and SHA-256 checksums.

The build helper fetches the matching official LuCI release branch and stages
the application under `feeds/luci/applications/`. The same `luci.mk` used by
the official LuCI repository builds both the base and translation packages.

## Configuration safety

Before applying a generated configuration, the package:

1. Saves the current HAProxy, firewall, uHTTPd, UCI, and HAProxy service state.
2. Commits only the `haproxy_manager` UCI package.
3. Generates a temporary file and runs `haproxy -c` against it.
4. Synchronizes owned firewall rules and restarts affected services.
5. Restores the recovery point automatically if any step fails.

Emergency rollback over SSH:

```sh
/usr/libexec/haproxy-manager/rollback last
```

Backups are stored in `/root/haproxy-manager-backups` by default. Only the seven
newest recovery points are retained; older snapshots are removed automatically.
Before an automatic service recovery, diagnostics are written under
`/root/haproxy-manager-incidents`; only the seven newest incidents are retained.
Service and configuration failures include bounded system diagnostics, while a
routine WAN-address reconciliation records only its metadata and result. The
reports can be viewed on the Status page. Webhook payloads never contain
addresses, configuration, or diagnostic logs. Webhooks use an installed
`uclient-fetch` or compatible `wget` implementation.

See [Operations](docs/OPERATIONS.md) for first-run, multi-WAN, upgrade, removal,
monitoring, and emergency recovery procedures. See [Security](SECURITY.md) for
the trust model and vulnerability reporting.

## Development

Package sources live in `luci-app-haproxy-manager/`. Keep UI strings in the
PO catalogs; `scripts/check.py` reports missing translations. The
build regenerates LuCI `.lmo` files before packaging.

Licensed under the MIT License.
