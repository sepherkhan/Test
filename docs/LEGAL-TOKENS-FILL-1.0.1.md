# Fill the legal values for 1.0.1

`npm run release:check` fails until two values in `legal-tokens.json` are filled: `CONTACT_EMAIL` and `GOVERNING_LAW`. One command fills both. You choose both values. Do not let anyone guess them for you.

## 1. Fill the values

In the Freebuff coding chat, on branch `release/1.0.1-integration`, paste:

```bash
npm run legal:fill -- --email "<your support email>" --law "<the law you choose>"
```

Replace the two `<...>` parts. Keep the quotes.

- `CONTACT_EMAIL`: one plain email address that you own and read. Example: `support@example.com`. It needs text before `@`, text after `@`, and a dot in the part after `@`.
- `GOVERNING_LAW`: the law you want to govern the game, in your own words, on one line. Example: `the laws of England and Wales`. Do not use `{{` or `}}`.

The command writes only these two values. It keeps all other keys and their order. Then it runs the same check as `npm run release:check` and prints the result. It stops with an error if a value is missing, empty, not a plain email, or has `{{` or `}}`.

Exit 0 and `RELEASE STRING CHECK PASSED` means both values are in and the check passed. A non-zero exit lists the remaining matches. Fix the value and run the command again.

## 2. Save and push the change

```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
git push origin release/1.0.1-integration
```

If push asks for a login, use the connected GitHub push.

## Warning

These two values appear on the live Privacy Policy, Terms of Use and Support pages. Check that the privacy policy and the terms match the text you really want to stand behind before you push and deploy. This command does not change any legal wording. It only fills the two values.
