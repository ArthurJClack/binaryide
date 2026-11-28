# BinaryIDE

An editor for writing LC-3 programs in straight machine code. Every line gets decoded as you type, split into its fields, and labeled with the memory address it will load at, so you always know where `x3005` is without counting lines.

![BinaryIDE](docs/screenshot.png)

## Install

Grab the installer for your OS from the [latest release](https://github.com/ArthurJClack/binaryide/releases/latest):

| OS | File | Notes |
| --- | --- | --- |
| Windows | `BinaryIDE-Setup-x.y.z-x64.exe` | One click, no admin needed. SmartScreen may say "unrecognized app": click **More info → Run anyway**. |
| macOS | `BinaryIDE-x.y.z-mac.dmg` | Drag to Applications. The app isn't signed yet, so the first time, right-click it and pick **Open**. If macOS says it's damaged, run `xattr -cr /Applications/BinaryIDE.app`. |
| Linux | `BinaryIDE-x.y.z-x86_64.AppImage` or `.deb` | `chmod +x` the AppImage and run it. |

### Updates

BinaryIDE checks for a new version on launch and every few hours, downloads it in the background, and shows a **Restart and update** bar when it's ready. If you ignore it, the update installs the next time you quit. You can also use **Help → Check for Updates**.

Auto-update works on Windows and Linux (AppImage). macOS needs a signed app for that, so on Mac grab new versions from Releases until the app is signed.

## Using it

- **The first word is the load address.** `0011 0000 0000 0000` (or `x3000`) means the program starts at x3000. Every word after it gets the next address, shown in the left column.
- **Fields space themselves.** Type `0001010010100101` and it becomes `0001 010 010 1 00101` as you go, color coded by field: opcode, registers, immediates, PC offsets, flags, and bits that must be fixed. Turn it off with the checkbox, or reformat everything with **Segment all lines** (Ctrl+Shift+F).
- **Decoded column.** Shows the hex and the assembly for each line (`ADD R2, R2, #5`, `BRp x3002`, `.FILL x0068 'h'`). PC-relative instructions show their real target address, and that address gets highlighted in the gutter.
- **Inspector.** The right panel breaks the current line into bit ranges and explains what the instruction does. It warns about illegal encodings, like nonzero bits that should be zero.
- **Comments and blank lines** are fine anywhere. Use `;` like in assembly. They take up no memory.
- **Opcode list.** Click one to insert a zeroed template you can fill in.

### Getting it into LC3Tools

- **Export .bin** (Ctrl+E) writes a clean file, just 16 ones and zeros per line. Open it in LC3Tools and hit Build.
- **Copy binary** (Ctrl+Shift+C) puts the same thing on your clipboard to paste into a `.bin` tab.
- **Copy with comments** keeps the spacing and adds each line's address and decoded instruction as a comment, handy for turning in.

Save (Ctrl+S) keeps your file exactly as written, comments and spacing included.

## Developing

```sh
npm install
npm start        # run the app
npm test         # decoder tests
npm run dist     # build installers for your OS into dist/
```

`src/renderer/lc3.js` is the LC-3 decoder, with no DOM, and is what the tests cover. `src/renderer/app.js` is the editor UI. `src/main.js` handles the window, menus, files and updates.

## Releasing a new version

```sh
npm run release
```

That runs the tests, bumps the patch version in `package.json` and pushes to main. The **Release** GitHub Action sees a version that hasn't been released yet, makes the `v0.1.1` (or whatever) tag, builds the Windows, Mac and Linux installers, and publishes them as a GitHub Release once they're all uploaded. Installed copies pick it up on their next update check.

For a bigger bump use `npm version minor` or `npm version major`, then `git push`. Merging a PR that changes the version works too. You can rerun a release from the Actions tab with **Run workflow**.

## License

GPL-3.0. See [LICENSE](LICENSE).
