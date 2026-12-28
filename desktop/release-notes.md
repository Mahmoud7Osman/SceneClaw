## Which file do I need?

| Your computer | File |
|---|---|
| Windows 10 or 11 | `win-x64.exe` |
| Mac with an Apple chip (M1 or newer) | `mac-arm64.dmg` |
| Mac with an Intel chip | `mac-x64.dmg` |
| Ubuntu, Debian, Mint | `linux-amd64.deb` |
| Fedora, RHEL, openSUSE | `linux-x86_64.rpm` |
| Any other Linux | `linux-x86_64.AppImage` (make it executable first) |

SceneClaw runs in Docker. If Docker is missing, the launcher shows how to install it, then downloads SceneClaw by itself.

**The installers are not signed yet, so your computer warns the first time:**

- **Windows:** choose **More info**, then **Run anyway**.
- **Mac:** open it once, then go to **System Settings → Privacy & Security** and choose **Open Anyway**.

`SHA256SUMS.txt` holds the checksum of every file.
