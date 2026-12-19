// =====================================================================
// Marqueurs colorés des segments sur la barre de progression.
// =====================================================================
'use strict';

const Highlights = (() => {
    let overlay = null;
    /** Empreinte du dernier rendu, pour ne pas reconstruire le DOM inutilement. */
    let lastSignature = '';

    return {
        clear() {
            overlay?.remove();
            lastSignature = '';
        },

        draw(segments, duration) {
            const track = Platform.current.timelineTrack();
            if (!track) return;

            if (!overlay) overlay = el('div', { id: 'cr-progress-overlay' });
            const remounted = overlay.parentElement !== track;
            if (remounted) track.append(overlay);

            const hasDuration = Number.isFinite(duration) && duration > 0;
            const signature = hasDuration ? JSON.stringify([segments, duration]) : '';
            if (!remounted && signature === lastSignature) return;
            lastSignature = signature;

            overlay.replaceChildren();
            if (!hasDuration) return;

            for (const type of CR.SEGMENT_TYPES) {
                const segment = segments[type];
                if (!SegmentLogic.isValid(segment)) continue;
                overlay.append(el('div', {
                    class: `cr-highlight cr-type-${type}`,
                    style: `left:${(segment.start / duration) * 100}%;`
                        + `width:${((segment.end - segment.start) / duration) * 100}%;`
                }));
            }
        }
    };
})();
