# CourseMateAI design

This file is the source of truth for how the app looks, moves and sounds. When a component and this file disagree, fix
the component. When a new need isn't covered here, add it here first.

Decided by the owner on 23 December 2026, from the playground: three looks a student can switch between, Lamplight for
new students, and everything in the studio for Custom.

## 1. The idea

**A desk at night, with your work on it.** You sit down, the lamp comes on, and the thing to do next is the thing in the
light. Paper is for reading and writing. Objects are for actions you repeat: a stamp grades, a bell asks, a dial starts
the clock, a book opens a PDF.

Rules that follow from it:

1. **One thing in the light.** Every screen has one paper the lamp rests on. It is the main task.
2. **Objects do real work.** Nothing on the desk is only decoration, except the mug and the cat, which exist in Custom.
3. **Paper is flat, objects have weight.** Paper has a shadow and a tilt of 1.5 degrees at most. It never floats, glows
   or gets a big radius. Objects squash and spring.
4. **Bold shell, calm desk.** The room is loud at the top of Today and goes quiet (a 78px strip of wall, a light that
   stays with the page) on every working screen.
5. **The Hero world stays pixel.** No look restyles it. Looks only align its frame.

Never: purple-blue gradients, gradient text, glowing blobs, sparkle or emoji icons, uppercase labels above headings,
arrows in buttons or links, dots between words, coloured bars on a card's left edge, one rounded card repeated
everywhere, the same fade-up on every section. `src/test/signs.test.ts` guards most of these.

## 2. The three looks

| Look | What it is | Status |
| --- | --- | --- |
| **Current** | "Ink", the app as it was before this redesign. Tokens in `src/styles/tokens.css`. Frozen: only bug fixes. | Unchanged |
| **Lamplight** | The night room. Default for new students. | Built: Today, every Study screen, Account |
| **Custom** | Lamplight's room with every choice open: walls, desks, windows, lamps, light, paper, writing, buttons, things, stickers, drawing, share codes, and a tiles layout. | Built: `components/looks/room/Studio.tsx` |

**How a look is chosen.** Settings, Appearance, Look. The pick is saved in this browser in `cmai_appearance.look` and
shown as `data-look` on `<html>`, set by `THEME_SCRIPT` before the first paint so a reload never flashes another look.
`data-frame="room"` says that the app stands in a room (its dock instead of the side panel); Custom's Tiles layout has the
look without the frame. Both marks mean nothing in the Hero world and on public pages.

**Who gets Lamplight.** New students. Anyone who already uses the app keeps Current until they choose, so nobody's app
changes overnight. The choice is made once, on the first visit, and written down: a browser that already holds the app's
settings, sessions or last page (`USED_BEFORE` in `src/lib/look.ts`) is an old friend and gets Current. An existing student
on a new device has none of that and starts in Lamplight; Settings switches back.

**How looks meet the other settings**

| Setting | Current | Lamplight | Custom |
| --- | --- | --- | --- |
| Light, dark, system | Applies | The room is always a room; its sky follows the clock | "Time of day" is a choice |
| Accent colour | Applies | Fixed ink navy | A choice |
| Large text | Applies | Applies (all type is in rem) | Applies |
| Reduce animations, OS setting | Applies | No travel, no flicker, no sounds, the light stays put | Same |
| Lite mode | Applies | Still light, solid dock, no loops | Same |

## 3. Tokens

