# Chapter one playtest notes

## Blind playtest

Give a fresh guest profile to someone unfamiliar with Nora. Ask them to use the app normally. Record what they notice and whether it ever gets in the way. A person who keeps studying without pursuing the mystery is having a supported experience.

If a reader investigates, ask what they think happened and what they would try next. Before the photograph, ask which piece of evidence they trust most. After it, ask the same question. Record the moments when they independently return to an earlier object, make a connection, lose interest or need a hint. Ask them to stop and come back another day. Distinguish time spent studying, reasoning and searching for a control. A moderator hint ends the unaided portion.

During each return, check whether the date makes sense, what the reader still remembers and which pages they reopen. See if they use the full pause and the original count to choose an attachment. Distinguish a lucky pick from a deduction. Check that no one feels they missed a day or lost a page.

Afterward, ask whose hand held the pencil, what the two dates establish and why the last answer might matter. Record competing interpretations of the pronoun. Nobody needs to agree about the ending. Do investigate if readers cannot tell the two speakers apart or think their real quiz history or private notes have been changed.

## Design references

- The [IGDA ARG white paper, pp. 31–32](https://www.christydena.com/wp-content/uploads/2007/11/igda-alternaterealitygames-whitepaper-2006.pdf#page=31) discusses piecing a narrative together through repeated examination. Here the note, lamp and search field each mean something different on the second visit.
- [Justin Bortnick’s design discussion](https://www.gamedeveloper.com/business/-i-frog-fractions-2-i-arg-co-creator-reflects-on-what-makes-a-good-alternate-reality-game) treats a believable world as central. The rabbit has a name and Nora has a sense of humour. Some things survive because they mattered to her.
- [David Wilson’s puzzle-writing guide](https://www.mit.edu/~dwilson/puzzles/puzzlewriting.html) separates the central insight from incidental difficulty. Check whether the player can infer why the same search works twice. Do not make a phone tap harder to stretch the time.

## Technical checks

Run the five scripts matching scripts/test-arg-*.cjs and scripts/test-archive-conversation.cjs together, then both Journal tests, both collector tests and the plushie test. The shared fixture simulates local storage and calendar changes on synthetic profiles. Run the evidence trail in a daylight-saving time zone as well, for example with `TZ=America/New_York node scripts/test-arg-evidence-trail.cjs`. See [the internal route](nova-archive-act1-connected-route.md) only after a blind run.

Before release, exercise real iOS and Android builds with VoiceOver or TalkBack, a soft keyboard, high text scaling, varying Island placements, dark and light themes, guest and signed-in profiles, and cold restart. Check the photograph against the text version and verify the shipped font and image load offline. Check unrelated tutoring, speech consent, normal search results, note creation, wallet balances and disabled checkout. The separate server verification switch and physical collector flow require their own staging review.
