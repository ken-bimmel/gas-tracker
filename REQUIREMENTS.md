# Gas Mileage & Cost Tracker — Requirements

Status: Draft v0.6

## 1. Overview

A browser-only application for recording fuel purchases and tracking fuel cost and mileage across one or more vehicles. There is no backend: all logic and data live in the user's browser. Users can review records in the app and export them as CSV.

## 2. Goals and Non-Goals

**Goals**
- Fast entry of a fuel purchase with all relevant cost, discount, odometer, and location data.
- Support multiple cars, with each purchase assigned to exactly one car.
- Compute mileage (MPG) and cost metrics from recorded data.
- Review, edit, delete, archive, and export records.
- Work well on mobile phones as well as desktop.
- Back up and restore all data (JSON) and import/export purchases (CSV).

**Non-Goals (v1)**
- No server, accounts, authentication, or cloud sync.
- No third-party API calls (no geocoding, price lookup, etc.).
- No tracking of non-fuel expenses (maintenance, insurance).
- No trend charts (MPG or price over time); possible in a later version.
- No Canadian provinces or US territories (US states and DC only).
- No tracking of which membership program was used or its fee; membership is a yes/no flag.
- No EV charging, and no non-US units: only US gallons, miles, and USD are supported (see Section 3).
- No partial-fill tracking: every purchase is assumed to fill the tank completely (see FR-17).

## 3. Constraints

- **Units and currency:** US customary units and US dollars only. Volume in US gallons, distance in miles, economy in miles per gallon (MPG), prices in USD (`$`). No unit or currency settings in v1.
- **Entirely client-side.** The app is built with **Vite** and produces a static bundle (HTML/CSS/JS) that can be deployed to any static host. There is no server-side code. (Because Vite output uses ES modules, it is not required to run from `file://`; it must work from any static host or a local static server.)
- **Mobile-first.** The UI is designed for phone use first (touch targets, one-handed entry, mobile keyboards and native pickers) and scales up to desktop. See NFR-3 and NFR-5.
- **Time zone:** Dates and times are captured and displayed in the device's local time zone.
- **No network dependency at runtime** after the initial load. Must work offline.
- **Persistence** via browser **IndexedDB** (not `localStorage`). Data stays on the device and is never transmitted.
- Supports current versions of Chrome, Firefox, Safari, and Edge, on desktop and mobile viewports.

## 4. Data Model

### 4.1 Car

| Field | Type | Required | Notes |
|---|---|---|---|
| id | string (UUID) | auto | Internal identifier |
| name | string | yes | Display name, unique among cars (e.g. "Civic") |
| make / model / year | string / string / int | no | Optional descriptors |
| initialOdometer | number | no | Optional starting odometer; lets the first fill-up compute a previous reading |
| defaultGasTypeId | string | no | Gas type pre-selected on new purchases for this car (see FR-30) |
| archived | boolean | auto | Default false. Archived cars are hidden from the car picker for new purchases but keep all history (see FR-2a) |
| archivedAt | timestamp | auto | Set when archived; cleared when restored |
| createdAt | timestamp | auto | |

### 4.2 Fuel Purchase

| Field | Type | Required | Notes |
|---|---|---|---|
| id | string (UUID) | auto | |
| carId | string | yes | Must reference an existing car |
| purchasedAt | date and time | yes | Defaults to the current local date and time when the form opens; editable with date and time pickers (see FR-5a) |
| gallons | decimal > 0 | yes | Total gallons purchased |
| pricePerGallon | decimal ≥ 0 | yes | Pre-discount price per gallon (USD) |
| discountPerGallon | decimal ≥ 0 | no | Default 0; must not exceed pricePerGallon |
| flatDiscount | decimal ≥ 0 | no | Default 0; one-time amount off the total |
| odometer | integer/decimal > 0 | yes | Current odometer reading at purchase |
| previousOdometer | number | derived | **Inferred**, not entered (see 5.3) |
| stationBrand | string | yes | Pre-filled from the last saved record (see FR-47). Chosen from the user's station list, or typed via "Other…" (which adds it to the list, see FR-36) |
| gasTypeId | string | no | Kind of gas (e.g. Regular, Premium, Diesel). Defaults to the car's default gas type; "Not specified" is allowed (see FR-30 to FR-35) |
| membershipUsed | boolean | yes | Default false |
| drivingType | enum: `highway` \| `city` \| `mixed` | yes for new records | Kind of driving since the previous fill-up. Required on every new purchase (default City on the form). Records created before this field existed, and imported rows that lack it, stay blank (see FR-43 to FR-46) |
| state | string | yes | US state or DC (two-letter code, selected from list). Pre-filled from the last saved record (see FR-47) |
| city | string | no | Free text; may be left blank. Pre-filled from the last saved record while the state is unchanged (see FR-48) |
| createdAt / updatedAt | timestamp | auto | |

