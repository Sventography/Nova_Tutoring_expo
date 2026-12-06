# Drag-to-order quiz

**Status:** Future idea for version 2.01 or a later update. Not approved for implementation yet.

## Concept

A drag-to-order quiz question type. The learner drags 3 short step cards (for example, "heat → stir → measure") into the correct sequence. Each card snaps with a soft bounce and highlights green or red on release. The correct order locks, and a tiny animation shows the reaction or process completing.

## Scope

Only for process-order or sequential content (career-oriented or procedural topics). It is similar in spirit to the existing Night Studio step-order interaction, but as a quiz item instead of a video. Regular multiple-choice tap questions stay unchanged.

## Logistics to work out before any implementation

1. How many quiz items in the current bank are genuinely sequential versus fact-recall.
2. Whether it can ship without a new native build, using libraries already in the app.
3. How these items would be authored (data format, tooling, and who writes them).

## Relationship to current work

The smallest test version (swapping exactly one existing quiz item) was already approved and is being built separately on its own branch and pull request for the 2.0 build 106. This note covers the broader concept for later, not that test.
