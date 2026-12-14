# Project decisions

### 2026-10-03 — Home-first entry on every device

Owner requested that opening the website always shows the home hero rather than another section. Root and index entry clear incoming fragments before the bundled app initializes and disable browser scroll restoration. Reloads and restored pages return to Home; in-session section navigation still works. Admin and hosted booking URLs are separate and unaffected. Concierge scrolling is confined to its own chat panel.

Project: `Enhktaivan/bataar-sanctuary-new` (Bataar Sanctuary). This record describes decisions and evidence, not proof of a successful deployment. Do not store credentials, admin passwords, private webhook URLs, guest contact details, or payment tokens here.

## Append-only decision log

Add dated entries with the human instruction or verified source, implementation consequence, and any unresolved question. Preserve older entries; supersede them explicitly rather than rewriting their evidence. Dates below use Asia/Ulaanbaatar.

### 2026-10-03 — Language dropdown interaction regression

The user reported that the nine-language dropdown disappeared while moving to or selecting an option. The public widget used hover-only visibility with a gap below its trigger. The widget now opens explicitly by clicking or tapping the language button and remains open while moving within the dropdown. Outside pointer/focus interaction and Escape dismiss it; selection closes it and restores trigger focus. The trigger reports expanded state and identifies the controlled options. Targeted source-bound behavior tests cover internal pointer/focus stability, outside dismissal, Escape, listener cleanup and all nine selections. TypeScript/build verification is separate from published browser verification; publication is handled by the owning agent.

### 2026-10-02 — Booking and payment roles

Customers submit the common hosted booking form for accommodation or tours. The camp confirms availability and the final MNT amount before issuing an invoice. Public inquiries never authorize payment or mark an invoice paid. A private customer status link is a bearer link: anyone holding it can see the limited status page; it must not expose email, phone, or free-form notes.

Staff use the authenticated admin panel. Authentication runs before all `/admin` handlers. Admin credentials remain in tab memory, are cleared on logout, and never enter public bundles or persistent browser storage. Public CRM controls and old local inquiry storage were removed. Backend authorization, rather than hiding UI, protects shared records.

### 2026-10-02 — Verified tariff instructions versus unresolved image evidence

Direct human text in the chat titled **Respond to a greeting**, on 2026-10-01, verifies:

- Standard single total **390,000 MNT**: turn `01a0f706-db4b-7180-b986-c932610662ed`, “390t bolno niit une”.
- Deluxe **450,000 MNT single / 650,000 MNT couple**: turn `01a0f709-0cfe-76a2-885d-d28d9024ae67`.
- Family **650,000 MNT**, with **three meals included**: turn `01a0f70a-c9d7-74b0-a229-690ed1b1ed3f`.
- A solo occupant pays the second person's lodging portion: turn `01a0f6f0-31ee-74e3-9c16-f2d3951a4884`.

Two historical standard tariff descriptions remain disputed: **220,000 / 320,000**, meals **30,000 + 45,000 + 45,000**, lodging **100,000 / 200,000**; versus **260,000 / 350,000**, meals **40,000 + 45,000 + 45,000**, lodging **130,000 / 260,000**. No direct typed human statement for either breakdown was recovered in the reviewed chats. The standard tariff image attached to turn `01a0f704-ca32-7432-8e0a-2d69650c31e0` is no longer available at its recorded local path. The explicit single-total correction is 390,000; do not treat an assistant's arithmetic or an unverified image transcription as a new human tariff decision.

Current code uses the second lodging/meal breakdown and a 390,000 standard solo full-board total. This is an implementation fact, **not independent confirmation of the disputed breakdown**. Preserve the distinction and reconcile authoritative image evidence or a new explicit owner correction before describing every tariff component as verified. Tours and unsupported room-only prices require a staff quote; do not invent a room charge or subtract guessed meal costs.

### 2026-10-02 — Currency, external tools and languages

QPay invoices and payment verification use **MNT**. USD is an indicative display conversion using a positive configured rate and its date (`BOOKING_USD_RATE`, `BOOKING_USD_RATE_DATE`); it never changes the stored MNT amount or implies a card-processing integration.

Staff Notion and Make controls are external **links only** after admin login. The former Notion tab was local CRM/CSV, not a verified Notion integration. The recovered second tool was the Make webhook placeholder. Automatic Notion/Make sync is unconfigured. Gmail compose and email-app links prepare drafts; the human reviews and sends. The panel does not read Gmail or send mail automatically.