Three layers. Components read only semantic and component tokens. Raw values live in
`src/components/looks/room/tokens.css` and nowhere else, except the drawings' own colours in `art.tsx`. They apply to `html[data-dressed]`, which `Dress.tsx` sets while
a room look is worn. Custom changes the room by setting the same `--room-*` semantic tokens there, so a component never
knows which look it is in. Three stylesheets: `tokens.css` (values, and the app's own tokens as ink on paper), `room.css`
(the room, Today, the dock) and `skin.css` (the shared components as paper, ink and keys).

### Colour: primitives

| Name | Value | Used for |
| --- | --- | --- |
| Night wall | `#26346b` | Wall |
| Walnut | `#7b4a2a` | Desk, with an inked grain |
| Lamplight | `#ffd98c` | The light itself |
| Ivory | `#f8f4ea` | Paper |
| Ink | `#1a2340` | Text on paper, main button |
| Ink, soft | `#333b58` | Second level of text |
| Enamel red | `#e2573c` | Lamp, dial |
| Red ink | `#982b20` | Mistakes, errors, ticks |
| Sticky yellow | `#ffe27a` | Quests |
| Brass | `#ffd98f` | Focus ring on the room, due badge |
| Stamp green, ochre, blue | `#165a39` `#8a5a00` (as text `#6f4600`) `#24479c` | Good, Hard, Easy |
| Highlighters | `#ffe04d` `#93e8a0` `#ffa3c6` | Explain, Quiz me, Make a card |
| Book cloths | `#1f7a50` `#b0452c` `#2f56a8` `#7a4a8c` `#8a5a00` | Spines, by the document's id so a book keeps its colour |

### Colour: semantic

| Token | Lamplight | Meaning |
| --- | --- | --- |
| `--room-wall`, `--room-on-wall` | Night wall, white | The wall, and text on it |
| `--room-desk` | Walnut | The surface everything lies on |
| `--room-light` | Lamplight | Colour of the light |
| `--room-paper`, `--room-ink`, `--room-ink-soft`, `--room-line` | Ivory, Ink, soft, Ink at 33% | Papers |
| `--room-accent`, `--room-on-accent` | Ink, white | Main button, dock pill |
| `--room-focus` | Brass on the room, Ink on paper | Focus ring |
| `--room-danger`, `--room-good` | Red ink, stamp green | Errors, right answers |

Inside the room the app's own semantic tokens (`--color-surface`, `--color-text`, `--color-border`, …) are mapped to
these, so an existing component placed on a paper reads as ink on paper without being rewritten.

**Contrast.** Text on paper is at least 4.5:1 *in the darkest corner of the room*, with the shade over it, not just in
the light. `room.test.ts` computes it. In Custom the words on the wall turn white or black by themselves, and a pale wall
makes the room a little less dark until they read; `src/lib/looks/room.test.ts` tries it on every light, hour and paper.
Objects and their labels are at least 3:1.

### Type

| Role | Face | Size and line |
| --- | --- | --- |
| Greeting | Literata 600 | `clamp(2rem, 4.1cqw, 3.1rem)` / 1.05, -0.015em |
| Card question | Literata 600 | `clamp(1.35rem, 2.5cqw, 1.85rem)` / 1.27, steps down for long cards |
| Paper heading | Literata 600 | 1.25rem / 1.2 |
| Reading | Literata 400 | 1.06rem / 1.6, 62ch at most |
| Interface, labels | Literata 400 to 600 | 0.94 to 1rem / 1.35; nothing under 0.875rem |
| Logo | The Bricolage wordmark cut | Unchanged |
| Numbers that tick | Literata, tabular figures | The dial's clock |

One family in Lamplight. Custom offers Literata, Onest, Schibsted Grotesk, IBM Plex Mono and Kalam. All are SIL Open Font
License, free for commercial use, self-hosted, and downloaded only by the look that uses them.

### Space, radius, depth

Space uses the app's scale (`--space-1` to `--space-8`). Papers keep 24px inside on desktop and 18px on a phone.

| Radius | Value | For |
| --- | --- | --- |
| Paper | 3px | Sheets, notes |
| Key | 9px | Buttons, fields |
| Tag | 7px | Labels under things |
| Pill | 14px | Dock item |
| Dock | 20px | Dock, toasts |

Depth is a list of what lies on what, and each level has one shadow recipe:

| Level | z | What |
| --- | --- | --- |
| 0 | 0 | Wall and desk |
| 1 | 1 | Darkness and pool of light on them |
| 2 | 2 to 3 | Window, shelf, things |
| 3 | 4 | Papers: contact shadow, plus a soft one that points away from the lamp |
| 4 | 20 | A thin veil of the same darkness over everything on the desk |
| 5 | 21 to 22 | Greeting, lamp |
| 6 | 30 | Dock (glass) |
| 7 | app | Dialogs, menus, toasts |

### Glass

Only things that float over the room: the dock, and toasts and menus as their screens are rebuilt. Never a paper, never
nested.

- Fill: navy `#1b2340` at 74%, so white text passes 4.5:1 even over ivory paper
- Blur 20px, saturate 160%
- Edge light: inset 1px white 32% on top, inset 1px white 12% around
- Shadow: `0 20px 40px -10px` black 80%
- Solid navy in Lite mode, with reduced transparency, and where the browser can't blur

### Motion

Durations are the app's tokens, so both reduced-motion switches reach them.

| Token | ms | For |
| --- | --- | --- |
| `--motion-press` | 90 | A key going down |
| `--motion-fast` | 150 | Hover, colour |
| `--motion-base` | 240 | A thing springing up, a page turning |
| `--motion-slow` | 380 | The dock pill, a paper arriving |

| Easing | Value | For |
| --- | --- | --- |
| `--room-ease` | `cubic-bezier(.2,.8,.2,1)` | Arriving |
| `--room-spring` | `cubic-bezier(.3,1.7,.5,1)` | Objects that overshoot and settle |
| Leaving | `cubic-bezier(.7,0,.84,0)` | Always faster than arriving |

- **The light** eases toward its target, 17% of the way each frame, and stops drawing when it arrives.
- **Grading**: 250ms the stamp flies in an arc and lands, 110ms the paper gives, 200ms you read the mark, 240ms the card
  leaves toward the side you meant (Again and Hard left, Good and Easy right). The next card is already under it. The
  answer is sent at the first moment, not the last.
- **Turning a card**: 150ms closed, 240ms open.
- **Signature moment**, once a day on the first visit to Today: the room is dark, the chain is pulled, the lamp catches on
  the second flicker, and the first due card slides under it. 1.4 seconds, never blocks a click, skipped with reduced
  motion and in Lite mode.
- Only `transform` and `opacity` move. The light is a small texture moved by the compositor, not a repainted gradient.
- Animation library: motion/react for layout and gestures. The room's one-shots use the browser's own `animate()`.

### Sound

"Study sounds", on by default, off under reduced motion and with a switch in Settings. Synthesised in the browser, so
there is nothing to download and nothing to license. Nothing plays before the first tap.

| Sound | When | Length |
| --- | --- | --- |
| Lamp | Chain or lamp | Two clicks, 90ms |
| Paper | A card turns or leaves | 200ms |
| Tick | Each 5 minutes on the dial, radio knob | 20ms |
| Stamp | A grade lands | 70ms |
| Bell | You ask the tutor; a focus session ends | 1.3s |
| Pen | A highlighter stroke | 400ms |
| Drop | Watering the plant | 190ms |
| Done | The last card of the day | 500ms |

The radio is separate: rain, fire or waves, only ever started by hand. Rain also falls on the window. It has three
volumes (low, medium, high), shared with the focus sounds of the Current look and kept in this browser. Where there is
no room for three names the volume is one small button with three bars that steps through them: in the radio's tag
while it plays, and in the focus bar. Settings names all three.

### Icons

Interface icons come from one place, `src/components/ui/icons.tsx`, at one stroke. The room adds drawn objects, not more
icons. (Behind that file are two packs drawn alike, Heroicons and Lucide for what it lacks. They stay as they are, because
the Current look is frozen.)

## 4. Components and their states

"Focus" is always a 3px ring, 3px away, appearing at once. "Disabled" keeps the shape, drops to 60% and loses its depth.

| Component | Default | Hover | Pressed | Loading | Done, error, empty |
| --- | --- | --- | --- | --- | --- |
| **Key button** | Ink face, 5px side, light on the top edge | Rises to 7px, face 12% lighter | Down to 1px in 90ms | Stays down, label says what is happening | Back up |
| **Paper button** | Same, ivory face | Same | Same | Same | Same |
| **Text link** | Ink, underlined | Underline thickens | | | |
| **Review card** | A stack up to three deep, corner curled | The corner peels further | The corner lifts, the card turns | Ruled grey lines on the card | Done: a tally and when the next card is due. Empty: how cards get here. Locked: what the plan adds. Error: what failed and "Try again" |
| **Stamps** | Four handles, with when the card returns | The handle lifts and tips | It flies and lands | The other three wait at 60% | The mark stays on the card; if it couldn't be saved the card slides back and says so |
| **Continue page** | A clipped page, 1.4 degrees | Straightens and lifts 6px | Settles | | Empty: a blank page that makes a course |
| **Quests note** | Yellow, taped | | | Grey lines | A finished quest gets a red tick and a line through it |
| **Focus dial** | Hand at 0, "Focus timer" | Hand cursor | Grabs; ticks every 5 minutes | Runs: the hand turns back, the clock counts | Paused: says so. Finished: bell, then 5 minutes of rest |
| **Radio** | Off | Lifts 3px | Knob turns one stop | Bars move while it plays | Playing: its tag names the station and holds the volume button |
| **Plant** | Leaves, with your streak | Lifts 3px | A wobble and a drop | | Blooms when tonight's quests are done |
| **Champion** | Your pixel hero, idling | Lifts 3px | Portal to the Hero world | An empty space of the same size | |
| **Lamp and chain** | On | Chain drops 5px | Chain drops 18px, click | | Off: the room is dark, papers still readable |
| **Book, standing** | A cloth spine | Pulled out 14px, tipped 3 degrees | Pushed back 4px | A ribbon while the PDF is being read | Failed: a red ribbon. No PDFs: only "Add a PDF" |
| **Book, lying** | A course, thicker with more PDFs | Slides 8px out of the stack | Back in | Grey spines | No course: a blank book that makes one |
| **Dock** | Glass, pill under the current page | Item rises 4px | 94% | | Badge: cards due |
| **Window** | The sky at your hour | | | | Rain when the radio plays rain |
| **Desk bell** (Study) | Brass | Dome lightens | Knob drops 5px, it rings | Shakes while the tutor writes | |
| **Highlighters** (Study) | Three pens | Slide 5px | Picked up, tilted | The stroke sweeps on | The note lands beside the page |
| **Field** | Ink at 9% on paper | | Ring | | Error: red ink under it, in words, tied to the field |
| **Toast** | Glass, above the dock | | | | |

The working screens use the app's own components, dressed by `skin.css`:

| Component | In a room |
| --- | --- |
| Page | One notebook page: rings down the left edge from 1024px, a stack of sheets under it |
| Tool tabs | Index tabs on the page's top edge. The open one joins the page; below 1440px only it says its name |
| Card | A section ruled off from the last, never a box on the page. Warnings are sticky notes |
| Field | A line to write on, 5% ink behind it |
| Toggle, chosen option | Inked in, or run through with the highlighter |
| Question in Chat | A sticky note. The answer is written straight on the page |
| Quiz option | A box to tick: a green tick, a red cross and a line through a wrong answer |
| Flashcard, review card | A card on the page, graded with the stamps |
| A card forgotten four times | One line between the answer and the stamps: how often, and a link to the tutor run through with the highlighter. In Current the same line, with a plain link |
| Menu, dialog | A paper; a dialog is taped |
| Focus bar | Dark glass on the wall; the dock and tabs step aside. One line wherever the window is wide enough for it |
| Course page, exam line | Above Progress: the days left and the day, with "Change". In the last two weeks it sits on a sunken band and says what Review does. No date: "Set an exam date". Passed: "Set the next one" |
| Review card brought forward | A second badge, "Before your exam", beside the card's state |

Screens ask for the desk's own tools with `useRoomKit()` (`components/looks/kit.ts`): stamps, bell, highlighters. In
Current it returns nothing and downloads nothing.

## 5. Layout

The room measures itself (container queries), so it is right at any window size.

| Width | Today |
| --- | --- |
| 1081px and up | Wall 268px. Greeting left; lamp, window and shelf right; four things along the desk's back edge. Card left, page and note right. Dock at the bottom, icon beside label |
| 820 to 1080px | The same, tighter; the window and shelf are smaller |
| 601 to 819px | The same wall. The card takes the full width, then page and note side by side |
| 600px and under | Wall 356px. Greeting, then the window behind four things. No shelf: the books lie on the desk below. Dock with labels under icons |

Below the first screen, in every size: your courses as a stack of books with "Add files", your hero's card (level, coins,
XP, Insight, the way in), then news from the Hero world. Nothing the current Today offers is missing.

