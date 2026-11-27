#!/usr/bin/env bash
# Remove ramwarden for the current user.
set -euo pipefail
EXT=mem-guard@mostafa

systemctl --user disable --now mem-guard.service 2>/dev/null || true
rm -f "$HOME/.local/bin/mem-guard" "$HOME/.config/systemd/user/mem-guard.service"
rm -f "$HOME/.config/systemd/user/app.slice.d/50-memory-cap.conf"
rmdir "$HOME/.config/systemd/user/app.slice.d" 2>/dev/null || true
gnome-extensions disable "$EXT" 2>/dev/null || true
rm -rf "$HOME/.local/share/gnome-shell/extensions/$EXT"
rm -rf "$HOME/.config/mem-guard" "$HOME/.local/state/mem-guard"
systemctl --user daemon-reload
echo "Removed. Restart GNOME Shell to drop the top-bar item."
