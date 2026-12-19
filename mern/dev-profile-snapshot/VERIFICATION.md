# Player profile source audit
This snapshot records publicly reported biographical facts, not a guarantee that all fields are correct or complete. See manifest.json for source URLs, row counts, coverage, and aggregate status counts. source-review.json lists qualifying players requiring reconciliation.
 
Identity joins: exact NBA ID and normalized name or corroborating birth date for the historical NBA dataset; Basketball Reference slug or NBA-ID crosswalk for historical birth/school data; normalized name plus exact date of birth for RealGM and ESPN (or a validated ID crosswalk); NCAA school/team and name match, plausible pre-NBA season, and height plausibility when available. NCAA matches without a common NBA ID are provisional single-source records.
 
Status definitions:
- cross_checked: data values agree across separately named source families. These may rely on common underlying reporting; this is not independent verification of the original event.
- source_consistent: multiple NBA-origin records agree; not considered independent.
- single_source: available from one source or source family only.
- review_differing_lists: school histories may list different stages or transfers, so manual review is needed.
- conflict_review: reported values conflict; original record is preserved or a specifically cited primary source is preferred where no value was present.
- candidate_review: an archived NBA draft code suggests an undrafted player, but no explicit label has yet been matched.
- unknown: no sufficiently supported value.

A positive draft year/round/overall pick is compared to NBA bio and draft records. RealGM's pick is within the round; compare it only to the NBA draft archive's within-round pick. A negative sentinel alone is not used to assign Undrafted. Explicit Undrafted matches do not replace a contradictory positive draft or conflicting record. Hometown is separate from birthplace and school location. Headshot URLs are reported candidates, not verified image content. RealGM game participation records identify pre-NBA non-NBA team seasons; no full historical box-score dataset is included.

Import: from mern, run `node import-development.js` to validate without connecting to MongoDB, then `node import-development.js --apply` to activate the verified-count snapshot in player_development. No existing source players or season-stat records are modified. Run `node test-development-pathway.js` for deterministic profile checks.
