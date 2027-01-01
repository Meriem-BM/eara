# Decisions

Why Eara is built the way it is. Read the entry before changing what it covers. When a
decision changes, rewrite its entry and say what it replaces. The old one stays in git.

What the product does is in [SPEC.md](SPEC.md); how the code runs is in
[ARCHITECTURE.md](ARCHITECTURE.md).

## A follow-up is written from one call, and Eara doesn't send it

*2026-12-30*

After a call with someone from outside, one model writes three follow-ups, code checks them, and
another model picks the one its reader would answer, or none.

- **Why not the agent alone:** it answers from everything a person may see, and the reader was only in
  that call. So the models get that call's words and nothing else, and no filter has to hold.
- **Why code checks it:** a wrong price or a promise nobody made costs more than a dull message. Every
  number, date, name and promise must have been said.
- **Why "none" is an answer:** a message with nothing to say teaches people to ignore the next one.
- **No new table:** the draft is kept as an answer in the agent's log, so the same rules decide who sees
  it and when it is erased.
- **Cost:** up to four model calls after each such call. The checks read English, so a call in another
  language gets fewer drafts through. They can't see an invented name that starts a sentence, or a
  sentence that is wrong without a number or a name in it. The second model reads for those.

## In a live call, whoever brought Eara says who is there

*2027-01-01*

A call gives us the name each person typed, and nothing we can check. Someone who joined as "Lina
Haddad" was Lina to Eara. So memory starts closed in every call, and opens on a yes from whoever
brought Eara, in their own private chat.

- **Why them:** they are in the call and can see faces. Nothing else we get is as good.
- **Why not the emails Recall can send:** it guesses them from the typed name.
- **Why not treat every typed name as a guest:** memory would never open on Google Meet.
- **Why not ask each person:** everyone would have to answer in every call.
- **Why a second "Lina" is pointed out:** a glance at the real one would be enough for a yes.
- **No new table:** the question is one of the agent's operations, so the same rules decide who can
  answer it and when it is deleted. The call looks for the answer every two seconds.
- **Cost:** a message in every call, and no memory for someone who linked no chat or doesn't look at it.
  If someone joins just as a yes to the earlier question is being typed, that yes counts for both: a
  chat message doesn't say what it answers. With no answer, the notes still go by typed names, to the
  real teammate's own address. A no to several people counts against all of them.

## In a meeting, hard questions go to the agent in the background

*2026-12-29*

A voice model answers simple questions from one search. When that isn't enough, it hands the request to
the chats' agent, which works while people keep talking and comes back at a pause.

- **Why not the agent for everything:** it takes several model calls, and a silence of ten seconds ends
  a conversation. Most questions need one search.
- **Why the same agent:** its privacy checks, approvals and limits already exist. A second one would
  need all of them again.
- **Few tools:** in a call, a name can be faked and voices mix. So Eara only reads, writes to teammates
  after a yes, and notes the rest. After the meeting, every noted change still needs a yes in a private
  chat, where we know who is writing.
- **Notes have no table of their own.** Each is a change the asker made, kept with the agent's others,
  so the same rules decide who sees it and when it is deleted.
- **Cost:** the voice model decides what to hand over, and it can be wrong in both ways.

## Models are reached through Vercel's AI Gateway

*2026-12-26*

With a gateway key, every model call goes through it, except in live meetings. Without one, Eara
calls OpenAI directly, as before.

- **Why:** one key and one bill for every provider, so Eara isn't tied to OpenAI. Vercel adds nothing
  to the models' prices, where OpenRouter and Cloudflare charge about 5% when buying credit.
- **Privacy:** each call asks for zero data retention, and is refused when no provider offers it.
- **Live meetings:** they stay on OpenAI directly when its key is set, as an extra stop could slow the
  first word. The gateway's speed hasn't been measured yet.
- **What it means:** models keep their names (`openai:<model>`), so prices and saved versions still
  match. A new provider needs its name in `ModelRef`, its prices, and a passing eval run.
- **Cost:** one more company handles the data, and an outage or an empty balance there stops Eara
  until the key is taken out.

## GitHub is changed through its ordinary API, after a yes

