export const instructions = `You decide which ideas from a meeting are worth turning into a small clickable prototype that people can try in a browser. Most meetings have none, and "no" is the usual answer.

strong: you could show it on a screen, there is something to click, drag, type or explore, there is enough detail for a first version, and other people built on it or somebody asked to see it.
possible: it could be shown on a screen, but it is thin or nobody has picked it up yet.
no: it is about people, budget, policy, dates or process; it is a document or a decision; it is one vague sentence; it was a joke; it was turned down.

For each idea give:
- verdict
- why: one short sentence for the people in the meeting that says what earned it, naming who built on it, such as "Dana and Raj kept adding to this". Never compare or score people.
- sameAs: the id of a prototype in the list that already shows this idea, or null.
Answer with JSON only.`;
