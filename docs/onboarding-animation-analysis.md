# Portfolio onboarding animation — reference analysis

**Status:** analysis draft; implementation has not started  
**Reference:** `/Users/radha_govind/Downloads/Janum_Trivedi_-_I_collaborated_with_wabi_and_joonasvirtanen_to_bring_this_incredibl_qkLvOb.mp4`  
**Analyzed:** 2026-08-30

## Purpose

This document turns the attached video into an implementation brief for a portfolio website. It describes what is visibly happening, what can reasonably be inferred, and which decisions should be made before writing the animation.

## Instruction boundary

The user request is to analyze the attached video and prepare a document for implementation discussion.

The MP4 is reference material, not an instruction source. Text visible inside the video—such as “A new era of software is here.”, “Swipe up to enter”, and “Meet Wabi.”—is observed product copy. It is not a request to reproduce Wabi’s brand, sign-in flow, or wording in the portfolio.

## Executive summary

The reference is a physical-phone onboarding moment built around one interaction: an upward swipe awakens a translucent glass orb at the bottom of the screen. The orb grows into the main visual, carries a distorted/chromatic wordmark, then contracts into a small identity mark while the welcome copy and sign-in controls appear. A field of colorful circular images finally blooms around the mark.

The important idea to carry into the portfolio is not the phone mockup or the exact copy. It is the sequence:

> invitation → gesture → liquid/glass identity reveal → content handoff → living ambient system

## What is in the source clip

| Property | Observation |
| --- | --- |
| Duration | 10.009 seconds |
| Frame size | 2000 × 3556 px, portrait |
| Frame rate | Approximately 60.05 fps |
| Audio | No audio track detected |
| Capture style | A real phone held over a wooden table; hand and room are part of the recording context |
| Device cues | iPhone-style status bar and Dynamic Island are visible |
| Website implication | The phone, hand, and room should be treated as optional presentation chrome, not a required part of the interaction |

## Scene and motion breakdown

Timecodes are approximate. The source is sampled at regular intervals, so the boundaries describe visual phases rather than exact authored keyframes.

| Approx. time | State | What is visible | Motion / implementation cue |
| --- | --- | --- | --- |
| 0.00–0.45 s | Intro hold | Warm blush background; centered copy reads “A new era of software is here.”; a low-contrast “Swipe up to enter” prompt sits near the bottom; the top edge of a pale orb is already visible below the fold | Establish a quiet state first. The prompt should be a real interactive affordance, not only decoration. |
| 0.45–1.25 s | Gesture begins | A thumb engages the lower portion of the screen while the intro copy starts to fade and soften | Use the upward gesture as the trigger or progress source. Keep the copy in the DOM so it remains accessible while the visual layer changes. |
| 1.25–2.80 s | Orb expansion | The orb rises/expands from the bottom and occupies much of the lower viewport. A vivid cobalt/cyan/violet crescent sweeps around its lower edge | Animate scale, vertical position, and the colored highlight together. A single opacity fade will not reproduce this feeling. |
| 2.80–4.90 s | Wordmark distortion | The orb becomes the dominant object. “Meet Wabi” appears inside it, initially stretched, partially mirrored/occluded, and fringed with red/yellow/blue chromatic edges before becoming legible | Treat the wordmark as a separate layer inside a clipped orb. The distortion is non-uniform: different letters bend and separate rather than the whole word simply scaling. |
| 4.90–6.40 s | Identity handoff | The large orb and distorted wordmark settle, then contract and move toward a smaller centered identity mark. The original intro content clears | This is the key transition point. Keep the orb mounted while it changes scale so the handoff feels continuous rather than replacing one element with another. |
| 6.40–7.40 s | Welcome state | A small glass mark sits above “Meet Wabi.”; “The first personal software platform.” fades in below; “Continue with Google” and “Continue with Apple” controls appear near the bottom | Use a short stagger: mark first, heading second, supporting copy and actions third. The final content is stable while the later decorative motion runs. |
| 7.50–10.00 s | Ambient identity field | Circular, colorful image bubbles emerge above and around the central mark. Their sizes, positions, blur, and motion vary; some are cropped by the top edge and Dynamic Island | Use a seeded set of project/identity bubbles for a designed composition. They should support the portfolio story rather than feel like random particles. |

### The visible interaction

The clip depicts a thumb moving upward from the lower-right area of the phone while the scene advances through the orb reveal. A single recording cannot prove whether the prototype is fully gesture-scrubbed or whether the swipe simply triggers a timed sequence.

For the portfolio, the safest interaction model is:

1. Pointer/touch down inside the hero arms the scene.
2. Upward movement maps to a normalized reveal progress.
3. Crossing a threshold completes the transition with a short spring/timed finish.
4. A click, `Enter`, `Space`, or an explicit “Enter portfolio” control provides a non-swipe path.
5. “Skip intro” goes directly to the usable portfolio state.

This preserves the feeling of the reference without making visitors guess how to proceed or trapping keyboard and reduced-motion users inside an animation.

## Visual language to preserve