Assistant and hosted booking flows support `mn`, `en`, `ko`, `zh`, `ja`, `ru`, `de`, `fr`, `it`. Existing automatic assistant responses regenerate in the selected language. Main-site Italian coverage/fallback remains a separate pending review; do not claim the entire site is fully Italian because the assistant and booking form are translated.

### 2026-10-02 — Italian fallback review completed

Main-site rendering safely falls back to English when Italian is selected. Stored language and assistant events remain Italian, so the assistant and hosted booking form retain Italian. Targeted tests against the actual bundled initialization and callback pass. This supersedes the pending fallback review above; full Italian main-site translation remains outside the verified coverage.

### 2026-10-03 — Shared public camp knowledge and notification preparation

The owner requested one camp knowledge base for email drafts and the reference chat in all nine existing languages. `src/campKnowledge.json` is the reviewed public snapshot: nine topics in nine languages. It contains no guest records, private payment status, credentials or internal source paths. Chat answers and authenticated staff draft helpers use this snapshot; staff review and send inquiry replies. This is deterministic reference content, not a live LLM or automatic inbox reader.

The same 81 localized entries were imported into the private Erdii Notion workspace. A separate booking database was created. Direct edits in Notion do not yet automatically update the website snapshot. Make Gmail is connected and notification drafts are saved; Notion OAuth completion and end-to-end delivery remain unverified. Do not claim automatic emails or Notion sync are active.

The payment Worker has a durable private notification outbox. New bookings and server-verified MNT payments enqueue stable event IDs atomically. Customer receipt addresses come from linked bookings. Optional Make delivery remains disabled until the receiver workflow is verified; a webhook acceptance is not proof of email delivery. No cron, paid upgrade or real test email was added.

### 2026-10-03 — Owner-selected snow leopard videos

The owner identified two recordings using Messenger screenshots: the Thursday 19:49 30-second cliff clip and Friday 17:30 shared National Park Academy Reel (1841067147056065), showing a leopard and camel sharing water. The downloaded camel-herd clip is not one of the selected recordings. The first clip is hosted as an MP4; the second keeps its public Facebook source and attribution and loads the embedded player only on viewer request, with a direct source link. Do not describe the public third-party Reel as footage owned by the camp or expose precise wildlife coordinates.

Browser verification found Facebook refuses embedded playback for the selected Reel because it may contain content owned by someone else. The release therefore uses an attributed direct Facebook viewing card, with an explicit external-playback note, rather than a broken iframe or a copied third-party file. Both selections are listed; only the owner-supplied 30-second clip plays locally.

### 2026-10-05 — Owner-confirmed logo
The owner requested replacement with the supplied circular brown/orange MOTHERLAND OF BATAAR logo, depicting a standing black dinosaur and Gobi rock pillar. Header uses a new versioned asset URL. Browser/app icons and social preview use the same supplied image, resized without redrawing or changing lettering. Previous main eb6faf9c0473fd3c52d5754d81d68c7c8e0233f8 is the source rollback point.


### 2026-10-05 — Geographic names clarified in Latin script
Owner approved local geographic names with recognizable Latin clarification, consistent across visitor guide, tours and public camp reference content. Use Ömnögovi / South Gobi, Gurvantes, Tost–Toson Bumba, Nemegt and Khermen Tsav. Chinese visitor-guide camp headings retain Батаарын өлгий · Bataar Travel with a Chinese tourism descriptor. Mongolian/Chinese camp descriptions shortened; location remains separately visible. Existing language selection and Italian main-site fallback are preserved. Independent review checked URLs/identifiers and caught duplicate clarification and misplaced Mongolian suffixes; both corrected. Lint/build passed; Mongolian/Chinese local browser text verified. Publication must be verified separately.

### 2026-10-06 — Camp inquiry button opens in-site chat
Owner authorized replacing the visitor-guide mailto-only inquiry action with the existing public concierge. Native button dispatches a scoped inquiry event, opens Chat, preserves typed input and existing history, and displays one saved route reference. Chat offers localized phone, email-app and Gmail-compose links in nine languages. No email or booking is sent automatically. Independent review passed; browser focus check prompted moving initial focus to a post-render effect. Lint/build and local/live click checks are recorded separately.