### 4.3 Gas Type

| Field | Type | Required | Notes |
|---|---|---|---|
| id | string | auto | Seeded types use stable ids so backups merge cleanly |
| name | string | yes | Unique (case-insensitive), 1-40 characters |

The app starts with a typical list: **Regular (87), Mid-grade (89), Premium (91-93), Diesel, E85 (flex fuel)**. The list is seeded once (on first launch, or when upgrading from a version without gas types) and is then fully user-editable.

### 4.4 Derived Values (computed, not stored as user input)

- **Effective price per gallon** = `pricePerGallon − discountPerGallon`
- **Total cost** = `(effective price per gallon × gallons) − flatDiscount` (floored at 0)
- **Total savings** = `(discountPerGallon × gallons) + flatDiscount`
- **Net cost per gallon** = `total cost ÷ gallons` (reflects all discounts)
- **Miles driven** = `odometer − previousOdometer`
- **MPG** = `miles driven ÷ gallons` (see 5.4 for caveats)
- **Cost per mile** = `total cost ÷ miles driven`

## 5. Functional Requirements

### 5.1 Car Management
- **FR-1** The user can create, edit, archive, restore, and delete cars.
- **FR-2** Deleting a car that has purchases must warn the user and require confirmation; the user chooses to delete the car's purchases as well, or cancel. Orphaned purchases are not allowed. The confirmation dialog suggests archiving as the non-destructive alternative.
- **FR-2a** A car can be **archived** (e.g. when sold). An archived car keeps all of its purchases, which remain visible in Records, summaries, and exports. It no longer appears in the car selector on the Add Purchase form, and new purchases cannot be assigned to it. Archived cars are shown in a separate "Archived" section on the Cars screen, where they can be restored or permanently deleted. Records and exports include a filter/option for archived cars.
- **FR-3** The app must work with any number of cars, and the user can switch between them or view all cars together.
- **FR-4** On first launch with no cars, the user is prompted to create one before adding a purchase.

### 5.2 Recording Purchases
- **FR-5** The user can add a purchase by selecting a car and entering the fields in 4.2.
- **FR-5a** When the Add Purchase form opens, the date and time are automatically filled with the current local date and time. The user can change them using user-friendly pickers (native date and time inputs on mobile; accessible date/time pickers on desktop). The user does not have to type a date or time manually.
- **FR-6** The station brand input is a dropdown of the user's **gas station list** (see 5.2b), shown in the user's chosen order, followed by an **Other…** option that is always last. Choosing Other… reveals a required free-text field. Pre-selection on new purchases follows FR-47 (last saved record), falling back to the default station (FR-38) only when there are no records.
- **FR-7** Saving a purchase with Other… adds the typed brand as a new station at the **bottom** of the list (a name that already exists in the list, ignoring case, reuses the existing station instead of creating a duplicate). It stays in the list, and appears in the dropdown, until the user removes it.
- **FR-8** The form shows a live preview of the derived values (effective price, total cost, savings) as the user types.
- **FR-9** The form remembers the last selected car to speed up entry. Station brand, state, and city defaults are governed by FR-47 to FR-49.
- **FR-10** The user can edit and delete any existing purchase, with confirmation on delete.
- **FR-10a** The purchase form includes a **Gas type** selector listing the user's gas types plus "Not specified".

