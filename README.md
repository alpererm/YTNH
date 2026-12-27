# YTNH

**Notes, tasks and long-term planning, together in your own files.**

YTNH is a local-first desktop app for Windows and macOS. It combines a hierarchical Outline, a rich-text editor, a Calendar with a Daily Planner, and a five-year view of Projects in one workspace. Everything lives in a library file that you control. There's no account, server or telemetry.

![The Outline beside the Calendar](docs/screenshots/outline-calendar.png)

## New to YTNH? Take the Tour

The first time you open YTNH, choose **Take the Tour**, or later **☰ → Open the Tour…**. It creates a practice library with short hands-on exercises that walk you through every part of the app in a few minutes. Your own libraries are never touched.

## What you can do

- **Organise in an Outline.** Notes and Tasks side by side, nested as deep as you like, with headings that divide a project into sections, tags that children inherit, filters and grouping.
- **Finish things with satisfaction.** Completing a Task ticks it, leaves it in place for a moment so you can undo, then moves it out of the way. Tasks can also be Waiting for, On hold or Cancelled.
- **Write naturally.** Rich text with headings you can fold, lists (numbered from any number), checklists, highlights, quotes, tables, code blocks and images, with Markdown underneath and a Source view. Markdown turns into formatting as you type. Type `/` for a menu of blocks; select text for a formatting toolbar. Focus Mode hides everything but your writing.
- **Capture tasks inside your writing.** Type `<call the supplier>` in a sentence and it becomes a real Task, with an optional date, parent and status, without leaving the sentence.
- **Link ideas.** Type `[[` to link or embed another item from suggestions that appear as you type; links survive renaming and moving, and every item shows its backlinks.
- **Plan your time.** Schedule items on the Calendar by dragging, repeat Tasks daily, weekly or monthly, and plan the day hour by hour in the Daily Planner. Small icons in the Outline show what's scheduled, repeating, planned or overdue, and take you there. One set of status colours is used everywhere.
- **Think long-term.** Month-based Projects and week-based Milestones in a five-year view.
- **Find anything.** Search ranks title matches first, forgives typos, and understands `#tag`, `status:Done` and date ranges. Quick Open (Ctrl+Shift+Space) works even when YTNH is in the background.
- **Bring your notes and meetings.** Import a folder of Markdown files (subfolders, front matter tags and dates, images and links included) and meetings from an Outlook calendar export.
- **Work from the keyboard.** Shortcuts for nearly everything, shown in tooltips and menus; on macOS every command is also in the menu bar. See ☰ → Help.
- **Make it yours.** Paper White and Graphite Dark themes, fonts, interface and editor sizes, and a Calendar-first or editor-first layout.

## Screenshots

| | |
| --- | --- |
| ![The editor with headings, lists, a checklist, a quote and a table](docs/screenshots/editor.png) | ![The Daily Planner beside the Calendar](docs/screenshots/daily-planner.png) |
| **Write** with headings, lists, checklists, highlights, quotes and tables. | **Plan the day** hour by hour in the Daily Planner. |
| ![Projects across five years](docs/screenshots/targets.png) | ![The Graphite Dark theme](docs/screenshots/dark.png) |
| **Think long-term** with Projects across five years. | **Graphite Dark**, or Paper White. |

## Download

Get the latest installer from [Releases](https://github.com/alpererm/YTNH/releases).

| Platform | File | Notes |
| --- | --- | --- |
| Windows | `YTNH_<version>_x64-setup.exe` | Installs for your user account. Needs the Microsoft Edge WebView2 runtime; the installer offers to download it. |
| macOS (Apple Silicon) | `YTNH_<version>_aarch64.dmg` | Open the disk image and drag YTNH to Applications. |

The Windows installer and app are signed with YTNH's own certificate, which Windows doesn't trust yet, so SmartScreen or company policies may still warn about or block them. The macOS build is ad-hoc signed and not notarized: the first time, right-click YTNH and choose Open. See [Code signing and privacy](#code-signing-and-privacy).

## Your data

Your library is a single `.ytnh` file in a folder you choose, such as a OneDrive folder. While you work, changes autosave to a working copy on your computer; **Save** and closing the app update the library file. Keep extra copies with ☰ → Backups and Recovery → Back Up Library…. If you sync the file between computers, let the sync finish before opening it elsewhere, and don't edit the same library on two computers at once.

YTNH doesn't send your data anywhere. It only goes online when you ask it to, for example to download an image from a web address you insert.

## Code signing and privacy

Releases are built from this repository by GitHub Actions. What is signed, who
maintains the project and the privacy policy are in
[CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

## Build from source

YTNH is a [Tauri 2](https://v2.tauri.app) app: the interface is `app.html` with a few plain JavaScript files, and the desktop shell and storage are written in Rust. There's no Node.js build step.

You need Rust, the Tauri CLI 2.12.4 and, on macOS, the Xcode Command Line Tools.

```sh
cargo install tauri-cli --version 2.12.4 --locked
cargo test --locked --manifest-path crates/library/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml --features inline-images-preview
cargo tauri dev
cargo tauri build --bundles app,dmg   # macOS; use --bundles nsis on Windows
```

Installers are written to `src-tauri/target/release/bundle/`. Browser tests use Playwright and run in both Chromium and WebKit; see [tests/README.md](tests/README.md).

### Browser version

For a computer where you can't install apps, `node scripts/build-web.cjs` writes `dist/ytnh-web.html`: the whole app in one file to open from disk in a browser. It loads nothing from the internet and sends nothing anywhere.

- In **Edge or Chrome** it opens and saves the same `.ytnh` library files as the desktop app (☰ → Open Library… → Open File…). Edits autosave in the browser, and Save writes them to the file. If the file was saved elsewhere in the meantime, Keep Both works as in the desktop app. The file format code (`ytnh-core.js`, with [sql.js](vendor/sqljs/README.md)) is a port of `crates/library`, checked against it by `tests/ytnh-core-rust.cjs`.
- A library can also live only in the browser. Clearing the browser's site data deletes it, so keep a copy with Save As… or Export as JSON….
- Other browsers open a library file as a copy and download one with Save As….
- Differences from the desktop app: Alt+N and Alt+T create a Note or Task (the browser keeps Ctrl+N and Ctrl+T), and there is no system-wide Quick Open shortcut.

## More

- [Changelog](CHANGELOG.md)
- [Developer documentation](docs/development/): desktop notes, internals, and the storage design and verification records
- [License](LICENSE): Apache 2.0

Copyright 2026 alpererm

Licensed under the Apache License, Version 2.0.
See the LICENSE file for details.