### 2026-10-06 — International market preparation
Owner targets all markets. Prepared launch audit and content/policy proposals in INTERNATIONAL-LAUNCH-PREPARATION.md. Owner has not set deposit, cancellation, check-in/out or foreign-card policy; proposed numbers are not approved or public. Room request modal localized in nine languages and selected language passed to hosted booking while preserving backend room intent. Existing tariff formula unchanged. MNT total displayed with indicative dated USD conversion. Independent read-only review passed; lint/build and nine-language rendered-link checks passed. Local browser URLs timed out in both Edge and in-app browser; interactive verification and publication remain pending. No live bookings, invoices or messages created.

### 2026-10-06 — Benchmark direction for booking conditions
Owner asked to follow other camps' average practice after discussing deposit/cancellation/check-in conditions. Interpreted as booking-policy benchmarking, not authorization to change room tariffs. Public examples vary by tour operator, lodge package and family stay; no representative camp average claimed. Preparation uses a 30% deposit with remaining balance at arrival and a proposed 14-day free-cancellation cutoff. Exact cutoff and arrival/departure times are chosen proposals, not measured market averages. Public policy and partial-payment rollout remain pending implementation.

### 2026-10-06 — Owner authorizes publication and navigation improvements
Owner explicitly asked to publish the 30% accommodation/meal deposit, balance on arrival, full refund for cancellation 14 or more days before arrival, and retention of 30% for later cancellation/no-show. Staff arrange partial payments; existing QPay billing is not represented as automated deposit/balance accounting. No existing booking agreement changed. Policy uses a version date and applies to newly confirmed terms; future revisions must preserve confirmed agreements. Arrival/departure times remain to be arranged, not approved 14:00/11:00.
Owner additionally asked booking return to preserve section/scroll and market links to open the advertised language. URL lang takes precedence over saved language; first visits use supported browser language, otherwise English. Italian main content retains documented English fallback. Booking origin saved only in session storage for 30 minutes; explicit new campaign destinations take priority. Independent review found campaign precedence and terms-page language defaults; both corrected. Lint/build, knowledge tests and navigation VM checks passed. Publication and live verification recorded separately.


## 2026-10-10 — Organization control in admin

Published organization control addon in main/public/admin/index.html and gh-pages/admin/index.html. Existing payment Worker now routes control APIs after existing admin authentication, using a separate CONTROL_DB D1 database and Ed25519 signing secret. Client credentials are hashed in storage; enrollment config is displayed once and cleared on logout. Rotation invalidates prior client token.

Validation: 39 control/payment/booking/outbox tests passed; inline script and bundled Worker syntax passed. Live browser verified login, organization list, unsaved add form, cancel, and logout removing controls. Live anonymous admin API returned 401; authenticated list returned empty organizations. No real organization or payment was created during verification.

Scope: interface licensing and connector heartbeat only. Notion, Make, and Codex remain independent; client pairing and workflow-level checks are not yet configured. Prechange Worker/admin backups retained locally. Frontend publication commits: main 66ea58270ee188f4989aa21fe771c6b68ac24cad; gh-pages d63e56195ed0b793c0555db226fe7873323ecfb5.


## 2026-10-10 — Integrated service permissions

Added separate Make/Notion/ChatGPT permission switches in organization admin. Separate control_services table defaults to denial; missing policy also denies. Per-org authenticated GET /access?customer=...&service=make|notion|chatgpt returns allowed only for active licenses with explicit service grants. Existing admin auth/origin protections apply to policy mutations. This does not revoke third-party accounts, block manual access or cancel running work. Existing scenarios must integrate the check; none were modified in this release. Local service-gate.cjs and SERVICE-CONNECTION.txt provide fail-closed integration instructions. Review findings on default permissions and overlapping rotation requests fixed. 39 scoped tests passed before default fix; updated control test passed afterward; all3 live pending-license requests denied403. No real service permissions granted yet.

### 2026-10-21 — Camp coordinate correction
Owner requested finding the actual camp and correcting conflicting map/GPS points. Named Motherland Of Bataar Google Maps listing matches phone 9953 0099 and camp photos credited Erdii Erdii. Adopted place coordinates 43.4642132, 100.4523248 via shared src/campLocation.ts for camp marker, directions, GPS display and weather coordinate label. See docs/CAMP-LOCATION.md for evidence and verification limits. Sightseeing destinations, prices and payment records unchanged.


