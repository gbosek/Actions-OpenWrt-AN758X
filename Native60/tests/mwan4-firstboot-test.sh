#!/bin/sh
# Exercise the exact shipped guard with controlled UCI and service stubs.
set -eu
script="$(dirname "$0")/../mwan4-firstboot.sh"
sh -n "$script"
shim="$(sed -e '/^\. \/lib\/functions.sh$/d' -e 's|/etc/init.d/mwan4 disable|service_disable|' "$script")"
for test_case in fresh disabled configured invalid; do
    actual="$(
        config_load() { [ "$test_case" != invalid ]; }
        config_foreach() {
            [ "$2" = interface ] || exit 2
            case "$test_case" in
                configured) "$1" wan; "$1" wanb ;;
                disabled) "$1" wan ;;
            esac
        }
        config_get_bool() {
            [ "$1" = enabled ] && [ "$3" = enabled ] && [ "$4" = 0 ] || exit 2
            enabled=0
            [ "$test_case:$2" != configured:wanb ] || enabled=1
        }
        service_disable() { printf disable; }
        eval "$shim"
    )"
    case "$test_case" in
        configured) [ -z "$actual" ];;
        *) [ "$actual" = disable ];;
    esac
done
echo 'PASS: fresh, disabled and invalid MWAN4 are off; configured WAN is not forcibly disabled'
