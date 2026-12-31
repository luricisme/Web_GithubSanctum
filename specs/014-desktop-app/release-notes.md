# GithubSanctum 0.2.0: desktop app

GithubSanctum is now a Windows app that you install from one file. You no longer need Node, Podman or a
terminal.

## Install

Download `GithubSanctum-Setup-0.2.0.exe` below and run it. Windows may show "Windows protected your PC",
because the installer has no digital signature: choose **More info**, then **Run anyway**. The steps are in the
[README](https://github.com/luricisme/Web_GithubSanctum#install-and-use-the-app).

You need Windows 11 (64-bit) and a GitHub account. Git is needed only to fix code and push it, Git and the
GitHub Copilot CLI only for AI reviews and fixes.

## New

- **One installer**, without administrator rights. You choose the folder for your data, or keep the default.
- **Keys in the app**: GitHub, Jira and Zephyr are asked for on the first start and changed or removed in Setup,
  Connections. They are saved encrypted for your Windows account.
- **Works in the background**: closing the window keeps the daily fetch and its notification. The app starts when
  you sign in to Windows; you can switch that off in Setup, Schedule.
- **Safe updates**: a new version is installed over the old one, and the database is backed up before it changes.

## Good to know

- The app starts with new data. Rules can be brought over from 0.1.0: export them to Markdown there and import
  them in Setup, Rule sets.
- It cannot be installed when the path of your Windows profile has accented letters, such as `Đ` or `é`.
- There are no automatic updates, and no versions for macOS or Linux.
- The last web version stays available as v0.1.0.
