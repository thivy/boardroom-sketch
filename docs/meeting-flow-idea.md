# Meeting flow: the idea

> **Status: built.** This file is the brief the app was built from, kept as the reason behind it. "Today"
> describes the app before it was built, and the counts are from the two graphs saved on 23 December 2026. For
> how it works now, see the [README](../README.md), [graph-model.md](graph-model.md),
> [graph-pipeline.md](graph-pipeline.md) and [prototypes.md](prototypes.md).
>
> Two things are not what the text describes. **Thinking aloud** now accepts typed and spoken lines without Teams
> on Windows desktop and in browsers with speech recognition. The two saved meetings keep
> their old graphs until somebody presses **Read it again**, because that sends them to Copilot.

## Creative freedom

**You have all the creative freedom in the world to redesign the current code from the ground up and make
the user experience 100x better.** Make it look incredible. It must give a visceral feeling: people should
feel the meeting moving, not just read about it.

- **Nothing in the current app is sacred, front end or back end.** Layout, navigation, colour, type, motion,
  the graph, the APIs, the pipeline and the storage can all be rethought or replaced.
- **Saved meetings are the exception.** Existing recordings, transcripts and graphs must survive any change.
- **Make it felt.** A new quote should land with energy, a decision should feel like it locks into place, and
  a disagreement should create tension you notice before you read a word.
- **Be bold.** If a choice is between safe and unforgettable, choose unforgettable.
- **Treat the rest of this file as a starting point, not a limit.** If you find a better idea than the flow
  described below, build that instead.
