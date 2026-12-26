# Časovač obnovy (asus)

Zapnúť:

    systemctl --user link ~/projects/rozvrh/systemd/rozvrh-obnova.service
    systemctl --user enable --now ~/projects/rozvrh/systemd/rozvrh-obnova.timer

Vypnúť: `systemctl --user disable --now rozvrh-obnova.timer`

Stav a posledný beh: `systemctl --user list-timers rozvrh-obnova.timer`, `journalctl --user -u rozvrh-obnova`,
`data/obnova/posledny-beh.json`. Beh hneď mimo časovača: `bun prieskum/obnova.ts --teraz` (alebo `--mesacna`, `--plna`).
Raz za mesiac (každý druhý beh, v deň, keď sa učí) sa preskúmajú aj školy bez verejného rozvrhu, `data/obnova/mesacna.json`.
Keď poistka nenahradí dáta, zapíše riadok do inboxu na asuse a beh skončí s chybou.
Beh, ktorý dáta nenahradil, sa zopakuje už o týždeň (aj v nepárnom týždni). Výpadok zoznamu škôl CVTI dáta nezahodí:
ostane doterajší register, rozvrhy a zvonenia sa nahradia a problém sa ohlási. Len zoznamy CVTI: `bun prieskum/cvti.ts` (`--skus` nič nezapíše).

# Časovač známkovania (asus)

Raz za školský rok v októbri prečíta klasifikačné poriadky škôl (`prieskum/znamkovanie.ts`) do `data/znamkovanie.json`:

    systemctl --user link ~/projects/rozvrh/systemd/rozvrh-znamkovanie.service
    systemctl --user enable --now ~/projects/rozvrh/systemd/rozvrh-znamkovanie.timer

Beh hneď (len 7:00–21:00): `systemctl --user start --no-block rozvrh-znamkovanie.service`, stav: `journalctl --user -u rozvrh-znamkovanie`.
