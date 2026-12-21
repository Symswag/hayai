// =====================================================================
// Logique pure des segments (aucun accès au DOM) : calcul des skips,
// du compte à rebours et devinette du type de segment.
// =====================================================================
'use strict';

const SegmentLogic = {
    /** Un segment est ignoré s'il reste moins que cette marge (s) avant sa fin. */
    END_TOLERANCE: 0.5,

    /** Pas de skip dans les dernières secondes (laisse l'écran de fin natif). */
    NO_SKIP_ZONE: 3,

    /** Écart maximal (s) avec la durée pour tenir une lecture bloquée pour terminée. */
    STALL_END_TOLERANCE: 1,

    /**
     * Lecture arrêtée juste avant la durée annoncée. Certains flux HLS (Vidmoly)
     * annoncent une durée un peu plus longue que les données : la vidéo reste
     * alors en attente à quelques centièmes de la fin, sans jamais émettre `ended`.
     */
    isAtStalledEnd(currentTime, duration) {
        return Number.isFinite(currentTime) && Number.isFinite(duration) && duration > 0
            && duration - currentTime <= SegmentLogic.STALL_END_TOLERANCE;
    },

    isValid(segment) {
        return Boolean(segment)
            && Number.isFinite(segment.start)
            && Number.isFinite(segment.end)
            && segment.end > segment.start;
    },

    /** Segments valides dont le type est activé, triés par début. */
    activeSegments(segments, enabledTypes) {
        return CR.SEGMENT_TYPES
            .filter((type) => enabledTypes[type] && SegmentLogic.isValid(segments[type]))
            .map((type) => ({ type, start: segments[type].start, end: segments[type].end }))
            .sort((a, b) => a.start - b.start);
    },

    /** Prochain segment qui commence dans moins de `lead` secondes. */
    findUpcoming(active, currentTime, lead) {
        return active.find((seg) => currentTime >= seg.start - lead && currentTime < seg.start) || null;
    },

    /**
     * Temps auquel sauter si `currentTime` est dans un segment, ou null.
     * Les segments qui se chevauchent ou se suivent sont enchaînés en un seul saut.
     */
    computeSkipTarget(active, currentTime, duration) {
        if (!Number.isFinite(duration) || duration <= 0) return null;
        const current = active.find(
            (seg) => currentTime >= seg.start && currentTime < seg.end - SegmentLogic.END_TOLERANCE
        );
        if (!current) return null;

        let target = current.end;
        for (const seg of active) {
            if (seg.start <= target && seg.end > target) target = seg.end;
        }
        target = Math.min(target, duration - CR.END_MARGIN);

        if (currentTime >= target || currentTime >= duration - SegmentLogic.NO_SKIP_ZONE) return null;
        return target;
    },

    /** Type le plus probable à l'ouverture du menu, selon la position dans l'épisode. */
    guessType(currentTime, duration) {
        const ratio = duration > 0 ? currentTime / duration : 0;
        if (ratio > 0.95) return 'preview';
        if (ratio > 0.8) return 'outro';
        if (ratio < 0.1 && currentTime > 60) return 'recap';
        return 'intro';
    },

    /**
     * Segment créé par le raccourci "ajout intelligent" : { type, start, end }.
     * Après le début d'un outro déjà enregistré, c'est une preview, où que l'on soit
     * dans la seconde moitié. Une preview va toujours jusqu'à la fin de l'épisode.
     */
    smartSegment(segments, currentTime, duration) {
        const { outro } = segments;
        const isAfterOutro = SegmentLogic.isValid(outro) && currentTime > outro.start;
        let type = 'outro';
        if (currentTime < duration / 2) type = 'intro';
        else if (isAfterOutro || currentTime / duration > 0.95) type = 'preview';

        const end = type === 'preview' ? duration : SegmentLogic.defaultEnd(currentTime, duration);
        return { type, start: currentTime, end };
    },

    /** Fin proposée pour un segment commençant à `start`. */
    defaultEnd(start, duration) {
        const end = start + CR.DEFAULT_SEGMENT_LENGTH;
        return Number.isFinite(duration) && duration > 0 ? Math.min(end, duration) : end;
    }
};
