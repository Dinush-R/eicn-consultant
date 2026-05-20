# ICN MADRID CODE — INPUT CHECKLISTS FOR SOUND NOMENCLATURAL DECISIONS

*A companion to **ICN Flowcharts Master**. Each section lists the minimum information required to reach a defensible Code-anchored answer for a user inquiry, the additional information that raises accuracy from "probably right" to "publishable", source verification expectations (primary protologue vs. derivative database), and the common failure modes that produce wrong answers when an input is silently assumed.*

*The principle throughout: **if a required input is missing, the AI should refuse to give a final verdict and instead ask for the input or flag the gap explicitly**. Premature conclusions on incomplete data are the single largest source of incorrect ICN analyses, and the Code's article-by-article structure means a missing input near the start of the chain invalidates every downstream conclusion.*

---

## CONTENTS

1. [Effective Publication](#1-inputs-for-deciding-effective-publication)
2. [Valid Publication](#2-inputs-for-deciding-valid-publication)
3. *How to Publish a New Taxon — added in Batch 2*
4. *How to Find the Correct Name for a Taxon — added in Batch 2*
5. *Typification — added in Batch 3*
6. *Conservation, Protection, Rejection, Suppressed Works, Binding Decisions — added in Batch 3*
7. [How to Cite Authors of Names](#7-inputs-for-citing-authors-of-names)
8. *How to Spell Names — added in Batch 4*
9. *Algae, Fungi, Fossils, Hybrids, Non-Code Groups — added in Batch 4*
10. *Important Dates — Batch 5*

---

## A. UNIVERSAL INPUTS (PRECONDITIONS FOR ANY ICN INQUIRY)

> **Always required** regardless of which of the ten topics the inquiry falls under. If any of these are absent, no other inputs can be properly interpreted.

| # | Input | Why it is needed | Acceptable source |
|---|-------|------------------|-------------------|
| A1 | **The exact name in question** including author string and any infraspecific rank | Almost every Code rule depends on the precise written form (Art. 32.1, 60–61) | User's question or protologue |
| A2 | **The taxonomic group** (alga / fungus / vascular plant / bryophyte / fossil / hybrid / cultivated organism) | Determines which chapter applies — Chapter F for fungi, Chapter H for hybrids, Art. 43–44 for fossils and algae, ICNCP for cultivars | User's question or protologue |
| A3 | **The protologue** — full bibliographic citation *and* the actual text/image of the publication where the name first appeared | Almost every decision below depends on what the protologue contains, not what databases summarise it as | Original publication scan or PDF; BHL, Gallica, IA, Google Books, JSTOR Global Plants |
| A4 | **The date of effective publication** (day–month–year if available) | Triggers all date-thresholded rules (1887, 1908, 1935, 1953, 1958, 1973, 1990, 2007, 2012, 2013, 2019, 2026) | Protologue, Stafleu & Cowan TL-2, journal records |
| A5 | **The specific question being asked** — valid? legitimate? correct name? typification? | The Code distinguishes these strictly; a name can be valid yet illegitimate, or correct in one circumscription and not another | User's question |

**Failure mode if A3 is replaced by a database summary:** POWO, IPNI, and WFO record fields they were designed to record (date, author, basionym), not the article-by-article tests the Code requires. Many of the most contested cases in the Lychee dataset (*Euphoria sinensis*, *Nephelium lit-chi*) hinge on details visible only in the protologue. **POWO's flag set is not a substitute for primary verification.**

---

# 1. INPUTS FOR DECIDING EFFECTIVE PUBLICATION

> **Maps to Flowchart §1 (Articles 29–31).** Effective publication is the precondition for everything else, so its inputs are the simplest in principle but the most often misapplied.

## 1.1 Minimum required inputs

| # | Input | Used in flowchart branch | If missing |
|---|-------|--------------------------|------------|
| 1.1.1 | **Medium of distribution** — printed paper, online PDF, online HTML, microfilm, CD/DVD, handwritten, exsiccatum label, etc. | "Definition of Effective Publication" / "What does NOT constitute" | Cannot decide; ask the user |
| 1.1.2 | **Date of distribution** — day, month, year if obtainable | All date-thresholded rules | Use the date stated in the work, but flag that 31.1's "absence of proof" presumption is being applied |
| 1.1.3 | **Recipient class** — was it distributed to the public, scientific institutions with libraries, or only privately? | Art. 29.1 recipient test | Cannot decide for older or grey-literature works |
| 1.1.4 | **For online material:** does the publication carry a valid ISSN or ISBN? | Art. 29.1 online clause | Treat as not effectively published online; check whether a print version exists |
| 1.1.5 | **For online material:** is the file in PDF format? | Art. 29.1 PDF clause | If HTML/Word/other, fails Art. 29.1 — check separately whether a PDF version was issued |
| 1.1.6 | **Whether the work is on the Suppressed Works list (App. I)** | Art. 34.1 | Always check App. I; absence is not the question — presence is the disqualifier |

## 1.2 Recommended additional inputs (raise accuracy)

| # | Input | Adds precision for |
|---|-------|---------------------|
| 1.2.1 | Whether the version examined is marked "preprint", "in press", "advance access", "early view", "version of record", "corrected proof" | Art. 30.2 preliminary-version test |
| 1.2.2 | Whether there is a parallel print issue, and the date of each | Art. 31.2 parallel publication rule |
| 1.2.3 | For autograph works: whether the handwritten matter was reproduced by lithography/offset/etching | Art. 30.5 indelible-autograph definition |
| 1.2.4 | For theses: presence of ISBN, printer/publisher/distributor statement, or explicit Code-compliance statement | Art. 30.8 thesis test |
| 1.2.5 | For exsiccata: whether printed labels were also distributed independently of the specimens | Art. 30.7 Note 2 |
| 1.2.6 | Whether the publisher subsequently retracted the work | Art. 30.4 — retraction does not undo effective publication |
| 1.2.7 | Whether the PDF complies with PDF/A archival standard (ISO 19005) | Rec. 29A.1 (recommendation only, not validity) |

## 1.3 Source verification expectations

- **A3 protologue is essential** for 1.1.1, 1.1.2, 1.1.4, 1.1.5, 1.2.1, 1.2.4.
- **External bibliographic sources** (Stafleu & Cowan TL-2, journal pages, library catalogues) are needed for 1.1.3 and to disambiguate 1.1.2 when the work bears an erroneous date.
- **App. I of the Madrid Code itself** is the only authoritative source for 1.1.6 — never rely on POWO or IPNI flags for suppressed-works status.

## 1.4 Common failure modes

- **Treating an online HTML page as effective publication.** Only PDF qualifies under Art. 29.1.
- **Treating "available online" before 1 January 2012 as effective publication.** Pre-2012 online distribution is not effective publication regardless of format; the work becomes effectively published only when a qualifying print or post-2012 PDF version is issued.
- **Missing the "preliminary version" disqualifier (Art. 30.2).** Many "Early View" PDFs from 2012 onward have caused names to be cited from the wrong date.
- **Assuming a thesis is effectively published** because it has been deposited in libraries. Without internal evidence (ISBN, printer statement, explicit Code-compliance statement), post-1953 theses fail Art. 30.8.
- **Citing the date printed on a separate or volume cover** without checking Art. 31.3 evidence of actual distribution.

---

# 2. INPUTS FOR DECIDING VALID PUBLICATION

> **Maps to Flowchart §2 (Articles 32–45).** Valid publication is a cumulative test: a missing input early in the chain (e.g., what the protologue says about rank) blocks every downstream decision. The list below is structured by Code branch.

## 2.1 Minimum required inputs

### 2.1.1 Universal valid-publication inputs

| # | Input | Used in flowchart branch | If missing |
|---|-------|--------------------------|------------|
| V1 | **Result of effective-publication test** (the entire §1 checklist) | Art. 32.1(a) | Stop here — invalid by precondition |
| V2 | **Latin alphabet / orthographic form** of the name | Art. 32.1(b)(c), Art. 60–61 | Check transliteration; some pre-Linnaean carryover names need explicit Art. 60 analysis |
| V3 | **Rank of the taxon as published** — explicit rank statement, termination-implied rank, or ambiguous | Art. 37 | Cannot decide post-1953 names; pre-1953 names treated as unranked but require this for priority |
| V4 | **Whether the name was accepted by its author** in the place of valid publication | Art. 36.1 | Look for "provisional", "ad interim", citation as synonym only, question marks signaling rejection |
| V5 | **Whether alternative names based on the same type were simultaneously accepted** by at least one shared author | Art. 36.3 (post-1953) | Required for any post-1953 case; all alternatives invalid together if so |

### 2.1.2 Inputs specific to names of new taxa (genus and below)

| # | Input | Used in flowchart branch |
|---|-------|--------------------------|
| V6 | **Whether the protologue contains a description or diagnosis** distinguishing the taxon | Art. 38.1(a), 38.2, 38.3 |
| V7 | **Language of that description or diagnosis** — Latin, English, other | Art. 39.1 (1935–2011 Latin requirement) and Art. 39.2 (post-2012 Latin or English) |
| V8 | **Whether a reference to a previously and effectively published description was provided instead** | Art. 38.1(a), Art. 38.12, Art. 38.14, Art. 38.15 |
| V9 | **Whether the type was indicated** (post-1958 names of genus or below) | Art. 40.1 |
| V10 | **Form of type indication** — single specimen / single gathering / illustration / culture / multiple syntypes | Art. 40.3, 40.5, 40.6, 40.7 |
| V11 | **For post-1990 names:** does the protologue use the word "typus" or "holotypus" or modern-language equivalent? | Art. 40.4 |
| V12 | **For post-1990 names:** is a single herbarium / collection / institution specified? | Art. 40.5 |

### 2.1.3 Inputs specific to new combinations, names at new rank, replacement names

| # | Input | Used in flowchart branch |
|---|-------|--------------------------|
| V13 | **Whether the protologue cites a basionym or replaced synonym** | Art. 41.1 |
| V14 | **Whether that citation is "full and direct"** (post-1953) — author, place of publication, page, date | Art. 41.5 |
| V15 | **Whether the cited place is in fact the place of valid publication of the basionym** | Art. 41.8 (errors-to-be-corrected analysis) |
| V16 | **Whether the candidate basionym is itself validly published** | Art. 41 (and recursively, V1–V12 for the basionym) |

### 2.1.4 Inputs specific to subordinate names (below genus)

| # | Input | Used in flowchart branch |
|---|-------|--------------------------|
| V17 | **Whether the parent name (genus or species) was validly published simultaneously or earlier** | Art. 35.1 |
| V18 | **Whether the final epithet is definitely associated with the parent name** in the protologue (typographic device, abbreviation, marginal placement, etc.) | Art. 35.2 |

### 2.1.5 Group-specific inputs

| # | Input | Triggered when |
|---|-------|----------------|
| V19 | **Repository identifier from a recognised fungal repository** (e.g., MycoBank, Index Fungorum) | Fungal name published on or after 1 January 2013 (Art. F.5.1) |
| V20 | **Statement that culture type is preserved in metabolically inactive state** | Name with culture type published on or after 1 January 2019 (Art. 40.7) |
| V21 | **Statement of holotype location within rock/sediment/preparation** | Fossil name published on or after 1 January 2026 (Art. 40.8) |
| V22 | **For names of hybrids:** parental statement and compliance with Chapter H | Any nothotaxon (Art. H.1–H.12) |

## 2.2 Recommended additional inputs (raise accuracy)

| # | Input | Adds precision for |
|---|-------|---------------------|
| 2.2.1 | Whether all valid-publication conditions were fulfilled simultaneously, or split across multiple publications | Art. 33.1 — date is when the last requirement is satisfied |
| 2.2.2 | If split: whether a full-and-direct back-reference was provided (post-1973) | Art. 33.1 sentence 2 / Art. 41.5 |
| 2.2.3 | For monotypic new genera with a simultaneously published new species: whether the conditions of Art. 38.6(a)–(d) all hold | Art. 38.6 *descriptio generico-specifica* |
| 2.2.4 | For pre-1908 names: whether an illustration with analysis was provided | Art. 38.8, 38.9, 38.10, 38.11 |
| 2.2.5 | The exact wording of any descriptive statement under scrutiny — verbatim, not paraphrased | Art. 38.4 (excluded statement types) |
| 2.2.6 | Whether the question is or has been the subject of a binding decision in App. VI | Art. 38.5 — binding decisions are retroactive and override Code analysis |
| 2.2.7 | Whether there is any contemporary (same-publication) statement modifying the name's status | Art. 36.1 closing sentence (question marks vs. acceptance) |
| 2.2.8 | For older works: starting-point date of the relevant group | Art. 13.1 (groups) and F.1.1 (fungi) |

## 2.3 Source verification expectations

- **The protologue itself (A3) is the gold standard** for V2, V3, V4, V6, V7, V8, V9, V10, V11, V12, V13, V14, V18, 2.2.3, 2.2.4, 2.2.5, 2.2.7.
- **Stafleu & Cowan TL-2** is authoritative for dates of older works (V1, A4, 2.2.1).
- **App. I (suppressed works)** must be checked directly from the Madrid Code — never inferred.
- **App. VI (binding decisions)** must be checked directly from the Madrid Code for 2.2.6.
- **POWO / IPNI / WFO** are *navigation aids* — useful for locating the protologue, finding likely basionyms, and cross-checking authorship strings. Their nomenclatural flags (e.g., "nom. illeg.", "nom. nud.") are not authoritative; they encode editorial summary judgements that may pre-date the Madrid Code or use different criteria.
- **MycoBank / Index Fungorum** are authoritative for V19 because the Code itself delegates the registration to them under Art. F.5.1.

## 2.4 Common failure modes

- **Concluding "validly published" because POWO does not flag it.** Absence of a POWO flag is not equivalent to a positive Code analysis.
- **Concluding "nom. illeg." (Art. 52.1, superfluity) without verifying that the protologue actually cited the earlier legitimate name** in the same genus by name. This is precisely the unresolved gap in the *Euphoria sinensis* J.F.Gmel. (1791) case in the Lychee dataset.
- **Treating a cited basionym as validly published** without recursively running V1–V12 on it.
- **Ignoring Art. 41.8 errors-to-be-corrected.** A wrong basionym citation does not always invalidate the new combination — four scenarios in Art. 41.8(a)–(d) preserve validity. *Nephelium lit-chi* Cambess. is the open Lychee-dataset case where this analysis remains unresolved.
- **Applying post-1990 type-wording requirements to pre-1990 names**, or vice versa.
- **Missing Art. 36.3 alternative names.** Two Latin names accepted simultaneously for the same taxon (post-1953, shared author) invalidate both.
- **Assuming a Latin diagnosis is required for fossils or algae 1935–2011.** It is not (Art. 39.1 explicitly excepts them).
- **Missing the *descriptio generico-specifica* protection (Art. 38.6)** for monotypic new genera, leading to false invalidation.
- **Missing the Art. 55.1 protection** for infraspecific or species names placed under illegitimate genera (a separate failure mode flagged in the Lychee project memory).

---

# 7. INPUTS FOR CITING AUTHORS OF NAMES

> **Maps to Flowchart §7 (Articles 46–50).** The author citation problem is largely a question of *who described what* and *who validated what* — the inputs are mostly bibliographic.

## 7.1 Minimum required inputs

| # | Input | Used in flowchart branch | If missing |
|---|-------|--------------------------|------------|
| 7.1.1 | **The name in question with its current author string** | All branches | Required from A1 |
| 7.1.2 | **Whether a basionym exists** (i.e., the name is a new combination, name at new rank, or replacement name) | "Parenthetical Author Citations", "Distinguishing Ex vs In" | Determines whether parentheses apply (Art. 49) |
| 7.1.3 | **The protologue of the name** — to identify ascription and validating authorship | "Concept of Ascription", "Commonest Cases" | Required from A3 |
| 7.1.4 | **The author(s) of the validating description or diagnosis** — usually the author(s) of the relevant part of the work | Art. 46.2, Art. 46.6, Art. 46 Note 5 | Examine the protologue page; this is *not* the same as the editor or author of the volume |
| 7.1.5 | **Whether anyone else is ascribed the name** in the protologue (e.g., "Smith ex Jones", "Smith in Jones") | Art. 46.2, Art. 46.5, Art. 46.10, Art. 46 Note 2 | Determines ex vs in vs direct citation |
| 7.1.6 | **For new combinations / new ranks:** the basionym's author string | Art. 49.1 — appears in parentheses |

## 7.2 Recommended additional inputs (raise accuracy)

| # | Input | Adds precision for |
|---|-------|---------------------|
| 7.2.1 | Whether the publication is a journal article, a chapter in an edited volume, or a monograph | "Citations Using In", "Works Within Larger Publications" |
| 7.2.2 | The standard form of each author's name as listed in IPNI's authors index | Rec. 46A — standardisation |
| 7.2.3 | For old (pre-1900) works: whether the named author was actually the validating author or merely ascribed the name | Art. 46.2, Art. 46.10 — "ex" placement |
| 7.2.4 | Whether the name was published anonymously and only later attributed | Art. 46.6 — author of the publication is the author of the name |
| 7.2.5 | Whether there is shared authorship between the ascribed author and the validating author group | Art. 46.2 — citation accepted as correct |
| 7.2.6 | Whether the name is a sanctioned name or autonym | Art. F.3 (sanctioned names get a colon citation) and Art. 22.1, 26.1 (autonyms have no author) |

## 7.3 Source verification expectations

- **Protologue (A3) is essential** for 7.1.4, 7.1.5, 7.2.3, 7.2.4, 7.2.5.
- **IPNI is the authoritative source** for 7.2.2 (standard author abbreviations follow Brummitt & Powell).
- **POWO author strings are derivative of IPNI** and inherit its errors; verify against IPNI directly.
- **Tropicos** has independent author records and can be used as a cross-check.

## 7.4 Common failure modes

- **Citing the editor of a volume rather than the author of the relevant part.** A name in *Engler & Prantl*, *Genera Plantarum*, or any Festschrift typically has its own author who is not the editor.
- **Adding parenthetical authors to a replacement name.** Art. 58.1 — replacement names *do not* take parenthetical authors even if the epithet is reused. (This is in the user-supplied template.)
- **Adding parenthetical authors to a suprageneric name.** Art. 49.2 — parenthetical citation does not apply at suprageneric ranks.
- **Using "ex" with the same author on both sides** (Art. 46.2 prohibits this).
- **Citing only the ascribed author** in an "ex" situation (Art. 46.5–46.10 — must include the validating author).
- **Treating "in" as part of the author citation** rather than as a bibliographic linker (Art. 46 Note 2 — the part after "in" belongs to the bibliographic citation).
- **Missing shared-authorship exception** (Art. 46.2): if at least one author is common to the cited authorship and the validating publication, the citation is accepted.

---

## ENVELOPE-LEVEL DECISION RULE FOR THE AI

> Once the universal inputs (Section A) and the topic-specific minimum inputs are all answered, the AI should be able to walk the relevant flowchart deterministically, producing an article-cited verdict for each branch. If any minimum input is unanswered:
>
> 1. **Do not guess.** Premature conclusions corrupt the rest of the analysis.
> 2. **Ask the user for the specific missing input**, naming the article it feeds into (e.g., "I need to see whether the protologue cites *Scytalia chinensis* by name on Jussieu p. 248, because the Art. 52.1 superfluity test depends on that.").
> 3. **If the user cannot supply it, flag the gap explicitly in the output** (e.g., "*Conclusion contingent on Art. 52.1 input not yet verified.*"), as the Lychee dataset already does for *Euphoria sinensis*.
> 4. **If the input is supplied but only via a derivative database (POWO/IPNI/WFO), say so** and downgrade the verdict's confidence accordingly. The Code is the law; the databases are commentaries.

This rule operationalises the principle the user has already adopted in their workflow: **transparency about unresolved steps is preferable to confident but unverified conclusions.**

---

*[Sections 3, 4, 5, 6, 8, 9, 10 will be appended in subsequent batches, paralleling the flowcharts of the same numbering.]*
