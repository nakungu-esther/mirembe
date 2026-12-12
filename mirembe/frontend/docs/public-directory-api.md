# Public directory and extended registration: API contract

The frontend's Find Support directory, public organisation profiles and six-step registration need the backend changes below. The frontend is already built against them.

Until these endpoints exist, the frontend shows a "not available yet" state rather than invented results. It detects a missing endpoint from a `404` whose message starts with `No route for`, or from a `501`.

Frontend sources:
- types: `src/types/directory.ts`
- client: `src/services/directoryService.ts`
- category, type and availability constants: `src/constants/directory.ts`

## 1. Enumerations

```
OrganizationType     NGO | CBO | REHABILITATION_CENTRE          (today: NGO | CBO)
ServiceCategory      EDUCATION | FOOD_NUTRITION | HEALTHCARE | CHILD_PROTECTION | SHELTER |
                     DISABILITY | LIVELIHOODS | WOMEN_FAMILY | REHABILITATION | COUNSELLING |
                     EMERGENCY | OTHER
ServiceAvailability  AVAILABLE | LIMITED | WAITLIST | UNAVAILABLE
```

`ServiceCategory` is the directory taxonomy and is not the same as today's `SupportCategory` (used by reports, support requests and referrals). The backend has two options:
- extend `SupportCategory` and migrate the existing values; or
- keep the directory taxonomy on `Service` only, with a mapping for referral matching.

Suggested mapping from the existing values:
- `FOOD` → `FOOD_NUTRITION`
- `HEALTH` → `HEALTHCARE`
- `PROTECTION` → `CHILD_PROTECTION`
- `LIVELIHOOD` → `LIVELIHOODS`

Rehabilitation centres need a role decision. Either add a `REHABILITATION_CENTRE` role, or have them act as NGOs: they receive referrals and deliver services.

## 2. Public directory (no authentication)

Both endpoints must apply the publication rules on the server:
- Only organisations with `verificationStatus = VERIFIED` are returned. PENDING, UNDER_REVIEW and REJECTED organisations are never returned.
- Only active services are returned.
- Nothing about beneficiaries, reports, cases, referrals, interventions, users, verification documents, registration numbers or internal notes is returned.
- Rate limiting applies, as on the other public endpoints.

As a second safeguard, the frontend also drops any record whose `verificationStatus` is not `VERIFIED`.

### `GET /api/directory/organizations`

Query parameters (all optional):

| Param          | Meaning                                                                          |
| -------------- | -------------------------------------------------------------------------------- |
| `search`       | Case-insensitive match on organisation name, service name or service description |
| `category`     | `ServiceCategory`: the organisation has an active service in it                  |
| `district`     | Head-office district, organisation `districtsServed`, or a service's `districtsServed` |
| `type`         | `OrganizationType`                                                               |
| `availability` | `ServiceAvailability`                                                            |
| `page`         | Starts at 1                                                                      |
| `pageSize`     | The frontend sends 12; cap at 50                                                 |

When `category` is set, `availability` should apply to the services in that category.