### 5.2a Gas Types and Settings
- **FR-30** Each car can have a **default gas type**, set in the car dialog (optional).
- **FR-31** On a new purchase, the gas type is pre-selected from the chosen car's default. If the user changes the car, the pre-selection follows the new car's default until the user picks a gas type manually; after that their choice is kept. The user can always choose a different type or "Not specified".
- **FR-32** A **Settings** screen lets the user add, rename, and delete gas types.
- **FR-33** Names must be unique (case-insensitive). A gas type that is used by any purchase or is the default of any car cannot be deleted; the app explains this and suggests renaming. Renaming updates every purchase and car that uses it.
- **FR-34** Purchases recorded before gas types existed show "Not specified" and are never modified by the upgrade.
- **FR-35** Records can be filtered by gas type (including "Not specified"), and the gas type is shown in the table, the mobile cards, and the CSV export.

### 5.2b Gas Station List (Settings)
- **FR-36** The Settings screen has a **Gas stations** section where the user can **add**, **delete**, and **reorder** stations. The order shown there is exactly the order of the dropdown on the purchase form, so frequently used stations can be moved to the top (move up, move down, and move to top controls; usable by touch and keyboard).
- **FR-37** New stations (added in Settings, via Other…, or discovered by an import) are appended to the bottom of the list. Names are unique (case-insensitive), 1-40 characters.
- **FR-38** The user can mark exactly one station as the **default**, or clear it. The default is pre-selected on new purchases (not on edits). Deleting the default station clears the default.
- **FR-39** Deleting a station only removes it from the dropdown. Existing purchases keep their station name unchanged, and when such a purchase is edited its own brand is still shown as a choice.
- **FR-40** "Other…" is not a record: it is always the last item of the dropdown and is shown in Settings only as a non-editable note.
- **FR-41** The list is seeded once with the typical brands (7-Eleven, BP, Casey's, Chevron, Circle K, Costco, Exxon, Kroger, Marathon, Mobil, Murphy USA, Phillips 66, Sam's Club, Sheetz, Shell, Speedway, Sunoco, Texaco, Valero, Wawa). When upgrading from a version without a station list, custom brands already used by existing purchases are appended to the bottom.
- **FR-42** Imports keep the list consistent: brands in imported CSV rows or backups that aren't in the list are appended at the bottom (matching existing names case-insensitively, using the existing spelling).

### 5.2c Driving Type
- **FR-43** The purchase form has a **Driving type** radio group with the options **Highway**, **City**, and **Mixed**, describing the driving done since the previous fill-up. It is a single-choice radio selection (not a dropdown), laid out so each option is a touch target of at least 44×44 px.
- **FR-44** On a new purchase, **City** is pre-selected. The field is required: a new purchase cannot be saved without a selection, and a missing selection shows a field-level error announced to assistive tech (NFR-4). Because City is pre-selected, this only matters if the user clears it or a record is loaded without a value.
- **FR-45** Existing records created before this field existed keep a blank driving type and are never modified by the upgrade. Editing such a record does **not** force a selection: the radio group is shown with nothing selected and the record may be saved with it still blank. Once the user picks a value on an existing record they may change it to another value but not clear it back to blank. (City is not pre-selected when editing a record that has no value.)
- **FR-46** Driving type is shown in the Records table and mobile cards (blank shown as "—"), can be used as a Records filter (Highway, City, Mixed, and "Not specified" for blank), and is included in the CSV export (FR-24) and JSON backup. The CSV import column is optional: a missing or empty value imports as blank, and any other value must be Highway, City, or Mixed (case-insensitive) or the row is flagged as an error in the import preview. Rows imported without a value remain blank and are not rejected.

### 5.2d Location and Station Defaults
- **FR-47** On a new purchase, **Station brand** and **State** default to the values of the **last saved record**, regardless of which car that record belongs to or which car is currently selected. "Last saved record" means the record with the most recent purchase date and time (`purchasedAt`), across all cars; ties are broken by creation time. Back-dating a new purchase therefore does not change the defaults unless it becomes the latest-dated record. Editing or deleting records recomputes which record is latest. If there is no saved record at all, State is blank and Station is blank unless a default station is set (FR-38), in which case the default station is pre-selected.
- **FR-48** **City** is auto-populated with the city of the last saved record (latest-dated, as defined in FR-47). If that record has no city, or there is no previous record, City is blank.
- **FR-49** If the user changes State from its pre-filled value, City is immediately reset to blank. Changing State back to the originally pre-filled value does not restore the city. Choosing a different Station brand does not affect City. The user can always overwrite or clear any pre-filled value, and the pre-filled values are not locked in: changing the selected car does not change them.
- **FR-50** These defaults apply only when adding a purchase, not when editing one; an edited record always shows its own saved station, state, and city. A last-saved station that has since been removed from the station list (FR-39) is still pre-selected for that one form (shown as a choice, as in FR-39) but is not re-added to the list unless the purchase is saved with it via the normal rules.

