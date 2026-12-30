# TBC Media Manager — operating model

This branch adds an offline catalog and eligibility planner, not a deployed DAM.
Keep originals, personal information, rights evidence and catalog records outside the public repository and public web root. Use the existing private .tbc-media workspace only after verifying its exclusions. Never move originals without an inventory and verified backup.

## Classification
Types: photo, video, audio, design. Projects and tags are independent attributes, not duplicate files. Suggested tags: landscape, portrait, architecture, urban, product, events, editorial, documentary. Record orientation, dimensions, duration, capture date and location only after inspecting the actual media; strip sensitive location data from public derivatives.

## Lifecycle
Ingest (private/pending-review) → inspect media → classify → verify evidence → approve editorially → prepare derivative → validate actual derivative and channel → publish only with authorization → archive.
The catalog module hashes input bytes and classifies extensions, not actual media formats. Its publication planner is advisory until wired into every publishing path. Verify file signatures and rehash bytes before publication. Keep the rights record bound to the asset hash. A reviewer must inspect evidence; a populated evidence ID is not proof.

## Storage
Use a logical inbox, originals, projects, editing, rights, approved derivatives, publications, commercial products, historical archive and backups. No physical migration is authorized. No new cloud resources or billing. Existing public repository assets are not private merely because a catalog labels them private.

## Next gates
Integrate with existing media publish pipeline, add private persistent catalog, authenticated server-side admin, media decoding, watermark and metadata processing, derivative provenance, audit log and backup restore tests. Social APIs and cloud storage require verified permissions and cost controls. No production deployment or real payments.
Run: node --test tests/copyright-rights-gate.test.mjs tests/dam-catalog.test.mjs
