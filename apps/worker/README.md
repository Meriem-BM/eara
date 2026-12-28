# @eara/worker

Everything that takes time or happens on its own. It runs jobs that webhooks queued, and on a timer
turns quiet chats into memory, queues briefings and sends bots to meetings.

## Where to start

`src/main.ts` builds everything and starts the loops. `src/services.ts` connects the outside services.

| Folder in `src/` | What it does |
|---|---|
| `jobs/` | Queued work. `start.ts` sets up DBOS, which runs it; `run.ts` tries one job; `handlers/` has one file per kind |
| `schedule/` | What runs on a timer, and how a loop repeats and stops |
| `inbox/`, `briefing/`, `meetings/` | The work of those timers |
| `alerts/` | What counts as trouble, and when to say so. Where alerts go is `services/alerts.ts` |
| `services/` | One file per outside service: its settings become a connection, or null when they're missing |

## How a job runs

DBOS takes the next job from a queue and `run.ts` calls its handler. A failure is tried again after 30
seconds, 2 minutes, 10 minutes and an hour, then given up; `retry.ts` lists the errors that no retry
can fix. A job whose service isn't set up waits for it, up to two weeks, and one that keeps taking the
worker down is given up after five restarts. A long handler saves how far it got, so a retry goes on
from there and a reply is sent once. When a question is given up, whoever asked is told so.

Chat has its own queue, so a person waiting for a reply never waits behind an email or a meeting.

Run one worker at a time: two could run the same job twice. Told to stop, it gives the work in
progress 20 seconds. After that, a crash or an update, the next one goes on with unfinished jobs.

## Adding a job

1. Describe what it carries in `JOBS`, in `packages/core/src/contracts/jobs.ts`.
2. Choose its queue in `laneOf`, in the same file. It doesn't compile without one.
3. Write its handler in `jobs/handlers/`, and add it to `jobs/handlers.ts`.
