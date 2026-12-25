# @eara/web

Sign-up, onboarding and the dashboard, in Next.js. Every page runs on our server and asks the API for
its data, with the signed-in person's token. The browser never talks to the API.

Run it with `pnpm web`, with the API running too. `docs/SETUP.md` has the settings.

## Where to start

`app/` has a folder per page. A page loads what it shows from `data/`, and gives it to components.
What its forms do is in `actions.ts` beside it.

| Folder | What it holds |
|---|---|
| `app/` | Pages, and what their forms do. `app/actions/` is for forms used on more than one page |
| `components/` | `home/` for the dashboard, `onboarding/` for the way in, a folder per step, `join/` for teammates, `ui/` for the shared parts, `icon-components/` for logos and icons |
| `data/` | What pages show, from the API |
| `lib/` | Sending requests to the API, and what its refusals mean |
| `hooks/` | React hooks |
| `common/` | Plain helpers and constants |
| `styles/` | The colours (`theme.css`) and the shared styles |

## Adding a form

- Use `useFormAction`. React empties a form after each save, even a failed one, and this keeps what
  was typed.
- Put `<CompanyField>` in it, and read the company with `companyOf(form)`. Someone in two companies
  may have opened the other one in another tab since, and nothing may be saved to the wrong one.
- Show `messageFor(error)` when the API refuses. Its own wording never reaches a person.