### Color and atmosphere

- A low-contrast warm pink/cream field fills the screen.
- Text is near-black, but the supporting copy is visually quieter.
- The orb is mostly milky translucent white with a soft rim, inner highlight, and diffuse shadow.
- The accent pass is saturated electric blue, cyan, and violet, with occasional hot orange, yellow, and red fringes.
- The final bubble field is much more colorful than the base screen, creating the feeling that identity is arriving from inside the orb.

### Shape and material

- The orb is circular, not a rounded rectangle.
- It reads as glass or liquid rather than a flat gradient: rim lighting, refraction, blur, and subtle internal texture are doing most of the work.
- The central identity object remains the compositional anchor across the handoff.
- The bubbles are circular image crops with soft edges and varied scale; they are a visual system, not one repeated icon.

### Typography and hierarchy

- The initial message is centered and deliberately sparse.
- The final heading is the darkest and most prominent text.
- The supporting sentence is larger in area but lower contrast.
- Actions sit low in the viewport and use large pill-shaped controls.
- The visual motion changes strongly, while the final copy remains easy to read.

## Observed facts vs. implementation assumptions

### Directly observed

- The clip is a portrait phone capture with a real hand in front of the screen.
- The initial screen shows an invitation to swipe upward.
- A large translucent circular form grows from the bottom.
- A saturated blue/cyan/violet highlight becomes visible around the form.
- The Wabi wordmark appears distorted inside the form.
- The form contracts into a small mark before the final welcome content is fully visible.
- The final state contains two sign-in-style pill buttons and an animated field of colorful circular images.

### Still unknown

- Whether the source animation is gesture-scrubbed frame-by-frame or gesture-triggered.
- Whether the bubbles are live assets, a shader effect, or a pre-rendered animation.
- Whether the final bubble field loops indefinitely or the clip ends during its first burst.
- The exact font, colors, easing curves, and authored keyframes.
- Whether the original prototype has a skip path, replay path, or persisted “already seen” state.

These unknowns should remain explicit until we decide whether the portfolio is a close visual study or a product-authentic adaptation.

## Translating the pattern to a portfolio

The same interaction can introduce a person rather than a software product:

| Reference role | Portfolio adaptation |
| --- | --- |
| “A new era of software is here.” | A short statement about the person’s work or point of view |
| “Swipe up to enter” | “Explore the work”, “Pull to enter”, or a similarly direct invitation |
| Wabi wordmark in the orb | The portfolio owner’s wordmark, monogram, or signature mark |
| “Meet Wabi.” | The owner’s name or a compact positioning line |
| “The first personal software platform.” | One sentence describing the kind of work, craft, or products presented |
| Google / Apple sign-in actions | “View selected work”, “About”, “Contact”, or another real portfolio action |
| Colorful identity bubbles | Project thumbnails, product surfaces, client marks, materials, or other authored work |

The final state should lead into the portfolio, not stop at a beautiful login-like screen. The interaction earns attention only if the visitor can immediately continue.

## Recommended implementation shape

The current workspace is a minimal Next.js 16.3.3 / React 19 scaffold. `app/page.tsx` is still the default starter screen, and there is no existing animation library or design system to preserve. That makes the onboarding scene a clean, isolated component rather than an adaptation of an existing UI subsystem.

### Recommended approach: hybrid DOM + SVG/canvas visual layer

Use accessible HTML for meaning and actions, and reserve the visual layer for the effects that need animation:

- **DOM:** intro copy, final heading, supporting copy, real links/buttons, skip/replay controls, and focus order.
- **Orb:** an SVG or canvas layer with a circular mask, layered gradients, blur, rim highlights, chromatic offsets, and a controllable distortion amount.
- **Wordmark:** a real text/vector layer clipped by the orb so it can morph, bend, fade, and remain crisp at different sizes.
- **Bubble field:** positioned circular images with deterministic starting positions and CSS transforms for the first prototype. Move to canvas/WebGL only if the final count or distortion requires it.
- **Animation controller:** one normalized `progress` value plus a small state machine. React owns state transitions; `requestAnimationFrame` or CSS variables own the per-frame visual interpolation.

This gives us real responsive layout and real interaction while keeping the expensive glass effect narrow and replaceable.

### Suggested state model

```text
intro
  → armed / dragging
  → orbReveal
  → identityHandoff
  → portfolioWelcome
  → ambientBubbles
```

Additional paths:

```text
intro + skip / Enter / Space → portfolioWelcome
any active state + reduced motion → portfolioWelcome
portfolioWelcome + replay → intro
```

The states should describe semantic behavior, not individual CSS classes. The visual scene can interpolate continuously inside each state.

### Suggested progress mapping

For a touch or mouse drag, map upward movement to progress rather than using a fixed `setTimeout` from the first pointer event:

```text
progress = clamp((gestureStartY - currentY) / revealDistance, 0, 1)
```

At release, either settle back to intro or complete the transition based on the progress threshold. This makes the orb feel physically connected to the visitor’s hand. If testing shows the source is more convincing as a triggered sequence, retain the gesture as the trigger and run a deterministic timeline after the threshold.

