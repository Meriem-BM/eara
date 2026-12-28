# Contributing

Thanks for taking a look. Bug reports, questions and small fixes are welcome.

## Before you start

- **Found a bug?** Open an issue: what you did, what you expected, what happened.
- **Have a bigger idea?** Open an issue first, so we can agree on it before you write code.
- **Found a security problem, or a way to see someone else's data?** Don't open an issue. Follow [SECURITY.md](SECURITY.md).

Never put real conversations, keys or tokens in an issue, a test or a commit.

## Set up

Follow [docs/SETUP.md](docs/SETUP.md). [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) shows how the parts fit together, and [AGENTS.md](AGENTS.md) has the full rules for the code.

## Make a change

1. Create a branch from `main`.
2. Keep it to one thing. A bug fix starts with a test that fails.
3. Run the checks. They need Docker, and call no model, so they're free:

   ```bash
   pnpm format
   pnpm check
   ```

4. If people using or running Eara would notice the change, add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
5. Commit with a [conventional](https://www.conventionalcommits.org) message, such as `fix(api): reject expired tokens`.
6. Open a pull request that says what changed and why.

## What we look for

- **Privacy first.** A change to who can see what needs a test proving nobody sees more than they should.
- **Borders kept.** Packages only import what [AGENTS.md](AGENTS.md#layers-and-borders) allows. The linter checks it.
- **Small and clear.** Plain names, short files, and comments that say why.
- **No surprise dependencies.** Ask in the issue before adding one.

Commands starting with `pnpm evals` call real models and cost money. You don't need to run them.

## License

Eara is under [AGPL-3.0](LICENSE), and so is what you contribute. By opening a pull request, you confirm the work is yours, and you also let Eara's owner release it under other terms as part of Eara. You keep the copyright to what you wrote.