Targets are at least 44 by 44px. No sideways scroll at 320px and up. The dock clears the home bar, and the page always
ends 24px above it.

## 6. The light, on a screen with no pointer

On Today the lamp follows the mouse. On the working screens it doesn't: it rests on the page and goes where you click, tap,
type, or to the passage an answer came from. With a keyboard it goes to the paper that has the focus. On touch it goes to the
paper you tap, and while you scroll, to the paper nearest the middle. At rest it always returns to the review card.

## 7. Accessibility

- Every object is a real button, link or slider with a name that says what it does ("Radio, off. Change station").
- The dial is a slider: arrow keys move 5 minutes, Enter starts and pauses.
- Reading order is greeting, review, continue, quests, things, courses, hero, news. The dock comes first, as the
  navigation does everywhere.
- The light, the window and the shadows are hidden from screen readers.
- A result is never colour alone: stamps have words, quests have ticks and lines, the timer has a clock.
- With large text the papers grow; nothing is cut.
- Time is the student's to set. The arena has a relaxed clock (Hero settings and the pause menu): half again as long on
  every question, and a wrong answer's verdict waits until they move on. Without it, a verdict still stays for as long
  as its words take to read (two seconds, then about three words a second, 20 seconds at most).
- When an answer is long, the grades are scrolled back into view on a phone. The main action never waits below the
  fold.

