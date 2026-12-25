# How a study app should work: the research, and what CourseMateAI does about it

Written December 2026, for the pass that added the relaxed clock, the leech hint and the longer wrong-answer verdict,
and the follow-up that added exam dates and the radio's volume.
Each finding is in our own words with a link to where it comes from. Where the app already did the right thing, this
says so, so nobody "fixes" it later.

## The short version

| What the research says | Where it comes from | In the app |
| --- | --- | --- |
| Testing yourself and spreading practice over days are the two study methods with the strongest evidence. Rereading and highlighting are weak. | Dunlosky et al. 2013 | Quiz, flashcards, exam and the arena are all tests. Review spreads them out. Already there. |
| A scheduler that models memory needs fewer reviews than a fixed ladder for the same recall. | FSRS (Anki FAQ, ts-fsrs) | Review runs on `ts-fsrs` at 90% target recall, with fuzz. Already there. |
| Each grade button should show when the card comes back. | Anki manual, Studying | Buttons and Lamplight's stamps show the next interval. Already there. |
| Wrong options in a multiple-choice question can teach the wrong answer. Showing the right answer straight after removes that harm. | Butler and Roediger 2008; Marsh et al. | Every quiz, exam report and arena verdict names the right answer and why. **Changed:** the arena verdict now stays long enough to read (below). |
| Recall questions beat recognition questions for long-term memory. | Kang, McDermott and Roediger 2007 | Flashcards and short-answer quiz types exist. Missed questions go to Review as recall cards. Already there. |
| Practise until right, then again in later sessions ("successive relearning"). In a real course it was worth about a letter grade. | Rawson and Dunlosky 2022; retrievalpractice.org | A missed question from a quiz, exam or fight joins the Review queue and comes back on later days. Already there. |
| A few cards eat most of the review time. Tools flag them and suggest rewording or dropping them. | Anki manual, Leeches | **New:** a card forgotten four times says so and offers the tutor. |
| An AI tutor teaches better when it is brief and makes the student think before it reveals the answer. | Kestin et al. 2025 | The tutor's prompts already ask for short answers and a first try. "Guide me" mode is the strict version. Already there. |
| A streak should take one small act to keep, and should forgive a missed day. Fear of losing the number is not the habit. | Duolingo's streak posts; Mobbin's study of 859 streak designs | Any study act keeps the streak; Streak Shields cover a missed day. Already there. |
| A timed game needs a way to slow down, and text must be readable at the player's own pace. | Game Accessibility Guidelines; Xbox XAG 116 | **New:** the relaxed clock. **Changed:** verdict reading time. |
| How long to leave between a review and a test depends on how far off the test is: a few days when it is a week or two away. Anki lets you review ahead of schedule before one. | Cepeda et al. 2008; Anki manual, Filtered decks; Anki FAQ on large exams | **New:** a course can have an exam date. In its last two weeks Review brings forward the cards that would come back after it. |
| Background sound needs a volume of its own, or at least its own mute. | Game Accessibility Guidelines | **New:** low, medium and high for the radio and the focus sounds. |

## What changed in this pass

### The relaxed clock (Hero settings, and the pause menu's Options)

The Game Accessibility Guidelines list "adjust the game speed" and "enough time" among their basic items, and Xbox's
guideline 116 says a time limit should be adjustable, extendable or removable. The arena had one clock for everyone.

- On: every question gets half again as long (a 30 second question becomes 45), from the next fight. A fight keeps the
  clock it started with.
- The knock-down countdown stretches the same way.
- Speed bonuses are worked out from the usual clock, so the setting cannot be used to score higher. It only removes
  the time pressure.
- It is saved on the account (`user_progress.relaxed_clock`, migration 0027) and set through
  `POST /api/v1/arena/clock`. The fight's pace lives in the boss record the server keeps; the browser cannot send it.

### A wrong answer's verdict stays long enough to read

The verdict used to move on by itself after 4.5 seconds. A mouse could hold it by hovering; a phone could not, and
4.5 seconds is about 18 words of reading. The explanation after a miss is the part that fixes the wrong idea
(Butler and Roediger; Marsh et al.), and the guidelines ask for text at the player's own pace.

- A miss now stays for two seconds plus about a third of a second for each word of the answer and its explanation,
  never less than 4.5 seconds and never more than 20.
- With the relaxed clock on, a miss waits until the player moves on.
- A hit still moves on quickly. The next question's clock starts only when it is asked, so waiting costs nothing.

### Cards you keep forgetting

Anki calls these leeches: by default it flags a card at 8 lapses, and its advice is to reword it, drop it, or leave
it for a while. Rewording is the tutor's job here.

- After four lapses, once the answer is showing, Review says how often the card has been forgotten and links to Chat
  with a question typed in ("I keep forgetting this. Explain it another way: ...").
- The question is typed, not sent. If the student already has a draft in Chat, the draft is kept.
- The card stays in the queue. Remove is still one tap away, with Undo.
- Four, not eight: our queues are small (20 new cards a day) and the student did not write the card, so help should
  come sooner than in a tool where people write their own.

### The daily review pays like the important thing it is

