# A fresh image has only the globals section. Do not forcibly disable MWAN4
# when sysupgrade restored a configuration with an explicitly enabled WAN.
. /lib/functions.sh
mwan4_configured=0
native60_mwan4_wan() {
 local enabled
 config_get_bool enabled "$1" enabled 0
 [ "$enabled" = 1 ] && mwan4_configured=1
 return 0
}
if config_load mwan4; then
 config_foreach native60_mwan4_wan interface
fi
[ "$mwan4_configured" = 1 ] || /etc/init.d/mwan4 disable