### 2026-10-21 — Deluxe accommodation and meal tariff
Owner confirmed standard prices unchanged. Deluxe accommodation is 320,000 MNT per person sharing, charged as a whole two-person room at640,000 MNT/night even for single occupancy. Meals separate at standard rates: breakfast40,000, lunch45,000,dinner45,000 per actual guest. Full board totals per night: one guest770,000; two900,000; three guests/two rooms1,670,000. Added localized View prices on Deluxe card and booking form. Updated authoritative booking calculation and client estimate; existing stored quotes remain unchanged. Lint/build and40 synthetic tests pass. Rollback source9a739cd30ab2203d1ecac34f71a76723abfeff9e; Pages51a133a8643ac7e83e0e134a922351854cfe8421.

2026-10-21 follow-up: Owner supplied standard tariff screenshot and requested same five-row layout for Deluxe using its own prices. Hosted Deluxe details now list shared320000/person, single640000/room, breakfast40000, lunch45000,dinner45000; title Люкс өрөөний тариф. Calculation unchanged.18 scoped tests pass.

### 2026-10-21 — Gurvantes five-day itinerary
Owner requests pickup in Gurvantes on day1, camp check-in and sunset; five touring days with morning return to Gurvantes on day6. Revised existing wildlife package: day2Tost–Toson Bumba, day3wildlife/nomadic family, day4Khermen Tsav, day5Narandaats camel trip. Five nights, sixth-day morning transfer. Updated existing six itinerary language variants and duration labels; retained old stored tariff6300000MNT/1850USD without deciding per-person vs group basis. No payment calculation changes.

### 2026-10-21 — Owner photographed room tariff
New owner-provided tariff supersedes standard130000/260000 lodging: shared140000 perguest, single280000 perroom; meals40000/45000/45000 unchanged. Fullboard270000 shared/person,410000 solo. Deluxe770000single and450000shared/person match existing640000room plus130000meals/person. Guide/driver standard190000 andDeluxe250000 displayed as reference only pending explicit separate booking count behavior. Family unchanged. No contract/deposit/refund terms changed from photographed document. Existing approved quotes unchanged.
Owner follow-up: guide/driver costs belong in tour package pricing; do not add separate staff charges to room reservations. Staff rates remain reference display only.

### 2026-10-21 — Five-day tour tariff confirmed
Owner explicitly confirmed6300000MNT is perperson for five-day/five-night Gurvantes package, return morning6. Show fixedperperson MNT tariff and calculate guests*6300000 independently from room booking. Package includes lodging/meals/guide/driver; no room/staff surcharge. Server recognizes stablepackageid exp-roy-andrews, requires5nights, saves estimateonlypendingapproval. Customtours remainquoteonly. Knownpackage normalizesmealplanfullboard. No invoice/payment/email autoapproval.

### 2026-10-21 — Camp introduction photo
Owner supplied rock arch photograph to replace camp introduction panorama. Converted suppliedPNG toWebP atsame1448x1086dimensions fordelivery; noAIgeneratedimage. Onlyintroimage default changed. Container4:3andobject-contain showswholeframewithoutcrop. Owner clarifiedfullphoto mustshowdirectlyinline, nofullscreenbuttonoroverlayviewer. Captionoverlayretained.

### 2026-10-21 — Simpler camp feature cards
Owner removesJeep/Camelcard fromcampfeatures, replacesRestaurant/LoungewithGobiNature andPaleontologyBasewithBeautyofKhermenTsav. Updatedsimpledescriptions via9localescampSceneryCopy; fivecardsremain. Stargazing,solar,WiFiunchanged. Touritineraryandpricingunchanged.

### 2026-10-21 — GPS display matches map decimals
Owner requested reusingpreviouslycorrectedcampcoordinates. ArrivalGPStextnowrenders43.4642132°N,100.4523248°EdirectlyfromsharedCAMP_LOCATIONnumbers instead ofDMSnotation. Map/directionsalreadyusesamepoint. No newlocationinferred.

### 2026-10-21 — Remove two lower portal cards
Owner screenshotsidentifyGuidedExpeditionsandAcademicPartnerships cards inbottomSanctuarySectionsportalgrid. Removedthosetwoobjectsfromv2portalarray acrosslanguages. Mainfive-daytoursectionandbookingremain; otherportalroutefunctionsunchanged.

### 2026-10-21 — Nine-language audit of recent changes
Owner requestscheckingall9languagesafterchanges. FoundmissingFR/KO/RUtourmetadataand6daytranslations; filledthem. Added9localeimagealt,GPSdirectionsandDay/show/hideschedulelabels. Existingroom/scenery/tourtarifflocalecopiesalreadycomplete9. Auditmustnotclaimentirelegacywebsitefullytranslated: olderItalianmaincopyandotherunchangedcontentstilluseEnglishfallback.

