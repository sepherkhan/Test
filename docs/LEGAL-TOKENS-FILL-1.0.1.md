# Fill the legal values for 1.0.1

`npm run release:check` fails until two values in `legal-tokens.json` are filled: `CONTACT_EMAIL` and `GOVERNING_LAW`. One command fills both. You choose both values. Do not let anyone guess them for you.

Before you choose the two values, read the current contact sentence and the current governing-law sentence in `public/privacy.html`, `public/support.html` and `public/terms.html`. Each page has both sentences in English and in Chinese. You must read them first. Read the current contact and governing-law sentences in the files `public/privacy.html`, `public/support.html` and `public/terms.html` on branch `release/1.0.1-integration`, in English and Chinese. The live site does not show these files yet, so the files on the branch are the ones to read. To read them from a phone, ask the coding chat to show you those three files, or open them in the Freebuff app.

## 1. Fill the values

In the Freebuff coding chat, on branch `release/1.0.1-integration`, paste:

```bash
npm run legal:fill -- --email "<your support email>" --law "<the law you choose>"
```

Replace the two `<...>` parts, brackets included. Keep the quotes. The text in `<...>` is only a placeholder. The command refuses it.

- `CONTACT_EMAIL`: one plain email address that you own and read. Shape: `name@yourdomain.com`. It needs text before `@`, text after `@`, and a dot in the part after `@`. The command refuses `example.com`, `example.org`, `example.net`, the names `test` and `example`, and addresses that start with `support@example`.
- `GOVERNING_LAW`: the law you want to govern the game, in your own words, on one line. Example of the shape only: `the laws of England and Wales`. The command refuses `<`, `>`, `{{`, `}}`, and a template note that starts with `the ` and ends with ` you choose`.

The command writes only these two values. It keeps all other keys and their order. Then it runs the same check as `npm run release:check` and prints the result. It stops with an error, and says what to do instead, if a value is missing, empty, not a plain email, has `{{`, `}}`, `<` or `>`, looks like a placeholder, or looks like a template note.

Exit 0 and `RELEASE STRING CHECK PASSED` means both values are in and the check passed. A non-zero exit lists the remaining matches. Fix the value and run the command again.

## 2. Save and push the change

```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
git push origin release/1.0.1-integration
```

If push asks for a login, use the connected GitHub push.

## Warning

These two values appear on the live Privacy Policy, Terms of Use and Support pages. Check that the privacy policy and the terms match the text you really want to stand behind before you push and deploy. The command cannot check that your values match the sentences in those pages; only you can check that. This command does not change any legal wording. It only fills the two values.
