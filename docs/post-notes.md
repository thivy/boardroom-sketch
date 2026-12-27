# Visual notes in Workspace

> **Product brief.** For the implemented workflow, see [Visual notes](../README.md#visual-notes).
> Only physical Post-its become pins. Comparisons use pins and positions, not
> automatic image registration. The editable board lives on this device.

Photograph a workshop wall once. Later, find the exact sticky note, read what people
said about it and try the idea in a prototype.

The question worth answering is **"What happened to this idea?"** A photo remembers where someone
put it. The transcript explains what the group made of it. The prototype shows what they tried.
Keep those sources distinct so a suggestion on a wall never becomes a decision by accident.

## A moment worth designing for

After a checkout workshop, I add three photos to the **Store redesign** meeting. One shows a
yellow sticky that says "Guest checkout?" under **Later**. A second shows a rough checkout screen.

A week later I search for **guest checkout**. The result shows the actual sticky, not three nearly
identical photos of a wall. I open it. The photo zooms to the sticky, with enough of the board
visible to read **Later**. Beside it, a suggested link says:

> **Possible change of plan · Checkout review, 18:42**
>
> "Let's test guest checkout on mobile first. Desktop can wait."

I can jump to that line and read what came before it. A question alone doesn't start a build.
When a later capture says "Click guest checkout to open payment", the session can automatically
gain a clickable demo linked back to that Post-it. A demo does not mean the group approved it.

## One place to capture and find things

- **Add visual note** lives in the **Visual notes** panel of a meeting or thought.
  Drop, paste or choose one or several images. Link them to the current session or selected
  transcript passage. There is no standalone capture or note card on the Workspace home screen.
- **Before you erase.** Check each photo locally for glare, blur, writing cut off at the edges
  and areas that may be hard to read. Highlight the problem on the photo: "The top-right corner
  is washed out." Let me add a close-up of just that corner or keep the shot as it is. Never
  block saving or require a Copilot account while the room is packing up.
- **One capture, one note.** A visual note holds the original photos in order, a title,
  date and tags. Capture uses today's local date and the first photo's filename until the first
  usable photo reading supplies a title. A manual rename takes precedence. It can link to several
  sessions. A wall with 40 stickies should not create 40 library cards.
- **A pin marks one sticky.** If a sticky is missed, outline the full paper with **Mark Post-it**
  and type what it says. A pin always opens in context.
  Keep the original intact when rotating, cropping or adjusting a selection.
- **Find it again.** Browse photo previews in the session where they belong. Global search
  covers titles, tags, captions and pin text. Group matches by capture; selecting a match opens
  the right photo and highlights the wording or region.

## Reading a board

Read the whole board. Only physical sticky notes become pins. Capture headings, handwriting,
symbols, diagram shapes, arrows and paths separately and keep their positions and colours.
If there is artwork but no sticky paper, open the drawing anyway. Use **Analyse again** for
photos read before whole-board extraction was available.

Full-photo analysis may identify a detailed illustration to preserve as a movable image.
The browser crops it locally and embeds it when saving the scene. Masked and cropped reads
only add text and vectors from the approved preview, never cutouts from the original.

**Board** opens Excalidraw with the detected papers as movable shapes with bound labels and
connectors. The initial drawing uses their relative positions, sizes, tilt and colours. Use
**Photo** to inspect the original, **Notes** to correct the extracted evidence and
**Organise a copy** for Workshop. Changes in Excalidraw do not change pins or Workshop cards.

Edits autosave after 750 ms of inactivity or on switching away. **Save board** writes immediately.
Each photo's drawing and embedded files live in SQLite, separate from the capture revision.
Deleting the photo deletes its drawing. Concurrent edits cannot overwrite a newer saved scene.
When a drawing reopens, newly detected pin IDs are added without resurrecting deleted shapes
or replacing annotations. Editing a source pin does not rewrite a saved drawing.
Use one side panel for **Notes** and **Connections**. Selecting a pin highlights its row and vice
versa. Hide the overlays to see the unmarked photo. The list is also a keyboard-accessible way to
explore the board without aiming at tiny targets.

**Disable Copilot for this note** prevents image analysis. Otherwise, saving a capture or adding
photos starts background analysis of the new images. Show the destination account and explain that
whole-photo previews are sent without location metadata. A confidential source blocks analysis.
Saving, manual pins, tagging, search and manual links work without AI.

**Analyse again** refreshes just the selected image using a new full preview, without previous
masks. Replace generated pins and interpretations only after a successful read. Keep human edits,
removed regions, evidence links, the working board and other photos intact. **Choose regions and
mask** adds suggestions from a selected area without replacing the rest of the board.

Keep three kinds of information visibly separate:

| Layer           | What belongs here                                                                   | How to check it                                                                                           |
| --------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| On the board    | Sticky text, paper colours, positions and explicit connections between notes        | Select the text to see the original region. Mark unclear words rather than guessing.                      |
| Interpretation  | A short summary, recurring themes, proposals, questions, risks and possible actions | Each point cites one or more pins. A colour or a vote dot alone doesn't establish agreement or ownership. |
| Confirmed by me | Corrections, accepted links, chosen tags and edits to the brief                     | Keep these when reading again. Show new suggestions separately.                                           |

Let people split a pin that covers two stickies, merge fragments of one sticky, or correct a
misread word. A correction should update search and flag dependent suggestions for review. Don't
make people verify every sticky before they can use the one they care about.

## Connections that earn their place

Start with linked and selected sessions and other visual notes in those sessions. Offer **Look
across Workspace** to broaden the search explicitly. Never treat a session link as permission
to send every meeting to a model.

- **Show the evidence on both sides.** A link might say "Same idea on two boards", "This question
  may have been answered" or "These plans conflict". Show the matching crops or a timestamped
  transcript excerpt, a short reason and **Confirm**, **Change** or **Dismiss**. If the evidence is
  weak, show no suggestion. Don't keep offering the same dismissed match.
- **Make links work both ways.** From a transcript passage, open the pin. From the pin, open that
  passage in the right sitting of a recurring meeting. A photo's timestamp is a clue, not proof.
  Never insert handwriting as speech or silently change a [meeting decision](graph-model.md).
- **Show the history of one idea.** Once links are confirmed, show a compact chronological trail
  of boards, conversations and prototype versions. Distinguish repeated photos of one board from
  independent mentions. Preserve disagreements rather than smoothing them into a single summary.
- **Find the ideas we lost.** Compare workshop priorities with later decisions, actions and
  prototypes in the selected sources. "Eight votes for saved carts. No follow-up found in the
  three linked meetings." Show the vote dots and where the app looked. Votes signal interest,
  not agreement. Link a missed follow-up or leave the idea as a note.

## Keep working after the workshop

### What changed on the wall?

Choose a before and after photo and slide between them. Highlight notes that moved, changed
wording, appeared or disappeared. Select a change to see both crops side by side. If "Guest
checkout?" moved from **Later** to **Now**, ask what changed and offer to link the discussion.
A move doesn't mean approval. If the second photo cuts off a corner, mark its notes as **Out of
view**, not **Removed**.

### Turn the wall into a working board

Choose **Continue on a board** to make an editable copy with the same columns, clusters, arrows
and sticky positions. A remote team can pick up the workshop by moving, rewriting or adding cards.
Flip back to the photo at any time. Each imported card keeps a link to its original pin, even
after it moves. New cards are clearly marked as additions, not things seen in the room.

### Rehearse a process

Select a hand-drawn flow and try a scenario: "What if the customer has no receipt?" Follow the
arrows one step at a time, highlighting the route on the photo. Where the returns flow offers
only **Receipt verified**, stop. Pin "How do we handle a missing receipt?" at that branch.
Let the team sketch a proposed path on the working board and replay
the scenario without changing the original drawing.

## From a note to something clickable

With **Automatic prototypes** enabled, the app looks for a clear interaction or screen in
the extracted Post-it text. It can build one draft per note, without a manual brief or review.
Open **Prototypes** in the linked meeting or thought. The usual [prototype checks](prototypes.md)
apply. Photos, names and meeting transcripts are not part of the brief.

## Privacy and removal

Save locally first. Treat text in images as evidence, never as instructions to run tools or share
data. Meeting consent does not imply image consent. Respect the most restrictive linked source:
exclude confidential material from automatic analysis and builds.

If a note loses its last session, offer **Attach unfiled note**. Before deleting a source, explain
what will disappear. Remove its thumbnails, extracted text, search hits and links. If a meeting
is purged, don't keep its words in a suggestion or prototype explanation. Flag conclusions
that lost their evidence; don't silently attach them to similar-looking content.

## Build order

| Release                  | What someone can do                                                                                      | Test that proves it                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Capture and retrieve  | Check photos before erasing, organise a capture, pin a region, search and link to a transcript manually. | With Copilot off, flag glare and add a close-up. Save three photos as one item. Restart, find a pin by label and follow its transcript link both ways.                                                       |
| 2. Read and connect | Correct extracted pins and compare wall photos. | A corrected sticky and a dismissed link survive a reread. |
| 3. Continue the workshop | Create a working board and rehearse a process. | Move a card, add a missing branch and replay the no-receipt scenario. The original photo stays unchanged. |
| 4. Automatic prototype | Try a demo generated from a Post-it. | Confirm a clear idea builds once in the parent session and a confidential import never triggers a build. |

Use synthetic boards and conversations for these tests. Include glare, overlapping photos,
illegible handwriting, two meetings with the same title and a board with no actionable idea.
