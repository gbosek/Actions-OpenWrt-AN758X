#!/bin/sh

# Use fw4's own nft transaction so rules and flowtables change together.
flag=/var/run/honk-ppe-gate

case "$1" in
	enable)
		if [ -e "$flag" ]; then
			fw4 reload || exit 1
		else
			: > "$flag" || exit 1
			if ! fw4 reload; then
				rm -f "$flag"
				exit 1
			fi
		fi
		;;
	disable)
		[ -e "$flag" ] || exit 0
		# procd may still be stopping the instance and removing its hooks.
		for retry in 1 2 3 4 5 6; do
			pidof honk-core >/dev/null 2>&1 || break
			sleep 1
		done
		pidof honk-core >/dev/null 2>&1 && exit 1
		rm -f "$flag" || exit 1
		if ! fw4 reload; then
			: > "$flag"
			exit 1
		fi
		;;
	*) exit 2 ;;
esac
