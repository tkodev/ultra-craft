# Profile formats

## Browser development profiles

`public/profiles.mjs` owns the internal `.ultracraft.json` format. It is not a native .umpf file or a deploy payload.

```json
{
  "format": "ultra-craft",
  "version": 1,
  "name": "Servers",
  "widgets": [
    {"id": "nas", "kind": "truenas", "sourceId": "truenas", "name": "TrueNAS", "sensor": ""},
    {"id": "stats", "kind": "beszel", "sourceId": "beszel", "name": "Beszel", "sensor": "cpu-sensor"}
  ]
}
```

Profiles have up to eight widgets. Names are nonempty and at most 100 characters. IDs contain letters, numbers, underscore, or hyphen, with length 1–80; widget IDs are unique within a profile. `kind` and `sourceId` each accept truenas/beszel. Sensor keys are at most 200 characters. Validation returns only explicit allowed fields, excluding imported credentials and unknown metadata.

Browser storage key: `ultra-craft.profiles.v1`. Stored profiles additionally have an internal profile ID. Export omits that profile ID. Loading validates 1–50 profiles and unique profile IDs. The editor supports creation, rename, duplicate, deletion, import/export, widget settings, and left/right ordering.

## Native .umpf: observed SQLite schema

| Table | Contents |
| --- | --- |
| json_store | Typed records; k1–k4 indexes; JSON text in columns/data; sort_id ordering |
| file_store | Binary attachments, associated through owner_id/file_name |
| property_store | Desktop editor properties |

Observed record types include mate, host, module, profile, profileCbWidget, and plugin. Host JSON may contain a token. Native widget rows reference a profile's database row ID through k1. Profile module associations include keys such as `profile_2`; these are not interchangeable with browser UUIDs or hardware UIDs.

Preserve `deploymentData.id`, widget `columns.uid`, and hardware `param.uid` according to their actual roles. Do not regenerate them as part of cosmetic edits. Three observed timestamp triggers are recognized by exact definitions; an arbitrary database trigger is not accepted as trusted native schema.

Desktop Plugin records contain metadata/configuration in json_store and attachments named `icon` and `pack` in file_store. The pack attachment is a ZIP, distinct from standalone Android APP packages.

## Implemented native editing

Browser configuration import selects a private uploaded source without restart. `NATIVE_PROJECT_FILE` remains the initial fallback; see [configuration operation](../operations/local-development.md#configuration-importexport). Initial import requires a closed file without pending WAL/journal data and publishes a validated private working copy named `artifacts/native-editor-<path-hash>.umpf`. An invalid import leaves no working copy. Edits operate on that copy: create an empty profile, change default, rename profile/widget, and reorder widgets within one profile. Reordering requires the exact existing ID set. Default selection updates the observed preferred field and index transactionally.

Export preserves unknown records, parameters, attachment data, and module bindings. It clears known host token fields and runs VACUUM so old token bytes are removed. This is targeted token cleanup, not a guarantee that arbitrary third-party plugin data contains no secrets. Inspect any export before sharing it externally.

Tests use fixture databases and cover original preservation, unknown data, bindings, reorder rejection, new/default profiles, and known-token removal. A local original export was also checked before/after web editing. Unchanged and renamed exports have opened in UltraWorkspace. Native app actions may independently modify an opened project, including saving a new pairing token.

## M1 local verification

On 2026-11-06, an unchanged export and a minimal profile rename each passed export, reimport, and reexport through the Ultra Craft adapter. Schema, records, properties, and bindings survived except intended changes and update timestamps. SQLite integrity/foreign-key checks passed; the source remained byte-identical; known host-token bytes were absent from exports. These are adapter checks, not official UltraWorkspace compatibility tests.

The first private baseline contains one profile, three widgets (TIME, SENSE_CUBE, SENSE_CUBE_RADAR), and two module records labelled Dot Key and Sense Cube. A fresh backup of the closed original project also contains two plugins and four attachments. All four attachment records survived an adapter rename/export unchanged. The renamed export's loopback copy reopened with both plugin groups and icons visible.

Stored module-widget `deploymentData.param.uid` points to a module database row ID in this sample. Dot Key actions reference `profile_<row ID>`, and the TIME widget's editor UID differs from its deployment ID. Preserve these distinctions. The [desktop serializer](desktop-deployment.md) now explains this: gateway configuration deliberately assigns module row IDs as device endpoint UIDs, while profile widgets retain their stored deployment data.

After the user closed the original project, the unchanged cleaned export opened in UltraWorkspace 1.0.1.0. Its Default Profile, Clock, temperature/humidity and presence widgets appeared, and the temperature/humidity editor resolved its Sense Cube binding. The user accepted the desktop's pairing prompt caused by token removal; Ultra Craft's existing token still authenticated afterward.

The newer renamed export also reopened, with only its host connection redirected to a local simulator. All non-host records and attachments matched the adapter output. Its actual profile/gateway payloads matched the reconstruction. The subsequent hardware test confirmed the temporary and restored profile names after separate reconnects. The owner confirmed the baseline is current and the clock, Sense Cube widgets, and Dot Key still behave as before. Private inputs/results stay in ignored `artifacts/m1/`; the [capture summary](../research/evidence/m1-desktop-capture.json) contains no credentials or hardware identifiers.

## Authority and recovery policy

Use an imported native project as the editable source of truth. Device inventory is an observation, not an import or proof that project and hardware match. The recovered read protocol cannot retrieve complete profiles, so automatic reconciliation of external widget edits is not supported.

Before enabling deployment, onboarding must identify the intended device and have the owner confirm that the imported project represents the configuration they want to manage. Preserve a verified baseline and every last-applied project. Use one configuration writer at a time. After edits in UltraWorkspace or on the device, require an updated authoritative project before applying further changes; unchanged profile names do not prove unchanged settings. Baseline and per-deployment confirmation are implemented; complete external widget-change detection remains unavailable.

`native:backup` provides exact local file recovery, separately from the token-cleaned sharing export. It preserves all database bytes, including unknown tables and attachments, and verifies integrity and SHA-256 before restoring to a new file. It does not back up installed applications, external icon/media files, automation outside the project, device runtime state, or pairing stored elsewhere. Device deployment may also reset runtime fields absent from its DTO. Do not label file restoration as device restoration.
