# Bridge persistence

The local server opens a private PGlite data directory. Hosted mode uses
PostgreSQL. Both run the Drizzle migrations in `drizzle/`. The database stores
workspace ownership, preferences, connection settings, pairing credentials,
configuration selection and hardware recovery state. Native projects and their
snapshots still use the vendor's `.umpf` format.

The deployment key must be 32 random bytes encoded as standard base64.
Keep it with the deployment's secrets and back it up separately. AES-256-GCM
binds credentials to their workspace and record, so the database alone cannot
recover them. Losing the key means reconfiguring provider credentials and
pairing the device again.

## Import existing data

Stop every Ultra Craft bridge, desktop client, or script that can change the
private data directory. Use the same data directory and native configuration
source paths for the importer and server.

1. Initialize the new workspace with its local owner or the provisioned hosted
   owner.
2. Run the server's legacy import command, or call `importLegacyFiles` with the
   initialized repository, the existing `sourceDirectory`, and a private
   `backupDirectory` outside it. List external configuration source `.umpf`
   paths in `sourceFiles`.
3. Verify the returned file and record counts. Retain the checksum-named backup
   and keep the original state files and native bundles in place.
4. Start database mode and check that the active configuration, devices,
   providers, and pending recovery state are present before allowing writes.

The importer copies recognized mutable state, native working copies, snapshots,
asset journals and cached packages. Its manifest records byte counts and SHA-256
checksums. External source copies live under
`files/sources/<SHA-256 of absolute source path>/<filename>`. A rerun with the
same import ID and files returns the existing result. An import with the same
ID and changed files fails. Imported JSON files stay intact and the bridge
refuses to initialize over an existing file without its database record.

## Backup and restore

1. Stop the server and any external writer. Keep the PostgreSQL service running
   for a logical database dump.
2. For local mode, copy the closed PGlite directory. For hosted mode, run
   `pg_dump --format=custom --file=ultra-craft.dump` with the deployment's
   PostgreSQL connection configured through its environment or service file.
3. Copy the private data directory and each referenced configuration source.
   Include the external credential key in the deployment's separate secret
   backup. Record hashes and retain the database and files as one backup set.
4. Restore into a fresh PGlite directory or an empty PostgreSQL database
   using `pg_restore --exit-on-error --dbname=<restore-database> ultra-craft.dump`.
   Restore native files to the original paths before starting the server.
5. Start the server with its original key and verify the restored settings,
   configuration and recovery markers before any hardware write.

Only one process may use a local PGlite directory. Hosted operation ownership
requires a direct PostgreSQL session or session pooling. Device operations
take a database lease and record a pending state before sending a command.
An interrupted operation needs explicit reconciliation. A database journal
entry records the bridge outcome, and device verification remains part of each
hardware operation.

## Verification

Run `pnpm --filter @ultra-craft/database test` to use persistent temporary
PGlite directories. Set `REDESIGN_TEST_DATABASE_URL` to a disposable PostgreSQL
database to run the same driver tests there.
