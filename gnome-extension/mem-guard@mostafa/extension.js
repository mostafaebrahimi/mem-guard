import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

// Reads the state that ~/.local/bin/mem-guard writes every 2s, and flips its on/off flag file.
const HOME = GLib.get_home_dir();
const STATE = `${GLib.get_user_runtime_dir()}/mem-guard.json`;
const FLAG_DIR = `${HOME}/.config/mem-guard`;
const FLAG = `${FLAG_DIR}/disabled`;          // exists = monitor only
const STALE_SEC = 10;
const TOP_N = 6;

const COLOR = {ok: '', warn: 'color: #f5c211; font-weight: bold;', critical: 'color: #ff6b5b; font-weight: bold;'};
const G = n => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)}G` : `${Math.round(n / 1024 ** 2)}M`;

function info(menu, text = '') {
    const item = new PopupMenu.PopupMenuItem(text, {reactive: false, can_focus: false});
    menu.addMenuItem(item);
    return item;
}

const Button = GObject.registerClass(
class Button extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Memory Guard');
        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._icon = new St.Icon({icon_name: 'security-high-symbolic', style_class: 'system-status-icon'});
        this._label = new St.Label({text: ' RAM …', y_align: Clutter.ActorAlign.CENTER});
        box.add_child(this._icon);
        box.add_child(this._label);
        this.add_child(box);

        const m = this.menu;
        this._head = info(m);
        this._swap = info(m);
        this._psi = info(m);
        m.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._switch = new PopupMenu.PopupSwitchMenuItem('Protect memory (auto-stop at critical)', true);
        this._switch.connect('toggled', (_i, on) => this._setEnabled(on));
        m.addMenuItem(this._switch);
        this._mode = info(m);
        this._victim = info(m);
        this._last = info(m);
        this._start = new PopupMenu.PopupMenuItem('Start mem-guard service');
        this._start.connect('activate', () => this._spawn(['systemctl', '--user', 'restart', 'mem-guard.service']));
        m.addMenuItem(this._start);

        m.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Biggest memory users'));
        this._top = [];
        for (let i = 0; i < TOP_N; i++) this._top.push(info(m));

        m.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const log = new PopupMenu.PopupMenuItem('Open guard log');
        log.connect('activate', () => this._spawn(['gnome-terminal', '--', 'journalctl', '--user', '-u', 'mem-guard', '-f']));
        m.addMenuItem(log);
        const mon = new PopupMenu.PopupMenuItem('Open System Monitor');
        mon.connect('activate', () => this._spawn(['gnome-system-monitor', '-r']));
        m.addMenuItem(mon);

        this._refresh();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => { this._refresh(); return GLib.SOURCE_CONTINUE; });
    }

    _spawn(argv) {
        try { Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE); }
        catch (e) { Main.notify('Memory Guard', e.message); }
    }

    _setEnabled(on) {
        try {
            if (on) {
                Gio.File.new_for_path(FLAG).delete(null);
            } else {
                GLib.mkdir_with_parents(FLAG_DIR, 0o755);
                GLib.file_set_contents(FLAG, `disabled from top bar ${new Date().toISOString()}\n`);
            }
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)) Main.notify('Memory Guard', e.message);
        }
        this._refresh();
    }

    _refresh() {
        const enabled = !GLib.file_test(FLAG, GLib.FileTest.EXISTS);
        if (this._switch.state !== enabled) this._switch.setToggleState(enabled);

        let s = null;
        try {
            const [ok, bytes] = GLib.file_get_contents(STATE);
            if (ok) s = JSON.parse(new TextDecoder().decode(bytes));
        } catch (e) { /* no state yet */ }

        const running = s && (Date.now() / 1000 - s.ts) < STALE_SEC;
        this._start.visible = !running;
        if (!running) {
            this._label.text = ' RAM ?';
            this._label.style = COLOR.warn;
            this._icon.icon_name = 'security-low-symbolic';
            this._head.label.text = '⚠ mem-guard service is not running: nothing is protected';
            for (const it of [this._swap, this._psi, this._victim, this._last, ...this._top]) it.visible = false;
            this._mode.label.text = '';
            return;
        }

        const used = s.total - s.avail;
        const pct = Math.round(100 * used / s.total);
        this._label.text = ` RAM ${pct}%${enabled ? '' : ' ⏸'}`;
        this._label.style = COLOR[s.level] || '';
        this._icon.icon_name = !enabled ? 'security-low-symbolic'
            : s.level === 'ok' ? 'security-high-symbolic' : 'security-medium-symbolic';
        this._icon.style = enabled ? (COLOR[s.level] || '') : 'color: #999;';

        const levelText = {ok: 'OK', warn: 'LOW', critical: 'CRITICAL'}[s.level];
        this._head.label.text = `Memory ${levelText}: ${G(s.avail)} free of ${G(s.total)} (${pct}% used)`;
        this._swap.label.text = `Swap: ${G(s.swap_used)} / ${G(s.swap_total)} used`;
        this._psi.label.text = `Stall (memory pressure): ${s.psi.toFixed(1)}%`;
        this._swap.visible = this._psi.visible = true;

        this._mode.label.text = enabled
            ? `ON: warns below ${G(s.warn_avail)} free, stops the biggest below ${G(s.crit_avail)}`
            : 'OFF: monitor only, nothing gets stopped or notified';
        this._victim.visible = enabled && !!s.next_victim;
        if (s.next_victim) this._victim.label.text = `Next to stop if critical: ${s.next_victim}`;
        this._last.visible = !!s.last_action;
        if (s.last_action) {
            const when = GLib.DateTime.new_from_unix_local(Math.floor(s.last_action.ts)).format('%b %d %H:%M');
            this._last.label.text = `Last stop (${when}): ${s.last_action.msg.split('\n')[0]}`;
        }

        for (let i = 0; i < TOP_N; i++) {
            const t = s.top[i];
            this._top[i].visible = !!t;
            if (t) this._top[i].label.text = `${G(t.mem).padStart(6)}   ${t.kind === 'container' ? '🐳 ' : ''}${t.name}`;
        }
    }

    destroy() {
        if (this._timer) GLib.source_remove(this._timer);
        this._timer = null;
        super.destroy();
    }
});

export default class MemGuardExtension extends Extension {
    enable() {
        this._button = new Button();
        Main.panel.addToStatusArea(this.uuid, this._button);
    }
    disable() {
        this._button?.destroy();
        this._button = null;
    }
}
