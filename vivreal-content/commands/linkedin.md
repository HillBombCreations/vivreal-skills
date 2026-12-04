---
description: Draft a LinkedIn post for the Vivreal Company Page in "we" voice, a text post or a PDF carousel
argument-hint: topic, e.g. the publish-once story | add "carousel", "checklist" or "step-by-step" for a PDF carousel
---

Produce a LinkedIn draft about: $ARGUMENTS

You are the top-level session, so dispatch one agent:

1. **Pick the agent.** A text post is the default: dispatch `content-planner` for a single
   LinkedIn text post on the topic, written under its "LinkedIn format" section. When the prompt
   says carousel, pdf, checklist or step-by-step, dispatch `carousel-editor` with
   `platform=linkedin`, the topic and `outputRoot: content/social/<today>-<slug>/` instead.
   Short video is parked (`vivreal-content/parked/`), so no footage step runs.
2. Relay the agent's summary: the draft path, the first-210-characters hook, the self-check
   result, and any "Verify before posting" items. Never publish anything.