## 8. Performance

- The room's code and styles load only for the look that uses them, after the page is up. The Current look downloads none
  of it. The studio loads when it is opened.
- It renders only in the browser, so it adds nothing to the Worker (free plan, 3,072 KB).
- The light stops its frame loop when it arrives, when the tab is hidden, and never starts in Lite mode.
- Before the code arrives, the wall and desk colours are already painted, so there is no flash.

## 9. Custom

Everything below is a closed list, except colours, which must match `#rrggbb`. Anything else read from storage or from a
share code falls back to Lamplight's value. A code can't carry text, links or markup.

| Choice | Options, in share-code order |
| --- | --- |
| Layout | Desk, Tiles |
| Desk | Walnut, Birch, Cutting mat, Cork, Blue felt, White |
| Window | City, Hills, Sea, Pixel castle, None |
| Time of day | Night, Evening, Morning |
| Lamp | Enamel, Banker, Paper globe, Lantern |
| Light | Warm `#ffd98c`, White `#fff3df`, Pink `#ff9ec4`, Blue `#9fd0ff`, Green `#b2f2a2` |
| Paper | Plain, Ruled, Grid, Dotted |
| Paper colour | Ivory `#f8f4ea`, White `#ffffff`, Sky `#dfeafb`, Rose `#ffe3ea`, Mint `#ddf3e2`, Kraft `#e6d0ac` |
| Writing | Literata, Onest, Schibsted, Typewriter, Handwritten |
| Buttons | Key, Tape, Pixel, Glass, Flat |
| Wall, accent | Any colour. Text on them turns dark or white by itself |
| Light size | 60 to 160% |
| Things | Plant 1, Radio 2, Timer 4, Champion 8, Mug 16, Cat 32, Bookshelf 64 |
| Stickers, drawing | Up to 30 stickers, 80 chalk lines. They stay on the device |