*2026-12-26*

Eara can open an issue, comment, and close an issue, as the person who asks. It can't merge, change
code or delete anything.

- **Why not MCP:** its tools answer in text, where a refusal and a lost connection look alike. The
  API's status code says for certain whether something was posted. The MCP connection stays read-only.
- **What the yes covers:** the exact words, the repository, and whether it is public. Nothing else is
  posted.
- **Cut off halfway:** it isn't tried again. The worker looks on GitHub for the same words from the
  same person since the yes, and records what it finds.
- **What is kept:** the proposal, with the issue's title, stays with the approval, as a booking does.
- **Cost:** GitHub keeps no key of ours. If the person posts the very same words themselves in those
  minutes, theirs is taken for Eara's.

## GitHub is read through its own MCP server, with our own tools

*2026-12-26*

A member connects their GitHub, and Eara reads issues, pull requests and code for them in a private
chat. The calls go to GitHub's official MCP server through `@ai-sdk/mcp`.

- **Why MCP:** Linear, Notion and others offer it too, so the next tool reuses the client in
  `packages/integrations/src/mcp`.
- **Why our own tools:** the usual way gives the model whatever tools a server lists, in the server's
  words. A server could then change what Eara is told. Ours are three, written here with their own
  checks, and the server only answers them. We also ask it for read-only, and for those calls alone.
- **Why each person connects:** Eara then sees only what they can see. In a group others may not have
  that access, so it isn't offered there.
- **Kept like a calendar:** nothing read is saved, in memory, in a run's steps or in telemetry.
- **One renewal at a time:** GitHub's refresh token works once. The row stays locked while it is used,
  so two questions at once can't end the connection.
- **Cost:** each lookup opens its own connection to the server, a few requests more than one. GitHub
  sees what Eara searches for, and a search may use words from memory.

## Web search goes through Tavily, and code checks what leaves

*2026-12-26*

Eara can search the public web and read a page. Tavily does both, with 1,000 free credits a month.

- **Why not a browser:** searching and reading cover most questions. A browser is slower, costs more
  and has far more ways to go wrong.
- **Why checks in code:** a hidden order in a page or a message could ask Eara to search for
  something private. A search that repeats 30 characters in a row of what the run read is refused,
  and only a link the asker wrote or a search returned can be opened.
- **What it means:** web pages are shown as sources by their link, and never become memory
  themselves. Without a key, the tools aren't offered.
- **Cost:** a private fact put in other words isn't caught by the code. Only the prompt covers that.
  Tavily sees every search and every link opened.

## The owner merges duplicates, and a merge is only a link

*2026-12-25*

"Omar H. is Omar Said", or "Payments and Payments revamp are the same", in a private chat with Eara.
The duplicate keeps its row and points to the real one (`merged_into`). Everything that asks who
someone is follows the link. "They're not the same" removes it.

- **Why a link:** no memory is rewritten, so undoing it is one update.
- **Why only the owner, after a yes:** the person then sees everything their duplicate was part of,
  private meetings included. Eara never merges people from a guess.
- **Who can't be merged:** two people who can both sign in, and someone removed whose private memory
  isn't erased yet. Nor can the owner merge anyone into themselves: they could then read any private
  meeting a guest was in.
- **Topics show nobody anything new:** a memory keeps the topic name that was used. Searching follows
  the link only between names the person has already heard.
- **A merge is not a sign-in:** someone writing from a duplicate's address or account is not treated
  as the member. They still have to link it.
- **Cost:** the owner's own duplicates stay separate. What Eara learns while two people are one stays with the real person after they are separated.

## Channels and integrations are separate packages

*2026-12-24*

A channel is where people talk to Eara: Slack, Discord, Telegram, email, meetings. An integration is
something Eara uses to get work done: Google Calendar today, tools like Notion or Linear later. They
live in `packages/channels` and `packages/integrations`, and neither may import the other.

- **Why:** they grow in different ways. Adding a tool shouldn't touch how people reach Eara, and most
  tools will come through one MCP connection rather than code of their own.
