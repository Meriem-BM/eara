# Security

Eara holds private conversations, so security reports are very welcome.

## Report a problem

**Please don't open a public issue.** Use GitHub's private form (**Security** tab → **Report a vulnerability**), or write to hello@meoumi.dev.

Tell us what you found, how to reproduce it, and what someone could do with it. Leave out real conversations, keys and tokens.

## What matters most

- Seeing a conversation, decision or answer you weren't part of
- Getting past sign-in, or into another company's workspace
- Hidden instructions in a message, email or web page that make Eara leak something or act without a yes
- Keys, tokens or private text showing up in logs or errors

Problems that exist only in another service or package are best reported to its owners.

## Testing

Use your own copy with made-up data: [docs/SETUP.md](docs/SETUP.md). Please don't test on the live app or on other people's data.

## What to expect

This is a side project, so there's no bounty. We aim to reply within a week, fix confirmed problems on `main`, and credit you if you'd like. Please give us time to fix a problem before you write about it.

How Eara keeps things private: [the database decides who sees what](docs/DECISIONS.md#the-database-decides-who-sees-what).