Presets: Lamplight, Rainy café, Maker bench, Pixel quest, Seaside morning, Archit's own room, and Tiles.

**The studio** opens from Settings, Look, on Today. It is a panel beside the room (the lower half of a phone), not a dialog:
the room stays usable, a change shows at once, is saved at once, and Ctrl+Z takes it back. Things and stickers are dragged,
or moved with the arrow keys. Lists only ever grow at the end, so an old code keeps its meaning.

**Share code**: `CM-layout-desk-window-time-lamp-light-paper-colour-writing-buttons-wall-accent-size-things`, the first ten
as positions in the lists above, `things` as the sum of the numbers. The owner's room is the test case:
`CM-0-4-3-1-2-4-1-1-1-0-e9e4d6-c7452f-100-87` is a desk of blue felt, the pixel castle in the evening, a paper globe with
green light, ruled white paper, Onest, key buttons, a cream wall, a red accent, and the plant, radio, timer, mug and
shelf.

## 10. The public site

The landing page, features, free tools, chapters, policies, login and the offline page are the same night desk for every
visitor, whatever look they wear inside. `components/landing/night.css`: `.night` is the page (wall, walnut, the dark around
the lamp), `.sheet` a paper on it. Drawn with CSS, so nothing waits for a script.

- The landing page is the desk itself. The product stands on it, under a lamp with a chain that works. The one moment is
  the lamp coming on.
- Every other page is one long sheet. An example is a taped card, never a drawn browser window.
- The buttons on wall and wood are brass keys; on paper they are ink.
- The champion, its colours and the Bestiary stay pixel.

**The Hero world** keeps everything. While a room look is worn its frame lines up: the panel's dark is the sky outside the
window, and the way home is lit like the lamp (end of `components/shell/worlds.css`).

## 11. What keeps it true

| Test | Guards |
| --- | --- |
| `src/components/looks/room/room.test.ts` | Contrast in the light and in the dark, tokens only, glass only on the dock and solid in Lite mode, durations from tokens |
| `src/styles/flat.test.ts` | Gradients and blur stay out of the Current look |
| `src/test/shell-bundle.test.ts` | The room is never in the first download of the Current look |
| `src/lib/looks/room.test.ts` | Share codes, what storage may hold, and that words read on every wall, button and paper a student can pick |
| `src/test/signs.test.ts` | None of the marks of a generated page come back; the public site has one pane of glass and one moment |
| `e2e/rooms.spec.ts` | Who starts with which look, stamps, bell and highlighters on the Study screens, the studio, Tiles, and axe on every preset |
| `e2e/lamplight.spec.ts` | Today works end to end in the room on desktop and phone: grade, dial, radio, upload, no console errors, no sideways scroll, axe |