### 2026-10-21 — Language-based display currency
Owner selected Khan Bank non-cash SELL rates and approved language defaults: MN MNT, EN GBP, JA JPY, ZH CNY, KO KRW, DE/FR/IT EUR. RU stays MNT because official bank table has no RUB. Manual currency switch supports MNT/USD/GBP/EUR/JPY/CNY/KRW and carries choice into hosted booking. Verified official Khan widget dated2026-10-21: USD3598,GBP4909,EUR4129,JPY23.35,CNY543.10,KRW2.80 MNT per unit. Rates are a dated snapshot, not automatic live refresh. Underlying MNT tariffs, approved quotes and QPay MNT unchanged. Independent review findings on navigation currency, family disclosure and language package retention corrected.43 synthetic tests, lint/build passed. Legacy main Italian still English fallback; hosted Italian currency EUR works.

2026-10-21 currency follow-up: Owner emphasizes numeric price conversion for every language switch. Reset manual currency choice on language events. Requested Italian uses EUR despite legacy English content fallback. Deluxe description amounts now also convert instead of leaving only MNT prose. Browser language button sequence DE/KO/JA/ZH/FR/IT/EN/MN verifies EUR/KRW/JPY/CNY/EUR/EUR/GBP/MNT and numeric changes; source review passed.

### 2026-12-13 — Source download links removed; phone layout

Owner asked to remove the public "Project Source" (zip/tar.gz) and footer admin links, and to make the site usable on phones without changing the desktop view. Footer and install-modal source links were removed; no `bataar_app_source.*` files exist in main, gh-pages or the build output, and the build has no step that creates them. `/admin/` itself is unchanged apart from setting/clearing a non-secret local flag on login/logout. Frontend scan found no hard-coded QPay, OpenAI, Gemini, ElevenLabs, Telegram or Facebook keys, admin passwords or tokens; there are no `VITE_*`/`import.meta.env` uses and the Google Maps key in the bundle is an empty string.

Phone (<768px): viewport is `width=device-width, initial-scale=1`; the 1280px minimum width applies only from 1024px up; headings use `clamp()`; media and fixed-width blocks are capped at the screen width. Quick Services starts closed. The concierge launcher is hidden and the booking button ("BOOK NOW") opens the booking panel, which contains a concierge chat entry; it sits above the bottom navigation, including the safe-area inset. The "new version" notice shows only on devices where an admin has logged in. Desktop screenshots at 1280/1440/1920 match main above the footer except the guest update notice. Publication pending owner approval.

### 2026-12-13 — Single-occupancy room prices

Owner set single-occupancy lodging (meals separate, unchanged at 40,000 / 45,000 / 45,000 per guest): Standard 240,000 MNT (was 280,000), Deluxe 480,000 MNT (was the full 640,000 two-person room charge). Owner chose the lodging-only interpretation over full-board totals. Resulting full-board solo totals per night: Standard 370,000 (was 410,000), Deluxe 610,000 (was 770,000). Shared rates unchanged: Standard 140,000 per person, Deluxe 320,000 per person / 640,000 per room. Family room and tour packages unchanged.

Implementation: a guest alone in a room in an odd-sized group also pays the single-occupancy rate, consistent with the earlier rule (Standard 3 guests 910,000; Deluxe 3 guests 1,510,000 per night with meals). Website estimates, tariff tables in nine languages and room-card text updated. **The payment Worker (hosted booking page, approval and QPay amounts) is not in this repository and was not changed**; until it is updated, the hosted booking estimate can differ from the website. Existing quotes and invoices are unchanged. Not yet published.


### 2026-12-13 (later) — Standard single occupancy: per-person rate plus 50%

Owner confirmed in chat (twice, last at 13:42 UTC) that a guest alone in a Standard room pays 210,000 MNT lodging, the 140,000 per-person rate plus 50%. This supersedes the 240,000 figure above. Full-board solo total: 340,000 MNT per night (Standard 3 guests with meals: 880,000). Deluxe single stays 480,000. Website tariff, room-card text and the payment Worker (estimate, rate table, nine-language tariff line, tests) all use 210,000 / 340,000. Not yet published or deployed.

### 2026-12-14 — Wording audit in nine languages, one camp name

