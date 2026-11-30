# mem-guard

![mem-guard: stop your Linux desktop from freezing when RAM runs out](docs/banner.png)

Stop Linux desktops from freezing when RAM runs out.

When a dev server, browser or container slowly eats memory, a desktop with swap usually doesn't
crash — it thrashes until the UI is frozen and the only way out is a TTY or the power button. The
kernel OOM killer acts too late, and `systemd-oomd`'s defaults (60% stall for 20 s) rarely fire.

mem-guard watches memory every 2 seconds and acts **before** that point:

| Level | Trigger | What happens |
|---|---|---|
| OK | — | nothing |
| **Warn** | MemAvailable < 2.5 GiB, or swap > 50% used while MemAvailable < 4 GiB | desktop notification listing the biggest memory users (max once a minute) |
| **Critical** | MemAvailable < 1 GiB, or memory PSI `full avg10` > 25% for 2 checks | stops the biggest candidate and tells you what it stopped |

What it stops, in order of preference:

- **Docker containers** — `docker stop` (start again with `docker start <name>`)
- **Dev workloads** — `next-server`, `node`, `bun`, `deno`, `java`, `python`, vite/webpack/turbopack,
  jest/vitest, gradle, VMs, browser processes: `SIGTERM`, then `SIGKILL` after 5 s
- other processes of your user at half weight

Never touched: the desktop session (gnome-shell, Xorg, mutter, pipewire, …), terminals and shells,
Claude Code sessions, and root processes other than containers.

## Top-bar indicator (GNOME 45–48)

`RAM 52%` with a shield icon; yellow when low, red when critical, `⏸` when protection is off,
`RAM ?` if the guard service is not running. The menu shows free memory, swap, memory pressure,
the top 6 users, what would be stopped next, the last thing stopped, and a switch:

- **Protect memory: ON** — warns and auto-stops at critical
- **OFF** — monitor only: nothing is stopped and no notifications, the panel just shows the numbers

The switch is a flag file (`~/.config/mem-guard/disabled`), so it survives reboots.

## Backstop: memory cap on desktop apps

`systemd/app.slice.d/50-memory-cap.conf` limits everything started from the desktop or a terminal
(`app.slice`) to 12 GiB RAM + 3 GiB swap. If that is hit, the kernel OOM-kills inside that slice only,
so the shell keeps running. Adjust to your RAM, or install with `--no-cap`.

## Install

```sh
./install.sh            # guard + extension + app cap
./install.sh --no-cap   # without the app.slice cap
```

User-level only, no root. Requires Python 3 (stdlib), systemd user session, `notify-send`;
Docker is optional. Then restart GNOME Shell (X11: Alt+F2 → `r`; Wayland: log out/in).

## Use

```sh
mem-guard --status                 # current levels + what it would stop, in order
journalctl --user -u mem-guard -f  # what it did
./uninstall.sh
```

Thresholds are constants at the top of `bin/mem-guard`.

## Files

```
bin/mem-guard                              the guard (writes $XDG_RUNTIME_DIR/mem-guard.json for the panel)
systemd/mem-guard.service                  user service
systemd/app.slice.d/50-memory-cap.conf     app memory cap
gnome-extension/mem-guard@mostafa/         top-bar indicator
```

## License

MIT
