# Claude, you're a designer!

A design wizard for designing with AI that stays consistent. You set the design system first: font sizes, colors, spacing. After that, the AI can only use what's in it.

It runs on your own computer and looks like a small dark Figma.

## How it works

You go through five steps. You can always go back.

1. **Moodboard.** Drop in pictures or paste a link, which brings in the three main pages of that site. Comment on what you like, or ask the AI why something looks good. The AI sums it up into a few directions and you approve one.
2. **Design system.** Set font sizes, colors, semantic colors (such as "main button" or "weak text"), spacing, corners and sizes. The app shows whether the steps are regular and the text is readable. Then you lock it. Every component gets a page of its own with a playground, its sizes and spacing, when to use which version, accessibility and all variants.
3. **Plan.** Describe a page and get a grey, low-detail version that you can click through right away, so you can work out what it does before how it looks. Text shows as bars, and one click shows the words. A feature is the way through several pages, such as "Book a table", and the Flow tab draws it with arrows. The Blueprint tab lays out everything together: the screens, the flow and what each part does.
4. **Design.** The pages get their real look on a canvas. Drop pictures into the chat and say what goes where. You can click around in the pages and preview them on desktop, tablet and phone.
5. **Build.** Pick the frontend, backend, hosting, version control and services. Then the AI writes one detailed document with the brief, the design system, every page and the build steps. You give it to a coding agent, which builds the real thing.

The chat on the right is there from the Plan step on. Say what should change, or in the Build step, ask it anything about the project.

### Comments

Press `M` and draw a square around anything on the moodboard, a drawing or a design. On a design, a comment can be one of two things:

- **One time** changes only that screen. You can also mark something on another screen or picture and say "I want this from here".
- **Rule** goes into the design system and is used everywhere from then on. "Buttons sit 12px apart" is a rule.

### How it stays consistent

The app doesn't trust the AI to follow the system. Code checks every screen, and an answer that breaks the rules goes back once with the reasons. If the second answer breaks them too, nothing changes.

## Start it

You need [Node.js](https://nodejs.org) 22.18 or newer, and Chrome or Edge for the pictures of sites you link to.

```sh
npm install
npm run dev
```

Then open http://localhost:5180.

### Connect the AI

Use one of these. If both are set up, the app uses the API.

**Claude Code**, which counts toward your Claude plan:

```sh
claude auth login
```

**The Claude API**, which is billed to your Claude Console organization:

```sh
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

You can also put the key in a file named `.env` in this folder, as `ANTHROPIC_API_KEY=your key`. Git ignores that file.

Without an AI you can still use the moodboard and the design system, and add a sample page to try the other steps. Only the document needs one.

## Where your work is

| Folder | What's in it |
| --- | --- |
| `data/projects` | Your projects, one file each, pictures included |
| `data/deleted` | Projects you deleted, so you can get them back |

Git ignores both, so **your projects are not in this repo**. Copy `data` yourself if you want a backup.

When you use an AI button, the pictures, comments and text it needs are sent to Claude. Fonts come from Google Fonts.

## Good to know

- **Open a project in one window at a time.** The window that saves last wins, so an older one can overwrite newer work.
- **It's made for one person on one computer.** There are no accounts, and the server part only runs with `npm run dev`.
- **The app doesn't write the code of your product.** You get the document, and a coding agent such as Claude Code does the building.
- **Prices in the chat are from the AI's memory.** Check them on the page of the service.

## Working on the code

```sh
npm test
npm run typecheck
```

| Folder | What's in it |
| --- | --- |
| `src/core` | The rules: colors, fonts, checks on AI answers, the document. No interface, and covered by the tests |
| `src/ui` | The screens you see |
| `server` | Talks to Claude, takes pictures of sites, saves files |

It's built with React, TypeScript and Vite.

## License

[MIT](LICENSE): use, change and sell the code as you like, as long as you keep the license text with it.