### 5.3 Previous Odometer Inference
- **FR-11** `previousOdometer` is never entered by the user. It is the `odometer` of the same car's immediately preceding purchase, ordered by date (ties broken by odometer, then creation time).
- **FR-12** For a car's earliest purchase, `previousOdometer` is the car's `initialOdometer` if set; otherwise it is empty and mileage metrics for that record show as "—".
- **FR-13** Inference is recalculated whenever a purchase is added, edited (date/time or odometer), or deleted, so the chain stays consistent. Back-dated entries are inserted into the correct position. Ordering uses the full date and time (ties broken by odometer, then creation time).
- **FR-13a** **Edit/delete impact warning.** Before saving an edit or confirming a delete that would change the previous odometer, miles driven, MPG, or cost per mile of other records, the app warns the user, states how many other records are affected (and which, e.g. "The next fill-up on Mar 3 will change from 31.2 to 28.9 MPG"), and requires confirmation. The same applies to adding a back-dated purchase that lands between existing records.

### 5.4 Validation
- **FR-14** Required fields must be filled; numeric fields must be valid numbers within range (see 4.2).
- **FR-15** An odometer lower than the previous reading (or higher than the following reading) shows a prominent warning (e.g. "This is lower than the previous reading of 10,300. Continue only if the odometer was replaced or reset.") but the user may save anyway. A record saved this way breaks the mileage chain: its miles driven, MPG, and cost per mile show as "—", and the next record's previous odometer is this record's odometer.
- **FR-16** Per-gallon discount greater than price per gallon is rejected.
- **FR-16a** **Duplicate warning.** If a purchase has the same car and odometer reading as an existing purchase, or the same car, gallons, and total cost within the same calendar day, the app warns the user that it looks like a duplicate, shows the matching record, and lets them either cancel or save anyway.
- **FR-17** MPG is only shown when previous odometer exists.
- **FR-17a** The app assumes the tank is filled to full at every purchase, so MPG is calculated as miles since the previous purchase divided by gallons in the current purchase. This assumption must be stated in plain text in the application, in at least these places: the Add/Edit Purchase form (near the gallons field), and the Records view next to the MPG column/summary. Suggested wording: *"Mileage assumes you fill the tank completely at every fuel stop. Partial fill-ups will make MPG inaccurate."* The same note is included in any help/about text.

### 5.5 Reviewing Records
- **FR-18** A records view lists purchases in a table showing: date and time, car, station, city/state, gallons, price/gal, discounts, total cost, odometer, previous odometer, miles, MPG, membership, driving type.
- **FR-19** The table supports filtering (by car, date range, brand, state, membership used, driving type) and sorting by any column. Default sort is newest first.
- **FR-20** A summary section shows, for the current filter: total gallons, total spend, total savings, average MPG, average cost per gallon, and average cost per mile.
- **FR-21** An empty state explains how to add the first record.

### 5.6 CSV Export
- **FR-22** The user can download purchases as a `.csv` file entirely in the browser.
- **FR-23** The user can export all cars together or a single car, and respect the active filters (choice offered at export time).
- **FR-24** Columns: car name, date and time (ISO 8601, local time), gallons, price per gallon, discount per gallon, flat discount, effective price per gallon, total cost, odometer, previous odometer, miles driven, MPG, station brand, gas type, membership used, driving type, state, city.
- **FR-25** CSV must be RFC 4180 compliant (header row, UTF-8, properly quoted/escaped fields), and values must be neutralized against spreadsheet formula injection (cells starting with `=`, `+`, `-`, `@` are prefixed).
- **FR-26** File name format: `gas-tracker-<car or all>-<YYYY-MM-DD>.csv`.

