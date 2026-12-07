# Vendor sources

Reviewed 2026-11-10. Public pages help identify the intended product experience; they do not replace artifact or runtime verification. See the [source inventory](evidence/vendor-docs-review.json) for coverage, hashes and unavailable links.

| Source | Useful for | Limit |
| --- | --- | --- |
| [Product](https://hub.sanytron.com/interfaces/ultrabarx) | CoreBAR/module concept and intended desk experience | Marketing claims, not an API contract |
| [Support hub](https://hub.sanytron.com/support/ultrabarx) | Navigation to LineOS, modules, setup, downloads | Index, not implementation detail |
| [Getting started](https://hub.sanytron.com/support/ultrabarx/getting-started) | Device/network setup and desktop workflow | No custom-card schema |
| [UltraWorkspace overview](https://hub.sanytron.com/support/ultrabarx/ultraworkspace) | Desktop configuration scope | Needs comparison with installed release |
| [Workspace guide](https://hub.sanytron.com/support/ultrabarx/ultraworkspace/guide) | APP/Plugin and editor flow reference, module replacement and OTA | Fresh HTTP fetch succeeded; text and screenshot captions reviewed |
| [Integrations](https://hub.sanytron.com/support/ultrabarx/integrations) | HA/PC/smart-home categories and SDK link | The SDK link did not reveal a usable rendering contract |
| [HomeAssistant](https://hub.sanytron.com/support/ultrabarx/integrations/homeassistant) | URL/token setup and entity-card workflow to investigate | Documentation claim; actual APP must be traced |
| [Release notes](https://hub.sanytron.com/support/ultrabarx/release-notes) | Release bundle versions | Independent app/firmware version lines |
| [GitHub release](https://github.com/Qinkunex/UltraWorkspace/releases/tag/v1.0.1.0) | Shipped desktop/APKs, changes, checksum link | Release-note names differ from actual APK asset names |

The product presents CoreBAR with modular controls. The upstream README describes a 1424 × 280 screen. Neither is physical card-layout validation. [Product page](https://hub.sanytron.com/interfaces/ultrabarx), [upstream README](https://github.com/Qinkunex/UltraWorkspace/blob/main/README.md).

The October 21 bundle identifies UltraWorkspace 1.0.1.0, LineOS 1.0.9, and CoreBridge 1.0.4. Its changelog includes SenseCube widgets, a marketplace, and application WebUI administration. Those features justify investigating actual packages; they do not prove generic external web cards. [Release notes](https://hub.sanytron.com/support/ultrabarx/release-notes), [release](https://github.com/Qinkunex/UltraWorkspace/releases/tag/v1.0.1.0).

The HA guide describes configuring a server URL and long-lived token, then adding discovered entities as CoreBAR cards. This is the most relevant published integration workflow for the user's requested widgets. Its UI details and security statements remain unverified until compared with the installed APP. [HA integration guide](https://hub.sanytron.com/support/ultrabarx/integrations/homeassistant).

## Documentation audit

Read all six upstream Markdown guides and LICENSE, two release descriptions, 15 GitHub issues with comments, 51 successful official product/support pages, and 96 posts across the 30 topics returned by the UltraBARX forum category. Three support URLs returned 404. The current GitHub tree at `d00e40f5167cca926b5e35a8225074a1994938f2` contains only those seven files, identical to the retained guides. The inspected Mac bundle and Windows ZIP contain no separate user manual in the searched document formats. Binary URL extraction found 101 unique paths, mostly service/library URLs, not a hidden remote-control manual.

Coverage includes setup, LineOS, widgets, integrations, all listed modules, troubleshooting, downloads, firmware, visual-guide text and captions, community app guides, and technical support replies. Six network-settings screenshots and the Windows-driver screenshot were inspected. Promotional videos and other screenshots were not individually reviewed. Raw pages remain in ignored `artifacts/vendor-docs/`; the retained inventory records exact coverage rather than claiming every page on the vendor's domains.

## Useful leads

| Finding | Evidence and next step |
| --- | --- |
| Android Settings has a documented entry | Sanytron says to open the notification panel and **hold its Settings gear**. The supplied screenshots show standard Android Settings with its search field. Try this before installing the settings helper; do not change network settings. [Vendor instructions](https://forum.sanytron.com/t/how-do-i-change-the-ip-address-after-initial-setup/342/2) |
| About can be hidden by the Settings row's gesture handling | An owner reports that holding an icon and dragging horizontally reveals About, while normal swipes leave the screen. This may explain our missing-menu observation. About is a LineOS version/update page, not a verified developer menu. [Issue 15](https://github.com/Qinkunex/UltraWorkspace/issues/15) |
| USB cable topology may matter | Sanytron reports success with USB-A-to-C plus a Mac adapter, and possible C-to-C trouble. A subsequent owner report still failed through a dock. Try a direct adapter path as a controlled test; this is not an established fix or proof of ADB. [Vendor reply](https://forum.sanytron.com/t/beta-testing-invitation-ultrabarx-for-macos/360/34), [follow-up](https://forum.sanytron.com/t/beta-testing-invitation-ultrabarx-for-macos/360/36) |
| A separate Windows USB interface exists in support evidence | The vendor's Zadig screenshot shows `CB01 (Interface 1)`, USB ID `1F3A:2000`, interface `01`, selecting WinUSB. Our Mac enumerated WCH `1A86:E229`. The screenshot does not identify the port, current-device mode or an ADB interface. Driver download was inaccessible; no driver was installed. [Issue 3](https://github.com/Qinkunex/UltraWorkspace/issues/3) |
| App Web UIs are app-specific | UltraNotes controls recording; UltraRadio controls playback; MA Mate serves configuration on a host-assigned port. These are useful capability-provider candidates, not whole-device screen/touch control. [UltraNotes](https://forum.sanytron.com/t/392), [UltraRadio](https://forum.sanytron.com/t/389), [MA Mate](https://forum.sanytron.com/t/387) |

The app-author guides mention ADB commands and wireless development, and community reports include device logs. They establish that some developers have access, but none of the reviewed posts gives a complete ADB-enablement procedure for this retail device. The [remote-control notes](remote-control.md) keep that distinction explicit.

## Claims that need qualification

- The FAQ promises full source, and SDK/CLI links point to the docs-only GitHub repository. No usable SDK or CLI artifact was found through those links. Community app documentation mentions a LineOS plugin specification without publishing that document in the forum post.
- Downloads mark manuals/datasheets as coming soon, while other pages say they are available. The LineOS overview's `2.1.0` claim was acknowledged as a mistake by support. Use the actual release artifacts as the version reference. [Support correction](https://forum.sanytron.com/t/where-can-download-v2-1-0/363/2)
- The Weather guide names OpenWeatherMap; shipped code and support identify AccuWeather. Built-in World Clock styling promises also exceed the visible editor; support describes other clock styles as future developer apps. [Weather and clock replies](https://forum.sanytron.com/t/beta-testing-invitation-ultrabarx-for-macos/360)
- Broad layout, SceneShift and cross-platform promises do not establish working shipped features. Preserve the hardware-verified five-slot limit and separate Mac host actions from USB HID. PC integration describes controlling the computer, not mirroring Android.
- Reset paths vary between pages. Codes `8888`/`9999` and older `3344`/`3355` are firmware-update selectors, not developer unlock codes. Do not use them to seek ADB.
- Older power descriptions are ambiguous. The specific [power notice](https://hub.sanytron.com/news/corebar-power-safety-notice) says fast charging uses USB-OTG; PC-LINK accepts only 5V.

These findings change the next diagnostics, not milestone completion. No hardware settings, firmware or profiles changed during this documentation audit.