Response (the platform's usual paged envelope):

```json
{
  "data": [
    {
      "id": "uuid",
      "name": "string",
      "type": "NGO",
      "verificationStatus": "VERIFIED",
      "verifiedAt": "ISO date | null",
      "district": "Gulu",
      "districtsServed": ["Gulu", "Amuru"],
      "description": "string | null",
      "eligibilitySummary": "string | null",
      "availability": "AVAILABLE",
      "acceptsPublicEnquiries": true,
      "services": [{ "id": "uuid", "name": "string", "category": "EDUCATION", "availability": "AVAILABLE" }],
      "location": { "latitude": 2.7746, "longitude": 32.299, "precision": "EXACT" }
    }
  ],
  "meta": { "page": 1, "pageSize": 12, "total": 1, "totalPages": 1 }
}
```

Suggested default order: organisations whose services are available first, then by name.

### `GET /api/directory/organizations/map`

Used by `/find-support/map`. It takes the same filters as the list endpoint, except `page` and `pageSize`, and returns every match up to a server cap (suggested: 500).

Register this route **before** `/:id`, otherwise `map` is taken as an id.

```json
{
  "data": [ "...summary objects, as in the list endpoint" ],
  "meta": { "total": 42, "withoutLocation": 3, "truncated": false }
}
```

- `withoutLocation` is the number of matches whose `location` is `null`.
- `truncated` is `true` when the cap cut the results short.

Each object is the summary shape from the list endpoint, including `location`. The frontend:
- places `EXACT` locations as pins, coloured and lettered by type (N, C, R);
- draws `APPROXIMATE` locations as a 2.5 km shaded area, never as a pin;
- shows organisations with `location: null` in the list only.

### Location rules (server-side, required)

**Exact locations.** `location` contains the coordinates the organisation registered only when:
- its `locationVisibility` is `EXACT`, **and**
- it provides none of these services: `SHELTER`, `REHABILITATION`, `CHILD_PROTECTION`, `WOMEN_FAMILY`, **and**
- it is not a `REHABILITATION_CENTRE`.

Administrators may also force the general-area view for safety.

**Approximate locations.** In every other case the server returns `precision: "APPROXIMATE"` with a point it has moved by a random offset of about 1–2 km. That offset is computed once and stored, so the true position cannot be averaged out across requests. The real coordinates must never appear in a public response.

**What is never in a public response:**
- the location of a beneficiary, report or case;
- the registered address of an organisation shown as an approximate area. Leave `address` `null` on its profile.



`404` if the organisation does not exist or is not VERIFIED. Do not distinguish the two cases.

```json
{
  "data": {
    "...every summary field above, except services": "",
    "email": "string | null",
    "phone": "string | null",
    "website": "string | null",
    "address": "string | null",
    "communitiesServed": "string | null",
    "operatingHours": "string | null",
    "availableCapacity": 12,
    "requiresReferral": false,
    "howToRequestSupport": "string | null",
    "services": [
      {
        "id": "uuid", "name": "string", "category": "EDUCATION", "availability": "AVAILABLE",
        "description": "string | null", "assistanceType": "string | null", "eligibility": "string | null",
        "districtsServed": ["Gulu"], "targetBeneficiaries": ["Children"], "availableCapacity": 20,
        "referralRequirements": "string | null", "applicationInstructions": "string | null"
      }
    ]
  }
}
```

`email` and `phone` are the organisation's official contact details. Never return the account administrator's personal email or phone.

## 3. Registration: `POST /api/auth/register`

The `organization` and `contact` envelopes are unchanged; the new fields are additions.

The current backend's Zod schema strips unknown keys. Until it is extended:
- `registration`, `services`, `delivery`, `website` and `contact.phone` are silently dropped;
- `type: REHABILITATION_CENTRE` is rejected with a validation error, which the frontend shows as "not accepted yet".

```json
{
  "organization": {
    "type": "NGO | CBO | REHABILITATION_CENTRE",
    "name": "string", "description": "string", "email": "string", "phone": "string",
    "district": "string", "address": "string", "website": "string?",
    "location": { "latitude": 2.7746, "longitude": 32.299, "visibility": "EXACT | APPROXIMATE" },
    "registrationNumber": "string",
    "districtsServed": ["..."],
    "availableCapacity": 0,
    "registration": { "kind": "NGO", "...": "see below" },
    "services": [
      {
        "category": "EDUCATION", "name": "string", "description": "string", "assistanceType": "string",
        "eligibility": "string", "districtsServed": ["..."], "targetBeneficiaries": ["..."],
        "availability": "AVAILABLE", "availableCapacity": 20,
        "referralRequirements": "string?", "applicationInstructions": "string"
      }
    ],
    "delivery": {
      "districtsServed": ["..."], "communitiesServed": "string?", "operatingHours": "string",
      "availability": "AVAILABLE", "availableCapacity": 0,
      "acceptsPublicEnquiries": true, "requiresReferral": false
    }
  },
  "contact": { "fullName": "string", "email": "string", "phone": "string", "password": "string" }
}
```

**How the frontend fills the existing fields:**
- `registrationNumber`: the primary number for each type:
  - NGO: NGO Bureau number
  - CBO: CBO registration number
  - Rehabilitation centre: legal registration number
- `organization.districtsServed`: the union of the delivery districts and every service's districts.

**`registration` by type.** Validate it as a discriminated union on `kind`, which must equal `type`.

| kind                    | Required                                                                        | Optional                                  |
| ----------------------- | ------------------------------------------------------------------------------- | ----------------------------------------- |
| `NGO`                   | `ngoBureauNumber`, `permitNumber`, `permitExpiry` (YYYY-MM-DD, not in the past) | `ursbNumber`, `certificateNumber`         |
| `CBO`                   | `cboRegistrationNumber`, `registrationDistrict`                                 | `certificateNumber`, `permitNumber`       |
| `REHABILITATION_CENTRE` | `legalRegistrationNumber`, `licenceType`, `licensingAuthority`, `licenceNumber` | `licenceExpiry` (not in the past)         |

Rehabilitation centres must not be required to give an NGO Bureau number.

**Services:**
- At least one service is required. Every category used must contain at least one service.
- An organisation may list services in any number of categories, including all of them.
- Create every service in the same transaction as the organisation and its user.

**Response.** Include the saved services so the frontend can confirm them:

```json
{ "data": { "organization": { "id": "...", "name": "...", "type": "NGO", "verificationStatus": "PENDING",
  "services": [{ "id": "...", "name": "...", "category": "EDUCATION" }] } } }
```

If `services` is missing from the response, the confirmation screen tells the organisation that its services were not confirmed and asks it to check them after signing in.

**Field errors.** The frontend maps these paths to the matching inputs and step:
- `organization.registration.<field>`
- `organization.services.<index>.<field>`
- `organization.delivery.<field>`
- `contact.phone`

**Location.**
- Validate that latitude is between −1.6 and 4.4 and longitude between 29.4 and 35.1 (Uganda).
- `visibility` is the organisation's own choice. The frontend preselects `APPROXIMATE` for rehabilitation centres and for organisations offering shelter, rehabilitation, child protection or women and family support.
- The server still applies the location rules above, whatever the organisation chose.

**Geocoding.** Address search runs in the browser against a Nominatim-compatible service, only when the user presses "Find my address on the map". Configure it with `VITE_GEOCODER_URL`; map tiles with `VITE_MAP_TILE_URL`. The public OpenStreetMap servers are fine for development and light use. Production traffic needs a provider you have an agreement with, under their usage policies.

**Rules that do not change:**
- The status is always PENDING.
- The role is derived from the type, never from the request.
- No public ADMIN registration.
- Registration rate limiting stays in place.

## 4. Data model additions (suggested)

**`Organization`:**
- `latitude`, `longitude`, `locationVisibility`, plus a stored `publicLatitude` / `publicLongitude` for the offset point
- `website`, `communitiesServed`, `operatingHours`
- `availability` (`ServiceAvailability`)
- `acceptsPublicEnquiries`, `requiresReferral`
- `howToRequestSupport`
- `registrationDetails` (JSON, or typed columns per kind)

**`Service`:**
- `assistanceType`
- `districtsServed String[]`
- `targetBeneficiaries String[]`
- `availability`
- `availableCapacity Int?`
- `referralRequirements`
- `applicationInstructions`

**`User`:** `phone`.

Directory search would benefit from indexes on `Service(category, isActive)` (already present) and on `Organization(verificationStatus, district)`.

Organisations should be able to edit their services, delivery details and availability after registration, so the public listing stays current. Today's `/api/services` endpoints are the place to extend.

---

## Find Support (service search)

Public, read-only, no authentication. Rate limited per IP (`RATE_LIMIT_PUBLIC_SEARCH`, default 300 per 15 minutes).
Searching never creates a report, support request or referral; "Report a need" (`POST /api/reports`) is a separate journey.

A service is public when it is active, `isPubliclyListed` is true, and its organisation is `VERIFIED` with a verification that has not lapsed.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/public/services` | Search public services. Paged: `{ data, meta: { page, pageSize, total, totalPages } }` |
| `GET /api/public/services/categories` | Directory categories with `serviceCount` of public services |
| `GET /api/public/services/:id` | One public service (404 for unknown, inactive, unlisted or unverified alike) |
| `GET /api/public/organizations/:id` | Public organisation profile with its publicly listed services |
| `GET /api/public/locations/districts` | Districts with at least one public service, with `serviceCount` |

Query parameters of `GET /api/public/services` (all optional; unknown parameters are rejected with 400):

| Parameter | Values |
| --- | --- |
| `category` | A `SupportCategory`, case-insensitive (`education`, `WOMEN_FAMILY`) |
| `district` | District name. Matches the service's districts, or its organisation's when the service lists none |
| `subCounty` | Matched against the communities the organisation says it serves (no structured sub-county data exists) |
| `keyword` | 120 chars max. Service name, description, assistance type, eligibility, organisation name, category label |
| `beneficiary` | `myself`, `child`, `family`, `disability`, `community`, `someone_else`. Matched against the structured target beneficiaries; "Anyone in need" matches every group; `myself` and `someone_else` do not restrict |
| `urgency` | `urgent`, `soon`, `not_sure`. Ordering only: `urgent` lists services with a stated number of open places first. Never filters, never changes availability |
| `type`, `availability` | As in the directory |
| `page`, `limit` | Default 1 and 10; `limit` max 50 (`pageSize` is accepted as an alias) |

Each result carries the service fields of `PublicService`, plus `availabilityUpdatedAt`, `requiresReferral`, `howToAccess` and
`organization: { id, name, type, verificationStatus, verifiedAt, district, acceptsPublicEnquiries, operatingHours, contact: { email, phone, website } }`.
`availability` is as reported by the organisation; `availableCapacity` is `null` when no number of places was given, and the UI then says so instead of implying capacity.