### 5.7 Data Safety
- **FR-27** Since data lives only in the browser, the app informs the user that clearing site data deletes records and recommends periodic CSV export.
- **FR-28** **(Required for v1)** JSON full backup export and import (all cars including archived status, all purchases, and all gas types; gas station list, order and default; backup format version 4, with version 1 to 3 files still importable; driving type is stored per purchase and is optional in the file) for backing up and moving between devices. Import shows a preview (counts of cars and purchases) and lets the user choose to replace existing data or merge; merge must not create duplicate records (matched by id; gas types and cars with the same name as an existing one are folded into it). Restoring a version 1 or 2 backup (which lack gas types or the station list) leaves the current gas types and station list untouched; backups older than version 4 import with driving type blank. Merging adds new stations at the bottom and never changes the current default. Imports are validated and rejected with a clear message if malformed; a failed import must not alter existing data.
- **FR-29** **(Required for v1)** CSV import for purchases, using the same columns as the CSV export (FR-24). Import validates every row, shows a preview with per-row errors and duplicate warnings (per FR-16a), maps rows to existing cars by name (offering to create missing cars), and only commits after the user confirms. Previous odometer, miles, MPG, and totals are recomputed rather than trusted from the file. The Gas type and Driving type columns are optional on import (see FR-46); gas type names are matched case-insensitively, and names that don't exist yet are created (and listed in the preview). A CSV exported by the app must re-import without loss.

## 6. Non-Functional Requirements

- **NFR-1 Privacy:** No analytics, tracking, or network requests carrying user data.
- **NFR-2 Performance:** Remains responsive with at least 10,000 purchase records across 20 cars.
- **NFR-3 Usability (mobile):** A purchase can be entered in under 30 seconds on a phone using one hand. Numeric fields use the appropriate mobile keyboards (`inputmode="decimal"`/`numeric`), touch targets are at least 44×44 px, and date/time use native mobile pickers. The layout works in portrait and landscape and avoids horizontal scrolling except in wide data tables.
- **NFR-4 Accessibility:** WCAG 2.1 AA target: keyboard navigable, labeled form fields, sufficient contrast, errors announced to assistive tech.
- **NFR-5 Responsiveness:** Designed mobile-first; usable from 320px wide up. On small screens the records table collapses to a card/list layout (not a horizontally scrolling table), and primary actions (Add Purchase) are reachable with the thumb. The app should be installable as a PWA and work offline (nice to have).
- **NFR-6 Precision:** Totals, discounts, and savings are displayed to two decimals (e.g. $32.00). **Price per gallon values (price, discount per gallon, effective price, and net cost per gallon) are always displayed and exported to three decimal places** (e.g. $3.499, $0.100); calculations avoid floating-point drift (e.g. integer cents/mills or a decimal library).
- **NFR-7 Reliability:** Storage failures (quota exceeded, storage disabled) surface a clear error rather than silently losing data.
- **NFR-8 Maintainability:** Calculation logic (derived values, odometer inference, duplicate detection, edit-impact analysis, CSV and JSON import/export) is isolated from UI code, written in TypeScript, and unit-tested with Vitest.
- **NFR-9 Tooling:** The project uses Vite for development and build, with `npm run dev`, `npm run build`, and `npm test` scripts. The app is written in **TypeScript** (strict mode) with **React** and **MUI (Material UI)** as the UI component library. MUI is used for layout, forms, dialogs, tables, and the date/time pickers (MUI X Date and Time Pickers). The theme must be mobile-first and meet the accessibility requirements in NFR-4.

## 7. Suggested Screens

1. **Cars** — list, add, edit, archive/restore, delete.
2. **Add / Edit Purchase** — form with live cost preview and date/time pickers prefilled to now.
3. **Records** — filterable, sortable table (cards on mobile), summary stats, export button.
4. **Settings** — manage the gas station list (add, delete, reorder, default) and gas types.
5. **Backup & Import** — JSON backup/restore and CSV import/export.

## 8. Acceptance Criteria (Samples)