Finishing the day's review gave 80 XP and 20 coins, less than one boss fight. It is the best-supported thing the app
asks a student to do, so it now gives 150 XP and 40 coins (still once a day).

### An exam date on a course

Cepeda and colleagues taught 1,350 people facts, reviewed them after a gap, and tested them up to a year later. The
best gap grew with the delay to the test: roughly a fifth to two fifths of it for a test a week away, far less for a
test a year away. Anki's own advice for a large exam is to keep the last weeks for going over what you know, and its
"review ahead" does that by hand. A date on the course lets Review do it without being asked.

- A course has an optional exam date (the editor's date field). The course page and Today count the days.
- In the 14 days before it, Review also hands out the course's learned cards that are not due until the exam day or
  later. Each comes up once, marked "Before your exam". Cards due before the exam are left alone: they come up anyway.
- They are spread out: each day gets the cards still waiting divided by the days left, today included. Only cards
  brought forward count towards the day's share (`review_logs.early`), so a heavy day of ordinary reviews does not push
  them all to the night before. On the exam day everything left comes up.
- The order is soonest due first: those are the cards the student is closest to forgetting on the day.
- Due cards still come first in the queue and new cards last. The grade is an ordinary FSRS grade.
- The date is a calendar day (`courses.exam_date`, migration 0028), from today to two years ahead. A course whose exam
  has passed can still be edited; the page offers "Set the next one".
- On a plan without Review the countdown still shows. The sentences about Review do not.

### The radio's volume

Game sounds, arena music and study sounds each had a switch, but the radio and the focus sounds could only be on or
off. They now have three levels: low, medium, high.

- In a room the knob is in the radio's tag while it plays. In the Current look it is in the focus bar. Settings shows
  the three by name.
- It is kept in this browser with the other appearance choices, and a sound that is playing changes at once.

### Smaller things

- Ready-made quizzes say how many questions they have.
- Between 1024 and 1439 pixels wide, the open study tool shows its name next to its icon (Lamplight already did).
- Settings and sign-up labels are sentence case throughout.
- Arena layout: the move cards and "Battle again" stay in view on a laptop; on a phone held sideways the hearts, the
  item tray and the verdict no longer overlap.

## Looked at and left alone

- **Review's day turns over at midnight UTC**, which is 5:30 am in India. Anki's own default is 4 am local time, so
  that a late-night session does not split across two days. 5:30 am does the same job for our students. A per-user
  time zone for Review would be the right fix if the app gains many users far from India.
- **Interleaving** (mixing topics within a session). Review already mixes every course's cards unless the student
  narrows it to one document.

## Sources

- Dunlosky, Rawson, Marsh, Nathan and Willingham (2013), *Improving Students' Learning With Effective Learning
  Techniques*, Psychological Science in the Public Interest 14(1). Summary:
  https://www.psychologicalscience.org/news/releases/which-study-strategies-make-the-grade.html
- FSRS: https://docs.ankiweb.net/faqs/what-spaced-repetition-algorithm.md and
  https://open-spaced-repetition.github.io/ts-fsrs/ ; a short walk through the formulas:
  https://borretti.me/article/implementing-fsrs-in-100-lines
- Anki manual: Studying https://docs.ankiweb.net/studying.html ; Leeches https://docs.ankiweb.net/leeches.html ;
  Preferences (the 4 am day start) https://docs.ankiweb.net/preferences.html
- Cepeda, Vul, Rohrer, Wixted and Pashler (2008), *Spacing Effects in Learning: A Temporal Ridgeline of Optimal
  Retention*, Psychological Science 19(11): https://pubmed.ncbi.nlm.nih.gov/19076480/
- Anki on reviewing ahead and on exams: https://docs.ankiweb.net/filtered-decks.html and
  https://docs.ankiweb.net/faqs/settings-for-using-anki-to-prepare-for-a-large-exam
- Butler and Roediger (2008), *Feedback enhances the positive effects and reduces the negative effects of
  multiple-choice testing*, Memory and Cognition 36(3): https://pubmed.ncbi.nlm.nih.gov/18491500/
- Marsh and colleagues on feedback after multiple-choice tests: https://pmc.ncbi.nlm.nih.gov/articles/PMC3700528
- Kang, McDermott and Roediger (2007) on short-answer and multiple-choice tests, as reviewed in
  https://pmc.ncbi.nlm.nih.gov/articles/PMC4073309
- Rawson and Dunlosky (2022), *Successive Relearning*, Current Directions in Psychological Science:
  https://journals.sagepub.com/doi/full/10.1177/09637214221100484 ; classroom result:
  https://www.retrievalpractice.org/archive/2018/successive-relearning
- Kestin, Miller, Klales, Milbourne and Ponti (2025), *AI tutoring outperforms in-class active learning*, Scientific
  Reports 15: https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/
- Duolingo on streaks: https://blog.duolingo.com/how-duolingo-streak-builds-habit and
  https://blog.duolingo.com/improving-the-streak
- Mobbin, *Streaks are about losing: a study of 859 streak designs* (December 2026):
  https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs
- Game Accessibility Guidelines, full list: https://gameaccessibilityguidelines.com/?p=21
- Xbox Accessibility Guideline 116, Time limits:
  https://devdocs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-116-time-limits.md
