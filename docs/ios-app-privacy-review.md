# Nova Tutoring iOS App Privacy review

Unpublished candidate worksheet for the release owner. Apple’s public listing and its signed binary are separate from this development tree. The configuration in `app.json` supplies Expo’s clean prebuild. The checked-in `ios/NovaTutoring/PrivacyInfo.xcprivacy` is the native target resource.

### First-party collection declared in the candidate

Each row is linked to the account. The reviewed first-party paths use none of these types for cross-company advertising or data brokerage. The owner still needs the signed archive’s SDK report and actual provider settings before answering tracking questions for the whole app.

| Apple data type | Purpose | Candidate evidence |
| --- | --- | --- |
| Name | App Functionality | Public enrollment is paused in the candidate. Earlier builds solicited “Name,” and a permitted shipping form may collect a recipient’s name. Review the retained records and enabled release paths before changing the published answer. |
| Email Address | App Functionality | Supabase Auth retains the sign-in and recovery address. |
| User ID | App Functionality | Supabase user UUID and public-facing username scope the profile, Journal, progress and entitlements. |
| Photos or Videos | App Functionality | A chosen profile image is uploaded to the account’s avatar object. The implementation accepts JPEG, PNG and WebP. |
| Other User Content | App Functionality, Product Personalization | Signed-in saved Journal entries synchronize. Separately, optional Ask Nova tutoring can retain prompts, replies and summaries to tailor subsequent answers. Personal Journal text contributes to synchronization only. |
| Gameplay Content | App Functionality | The signed-in Island stores XP and level under the profile. |
| Product Interaction | App Functionality | Signed-in streak activity and progress support account continuity. Local adaptive-interest selections and local study records have a separate boundary. |
| Purchase History | App Functionality | StoreKit verification and restore associate transaction references, product and subscription entitlement with the account. |

Code references include `app/(auth)/register.tsx`, `app/context/UserContext.tsx`, `app/_lib/journalStorage.ts`, `app/context/IslandContext.tsx`, `app/context/StreakContext.tsx`, `server/server.py` and `server/apple_subscriptions.py`.

### Decisions before submission

| Surface | Release evidence or decision needed |
| --- | --- |
| Apple’s existing label | The published listing identifies linked Purchase History, Other User Content and User ID for Analytics, and those three plus Email Address for App Functionality. Compare current App Store Connect answers against actual destinations, SDK collection and operator use. An incomplete analytics implementation in source cannot justify removing an existing answer. |
| Guest AI and Device ID | Earlier builds generated and sent a durable installation ID for guest quota accounting. Hashing on the server still allows usage correlation. The integrated guest Ask path uses local story clues, attempts to remove the legacy identifier from device storage, and omits guest quota lookups. Historical quota records have a separate operator-run purge with an approved cutoff. Check clean install, upgrade, direct Ask entry, account switching and embedded SDKs on the signed build before deciding its Device ID answer. |
| Eligibility, consent and age | The Ask service checks a verified, non-anonymous account, server-controlled eligibility, and current disclosure consent before a transfer to OpenAI. The consent table stores the account ID, disclosure version and a random revision used to prevent stale memory writes. Review the disclosure choice under Product Interaction or Other Data Types. The owner must define how eligibility is established and which markets it covers. Check the signed build, all deployed routes, withdrawal and provider retention. |
| Physical merchandise | The US shipping form opens only after the server enables checkout and verifies a signed-in, non-anonymous account. Nova sends the recipient’s name and postal address to its order service. Hosted Stripe Checkout asks for shipping details again and collects a phone number. Verified payment binds those details and an email address to the server order. Resend delivers fulfillment and receipt emails. An interrupted start leaves an account-scoped retry timestamp on the device. Confirm the signed build’s flags, retained order and email records, retention periods and deletion exceptions with the owner before enabling purchases. Review linked Name, Physical Address, Phone Number, Email Address and Purchase History for App Functionality. |
| Support | Opening the support mail composer lets the user send a separate message. Review Customer Support against the actual workflow and Apple’s optional-disclosure criteria. |
| Payment information | Verify that the shipped path gives Nova only order references and entitlements. Card details entered with a processor require a separate review if accessible to Nova or retained by its SDKs. |
| SDKs, diagnostics and tracking | Inspect the signed application and SDK manifests, including React Native, Expo and Stripe. Verify analytics hooks, provider logging, IP use, crash/performance telemetry, retention and advertising arrangements. Select Device ID, Diagnostics, Location, Analytics or Tracking only according to verified behavior. A hosted web log or an SDK dependency alone cannot determine these answers. |

Guest Journal entries, drafts, recovered clues and local preferences are device-only in the reviewed storage paths. User-directed exports and OS/device backups have separate destinations. Confirm the final native binary and applicable SDK behavior, including backup and telemetry, against this worksheet. The revised [November 29 review draft](https://docs.google.com/document/d/1pX3AaeQ33NKiN_I4bQkXGUpbQbQQ_lhC3KySqxpgjGU/edit) and [App Privacy recommendations](https://docs.google.com/document/d/14QjoMCNOOqpl8eL4XE-jRmJsrL2d48pDeILLkF4NVy4/edit) distinguish the local candidate from historical guest trials. Production exposure, retention of previously collected identifiers and the signed archive remain open.

### Source references

[Apple data types and disclosure criteria](https://developer.apple.com/app-store/app-privacy-details/) · [Apple manifest keys and archived privacy report](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests) · [Expo prebuild configuration](https://docs.expo.dev/guides/apple-privacy/) · [Nova App Store listing](https://apps.apple.com/us/app/nova-tutoring/id6758673903)
