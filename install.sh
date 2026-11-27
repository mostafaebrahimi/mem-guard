#!/usr/bin/env bash
# Install mem-guard for the current user (no root needed).
#   ./install.sh            guard + top-bar extension + 12G cap on desktop apps
#   ./install.sh --no-cap   skip the app.slice memory cap
set -euo pipefail
cd "$(dirname "$0")"

CAP=1
[ "${1:-}" = "--no-cap" ] && CAP=0

install -Dm755 bin/mem-guard "$HOME/.local/bin/mem-guard"
install -Dm644 systemd/mem-guard.service "$HOME/.config/systemd/user/mem-guard.service"
if [ "$CAP" = 1 ]; then
    install -Dm644 systemd/app.slice.d/50-memory-cap.conf "$HOME/.config/systemd/user/app.slice.d/50-memory-cap.conf"
fi

EXT=mem-guard@mostafa
mkdir -p "$HOME/.local/share/gnome-shell/extensions/$EXT"
cp gnome-extension/$EXT/* "$HOME/.local/share/gnome-shell/extensions/$EXT/"

systemctl --user daemon-reload
systemctl --user enable --now mem-guard.service
systemctl --user restart mem-guard.service

if command -v gsettings >/dev/null; then
    cur=$(gsettings get org.gnome.shell enabled-extensions)
    case "$cur" in
        *"$EXT"*) ;;
        "@as []") gsettings set org.gnome.shell enabled-extensions "['$EXT']" ;;
        *) gsettings set org.gnome.shell enabled-extensions "${cur%]}, '$EXT']" ;;
    esac
fi

echo "Installed. Status: mem-guard --status"
echo "Top-bar item appears after a GNOME Shell restart (X11: Alt+F2, r, Enter; Wayland: log out and in)."