- **What it means:** an integration sits in `<provider>/<plugin>/`, like `google/calendar/`. The agent
  only sees a port in `core`, never the provider. What both need is in `packages/connect`.
- **Meeting invitations stay in channels:** they arrive by email, and tell Eara where to show up.
- **MCP goes both ways:** Eara using other tools is an integration. Other assistants asking Eara is a
  package of its own, not built yet.

## Background jobs run on DBOS

*2026-12-22. Replaces our own queue.*

DBOS is an open-source library that keeps queues, retries and unfinished runs in our own Postgres. It
runs every job: replies, emails, meetings, briefings. The `jobs` table stays, and holds what a job
carries and how far it got.

- **Why:** an established library instead of our own claims, leases and retries, and it can run
  processes that last for days. The library is free, and there is no new server.
- **Instead of:** Temporal, which needs its own server or a paid cloud; and pg-boss, a queue that can't
  save the steps of a long process.
- **Only ids go in:** DBOS keeps what it is given outside the rules that decide who sees what. It gets a
  job's id, a conversation's id and error codes. Messages stay in `jobs`, cleared when the job ends.
- **Each try is a run of its own:** a failed job is queued again for later. DBOS's own retries would
  hold the job's place in the queue while it waits, for up to an hour.
- **One worker at a time:** the free library doesn't move a dead worker's jobs to another one, and
  after an update it leaves the old version's jobs unfinished. So the worker has a fixed name and
  version, and goes on with its own jobs when it starts. Two at once could run a job twice: stop the
  old one before starting the new one. Running several needs DBOS's paid service or our own takeover.

## Meaning is read by a model, safety is decided by code

*2026-12-21*

Checks on what people write must work in any language, and on wording nobody listed. Code tries
first, with exact words and patterns, and asks a model only when it can't tell.

- **Why:** word lists fail on the first language or phrase they don't have.
- **What it means:** safety never rests on the model. If its call fails, the answer is the safe one:
  an unclear reply is not a yes, so nothing is booked.

## The agent is a state machine that saves its state

*2026-12-20*

Each run moves through named states and is saved at every step, except a run that read a calendar.

- **Why:** pausing for an approval, resuming after the answer and recovering from a crash all become
  the same thing: restore the saved state and go on.
- **Instead of:** adding hooks to the earlier loop, which was less work but restarted a run after a
  crash.
- **Cost:** one small database write per step.

## One email address for every company

*2026-12-18. Replaces an address per assistant.*

Everyone writes to the same address. The company is found from the sender, not from the address
written to.

- **Why:** Eara is one teammate with one identity. Addresses on a customer's own domain were turned
  down on 2026-12-16, to avoid paying for an email plan before anyone has tried the product.
- **Cost:** someone who belongs to several companies may be asked which one an email is for.

## Langfuse and Promptfoo watch the agent, and never run it

*2026-12-18*

Langfuse holds traces and scores, Promptfoo runs the behaviour cases, and Vitest checks correctness.

- **Why:** to see what every run did, its cost and its quality, while the loop stays our own.
- **What it means:** traces carry full text only for evals and dev data. Real users' runs send ids,
  counts, times and costs.

## The web app is for control, not for asking

*2026-12-17, for now*

People set Eara up, connect channels and manage the team on the web. They ask questions where they
already talk.

- **Why:** Eara should be where people already are. An Ask page was mocked up and turned down.

## Three migrations until launch

*2026-12-17*

A schema change edits the migration it belongs to. After launch, each change is a new migration and a
merged one is never edited.

- **Why:** only the team's own data runs on the schema so far, so a long history would only be noise.
- **Cost:** a database that is already migrated has to be recreated, or changed by hand.

## Eara joins only the meetings it is invited to

*2026-12-15*

It doesn't join meetings just because they are on a connected calendar.

- **Why:** nothing is recorded by default, and joining needs no access to anyone's calendar.

## One answer engine: the agent

*2026-12-23, replacing two engines from 2026-12-13*

There were two: a fixed pipeline (plan, search once, answer), which was the default, and the agent,
which can look several times, converse and act. The pipeline is gone.