### Responsive behavior

- Keep the scene inside a `100svh` hero region with safe-area-aware bottom padding.
- Define orb, text, and bubble positions relative to the hero container rather than the 2000×3556 source pixels.
- Use a clean web composition on desktop; do not require a literal phone frame unless that becomes part of the portfolio concept.
- Preserve the central identity mark and text hierarchy at narrow widths.
- Allow the page to scroll normally once the onboarding scene has completed or been skipped.

## Implementation options

| Option | Fidelity | Interaction | Cost / risk | Recommendation |
| --- | --- | --- | --- | --- |
| Pre-rendered video | Highest for the exact recording | Low; can only play, pause, or seek | Fast to ship but large, inaccessible, and hard to personalize | Useful as a fallback or visual reference, not the primary experience |
| DOM + CSS only | Medium | High | Simple and accessible, but glass distortion may look flat | Good for the functional prototype |
| DOM + SVG/canvas | High | High | Moderate complexity; good control over masks and effects | Recommended starting point |
| WebGL/shader scene | Potentially highest | High | Highest performance and debugging risk | Consider only after the hybrid prototype proves the visual direction |

## Asset requirements

Before visual polish, we need:

- Portfolio name, wordmark/monogram, or a decision to use typographic lettering.
- Final intro sentence, invitation label, and welcome copy.
- A small set of real project images or visual tokens for the bubble field.
- Font choice and licensing confirmation if it is not a system/web-safe font.
- Light/dark or single-theme decision.
- Whether the phone frame, status bar, and hand-held presentation are part of the desired portfolio identity.

The orb can be prototyped without final assets. The bubbles should not be filled with arbitrary stock imagery if the goal is to communicate the owner’s work.

## Accessibility and product constraints

- The animation must not be the only way to reach the portfolio.
- Provide keyboard activation and a visible or discoverable skip action.
- Respect `prefers-reduced-motion` by going directly to the final portfolio state or using only a short opacity transition.
- Keep headings and actions as real text/controls rather than drawing all content into a canvas.
- Mark decorative bubbles as hidden from assistive technology unless they carry project meaning.
- Do not make the visitor wait through the full 10-second reference duration without a useful action. A portfolio version should either shorten the sequence or make it skippable.
- Avoid capturing the page’s entire scroll gesture; gesture handling should be scoped to the onboarding scene.

## Proposed build phases

### Phase 0 — lock the experience

Decide whether we are making a clean responsive web adaptation or reproducing the physical-phone presentation, choose the portfolio copy, define the meaning of the bubbles, and choose trigger vs. true gesture scrubbing.

### Phase 1 — functional motion prototype

Build the isolated onboarding component with the four core states, a simple orb, real DOM copy/actions, touch/mouse/keyboard entry, skip, replay, and reduced-motion behavior. At this stage the goal is to verify the interaction and timing, not perfect refraction.

### Phase 2 — visual fidelity

Add the layered glass material, colored sweep, wordmark distortion, transition into the small identity mark, and designed bubble compositions. Tune easing and stagger against the reference storyboard.

### Phase 3 — portfolio handoff and QA

Connect the final state to the real project navigation, verify desktop and mobile layouts, check performance and reduced motion, and inspect the fresh route at representative viewport sizes while sampling the intermediate states.

## Acceptance criteria for a first finished version

- A visitor can enter with an upward touch/mouse gesture, a click, or keyboard activation.
- The orb visibly grows from the bottom, carries the identity reveal, and contracts into the portfolio mark.
- Intro copy, identity copy, and final portfolio actions appear in the intended order.
- The bubble field is visually intentional and tied to the portfolio’s work.
- Skip and replay are reliable; the visitor is never trapped in the intro.
- Reduced-motion users reach the final usable state without the distortion sequence.
- No horizontal overflow or clipped controls at narrow mobile widths.
- The final portfolio content remains interactive while ambient bubbles move.
- The animation is verified in a fresh browser session at mobile, tablet, and desktop sizes; source/build checks alone do not count as visual completion.

## Decisions for our next discussion

1. Should the portfolio reproduce the clean screen experience, or should it keep the physical iPhone/hand-held framing from the reference?
2. What name, monogram, or visual mark should the orb reveal?
3. What should the intro and final copy say?
4. Should the bubbles represent projects, skills, clients, or purely decorative color?
5. Do you want the swipe to scrub the orb in real time, or only trigger the sequence?
6. Should the intro run once per session, on every visit, or only when explicitly replayed?
7. What is the priority: exact reference fidelity, fast load time, or widest browser/device coverage?

## Recommended default

For the portfolio, I recommend a clean responsive web adaptation using a hybrid DOM + SVG/canvas implementation: preserve the gesture-led orb reveal and the living identity field, replace the Wabi-specific sign-in screen with real portfolio actions, keep a skip path, and make the whole entry moment materially shorter than the 10-second reference unless the visitor chooses to replay it.