- **Design the whole journey, not just the best screen.** The empty app, the wait for the first word and the
  moment something breaks deserve as much care as the graph. See [The user journey](#the-user-journey).

## Contents

- [Creative direction: pencil and ink](#creative-direction-pencil-and-ink)
- [Decisions](#decisions)
- [The user journey](#the-user-journey)
- [What the application does](#what-the-application-does)
- [The flow view](#the-flow-view)
- [Topics and themes](#topics-and-themes)
- [Instant POCs](#instant-pocs)
- [Choosing a GitHub account](#choosing-a-github-account)
- [What exists today](#what-exists-today)
- [What has to change](#what-has-to-change)
- [Build order](#build-order)

## Creative direction: pencil and ink

The application is called Boardroom **Sketch**, so the meeting draws itself. This one idea ties every screen
together.

| What it looks like                             | What it means                                                |
| ---------------------------------------------- | ------------------------------------------------------------ |
| Loose pencil                                   | Someone is speaking. The app does not know what it means yet |
| Firm pencil                                    | The app understands it, and it is still open                 |
| Ink                                            | It is agreed, or somebody owns it                            |
| Two strokes scratching over each other, in red | People disagree                                              |
| Rubbed out, with the marks still visible       | It was dropped or reversed                                   |
| Ink with a person's mark                       | Somebody confirmed it by hand                                |

- **It turns the delay into the best part.** The graph runs about 25 to 35 seconds behind the conversation. Pencil
  appears as people speak, and ink follows once the app understands.
- **The left-to-right flow stays.** It is drawn rather than charted.
- **Save the drama for three moments:** the first stroke, a decision turning to ink, and a POC coming to life.
  Everything else stays quiet.
- **The look never carries the meaning alone.** Every state also has a label, for people who cannot see the
  difference or who use a screen reader.

### Signature ideas

| Idea                               | What happens                                                                                                                      | What it depends on                                                 |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Say one thing**                  | On first open, you type "Let's launch in March, but I'm worried about cost". It splits into a proposal and a risk in front of you | A Copilot sign-in. Without one, a ready-made sentence plays        |
| **Still in pencil**                | As people wrap up, the app shows what is unfinished: "Three things are still in pencil. Nobody owns the budget"                   | Statuses that move, and spotting phrases such as "let's wrap up"   |
| **Press to ink**                   | At the end, you hold an action or a decision and it inks under your touch. The model can never overwrite it                       | Saving edits from the app                                          |
| **I drifted off**                  | Hold a key and the last five minutes redraw in 15 seconds                                                                         | Saved captions, which exist today                                  |
| **Echoes**                         | When a topic returns, an old line shows through the page: "You decided this on 3 November"                                        | Occurrences and series                                             |
| **The meeting becomes the prompt** | While a POC is being presented, what people say becomes its next version. Point at any part of it to see who asked for it         | POCs                                                               |
| **Thinking aloud**                 | Talk an idea through alone, and end up with a sketch and a POC                                                                    | A Teams meeting with only you in it. A microphone could come later |

**If only three get built,** choose these:

1. **Pencil and ink** makes the app unmistakably its own.
2. **Still in pencil** makes the meeting itself better, not just the record of it.
3. **The meeting becomes the prompt** is what people will tell others about. It is also the riskiest, because nobody has
   measured how long a POC takes to build.

### What to leave out

- **Anything that scores people.** No rankings, talk-time totals or bars that grow for people who talk more.
- **Mood or emotion detection.** It would make people guarded.
- **A big moment at every stage.** If everything is dramatic, nothing is.

## Decisions

Agreed on 23 December 2026:

1. **Pencil and ink is the creative direction.** See
   [Creative direction](#creative-direction-pencil-and-ink).
2. **The redesign covers the front end and the back end.**
3. **Each meeting has one screen** for its transcript, flow, chat and POCs. The current graph view becomes a
   toggle on it.
4. **Each occurrence of a repeating meeting gets its own graph and chat,** and the occurrences are linked as a
   series.
5. **The live graph turns on after a one-time consent.** Until then, nothing said in a meeting is sent to a model
   unless the user asks for it.
6. **People's corrections always survive.** Rebuilding a graph never erases what a person changed or confirmed.
7. **Closing the desktop app while recording asks first.** The choices are to keep recording in the
   background, to stop and close, or to cancel.
8. **Promising ideas become clickable POCs, automatically.** Each is a self-contained HTML, CSS and JavaScript
   app that connects to no external system and opens inside this application. See
   [Instant POCs](#instant-pocs).
9. **People choose which GitHub CLI account the app uses,** and it reuses that sign-in. See
   [Choosing a GitHub account](#choosing-a-github-account).
10. **Themes can span several meetings.** They come last, and start with the meetings in one series.
11. **The app never scores people or reads their mood.**

Working defaults, which the design can change:

- **Headline:** "7 in ink, 3 still in pencil". Ink counts decisions made and actions with an owner. Pencil counts
  tentative decisions, actions nobody has taken on, open questions and anything contested.
- **Too many topics or speakers:** show the largest topics and the most recent speakers, and group the rest as
  "Other".
- **Name of the view:** "Flow".
- **Automatic POCs:** up to three per meeting. Other good ideas get a **Build a POC** button instead.
- **GitHub account:** use the account that is active in the GitHub CLI, and ask before following it to another.

## The user journey

"Today" describes how the current code behaves. Everything else is a proposal.

At every step, the user should be able to answer three questions at a glance:

1. **Is it recording?**
2. **Is it saved?**
3. **What should I do next?**

| Stage                                                                          | How it should feel    |
| ------------------------------------------------------------------------------ | --------------------- |
| [1. Opening the app for the first time](#1-opening-the-app-for-the-first-time) | "I want to try this." |
| [2. Finding the first meeting](#2-finding-the-first-meeting)                   | "That was easy."      |
| [3. Waiting for the first words](#3-waiting-for-the-first-words)               | Anticipation          |
| [4. Watching the live transcript](#4-watching-the-live-transcript)             | "It's listening."     |
| [5. Watching the graph come alive](#5-watching-the-graph-come-alive)           | "It understands."     |
| [6. The meeting ends](#6-the-meeting-ends)                                     | Closure               |
| [7. Coming back later](#7-coming-back-later)                                   | "It remembers."       |

### 1. Opening the app for the first time

**Today:** the home page is blank apart from its title. The sidebar lists five pages, with no hint about where
to start.

**What it could look like:** a blank page and a resting pencil, with one line: "Say one thing you're thinking
about." The user types a sentence. Loose pencil appears at once, then firms
up and separates as the app works out what was said. Under the page are three choices:

- **Record a meeting**, the main action.
- **Think aloud**, to talk through an idea alone. See [Thinking aloud](#thinking-aloud).
- **Watch a sample meeting**, which plays a short, clearly labelled example with no setup.

The sentence is sent to Copilot only after the user has chosen an account, and it is not kept unless they ask.
Without a sign-in, a ready-made sentence plays instead.

**Nice touch:** the first thing the app ever draws is the user's own thought.

| Situation                       | What the user should see                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The app is still starting       | A pencil line that begins to draw, so the loading screen flows into the first page. Startup can take a while.                           |
| The app cannot start            | A plain sentence and **Try again**, with the technical details folded away. Today it shows raw server output.                           |
| Not signed in to Copilot        | Recording still works. Explain that the graph and chat need a sign-in, and how to do it, only when they are used.                       |
| Signed in with the GitHub CLI   | "Use **thivy** from GitHub CLI?", with one button. See [Choosing a GitHub account](#choosing-a-github-account).                         |
| Opened during a meeting         | Before connecting, always say that it may restart Teams, which leaves the meeting. The app cannot see a meeting until it has connected. |
| Using a Mac                     | Restarting Teams from the app only works on Windows, so offer the browser route instead of a button that fails.                         |
| Not ready to record             | The sample meeting stays available, and nothing nags.                                                                                   |
| Say one thing: nothing to find  | A plain sentence such as "Hello" stays in loose pencil: "Try an idea, a worry or a decision."                                           |
| Say one thing: it takes a while | The pencil keeps moving while it thinks. If it fails, the ready-made sentence plays instead.                                            |
| Say one thing: they like it     | **Keep this** makes it the first page of the sketchbook, ready to continue in [Thinking aloud](#thinking-aloud).                        |

### 2. Finding the first meeting

**Today:** the user reads a paragraph of instructions, presses **Restart Teams**, joins the meeting, turns on
live captions, presses **Find meetings**, picks one from a list, then presses **Start recording**.

**What it could look like:** a fresh page with two marks that ink themselves in:

1. **Teams connected**
2. **Meeting found**

The app keeps checking, so nobody has to press **Find meetings**. The step that needs attention is the only one
that asks for anything. As soon as a meeting is found, **Start recording** is ready.

The app can only tell whether live captions are on once it is recording, so that check comes next, in
[stage 3](#3-waiting-for-the-first-words). It must never block the start.

Nobody should need to create a workspace first. Record now and organise later.

**Nice touch:** the meeting's name pencils itself in at the top of the page. "Q3 launch review."

| Situation                                  | What the user should see                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Teams is not running or cannot be reached  | "Teams needs to restart so I can read its captions", with one button.                                              |
| In a meeting when Teams must restart       | A clear warning that they will leave the meeting, with **Restart now** and **Not now**, then a reminder to rejoin. |
| Teams restarts but does not connect        | What was tried and the next thing to try. It can wait up to a minute, so show progress.                            |
| Connected, but no meeting                  | "Join your meeting and it will appear here." Keep looking. Today the user has to search again.                     |
| Several meetings open                      | A card for each, with the most likely one first.                                                                   |
| The meeting closes before recording starts | "That meeting has ended", then return to looking.                                                                  |
| A meeting recorded before                  | Recognise it: "You've recorded this 3 times." See [Real-life situations](#real-life-situations).                   |
| Other people in the meeting                | A short reminder to tell them it is being recorded. The app does not mention this today.                           |

### 3. Waiting for the first words

**Today:** a line of text says "Captions appear here as people speak."

This is the most anxious moment of the journey: has it worked, or is it broken? The silence has to look
different from a failure.

**What it could look like:** one still pencil line rests on the paper, breathing slowly, with "Listening to Q3
launch review" beneath it.

**Big moment:** the first word lands and the line comes alive in that speaker's colour. The meeting has begun to
draw itself.

| Situation                  | What the user should see                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Nobody has spoken yet      | The resting line, and "Connected. Waiting for someone to speak."                                                                  |
| Captions are off           | The pencil lifts off the paper and the line turns amber, with directions for turning captions on in Teams. It recovers by itself. |
| Joined early, alone        | The same calm state for as long as it takes. It never turns into an error.                                                        |
| Several minutes of nothing | A gentle check: "Still connected. Are captions on, and in the right language?"                                                    |

### 4. Watching the live transcript

**Today:** a plain list of names and lines that always scrolls to the newest line.

**What it could look like:** voices become strokes, each in its speaker's colour, with the words beside them. The
current line is large and close, and older lines settle back. A line in progress looks loose, because Teams keeps
rewriting it, then firms up once the speaker pauses.

A steady recording mark is always visible, with the elapsed time and "Saved".

**I drifted off:** hold a key and the last five minutes redraw in 15 seconds, then return to live. It works from the
captions alone, so it does not need the graph.

**Nice touch:** when the app understands an earlier line, that line darkens in the transcript and in the flow at
the same time, even if it has scrolled away. It connects what was said to what it meant.

| Situation                                | What the user should see                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Scrolling back to reread                 | The view stays where it is, with a "12 new lines" button to return. Today every new line pulls them to the bottom. |
| Joined the recording late                | Everything saved so far, at once, with a line marking "You joined here".                                           |
| Teams rewrites a line                    | The words change in place, gently. The text never jumps.                                                           |
| Two people talk over each other          | Two lines growing side by side, each in its speaker's colour.                                                      |
| One person talks for a long time         | The text breaks into readable paragraphs, with the name kept in view.                                              |
| The speaker is unknown                   | "Unknown speaker" in a neutral colour. The words still count.                                                      |
| A long silence                           | The line starts breathing again. A thin gap marks how long it lasted.                                              |
| Captions are turned off mid-meeting      | An amber gap in the timeline that shows when it started, so nobody thinks the transcript is complete.              |
| Teams is in front, as it usually is      | A slim always-on-top strip with the recording mark, the live pencil line and new decisions as they ink.            |
| Leaves this page                         | The recording mark stays visible on every page. Today it only shows on the captions and graph pages.               |
| A three-hour meeting                     | It stays fast, with a minimap for jumping around.                                                                  |
| I drifted off, early in a meeting        | It redraws from the start if there are less than five minutes to show.                                             |
| I drifted off, while people keep talking | New lines are still saved. Letting go of the key returns to live, with nothing missed.                             |

### 5. Watching the graph come alive

**Today:** the graph is off by default. When it is on, items appear on a separate page about 25 to 35 seconds
after the words.

**What it could look like:** the transcript and [the flow](#the-flow-view) share one screen. Loose pencil gathers in
the middle of the page as people talk. As the app understands it, each stroke is drawn to its topic and firms up.

**Big moment:** a decision turns to ink. The strokes behind it pull together, the ink runs along them, and
everything else goes quiet for half a second.

**Still in pencil:** when people start to wrap up, a short list slides in: "Three things are still in pencil. Nobody
owns the budget." It can also be opened at any time. It gives the meeting a chance to finish properly.

| Situation                           | What the user should see                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Before it is first used             | One clear question: what is sent to Copilot, under which account, and that it uses their allowance. **Turn on** or **Not now**. |
| Turned on halfway through           | A marker, "Understanding from here", and an offer to cover the earlier part afterwards.                                         |
| Small talk, nothing worth recording | The pencil fades without settling. An empty graph is fine; say "Nothing to capture yet".                                        |
| A burst of new items                | They land one after another in a quick rhythm, not all at once.                                                                 |
| Someone disagrees                   | Two strokes scratch over each other in red. If they settle it, the scratches become one clean line.                             |
| An earlier decision is reversed     | The ink is rubbed out, but its marks stay visible, so the change of mind is part of the story.                                  |
| The model gets something wrong      | Correct or remove it in two clicks. The correction stays, even if the graph is rebuilt.                                         |
| The model is slow or failing        | "Falling behind. Your transcript is safe." The recording never depends on the graph.                                            |
| The model limit is reached          | "The live graph has paused. You can finish it after the meeting." Today it stops without telling anyone.                        |
| The meeting is not in English       | A note that some decisions may show as tentative, because decision wording is only recognised in English.                       |

**When an idea could become a POC,** the outline of a small screen is pencilled beside it. When the POC is ready,
the outline inks in and becomes something you can click. It never covers the transcript or makes a sound. See
[Instant POCs](#instant-pocs).

### 6. The meeting ends

**Today:** the status changes to "Recording ended", whether the user stopped it, the meeting finished or the
connection failed.

**What it could look like:** the pencil lifts and the page settles into one finished drawing. A short summary
sits beneath it: what was decided, who is doing what, and what is still open. Every line links to the words
behind it.

**Press to ink:** the user holds an important decision or action, and it inks under their touch with their mark
beside it. Anything they leave stays as it is. Holding a key or choosing **Confirm** does the same.

Any POCs built from the meeting sit beside the summary, ready to open.

**Nice touch:** one hour becomes one drawing that people want to share.

| Situation                               | What the user should see                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| The user stops it                       | "Saved", and the picture settles. If they are still in the meeting, offer **Resume**.                                   |
| The meeting finishes                    | "The meeting ended. 48 minutes saved."                                                                                  |
| The connection failed                   | "Lost connection at 10:42. Everything up to then is saved", with **Reconnect**. It must look different from the others. |
| The graph is still catching up          | "Still working through the last few minutes", then the picture completes itself.                                        |
| Nothing was decided                     | Say so kindly: "Nothing in ink yet, 4 open questions." That is useful too.                                              |
| Nobody spoke, or captions were never on | "Nothing was captured", why, and an offer to delete the empty recording.                                                |
| The graph was off                       | The transcript, and one button to build the graph, with roughly how long it will take.                                  |

### 7. Coming back later

**Today:** the user picks a transcript from a list of dates, and opens the graph and the chat on separate pages.

**What it could look like:** home is a sketchbook. Each meeting is a page with its own recognisable drawing, and
unfinished pages still look unfinished. Opening one shows the transcript, flow, chat and POCs together. Pressing
play redraws the meeting as it unfolded, timed by when things were said.

POCs live with the meeting they came from, and the sketchbook can show them all together as a gallery of ideas.

**Echoes:** when a topic returns in a later meeting, the old line shows faintly through the page: "You decided this
on 3 November." One click opens it.

**Nice touch:** "Why did we decide that?" One click goes from the decision to the exact words, and who said them.

| Situation                                  | What the user should see                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| A recording is running right now           | It comes first, unmistakably live. One click returns to it.                                      |
| Only one meeting so far                    | The first page fills the screen, not a lonely card in an empty grid.                             |
| Hundreds of meetings                       | Search by person, topic, decision or date.                                                       |
| Looking for "my actions"                   | Every open action across meetings, with its due date. The app asks once which speaker is you.    |
| Preparing for the next meeting in a series | What was left open last time.                                                                    |
| Sharing with someone who was not there     | An export that includes the picture and the outcomes. Today only the transcript can be exported. |
| Deleting a meeting                         | Exactly what goes, and a chance to undo.                                                         |
| A meeting without a graph                  | Its strokes in loose pencil, drawn from the captions, with one button to understand it.          |
| An echo that is wrong                      | **Not related** removes it, and that pair is not suggested again.                                |
| An echo from a meeting that was deleted    | It disappears with the meeting.                                                                  |
| An echo while sharing the screen           | Hidden, because the people watching may not have been in the earlier meeting.                    |
| A workspace with nothing in it             | An invitation to add meetings. Today workspaces have a title and nothing else.                   |

### Thinking aloud

Not every page needs a meeting. One of the two saved graphs has a single speaker and 14 proposals, which suggests
the app is already useful for talking an idea through alone.

**What it could look like:** a quieter page with no speaker column and more room. Ideas branch out as the user talks.
When they pause for a while, the app asks one useful question in pencil, such as "Who is this for?" It never
interrupts, and it can be ignored.

**Nice touch:** the user finishes talking and the best idea is already becoming a POC.

| Situation           | What the user should see                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Starting one        | **Think aloud**, beside **Record a meeting**. For now it guides them to start a Teams meeting on their own and turn on captions. |
| Changing their mind | The old idea is rubbed out but still visible, so they can go back to it.                                                         |
| Rambling            | Loose pencil that never settles is fine. Nothing asks them to be tidy.                                                           |
| Finishing           | One question: "Which of these matters most?" The one they choose is inked.                                                       |
| Someone else joins  | The speaker column appears, and it becomes a normal meeting.                                                                     |

### When things go wrong

A failure should be calm, specific and honest about what is safe. Always say what was saved.

| What happens                               | Today                                                      | What it should do                                                               |
| ------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| The desktop app is closed while recording  | The app quits and the recording stops, with no warning     | Ask first: keep recording in the background, stop and close, or cancel          |
| The page loses its connection for a moment | It still says it is recording, and reconnects by itself    | Show "Reconnecting", then fill in what was missed                               |
| A line cannot be saved                     | It appears on screen as if it were saved                   | Mark it as unsaved, try again, and say so if saving keeps failing               |
| The app crashes or the computer restarts   | The recording is closed at its last line on the next start | "Your last recording was interrupted at 10:42. Everything before that is safe." |
| The computer sleeps                        | Nothing explains the gap                                   | Mark the gap in the timeline                                                    |
| Teams changes and captions cannot be read  | It looks the same as silence or captions being off         | After a while, say this may be a problem with the app, not the user's settings  |
| Building a saved graph stops part way      | The graph is partial, and the old one is already gone      | Keep the old graph until the new one is complete                                |
| An update is ready during a meeting        | A card offers to restart the app                           | Wait until the recording ends                                                   |

### Real-life situations

- **Weekly meetings.** Teams gives every occurrence the same identity, so they share one graph today.
  Generating a graph for this week **replaces** last week's, after a warning. Each occurrence will get its own
  graph and picture, linked as a series.
- **Two meetings at once.** The captions page follows only one recording. Show every live meeting, and make it obvious
  which one is on screen.
- **Stopping for the confidential part.** Add a **Pause** button that leaves an honest gap. Nothing said during the
  pause may be saved, even if it is still on screen in Teams when recording resumes. Today, restarting copies
  whatever captions are still showing.
- **Something that should not have been said.** Let people remove a line and everything built from it: graph items,
  their history, the logs, chats and POCs. Be honest that words already sent to Copilot cannot be taken back.
- **Sharing the screen.** The app may contain things the others should not see. Offer a view that is safe to
  show.
- **Two people with the same name.** Keep them apart wherever Teams provides an identity.
- **Different ways of seeing and working.** Everything works with a keyboard and a screen reader, meaning never
  depends on colour alone, and reduced motion still feels considered.

## What the application does

### One line

> An application that sketches a meeting as it happens, showing what was proposed, decided and left open, and turns
> the best ideas into clickable prototypes.

### Short

> I'm building an application that captures live meeting captions and draws them as a graph. Talk appears as pencil,
> and turns to ink when something is decided or owned. The application maps everything to an ontology layer,
> allowing it to make sense of what's happening in the meeting.

### Full

> I'm building an application that converts live meeting captions into a knowledge graph as the
> conversation happens. As it extracts nodes and edges, it maps them to an ontology layer that defines what
> each item is (a topic, proposal, decision, action, question, risk, claim, constraint or entity) and how
> they relate, giving the system a structured understanding of the conversation.
>
> The meeting draws itself. Talk appears as loose pencil the moment people speak, and turns to ink when something
> is decided or someone takes it on. The drawing flows from left to right, showing how the conversation turns into
> outcomes:
>
> 1. **Speakers:** everyone whose words contributed, all shown at the same size.
> 2. **Topics:** the subjects extracted from the discussion. Strokes run from each speaker into the topic they
>    relate to, and anything without a topic goes to "Unsorted".
> 3. **What was said:** each topic splits into proposals, questions, claims, risks, constraints, decisions
>    and actions.
> 4. **Where it landed:** each item ends as agreed, open, contested or dropped. Contested items are scratched in
>    red, so disagreements stand out.
>
> Each stroke is a real line from the transcript. Selecting a speaker, topic or item highlights its full path and
> shows the words behind it. Before the meeting ends, the application shows what is still in pencil, so people can
> finish it.
>
> When someone has an idea that could be shown on a screen, the application builds it. While people are still
> talking, it turns the idea into a small, clickable proof of concept that anyone can open and try inside the
> application, and what people say about it can become the next version.
>
> As topics build up, the system will group related ones into broader themes, showing the concerns that run
> through a whole series of meetings.

### Why it is worded this way

- **It describes the finished product.** Most of it is not built yet.
- **"Captions", not "notes":** the input is Teams captions. Nobody types notes into the app.
- **"Maps to an ontology", not "builds its own":** the types and relationships are fixed in
  [`graph-vocabulary.ts`](../packages/contracts/src/graph-vocabulary.ts). Only the topics emerge from the
  meeting.

## The flow view

The implemented flow uses visx to draw dotted streams, with one stream per evidence stroke. The
Graph toggle uses visx with a repulsive force layout; its dotted topic links show membership rather
than inferred claims.

### The look

The inspiration is a dark "Semantic cache" dashboard card with these features:

- Solid vertical bars mark the stops, and each has a small icon and label.
- Wide ribbons curve between the bars. They are made of small dim cells rather than a solid fill.
- Bright cells travel along the ribbons, so you can see things moving.
- Problems split off into a thin red ribbon that ends at a red label.
- One headline number sits above the flow.

In this application the small cells become pencil strokes, and they turn to ink as items are agreed.

### The columns

```
 SPEAKERS          TOPICS             WHAT WAS SAID        WHERE IT LANDED

 Dana   █▒▒▒▒▒▒▒▒▒█ Launch date ▒▒▒▒▒█ Proposals  ▒▒▒▒▒▒▒▒█ Agreed (ink)
        █▒▒▒▒╲                       █ Decisions  ▒▒▒▒▒▒▒▒█
 Raj    █▒▒▒▒▒▒╲▒▒█ Vendor      ▒▒▒▒▒█ Actions    ▒▒▒▒▒▒▒▒█ Open (pencil)
                                     █ Questions  ▒▒▒▒▒▒▒▒█
 Priya  █▒▒▒▒▒▒▒▒▒█ Unsorted    ▒▒▒▒▒█ Risks      ░░░░░░░░█ Contested (red)
                                     █ Claims     ▒▒▒▒▒▒▒▒█ Dropped
                                     █ Constraints
```

| Column          | What it shows                                                        | Where it comes from                                                                                          |
| --------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Speakers        | Who said the quotes behind the graph                                 | Each quote's caption, which names its speaker                                                                |
| Topics          | What each item is about, plus "Unsorted"                             | The item's `topicId`                                                                                         |
| What was said   | Proposals, decisions, actions, questions, risks, claims, constraints | The item's `type`                                                                                            |
| Where it landed | Agreed, open, contested or dropped                                   | The item's `status`, grouped by `toneOf` in [`visuals.ts`](../packages/features/src/graph/client/visuals.ts) |

Entities (systems, vendors, artefacts) are left out. They are things people mention, so they have no
outcome.

### How statuses map to outcomes

| Outcome   | Drawn as      | Statuses                                                                         |
| --------- | ------------- | -------------------------------------------------------------------------------- |
| Agreed    | Ink           | adopted, decided, confirmed, committed, done, answered, closed, accepted         |
| Open      | Firm pencil   | Everything else, such as proposed, tentative, intent, requested, open and raised |
| Contested | Red scratches | challenged, contested, escalated, orphaned                                       |
| Dropped   | Rubbed out    | rejected, withdrawn, dropped, retracted, reversed, superseded, lifted            |

A committed action counts as agreed, because it has an owner. `toneOf` treats it as still open today, so it needs
to change.

### How it behaves

- **One stroke is one transcript line supporting one item.** A line that supports two items is drawn twice, so the
  total stays the same from left to right.
- **Repeats are removed.** The same line is often saved more than once for an item. The items in the two saved graphs
  have 80 quotes between them, but only 50 once repeats are removed.
- **Topics, item types and outcomes grow with their strokes. Speakers do not.** They are all the same size, in the
  order they first spoke, with no totals.
- **New strokes start loose** in the middle of the page and are drawn to their topic once it is known.
- **A status change redraws the item** at its new outcome, for example from pencil to ink.
- **Selecting anything** highlights its full path and opens the quotes behind it.

### An example

Raj says "I'll write the release notes by Wednesday."

1. The quote leaves **Raj**.
2. It joins the **Launch** topic.
3. It becomes an **action**, "Write the release notes", owned by Raj.
4. Raj has taken it on, so it turns to ink and lands in **Agreed**.

### Why these columns

- **Actions sit in column 3, beside decisions,** because the interesting question is what happened to them.
  That is what column 4 answers.
- **The flow does not depend on edges.** The two saved graphs have only 3 between them, so a flow from proposals
  to decisions to actions would look almost empty.
- **The current graph view stays as a toggle on the same screen.** It is better at showing how items support, block
  or challenge each other. The flow shows who said what and where it ended up.

## Topics and themes

They are different, and the design uses both words on purpose.

|                      | Topic                                | Theme                                     |
| -------------------- | ------------------------------------ | ----------------------------------------- |
| **Answers**          | "What are we discussing?"            | "What does this keep coming back to?"     |
| **Example**          | Launch date, vendor contract, hiring | Delivery risk                             |
| **Comes from**       | What was said, backed by quotes      | A pattern the system infers across topics |
| **When you know it** | During the conversation              | Once there are several topics to compare  |

**Topics come first and themes later.** Themes are built from topics, and two topics are not enough to
group.

When themes are added:

- **Keep the flow at four columns.** Show a theme as a label or colour around related topics, or as a
  switch that collapses topics into themes. A fifth column would make the flow harder to read.
- **Show every theme as the app's own conclusion,** and record why its topics belong together.
- **Let a theme span several meetings,** starting with one series. "Delivery risk came up in four of the last
  five meetings" is more useful than a theme within one meeting.

## Instant POCs

Someone says "what if customers could drag their delivery to another day?" Before the meeting is over, there
is a working calendar on screen with deliveries to drag. How long a build takes has not been measured yet.

**Big moment:** "Hang on, it's already built. Let me show you."

### What it is

- **A small interactive app,** written in HTML, CSS and JavaScript, that brings one idea to life.
- **Only a demonstration.** It has no backend, no sign-in and no real data, and it connects to no external
  system. Everything runs on believable sample data.
- **Opened with one click,** inside this application.
- **Linked to its idea.** It always shows who said what to inspire it.

### How it works

```
Idea in the graph ─▶ Worth a POC? ─▶ Wait for the idea to settle ─▶ Brief ─▶ Build ─▶ Check ─▶ Ready
                                                                              ▲         │
                                                                              └─ repair ┘
```

1. **Spot the idea.** After each graph update, look at new and changed proposals, and at actions such as "let's
   mock that up".
2. **Decide if it is worth building.** See the rules below.
3. **Wait for it to settle.** Start when the conversation moves on, someone asks for it, or the meeting ends.
   Otherwise the POC misses the improvements people suggest in the next minute.
4. **Write a short brief** from the real quotes: who it is for, what they can do, the main screen, and which
   parts are assumptions.
5. **Build it** as one HTML file.
6. **Check it, and repair it once** if it fails. Only a working POC is announced.

### When to build one

The two saved meetings have 14 and 4 proposals. Building all of them would be noise, so an idea has to earn it.

| Build it                                           | Leave it                                          |
| -------------------------------------------------- | ------------------------------------------------- |
| You could show it on a screen                      | It is about people, budget, policy or dates       |
| There is something to click, drag, type or explore | It is a document or a decision, not an experience |
| There is enough detail to make a first version     | It is one vague sentence that nobody picked up    |
| People built on it, or someone asked to see it     | It was rejected or withdrawn, or was a joke       |

- **Strong ideas are built automatically,** up to three per meeting.
- **Possible ideas get a Build a POC button.** So does any proposal the user opens.
- **Every POC says why it was built,** for example "Built because Dana and Raj spent four minutes on this".
- **A setting turns automatic building off.** The button still works.

Automatic building needs the live graph, so it starts once the user has agreed to that. The graph cannot show that
several people built on an idea, because every saved item quotes only one person. Judge that from the transcript
around it.

### What makes a good one

- **Everything on screen works.** No dead buttons, no "coming soon" and no placeholder text.
- **It gets to the point.** The first screen shows the idea itself, not a landing page about it.
- **It feels alive.** Direct manipulation, smooth motion, keyboard and touch support, and instant feedback.
- **It suits its subject.** A POC for a hospital should not look like one for a game shop.
- **It uses the meeting's own words** for names and labels, with invented people and numbers as sample data.
- **It is labelled as a POC** with sample data, so nobody mistakes it for a finished product.

It can use modern libraries from a CDN, such as React, Vue, Tailwind CSS, Motion, Three.js, D3 or Chart.js. Use
fixed versions from a short approved list, and only libraries that run in a browser without a build step.

### Viewing it

A POC opens large, over the meeting, and closes back to exactly where the user was.

- **Present** fills the screen and hides everything else about the meeting, ready for screen sharing.
- **Change it** takes a plain request, such as "make it work for two warehouses", and makes a new version.
- **Versions** are kept, so any earlier one can be reopened.
- **Behind this** shows the quotes, the people and the assumptions.
- **Who asked for this?** Point at any part of the POC to see the words that inspired it: "Raj asked for this."
- **Download** saves a single HTML file to share.

### The meeting becomes the prompt

**Nice touch:** someone presents a POC, people react, and their words become the next version.

- **It listens only while a POC is being presented,** and it shows that it is listening.
- **Suggestions collect in a short list,** in pencil: "Bigger dates", "Let me undo".
- **A person chooses which to keep** and presses **Make these changes**. Nothing changes by itself, so a joke or a
  side comment cannot rewrite the POC in front of everyone.
- **The current version stays on screen** until the new one is ready.

### Situations to design for

| Situation                                 | What the user should see                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| It is being built                         | The outline being pencilled beside the idea, with what it is doing now. They can cancel it.            |
| The idea changes during the build         | It finishes, then offers "The idea has moved on. Update it?"                                           |
| The same idea comes up again              | A new version of the same POC, not a second one.                                                       |
| Two competing ideas                       | Both, side by side, so people can compare them.                                                        |
| The idea is rejected later                | The POC stays but dims with its idea. It is part of the story.                                         |
| The build fails twice                     | "I couldn't get this one working", with **Try again**. Never a broken screen.                          |
| The POC freezes or fails while open       | **Restart** and **Close** always work, because they belong to this application.                        |
| No internet                               | "This needs the internet to load", not a blank page.                                                   |
| Nothing in the meeting suits a POC        | Nothing at all. Most meetings will be like this.                                                       |
| The window is closed or in the background | The POC is built but waits to be tested. It is announced once the app is open and the test has passed. |
| Three have already been built             | The button remains for the rest.                                                                       |
| The quote behind it is deleted            | Offer to delete the POC too, because it may repeat what was said.                                      |
| The meeting was confidential              | Automatic building can be switched off for that meeting.                                               |

### Keeping it safe

A POC is code written by a model from things people said, so treat it as untrusted. Someone could even say
something that steers what gets built.

- **Run it in a locked frame:** an `iframe` with `sandbox="allow-scripts"` and **without**
  `allow-same-origin`. It then cannot reach this application, its API or the saved meetings.
- **Block its network access** with a content security policy: `connect-src 'none'`, scripts, styles and fonts
  only from the approved CDNs, and images only from inside the file. Send the policy and the `sandbox` rule as
  response headers too, so opening the address directly is just as safe.
- **Stop the frame from going elsewhere.** Give the main application a policy with `frame-src 'self'`. It has no
  content security policy today.
- **Put the same policy inside downloaded files,** because they run outside the locked frame.
- **Keep names and quotes out of the POC.** It holds only reference numbers, and the application looks up the words. A
  downloaded copy then does not reveal who said what.
- **Keep its state in memory.** Browser storage does not work inside the locked frame, so the builder has to be
  told not to use it.

## Choosing a GitHub account

The graph, the chat and POCs all use GitHub Copilot. Anyone who already uses the GitHub CLI (`gh`) is signed in,
so the app should offer that account and never ask for a password or a token.

**Nice touch:** "Use **thivy** from GitHub CLI?" One click, and everything works.

**Today:** the Copilot SDK picks an account by itself. That can be the `gh` account, a separate saved Copilot
sign-in or a token in an environment variable. The user cannot choose, and the account name only appears on the
chat page.

### What it looks like

- **The first time Copilot is needed,** a card shows the accounts found in the GitHub CLI, with the active one
  selected. One button confirms it.
- **Afterwards,** the account sits at the bottom of the sidebar on every page, with its picture, name and a small
  status light. Selecting it opens the list.
- **Each account shows** its name, its host when it is not github.com, whether it is active in the CLI, and
  whether Copilot works with it.
- **The account that is active in the CLI is the default.** If that changes, the app asks before using the new one.
  Picking a specific account keeps the app on that one.

```
┌ GitHub account ──────────────────────────────┐
│ ● Same as GitHub CLI         now: thivy      │
│ ○ thivy            Active in CLI    ✓ Ready  │
│ ○ thivy-work                        ✓ Ready  │
│ ○ thivy-test                 No Copilot here │
│                                              │
│ + Add an account              Check again    │
└──────────────────────────────────────────────┘
```

**The choice stays inside the app.** Picking an account here never changes the active account in the user's
terminal.

### Account situations to design for

| Situation                         | What the user should see                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| One account                       | A single confirmation, not a list.                                                                              |
| Work and personal accounts        | Which one is in use, before any meeting is sent to it. This choice matters most.                                |
| The GitHub CLI is not installed   | A link to install it. The app notices when it is ready. Recording works without it.                             |
| Installed, but not signed in      | `gh auth login` with a copy button. The app continues by itself once it is done.                                |
| The sign-in has expired           | "thivy needs to sign in again", with the command to do it.                                                      |
| The account has no Copilot access | Say so beside the account, and suggest another that works.                                                      |
| The CLI account changes           | "GitHub CLI now uses thivy-work. Use it here too?" A running recording keeps the account it started with.       |
| The chosen account was removed    | Ask which to use. Never switch to another account silently.                                                     |
| A token is set in the environment | "Using a token from your environment", because it can override the CLI's accounts.                              |
| Switching during a chat           | A new chat starts. Today the old one would be resumed, because chats are saved per meeting and not per account. |

### Keeping the sign-in safe

- **The token never reaches the page.** Only the server reads it, when it needs it.
- **The token is never saved or logged.** The app remembers only the host and the account name.
- **It is clear where the words go.** Say once, in plain language, that meeting text is sent to Copilot under this
  account.

## What exists today

The [graph model](graph-model.md) and [pipeline](graph-pipeline.md) already provide most of what the flow
needs.

| Needed                    | State              | Detail                                                                                       |
| ------------------------- | ------------------ | -------------------------------------------------------------------------------------------- |
| Quotes linked to speakers | Ready              | Every item traces back to a speaker                                                          |
| Item types                | Ready              | Mostly proposals and actions. No decisions or questions yet                                  |
| Topics                    | **Too sparse**     | One topic in each graph, and only 6 of the 43 other items belong to one                      |
| Outcomes                  | **No variety yet** | Every item still has a starting status                                                       |
| Quotes for a whole graph  | **Missing**        | `GET /api/graph` has no quotes, and `/api/graph/history` returns them for one item at a time |
| Editing the graph         | **Missing**        | Storage supports a person's changes, but the app has no way to send them                     |
| Summary and links         | **Missing**        | The planned **Wrap up** and **Connect** steps are not built                                  |
| Themes                    | **Missing**        | Nothing stores a series yet, which is where themes belong                                    |
| Ideas for POCs            | Ready              | Proposals are already extracted with their quotes                                            |
| Building a POC            | **Missing**        | The model connection only returns typed JSON, and stops each call after 90 seconds           |
| Choosing an account       | **Missing**        | The SDK chooses, and the name is only shown on the chat page                                 |

The two saved graphs are very different, so test with both:

|                    | Solo session | Group meeting                    |
| ------------------ | ------------ | -------------------------------- |
| Speakers quoted    | 1            | 4                                |
| Items              | 18           | 27                               |
| Mostly             | 14 proposals | 15 actions, 4 proposals, 3 risks |
| Items with a topic | 0            | 6                                |
| Edges              | 1            | 2                                |

Two meetings are still a small sample. Check the pattern against more before relying on it.

## What has to change

### 1. Protect recordings and private words

- **Ask before closing** the desktop app while recording. Recording in the background needs a tray icon to show that it
  is running, reopen the window and stop. Today the app quits with its window.
- **Do not save what was said before Start or during Pause.** Teams keeps recent captions on screen, and the app
  saves them all when it connects. In one saved meeting, 15 of the first 20 lines after a restart were copies. When
  starting or resuming, ignore the lines already showing.
- **After a lost connection, do the opposite.** Keep those lines, because they may have been missed, and drop the
  ones already saved.
- **Show the truth about saving:** reconnecting, unsaved and failed all look different.
- **Make removal complete.** Removing a line also removes or rewrites the graph items, history, logs, chats and POCs
  that came from it. Today the wording can survive in item titles, history, rejected changes in the log and saved
  chats.

### 2. Give each occurrence its own graph and chat

Today a graph belongs to a Teams meeting, and a weekly meeting keeps the same Teams id every time. Add an
**occurrence** between the meeting and its recordings:

```
Series (the Teams meeting) ─▶ Occurrence (one sitting) ─▶ Recordings
                                        ├─▶ one graph, with versions
                                        └─▶ one chat per account
```

- **Group recordings into occurrences.** Stopping and starting again in one sitting must stay in one
  occurrence. A first rule could be: a new recording joins the last occurrence if it starts within a few hours
  of it. Let people split or join them by hand.
- **Move the graph and chat from the meeting to the occurrence.** This affects the graph tables, `GraphStore`, the
  pipeline, the graph API and the page. Chats are identified by the Teams meeting today, so weekly meetings share
  one conversation. Identify them by occurrence and account instead.
- **Build from every recording in the occurrence,** in order and without repeated lines. Today a build reads one
  recording, so a meeting that was stopped and resumed would lose the rest.
- **Rebuild into a new version.** Keep the old version until the new one is complete, and let people go back to it.
- **Carry over what matters.** Anything a person changed or confirmed, and any idea behind a POC, moves into the new
  version first. The model then sees those items as already there and builds around them.
- **Migrate the saved graphs.** Each of the two was built from a single recording, so both can move across whole. If a
  graph on another computer spans occurrences, keep it whole on the latest one rather than splitting it.
- **Keep links between occurrences separate from the graph.** Edges cannot cross graphs today, and the series
  view does not need them to.

### 3. Give nearly every item a topic

This matters most for the flow: without it, most of the flow goes to Unsorted. The likely causes are all in
[`extract.ts`](../packages/features/src/graph/server/extract.ts) and
[`context.ts`](../packages/features/src/graph/server/context.ts):

- **The prompt barely mentions topics.** They are optional, no rule says when to create one, and the worked
  example has none.
- **The model often cannot see existing topics.** It is shown open threads, the nodes a turn touches, and
  nodes that share words with the turn. A topic called "Launch date" is missed when people say "ship it on
  the ninth".
- **An item cannot be given a topic later.** Extract's `update_node` accepts only a title and a due date.

Possible fixes:

- Always include the meeting's topics in the prompt.
- Add rules for when to reuse a topic and when to create one, and use a topic in the example.
- Let `update_node` set a topic. Storage already supports this, so only the extraction step changes.
- Keep topics few and broad, so the column stays readable.

### 4. Let statuses move, and let people move them

Ink depends on items being agreed, answered, challenged or taken on. The vocabulary allows all of these, but the
saved graphs have no status changes.

- **Find out why.** Check whether those meetings had none or Extract missed them.
- **Build Connect,** the planned step that finds links across the conversation, such as answers and objections.
- **Build Wrap up,** the planned step that reviews the whole meeting at the end. The summary needs it.
- **Let people edit.** Add endpoints to correct, confirm, remove and undo, saved as a person's change. Storage already
  ranks those above anything the model does. **Press to ink** uses the same endpoints.
- **Spot the wrap-up** with plain phrases such as "let's wrap up" or "before we go", so **Still in pencil** appears in
  time. This works in English only at first, so the list can also be opened by hand.

### 5. Load all the quotes together

Add one read-only endpoint that returns every quote in a meeting with its speaker, when it was said and the item it
supports, with repeats removed. Following the repo's structure:

| Part                   | Where                                                         |
| ---------------------- | ------------------------------------------------------------- |
| New method on the port | `packages/contracts/src/graph.ts` (`GraphStore`)              |
| Query                  | `packages/storage-sqlite/src/graph-queries.ts`                |
| Handler                | `packages/features/src/graph/server/graph-handlers.ts`        |
| Route                  | `apps/web/src/routes/api/`, wired through `graph-handlers.ts` |

### 6. Draw the meeting screen

- **Make one screen per meeting** with the transcript, flow, chat and POCs. Features cannot import each other, so the
  app puts them together.
- **Draw loose pencil from the live captions,** which arrive at once. Draw firm pencil and ink from the graph, which
  arrives later in small bursts.
- **Work out the strokes in a plain function,** separate from the drawing, so it can be tested.
- **Reuse** the colours and icons in `visuals.ts`, the item detail panel, and the existing polling, which already
  reports what just changed.
- **Use the same drawing for replay,** I drifted off and the sketchbook. Time it by when words were said, not by when
  the graph recorded them.
- **Offer a still version** for people who prefer reduced motion: states change without strokes moving.
- **For I drifted off,** replay the saved captions by the time they were said, and squeeze long silences.
- **For Say one thing,** send the sentence through the same Extract step, but show the result without saving it. A very
  simple model call already takes 4 to 5 seconds, so the pencil has to carry the wait.
- **For Thinking aloud,** use the same screen with the speaker column hidden. A microphone would be a second
  `CaptionSource`, so the rest of the app would not need to change.

### 7. Build POCs

- **Add a feature folder,** `packages/features/src/pocs/`. Features cannot import each other, so the graph
  announces new and changed ideas through a port in `packages/contracts`, and the app connects the two.
- **Add a second model port for writing code.** [`StructuredModel`](../packages/contracts/src/model.ts) suits
  short typed answers. A POC needs one long answer, more time, visible progress and probably a stronger model.
  The current models were chosen for the graph prompts, so test several on this.
- **Use `StructuredModel` for the small steps:** deciding whether an idea is worth it, and writing the brief.
- **Give POCs their own model limit.** A live recording is capped at 400 calls, and POCs must not use up the
  graph's share.
- **Build in the background,** one at a time. A build must never slow down the recording or the graph.
- **Store POCs and their versions** in a new store in `packages/storage-sqlite`, linked to the occurrence and to
  the ideas behind them. A POC does not need to be a new node type, so the graph's rules stay as they are.
- **Check in two steps.** On the server, confirm that the file is complete and uses only approved addresses. Then
  load it in a hidden locked frame and listen for errors before announcing it.
- **Link parts of a POC to quotes with reference numbers.** The builder labels each part, and the locked frame tells the
  application which one was pointed at.
- **For The meeting becomes the prompt,** read only the captions that arrive while a POC is being presented. Use
  `StructuredModel` to pick out suggestions, and send the builder only the ones a person chose.

Start with the button on a proposal. Once those POCs are reliably good, add automatic building, then **The meeting
becomes the prompt**.

### 8. Use the GitHub CLI account

- **List the accounts** with `gh auth status --json hosts --no-refresh`. It gives the host, name, state and
  whether each is active, and leaves the token out.
- **Get the token for one account** with `gh auth token --hostname <host> --user <name>`. Do not use
  `gh auth switch`, because it changes the user's terminal too.
- **Pass it to the SDK for each session** as `github.token`. The SDK supports a different account per session, so a
  running recording can keep its own. Keep the token in memory for a few minutes, so a long meeting does
  not start `gh` hundreds of times.
- **Do not fall back.** If the chosen account fails, say so. Quietly using another account could send a work
  meeting through a personal one.
- **Never stop `gh` part way** with a short timeout. Its help warns that interrupting a token refresh can lose the
  sign-in.
- **Choose the model per account.** Accounts can have different models, but the app picks one model once and keeps
  it. Listing models uses the SDK's own sign-in rather than the session's, so test whether each account needs its
  own SDK client.
- **Save the choice** in `AppSettings`: the same as the CLI, or a specific host and name. Remember which CLI account was
  last agreed to, so the app knows when to ask again.
- **Look for `gh` beyond the `PATH`.** Desktop apps, especially on macOS, may not see the terminal's `PATH`.
- **Put the CLI code in** `packages/copilot-sdk`, behind a port in `packages/contracts`, so features never run
  commands themselves.

### 9. Add echoes and themes, later

- **Store them on the series,** not in any one graph. They need no new graph type, so the graph's rules stay as they
  are.
- **Match topics across occurrences.** Echoes and themes both depend on knowing that two topics are the same.
- **Group topics occasionally** or at the end of a meeting, not on every batch.

## Build order

1. **Prototype pencil and ink** by replaying the two saved meetings. This is a quick throwaway to prove the feeling
   before building anything around it.
2. **Protect recordings and private words,** and let people scroll back through the live transcript.
3. **Give each occurrence its own graph and chat,** with versions that keep people's changes.
4. **Let people choose their GitHub account,** and ask for consent before the live graph is first used.
5. **Fix topics and statuses,** including Connect, then build new graph versions for the saved meetings and compare them
   with the old.
6. **Build the meeting screen:** the quotes endpoint, live pencil, ink and I drifted off.
7. **Make starting easy:** the first page, Say one thing and automatic connection.
8. **Help meetings finish:** editing, Still in pencil, Press to ink, and Wrap up for the summary.
9. **Add POCs:** from a button, then automatically, then with The meeting becomes the prompt.
10. **Build the sketchbook:** search, my actions, sharing and Thinking aloud.
11. **Add echoes and themes** across a series.

POCs do not depend on the meeting screen, so their button could come any time after step 4.

Until step 3 is done, generating a graph again deletes the meeting's existing graph and its history, so do not do it
to the saved meetings. Each model call counts against the signed-in Copilot account.