- Given a car with purchases at odometer 10,000 and 10,300, when I add a purchase at 10,620, then its previous odometer is 10,300 and miles driven is 320.
- Given a back-dated purchase inserted between two existing ones, then the later record's previous odometer updates to the new record's odometer.
- Given price $3.50/gal, discount $0.10/gal, flat discount $2.00, and 10 gallons, then total cost is $32.00, total savings is $3.00, and net cost per gallon is $3.20.
- Given two cars, when I export "Car A only", then the CSV contains only Car A's rows.
- Given station "Other" with no text entered, then the form cannot be submitted.
- Given I reload the browser, then all cars and purchases are still present.
- Given I open the Add Purchase form, then date and time show the current local date and time, and I can change them with pickers.
- Given a price of $3.5 per gallon, then it is displayed as $3.500.
- Given I edit the odometer of a middle purchase, then I am warned which later records' mileage and MPG will change before I confirm.
- Given I enter a purchase with the same car and odometer as an existing one, then I am warned of a possible duplicate and can cancel or save anyway.
- Given a car whose default gas type is Diesel, when I open Add Purchase and choose that car, then Diesel is pre-selected; when I pick E85 myself and then switch cars, E85 stays selected.
- Given I move "Wawa" to the top of the station list in Settings, then it is the first option in the purchase form's station dropdown, and "Other…" is still last.
- Given I mark Costco as the default station, then a new purchase opens with Costco selected; and when I delete Costco from the list, no default remains.
- Given I choose Other… and enter "Pilot", when I save, then "Pilot" appears at the bottom of the station list (above Other…) and stays until I remove it.
- Given I delete a station that existing purchases use, then those purchases still show that station name.
- Given a gas type used by at least one purchase, when I try to delete it, then it is not deleted and I'm told to rename it instead.
- Given a database from before gas types existed, when the app upgrades, then existing records are intact (gas type "Not specified") and the typical gas types are available.
- Given I archive a car, then it no longer appears in the Add Purchase car selector, its purchases still appear in Records and exports, and I can restore it.
- Given I export a JSON backup and import it into an empty browser, then all cars (including archived) and purchases are restored identically.
- Given a CSV with an invalid row, then the import preview flags that row and nothing is saved until I confirm.
- Given a 360px-wide phone screen, then I can add a purchase and read the records without horizontal scrolling.
- Given I open Add Purchase, then Driving type shows City selected; when I choose Highway and save, the record stores Highway.
- Given a new purchase with no Driving type selected, then it cannot be saved and the field shows an error.
- Given a record created before driving type existed, when I edit and save it without choosing one, then it saves and the driving type stays blank ("—" in Records).
- Given my last saved record was Shell in Austin, TX for Car A, when I add a purchase for Car B, then Station is Shell, State is TX, and City is Austin.
- Given a fresh install with no records and no default station, then Station, State, and City are blank on the new purchase form.
- Given the form is pre-filled with TX and Austin, when I change State to OK, then City becomes blank; and when I change State back to TX, City stays blank.
- Given my last saved record has no city, then City is blank on the next new purchase and State and Station are still pre-filled.
- Given I back-date a purchase to last year and save it, then the next new purchase still pre-fills from the latest-dated record, not from the back-dated one.
- Given no records and Costco set as the default station, then a new purchase opens with Costco selected and State and City blank; once a record exists, Station follows the latest-dated record instead.
- Given a CSV without a Driving type column, then it imports with every row's driving type blank and no errors.

## 9. Open Questions

1. ~~**Units:**~~ Resolved: US gallons, miles, and USD only (Section 3).
2. ~~**Partial fills:**~~ Resolved: every fill is assumed to be a full tank (FR-17a). A "full tank" flag could be added in a later version.
3. ~~**Odometer anomalies:**~~ Resolved: warn and allow; the record breaks the mileage chain (FR-15).
4. ~~**Time of purchase:**~~ Resolved: date and time, prefilled with the current local date and time and editable via pickers (FR-5a).
5. ~~**Membership:**~~ Resolved: yes/no flag only.
6. ~~**State list:**~~ Resolved: US states and DC only.
7. ~~**Storage choice:**~~ Resolved: IndexedDB.
8. ~~**Tech stack:**~~ Resolved: Vite, TypeScript, React, MUI (NFR-9).
9. ~~**Charts:**~~ Resolved: deferred to a later version.
10. ~~**Mobile:**~~ Resolved: mobile-first design is required (NFR-3, NFR-5).
11. ~~**Edit and duplicate warnings, backup/import, car archiving:**~~ Resolved: all required for v1 (FR-2a, FR-13a, FR-16a, FR-28, FR-29).