Owner asked for a strict wording and system check in every language and one name for the camp. Owner decision (2026-12-14, "mongol ner bataariin ulgii angli ner motherland of bataar"; "yurunhii ner juulchnii baaz gene busad nershluudiig bugdiine has"): the name is "Батаарын Өлгий" in Mongolian (full form "Батаарын Өлгий жуулчны бааз") and "Motherland of Bataar" in every other language, Russian included (en "Motherland of Bataar Tourist Camp", de "Touristencamp Motherland of Bataar", fr "camp touristique Motherland of Bataar", it "campo turistico Motherland of Bataar", ru "турбаза «Motherland of Bataar»", ja/zh/ko "Motherland of Bataar ツーリストキャンプ / 旅游营地 / 관광 캠프"). The only designation for the place is "жуулчны бааз" / "tourist camp" and its equivalents (de "Touristencamp", fr "camp touristique", it "campo turistico", ru "турбаза", ja "ツーリストキャンプ", zh "旅游营地", ko "관광 캠프"; short forms "бааз", "the camp", "das Camp", "le camp", "il campo", "турбаза", "キャンプ", "营地", "캠프"). Every other designation (Sanctuary, Basecamp/Basislager/camp de base/campo base/базовый лагерь, Resort/Eco Resort/эко ресорт/эко-курорт, Lodge, Retreat/Refuge/Rifugio as a camp name, Residence, Eco Camp/эко бааз, Ger Sanctuary/Гэр амралт, "түшиц бааз", "цогцолбор", "Official Mongolian Paleontology Sanctuary", the header tagline "Luxury Desert Sanctuary & Paleontology Basecamp" and their ja/zh/ko/ru translations, and Russian "база" for the camp) is gone; the header and footer now say "Tourist camp · South Gobi" in each language. The earlier Latin form "Bataaryn Ölgii", all "Cradle of Bataar"-style translations and "Bataar Sanctuary" as the camp's name are gone. "Bataar Travel" stays as the company name; code identifiers (e.g. `SanctuaryMedia`, `sanctuary-*` CSS classes, the `bataar-sanctuary-payments` Worker URL) are unchanged.

Other changes: about 740 dictionary fixes (wrong facts, invented luxury claims and wrong room names in de/fr/ru/ko, another camp's name "Annandale Gobi", untranslated price lines, inconsistent place names); 368 hard-coded Mongolian or English-only UI strings now follow the chosen language; `<html lang>` follows the shown language and the camp name is marked `translate="no"`, because browser auto-translation turned "Өлгий" into "cradle"; the hosted booking page estimate (Worker) used old prices and now matches the charged prices; share text pointed to a development preview address and now uses https://bataartravel.mn. Prices are unchanged. Not yet published; the Worker changes need a Worker redeploy.

Owner decision (2026-12-14): remove what is not real. The "Luxury Ger & Residence Collection" villas (VIP Royal Khagan Ger, Panoramic Glass Villa, Khermen Tsav Safari Camp; $450 / $590 / $750 vs ₮1.2M / 1.65M / 2.1M) are gone from every language; they were not rendered or bookable anywhere else, and the real Standard, Deluxe and Family rooms and their prices are unchanged. The simulated snow-leopard camera-trap panel (thermal/IR/NVG modes, "AI target tracking", snapshot) is gone together with its animation loop and texts; the snow-leopard section keeps its story, facts, real photo, call audio, adaptations and the real film gallery (Erdenebayan's cliff video and the National Park Academy reel). The weather page no longer shows invented live data (station selector, current conditions, refresh, "live satellite" status, 7-day forecast); it is now the "Gobi climate & seasons guide" ("Говийн уур амьсгал, улирлын зөвлөмж") with the four-season guide and the booking button, in all nine languages, and its page header, home portal card and menu entries were renamed to match. The owner then chose to remove the visitor counter as well: the "N online" badge (booking menu and Quick Services tile), the heartbeat that called a non-existent `/api/analytics/*` service and moved the number at random, and every made-up figure in the analytics window (active now, today's and all-time visits, "+18.4% vs. the previous day", average time, country and hourly charts, section view counts, "1600+" and per-option vote counts, "live telemetry" wording) are gone in all nine languages. Kept: the three-question visitor survey and the links to the site's sections, now in a window titled "Visitor survey" ("Зочдын санал асуулга"), with the menu, footer and Quick Services entries renamed to match. Still open: survey answers are only remembered in the visitor's own browser (localStorage) and are not sent anywhere, because no service collects them; the owner needs to decide whether to add one or drop the survey.
