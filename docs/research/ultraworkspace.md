# UltraWorkspace research

Initial research snapshot from 2026-11-05. It records the desktop and firmware
investigation, not current implementation status. Later findings live in the linked
contracts and [launcher replacement research](android-launcher-replacement.md);
current priorities belong to [the plan](../plan.md). The
[historical log](history/2026-11-05-investigation-log.md) retains intermediate failures.

## Artifact findings

The Windows release contains a native Qt application with QtWidgets/QtNetwork/QtSerialPort, SQLite, and libusb. There is no Electron ASAR or JavaScript app to port. The public GitHub tree reviewed contains documentation and release artifacts, not desktop source. The vendor's SDK link points there; a usable custom-card SDK contract has not been found.

The .umpf format is SQLite. Its schema and preservation requirements are recorded in [profile formats](../architecture/profile-formats.md). Discovery/session/upload findings are in [CoreBAR protocol](../architecture/corebar-protocol.md). Hashes and provenance are in the [vendor manifest](../../vendor/sanytron/manifest.json).

## Home-card findings and limits

SenseCubeHolder subscribes through DataBus to SenseCubeParameter.uid and handles SENSE_CUBE_REPORT. The combined card reads humidity property 5 and temperature property 1 as floats. The sound card uses property 12 and displays decibels. This gives a concrete per-device binding reference.

The built-in CPU holder subscribes to a global CPU MetricsBus topic. Reusing that topic alone would not provide two independently bound server cards. WidgetCoverRegistry converts known widget types. The recovered enum does not establish an arbitrary WebView card. AppWidgetManager/RemoteViews strings attributable to bundled helpers do not prove Android AppWidget host support.

The recovered plugin Features enum declares CALL, OPEN_ACTIVITY, REPORT_DATA, and EVENT. The inspected PluginServerManager inherits a no-op report listener. This is evidence about that implementation only. It does not prove that the downloadable HomeAssistant APP or every integration path lacks home-card support.

These initial renderer findings do not rule out app-provided cards or the later
launcher proposal. See [current replacement findings](android-launcher-replacement.md).

## Investigation methods

REA CLI and checksum-verified JADX produced static artifact evidence; Frida's
passive QtNetwork/OpenSSL hooks captured a plugin CDN request. No system proxy or
trust settings were changed. Reproducible commands and tooling requirements are
in [analysis helpers](tools/README.md) and [marketplace research](marketplace.md).

## Retention

`evidence/` retains original REA records and explicitly labelled ordinary extraction results. Some earlier records intentionally show failures. Local absolute paths in tool metadata describe the original analysis machine. Private discovery/catalog/session captures stay in ignored artifacts/. Selected card/converter/plugin classes are retained under evidence/decompiled with a source/hash manifest; these are ordinary JADX output, not REA Evidence. A minimized store-observation.json records the captured public URL. Temporary full decompilations remain under /tmp/ultra-craft-research and can disappear; reproducible helper scripts and source binaries are now retained in the repo.

See [vendor sources](vendor-sources.md) for supplied links and [the delivery plan](../plan.md) for next work.