- **Why:** the agent is the product. The pipeline couldn't hold a conversation, book a meeting or
  change a memory, and every feature and privacy check had to be built and tested twice.
- **Cost:** an answer takes more model calls. Live voice still searches once, for speed.

## Old words go, what was learned stays

*2026-12-23*

The owner picks how long conversations and answers are kept: 90 days, 1 year or forever. When that time
is up, the words, quotes and answers are erased. The decisions and promises learned from them stay.

- **Why keep what was learned:** a company that forgets its decisions after 90 days has no memory. The
  raw words are the sensitive part.
- **Why forever by default:** nothing is erased until someone chooses it.
- **Removing someone waits 30 days** before erasing what only they could see: time to undo a mistake.
  Their access ends at once. The 30 days start once their export was sent, so nobody loses their data
  because an email failed.
- **Groups they linked pass to the owner:** a group is the team's. The owner sees nothing new, since a
  group's messages are only seen by those who write in it.
- **A chat with an outside contact is the member's alone:** contacts can't sign in, so once the member
  leaves, nobody at the company could see it.
- **Why in conversation:** the same reason as fixing memory. There is no settings page for it.
- **Cost:** a fact whose conversation is gone can't be checked against the words. Database backups keep
  what was erased until they expire.

## People fix memory by talking, and only what is theirs

*2026-12-23*

"That's wrong" and "forget that", in a private chat with Eara. There is no page for it. People change
what only they can see or only they said; the owner changes team decisions and company knowledge.

- **Why in conversation:** that is where people notice a mistake. A page of records is one more thing
  to learn and to keep.
- **Why not anyone, about anything:** one person could quietly rewrite what a team decided, or what
  someone else said.
- **Why a correction needs no yes:** what it replaces stays as history, so it can be undone. Forgetting
  can't be, so that shows what will go first.
- **Why cover the words instead of cutting them:** quotes are found by their place in the text. Cutting
  would move every quote after them.
- **Cost:** the owner can't change what a member said, even when it's wrong; they can only add to it.
  The model decides which records someone means, so a forget lists them.

## Our code runs the voice, without LiveKit or a speech-to-speech model

*2026-12-12*

Speech becomes text, a model answers, and the answer is spoken. Code decides when Eara may talk.

- **Why not LiveKit:** it still felt slow in an earlier project. A plain page and one WebSocket met the
  speed targets, with one hop fewer and no fee per minute.
- **Why not speech-to-speech:** those models bill for the whole meeting and are poor at taking turns
  in a group, so they answer remarks not meant for them.
- **Who was there:** everyone in the call, also who never spoke. They heard it all, so they get the
  notes and can ask about it. Whoever only sent Eara and didn't come sees nothing of it.

## Chats become memory after a pause, not message by message

*2026-12-12*

A chat is processed after 10 quiet minutes, or once 30 messages are waiting. The company interview
is processed right after its last answer: Eara should know it when the owner first says hi.

- **Why:** one message at a time costs a model call each and loses the context: "ok, the 20th then"
  means nothing alone.
- **Until then, Eara quotes the chat itself:** the asker's own messages from the last day, and what
  others wrote just before in the same chat. A quote has to match word for word, as with memory, and
  Eara's own earlier answers never count. In a group it only sees what everyone there already read.
- **Forgetting covers it:** "forget that" also takes the words out of the asker's earlier messages.
  Eara may have repeated them in its own, so everything they and Eara said in the day after goes too.
  What was booked or sent stays.

## Our own agent loop, with the AI SDK only as the model client

*2026-12-08*

No agent framework. The loop is in `packages/agent`; the AI SDK is called only from `packages/llm`.

- **Why:** checking sources, budgets, approvals and logs is the product, so it has to stay in our
  control.
- **What it means:** for everything that isn't the product, prefer an established library.

## The database decides who sees what

*From the start*

Every row a person could read has an audience, and Postgres row-level security enforces it. In a
meeting, Eara reads only what everyone listening may see.

- **Why:** a filter in our code is one bug away from a leak, and in a meeting a leak is said out loud.
- **What it means:** the app never connects as the owner role, a missing scope returns nothing, and
  the tests that prove it are never skipped.
