'use strict';

import { open, rename, unlink } from 'fs';
import * as uloop from 'uloop';

const interval = 10;
const limit = 120;
const path = '/var/run/naoki66-overview-cpu.json';
const pending = path + '.tmp';

let previous = [];
let previousTime = 0;
let epochOffset = null;
let history = [];

function readTicks() {
	let file = open('/proc/stat', 'r');
	let ticks = [];
	if (!file)
		return ticks;

	file.read('line'); // Aggregate CPU row; the chart needs each core.
	let line;
	while ((line = file.read('line')) && match(line, /^cpu[0-9]+[ \t]/)) {
		let fields = split(trim(line), /[ \t]+/);
		let core = int(substr(fields[0], 3));
		let total = 0;
		// The guest counters are already included in user and nice.
		for (let i = 1; i <= 8; i++)
			total += int(fields[i] ?? 0);
		ticks[core] = [total, int(fields[4]) + int(fields[5] ?? 0)];
	}
	file.close();
	return ticks;
}

function publish() {
	let load = map(history, row => [row[0] + epochOffset, row[1]]);
	let file = open(pending, 'w', 0600);
	if (!file)
		return;
	let written = file.write(sprintf('%J\n', { load }));
	// Rename only a complete snapshot so concurrent RPCs can read it directly.
	if (!file.close() || !written || !rename(pending, path))
		unlink(pending);
}

function sample() {
	let ticks = readTicks();
	let now = clock(true)[0];
	let offset = time() - now;
	// Keep existing timestamps stable across second rounding. If NTP steps the
	// wall clock, move the whole window together so the intervals stay intact.
	if (epochOffset == null || offset - epochOffset > 2 || epochOffset - offset > 2)
		epochOffset = offset;

	if (now > previousTime && now - previousTime < interval * 4) {
		let usage = [];
		let measured = false;
		for (let i = 0; i < length(ticks); i++) {
			let cur = ticks[i], prev = previous[i];
			usage[i] = null;
			if (!cur || !prev)
				continue;
			let total = cur[0] - prev[0], idle = cur[1] - prev[1];
			if (total > 0 && idle >= 0 && idle <= total) {
				// Keep the wire format as integer tenths of a percent.
				usage[i] = int(1000.0 * (total - idle) / total + 0.5);
				measured = true;
			}
		}
		if (measured)
			push(history, [now, usage]);
	}
	previous = ticks;
	previousTime = now;

	while (length(history) > limit ||
	       (length(history) && now - history[0][0] >= limit * interval))
		shift(history);
	publish();
}

sample();
uloop.init();
let timer;
timer = uloop.timer(interval * 1000, function() {
	sample();
	timer.set(interval * 1000);
});
uloop.run();
