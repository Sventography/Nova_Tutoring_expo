# Build 113 stability pass

December 16, 2026 · Follow-up to the [original walkthrough](BUILD_113_WALKTHROUGH.md) at [8a3a85c](https://github.com/Sventography/Nova_Tutoring_expo/commit/8a3a85ce58a235c6d3b453db82113e845fd1dc62).

**Keep the launch on hold.** This branch still identifies as Build 113. It has no new TestFlight binary. Production services and the database have not changed.

## Verification

| Check | Evidence |
| --- | --- |
| TypeScript | Fresh install from the lockfile with lifecycle scripts off, Node 22.23.5. The full app typecheck passed. The old cache lacked expo-speech 14.0.8. The complete check also found an obsolete sound bench argument in the interest garden, now removed. |
| Mobile bundles | Local Expo exports completed for both iOS and Android using isolated configuration. All 225 assets referenced by each platform were present. No native signing, installation, distribution or paid build. |
| App checks | All 118 test scripts passed across the suite and focused reruns, including the four original pillow images verified against their Git LFS hashes. Synthetic UI, storage, audio and database checks cannot establish physical-device behavior. |
| Backend | The full Python run discovered 239 tests. The 237 enabled tests passed. Both optional checks for certificates and legacy account updates passed separately with their dependencies installed. The final Shop run passed all 47 tests, including an additional size mismatch test. The previous GitHub failure about the transcription failure log was reproduced and fixed. |
| Wallet and Shop SQL | Synthetic PostgreSQL tests covered net quiz credits of 0–5, duplicate submissions, catalog reconciliation, exact price and size matching, role permissions and order identity. The proposed SQL stays in pending-review. |

## What changed

- **Crashes and memory.** The Island had a 250 ms recreation delay and a renderer that could finish disposing after 500 ms. Retired native renderers now ignore late draws. Pausing also covers the garden and decorative effects. A 1,000-cycle simulation exercised cleanup. The portrait now renders only on demand and releases graphics resources when inactive. Geometry buffers shrank from 1,100,886 to 680,694 bytes. A memory warning switches it to a reference image with a retry option. Simulated graphics checks included 52 context creations. None of these observations identifies the original iPhone crash.
- **Local evidence.** In a future test build, hold **Account → Contact Us** for a local summary of recent app errors and iOS memory warnings. A normal tap still opens support. The summary filters legacy records and shows only time, category and available numeric bundle locations. It sends nothing. A sudden process termination can leave no entry. For a recurrence, record the time and last action and match them with a symbolicated Apple crash report or a memory termination report.
- **Voice and Ask.** The transcript could disappear behind unfinished Shop ownership loading. Conversation turns now remain visible. A simulated sequence of two 503 responses followed by a successful transcription and reply showed the answer while ownership was still loading. Transcription has a bounded deadline, audio cleanup and an editable recovery path. Logging uses fixed diagnostic labels without the provider's message, transcript or filename.
- **Quiz and wallet.** All 203 real topic identifiers worked in isolated tests. An earlier JSON read could make the old start handler reject a valid payload. The updated adapter accepted all 203 after an earlier read. The live 400s remain unexplained. Retries preserve unconfirmed answers and verify the attempt. The installed quiz credit check currently accepts only 0 or 5. A disposable test reproduced rejection of a partial credit. The [proposed change](../supabase/pending-review/20261216093000_verified_quiz_partial_credit.sql) permits the net range and keeps the five-coin maximum.
- **Shop.** Selection and direct checkout now check prices, reward terms and matching stock or print mappings. The payment and print paths compare the specific order and item. Cancellation must confirm the exact Stripe session is expired and unpaid before releasing its hold. Tests covered paid sessions, timeouts, wrong IDs, retries and duplicate callbacks without real orders. The gallery preserves the selected color and distinguishes photos from illustrations.

## Store readiness

Read-only catalog inspection and an offline audit found **0 of 141 selections ready** with the current inactive worksheets. There are 136 printed and five manual choices. Seven database plushie rows were active despite the purchasing block in the app and server. The [review proposal](../supabase/pending-review/README.md) deactivates only those seven rows and adds six pillow choices and the lantern as inactive. The separate color/design proposal stays inactive too.

Of 138 mapping rows including two pillow aliases, 110 now have catalog reference IDs. Thirty-four new matches were verified against public product records. A catalog match alone cannot confirm print placement, stock, shipping or production artwork. See the [color worksheet with source hashes](../supabase/seeds/merch_color_variants.template.json).

| Missing ID group | Rows | Why the option remains blocked |
| --- | ---: | --- |
| Sport Grey tee | 7 | [Product 71](https://api.printful.com/products/71) offers other greys. No exact Sport Grey match. |
| Navy and Maroon sweatpants | 12 | Neither color was listed for [product 1398](https://api.printful.com/products/1398). |
| Maroon hat and beanie | 2 | [Hat 206](https://api.printful.com/products/206) and [beanie 266](https://api.printful.com/products/266) lack that color. |
| Pajama set | 6 | The [top](https://api.printful.com/products/827) and [pants](https://api.printful.com/products/829) have separate IDs. The current single-variant fulfillment path cannot deliver both as one set. |
| Stationery set | 1 | No verified single supplier item covers the set. Confirm the contents and packing method. |

The 41 case options matched their matte supplier IDs. The [iPhone catalog](https://api.printful.com/products/601) also listed iPhone 11, 11 Pro and 11 Pro Max. The [Samsung catalog](https://api.printful.com/products/686) also listed Galaxy S20 and S21, each in standard, FE, Plus and Ultra versions. These 11 older models stay outside the existing picker during this stabilization pass. Neither reviewed case family establishes coverage for other manufacturers.

**Remaining product photography** includes four tee colors, navy and maroon hats and beanies, all three outer-logo sweatpants colors, the corrected case and the Logo, Lunis and Nova keychains. Matching illustrations and angle views remain clearly labeled.

## Before a release

1. In isolated staging, verify the matching Discover feedback route, AI permission changes and quotas. Test voice with a stalled purchase refresh and confirm a single Ask reply. Repeat quiz start, interruption and resume. Review and stage the reward proposals before expecting an account credit.
2. On an iPhone, repeat Pink Dawn → My Companions → drag, hold, resize and rapidly switch companions. Visit Island, interest garden and portrait in succession. Background and return. Check memory, camera, sound, silent switch, headset, and transcript recovery. Verify Parent Corner creation, recovery, legacy PIN and account switching. Review any termination against Apple's diagnostics.
3. Reconcile the catalog in staging and check the approved art, provider configuration, manual stock and all remaining product options. Use payment test mode for the end-to-end order, exact variant, notification, refund and fulfillment review. Keep real checkout and auto-confirm off.
