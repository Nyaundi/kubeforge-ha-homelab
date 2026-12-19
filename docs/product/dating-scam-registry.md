# Dating-scam registry: research, critique, build plan

Status: draft for decision. No code. Written 2026-12-19.

Labels: **[V]** = verified against a cited source this session. **[K]** = from background knowledge, not re-checked; verify before relying on it. **[A]** = assumption or estimate.

---

## 1. Research

### 1.1 How common is it in Kenya and East Africa

- **[V]** DCI issued a public alert in November 2025 about violent robberies linked to dating apps: victims are lured to unfamiliar places, robbed and sometimes assaulted. It repeated the warning in February 2026 after more incidents.
  - [Citizen Digital](https://www.citizen.digital/article/dci-raises-alarm-on-violent-robberies-linked-to-online-dating-apps-n373012), [Kenyans.co.ke](https://www.kenyans.co.ke/news/117967-dci-issues-alert-amid-surge-violent-robberies-linked-online-dating-encounters), [Mwakilishi, Feb 2026](https://mwakilishi.com/news/2026-02-14/dci-warns-kenyans-over-rising-crimes-linked-to-online-dating), [K24](https://k24.digital/411/dci-cautions-public-over-violent-crimes-stemming-from-online-romance-scams/amp)
- **[V]** Busts of dating-lure robbery rings, and cases of wealthy men being targeted: [Nation, Kiambu ring](https://nation.africa/kenya/counties/kiambu/dci-busts-online-dating-robbery-ring-2463468), [Nation, Nairobi](https://nation.africa/kenya/counties/nairobi/rich-men-target-violent-robberies-fake-online-love-affairs-2484156), [TNX Africa](https://tnx.africa/newsbeat/article/2001534217/dci-probes-rising-crimes-linked-to-dating-apps-as-new-scams-target-kenyans), [Nation, red flags](https://nation.africa/kenya/news/gender/online-dating-in-kenya-red-flags-that-could-signal-scammers--5608082).
- **[V, secondary]** Press coverage cites an Association of Fraud Examiners Kenya estimate that only about 15% of romance-scam victims report to police, mostly out of embarrassment. It also cites an average loss of KES 116,000 per scam. I have not seen the primary source for either figure.
- **Gap.** I found no data on the user's case 1, "fare-eating" for KES 150–300. It is widely discussed on Kenyan social media **[K]**, but there are no counts, and nobody files police reports for KES 200. Volume is therefore **unknown**. That matters: the cheapest harm is probably the most frequent, and also the one least worth a legal fight.
- **Not done.** I did not systematically mine Reddit (r/Kenya, r/nairobi) or X threads. Treat claims of "everyone has been fare-scammed" as anecdote until someone samples them.

### 1.2 Similar scams elsewhere

- **[K]** In the US, the FTC reports romance scams as one of the costliest fraud categories (over USD 1bn a year in reported losses in recent years). That covers long-con money transfers, a different pattern from petty fare scams.
- **[K]** Robbery "set-ups" via Grindr and other apps (luring someone, then robbing or assaulting them) are documented in the UK, the US, Nigeria and elsewhere. The pattern overlaps with cases 2 and 3.

### 1.3 Existing solutions

| Solution | What it does | Relevance |
|---|---|---|
| Safaricom **333 / *334#** | Forward a fraud SMS or number. Safaricom investigates and can bar the line. **[V]** [Safaricom](https://safaricom.co.ke/fraud-awareness/tips-tricks), [Safaricom scams](https://safaricom.co.ke/fraud-awareness/scams-extortion) | Already free and national. Not public: you can report, but you can't *look up*. |
| Safaricom **707 SIM-registration consent** | SMS asks you to confirm when a line is registered on your ID. **[V]** [Standard](https://standardmedia.co.ke/amp/ureport/article/2001371457/safaricom-introduces-feature-that-will-alert-you-whenever-someone-tries-to-register-a-line-using-your-id) | Shows that SIMs are tied to IDs, but fraudsters still use lines registered to other people. |
| DCI hotline **0800 722 203** | Anonymous crime reporting. **[V]** | This is the legitimate channel for theft and robbery (cases 2 and 3). |
| **Truecaller** | Crowd-sourced caller ID and spam tags. Large user base in Kenya **[K]** | The closest analogue: phone-number reputation with a crowd "spam" label. It works without accusing named people of crimes. |
| **"Are We Dating The Same Guy"** Facebook groups | Women post men's names and photos with warnings. | Produced a wave of defamation suits, see 1.4. |
| **Tinder / Bumble photo and ID verification** | Selfie liveness checks, with ID checks in some markets **[K]** | Verifies that the profile is a real person, not that they are honest. Rollout in Kenya is unclear **[A]**. |
| **Kenyan Facebook / Telegram "exposé" pages** | Informal naming and shaming **[K]** | Already exist, unmoderated, legally exposed. You would be competing with free. |

### 1.4 The AWDTSG lawsuits (the closest precedent)

- **[V]** *D'Ambrosio v. Rajala* (N.D. Ill., May 2025) was dismissed with prejudice. The posts were about dating conduct, not crimes or professional ability. [Eric Goldman blog](https://blog.ericgoldman.org/?p=27742), [FindLaw](https://www.findlaw.com/legalblogs/legally-weird/man-who-raised-red-flags-on-facebook-group-gets-lawsuit-dismissed/)
- **[V]** *Murray* (Los Angeles, 2024): more than 50 women were sued. Claims against one defendant were dismissed, and anti-SLAPP was granted. [NBC](https://www.nbcnews.com/news/amp/rcna147043)
- **[V]** Meta won a privacy suit over a similar chat group. [Bloomberg Law](https://news.bloomberglaw.com/litigation/meta-beats-privacy-suit-over-toxic-men-chat-room-scuttlebutt)
- **Why this doesn't transfer to you.** The posters won partly because the posts were about *dating conduct*, not crimes, and partly because of US anti-SLAPP laws and Section 230. **Kenya has no anti-SLAPP statute and no Section 230 equivalent [K].** Your product's whole point is to say "this person committed theft or fraud", which is the per-se defamatory category the Chicago court said was *not* present. Even the winners spent years in litigation.

---

## 2. Where this is bullshit or risky

### 2.1 Defamation (the biggest risk)
- **[K]** Kenya's Defamation Act (Cap 36) and common law apply. Imputing a crime is defamatory per se: the subject doesn't need to prove financial loss. Your defences are truth (justification), which *you* must prove on the balance of probabilities, and qualified privilege, which a public lookup database is unlikely to get.
- As operator you are the **publisher**. A "verified" badge makes it worse, because it is your own assertion that the accusation is true.
- **[K]** Kenyan courts have awarded damages in the millions of KES for online defamation. One judgment could end the project and reach your personal assets if you run it as a sole proprietor.
- Criminal defamation was struck down (*Okuta v AG*, 2017) **[K]**, but the Computer Misuse and Cybercrimes Act 2018 creates offences for false publications. Parts of it are contested in court **[K]**.

### 2.2 Data protection (Kenya DPA 2019)
- **[K]** You would be a data controller and processor processing allegations of criminal conduct about third parties. Under the DPA these are **sensitive or special-category** data, needing stricter grounds.
- **ODPC registration** is mandatory for controllers above thresholds, and some sectors must register regardless **[K]**. Expect to register anyway.
- **Lawful basis.** Consent is impossible, because the accused won't consent. "Legitimate interest" is weak for publishing crime allegations to the public, and you'd need a Data Protection Impact Assessment. There is no public-authority or legal-obligation basis for a private citizen.
- **Data subject rights.** Accused people have rights to access, rectification, erasure and objection. You must respond within statutory timelines. Many will use these rights, legitimately or tactically.
- **Enforcement is real [V].** ODPC fined a restaurant KES 1.85M for posting one customer's photo without consent. Whitepath and Regus were fined KES 5M each for a photo used without consent. Roma School was fined KES 4.55M. [IAPP](https://iapp.org/news/a/kenyas-odpc-issues-kes9-375m-in-data-protection-fines), [Clyde & Co](https://www.clydeco.com/en/insights/2023/10/data-protection-compliance-in-kenya-odpc), [Mondaq](https://www.mondaq.com/data-protection/1309800/odpc-fines-whitepath-regus-kenya-kes-10-million-for-data-breach). Publishing faces and names of "thieves" is a far heavier case than any of those.
- **Hosting.** The DPA restricts cross-border transfers **[K]**. Self-hosting in Nairobi helps here, which is the one genuine argument for your homelab. It also makes you the sole party responsible for security and breaches.

### 2.3 False and malicious reports
- Exes, rejected matches, debt disputes, extortion ("pay me or I list you") and organised brigading are certain, not hypothetical **[A]**.
- **Inverse attack.** Scammers report their victims first, or report a number they've just abandoned and that has been recycled to an innocent person.
- The platform becomes a weapon. A woman who refused a date can be smeared with one "report", the mirror image of what you want to stop.

### 2.4 Identity: what do you key on?
- **Phone number.** Scammers churn cheap SIMs (KES 20–50 **[K]**). Numbers get recycled by Safaricom after inactivity **[K]**, so an innocent new owner inherits a "fraud" flag. A number blocked via 333 is already dead.
- **M-Pesa registered name.** This is the strongest signal, because M-Pesa shows it at send time and it is tied to ID. But it is often a relative's or a hired line **[K]**, and it is a *real person's legal name*: full defamation and DPA exposure.
- **Photos.** Scammers use stolen photos, so you'd be listing the *victim of the photo theft*. Face matching adds biometric data processing, the most dangerous DPA category. **Don't.**
- **Dating-app handles.** These are free to recreate.
- **Net.** Every key is either cheap to rotate (so useless) or tied to a real legal identity that may not be the scammer (so dangerous).

### 2.5 "Verification" is mostly theatre
- An M-Pesa transaction code proves money moved to a number. It doesn't prove a promise to meet, or bad faith. "Fare" sent to a date who then cancelled is not a crime.
- Screenshots of chats are trivially faked.
- An OB (police occurrence book) number proves a report was *made*, not that it's true. Still, it is the strongest cheap filter you have, and it puts perjury risk on the reporter.
- You have no subpoena power, no access to Safaricom KYC, and no way to hear the accused before publishing unless you build a reply step.
- **Honest wording:** you can verify "evidence was submitted", never "this person is a con".

### 2.6 Liability if someone is harmed
- A listed person is attacked. Mob justice is a real phenomenon in Kenya **[K]**. You are then morally and possibly legally implicated.
- A user meets someone with a "clean" record and is robbed. The user may say your product implied safety. You need clear "absence of reports ≠ safe" language and terms that limit liability, though consumer law limits how far those reach **[K]**.

### 2.7 "Self-hosted platform for solving petty crimes" doesn't fit
- Consumers don't self-host. If "self-hosted" means "I host it on my homelab", that's an ops choice, not a selling point. A 3-node homelab behind a tunnel, on residential power and ISP, is the wrong place for a target that angry people will DDoS and try to breach. It holds sensitive data about criminal allegations.
- If "self-hosted" means "sell the software to others to run", you'd be distributing a defamation machine. Each operator carries the liability, and nobody in that market pays for software.
- "Solving petty crimes" is not something the product does. It *warns*. Solving crimes is DCI's job. Marketing it as crime-solving invites a vigilantism framing and police scepticism.

### 2.8 Who pays?
- Victims lose KES 200 and won't pay KES 50 for a lookup **[A]**.
- Ads on a page full of accusations: brand-safety problems, tiny CPMs in KE **[A]**.
- Dating apps won't integrate an accusation database because of their own liability **[A]**.
- Paid takedowns are extortion, and the fastest way to get sued and shut down. **Never.**
- Realistic money, if any: grants and NGO partnerships (digital-safety, GBV and fraud programmes), or a B2B "number reputation" API for SMEs, landlords and chamas, which is a different product. **[A]**
- **Bottom line:** as specified, this has no business model and large downside. Calling it the "strongest project this year" isn't supported by evidence yet.

---

## 3. Safer designs compared

| # | Design | Defamation | DPA | Abuse resistance | Usefulness | Verdict |
|---|---|---|---|---|---|---|
| A | **As proposed:** named people and faces, "verified con" | Very high | Very high | Low | Medium | **Don't build** |
| B | **Number-only reputation:** a phone or till number gets a count of reports by category, with no names or photos (Truecaller-style) | Medium (a number links to a person) | Medium (still personal data) | Medium | Medium | Viable with safeguards |
| C | **Aggregated risk signal only:** lookup returns "0 / 1–2 / 3+ independent reports in the last 90 days" and a category, never free text | Lower | Lower | Higher (needs several independent reporters) | Good enough for "should I send fare?" | **Recommended core** |
| D | **Evidence-gated:** reports count only with an M-Pesa code, which is checked for format and uniqueness and can't be reused, plus an optional OB number | Lowers it further | Neutral | Higher | Fewer reports | Add to C |
| E | **Right of reply and dispute:** the number holder proves control (OTP) and can dispute; the record is suspended during review | Strong mitigation | Required anyway | Higher | Neutral | **Mandatory** |
| F | **Takedown and expiry:** reports auto-expire (e.g. 12 months), with an erasure and objection channel and an SLA | Mitigation | Required | – | Neutral | **Mandatory** |
| G | **Pipe to authorities:** every report produces a pre-filled 333 forward and a DCI report link; the service doesn't publish theft cases (2 and 3), only routes them | Big reduction | Big reduction | – | Helps victims act | **Recommended** |
| H | **Safety tool, not registry:** share-my-date check-ins, meet-in-public guidance, a "don't send fare" pledge | ~None | Low | – | Real but soft | Cheap add-on, good marketing |
| I | **USSD / WhatsApp lookup** | – | Same as core | – | Reach is key in KE | Channel for C, after the web MVP |

**Recommended combination: C + D + E + F + G, with H as content.** Scope it to *phone and till numbers that requested money* (case 1). Route theft and robbery (cases 2 and 3) to DCI, not to publication.

---

## 4. MVP, architecture, launch

### 4.1 Gate 0: before any code (non-negotiable)
1. **About 1 hour with a Kenyan data-protection or media lawyer** on design C, a DPIA and a legitimate-interest assessment. Budget an estimated KES 20–50k **[A]**.
2. **ODPC registration** as a controller, before collecting data.
3. **Entity.** Use a company limited by guarantee or a Ltd, not a personal name, so liability doesn't fall on James personally.
4. **Demand test without data.** Put up a landing page and WhatsApp opt-in: "Check a number before you send fare." Measure signups for 2–4 weeks. If fewer than about 500 people opt in **[A]**, stop.

### 4.2 MVP scope (fare-scam numbers only)
- **Lookup.** Enter an MSISDN and get a bucket (none / some / many reports), the category and the date range. Rate-limited, and requires the user to verify their own number by OTP so it can't be used to scrape.
- **Report.** The reporter verifies their own number by OTP and submits the number that asked for money, an M-Pesa code (format-checked, deduplicated globally), the amount and the date. An optional screenshot is kept private, **never shown**, and deleted after 90 days.
- A number "counts" only at **3 or more independent reporters [A]**, from distinct, OTP-verified numbers, within 90 days.
- **Dispute.** The holder OTP-verifies and files a dispute. The record shows "under review" (or is hidden) until a human decides.
- **Expiry and erasure.** Records expire after 12 months, and data-subject requests have a 14-day SLA **[A]**.
- **Hand-off.** Every report screen ends with "Also forward to 333" and the DCI reporting link.
- **Out of scope:** names, photos, free-text comments, face search, theft reports, any public browse or list page, and any paid features.

### 4.3 Architecture sketch
- **Web.** A small server-rendered app (one Go or Python service). Postgres via CloudNativePG, which already exists in kubeforge.
- **Store** HMAC'd MSISDNs (keyed hash with the secret in a sealed secret, not in the repo). Never show a reverse lookup. Keep M-Pesa codes as hashes for dedupe only.
- **OTP and SMS.** Use an Africa's Talking or Safaricom bulk-SMS sender ID. Plan USSD later via the same provider **[K]**.
- **WhatsApp.** The Cloud API costs per conversation **[K]**. Phase 2.
- **Moderation queue.** Use an internal admin tool behind Cloudflare Access, with an audit log of every decision.
- **Hosting.** A **staging/demo** on kubeforge via the existing Cloudflare Tunnel is fine. For **production with real allegation data**, use a Kenyan or regional VPS or cloud with backups and a WAF in front, or harden the homelab first (UPS, offsite backups, separate namespace with network policies, Longhorn snapshots off-site). This is a decision for James, flagged as open.
- **GitOps.** Use the existing Argo CD pattern, with a new app in its own namespace. Keep secrets out of the public repo (SOPS or SealedSecrets). Keep the product code itself in a **separate private repo**, because moderation logic and abuse heuristics shouldn't be public.

### 4.4 Launch and marketing (Kenya)
- **Positioning:** "Check before you send fare." Safety, not shame. Never say "registry of thieves" or "solving crimes".
- **Channels:** X and TikTok Kenya dating-safety content, campus WhatsApp groups, partnerships with digital-safety NGOs and women's safety orgs **[A]**, and outreach to the DCI comms team, which already posts dating-scam warnings, for a mention. Radio call-in segments are cheap reach **[A]**.
- **Content flywheel (design H):** red-flag guides and "meet in public" tips. These carry no legal risk and build an audience before the data product is live.
- **Metrics:** lookups per week; the share of lookups that hit a flagged number; disputes and how many succeed; time to handle data-subject requests. A rising successful-dispute rate is the warning light for false reporting.

### 4.5 Open questions for James
1. Will you get a lawyer and ODPC registration before launch? If not, the honest answer is not to launch the data part. Ship H only.
2. Are you willing to drop names and photos completely? Everything safe depends on that.
3. Who moderates disputes, and how many hours a week? It can't be "later".
4. Production hosting: homelab or paid VPS? Who gets paged when it's attacked?
5. Business model: grant or NGO, B2B number reputation, or a free side project? Pick one before building.
6. Which entity owns it? Under what name, and is your real name public on it? Expect harassment from listed people.
7. Will you include cases 2 and 3 at all, or route them strictly to DCI?
8. Have you checked that existing free tools (333, Truecaller, Facebook groups) aren't already "good enough" for your target users? Talk to 10 victims first.

---

## Summary verdict
- **The problem is real [V]:** DCI is issuing public warnings.
- **The product as described (a named "verified" con database) is the bullshit part.** It's legally indefensible in Kenya, it can be weaponised, it identifies the wrong people (recycled SIMs, stolen photos), and it has no revenue.
- **A narrow, number-based, aggregated, evidence-gated, disputable fare-scam check** with an authorities hand-off is defensible and cheap to build. Run a demand test and get a lawyer first. Launch only once Gate 0 is passed.
