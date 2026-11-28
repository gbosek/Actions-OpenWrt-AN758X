#!/bin/sh
# Move existing selections once; subsequent upgrades retain native switches/order.
set -eu
version=$(uci -q get naoki66.dashboard.layout_version || :)
[ "$version" = 4 ] && exit 0
uci -q get naoki66.dashboard >/dev/null || exit 0
hidden=$(uci -q get naoki66.components.hidden || :)
tiles=''
details=''
append() {
 case " $1 " in *" $2 "*) printf '%s' "$1" ;; *) printf '%s' "${1:+$1 }$2" ;; esac
}
if [ "$version" != 2 ] && [ "$version" != 3 ]; then
for key in $(uci -q get naoki66.dashboard.tiles || :); do
 case "$key" in devices|connections|load|uptime|wifi|temp|talkers) tiles=$(append "$tiles" "$key") ;; esac
done
for key in $(uci -q get naoki66.dashboard.details || :); do
 case "$key" in clients|interfaces|chart|client_table|firewall) details=$(append "$details" "$key") ;; esac
done
# Respect the former component order and on/off selections when adopting groups.
order=$(uci -q get naoki66.components.order || :)
for key in $order chart clients firewall talkers; do
 case " $hidden " in *" $key "*) continue ;; esac
 case "$key" in
  chart|firewall) details=$(append "$details" "$key") ;;
  clients) details=$(append "$details" client_table) ;;
  talkers) tiles=$(append "$tiles" talkers) ;;
 esac
done
uci set "naoki66.dashboard.tiles=${tiles:-none}"
uci set "naoki66.dashboard.details=${details:-none}"
fi
monitor=''
ponctl=${NAOKI66_PONCTL:-/usr/sbin/ponctl}
for key in $(uci -q get naoki66.dashboard.monitor || :); do
 case "$key" in
  none) ;;
  pon) [ "$version" != 3 ] || [ ! -e "$ponctl" ] || monitor=$(append "$monitor" pon) ;;
  *) monitor="${monitor:+$monitor }$key" ;;
 esac
done
# Adopt PON only on supported devices. Version 3 already recorded a user's
# choice on PON devices; correct its automatic empty card on other hardware once.
if [ "$version" != 3 ] && [ -e "$ponctl" ]; then monitor=$(append "$monitor" pon); fi
uci set "naoki66.dashboard.monitor=${monitor:-none}"
uci set naoki66.dashboard.layout_version=4
uci commit naoki66
